import { railMotion } from "../labs/stage-chain.mjs";
import { stageLab } from "./stage-tool.mjs";
import {
  independentExplanation,
  presentationMode,
  shortAnswerRequested,
} from "./subject-tools.mjs";

const scale = { mm: 1, cm: 10, m: 1000 };
const number = "(-?(?:\\d+(?:\\.\\d+)?|\\.\\d+))";
const unit = "(mm|cm|m)?(?![a-z])";
const pretty = (v) => Number(v.toPrecision(6));

// A labelled two-link path can be read in either direction. Infer the joint
// from the shared endpoint instead of assuming that the elbow is called C.
function readChain(text) {
  let q = text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/(?<=[a-z0-9)米])\s+(?=[a-z]{2}(?:杆|长|为|=)|[a-z]沿)/g, "，")
    .replace(/\s/g, "")
    .replace(/毫米/g, "mm")
    .replace(/厘米/g, "cm")
    .replace(/米/g, "m")
    .replace(/−/g, "-");
  const rods = [];
  q = q.replace(
    new RegExp(
      "([a-z])([a-z])(?:杆)?(?:长度|长)?(?:=|为|是|:)?" + number + unit,
      "g",
    ),
    (_, a, b, length, u) => {
      rods.push({ ends: [a, b], length: Number(length), unit: u });
      return " ";
    },
  );
  if (
    rods.length !== 2 ||
    rods.some((r) => r.ends[0] === r.ends[1] || !(r.length > 0))
  )
    return;
  const joint = rods[0].ends.find((k) => rods[1].ends.includes(k));
  if (!joint) return;
  const pivot =
    q.match(
      new RegExp(
        "([a-z])(?:固定在|位于|在|为|=)?\\(" +
          number +
          "," +
          number +
          "\\)" +
          unit,
      ),
    ) ?? q.match(/([a-z])(?:是|为|固定在|位于|在)原点/);
  if (!pivot) return;
  q = q.replace(pivot[0], " ");
  if (rods[1].ends.includes(pivot[1])) rods.reverse();
  const slider = rods[1].ends.find((k) => k !== joint);
  if (
    !rods[0].ends.includes(pivot[1]) ||
    new Set([pivot[1], joint, slider]).size !== 3
  )
    return;
  const namedSlider = q.match(
    /([a-z])(?:点)?沿|滑块([a-z])|([a-z])(?:点)?在(?:水平|竖直)?导轨/,
  );
  if (
    namedSlider &&
    (namedSlider[1] || namedSlider[2] || namedSlider[3]) !== slider
  )
    return;
  const axis = q.match(new RegExp("([xy])(?:=|为)" + number + unit));
  if (!axis) return;
  q = q.replace(axis[0], " ");
  const fixed = axis[1] === "x" ? 0 : 1;
  if (fixed === 0 ? /水平|横向/.test(q) : /竖直|垂直|纵向/.test(q)) return;
  const variable = fixed === 0 ? "y" : "x";
  const interval = q.match(
    new RegExp(
      variable + "(?:∈|属于|=)\\[" + number + "," + number + "\\]" + unit,
    ),
  );
  if (interval) q = q.replace(interval[0], " ");
  // Unconsumed numbers may be a requested position, units, travel limit or
  // additional mechanism. Do not silently substitute example dimensions.
  if (
    /[\d=±<>≤≥°]|斜轨|受力|摩擦|加速度|力矩|扭矩|弹簧|角速度|质量|碰撞|电机|功率|惯量|(?:求|计算).{0,10}速度/.test(
      q,
    )
  )
    return;
  const display =
    axis[3] ||
    pivot[4] ||
    rods.find((r) => r.unit)?.unit ||
    interval?.[3] ||
    "";
  const convert = (n, u) =>
    u ? (Number(n) * scale[u]) / scale[display] : Number(n);
  const lengths = rods.map((r) => convert(r.length, r.unit));
  const origin = [
    convert(pivot[2] ?? 0, pivot[4]),
    convert(pivot[3] ?? 0, pivot[4]),
  ];
  const offset = convert(axis[2], axis[3]);
  const r = lengths[0] + lengths[1],
    center = origin[1 - fixed];
  const bounds = interval
    ? [convert(interval[1], interval[3]), convert(interval[2], interval[3])]
    : [center - r, center + r];
  if (
    Math.min(...lengths) < 1e-4 ||
    !(bounds[0] < bounds[1]) ||
    ![...bounds, ...origin, ...lengths, offset].every((n) => Math.abs(n) <= 1e6)
  )
    return;
  const rail = bounds.map((n) => (fixed === 0 ? [offset, n] : [n, offset]));
  const names = [pivot[1], joint, slider].map((s) => s.toUpperCase());
  return {
    chain: { origin, lengths, names, rail },
    unit: display,
    variable,
    limited: !!interval,
  };
}

export function rodAssemblyLesson(question) {
  if (
    typeof question !== "string" ||
    question.length > 450 ||
    !/导轨|滑轨|滑块|滑槽|滑动/.test(question) ||
    !independentExplanation(question) ||
    presentationMode(question) === "text" ||
    shortAnswerRequested(question)
  )
    return null;
  const spec = readChain(question);
  if (!spec) return null;
  const { chain, unit, variable, limited } = spec;
  let lab, motion;
  const [pivot, joint, slider] = chain.names;
  const [a, b] = chain.lengths;
  try {
    motion = railMotion(chain);
    const interval = motion.open.at(-1) ??
      motion.ranges.at(-1) ?? [0, motion.length];
    const target = motion.at((interval[0] + interval[1]) / 2);
    lab = stageLab({
      title: "双连杆 · 装配分支与可达范围",
      unit,
      chain: { ...chain, targets: [target] },
    });
  } catch {
    // Leave ill-conditioned or unverified geometry to the general solver.
    return null;
  }
  const ranges = motion.ranges.map(
    ([l, r]) =>
      "[" + pretty(motion.control(l)) + ", " + pretty(motion.control(r)) + "]",
  );
  const domain = ranges.length
    ? "可达范围为 " +
      variable +
      " ∈ " +
      ranges.join(" ∪ ") +
      (unit ? " " + unit : "") +
      "。"
    : "导轨上没有可达的位置。";
  const center = chain.origin[motion.axis];
  const term =
    center === 0
      ? variable
      : "(" + variable + (center > 0 ? " − " : " + ") + Math.abs(center) + ")";
  const offset = Math.abs(
    chain.origin[1 - motion.axis] - chain.rail[0][1 - motion.axis],
  );
  lab.opening =
    "以 " +
    pivot +
    " 和 " +
    slider +
    " 为圆心、分别以杆长 " +
    pretty(a) +
    " 和 " +
    pretty(b) +
    (unit ? " " + unit : "") +
    " 为半径画圆。铰点 " +
    joint +
    " 必须同时落在两个圆上。两端距离 d 满足 " +
    pretty(motion.inner) +
    " ≤ d ≤ " +
    pretty(motion.outer) +
    " 时才能接合。" +
    (motion.open.length
      ? "严格介于两者之间时，两个交点关于 " +
        pivot +
        slider +
        " 对称，实线和虚线分别表示两种装配。"
      : "") +
    "相切时只剩一个交点。" +
    (motion.throughPivot
      ? "等长杆的两端重合时，两个圆重合，有无穷多解。"
      : "") +
    "\n\n" +
    (limited ? "在给定导轨上，" : "沿导轨移动时，") +
    "d² = " +
    term +
    "²" +
    (offset ? " + " + pretty(offset) + "²" : "") +
    "，" +
    domain +
    (motion.open.length
      ? "拖动 " +
        slider +
        "，再保持它不动切换分支，观察 " +
        joint +
        " 的位置变化。"
      : "");
  return lab;
}
