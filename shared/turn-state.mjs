export function emptyTurn(created = Date.now()) {
  return { parts: [], step: 0, phase: "preparing", since: created, lastEventAt: created };
}

// A model step can cover several lesson steps, or skip some entirely. Locate
// the narrated step by its binding in the current paragraph, never by count.
export function turnActivity(turn) {
  const parts = turn?.parts ?? [];
  const last = parts.at(-1);
  let running, figure, hasText = false;
  for (const part of parts) {
    if (part.kind === "text" && part.text?.trim()) hasText = true;
    for (const tool of part.tools ?? []) {
      if (tool.status === "running") running = tool;
      if (tool.details?.artifact) figure = tool.details.artifact;
    }
  }
  const guide = turn?.canvasGuides?.[figure];
  let phase = turn?.phase ?? "preparing";
  let step;
  if (turn?.outcome) {
    phase = turn.outcome;
    running = undefined;
  } else if (running) {
    phase = "tool";
  } else if (phase === "writing") {
    if (last?.complete) phase = guide?.pending ? "linking" : "finishing";
    else if (turn.figurePhase === "interpreting" || turn.figurePhase==="supplementRetry") phase = "supplement";
    else if (last?.text && guide?.steps?.length) {
      const boundary = last.text.lastIndexOf("\n\n");
      const paragraph = boundary < 0 ? last.text : last.text.slice(boundary + 2);
      const cue = paragraph.match(/^\s*\[看图\]\(#canvas-([a-z0-9-]{1,75})\)/i)?.[1];
      const index = cue && guide.steps.findIndex(s=>s.bindings?.includes(cue));
      if (index >= 0) step = index + 1;
    }
  } else {
    const context = turn?.modelPhase || turn?.figurePhase;
    if (context === "recovering" ||
        (phase === "reasoning" && context && !["waiting","preparing"].includes(context)))
      phase = context;
  }
  return { phase, step, running, figure, guide, hasText };
}

export function applyTurnEvent(turn, event) {
  if (turn.outcome) return turn;
  const next = reduceEvent(turn,event);
  // Heartbeats and diagnostic timings do not advance visible work. A token,
  // an outline or a model progress signal does, even within the same phase.
  if (next !== turn && Number.isFinite(event.at)) next.lastEventAt = event.at;
  return next;
}

function reduceEvent(turn, event) {
  switch (event.type) {
    case "phase":
      return { ...turn, phase: event.phase, modelPhase:event.phase, since: event.at, progress:0,
        figurePhase:["guiding","interpreting","supplementRetry"].includes(event.phase)?event.phase:undefined };
    case "coverage":
      return {
        ...turn,
        coverage: {
          covered: event.covered,
          total: event.total,
          name: event.name,
        },
      };
    case "source-index":
      return { ...turn, sources: event.items };
    case "model-step": {
      const phase = event.repair ? "repairing" : event.planCanvas ? "building" : event.canvasAnswer ? "explaining"
        : event.final ? "synthesizing" : "waiting";
      return {
        ...turn,
        step: event.step,
        figurePhase:undefined,
        phase,
        modelPhase: phase === "synthesizing" && turn.phase === "recovering" ? "recovering" : phase,
        since: event.at,
        progress: 0,
      };
    }
    case "model-progress":
      return { ...turn, progress: event.at };
    case "canvas-lesson":
      return { ...turn, canvasGuides: { ...turn.canvasGuides, [event.artifact]: {
        pending: event.pending, steps: event.steps,
      } } };
    case "reasoning":
      return { ...turn, phase: "reasoning" };
    case "text":
    case "answer": {
      const id = "text:" + turn.step;
      const prev = turn.parts.at(-1);
      const text =
        event.type === "answer"
          ? event.text
          : (prev?.id === id ? prev.text : "") + event.text;
      const part = { kind: "text", id, text, ...(event.type === "answer" && { complete: true }) };
      const parts =
        prev?.id === id
          ? [...turn.parts.slice(0, -1), part]
          : [...turn.parts, part];
      return { ...turn, parts, phase: "writing", modelPhase:undefined };
    }
    case "tool-start":
    case "tool-progress":
    case "tool-end": {
      const parts = [...turn.parts];
      const index = parts.findIndex((p) =>
        p.tools?.some((tool) => tool.id === event.id),
      );
      const group =
        index === -1
          ? parts.at(-1)?.kind === "tools"
            ? parts.at(-1)
            : null
          : parts[index];
      const { type, seq, ...fields } = event;
      const incoming =
        type === "tool-start"
          ? { ...fields, started: fields.at, status: "running" }
          : fields;
      const existing = group?.tools.some((tool) => tool.id === event.id);
      const tools = existing
        ? group.tools.map((tool) =>
            tool.id === event.id ? { ...tool, ...incoming } : tool,
          )
        : [...(group?.tools || []), incoming];
      const part = {
        kind: "tools",
        id: group?.id ?? "tools:" + event.id,
        tools,
      };
      if (group) parts[index === -1 ? parts.length - 1 : index] = part;
      else parts.push(part);
      const detail = event.type === "tool-end" ? event.details : null;
      let sources = turn.sources;
      if (detail?.sources || detail?.papers) {
        const byKey = new Map(
          (sources || []).map((source) => [source.key, source]),
        );
        for (const source of [
          ...(detail.sources || []),
          ...(detail.papers || []),
        ])
          byKey.set(source.key, source);
        sources = [...byKey.values()];
      }
      return {
        ...turn,
        parts,
        sources,
        phase: parts.some(p=>p.tools?.some(t=>t.status==="running")) ? "tool" : "working",
        modelPhase:undefined,
        figurePhase:undefined,
        progress:0,
        since: event.at,
      };
    }
    case "finished":
      return {
        ...turn,
        outcome: event.status,
        ...(event.receipt && {receipt:event.receipt}),
        reason: event.reason,
        ended: event.at,
        parts: turn.parts.map((part) =>
          part.kind !== "tools"
            ? part
            : {
                ...part,
                tools: part.tools.map((tool) =>
                  tool.status !== "running"
                    ? tool
                    : {
                        ...tool,
                        status: "interrupted",
                        at: event.at,
                      },
                ),
              },
        ),
      };
    default:
      return turn;
  }
}
