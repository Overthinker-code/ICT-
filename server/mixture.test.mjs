import test from "node:test";
import assert from "node:assert/strict";
import { discreteModel } from "../labs/discrete-model.mjs";
import { checkDiscreteFrame, auditDiscrete } from "./discrete-audit.mjs";
import { discretePrompt, discreteSchema } from "./discrete-schema.mjs";
import { checkMixtureFrame } from "./mixture-audit.mjs";
import { readConceptScene, refreshConceptView } from "./concept-artifact.mjs";
import { composeStage } from "./stage-tool.mjs";
import { reviseStage } from "./stage-revision.mjs";
import { deriveObservation } from "./scene-observation.mjs";

const dilution = {
  kind: "mixture", volume: 100, percent: 20, unit: "L",
  events: [{ out: 10, add: 10, repeat: 3 }],
};
const changing = {
  kind: "mixture", volume: 480, percent: 26, unit: "g", capacity: 700,
  events: [{ out: 120, add: 40, percent: 8 }, { out: 60, add: 180, percent: 32 }, { out: 240, add: 0 }],
};
const source = patch => ({ ...dilution, ...patch });
const close = (x, expected) => assert.ok(Math.abs(x - expected) <= Math.abs(expected) * 2e-12, x + " ≠ " + expected);
function render(s) {
  const result = composeStage({ title: "均匀抽补", discrete: s });
  assert.ok(result.html, result.summary);
  return { lab: readConceptScene(result.html), result };
}

test("只接收原始液量和操作，默认第零步仍提供首末与所有中间读数", () => {
  const schema = discreteSchema("mixture");
  assert.deepEqual(schema.required, ["kind", "volume", "percent", "unit", "events"]);
  assert.equal(schema.properties.events.items.additionalProperties, false);
  assert.match(discretePrompt("mixture"), /质量分数/);
  const { lab, result } = render(dilution);
  assert.deepEqual(Object.keys(lab.input).sort(), ["controls", "landmarks", "source"]);
  assert.deepEqual(lab.input.source, dilution);
  assert.deepEqual(lab.defaults, { cursor: 0 });
  const { evidence } = result.verified;
  assert.equal(evidence.basis, "体积分数");
  assert.equal(evidence.initial.cursor, 0);
  assert.equal(evidence.final.cursor, 3);
  assert.equal(evidence.rows.length, 4);
  assert.deepEqual(evidence.rows.map(r => r.at(-1)), [20, 18, 16.2, 14.58]);
  close(evidence.final.read.percent, 14.58);
  close(evidence.single.percent, 14);
  close(evidence.single.points, .58);
  assert.match(result.lessonTargets.at(-1).detail.guidance, /14\.58%/);
  assert.equal(result.verification.samples, 4);
  assert.deepEqual(readConceptScene(refreshConceptView(result.html)), lab);
  const model = discreteModel(dilution);
  for (let cursor = 0; cursor <= 3; cursor++) {
    const p = { cursor }, f = model.frame(p);
    close(f.read.solute, 20 * .9 ** cursor);
    close(f.read.volume, 100);
    const replay = deriveObservation(lab, p);
    for (const [k, value] of Object.entries(f.read)) close(replay[k], value);
    assert.ok(checkDiscreteFrame(lab.input, p, f.read).checked);
  }
});

test("先均匀抽取再补入含溶质的液体，变容、只抽不补和合并操作各守恒", () => {
  const { lab, result } = render(changing), m = discreteModel(lab.input.source);
  assert.equal(m.basis, "质量分数");
  assert.equal(lab.quantities.solute.label, "溶质质量");
  const expected = [
    [480, 124.8, 26, 0, 0], [400, 96.8, 24.2, 31.2, 3.2],
    [520, 139.88, 26.9, 14.52, 57.6], [280, 75.32, 26.9, 64.56, 0],
  ];
  for (const [cursor, row] of expected.entries()) {
    const { read } = m.frame({ cursor });
    row.forEach((x, j) => close(Object.values(read)[j], x));
  }
  const once = result.verified.evidence.single;
  close(once.out, 420);
  close(once.add, 220);
  close(once.solute, 76.4);
  close(once.percent, 76.4 / 280 * 100);
  close(once.points, 26.9 - once.percent);
  const s = source({ events: [{ out: 0, add: 20, percent: 50 }, { out: 0, add: 30 }] });
  const addOnly = discreteModel(s).frames.at(-1);
  close(addOnly.read.solute, 30);
  close(addOnly.read.percent, 20);
  close(addOnly.single.points, 0);
});

test("整杯置换可暂时为空，累计抽取已超过初始量时不给一次对照", () => {
  const s = source({ events: [{ out: 100, add: 2, percent: 100 }, { out: 1, add: 1 }] });
  const { result } = render(s), { frames } = discreteModel(s);
  assert.equal(frames[1].retained, 0);
  assert.equal(frames[1].remaining, 0);
  close(frames[1].read.percent, 100);
  close(frames[2].read.percent, 50);
  assert.equal(frames[2].single, undefined);
  assert.match(result.verified.evidence.single.unavailable, /超过/);
  const once = source({ events: [{ out: 100, add: 12 }] });
  const f = discreteModel(once).frames.at(-1);
  close(f.read.percent, 0);
  assert.equal(f.single, undefined);
});

test("有限小数容量边界按原始十进制复核，不靠容差透支或溢出", () => {
  const s = source({ volume: .1, capacity: .3, unit: "千克", events: [
    { out: 0, add: .2 }, { out: .1, add: 0 }, { out: .2, add: .3, percent: 12.5 },
  ] });
  const { result } = render(s);
  assert.equal(result.verified.evidence.final.read.volume, .3);
  assert.equal(result.verified.evidence.final.read.percent, 12.5);
  const over = structuredClone(s);
  over.events[0].add = .20000000000000004;
  assert.throws(() => discreteModel(over), /超出容量/);
  const empty = structuredClone(s);
  empty.events[2].out = .20000000000000004;
  assert.throws(() => discreteModel(empty), /抽出量超过/);
});

test("逐轮复核还涵盖长序列，不能把极稀溶液伪报为零", () => {
  const s = source({ events: [{ out: 10, add: 10, repeat: 1000 }] });
  const { lab, result } = render(s);
  const e = result.verified.evidence;
  assert.equal(result.verification.samples, 1001);
  assert.ok(e.sampled && e.rows.length < 10);
  assert.equal(e.final.cursor, 1000);
  close(e.final.read.percent, 20 * .9 ** 1000);
  assert.ok(e.final.read.percent > 0);
  const replay = deriveObservation(lab, { cursor: 1000 });
  close(replay.percent, e.final.read.percent);
  assert.ok(checkDiscreteFrame(lab.input, { cursor: 1000 }, replay).checked);
  assert.throws(() => checkDiscreteFrame(lab.input, { cursor: 1000 }, { ...e.final.read, percent: 0 }));
  const m = discreteModel(source({ events: [{ out: 25, add: 25, percent: 5, repeat: 124 }] }));
  for (let n = 0; n <= 124; n++) close(m.frames[n].read.percent, 5 + 15 * .75 ** n);
});

test("独立账本拦截篡改的读数、比较结果、时间与控制范围", () => {
  const { lab } = render(changing), model = discreteModel(changing);
  const p = { cursor: 2 }, f = model.frame(p), read = f.read;
  for (const k of Object.keys(read)) {
    assert.throws(() => checkDiscreteFrame(lab.input, p, { ...read, [k]: read[k] + .1 }));
    const incomplete = { ...read };
    delete incomplete[k];
    assert.throws(() => checkDiscreteFrame(lab.input, p, incomplete));
  }
  for (const bad of [{ cursor: .5 }, { cursor: 3 }, { cursor: -1 }, { cursor: 2, count: 2 }])
    assert.throws(() => checkDiscreteFrame(lab.input, bad, read));
  assert.throws(() => checkDiscreteFrame(lab.input, p, { ...read, madeUp: 1 }));
  f.single.solute += 1;
  assert.throws(() => checkMixtureFrame(model, changing, p, read), /一次抽补/);
  for (const change of [i => i.controls[0].max++, i => i.landmarks.pop(), i => i.source.capacity = 490]) {
    const copy = structuredClone(lab.input);
    change(copy);
    assert.equal(auditDiscrete(copy, lab.defaults).ok, false);
  }
  const quantities = structuredClone(lab.quantities);
  quantities.solute.unit = "L";
  assert.equal(auditDiscrete(lab.input, lab.defaults, quantities).ok, false);
  assert.equal(auditDiscrete(lab.input, { ...lab.defaults, mass: 12 }, lab.quantities).ok, false);
  assert.ok(auditDiscrete(lab.input, lab.defaults, lab.quantities).ok);
});

test("拒收超抽、溢出、负量、伪造输出、非法百分数和不完整事件", () => {
  const events = [
    {}, null, [3,3], { out: 0, add: 0 }, { out: -1, add: 1 }, { out: 1, add: -1 },
    { out: 101, add: 100 }, { out: 100, add: 0 }, { out: 55, add: 1, repeat: 2 },
    { out: 1, add: 1, percent: 101 }, { out: 1, add: 1, percent: -1 },
    { out: 1, add: 1, percent: "0.25" }, { out: 1, add: 0, percent: 25 },
    { out: 1, add: 1, repeat: .5 }, { out: 1, add: 1, repeat: 1001 }, { out: 1, add: 1, repeat: 0 },
    { out: 1, add: 1, unit: "g" }, { out: 1, add: 1, solute: 5 },
  ];
  const bad = [
    { volume: 0 }, { volume: -1 }, { volume: "100" }, { percent: null }, { percent: 100.01 },
    { percent: -1 }, { unit: "克/毫升" }, { unit: "%" }, { capacity: 99.999 }, { capacity: -1 },
    { initial: 4 }, { initial: 1.2 }, { initial: -1 }, { final: { percent: 0 } },
    { events: [] }, { events: null }, { events: Array(65).fill({ out: 1, add: 1 }) },
    { events: [{ out: 1, add: 1, repeat: 501 }, { out: 1, add: 1, repeat: 500 }] },
    { capacity: 125, events: [{ out: 0, add: 10, repeat: 3 }] },
    ...events.map(e => ({ events: [e] })),
  ];
  for (const patch of bad) {
    const discrete = source(patch);
    assert.throws(() => discreteModel(discrete), RangeError);
    const result = composeStage({ title: "不可能的操作", discrete });
    assert.equal(result.status, "needs_clarification", JSON.stringify(patch));
    assert.ok(result.repairCanvas && !result.html);
  }
  for (const extra of [
    { volume: Infinity }, { percent: NaN }, { capacity: Infinity }, { events: [{ out: 1, add: Infinity }] },
    { events: [{ out: Number.NaN, add: 2 }] }, { events: [{ out: 99, add: 99, repeat: 500 }] },
  ]) assert.throws(() => discreteModel(source(extra)), RangeError);
});

test("百分比必须与所给量纲一致，不把质量与体积分数或 g/L 混为一谈", () => {
  for (const [s, question] of [
    [dilution, "质量分数 20%"], [changing, "体积分数 26%"], [dilution, "原液 15g/L"],
    [dilution, "100 克糖水取出 10 克。"], [changing, "480 mL 的果汁。"],
    [dilution, "浓度 1.25mg/mL"], [changing, "混合后体积不可相加"],
  ]) {
    const result = composeStage({ title: "单位", discrete: s }, null, question);
    assert.equal(result.status, "needs_clarification");
    assert.match(result.summary, /基准/);
  }
  for (const [s, q] of [[dilution, "体积分数 20%"], [changing, "质量分数 26%"]])
    assert.ok(composeStage({ title: "同一单位", discrete: s }, null, q).html);
});

test("追加、替换、缩短操作保留有效进度，真实换算单位，拒绝直接重贴质量标签", () => {
  const { lab } = render(dilution), prior = { ...lab, version: "v1", state: { cursor: 2 } };
  const amend = discrete => reviseStage(prior, { version: "v1", discrete });
  const add = { out: 20000, add: 30000, percent: 5 };
  const changed = amend({ unit: "mL", append: [add] });
  assert.ok(changed.html, changed.summary);
  const next = readConceptScene(changed.html);
  assert.equal(next.defaults.cursor, 2);
  assert.equal(next.input.source.volume, 100000);
  assert.deepEqual(next.input.source.events, [{ out: 10000, add: 10000, repeat: 3 }, add]);
  close(changed.verified.evidence.final.read.volume, 110000);
  close(changed.verified.evidence.final.read.solute, 14580 * .8 + 1500);
  assert.deepEqual(prior.input.source, dilution);
  const shortened = readConceptScene(amend({ events: [{ out: 10, add: 0 }] }).html);
  assert.equal(shortened.defaults.cursor, 1);
  assert.equal(amend({ unit: "kg" }).status, "needs_clarification");
  assert.ok(amend(changing).html);
  assert.equal(amend({ append: [add], events: [add] }).status, "needs_clarification");
  assert.equal(amend({ append: [{ out: 200, add: 200 }] }).status, "needs_clarification");
  assert.equal(amend({ percent: 110 }).status, "needs_clarification");
  assert.equal(amend({ kind: "dial" }).status, "needs_clarification");
  assert.equal(reviseStage(prior, { version: "stale", discrete: { percent: 15 } }).status, "needs_clarification");
});

test("回放仅补齐缺省标签，旧图的错误单位、错误名称和伪造字段先拒绝", () => {
  const { lab } = render(changing);
  const replay = modify => {
    const copy = structuredClone(lab);
    modify(copy);
    const data = '<script type="application/json" id="lab-data">' + JSON.stringify(copy) + '</script>';
    return refreshConceptView(data);
  };
  for (const change of [
    a => delete a.quantities,
    a => delete a.quantities.solute.label,
    a => delete a.quantities.removed,
    a => a.quantities.percent.label = "",
    a => a.quantities = { volume: { unit: "g" } },
  ]) assert.deepEqual(readConceptScene(replay(change)), lab);
  for (const change of [
    a => a.quantities.solute.unit = "L",
    a => a.quantities.percent.label = "体积分数",
    a => a.quantities.volume.unit = "kg",
    a => a.quantities.extra = { label: "答案", unit: "%" },
    a => a.quantities.added.states = ["无"],
    a => a.quantities = [],
    a => a.input.source.unit = "L",
  ]) {
    const html = replay(change);
    assert.match(html, /停用旧读数/);
    assert.equal(readConceptScene(html), null);
  }
});
