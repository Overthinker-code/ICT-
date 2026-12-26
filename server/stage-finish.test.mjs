import test from "node:test";
import assert from "node:assert/strict";
import { cameraBlend, alignedLabels, stageFinish } from "../labs/stage-finish.mjs";
import { camera } from "../labs/stage-layout.mjs";
import { paintStage } from "../labs/stage-painter.mjs";

test("镜头推近期间，屏幕和模型保持互逆，物理点沿同一条直线移动", () => {
  const region = { left: -12, right: 15, top: 8, bottom: -9 };
  const probe = { x: 8, y: 4 };
  const a = camera(region, 614, 358);
  const b = camera(region, 614, 358, probe, 1.8);
  let lastScale = a.scale;
  for (let t = 0; t <= 24; t++) {
    const view = cameraBlend(a, b, t / 24);
    assert.ok(view.scale >= lastScale && view.scale <= b.scale);
    lastScale = view.scale;
    const pos = view.screen(probe),
      back = view.world(pos);
    assert.ok(Math.hypot(back.x - probe.x, back.y - probe.y) < 1e-10);
    const start = a.screen(probe),
      end = b.screen(probe);
    const cross = (pos.x - start.x) * (end.y - start.y) - (pos.y - start.y) * (end.x - start.x);
    assert.ok(Math.abs(cross) < 1e-8);
  }
  assert.equal(cameraBlend(a, b, 1), b);
});

test("多个弹簧标签按底座位置排序，空间不够则交回自动避让", () => {
  const labels = [3, 1, 4, 2].map((id) => ({ id, w: 108, h: 23 }));
  const anchors = new Map(labels.map(({ id }) => [id, { x: 140 + id * 72, y: 350 }]));
  const view = { width: 692, height: 410 };
  const scale = [{ x: 8, y: 368, w: 100, h: 40 }];
  const result = alignedLabels(labels, anchors, scale, view);
  assert.deepEqual(
    result.map((i) => i.id),
    [1, 2, 3, 4],
  );
  let right = scale[0].x + scale[0].w;
  for (const { box } of result) {
    assert.ok(box.x > right && box.y > 350 && box.y + box.h < view.height);
    right = box.x + box.w;
  }
  assert.equal(alignedLabels(labels, anchors, scale, { ...view, width: 480 }).length, 0);
  assert.equal(alignedLabels(labels, anchors, scale, { ...view, height: 374 }).length, 0);
});

test("不同压缩程度下弹簧两端固定，绕组各段连续且不超出接触面", () => {
  for (const len of [2, 13, 56, 112, 305]) {
    const ends = [];
    const along = (f, m = 0) => ({ x: f * len, y: m });
    const record = (points) => ends.push(points[0], points.at(-1));
    const brush = stageFinish(
      {},
      {
        segment: (a, b) => record([a, b]),
        line: (points, _, width) => {
          if (width >= 1) record(points);
        },
      },
    );
    brush.coil(along(0), along(1), "#267890", "#bddae0", along, len, Math.min(8, len * 0.17));
    assert.equal(ends[0].x, 0);
    assert.equal(ends[3].x, len);
    for (const p of ends) {
      assert.ok(p.x >= 0 && p.x <= len);
      if (p.x > 0 && p.x < len)
        assert.equal(ends.filter((q) => Math.hypot(p.x - q.x, p.y - q.y) < 1e-7).length, 2);
    }
  }
});

test("齿条背板朝外，齿尖始终朝向齿轮，原版和雾光共用同一接触线", () => {
  const view = camera({ left: -9, right: 9, bottom: -9, top: 9 }, 640, 420);
  for (const look of ["mist", "classic"])
    for (const angle of [0, Math.PI / 2, Math.PI, -Math.PI / 2, 0.72]) {
      const nx = Math.cos(angle),
        ny = Math.sin(angle);
      const at = (t) => ({ x: 3 * nx - t * ny, y: 3 * ny + t * nx });
      const rack = { type: "rack", index: 0, r: 3, teeth: 16, nodes: [at(-5), at(5)] };
      const paths = [];
      let path;
      const ctx = new Proxy(
        {
          canvas: { ownerDocument: { documentElement: { dataset: { look } } } },
          createLinearGradient: () => ({ addColorStop() {} }),
          beginPath() {
            path = [];
          },
          moveTo(x, y) {
            path.push(view.world({ x, y }));
          },
          lineTo(x, y) {
            path.push(view.world({ x, y }));
          },
          stroke() {
            paths.push(path);
          },
        },
        { get: (target, k) => target[k] ?? (() => {}) },
      );
      paintStage(ctx, view, { objects: [rack] }, { input: { points: [] }, measure: [] });
      const profile = paths.find((p) => p.length > 8);
      const projection = profile.map((p) => nx * p.x + ny * p.y);
      assert.ok(projection[0] > 3 && Math.abs(projection[0] - Math.max(...projection)) < 1e-10);
      assert.ok(Math.min(...projection) < 3);
    }
});
