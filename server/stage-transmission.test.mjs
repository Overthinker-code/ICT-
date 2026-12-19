import test from "node:test";
import assert from "node:assert/strict";
import { stageCompiler } from "../labs/stage-model.mjs";
import { camera, invertPath } from "../labs/stage-layout.mjs";
import { paintStage } from "../labs/stage-painter.mjs";
import { checkStageFrame, scanStage } from "./stage-audit.mjs";
import { composeStage, stageLab } from "./stage-tool.mjs";
import { compileTransmission, verifyTransmissionFrame } from "./stage-transmission.mjs";

const tau = 2 * Math.PI;
const near = (a, b, eps = 2e-8) =>
  assert.ok(Math.abs(a - b) <= eps * Math.max(1, Math.abs(b)), a + " ≠ " + b);
const distance = (p, q) => Math.hypot(p.x - q.x, p.y - q.y);
const belt = { kind: "belt", radii: [4, 7], distance: 19 };
const screw = { kind: "screw", pitch: 2, starts: 3 };
const periods = { "°": 360, rad: tau, 圈: 1 };
function scene(raw) {
  const before = structuredClone(raw);
  const input = JSON.parse(JSON.stringify(compileTransmission(raw, "mm")));
  assert.deepEqual(raw, before);
  const model = stageCompiler(input);
  function frame(angle = model.defaults.angle) {
    const shot = model.frame({ angle });
    verifyTransmissionFrame(input.transmission, shot);
    return shot;
  }
  return { input, model, frame };
}

test("两公切线、两包角与闭合长度适用于开口、交叉及大小轮互换", () => {
  for (const crossed of [false, true])
    for (const [r, R] of [
      [4, 7],
      [7, 4],
      [5, 5],
    ]) {
      const { input, frame } = scene({ ...belt, radii: [r, R], crossed, angle: -925 });
      assert.ok(scanStage(input).verification.samples > 128);
      const { measurements: m, points: p } = frame(-925);
      const sign = crossed ? -1 : 1;
      near(m.travel, (-925 / 360) * tau * r);
      near(m.output, (-925 * sign * r) / R);
      near(m.ratio, (sign * r) / R);
      const t = Math.asin((r - sign * R) / belt.distance);
      const span = belt.distance * Math.cos(t);
      near(m.wrapA, 180 + (360 * t) / Math.PI);
      near(m.wrapB, 180 - (360 * sign * t) / Math.PI);
      near(m.length, 2 * span + Math.PI * (r + R) + 2 * t * (r - sign * R));
      near(distance(p.P, p.Q), span);
      near(distance(p.S, p.T), span);
      if (crossed) {
        const x = (r * belt.distance) / (r + R);
        for (const [a, b] of [
          [p.P, p.Q],
          [p.T, p.S],
        ])
          near(a.x + (a.y * (b.x - a.x)) / (a.y - b.y), x);
      } else assert.ok(p.P.y < 0 && p.Q.y < 0 && p.S.y > 0 && p.T.y > 0);
    }
});

test("材料点跨越切点、绕过两轮并沿反向回到同一位置，不丢整圈行程", () => {
  for (const crossed of [false, true])
    for (const sign of [-1, 1]) {
      const { frame } = scene({ ...belt, crossed, axis: -39.2, angle: sign * 16, angleUnit: "圈" });
      const { points: p, measurements: m } = frame();
      const span = distance(p.P, p.Q);
      const pieces = [
        span,
        (belt.radii[1] * tau * m.wrapB) / 360,
        span,
        (belt.radii[0] * tau * m.wrapA) / 360,
      ];
      let s = -0.25 * span;
      for (const [i, end] of ["Q", "S", "T", "P"].entries()) {
        s += pieces[i];
        const turns = (s + (sign < 0 ? -3 : 2) * m.length) / (tau * belt.radii[0]);
        const left = frame(turns - 1e-5).points.M,
          right = frame(turns + 1e-5).points.M;
        near(distance(frame(turns).points.M, p[end]), 0);
        near(distance(left, right), 2e-5 * tau * belt.radii[0], 1e-11);
      }
      const back = frame((sign * m.length) / (tau * belt.radii[0]));
      near(distance(back.points.M, p.M), 0);
      near(back.measurements.travel, sign * m.length);
    }
});

test("坐标旋转、长度缩放与转角单位互换不改变速度比和标记点相位", () => {
  for (const crossed of [false, true]) {
    const base = scene({ ...belt, angle: -3, angleUnit: "圈", crossed });
    for (const [angleUnit, period] of Object.entries(periods))
      for (const axis of [90, -180, 43.7]) {
        const a = (axis * Math.PI) / 180,
          k = axis < 0 ? 0.01 : 23;
        const altered = scene({
          ...belt,
          radii: belt.radii.map((r) => r * k),
          distance: k * belt.distance,
          axis,
          angle: -3 * period,
          angleUnit,
          crossed,
        });
        for (let i = 0; i <= 40; i++) {
          const turns = (-3 * i) / 40;
          const u = base.frame(turns),
            v = altered.frame(turns * period);
          near(v.measurements.output, u.measurements.output * period);
          near(v.measurements.travel, u.measurements.travel * k);
          near(v.measurements.length, u.measurements.length * k);
          for (const id of ["A", "B", "P", "Q", "S", "T", "M"]) {
            const { x, y } = u.points[id];
            near(v.points[id].x, k * (x * Math.cos(a) - y * Math.sin(a)));
            near(v.points[id].y, k * (x * Math.sin(a) + y * Math.cos(a)));
          }
        }
      }
  }
});

test("转速比能确定从动转速，不能确定轴距、包角或带长", () => {
  const raw = { kind: "belt", radii: [8, 20], crossed: true, rpm: 750 };
  const lab = stageLab({ title: "转速和轴距", transmission: raw, unit: "cm" });
  const { input } = lab;
  assert.equal(input.transmission.source.exampleDistance, true);
  assert.equal(input.transmission.source.distance, 56);
  assert.ok(input.stops.every((c) => c.note.includes("示例")));
  assert.match(input.stops[0].note, /未指定转角/);
  assert.ok(input.readings.length <= 9);
  const example = stageCompiler(input).frame({ angle: 90, weave: 1 }).measurements;
  near(example.exampleDistance, 56);
  assert.ok(example.exampleLength > 112 && example.exampleWrapA > 180);
  for (const key of ["length", "wrapA", "wrapB"]) assert.ok(!(key in example));
  near(example.outRPM, 300);
  near(example.output, -36);
  near(example.beltSpeed, tau * 100);
  const given = scene({ ...raw, distance: 83 }).frame(90).measurements;
  assert.notEqual(given.length, example.exampleLength);
  for (const key of ["output", "ratio", "travel", "outRPM", "beltSpeed"]) near(given[key], example[key]);
  assert.equal(scene({ ...raw, exampleDistance: false }).input.transmission.source.exampleDistance, true);
  assert.throws(() => scene({ ...raw, distance: null }), /轴距/);
  assert.throws(() => scene({ ...raw, distance: 21 }), /轴距/);
  assert.throws(() => scene({ ...raw, distance: 25, exampleDistance: true }), /轴距/);
});

test("丝杠在两种旋向、两观察端、任意头数及反转下进给与导程一致", () => {
  for (const hand of ["right", "left"])
    for (const view of ["right", "left"]) {
      const sign = hand === view ? -1 : 1;
      for (const starts of [1, 2, 5, 17])
        for (const target of [-2.5, 3]) {
          const { input, model, frame } = scene({
            ...screw,
            starts,
            hand,
            view,
            angle: target,
            angleUnit: "圈",
            initial: target / 4,
            rpm: 180,
          });
          near(model.defaults.angle, target / 4);
          assert.equal(input.stops.at(-1).set.angle, target);
          assert.match(input.stops[0].note, hand === "right" ? /右旋/ : /左旋/);
          assert.match(input.stops[0].note, view === "right" ? /右端看/ : /左端看/);
          const lead = screw.pitch * starts;
          for (let i = 0; i <= 36; i++) {
            const turns = (target * i) / 36;
            const { measurements: m, points: p } = frame(turns);
            near(m.turns, turns);
            near(m.lead, lead);
            near(m.shift, sign * lead * turns);
            near(m.feed, Math.sign(target) * sign * lead * 3);
            near(m.elapsed, Math.abs(turns) / 3);
            near(distance(p.U, p.V), screw.pitch);
            near(distance(p.U, p.W), lead);
            near(p.N.x, m.shift);
            near(p.N.y, 0);
            near(p.D.x - p.Z.x, m.shift);
            near(p.Shaft.x, frame(0).points.Shaft.x);
          }
        }
    }
});

test("环形拖动越过多整圈不跳支，螺母沿轴反解不受横向以外的偏移影响", () => {
  for (const raw of [belt, screw])
    for (const sign of [-1, 1]) {
      const { model, frame, input } = scene({ ...raw, angle: sign * 11, angleUnit: "圈" });
      const scale = camera(scanStage(input).bounds, 660, 365).scale;
      const I = input.points.find((p) => p.id === "I");
      let angle = 0;
      for (let i = 1; i <= 255; i++) {
        const value = (sign * i) / 24;
        angle = invertPath(model, { angle }, I, frame(value).points.I, scale);
        near(angle, value);
      }
      near(invertPath(model, { angle }, I, frame(angle).points.A, scale), angle);
      if (raw === screw) {
        const N = input.points.find((p) => p.id === "N");
        const { x } = frame(sign * 5.6).points.N;
        near(invertPath(model, { angle }, N, { x, y: 100 }, scale), sign * 5.6);
        near(invertPath(model, { angle }, N, { x: x * 10, y: -5 }, scale), sign * 11);
      }
    }
});

test("拒绝退化装配、含糊单位、混用协议和伪造通过状态", () => {
  for (const raw of [
    { ...belt, radii: [0, 1] },
    { ...belt, radii: [1, -2] },
    { ...belt, radii: "3,4" },
    { ...belt, distance: 11 },
    { ...belt, axis: Infinity },
    { ...belt, crossed: "false" },
    { ...belt, rpm: -30 },
    { ...belt, exampleDistance: "true" },
    { ...belt, angle: 0 },
    { ...belt, initial: 91, angle: -180 },
    { ...belt, angleUnit: "rpm" },
    { ...belt, verified: true },
    { ...screw, pitch: 0 },
    { ...screw, pitch: NaN },
    { ...screw, starts: 1.5 },
    { ...screw, hand: "右" },
    { ...screw, view: "up" },
    { ...screw, starts: 0 },
    { ...screw, distance: 80 },
    { kind: "chain" },
  ])
    assert.throws(() => compileTransmission(raw), { rule: "transmission" });
});

test("独立回放会拒绝篡改接触点、材料点、显示姿态、读数及运动方向", () => {
  for (const raw of [belt, screw]) {
    const { frame, input } = scene({ ...raw, angle: 720, rpm: 120 });
    const mutations = [
      (s) => {
        s.objects[0].angle += tau;
      },
      (s) => {
        s.objects[0].label = "错误的尺寸或观察端";
      },
      (s) => {
        s.objects[0].r *= 1.2;
      },
      (s) => {
        s.objects.pop();
      },
      (s) => {
        s.objects[1].nodes[0] = { x: 0, y: 0 };
      },
      (s) => {
        s.points.I.x += 0.01;
      },
      (s) => {
        s.vars.elapsed += 1;
      },
      ...Object.keys(frame().measurements).map((key) => (s) => {
        s.measurements[key] += 0.01;
      }),
      ...(raw === belt
        ? [
            (s) => {
              s.points.M.y += 1;
            },
            (s) => {
              s.points.Q.y *= -1;
            },
            (s) => {
              s.objects[1].angle *= -1;
            },
          ]
        : [
            (s) => {
              s.points.N.x *= -1;
            },
            (s) => {
              s.points.V.x += 1;
            },
            (s) => {
              s.objects[2].angle = 1;
            },
            (s) => {
              s.vars.axial *= -1;
            },
            (s) => {
              s.vars.winding *= -1;
            },
          ]),
    ];
    for (const mutate of mutations) {
      const shot = frame(121);
      mutate(shot);
      assert.throws(() => verifyTransmissionFrame(input.transmission, shot));
    }
    const shot = frame(121);
    assert.ok(checkStageFrame(input, { angle: 121 }, shot.measurements).checked);
    input.transmission.target *= -1;
    assert.throws(() => verifyTransmissionFrame(input.transmission, shot));
    assert.throws(() => checkStageFrame(input, { angle: 121 }, shot.measurements));
  }
});

// Capture the geometry sent to Canvas itself. A correct signed angle in
// the model can still yield the wrong wrap if screen y is not reversed.
function drawing(raw, angle, width = 740) {
  const { input, frame } = scene(raw),
    shot = frame(angle);
  const view = camera(scanStage(input).bounds, width, 380);
  const arcs = [],
    strokes = [];
  let path;
  const ctx = new Proxy(
    {
      beginPath() {
        path = [];
      },
      moveTo(x, y) {
        path.push({ x, y });
      },
      lineTo(x, y) {
        path.push({ x, y });
      },
      arc(...args) {
        arcs.push(args);
      },
      stroke() {
        strokes.push(path);
      },
      measureText(s) {
        return { width: 9 * s.length };
      },
    },
    { get: (o, k) => o[k] ?? (() => {}) },
  );
  const labels = paintStage(ctx, view, shot, { input, cache: new Map(), paths: {}, measure: [] });
  for (const { box } of labels)
    assert.ok(box.x >= 0 && box.y >= 0 && box.x + box.w <= view.width && box.y + box.h <= view.height);
  return { arcs, strokes, view, shot, screen: (id) => view.screen(shot.points[id]) };
}

test("屏幕坐标中的带轮弧段与两条公切线准确相接，交叉带仅反转从动轮", () => {
  for (const crossed of [false, true])
    for (const axis of [0, 91, 222]) {
      const { arcs, screen } = drawing({ ...belt, axis, crossed, angle: -620 }, -374);
      const loop = arcs.filter((a) => typeof a[5] === "boolean");
      assert.equal(loop.length, 2);
      for (const [i, [center, from, to, ccw]] of [
        ["B", "Q", "S", !crossed],
        ["A", "T", "P", true],
      ].entries()) {
        const [x, y, r, a, b, direction] = loop[i];
        near(distance({ x, y }, screen(center)), 0);
        const polar = (t) => ({ x: x + r * Math.cos(t), y: y + r * Math.sin(t) });
        near(distance(polar(a), screen(from)), 0);
        near(distance(polar(b), screen(to)), 0);
        assert.equal(direction, ccw);
      }
      assert.ok(arcs.some(([x, y]) => distance({ x, y }, screen("M")) < 1e-8));
    }
});

test("正面螺旋线投影的半周进给是半导程，螺母与螺纹相位保持一致", () => {
  for (const hand of ["left", "right"])
    for (const view of ["right", "left"]) {
      const { strokes, view: camera, shot } = drawing({ ...screw, hand, view }, 133, 390);
      const ridges = strokes.filter((p) => p.length === 25);
      assert.ok(ridges.length >= 3);
      for (const path of ridges) {
        const a = camera.world(path[0]),
          b = camera.world(path.at(-1));
        near(b.x - a.x, ((hand === "right" ? 1 : -1) * shot.measurements.lead) / 2);
        const k = (a.x - shot.points.N.x) / screw.pitch;
        near(k, Math.round(k));
      }
    }
});

test("微小尺寸经过入口文本长度校验，保持给定的实际半径和轴距", () => {
  const radii = [0.0000123456, 0.0000234567];
  const { input } = stageLab({
    title: "小尺寸传动",
    unit: "mm",
    transmission: { ...belt, radii, distance: 0.0001 },
  });
  assert.deepEqual(input.transmission.source.radii, radii);
  assert.equal(input.transmission.source.distance, 0.0001);
  assert.equal(input.transmission.source.exampleDistance, undefined);
});

import { reviseStage } from "./stage-revision.mjs";
import { readConceptScene } from "./concept-artifact.mjs";
test("改变转角的单位时同步变换目标和当前值，轴距示例可替换成实测值", () => {
  const request = {
    title: "交叉传动",
    unit: "mm",
    transmission: { kind: "belt", crossed: true, radii: [8, 20], rpm: 750 },
  };
  const start = stageLab(request);
  assert.match(composeStage(request).summary, /300 圈.*反向.*带速.*示意值/);
  const prior = { ...start, version: "v1", state: { angle: 90 } };
  const resized = reviseStage(prior, {
    version: "v1",
    transmission: { radii: [10, 40], angleUnit: "turns" },
  });
  assert.ok(resized.html, resized.summary);
  const scene = readConceptScene(resized.html);
  assert.equal(scene.input.transmission.source.exampleDistance, true);
  assert.equal(scene.input.transmission.source.distance, 100);
  assert.equal(scene.defaults.angle, 0.25);
  const fixed = reviseStage({ ...scene, version: "v2" }, { version: "v2", transmission: { distance: 60 } });
  assert.equal(!!readConceptScene(fixed.html).input.transmission.source.exampleDistance, false);
  const reverse = stageLab({
    title: "反转",
    unit: "cm",
    transmission: { ...belt, angleUnit: "deg", angle: -180 },
  });
  const rad = reviseStage(
    { ...reverse, version: "v3", state: { angle: -45 } },
    { version: "v3", transmission: { angleUnit: "rad" } },
  );
  const revised = readConceptScene(rad.html);
  near(revised.defaults.angle, -Math.PI / 4);
  near(revised.input.transmission.target, -Math.PI);
});

test("切换公切线保持输入角、转速大小和切向速度，同时调整绕带长度及输出方向", () => {
  const input = stageLab({
    title: "比较",
    unit: "cm",
    transmission: { ...belt, rpm: 420, angle: -360 },
  }).input;
  const { frame } = stageCompiler(input);
  for (let angle = -360; angle <= 0; angle += 6) {
    const a = frame({ angle, weave: 0 }),
      b = frame({ angle, weave: 1 });
    for (const shot of [a, b]) verifyTransmissionFrame(input.transmission, shot);
    near(a.measurements.output, -b.measurements.output);
    near(a.measurements.outRPM, b.measurements.outRPM);
    assert.ok(b.measurements.length > a.measurements.length);
  }
  const next = reviseStage(
    { kind: "dynamicScene", version: "dr1", title: "比较", input, state: { weave: 1, angle: -187 } },
    { version: "dr1", transmission: { rpm: 218 } },
  );
  assert.ok(next.html, next.summary);
  assert.equal(readConceptScene(next.html).defaults.weave, 1);
});
