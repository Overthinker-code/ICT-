// Build the workspace first, then pass a local Playwright installation.
// Uses a temporary offline guest and the real HTTP routes, never an existing account.
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { offline } from "../benchmarks/measure.mjs";

const { values: o } = parseArgs({
  options: {
    out: {type:"string"},
    playwright: { type: "string" },
    browser: { type: "string", default: "chromium" },
    executable: { type: "string" },
  },
});
const pw = await import(o.playwright ? pathToFileURL(resolve(o.playwright)).href : "playwright");
const samples = [
  ["双缝实验", "一样亮", "能分辨路径就只剩一路光", "路径标记 · 0.50"],
  ["长方体ABCD-A1B1C1D1，长8宽6高4，过AB、BC、C1D1的中点作截面，求面积。", "4 倍", "还不确定", "等比放大"],
  ["圆盘和圆环从同一斜面静止释放，纯滚动谁先到？", "4 m", "重力沿斜面的分量相同就会并排", "圆盘到达"],
];
await offline("D", async (base) => {
  const browser = await pw[o.browser].launch({ executablePath: o.executable });
  try {
    const page = await browser.newPage({ viewport: { width: 1520, height: 950 } });
    const errors = [];
    const capture = async name=>{
      if(!o.out)return;
      await mkdir(o.out,{recursive:true});
      await page.evaluate(()=>document.fonts.ready);
      await page.screenshot({path:resolve(o.out,name+".png"),animations:"disabled"});
    };
    let sample=0;
    page.on("pageerror", (e) => errors.push(e.message));
    page.setDefaultTimeout(8000);
    const api = async (path, data) => {
      const r = await page.request.fetch(base + "/api/" + path, { method: data ? "POST" : "GET", data });
      assert.equal(r.status(), 200, path);
      return r.json();
    };
    await api("boot");
    const pane = page.locator(".lab-check");
    const click = (label) => pane.getByRole("button", { name: label, exact: true }).click();
    const profile = () => page.locator('[aria-label="个人主页"]:visible').click();
    for (const [query, choice, basis, match] of samples) {
      const chat = await api("chat", { query, labDisplay: "canvas" });
      const start = performance.now();
      await page.goto(base + "/?chat=" + chat.id);
      const open = page.getByText("打开实验", { exact: true }).first();
      await pane.or(open).first().waitFor();
      if (!(await pane.isVisible())) await open.click();
      await click("复核当前实验");
      console.log(o.browser, query, "打开已有对话至点击复核", Math.round(performance.now() - start), "ms");
      await click(choice);
      await click(basis);
      await click("核对判断");
      await click(match);
      await pane.locator("button:enabled").filter({ hasText: "作答时" }).waitFor();
      await page.locator(".experiment-stage iframe").evaluate(frame=>frame.blur());
      await page.mouse.move(0,0);
      await capture("scene-"+(++sample));
      await click("作答时");
      await click("收起复核");
      assert.ok(await page.locator(".experiment-stage iframe").isVisible());
      assert.equal(await page.locator(".lab-notice[role=alert]").count(), 0);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    }
    const events = await api("lab-history");
    assert.deepEqual(
      events.map((e) => e.status),
      ["wrong", "pending", "wrong"],
    );
    assert.equal((await api("adaptive")).items.length, 3);
    await profile();
    const task=page.getByRole("button",{name:"回到实验"}).first();
    await task.waitFor();
    await capture("plan");
    await task.click();
    await pane.waitFor();
    await profile();
    await page.getByRole("button", { name: "个人错题本", exact: true }).click();
    const history = page.locator(".lab-history");
    await history.locator("summary").first().click();
    await capture("history");
    await history.getByRole("button", { name: "作答时" }).click();
    await pane.waitFor();
    assert.deepEqual(errors, []);
    console.log(o.browser, "三组预测、对照、复位、计划、错题回放通过");
  } finally {
    await browser.close();
  }
});
