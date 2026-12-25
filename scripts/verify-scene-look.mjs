// Use with an isolated offline guest server. Playwright is supplied by the caller.
// HUIYU_PREVIEW_PORT=4473 node scripts/verify-scene-look.mjs [light net ...]
import { createRequire } from "node:module";
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
const { chromium, webkit } = createRequire(import.meta.url)("playwright");
const port = Number(process.env.HUIYU_PREVIEW_PORT);
assert(Number.isInteger(port) && port > 0 && port < 65536, "Set HUIYU_PREVIEW_PORT to an offline test server");
const output = process.env.SCREENSHOTS;
if (output) await mkdir(output, { recursive: true });
const questions = {
  cube:'过正方体中心且垂直于体对角线的截面是什么，拖动截面看看',
  light:'双缝实验',
  net:'带我看 Transformer 和 Attention 的架构和矩阵',
  solid:'长方体ABCD-A1B1C1D1，长8宽6高4，过AB、BC、C1D1的中点作截面，求面积。',
  area:'我在学定积分，画一下 y=x 在 -3 到 2 的正负面积',
  link:'给我搭一个曲柄滑块机构，观察滑块的速度。',
  photo:'用交互画布演示光电效应，逸出功2.0 eV，光频率7.0×10^14 Hz，求最大初动能和遏止电压。',
  cell:'能不能给我看看有丝分裂，特别是着丝粒分裂前后，2n=8 的染色体数？',
  moon:'解释一下月食为什么不是每个月都有。',
  lens:'从光学工程的角度，遮住凸透镜一半，会丢掉半个像吗？',
  sort:'我是学计算机的，用插入排序演示 5 3 2 4',
  graph:'我想看看经济学里的价格上限是怎么影响供需的',
  rain:'我上小学，彩虹是怎么出现的？'
};

const browser = process.env.WEBKIT ? await webkit.launch() : await chromium.launch({ channel: "chrome" });
const viewport = { width: Number(process.env.WIDTH || 1600), height: Number(process.env.HEIGHT || 996) };
const capture = async (page, key) => {
  if (output) await page.screenshot({ path: output + "/" + key + ".png" });
};
async function check(id) {
  const page = await browser.newPage({ viewport, locale: "zh-CN" });
  page.setDefaultTimeout(4500);
  const errors = [];
  page.on("pageerror", err => errors.push(err.message));
  try {
    await page.goto("http://127.0.0.1:" + port);
    const box = page.locator("textarea:visible").last();
    await box.fill(questions[id]);
    await box.press("Enter");
    const frame = page.frameLocator(".experiment-stage iframe");
    const body = frame.locator("body");
    const look = page.getByLabel("画布风格", { exact: true });
    await body.waitFor();
    await page.waitForTimeout(550);
    const button = name => frame.getByRole("button", { name, exact: true }).first();
    // Freeze the oscillating partition and light bench. Compare the same data.
    const pause = frame.locator("#play, #animate").first();
    if (await pause.count() && (await pause.innerText()).includes("暂停")) await pause.click();
    if (id === "area") {
      const n = frame.locator("#q-n");
      await n.fill("10");
      await n.press("Tab");
    }
    const snapshot = () => body.evaluate(root => JSON.stringify([
      ...Array.from(root.querySelectorAll("input,select"), e => [e.value,e.checked]),
      ...Array.from(root.querySelectorAll(".metrics,#metrics,#readings,.division-numbers,.figure-note,.status,[aria-pressed=true]"), e => e.innerText)
    ]));
    const widths = [];
    async function set(mode) {
      await look.selectOption(mode);
      await frame.locator(mode === "classic" ? "html:not([data-look])" : "html[data-look="+mode+"]").waitFor();
      await page.waitForTimeout(255);
      widths.push(await body.evaluate(e => document.documentElement.scrollWidth - innerWidth));
    }
    await page.mouse.move(1,1);
    await body.evaluate(root => { root.dataset.session = "original"; });
    await page.waitForTimeout(160);
    const initial = await snapshot();
    for (const mode of ["classic","print","mist"]) {
      await set(mode);
      assert.equal(await snapshot(), initial, "initial values changed on "+mode);
      await capture(page,id+"-"+mode);
    }
    const canvas = frame.locator("canvas").first();
    switch (id) {
      case "light": await button("第一暗纹").click(); break;
      case "net": await button("注意力矩阵").click(); break;
      case "cube": await canvas.press("Shift+ArrowRight"); break;
      case "solid": await canvas.press("Shift+ArrowRight"); break;
      case "link": {
        const {x,y,width,height} = await canvas.boundingBox();
        await page.mouse.move(x+width*.3,y+height-50);
        await page.mouse.down();
        await page.mouse.move(x+width*.67,y+height-50,{steps:14});
        await page.mouse.up();
        break;
      }
      case "area": await frame.locator("#q-sample").selectOption("0"); break;
      case "photo": await button("调到遏止电压").click(); break;
      case "cell": await button("后期").click(); break;
      case "moon": await button("交点对齐").click(); break;
      case "lens": await button("全开").click(); break;
      case "sort": await button("下一步").click(); break;
      case "graph": await canvas.press("ArrowUp"); break;
      case "rain": await frame.locator("input[type=range]").first().press("ArrowRight"); break;
    }
    await page.mouse.move(1,1);
    await page.waitForTimeout(440);
    const changed = await snapshot();
    assert.notEqual(initial,changed,"No response to the operation");
    await capture(page,id+"-act");
    const readings = await frame.locator("#metrics,#readings,.measure,.division-numbers,.figure-note,.status").allInnerTexts();
    for (const mode of ["print","classic","mist"]) {
      await set(mode);
      assert.equal(await body.getAttribute("data-session"),"original","iframe reset");
      assert.equal(await snapshot(),changed,"state lost on "+mode);
    }
    if (id === "light") {
      await page.getByLabel("讲解步骤", {exact:true}).selectOption("1");
      await frame.locator('button[data-panel="1"][aria-pressed="true"]').waitFor();
    }
    if (id === "solid") {
      await frame.locator("#theme").selectOption("ink");
      await set("print");
      assert.equal(await frame.locator("#theme").inputValue(),"ink");
      await set("mist");
    }
    if (id === "net") {
      const contrast = await frame.locator(".weight-tile").evaluateAll(nodes => {
        const Y = rgb => rgb.map(x => x > .04045 ? ((x+.055)/1.055)**2.4 : x/12.92)
          .reduce((y,v,i)=>y + [.2126,.7152,.0722][i]*v,0);
        const luminance = s => {
          const channels = s.match(/[0-9.]+/g).map(Number).slice(0,3);
          return Y(s.startsWith("rgb") ? channels.map(x=>x/255) : channels);
        };
        return Math.min(...nodes.filter(e => e.dataset.masked !== "true").map(e => {
          const s = getComputedStyle(e), a = luminance(s.color), b = luminance(s.backgroundColor);
          return (Math.max(a,b)+.05)/(Math.min(a,b)+.05);
        }));
      });
      console.log("matrix minimum contrast",contrast);
      assert(contrast >= 4.5);
    }
    assert.equal(await page.evaluate(()=>localStorage.getItem("huiyu:canvas-look")),"mist");
    assert.deepEqual(errors,[]);
    assert.ok(Math.max(...widths)<=1,"horizontal overflow: "+widths);
    console.log("PASS",id,readings.join(" ").replace(/\s+/g," ").slice(0,105));
  } catch (error) {
    console.log("FAIL",id,error.message.slice(0,390),errors);
    await capture(page,id+"-error");
    process.exitCode = 1;
  } finally { await page.close(); }
}
console.log(browser.browserType().name(),browser.version(),viewport);
const cases = process.argv.length > 2 ? process.argv.slice(2) : Object.keys(questions);
try {
  while (cases.length) await Promise.all(cases.splice(0,3).map(check));
} finally { await browser.close(); }
