import { stageCompiler, onGrid } from "../labs/stage-model.mjs";
import { auditOperands, axisSamples, jointSamples } from "./plot-domain.mjs";

// Arrow endpoints in the mathematical model remain in authored units. A
// display gain is safe only for free vector tips, never for a construction
// point, a handle, or an endpoint used by another visible object.
const vectorLabel = /力|速度|速率|流速|风速|水流|气流|摩擦|force|velocity|speed|tension|weight|friction|^(?:[vF][0-9₀-₉ₓᵧxy]*)$/i;
const diagramLabel = /坐标|[轴弦]|位移|距离|路线|路径|方向标|axis|displacement|route/i;

export function vectorDisplayProbe(input) {
  const arrows = input.objects.filter(o => o.type === "arrow");
  if (arrows.length < 2) return;
  const used = new Set(input.points.filter(p => p.drag || p.dragY).map(p => p.id));
  const groups = new Map();
  for (const [index, o] of input.objects.entries()) {
    if (o.type === "arrow") {
      if (!groups.has(o.from)) groups.set(o.from, []);
      groups.get(o.from).push({ index, tip: o.to, label: o.label || "" });
    } else {
      used.add(o.to);
      used.add(o.at);
      if (Array.isArray(o.points)) for (const p of o.points) used.add(p);
    }
    used.add(o.from);
  }
  const byIndex = new Map();
  for (const group of groups.values()) {
    if (group.length < 2 || !group.some(o => vectorLabel.test(o.label))) continue;
    if (group.some(o => used.has(o.tip) || diagramLabel.test(o.label))) continue;
    // A calibrated cable group already has a common fit. A second gain
    // based on global bounds can push a short rope's arrow past its anchor.
    if (group.some(o => namedCable(input, input.objects[o.index]) && input.readings?.some(r =>
      r.label === o.label && newtons.test(r.unit)))) continue;
    const record = { indices: group.map(o => o.index), peak: 0 };
    for (const i of record.indices) byIndex.set(i, record);
  }
  if (!byIndex.size) return;

  // Reuse the audit sweep. One gain per group across the entire animation
  // preserves both relative magnitudes and changes over time (including 0).
  return {
    sample({objects}) {
      for (const o of objects) {
        const group = byIndex.get(o.index);
        if (!group) continue;
        const [a, b] = o.nodes;
        group.peak = Math.max(group.peak, Math.hypot(b.x-a.x,b.y-a.y));
      }
    },
    finish(bounds) {
      const span = Math.max(bounds.right-bounds.left, bounds.top-bounds.bottom);
      const result = [];
      for (const {indices, peak} of new Set(byIndex.values())) {
        if (peak > 0 && peak < span * 0.08)
          result.push({indices, gain: Math.min(1e6, span * 0.23 / peak)});
      }
      return result.length ? result : undefined;
    },
  };
}

// A labelled straight cable determines the *direction* at either end.
// A separately declared Newton readout supplies its magnitude. Never infer
// either from the screen side or from an arrow's initial orientation.
const tension = /(?:的)?(?:张力|拉力|\s+tension)$/i;
const gravity = /(?:重力|重量|^[\u4e00-\u9fff]{1,6}重|\bweight|\bgravity)$/i;
const newtons = /^(?:N|牛|牛顿)$/;
const unique = rows => rows.length === 1 ? rows[0] : undefined;
const words = s => String(s).match(/[A-Za-z]\w*/g) ?? [];

function freeTip(input, arrow) {
  const tip = input.points.find(p => p.id === arrow.to);
  if (!tip || tip.x == null || tip.y == null || tip.drag != null || tip.dragY != null) return;
  // Reject any consumer, including derived coordinates, measurement endpoints,
  // constraints and a second arrow pointing to this same tip.
  const symbols = new Set([tip.id, tip.id + "_x", tip.id + "_y"]);
  const used = v => typeof v === "string" ? words(v).some(k => symbols.has(k))
    : v && typeof v === "object" && Object.entries(v).some(([k, value]) =>
      !(v === tip && k === "id" || v === arrow && k === "to" || k === "label") && used(value));
  if (!used(input)) return tip;
}

function namedCable(input, arrow) {
  if (typeof arrow.label !== "string" || !tension.test(arrow.label)) return;
  const name = arrow.label.replace(tension, "").trim();
  if (!name) return;
  const cable = unique(input.objects.filter(o => ["line", "rope"].includes(o.type) &&
    o.label === name && (o.from === arrow.from || o.to === arrow.from)));
  if (!cable || cable.show != null || cable.tangentTo ||
      cable.type === "line" && !/绳|索|缆|rope|cable|string/i.test(name)) return;
  return cable.from === arrow.from ? cable.to : cable.from;
}

function bindGroup(input, arrows) {
  const forces = [], cables = [];
  for (const a of arrows) {
    const tip = freeTip(input, a);
    if (!tip || typeof a.label !== "string" || a.show != null) return;
    const rows = input.readings.filter(r => r.label === a.label);
    const r = unique(rows);
    if (rows.length && (!r || !newtons.test(r.unit) || r.expr == null)) return;
    if (a.readout != null && (!r || a.readout !== r.key)) return;
    const force = { tip, key: r?.key, scalar: r?.expr };
    if (tension.test(a.label)) {
      force.anchor = namedCable(input,a);
      if (!r || !force.anchor || cables.some(f => f.anchor === force.anchor)) return;
      cables.push(force);
    } else if (!gravity.test(a.label)) return;
    forces.push(force);
  }
  if (!cables.length || forces.length - cables.length > 1) return;
  const inferred = forces.find(f => !f.key);
  if (inferred) {
    // No weight readout: require an explicit vertical equilibrium equation
    // naming every tension. Recompute BOTH components below before using it.
    const ids = new Set([...(input.values ?? []), ...input.controls.filter(c => newtons.test(c.unit))].map(v => v.key));
    const matches = (input.checks ?? [])
      .filter(c => (c.op ?? "eq") === "eq" && /竖直|垂直|vertical/i.test(c.label) && /平衡|balance|equilibrium/i.test(c.label))
      .flatMap(c => [[c.left,c.right],[c.right,c.left]])
      .filter(([k, expr]) => ids.has(k) && cables.every(f =>
        words(expr).some(v => v === f.key || v === f.scalar)));
    if (matches.length !== 1) return;
    inferred.key = matches[0][0];
    if (input.readings.some(r => (r.key === inferred.key || r.expr === inferred.key) &&
        r.unit && !newtons.test(r.unit))) return;
  }
  return {origin: arrows[0].from, forces, inferred};
}

function* observations(model) {
  const entries = model.controls.map(c => [c.key,c]);
  auditOperands(model.operands, entries.filter(([,c]) => !c.discrete), model.defaults);
  yield model.probeState();
  for (const [k,c] of entries) {
    for (const v of axisSamples(c, entries.length))
      yield model.probeState({...model.defaults, [k]: c.discrete ? onGrid(c,v) : v});
  }
  for (const state of jointSamples(entries, model.defaults).states) {
    for (const [k,c] of entries) if (c.discrete) state[k] = onGrid(c,state[k]);
    yield model.probeState(state);
  }
}

function tensionScale({origin,forces,inferred}, frames) {
  let scale, wrong = false, fit = Infinity;
  for (const {vars,points} of frames) {
    const p = points[origin];
    let x = 0, y = 0, sum = 0;
    for (const {tip,anchor,key} of forces) {
      const f = vars[key], end = points[tip.id];
      if (!(f >= 0)) return;
      let u = 0, v = -1;
      if (anchor) {
        const dx = points[anchor].x - p.x, dy = points[anchor].y - p.y;
        const length = Math.hypot(dx,dy);
        if (!(length > 0)) return;
        u = dx / length; v = dy / length;
        if (f > 0) fit = Math.min(fit, 0.48 * length / f);
      }
      x += u*f; y += v*f; sum += f;
      const dx = end.x - p.x, dy = end.y - p.y;
      if (f > 0) scale ??= Math.hypot(dx,dy) / f;
      const size = f * (scale ?? 0);
      if (f > 0 && !size || Math.hypot(dx - u*size, dy - v*size) > 1e-7*Math.max(size, 1e-10)) wrong = true;
      if (!anchor && (dy >= 0 || Math.abs(dx) > -dy * 1e-7)) return;
    }
    if (inferred && Math.hypot(x,y) > 1e-7*sum) return;
  }
  if (wrong && fit > 0 && Number.isFinite(fit)) return Number(fit.toPrecision(10));
}

export function repairTensionVectors(input) {
  if (!input.points || !input.objects || !input.controls || !input.readings || input.system ||
      !input.objects.some(o => o.type === "arrow" && tension.test(o.label))) return;
  const arrows = input.objects.filter(o => o.type === "arrow");
  const replacements = new Map();
  let model;
  for (const origin of new Set(arrows.map(a => a.from))) {
    const local = arrows.filter(a => a.from === origin);
    if (local.length < 2) continue;
    let gain, group;
    try {
      group = bindGroup(input, local);
      if (!group) continue;
      model ??= stageCompiler({...input,driver:input.driver ?? input.controls[0]?.key});
      gain = tensionScale(group, observations(model));
    } catch {
      // Do not erase invalid formulas. Leave the original for the normal
      // diagnostic and directed repair path.
      continue;
    }
    if (!gain) continue;
    const edits = group.forces.map(({tip,key,anchor}) => {
      const x = origin+"_x", y = origin+"_y", size = gain+"*"+key;
      if (!anchor) return {tip, x, y:y+"-"+size};
      const dx = "("+anchor+"_x-"+x+")", dy = "("+anchor+"_y-"+y+")";
      const factor = "*"+size+"/hypot("+dx+","+dy+")";
      return {tip, x:x+"+"+dx+factor, y:y+"+"+dy+factor};
    });
    if (edits.some(e => e.x.length > 220 || e.y.length > 220)) continue;
    for (const {tip,x,y} of edits) replacements.set(tip.id,{x,y});
  }
  return replacements.size ? replacements : undefined;
}
