import assert from "node:assert/strict";
import test from "node:test";
import { compileDesign, diagramStrategy, planDiagram } from "./diagram-planner.mjs";
import { readDesign } from "./diagram-format.mjs";
import { componentLayout } from "./workshop-components.mjs";

const context = { id: "lesson", user: {}, history: [], enabled: [] };
const question = "用对照表区分酸性、中性、碱性三者。";
const comparison = {
  layout: "compare",
  title: "常温溶液的酸碱性",
  opening: "常温下可根据氢离子浓度和 pH 判断。",
  subjects: ["酸性", "中性", "碱性"],
  steps: [
    { label: "pH", cells: ["小于7", "等于7", "大于7"] },
    { label: "石蕊", cells: ["红色", "紫色", "蓝色"] },
  ],
};
function planner(lines, q = question, signal) {
  const options = [],
    repairs = [];
  const make = (config) => {
    options.push(config);
    return async () => ({ text: JSON.stringify(lines.shift()), usage: { calls: options.length } });
  };
  return planDiagram(q, context, signal, null, (event) => repairs.push(event), make).then((plan) => ({
    plan,
    options,
    repairs,
  }));
}

test("显式三项对照不能换成文字步骤或漏一列，修复时保留用户目标", async () => {
  const first = {
    ...comparison,
    subjects: comparison.subjects.slice(0, 2),
    steps: comparison.steps.map((s) => ({ ...s, cells: s.cells.slice(0, 2) })),
  };
  const { plan, options, repairs } = await planner([first, comparison]);
  assert.equal(plan.lab.kind, "sequence");
  assert.deepEqual(plan.lab.input.subjects, comparison.subjects);
  assert.deepEqual(repairs, [{ mode: "compare", expand: false }]);
  assert.equal(options.length, 2);
  assert.equal(options[1].query, question);
  assert.equal(plan.repairUsage.calls, 2);
  assert.ok(compileDesign({ ...comparison, layout: "flow" }, diagramStrategy(question), question).issue);
});

test("无合适图形、用户取消、结构有效都只需一次请求，非法输出至多修复一次", async () => {
  assert.ok((await planner([{}])).plan.skipped);
  assert.equal((await planner([{}])).options.length, 1);
  assert.equal((await planner([comparison])).options.length, 1);
  assert.equal((await planner([["broken"]], question, AbortSignal.abort())).options.length, 1);
  const { plan, options } = await planner([["broken"], { layout: "bad" }, comparison]);
  assert.equal(options.length, 2);
  assert.ok(plan.issue);
  assert.ok(!plan.lab);
  assert.equal(readDesign("参考数据 " + JSON.stringify(comparison)), undefined);
  assert.equal(readDesign("[" + JSON.stringify(comparison) + "]"), undefined);
  assert.deepEqual(readDesign(JSON.stringify({ figure: comparison })), comparison);
});

test("开放问题可以按跟踪对象的需要选择路径，错误拓扑进入同一种图的复核", async () => {
  const spec = {
    layout: "journey",
    title: "包裹投递线路",
    opening: "给同一件包裹分拣再送达目的地。",
    place: "route",
    tracer: "包裹",
    stops: ["网点", "转运中心", "自提柜"].map((label) => ({
      label,
      text: label + "扫描后更新位置。",
      change: "位置变化",
      icon: "parcel",
    })),
  };
  const { plan, options, repairs } = await planner(
    [{ ...spec, stops: spec.stops.slice(0, 1) }, spec],
    "包裹为什么要中转？",
  );
  assert.equal(plan.lab?.kind, "journey", plan.issue);
  assert.equal(options.length, 2);
  assert.deepEqual(repairs, [{ mode: "journey", expand: false }]);
});

test("模型给出完整装配时保留新结构，复核失败不能用猜测的模板替代", async () => {
  const q = "画个手动活塞泵，两只止回阀如何配合？";
  const fields = {
    title: "液体单向转移",
    opening: "吸入和排出时阀的开闭状态互换。",
    driver: "活塞",
    source: "进水池",
    destination: "水桶",
    support: "泵腔",
    link: "吸入阀",
    follower: "排出阀",
  };
  const raw = componentLayout(fields, "transfer", q);
  const strategy = { mode: "workshop", family: "transfer" };
  assert.equal(compileDesign(fields, strategy, q).lab.input.assembly, "transfer");
  const custom = compileDesign(raw, strategy, q);
  assert.ok(custom.lab, custom.issue);
  assert.equal(custom.lab.input.assembly, undefined);
  assert.ok(compileDesign({ ...raw, actors: [] }, strategy, q).issue);
  const { plan, repairs } = await planner(
    [{ layout: "workshop", goal: "展示液体转移的关键约束。" }, raw],
    "手动加压为什么能把水排出去？",
  );
  assert.ok(plan.lab, plan.issue);
  assert.deepEqual(repairs, [{ mode: "workshop", expand: true }]);
});
