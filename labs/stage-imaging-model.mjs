// Signed distances. A ray starts one object height above the axis, strikes
// the lens at height h and changes slope by -h/f. Do not trace beyond a screen.
export const imagingKeys = ["objGap", "imgGap", "gain", "inFocus", "onScale", "propGap"];
export const fmtLens = (n) => String(+n.toPrecision(6)).replace("-", "−");
export function atScreen(p, x, h) {
  const slope = (h - 1) / (x - p.object) - h / p.focal;
  return h + (p.screen - x) * slope;
}
export const beamKeys = ["beamPlane", "beamFraction", "beamSigned", "beamFocus", "beamDelta"];
export function imagingTerms(p, state) {
  if (p.parallel) return beamTerms(p, state);
  const x = state.lens;
  const u = x - p.object,
    w = p.screen - x,
    d = u - p.focal;
  const finite = Math.abs(d) > 1e-10 * p.length;
  const gain = finite ? -p.focal / d : 0;
  const v = finite ? -u * gain : 0;
  return {
    objGap: u,
    propGap: w,
    imgGap: v,
    gain,
    onScale: +finite,
    inFocus: +(finite && Math.abs(d * w - p.focal * u) <= 1e-10 * p.length * p.length),
  };
}
export function imagingReadings({ finite, magnification, v, ...rest }) {
  return finite ? { ...rest, v, magnification } : rest;
}
export function imagingStatus(p, x) {
  const { imgGap: v, propGap: w, gain, onScale, inFocus } = imagingTerms(p, { lens: x });
  if (!onScale) return "物体落在前焦面上。同一物点发出的光经折射后彼此平行，固定的光屏接不到清晰的像。";
  if (gain > 0) return "物距小于焦距。折射光反向延长后相交，形成正立放大的虚像，不能投在光屏上。";
  const size = Math.abs(gain + 1) < 1e-8 ? "等大" : gain < -1 ? "放大" : "缩小";
  const explain = "倒立、" + size + "，像高是物高的 " + fmtLens(-gain) + " 倍。";
  if (inFocus) return "从箭头尖端出发的光在屏上会聚。" + explain;
  return (
    "屏上光斑分散。" +
    (v < w
      ? "实像在屏前 " + fmtLens(w - v) + " " + p.unit + "。"
      : "若移开光屏，光线还需前进 " + fmtLens(v - w) + " " + p.unit + " 才会聚。") +
    explain
  );
}

// Parallel to the principal axis. Normalise incident height by the beam
// radius so that missing aperture data never implies a physical spot size.
export function beamTerms(p, { screenAt }) {
  const z = p.fixedScreen ? p.screen : screenAt;
  const delta = z - p.focal;
  const focus = Math.abs(delta) <= 8 * Number.EPSILON * Math.max(z, p.focal);
  const signed = focus ? 0 : -delta / p.focal;
  return {
    beamPlane: z,
    beamFraction: Math.abs(signed),
    beamSigned: signed,
    beamFocus: Number(focus),
    beamDelta: focus ? 0 : delta,
  };
}
export function beamCaption(p, r) {
  const d = fmtLens(Math.abs(r.offset)) + " " + p.unit;
  const status = r.focused
    ? "光屏正好在后焦面。理想光线在屏上交于一点。"
    : (r.offset < 0
        ? "屏在焦点前 " + d + "，光束仍在收拢。"
        : "屏在焦点后 " + d + "，光束已交叉、再展开。") +
      "光斑直径为入射束径的 " + fmtLens(r.spotRatio) + " 倍。";
  return status + "改变入射光强只改变明暗，焦点和光斑宽度不变。";
}
