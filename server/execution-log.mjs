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
  "scene_review",
  "narration_check",
  "scene_spec",
  "scene_solution",
  "scene_foundation",
  "scene_repair",
  "stage_rebuild",
  "visual_plan",
  "architecture-plan",
  "figure-narration",
  "figure-guide",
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
  const steps=[];
  const invocations = {},
    phases = {},
    elapsed = {};
  function observe(event) {
    if (event.type === "turn-timing" && measured.has(event.stage) && metric(event.duration)) {
      phases[event.stage] = (phases[event.stage] ?? 0) + Math.round(event.duration);
    }
    if(event.type==="turn-timing" && ["model","scene_solution","scene_foundation","scene_repair","figure-guide","figure-narration","scene_review","narration_check"].includes(event.stage)
       && metric(event.duration) && steps.length<16) {
      const step={stage:event.stage,duration:Math.round(event.duration)};
      for(const key of ["calls","firstReasoningMs","firstTextMs","attempts","outputTokens","tokenLimit","solutionWait","menuSize","probes","lawChecks","lawMismatches","measurements","constraintChecks","constraintFailures","patchCount","claims","conflicts","rechecked","remaining"])
        if(metric(event[key]))step[key]=Math.round(event[key]);
      if(["compiled","algebra","length","stop","tool_calls","reasoning-deadline","invalid-tool","failed","timeout","consistent","semantic-only","model-agreement","sampled","disputed","unavailable","conflict","corrected","unverified"].includes(event.finish))
        step.finish=event.finish;
      if (event.stage === "model" || event.stage === "scene_solution") {
        if (["none", "low", "high", "max"].includes(event.effort)) step.effort = event.effort;
        if (event.continuation === true) step.continuation = true;
        if (["reasoning-silence", "request-timeout", "gateway", "stream-interrupted"].includes(event.endCause))
          step.endCause = event.endCause;
      }
      steps.push(step);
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
        ...(steps.length && {steps:structuredClone(steps)}),
        invocations: structuredClone(invocations),
        ...elapsed,
        ...(metric(at - created) && { total: at - created }),
      };
    },
  };
}
