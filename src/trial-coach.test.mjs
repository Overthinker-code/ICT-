import test from "node:test";
import assert from "node:assert/strict";
import { conceptLab } from "../server/concept-lab.mjs";
import { deriveObservation } from "../server/scene-observation.mjs";
import { prediction } from "../labs/prediction.mjs";
import { explainTrial, explainState } from "../labs/coach.mjs";
import { targetFor } from "../labs/target.mjs";

const prompts = {
  slice: "用平面切一个正方体，拖动平面，怎样从三角形到六边形？同时看截面的正视图和面积。",
  pivot:
    "摆球从静止释放，摆线通过最低点时碰到悬点正下方的一颗钉子。钉子越低就越容易绕一圈吗？能把轨迹、速度、绳子何时松开演示给我看吗？",
  oil: "U 形管里先装水，再往左管倒油，为什么两边液面不齐？给我拖动油层高度和密度，看看水面差怎么变。",
  pressure: "U型管压强计，右边接大气，左边连着气囊。用手挤气囊时哪一侧升高？我希望看到压差和两边液柱一起变化。",
  freeSurface: "一辆小车上放着半杯水。突然向右加速，水面会向哪边倾？刹车呢？想拖动加速度并看到哪边先洒出来。",
  rollingRace:
    "两个半径一样的圆盘和圆环一起沿斜面滚下，谁先到底？请在同一条斜面上让我比较它们的转动、位移和用时。",
  pair: "一束平行光先后经过两片凸透镜，改变镜片间距，光最后总会会聚吗？拖动第二片透镜看看。",
  aperture: "用遮光板逐步挡住凸透镜的上半部分，蜡烛的像到底少一半还是变暗？能给我亲手挡住看看吗？",
  capillary: "水在玻璃毛细管中上升，演示液面变化",
  balance:
    "为什么拿着一根尺子沿桌边一点点往外推，推到一定位置就会掉下去？请画出支点、重心和力矩，能让我自己拖动吗？",
  clt: "多次扔骰子的平均值为什么越来越像钟形？能调样本量，观察分布吗？",
};
const labs = Object.fromEntries(Object.entries(prompts).map(([name, q]) => [name, conceptLab(q)]));
const trial = (lab, s, input) => explainTrial(lab, s, deriveObservation(lab, s), input);
const target = (lab, s, patch) => trial(lab, { ...s, ...patch }, { kind: "target", before: s });
const solve = {
  slice: { position: 25 },
  pivot: { releaseAngle: 60, pegRatio: 83.3 },
  oil: { oilDepth: 5 },
  pressure: { applied: -490 },
  freeSurface: { tankAccel: -4.7 },
  rollingRace: { slopeLength: 16 },
  pair: { gap: 14.8 },
  aperture: { blocked: 30 },
  capillary: { bore: 1.27 },
  balance: { offset: 13.2 },
  clt: { sampleSize: 40 },
};

test("当前实验的全部选项按题目条件和操作前参数复核，拖动后不沿用旧判定", () => {
  for (const [name, lab] of Object.entries(labs)) {
    const before = Object.freeze({ ...lab.defaults }),
      q = prediction(lab, before);
    const s = { ...before, ...q.patch };
    q.options.forEach((selected, choice) => {
      const request = { kind: "prediction", before, choice };
      const note = trial(lab, s, request);
      assert.equal(note?.verdict, choice === q.answer ? "correct" : "incorrect", name);
      assert.equal(note.selected, selected);
      assert.equal(note.goal, q.prompt);
      assert.ok(note.finding.includes(q.result), name);
      assert.ok(note.next, name);
      assert.equal(trial(lab, before, request), null, name);
      assert.doesNotMatch(JSON.stringify(note), /NaN|undefined|Infinity/);
    });
  }
});

test("目标按实时量值判定，恢复起点后立即失效，不能靠换题设达标", () => {
  for (const [name, lab] of Object.entries(labs)) {
    const start = Object.freeze({ ...lab.defaults });
    assert.equal(target(lab, start, {})?.verdict, "trying", name);
    const ok = target(lab, start, solve[name]);
    assert.equal(ok?.verdict, "reached", name);
    assert.match(ok.finding, /达到目标/);
    assert.equal(target(lab, start, {})?.verdict, "trying", name);
  }
  const { slice, pair, clt, rollingRace } = labs;
  assert.equal(target(slice, slice.defaults, { position: 75 }).verdict, "reached");
  assert.match(target(slice, slice.defaults, { position: 25, tilt: 30 }).finding, /方向或尺寸/);
  assert.equal(targetFor(slice, { ...slice.defaults, tilt: 0 }), null);
  assert.match(target(pair, pair.defaults, { gap: 18 }).finding, /平行/);
  assert.match(target(clt, clt.defaults, { population: 1, sampleSize: 40 }).finding, /换回/);
  assert.notEqual(target(clt, clt.defaults, { trials: 4800 }).verdict, "reached");
  assert.match(target(rollingRace, rollingRace.defaults, { slopeAngle: 15, slopeLength: 16 }).finding, /坡角/);
});

test("缺失、伪造及越界快照不产生预测成绩，非目标场景不显示多余反馈", () => {
  const lab = labs.oil,
    before = lab.defaults,
    q = prediction(lab, before);
  const good = { kind: "prediction", choice: q.answer, before };
  for (const fake of [
    { kind: "target", before, choice: 1 },
    { kind: "free" },
    null,
    { ...good, choice: -1 },
    { ...good, choice: 0.1 },
    { ...good, choice: 3 },
    { ...good, verdict: "correct" },
    { ...good, before: [] },
    { ...good, before: { ...before, oilDensity: 1e20 } },
    { ...good, before: { ...before, probeLevel: -1 } },
    { ...good, before: { ...before, oilDepth: Infinity } },
    { ...good, before: { ...before, x: 1 } },
  ]) {
    assert.equal(trial(lab, { ...before, ...q.patch }, fake), null);
  }
  assert.equal(explainTrial(lab, before, null, good), null);
  assert.equal(explainState({ ...lab, kind: "sorting" }, before, { delta: 42 }), null);
  assert.equal(explainState(lab, before, {}), null);
  assert.equal(explainState(lab, { ...before, gravity: 10 }, deriveObservation(lab, before)), null);
});

test("边界读数与操作建议一致，不把焦面、溢出和探针越界误认为常态", () => {
  const read = (lab, change) => {
    const state = { ...lab.defaults, ...change };
    return explainState(lab, state, deriveObservation(lab, state));
  };
  assert.match(read(labs.pair, { gap: 18 }).finding, /平行/);
  assert.match(read(labs.aperture, { blocked: 100 }).finding, /无像/);
  assert.match(read(labs.aperture, { objectDistance: 10 }).finding, /焦面/);
  assert.match(read(labs.freeSurface, { tankAccel: 26 }).finding, /溢出/);
  assert.match(read(labs.oil, { probeLevel: 40 }).finding, /表压同为零/);
  assert.match(read(labs.oil, { probeLevel: 22 }).finding, /不再都在水中/);
  assert.match(read(labs.capillary, { contact: 90 }).finding, /齐平/);
  assert.match(read(labs.pivot, { pegRatio: 90 }).finding, /一周/);
  assert.match(read(labs.pivot, { pegRatio: 80 }).finding, /途中松弛/);
  assert.match(read(labs.slice, { position: 107 }).finding, /没有截出多边形/);
});
