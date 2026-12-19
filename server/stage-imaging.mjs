import { fail, same } from "./experiment-rules.mjs";
import { imagingStatus, fmtLens, atScreen, beamTerms, beamCaption } from "../labs/stage-imaging-model.mjs";

export const imagingGuide =
  "理想薄凸透镜在固定物体与屏之间平移。imaging:{object:物体坐标,screen:屏坐标,lens?:初始透镜坐标,focal?:焦距,positions?:已知能在屏上成清晰像的一至两个透镜坐标}，统一坐标单位写在外层 unit。已给出成像位置就交原始坐标，系统反求焦距并计算全部清晰位置。轴向平行光单独用 imaging:{parallel:true,focal:正焦距,screen:镜屏距离,diameter?:已知入射光束直径,brightness?:相对入射光强,fixedScreen?:是否固定屏}，不传物体坐标。";
function requireCondition(pass, message) {
  if (!pass) fail("imaging", message);
}
const number = (x) => Number.isFinite(x) && Math.abs(x) <= 1e5;
export function compileImaging(source, unit = "cm") {
  if (source?.parallel === true) return compileBeam(source, unit || "cm");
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
  if (p.parallel) return verifyBeam(p, shot);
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

export const unsupportedBeam = /凹透镜|厚透镜|组合透镜|(?:两|二|多|[2-9])(?:个|片)?(?:薄)?(?:凸)?透镜|透镜组|色散|像差|非近轴|凹面镜|斜入射|斜射|倾斜|偏轴|遮挡|挡住|衍射|干涉|高斯光束|物距|物屏|蜡烛|不平行|concave|thick lens|two lenses|oblique|off.axis|diffraction|tilted/i;
export function alignBeam(source, question = "") {
  requireCondition(!unsupportedBeam.test(question),
    "平行束模型仅适用于轴向入射、无遮挡、单片近轴薄凸透镜与垂直光屏。");
  const pinned = /(?:墙|屏幕?|镜屏距(?:离)?).{0,6}(?:不能|不可|不准|不许|无法|不让)(?:再)?(?:动|挪|移|变)|(?<!不)(?:固定|不动|不挪动|不移动)(?:的)?(?:光屏|屏幕|墙|镜屏距)|(?:镜屏距(?:离)?|光屏|屏幕|墙)(?:保持)?(?:固定|不动|不变)|只(?:能|许|把|可|允许)?(?:改变|调节|调整|增加|增强|增大|调高|调)?(?:入射)?(?:光(?:强|照强度|的?亮度|变亮)|亮度)|fixed (?:screen|wall|lens.to.screen distance)|only (?:adjust|increase|change) (?:the )?(?:intensity|brightness)/i;
  return pinned.test(question) ? { ...source, fixedScreen: true } : source;
}
function beamSource(source) {
  const keys = ["parallel", "focal", "screen", "diameter", "brightness", "fixedScreen"];
  requireCondition(source?.parallel === true && Object.keys(source).every(k => keys.includes(k)),
    "单片薄凸透镜的轴向平行光不需要物距、像距或物体坐标。");
  const { focal, screen, diameter, brightness = 1, fixedScreen = false } = source;
  requireCondition(number(focal) && focal >= 1e-4 && Number.isFinite(screen) &&
    screen >= 0.04 * focal && screen <= 8 * focal,
    "请给正焦距和镜屏距离，统一长度单位。当前可展示 0.04 至 8 倍焦距的镜屏距。");
  requireCondition(!Object.hasOwn(source, "diameter") ||
    (number(diameter) && diameter > 0 && diameter <= focal),
    "近轴模型需要正的入射束径，且束径不超过焦距。题目没有给束径时请省略。");
  requireCondition(number(brightness) && brightness >= 0.1 && brightness <= 3 &&
    typeof fixedScreen === "boolean", "相对入射光强请在 0.1 至 3 之间，固定屏请用 fixedScreen:true。");
  return { parallel: true, focal, screen, ...(diameter != null && { diameter }), brightness, fixedScreen };
}
function compileBeam(source, unit) {
  const spec = beamSource(source);
  const { focal, screen, diameter, brightness, fixedScreen } = spec;
  // Keep the focus exactly reachable on the 1000-tick scanner.
  const [min, max] = screen <= 2.44 * focal ? [0.04, 2.44] :
    screen <= 4.84 * focal ? [0.04, 4.84] : [1 / 22, 8];
  const size = { key: "screenAt", label: "镜屏距离", unit, min: min * focal, max: max * focal, value: screen };
  const light = { key: "brightness", label: "相对入射光强", unit: "倍", min: 0.1, max: 3, value: brightness };
  const controls = fixedScreen ? [light] : [size, light];
  const driver = controls[0].key;
  const law = "轴向平行光经薄凸透镜，近轴出射斜率为 −h/f，屏上高度 h′=h(1−w/f)。" +
    "镜屏距 w 等于焦距 f 时才在屏上会聚。入射光强不改变光斑直径比 |1−w/f|。" +
    (diameter ? "入射束径为 " + fmtLens(diameter) + " " + unit + "。" : "未给入射束径，只比较比例。");
  const p = { source, ...spec, unit, law };
  const stops = [];
  const stop = (value, title) => {
    if (stops.some(s => s.set[driver] === value)) return;
    const set = { [driver]: value };
    const t = beamTerms(p, set);
    const note = beamCaption(p, { offset: t.beamDelta, focused: t.beamFocus, spotRatio: t.beamFraction });
    stops.push({ title, set, note });
  };
  if (fixedScreen) {
    stop(brightness, "初始光强");
    stop(0.25, "弱光对照");
    stop(1, "基准光强");
    stop(3, "强光对照");
  } else {
    // Defocus is signed. When both positions are reachable, reflect the
    // pupil's screen across the focal plane rather than assuming a 1:2 ratio.
    const mirror = 2 * focal - screen;
    const paired = mirror >= size.min && mirror <= size.max &&
      Math.abs(screen - focal) > focal * 1e-6;
    if (paired) {
      stop(screen, "初始屏位");
      stop(focal, "焦平面");
      stop(mirror, "等距对照");
    } else {
      stop(0.5 * focal, "焦前");
      stop(focal, "焦平面");
      stop(1.5 * focal, "焦后");
      stop(screen, "初始屏位");
    }
  }
  return {
    unit, imaging: p, driver, controls, stops,
    // x in focal lengths, y in incident radii. An opaque screen terminates each ray.
    points: [
      { id: "Incoming", x: -0.25, y: 0 },
      { id: "Top", x: 0, y: 1 }, { id: "Bottom", x: 0, y: -1 },
      { id: "HitA", x: "beamPlane/" + focal, y: "beamSigned" },
      { id: "HitB", x: "beamPlane/" + focal, y: "-beamSigned" },
      { id: "F", x: 1, y: 0 },
    ],
    objects: [
      { type: "block", at: "Incoming", w: 0.5, h: 2, fill: "brightness/3" },
      { type: "ray", from: "Top", to: "HitA" },
      { type: "ray", from: "Bottom", to: "HitB" },
      { type: "point", at: "F" },
    ],
    readings: [
      { key: "screenGap", label: "镜屏距 w", expr: "beamPlane", unit },
      { key: "offset", label: "离焦量 w − f", expr: "beamDelta", unit },
      { key: "spotRatio", label: "光斑 / 入射束径", expr: "beamFraction", unit: "倍" },
      ...(diameter ? [{ key: "spotWidth", label: "光斑直径", expr: "beamFraction*" + diameter, unit }] : []),
      { key: "focused", label: "屏上聚成点", expr: "beamFocus" },
    ],
  };
}
function verifyBeam(p, { vars, measurements: r, points, objects }) {
  const spec = beamSource(p.source);
  for (const key of ["parallel", "focal", "screen", "diameter", "brightness", "fixedScreen"])
    requireCondition(p[key] === spec[key], "光束参数与源输入不符。");
  const { focal, screen, fixedScreen, diameter } = spec;
  const z = fixedScreen ? screen : vars.screenAt;
  requireCondition(z > 0 && vars.brightness >= 0.1 && vars.brightness <= 3, "屏位或光强超出范围。");
  // Independent paraxial transfer. Propagate marginal heights along their
  // own slopes and check the intersection, not just the unsigned circle.
  same("入射强度归一值", objects[0]?.fill, vars.brightness / 3);
  same("后焦点横坐标", points.F.x, 1);
  same("后焦点纵坐标", points.F.y, 0);
  for (const [a, b, h] of [[points.Top, points.HitA, 1], [points.Bottom, points.HitB, -1]]) {
    same("入射位置", a.x, 0);
    same("入射光线高度", a.y, h);
    same("光线终点", b.x * focal, z);
    same("折射后光线高度", b.y, h + z * (-h / focal), 1);
  }
  const ratio = Math.abs(points.HitA.y - points.HitB.y) / 2;
  same("屏距", r.screenGap, z);
  same("离焦距离", r.offset, z - focal, focal);
  same("直径比", r.spotRatio, Math.abs(1 - z / focal), 1);
  same("光束边缘间距", r.spotRatio, ratio);
  if (diameter) same("屏上光斑直径", r.spotWidth, diameter * ratio);
  else requireCondition(!Object.hasOwn(r, "spotWidth"), "未给束径时不能显示绝对光斑直径。");
  same("光屏是否位于焦平面", r.focused, +(Math.abs(z - focal) <= 8 * Number.EPSILON * Math.max(z, focal)));
}
