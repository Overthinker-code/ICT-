export const layerKeys = [
  "outR",
  "outG",
  "outB",
  "through",
  ...Array.from({ length: 4 }, (_, i) => ["rank" + i, "share" + i]).flat(),
];
export function orders(ids) {
  if (!ids.length) return [[]];
  return ids.flatMap((id) => orders(ids.filter((v) => v !== id)).map((tail) => [id, ...tail]));
}
// Work in the declared linear color space. Convert only the display swatches
// to sRGB so the displayed color and the printed channel values agree.
export function displayRGB(rgb) {
  return (
    "rgb(" +
    rgb
      .map((x) => Math.round(255 * (x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055)))
      .join(",") +
    ")"
  );
}
export function composite(p, state) {
  const { layers, background } = p.source;
  const order = p.orders[state.order];
  if (!order) throw RangeError("请选择有效的图层顺序。");
  let rgb = background.slice();
  const stack = order.map((index) => {
    const layer = layers[index],
      alpha = state["alpha" + index];
    rgb = rgb.map((x, i) => x * (1 - alpha) + alpha * layer.rgb[i]);
    return { index, output: rgb, alpha };
  });
  let uncovered = 1;
  for (let i = stack.length - 1; i >= 0; i--) {
    const row = stack[i];
    row.share = uncovered * row.alpha;
    uncovered *= 1 - row.alpha;
  }
  return { stack, uncovered, rgb };
}
export function layerTerms(p, state) {
  const {
    rgb: [outR, outG, outB],
    stack,
    uncovered: through,
  } = composite(p, state);
  const terms = { outR, outG, outB, through };
  for (let i = 0; i < 4; i++) {
    const rank = stack.findIndex((r) => r.index === i);
    terms["rank" + i] = rank;
    terms["share" + i] = stack[rank]?.share ?? 0;
  }
  return terms;
}
export const rgbText = (rgb) => rgb.map((x) => +x.toPrecision(5)).join("，");
export function layerStatus(p, state) {
  const { stack, rgb, uncovered } = composite(p, state);
  const name = ({ index }) => p.source.layers[index].label;
  const reads = stack
    .slice()
    .reverse()
    .map((r) => name(r) + " " + +(r.share * 100).toPrecision(5) + "%");
  const sum = reads.join("、") + "、底色 " + +(uncovered * 100).toPrecision(5) + "%";
  return "各层在结果中的占比为 " + sum + "。重叠处的线性 RGB 为（" + rgbText(rgb) + "）。";
}
