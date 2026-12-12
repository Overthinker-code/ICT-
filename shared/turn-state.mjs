export function emptyTurn(created = Date.now()) {
  return { parts: [], step: 0, phase: "preparing", since: created };
}

export function applyTurnEvent(turn, event) {
  switch (event.type) {
    case "phase":
      return { ...turn, phase: event.phase, since: event.at,
        figurePhase:["guiding","interpreting"].includes(event.phase)?event.phase:undefined };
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
    case "model-step":
      return {
        ...turn,
        step: event.step,
        figurePhase:undefined,
        phase: event.repair ? "repairing" : event.planCanvas ? "building" : event.canvasAnswer ? "explaining"
          : event.final ? "synthesizing" : "waiting",
        since: event.at,
        progress: 0,
      };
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
      return { ...turn, parts, phase: "writing" };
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
        phase: event.type === "tool-end" ? "working" : "tool",
        since: event.at,
      };
    }
    case "finished":
      return {
        ...turn,
        outcome: event.status,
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
