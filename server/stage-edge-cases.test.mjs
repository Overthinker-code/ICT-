import test from "node:test";
import assert from "node:assert/strict";
import { stageLab } from "./stage-tool.mjs";
import { reviseStage } from "./stage-revision.mjs";
import { scanStage } from "./stage-audit.mjs";
import { stageCompiler } from "../labs/stage-model.mjs";

function scene(expr) {
  return {
    title: "位移探针",
    driver: "t",
    controls: [{ key: "t", label: "时间", unit: "s", min: 0, max: 1, value: .25 }],
    points: [{ id: "A", x: 0, y: 0 }, { id: "P", x: "1+t", y: 2 }],
    objects: [{ type: "line", from: "A", to: "P" }],
    readings: [{ key: "q", label: "测量值", expr }],
    events: [{ key: "q", op: "first", target: 0 }],
  };
}
const event = lab => lab.input.stops.find(s => s.event);

test("同一采样间隔内的入点和出点分开定位，回放能识别后一个根", () => {
  for (const [a,b] of [[.0028,.003], [.3191,.3194], [.4999,.5], [.9975,.9979]]) {
    const lab = stageLab(scene("(t-"+a+")*(t-"+b+")"));
    assert.ok(Math.abs(event(lab).set.t-a)<1e-10);
    event(lab).set.t = b;
    event(lab).event.value = 0;
    assert.throws(() => scanStage(lab.input), /首次|不符/);
  }
});

test("远处大幅跳变不放宽局部容差，离散点、端点和连续低谷均不能虚报命中", () => {
  for (const expr of ["select(t<.5,.0001,1000000000)", ".0000001+1000000*t", "(t-.1501)^2+1e-14"]) {
    const args = scene(expr);
    assert.throws(() => stageLab(args), /未定位/);
    Object.assign(args.controls[0], {discrete:true,step:.25});
    assert.throws(() => stageLab(args), /未定位/);
  }
  const tangent = stageLab(scene("abs(t-.317)"));
  assert.ok(Math.abs(event(tangent).set.t-.317)<1e-10);
});

test("同点双轴、间接依赖和外部坐标统一随拖动与后续改点更新", () => {
  const args = scene("P_y");
  delete args.events;
  args.values = [{key:"P_x",expr:"1+t"}, {key:"twice",expr:"P_x*2"}];
  args.points[1] = {id:"P",x:"P_x",y:"twice",drag:"t"};
  const lab = stageLab(args);
  assert.equal(lab.initial.q,2.5);
  assert.equal(stageCompiler(lab.input).frame({t:.5}).points.P.y,3);
  const edited = reviseStage({...lab,version:"a",state:{t:.5}},
    {version:"a",points:[{id:"P",x:"t+3"}]}, "把横坐标向右平移两个单位");
  assert.ok(!edited.error,edited.summary);
  assert.equal(edited.verified.values.q.value,7);
  args.points[1].y = "2*P_x";
  assert.equal(stageLab(args).initial.q,2.5);
  args.values[0].expr = "P_y+1";
  assert.throws(() => stageLab(args),/循环/);
});
