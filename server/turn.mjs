// Settle model requests by ID before advancing to the next step.
const maxSteps = 6;
const maxCalls = 18;
const perBatch = 8;
const terminalPrompt =
  "工具阶段已结束。基于已取得的原文、工具结果和有效引用直接完成用户要求。证据未覆盖的内容要明确说明，不得声称已读未读到的页面，也不得继续请求工具。";

function stable(value) {
  if (Array.isArray(value)) return value.map(stable);
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(
    Object.keys(value)
      .sort()
      .map((key) => [key, stable(value[key])]),
  );
}
function keyFor(call) {
  return JSON.stringify([call.server, call.name, stable(call.arguments)]);
}

export async function runTurn({
  next,
  execute,
  describe,
  emit,
  signal,
  reading = false,
}) {
  const observations = [],
    trace = [],
    results = [];
  const prior = new Map();
  let usage = null,
    count = 0;
  function metering(value) {
    const { prompt_tokens, completion_tokens, prompt_cache_hit_tokens } =
      value || {};
    if (
      !Number.isSafeInteger(prompt_tokens) ||
      !Number.isSafeInteger(completion_tokens)
    )
      return;
    usage ??= { input: 0, output: 0, requests: 0 };
    usage.input += prompt_tokens;
    usage.output += completion_tokens;
    usage.requests++;
    if (Number.isSafeInteger(prompt_cache_hit_tokens))
      usage.cachedInput = (usage.cachedInput || 0) + prompt_cache_hit_tokens;
  }
  let final = false;
  const toolSteps = reading ? 2 : maxSteps;
  for (let step = 1; step <= maxSteps + 1; step++) {
    signal.throwIfAborted();
    final ||= step > toolSteps || count >= maxCalls;
    emit?.({ type: "model-step", step, final });
    const response = await next(observations, {
      final,
      note: final ? terminalPrompt : "",
    });
    metering(response.usage);
    if (!response.calls.length) return { ...response, trace, results, usage };
    if (final) throw Error("上游忽略了收束指令，请重试本轮");
    if (response.calls.length > 64)
      throw Error("模型返回了异常数量的工具请求，请重试");
    let admitted = 0,
      advanced = false;
    for (const call of response.calls) {
      signal.throwIfAborted();
      const id = step + ":" + call.id;
      const action = {
        id,
        step,
        server: call.server,
        name: call.name,
        label: describe(call),
      };
      const key = keyFor(call);
      const readOnly = ["whatif.library", "whatif.literature"].includes(
        call.server,
      );
      let result = readOnly ? prior.get(key) : null;
      let status = "done";
      if (result) status = "cached";
      else if (admitted >= perBatch || count >= maxCalls) {
        status = "skipped";
        result = {
          summary:
            "本批其余请求已收束。请优先使用已取回的资料，合并页码后再补读关键页。",
          error: true,
        };
      } else {
        admitted++;
        count++;
        advanced = true;
        emit?.({ ...action, type: "tool-start" });
        try {
          result = await execute(call);
          if (result.error) status = "failed";
        } catch {
          signal.throwIfAborted();
          status = "failed";
          result = {
            summary: "工具未能完成请求。请用已有证据继续，必要时换一种方式。",
            error: true,
          };
        }
        signal.throwIfAborted();
        if (readOnly && !result.error) prior.set(key, result);
        if (!result.error) results.push(result);
      }
      const entry = { ...action, status, view: !!result.html };
      trace.push(entry);
      emit?.({ ...entry, type: "tool-end" });
      observations.push({
        callId: call.id,
        server: call.server,
        tool: call.name,
        summary: result.summary,
        has_view: !!result.html,
        error: !!result.error,
      });
    }
    final = !advanced || count >= maxCalls || step === toolSteps;
  }
  throw Error("资料整理未完成，请重试本轮");
}
