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
  if (!response.ok || result.error)
    throw Object.assign(new Error(result.error || "请求失败"), {
      status: response.status,
    });
  return result;
}

export async function runEvents(id, cursor, signal, onEvent) {
  const response = await fetch(
    "/api/chat/runs/" + id + "/events?after=" + cursor,
    { signal },
  );
  if (!response.ok)
    throw Object.assign(new Error("暂时无法读取生成进度"), {
      status: response.status,
    });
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
        const event = JSON.parse(line);
        if (!Number.isSafeInteger(event.seq) || event.seq <= cursor) continue;
        if (event.seq !== cursor + 1) throw Error("生成进度需要重新连接");
        onEvent(event);
        cursor = event.seq;
        if (event.type === "finished") return event;
      }
      if (chunk.done) throw Error("生成进度连接已断开");
    }
  } finally {
    void reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}
