import assert from "node:assert/strict";
import { test } from "node:test";
import { rangeGrid } from "../labs/range-grid.mjs";
test("recurring slider intervals include both ends and round-trip with the keyboard", () => {
  for (const [a, b, n] of [
    [1.5, 2.5, 180],
    [-4, 8, 180],
    [-6, 13, 240],
    [-3.2, 0.4, 216],
    [0, 0.00003, 360],
  ]) {
    const g = rangeGrid(a, b, (b - a) / n);
    assert.equal(g.key(b, "End"), b);
    assert.equal(g.key(a, "Home"), a);
    assert.equal(g.key(a, "PageDown"), a);
    assert.equal(g.key(a, "Tab"), undefined);
    let x = a;
    for (let i = 0; i < n; i++) {
      const y = g.key(x, "ArrowUp");
      assert.ok(y > x);
      assert.equal(g.snap(y), y);
      assert.equal(g.key(y, "ArrowLeft"), x);
      x = y;
    }
    assert.equal(x, b);
    for (let i = 0; i < n; i++) x = g.key(x, "ArrowDown");
    assert.equal(x, a);
  }
});
test("discrete, irregular and continuous native inputs keep browser behaviour", () => {
  for (const spec of [
    [0, 5, 1],
    [0, 8, 3],
    [0.5, 1, 0.01],
    [1, 2, "any"],
    [1, 2, 0],
    [2, 2, 0.001],
  ])
    assert.equal(rangeGrid(...spec), null);
});
