import test from "node:test";
import assert from "node:assert/strict";
import { subjectMenu } from "./subject-menu.mjs";
import { plotInteraction, plotGuidance, checkPlotInstructions } from "./plot-interaction.mjs";
const types = [
  "constructed_plot",
  "frequencies",
  "temperatures",
  "lever",
  "charge",
  "triangle",
  "phase",
  "geodesic",
  "loop",
];
const tool = {
  server: "math",
  name: "math_build",
  description: types
    .map(
      (name, i) =>
        name +
        " " +
        ["图像", "频率", "温度", "杠杆", "电荷", "三角形", "相位", "测地线", "回路"][i] +
        "：" +
        "说明".repeat(35) +
        "专属参数" +
        i,
    )
    .join("\n"),
  inputSchema: { type: "object", properties: { type: { enum: types }, inputs: { type: "object" } } },
};
const revise = {
  ...tool,
  name: "math_revise",
  inputSchema: { type: "object", properties: { scene: {}, changes: {} } },
};
const external = { ...tool, name: "edit_revise", server: "document" };
const menu = [tool, revise, external];
test("只对有来源的实验暴露修订接口，不改动第三方工具", () => {
  assert.deepEqual(
    subjectMenu(menu).map((t) => t.name),
    ["math_build", "edit_revise"],
  );
  assert.equal(subjectMenu(menu, { scenes: [{ server: "physics" }] }).at(-1), external);
  const prior = subjectMenu(menu, { scenes: [{ server: "math", type: "phase" }] });
  assert.deepEqual(
    prior.map((t) => t.name),
    menu.map((t) => t.name),
  );
  assert.match(prior[0].description, /专属参数6/);
  assert.ok(prior[1].inputSchema.properties.sceneRef && !prior[1].inputSchema.properties.scene);
  assert.ok(revise.inputSchema.properties.scene);
  assert.deepEqual(subjectMenu(menu, { focusPhysics: true }), [external]);
});
test("按题意收起无关工具手册，不减少类型或放宽参数；附图完整保留", () => {
  const [brief] = subjectMenu(menu, { query: "看一下测地线怎样转弯" });
  assert.equal(brief.inputSchema, tool.inputSchema);
  for (const t of types) assert.ok(brief.description.includes(t));
  assert.match(brief.description, /专属参数7/);
  assert.doesNotMatch(brief.description, /专属参数4/);
  assert.ok(subjectMenu(menu, { source: true })[0].description.endsWith(tool.description));
  const unknown = { ...tool, description: "不同的服务描述" };
  assert.ok(subjectMenu([unknown])[0].description.endsWith(unknown.description));
});
test("仅以已呈现的控件、绑定轴和读数表达式为操作依据", () => {
  const scene = {
    type: "constructed_plot",
    inputs: {
      controls: { u: {} },
      points: [{ label: "P", x: "u", dragX: "u", y: 5, dragY: "u" }],
      readings: [
        { label: "基线", expression: "2" },
        { label: "位置", expression: "sin(u)" },
      ],
    },
  };
  const drag = plotInteraction(scene, ["u"]);
  assert.deepEqual(drag, { mode: "drag", grips: [{ label: "P", x: "u" }], fixed: ["基线"] });
  assert.match(plotGuidance(drag), /保持不变/);
  scene.inputs.points[0].x = "2*u";
  assert.equal(plotInteraction(scene, ["u"]).mode, "controls");
  assert.equal(plotInteraction(scene, []).mode, "read");
  assert.equal(plotInteraction({ type: "calculus" }, []), undefined);
});
test("定值图讲稿保留读数、其它例子与公式，移除虚构的拖动操作", () => {
  const fixed = { mode: "read" };
  const text = "**一句话操作**：在画布上把三个点沿数轴拖动，观察它们的位置。$0.80>0.75$。";
  const out = checkPlotInstructions(text, fixed);
  assert.doesNotMatch(out, /拖动/);
  assert.match(out, /位置。\$0.80>0.75\$/);
  assert.equal(checkPlotInstructions(text, { mode: "drag" }), text);
  for (const x of ["没有滑块，不能拖动。", "在纸上请拖动卡片。", "滑块沿水平面做匀速运动。", "A、B 都在动。"])
    assert.equal(checkPlotInstructions(x, fixed), x);
});
