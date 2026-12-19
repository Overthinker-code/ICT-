import { fail } from "./experiment-rules.mjs";
export const near = (x, y) =>
  Number.isFinite(x) &&
  Number.isFinite(y) &&
  Math.abs(x - y) <= 1e-9 + 1e-8 * Math.max(Math.abs(x), Math.abs(y));
export const clean = (s) =>
  String(s || "")
    .normalize("NFKC")
    .trim();
export const compact = (s) => clean(s).replace(/\s/g, "");
export const num = (x) => Number(x.toPrecision(13));
export const need = (ok, message) => {
  if (!ok) fail("rigging", message);
};
export const only = (a) => (a.length === 1 ? a[0] : undefined);
export const ofType = (objects, type) => objects.filter((o) => o.type === type);
export const cord = (o) =>
  o.type === "rope" ||
  (o.type === "line" && /^(?:左|右|左侧|右侧)?(?:轻绳|细绳|绳子?|拉绳|绳段|悬绳)$/.test(compact(o.label)));
export const totalReaction = (input) =>
  measures(input, /^(?:总|合|弹簧总|弹簧的总|弹簧)?(?:弹力|支持力|回复力)(?:大小)?$/, "N");
export const measures = (input, name, unit) =>
  only(input.readings.filter((r) => name.test(compact(r.label)) && compact(r.unit) === unit));
export const metres = new Map([
  ["m", 1],
  ["cm", 0.01],
  ["mm", 0.001],
  ["米", 1],
  ["厘米", 0.01],
  ["毫米", 0.001],
]);
export const axial = (a, b) => near(a.x, b.x);
export const fixed = (a, b) => axial(a, b) && near(a.y, b.y);
export const point = (input, id) => input.points.find((p) => p.id === id);
export const format = (x) => String(num(x));
export const direction = (label) => {
  const d = compact(label);
  if (/力|速度|速率|动量|位移|摩擦|初始|原来|假设/.test(d)) return;
  const up = /向上|上升|上行|↑/.test(d),
    down = /向下|下落|下降|下行|↓/.test(d);
  return up !== down ? (up ? 1 : -1) : undefined;
};
export function mass(label) {
  const m = only([...clean(label).matchAll(/(?<![\d./+\-−])(\d+(?:\.\d+)?)\s*(kg|g|千克|克)(?![a-z/])/giu)]);
  if (m) return +m[1] * (/^(?:g|克)$/i.test(m[2]) ? 0.001 : 1);
}
// Generated nodes are separate from the editable graph. A local revision
// starts with the source, never with generated rim, hook or drag nodes.
export function builder(input) {
  const used = new Set(
    [...input.values, ...input.controls, ...input.readings, ...input.points].map((i) => i.key || i.id),
  );
  let next = 0;
  return (body) => {
    let id;
    do {
      id = "rig" + ++next;
    } while ([id, id + "_x", id + "_y"].some((k) => used.has(k)));
    input.points.push({ id, ...body });
    return id;
  };
}

// A constraint such as “绳长不变” does not set a numerical length. Conversely
// an absolute height or labelled rest length is not illustration clearance.
export function prescribed(input, question, fields) {
  const texts = [question, ...input.objects.map((o) => o.label), ...input.readings.map((r) => r.label)];
  const numeric = /(?:\d|\.\d|[一二三四五六七八九十两半]+(?:毫|厘)?米)/;
  return texts.some((text) =>
    clean(text)
      .split(/[。?!？！；，,]/)
      .some((part) => {
        const match = fields.exec(part);
        return (
          match && numeric.test(part.slice(match.index + match[0].length, match.index + match[0].length + 12))
        );
      }),
  );
}
