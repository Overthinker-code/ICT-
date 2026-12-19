import test from "node:test";
import assert from "node:assert/strict";
import { linearForm, namedLines } from "./linear-input.mjs";
import { conceptLab, buildConceptArtifact } from "./concept-lab.mjs";
import { ceilingLesson } from "./market-limit.mjs";
import { deriveObservation } from "./scene-observation.mjs";

test("parse symbolic affine expressions without evaluating a prefix or sampling", () => {
  for (const [s, m, b] of [
    ["2(3x+4) - .75 x", 5.25, 8],
    ["−x−2", -1, -2],
    ["(1/4)x", 0.25, 0],
    ["5x/2 - (3 + (x - 2)/2)", 2, -2],
    ["-(-X-1)", 1, 1],
    ["0", 0, 0],
    ["(x-x+2)×(2x−1)", 4, -2],
    ["1.3-5*x", -5, 1.3],
  ])
    assert.deepEqual(linearForm(s), { m, b }, s);
  for (const s of [
    "3 1x",
    "x*x",
    "2x²",
    "x/0",
    "(x+1)/(x-2)",
    "x+P",
    "1/2x",
    "NaN",
    "x^2",
    "(2+x",
    "sin(x)",
    "x.x",
    "x%2",
    "Infinity",
    "-".repeat(9000),
  ]) {
    assert.equal(linearForm(s), null, s.slice(0, 32));
  }
  assert.equal(namedLines("f(x)=x+1，f(x)=3x", /([fg])\(x\)=/g), null);
});

test("a price ceiling constrains the traded price, an unbound cap never causes a shortage", () => {
  const q = "设 Qd = 50 - 3P，Qs = 2P + 5。把价格上限由 11 元下调到 4 元，想看短缺。";
  const lab = conceptLab(q);
  assert.equal(lab?.kind, "ceiling");
  assert.equal(lab.input.next, 4);
  assert.equal(lab.defaults.cap, 11);
  assert.equal(lab.steps[1][0], "changed");
  assert.equal(buildConceptArtifact(lab).verification.ok, true);
  assert.deepEqual(deriveObservation(lab, { cap: 11 }), {
    equilibrium: 9,
    price: 9,
    supply: 23,
    demand: 23,
    shortage: 0,
  });
  assert.deepEqual(deriveObservation(lab, { cap: 4 }), {
    equilibrium: 9,
    price: 4,
    supply: 13,
    demand: 38,
    shortage: 25,
  });
});
test("sloped supply, a positive entry threshold and case-insensitive canonical variables", () => {
  const lab = ceilingLesson("价格上限从 1 提高至 8，Q_s = -4+2p，Q_d= 32-p。");
  assert.equal(lab.input.offset, -4);
  assert.match(lab.opening, /无法形成成交价/);
  assert.match(lab.opening, /成交价为 8/);
  assert.doesNotMatch(lab.opening, /成交价为 1，/);
  assert.match(lab.steps[0][2], /所有需求都未能成交/);
  assert.equal(lab.input.next, 8);
  assert.deepEqual(deriveObservation(lab, { cap: 1 }), {
    equilibrium: 12,
    price: 1,
    supply: 0,
    demand: 31,
    shortage: 31,
  });
  assert.equal(buildConceptArtifact(lab).verification.ok, true);
  for (const suffix of [
    "P²",
    "P^3",
    "1/P",
    "5-P",
    "-80+P",
    "P+x",
    "P+(5",
    "3P；另有20个配额",
    "P，补贴2元",
    "P，Qd=6-P",
  ]) {
    assert.equal(ceilingLesson("价格上限调到 7，Qd=12−P，Qs=" + suffix), null, suffix);
  }
});
test("independent checks across 1120 positive and negative supply intercepts and ceiling pairs", () => {
  let count = 0;
  for (const s of [1, 2, 5, 8])
    for (const d of [1, 3, 4, 7])
      for (const a of [40, 52, 74, 100, 151])
        for (let b = -5; b < 9; b++) {
          const q =
            "Q_s=" + s + "P" + (b >= 0 ? "+" : "") + b + "；Q_d=" + a + "-" + d + "P，价格上限从38降至1";
          const lab = ceilingLesson(q);
          assert.equal(lab?.kind, "ceiling", q);
          const eq = (a - b) / (s + d);
          for (const cap of [0, 1, eq, 38]) {
            const r = deriveObservation(lab, { cap });
            const price = Math.min(eq, cap);
            const supply = Math.max(0, s * price + b);
            assert.ok(Math.abs(r.price - price) < 1e-4 && r.shortage >= 0);
            assert.ok(Math.abs(r.shortage - Math.max(0, a - d * price - supply)) < 1e-4);
          }
          count++;
        }
  assert.equal(count, 1120);
});
