// Recover a literal axis binding, not an answer. Only use a complete,
// unambiguous declaration; a lone pair can equally well denote an interval.
const decimal = String.raw`[-+]?(?:\d+(?:\.\d+)?|\.\d+)`;
const pair = new RegExp("\\(\\s*(" + decimal + ")\\s*[,，]\\s*(" + decimal + ")\\s*\\)", "g");
const normalize = (s) => String(s).normalize("NFKC").replaceAll("−", "-");
export function orderedCoordinates(question) {
  const runs = [];
  const q = normalize(question);
  let last = -1;
  for (const m of q.matchAll(pair)) {
    if (last < 0 || !/^[\s,，、;；和与及→到]*$/.test(q.slice(last, m.index))) runs.push([]);
    last = m.index + m[0].length;
    runs.at(-1).push([Number(m[1]), Number(m[2])]);
  }
  const complete = runs.filter((r) => r.length >= 3);
  if (complete.length !== 1) return null;
  const [coords] = complete;
  if (!coords.every(([x], i) => !i || coords[i - 1][0] < x)) return null;
  return coords;
}
export function alignWindow(data, question) {
  if (!data || !question || !Array.isArray(data.vertices)) return data;
  const q = normalize(question),
    coordinates = orderedCoordinates(q);
  // Pairs in time/velocity order and explicit Cartesian vertices represent
  // measured inputs. Do not override inferred breakpoints of a supplied function.
  const namedPoints = /折线|依次连|直线段|分段线性|顶点|polyline|line segments/i.test(q);
  const velocityAxis = /速度|velocity|[vV]\s*[-–]\s*t/.test(q) && /位移|路程|distance|displacement/i.test(q);
  const next = { ...data };
  if (namedPoints && coordinates && !/额外|另加|还经过|补上|断开|空心/.test(q)) next.vertices = coordinates;
  if (velocityAxis) next.signal = "velocity";
  return next;
}
function explicitAxis(q, axis, length) {
  const region =
    axis === "side"
      ? /(?:右视(?:图)?|侧视(?:图)?|侧面看|从右(?:边|侧)?看)([^。；;\n]{1,62})/g
      : /(?:正视(?:图)?|从正面看|正面看)([^。；;\n]{1,62})/g;
  const order =
    axis === "side"
      ? /(前|后)(?:面|排|方)?\s*(?:、|,|到|至|往|向|再|→)\s*(前|后)(?:面|排|方)?/
      : /(左|右)(?:端|边)?\s*(?:、|,|到|至|往|向|再|→)\s*(左|右)/;
  const samples = [];
  for (const [, part] of q.matchAll(region)) {
    const label = part.split(/正视|右视|侧视|从右边看|从正面看|正面看|侧面看|俯视/)[0];
    const dir = order.exec(label);
    if (!dir || dir[1] === dir[2]) continue;
    const tail = label.slice(dir.index + dir[0].length);
    if (/低于|大于|至少|不超过|不低于|能否|不是|假设/.test(tail)) continue;
    const list = tail.match(/(?:^|[^\d.\-])(\d+(?:\s*[,、]\s*\d+)+)(?![\d.])/);
    if (!list) continue;
    const row = list[1].split(/[,、]/).map(Number);
    if (row.length !== length) continue;
    samples.push(dir[1] === "后" || dir[1] === "右" ? row.reverse() : row);
  }
  return samples.length === 1 ? samples[0] : null;
}
export function alignProjections(data, question) {
  if (!question || !Array.isArray(data?.front) || !Array.isArray(data?.right)) return data;
  const q = normalize(question);
  // The order of rows in a plan and the order of the heights in the side
  // elevation are independent. Align each axis using its own ordered evidence.
  const out = { ...data };
  for (const [key, name] of [
    ["front", "front"],
    ["right", "side"],
  ]) {
    const measured = explicitAxis(q, name, data[key].length);
    if (!measured) continue;
    const equal = (a, b) => a.every((x, i) => x === b[i]);
    if (!equal(measured, data[key]) && !equal(measured, data[key].slice().reverse()))
      throw Error("请重新核对" + (key === "right" ? "侧视" : "正视") + "各列的最大高度与题设。");
    out[key] = measured;
    if (key === "right") out.rightOrder = "frontFirst";
  }
  return out;
}
