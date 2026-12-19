// Rebuild a single OpenAI-compatible completion while forwarding only learner-visible prose.
function canDisplay(text) {
  const start = text.trimStart();
  if (!start || start.startsWith("{")) return false;
  if (!start.startsWith("`")) return true;
  if (!start.includes("\n")) return false;
  return !/^```(?:json)?\s*\{/i.test(start) && !/^```json(?:\s|$)/i.test(start);
}
function interrupted(message) {
  return Object.assign(Error(message),{code:"MODEL_STREAM_INTERRUPTED"});
}
export async function readCompletion(
  response,
  emit,
  { progress, signal, onStructuredText } = {},
) {
  const decoder = new TextDecoder(),
    calls = new Map();
  let buffer = "",
    content = "",
    reasoning = "",
    visible = false,
    finish = null,
    usage,
    total = 0;
  function frame(raw) {
    const data = raw
      .split("\n")
      .filter((s) => s.startsWith("data:"))
      .map((s) => s.slice(5).trimStart())
      .join("\n")
      .trim();
    if (!data || data === "[DONE]") return;
    const packet = JSON.parse(data);
    if (packet.error) {
      if (/auth|permission|token|forbidden|invalid|denied|quota|^40[13]$/i.test(String(packet.error.code??packet.error.type??"")))
        throw Error("上游拒绝推理请求");
      throw interrupted("上游推理流中断");
    }
    usage = packet.usage || usage;
    const choice = packet.choices?.[0];
    if (!choice) return;
    finish = choice.finish_reason || finish;
    const delta = choice.delta || {};
    if (
      delta.reasoning_content?.trim() ||
      delta.content?.trim() ||
      delta.tool_calls?.length
    )
      progress?.();
    if (delta.reasoning_content) {
      if (!reasoning) emit({ type: "reasoning" });
      reasoning += delta.reasoning_content;
    }
    if (delta.content) {
      content += delta.content;
      if (onStructuredText) {
        onStructuredText(delta.content);
        return;
      }
      // Wait for the first nonblank character to distinguish a private exercise envelope.
      if (visible) emit({ type: "text", text: delta.content });
      else if (canDisplay(content)) {
        visible = true;
        emit({ type: "text", text: content });
      }
    }
    for (const t of delta.tool_calls || []) {
      const current = calls.get(t.index) || {
        id: "",
        type: "function",
        function: { name: "", arguments: "" },
      };
      current.id += t.id || "";
      current.function.name += t.function?.name || "";
      current.function.arguments += t.function?.arguments || "";
      calls.set(t.index, current);
    }
  }
  const reader = response.body.getReader();
  const cancel = () => {
    void reader.cancel().catch(() => {});
  };
  signal?.addEventListener("abort", cancel, { once: true });
  try {
    while (true) {
      signal?.throwIfAborted();
      let part;
      try { part=await reader.read(); }
      catch (error) {
        signal?.throwIfAborted();
        if(error?.name==="TypeError" || error?.name==="NetworkError" ||
           ["ECONNRESET","EPIPE","UND_ERR_SOCKET"].includes(error?.code)) throw interrupted("模型数据流连接已中断");
        throw error;
      }
      const { value: bytes, done } = part;
      if (done) break;
      total += bytes.length;
      if (total > 8e6) throw Error("推理流超过大小限制");
      buffer += decoder.decode(bytes, { stream: true });
      const frames = buffer.split(/\r?\n\r?\n/);
      buffer = frames.pop();
      for (const raw of frames) frame(raw);
    }
    signal?.throwIfAborted();
  } finally {
    signal?.removeEventListener("abort", cancel);
    cancel();
    reader.releaseLock();
  }
  frame(buffer + decoder.decode());
  if (!finish) throw interrupted("推理流提前结束");
  return {
    usage,
    choices: [
      {
        finish_reason: finish,
        message: {
          content,
          reasoning_content: reasoning,
          tool_calls: [...calls.values()],
        },
      },
    ],
  };
}
