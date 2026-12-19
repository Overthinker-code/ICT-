import test from "node:test";
import assert from "node:assert/strict";
import { composeSteps } from "./trace-steps.mjs";
import { stepPresentation, stepGuidance } from "./trace-step-evidence.mjs";
import { readyIntervals, stepsModel } from "../labs/trace-steps-model.mjs";
import { readConceptScene } from "./concept-artifact.mjs";
import { auditSteps } from "./trace-steps-audit.mjs";

function lesson(source) {
  const item=composeSteps("回放",source);
  const scene=readConceptScene(item.html);
  assert.ok(item.summary.length>0);
  assert.deepEqual(item.verified.stage.source,scene.input.source);
  assert.ok(auditSteps(scene.input,scene.defaults).checked);
  return {opening:item.summary,steps:item.lessonTargets,scene,...item.verified};
}

test("首个重复、继承差异与后来消失的差异分开。列出每轮全部不同的格",()=>{
  const source={kind:"knapsack",capacity:5,items:[["甲",3,6],["乙",2,4],["丙",4,7],["丁",4,11]]};
  const {evidence:e,opening,steps,controls}=lesson(source);
  assert.equal(controls[0].label,"回放位置");
  assert.deepEqual(e.differences.rows.map(r=>r.capacities),[[],[4],[4],[]]);
  assert.equal(e.differences.count,2);
  assert.equal(e.final.first.name,"乙");
  assert.match(opening,/max\(6, 0 \+ 4\) = 6.*max\(6, 4 \+ 4\) = 8.*2 个差异格/);
  assert.match(e.differences.equations[1].detail,/正序仍可保留原有的 8，差异从上一行延续/);
  assert.equal(e.final.best,e.final.unbounded);
  assert.ok(steps.some(s=>s.detail.guidance.includes("重复选取")));
  const same=lesson({...source,capacity:3}).evidence;
  assert.equal(same.differences.count,0);
  assert.equal(same.interaction.jump,undefined);
  assert.match(same.answer,/各行恰好相同/);
});

test("差异索引与任意生成的两张表逐格一致，未装入物品时分别沿用各自上一行",()=>{
  for(let w=1;w<=6;w++)for(let v=0;v<=4;v++)for(let c=1;c<=8;c++) {
    const model=stepsModel({kind:"knapsack",items:[["A",w,v],["B",3,2],["C",12,7]],capacity:c});
    const {differences:d}=stepPresentation(model,1).evidence;
    const {once,forward}=model.final;
    const cells=[];
    for(let i=0;i<model.total;i++) {
      const frame=model.frame({cursor:i+1});
      const {row,capacity:j}=frame.read;
      const different=once[row][j]!==forward[row][j];
      assert.equal(d.rows[row-1].capacities.includes(j),different);
      if (different)cells.push(i+1);
      if (row===3) assert.match(stepGuidance(model,frame),/分别沿用上一行/);
    }
    assert.equal(d.count,cells.length);
    assert.equal(model.final.first?.cursor,cells[0]);
  }
});

test("蓝白序号、虚线重叠与已数到的前缀来自画面。单列或完整涂满不重复算",()=>{
  const base={kind:"border",shape:[6,8],thickness:2,at:19};
  const {values,evidence:e,scene,opening}=lesson(base);
  assert.ok(!Object.hasOwn(values,"cross")&&!Object.hasOwn(values,"painted"));
  assert.equal(e.initial.read.white,1);
  assert.match(opening,/第 3 行第 3 列.*留白/);
  assert.deepEqual(e.final,{blue:40,white:8,overlap:16,total:48});
  assert.match(e.answer,/32 \+ 24 − 16 = 40/);
  assert.equal(e.observations.find(r=>r.cursor===19).mark,"白色 1");
  assert.equal(scene.input.controls[0].value,19);
  for(let r=1;r<=7;r++)for(let c=1;c<=7;c++)for(let t=1;t<=Math.ceil(Math.min(r,c)/2);t++) {
    const model=stepsModel({kind:"border",shape:[r,c],thickness:t});
    const {interaction:ui,observations,final}=stepPresentation(model,1).evidence;
    assert.equal(!!ui.slider,r*c>9);
    assert.equal(ui.buttons.includes("下一步"),r*c>1);
    assert.equal(final.white,Math.max(0,r-2*t)*Math.max(0,c-2*t));
    for(const p of observations) {
      const {read}=model.frame({cursor:p.cursor});
      assert.equal(p.blue+p.white,p.cursor);
      assert.equal(p.mark.includes("虚线"),!!read.cross);
      assert.equal(p.mark.startsWith("蓝"),!!read.painted);
    }
  }
});

test("有内部帧号并不一定有滑杆。短二分仅列真实可用的目标与回看按钮",()=>{
  const s={kind:"binary",items:[20,16,16,10,3],targets:[16,3],op:"upper",order:"desc"};
  const {controls,values,evidence:e,scene,opening}=lesson(s);
  assert.deepEqual(controls,[]);
  assert.equal(scene.input.controls[0].key,"cursor");
  assert.equal(e.interaction.slider,null);
  assert.equal(e.interaction.buttons[0],"依次播放");
  assert.deepEqual(e.interaction.targets.map(row=>row.button),["目标 16","目标 3"]);
  assert.match(opening,/排除中点及其左侧.*下一区间.*目标 3/);
  assert.equal(e.observations[0].nextInterval,"[3, 5)");
  assert.deepEqual(e.final.queries.map(r=>r.position),[3,5]);
  assert.equal(e.final.queries[1].item,null);
  assert.equal(values.done,undefined);
  assert.equal(values.width,undefined);
  assert.ok(!/滑块|拖动|观察位置/.test(opening));
  const long=lesson({...s,targets:[16,3,10,20]});
  assert.equal(long.controls[0].label,"全部进度");
  const empty=lesson({kind:"binary",items:[],target:2});
  assert.deepEqual(empty.evidence.interaction.buttons,["重置实验"]);
  assert.equal(empty.values.mid,undefined);
});

test("实际提前交棒与用满时间片的假设队列分开，片尾新到排在回队之前",()=>{
  const s={kind:"roundrobin",unit:"ms",quantum:4,jobs:[["X",1,0],["Y",8,0],["Z",2,2],["Late",2,4],["E",1,5]]};
  const {evidence:e,opening,controls}=lesson(s);
  const first=e.transitions[0];
  assert.equal(e.interaction.slider,null);
  assert.deepEqual(controls,[]);
  assert.match(opening,/X 0–1ms 提前完成.*Y 从 1ms.*实际运行到 5ms/);
  assert.deepEqual(e.observations[1].queue,["Y"]);
  assert.deepEqual(e.observations[2].queue,["Z","Late","E","Y"]);
  assert.deepEqual(first.ifStillRunning.arrivals,[["Z",2],["Late",4]]);
  assert.deepEqual(first.ifStillRunning.queue,["Y","Z","Late","X"]);
  assert.match(e.arrivals[0].detail,/Z 在 2ms、Late 在 4ms、E 在 5ms.*Z → Late → E → Y/);
  const variant=stepsModel({...s,jobs:[["X",5,0],...s.jobs.slice(1)]});
  assert.deepEqual(first.ifStillRunning.queue,variant.slices[0].after);
  assert.equal(e.final.rows[1].first,1);
  assert.equal(variant.final.rows[1].first,4);
});

test("到达较晚、空闲与小数时间片有序。长时间线保留片中到达证据和平均算式",()=>{
  const s={kind:"roundrobin",unit:"s",quantum:.7,jobs:[["甲",26,0],["乙",.3,1.31],["丙",.15,30.18]]};
  const {controls,values,evidence:e}=lesson(s);
  assert.equal(controls[0].label,"回放位置");
  assert.ok(e.observations.length>24);
  assert.ok(e.arrivals.some(x=>x.detail.includes("乙 在 1.31s")));
  assert.equal(values.busy,undefined);
  assert.equal(values.idle,undefined);
  assert.equal(values.completed.value,3);
  assert.match(e.answer,/平均等待.*÷ 3/);
  assert.ok(e.final.idle>0);
});

test("甘特图等待斜纹、各次出队与讲解共享区间，空闲和自身运行从不计入",()=>{
  const source={kind:"roundrobin",unit:"ms",quantum:2,jobs:[["J",5,1],["K",3,3],["L",1,4]]};
  const {evidence}=lesson(source);
  assert.deepEqual(evidence.waiting,[
    {job:"J",intervals:[[3,5],[7,9]],wait:4},
    {job:"K",intervals:[[5,8]],wait:3},
    {job:"L",intervals:[[4,7]],wait:3},
  ]);
  const model=stepsModel(source);
  assert.deepEqual(readyIntervals(model.slices,model.final.rows[0],4),[{from:3,to:4,duration:1,dispatch:null}]);
  for(const piece of readyIntervals(model.slices,model.final.rows[0]))
    assert.equal(model.frame({cursor:piece.dispatch}).time,piece.to);
});

test("每个回放点独立按周转时间核算已等待区间，覆盖分数时刻、同刻到达、片尾及后续空闲",()=>{
  for(let i=0;i<52;i++){
    const model=stepsModel({kind:"roundrobin",unit:"s",quantum:(1+i%7)/10,
      jobs:[["甲",1.2,i%2],["乙",.77,(3*i%11)/10],["丙",.83,(i%6)/10],["丁",.2,7]]});
    for(let cursor=1;cursor<=model.total;cursor++){
      const {time,rows}=model.frame({cursor});
      for(const r of rows){
        const spans=readyIntervals(model.slices,r,time);
        assert.equal(spans.reduce((acc,x)=>acc+Math.round(x.duration*1000),0),Math.round((r.wait??0)*1000));
        for(const x of spans){
          assert.ok(x.from>=r.arrival && x.to<=time && x.to>x.from);
          assert.equal(model.slices.some(e=>e.job===r.name && e.start<x.to && e.end>x.from),false);
          if(x.dispatch!==null) assert.equal(model.frame({cursor:x.dispatch}).queue[0],r.name);
        }
      }
    }
  }
});
