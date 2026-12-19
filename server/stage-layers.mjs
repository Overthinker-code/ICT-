import { fail } from "./experiment-rules.mjs";
import { composite, orders } from "../labs/stage-layers-model.mjs";

export const layersGuide =
  "线性 RGB 普通覆盖用 layers:{background:[r,g,b],layers:[{label,rgb:[r,g,b],alpha},…],order?:下标从0开始的排列}。底色不透明，色层自下而上2至4层，RGB与不透明度均用0至1小数。不输入混合结果。";
function need(ok, why) {
  if (!ok) fail("layers", why);
}
function fields(raw, names) {
  need(
    raw && typeof raw === "object" && !Array.isArray(raw) && Object.keys(raw).every((k) => names.includes(k)),
    "只接受原始图层和底色。",
  );
}
const component = (v) => Number.isFinite(v) && v >= 0 && v <= 1;
function triple(xs) {
  need(
    Array.isArray(xs) && xs.length === 3 && Array.from(xs).every(component),
    "线性 RGB 每个通道都要在 0 到 1 之间。",
  );
  return [...xs];
}
export function compileLayers(raw) {
  fields(raw, ["background", "layers", "order"]);
  const background = triple(raw.background);
  need(Array.isArray(raw.layers) && raw.layers.length >= 2 && raw.layers.length <= 4, "选择 2 到 4 个色层。");
  const layers = Array.from(raw.layers, (r) => {
    fields(r, ["label", "rgb", "alpha"]);
    need(
      typeof r.label === "string" &&
        r.label.trim() &&
        r.label.length <= 12 &&
        !/[\u0000-\u001F\u202a-\u202e\u2066-\u2069]/.test(r.label),
      "图层名称应为 1 到 12 个字。",
    );
    need(component(r.alpha), "每层的不透明度都应在 0 到 1 之间。");
    return { label: r.label.trim(), rgb: triple(r.rgb), alpha: r.alpha };
  });
  need(new Set(layers.map((x) => x.label)).size === layers.length, "图层名称不可相同。");
  const ids = layers.map((_, i) => i),
    seq = raw.order ?? ids;
  need(
    Array.isArray(seq) && seq.length === layers.length && ids.every((i) => seq.includes(i)),
    "请按从下至上的顺序列出各层编号，每层仅可出现一次。",
  );
  const all = orders(ids);
  const index = (q) => all.findIndex((o) => o.every((id, i) => id === q[i]));
  const order = index(seq);
  const stops = [
    { title: "原顺序", set: { order }, note: "从底色开始，由下至上逐层混合。" },
    {
      title: "反转顺序",
      set: { order: index(seq.slice().reverse()) },
      note: "保持每层自己的不透明度，反转叠放顺序。",
    },
  ];
  const p = {
    source: { background, layers, order: [...seq] },
    orders: all,
    law: "在线性 RGB 空间从底色逐层覆盖。每一步由当前层不透明度乘本层通道值，加上剩余比例乘已经合成的下层值。",
  };
  const controls = [
    { key: "order", label: "叠放顺序", value: order, min: 0, max: all.length - 1, step: 1, discrete: true },
  ];
  const points = [],
    objects = [];
  const readings = [
    { key: "red", label: "红通道 R", expr: "outR" },
    { key: "green", label: "绿通道 G", expr: "outG" },
    { key: "blue", label: "蓝通道 B", expr: "outB" },
    { key: "background", label: "底色权重", expr: "through" },
  ];
  for (const [i, layer] of layers.entries()) {
    const key = "alpha" + i,
      id = "Slot" + i;
    controls.push({
      key,
      label: layer.label + "不透明度",
      value: layer.alpha,
      min: 0,
      max: 1,
      discrete: false,
    });
    points.push({ id, x: key, y: "rank" + i });
    objects.push({ type: "point", at: id, label: layer.label });
    readings.push({ key: "weight" + i, label: layer.label + "权重", expr: "share" + i });
  }
  return { layers: p, driver: "order", controls, points, objects, readings, stops };
}

// Alternate computation: front-to-back transmittance expansion, independent
// of the renderer's iterative back-to-front interpolation.
export function verifyLayers(p, shot) {
  const { vars: v, measurements: m, points } = shot;
  const { background, layers } = p.source;
  const order = p.orders[v.order];
  const near = (a, b) =>
    need(Math.abs(a - b) <= 32 * Number.EPSILON, "图层顺序、可见权重或通道值与原始输入不一致。");
  need(
    Array.isArray(order) && order.length === layers.length && layers.every((_, i) => order.includes(i)),
    "图层排列不完整。",
  );
  let residual = 1;
  const sum = [0, 0, 0];
  for (let k = order.length - 1; k >= 0; k--) {
    const i = order[k],
      alpha = v["alpha" + i];
    need(component(alpha), "图层不透明度越界。");
    near(points["Slot" + i].y, k);
    near(points["Slot" + i].x, alpha);
    const weight = alpha * residual;
    near(m["weight" + i], weight);
    for (let c = 0; c < 3; c++) sum[c] += weight * layers[i].rgb[c];
    residual -= weight;
  }
  near(m.background, residual);
  [m.red, m.green, m.blue].forEach((x, c) => near(x, sum[c] + background[c] * residual));
}
export function layerEvidence(input, defaults) {
  const p = input.layers;
  const experiments = input.stops.map(({ set }) => {
    const { stack, uncovered, rgb } = composite(p, { ...defaults, ...set });
    return {
      bottomToTop: stack.map(({ index, output, share }) => ({
        name: p.source.layers[index].label,
        output,
        share,
      })),
      backgroundWeight: uncovered,
      result: rgb,
    };
  });
  return { source: p.source, experiments };
}
