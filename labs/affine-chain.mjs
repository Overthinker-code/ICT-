import { readingText } from "./reading-text.mjs";
// Fold a sequence of affine maps. Columns are recorded in evaluation order,
// from the innermost input to the final output. A viewport restricts dragging,
// never the mathematical domain of the transformations.
const check = (ok, msg) => {
  if (!ok) throw RangeError(msg);
};
const bounded = (x) => Number.isFinite(x) && Math.abs(x) <= 1e6;
const same = (a, b) => Math.abs(a - b) <= 32 * Number.EPSILON * Math.max(Math.abs(a), Math.abs(b));
const show = (x) => readingText(x).replace(/^-/, "−");
export function linearChain(source) {
  check(
    Object.keys(source).every((k) => ["pipeline", "window", "at", "initial"].includes(k)),
    "复合映射只需原始函数、观察窗和起始位置。",
  );
  const { pipeline, at = [] } = source;
  check(
    Array.isArray(pipeline) && pipeline.length >= 2 && pipeline.length <= 6,
    "按实际作用次序给出 2 至 6 个函数，重复时逐项列出。",
  );
  let M = 1,
    B = 0;
  const labels = new Map();
  let expression = "x";
  for (const stage of pipeline) {
    check(
      stage &&
        Object.keys(stage).every((k) => ["name", "m", "b"].includes(k)) &&
        typeof stage.name === "string" &&
        /^[A-Za-z][A-Za-z0-9_]{0,6}$/.test(stage.name) &&
        bounded(stage.m) &&
        bounded(stage.b),
      "每一层都需要简短函数名、斜率和常数项。",
    );
    const prior = labels.get(stage.name);
    check(!prior || (prior.m === stage.m && prior.b === stage.b), "同名函数必须沿用原来的表达式。");
    labels.set(stage.name, stage);
    M *= stage.m;
    const offset = stage.m * B;
    check(offset === -stage.b || !same(offset, -stage.b), "常数项接近抵消，请换成能准确表示的系数。");
    B = offset + stage.b;
    expression = stage.name + "(" + expression + ")";
    check(bounded(M) && bounded(B), "累计系数过大，请缩小量级。");
  }
  // A nearly unit slope can create a distant, very ill-conditioned root.
  // Refuse ambiguous cancellation instead of claiming the identity.
  check(M === 1 || !same(M, 1), "总斜率太接近 1，需要更多有效数字才能判断不动点。");
  const fixed = M === 1 ? undefined : B / (1 - M) || 0;
  const mode = M === 1 ? (B ? "none" : "all") : "one";
  check(fixed === undefined || bounded(fixed), "不动点超出可可靠表示的范围。");
  const center = fixed ?? 0;
  const width = Math.max(1, Math.abs(center) * 0.67, Math.min(10, Math.abs(B) / (1 + Math.abs(M))));
  const window = source.window ?? [Math.min(-1, center - width), Math.max(1, center + width)];
  check(
    Array.isArray(window) && window.length === 2 && window.every(bounded) && window[1] - window[0] > 1e-6,
    "观察窗口须是递增的两个横坐标。",
  );
  const [min, max] = window;
  const inside = (u) => bounded(u) && min <= u && u <= max;
  check(fixed === undefined || inside(fixed), "请让观察窗包含不动点，或不指定观察窗。");
  check(Array.isArray(at) && at.length <= 5 && at.every(inside), "示例位置须在观察窗内。");
  const value =
    source.initial ?? at[0] ?? [1, 0, -1, min, max].find((u) => inside(u) && !same(u, center)) ?? min;
  check(inside(value), "初始位置在观察窗外。");
  const landmarks = [min, max, ...at, value, ...[0, 1, fixed].filter(inside)];
  const references = [...new Set(landmarks)].sort((a, b) => a - b);
  const control = { key: "u", label: "输入 x", min, max, value, step: (max - min) / 400 };
  const series = [{ name: expression, m: M, b: B }];
  function frame({ u }) {
    check(inside(u), "当前输入超出观察窗。");
    let x = u;
    const path = [u];
    for (const { m, b } of pipeline) {
      const next = m * x;
      x = next + b;
      check(Number.isFinite(x) && Math.abs(x) <= 1e10, "链中有输出超出数值范围。");
      path.push(x);
    }
    const gap = mode === "all" || fixed === u ? 0 : x - u;
    const read = { x: u, y: x, gap };
    return { u, series, read, mode: "point", path, quadrants: [] };
  }
  const levels = references.filter((u) => u === fixed || u === 0 || u === 1);
  const quantities = {
    x: { label: "输入", unit: "" },
    y: { label: "最后输出", unit: "" },
    gap: { label: "输出 − 输入", unit: "" },
  };
  const conclusion =
    mode === "all"
      ? "每个输入都回到原值。"
      : mode === "none"
        ? "两条直线平行，没有输入能回到原值。"
        : "只有 x = " + show(fixed) + " 能回到原值。";
  const equation = { m: M, b: B };
  const lines = [{ name: expression, m: [M, 0], b: [B, 0] }];
  const composition = { pipeline, expression, mode, fixed, conclusion, equation };
  return {
    control,
    composition,
    map: true,
    pair: false,
    lines,
    axes: ["输入 x", "函数值"],
    quantities,
    levels,
    frame,
    initial: frame({ u: value }),
    references,
    stops: at,
  };
}
