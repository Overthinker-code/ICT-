import { validExercise } from "./tools.mjs";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { readCompletion } from "./stream.mjs";
import { invoke } from "./agent.mjs";

if (process.env.MAAS_ENV_FILE) process.loadEnvFile(process.env.MAAS_ENV_FILE);

const maasKey = process.env.MAAS_API_KEY;
const hasWorkflow = !!(process.env.AGENTARTS_URL && process.env.AGENTARTS_KEY);
export const provider =
  process.env.MODEL_PROVIDER ||
  (maasKey ? "maas" : hasWorkflow ? "agentarts" : "offline");
export const modelId = process.env.MAAS_MODEL || "deepseek-v4.1-flash-1017";
if (!["maas", "agentarts", "agentarts-sdk", "offline"].includes(provider))
  throw Error("MODEL_PROVIDER 无效");
if (provider === "maas" && !maasKey) throw Error("MaaS 模式缺少 MAAS_API_KEY");
if (provider === "agentarts" && !hasWorkflow)
  throw Error("AgentArts 模式缺少工作流地址或凭证");
const sdkURL = process.env.AGENTARTS_RUNTIME_URL;
const localSdk =
  sdkURL &&
  ["127.0.0.1", "localhost", "[::1]"].includes(new URL(sdkURL).hostname);
const runtimeKey = localSdk
  ? process.env.HUIYU_LOCAL_TOKEN || process.env.WHATIF_LOCAL_TOKEN
  : process.env.AGENTARTS_KEY;
if (
  provider === "agentarts-sdk" &&
  (!sdkURL ||
    !runtimeKey ||
    (!localSdk && new URL(sdkURL).protocol !== "https:"))
)
  throw Error("AgentArts SDK 缺少有效地址或凭证");
export const supportsEffort =
  ["maas", "agentarts-sdk"].includes(provider) &&
  modelId === "deepseek-v4.1-flash-1017";
export const runtimeLabel = {
  maas: modelId === "deepseek-v4.1-flash-1017" ? "DeepSeek Flash" : modelId,
  agentarts: "AgentArts",
  "agentarts-sdk": localSdk ? "AgentArts · 本地" : "AgentArts · 云端",
  offline: "本地工作台",
}[provider];
const guide = readFileSync(
  new URL("../runtime/tutor.txt", import.meta.url),
  "utf8",
).trim();

function makeFunctions(menu) {
  const entries = new Map();
  for (const tool of menu) {
    const readable = tool.name.replace(/[^\w-]/g, "_").slice(0, 43);
    const suffix = createHash("sha256")
      .update(JSON.stringify([tool.server, tool.name]))
      .digest("hex")
      .slice(0, 14);
    entries.set(readable + "_" + suffix, tool);
  }
  return entries;
}

export function createTurn(context) {
  if (provider === "agentarts")
    return (observations, { final, note } = {}) =>
      invoke({
        ...context,
        observations,
        tools: final ? [] : context.tools,
        finalNote: note,
      });
  if (!["maas", "agentarts-sdk"].includes(provider))
    throw Error("没有配置模型");
  return maasTurn(context);
}

export function maasTurn(
  {
    sessionId,
    query,
    history,
    memory,
    project,
    tools,
    instructions = "",
    effort = "none",
    image = null,
    images = [],
    sources = null,
    reading = null,
    verifiedPapers = [],
    sourceMenu = [],
    emit,
    signal,
  },
  fetcher = fetch,
) {
  const base = new URL(
    process.env.MAAS_BASE_URL || "https://api.modelarts-maas.com/openai/v1",
  );
  if (
    base.protocol !== "https:" &&
    !(
      base.protocol === "http:" &&
      ["localhost", "127.0.0.1", "[::1]"].includes(base.hostname)
    )
  )
    throw Error("MaaS 地址需要 HTTPS");
  const endpoint = base.href.replace(/\/$/, "") + "/chat/completions";
  const practice = /可评分|自测题|出[一两]?道|出.{0,8}变式|等我作答/.test(
    query,
  );
  const functions = makeFunctions(tools);
  const definitions = [...functions]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([name, t]) => ({
      type: "function",
      function: {
        name,
        description: t.server + " / " + (t.description || t.name),
        parameters: t.inputSchema,
      },
    }));
  const messages = [
    { role: "system", content: guide },
    ...history.map(({ role, body, image }) => ({
      role,
      content: image
        ? [
            { type: "text", text: body },
            { type: "image_url", image_url: { url: image } },
          ]
        : body,
    })),
  ];
  const prompt =
    memory.length || project || instructions || sources || verifiedPapers.length
      ? JSON.stringify({
          question: query,
          project,
          learner_context: memory,
          ...(sources && {
            source_passages: sources,
            source_catalog: sourceMenu,
            ...(reading && { document_coverage: reading }),
          }),
          ...(verifiedPapers.length && { verified_papers: verifiedPapers }),
          instructions,
        })
      : query;
  messages.push({
    role: "user",
    content:
      image || images.length
        ? [
            { type: "text", text: prompt },
            ...[image, ...images]
              .filter(Boolean)
              .map((url) => ({ type: "image_url", image_url: { url } })),
          ]
        : prompt,
  });
  const initial = messages.slice();
  let observed = 0;
  return async (observations, { final, note } = {}) => {
    for (const result of observations.slice(observed)) {
      messages.push({
        role: "tool",
        tool_call_id: result.callId,
        content: JSON.stringify({
          summary: result.summary,
          has_view: result.has_view,
        }),
      });
    }
    observed = observations.length;
    // The final read uses the cited evidence directly. Replaying every planning
    // message would resend both the long tool transcript and hidden reasoning.
    const finalMessages = () => {
      if (!reading) return [...messages, { role: "user", content: note }];
      const unique = [
        ...new Map(
          observations.filter((o) => !o.error).map((o) => [o.summary, o]),
        ).values(),
      ];
      const evidence = unique.flatMap((o) => {
        try {
          const items = JSON.parse(o.summary);
          if (Array.isArray(items))
            return items.map((item) => ({
              ...item,
              ...(item.excerpt && { excerpt: item.excerpt.slice(0, 1050) }),
            }));
        } catch {}
        return [
          { tool: o.tool, summary: String(o.summary || "").slice(0, 1000) },
        ];
      });
      return [
        ...initial,
        {
          role: "user",
          content: JSON.stringify({
            instructions:
              note +
              " 请直接给一份结构清楚的中文精读，控制在约 1500–2200 字，优先保留方法、关键实验与 3–5 篇最相关工作。",
            evidence: [...new Set(evidence.map((o) => JSON.stringify(o)))]
              .slice(0, 45)
              .map((entry) => JSON.parse(entry)),
          }),
        },
      ];
    };
    const body = {
      model: modelId,
      messages: final ? finalMessages() : messages,
      stream: false,
      ...(practice && { response_format: { type: "json_object" } }),
      thinking: { type: "disabled" },
      max_tokens: 2048,
    };
    if (
      !final &&
      definitions.length &&
      (!practice || /画布|可视化|交互/.test(query))
    )
      body.tools = definitions;
    if (effort !== "none") {
      body.thinking.type = "enabled";
      body.reasoning_effort = effort;
      body.max_tokens = 8192;
    }
    if (reading) {
      body.max_tokens = effort === "none" ? 4096 : 12288;
    }
    if (emit) {
      body.stream = true;
      body.stream_options = { include_usage: true };
    }
    const sdk = provider === "agentarts-sdk";
    let visibleText = "",
      usedFallback = false;
    async function request(effectiveEffort, timeoutMs) {
      const startup = new AbortController();
      const timer =
        reading && final && effectiveEffort === "max" && emit
          ? setTimeout(
              () =>
                startup.abort(
                  new DOMException("等待首段正文超时", "TimeoutError"),
                ),
              45000,
            )
          : null;
      timer?.unref();
      const deadline = AbortSignal.any([
        AbortSignal.timeout(timeoutMs),
        startup.signal,
      ]);
      try {
        const requestBody = { ...body };
        if (effectiveEffort !== "none")
          requestBody.reasoning_effort = effectiveEffort;
        const res = await fetcher(sdk ? sdkURL : endpoint, {
          method: "POST",
          redirect: "error",
          headers: {
            "Content-Type": "application/json",
            Authorization: "Bearer " + (sdk ? runtimeKey : maasKey),
            ...(sdk && { "x-hw-agentarts-session-id": sessionId }),
          },
          body: JSON.stringify(
            sdk
              ? {
                  messages: body.messages.slice(1),
                  ...(reading && { long_reading: true }),
                  effort: effectiveEffort,
                  stream: !!emit,
                  practice,
                  tools: body.tools,
                }
              : requestBody,
          ),
          signal: signal ? AbortSignal.any([signal, deadline]) : deadline,
        });
        if (!res.ok)
          throw Error(
            (sdk ? "AgentArts Runtime" : "MaaS") + " HTTP " + res.status,
          );
        return res.headers.get("content-type")?.includes("text/event-stream")
          ? await readCompletion(res, (event) => {
              if (!practice && event.type === "text") {
                clearTimeout(timer);
                visibleText += event.text;
              }
              if (!practice || event.type !== "text") emit?.(event);
            })
          : await res.json();
      } finally {
        clearTimeout(timer);
      }
    }
    let packet;
    try {
      try {
        packet = await request(effort, reading && final ? 125000 : 95000);
      } catch (error) {
        signal?.throwIfAborted();
        if (
          !reading ||
          !final ||
          visibleText ||
          effort !== "max" ||
          !["TimeoutError", "AbortError"].includes(error.name)
        )
          throw error;
        emit?.({ type: "retry-synthesis" });
        usedFallback = true;
        packet = await request("high", 100000);
      }
    } catch (error) {
      signal?.throwIfAborted();
      if (!reading || !final || !visibleText.trim()) throw error;
      return {
        calls: [],
        text:
          visibleText.trim() +
          "\n\n连接在回答完成前中断，上方已保留，可以继续追问。",
      };
    }
    const choice = packet.choices?.[0],
      msg = choice?.message;
    if (
      !msg ||
      (choice.finish_reason === "length" &&
        (practice ||
          !reading ||
          !msg.content?.trim() ||
          msg.tool_calls?.length))
    )
      throw Error("MaaS 回答为空或超过长度限制，请缩小问题范围");
    let text = typeof msg.content === "string" ? msg.content.trim() : "";
    if (usedFallback && text && !practice)
      text += "\n\n最高强度模型等待超时，上面的整理使用高强度完成。";
    if (choice.finish_reason === "length")
      text += "\n\n本轮输出已达到长度上限。可以继续追问未讲完的部分。";
    const native = msg.tool_calls ?? [];
    if (!Array.isArray(native)) throw Error("MaaS 工具请求格式错误");
    const ids = new Set();
    const calls = native.map((c) => {
      const entry = functions.get(c.function?.name);
      if (
        !entry ||
        c.type !== "function" ||
        typeof c.id !== "string" ||
        !c.id ||
        ids.has(c.id)
      )
        throw Error("MaaS 返回了无效的工具调用");
      ids.add(c.id);
      let args;
      try {
        args = JSON.parse(c.function.arguments);
      } catch {
        throw Error("MaaS 工具参数不是有效 JSON");
      }
      if (!args || typeof args !== "object" || Array.isArray(args))
        throw Error("MaaS 工具参数需要对象");
      return {
        id: c.id,
        server: entry.server,
        name: entry.name,
        arguments: args,
      };
    });
    if (calls.length) {
      messages.push({
        role: "assistant",
        content: msg.content || null,
        tool_calls: native,
        ...(typeof msg.reasoning_content === "string" && {
          reasoning_content: msg.reasoning_content,
        }),
      });
      return { calls, text: "", usage: packet.usage };
    }
    if (!text) throw Error("MaaS 返回空回答");
    const fenced = text.match(/```(?:json)?\s*(\{[\s\S]*?\})\s*```/i);
    if (practice || text.startsWith("{") || fenced) {
      let envelope;
      try {
        envelope = JSON.parse(fenced?.[1] || text);
      } catch {}
      if (
        typeof envelope?.reply === "string" &&
        envelope.reply.trim() &&
        (envelope.exercise || envelope.topic)
      ) {
        if (practice && !validExercise(envelope.exercise))
          throw Error("练习格式不完整，请重试");
        return {
          calls,
          text: envelope.reply,
          exercise: envelope.exercise,
          topic: envelope.topic,
          usage: packet.usage,
        };
      }
      if (practice) throw Error("模型未生成可评分的练习，请重试");
    }
    return { calls, text, usage: packet.usage };
  };
}
