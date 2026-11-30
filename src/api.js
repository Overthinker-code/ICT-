export async function api(path, method = "GET", data) {
  const response = await fetch("/api/" + path, {
    method,
    headers: data ? { "Content-Type": "application/json" } : {},
    body: data ? JSON.stringify(data) : undefined,
  });
  if (response.status === 204) return null;
  const result = await response
    .json()
    .catch(() => ({ error: "工作台连接中断" }));
  if (!response.ok || result.error) throw new Error(result.error || "请求失败");
  return result;
}

export async function streamChat(request, onEvent, signal) {
  const response = await fetch("/api/chat", {
    method: "POST",
    signal,
    headers: {
      "Content-Type": "application/json",
      Accept: "application/x-ndjson",
    },
    body: JSON.stringify(request),
  });
  if (!response.ok) throw Error((await response.json()).error || "请求失败");
  const reader = response.body.getReader(),
    decoder = new TextDecoder();
  let buffer = "";
  try {
    while (true) {
      const chunk = await reader.read();
      buffer += decoder.decode(chunk.value, { stream: !chunk.done });
      const lines = buffer.split("\n");
      buffer = lines.pop();
      for (const line of lines) {
        if (!line) continue;
        const frame = JSON.parse(line);
        if (frame.type === "error") throw Error(frame.message);
        if (frame.type === "done") return frame.result;
        onEvent(frame);
      }
      if (chunk.done) throw Error("连接提前结束，请重试");
    }
  } finally {
    reader.releaseLock();
  }
}
