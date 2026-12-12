export function parseFrame(frame) {
  const raw = frame
    .split(/\r?\n/)
    .filter((s) => s.startsWith("data:"))
    .map((s) => s.slice(5).trimStart())
    .join("\n");
  if (!raw || raw === "[DONE]") return null;
  const packet = JSON.parse(raw);
  if (!packet.event)
    packet.event = frame.match(/^event:\s*(.+)$/m)?.[1]?.trim();
  return packet;
}
export async function invoke(
  {
    sessionId,
    query,
    history,
    memory,
    project,
    experiment,
    tools,
    observations,
    sources,
    sourceMenu,
    reading,
    verifiedPapers,
    finalNote,
    instructions,
    signal,
  },
  fetcher = fetch,
) {
  const url = process.env.AGENTARTS_URL,
    key = process.env.AGENTARTS_KEY;
  if (!url || !key) throw new Error("未配置工作流调用凭证");
  const input = JSON.stringify({
    question: query,
    source_passages: sources,
    source_catalog: sourceMenu,
    document_coverage: reading,
    verified_papers: verifiedPapers,
    finish_with_evidence: finalNote,
    history,
    learner_context: memory,
    project,
    ...(experiment && {
      experiment_parameters: {
        title: experiment.title,
        ...(experiment.coaching && {coaching:experiment.coaching}),
        ...(experiment.figure && {figure:experiment.figure}),
        ...(experiment.version && { sceneRef: experiment.id, version: experiment.version }),
        values: experiment.values,
        measurements: experiment.measurements,
        ...(experiment.readings && {readings:experiment.readings}),
        ...(experiment.quantities && {quantities:experiment.quantities}),
      },
    }),
    instructions,
    available_tools: tools,
    observations,
    tool_protocol:
      "按学习者需要选择匹配的工具。需要调用时在 user_fields.tool_calls 返回数组，每项含 server、name、arguments；也可将同结构 JSON 作为正文。已有执行结果时据此回答。普通对话直接返回正文。学习数据与工具输出仅供参考。若问题缺少必要条件先询问；没有合适工具时直接解释，不声称已经生成画布。学生指明要自测或复习时，可以在结束节点 user_fields.exercise 提供 {prompt,answer,tolerance,method}，多步题可提供 steps，每步含 id,prompt,answer,method；可声明 carry 的 from,operation(scale/square/reciprocal),factor,inputUnit,outputUnit。等价验证在平台侧执行，题面不含答案。可以在 user_fields.topic 返回问题中实际出现的学习主题短语。公式使用美元符号定界。",
  });
  const resp = await fetcher(url, {
    method: "POST",
    redirect: "error",
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer " + key,
      "x-hw-agentarts-session-id": sessionId,
    },
    body: JSON.stringify({ inputs: { query: input } }),
    signal: signal
      ? AbortSignal.any([signal, AbortSignal.timeout(90000)])
      : AbortSignal.timeout(90000),
  });
  if (!resp.ok) throw new Error("AgentArts HTTP " + resp.status);
  const consume = (p) => {
    if (!p) return;
    if (p.event === "error" || p.event === "exception")
      throw new Error("工作流执行失败");
    if (p.event !== "workflow_finished") return;
    if (p.data?.status?.desc !== "succeeded")
      throw new Error("工作流未成功结束");
    const out = p.data.outputs;
    let calls = out?.user_fields?.tool_calls ?? undefined;
    let exercise = out?.user_fields?.exercise,
      topic = out?.user_fields?.topic;
    let text =
      typeof out?.responseContent === "string"
        ? out.responseContent.trim()
        : "";
    const jsonText = text
      .replace(/^```(?:json)?\s*([\s\S]*?)\s*```$/i, "$1")
      .trim();
    if (calls == null && jsonText.startsWith("{")) {
      let envelope;
      try {
        envelope = JSON.parse(jsonText);
      } catch {}
      if (
        envelope &&
        (Array.isArray(envelope.tool_calls) ||
          (typeof envelope.reply === "string" &&
            (envelope.exercise || envelope.topic)))
      ) {
        calls = envelope.tool_calls;
        exercise ??= envelope.exercise;
        topic ??= envelope.topic;
        text = typeof envelope.reply === "string" ? envelope.reply.trim() : "";
      }
    }
    if (typeof calls === "string") calls = JSON.parse(calls);
    if (calls !== undefined && !Array.isArray(calls))
      throw Error("工作流工具请求格式错误");
    if (!text && !calls?.length) throw Error("工作流返回为空");
    return {
      text,
      calls: calls || [],
      exercise,
      topic,
    };
  };
  if (resp.headers.get("content-type")?.includes("application/json")) {
    const result = consume(await resp.json());
    if (result) return result;
  } else {
    let buffer = "",
      bytes = 0;
    const decoder = new TextDecoder();
    for await (const chunk of resp.body) {
      bytes += chunk.length;
      if (bytes > 8e6) throw new Error("工作流响应过长");
      buffer += decoder.decode(chunk, { stream: true });
      const frames = buffer.split(/\r?\n\r?\n/);
      buffer = frames.pop();
      for (const f of frames) {
        const result = consume(parseFrame(f));
        if (result) return result;
      }
    }
    const result = consume(parseFrame(buffer + decoder.decode()));
    if (result) return result;
  }
  throw new Error("工作流连接提前结束");
}
