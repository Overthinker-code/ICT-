import test from "node:test";
import assert from "node:assert/strict";
import { directionClaims } from "./narration-direction.mjs";
import { composeStage } from "./stage-tool.mjs";

// Replay the geometric evidence from the belt and roller run. The text and
// the stored angle label do not decide the direction of the visible point.
function roller(angle = "pi/2+4*t", extra = {}) {
  const stage = {
    title: "滚筒",
    unit: "m",
    controls: [{ key: "t", label: "时间", min: 0, max: 2, value: 0, step: 0.01, unit: "s" }],
    points: [
      { id: "C", x: 0, y: 0.5 },
      { id: "P", center: "C", radius: 0.5, angle },
      { id: "B", x: 0, y: 0 },
    ],
    objects: [
      { type: "track", from: [-1.6, 0], to: [1.6, 0], label: "带面" },
      { type: "arrow", from: [0.9, -0.18], dx: 0.5, dy: 0, label: "2 m/s" },
      { type: "circle", at: "C", r: 0.5, label: "滚筒" },
      { type: "point", at: "P", label: "黑点" },
      { type: "point", at: "B", label: "接触点" },
    ],
    readings: [{ key: "x", label: "水平坐标", unit: "m", expr: "P_x-C_x" }],
    ...extra,
  };
  const out = composeStage(stage);
  assert.ok(out.verified, out.summary);
  return out.verified;
}

test("G08 轮缘相对坐标与正文转向独立核验，保留冲突的物理行号", () => {
  const v = roller();
  const before = JSON.stringify(v);
  const lines = [
    "最低点速度向右意味着轮子顺时针转动。",
    "",
    "顺时针转动时，从轮心看黑点的位置角由正上方开始按顺时针方向增大。",
    "**转向：** 顺时针。",
    String.raw`黑点从正上方顺时针转过 \(90^\circ\)，因此位于轮心正右方。`,
    "说明黑点已转过一圈多，仍在顺时针绕行。",
    "因此滚筒逆时针旋转。",
  ];
  const rows = directionClaims(lines.join("\n"), v);
  assert.deepEqual(
    rows.map((r) => [r.line, r.conflict]),
    [
      [0, true],
      [3, true],
      [4, true],
      [5, true],
      [6, false],
    ],
  );
  assert.deepEqual(rows[0], {
    line: 0,
    field: "滚筒转向",
    source: "转动方向",
    set: {},
    expected: "逆时针",
    claim: "最低点速度向右意味着轮子顺时针转动",
    conflict: true,
  });
  assert.equal(JSON.stringify(v), before);
});

test("轮心平移不能覆盖轮缘的相对顺时针旋转，只有角度的可见轮辐也可核验", () => {
  const wheel = roller("pi/2-4*t", {
    points: [
      { id: "C", x: "2*t", y: 0.5 },
      { id: "P", x: "C_x-0.5*sin(4*t)", y: "C_y-0.5*cos(4*t)" },
      { id: "B", x: 0, y: 0 },
    ],
  });
  assert.equal(directionClaims("滚筒的旋转方向为逆时针。", wheel)[0].expected, "顺时针");
  const spoke = roller("", {
    points: [{ id: "A", x: 0, y: 0 }],
    objects: [{ type: "wheel", at: "A", r: 1, angle: "-3*t" }],
    readings: [{ key: "turn", label: "角度", unit: "rad", expr: "3*t" }],
  });
  assert.equal(directionClaims("轮子沿顺时针方向转动。", spoke)[0].conflict, false);
});

test("不将约定、符号、速度矢量、假设、反问、比较、引用认作观测", () => {
  const v = roller();
  const text = [
    "约定滚筒顺时针转动为正。",
    "取顺时针为正方向，滚筒顺时针转动。",
    "若滚筒顺时针转动，底部向左。",
    "角速度矢量的方向为顺时针。",
    "比较两个模型，滚筒顺时针旋转。",
    "最低点速度向左不意味着轮子顺时针转动。",
    "水平方向分量减小，因此轮子顺时针转动。",
    "滚筒顺时针转动？",
    "难道滚筒顺时针转动吗？",
    "滚筒顺时针转动还是逆时针转动？",
    "从背面看，轮子顺时针转动。",
    "“滚筒顺时针转动”是错误的。",
    "滚筒顺时针转动时，黑点向右。",
    "> 转向：顺时针。",
    "~~~",
    "转向：顺时针。",
    "~~~",
  ].join("\n");
  assert.deepEqual(directionClaims(text, v), []);
});

test("无单一可识别转向时保持沉默，半径变化、多轮、反转、证据冲突均跳过", () => {
  const plain = roller();
  function skip(v) {
    assert.deepEqual(directionClaims("转向：顺时针。", v), []);
  }
  skip({ ...plain, evidence: { unchecked: true } });
  skip({ ...plain, verification: { checked: false } });
  skip({ ...plain, controls: [...plain.controls, plain.controls[0]] });
  skip(roller("sin(4*t)"));
  skip(roller("200*t"));
  const other = structuredClone(plain);
  other.stage.objects.push({ type: "wheel", at: "B", r: 0.5, angle: "-t" });
  skip(other);
  const conflict = structuredClone(plain);
  Object.assign(
    conflict.stage.objects.find((o) => o.type === "circle"),
    { type: "wheel", angle: "-4*t" },
  );
  skip(conflict);
  const loose = structuredClone(plain);
  loose.stage.points.find((p) => p.id === "P").radius = ".5+t";
  skip(loose);
  const invisible = structuredClone(plain);
  invisible.stage.objects = invisible.stage.objects.filter((o) => o.at !== "P");
  skip(invisible);
});
