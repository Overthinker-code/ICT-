import { readFileSync } from "node:fs";

const subjects = {
  math: { port: 4424, app: async () => (await import("../math-mcp/service.mjs")).mathApp() },
  physics: { port: 4421, app: async () => (await import("../physics-mcp/service.mjs")).physicsApp() },
};
const catalogs = new Map();
const listeners = new Map();

export function subjectCatalog(configured) {
  if (process.env.MCP_BUILTINS === "0") return [];
  return Object.entries(subjects)
    .filter(([id]) => !configured.some((entry) => entry.id === id))
    .map(([id, subject]) => {
      if (!catalogs.has(id)) {
        const file = new URL("../" + id + "-mcp/local-registry.json", import.meta.url);
        catalogs.set(id, JSON.parse(readFileSync(file, "utf8"))[0]);
      }
      const port = Number(process.env[id.toUpperCase() + "_MCP_PORT"] ?? subject.port);
      if (!Number.isInteger(port) || port < 0 || port > 65535)
        throw Error("学科 MCP 端口无效");
      return { ...catalogs.get(id), id, builtin: true, url: "http://127.0.0.1:" + port + "/mcp" };
    });
}

function listen(app, port) {
  return new Promise((resolve, reject) => {
    const server = app.listen(port, "127.0.0.1");
    server.once("error", reject);
    server.once("listening", () => {
      server.off("error", reject);
      server.unref();
      resolve(server);
    });
  });
}

// Sharing a running application is explicit in the external registry. If another
// workspace occupies our default port, keep this instance's requests isolated.
export function subjectEndpoint(entry) {
  if (!entry.builtin) return entry.url;
  const key = entry.id + ":" + entry.url;
  if (!listeners.has(key)) {
    const start = async () => {
      const app = await subjects[entry.id].app();
      const port = Number(new URL(entry.url).port);
      let server;
      try {
        server = await listen(app, port);
      } catch (error) {
        if (error.code !== "EADDRINUSE") throw error;
        server = await listen(app, 0);
      }
      server.once("close", () => listeners.delete(key));
      return "http://127.0.0.1:" + server.address().port + "/mcp";
    };
    listeners.set(key, start().catch((error) => { listeners.delete(key); throw error; }));
  }
  return listeners.get(key);
}

export function isSubjectTool(server, name) {
  return Object.hasOwn(subjects, server) &&
    (name === server + "_build" || name === server + "_revise");
}

// A model may reference a stored scene. Its immutable geometry, source and
// original conditions remain server-side, so a revision cannot invent them.
export function chatTool(tool) {
  if (!isSubjectTool(tool.server, tool.name) || !tool.name.endsWith("_revise") ||
      !tool.inputSchema.properties?.scene) return tool;
  const { scene, ...properties } = tool.inputSchema.properties;
  return {
    ...tool,
    description: "在当前对话中修改已确认的实验。填写已有 sceneRef，省略时使用本学科最近一次实验。仅指定改变的条件，reset 恢复原题。",
    inputSchema: {
      ...tool.inputSchema,
      properties: { ...properties, sceneRef: { type: "string", description: "同一对话已有实验的引用编号" } },
      required: (tool.inputSchema.required || []).filter((name) => name !== "scene"),
    },
  };
}

export function calculusMode(query) {
  if (/微积分.{0,16}(?:原理|基本定理|联系|互逆)|微分(?:和|与)积分.{0,8}互逆|导数与积分.{0,8}互逆/.test(query))
    return "relationship";
  if (/净流入.{0,20}(?:总量|总流量)|流过的总量/.test(query)) return "integral";
  return null;
}

export function presentationMode(query, preference = "auto") {
  const text = String(query || "");
  const negative = /(?:不(?:用|要|必|需要)|别|无需)(?:再|帮我|给我|另外|生成|打开|使用|用|绘制|展示|显示|任何|附|配|作|做|画|可视化|可交互|互动|交互){0,5}(?:图|画布|动画|实验|可视化|轨迹)|只(?:要|需)?(?:用?文字|讲解|推公式)|别(?:再)?画/;
  if (negative.test(text) || /(?:请|仅|只)?用纯文字|只看文字/.test(text)) return "text";
  if (preference !== "auto") return preference;
  if (calculusMode(text) === "relationship") return "canvas";
  if (/(?:可视化|看图|用图|画图|动画)(?:来|地|演示|解释|讲解|讲|展示|说明|一下|弄懂|看懂|理解)|(?:交互|互动).{0,3}(?:演示|实验)|(?:可|能)(?:以)?操作的.{0,8}(?:演示|画布)/.test(text)) return "canvas";
  if (/(?:交互|互动)(?:式)?(?:的)?轨迹|可(?:交互|互动)(?:的)?(?:图像|图形|图表)/.test(text)) return "canvas";
  if (/可(?:直接)?拖(?:动)?(?:的)?[^，。！？；\n]{0,12}(?:图|场景|实验)/.test(text)) return "canvas";
  if (/(?:交互|互动|实验)(?:三维|立体)?画布(?:[，。；：,:\s]|优先|需要|用来|里展示|演示|$)/.test(text)) return "canvas";
  if (/(?:生成|做出|搭建|构建|打开|给我)[^，。！？；\n]{0,34}画布|(?:可|能)(?:以)?(?:直接)?拖着[^，。！？；\n]{0,24}(?:回看|调整)/.test(text)) return "canvas";
  if (/画(?:给我|出来|一下|出|一[个张幅]|图)|(?:作|绘|配|附)图|给我(?:一?[个幅张])?(?:示意)?图|(?:可|能|自己)(?:以)?(?:拖动|调参)|(?:给出|打开|做一?[个张幅]?|生成)(?:可视化|示意图)|(?:生成|打开|展示|做|看)(?:一[个幅张]|右侧)?(?:可)?(?:交互|互动|实验画布|动画)|绘制.{0,12}(?:图|轨迹)|(?:可视化|交互(?:式)?建模|互动演示)(?:一下|这道题|题目|过程|出来|。|$)/.test(text))
    return "canvas";
  return "auto";
}
