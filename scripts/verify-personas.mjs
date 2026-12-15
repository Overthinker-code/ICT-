// Development scenarios. Not a blind set, nor observations of human learners.
import { offline, measure } from "../benchmarks/measure.mjs";
const cases = [
  ["小学", "我上小学，彩虹是怎么出现的？", "主虹", "折射"],
  ["小学", "为什么月亮有时圆有时弯？", "月相", "反射"],
  ["小学", "我小学五年级，想用画图弄懂三角形面积为什么要除以2。", "三角形", "同底"],
  ["通识", "我的公交车往右开，刹车时车里挂着的小球会往哪边偏？", "车厢", "偏向右"],
  ["中学", "匀加速小车上悬挂单摆，摆线向哪边偏？", "车厢", "偏向左"],
  ["大学", "车轮边缘一点的轨迹为什么是摆线？", "摆线", "轮缘"],
  ["小学", "一片绿叶白天会呼吸吗？", "绿叶", "细胞呼吸"],
  ["中学", "能不能给我看看有丝分裂，特别是着丝粒分裂前后，2n=8 的染色体数？", "有丝分裂", "8 条"],
  ["大学", "y=x²和y=3x之间的面积，用阴影表示。", "曲线", "4.5"],
  ["大学", "我在学定积分，画一下 y=x 在 -3 到 2 的正负面积", "定积分", "-2.5"],
  ["大学", "我是学计算机的，用插入排序演示 5 3 2 4", "插入排序", "5,3,2,4"],
  ["专业", "带我看 Transformer 和 Attention 的架构和矩阵", "Transformer", "注意力"],
  ["专业", "从光学工程的角度，遮住凸透镜一半，会丢掉半个像吗？", "凸透镜", "完整"],
  ["专业", "给我搭一个曲柄滑块机构，观察滑块的速度。", "曲柄", "导轨"],
  [
    "中学",
    "光电效应，金属逸出功是 2.5 eV，用光子能量 2 eV 的光照，光强提高十倍会怎样？",
    "光电效应",
    "低于逸出功",
  ],
  ["中学", "演示斜抛运动", "斜抛", "仰角"],
  ["中学", "模拟并联电路，电源电压6V，两个电阻分别3Ω和6Ω，电流是多少？", "并联", "3 A"],
  ["中学", "双缝实验", "双缝", "条纹"],
  ["通识", "我想看看经济学里的价格上限是怎么影响供需的", "价格上限", "4.8"],
  ["通识", "解释一下月食为什么不是每个月都有。", "月食", "地球"],
  ["大学", "给我画一个傅里叶级数合成方波的实验", "方波", "奇次"],
  ["通识", "别画图，一句话说清楚导数跟切线斜率什么关系。", "", "切线斜率"],
  ["中学", "想看勾股定理的拼图证明", "勾股", "直角"],
  ["通识", "光的波粒二象性", "波粒", "光子"],
  ["中学", "演示酸碱中和滴定", "中和", "pH"],
  ["专业", "把一束光从玻璃射向空气，演示全反射。", "全反射", "临界"],
];
const baseline = process.argv.includes("--baseline");
const failures = [];
async function validateCanvas(artifacts, api) {
  for (const { id } of artifacts) {
    const path = "artifacts/" + id;
    const scene = await api(path);
    const checked = await api(path + "/check", { values: scene.defaults, measurements: { fake: 1 } });
    if (!checked.verification?.checked || !checked.question?.prompt || "fake" in checked.reading.measurements)
      throw Error("读数或预测题未通过复核 " + scene.title);
  }
}
const groups = baseline ? ["B"] : ["C", "D"];
for (const group of groups) {
  const scores = {};
  await offline(
    group,
    async (base) => {
      for (let i = 0; i < cases.length; i += 4) {
        await Promise.all(
          cases.slice(i, i + 4).map(async ([role, query, title, concept]) => {
            const r = await measure(base, group, query, 15000, true, baseline ? undefined : validateCanvas);
            const visual = title ? r.titles.some((t) => t.includes(title)) : r.titles.length === 0;
            const usesExample = [
              "主虹",
              "月相",
              "三角形",
              "绿叶",
              "价格上限",
              "月食",
              "方波",
              "车厢",
              "有丝分裂",
              "曲线",
              "插入排序",
              "Transformer",
              "中和",
            ].includes(title);
            const guided = r.answer.includes("先想一想") && r.answer.includes("自己检查") && r.recalled > 0;
            const pass =
              r.outcome === "done" &&
              visual &&
              r.answer.includes(concept) &&
              (baseline ||
                (group === "D" && usesExample ? guided : group === "D" || (!r.recalled && !guided)));
            if (!pass) failures.push({ group, query, titles: r.titles, concept, guided });
            const row = (scores[role] ??= { pass: 0, total: 0 });
            row.total++;
            if (pass) row.pass++;
          }),
        );
      }
    },
    "4a342c5e79bcc597661c37b21ee38bd1a495f86c",
  );
  console.log(group, scores);
}
console.log("未通过", failures.length, failures);
if (!baseline && failures.length) process.exitCode = 1;
