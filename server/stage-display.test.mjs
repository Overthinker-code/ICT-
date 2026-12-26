import assert from "node:assert/strict";
import test from "node:test";
import { stageStroke, paintStage } from "../labs/stage-painter.mjs";
import { displayStops } from "../labs/stage.mjs";
import { camera } from "../labs/stage-layout.mjs";
import { stageOpening } from "./stage-evidence.mjs";

test("线段按明确物件名或声明的角色着色，标注、作用线和几何约束保留原样", () => {
  const line = {
    type: "line",
    index: 7,
    refs: ["p", "q"],
    nodes: [
      { x: 0, y: 2 },
      { x: 3, y: 0 },
    ],
  };
  const part = (overrides) => stageStroke(line, { type: "line", ...overrides });
  for (const label of ["弹簧", "下弹簧", "第一根轻质弹簧", "理想弹簧 A", "spring 2", "upper spring"])
    assert.equal(part({ label }).type, "spring");
  for (const [label, type] of [
    ["连杆 A", "rod"],
    ["刚杆", "rod"],
    ["左轻绳", "rope"],
    ["水平导轨", "track"],
  ])
    assert.equal(part({ label }).type, type);
  for (const label of [
    "弹簧原长",
    "弹簧弹力",
    "上弹簧长度",
    "弹簧延长线",
    "无弹簧",
    "弹簧形变量",
    "绳端受力",
    "spring force",
    "rod length",
    "y=0",
    "固定端连线",
  ])
    assert.equal(part({ label }), line);
  for (const type of ["guide", "arrow", "dimension", "ray", "rope", "rod", "track"])
    assert.equal(stageStroke({ ...line, type, label: "下弹簧" }).type, type);
  assert.equal(part({ role: "spring", label: "弹性段一" }).type, "spring");
  assert.equal(part({ material: "coil", label: "S" }).type, "spring");
  assert.equal(part({ role: "spring", label: "弹簧原长" }), line);
  assert.equal(part({ role: "guide", material: "spring", label: "上弹簧" }), line);
  assert.equal(part({ role: "rope", material: "spring" }), line);
  assert.equal(part({ label: "上弹簧", tangentTo: ["p"] }), line);
  const view = part({ label: "轻弹簧" });
  assert.equal(view.nodes, line.nodes);
  assert.equal(view.refs, line.refs);
  assert.equal(view.index, line.index);
  assert.equal(line.type, "line");
});

test("两种样式的斜向运动部件使用原生弹簧笔迹，且不改动求解帧", () => {
  const view = camera({ left: -5, right: 5, bottom: -4, top: 4 }, 640, 390);
  for (const look of ["classic", "mist"])
    for (const x of [-4, 0, 4]) {
      const draw = (type, label) => {
        const paths = [];
        let path;
        const ctx = new Proxy(
          {
            canvas: { ownerDocument: { documentElement: { dataset: { look } } } },
            createLinearGradient: () => ({ addColorStop() {} }),
            measureText: (s) => ({ width: String(s).length * 12 }),
            beginPath() {
              path = [];
            },
            moveTo(x, y) {
              path.push([x, y]);
            },
            lineTo(x, y) {
              path.push([x, y]);
            },
            stroke() {
              if (path?.length > 2) paths.push(path);
            },
          },
          { get: (t, k) => t[k] ?? (() => {}) },
        );
        const line = {
          type,
          index: 0,
          refs: ["A", "B"],
          nodes: [
            { x: 0, y: 3 },
            { x, y: -0.25 },
          ],
          label,
        };
        const shot = { objects: [line] },
          before = structuredClone(shot);
        paintStage(ctx, view, shot, {
          input: { points: [], objects: [{ type, label }] },
          measure: [],
          cache: new Map(),
        });
        assert.deepEqual(shot, before);
        return paths;
      };
      const reference = draw("spring", "轻弹簧");
      assert.ok(reference.length > 0);
      assert.deepEqual(draw("line", "轻弹簧"), reference);
      assert.equal(draw("line", "弹簧原长").length, 0);
    }
});

test("快捷观察点只格式化标量读数，保留原始数值、精确阈值、公式和测量单位", () => {
  const input = {
    controls: [{ label: "相对时间", unit: "s" }],
    readings: [
      { label: "压强(P)", unit: "Pa" },
      { label: "比率", unit: "%" },
      { label: "角度", unit: "°" },
      { label: "系数", unit: "" },
    ],
    stops: [
      {
        title: "相对时间 0.314159s",
        note: "相对时间 0.314159s，压强(P) ≈ −123.45678Pa。",
        set: { t: 0.314159 },
      },
      { title: "高于阈值", note: "压强(P) > 0.123456Pa，比率 ≈ 30.55555%，角度 33.3333°。" },
      { title: "小量", note: "压强(P) ≈ 2.564879e-8Pa，系数 ≈ 0.6666666。" },
      { title: "原式", note: "原始常量 3.14159，系数 = 1.2345。" },
    ],
  };
  const original = structuredClone(input);
  const stops = displayStops(input);
  assert.equal(stops[0].title, "相对时间 0.31 s");
  assert.equal(stops[0].note, "相对时间 0.31 s，压强(P) ≈ -123.46 Pa。");
  assert.equal(stops[1].note, "压强(P) > 0.123456Pa，比率 ≈ 30.56%，角度 33.33°。");
  assert.equal(stops[2].note, "压强(P) ≈ 2.56E-8 Pa，系数 ≈ 0.67。");
  assert.deepEqual(stops[3], input.stops[3]);
  assert.deepEqual(input, original);
  assert.equal(stops[0].set.t, 0.314159);
});

test("自动定位点的讲解与快捷读数使用相同精度，保留用户明确要求的位数", () => {
  const input = {
    driver: "t",
    controls: [{ key: "t", label: "时间", min: 0, max: 10, unit: "s" }],
    readings: [{ key: "w", label: "功率", unit: "W" }],
    stops: [{ set: { t: 2.123456789 }, event: { key: "w", op: "max", value: 77.776543 } }],
  };
  assert.match(stageOpening(input, {}), /2\.12s.*77\.78W/);
  assert.match(stageOpening(input, { displayQuestion: "求最高功率，保留四位小数。" }), /2\.1235s.*77\.7765W/);
  input.stops[0].set.t = -4.000000000000002;
  assert.match(stageOpening(input, {}), /在 -4s/);
});
