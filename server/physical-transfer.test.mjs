import test from "node:test";
import assert from "node:assert/strict";
import { binaryStarLesson } from "./binary-star.mjs";
import { binaryFrame } from "../labs/binary-star.mjs";
import { beatInput } from "./experiment-input.mjs";
import { instrumentPlan, instrumentBody } from "./instrument-lesson.mjs";
import { conceptLab, buildConceptArtifact } from "./concept-lab.mjs";
import { stageCompiler } from "../labs/stage-model.mjs";
import { evaluate } from "../physics-mcp/service.mjs";
import { sliceModel } from "../labs/slice.mjs";
import { slitSweep } from "../shared/instrument-scenes.mjs";
import { lessonTargets } from "../shared/canvas-lesson.mjs";
import { lightReadings } from "../physics-mcp/studio/light.mjs";

const close=(actual,expected)=>assert.ok(Math.abs(actual-expected)<1e-8,actual+" vs "+expected);

test("沿法线平移的反例在同一截面族中可重放，边数不变时面积仍能增加",()=>{
  for(const q of [
    "长方体尺寸8×6×5厘米。方位角为30度，倾角40度，平移截面，面积变化和边数有何关系？",
    "倾角27度的截面扫过正方体，面积越大，边越多吗？画出来。",
    "长方体截面平移时边数增加和面积变大是否一定同步？",
    "长方体尺寸8×6×5厘米。方位角为90度，倾角40度，平移截面，面积变化和边数有何关系？",
  ]){
    const lab=conceptLab(q);
    const [start,end]=lab.input.areaComparison.map(position=>sliceModel({...lab.defaults,position}));
    assert.equal(start.readings.vertices,end.readings.vertices);
    assert.ok(end.readings.area>start.readings.area);
    assert.match(lab.opening,/边数不一定增加/);
    for(const state of [start,end]){
      const pts=state.flat;
      const area=pts.reduce((sum,[x,y],i)=>{
        const [u,v]=pts[(i+1)%pts.length];
        return sum+x*v-y*u;
      },0);
      close(Math.abs(area)/2,state.readings.area);
      assert.ok(lab.opening.includes(String(Number(state.readings.area.toPrecision(5)))));
    }
  }
  const horizontal=conceptLab("平移长方体的水平截面，面积和边数怎么变化？");
  assert.match(horizontal.opening,/全等的矩形/);
  assert.equal(horizontal.input.areaComparison,undefined);
});

test("双缝比较按原题波长、缝距和屏距生成可复算的亮纹位置",()=>{
  for(const [q,wavelengths,gaps] of [
    ["双缝干涉，固定屏距，用蓝光与红光做比较，缝距减小会有什么变化？",[470,650,650],[.2,.2,.1]],
    ["红光和绿光照双缝，缝距增大时干涉条纹怎么变？",[650,530,530],[.2,.2,.4]],
    ["双缝实验，把缝距减半，重新观察条纹。",[550,550],[.2,.1]],
    ["双缝干涉，缝距0.35mm，屏距1.4m，从440nm换成630nm，条纹间距怎样改变？",[440,630],[.35,.35]],
  ]){
    const {scene,defaults}=evaluate(instrumentPlan(q).args);
    const stages=slitSweep(scene),body=instrumentBody(scene);
    assert.deepEqual(stages.map(s=>s.wavelength),wavelengths);
    assert.deepEqual(stages.map(s=>s.separation),gaps);
    assert.deepEqual(lessonTargets(scene).map(t=>t.action.key),stages.map(s=>s.key));
    assert.doesNotMatch(body,/路径标记|累积一千/);
    for(const stage of stages){
      const probe=stage.wavelength*defaults.distance/(1000*stage.separation);
      const measured=lightReadings({...defaults,...stage,probe});
      close(measured.spacing,probe);
      close(measured.intensity,1);
      assert.ok(body.includes(Number(probe.toPrecision(5))+" mm"));
    }
  }
  assert.equal(instrumentPlan("双缝干涉，从400nm换到1000nm，演示亮纹间距"),undefined);
  assert.equal(instrumentPlan("双缝干涉，从400nm换到450nm，再换为550nm，演示亮纹间距"),undefined);
});

test("相对质量可选择演示尺度，间距和视角改变后轨道速率比保持不变",()=>{
  for(const [text,ratio] of [["质量比三比二",1.5],["质量比为 1∶8",1/8],
    ["B星和A星的质量比为 6:2",1/3],["m_A/m_B=1.2/0.8",1.5],["质量比 35：7",5]]){
    const scene=conceptLab("双星系统"+text+"，间距2.6 AU，怎么绕质心运动？");
    assert.equal(scene?.kind,"binaryStar",text);
    assert.match(scene.opening,/不能确定绝对速率/);
    close(scene.defaults.separation,2.6);
    assert.equal(buildConceptArtifact(scene).verification.ok,true);
    for(const separation of [.1,.7,3.2,5])for(const inclination of [0,40,90]){
      const f=binaryFrame({...scene.defaults,separation,inclination});
      close(f.speedRatio,1/ratio);
      close(f.speedA/f.speedB,f.speedRatio);
      close(f.radiusA/f.radiusB,f.speedRatio);
    }
  }
  const prior=binaryStarLesson("双星轨道间距1.3AU，质量比7:5");
  const next=binaryStarLesson("质量比改为5:7",prior);
  assert.equal(next.defaults.separation,1.3);
  close(binaryFrame(next.defaults).speedRatio,7/5);
  for(const text of ["0:2","1:0","9:1","1:2，A星质量是4倍太阳质量","1:3，求公转周期","1:3，偏心率0.2"])
    assert.equal(binaryStarLesson("双星系统质量比为"+text),null,text);
});

test("双星总质量份额和质量之比含义不同，保留次序并用质心和速度核对",()=>{
  const prompt=clause=>"两颗恒星在转，"+clause+"。画出共同质心和两颗星的圆轨迹，哪颗线速度大？";
  for(const [text,a,b] of [
    ["质量分别占系统总质量的四分之一和四分之三",1,3],
    ["两星质量占比分别为 ¼、¾",1,3],
    ["两星质量分别占总质量的百分之四十与百分之六十",2,3],
    ["A 星占系统总质量的 30%，B 星占 70％",3,7],
    ["B、A 的质量分别占总质量的 2/5 和 3/5",3,2],
    ["B星占总质量的三分之一",2,1],
    ["A星占总质量的七成，B星占三成",7,3],
    ["两颗星质量各占一半",1,1],
    ["两颗恒星质量相同",1,1],
    ["质量比 1/4",1,4],
  ]){
    const scene=conceptLab(prompt(text));
    assert.equal(scene?.kind,"binaryStar",text);
    const {massA,massB}=scene.defaults;
    close(massA/(massA+massB),a/(a+b));
    const frame=binaryFrame(scene.defaults);
    close(frame.speedRatio,b/a);
    close(frame.radiusA/frame.radiusB,b/a);
    assert.ok(scene.opening.includes(a===b?"线速度大小相等":(a<b?"A":"B")+" 星较轻"),text);
    if(b===3&&a===1)assert.match(scene.opening,/25% 和 75%。A 星较轻.*是 B 星的 3 倍/);
    assert.ok(buildConceptArtifact(scene).verification.ok);
  }
  for(const text of ["质量分别占总质量的四分之一和一半","质量分别占60%和50%","质量分别占5%和95%",
    "质量分别占1/0和3/4","质量占比分别为零分之一和四分之一","质量占比为一成和九成",
    "质量分别占1/3和2/3，A星为1倍太阳质量","A星占25%，A星又占75%","轨道距离是原来的三分之一","质量相同又分别占总质量的80%和20%",
    "质量分别占30%、70%，且倾角为未给出的四分之一"]){
    assert.equal(binaryStarLesson(prompt(text)),null,text);
  }
});

test("音叉频差与观测强弱次数分开读取，未知或矛盾的读数交回模型",()=>{
  const q="音叉频率为 0.525 kHz 与 530 Hz，画叠加波形，每秒出现5次强弱交替。";
  assert.deepEqual(conceptLab(q).defaults,{f1:525,f2:530,detail:0});
  assert.equal(beatInput(q.replace("5次","6次")),null);
  assert.equal(beatInput("音叉每秒听见4次强音，求它们频率"),null);
  assert.equal(beatInput("两个音叉一个是200 Hz，每秒听出4次强弱变化"),null);
  assert.deepEqual(beatInput("一秒内有3次起伏，音叉是528与531赫兹"),[528,531]);
});

test("光电管按光子能量与逸出功比较，电流表只作定性判断",()=>{
  const q="光电管阴极的逸出功为2.8 eV，用光子能量2.4 eV的光，增强光强电流表指针是否有偏转？";
  const {args}=instrumentPlan(q);
  for(const brightness of [5,50,100]){
    const actual=evaluate({...args,parameters:{...args.parameters,brightness}});
    close(actual.measurements.photon,2.4);
    assert.equal(actual.measurements.collected,0);
    assert.match(instrumentBody(actual.scene),/电流表仍为零/);
  }
  for(const query of ["电流表读数有多大","求电流表是否偏转和电流大小","电流表内阻是否有变化"])
    assert.equal(instrumentPlan(q.replace("电流表指针是否有偏转",query)),undefined,query);
});

test("平面机械臂按两段长度和基坐标求双分支、奇异姿态和不可达偏差",()=>{
  const q="机械臂，基座在(2,1)厘米，杆长为3厘米和40毫米。求末端到(5,5)和(10,1)两组姿态。";
  const scene=conceptLab(q);
  assert.equal(scene?.kind,"dynamicScene");
  assert.deepEqual(scene.input.chain.lengths,[3,4]);
  assert.deepEqual(scene.input.chain.origin,[2,1]);
  assert.match(scene.steps[0][2],/肘点在 \(5, 1\).*转过 90°/);
  assert.match(scene.steps[1][2],/转过 -90°/);
  assert.match(scene.steps[2][2],/不可达/);
  assert.equal(buildConceptArtifact(scene).verification.ok,true);
  const model=stageCompiler(scene.input);
  for(const branch of [0,1]){
    const {points:{J,T,O,K},measurements:m}=model.frame({...scene.defaults,branch});
    for(const joint of [J,K]){
      close(Math.hypot(joint.x-O.x,joint.y-O.y),3);
      close(Math.hypot(joint.x-T.x,joint.y-T.y),4);
    }
    close(m.residual,0);
    close(Math.abs(m.jointAngle),90);
  }
  for(const [gx,gap] of [[9,0],[10,1],[2,1],[3,0]])
    close(model.frame({...scene.defaults,gx,gy:1}).measurements.residual,gap);
  assert.match(conceptLab("平面机械臂两杆长4和4，末端到(0,0)有几种姿态？").opening,/任意转动/);
  for(const extra of ["关节限位","求力矩","末端速度","三维模型","第三段长5cm"])
    assert.equal(conceptLab(q+extra),null,extra);
});
