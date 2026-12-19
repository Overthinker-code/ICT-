import test from "node:test";
import assert from "node:assert/strict";
import { compileImaging, verifyImaging } from "./stage-imaging.mjs";
import { stageLab, composeStage, stageTool } from "./stage-tool.mjs";
import { stageCompiler, stageReadings } from "../labs/stage-model.mjs";
import { checkStageFrame } from "./stage-audit.mjs";
import { reviseStage } from "./stage-revision.mjs";
import { sceneAffinity, focusedDefinitions, stagePrompt } from "./scene-affinity.mjs";
import { narrationGuide } from "./scene-narration.mjs";
import { readConceptScene } from "./concept-artifact.mjs";

const source = { parallel: true, focal: 20, screen: 28 };
const build = patch => stageLab({ unit: "mm", imaging: { ...source, ...patch } });
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-10 * Math.max(1, Math.abs(b)), a + " vs " + b);

test("平行束固定屏只调光。保持有向光线、未知束径与真实读数", () => {
  const q = "焦距20毫米的薄凸透镜会聚平行光。墙和透镜不能移动，距离28毫米，只改变光强。";
  const result = composeStage({ imaging: source, unit: "mm" }, undefined, q);
  const lab = readConceptScene(result.html);
  const model = stageCompiler(lab.input);
  const e = result.verified.evidence;
  assert.equal(e.imaging.fixedScreen, true);
  assert.deepEqual(model.controls.map(c => c.key), ["brightness"]);
  assert.match(result.summary, /焦点后 8 mm/);
  assert.match(narrationGuide(result.verified), /光强/);
  assert.deepEqual(e.initial.read, { screenGap: 28, offset: 8, spotRatio: 0.4, focused: 0 });
  assert.ok(e.observations.every(o => o.read.spotRatio === 0.4 && !Object.hasOwn(o.read, "spotWidth")));
  near(e.imaging.heightRatio, -0.4);
  for (const brightness of [0.1, 0.27, 1, 2, 3]) {
    const shot = model.frame({ brightness });
    near(shot.points.HitA.y, -0.4);
    near(shot.points.HitB.y, 0.4);
    near(shot.objects[0].fill, brightness / 3);
    assert.deepEqual(stageReadings(lab.input, shot.measurements), e.initial.read);
    assert.ok(checkStageFrame(lab.input, { brightness }, shot.measurements).checked);
  }
  assert.throws(() => checkStageFrame(lab.input, { brightness: 1 }, { ...e.initial.read, spotWidth: 4 }));
  assert.throws(() => checkStageFrame(lab.input, { brightness: 1, screenAt: 20 }, e.initial.read));
});

test("从近焦前到焦后，光束直径取绝对值，边缘光线有符号，恰在焦面才聚成点", () => {
  for (const focal of [0.00025, 0.19, 1, 17.83, 125, 860]) {
    const diameter = focal * 0.13;
    for (const multiple of [0.05, 1, 1.9, 3.7, 7.5]) {
      const lab = build({ focal, diameter, screen: focal * multiple });
      const model = stageCompiler(lab.input);
      const { min, max } = model.driver;
      const tick = 1000 * (focal - min) / (max - min);
      near(tick, Math.round(tick));
      const onTick = min + Math.round(tick) / 1000 * (max - min);
      assert.equal(model.frame({ screenAt: onTick, brightness: 1 }).measurements.focused, 1);
      assert.ok(lab.input.stops.some(s => s.set.screenAt === focal));
      for (const t of [min, 0.3 * focal, focal * (1 - 1e-9), focal, focal * (1 + 1e-9), focal * 2, max]) {
        const state = { screenAt: t, brightness: 1.75 };
        const frame = model.frame(state);
        const m = frame.measurements;
        near(m.spotWidth, Math.abs(diameter - diameter * t / focal));
        near(frame.points.HitA.y, 1 - t / focal);
        assert.equal(m.focused, Number(t === focal));
        assert.equal(Math.sign(m.offset), Math.sign(t - focal));
        assert.ok(checkStageFrame(lab.input, state, m).checked);
      }
    }
  }
});

test("前后屏位可有相同斑径，不可交换射线、伪造焦点、光强或源数据", () => {
  const lab = build({ diameter: 2 });
  const model = stageCompiler(lab.input);
  const sample = screenAt => model.frame({ screenAt, brightness: 1 });
  near(sample(12).measurements.spotWidth, sample(28).measurements.spotWidth);
  for (const mutate of [
    s => { s.points.HitA.y *= -1; },
    s => { s.points.HitB.x = 0.5; },
    s => { s.points.F.x = 1.1; },
    s => { s.objects[0].fill = 1; },
    s => { s.measurements.focused = 1; },
    s => { s.measurements.offset *= -1; },
    s => { s.measurements.spotRatio += 0.3; },
    s => { delete s.measurements.spotWidth; },
  ]) {
    const frame = sample(28);
    mutate(frame);
    assert.throws(() => verifyImaging(lab.input.imaging, frame));
  }
  assert.throws(() => verifyImaging({ ...lab.input.imaging, focal: 10 }, sample(28)));
  for (const patch of [
    { focal: 0 }, { focal: -9 }, { screen: -4 }, { screen: Infinity },
    { diameter: 0 }, { diameter: 200 }, { diameter: null },
    { brightness: 0 }, { brightness: NaN }, { brightness: 4 },
    { fixedScreen: "false" }, { positions: [3] }, { object: 0 }, { spotRatio: 1 },
  ]) assert.throws(() => compileImaging({ ...source, ...patch }));
});

test("局部修改沿用真实屏位和光强，切换固定条件后仍按新焦距复算", () => {
  const old = { ...build({ diameter: 2 }), state: { screenAt: 24, brightness: 0.75 }, version: "edit" };
  const revised = reviseStage(old, { version: "edit", imaging: { focal: 24, fixedScreen: true } });
  const { imaging, initial } = revised.verified.evidence;
  assert.equal(imaging.brightness, 0.75);
  assert.equal(imaging.screen, 24);
  assert.equal(initial.read.focused, 1);
  assert.equal(initial.read.spotWidth, 0);
  const next = { ...readConceptScene(revised.html), state: { brightness: 2 }, version: "again" };
  const moved = reviseStage(next, { version: "again", imaging: { fixedScreen: false, screen: 12 } });
  assert.equal(moved.verified.evidence.initial.read.spotWidth, 1);
  assert.equal(moved.verified.evidence.imaging.brightness, 2);
});

test("区分轴向准直束、有限物体及超出薄透镜假设的情境", () => {
  const q = "一束平行光通过焦距7英寸的凸透镜，移动光屏会怎样改变斑点？";
  const focus = sceneAffinity(q);
  assert.deepEqual(focus, { method: "compose_scene", protocol: "imaging", kind: "parallel" });
  assert.match(stagePrompt(focus), /fixedScreen/);
  const defs = [{ function: { name: "x", parameters: stageTool.inputSchema } }];
  const narrowed = focusedDefinitions(focus, defs, new Map([["x", stageTool]]));
  const schema = narrowed[0].function.parameters.properties.imaging;
  assert.deepEqual(schema.required, ["parallel", "focal", "screen"]);
  assert.ok(!Object.hasOwn(schema.properties, "object"));
  assert.equal(sceneAffinity("光屏与蜡烛相距70 cm，移动凸透镜得到清晰像，画一条平行光线。")?.protocol, "imaging");
  for (const extra of ["斜入射", "还有一片凹透镜", "倾斜光屏", "需考虑衍射", "两片凸透镜"]) {
    assert.notEqual(sceneAffinity(q + extra)?.kind, "parallel");
    assert.equal(composeStage({ imaging: source }, undefined, q + extra).error, true);
  }
});

test("移动屏优先对照焦点两侧等距位置，实测光斑等宽且上下两光线互换", () => {
  for(const [focal,screen,diameter] of [[30,18,2.5],[14,22,1.5],[40,8,undefined],[2,1.35,.07]]){
    const source={parallel:true,screen,focal,...(diameter!=null && {diameter})};
    const result=composeStage({imaging:source,unit:"cm"});
    const lab=readConceptScene(result.html), model=stageCompiler(lab.input);
    const pair=result.verified.evidence.imaging.symmetricScreens;
    near(pair.positions[1],2*focal-screen);
    assert.equal(pair.spotRatio,Number(Math.abs(1-screen/focal).toPrecision(9)));
    const [left,right]=pair.positions.map(screenAt=>model.frame({screenAt,brightness:1}));
    near(left.points.HitA.y,right.points.HitB.y);
    near(left.measurements.spotRatio,right.measurements.spotRatio);
    if (diameter) {
      near(left.measurements.spotWidth,diameter*Math.abs(1-screen/focal));
      assert.equal(pair.spotWidth,Number(left.measurements.spotWidth.toPrecision(9)));
    }
    else assert.ok(!Object.hasOwn(pair,"spotWidth"));
    assert.ok(lab.input.stops.some(s=>s.title==="等距对照"));
    assert.match(result.summary,/一样大/);
  }
});
test("屏位固定、焦平面重合或另一侧不可达，均不承诺可切换等距位置",()=>{
  for(const patch of [{fixedScreen:true},{screen:20},{screen:98}]){
    const result=composeStage({imaging:{...source,...patch},unit:"cm"});
    assert.equal(result.verified.evidence.imaging.symmetricScreens,undefined);
    assert.doesNotMatch(result.summary,/一样大/);
  }
});
