// A focus may come from a checked step or an explicit label in the student's
// note. Never turn a wrong final number into an inferred misconception.
// Only fixed teaching requests can be copied to the practice composer.
const checks = {
  单位换算: [
    "写清所求量的单位，统一单位后再代入。",
    "请改变题中的单位，让我先换算并写出所求量的单位，再核对数值。",
  ],
  正负与方向: ["标出正方向，再逐项核对符号。", "请改变正方向或符号条件，让我先判断正负，再计算。"],
  多项式系数: ["展开后按次数对齐，检查每一项的系数。", "请让我先展开并合并同类项，再逐次核对系数。"],
  二次函数顶点: ["先写成顶点式，再核对坐标的符号。", "请改变二次项和一次项的系数，让我先配方，再求顶点。"],
  二次函数零点: [
    "先判断二次项是否为零，再讨论判别式的符号。",
    "请改变参数，让我先检查二次项和判别式，再判断零点个数。",
  ],
  功与能: [
    "对比初态和末态，逐项列出能量变化与外力做功。",
    "请让我先指出初末状态，列出能量变化和做功项后再求解。",
  ],
  弹簧平衡: ["先判断物体是否平衡，再标出弹力方向。", "请让我先画受力图、写平衡关系，再求弹簧形变量。"],
  平抛分运动: [
    "分别列出水平和竖直方向的已知量，核对运动时间。",
    "请让我先分别列出两个方向的运动关系，再求解。",
  ],
  电磁受力: ["标出场方向和电荷正负，再画受力图。", "请让我先标出场方向和电荷正负，再判断受力方向。"],
  几何关系: ["在图中分开标注已知关系和要证明的关系。", "请让我先标出已知几何关系，再说明能用哪条定理。"],
  整理条件: ["分开列出已知量和所求量，圈出限制条件。", "请改变一个关键条件，让我先找出它，再独立求解。"],
  选择关系式: ["写出关系式，再找出题中允许使用它的条件。", "请让我先选出关系式并说明适用条件，再代入。"],
  计算与检验: ["保留符号列式，计算后再代回检查。", "请让我先列式再计算，最后用代入或估算核对。"],
  符号或单位: ["逐个核对量的符号和单位，再检查结果。", "请让我先检查各量的符号或单位，再计算并验算。"],
};
export const causeTags = [
  ["漏看条件", "整理条件"],
  ["思路偏差", "选择关系式"],
  ["符号或单位", "符号或单位"],
  ["计算失误", "计算与检验"],
];

export function studyFocus(attempt, note) {
  if (!attempt || attempt.status !== "wrong") return null;
  const checked = attempt.kind !== "manual" && (attempt.grader_version ?? 1) === 1;
  const step = checked && attempt.steps?.find((part) => part.status === "wrong");
  const reason = checked && (step?.reason || attempt.reason);
  const skill =
    reason && /量纲|单位/.test(reason)
      ? "单位换算"
      : reason && /符号|方向|正负/.test(reason)
        ? "正负与方向"
        : reason && /多项式系数/.test(reason)
          ? "多项式系数"
          : step?.skill;
  if (skill && Object.hasOwn(checks, skill)) {
    const [suggestion, practicePrompt] = checks[skill];
    return { skill, suggestion, practicePrompt, source: step ? "step" : "grade" };
  }
  for (const line of (note || "").split("\n").reverse()) {
    const label = line.split(/[：:]/, 1)[0].trim();
    const tag = causeTags.find(([name]) => name === label);
    if (tag) {
      const [suggestion, practicePrompt] = checks[tag[1]];
      return { skill: tag[1], label, suggestion, practicePrompt, source: "note" };
    }
  }
  return null;
}
