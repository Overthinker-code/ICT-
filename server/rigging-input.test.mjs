import test from "node:test";
import assert from "node:assert/strict";
import { stageCompiler } from "../labs/stage-model.mjs";
import { stageLab, composeStage } from "./stage-tool.mjs";
import { reviseStage } from "./stage-revision.mjs";
import { readConceptScene, refreshConceptView, conceptSource } from "./concept-artifact.mjs";
import { sceneAffinity } from "./scene-affinity.mjs";

const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-7, a + " ≠ " + b);
const title = "比较不同位置的读数";
const hoist = { leftKg: 6, rightKg: 4, gravity: 9.81, rightDownSpeed: 0.5, duration: 1 };
const bed = { gaps: [2, 0, 3.5, 4], rates: [5, 2, 1, 3], stroke: 6 };
test("按原始质量和有符号初速搭建，两侧方向、张力、回程和读数在任意时间一致", () => {
  for (const [leftKg, rightKg] of [
    [6, 4],
    [0.2, 0.45],
    [4.25, 3.5],
  ]) {
    for (const rightDownSpeed of [-1.1, 0, 0.5]) {
      const g = 9.81,
        h = { ...hoist, leftKg, rightKg, rightDownSpeed },
        a = ((rightKg - leftKg) * g) / (leftKg + rightKg);
      const artifact = composeStage({ title, hoist: h });
      assert.ok(artifact.html, artifact.summary);
      const input = readConceptScene(artifact.html).input;
      const model = stageCompiler(input);
      assert.deepEqual(input.rigging.spec, { hoist: h });
      assert.equal(artifact.verified.solvedByConstraint, true);
      const balance = artifact.verified.evidence.rigging.forceBalance;
      assert.equal(balance.M,Math.max(leftKg,rightKg));
      assert.equal(balance.m,Math.min(leftKg,rightKg));
      assert.equal(balance.equations[1],"T − m g = m a");
      const turn = -rightDownSpeed / a;
      if (turn > 0 && turn < 1) close(input.rigging.law.turnAtSeconds, turn);
      for (const time of [0, 0.0031, 0.25, 0.481, 0.989, 1]) {
        const { points, measurements: m } = model.frame({ time });
        const y = (rightDownSpeed + (a * time) / 2) * time;
        close(points.massR.y, -y);
        close(points.massL.y, y);
        close(m.rightPosition, y);
        close(m.rightSpeed, rightDownSpeed + time * a);
        close(m.pull, (2 * g) / (1 / leftKg + 1 / rightKg));
      }
    }
  }
});
test("从一开始受力、延后接触和同时接触，验证每根弹簧和合力", () => {
  for (const unit of ["mm", "m", "cm"]) {
    for (const gaps of [[2, 0], [0, 0.25, 0.25], bed.gaps]) {
      const rates = bed.rates.slice(0, gaps.length);
      const artifact = composeStage({ title, unit, springBed: { ...bed, rates, gaps } });
      assert.ok(artifact.html, artifact.summary);
      const input = readConceptScene(artifact.html).input;
      const model = stageCompiler(input);
      assert.deepEqual(
        input.rigging.law.supports.map((o) => o.gap),
        gaps,
      );
      for (const d of [0, 0.035, 0.25, 1.99, 2, 2.01, 3.5, 4, 5.8, 6]) {
        const { points, measurements: m } = model.frame({ d });
        const force = gaps.map((g, j) => Math.max(0, d - g) * rates[j]);
        force.forEach((f, j) => {
          close(m["meter" + j], f);
          close(points.L.y - points["top" + j].y, Math.max(0, gaps[j] - d));
        });
        close(
          m.sum,
          force.reduce((a, b) => a + b, 0),
        );
      }
    }
  }
});
test("交换重物后零初速可序列化回放，非零方向和被篡改的装配仍严格复核", () => {
  for (const v of [-.125,0,.125]) {
    const source = { ...hoist, leftKg:4, rightKg:6, rightDownSpeed:v };
    const prior = { ...stageLab({title,hoist:source}), state:{time:.2}, version:"source" };
    const changed = reviseStage(prior,{version:"source", hoist:{leftKg:6,rightKg:4}});
    assert.ok(changed.html,changed.summary);
    const storage = conceptSource(changed.html);
    const reloaded = refreshConceptView(storage);
    assert.ok(reloaded.includes("<!doctype html>"));
    const restored = readConceptScene(reloaded);
    assert.ok(restored,"装配应当保留，而不是停用控件");
    assert.equal(conceptSource(reloaded),storage);
    assert.equal(refreshConceptView(reloaded),reloaded);
    assert.equal(restored.input.rigging.law.heavyDownInitialSpeed,v===0?0:-v);
    assert.equal(restored.input.rigging.law.heavyDownSign,-1);
    assert.equal(restored.defaults.time,.2);
    const model=stageCompiler(restored.input);
    const a=(4-6)*hoist.gravity/(4+6);
    for(const t of [0,.1,.5,1]){
      const shot=model.frame({time:t});
      close(shot.measurements.rightSpeed,v+a*t);
      close(shot.measurements.rightPosition,v*t+a*t*t/2);
      close(shot.measurements.pull,4*(hoist.gravity-a));
    }
    for(const [key,value] of [["heavyDownSign",1],["heavyDownInitialSpeed",.003],["tensionN",99]]){
      const copy=structuredClone(restored);
      copy.input.rigging.law[key]=value;
      const tampered='<script type="application/json" id="lab-data">'+JSON.stringify(copy)+'</script>';
      assert.match(refreshConceptView(tampered),/停用旧读数/);
    }
  }
});

test("改质量或弹簧间隙时保留未修改的原始量和当前手柄位置", () => {
  for (const [raw, patch, state] of [
    [{ hoist }, { hoist: { rightKg: 8 } }, { time: 0.365 }],
    [{ springBed: bed, unit: "cm" }, { springBed: { gaps: [0, 0, 1, 2] } }, { d: 2.4 }],
  ]) {
    const prior = { ...stageLab({ title, ...raw }), state, version: "old" };
    const next = reviseStage(prior, { version: "old", ...patch });
    assert.ok(next.html, next.summary);
    const { input } = readConceptScene(next.html),
      key = Object.keys(patch)[0];
    assert.deepEqual(input.rigging.spec[key], { ...raw[key], ...patch[key] });
    assert.deepEqual(prior.input.rigging.spec[key], raw[key]);
    close(input.controls[0].value, state[input.driver]);
    assert.ok(reviseStage(prior, { ...patch, version: "old", points: [] }).error);
  }
});
test("拒绝偷带结论、约束错误、物理装置误配，其他装置留给通用求解器", () => {
  for (const raw of [
    { hoist, unit: "mm" },
    { hoist, values: [] },
    { hoist: { ...hoist, leftKg: 4 } },
    { hoist: { ...hoist, gravity: 0 } },
    { hoist: { ...hoist, result: 1 } },
    { unit: "mm", springBed: { ...bed, rates: [2] } },
    { unit: "cm", springBed: { ...bed, stroke: 3 } },
  ])
    assert.throws(() => stageLab({ title, ...raw }));
  for (const [text, protocol, other] of [
    ["定滑轮左边3kg右边2kg，g=10，2秒时张力是多少？", "hoist", "有质量的滑轮"],
    ["压板竖直下压，左右弹簧间隙为0与3mm，劲度分别是3和4N/mm，求支持力。", "springBed", "允许转动"],
  ]) {
    assert.equal(sceneAffinity(text)?.protocol, protocol);
    assert.notEqual(sceneAffinity(other + text)?.protocol, protocol);
  }
});
test("滑轨记号距墙端时先换算基准，越界尝试不改变物理行程的半径范围", () => {
  const artifact = composeStage({
    title,
    unit: "cm",
    slider: { length: 10, from: "wall", distance: 4, widths: [1, 8, 11] },
  });
  assert.ok(artifact.html, artifact.summary);
  const e = artifact.verified.evidence.slider.fullTravel;
  assert.deepEqual(e.range, [4, 6]);
  assert.deepEqual(e.originDistanceAtEnds, [6, 4]);
});
