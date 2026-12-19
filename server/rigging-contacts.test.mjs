import assert from "node:assert/strict";
import test from "node:test";
import { stageLab, composeStage } from "./stage-tool.mjs";
import { stageCompiler } from "../labs/stage-model.mjs";
import { checkStageFrame } from "./stage-audit.mjs";

const close = (x, y) => assert.ok(Math.abs(x - y) < 1e-7, x + " vs " + y);
function moving(left, right, initial, axis, anchors = false) {
  const a = (9.8 * (right - left)) / (left + right),
    tension = left * (9.8 + a);
  const direction = axis === 1 ? "下" : "上";
  const base = 5;
  const timed = initial !== null;
  const source = {
    title: "两物体和滑轮",
    unit: "m",
    driver: "t",
    controls: [{ key: "t", label: "时间", unit: "s", value: 0, min: 0, max: 1.5, step: 0.01 }],
    values: [{ key: "dy", expr: timed ? "(" + initial + ")*t+(" + a / 2 + ")*t^2" : Math.abs(a / 2) + "*t^2" }],
    points: [
      { id: "mid", x: 1, y: 7 },
      { id: "west", x: 0.3, y: base + "-dy" },
      { id: "east", x: 1.7, y: base + "+dy" },
    ],
    objects: [
      { type: "circle", at: "mid", r: 0.32, label: "定滑轮" },
      ...["west", "east"].flatMap((id, i) => [
        { type: "rope", from: id, to: anchors ? "anchor" + i : "mid" },
        { type: "block", at: id, w: 0.55, h: 0.3, label: (i ? right : left) + "kg", readout: "shift" },
      ]),
    ],
    readings: [
      {
        key: "shift",
        unit: "m",
        label: timed ? "右块相对起点位移（向" + direction + "为正）" : "已下降距离",
        expr: timed ? axis + "*dy" : "dy",
      },
      {
        key: "speed",
        unit: "m/s",
        label: timed ? "右块速度(向" + direction + "为正)" : "速度大小",
        expr: timed ? axis + "*((" + initial + ")+(" + a + ")*t)" : Math.abs(a) + "*t",
      },
      { key: "pull", unit: "N", label: "绳子张力", expr: tension },
    ],
  };
  if (!timed) source.readings.push({ key: "accel", label: "加速度大小", unit: "m/s²", expr: Math.abs(a) });
  if (anchors) source.points.push({ id: "anchor0", x: 0.3, y: 7 }, { id: "anchor1", x: 1.7, y: 7 });
  return source;
}

test("非零初速、转向、交换和异号坐标约定都满足轮缘、绳长与带符号位移", () => {
  for (const [l, r] of [
    [2.25, 1],
    [1, 2.25],
    [2.6, 3.2],
    [3.2, 2.6],
  ]) {
    for (const [start, axis, anchors] of [
      [null, 1, true],
      [0.9, 1, false],
      [-0.6, -1, true],
      [2.3, -1, false],
      [-2.4, 1, true],
    ]) {
      const { input } = stageLab(moving(l, r, start, axis, anchors));
      assert.equal(input.rigging?.kind, "pulley");
      const model = stageCompiler(input);
      const y0 = model.frame({ t: 0 }).points.east.y;
      const a = (9.8 * (r - l)) / (l + r);
      for (let k = 0; k <= 23; k++) {
        const t = (1.5 * k) / 23,
          f = model.frame({ t });
        assert.ok(checkStageFrame(input, { t }, f.measurements).checked);
        const y = (start || 0) * t + (a * t * t) / 2;
        close(f.points.east.y, y0 - y);
        close(f.points.west.y, y0 + y);
        const [west, east] = f.objects.filter((o) => o.type === "rope");
        close(west.nodes[0].x, 0.68);
        close(east.nodes[0].x, 1.32);
        for (const rope of [west, east]) {
          close(rope.nodes[0].x, rope.nodes[1].x);
          assert.ok(rope.nodes[0].y > rope.nodes[1].y);
        }
      }
      if (start && -start / a > 0 && -start / a <= 1.5) {
        assert.ok(input.stops.some((s) => Math.abs(s.set.t + start / a) < 1e-7));
      }
    }
  }
});

function shelf(gaps, ks, scale, datum) {
  return {
    title: "多段承压",
    driver: "d",
    unit: "cm",
    controls: [{ key: "d", label: "压下", unit: "cm", min: 0, max: 3, value: 0, step: 0.01 }],
    points: [
      { id: "board", x: 0, y: "8-d", drag: "d" },
      { id: "tip", x: 0, y: "8-d+force" },
      ...gaps.flatMap((g, i) => [
        { id: "foot" + i, x: 2 * i - gaps.length + 1, y: 1 },
        { id: "cap" + i, x: 2 * i - gaps.length + 1, y: 8 - datum - g + "-d" },
      ]),
    ],
    values: [
      ...gaps.map((g, i) => ({ key: "spring" + i, expr: ks[i] + "*max(0,d-" + g + ")" })),
      { key: "force", expr: gaps.map((g, i) => "spring" + i).join("+") },
    ],
    objects: [
      { type: "block", at: "board", w: gaps.length * 2 + 1, h: 0.6, label: "压板" },
      ...gaps.map((g, i) => ({
        type: "spring",
        from: "cap" + i,
        to: "foot" + i,
        label: "k=" + ks[i] * scale + " N/" + (scale === 100 ? "m" : "cm"),
      })),
      { type: "arrow", from: "board", to: "tip", label: "总弹力" },
    ],
    readings: [
      ...ks.map((k, i) => ({ key: "local" + i, label: "弹力" + i, unit: "N", expr: "spring" + i })),
      { key: "total", label: "总弹力", unit: "N", expr: "force" },
    ],
  };
}
test("各自固定脚、不同间隙与劲度、不同基准面。不让未接触的弹簧跟着压板下降", () => {
  for (const scale of [1, 100])
    for (const datum of [0, 0.3])
      for (const gaps of [
        [0, 0.4],
        [0.6, 0.1, 2.3],
        [0, 1.25, 1.8, 2.5],
      ]) {
        const ks = gaps.map((g, i) => 1.5 * i + 2);
        const { input } = stageLab(shelf(gaps, ks, scale, datum));
        assert.equal(input.rigging?.kind, "compression");
        const m = stageCompiler(input);
        for (const d of [...gaps, 0, 0.53, 1.7, 2.2, 2.9, 3]) {
          const f = m.frame({ d });
          for (const [i, g] of gaps.entries()) {
            close(f.points["cap" + i].y, 7.7 - Math.max(g, d));
            close(f.points["foot" + i].y, 1);
            close(f.measurements["local" + i], ks[i] * Math.max(0, d - g));
          }
          assert.ok(checkStageFrame(input, { d }, f.measurements).checked);
        }
      }
});
test("符号、箭头和讲解依据不能脱离真实装配", () => {
  const input = stageLab(moving(1, 3, -1, -1)).input;
  const f = stageCompiler(input).frame({ t: 0.34 });
  for (const apply of [
    (z) => (z.rigging.law.heavy = "left"),
    (z) => (z.rigging.law.heavyDownInitialSpeed = 1),
    (z) => (z.points.find((p) => p.id === "east").y = 1),
    (z) => (z.objects.find((o) => o.type === "arrow").label = "上升"),
  ]) {
    const draft = structuredClone(input);
    apply(draft);
    assert.throws(() => checkStageFrame(draft, { t: 0.34 }, f.measurements));
  }
  const x = composeStage(moving(1, 3, -1, -1));
  assert.equal(x.verified.evidence.rigging.heavy, "right");
});
