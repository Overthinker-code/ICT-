import test from "node:test";
import assert from "node:assert/strict";
import {
  alignDecoderText,
  decoderEvidence,
  directedTransformer,
  transformerLesson,
} from "./architecture.mjs";
import { buildConceptArtifact, conceptLesson, readConceptScene } from "./concept-artifact.mjs";
import { decoderRows, figureSnapshot } from "../labs/architecture.mjs";
import { explainFigure, inspectAttention } from "./guided-answer.mjs";

const source = ["鸟儿", "常常", "飞过", "湖泊"];
const target = ["Birds", "often", "cross", "lakes"];
const opening = "我们沿着编码器与解码器观察翻译过程。";
const plan = {
  source, target, opening,
  steps: [
    { key: "cross", text: "从解码器提供查询，键与值由源句的编码器提供。" },
    { key: "masked", text: "生成 often 时只允许看 Birds 和 often，未来位置被遮住。" },
    { key: "encode", text: "编码器的每个位置都能看整句。" },
  ],
};
const lab = transformerLesson("请讲解 Transformer 的交叉注意力和因果掩码。");

test("教学设计先选例句，再按实际行补上因果掩码和下一词，保留其他讲解", () => {
  for (const tokens of [target, ["Many", "children", "like", "music"], ["We", "go", "go", "home"]]) {
    const design = directedTransformer(lab, { ...plan, target: tokens });
    const { answer, steps } = conceptLesson(design, "lesson");
    const masked = steps.find((s) => s.actions[0].key === "masked");
    assert.ok(masked.text.includes("「⟨s⟩、" + tokens[0] + "」"));
    assert.ok(masked.text.includes("待预测词是「" + tokens[1] + "」"));
    assert.ok(masked.text.includes("1/2"));
    assert.ok(!answer.includes(plan.steps[1].text));
    assert.ok(answer.includes(plan.steps[0].text));
    assert.ok(answer.includes(plan.steps[2].text));
    assert.deepEqual(readConceptScene(buildConceptArtifact(design).html).input.target, tokens);
  }
  for (const bad of ["⟨s⟩", "[BOS]", "起始符"]) {
    assert.equal(directedTransformer(lab, { ...plan, target: [bad, ...target.slice(1)] }), null);
  }
});

test("逐行核对右移输入和输出，切换头、倍率、遮罩与交叉注意力均沿用实际词序", () => {
  const design = directedTransformer(lab, plan);
  const rows = decoderEvidence(design.input);
  const { answer, steps } = conceptLesson(design, "lesson");
  const keys = ["⟨s⟩", ...target.slice(0, -1)];
  for (let i = 0; i < target.length; i++) {
    const prefix = keys.slice(0, i + 1);
    const next = target[i];
    assert.deepEqual(rows[i], { position: i + 1, prefix, next });
    const generation = figureSnapshot(design, { ...lab.defaults, panel: 2, token: i });
    assert.deepEqual(generation.prefix, prefix);
    assert.equal(generation.next, next);
    for (const mode of [1, 2]) for (const head of [0, 1]) for (const mask of [0, 1])
      for (const scale of [0, 1, 4]) {
        const values = { ...lab.defaults, mode, head, mask, scale, row: i, token: (i + 2) % 4 };
        const { figure: f, explanation } = inspectAttention(design, values, steps, answer);
        assert.deepEqual(f.prefix, prefix);
        assert.equal(f.next, next);
        assert.equal(f.queryToken, prefix.at(-1));
        const visible = mode === 2 ? source : mask ? prefix : keys;
        assert.deepEqual(f.visibleKeys, visible);
        assert.deepEqual(f.scores.map(Number.isFinite), keys.map((_, j) => j < visible.length));
        assert.ok(explanation.includes("「" + prefix.join("、") + "」"));
        assert.ok(explanation.includes("「" + next + "」"));
        if (scale === 0) assert.deepEqual(f.weights,
          keys.map((_, j) => j < visible.length ? Number((1 / visible.length).toFixed(6)) : 0));
      }
  }
});

test("不把翻译的起始符或交叉注意力套到纯编码器、纯解码器", () => {
  const encoder = transformerLesson("介绍 BERT 架构");
  const decoder = transformerLesson("GPT 怎样生成下一个词？");
  assert.deepEqual(decoderRows(encoder.input), []);
  assert.equal(decoderEvidence(encoder.input), undefined);
  const steps = decoderRows(decoder.input);
  assert.deepEqual(steps.map((s) => s.next), ["想", "去", "北京", "。"]);
  for (const [i, row] of steps.entries()) assert.deepEqual(row.prefix, ["我", "想", "去", "北京"].slice(0, i + 1));
});

test("前缀按位置区分同名词，合法的先前出现和否定说明须保留", () => {
  const rows = decoderEvidence({ ...lab.input, target: ["We", "go", "go", "home"] });
  const correct = "第 3 行预测 go 时只能看到 ⟨s⟩、We 和 go，不能读取后面的 go。";
  assert.equal(alignDecoderText(correct, rows), correct);
  const incorrect = "第 3 行预测 go 时只看 We、go、go。";
  assert.notEqual(alignDecoderText(incorrect, rows), incorrect);
  assert.ok(alignDecoderText(incorrect, rows).includes("「⟨s⟩、We、go」"));
});

test("对照实验、否定陈述及下一步接回词元都保留原意", () => {
  const rows = decoderEvidence({ variant: "classic", source, target });
  for (const text of [
    "预测 often 时不能看到 often 本身。",
    "预测 often 时能看到 Birds，看不到 often。",
    "生成 often 之后，下一行只能看 ⟨s⟩、Birds 和 often。",
    "关闭掩码时，预测 often 就能看到输入中的 often，造成信息泄露。",
  ]) assert.equal(alignDecoderText(text, rows), text);
  for (const bad of [null, {}, { target: "word", source }, { target: [0,1,2,3], source }])
    assert.equal(decoderEvidence({ variant: "classic", ...bad }), undefined);
});

test("讲解续写在分片流中核对可见词，第一段和补充段共享证据，保留正文绑定", async () => {
  const design = directedTransformer(lab, plan);
  const { answer, steps } = conceptLesson(design, "lesson");
  for (const first of [true, false]) {
    let material;
    const events = [];
    const text = (first ? "@1 " : "") + "预测 cross 时只能看 Birds、often 和 cross。交叉注意力仍能查整句原文。";
    const result = await explainFigure({
      ...(first ? { lab: design, steps } : { solved: {
        title: lab.title, explanation: answer, heading: "再看一步",
        variant: "classic", example: { source, target },
      } }),
      context: { id: "local", q: "注意力能看见哪些词？", history: [], user: {}, memory: [] },
      emit: (event) => events.push(event),
      signal: new AbortController().signal,
      makeTurn: (options) => async () => {
        material = JSON.parse(options.instructions).material;
        for (const part of text) options.emit({ type: "text", text: part });
        return { text, finish: "stop" };
      },
    });
    assert.ok((material.controls ?? material.constraints).includes('[3,["⟨s⟩","Birds","often"],"cross"]'));
    assert.match(result.text, /「⟨s⟩、Birds、often」/);
    assert.ok(result.text.includes("交叉注意力仍能查整句原文。"));
    assert.ok(events.filter((e) => e.type === "text").map((e) => e.text).join("").endsWith(result.text));
    assert.doesNotMatch(result.text, /只能看 Birds、often 和 cross/);
    if (first) assert.deepEqual(result.order, [0]);
  }
});

test("提问指定的唯一查询行同步成为矩阵、逐词演示和本轮讲解的起点", () => {
  for (const [phrase, i] of [["预测首词", 0], ["第二行", 1], ["第 ３ 行", 2], ["最后一行", 3], ["第一行与第四行", 1]]) {
    const original = transformerLesson("请用 Transformer 交叉注意力和掩码解释" + phrase);
    const lesson = directedTransformer(original, plan);
    const clause = lesson.steps.find(([key]) => key === "masked")[2];
    assert.equal(lesson.defaults.token, i);
    assert.equal(lesson.defaults.row, i);
    assert.ok(clause.includes("第 " + (i + 1) + " 行"));
    assert.ok(clause.includes("待预测词是「" + target[i] + "」"));
    assert.ok(clause.includes(i ? "1/" + (i + 1) : "100%"));
  }
});

test("掩码后的列取自右移的矩阵输入，不把最后一个译词填进矩阵",()=>{
 const rows=decoderEvidence({variant:"classic",source:["你","常","踢","球"],target:["You","often","play","football"]});
 const line='第 2 行预测 “often” 时，图里未来的 “play”“football” 被遮住。';
 assert.equal(alignDecoderText(line,rows),'第 2 行预测 “often” 时，图里未来的 “often”、“play”被遮住。');
 assert.equal(alignDecoderText("关闭掩码时，"+line,rows),"关闭掩码时，"+line);
 const original='预测 “often” 时，未来的 “play” 被遮住。';
 assert.equal(alignDecoderText(original,rows),original);
});

test("翻译教学动画共用注意力读数，并保留显式翻译指令",async()=>{
  const {conceptLab}=await import("./concept-lab.mjs");
  const {translationRequest}=await import("./subject-tools.mjs");
  const scene=conceptLab("Transformer 训练时能看到整句译文，解码器为什么不能偷看下一个词？演示因果掩码和交叉注意力的区别。");
  assert.equal(scene.defaults.panel,3);
  const state={...scene.defaults,module:scene.input.modules.indexOf("masked"),mode:1};
  assert.deepEqual(figureSnapshot(scene,state).visibleKeys,["⟨s⟩","I"]);
  assert.equal(figureSnapshot(scene,{...state,mask:0}).visibleKeys[2],"like");
  assert.equal(translationRequest("请翻译这段 Transformer 因果掩码的讲解"),true);
  assert.equal(transformerLesson("用动画讲解 GPT 的架构").input.variant,"decoder");
});

test("缩维前馈层执行非线性、残差及归一化",async()=>{
  const {feedForward}=await import("../labs/transformer-tour.mjs");
  const {hidden,ff,out}=feedForward([1,0,0,0]);
  assert.deepEqual(hidden,[1,0,.5,0,1,0,0,.5]);
  assert.deepEqual(ff,[.75,-1,.5,.75]);
  assert.ok(Math.abs(out.reduce((a,b)=>a+b))<1e-8);
  assert.ok(Math.abs(out.reduce((a,b)=>a+b*b,0)/4-1)<.0001);
  assert.deepEqual(feedForward([0,0,0,0]).out,[0,0,0,0]);
});

test("智能体编排矩阵焦点，追问按实际头、倍率与列重新计算",()=>{
  const lens={stage:"masked",head:2,column:3,scale:0};
  const scene=directedTransformer(lab,{...plan,lens});
  const snapshot=figureSnapshot(scene,scene.defaults);
  assert.equal(scene.defaults.panel,3);
  assert.equal(snapshot.head,2);
  assert.equal(snapshot.selectedColumn,3);
  assert.deepEqual(snapshot.weights,[.5,.5,0,0]);
  assert.deepEqual(figureSnapshot(scene,{...scene.defaults,mask:0}).weights,[.25,.25,.25,.25]);
  assert.deepEqual(directedTransformer(lab,{...plan,lens:{...lens,column:10}}).defaults,lab.defaults);
});
