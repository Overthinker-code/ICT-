import test from "node:test";
import assert from "node:assert/strict";
import { composeStage } from "./stage-tool.mjs";
import { requestedFrames, reviewConstruction } from "./scene-review.mjs";

const base = {
  title: "水平匀速",
  controls: [
    { key: "t", label: "时间", unit: "s", min: 0, max: 10, step: 0.01, value: 0 },
    { key: "v", label: "速度", unit: "m/s", min: -10, max: 10, value: 2 },
  ],
  objects: [{ type: "line", from: [0, 0], to: ["v*t", 1] }],
  readings: [{ key: "position", expr: "v*t", unit: "m" }],
};
const { verified } = composeStage(base);

test("按原题条件重新取帧，默认值不可替换指定的时刻与速度", async () => {
  const question = "当 t=500 ms，v=−3 m/s 时，位置是多少？";
  const input = structuredClone(verified);
  let packet, instructions;
  const result = await reviewConstruction({
    question,
    verified,
    signal: new AbortController().signal,
    makeTurn: (ctx) => {
      packet = JSON.parse(ctx.query);
      instructions = ctx.lessonGuide;
      return async () => ({ text: JSON.stringify({ status: "ok", requested: "位移", shown: "随时间移动" }) });
    },
  });
  assert.equal(result.status, "consistent");
  assert.deepEqual(packet.initialSet, { t: 0, v: 2 });
  assert.deepEqual(packet.requestedFrames, [{ set: { t: 0.5, v: -3 }, read: { position: -1.5 } }]);
  assert.match(instructions, /允许初值不同/);
  assert.deepEqual(verified, input);
});

test("能计算但不在滑杆刻度上的值另列相邻刻度，离散控制不伪造中间态", () => {
  const [first, second] = requestedFrames("π/8 秒时和 1/2 秒时的位置？", verified);
  assert.equal(first.set.t, Math.PI / 8);
  assert.equal(first.nearestDial.t, 0.39);
  assert.ok(Math.abs(first.read.position - Math.PI / 4) < 1e-8);
  assert.deepEqual(second, { set: { t: 0.5, v: 2 }, read: { position: 1 } });
  const discrete = structuredClone(verified);
  discrete.controls[0].discrete = true;
  assert.deepEqual(requestedFrames("π/8 秒时和 1/2 秒时的位置？", discrete), [second]);
});

test("拒绝歧义单位、算式片段、越界、重复和不可信输入", () => {
  const other = structuredClone(verified);
  other.controls[1].unit = "s";
  assert.equal(requestedFrames("0.1 秒时", other), undefined);
  for (const q of [
    "t=2 kg 时",
    "t=1/0秒时",
    "t=-2s时",
    "t=99",
    "t=π/8+2",
    "t=2*4",
    "t=Function('throw 1')()",
    "t=0.1/2/3",
    "a".repeat(2201),
  ]) {
    assert.equal(requestedFrames(q, verified), undefined, q);
  }
  assert.equal(requestedFrames("t=1 秒时，t=1秒时？", verified).length, 1);
  assert.equal(requestedFrames("t=1;t=2;t=3;t=4;t=5;t=6", verified).length, 5);
});
