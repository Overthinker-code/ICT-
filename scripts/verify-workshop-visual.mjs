// Optional developer check: run with --help for usage. No server or account is used.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import { resolve, join } from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { inspectWorkshop } from "../server/workshop.mjs";
import { buildConceptArtifact } from "../server/concept-lab.mjs";
import { frameAt } from "../labs/workshop.mjs";

const { values: options } = parseArgs({
  options: {
    help: { type: "boolean" },
    out: { type: "string" },
    input: { type: "string" },
    case: { type: "string", default: "arm" },
    browser: { type: "string", default: "chromium" },
    executable: { type: "string" },
    playwright: { type: "string" },
  },
});
if (options.help || !options.out) {
  console.log(
    "node scripts/verify-workshop-visual.mjs --out <输出目录> [--case arm|slider | --input <workshop.json>] [--browser chromium|webkit] [--playwright <本地 playwright/index.mjs>] [--executable <浏览器可执行文件>]",
  );
  console.log(
    "对新图可提供构图 JSON。默认内置铰接摆臂，slider 验证整圈曲柄。脚本保存六张 Canvas 截图、可见像素及拖动结果。",
  );
  process.exit(options.help ? 0 : 2);
}
if (!["chromium", "webkit"].includes(options.browser)) throw new Error("browser 必须为 chromium 或 webkit");
if (!["arm", "slider"].includes(options.case)) throw new Error("case 必须为 arm 或 slider");
const progressStops = [0, 15, 37.5, 50, 75, 100];
const arm = {
  layout: "workshop",
  title: "摆杆末端的轨迹",
  opening: "拖动红色标记，观察到转轴的距离。",
  actors: [
    { label: "红色标记", shape: "block", at: [65, 40, 5, 6, 0, 0], pin: ["摆杆", 1, 0, 0, 0] },
    { label: "摆杆", shape: "rod", at: [46, 40, 38, 2, 0, 0], pin: ["支座", 0, 0, -1, 0] },
    { label: "支座", shape: "box", at: [27, 40, 8, 10, 0, 0] },
  ],
  links: [],
  steps: [
    { label: "起点", text: "摆杆向右水平放置。", focus: "支座", move: [] },
    {
      label: "抬起",
      text: "摆杆右端升高，与标记相连。",
      focus: "摆杆",
      move: [["摆杆", 46, 40, 38, 2, -65, 0]],
    },
    { label: "落回", text: "摆杆越过原来的水平位置。", focus: "支座", move: [["摆杆", 46, 40, 38, 2, 15, 0]] },
  ],
};
const slider = {
  layout: "workshop",
  title: "曲柄转一圈",
  opening: "轮盘、定长连杆与活塞共同运动。",
  actors: [
    { label: "轮盘", shape: "wheel", at: [25, 30, 20, 20, 0, 0] },
    { label: "导轨", shape: "surface", at: [57, 30, 30, 2, 0, 0] },
    { label: "红色滑块", shape: "block", at: [67, 30, 6, 8, 0, 0], slide: "导轨" },
    { label: "连杆", shape: "rod", at: [51, 30, 32, 1.8, 0, 0], bar: ["轮盘", 1, 0, "红色滑块", 1] },
  ],
  links: [],
  steps: [
    { label: "起点", text: "记录轮盘上的驱动点与滑块位置。", focus: "导轨", move: [] },
    {
      label: "整圈",
      text: "滑块回到起点，杆长保持不变。",
      focus: "轮盘",
      move: [["轮盘", 25, 30, 20, 20, 360, 0]],
    },
  ],
};
async function readScene() {
  if (!options.input) return options.case === "slider" ? slider : arm;
  if ((await stat(options.input)).size > 100000) throw new Error("构图 JSON 超过 100 KB");
  return JSON.parse(await readFile(options.input, "utf8"));
}
const compiled = inspectWorkshop(await readScene());
assert.ok(compiled.lab, compiled.error);
const { input } = compiled.lab;
const { frames } = input;
const target = options.input ? null : options.case === "arm" ? 0 : 2;
function expectedPoint(progress) {
  if (target === null) return null;
  const first = frames[0].poses;
  if (options.case === "arm") {
    const angle =
      ((progress <= 50 ? (-65 * progress) / 50 : -65 + (80 * (progress - 50)) / 50) * Math.PI) / 180;
    return [first[2][0] + first[1][2] * Math.cos(angle), first[2][1] + first[1][2] * Math.sin(angle)];
  }
  const [x, y, w, h] = first[0],
    th = (progress / 100) * 2 * Math.PI;
  const axleX = x + (w / 2) * Math.cos(th),
    axleY = y + (h / 2) * Math.sin(th),
    trackY = first[1][1],
    length = first[3][2];
  return [axleX + Math.sqrt(length * length - (trackY - axleY) ** 2), trackY];
}
const source = options.playwright ? pathToFileURL(resolve(options.playwright)).href : "playwright";
const playwright = await import(source).catch(() => {
  throw new Error("需要本地 Playwright。可通过 --playwright 指定现有安装的 index.mjs。");
});
const browser = await playwright[options.browser].launch({
  headless: true,
  ...(options.executable && { executablePath: options.executable }),
});
const out = resolve(options.out);
await mkdir(out, { recursive: true });
const summary = {
  browser: options.browser,
  fixture: options.input ? "custom" : options.case,
  report: compiled.report,
  samples: [],
  drag: null,
};
try {
  const context = await browser.newContext({
    viewport: { width: 860, height: 760 },
    deviceScaleFactor: 1,
    offline: true,
  });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.setContent(
    '<style>body{margin:0}iframe{width:850px;height:750px;border:0;display:block}</style><iframe title="演示"></iframe>',
  );
  await page.locator("iframe").evaluate((el, html) => {
    el.srcdoc = html;
  }, buildConceptArtifact(compiled.lab).html);
  const frame = page.frameLocator("iframe"),
    canvas = frame.locator(".ws-surface canvas");
  await canvas.waitFor({ state: "visible" });
  const range = frame.getByRole("slider", { name: "演示进度", exact: true });
  const select = async (p) => {
    const selected = options.input ? 0 : options.case === "arm" ? 3 : 2;
    await page
      .locator("iframe")
      .evaluate(
        (el, values) =>
          el.contentWindow.postMessage({ type: "learning:init", reduceMotion: true, values }, "*"),
        { progress: p, selected },
      );
    await canvas.evaluate(async (el, p) => {
      let count = 0;
      while (
        Math.abs(Number(el.ownerDocument.querySelector('input[aria-label="演示进度"]').value) - p) > 0.05 &&
        count++ < 60
      )
        await new Promise(requestAnimationFrame);
      await new Promise(requestAnimationFrame);
    }, p);
    assert.ok(Math.abs(Number(await range.inputValue()) - p) < 0.05);
  };
  for (const progress of progressStops) {
    await select(progress);
    const expected = expectedPoint(progress);
    if (expected) {
      const pose = frameAt(frames, progress).poses[target];
      assert.ok(Math.hypot(pose[0] - expected[0], pose[1] - expected[1]) < 1e-7);
    }
    const measured = await canvas.evaluate((el, target) => {
      const w = el.width,
        h = el.height,
        cssW = el.clientWidth,
        cssH = el.clientHeight;
      const data = el.getContext("2d").getImageData(0, 0, w, h).data;
      let ink = 0,
        red = 0,
        sumX = 0,
        sumY = 0;
      const scale = Math.min(cssW / 104, cssH / 64),
        ox = (cssW - scale * 100) / 2,
        oy = (cssH - scale * 60) / 2;
      const px = target ? ox + target[0] * scale : 0,
        py = target ? oy + target[1] * scale : 0;
      for (let i = 0; i < data.length; i += 4) {
        if (data[i + 3] < 100) continue;
        if (Math.min(data[i], data[i + 1], data[i + 2]) < 215) ink++;
        if (!target || data[i] < 155 || data[i + 1] > 95 || data[i + 2] > 112 || data[i] < data[i + 1] * 2)
          continue;
        const x = ((((i / 4) % w) + 0.5) * cssW) / w,
          y = ((Math.floor(i / 4 / w) + 0.5) * cssH) / h;
        if (Math.hypot(x - px, y - py) > scale * 5.8) continue;
        red++;
        sumX += x;
        sumY += y;
      }
      return {
        ink,
        red,
        markerErrorPx: red ? Number(Math.hypot(sumX / red - px, sumY / red - py).toFixed(2)) : null,
      };
    }, expected);
    assert.ok(measured.ink > 100, "画布没有足够的实际绘制像素");
    if (expected)
      assert.ok(
        measured.red >= 35 && measured.markerErrorPx <= 4.5,
        "渲染位置与独立几何预期不符 " + JSON.stringify({ progress, ...measured }),
      );
    const file = "frame-" + String(progress).padStart(3, "0") + ".png";
    const shot = await canvas.screenshot({ path: join(out, file) });
    summary.samples.push({
      progress,
      expected,
      ...measured,
      file,
      sha256: createHash("sha256").update(shot).digest("hex"),
    });
  }
  assert.ok(new Set(summary.samples.map((s) => s.sha256)).size > 1, "多个实际画面完全相同");
  if (target !== null) {
    await select(0);
    const box = await canvas.boundingBox(),
      scale = Math.min(box.width / 104, box.height / 64);
    const screen = (p) => [
      box.x + (box.width - 100 * scale) / 2 + p[0] * scale,
      box.y + (box.height - 60 * scale) / 2 + p[1] * scale,
    ];
    const phases = [4, 8, 12, 16, 20, 25];
    await page.mouse.move(...screen(expectedPoint(0)));
    await page.mouse.down();
    for (const p of phases) await page.mouse.move(...screen(expectedPoint(p)), { steps: 3 });
    await page.mouse.up();
    const motion = Number(await range.inputValue());
    assert.ok(motion > 14 && motion < 37, "直接拖动实体没有带动对应阶段，终点 " + motion);
    summary.drag = { start: 0, expectedProgress: 25, actualProgress: motion };
  }
  assert.deepEqual(errors, []);
  await writeFile(join(out, "summary.json"), JSON.stringify(summary, null, 2) + "\n");
  console.log(
    JSON.stringify({
      browser: summary.browser,
      fixture: summary.fixture,
      sampled: summary.report.sampledFrames,
      rendered: summary.samples.length,
      drag: summary.drag,
      output: out,
    }),
  );
} finally {
  await browser.close();
}
