import { test } from "node:test";
import assert from "node:assert/strict";
import sharp from "sharp";
import { detectDiscs } from "./sheet-discs.mjs";
import { readGeometry } from "./sheet-grids.mjs";
import { transcribeDiagram } from "./question-vision.mjs";

function sheet(w = 420, h = 230, paper = 250) {
  const data = Buffer.alloc(w*h, paper);
  const ink = 18;
  function rect(x1,y1,x2,y2,color = ink) {
    for (let j = y1; j <= y2; j++) data.fill(color, j*w+x1, j*w+x2+1);
  }
  function mark(x,y,filled,r = 16) {
    for (let j = y-r; j <= y+r; j++) for (let i = x-r; i <= x+r; i++) {
      const d = Math.hypot(i-x,j-y);
      if (d <= r) data[j*w+i] = filled || d >= r - 2.5 ? ink : paper;
    }
  }
  const draw = rows => rows.forEach(p => mark(...p));
  const read = (pixels = data) => detectDiscs(pixels,w,h);
  return { w, h, paper, data, rect, mark, draw, read };
}
const counts = text => [...text.matchAll(/实心黑圆 (\d+) 个，空心白圆 (\d+) 个/g)].map(m => [+m[1],+m[2]]);

test("独立同径黑白圆按局部分组，报告位置，不解读装置、概率或答案", () => {
  const s = sheet();
  s.draw([[65,85,0], [122,85,1], [65,145,0], [122,145,0],
          [300,65,1], [270,120,0], [330,120,1]]);
  const before = Buffer.from(s.data);
  const result = s.read();
  assert.deepEqual(counts(result), [[1,3],[2,1]]);
  assert.match(result,/核对.*距左 22%.*距左 71%/);
  assert.doesNotMatch(result,/甲盒|乙盒|概率|答案/);
  assert.deepEqual(s.data,before);
  assert.equal(s.read(new Uint8ClampedArray(s.data)), result);
});

test("图形计数只进入读图提示，不能独立变成转写结果", async () => {
  const s = sheet();
  s.draw([[65,85,0],[122,85,1],[65,145,0],[122,145,0]]);
  const bytes = await sharp(s.data,{ raw: { width: s.w, height: s.h, channels: 1 } }).png().toBuffer();
  const image = "data:image/png;base64," + bytes.toString("base64");
  const { panels, discGuide } = await readGeometry(image);
  assert.equal(panels, null);
  assert.deepEqual(counts(discGuide), [[1,3]]);
  let guide;
  const response = await transcribeDiagram(context => {
    guide = context.lessonGuide;
    return async () => ({ text: "{}" });
  }, { sessionId: "local-fixture", images: [image] });
  assert.ok(guide.includes(discGuide));
  assert.equal(response.reading, null);
  assert.equal(response.timing.outcome, "unreadable");
});

test("轻度离焦、压缩、灰纸保留闭合轮廓，失焦至白圈无法辨认时不报残余数量", async () => {
  for (const paper of [246,209]) {
    const s = sheet(300,200,paper);
    s.draw([[85,65,0,21],[160,65,1,21],[85,140,1,21],[160,140,0,21]]);
    const photo = sigma => sharp(s.data,{ raw: { width: s.w, height: s.h, channels: 1 } }).blur(sigma);
    for (const sigma of [0.85,2.4]) {
      const bytes = await photo(sigma).jpeg({ quality: 65 }).toBuffer();
      const blurred = await sharp(bytes).greyscale().raw().toBuffer();
      assert.deepEqual(counts(s.read(blurred)),[[2,2]]);
    }
    assert.equal(s.read(await photo(12).greyscale().raw().toBuffer()),"");
  }
});

test("相邻组间的窄隔板切断连接，同尺寸纯色小组也需要邻组证据", () => {
  const s = sheet();
  s.draw([[100,85,1],[155,85,0],[155,145,1],[210,85,0],[265,85,1],[210,145,0]]);
  assert.deepEqual(counts(s.read()),[[3,3]]);
  s.rect(181,20,183,200);
  assert.deepEqual(counts(s.read()),[[2,1],[1,2]]);
  const pure = sheet();
  pure.draw([[60,60,1],[120,60,1],[90,120,1]]);
  assert.equal(pure.read(),"");
  pure.draw([[250,72,0],[310,72,0]]);
  assert.deepEqual(counts(pure.read()),[[3,0],[0,2]]);
});

test("横轴穿过标志点、轴线在点附近留白、相连的轮子及带十字装置不提示", () => {
  for (const [separated, grey] of [[false,18], [true,18], [true,218]]) {
    const s = sheet();
    const xs = [70,130,190,250,310];
    s.rect(25,99,370,101,grey);
    for (const [i,x] of xs.entries()) {
      if (separated) s.rect(x-19,80,x+19,120,s.paper);
      s.mark(x,100,i%2);
    }
    assert.equal(s.read(),"");
  }
  const wheels = sheet();
  wheels.draw([[80,100,1],[140,100,0],[200,100,1],[260,100,0]]);
  wheels.rect(80,115,260,120);
  assert.equal(wheels.read(),"");
  const circuit = sheet();
  circuit.draw([[60,60,1],[120,60,0],[60,120,0],[120,120,1]]);
  circuit.rect(104,59,136,61);
  circuit.rect(119,44,121,76);
  assert.equal(circuit.read(),"");
});

test("断圈、裁切、部分遮挡或重叠不能把清楚的子集误报为全组", () => {
  for (const hide of [
    s => s.rect(158,80,162,98,s.paper),
    s => s.rect(160,80,185,120,s.paper),
    s => s.rect(150,84,170,116),
    s => s.mark(187,100,1),
  ]) {
    const s = sheet();
    s.draw([[100,100,0],[160,100,0],[100,160,1],[160,160,1]]);
    hide(s);
    assert.equal(s.read(),"");
  }
  const cropped = sheet();
  cropped.draw([[16,80,0],[70,80,0],[70,140,1],[16,140,1]]);
  assert.equal(cropped.read(),"");
});

test("孤立圆对、不同尺寸、矩形及越界输入均无提示", () => {
  const s = sheet();
  s.draw([[90,90,0],[150,90,1]]);
  assert.equal(s.read(),"");
  s.mark(90,150,1,10);
  assert.equal(s.read(),"");
  s.rect(134,134,166,166);
  s.rect(137,137,163,163,s.paper);
  assert.equal(s.read(),"");
  for (const args of [
    [null,420,230], [s.data,-420,-230], [s.data,420,0], [s.data,400,200],
    [new Uint8Array(3200000),2000,1600], [new Float32Array(10000),100,100],
  ]) assert.equal(detectDiscs(...args),"");
});
