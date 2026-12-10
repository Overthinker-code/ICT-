import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { readFileSync } from "node:fs";
const opts = { timeout: 15000 };
export function registry() {
  const raw = process.env.MCP_REGISTRY_FILE
    ? readFileSync(process.env.MCP_REGISTRY_FILE, "utf8")
    : process.env.MCP_REGISTRY_JSON || "[]";
  const list = JSON.parse(raw);
  if (!Array.isArray(list) || list.length > 24) throw Error("工具目录格式无效");
  const seen = new Set();
  return list.map((s) => {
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
    return { ...s, title: String(s.title || s.id).slice(0, 60) };
  });
}
export async function connectTools(servers, signal) {
  const connections = new Map(),
    errors = [];
  await Promise.all(
    servers.map(async (s) => {
      const c = new Client({ name: "huiyu-learning-workspace", version: "0.1.0" });
      try {
        const key = s.tokenEnv && process.env[s.tokenEnv];
        if (s.tokenEnv && !key) throw Error("缺少服务凭证");
        await c.connect(
          new StreamableHTTPClientTransport(new URL(s.url), {
            requestInit: {
              headers: key ? { Authorization: "Bearer " + key } : {},
            },
          }),
          { ...opts, signal },
        );
        let cursor;
        const tools = [];
        do {
          const page = await c.listTools(cursor ? { cursor } : undefined, {
            ...opts,
            signal,
          });
          tools.push(...page.tools);
          cursor = page.nextCursor;
        } while (cursor && tools.length < 64);
        connections.set(s.id, { client: c, tools: tools.slice(0, 64) });
      } catch {
        await c.close().catch(() => {});
        errors.push(s.title);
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
        inputSchema: t.inputSchema,
      })),
    ),
    async call(request, signal) {
      const entry = connections.get(request.server),
        tool = entry?.tools.find((t) => t.name === request.name);
      if (!tool) throw Error("工作流请求了未启用的工具");
      const args = request.arguments ?? {};
      if (typeof args !== "object" || Array.isArray(args))
        throw Error("工具参数格式无效");
      const result = await entry.client.callTool(
        { name: tool.name, arguments: args },
        undefined,
        { ...opts, signal },
      );
      if (result.isError) throw Error("工具执行失败：" + tool.name);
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
      const preferenceKeys = Array.isArray(data.preferenceKeys)
        ? [
            ...new Set(
              data.preferenceKeys.filter(
                (k) => typeof k === "string" && Object.hasOwn(defaults, k),
              ),
            ),
          ]
        : [];
      const { html: omit, exercise, ...rest } = data;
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
        summary,
        exercise: validExercise(exercise),
        defaults,
        preferenceKeys,
      };
    },
    async close() {
      await Promise.all(
        [...connections.values()].map((v) => v.client.close().catch(() => {})),
      );
    },
  };
}
export function scalars(obj) {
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
      .slice(0, 28),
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
  return {
    prompt: obj.prompt,
    answer: obj.answer,
    tolerance: Math.min(1, Math.max(0, Number(obj.tolerance) || 0)),
  };
}
