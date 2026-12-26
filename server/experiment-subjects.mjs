import { result, finite, same, fail, positive, absent } from "./experiment-rules.mjs";

// Cross-multiply the ray constraints, avoiding a reciprocal near each focal
// plane. Keep the renderer's relative tolerance at singular configurations.
export function opticalBench({ focal: f, focal2: g, gap: d, objectDistance: u, blocked }, m, { mode }) {
  const coincides = (x, y) => Math.abs(x - y) <= 1e-12 * Math.max(x, y);
  if (!positive(f)) fail("lens", "焦距必须为正。");
  if (mode === "pair") {
    if (!positive(g) || !positive(d)) fail("pair", "请核对第二片透镜的焦距及两镜间距。");
    same("共焦间距", m.afocalGap, f + g);
    same("焦点位置", m.offset + d, f);
    if (coincides(f + g, d)) absent("有限交点", m.imageDistance);
    else if (coincides(f, d)) same("镜面交点", m.imageDistance, 0);
    else {
      // Parallel ray at unit height leaves the second lens at height
      // 1−d/f. Its height must vanish at the reported signed offset.
      same("出射光线交点", (f + g - d) * m.imageDistance, g * (f - d));
    }
    return result("双凸透镜 · 近轴薄透镜", "焦面与镜间距", "出射光线交点或平行条件");
  }
  if (mode !== "aperture" || !positive(u) || !finite(blocked) || blocked < 0 || blocked > 100)
    fail("aperture", "请核对物距与遮挡高度。");
  // Fraction of a circular opening below a blade y. The displayed percent
  // is a height fraction; it is not an area fraction.
  const y = 1 - blocked / 50;
  const percent = 100 * (0.5 + (Math.asin(y) + y * Math.sqrt(1 - y * y)) / Math.PI);
  same("通光面积占比", m.transmission, percent, 0.01);
  const focus = coincides(u, f);
  if (focus || blocked === 100) {
    absent("有限像距", m.imageDistance);
    absent("放大率", m.magnification);
  } else {
    same("薄透镜成像", m.imageDistance * (u - f), f * u);
    same("横向放大率", u * m.magnification, -m.imageDistance);
  }
  if (!focus && u > f) same("像面照度", m.illumination, percent, 0.01);
  else absent("实像面照度", m.illumination);
  return result("圆形孔径 · 均匀照明，忽略衍射", "通光面积与遮挡高度", "成像条件和放大率", "实像面相对照度");
}

// Reconstruct the expected state by counting DNA copies, divisions and
// sister separations. No chromosome-count table is shared with the canvas.
const stages = {
  mitosis: ["start", "copy", "prophase", "plate", "separate", "nuclei", "daughter"],
  meiosis: [
    "start",
    "copy",
    "pair",
    "pairedPlate",
    "separate",
    "daughter",
    "prophase",
    "plate",
    "separate",
    "daughter",
  ],
};
export function division({ step }, m, { diploid, mode, phases, compare }) {
  if (
    !Number.isInteger(diploid) ||
    diploid % 2 ||
    diploid < 2 ||
    diploid > 120 ||
    !Number.isInteger(step) ||
    step < 0 ||
    step >= (mode ? stages[mode]?.length : 6)
  )
    fail("division", "请核对二倍体染色体数和当前阶段。");
  let anchor = step;
  if (mode) {
    if (
      !Object.hasOwn(stages, mode) ||
      phases?.length !== stages[mode].length ||
      phases[step].pattern !== stages[mode][step]
    )
      fail("phase", "分裂过程与阶段图解顺序不符。");
    // Prophase/metaphase share the post-replication count. At mitotic
    // telophase this diagram still shows one cell with two nuclei.
    anchor = (mode === "mitosis" ? [0, 1, 1, 1, 2, 2, 3] : [0, 1, 1, 1, 2, 3, 3, 3, 4, 5])[step];
    if (phases[step].anchor !== anchor) fail("anchor", "分裂阶段与计数时点不一致。");
  }
  if (compare !== undefined && (mode || compare !== "metaphase"))
    fail("phase", "分裂对照模式不符合阶段设置。");
  for (const key of mode ? [mode] : ["mitosis", "meiosis"]) {
    const state = m[key],
      reduction = key === "meiosis";
    // In the aligned view the mitotic cell waits at metaphase until
    // the right-hand cell has completed meiosis I.
    if (compare === "metaphase") anchor = reduction ? step : [0, 1, 1, 1, 2, 3][step];
    const cells = anchor < 3 ? 1 : reduction && anchor === 5 ? 4 : 2;
    const dna = anchor === 0 ? 2 : 4;
    const separated = anchor >= (reduction ? 4 : 2);
    const joined = anchor > 0 && !separated;
    const chromosomes = (diploid * (separated ? 2 : 1)) / cells;
    if (state.cells !== cells || state.dna * cells !== dna)
      fail("dna", "细胞数或每个细胞的核 DNA 含量与复制和分胞次数不符。");
    if (state.chromosomes !== chromosomes || state.centromeres !== chromosomes || state.joined !== joined)
      fail("centromeres", "染色体条数、着丝粒与姐妹染色单体分离状态不一致。");
  }
  return result("典型二倍体 · 按一个细胞计数", "分裂阶段", "核 DNA 总量", "染色体与着丝粒计数");
}

// Validate the teaching matrices directly. Softmax is checked using
// log-probability ratios, without rerunning the normalisation algorithm.
export function transformer(p, { rows }, { variant, modules, keys, source, target }) {
  const { mode, head, mask, scale = 1 } = p;
  const modes = { classic: [0, 1, 2], encoder: [0], decoder: [1] };
  const matrixKey = ["encode", "masked", "cross"][mode];
  if (
    !Object.hasOwn(modes, variant) ||
    !modes[variant].includes(mode) ||
    ![0, 1].includes(head) ||
    ![0, 1].includes(mask) ||
    !finite(scale) ||
    scale < 0 ||
    scale > 4 ||
    !Array.isArray(modules) ||
    !modules.includes(matrixKey) ||
    !Array.isArray(keys) ||
    keys.some((k) => !modules.includes(k)) ||
    !Array.isArray(source) ||
    source.length !== 4 ||
    (variant === "classic" && (!Array.isArray(target) || target.length !== 4))
  )
    fail("architecture", "注意力类型、输入长度或讲解模块与当前架构不匹配。");
  const vector = (v) => Array.isArray(v) && v.length === 2 && v.every(finite);
  if (!Array.isArray(rows) || rows.length !== 4) fail("matrix", "注意力矩阵需要四行。");
  for (const [i, { K, V, query, scores, weights, value }] of rows.entries()) {
    if (
      !vector(query) ||
      !vector(value) ||
      ![K, V, weights, scores].every((a) => Array.isArray(a) && a.length === 4) ||
      !K.every(vector) ||
      !V.every(vector)
    )
      fail("dimension", "查询、键、值向量或权重维度不一致。");
    for (let j = 0; j < 4; j++) {
      for (const k of [0, 1]) {
        same("共享键向量", K[j][k], rows[0].K[j][k]);
        same("共享值向量", V[j][k], rows[0].V[j][k]);
      }
      if (mode === 1 && mask && j > i) {
        if (scores[j] !== -Infinity || weights[j] !== 0) fail("mask", "被遮住的未来词不能参与注意力计算。");
        continue;
      }
      if (!positive(weights[j])) fail("weight", "有效位置的权重必须为正。");
      same("缩放点积", scores[j] * Math.SQRT2, query[0] * K[j][0] + query[1] * K[j][1]);
      same("相对权重", Math.log(weights[j] / weights[0]), scores[j] - scores[0], 1);
    }
    same(
      "行权重总和",
      weights.reduce((a, b) => a + b, 0),
      1,
    );
    for (const k of [0, 1]) {
      const residual = V.reduce((acc, v, j) => acc + weights[j] * (v[k] - value[k]), 0);
      same("值向量加权输出", residual, 0, 1);
      if (scale === 0) same("零倍率查询", query[k], 0);
    }
  }
  const scope = ["编码自注意力", "解码自注意力", "交叉注意力"][mode];
  return result(
    "Transformer · " + scope + "教学矩阵",
    "模块与向量维度",
    "缩放点积和行归一化",
    ...(mode === 1 && mask ? ["未来位置掩码"] : []),
    "值向量加权输出",
  );
}
