import { recordInvocation } from "./execution-log.mjs";
import { plotInteraction } from "./plot-interaction.mjs";
import { preparePlot } from "./constructed-audit.mjs";
import { verifyToolExperiment } from "./experiment-verification.mjs";
import { agentArtsFetch } from "./agentarts-iam.mjs";
import { subjectCatalog, subjectEndpoint } from "./subject-tools.mjs";
import { lessonTargets } from "../shared/canvas-lesson.mjs";
import { exercisePlan } from "./steps.mjs";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
const opts = { timeout: 15000 };
export function registry() {
  const raw = process.env.MCP_REGISTRY_FILE
    ? readFileSync(process.env.MCP_REGISTRY_FILE, "utf8")
    : process.env.MCP_REGISTRY_JSON || "[]";
  const list = JSON.parse(raw);
  if (!Array.isArray(list) || list.length > 24) throw Error("工具目录格式无效");
  const seen = new Set();
  const configured = list.map((s) => {
    if (!/^[a-z][a-z0-9_-]{0,40}$/.test(s.id) || seen.has(s.id))
      throw Error("工具目录 ID 无效");
    const u = new URL(s.url);
    if (
      u.protocol !== "https:" &&
      !(
        u.protocol === "http:" &&
        ["localhost", "127.0.0.1", "[::1]"].includes(u.hostname)
      )
    )
      throw Error("工具地址需要 HTTPS");
    seen.add(s.id);
    return { ...s, builtin: false, title: String(s.title || s.id).slice(0, 60) };
  });
  return [...subjectCatalog(configured), ...configured];
}
// Only the stateless, administrator-owned subject endpoint publishes a
// global catalogue. Never store calls, learner data, signed headers or
// transports. The tool centre always performs live discovery.
let subjectSnapshot;
const subjectTTL = 180000;
function catalogueScope(endpoint) {
  return createHash("sha256").update(JSON.stringify([
    endpoint.href, process.env.HUAWEICLOUD_SDK_AK, process.env.HUAWEICLOUD_SDK_SK,
    process.env.HUAWEICLOUD_SDK_SECURITY_TOKEN,
  ])).digest("hex");
}
export async function connectTools(servers, signal, { reuseDefinitions=false } = {}) {
  const connections = new Map(),
    errors = [];
  await Promise.all(
    // One stateless IAM endpoint exposes both subjects. Share only within
    // this turn, never across learners or different credentials.
    servers.map(async (s) => {
      const siblings = s.builtin && s.auth === "agentarts-iam" && !s.tokenEnv
        ? servers.filter(x => x.builtin && x.auth === s.auth && !x.tokenEnv && x.url === s.url)
        : [s];
      if (s !== siblings[0]) return;
      const c = new Client({ name: "huiyu-learning-workspace", version: "0.1.0" });
      try {
        const key = s.tokenEnv && process.env[s.tokenEnv];
        if (s.tokenEnv && !key) throw Error("缺少服务凭证");
        const endpoint = new URL(await subjectEndpoint(s));
        const iam = s.auth === "agentarts-iam";
        if (iam && (s.tokenEnv || endpoint.href !== process.env.AGENTARTS_MCP_URL))
          throw Error("未配置匹配的 AgentArts 运行时");
        const scope=iam && s.builtin && ["math","physics"].includes(s.id) ? catalogueScope(endpoint) : null;
        const fresh=scope && reuseDefinitions && subjectSnapshot?.scope===scope &&
          subjectSnapshot.until>performance.now();
        const transport=new StreamableHTTPClientTransport(endpoint, {
          ...(iam && { fetch: agentArtsFetch(endpoint) }),
          requestInit:{headers:key ? {Authorization:"Bearer "+key}:{}},
        });
        let connecting;
        const invalidate=()=>{if(scope && subjectSnapshot?.scope===scope)subjectSnapshot=undefined;};
        const ready=callSignal=>{
          callSignal?.throwIfAborted();
          return connecting??=c.connect(transport,{ ...opts, signal:callSignal }).catch(e=>{
            invalidate();
            throw e;
          });
        };
        signal?.throwIfAborted();
        const tools=fresh ? structuredClone(subjectSnapshot.tools) : [];
        if(!fresh){
          await ready(signal);
          let cursor;
          const seen=new Set();
          do{
            const page=await c.listTools(cursor ? {cursor}:undefined,{...opts,signal});
            tools.push(...page.tools);
            cursor=page.nextCursor;
            if(cursor && (seen.has(cursor) || seen.size>=64))throw Error("工具目录分页无效");
            if(cursor)seen.add(cursor);
          }while(cursor && tools.length<64);
          if(scope){
            // Ignore any unsolicited third-party tools returned by this host.
            const subjects=tools.filter(t=>/^(?:math|physics)_(?:build|revise)$/.test(t.name));
            if(subjects.length && !cursor)subjectSnapshot={scope,until:performance.now()+subjectTTL,tools:structuredClone(subjects)};
            else invalidate();
          }
        }
        // The shared cloud runtime exposes both subjects. Keep the learner's
        // subject selection and stored scene references isolated.
        for (const sibling of siblings) {
          const selected = iam && sibling.builtin
            ? tools.filter(t => t.name === sibling.id + "_build" || t.name === sibling.id + "_revise")
            : tools;
          if (iam && !selected.length) errors.push(sibling.title);
          else connections.set(sibling.id, { client: c, channel:iam ? "hostedMcp" : sibling.builtin ? "localMcp" : "mcp", ready, invalidate, tools: selected.slice(0, 64) });
        }
        if (!siblings.some(x => connections.has(x.id))) await c.close().catch(() => {});
      } catch {
        await c.close().catch(() => {});
        errors.push(...siblings.map(x => x.title));
      }
    }),
  );
  return {
    errors,
    menu: [...connections].flatMap(([server, c]) =>
      c.tools.map((t) => ({
        server,
        name: t.name,
        description: t.description || "",
        title: String(t.title || t.annotations?.title || "").slice(0, 80),
        inputSchema: t.inputSchema,
      })),
    ),
    async call(request, signal, progress) {
      const entry = connections.get(request.server),
        tool = entry?.tools.find((t) => t.name === request.name);
      if (!tool) throw Error("工作流请求了未启用的工具");
      let args = request.arguments ?? {};
      if (typeof args !== "object" || Array.isArray(args))
        throw Error("工具参数格式无效");
      if(request.server==="math" && request.name==="math_build" && args.type==="constructed_plot") {
        try {args=preparePlot(args);}
        catch(error){return {status:"needs_clarification",summary:error.message,html:null,scene:null,server:request.server,tool:tool.name};}
      }
      await entry.ready(signal);
      const result = await recordInvocation(entry.channel, () => entry.client.callTool(
        { name: tool.name, arguments: args },
        undefined,
        {
          ...opts,
          ...(request.server === "physics" && ["physics_build", "physics_revise"].includes(request.name)
            && args.quality === "studio" && { timeout: 90000 }),
          signal,
          ...(progress && {
            onprogress({ progress: value, total, message }) {
              if (!Number.isFinite(value) || value < 0) return;
              progress({
                value,
                ...(Number.isFinite(total) && total > 0 && { total }),
                ...(typeof message === "string" && {
                  message: message.slice(0, 140),
                }),
              });
            },
          }),
        },
      )).catch(e=>{entry.invalidate();throw e;});
      if (result.isError) {
        const invalid = result.content?.some(
          (b) =>
            b.type === "text" &&
            /invalid (?:arguments|params)|validation error/i.test(b.text),
        );
        throw Object.assign(Error("工具执行失败"), {
          code: invalid ? -32602 : "tool",
        });
      }
      const data = result.structuredContent || {};
      const resource = result.content?.find(
        (b) =>
          b.type === "resource" &&
          b.resource?.mimeType?.startsWith("text/html"),
      )?.resource;
      let html = data.html || resource?.text;
      const uri = data.resourceUri || tool._meta?.ui?.resourceUri;
      if (!html && typeof uri === "string" && uri.startsWith("ui://")) {
        const read = await entry.client.readResource(
          { uri },
          { ...opts, signal },
        );
        html = read.contents.find((b) =>
          b.mimeType?.startsWith("text/html"),
        )?.text;
      }
      if (
        html &&
        (typeof html !== "string" || Buffer.byteLength(html) > 3 * 1024 * 1024)
      )
        throw Error("互动页面超出大小限制");
      const defaults = scalars(data.defaults);
      const measurements = Object.fromEntries(
        Object.entries(scalars(data.measurements)).filter(
          ([, value]) => typeof value === "number",
        ),
      );
      const measurementKeys = [...new Set([
        ...Object.keys(measurements),
        ...(Array.isArray(data.measurementKeys) ? data.measurementKeys.filter(
          (k) => typeof k === "string" && /^[a-zA-Z0-9_-]{1,50}$/.test(k)) : []),
      ])].slice(0, 40);
      const preferenceKeys = Array.isArray(data.preferenceKeys)
        ? [
            ...new Set(
              data.preferenceKeys.filter(
                (k) => typeof k === "string" && Object.hasOwn(defaults, k),
              ),
            ),
          ]
        : [];
      const optionalParameters = Object.fromEntries(Object.entries(data.optionalParameters ?? {}).filter(
        ([name, spec]) => /^[a-zA-Z0-9_-]{1,50}$/.test(name) && spec?.type === "number"
          && (spec.min === undefined || Number.isFinite(spec.min)) && (spec.max === undefined || Number.isFinite(spec.max))
          && (spec.min === undefined || spec.max === undefined || spec.min <= spec.max))
        .slice(0, 28).map(([name, { type, min, max }]) => [name, { type, min, max }]));
      const parameterKeys = Array.isArray(data.parameterKeys)
        ? [
            ...new Set(
              data.parameterKeys.filter(
                (k) => typeof k === "string" && (Object.hasOwn(defaults, k) || Object.hasOwn(optionalParameters, k)),
              ),
            ),
          ]
        : preferenceKeys;
      const quantities = Object.fromEntries(
        [...new Set([...parameterKeys, ...measurementKeys])].flatMap(
          (k) => {
            const field = data.quantities?.[k];
            if (!field || typeof field !== "object") return [];
            return [
              [
                k,
                {
                  label:
                    typeof field.label === "string"
                      ? field.label.slice(0, 48)
                      : k,
                  unit:
                    typeof field.unit === "string"
                      ? field.unit.slice(0, 24)
                      : "",
                },
              ],
            ];
          },
        ),
      );
      const { html: omit, exercise, scene, ...rest } = data;
      const sceneIsValid = scene && typeof scene === "object" && !Array.isArray(scene)
        && typeof scene.version === "string" && scene.version.length <= 96
        && Buffer.byteLength(JSON.stringify(scene)) <= 96 * 1024;
      // Do not add fields to the signed MCP scene: revise expects its exact schema.
      // The hosted MCP serves both subjects under a single "labs" connection.
      const subject = request.server === "labs" ? tool.name.split("_")[0] : request.server;
      const verification = sceneIsValid && verifyToolExperiment(subject, data);
      if (verification && !verification.ok) {
        const summary="场景读数未通过独立复核，已停止展示。"+verification.issues[0].message;
        return { server:request.server,tool:tool.name,html:null,scene:null,
          status:"needs_clarification",summary,displaySummary:summary,verification };
      }
      const summary =
        typeof data.summary === "string"
          ? data.summary.slice(0, 3000)
          : JSON.stringify(
              Object.keys(rest).length
                ? rest
                : (result.content || [])
                    .filter((b) => b.type === "text")
                    .map((b) => b.text),
            ).slice(0, 3000);
      return {
        server: request.server,
        tool: tool.name,
        title: String(data.title || tool.title || tool.name).slice(0, 90),
        topic: String(data.topic || "").slice(0, 60),
        html: html || null,
        scene: sceneIsValid ? scene : null,
        ...(verification && {verification}),
        ...(html && sceneIsValid && { lessonTargets: lessonTargets(scene, data.events) }),
        status: data.status === "needs_clarification" ? data.status : undefined,
        ...((request.server === "physics" && request.name === "physics_build" && ["magnetic","magnetic_gap","mechanics_track","field_stages","spring_ramp_return","spring_friction_track","faraday_half_loop","banded_friction_track"].includes(scene?.type) ||
           request.server === "math" && request.name === "math_build" &&
             ["spatial_construction","right_pyramid_sphere","ellipse_chord"].includes(scene?.type)) && sceneIsValid &&
          html && typeof data.explanation === "string" && { explanation: data.explanation.slice(0, 4000) }),
        ...(sceneIsValid && { verified: {
          ...(verification && {verification}),
          type: String(scene.type || "").slice(0, 80),
          ...(scene.type === "calculus" && Array.isArray(data.signedRegions) && {
            signedRegions: data.signedRegions.slice(0, 8).filter(region =>
              [region?.from, region?.to, region?.area].every(Number.isFinite)),
          }),
          values: Object.fromEntries(Object.entries(measurements).slice(0, 20).map(([key, value]) =>
            [quantities[key]?.label || key, { value, unit: quantities[key]?.unit || "" }])),
          ...(html && scene.type === "constructed_plot" && { interaction: plotInteraction(scene, parameterKeys) }),
          ...(html && { controls: parameterKeys.slice(0, 20).map(key => ({
            key, label: quantities[key]?.label || key, unit: quantities[key]?.unit || "",
            ...(scene.type==="constructed_plot" && scene.inputs?.controls?.[key] && {
              min:scene.inputs.controls[key].min,max:scene.inputs.controls[key].max,initial:defaults[key]
            }),
          })) }),
        } }),
        summary,
        displaySummary:
          typeof data.summary === "string"
            ? data.summary.slice(0, 280)
            : (result.content || [])
                .find((b) => b.type === "text" && typeof b.text === "string")
                ?.text?.slice(0, 280),
        exercise: validExercise(exercise),
        defaults,
        preferenceKeys,
        parameterKeys,
        optionalParameters,
        quantities,
        measurementKeys,
        measurements,
      };
    },
    async close() {
      await Promise.all(
        [...new Set([...connections.values()].map(v => v.client))].map(c => c.close().catch(() => {})),
      );
    },
  };
}
export function scalars(obj,limit=28) {
  if (!obj || typeof obj !== "object" || Array.isArray(obj)) return {};
  return Object.fromEntries(
    Object.entries(obj)
      .filter(
        ([k, v]) =>
          /^[a-zA-Z0-9_-]{1,50}$/.test(k) &&
          (typeof v === "boolean" ||
            Number.isFinite(v) ||
            (typeof v === "string" && v.length < 100)),
      )
      .slice(0, limit),
  );
}
export function validExercise(obj) {
  if (
    !obj ||
    typeof obj.prompt !== "string" ||
    !obj.prompt.trim() ||
    obj.prompt.length > 700
  )
    return null;
  if (!(
    Number.isFinite(obj.answer) ||
    (typeof obj.answer === "string" &&
      obj.answer.trim() &&
      obj.answer.length <= 200)
  ))
    return null;
  const plan = exercisePlan(obj);
  if (!plan) return null;
  return {
    plan,
    prompt: obj.prompt,
    answer: obj.answer,
    answerPolicy: ["exact-unit", "expression", "text", "open"].includes(
      obj.answerPolicy,
    )
      ? obj.answerPolicy
      : "auto",
    tolerance: Math.min(1, Math.max(0, Number(obj.tolerance) || 0)),
  };
}
