import test from "node:test";
import assert from "node:assert/strict";
import { overlapArea } from "../labs/stage-overlap.mjs";

const disk = (x, y, r = 1) => ({ type: "circle", nodes: [{ x, y }], r });
const poly = (...nodes) => ({ type: "area", nodes: nodes.map(([x, y]) => ({ x, y })) });
const box = (x, y, X, Y) => poly([x, y], [X, y], [X, Y], [x, Y]);
const flip = (p) => ({ ...p, nodes: p.nodes.slice().reverse() });
function check(a, b, expected, tol = 1e-11) {
  for (const [p, q] of [
    [a, b],
    [b, a],
    [flip(a), flip(b)],
    [flip(b), a],
  ]) {
    const value = overlapArea(p, q);
    assert.ok(Math.abs(value - expected) <= tol, `expected ${expected}, got ${value}`);
  }
}

test("two disks: coincident, contained, external and internal tangencies, and thin caps", () => {
  check(disk(0, 0), disk(0, 0), Math.PI);
  check(disk(0, 0, 3), disk(1, 0), Math.PI);
  check(disk(0, 0, 3), disk(2, 0), Math.PI);
  check(disk(0, 0), disk(2, 0), 0, 0);
  check(disk(0, 0), disk(11, 0), 0, 0);
  check(disk(0, 0), disk(1, 0), (2 * Math.PI) / 3 - Math.sqrt(3) / 2);
  // A 3-4-5 triangle places the radical chord at x=1.8.
  check(disk(0, 0, 3), disk(5, 0, 4), 9 * Math.acos(0.6) + 16 * Math.acos(0.8) - 12);
  const delta = 2 ** -30;
  check(disk(0, 0), disk(2 - delta, 0), (4 / 3) * delta ** 1.5, 1e-22);
});

test("convex clipping handles contacts, identical boundaries, rotated edges and translation", () => {
  const tile = box(0, 0, 2, 2);
  check(tile, tile, 4);
  check(tile, box(1, 1, 4, 4), 1);
  check(tile, box(2, 0, 3, 2), 0, 0);
  check(tile, box(2, 2, 3, 3), 0, 0);
  check(tile, box(3, 3, 4, 4), 0, 0);
  check(tile, poly([0, 0], [2, 0], [0, 2]), 2);
  check(tile, poly([1, -0.5], [2.5, 1], [1, 2.5], [-0.5, 1]), 4 - 4 * 0.125);
  const n = 1e9;
  check(box(n, n, n + 2, n + 2), box(n + 1, n + 1, n + 4, n + 4), 1);
  check(box(0, 0, 2e-8, 2e-8), box(1e-8, 1e-8, 3e-8, 3e-8), 1e-16, 1e-30);
});

test("disk clipped by a polygon: circular sectors, major arcs and tangent vertices", () => {
  const c = disk(0, 0);
  check(c, box(-1, -1, 1, 1), Math.PI);
  check(c, box(-0.5, -0.5, 0.5, 0.5), 1);
  check(c, box(0, 0, 2, 2), Math.PI / 4);
  check(c, box(0, -2, 2, 2), Math.PI / 2);
  check(c, box(1, -2, 2, 2), 0, 0);
  check(c, box(0.6, 0.8, 2, 2), 0, 1e-16);
  check(c, box(0.9, 0.9, 2, 2), 0, 0);
  const cap = Math.PI / 3 - Math.sqrt(3) / 4;
  check(c, box(0.5, -2, 2, 2), cap);
  check(c, box(-0.5, -2, 2, 2), Math.PI - cap);
  check(c, box(-0.5, -2, 0.5, 2), Math.PI - 2 * cap);
  check(c, poly([0, 0], [1, 0], [0, 1]), 0.5);
  check(c, poly([0, 0], [4, 0], [4, 4]), Math.PI / 8);
  check(disk(1e9, -1e9), box(1e9, -1e9, 1e9 + 1, -1e9 + 1), Math.PI / 4);
});

test("independent vertical-strip quadrature for oblique edges and asymmetric lenses", () => {
  const integrate = (a, b, f) => {
    const n = 60000,
      dx = (b - a) / n;
    let sum = 0;
    for (let i = 0; i < n; i++) sum += dx * f(a + (i + 0.5) * dx);
    return sum;
  };
  const c = disk(0, 0),
    triangle = poly([-0.8, -0.6], [1.2, -0.6], [0.2, 1.4]);
  const area = integrate(-0.8, 1, (x) => {
    const y = Math.sqrt(1 - x * x);
    return Math.max(0, Math.min(y, 1.4 - 2 * Math.abs(x - 0.2)) - Math.max(-y, -0.6));
  });
  check(c, triangle, area, 2e-7);
  const lens = integrate(-0.55, 1, (x) => {
    const a = Math.sqrt(1 - x * x),
      b = Math.sqrt(1.25 ** 2 - (x - 0.7) ** 2);
    return Math.max(0, Math.min(a, 0.3 + b) - Math.max(-a, 0.3 - b));
  });
  check(c, disk(0.7, 0.3, 1.25), lens, 2e-7);
});

test("reject malformed, nonconvex, degenerate and self-intersecting shapes before measuring", () => {
  const star = poly(
    ...[0, 2, 4, 1, 3].map((i) => [Math.cos((i * 2 * Math.PI) / 5), Math.sin((i * 2 * Math.PI) / 5)]),
  );
  for (const invalid of [
    null,
    {},
    disk(0, 0, 0),
    disk(0, 0, -1),
    disk(0, 0, NaN),
    disk(1, Infinity),
    disk(0, 0, 1e-250),
    {
      type: "circle",
      nodes: [
        { x: 0, y: 0 },
        { x: 1, y: 0 },
      ],
      r: 2,
    },
    { type: "area", nodes: [{ x: 0, y: 0 }, null, {}] },
    poly([0, 0], [0, 1]),
    poly([0, 0], [1, 1], [2, 2]),
    poly([0, 0], [1, 0], [2, 1e-17]),
    poly([0, 0], [1, 1], [0, 1], [1, 0]),
    poly([0, 0], [2, 0], [1, 1], [2, 2], [0, 2]),
    poly([0, 0], [2, 0], [2, 0], [0, 1]),
    star,
  ])
    assert.throws(() => overlapArea(invalid, disk(6, 5)), RangeError);
});
