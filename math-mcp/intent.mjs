/** Guard explicit mathematical object conflicts. Empty or ambiguous wording leaves normal routing alone. */
export function mathIntentMismatch(type, text) {
  const q = String(text ?? "")
    .normalize("NFKC")
    .replace(/\s+/g, "");
  const hyperbola = /双曲线/.test(q),
    ellipse = /椭圆/.test(q);
  const distance =
    /((圆心|中心|点[^，。]{0,12})[^，。]{0,15}(到|至|与)直线[^，。]{0,24}(距离|远近))|直线[^，。]{0,24}(到|与)圆心[^，。]{0,15}距离/.test(
      q,
    );
  if (type === "ellipse_chord" && hyperbola && !ellipse)
    return "原题指定双曲线。请按确认的半轴、中心、过点与方向使用 hyperbola_line，并分别检查相切和方程降阶。";
  if (type === "ellipse_chord" && ellipse &&
      /(?:BD|DB).{0,8}(?:水平|平行[xX]轴)/i.test(q) &&
      /(?:AC|CA).{0,12}(?:延长|交椭圆)/i.test(q)) {
    return "这个动弦画布只维护一条割线和它的两个交点。当前题还需要构造第二条割线及 BD 的水平约束，可以先给代数解并说明画布适用的范围。";
  }
  if (type === "hyperbola_line" && ellipse && !hyperbola)
    return "原题指定椭圆，请用 ellipse_chord 表示对应曲线。";
  if (
    type === "triangle_construction" &&
    distance &&
    !/三角形|△|垂心|角平分线/.test(q)
  )
    return "原题要求点或圆心到直线的距离，请使用 circle_line_distance，并核对直线系数与圆心。";
  return null;
}
