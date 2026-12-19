import assert from "node:assert/strict";
import test from "node:test";
import { cueEvidence, cueReceipt, selectedStep, validCue } from "../labs/cue-targets.mjs";

const edge = { kind:"edge", index:0 }, face = { kind:"face", index:0 };
const length = { kind:"measure", key:"length" };
const targets = [edge, face, length];
const spatial = { kind:"spatial", targets };
const plot = key => ({ kind:"plot", key });
const start = { type:"learning:cue-start", ticket:7 };
const ack = { type:"learning:cue-result", ticket:7, applied:true };
const config = { type:"learning:config", valid:true,
  camera:{ kind:"spatial", lessonFocus:targets }, measurements:{ length:0 } };

test("讲解目标必须存在且可同时显示，拒绝空步骤、重复项和越界索引", () => {
  assert.equal(validCue(targets, spatial), true);
  for (const actions of [[], [null], [edge, edge], [{kind:"face", index:-1}],
    [length, { kind:"measure", key:"unknown" }], [edge, { kind:"face", index:2 }],
    [plot("a"), plot("b")], [edge, plot("a")], [{kind:"event", label:"落地", occurrence:1.3}],
    Array.from({length:7}, (_, index) => ({ kind:"edge", index }))])
    assert.equal(validCue(actions, spatial), false);
  assert.equal(validCue([plot("a"), plot("b")]), false);
  assert.equal(validCue([{ kind:"event", label:"落地", occurrence:1.3 }]), false);
});

test("空间步骤逐项核对，相同数量的错误对象、漏高亮和无效读数都不算命中", () => {
  assert.equal(cueEvidence(targets, spatial, config), true);
  for (const lessonFocus of [[edge, length], [face, face, length], [edge, {kind:"face", index:2}, length]])
    assert.equal(cueEvidence(targets, spatial, { ...config, camera:{kind:"spatial",lessonFocus} }), false);
  for (const value of [null, undefined, Infinity, "0"])
    assert.equal(cueEvidence(targets, spatial, { ...config, measurements:{ length:value } }), false);
  const receive = cueReceipt(7, targets, spatial);
  assert.equal(receive(start), null);
  assert.equal(receive({ ...config, camera:{kind:"spatial",lessonFocus:[edge]} }), null);
  assert.equal(receive(ack), null);
  assert.equal(receive(config), true);
  assert.equal(receive({ ...ack, applied:false }), null);
});

test("按票据和到达顺序确认，忽略旧画面、迟到回执和未生效步骤", () => {
  const receive = cueReceipt(7, targets, spatial);
  assert.equal(receive(config), null);
  assert.equal(receive(start), null);
  assert.equal(receive({ ...ack, ticket:6 }), null);
  assert.equal(receive(ack), null);
  assert.equal(receive({ ...config, valid:false }), false);
  assert.equal(receive(config), null);
  assert.equal(receive(ack), null);
  const rejected = cueReceipt(7, targets, spatial);
  assert.equal(rejected(start), null);
  assert.equal(rejected(config), null);
  assert.equal(rejected({ ...ack, applied:false }), false);
  assert.equal(rejected(ack), null);
  const failed = cueReceipt(7, targets, spatial);
  assert.equal(failed({type:"learning:render-error"}), false);
  const plots = cueReceipt(7, [plot("a")], { kind:"plot", targets:[plot("a"), plot("b")] });
  assert.equal(plots(start), null);
  assert.equal(plots(ack), null);
  assert.equal(plots({ type:"learning:config", camera:{kind:"plot",focus:"b"} }), null);
  assert.equal(plots({ type:"learning:config", camera:{kind:"plot",focus:"a"} }), true);
});

test("同名事件按发生次序和实际轨迹验证", () => {
  const second = { kind:"event", label:"相碰", occurrence:1 };
  const report = { type:"learning:config", trackState:{ time:3, focus:second }, trajectory:{ events:["相碰","相碰"] } };
  const scope = { kind:"trajectory" };
  assert.equal(cueEvidence([second], scope, report), true);
  for (const trackState of [{ time:-1, focus:second }, { time:3, focus:{...second, occurrence:0} }, {time:3}])
    assert.equal(cueEvidence([second], scope, { ...report, trackState }), false);
  assert.equal(cueEvidence([second], scope, { ...report, trajectory:{ events:["相碰"] } }), false);
  const receive = cueReceipt(7, [second], scope);
  assert.equal(receive(start), null);
  assert.equal(receive(report), null);
  assert.equal(receive(ack), true);
  const legacy = cueReceipt(7, [second]);
  assert.equal(legacy(start), null);
  assert.equal(legacy(ack), null);
  assert.equal(legacy({ type:"learning:config", measurements:{ t:NaN } }), null);
  assert.equal(legacy({ type:"learning:config", measurements:{ t:0 } }), true);
});

test("图解自身的章节按实际键匹配，未渲染或错章的图解不确认", () => {
  const scope = { kind:"action", targets:[plot("first"), plot("second"), plot("third")] };
  const steps = [{ actions:[plot("third")] }, { actions:[plot("first")] }];
  assert.equal(selectedStep(steps, scope, { index:2 }), 0);
  assert.equal(selectedStep(steps, scope, { index:1 }), -1);
  assert.equal(selectedStep(steps, scope, { index:9 }), -1);
  assert.equal(selectedStep(steps, scope, { plotKey:"first" }), 1);
  assert.equal(selectedStep(steps, scope, { plotKey:"unknown" }), -1);
  const widget = cueReceipt(7, [plot("third")], { kind:"widget" }, 0);
  assert.equal(widget(start), null);
  assert.equal(widget(ack), null);
  assert.equal(widget({ type:"learning:select-step", index:2 }), false);
  const chapter = cueReceipt(7, [plot("third")], scope);
  assert.equal(chapter(start), null);
  assert.equal(chapter(ack), true);
});

test("改序或省略章节时，画布按实际目标键确认，旧版仍按序号核对", () => {
  const scope = { kind:"widget" };
  const steps = [{ actions:[plot("stop2")] }, { actions:[plot("stop0")] }];
  const event = { type:"learning:select-step", index:2, plotKey:"stop2" };
  assert.equal(selectedStep(steps, scope, event), 0);
  assert.equal(selectedStep(steps, scope, { ...event, index:1, plotKey:"stop1" }), -1);
  function verify(msg, catalog=scope) {
    const receive = cueReceipt(7, steps[0].actions, catalog, 0);
    assert.equal(receive(start), null);
    assert.equal(receive({type:"learning:config", values:{cell:3}}), null);
    return receive(msg) ?? receive(ack);
  }
  assert.equal(verify(event), true);
  assert.equal(verify({ ...event, index:0, plotKey:"stop0" }), false);
  assert.equal(verify({ ...event, index:0, plotKey:null }), false);
  assert.equal(verify({ type:event.type, clear:true }), false);
  assert.equal(verify({ type:event.type, index:0 }), true);
  assert.equal(verify({ type:event.type, index:2 }), false);
  assert.equal(verify({ type:event.type, index:2 }, { ...scope, targets:[plot("stop0"),plot("stop1"),plot("stop2")] }), true);
});
