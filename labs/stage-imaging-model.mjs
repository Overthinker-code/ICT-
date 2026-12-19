// Signed distances. A ray starts one object height above the axis, strikes
// the lens at height h and changes slope by -h/f. Do not trace beyond a screen.
export const imagingKeys = ["objGap", "imgGap", "gain", "inFocus", "onScale", "propGap"];
export const fmtLens = (n) => String(+n.toPrecision(6)).replace("-", "−");
export function atScreen(p, x, h) {
  const slope = (h - 1) / (x - p.object) - h / p.focal;
  return h + (p.screen - x) * slope;
}
export function imagingTerms(p, { lens: x }) {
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
