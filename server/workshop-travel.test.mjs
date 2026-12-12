import test from "node:test";
import assert from "node:assert/strict";
import { anchor, jointResiduals, railCoordinates } from "../labs/joints.mjs";
import { frameAt, handlePoint, projectHandle, workshopHandle } from "../labs/workshop.mjs";
import { inspectWorkshop } from "./workshop.mjs";
import { repairWorkshopTravel } from "./workshop-joints.mjs";

const near = (a, b, e = 1e-8) => assert.ok(Number.isFinite(a) && Math.abs(a - b) < e, a + " ≠ " + b);
const actor = (label, shape, at, extra) => ({ label, shape, at, ...extra });
const page = (actors, stages) => ({
  layout: "workshop",
  actors,
  links: [],
  title: "转轴联动装置",
  opening: "拖动一个活动件，观察其余部件。",
  steps: stages.map((move, i) => ({
    move,
    focus: actors[0].label,
    label: "位置 " + i,
    text: "观察导轨与连杆。",
  })),
});
const question = "画出曲柄如何带动滑块在导轨中往复运动。";

// Deliberately put the driven part before its parents. Do not author any of
// its coordinates in move; the drive phases determine the entire mechanism.
function pump({
  angle = 0,
  offset = 0,
  r = 8,
  L = 22,
  travel = 30,
  sign = 1,
  phases = [0, 80, 180, 259, 360],
} = {}) {
  const c = Math.cos((angle * Math.PI) / 180),
    s = Math.sin((angle * Math.PI) / 180);
  const x = 50 - ((c * L) / 2) * sign,
    y = 30 - ((s * L) / 2) * sign;
  const wheel = (phase) => [x, y, 2 * r, 2 * r, phase + angle, 0];
  const gx = x + c * sign * L - s * offset,
    gy = y + s * sign * L + c * offset;
  return page(
    [
      actor("推头", "block", [gx, gy, 6, 7, angle, 0], { slide: "槽" }),
      actor("推杆", "rod", [50, 30, L, 2, angle, 0], { bar: ["飞轮", 1, 0, "推头", sign] }),
      actor("槽", "surface", [gx, gy, travel, 2, angle, 0]),
      actor("飞轮", "wheel", wheel(phases[0])),
    ],
    phases.map((angle, i) => (i ? [["飞轮", ...wheel(angle)]] : [])),
  );
}
function compile(raw) {
  const result = inspectWorkshop(raw, question);
  assert.ok(result.lab, result.error);
  assert.ok(result.report.ok);
  return result.lab.input;
}
function verify(input, n = 512) {
  const frames = input.frames,
    original = structuredClone(frames);
  const joints = frames[0].joints;
  let prev;
  for (let i = 0; i <= n; i++) {
    const { poses } = frameAt(frames, (i * 100) / n);
    for (const p of poses) assert.ok(p.every(Number.isFinite));
    for (const { error } of jointResiduals(poses, joints)) near(error, 0);
    for (const j of joints) {
      if (j.kind !== "bar") continue;
      const rod = poses[j.part],
        pin = anchor(poses[j.base], ...j.on),
        guide = poses[j.rail],
        out = poses[j.target];
      const [q, b] = railCoordinates(guide, out),
        [start] = railCoordinates(guide, pin);
      near(b, 0);
      assert.ok(Math.abs(q) <= guide[2] / 2 + 1e-8);
      assert.ok((q - start) * j.sign >= -1e-8);
      near(Math.hypot(pin[0] - out[0], pin[1] - out[1]), original[0].poses[j.part][2]);
      near(rod[2], original[0].poses[j.part][2]);
      if (prev) assert.ok(Math.abs(rod[4] - prev[j.part][4]) < 40, "rod angle wrapped");
    }
    prev = poses;
  }
  assert.deepEqual(frames, original);
}

test("fixed rods close the linkage at every phase on horizontal, oblique and vertical rails", () => {
  for (const angle of [0, -90, 43, 157]) {
    for (const sign of [-1, 1]) verify(compile(pump({ angle, sign, offset: 3 })));
  }
  const raw = pump({ sign: -1, phases: [-15, 705] });
  raw.actors.reverse();
  verify(compile(raw));
});

test("a crank on a fixed pin drives a carriage with an attached tip", () => {
  const raw = pump({ phases: [0, 360] });
  raw.actors[3] = actor("飞轮", "rod", [43, 30, 8, 1.6, 0, 0], { pin: ["轴座", 0, 0, -1, 0] });
  raw.actors.push(
    actor("轴座", "block", [39, 30, 4, 4, 0, 0]),
    actor("触针", "rod", [67, 30, 6, 1, 0, 0], { pin: ["推头", 1, 0, -1, 0] }),
  );
  raw.steps[1].move = [["飞轮", 43, 30, 8, 1.6, 360, 0]];
  const input = compile(raw);
  verify(input);
  for (const t of [6.1, 12, 26, 75, 89.7]) {
    const poses = frameAt(input.frames, t).poses;
    near(poses[0][0] + poses[0][2] / 2, poses[5][0] - poses[5][2] / 2);
  }
});

test("independent carriages can share one crank and use opposite roots", () => {
  const raw = pump({ phases: [0, 360], L: 19 });
  raw.actors[3].at[0] = 50;
  raw.steps[1].move[0][1] = 50;
  raw.actors[2].at[0] = 69;
  raw.actors.push(
    actor("副槽", "surface", [31, 30, 26, 2, 0, 0]),
    actor("副滑块", "piston", [31, 30, 5, 7, 0, 0], { slide: "副槽" }),
    actor("副杆", "rod", [40, 32, 19, 1.6, 0, 0], { bar: ["飞轮", -1, 0, "副滑块", -1] }),
  );
  const input = compile(raw);
  verify(input);
  for (const t of [0, 14, 36, 78, 100]) {
    const poses = frameAt(input.frames, t).poses;
    near((poses[0][0] + poses[5][0]) / 2, poses[3][0]);
  }
});

test("an unpowered inclined rail projects the authored motion onto its axis", () => {
  const raw = page(
    [
      actor("小车", "car", [34, 46, 6, 4, -45, 0], { slide: "轨道" }),
      actor("轨道", "rod", [50, 30, 50, 1, -45, 0]),
    ],
    [[], [["小车", 66, 15, 6, 4, -45, 0]]],
  );
  const input = compile(raw);
  verify(input, 100);
  const [car, rail] = frameAt(input.frames, 37).poses;
  near(railCoordinates(rail, car)[1], 0);
  const wrong = structuredClone([car, rail]);
  wrong[0][1] += 2;
  assert.ok(jointResiduals(wrong, input.frames[0].joints)[0].error > 1);
});

test("exact tangency and an exact end stop work, a sub-sample impossibility fails", () => {
  verify(compile(pump({ r: 10, L: 10, travel: 20, phases: [0, 360] })));
  verify(compile(pump({ r: 10, L: 25, travel: 20, phases: [0, 360] })));
  // Critical angles are not on a 5° grid. Both endpoint poses are valid.
  const tooShort = pump({ r: 10, L: 9.999, phases: [2.35, 182.35] });
  const shortRail = pump({ r: 10, L: 25, travel: 19.999, phases: [-22.31, 64.13] });
  assert.match(inspectWorkshop(tooShort).error, /够不到/);
  assert.match(inspectWorkshop(shortRail).error, /超出导轨/);
  for (const phases of [
    [2.35, 22],
    [182.35, 201],
  ])
    verify(compile(pump({ r: 10, L: 9.999, phases })), 4);
});

test("the selected rail stroke persists through a measured dead centre in either direction", () => {
  const { frames, actors } = compile(pump({ phases: [0, 360] }));
  const handle = workshopHandle(frames, 0, actors[0], 0);
  for (const direction of [1, -1]) {
    let p = direction === 1 ? 0 : 100;
    for (let i = 1; i <= 100; i++) {
      const expected = direction === 1 ? i : 100 - i;
      const [x, y] = handlePoint(frameAt(frames, expected).poses[0], handle);
      p = projectHandle(frames, 0, x, y, p, handle, direction);
      near(p, expected, 1e-5);
    }
  }
  // The previous cursor coordinate arrives within one pixel of the turn.
  const point = (t) => handlePoint(frameAt(frames, t).poses[0], handle);
  const middle = projectHandle(frames, 0, ...point(49.7), 46, handle, 1, 0.12);
  near(middle, 50, 1e-5);
  near(projectHandle(frames, 0, ...point(75), middle, handle, 1, 0.12), 75);
  const small = compile(pump({ phases: [0, 360], offset: 1, angle: 90 }));
  const hook = workshopHandle(small.frames, 0, small.actors[0]);
  const down = handlePoint(frameAt(small.frames, 20).poses[0], hook);
  near(projectHandle(small.frames, 0, ...down, 0, hook, 0, 0.25), 20);
});

test("bad joints, changing rigid dimensions, cycles and unsupported closed networks reject", () => {
  for (const mutate of [
    (v) => (v.actors[1].bar[4] = 0),
    (v) => (v.actors[0].slide = "不存在"),
    (v) => (v.actors[0].slide = "推头"),
    (v) => (v.actors[0].pin = ["槽", 0, 0, 0, 0]),
    (v) => (v.actors[1].bar[3] = "槽"),
    (v) => (v.actors[1].bar[0] = "推头"),
    (v) => (v.actors[1].shape = "spring"),
    (v) => (v.actors[3].pin = ["推头", 0, 0, 0, 0]),
    (v) => v.actors.push({ ...v.actors[1], label: "第二根" }),
    (v) => v.steps[1].move.push(["槽", 64, 30, 30, 2, 0, 0]),
    (v) => v.steps[1].move.push(["推杆", 50, 30, 23, 2, 0, 0]),
    (v) => v.steps[1].move.push(["推头", 61, 30, 6, 7, 5, 0]),
  ]) {
    const raw = pump();
    mutate(raw);
    assert.ok(inspectWorkshop(raw).error, String(mutate));
  }
});

test("unscaled illustrations can be minimally resized without changing signed root, input poses or wording", () => {
  for (const spec of [
    { travel: 8 },
    { offset: 4, L: 9 },
    { angle: 90, travel: 8, L: 10, r: 12 },
    { angle: 35, sign: -1, offset: 4, travel: 11 },
  ]) {
    const raw = pump(spec),
      saved = structuredClone(raw);
    assert.ok(inspectWorkshop(raw).error);
    const fixed = repairWorkshopTravel(raw, question);
    assert.ok(fixed?.changes.length);
    assert.deepEqual(raw, saved);
    assert.deepEqual(fixed.plan.steps, raw.steps);
    for (let i = 0; i < raw.actors.length; i++) {
      const updated = structuredClone(fixed.plan.actors[i]);
      updated.at[2] = raw.actors[i].at[2];
      assert.deepEqual(updated, raw.actors[i]);
    }
    verify(compile(fixed.plan));
    assert.equal(repairWorkshopTravel(fixed.plan, question), null);
  }
  const fixed = repairWorkshopTravel(pump({ travel: 8 }), question);
  assert.equal(fixed.plan.actors[2].at[2], 16);
  for (const suffix of [
    "杆长为 8 cm",
    "轨长十米",
    "两杆等长",
    "请判断能否到达。",
    "尺寸同上",
    "按原图画",
    "曲柄的半径是连杆的一半",
  ]) {
    assert.equal(repairWorkshopTravel(pump({ travel: 8 }), question + suffix), null);
  }
});

test("paired vertical guides need one and only one exact, unlabelled translation each", () => {
  const raw = page(
    [
      actor("升降台", "box", [21, 41, 10, 8, 0, 0]),
      actor("重物", "block", [68, 22, 8, 5, 0, 0]),
      actor("左导轨", "wall", [21, 30, 2, 44, 90, 0]),
      actor("右导轨", "wall", [68, 30, 2, 44, 90, 0]),
    ],
    [
      [],
      [
        ["升降台", 21, 20, 10, 8, 0, 0],
        ["重物", 68, 43, 8, 5, 0, 0],
      ],
    ],
  );
  const before = structuredClone(raw),
    q = "演示升降台和重物沿导轨运动。";
  const { lab, error } = inspectWorkshop(raw, q);
  assert.ok(lab, error);
  const joints = lab.input.frames[0].joints;
  assert.equal(joints.length, 2);
  assert.equal(
    joints.every((j) => j.kind === "slide"),
    true,
  );
  verify(lab.input, 60);
  assert.deepEqual(raw, before);
  for (const change of [
    (v) => (v.actors[2].at[4] = 80),
    (v) => (v.steps[1].move[0][1] = 21.01),
    (v) => v.actors.push({ ...v.actors[2], label: "重叠导轨" }),
    (v) => (v.actors[2].at[3] = 14),
  ]) {
    const value = structuredClone(raw);
    change(value);
    const result = inspectWorkshop(value, q);
    assert.equal(result.lab?.input.frames[0].joints?.some((j) => j.part === 0) ?? false, false);
  }
  assert.equal(inspectWorkshop(raw, q + "行程 5 cm").lab?.input.frames[0].joints, undefined);
});

test("repair follows an already-linked, coaxial moving tool but refuses an ambiguous attachment", () => {
  const v = pump({ travel: 10 });
  v.actors.push(actor("测量针", "rod", [70, 30, 10, 1.5, 0, 0]));
  v.links = [{ from: "推头", to: "测量针", kind: "rod" }];
  v.opening = "测量针随推头移动。";
  const fixed = repairWorkshopTravel(v, question);
  assert.deepEqual(fixed.plan.actors.at(-1).pin, ["推头", 1, 0, -1, 0]);
  verify(compile(fixed.plan), 80);
  for (const change of [
    (p) => p.actors.at(-1).at[1]++,
    (p) => (p.links[0].kind = "wire"),
    (p) => p.links.push({ from: "推杆", to: "测量针", kind: "rod" }),
    (p) => (p.opening = "测量针固定不动。"),
  ]) {
    const raw = structuredClone(v);
    change(raw);
    assert.equal(repairWorkshopTravel(raw, question)?.plan.actors.at(-1).pin, undefined);
  }
});

test("a wrong sign can change only with an unequivocal rail and starting carriage", () => {
  const raw = pump({ r: 6, travel: 18, L: 26 });
  raw.actors[0].at[0] = 69;
  raw.actors[1].bar[4] = -1;
  const updated = repairWorkshopTravel(raw, question);
  assert.equal(updated.plan.actors[1].bar[4], 1);
  assert.equal(
    updated.changes.some((x) => x.field === "branch"),
    true,
  );
  assert.equal(raw.actors[1].bar[4], -1);
  verify(compile(updated.plan), 80);
  assert.equal(repairWorkshopTravel(raw, question + "连杆长26厘米。"), null);
});

function fourBar({
  r = 8,
  span = 35,
  L = 29,
  R = 24,
  sign = 1,
  angle = 0,
  phases = [0, 90, 180, 270, 360],
} = {}) {
  const x = (span / 2) * Math.cos((angle * Math.PI) / 180),
    y = (span / 2) * Math.sin((angle * Math.PI) / 180);
  const drive = (t) => [50 + x, 30 + y, r * 2, r * 2, t + angle, 0];
  return page(
    [
      actor("驱动轮", "wheel", drive(phases[0])),
      actor("过桥杆", "rod", [50, 30, L, 2, 0, 0], { bar: ["驱动轮", 1, 0, "摆臂", sign] }),
      actor("摆臂", "rod", [50 - x + R / 2, 30 - y, R, 2, 12, 0], { pin: ["固定轴", 0, 0, -1, 0] }),
      actor("固定轴", "block", [50 - x, 30 - y, 5, 5, 0, 0]),
    ],
    phases.map((t, i) => (i ? [["驱动轮", ...drive(t)]] : [])),
  );
}

test("two circle closure keeps both branches continuous even if the moving pin winds around the grounded pivot", () => {
  for (const sign of [1, -1]) {
    for (const config of [
      { angle: 37 },
      { angle: -89 },
      { angle: 130 },
      { r: 15, span: 10, R: 15, L: 16, phases: [-120, 600] },
    ]) {
      const { frames } = compile(fourBar({ ...config, sign }));
      const joints = frames[0].joints;
      let prev;
      for (let i = 0; i <= 1200; i++) {
        const { poses } = frameAt(frames, i / 12);
        const [crank, bar, arm, base] = poses;
        const [ax, ay] = anchor(crank, 1, 0),
          [x, y] = anchor(arm, 1, 0);
        near(Math.hypot(ax - x, ay - y), frames[0].poses[1][2]);
        near(Math.hypot(x - base[0], y - base[1]), arm[2]);
        assert.ok(sign * ((ax - base[0]) * (y - base[1]) - (ay - base[1]) * (x - base[0])) > 0);
        near(bar[2], frames[0].poses[1][2]);
        for (const residual of jointResiduals(poses, joints)) near(residual.error, 0);
        for (const k of [1, 2]) if (prev) assert.ok(Math.abs(prev[k][4] - poses[k][4]) < 5);
        prev = poses;
      }
    }
  }
});

test("four-bar reachability checks the full angle span and rejects ambiguous concentric anchors", () => {
  const raw = fourBar({ L: 18.999, phases: [-8, 7] });
  assert.match(inspectWorkshop(raw).error, /不相交/);
  const folded = fourBar({ L: 51.001, phases: [172, 191] });
  assert.match(inspectWorkshop(folded).error, /不相交/);
  const concentric = fourBar({ r: 10, span: 10, R: 15, L: 15, phases: [110, 232] });
  assert.match(inspectWorkshop(concentric).error, /支点/);
  const tangent = fourBar({ L: 19, phases: [-8, 7] });
  const { frames } = compile(tangent);
  for (const r of jointResiduals(frameAt(frames, (100 * 8) / 15).poses, frames[0].joints)) near(r.error, 0);
  const invalid = fourBar();
  invalid.actors[2].pin = ["固定轴", 0, 0, 0, 0];
  assert.match(inspectWorkshop(invalid).error, /一端/);
});

test("a rocker can drive a return stroke by an off-centre grab", () => {
  const { frames, actors } = compile(fourBar());
  const start = anchor(frameAt(frames, 0).poses[2], 0.64, 0.3);
  const handle = workshopHandle(frames, 2, actors[2], 0, start);
  let p = 0;
  for (const phase of [5, 16, 27, 35, handle.travel.knots[1].p, 50, 65, 75, handle.travel.knots[2].p, 93, 98]) {
    const [x, y] = anchor(frameAt(frames, phase).poses[2], 0.64, 0.3);
    p = projectHandle(frames, 2, x, y, p, handle, 1, 1e-8);
    near(p, phase, 1e-4);
  }
});

test("an explicitly attached crank marker can be the opposite end of the same unscaled bar", () => {
  const raw = fourBar({ L: 15, phases: [38, 80, 180] });
  raw.actors.push(actor("轴销", "ball", [69, 34, 2, 2, 0, 0], { pin: ["驱动轮", 1, 0, 0, 0] }));
  raw.actors[1].bar = ["摆臂", 1, 0, "轴销", 1];
  raw.actors[2].at[4] = 55;
  const q = "做个示意图，说明摆臂和连杆怎样带动轮子连续转动。";
  const result = repairWorkshopTravel(raw, q);
  assert.deepEqual(result?.plan.actors[1].bar, ["驱动轮", 1, 0, "摆臂", 1]);
  near(result.plan.actors[1].at[2], 19.001);
  assert.ok(inspectWorkshop(result.plan, q).report.ok);
  assert.equal(repairWorkshopTravel(raw, q + "按给定尺寸"), null);
  raw.actors.at(-1).pin[3] = 0.3;
  assert.equal(repairWorkshopTravel(raw, q), null);
});

test("an inferred fixed pivot must be the only linked support containing a free endpoint", () => {
  const raw = fourBar();
  raw.actors[2].at[4] = 0;
  delete raw.actors[2].pin;
  raw.links = [{ kind: "rod", from: "摆臂", to: "固定轴" }];
  const q = "演示摆臂一端固定、另一端连杆带动转轮的机构。";
  const fixed = repairWorkshopTravel(raw, q);
  assert.deepEqual(fixed.plan.actors[2].pin, ["固定轴", 0, 0, -1, 0]);
  assert.ok(inspectWorkshop(fixed.plan, q).report.ok);
  raw.actors.push(actor("另一个支点", "block", raw.actors[3].at.slice()));
  raw.links.push({ kind: "rod", from: "摆臂", to: "另一个支点" });
  assert.equal(repairWorkshopTravel(raw, q), null);
});
