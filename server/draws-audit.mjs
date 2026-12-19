import { same, fail } from "./experiment-rules.mjs";

// Hypergeometric / binomial counts by composition instead of walking the
// tree. Order-specific events take half the mixed mass by symmetry.
export function verifyDraws(s, p, m, model) {
  const f = model.frame(p);
  const { index, put, goal } = f;
  const expected = (bin, replace) => {
    const [a, b] = bin.counts,
      total = a + b;
    const pair = (n) => (replace ? n * n : n * (n - 1));
    const ways = pair(total);
    const aa = pair(a),
      bb = pair(b),
      mixed = ways - aa - bb;
    return [aa, mixed / 2, mixed / 2, bb, mixed, aa + bb, ways - bb, ways - aa][goal] / ways;
  };
  const bin = s.bins[index],
    local = expected(bin, put);
  same(
    "路径总和",
    f.paths.reduce((n, v) => n + v.mass, 0),
    1,
  );
  same(
    "选中分支",
    f.paths.reduce((n, v) => n + (v.on ? v.mass : 0), 0),
    local,
  );
  same("事件的条件概率", m.conditional, local * 100);
  if (s.bins.length === 1) {
    const alt = expected(bin, !put) * 100;
    same("换规则", m.alternative, alt);
    same("概率差", m.difference, local * 100 - alt, 100);
    return;
  }
  const normalization = s.bins.reduce((sum, v) => sum + (v.weight ?? 1), 0);
  const joint = s.bins.map((b) => expected(b, put) * (b.weight ?? 1));
  const sum = joint.reduce((n, v) => n + v, 0);
  same("来源占比", m.prior, (100 * (bin.weight ?? 1)) / normalization);
  same("联合概率", m.joint, (100 * joint[index]) / normalization);
  same("全概率", m.total, (100 * sum) / normalization);
  if (sum) same("条件下来源占比", f.posterior, joint[index] / sum);
  else if (f.posterior !== null) fail("condition", "不能对零概率事件追问来源。");
}
