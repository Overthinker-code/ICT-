import assert from "node:assert/strict";
import test from "node:test";
import sharp from "sharp";
import { detectPanels, panelGuide, readProjections } from "./sheet-grids.mjs";
import { parseTranscription, diagramSource } from "./question-vision.mjs";

const front = [3, 1, 4, 2],
  right = [3, 4, 1],
  top = [
    [1, 1, 1, 0],
    [1, 0, 1, 1],
    [0, 0, 1, 1],
  ];
function steps(a) {
  return Array.from({ length: Math.max(...a) }, (_, i) => a.map((n) => Number(n >= Math.max(...a) - i)));
}
async function picture({
  side = 25,
  width = 2,
  back = false,
  flipped = false,
  order = [0, 1, 2],
  quality = 92,
  extra = "",
} = {}) {
  const grids = [
    steps(front),
    steps(flipped ? [...right].reverse() : right),
    back ? [...top].reverse() : top,
  ];
  const rects = order
    .flatMap((k, l) =>
      grids[k].flatMap((row, i) =>
        row.map((n, j) =>
          n
            ? '<rect x="' +
              (l * 6 + j + 1) * side +
              '" y="' +
              (i + 1) * side +
              '" width="' +
              side +
              '" height="' +
              side +
              '"/>'
            : "",
        ),
      ),
    )
    .join("");
  const svg =
    '<svg xmlns="http://www.w3.org/2000/svg" width="' +
    19 * side +
    '" height="' +
    7 * side +
    '"><rect width="100%" height="100%" fill="white"/><g stroke="#172b44" stroke-width="' +
    width +
    '" fill="none">' +
    rects +
    extra +
    "</g></svg>";
  const data = await sharp(Buffer.from(svg)).jpeg({ quality }).toBuffer();
  return "data:image/jpeg;base64," + data.toString("base64");
}
const views = { front: 1, right: 2, top: 3, topFront: "上", rightFront: "左" };
test("闭合方格独立量测，视图顺序、比例、线宽和前后朝向互不绑定", async () => {
  for (const [side, width, quality] of [
    [18, 2, 75],
    [33, 2, 80],
    [57, 3, 94],
  ]) {
    for (const back of [false, true])
      for (const flipped of [false, true])
        for (const order of [
          [0, 1, 2],
          [2, 0, 1],
          [1, 2, 0],
        ]) {
          const panels = await detectPanels(await picture({ side, width, back, flipped, quality, order }));
          assert.equal(panels?.length, 3);
          const orientation = {
            front: order.indexOf(0) + 1,
            right: order.indexOf(1) + 1,
            top: order.indexOf(2) + 1,
            topFront: back ? "下" : "上",
            rightFront: flipped ? "右" : "左",
          };
          const parsed = readProjections(panels, orientation);
          assert.deepEqual(parsed?.projections, { front, right, top });
        }
  }
});

test("转写只能匹配视图与方向，不可传入格数、解或改写图上占位", async () => {
  const panels = await detectPanels(await picture());
  const source = { id: "photo", key: "S1", name: "图" };
  const item = {
    question: "单位正方体无悬空堆放，正视图和俯视图如图。最多和最少要多少？",
    views: { ...views, heights: [1, 2, 40] },
    observations: ["伪造数字 999"],
    uncertain: [],
  };
  const out = diagramSource(source, parseTranscription(JSON.stringify(item), panels));
  assert.deepEqual(out.projections, { front, right, top });
  assert.doesNotMatch(JSON.stringify(out), /999|40/);
  assert.match(panelGuide(panels), /距左/);
  assert.equal(readProjections(panels, { ...views, top: 2 }), null);
  assert.equal(readProjections(panels, { ...views, rightFront: 0 }), null);
  assert.equal(readProjections(panels, { ...views, right: 3, top: 2 }), null);
  assert.equal(
    diagramSource(source, parseTranscription(JSON.stringify({ ...item, uncertain: ["前排"] }), panels)),
    null,
  );
  assert.equal(
    parseTranscription(JSON.stringify({ ...item, question: "请对比三张统计表。" }), panels).projections,
    undefined,
  );
});

test("遇到非内联图片、损坏附件、额外方格或无视图时不推断图形", async () => {
  for (const image of [
    "https://example.com/diagram.png",
    "data:image/jpeg;base64,broken",
    null,
    await picture({
      extra: '<rect x="10" y="144" width="25" height="25"/><rect x="35" y="144" width="25" height="25"/>',
    }),
  ])
    assert.equal(await detectPanels(image), null);
  assert.equal(panelGuide(null), "");
});
