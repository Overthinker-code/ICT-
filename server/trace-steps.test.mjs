import test from "node:test";
import assert from "node:assert/strict";
import { traceModel } from "../labs/trace-model.mjs";
import { auditTrace, checkTraceFrame, traceLandmarks } from "./trace-audit.mjs";
import { verifyStepsFrame } from "./trace-steps-audit.mjs";
import { resolveSteps } from "./trace-steps.mjs";
import { composeStage, stageTool } from "./stage-tool.mjs";
import { reviseStage } from "./stage-revision.mjs";
import { readConceptScene } from "./concept-artifact.mjs";
import { sceneAffinity, focusedDefinitions, stagePrompt } from "./scene-affinity.mjs";

const bin = { kind: "binary", items: [-8, -1, -1, -1, 3, 8, 15], target: -1 };
const rr = {
  kind: "roundrobin",
  jobs: [
    ["X", 7],
    ["Y", 4],
    ["Z", 1],
  ],
  quantum: 3,
  unit: "ms",
};
function verify(raw) {
  const model = traceModel(raw);
  const { source, controls, total } = model;
  const input = { source, controls, landmarks: traceLandmarks(model) };
  const defaults = { cursor: controls[0].value };
  const report = auditTrace(input, defaults);
  assert.ok(report.ok && report.checked, JSON.stringify(report.issues));
  assert.equal(report.samples, total);
  return { model, input, defaults, total, at: (cursor) => model.frame({ cursor }) };
}

test("lower_bound keeps searching to the left on ties and never reads a terminal midpoint", () => {
  const { model, total, at, input } = verify(bin);
  assert.equal(total, 4);
  assert.deepEqual(
    [1, 2, 3].map((i) => [at(i).lo, at(i).hi, at(i).mid, at(i).move]),
    [
      [0, 7, 3, "hi"],
      [0, 3, 1, "hi"],
      [0, 1, 0, "lo"],
    ],
  );
  assert.deepEqual(model.final, {
    position: 1,
    index: 1,
    item: -1,
    equal: true,
    lo: 1,
    hi: 1,
    comparisons: 3,
  });
  assert.deepEqual(at(4).read, { lo: 1, hi: 1, width: 0, comparisons: 3, done: 1, position: 1, item: -1 });
  assert.throws(() => checkTraceFrame(input, { cursor: 4 }, { ...at(4).read, mid: 1 }));
  assert.throws(() => verifyStepsFrame(input, { cursor: 2 }, { ...at(2), nextHi: 0 }));
  assert.throws(() => checkTraceFrame(input, { cursor: 1, lo: 0 }, at(1).read));
  assert.ok(checkTraceFrame(input, { cursor: 3 }, at(3).read).checked);
});

test("even-length closed and half-open intervals use different middles but locate the same boundary", () => {
  const items = [-3, -2, 0, 0, 1, 2],
    target = 0;
  for (const base of [0, 1]) {
    const a = verify({ ...bin, items, target, base, interval: "closed" });
    const b = verify({ ...bin, items, target, base, interval: "halfOpen" });
    assert.equal(a.at(1).mid, base + 2);
    assert.equal(b.at(1).mid, base + 3);
    assert.equal(a.model.final.position, base + 2);
    assert.equal(b.model.final.position, base + 2);
    assert.equal(a.model.final.lo, a.model.final.hi + 1);
    assert.equal(b.model.final.lo, b.model.final.hi);
    const hit = verify({ ...bin, items, target, base, op: "equal" });
    assert.equal(hit.total, 2);
    assert.equal(hit.model.final.index, base + 3);
    const greater = verify({ ...bin, items, target, base, op: "upper" });
    assert.equal(greater.model.final.index, base + 4);
  }
});

test("empty arrays, absent keys and one-past-end positions do not fabricate data", () => {
  for (const base of [0, 1])
    for (const interval of ["closed", "halfOpen"]) {
      for (const items of [[], [0], [0, 0, 0]]) {
        const empty = verify({ ...bin, items, base, interval, target: 1 });
        assert.equal(empty.model.final.position, base + items.length);
        assert.equal(empty.model.final.index, null);
        assert.equal(Object.hasOwn(empty.at(empty.total).read, "item"), false);
        if (!items.length) assert.equal(empty.total, 1);
        const missing = verify({ ...bin, items, base, interval, target: -1, op: "equal" });
        assert.equal(missing.model.final.index, null);
        assert.equal(Object.hasOwn(missing.at(missing.total).read, "position"), false);
        assert.equal(
          verify({ ...bin, items, base, interval, target: 0, op: "upper" }).model.final.position,
          base + items.length,
        );
      }
    }
});

test("exhaustive nondecreasing arrays agree with direct predicate search in both interval conventions", () => {
  const visit = (items) => {
    for (const interval of ["closed", "halfOpen"])
      for (const target of [-2, -1, 0, 0.5, 1, 2])
        for (const op of ["lower", "upper", "equal"]) {
          const base = items.length % 2;
          const m = verify({ ...bin, items, target, base, interval, op }).model;
          const j = items.findIndex((x) =>
            op === "equal" ? x === target : op === "lower" ? x >= target : x > target,
          );
          if (op === "equal") {
            if (j < 0) assert.equal(m.final.index, null);
            else assert.equal(items[m.final.index - base], target);
          } else assert.equal(m.final.position, base + (j < 0 ? items.length : j));
          assert.ok(m.final.comparisons <= Math.ceil(Math.log2(items.length + 1)));
        }
    if (items.length < 5)
      for (const x of [-1, 0, 1]) if (!items.length || x >= items.at(-1)) visit([...items, x]);
  };
  visit([]);
});

test("round-robin replenishes a full quantum immediately after an early completion", () => {
  const { model, at, total, input } = verify(rr);
  assert.deepEqual(
    model.slices.map((e) => [e.job, e.start, e.end]),
    [
      ["X", 0, 3],
      ["Y", 3, 6],
      ["Z", 6, 7],
      ["X", 7, 10],
      ["Y", 10, 11],
      ["X", 11, 12],
    ],
  );
  assert.deepEqual(at(4).queue, ["X", "Y"]);
  assert.deepEqual(at(5).queue, ["Y", "X"]);
  assert.equal(at(4).read.finish3, 7);
  assert.equal(at(4).read.wait3, 6);
  assert.equal(Object.hasOwn(at(4).read, "finish2"), false);
  assert.deepEqual(
    model.final.rows.map((r) => [r.name, r.finish, r.wait, r.response, r.turnaround]),
    [
      ["X", 12, 5, 0, 12],
      ["Y", 11, 7, 3, 11],
      ["Z", 7, 6, 6, 7],
    ],
  );
  assert.equal(model.final.meanWait, 6);
  assert.throws(() => verifyStepsFrame(input, { cursor: 4 }, { ...at(4), queue: ["Y", "X"] }));
  assert.throws(() =>
    verifyStepsFrame(input, { cursor: 5 }, { ...at(5), slice: { ...at(5).slice, end: 9 } }),
  );
  assert.throws(() => checkTraceFrame(input, { cursor: 4 }, { ...at(4).read, finish2: 11 }));
  assert.throws(() => checkTraceFrame(input, { cursor: total }, { ...at(total).read, wait2: 11 }));
  assert.ok(checkTraceFrame(input, { cursor: total }, at(total).read).checked);
});

test("queue order handles initially idle time, simultaneous arrivals, fractional times and immediate reentry", () => {
  const s = {
    kind: "roundrobin",
    jobs: [
      ["X", 0.6, 0.2],
      ["Y", 0.1, 0.5],
      ["Z", 0.2, 0.5],
      ["W", 0.1, 2],
    ],
    quantum: 0.3,
    unit: "s",
  };
  const { model, at } = verify(s);
  assert.deepEqual(
    model.slices.map((e) => [e.job, e.start, e.end]),
    [
      [null, 0, 0.2],
      ["X", 0.2, 0.5],
      ["Y", 0.5, 0.6],
      ["Z", 0.6, 0.8],
      ["X", 0.8, 1.1],
      [null, 1.1, 2],
      ["W", 2, 2.1],
    ],
  );
  assert.deepEqual(at(3).queue, ["Y", "Z", "X"]);
  assert.equal(at(1).read.wait1, undefined);
  assert.equal(at(1).rows[0].wait, null);
  assert.equal(at(3).read.wait2, 0);
  assert.equal(model.final.idle, 1.1);
  assert.equal(model.final.busy, 1);
  assert.deepEqual(
    model.final.rows.map((r) => r.wait),
    [0.3, 0, 0.1, 0],
  );
  const one = verify({ ...s, jobs: [["only", 0.8]] });
  assert.deepEqual(
    one.model.slices.map((e) => e.duration),
    [0.3, 0.3, 0.2],
  );
  assert.equal(one.model.final.meanWait, 0);
});

test("round-robin metamorphisms preserve queue order and rescale actual waiting times", () => {
  let seed = 9341;
  const next = (n) => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) % n;
  for (let i = 0; i < 160; i++) {
    const jobs = Array.from({ length: 1 + next(8) }, (_, j) => ["job" + j, 1 + next(12), next(20)]);
    const q = next(7) + 1;
    const a = verify({ ...rr, jobs, quantum: q }).model;
    const b = verify({
      ...rr,
      jobs: jobs.map(([name, d, t]) => [name, 5 * d, 5 * t + 7]),
      quantum: q * 5,
    }).model;
    assert.deepEqual(
      a.slices.filter((e) => e.job).map((e) => e.job),
      b.slices.filter((e) => e.job).map((e) => e.job),
    );
    for (const [k, row] of a.final.rows.entries()) {
      const other = b.final.rows[k];
      assert.equal(other.wait, row.wait * 5);
      assert.equal(other.turnaround, row.turnaround * 5);
      assert.equal(other.finish, row.finish * 5 + 7);
    }
  }
});

test("source validation rejects unsupported inputs, speculative boundaries and invented timeline records", () => {
  for (const patch of [
    { items: [2, 1] },
    { items: [NaN] },
    { items: new Array(65).fill(0) },
    { base: 2 },
    { op: "first" },
    { interval: "open" },
    { target: "5" },
    { mid: 2 },
    { at: 0 },
    { at: 6 },
  ])
    assert.throws(() => traceModel({ ...bin, ...patch }));
  for (const patch of [
    { quantum: 0 },
    { quantum: 0.0001 },
    { quantum: NaN },
    { jobs: [] },
    { jobs: [["x", 0]] },
    { jobs: [["x", -1]] },
    { jobs: [["x", 1, -1]] },
    {
      jobs: [
        ["x", 3],
        ["x", 4],
      ],
    },
    { jobs: [["x", 387]] },
    { jobs: [["j", 1, 2, 3]] },
    { jobs: [["<svg>", 1]] },
    { order: ["A"] },
    { finish: [4] },
    { at: 9 },
  ])
    assert.throws(() => traceModel({ ...rr, ...patch }));
  const long = verify({ ...rr, jobs: [["X", 384]] });
  assert.equal(long.total, 129);
  assert.equal(long.model.final.time, 384);
  assert.equal(traceLandmarks(long.model).length <= 5, true);
  const { input, defaults } = verify(bin);
  assert.equal(auditTrace({ ...input, landmarks: [4, 2] }, defaults).ok, false);
  assert.equal(auditTrace(input, { cursor: 2 }).ok, false);
});

test("explicit input text guards original order and recovers complete data from a stale generic series", () => {
  const series = { kind: "series", items: [1, 2, 3] };
  const q = "二分查找数组 [-8,-1,-1,-1,3,8,15]，找第一个不小于 -1 的下标。初始区间为左闭右开 [0,7)。";
  const a = resolveSteps(series, q);
  assert.equal(a.op, "lower");
  assert.deepEqual(a.items, bin.items);
  for (const patch of [
    { items: [-8, -1, -1, 1, 3, 8, 15] },
    { base: 1 },
    { target: 8 },
    { op: "equal" },
    { interval: "closed" },
  ])
    assert.throws(() => resolveSteps({ ...bin, ...patch }, q));
  const r = "X、Y、Z 三个进程同时到达，运行时长分别是 7、4、1 毫秒。时间片 3 毫秒。按队列轮转。";
  const b = resolveSteps(series, r);
  assert.deepEqual(
    b.jobs,
    rr.jobs.map((job) => [...job, 0]),
  );
  assert.equal(b.unit, "ms");
  for (const patch of [
    { jobs: rr.jobs.toReversed() },
    {
      jobs: [
        ["X", 4],
        ["Y", 7],
        ["Z", 1],
      ],
    },
    {
      jobs: [
        ["X", 7, 1],
        ["Y", 4],
        ["Z", 1],
      ],
    },
    { quantum: 2 },
    { unit: "s" },
  ])
    assert.throws(() => resolveSteps({ ...rr, ...patch }, r));
  assert.throws(() => resolveSteps(series, "进程按时间片轮转，请算等待时间。"));
  assert.equal(resolveSteps(series, "每月记录气温变化。"), null);
});

test("composed scenes and followups are rederived from the raw algorithm inputs", () => {
  for (const [source, patch] of [
    [bin, { op: "upper" }],
    [rr, { quantum: 1 }],
  ]) {
    const created = composeStage({ title: "算法步骤", trace: source });
    assert.equal(created.error, undefined, created.displaySummary);
    const scene = readConceptScene(created.html);
    const prior = { ...scene, state: { cursor: 2 }, version: "v1" };
    const revised = reviseStage(prior, { trace: patch, version: "v1" }, "沿用原输入，改变规则。");
    assert.equal(revised.error, undefined, revised.displaySummary);
    const evidence = revised.verified.evidence;
    assert.deepEqual(evidence.final, traceModel({ ...source, ...patch }).final);
    assert.ok(evidence.answer && evidence.law);
    assert.ok(revised.lessonTargets.length <= 5);
    if (source === bin) {
      assert.equal(evidence.final.position, 4);
      assert.equal(evidence.observations.at(-1).mid, undefined);
    } else assert.equal(evidence.observations.length, 13);
    assert.equal(reviseStage(prior, { trace: { items: [8, 0] }, version: "v1" }, "").error, true);
  }
});

test("降序二分与线性查找一致，混合负值和重复值，每个目标都重新比较整个区间",()=>{
  const targets = [2, 0, -1, 7, -2];
  for (const n of [0,1,2,3,6,13,32,64]) for(const order of ["asc","desc"])
    for(const interval of ["closed","halfOpen"]) for (const base of [0,1])
      for (const op of ["lower","upper","equal"]) {
        const items=Array.from({length:n},(_,i)=>Math.floor(4*i/n)-2);
        if(order==="desc")items.reverse();
        const {model,input,at}=verify({kind:"binary",items,order,targets,op,base,interval});
        assert.deepEqual(model.source.items,items);
        assert.equal(model.runs.length,targets.length);
        for(const [index,target] of targets.entries()){
          const run=model.runs[index];
          const want=items.findIndex(value=>op==="equal" ? value===target
            : order==="desc" ? op==="upper"?value<target:value<=target
              : op==="upper"?value>target:value>=target);
          const first=at(run.start), end=at(run.start+run.total-1);
          assert.equal(first.lo,base);
          assert.equal(first.hi,n+base-(interval==="closed"?1:0));
          assert.equal(first.read.query,index+1);
          assert.equal(first.read.target,target);
          assert.equal(first.step,1);
          assert.ok(end.done);
          assert.equal(end.mid,undefined);
          assert.equal(end.read.value,undefined);
          assert.equal(end.read.comparisons,run.total-1);
          if(op==="equal"&&want>=0)assert.equal(items[end.read.position-base],target);
          else assert.equal(end.read.position,want>=0?want+base:op==="equal"?undefined:n+base);
          if(want<0)assert.ok(!Object.hasOwn(end.read,"item"));
          assert.deepEqual(model.final.queries[index],{target,...run.final});
        }
        const cursor=model.runs[1].start, f=at(cursor);
        assert.throws(()=>checkTraceFrame(input,{cursor},{...f.read,target:targets[0]}));
        assert.throws(()=>verifyStepsFrame(input,{cursor},{...f,query:1}));
      }
});

test("严格与非严格边界、题面目标列表、首目标批量恢复和专用规划协议",()=>{
  const q="分数从高到低 [15,8,8,8,6,-1]，下标从 1 算。二分找首个严格低于门槛的位置。起始 [1,7)，门槛 8 和门槛 -1。找不到就返回 7。";
  const focus=sceneAffinity(q);
  assert.equal(focus.kind,"binary");
  assert.match(stagePrompt(focus),/降序.*targets/);
  const definitions=[{type:"function",function:{name:stageTool.name,parameters:stageTool.inputSchema}}];
  const schema=focusedDefinitions(focus,definitions,new Map([[stageTool.name,stageTool]]))[0].function.parameters;
  assert.deepEqual(schema.properties.trace.properties.order.enum,["asc","desc"]);
  assert.equal(schema.properties.trace.properties.targets.maxItems,5);
  const source=resolveSteps({kind:"series"},q);
  assert.equal(source.op,"upper");
  assert.equal(source.order,"desc");
  assert.equal(source.base,1);
  assert.deepEqual(source.targets,[8,-1]);
  const result=composeStage({title:"边界位置",trace:{kind:"binary",items:source.items,target:8}},null,q);
  assert.equal(result.error,undefined,result.summary);
  const {evidence}=result.verified;
  assert.deepEqual(evidence.final.queries.map(row=>row.position),[5,7]);
  assert.match(evidence.answer,/目标 8.*下标.*目标 -1.*没有满足条件/s);
  assert.match(evidence.law,/降序.*首个 <.*排除中点和左侧/);
  const rows=evidence.observations;
  assert.deepEqual(rows.filter(f=>f.step===1).map(f=>f.interval),["[1, 7)","[1, 7)"]);
  assert.equal(rows[0].move,"lo");
  assert.equal(rows.at(-1).mid,undefined);
  assert.equal(result.lessonTargets.length<=5,true);
  const inclusive=resolveSteps({kind:"series"},q.replace("严格低于","不高于"));
  assert.equal(inclusive.op,"lower");
  assert.deepEqual(traceModel(inclusive).final.queries.map(row=>row.position),[2,6]);
  for(const bad of [
    {order:"asc"}, {op:"lower"}, {target:6}, {targets:[8,0]}, {items:source.items.toReversed()}, {base:0}
  ])assert.throws(()=>resolveSteps({...source,...bad},q));
  for (const q2 of [q.replace("返回 7","返回 6"),q.replace("严格低于","严格大于"),q.replace("1,7","1,6")])
    assert.throws(()=>resolveSteps({kind:"series"},q2));
  const asc=resolveSteps({kind:"series"},"二分找第一个不小于目标值的下标。数组 [0,3,3,5]，目标值分别为 3、4 和 7。");
  assert.deepEqual(traceModel(asc).final.queries.map(row=>row.position),[1,3,4]);
  assert.equal(sceneAffinity("在无序数组中二分查找下标 5")?.kind,undefined);
});

test("带多个查找目标的归档支持单个目标替换及批量修订，拒绝注入历史和无效目标",()=>{
  const source={kind:"binary",order:"desc",items:[20,15,10,8,2],targets:[17,8,2],op:"upper"};
  const created=composeStage({title:"降序查询",trace:source});
  assert.ok(created.html,created.summary);
  const loaded=readConceptScene(created.html);
  const prior={...loaded,state:{cursor:6},version:"v3"};
  const edit=trace=>reviseStage(prior,{trace,version:"v3"},"沿用原数组。");
  const one=edit({target:10});
  assert.equal(one.error,undefined,one.summary);
  assert.equal(one.verified.evidence.final.position,3);
  assert.equal(one.verified.evidence.source.targets,undefined);
  const batch=edit({targets:[22,1]});
  assert.equal(batch.error,undefined,batch.summary);
  assert.deepEqual(batch.verified.evidence.final.queries.map(x=>x.position),[0,5]);
  assert.equal(batch.verified.evidence.initial.step,1);
  assert.equal(batch.verified.evidence.initial.target,22);
  for (const patch of [
    {order:"down"}, {target:3}, {targets:[3,NaN]}, {targets:[]}, {targets:[2,2]}, {targets:[1,2,3,4,5,6]},
    {targets:["3"]}, {items:[3,1,2]}, {queries:[{position:8}]}, {at:999},
  ])assert.throws(()=>traceModel({...source,...patch}));
  const altered=structuredClone(loaded.input);
  altered.controls[0].max=2;
  assert.equal(auditTrace(altered,loaded.defaults).ok,false);
});
