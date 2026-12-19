import { fail, same } from "./experiment-rules.mjs";
import { imagingStatus, fmtLens, atScreen } from "../labs/stage-imaging-model.mjs";

export const imagingGuide =
  "理想薄凸透镜在固定物体与屏之间平移。imaging:{object:物体坐标,screen:屏坐标,lens?:初始透镜坐标,focal?:焦距,positions?:已知能在屏上成清晰像的一至两个透镜坐标}，统一坐标单位写在外层 unit。已给出成像位置就交原始坐标，系统反求焦距并计算全部清晰位置。";
function requireCondition(pass, message) {
  if (!pass) fail("imaging", message);
}
const number = (x) => Number.isFinite(x) && Math.abs(x) <= 1e5;
export function compileImaging(source, unit = "cm") {
  requireCondition(
    source &&
      typeof source === "object" &&
      Object.keys(source).every((k) => ["object", "screen", "focal", "lens", "positions"].includes(k)),
    "只提供光具座坐标、已知清晰位置或焦距。",
  );
  const { object, screen, positions = [], focal: given } = source;
  unit = unit || "cm";
  const length = screen - object;
  requireCondition(
    number(object) && number(screen) && length >= 0.01 && length <= 1e5,
    "将物体放在屏左边，统一光具座的长度单位。",
  );
  const valid = (x) => number(x) && x > object && x < screen;
  requireCondition(
    Array.isArray(positions) && positions.length <= 2 && Array.from(positions).every(valid),
    "请用数组写出屏上清晰成像时的透镜坐标，只能在物、屏之间。",
  );
  requireCondition(
    Object.hasOwn(source, "focal") ? number(given) : positions.length,
    "至少提供焦距或一个已知的清晰位置。",
  );
  const focal = given ?? ((positions[0] - object) * (screen - positions[0])) / length;
  requireCondition(
    focal / length >= 0.02 && focal / length <= 10,
    "当前光具座示意范围为 0.02 至 10 倍物屏间距的正焦距。",
  );
  const eps = 1e-11 * length,
    half = length / 2,
    mid = object + half;
  const delta = length - 4 * focal;
  // Avoid subtracting nearly equal lengths at the short conjugate.
  const u = (2 * focal) / (1 + Math.sqrt(Math.max(0, delta / length)));
  const sharp = delta < -eps ? [] : delta > eps ? [object + u, screen - u] : [mid];
  requireCondition(
    positions.every((x) => sharp.some((y) => Math.abs(x - y) <= eps)) &&
      !(positions.length === 2 && Math.abs(positions[0] - positions[1]) <= eps),
    "给出的清晰位置与物屏间距、焦距不相容。请检查坐标，两个不同清晰位置须关于物屏中点对称。",
  );
  const x = source.lens ?? positions[0] ?? sharp[0] ?? mid;
  requireCondition(valid(x), "透镜位置应在物体与光屏之间。");
  const min = object + Math.min(0.05 * length, (x - object) * 0.85, 0.8 * focal);
  const max = screen - Math.min(0.05 * length, (screen - x) * 0.85, 0.8 * focal);
  requireCondition(
    Math.min(min - object, screen - max) > 1e-4 * length,
    "透镜太靠近端点，请调整光具座的刻度。",
  );
  const law =
    "薄透镜近轴模型。屏上清晰时，物距 u 与镜屏距 w 满足 u+w=L、uw=fL。L 与 4f 比较决定清晰位置数。焦距 " +
    fmtLens(focal) +
    " " +
    unit +
    "。" +
    (sharp.length
      ? "清晰位置为 " + sharp.map(fmtLens).join("、") + " " + unit + "。"
      : "物屏距离小于四倍焦距，屏上无法对焦。");
  const p = { source, object, screen, focal, unit, sharp, length, law };
  const stops = [];
  function stop(lens, title) {
    if (lens >= min && lens <= max && !stops.some((s) => Math.abs(s.set.lens - lens) <= eps))
      stops.push({ title, set: { lens }, note: imagingStatus(p, lens) });
  }
  for (const [i, at] of sharp.entries())
    stop(at, sharp.length === 1 ? "唯一清晰位置" : i ? "近屏对焦" : "近物对焦");
  stop(mid, "物屏中点");
  stop(object + focal, "物在焦面");
  if (stops.length < 3) stop(min, "靠近物体");
  if (stops.length < 3) stop(max, "靠近光屏");
  return {
    imaging: p,
    unit,
    driver: "lens",
    controls: [{ key: "lens", label: "透镜位置", min, max, value: x, unit }],
    points: [
      { id: "O", x: 0, y: 0 },
      { id: "Tip", x: 0, y: 1 },
      { id: "L", x: "(lens-(" + object + "))*" + 8 / length, y: 0 },
      { id: "S", x: 8, y: 0 },
    ],
    objects: [
      { type: "guide", from: "O", to: "S" },
      { type: "arrow", from: "O", to: "Tip" },
      { type: "point", at: "L" },
    ],
    readings: [
      { key: "u", label: "物距 u", expr: "objGap", unit },
      { key: "screenGap", label: "镜屏距 w", expr: "propGap", unit },
      { key: "v", label: "像距 v", expr: "imgGap", unit },
      { key: "magnification", label: "放大率 β", expr: "gain" },
      { key: "focused", label: "屏上清晰", expr: "inFocus" },
      { key: "finite", label: "有限像", expr: "onScale" },
    ],
    stops,
  };
}
export function verifyImaging(p, shot) {
  const r = shot.measurements,
    x = shot.vars.lens;
  same("物屏间距", r.u + r.screenGap, p.length);
  same("光心位置", (shot.points.L.x * p.length) / 8, x - p.object, p.length);
  // The chief ray is undeviated. Marginal and chief rays meet only at focus.
  const c = atScreen(p, x, 0),
    m = atScreen(p, x, 1);
  same("光心射线截距", c, -r.screenGap / r.u);
  same("平行入射射线截距", m, 1 - r.screenGap / p.focal);
  same("光斑合并", r.focused, Number(Math.abs(c - m) * r.u * p.focal <= 1e-10 * p.length * p.length));
  if (r.finite) {
    same("透镜成像公式", 1 / r.u + 1 / r.v, 1 / p.focal);
    same("有向放大率", r.magnification * r.u, -r.v);
    if (r.focused) same("屏上像高", r.magnification, c);
  } else same("焦面物点", r.u, p.focal, p.length);
}
