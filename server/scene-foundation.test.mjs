import test from "node:test";
import assert from "node:assert/strict";
import { applyFoundation, compileFoundation, planFoundation } from "./scene-foundation.mjs";
import { groundedSolution, solveApart } from "./scene-solution.mjs";
import { stageTool, stageLab, composeStage } from "./stage-tool.mjs";
import { stageCompiler } from "../labs/stage-model.mjs";
import { maasTurn } from "./model.mjs";
import { runTurn } from "./turn.mjs";

const graph = () => ({
  title: "两条约束的公共解",
  unit: "m",
  controls: [{ key: "p", min: 1, max: 5, value: 2, step: 0.25, label: "总量" }],
  system: { unknowns: ["u", "v"], equations: ["u+v=p", "u-v=1"] },
  points: [
    { id: "O", x: 0, y: 0 },
    { id: "H", x: "u", y: "v" },
  ],
  readings: [
    { key: "u", label: "横坐标", unit: "m" },
    { key: "v", label: "纵坐标", unit: "m" },
  ],
  objects: [{ type: "line", from: "O", to: "H" }],
  checks: [{ label: "总量不变", left: "H_x+H_y", op: "eq", right: "p" }],
});
const question = "用两条等式的公共解作图，改变总量看坐标如何变动。";
test("求解边界后再组装物件，控件和约束不可由新增层覆盖", () => {
  const source = graph(),
    base = compileFoundation(source, question);
  assert.ok(base.drawable, base.issue);
  assert.deepEqual(
    base.frames.map((f) => f.readings.u),
    [1.5, 1, 3],
  );
  const out = applyFoundation(
    {
      reuseModel: true,
      controls: [],
      checks: [],
      system: {},
      points: [
        { id: "H", x: 20, y: 20 },
        { id: "Z", x: "u", y: 0 },
      ],
      readings: [{ key: "u", expr: "0" }],
    },
    base,
  );
  assert.deepEqual(out.system, source.system);
  assert.deepEqual(out.checks, source.checks);
  assert.deepEqual(out.controls, source.controls);
  const { input } = stageLab(out);
  assert.equal(stageCompiler(input).frame({ p: 4 }).points.Z.x, 2.5);
  assert.equal(source.points.length, 2);
  assert.deepEqual(applyFoundation({ title: "fresh" }, base), { title: "fresh" });
});
test("只有探针图能够回放时必须补全物件，约束不成立的图不能回退发布", () => {
  const g = graph();
  g.objects[0].to = "missing";
  const partial = compileFoundation(g);
  assert.equal(partial.drawable, false);
  assert.equal(partial.model.objects, undefined);
  assert.ok(composeStage(applyFoundation({ reuseModel: true }, partial)).error);
  assert.ok(composeStage(applyFoundation({ reuseModel: true, objects: graph().objects }, partial)).html);
  const bad = graph();
  bad.checks[0].right = "2";
  const fail = compileFoundation(bad);
  assert.ok(fail.rejected);
  assert.equal(fail.model, undefined);
  assert.equal(compileFoundation({}), undefined);
});
test("前置求解与回退不接收私有历史，截断或取消时不可复用残片，保留调用量", async () => {
  const events = [];
  const usage = { prompt_tokens: 87, completion_tokens: 46 };
  for (const finish of ["stop", "length"]) {
    const run = await planFoundation({
      question,
      signal: new AbortController().signal,
      repair: { issue: "锚点缺失", draft: graph() },
      emit: (e) => events.push(e),
      makeTurn: (opts) => {
        assert.deepEqual(opts.history, []);
        assert.deepEqual(opts.memory, []);
        assert.deepEqual(opts.tools, []);
        assert.equal(JSON.parse(opts.query).question, question);
        return async () => ({ text: JSON.stringify(graph()), finish, usage });
      },
    });
    assert.deepEqual(run.usage, usage);
    assert.equal(!!run.model?.drawable, finish === "stop");
  }
  assert.deepEqual(
    events.map((e) => [e.stage, e.finish]),
    [
      ["scene_repair", "compiled"],
      ["scene_repair", "length"],
    ],
  );
  assert.ok(!JSON.stringify(events).includes("锚点"));
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(
    () =>
      planFoundation({
        signal: controller.signal,
        question,
        emit: () => {},
        makeTurn: () => {
          throw Error("cancel");
        },
      }),
    { name: "AbortError" },
  );
});
test("构图工具保留展开后的原始参数，独立请求不污染工具模式", async () => {
  const base = compileFoundation(graph());
  const ctx = {
    query: question,
    history: [],
    memory: [],
    tools: [stageTool],
    sceneFocus: { construct: true, interactive: true, method: "compose_scene" },
  };
  const next = maasTurn(ctx, async (_, init) => {
    const f = JSON.parse(init.body).tools[0].function;
    assert.equal(f.parameters.properties.reuseModel.type, "boolean");
    return Response.json({
      choices: [
        {
          finish_reason: "tool_calls",
          message: {
            tool_calls: [
              {
                type: "function",
                id: "attach",
                function: { name: f.name, arguments: JSON.stringify({ reuseModel: true }) },
              },
            ],
          },
        },
      ],
    });
  });
  const call = (
    await next([], { planCanvas: true, foundation: base, expandModel: (args) => applyFoundation(args, base) })
  ).calls[0];
  assert.deepEqual(call.arguments.system, graph().system);
  assert.ok(composeStage(call.arguments).html);
  assert.ok(!Object.hasOwn(stageTool.inputSchema.properties, "reuseModel"));
});
test("两次拒绝后读独立求解，等待有上限，正常终稿只消费一次并绑定真实仪表", async () => {
  const answer =
    "根据两个方程，先把同一未知数消去，再将它代回另一个方程。两坐标的和等于给定的总量，横坐标始终比纵坐标大一米，因而二者随总量同步增加。";
  const failed = { server: "visual", tool: "compose_scene", error: true };
  const signal = new AbortController().signal;
  let release;
  const work = solveApart({
    signal,
    question,
    emit: () => {},
    makeTurn: () => () => new Promise((resolve) => (release = resolve)),
  });
  assert.equal(await work.forRebuild([failed, failed], 5), undefined);
  const waiting = work.forRebuild([failed, failed], 500);
  release({ finish: "stop", text: answer });
  assert.equal(await waiting, answer);
  const opts = { final: true, opening: "已有读数" };
  const obs = [{ ...failed, error: false, has_view: true, verified: composeStage(graph()).verified }];
  const derived = await work.forAnswer(obs, opts);
  assert.ok(groundedSolution(derived, obs, opts).includes("总量"));
  assert.equal(await work.forAnswer(obs, opts), undefined);
  obs[0].verified.evidence.unresolved = "冲突";
  assert.equal(groundedSolution(derived, obs, opts), undefined);
  work.close();
});
test("重复草稿不再执行，但允许全新建模。仍有上限，拒绝后不发布假图", async () => {
  const budgets = [];
  let asks = 0,
    executed = 0;
  const run = await runTurn({
    signal: new AbortController().signal,
    requestCanvas: true,
    independentRebuild: true,
    describe: (c) => c.name,
    next: async (obs, options) => {
      if (options.final) return { calls: [], text: "结论", finish: "stop" };
      asks++;
      return {
        calls: [
          { id: "x" + asks, server: "visual", name: "compose_scene", arguments: { v: asks > 2 ? 2 : 1 } },
        ],
      };
    },
    execute: async (_call, _progress, { invalidStages }) => {
      budgets.push(invalidStages);
      executed++;
      return { summary: "未通过约束", error: true, repairCanvas: true };
    },
  });
  assert.equal(asks, 3);
  assert.equal(executed, 2);
  assert.deepEqual(budgets, [0, 2]);
  assert.equal(run.results.length, 0);
});

test("模型未完成验证的构造不能进入干净的下一次推导", async () => {
  const ctx = {
    query: question,
    history: [],
    memory: [],
    tools: [stageTool],
    sceneFocus: { construct: true, interactive: true, method: "compose_scene" },
  };
  let payload;
  const next = maasTurn(ctx, async (_, init) => {
    const { messages, tools } = JSON.parse(init.body);
    payload = JSON.stringify(messages);
    return Response.json({
      choices: [
        {
          finish_reason: "tool_calls",
          message: {
            tool_calls: [
              {
                type: "function",
                id: "fresh",
                function: { name: tools[0].function.name, arguments: JSON.stringify(graph()) },
              },
            ],
          },
        },
      ],
    });
  });
  await next([], {
    planCanvas: true,
    foundation: { issue: "误差大于上界", rejected: true, draft: { title: "不可沿用错误坐标系" } },
  });
  assert.match(payload, /误差大于上界/);
  assert.doesNotMatch(payload, /不可沿用错误坐标系/);
});

test("明确的步进演示请求能跨领域触发开放构造，文本解释不触发", async () => {
  const { quantitativeView } = await import("./scene-affinity.mjs");
  for (const q of [
    "请用一张可逐帧操控的图表示从0到18的变化。",
    "给一幅可以逐步操作的图，展示四个节点的队列长度从0到20的变化。",
    "把第1期到第12期的仓储量做成交互图，可以单步回放。",
  ])
    assert.ok(quantitativeView(q), q);
  assert.ok(!quantitativeView("请逐步说明每期存货从1增加到12的原因。"));
});

test("长表达式重复片段复用中间量，多参数极值按原顺序成对归约", async () => {
  const { expandExpressions } = await import("./stage-subexpressions.mjs");
  const expr = Array(18).fill("hypot(p+1,2)").join("+");
  const data = {
    values: [
      { key: "v", expr },
      { key: "calcPart1", expr: "1" },
    ],
    readings: [{ key: "a", expr: "max(1,min(p,2,3),7,8)" }],
  };
  expandExpressions(data);
  assert.equal(data.readings[0].expr, "max(max(max(1,min(min(p,2),3)),7),8)");
  assert.equal(data.values.length, 3);
  assert.equal(data.values[2].key, "calcPart2");
  assert.equal(data.values[2].expr, "hypot(p+1,2)");
  assert.ok(data.values[0].expr.length < expr.length);
});

test("建模和独立读题并发，首轮不读取预测公式；工具直接返回可核验的图", async () => {
  let requests=0, reads=0;
  const proposal={...graph(),queries:[{read:"u",op:"at",value:5}]};
  const draft=compileFoundation(proposal,question);
  assert.ok(draft.drawable);
  assert.deepEqual(draft.model.queries,proposal.queries);
  const next=maasTurn({
    query:question,history:[],memory:[],tools:[stageTool],
    sceneFocus:{
      construct:true,interactive:true,method:"compose_scene",
      get independentPlan(){ reads++;return {plan:{spec:{geometry:"仅供复查"}}}; },
    },
  },async(_,init)=>{
    requests++;
    const {tools,messages}=JSON.parse(init.body);
    assert.equal(tools.length,1);
    assert.ok(!JSON.stringify(messages).includes("仅供复查"));
    assert.match(messages[0].content,/原始方程/);
    return Response.json({choices:[{finish_reason:"tool_calls",message:{tool_calls:[{
      id:"initial",type:"function",function:{name:tools[0].function.name,arguments:JSON.stringify(proposal)}
    }]}}]});
  });
  const first=await next([],{planCanvas:true,note:"生成可交互画布",solveFirst:true});
  assert.equal(requests,1);
  assert.equal(reads,0);
  assert.equal(first.calls[0].name,"compose_scene");
  assert.equal(composeStage(first.calls[0].arguments).verified.values.u.value,1.5);
});

test("非法数理输入留作修复诊断，不能当可复用的场景", () => {
  const bad=compileFoundation({title:"invalid",system:{transition:{matrix:[[]]}}});
  assert.equal(bad?.rejected,true);
  assert.ok(!bad?.model&&!bad?.drawable);
});

test("仅复杂的结构化修复使用较长输出预算", async () => {
  const limits=[];
  for (const constructionDraft of [false,true]) {
    const turn=maasTurn({query:question,history:[],memory:[],tools:[],standaloneText:true,lesson:true,
      lessonGuide:"结构化记录",constructionDraft}, async (_,init)=>{
        limits.push(JSON.parse(init.body).max_tokens);
        return Response.json({choices:[{finish_reason:"stop",message:{content:"{}"}}]});
      });
    await turn([]);
  }
  assert.deepEqual(limits,[2048,4096]);
});
