import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

// The workspace retains its database and selects the relevant study context.
// Never let incoming payloads select a model, credentials or a destination.
export function inferenceHandler(send = fetch) {
  return async (req, res, credential) => {
    const key = typeof credential === "string" ? credential : process.env.MAAS_API_KEY;
    const { messages, effort, maxTokens, tools, stream, practice } = req.body;
    if (!Array.isArray(messages) || !messages.length || messages.length > 160 ||
        !messages.every((m,i) => m && (i === 0 ? m.role === "system" : ["user","assistant","tool"].includes(m.role))) ||
        !["none","low","high","max"].includes(effort) ||
        !Number.isInteger(maxTokens) || maxTokens < 1 || maxTokens > 12288 ||
        (tools && (!Array.isArray(tools) || !tools.every(t => t?.type === "function"))))
      return res.status(400).json({ error: "无效的教学请求" });
    if (!key) return res.status(503).json({ error: "未配置模型凭证" });
    const ac = new AbortController();
    res.once("close", () => ac.abort());
    try {
      const response = await send("https://api.modelarts-maas.com/openai/v1/chat/completions", {
        method: "POST", redirect: "error", signal: AbortSignal.any([ac.signal, AbortSignal.timeout(235000)]),
        headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" },
        body: JSON.stringify({
          model: "deepseek-v4.1-flash-1017", messages, max_tokens: maxTokens,
          thinking: { type: effort === "none" ? "disabled" : "enabled" },
          ...(effort !== "none" && { reasoning_effort: effort }),
          ...(tools?.length && { tools }), ...(practice && { response_format: { type: "json_object" } }),
          stream: !!stream, ...(stream && { stream_options: { include_usage: true } }),
        }),
      });
      if (!response.ok) {
        await response.body?.cancel();
        return res.status(response.status).json({ error: "模型请求失败" });
      }
      res.set("Content-Type", response.headers.get("content-type") || "application/json");
      res.set("Cache-Control", "no-store, no-transform");
      res.flushHeaders();
      await pipeline(Readable.fromWeb(response.body), res);
    } catch (err) {
      if (!res.headersSent && !res.destroyed)
        res.status(err.name === "TimeoutError" ? 504 : 502).json({ error: "模型连接中断" });
      else res.destroy();
    }
  };
}
