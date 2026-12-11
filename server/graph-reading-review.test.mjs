import assert from "node:assert/strict";
import test from "node:test";
import { validateSpringSetup } from "./graph-reading-review.mjs";
import { solveSpringRamp } from "../physics-mcp/spring-ramp.mjs";

const source = {
  incoming: 1.2, common: 1, exitA: 2, exitB: 0.8, peakTime: 1, travelA: 0.36,
  slopeSin: 0.6, attached: 0, symbolic: 1, peakRatio: 1, originalText: "两物块弹性接触，斜面上到达同一最高点。",
};

test("读数只少一条曲线右端时直接建模，保留同一题设的计算结果", () => {
  const result = validateSpringSetup({ ...source, exitB: undefined });
  assert.equal(result.code, "verified");
  const { readings } = solveSpringRamp(result.plan.parameters);
  assert.ok(Math.abs(readings.firstSpringEnergy - 0.6) < 1e-9);
  assert.ok(Math.abs(readings.exactCompression - 0.768) < 1e-9);
  assert.ok(Math.abs(readings.inferredMu - 0.45) < 1e-9);
});

test("读数按独立位移和分离速度校验，证据不足时才定向复核", () => {
  const result = validateSpringSetup({ ...source, incoming: 2 });
  assert.equal(result.code, "reconciled");
  assert.deepEqual(result.fields, ["incoming"]);
  assert.ok(Math.abs(result.plan.parameters.incoming - 1.2) < 1e-9);
  const endpoints = validateSpringSetup({ ...source, incoming: .8, common: 1.2 });
  assert.equal(endpoints.code, "reconciled");
  assert.deepEqual(endpoints.fields, ["incoming", "common"]);
  const conflict = validateSpringSetup({ ...source, exitB: undefined, incoming: 2, common: 1.2 });
  assert.equal(conflict.plan, undefined);
  assert.ok(conflict.fields.includes("incoming") && conflict.fields.includes("common"));
  assert.ok(!conflict.fields.includes("slopeSin"));
});

test("只请求缺失时刻、保留无关的读数及明确不匹配的分流", () => {
  assert.deepEqual(validateSpringSetup({ ...source, peakTime: undefined }),
    { code: "missing", fields: ["peakTime"] });
  assert.deepEqual(validateSpringSetup({ ...source, matchesFamily: false }),
    { code: "inapplicable", fields: [] });
});

test("可从原文恢复符号单位，误标为数值题时不追问不存在的质量", () => {
  const result = validateSpringSetup({
    ...source, symbolic: 0,
    originalText: "从 t=0 到 t=t₀，物块 A 的位移为 0.36v₀t₀。之后 A 到达的最高点与前一次相同。",
  });
  assert.equal(result.code, "verified");
  assert.equal(result.plan.parameters.symbolic, 1);
  assert.equal(Object.hasOwn(result.plan.parameters, "mass"), false);
});

test("用 A 曲线和位移核对交点后，只复查 B 在两端的读数，识别对调的两条刻度", () => {
  const first = validateSpringSetup({ ...source, incoming: .8, exitB: 1 });
  assert.deepEqual(first.fields, ["incoming", "exitB"]);
  const corrected = validateSpringSetup({ ...source, incoming: .8, exitB: 1.2 });
  assert.equal(corrected.code, "reconciled");
  assert.deepEqual(corrected.fields, ["incoming", "exitB"]);
  assert.ok(Math.abs(corrected.plan.parameters.incoming - 1.2) < 1e-9);
});
