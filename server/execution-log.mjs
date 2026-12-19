import { AsyncLocalStorage } from "node:async_hooks";

// Store counts and timings, never prompts, session identifiers, addresses,
// headers or raw provider responses. Concurrent lessons may share a process
// but never share a recorder. A new run gets its own record on resumption.
const owner = new AsyncLocalStorage();
const channels = new Set(["workload", "direct", "sdk", "hostedMcp", "localMcp", "mcp"]);
const measured = new Set([
  "graph_vision",
  "graph_readings",
  "stage_check",
  "visual_plan",
  "architecture-plan",
]);
const metric = (ms) => Number.isFinite(ms) && ms >= 0 && ms <= 86400000;

// For a model call this observes the transport (response headers), not full
// generation. A successful HTTP response may still yield a partial answer.
// MCP results arrive after the application-level tool response.
export async function recordInvocation(channel, send) {
  const active = owner.getStore();
  if (!active || !channels.has(channel)) return send();
  const count = (active[channel] ??= { requested: 0, responded: 0 });
  count.requested++;
  const response = await send();
  if (
    channel === "workload" || channel === "direct" || channel === "sdk"
      ? response?.ok
      : response && !response.isError
  )
    count.responded++;
  return response;
}

export function observeLesson(created) {
  const invocations = {},
    phases = {},
    elapsed = {};
  function observe(event) {
    if (event.type === "turn-timing" && measured.has(event.stage) && metric(event.duration)) {
      phases[event.stage] = (phases[event.stage] ?? 0) + Math.round(event.duration);
    }
    const ms = event.at - created;
    if (!metric(ms)) return;
    if (event.type === "tool-end" && event.view && event.details?.artifact) elapsed.canvas ??= ms;
    if ((event.type === "text" || event.type === "answer") && event.text?.trim()) elapsed.text ??= ms;
  }
  return {
    run: (work) => owner.run(invocations, work),
    observe,
    finish(at) {
      if (!Object.keys(invocations).length && elapsed.canvas == null && !Object.keys(phases).length) return;
      return {
        phases: { ...phases },
        invocations: structuredClone(invocations),
        ...elapsed,
        ...(metric(at - created) && { total: at - created }),
      };
    },
  };
}
