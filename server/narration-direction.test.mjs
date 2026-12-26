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

test("angular speed accompanied by an explicit direction can contradict relative rotation", () => {
  const v = roller();
  const formula = "$$\\omega=\\frac{a}{b}=2.5\\ \\text{rad/s}\\quad(\\text{顺时针}).$$";
  const found = directionClaims(formula, v);
  assert.equal(found[0]?.conflict, true);
  assert.equal(directionClaims(formula.replace("顺", "逆"), v)[0]?.conflict, false);
  for (const prefix of ["若", "可能", "从背面看", "扭矩", "另一个轮子"])
    assert.deepEqual(directionClaims(prefix + formula, v), []);
});

import { inspectInvariants } from "./scene-invariants.mjs";
import { reconcileNarration } from "./narration-repair.mjs";

test("an independent contact solution allows one local rederivation including downstream positions", async () => {
  const question = "底板以 3 m/s 向右运动，顶板每秒向左移动 1 米。与二者均无滑动。黑点在 π/4 秒时位于哪里？";
  const v = roller("", {
    controls: [{ key: "t", label: "时间", unit: "s", min: 0, max: 2, step: 0.01, value: 0 }],
    points: [
      { id: "C", x: "t", y: 0 },
      { id: "P", center: "C", radius: 1, angle: "2*t" },
      { id: "N", x: 5, y: 1 },
      { id: "M", x: -5, y: 1 },
      { id: "J", x: -5, y: -1 },
      { id: "K", x: 5, y: -1 },
    ],
    objects: [
      { type: "circle", at: "C", r: 1, label: "滚子" },
      { type: "point", at: "P", label: "黑点" },
      { type: "line", from: "M", to: "N", label: "顶板" },
      { type: "line", from: "J", to: "K", label: "底板" },
    ],
  });
  const proof = inspectInvariants(v, question);
  assert.ok(proof.contact, JSON.stringify(proof));
  v.evidence = { contactMotion: proof.reference, unchecked: proof.unchecked, unresolved: true };
  const text = "先看侧视图。\nω=-2 rad/s（顺时针）。\n黑点在圆心下方。\n[看图](#canvas-a)回到初始时刻。";
  const answer = {
    start: 1,
    end: 2,
    omega: 2,
    centerVelocity: [1, 0],
    positions: [[0, 1]],
    explain: "接触处无滑动，相加消去转动分量。",
    observe: "移动时间滑块，比较标记与圆心的位置。",
  };
  let calls = 0;
  const run = (patch = {}, finish = "stop", args = {}) =>
    reconcileNarration({
      text,
      question,
      verified: v,
      signal: new AbortController().signal,
      makeTurn:
        ({ tools }) =>
        async () => {
          calls++;
          assert.deepEqual(tools, []);
          return { text: JSON.stringify({ ...answer, ...patch }), finish, usage: { output: 100 } };
        },
      ...args,
    });
  const result = await run();
  assert.equal(calls, 1);
  assert.equal(result.stats.finish, "corrected", JSON.stringify(result));
  assert.match(result.text, /^先看侧视图。/);
  assert.match(result.text, /2 rad\/s（逆时针）/);
  assert.match(result.text, /位于 \(0, 1\) m/);
  assert.match(result.text, /\[看图\]\(#canvas-a\)回到初始时刻。$/);
  for (const patch of [
    { omega: -2 },
    { positions: [[0, -1]] },
    { positions: [] },
    { centerVelocity: [-1, 0] },
    { end: 3 },
    { observe: "滚子顺时针旋转。" },
  ]) {
    calls = 0;
    const failed = await run(patch);
    assert.equal(calls, 1);
    assert.equal(failed.text, text);
    assert.equal(failed.notice, proof.reference);
  }
  assert.equal((await run({}, "length")).text, text);
  calls = 0;
  await run({}, "stop", { text: "滚子逆时针旋转。" });
  await run({}, "stop", { question: "无滑动。" });
  await run({}, "stop", { verified: { ...v, evidence: {} } });
  assert.equal(calls, 0);
});
