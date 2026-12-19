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
    out: { type: "string" },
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
    const capture = async (name) => {
      if (!o.out) return;
      await mkdir(o.out, { recursive: true });
      await page.evaluate(() => document.fonts.ready);
      await page.screenshot({ path: resolve(o.out, name + ".png"), animations: "disabled" });
    };
    let sample = 0;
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
      await page.locator(".experiment-stage iframe").evaluate((frame) => frame.blur());
      await page.mouse.move(0, 0);
      await capture("scene-" + ++sample);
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
    await page.locator(".profile-nav").getByRole("button", { name: "学习计划", exact: true }).click();
    await page.getByRole("region", { name: "学习计划和进展" }).waitFor();
    const task = page.getByRole("button", { name: "回到实验" }).first();
    await task.waitFor();
    await capture("plan");
    await page.locator("summary").filter({ hasText: "成长报告" }).click();
    const chart = page.getByRole("group", { name: "最近十四天作答情况" }).getByRole("button");
    assert.equal(await chart.count(), 14);
    await chart.first().click();
    assert.equal(await chart.first().getAttribute("aria-pressed"), "true");
    await page.locator("summary").filter({ hasText: "两周安排" }).click();
    await page.getByRole("button", { name: "接下来 7 天" }).click();
    assert.equal(await page.locator(".path-calendar .path-day").count(), 7);
    await capture("outlook");
    await task.click();
    await pane.waitFor();
    await profile();
    await page.getByRole("button", { name: "个人错题本", exact: true }).click();
    const history = page.locator(".lab-history");
    await history.locator("summary").first().click();
    await capture("history");
    await history.getByRole("button", { name: "作答时" }).click();
    await pane.waitFor();
    const car = await api("chat", {
      query: "公交车向右加速时车里挂着的单摆向哪边偏？",
      labDisplay: "canvas",
    });
    await page.goto(base + "/?chat=" + car.id);
    const open = page.getByText("打开实验", { exact: true }).first();
    await pane.or(open).first().waitFor();
    if (!(await pane.isVisible())) await open.click();
    const frame = page.frameLocator(".experiment-stage iframe");
    await frame.getByRole("button", { name: "加速度反向", exact: true }).click();
    await pane
      .locator(".lab-observation")
      .filter({ hasText: /偏角.*→/ })
      .waitFor();
    await capture("cart");
    await click("复核当前实验");
    await click("变小");
    await pane.getByRole("button", { name: /平衡时 tan/ }).click();
    await click("核对判断");
    await pane.getByText("再试一个条件").waitFor();
    const [current] = await api("lab-history");
    assert.equal(current.status, "correct");
    assert.ok(current.reading.measurements.tilt > 0);
    await click(current.comparisons[0].label);
    await capture("contrast");
    const series = await api("chat", { query: "画等差数列，首项7公差-2，求前8项和", labDisplay: "canvas" });
    await page.goto(base + "/?chat=" + series.id);
    await pane.or(open).first().waitFor();
    if (!(await pane.isVisible())) await open.click();
    // The iframe publishes the chosen term asynchronously. Check the actual
    // update before opening assessment, without relying on a fixed delay.
    await page.locator(".experiment-stage iframe").evaluate((element) => {
      const source = element.contentWindow;
      window.addEventListener("message", function updated(e) {
        if (e.source !== source || e.data?.type !== "learning:config" || e.data.values?.periodIndex !== 1) return;
        window.removeEventListener("message", updated);
        window.firstTermApplied = true;
      });
    });
    await frame.getByRole("button", { name: "只看首项" }).click();
    await page.waitForFunction(() => window.firstTermApplied === true);
    await click("复核当前实验");
    await pane.getByText(/项数从 1 调到/).waitFor();
    await capture("sequence");
    const route = await api("chat", {
      query: "速度从−3 m/s 在6 s内均匀变为3 m/s，求路程和位移。",
      labDisplay: "canvas",
    });
    await page.goto(base + "/?chat=" + route.id);
    await pane.or(open).first().waitFor();
    if (!(await pane.isVisible())) await open.click();
    await frame.getByRole("button", { name: "速度为零" }).click();
    await pane.locator(".lab-observation").waitFor();
    await capture("route");
    await api("memory", { text: "我喜欢先用具体例子，再讲物理公式", pinned: true });
    await page.reload();
    await profile();
    await page.locator(".profile-nav").getByRole("button", { name: "学习记忆", exact: true }).click();
    await page.getByRole("button", { name: "试问一句" }).click();
    await page.locator(".mem-form textarea").fill("双缝干涉的条纹间距和波长有什么关系？");
    await page.getByRole("button", { name: "查看会用到的记忆" }).click();
    await page.getByRole("button", { name: "临时排除" }).first().click();
    await page.locator(".mem-compare").waitFor();
    await capture("preview");
    await page.locator(".mem-compare").click();
    await page.locator(".mem-compare").waitFor({ state: "hidden" });
    await page.getByRole("button", { name: "临时排除" }).first().waitFor();
    assert.deepEqual(errors, []);
    console.log(o.browser, "实验预测、对照、复位、成长报告、两周计划、错题回放、操作反馈、记忆预览通过");
  } finally {
    await browser.close();
  }
});
