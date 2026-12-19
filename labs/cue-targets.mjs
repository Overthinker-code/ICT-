const named = value => typeof value === "string" && !!value.trim();
const index = value => Number.isSafeInteger(value) && value >= 0;
const spatial = action => ["edge", "face", "measure"].includes(action?.kind);

function identity(action) {
  const { kind, key, label, occurrence } = action ?? {};
  if ((kind === "edge" || kind === "face") && index(action.index)) return kind + ":" + action.index;
  if ((kind === "measure" || kind === "plot") && named(key)) return kind + ":" + key;
  if (kind === "event" && named(label) && index(occurrence)) return "event:" + occurrence + ":" + label;
}

// The spatial renderer can highlight up to six objects. Chapter and timeline
// renderers accept exactly one target and may otherwise silently take the first.
export function validCue(actions, scope) {
  if (!Array.isArray(actions) || !actions.length || actions.length > 6) return false;
  const ids = actions.map(identity);
  if (ids.includes(undefined) || new Set(ids).size !== ids.length) return false;
  if (actions.length > 1 && !actions.every(spatial)) return false;
  if (scope?.kind === "spatial" && !actions.every(spatial)) return false;
  if (scope?.kind === "trajectory" && actions[0].kind !== "event") return false;
  if (["plot", "widget"].includes(scope?.kind) && actions[0].kind !== "plot") return false;
  if (!scope?.targets) return true;
  const allowed = new Set(scope.targets.map(identity));
  return ids.every(id => allowed.has(id));
}

export function sameFocus(actions, focused) {
  return validCue(actions) && validCue(focused) && actions.length === focused.length &&
    actions.every(a => focused.some(b => identity(a) === identity(b)));
}

// null means that the message did not report the relevant view.
export function cueEvidence(actions, scope, report) {
  if (report?.valid === false || !validCue(actions, scope)) return false;
  const [action] = actions;
  const camera = report?.camera;
  if (spatial(action)) {
    if (camera?.kind !== "spatial") return null;
    return sameFocus(actions, camera.lessonFocus) && actions.every(target =>
      target.kind !== "measure" || Number.isFinite(report.measurements?.[target.key]));
  }
  if (scope?.kind === "plot")
    return camera?.kind === "plot" ? camera.focus === action.key : null;
  if (scope?.kind === "trajectory") {
    const view = report?.trackState, events = report?.trajectory?.events;
    if (!view || !Array.isArray(events)) return null;
    return Number.isFinite(view.time) && view.time >= 0 && identity(view.focus) === identity(action) &&
      events.filter(label => label === action.label).length > action.occurrence;
  }
  // Older physics renderers resolve the occurrence in the frame and report
  // the resulting clock reading, without a trajectory catalog.
  if (action.kind === "event") {
    if (report?.trackState?.focus && identity(report.trackState.focus) !== identity(action)) return false;
    return Number.isFinite(report?.measurements?.t) || Number.isFinite(report?.trackState?.time) ? true : null;
  }
  if (scope?.kind === "widget" && report?.values && typeof report.values === "object") return true;
  return null;
}

// Arm only after the addressed frame has received this ticket. Some canvases
// report synchronously before ACK, while plots report on the next draw frame.
export function cueReceipt(ticket, actions, scope, step) {
  const valid = validCue(actions, scope);
  const needsEvidence = valid && (spatial(actions[0]) || actions[0].kind === "event" || ["plot", "widget"].includes(scope?.kind));
  let started = false, acknowledged = false, hit = false, done = false;
  const finish = applied => { done = true; return applied; };
  return message => {
    if (done) return null;
    if (!valid || message?.type === "learning:render-error") return finish(false);
    if (message?.type === "learning:cue-start" && message.ticket === ticket) started = true;
    if (message?.type === "learning:cue-result" && message.ticket === ticket) {
      if (message.applied !== true) return finish(false);
      if (started) acknowledged = true;
    }
    if (!started) return null;
    if (message?.type === "learning:config") {
      if (message.valid === false) return finish(false);
      const evidence = cueEvidence(actions, scope, message);
      if (evidence !== null) hit = evidence;
    }
    if (scope?.kind === "widget" && message?.type === "learning:select-step") {
      // A lesson may omit or reorder the renderer's native chapters.
      // Check the requested plot key when available. Older widgets only
      // emit an index, in their original order.
      if (message.clear || (message.plotKey !== undefined && !named(message.plotKey))) return finish(false);
      if (message.plotKey === undefined && scope.targets && !scope.targets[message.index]) return finish(false);
      const key = message.plotKey ?? scope.targets?.[message.index]?.key;
      if (key !== undefined ? key !== actions[0].key : message.index !== step) return finish(false);
    }
    if (!acknowledged || (needsEvidence && !hit)) return null;
    return finish(true);
  };
}

// A native chapter index refers to the renderer's order. Narration can omit
// or reorder stages, so match by key whenever the renderer has a catalog.
export function selectedStep(steps, scope, { index:position, plotKey }) {
  if (!Array.isArray(steps)) return -1;
  if (plotKey !== undefined && !named(plotKey)) return -1;
  if (plotKey === undefined && (!index(position) || (scope?.targets && !scope.targets[position]))) return -1;
  const target = plotKey ?? scope?.targets?.[position]?.key;
  const selected = target === undefined ? position :
    steps.findIndex(step => step?.actions?.some(action => action?.kind === "plot" && action.key === target));
  const actions = steps[selected]?.actions;
  return validCue(actions, scope) && actions[0].kind === "plot" ? selected : -1;
}
