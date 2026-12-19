import { createHash } from "node:crypto";
import { pathToFileURL } from "node:url";
import express from "express";
import { z } from "zod";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { lessonTargets } from "../shared/canvas-lesson.mjs";
import { chordView } from "../chord-studio.mjs";
import { geometryTypes } from "./definitions.mjs";
import { boxSection, pyramid, rectangularPyramid, rightPyramidSphere, solidDihedral, solidProjection } from "./geometry.mjs";
import { solidHTML } from "./solid-canvas.mjs";
import { ellipse } from "./ellipse.mjs";
import { hyperbola } from "./hyperbola.mjs";
import { hyperbolaHTML } from "./hyperbola-canvas.mjs";
import { mathIntentMismatch } from "./intent.mjs";
import { evaluateSpatial, renderSpatial, spatialKind, spatialDescription } from "./spatial.mjs";
import { resolvedFrustumNotes, verifiedDihedralExplanation } from "./spatial-proofs.mjs";
import { frustumAngle, verifiedFrustumExplanation } from "./frustum-angle.mjs";
import { proofFromSource, proofExplanation } from "./proof-readouts.mjs";
import {
  domainTypes,
  domainDescriptions,
  evaluateDomain,
  renderDomain,
  reviseDomain,
} from "./domains/index.mjs";

const solverVersion = "1.0.0";
const kind = z.enum([...Object.keys(geometryTypes), ...domainTypes, spatialKind]);
const numeric = z.record(
  z.string().regex(/^[a-zA-Z][a-zA-Z0-9_]{0,39}$/),
  z.number().min(-1e12).max(1e12),
);
const text = z.string().trim().min(1).max(4000);
const inputs = z.record(z.string().max(40), z.unknown());
const source = z.strictObject({
  reference: text.optional(),
  materialId: z.string().min(1).max(180).optional(),
  page: z.number().int().positive().optional(),
  pages: z.array(z.number().int().positive()).max(16).optional(),
  question: text.optional(),
  part: text.optional(),
  figure: text.optional(),
  crop: z
    .tuple([
      z.number().nonnegative(),
      z.number().nonnegative(),
      z.number().positive(),
      z.number().positive(),
    ])
    .optional(),
  originalText: text.optional(),
  scaleNote: text.optional(),
  uncertainties: z.array(text).max(12).optional(),
});
const snapshot = z.strictObject({
  type: kind,
  parameters: numeric,
  inputs,
  source: source.optional(),
});
const sceneSchema = snapshot.extend({
  original: snapshot,
  version: z.string().regex(/^[a-f\d]{24}$/),
});
const output = z
  .enum(["compute", "canvas"])
  .default("compute")
  .describe("只讲解、核算选 compute；需要交互实验选 canvas。");
const geometryDescription = Object.entries(geometryTypes)
  .map(
    ([type, def]) =>
      type +
      " " +
      def.title +
      "。" +
      def.flags +
      " 参数 " +
      Object.entries(def.fields)
        .map(
          ([k, v]) =>
            k +
            "=" +
            v.label +
            (v.unit ? "(" + v.unit + ")" : "") +
            (v.optional ? " 可选" : ""),
        )
        .join("，"),
  )
  .join("\n");
const fullDescription =
  "把已识别的数学对象、已知约束、自由量和目标转换为计算或交互几何。source.uncertainties 只放会改变结果且仍需学生回答的问题，例如未能辨认根号。题意自足时请省略该字段；“无需原图坐标”“画图比例自定”“已确认过点”属于已知说明。不要从图片比例猜长度。" +
  "\n" +
  geometryDescription +
  "\n" +
  domainDescriptions + "\n" + spatialDescription;

function ordered(value, depth = 0) {
  if (depth > 10)
    throw Error("输入层级过深，请只提供这道题的参数、数组与约束。");
  if (Array.isArray(value)) {
    if (value.length > 512)
      throw Error("输入数组过长，请选定当前题目所需的数据。");
    return value.map((x) => ordered(x, depth + 1));
  }
  if (value !== null && typeof value === "object") {
    const entries = Object.entries(value).sort(([a], [b]) =>
      a.localeCompare(b, "en"),
    );
    if (entries.length > 128) throw Error("请精简输入至当前场景需要的对象。");
    if (
      entries.some(([k]) =>
        ["__proto__", "constructor", "prototype"].includes(k),
      )
    )
      throw Error("题目数据中的键名无效。");
    return Object.fromEntries(
      entries.map(([key, v]) => [key, ordered(v, depth + 1)]),
    );
  }
  if (typeof value === "string" && value.length > 4000)
    throw Error("单个输入文本过长，请只提供相关题目。");
  if (typeof value === "number" && !Number.isFinite(value))
    throw Error("参数必须是有限数值。");
  return value;
}
function normalize(s) {
  const state = snapshot.parse({
    type: s.type,
    parameters: s.parameters || {},
    inputs: s.inputs || {},
    ...(s.source ? { source: s.source } : {}),
  });
  const def = geometryTypes[state.type];
  if (def) {
    for (const k of Object.keys(state.parameters))
      if (!Object.hasOwn(def.fields, k))
        throw Error("请核对 " + def.title + " 的参数名 " + k + "。");
    for (const [k, field] of Object.entries(def.fields)) {
      const v = state.parameters[k];
      if (v === undefined) {
        if (field.default !== undefined) state.parameters[k] = field.default;
        else if (!field.optional)
          throw Error(
            "请确认" +
              field.label +
              (field.unit ? "（" + field.unit + "）" : "") +
              "。",
          );
      } else if (v < field.min || v > field.max)
        throw Error(
          field.label + " 须在 " + field.min + " 至 " + field.max + " 之间。",
        );
    }
    const accepted = {
      right_pyramid_sphere: [],
      pyramid_dihedral: ["sinSquared"],
      pyramid_parallel: [],
      solid_section: [],
      hyperbola_line: [],
      solid_dihedral: ["points", "faces", "common", "witness"],
      rectangular_pyramid: ["lateralEdges"],
      solid_projection: ["points", "faces", "point", "plane"],
      ellipse_chord: ["targetArea"],
    }[state.type];
    if (
      state.type === "hyperbola_line" &&
      ![0, 1].includes(state.parameters.verticalAxis)
    )
      throw Error("请用 0 表示左右开口，1 表示上下开口。");
    const extra = Object.keys(state.inputs).find(
      (key) => !accepted.includes(key),
    );
    if (extra) throw Error("请确认输入 " + extra + " 对应的几何约束。");
  }
  return ordered(state);
}
function versionOf(current, original) {
  return createHash("sha256")
    .update(JSON.stringify([solverVersion, current, original]))
    .digest("hex")
    .slice(0, 24);
}
function failure(title, message) {
  return {
    status: "needs_clarification",
    title,
    topic: "math",
    summary: message,
  };
}
function makeGeometry(scene, draw) {
  const { type, parameters: p, inputs } = scene,
    def = geometryTypes[type];
  const result =
    type === "right_pyramid_sphere"
      ? rightPyramidSphere(p)
      : type === "hyperbola_line"
      ? hyperbola(p)
      : type === "ellipse_chord"
        ? ellipse(p, inputs)
        : type === "solid_section"
          ? boxSection(p)
          : type === "solid_dihedral"
            ? solidDihedral(inputs)
            : type === "rectangular_pyramid"
              ? rectangularPyramid(p, inputs)
              : type === "solid_projection" ? solidProjection(inputs) : pyramid(type, p, inputs);
  const pref =
    type === "hyperbola_line"
      ? { asymptotes: true }
      : type === "ellipse_chord"
        ? { focus: false, locus: true, grid: true }
        : { hiddenEdges: true };
  const quantities = Object.fromEntries([
    ...Object.entries(def.fields).map(([k, f]) => [
      k,
      { label: f.label, unit: f.unit || "" },
    ]),
    ...Object.entries(def.quantities).map(([k, [label, unit]]) => [
      k,
      { label, unit },
    ]),
  ]);
  return {
    title: def.title,
    topic: "math",
    summary: result.summary || result.conclusion + "。" + result.steps.at(-1),
    status: "ok",
    measurements: result.measurements,
    measurementKeys: Object.keys(def.quantities),
    quantities,
    defaults: { ...p, ...pref },
    parameterKeys: Object.keys(p),
    preferenceKeys: Object.keys(pref),
    ...(result.exact ? { exact: result.exact } : {}),
    assumptions: result.assumption ? [result.assumption] : [],
    ...(result.steps ? { steps: result.steps } : {}),
    ...(result.points
      ? {
          points: result.points,
          common: result.common,
          witness: result.witness,
        }
      : {}),
    ...(result.singleSlopes
      ? {
          singleSlopes: result.singleSlopes,
          vertical: result.vertical,
          selected: result.selected,
        }
      : {}),
    ...(result.section ? { section: result.section } : {}),
    ...(result.projection ? { projection: result.projection } : {}),
    ...(result.lateralEdges ? { lateralEdges: result.lateralEdges } : {}),
    ...(result.sphere ? { sphere: result.sphere } : {}),
    ...(result.endpoints ? { endpoints: result.endpoints } : {}),
    ...(result.slopes
      ? {
          slopes: result.slopes,
          vertical: result.vertical,
          allSecants: result.allSecants,
        }
      : {}),
    ...(draw
      ? {
          html:
            type === "hyperbola_line"
              ? hyperbolaHTML(scene)
              : type === "ellipse_chord"
                ? chordView(p).html
                : solidHTML(scene),
        }
      : {}),
  };
}
// Model-generated calls sometimes put movable controls beside the formula.
// Canonicalize once, before versioning. Never reinterpret a stored scene.
function calculusControls(args) {
  if (args.type !== "calculus" || args.scene !== undefined || !args.inputs ||
      typeof args.inputs !== "object" || Array.isArray(args.inputs)) return args;
  const keys = ["x0", "h", "a", "b", "n", "sample"].filter(k => Object.hasOwn(args.inputs, k));
  if (!keys.length) return args;
  const inputs = { ...args.inputs }, parameters = { ...args.parameters };
  for (const key of keys) {
    const value = inputs[key];
    if (!Number.isFinite(value)) throw Error("微积分参数 " + key + " 需要有限数值。");
    if (Object.hasOwn(parameters, key) && parameters[key] !== value)
      throw Error("微积分参数 " + key + " 在两处取值不一致，请核对题设。");
    parameters[key] = value;
    delete inputs[key];
  }
  return { ...args, inputs, parameters };
}
export function evaluateMath(args) {
  let title = "数学实验";
  try {
    args = calculusControls(args);
    const purpose = [args.question, args.source?.originalText].filter(Boolean).join(" ");
    if (!args.scene && args.type === "constructed_plot" && args.output === "canvas"
        && /微积分|黎曼和|定积分|积分上下限|新增.{0,4}面积|割线.{0,8}切线/.test(purpose)) {
      return failure(title, "请选择 calculus。提供要演示的原函数、区间和概念，由数学工具计算读数与面积图层。");
    }
    if (!args.scene && args.type === "calculus" && ["accumulation","relationship"].includes(args.inputs?.mode)) {
      const origin = purpose.match(/(?:从|在|由)\s*([+−-]?\d+(?:\.\d+)?)\s*(?:到|至)\s*[xX](?![a-zA-Z_0-9])/u);
      if (origin) {
        const a = Number(origin[1].replace("−", "-"));
        args = {...args,parameters:{...args.parameters,a}};
      }
    }
    const mismatch = mathIntentMismatch(
      args.type || args.scene?.type,
      [
        args.question,
        args.source?.originalText,
        args.scene?.source?.originalText,
      ]
        .filter(Boolean)
        .join(" "),
    );
    if (mismatch) return failure(title, mismatch);
    const context = [args.question, args.source?.originalText].filter(Boolean).join(" ");
    const kind = args.type || args.scene?.type;
    if (["pyramid_dihedral", "pyramid_parallel"].includes(kind) &&
        /四条侧棱|各侧棱(?:等长|长度)|所有侧棱/.test(context) &&
        !/(?:PA|棱\s*PA|侧棱\s*PA).{0,9}(?:⊥|垂直).{0,7}(?:底面|平面)/.test(context)) {
      return failure(title, "当前棱锥构造需要 PA 垂直底面。若底面为矩形或正方形，按四条侧棱反求高请选择 rectangular_pyramid，并保留原题的侧棱长度。");
    }
    if (!args.scene && kind===spatialKind && args.source) {
      args={...args,source:resolvedFrustumNotes(args.source,args.inputs,args.parameters)};
    }
    const unresolved = args.source?.uncertainties?.[0];
    if (typeof unresolved === "string" && unresolved.trim())
      return failure(title, "请对照原图确认：" + unresolved.slice(0, 4000));
    let current, original;
    if (args.scene !== undefined) {
      const parsed = sceneSchema.parse(args.scene);
      const { version, original: first, ...prior } = parsed;
      original = normalize(first);
      const previous = normalize(prior);
      if (
        previous.type !== original.type ||
        versionOf(previous, original) !== version
      )
        throw Error("场景版本与参数不一致，请传回上次工具返回的完整 scene。");
      const base = args.reset ? original : previous;
      const sample = base.type === "sample_statistics"
        ? reviseDomain(base.type, base, args.changes, args.inputs)
        : undefined;
      const p = sample?.parameters ?? { ...base.parameters, ...args.changes };
      let nextInputs = sample?.inputs ??
        (args.inputs === undefined ? base.inputs : { ...base.inputs, ...args.inputs });
      if (
        base.type === "pyramid_dihedral" &&
        Object.hasOwn(args.changes || {}, "sinTarget") &&
        !Object.hasOwn(args.inputs || {}, "sinSquared")
      ) {
        const { sinSquared: priorExact, ...rest } = nextInputs;
        nextInputs = rest;
      }
      current = normalize({
        ...base,
        parameters: p,
        inputs: nextInputs,
        ...(args.source ? { source: { ...base.source, ...args.source } } : {}),
      });
    } else {
      current = normalize(args);
      original = current;
    }
    title = geometryTypes[current.type]?.title || title;
    const issue = current.source?.uncertainties?.[0];
    if (issue) return failure(title, "请对照原图确认：" + issue);
    const scene = {
      ...current,
      original,
      version: versionOf(current, original),
    };
    const draw = args.output === "canvas";
    let result;
    if (Object.hasOwn(geometryTypes, scene.type)) {
      result = makeGeometry(scene, draw);
      if (draw && !args.scene) {
        const proof=proofFromSource(args.question ?? "",args.question ?? "") ??
          proofFromSource(scene.source?.originalText ?? "",args.question ?? "");
        result.explanation=proofExplanation(proof,scene,result.measurements);
      }
    }
    else if (scene.type===spatialKind) {
      result=evaluateSpatial(scene.parameters,scene.inputs);
      if(draw) {
        result.html=renderSpatial(scene.parameters,scene.inputs);
        if (!args.scene) {
          const proof=frustumAngle(args.question ?? "",args.question ?? "") ??
            frustumAngle(scene.source?.originalText ?? "",args.question ?? "");
          result.explanation=verifiedFrustumExplanation(proof,result.measurements) ??
            verifiedDihedralExplanation(scene, context, result);
        }
      }
    }
    else {
      result = evaluateDomain(scene.type, scene.parameters, scene.inputs);
      if (result.status === "needs_clarification")
        return failure(result.title || title, result.summary);
      if (draw) {
        const view = renderDomain(
          scene.type,
          scene.parameters,
          scene.inputs,
          result,
        );
        result = {
          ...result,
          html: typeof view === "string" ? view : view.html,
        };
      }
    }
    return {
      ...result,
      status: "ok",
      topic: "math",
      ...(draw && {lessonTargets:lessonTargets(scene)}),
      capabilities: {
        type: scene.type,
        measurements:
          result.measurementKeys || Object.keys(result.measurements || {}),
      },
      scene,
      solverVersion,
    };
  } catch (e) {
    if (e instanceof z.ZodError) {
      const first = e.issues[0];
      return failure(
        title,
        "请核对 " +
          (first.path.join(".") || "题目输入") +
          " 的类型、字段或取值。",
      );
    }
    return failure(title, e.message);
  }
}
function handle(args) {
  const result = evaluateMath(args);
  return {
    content: [{ type: "text", text: result.summary }],
    structuredContent: result,
  };
}
export function registerMathTools(mcp) {
  mcp.registerTool(
    "math_build",
    {
      description: fullDescription,
      inputSchema: mathBuildSchema,
    },
    handle,
  );
  mcp.registerTool(
    "math_revise",
    {
      description:
        "复用 math_build 返回的完整 scene。changes 按原键名修改已确认数值，inputs 可更新几何约束或数据；reset:true 先恢复初始题设。只算选 compute，绘制选 canvas。",
      inputSchema: {
        scene: sceneSchema,
        question: text.optional(),
        changes: numeric.optional(),
        inputs: inputs.optional(),
        source: source.optional(),
        reset: z.boolean().optional(),
        output,
      },
    },
    handle,
  );
}

export const mathBuildSchema = z.object({
  type: kind,
  question: text.optional().describe("当前用户原题，用来检查所选构造是否匹配。"),
  parameters: numeric.optional(),
  inputs: inputs.optional().describe("复杂的题设数据，见所选类型说明。"),
  source: source.optional(),
  output,
});

export function mathApp() {
  const app = express();
  app.use(express.json({ limit: "128kb" }));
  app.post("/mcp", async (req, res) => {
    const mcp = new McpServer({ name: "huiyu-math-lab", title: "绘语数学实验", version: solverVersion });
    registerMathTools(mcp);
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
    });
    res.on("close", () => {
      void mcp.close().catch(() => {});
    });
    await mcp.connect(transport);
    await transport.handleRequest(req, res, req.body);
  });
  app.all("/mcp", (_req, res) =>
    res
      .set("Allow", "POST")
      .status(405)
      .json({ error: "Use POST in stateless mode." }),
  );
  return app;
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const port = Number(process.env.MATH_MCP_PORT || 4424),
    host = process.env.MATH_MCP_HOST || "127.0.0.1";
  mathApp().listen(port, host, () =>
    console.log("数学 MCP http://" + host + ":" + port + "/mcp"),
  );
}
