import { sandboxKeys } from "../server/agent-envelope.mjs";
import { inferenceHandler } from "./agent-inference.mjs";
import { once } from "node:events";
import { randomUUID } from "node:crypto";
import { pathToFileURL } from "node:url";
import express from "express";
import { createTurn, provider, supportsEffort } from "../server/model.mjs";
import { connectTools } from "../server/tools.mjs";
import { solidHTML } from "../math-mcp/solid-canvas.mjs";
import { sectionLesson } from "../server/section-lesson.mjs";
import { runTurn } from "../server/turn.mjs";

const efforts = new Set(["none", "low", "high", "max"]);
const instructions = [
  "你是绘语的交互教学助手。这个入口负责数学与物理实验。根据题设和学习阶段选择演示方式，请选择一个匹配的学科工具，使用 output=canvas。",
  "严格保留题目参数、约束与单位。uncertainties 只记录原题无法确定的关键信息。已明确的方向按工具约定换算后直接传参。",
  "若给出原图，读取题干和图上标注，将已辨认条件放在 source.originalText。保留质点假设，物体的绘制尺寸由画布决定。",
  "用工具返回的方程和读数讲解。写出完整的数学式，每一步核对量纲与取值。不确定的中间推导不写入答案。",
  "生成画布后，说明该观察什么、如何改变一个条件、预期读数及适用范围。未通过复核时说明原因，不引用失效的读数。超出工具范围时明确边界。",
].join("\n");

export function hostedAgent({ endpoint, makeTurn = createTurn } = {}) {
  const url = new URL(endpoint);
  const local = url.protocol === "http:" && ["127.0.0.1", "localhost", "[::1]"].includes(url.hostname);
  if ((!local && url.protocol !== "https:") || url.username || url.password || url.hash) {
    throw Error("学科 MCP 地址必须使用 HTTPS");
  }
  const iam = !local && process.env.AGENTARTS_MCP_AUTH === "iam";
  if (!local && !iam && !process.env.AGENTARTS_MCP_TOKEN) throw Error("缺少云端学科 MCP 调用凭证");
  const entry = { id: "labs", title: "绘语学科实验", url: url.href,
    ...(local ? {} : iam ? { auth: "agentarts-iam" } : { tokenEnv: "AGENTARTS_MCP_TOKEN" }),
  };
  const app = express();
  app.disable("x-powered-by");
  app.get("/ping", (_req, res) => res.json({ status: "healthy" }));
  const inference = inferenceHandler();
  const keys = process.env.HUIYU_SEALED === "1" ? sandboxKeys() : null;
  app.post("/invocations", express.json({ limit: "12mb" }), async (req, res) => {
    let modelCredential;
    if (keys) {
      if (req.body?.operation === "public-key") return res.json({ publicKey: keys.publicKey });
      const { envelope, ...body } = req.body ?? {};
      modelCredential = keys.open(envelope, body);
      if (!modelCredential) return res.status(409).json({ error: "请重新建立加密会话" });
      req.body = body;
    }
    if (req.body?.operation === "workspace-turn") return inference(req, res, modelCredential);
    const message = typeof req.body?.message === "string" ? req.body.message.trim() : "";
    const effort = req.body?.effort ?? "high";
    const image = req.body?.image ?? null;
    if (image !== null && (!supportsEffort || typeof image !== "string" || image.length > 700000 ||
        !/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+=*$/u.test(image))) {
      return res.status(400).json({ error: "请选择当前模型支持的 JPEG 题图" });
    }
    if ((!message && !image) || message.length > 10000 || !efforts.has(effort)) {
      return res.status(400).json({ error: "请填写有效题目和推理强度" });
    }
    const requestId = randomUUID();
    const session = req.get("x-hw-agentarts-session-id");
    const sessionId = /^[a-zA-Z0-9_-]{1,64}$/.test(session ?? "") ? session : requestId;
    const controller = new AbortController();
    res.once("close", () => controller.abort());
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(120000)]);
    let tools;
    try {
      tools = await connectTools([entry], signal);
      const menu = tools.menu.filter((tool) => ["math_build", "physics_build"].includes(tool.name));
      if (menu.length !== 2) {
        return res.status(503).json({ requestId, error: "学科 MCP 暂时不可用" });
      }
      const section = !image && sectionLesson(message);
      const firstCall = section ? { id: requestId, server: "labs", name: "math_build", arguments: section.args } : undefined;
      const next = makeTurn({
        modelCredential,
        sessionId,
        query: message || "请识别这道题，讲解并生成可交互的实验画布。",
        image,
        history: [],
        memory: [],
        tools: menu,
        effort,
        instructions,
        signal,
      });
      const result = await runTurn({
        next,
        signal,
        requestCanvas: true,
        firstCall,
        execute: async (call, progress) => {
          const result = await tools.call(call, signal, progress);
          if (call === firstCall && result.html && !result.error && result.scene?.type === section.args.type &&
              Object.entries(section.args.parameters).every(([key, value]) => result.scene.parameters?.[key] === value)) {
            return { ...result, html: solidHTML(result.scene, section.sectionNames), explanation: section.body };
          }
          return result;
        },
        describe: (call) => call.name,
        details: (_call, result) => ({
          ...(result.status && { resultStatus: result.status }),
          ...(result.scene?.type && { sceneType: result.scene.type }),
          ...(result.summary && { summary: result.summary }),
        }),
      });
      const labs = result.results.filter((lab) => lab.html);
      console.info(JSON.stringify({ requestId, trace: result.trace.map(({ name, status, duration }) =>
        ({ name, status, duration })), sceneTypes: labs.map((lab) => lab.scene?.type) }));
      res.set({ "X-Huiyu-Request-Id": requestId, "X-Whatif-Request-Id": requestId });
      return res.json({ requestId, answer: result.text, labs, trace: result.trace, usage: result.usage });
    } catch (error) {
      if (controller.signal.aborted) return;
      if (signal.aborted) return res.status(504).json({ requestId, error: "智能体处理超时" });
      console.error(JSON.stringify({ requestId, error: error?.name ?? "Error" }));
      return res.status(502).json({ requestId, error: "智能体处理失败" });
    } finally {
      await tools?.close();
    }
  });
  return app;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (!["maas", "agentarts-sdk"].includes(provider)) throw Error("未配置有效的模型服务");
  let endpoint = process.env.AGENTARTS_MCP_URL;
  if (!endpoint) {
    const { subjectRuntime } = await import("./subject-mcp.mjs");
    const labs = subjectRuntime().listen(0, "127.0.0.1");
    await once(labs, "listening");
    endpoint = "http://127.0.0.1:" + labs.address().port + "/mcp";
  }
  hostedAgent({ endpoint }).listen(8080, "0.0.0.0");
}
