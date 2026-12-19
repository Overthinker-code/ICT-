import { affineModel } from "../labs/affine-model.mjs";
import { same, fail, absent, result } from "./experiment-rules.mjs";

const rules = ["参数与定义域", "代入原方程", "交点与平行退化", "象限边界"];
const value = (a, u) => (Array.isArray(a) ? a[0] + a[1] * u : a);
function check(input, model, p, m) {
  const { u } = p,
    { mode, quadrants } = model.frame(p);
  const equations = input.source.lines.map((l) => ({ slope: value(l.m, u), offset: value(l.b, u) }));
  const [f, g] = equations;
  const approx = (key, actual, exp, scale) => same(key, actual, exp, Math.abs(scale));
  const res = (eq, x, y) =>
    approx("点在直线上", y - eq.offset, eq.slope * x, Math.max(Math.abs(y), Math.abs(eq.offset)));
  if (model.map) {
    same("自变量", m.x, u);
    res(f, m.x, m.y);
    if (model.inverse && f.slope) approx("逆映射", m.x * f.slope, m.y - f.offset, f.offset);
  } else if (model.pair) {
    const scale = Math.abs(f.slope) + Math.abs(g.slope);
    if (!model.wedge) approx("斜率差", m.det, f.slope - g.slope, scale);
    if (mode === "parallel" || mode === "coincident") {
      approx("平行", f.slope, g.slope, scale);
      absent("唯一横坐标", m.x);
      absent("唯一纵坐标", m.y);
      if (mode === "coincident") same("重合时截距", f.offset, g.offset);
      else if (f.offset === g.offset) fail("coincident", "重合不能标记为平行。");
    } else {
      if (f.slope === g.slope || (!model.wedge && !m.det))
        fail("intersection", "两线斜率相等，不存在唯一交点。");
      for (const eq of equations) res(eq, m.x, m.y);
      if (model.wedge) {
        const base = value(input.source.lines[1].b, 0);
        res({ slope: g.slope, offset: base }, m.x, m.net);
        const margin = g.slope - f.slope;
        const scale = Math.max(Math.abs(m.y), Math.abs(m.net), Math.abs(u));
        approx("两端价差", m.y - m.net, u, scale);
        approx("需求方变动", m.buyerChange, (-f.slope * u) / margin, scale);
        approx("供给方变动", m.sellerChange, (-g.slope * u) / margin, scale);
        if (m.x < 0) fail("negative quantity", "成交量不应为负。");
      }
      if (quadrants.length !== Number(!!m.x && !!m.y)) fail("axis", "坐标轴上的点不属于任何象限。");
    }
  } else {
    same("斜率", m.m, f.slope);
    same("纵截距", m.b, f.offset);
    if (f.slope) res(f, m.root, 0);
    else absent("唯一横截距", m.root);
    // Independently probe all intervals cut by the two axes.
    const root = m.root ?? 0,
      radius = Math.abs(root) + 1 + Math.abs(root) * 0.25;
    const visited = new Set();
    for (const x of [-radius, root / 2, radius]) {
      const y = f.slope * x + f.offset;
      if (x && y) visited.add(y > 0 ? (x > 0 ? 1 : 2) : x < 0 ? 3 : 4);
    }
    if (visited.size !== quadrants.length || quadrants.some((q) => !visited.has(q)))
      fail("quadrants", "直线与象限的相交范围错误。");
  }
  return result("一次关系 · 当前状态", ...rules);
}
export function checkAffineFrame(input, p, m) {
  return check(input, affineModel(input.source), p, m);
}
export function auditAffine(input, defaults) {
  const report = {
    version: "affine-1",
    scope: "一次关系族",
    rules: [],
    ok: false,
    checked: false,
    issues: [],
  };
  try {
    const model = affineModel(input.source);
    if (JSON.stringify(input.controls) !== JSON.stringify([model.control]))
      fail("controls", "参数与题设不一致。");
    same("初值", defaults.u, model.control.value);
    const { min, max } = model.control;
    const samples = new Set([...input.landmarks, ...model.references]);
    for (let i = 1; i < 64; i++) samples.add(min + ((max - min) * i) / 64);
    for (const u of samples) check(input, model, { u }, model.frame({ u }).read);
    return {
      ...report,
      ok: true,
      checked: true,
      rules: model.wedge ? [...rules, "独立复算价差与双方价格变动"] : rules,
      samples: samples.size,
    };
  } catch (error) {
    return { ...report, issues: [{ code: error.rule ?? "affine", message: error.message }] };
  }
}
