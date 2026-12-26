import test from "node:test";
import assert from "node:assert/strict";
import { stageLab } from "./stage-tool.mjs";
import { stageCompiler } from "../labs/stage-model.mjs";
import { checkStageFrame } from "./stage-audit.mjs";
import { auditRates, checkCurrentRates } from "./stage-witness.mjs";

function motion(x, v, controls = []) {
  return stageLab({
    title: "方向与变化率",
    driver: "t",
    unit: "m",
    controls: [{ key: "t", label: "时间", unit: "s", min: 0, max: 1, value: 0.31 }, ...controls],
    points: [
      { id: "A", x: 0, y: 0 },
      { id: "B", x, y: 2 },
    ],
    objects: [
      { type: "line", from: "A", to: "B" },
      { type: "point", at: "B" },
    ],
    readings: [
      { key: "pos", label: "横坐标", unit: "m", expr: x },
      { key: "speed", label: "有向速度", unit: "m/s", expr: v, rateOf: "pos" },
    ],
  });
}
const velocity = { key: "v", label: "初速", min: -2, max: 2, value: 1 };
const badRate = (e) => e.rule === "rate" && /变化率约/.test(e.message);

test("正负初速分别复核，速率不能替代速度，正向样本不能掩盖负向错误", () => {
  assert.throws(() => motion("v*t", "abs(v)", [velocity]), badRate);
  assert.throws(() => motion("v*t", "-abs(v)", [{ ...velocity, value: -1 }]), badRate);
  assert.ok(motion("v*t", "v", [velocity]).verification.checked);
});

test("一秒内转过 24 圈，不能将采样时刻的瞬时导数冒充恒速", () => {
  assert.throws(() => motion("sin(48*pi*t)", "48*pi"), badRate);
  assert.throws(() => motion("sin(24*pi*t)", "24*pi*cos(72*pi*t)"), badRate);
  assert.ok(motion("sin(48*pi*t)", "48*pi*cos(48*pi*t)").verification.checked);
  assert.ok(motion("sin(880*pi*t)", "880*pi*cos(880*pi*t)").verification.checked);
  assert.ok(motion("100000+t", 1).verification.checked);
});

test("实际回放检查当前参数而非题设值，时间端点也不越界", () => {
  const { input } = motion("v*t", "select(v>0.5,v,select(v<0,v,3))", [velocity]);
  const model = stageCompiler(input);
  for (const t of [0, 0.000001, 0.2, 0.999999, 1]) {
    const replay = (v) => checkStageFrame(input, { t, v }, model.frame({ t, v }).measurements);
    assert.throws(() => replay(0.14), badRate);
    assert.ok(replay(-1.1).rules.some((r) => r.includes("当前状态差分")));
  }
});

test("拐角按不可微处理，同时验证两侧斜率", () => {
  const { input } = motion("abs(t-.5)", "select(t<.5,-1,1)");
  const model = stageCompiler(input);
  for (const t of [0.43, 0.5, 0.52]) {
    const result = checkStageFrame(input, { t }, model.frame({ t }).measurements);
    assert.equal(
      result.rules.some((r) => r.includes("当前状态差分")),
      t !== 0.5,
    );
  }
});

test("多读数共享探针，单次回放只新增两帧，八个控件不产生笛卡尔积", () => {
  const driver = { key: "t", min: 0, max: 1, value: 0.23 };
  const controls = [driver, ...Array.from({ length: 7 }, (_, i) => ({ ...driver, key: "u" + i }))];
  const defaults = Object.fromEntries(controls.map((c) => [c.key, c.value]));
  let calls = 0;
  const model = {
    driver,
    controls,
    defaults,
    readings: [{ key: "x" }, { key: "dx", rateOf: "x" }, { key: "ddx", rateOf: "dx" }],
    frame({ t }) {
      calls++;
      return { measurements: { x: t * t, dx: 2 * t, ddx: 2 } };
    },
  };
  auditRates(model);
  assert.ok(calls <= 15 * 24 * 3);
  const centre = model.frame(defaults).measurements;
  calls = 0;
  assert.equal(checkCurrentRates(model, defaults, centre).length, 2);
  assert.equal(calls, 2);
});

test("显式变化率统一驱动、原量与读数三个单位，验证和交互复核一致", () => {
  for (const [clock, state, rate, multiplier] of [
    ["ms", "cm", "m/s", 10],
    ["s", "cm/s", "m/s²", 0.01],
    ["秒", "米/秒", "厘米/秒²", 100],
    ["ms", "km/h", "m/s^2", 1000 / 3.6],
    ["min", "mL", "cm³/s", 1 / 60],
    ["s", "m²", "cm^2/min", 600000],
    ["min", "°", "rad/s", Math.PI / 10800],
    ["h", "Wh", "kW", 0.001],
    ["秒", "mC", "A", 0.001],
  ]) {
    const driver = { key: "t", unit: clock, min: 0, max: 10, value: 2 };
    const scene = {
      driver, controls: [driver], defaults: { t: 2 },
      readings: [
        { key: "value", label: "测量值", unit: state },
        { key: "change", label: "变化率", unit: rate, rateOf: "value" },
      ],
      frame: ({ t }) => ({ measurements: { value: t * t, change: 2 * t * multiplier } }),
    };
    assert.equal(auditRates(scene).length, 1);
    const replay = () => checkCurrentRates(scene, scene.defaults, scene.frame(scene.defaults).measurements);
    assert.equal(replay().length, 1);
    // The raw slope is numerically plausible but in the wrong units.
    scene.frame = ({ t }) => ({ measurements: { value: t * t, change: 2 * t } });
    assert.throws(() => auditRates(scene), badRate);
    assert.throws(replay, badRate);
  }
});

test("显式 rateOf 不能用相同数值掩盖已知量纲冲突", () => {
  const { input } = motion("2*t", 2);
  input.readings[1].unit = "m/s²";
  assert.throws(() => auditRates(stageCompiler(input)), /不相容/);
});
