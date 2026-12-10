// A proposal from the model can select a teaching method, never arbitrary answer text.
const methods = {
  balance: [
    "弹簧平衡",
    "物体是否保持静止或匀速？把沿弹簧方向的力标出来。",
    "先用力的平衡求弹力，再用胡克定律连接弹力、劲度系数和形变量。",
  ],
  energy: [
    "功与能",
    "选定初态和末态，分别标出速度与形变量。瞬时速度为零时也要判断合力。",
    "列出动能和弹性势能的变化；有摩擦时把摩擦做功计入能量关系。",
  ],
  roots: [
    "二次函数零点",
    "把零点问题写成一元二次方程，先判断二次项系数是否可能为零。",
    "将零点个数转成判别式的符号条件，再单独检查临界值。",
  ],
  vertex: [
    "二次函数顶点",
    "先确定开口方向，尝试把二次式配成完全平方式。",
    "从顶点式读出对称轴和顶点；若有给定区间，再检查端点。",
  ],
  coefficient: [
    "多项式系数",
    "按未知数的次数区分各项，保留每项前面的符号。",
    "没有未知数的项是常数项，同次项需要先合并。",
  ],
  projectile: [
    "平抛分运动",
    "分别列出水平与竖直方向的已知量。",
    "两个方向经历的时间相同，找出可以先求时间的分运动。",
  ],
  field: [
    "电磁受力",
    "标出场方向和电荷正负，画出受力图。",
    "沿速度方向和垂直方向分解力，分别检查速度大小与方向的变化。",
  ],
  geometry: [
    "几何关系",
    "在图上分别标出已知关系和待证关系。",
    "寻找能把已知边、角或垂直关系联系起来的辅助线。",
  ],
  units: [
    "单位换算",
    "分别写出已有数值的单位和题目要求的单位。",
    "把换算因子写成分数，让原单位约掉，再检查数量级。",
  ],
  conditions: [
    "整理条件",
    "把所求量和已知条件分开写，哪些条件限制了答案？",
    "先写连接已知和所求的一条关系，检查是否还需要其他条件。",
  ],
  model: [
    "选择关系式",
    "用一句话说出题目描述的过程，再找出这个过程满足的条件。",
    "选择一条关系式，并指出题目中的哪句话允许使用它。",
  ],
  calculation: [
    "计算与检验",
    "先保留符号列式，检查运算次序。",
    "代回原式，检查符号、数量级和约束条件。",
  ],
};
export function chooseMethod(prompt, proposal) {
  // The actual requested quantity takes precedence over an incidental keyword.
  const clause =
    String(prompt)
      .split(/[。！？；;\n]/)
      .filter((x) => /求|判断|计算|确定|多少|几[个倍]|写出/.test(x))
      .at(-1) || String(prompt);
  const target =
    clause
      .split(/(?:判断|计算|确定|写出|求出|求)/)
      .filter(Boolean)
      .at(-1) || clause;
  if (/单位换算|换算成|换算为|转换成/.test(target)) return "units";
  if (/顶点|对称轴|最[大小]值/.test(target) && /二次|抛物线|顶点/.test(prompt))
    return "vertex";
  if (
    /零点|实根|重根|判别式|与.*轴.*交点/.test(target) &&
    /二次|抛物线|判别式/.test(prompt)
  )
    return "roots";
  if (/常数项|一次项系数|二次项系数/.test(target)) return "coefficient";
  if (/弹簧|弹性势能/.test(prompt)) {
    if (/势能|动能|能量|摩擦功|最大压缩|第一次停下|最大形变/.test(target))
      return "energy";
    if (
      /释放|碰撞|初速度|滑动|第一次停下|最大压缩/.test(prompt) &&
      !/平衡时|静止平衡/.test(target)
    )
      return "energy";
    if (
      /平衡|保持静止|悬挂|劲度系数|胡克/.test(prompt) &&
      /伸长|形变|外力|弹力|劲度|原长/.test(target)
    )
      return "balance";
  }
  if (Object.hasOwn(methods, proposal)) return proposal;
  if (/平抛|水平抛/.test(prompt)) return "projectile";
  if (/磁场|电场/.test(prompt)) return "field";
  if (/几何|三角形/.test(prompt)) return "geometry";
  return "conditions";
}
export function methodLabel(id) {
  return methods[id]?.[0] ?? "整理条件";
}
export function practiceHint(prompt, level, proposal, focus) {
  const id = ["conditions", "model", "calculation", "units"].includes(focus)
    ? focus
    : chooseMethod(prompt, proposal);
  return methods[id][Math.min(Math.max(level, 1), 2)];
}
