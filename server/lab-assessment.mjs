import { createHash } from "node:crypto";
// Each check has an initial prediction, a contrasting case and a delayed
// transfer. The key stays server-side. Never infer a misconception from motion.
const slit = [
  [
    "光源和探针都不动。两缝等亮，标记路径与遮住一缝相比，屏幕中央哪种更亮？",
    "标记两路",
    "遮住一缝",
    "标记消除干涉项，但仍有两路强度",
    "能分辨路径就只剩一路光",
    "以相干中央亮度为 1，两路单独都是 ¼。标记后相加得 ½，遮住一缝只剩 ¼。",
    "数一数还有几路光能到屏上。",
  ],
  [
    "两缝等亮且都开放。撤掉路径标记后，同相的中央亮度怎样改变？",
    "变成两倍",
    "保持不变",
    "同相振幅相加后再平方",
    "开放的缝数没变，强度就不变",
    "设一路振幅为 1。可区分时强度 1 + 1，撤掉标记后为 (1 + 1)²。",
    "比较先平方再加与先相加再平方。",
  ],
  [
    "换一组光强单位，两路单独光强是 1 和 ¼。在同相点做完全路径标记，标记前后分别是多少？",
    "2.25 → 1.25",
    "1.25 → 1.25",
    "振幅比为 2∶1，标记后交叉项消失",
    "任何情况下都直接相加强度",
    "同相时 (1 + 0.5)² = 2.25，完全标记后 1 + 0.25 = 1.25。画布用等亮双缝对照。",
    "先由强度开方得到振幅。",
  ],
];
const rolling = [
  [
    "圆盘和薄圆环从静止沿同一斜面纯滚动。圆盘刚滚完 4 m，圆环走了多远？",
    "3 m",
    "4 m",
    "同一时刻，位移比等于加速度比",
    "重力沿斜面的分量相同就会并排",
    "加速度为 g sin θ / (1 + k)。圆环和圆盘的 k 分别为 1 和 ½，位移比为 ¾。",
    "纯滚动时要同时加速平动和转动。",
  ],
  [
    "纯滚动时把薄圆环的质量加倍，形状和半径不变。它会追上同时释放的均匀圆盘吗？",
    "不会",
    "会",
    "I/(mR²) 不变",
    "质量越大加速度越大",
    "薄圆环的 I = mR²，质量约掉。相同时间内仍只走圆盘的 ¾。",
    "把 I = mR² 代入加速度公式。",
  ],
  [
    "换成完全光滑的斜面，两者从静止释放，谁先到？",
    "同时",
    "圆盘",
    "没有切向摩擦，二者都只平动",
    "转动惯量较小的物体总是更快",
    "重力与支持力对质心的力矩都为零，二者均以 g sin θ 下滑。对照画布中的纯滚动条件。",
    "找出能让物体绕质心转动的力。",
  ],
];
const photo = [
  [
    "固定高于截止值的频率，光强加倍，最大初动能会怎样？",
    "不变",
    "加倍",
    "每个光子能量不变",
    "更多光子会合并能量",
    "在单光子模型下，光强改变光子通量，最大初动能仍为 hν − W。",
    "分清一个光子的能量和光子数。",
  ],
  [
    "频率低于截止值，增加光强能产生光电子吗？",
    "不能",
    "能",
    "一个光子的能量仍不足",
    "金属可以一直积累能量",
    "单光子模型要求 hν 至少达到逸出功。",
    "比较 hν 和 W。",
  ],
  [
    "有光电子逸出时，提高反向电压直到光电流为零，此时还有电子逸出吗？",
    "有",
    "没有",
    "反向电场影响收集",
    "电压改变了光子能量",
    "遏止时光电子仍逸出，只是到不了收集极。",
    "观察金属表面和收集极两个位置。",
  ],
];
const integral = [
  [
    "对一个积分值为 3 的区间，交换上下限后积分是多少？",
    "−3",
    "3",
    "每个有向小区间都反向",
    "面积只能为正",
    "交换上下限后有向积分变号，图形的几何面积保持不变。",
    "看每个小矩形的宽度符号。",
  ],
  [
    "从左往右，轴上面积 3，轴下面积 2，定积分为多少？",
    "1",
    "5",
    "轴下贡献为负",
    "两部分面积直接相加",
    "积分是 3 − 2，几何面积才是 3 + 2。",
    "先把轴下小矩形染成另一种颜色。",
  ],
  [
    "速度随时间先正后负，两段面积大小相等且非零，什么量为零？",
    "位移",
    "路程",
    "速度积分会抵消",
    "距离也带方向",
    "净位移为零，路程是速度绝对值的积分。",
    "回到出发点有没有走过路？",
  ],
];
const geometry = [
  [
    "长方体和非零截面一起以同一中心放大 2 倍，截面积变成几倍？",
    "4 倍",
    "2 倍",
    "截面内两个独立方向的长度都加倍",
    "只有截面边长变大一倍",
    "把截面分成三角形。底和高都加倍，每块面积都变成 4 倍。",
    "先看截面里一个小三角形。",
  ],
  [
    "平面平行于长方体底面，在内部向上平移，截面积如何变化？",
    "保持不变",
    "随高度增大",
    "平行截面的长宽不变",
    "切得越高面积越大",
    "每条竖棱上的交点都升高相同距离，投影与底面重合。",
    "把截面投影到底面。",
  ],
  [
    "两个相似立体体积比为 27∶1，对应截面的面积比是多少？",
    "9∶1",
    "27∶1",
    "先对体积比开立方，再平方",
    "所有量都按体积缩放",
    "相似比为 3，面积比为 3²。这里需要截面也互相对应。",
    "从体积恢复线性比例。",
  ],
];
const neutral = [
  [
    "强酸强碱等浓度、等体积，25 ℃ 恰好完全中和，pH 约为多少？",
    "7",
    "0",
    "水中氢离子与氢氧根浓度相等",
    "氢离子完全消失了",
    "此时水仍有自解离，[H⁺] = 10⁻⁷ mol/L。",
    "想想水的离子积。",
  ],
  [
    "过量强酸溶液加水稀释，pH 怎样变化？",
    "升高",
    "降低",
    "氢离子浓度下降",
    "加入的水会增加酸性",
    "稀释使 pH 向中性靠近。",
    "pH 是氢离子浓度数值的负对数。",
  ],
  [
    "一元强酸浓度是 NaOH 的两倍，恰好完全中和时碱液体积是酸液的几倍？",
    "2 倍",
    "½ 倍",
    "物质的量相等",
    "体积和浓度成正比",
    "由 c酸V酸 = c碱V碱，得 V碱 = 2V酸。",
    "先列出两边的物质的量。",
  ],
];
const bank = {
  double_slit: ["双缝干涉", slit],
  photoelectric: ["光电效应", photo],
  rollingRace: ["转动与滚动", rolling],
  calculus: ["定积分", integral],
  neutralization: ["酸碱中和", neutral],
  slice: ["立体截面", geometry],
  solid_section: ["立体截面", geometry],
  box_section: ["立体截面", geometry],
};
export function assessment(kind, input = {}, last, now = Date.now(), context) {
  if (!Object.hasOwn(bank, kind)) return null;
  if (
    kind === "rollingRace" &&
    (!input.bodies?.includes("disk") || !input.bodies.includes("ring") || input.smooth)
  )
    return null;
  const [skill, list] = bank[kind];
  const delayed = !!last && last.status === "correct" && last.due <= now;
  const index = delayed ? 2 : last ? (last.index === 0 ? 1 : 0) : 0;
  let [prompt, right, wrong, basis, distractor, explanation, hint] = list[index];
  const p = context?.p,
    m = context?.reading.measurements;
  if (p && index === 0) {
    if (kind === "rollingRace" && p.slopeLength !== 4) {
      const length = p.slopeLength,
        distance = Number((length * 0.75).toPrecision(6));
      prompt = "圆盘刚滚完 " + length + " m 时，同坡同时从静止纯滚动的薄圆环走了多远？";
      right = distance + " m";
      wrong = length + " m";
      explanation += " 所以是 " + length + " × ¾ = " + distance + " m。";
    }
    if (kind === "calculus" && Number.isFinite(m.integral) && Math.abs(m.integral) > 1e-9) {
      const area = Number(m.integral.toPrecision(6));
      prompt = "画布当前的有向积分约为 " + area + "。只交换积分上下限，新结果约为多少？";
      right = String(-area);
      wrong = String(area);
    }
    if (kind === "photoelectric" && m.photon < p.work) {
      prompt =
        "当前单个光子能量 " +
        Number(m.photon.toPrecision(4)) +
        " eV，逸出功 " +
        p.work +
        " eV。保持频率不变，增加光强能否使电子逸出？";
      right = "不能";
      wrong = "能";
      basis = "单个光子的能量低于逸出功";
      explanation = "在单光子模型中，提高光强只增加入射光子数。单个光子的能量仍不足以使电子逸出。";
    }
  }
  const answer = Number((kind.length + index) % 3 === 0),
    reason = Number((skill.length + index) % 2 === 0);
  const choices = answer ? [wrong, right] : [right, wrong];
  if (kind === "double_slit" && index === 0) choices.push("一样亮");
  const reasons = reason ? [distractor, basis] : [basis, distractor];
  reasons.push("还不确定");
  return {
    answer,
    reason,
    explanation,
    public: {
      skill,
      index,
      delayed,
      prompt,
      choices,
      reasons,
      hint,
      previous: last?.id ?? null,
      ...(prompt !== list[index][0] && {
        fingerprint: createHash("sha256").update(prompt).digest("hex").slice(0, 16),
      }),
    },
  };
}

// A correct choice with an incomplete explanation needs a follow-up, not a
// mastery flag. Even a perfect hinted attempt cannot pass delayed transfer.
export function gradePrediction(question, attempt, now) {
  const correct = question.answer === attempt.choice;
  const justified = question.reason === attempt.reason;
  const uncertain = attempt.reason === 2;
  const { hinted } = attempt;
  let status = "pending",
    reason;
  const verified = question.public.delayed && correct && justified && !hinted;
  if (correct && justified) {
    status = "correct";
    reason = verified ? "延迟迁移通过" : hinted ? "提示后完成" : "独立完成";
  } else if (correct) reason = "预测正确，原因待确认";
  else if (justified) reason = "依据正确，请复查结论";
  else if (uncertain) reason = "先对照现象，再说明理由";
  else {
    status = "wrong";
    reason = "预测与依据都需复查";
  }
  const days = verified ? 7 : status === "correct" ? 1 : 0;
  return { status, reason, verified, hinted, due: now + days * 86400000 };
}
