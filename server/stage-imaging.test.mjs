import test from "node:test";
import assert from "node:assert/strict";
import { composeStage, stageLab } from "./stage-tool.mjs";
import { stageCompiler, stageReadings } from "../labs/stage-model.mjs";
import { checkStageFrame } from "./stage-audit.mjs";
import { reviseStage } from "./stage-revision.mjs";
import { sceneAffinity } from "./scene-affinity.mjs";
import { imagingStatus, atScreen } from "../labs/stage-imaging-model.mjs";
import { compileImaging, verifyImaging } from "./stage-imaging.mjs";
const raw = { object: 0, screen: 90, positions: [60, 30] };
function build(imaging = raw) {
  return stageLab({ imaging, title: "物屏固定的光具座" });
}
test("清晰位置互为共轭。先对准较小的像，拖到另一个位置时像高变成原来的四倍", () => {
  const lab = build(),
    model = stageCompiler(lab.input);
  assert.equal(lab.defaults.lens, 60);
  assert.deepEqual(lab.input.imaging.sharp, [30, 60]);
  assert.equal(lab.input.imaging.focal, 20);
  for (const [lens, beta] of [
    [30, -2],
    [60, -0.5],
    [45, -0.8],
    [15, 4],
  ]) {
    const m = model.frame({ lens }).measurements;
    assert.equal(m.magnification, beta);
    assert.equal(m.focused, +(lens === 60 || lens === 30));
    assert.ok(checkStageFrame(lab.input, { lens }, stageReadings(lab.input, m)).checked);
  }
  const r = stageReadings(lab.input, model.frame({ lens: 20 }).measurements);
  assert.deepEqual(r, { u: 20, screenGap: 70, focused: 0 });
  assert.throws(() => checkStageFrame(lab.input, { lens: 20 }, { ...r, v: 0 }));
  assert.match(imagingStatus(lab.input.imaging, 20), /平行/);
  assert.match(imagingStatus(lab.input.imaging, 14), /虚像/);
  const app = composeStage({ imaging: raw });
  assert.equal(app.verified.evidence.initial.read.magnification, -0.5);
  assert.ok(app.html.includes("lens-glass"));
});
test("局部改动维持已求出的焦距与镜座位置，重算唯一焦点或无解，再用新位置反推", () => {
  const old = { ...build(), state: { lens: 27 }, version: "v" };
  const revise = (imaging) => reviseStage(old, { version: "v", imaging }).verified.evidence;
  assert.deepEqual(revise({ screen: 80 }).imaging.sharp, [40]);
  assert.equal(revise({ screen: 80 }).initial.read.u, 27);
  assert.deepEqual(revise({ screen: 79 }).imaging.sharp, []);
  assert.equal(revise({ positions: [45] }).imaging.focal, 22.5);
  assert.equal(revise({ screen: 20 }).initial.read.u, 10);
});
test("跨刻度移动，独立求交复核每一帧。临界距离两侧分别取极值", () => {
  for (const L of [0.2, 1, 10, 89, 103.5, 854]) {
    for (const f of [0.021, 0.12, 0.249999, 0.25, 0.250001, 0.6, 1, 4]) {
      const p = compileImaging({ object: -3.3, screen: L - 3.3, focal: f * L });
      const model = stageCompiler(p);
      assert.equal(p.imaging.sharp.length, f < 0.25 ? 2 : f > 0.25 ? 0 : 1);
      for (const lens of [
        ...p.imaging.sharp,
        ...Array.from(
          { length: 201 },
          (_, i) => model.driver.min + ((model.driver.max - model.driver.min) * i) / 200,
        ),
      ]) {
        const frame = model.frame({ lens });
        verifyImaging(p.imaging, frame);
        const hits = [-1, 0.24, 0.6, 1].map((h) => atScreen(p.imaging, lens, h));
        assert.equal(frame.measurements.focused, +(Math.max(...hits) - Math.min(...hits) < 1e-9));
      }
    }
  }
});
test("拒收矛盾的焦距、屏外清晰点和伪造测量，区分凹透镜与透镜组", () => {
  for (const edit of [
    { screen: -1 },
    { positions: [] },
    { positions: [30, 59] },
    { focal: 19 },
    { positions: [90] },
    { positions: [30, 30] },
    { lens: 0 },
    { lens: Infinity },
    { v: 9 },
    { positions: null },
  ]) {
    assert.throws(() => build({ ...raw, ...edit }));
  }
  const m = build(),
    frame = stageCompiler(m.input).frame();
  frame.measurements.magnification = 99;
  assert.throws(() => verifyImaging(m.input.imaging, frame));
  const q = "光具座上把凸透镜挪到20cm，屏上的像刚好清晰，怎么找另一个位置？";
  assert.equal(sceneAffinity(q)?.protocol, "imaging");
  for (const extra of ["前面还有一片凹透镜", "考虑厚透镜", "还要看色散", "不用画图"])
    assert.notEqual(sceneAffinity(q + extra)?.protocol, "imaging");
});

test("仅把固定物屏共轭或调镜位置作为光具座场景，不替用户捏造光屏位置",()=>{
 for(const q of ["凸透镜焦距10厘米，让我调物距，光屏应放在哪儿？","焦距为18 cm的会聚透镜，移动物体时在屏上清晰成像。"]) {
   assert.notEqual(sceneAffinity(q)?.protocol,"imaging");
 }
 for(const q of ["光源和光屏相距60厘米，焦距12厘米的凸透镜有几处可成像？","平移会聚透镜，焦距9cm，找屏上两个清晰的位置。"])
   assert.equal(sceneAffinity(q)?.protocol,"imaging",q);
});
