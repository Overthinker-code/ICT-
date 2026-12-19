import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { evaluateMath } from "../math-mcp/service.mjs";
import { evaluate as evaluatePhysics } from "../physics-mcp/service.mjs";
import { sceneChanges } from "./scene-changes.mjs";

process.env.DB_PATH = ":memory:";
const { db, run, row } = await import("./store.mjs");
const { subjectRequest, sceneDetails, revisionError } = await import("./scene-history.mjs");
const { seriesParallelLab } = JSON.parse(readFileSync(new URL("../physics-mcp/replays.json", import.meta.url)));
const context = { owner:"reader", chat:"chat", confirmed:[], query:"调整原实验" };
db.exec(`
  INSERT INTO users(id,name) VALUES ('reader','学习者'),('other','另一个人');
  INSERT INTO chats(id,user) VALUES ('chat','reader'),('another','reader');
  INSERT INTO messages(id,chat) VALUES (1,'chat');
`);

function store(server, id, scene, parent, visible = true) {
  run(`INSERT INTO artifacts(id,message,server,title,scene,defaults,parameter_keys,parent_artifact,html)
    VALUES (?,1,?,?,?,?,?,?,?)`, id, server, id, JSON.stringify(scene), JSON.stringify(scene.parameters),
    JSON.stringify(Object.keys(scene.parameters)), parent ?? null, visible ? "<canvas>" : null);
  return row("SELECT *, 'chat' AS chat FROM artifacts WHERE id=?", id);
}
function edit(server, sceneRef, patch, options = {}) {
  return subjectRequest({ server, name:server + "_revise", arguments:{ sceneRef, ...patch } }, { ...context, ...options });
}
function revise(server, id, parent, patch, options) {
  const request = edit(server, parent, patch, options);
  assert.equal(request.error, undefined);
  const result = (server === "math" ? evaluateMath : evaluatePhysics)(request.call.arguments);
  assert.equal(result.status, "ok", result.summary);
  assert.equal(revisionError(request, result), null);
  const item = store(server, id, result.scene, request.parentId);
  return { request, result, ...sceneDetails("reader", item) };
}

test("重接单端、保留手调值、连续修改和回到初版均可追溯", () => {
  const { scene } = evaluatePhysics({ ...seriesParallelLab, output:"compute" });
  const stored = store("physics", "net", scene, null, false);
  const rewire = { branch:"R₂", to:"A" };
  const changed = revise("physics", "rewired", "net", { rewire });
  assert.deepEqual(changed.previous.changes, [
    { key:'network.branches["R₂"].to', label:"支路 R₂ · 终点", before:"D", after:"A" },
  ]);
  assert.equal(changed.previous.visible, false);
  assert.equal(changed.previous.version, scene.version);
  assert.ok(Math.abs(changed.result.observables.totalCurrent - 12 / 7) < 1e-10);
  const experiment = { id:"rewired", version:changed.version, server:"physics",
    values:{ ratio:.5, voltage:7, internalResistance:Infinity, unknown:123 } };
  const next = revise("physics", "voltage", undefined, { changes:{ voltage:8 } }, { experiment });
  assert.deepEqual(next.previous.changes, [
    { key:"voltage", before:12, after:8 }, { key:"ratio", before:1, after:.5 },
  ]);
  assert.equal(next.previous.visible, true);
  const reset = revise("physics", "reset", "voltage", { reset:true },
    { experiment:{ ...experiment, id:"voltage", version:next.version } });
  assert.equal(reset.previous.restored, true);
  assert.deepEqual(reset.result.scene, scene);
  assert.equal(row("SELECT scene FROM artifacts WHERE id='net'").scene, stored.scene);
  const branch = revise("physics", "branch", "rewired", { reset:true, changes:{ voltage:9 } });
  assert.equal(branch.result.scene.network.branches.find(b => b.id === "R₂").to, "D");
  assert.equal(branch.previous.restored, undefined);
});

test("拒绝越权、过期读数、未知接点和夹带其他支路修改，保留服务端原始快照", () => {
  const { scene } = evaluatePhysics({ ...seriesParallelLab, output:"compute" });
  store("physics", "guard", scene);
  const rewire = { branch:"R₂", to:"A" };
  const network = structuredClone(scene.network);
  network.branches[0].closed = false;
  assert.match(edit("physics", "guard", { rewire, network }).error, /其他支路/);
  assert.match(edit("physics", "guard", { rewire:{ ...rewire, to:"不存在" } }).error, /接点/);
  assert.match(edit("physics", "guard", {}, { experiment:{ id:"guard", version:"过期" } }).error, /版本/);
  for (const options of [{ chat:"another" }, { owner:"other" }])
    assert.match(edit("physics", "guard", {}, options).error, /没有匹配/);
  const request = edit("physics", "guard", { rewire, scene:{ type:"伪造" } });
  assert.deepEqual(request.call.arguments.scene, scene);
  const result = evaluatePhysics(request.call.arguments);
  for (const modify of [
    scene => { scene.original.network.branches[0].closed = false; },
    scene => { scene.parameters.voltage = 24; },
    scene => { scene.network.branches[0].closed = false; },
    scene => { scene.source = { question:"另一道题" }; },
    changed => { changed.version = scene.version; },
  ]) {
    const changed = structuredClone(result.scene);
    modify(changed);
    assert.match(revisionError(request, { scene:changed }), /未保存/);
  }
  assert.match(revisionError(request, { html:"错误画布" }), /未保存/);
  assert.equal(revisionError({}, {}), null);
});

test("只改分点比例可保留其余点、面和测量，重新计算并恢复", () => {
  const inputs = {
    points:{ A:[0,0,0], B:[4,0,0], C:[0,2,0], M:{ along:["A","B"], at:.5 } },
    edges:[["A","M"],["B","C"]], faces:[["A","B","C"]],
    measures:[{ key:"length", label:"长度", kind:"distance", points:["A","M"] }],
  };
  const { scene } = evaluateMath({ type:"spatial_construction", inputs, parameters:{} });
  store("math", "geo", scene);
  const moved = revise("math", "moved", "geo", { inputs:{ points:{ M:{ at:.75 } } } });
  assert.equal(moved.result.measurements.length, 3);
  assert.deepEqual(moved.previous.changes, [{ key:"inputs.points.M.at", label:"点 M · 分点比例", before:.5, after:.75 }]);
  assert.deepEqual(moved.cueScope, { kind:"spatial", targets:[
    {kind:"edge", index:0}, {kind:"edge", index:1}, {kind:"face", index:0}, {kind:"measure", key:"length"},
  ] });
  const changed = revise("math", "changed", "moved", { inputs:{
    points:{ C:[0,3,0] }, edges:[["M","C"]], measures:[{ ...inputs.measures[0], points:["M","B"] }],
  } });
  assert.equal(changed.result.measurements.length, 1);
  assert.deepEqual(changed.previous.changes.map(change => change.key), [
    "inputs.edges[0]", "inputs.edges[1]", 'inputs.measures["length"].points', "inputs.points.C[1]",
  ]);
  assert.equal(changed.previous.changes[1].operation, "remove");
  const malicious = structuredClone(changed.result.scene);
  malicious.inputs.faces = [];
  assert.match(revisionError(changed.request, { scene:malicious }), /图元/);
  const reset = revise("math", "reset-geo", "changed", { reset:true });
  assert.deepEqual(reset.result.scene, scene);
  assert.equal(reset.previous.restored, true);
});

test("装置和实验点逐项比较，重排不会伪造参数修改", () => {
  const rig = { title:"小车", duration:2, bodies:[{ id:"A", mass:2, position:0, velocity:1 }] };
  const { scene } = evaluatePhysics({ type:"mechanics_track", parameters:{}, rig });
  store("physics", "car", scene);
  const moved = revise("physics", "car2", "car", { rig:{ ...rig, bodies:[{ ...rig.bodies[0], velocity:2 }] } });
  assert.deepEqual(moved.previous.changes, [
    { key:'rig.bodies["A"].velocity', label:"物体 A · 初速度", before:1, after:2 },
  ]);
  const network = seriesParallelLab.network;
  const changed = sceneChanges({ network, points:[[1,2],[3,4]] },
    { network:{ ...network, branches:[...network.branches].reverse() }, points:[[1,3],[3,4],[5,6]] });
  assert.deepEqual(changed.changes.map(c => c.key), ["network.branches.order", "points[0][1]", "points[2]"]);
  assert.equal(changed.changes.at(-1).operation, "add");
});

test("局部修改控件范围和曲线，保留另一控件、已确认的来源及初版", () => {
  const inputs = { title:"抛物线", controls:{ a:{ min:.2, max:4 }, u:{ min:-2, max:2 } },
    curves:[{ y:"a*t^2" }], points:[{ label:"P", x:"u", y:"a*u^2", dragX:"u" }, { label:"O", x:0, y:0 }] };
  const source = { reference:"worksheet", page:2, question:"观察函数" };
  const { scene } = evaluateMath({ type:"constructed_plot", parameters:{ a:2, u:1 }, inputs, source });
  store("math", "curve", scene);
  const changed = revise("math", "curve2", "curve", {
    inputs:{ controls:{ a:{ max:5 } }, curves:[{ y:"a*t^3" }], points:[{ ...inputs.points[0], y:"a*u^3" }, inputs.points[1]] },
    source:{ question:" 观察三次函数 " },
  });
  assert.deepEqual(changed.result.scene.inputs.controls, { a:{ min:.2, max:5 }, u:{ min:-2, max:2 } });
  assert.deepEqual(changed.source, { ...source, question:"观察三次函数" });
  assert.equal(changed.previous.sourceChanged, true);
  assert.deepEqual(changed.previous.changes.map(c => c.key), [
    "inputs.controls.a.max", "inputs.curves[0].y", 'inputs.points["P"].y',
  ]);
  const malicious = structuredClone(changed.result.scene);
  malicious.source.page = 5;
  assert.match(revisionError(changed.request, { scene:malicious }), /来源/);
  const reset = revise("math", "curve3", "curve2", { reset:true });
  assert.deepEqual(reset.result.scene, scene);
});

test("求解器按新约束清除过期精确式或重算质量，不误拦合法派生量", () => {
  const pyramid = evaluateMath({ type:"pyramid_dihedral", parameters:{ AC:2, PA:2, AB:Math.sqrt(3), BC:1 },
    inputs:{ sinSquared:[6,7] } });
  store("math", "pyramid", pyramid.scene);
  const revised = revise("math", "pyramid2", "pyramid", { changes:{ sinTarget:.5 } });
  assert.equal(revised.result.scene.inputs.sinSquared, undefined);
  assert.deepEqual(revised.request.call.arguments.scene.inputs.sinSquared, [6,7]);
  assert.equal(revised.previous.changes.find(c => c.key === "inputs.sinSquared").operation, "remove");
  const channel = evaluatePhysics({ type:"magnetic_channel",
    parameters:{ radius:1, length:12, mass:2, charge:1, field:1, speed:1 } });
  store("physics", "channel", channel.scene);
  const incidence = revise("physics", "channel2", "channel", { changes:{ normalIncidence:1 } });
  assert.equal(incidence.result.scene.parameters.mass, 1);
});
