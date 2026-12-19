import assert from "node:assert/strict";
import test from "node:test";
import { stageLab, composeStage } from "./stage-tool.mjs";
import { stageCompiler, stageReadings } from "../labs/stage-model.mjs";
import { verifySliderFrame, compileSlider } from "./stage-slider.mjs";
import { sceneAffinity } from "./scene-affinity.mjs";
import { checkStageFrame } from "./stage-audit.mjs";
import { reviseStage } from "./stage-revision.mjs";

test("双滑轨从题设指定端测距，任意杆长和朝向都能独立回代", () => {
  for (const L of [0.2, 2, 9.5, 16, 71, 1234])
    for (const ratio of [0, 0.12, 0.45, 0.5, 0.66, 0.95, 1])
      for (const from of ["wall", "floor"]) {
        const input = compileSlider({ length: L, from, distance: L * ratio }, "cm"),
          model = stageCompiler(input);
        for (let k = 0; k <= 60; k++) {
          const w = k === 60 ? L : (L * k) / 60,
            f = model.frame({ w });
          verifySliderFrame(input.slider, f);
          const expected = ratio * L,
            p = f.points.P,
            anchor = from === "wall" ? f.points.A : f.points.B;
          assert.ok(Math.abs(Math.hypot(p.x - anchor.x, p.y - anchor.y) - expected) < L * 1e-8);
        }
      }
});
test("不因杆长不变就放行分点反置，端点在不同单位下独立核对", () => {
  const prompt = "一根长 5 m 的杆沿墙滑动，从触地点 125 厘米处标出记号。底端从墙脚向外，求轨迹。";
  assert.equal(sceneAffinity(prompt)?.protocol, "slider");
  const bad = composeStage(
    { title: "位置", unit: "m", slider: { length: 5, from: "wall", distance: 1.25 } },
    null,
    prompt,
  );
  assert.ok(bad.repairCanvas);
  assert.match(bad.summary, /floor/);
  const setup = { length: 5, from: "floor", distance: 1.25 };
  const lab = stageLab({ title: "双滑轨", unit: "m", slider: setup }, null, prompt);
  const f = stageCompiler(lab.input).frame({ w: 3 });
  assert.deepEqual(f.points.P, { x: 2.25, y: 1 });
  f.points.P = { x: 0.75, y: 3 };
  assert.throws(() => verifySliderFrame(lab.input.slider, f));
  assert.ok(!sceneAffinity("一根长 5 m 的杆沿墙滑动，已知底端速度，求角速度。")?.protocol);
});
test("剪叉的中铰和对角线约束分开核对，不用零高度冒充无解", () => {
  const slider = { length: 10, crossed: true, widths: [8, 6, 12] };
  const a = stageLab({ title: "升降", unit: "分米", slider });
  const b = stageCompiler(a.input);
  assert.equal(b.frame().measurements.height, 6);
  assert.equal(b.frame({ w: 6 }).measurements.height, 8);
  const m = b.frame({ w: 12 }).measurements;
  assert.deepEqual(stageReadings(a.input, m), { width: 12, gap: 2 });
  assert.ok(checkStageFrame(a.input, { w: 12 }, { width: 12, gap: 2 }).checked);
  assert.throws(() => checkStageFrame(a.input, { w: 12 }, m));
  assert.ok(!composeStage({ slider: { length: 10, from: "wall", distance: 11 } }).html);
  const c = reviseStage({ ...a, state: { w: 6 }, version: 2 }, { version: 2, slider: { length: 12 } });
  assert.ok(c.verification?.checked, c.summary);
  assert.equal(c.verified.controls[0].value, 6);
});
test("分隔键是实际极值时与未给叶页的普通查询有别", () => {
  for (const rule of ["left", "right"]) {
    const item = composeStage({
      title: "边界",
      discrete: { kind: "index", rule, separators: [14, 38], queries: [38, 34, 14] },
    });
    const q = item.verified.evidence.queries;
    assert.deepEqual(
      q.map((x) => x.givenHit),
      [true, null, true],
    );
    assert.equal(q[0].branchFromLeft, rule === "left" ? 2 : 3);
  }
});
