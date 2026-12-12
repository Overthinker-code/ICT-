import test from "node:test";
import assert from "node:assert/strict";
import {inspectWorkshop,workshopIntent,workshopSnapshot} from "./workshop.mjs";
import {frameAt,labelPlacement,projectHandle} from "../labs/workshop.mjs";
import {buildConceptArtifact,conceptLesson,conceptLab,readConceptScene,refreshConceptView,conceptSource} from "./concept-lab.mjs";
import {instrumentPlan} from "./instrument-lesson.mjs";
import {deriveObservation} from "./scene-observation.mjs";
import {fluidState} from "../labs/fluids.mjs";
import {frameValues} from "../labs/reference-frames.mjs";
import {localMathLesson} from "../local-math.mjs";

function apparatus(){
  return {
    layout:"workshop",title:"水面上的浮标",opening:"水面上升，浮标升高。",
    actors:[{label:"水槽",shape:"vessel",at:[48,34,76,40,0,25]},
      {label:"浮标",shape:"boat",at:[23,45,8,4,0,0]},
      {label:"标记",shape:"ball",at:[24,44,5,5,0,0]}],
    links:[{kind:"dash",from:"浮标",to:"标记"}],
    steps:[
      {label:"水位低",focus:"水槽",move:[],text:"测量初始高度。"},
      {label:"进水",focus:"浮标",move:[["水槽",48,34,76,40,0,75],["标记",24,24,5,5,0,0]],text:"水位升高。"},
      {label:"放水",focus:"标记",move:[["水槽",48,34,76,40,0,25],["标记",24,44,5,5,0,0]],text:"落回起点。"}
    ]
  };
}
const near=(a,b,e=1e-8)=>assert.ok(Math.abs(a-b)<e,a+" != "+b);

test("A named animation binds by identity even if the model reorders or inserts actors",()=>{
  const raw=apparatus();
  raw.actors.reverse();
  const {lab}=inspectWorkshop(raw);
  const {frames,links}=lab.input;
  assert.deepEqual(links,[{kind:"dash",from:2,to:1}]);
  assert.equal(frames[0].focus,2);
  assert.deepEqual(frames[1].poses[2],[48,34,76,40,0,75]);
  assert.equal(frames[1].poses[0][1],24);
  for(let p=0;p<=100;p++){
    const [dot,boat,vessel]=frameAt(frames,p).poses;
    near(boat[1]+boat[3]*.24,54-vessel[5]*.4);
    near(dot[1],54-vessel[5]*.4);
  }
  const spec=buildConceptArtifact(lab);
  const recorded=readConceptScene(refreshConceptView(conceptSource(spec.html)));
  assert.deepEqual(recorded.input,lab.input);
  const lesson=conceptLesson(lab,"z");
  assert.deepEqual(lesson.steps.map(s=>s.actions[0].key),["scene0","scene1","scene2"]);
  assert.equal(workshopSnapshot(recorded,{progress:50,selected:1}).focus,"标记");
  assert.equal(workshopSnapshot(recorded,{progress:Infinity,selected:-4}).focus,"水槽");
  assert.deepEqual(workshopSnapshot(recorded,{progress:35}).between,["水位低","进水"]);
});

test("A dragged object can be scrubbed back on either leg of a return path",()=>{
  const {frames}=inspectWorkshop(apparatus()).lab.input;
  near(projectHandle(frames,2,24,34,11),25);
  near(projectHandle(frames,2,24,34,82),75);
  assert.equal(projectHandle(frames,0,50,37,25),null);
  assert.equal(frameAt(frames,NaN).index,0);
  assert.equal(frameAt(frames,102).index,2);
});

test("Unsafe, ambiguous, invisible or displaced scenes never enter the renderer",()=>{
  for(const alter of [
    x=>x.title="<script>alert(1)</script>", x=>x.actors[1].label="水槽",
    x=>x.steps[1].move.push([...x.steps[1].move[0]]), x=>x.steps[1].focus="未知物件",
    x=>x.actors[1].at[0]=999,x=>x.actors[0].shape="svg",x=>x.actors[2].at[3]=NaN,
    x=>x.steps[2].move=[["水槽",31,34,3,2,0,45]], x=>x.steps[1].move=[[0,20,20,4,4,0,0]],
    x=>x.steps.forEach(s=>s.move=[]),x=>x.links[0].to=9,
    x=>x.steps.forEach((s,i)=>s.move=[["标记",24,44,5,5,0,i*3]])
  ]){
    const raw=apparatus();alter(raw);
    const result=inspectWorkshop(raw);assert.ok(!result.lab&&result.error,String(alter));
  }
  const raw=apparatus();raw.html="<iframe>";raw.actors[1].handler="untrusted()";
  assert.doesNotMatch(JSON.stringify(inspectWorkshop(raw)),/iframe|handler|untrusted/);
});

test("Diaphragms seal a container and do not acquire a fictitious spring or air pipe",()=>{
  const spec=apparatus();
  spec.actors=[{label:"瓶身",shape:"bottle",at:[50,26,32,40,0,0]},
    {label:"橡胶膜",shape:"surface",at:[50,46,32,2,0,0]},
    {label:"气球",shape:"balloon",at:[50,23,8,9,0,0]}];
  spec.links=[{kind:"spring",from:1,to:2},{kind:"pipe",from:2,to:3}];
  spec.steps.forEach((s,i)=>{s.focus=2;s.move=[[2,50,46+i*3,32,2,0,0]];});
  const {actors,links}=inspectWorkshop(spec,"解释橡胶膜移动").lab.input;
  assert.equal(actors[1].rim,0);assert.equal(actors[2].inlet,0);assert.equal(links.length,0);
});
test("Floating captions stay on canvas and move away from adjacent objects",()=>{
  const items=[[50,30,30,25,0],[50,9,30,12,0],[50,51,30,12,0]];
  const p=labelPlacement(items,0,25,6);
  assert.ok(Math.abs(p.pos-50)>27);
  for(const a of [0,45,90,130,230]){
    const {pos,py}=labelPlacement([[5,58,11,5,a]],0,28,6);
    assert.ok(pos>=14&&pos<=86&&py>=3&&py<=57);
  }
});
test("Visual intent respects text-only, maths, data, software and creative work",()=>{
  for(const q of ["解释图中的机构，先告诉我缺什么信息","我只用文字，讲一讲活塞为啥回弹","演示一个加速度为5的系统","给我写一首关于机械运动的诗","求定积分，画图演示","用架构图演示注意力机制","图解每周存款的余额变化"])
    assert.equal(workshopIntent(q),false,q);
  for(const q of ["为什么敲鼓时米粒会跳？画个动态过程。","Show me how does a water pump work","能展示里面的敲击机构吗？","演示种子怎样生根"])
    assert.equal(workshopIntent(q),true,q);
});

test("Apertures, return forces, sampling and projected coordinates select an actual apparatus",()=>{
  assert.equal(instrumentPlan("注射器里的气体被压缩，为什么活塞松手会回弹？")?.args.type,"piston");
  assert.equal(instrumentPlan("敞开针筒开口，为什么活塞没有回弹？"),undefined);
  const q="画一个单位圆，让我拖动圆周上的点，看看正弦余弦怎样投影到两条轴上？";
  assert.equal(localMathLesson(q).value,30);assert.match(localMathLesson(q).text,/有向坐标/);
  for(const extra of ["还有30弧度","证明正弦平方公式","求出极坐标","只用文字","比较两个三角形"])
    assert.equal(localMathLesson(q+extra),null);
  assert.equal(localMathLesson("用单位圆展示-87°的正弦").value,-87);
  for(const [question,kind] of [
    ["演示一下普通液体温度计，为什么受热液柱上升？","expansion"],
    ["水下抬头看天空为什么是一个圆形窗口？能解释全反射吗？","windowLab"],
    ["汽车雨刷是怎样把旋转转成来回摆动的？","linkage"],
    ["多次扔骰子的平均值为什么越来越像钟形？能调样本量，观察分布吗？","sampling"]
  ]){
    const lab=conceptLab(question);
    assert.equal(lab?.kind,kind,question);
    assert.ok(Object.keys(deriveObservation(lab,{})).length>1);
  }
});

test("Unequal vessels conserve volume at each step; lock floats without a head jump; siphon can stop",()=>{
  for(const areaRatio of [.5,1,1.7,3]){
    for(let progress=0;progress<=100;progress++){
      const {leftNow,rightNow}=fluidState({mode:"communicating"},{areaRatio,progress,leftLevel:44,rightLevel:11});
      near(leftNow+areaRatio*rightNow,44+11*areaRatio);
      if(progress===100)assert.equal(leftNow,rightNow);
      const lock=fluidState({mode:"lock"},{low:2,high:7,progress});
      near(lock.chamber,2+lock.gain);
      if(progress<=33)near(lock.chamber,2);
      if(progress>=69)near(lock.chamber,7);
    }
  }
  const lab=conceptLab("演示一下虹吸，抬高出水口会怎样？");
  near(deriveObservation(lab,{outlet:30}).flowSpeed,Math.sqrt(3.92));
  for(const config of [{outlet:50},{outlet:57},{primed:0}])assert.equal(deriveObservation(lab,config).flowSpeed,0);
});
test("Lift readings, sign changes and rolling point velocities come from the same trajectory",()=>{
  for(const upward of [0,1]){
    const dir=upward?1:-1;
    for(let i=0;i<=100;i++){
      const lift=frameValues({mode:"lift"},{progress:i,personMass:60,liftAccel:2,upward});
      near(lift.support,60*(9.8+(i<25?2:i<75?0:i<100?-2:0)*dir));
      if(i===100){near(lift.speedY,0);near(lift.travel,dir*13.5);}
    }
  }
  const wheel=progress=>frameValues({mode:"wheel"},{progress,markRadius:1,wheelRadius:2});
  near(wheel(0).speedRatio,0);near(wheel(50).speedRatio,2);
  near(wheel(50).pointY,4);near(wheel(100).pointX,4*Math.PI);
  near(frameValues({mode:"disk"},{progress:50,angularRate:0}).rotatingY,0);
});

test("Use the requested mass, magnitude, direction and gravity; never invent missing data",()=>{
  const lab=conceptLab("质量65 kg的人站在加速上升的电梯里，加速度为2 m/s²，g=10 m/s²，求秤的示数并演示。");
  assert.equal(lab?.kind,"referenceFrames");assert.match(lab.opening,/780 N/);
  assert.equal(deriveObservation(lab,{progress:50}).support,650);
  assert.equal(deriveObservation(lab,{progress:83}).support,520);
  const down=conceptLab("电梯向下减速，加速度大小1.5 m/s²，体重秤上的人70 kg，g=9.8，画图看看支持力。");
  assert.equal(deriveObservation(down,{progress:87}).support,791);
  for(const q of ["电梯里的秤示数为600 N，求质量。","电梯上行，加速度为2m/s²，秤示数是多少？",
    "电梯里的秤示数是多少？已知60kg，先以1m/s²加速上升再以2m/s²减速。"])
    assert.notEqual(conceptLab(q)?.kind,"referenceFrames");
  assert.equal(conceptLab("为什么离路灯越远人影越长？用相似三角形演示一下。").kind,"projection");
  assert.equal(conceptLab("两支液体温度计只是毛细管粗细不一样，升高相同温度后为什么读数都一样？演示给我看。").kind,"expansion");
});
test("A growing tip remains attached while the viewport and the rest of the parts scale together",()=>{
  const raw=apparatus();
  raw.actors=[{label:"种子",shape:"seed",at:[25,37,9,8,0,0]},
    {label:"胚根",shape:"rod",at:[23,43,3,9,0,20]},
    {label:"幼芽",shape:"stem",at:[27,31,4,6,0,0]}];
  raw.links=[];
  raw.steps.forEach((s,i)=>{
    s.focus=i+1;s.move=i===1?[["胚根",27,53,3,25,0,90]]:i===2?[["幼芽",22,24,3,22,0,90]]:[];
  });
  const {frames}=inspectWorkshop(raw).lab.input;
  for(let i=0;i<=100;i++){
    const [seed,root,stem]=frameAt(frames,i).poses;
    near(seed[0],root[0]);near(seed[0],stem[0]);
    near(root[1]-root[3]/2,seed[1]+seed[3]*.24,.002);
    near(stem[1]+stem[3]/2,seed[1]-seed[3]*.24,.002);
    assert.ok(root[1]+root[3]/2<=60.001);
  }
});
test("Motion stops at the wheel, and static arch forces follow the stones",()=>{
  const raw=apparatus();raw.links=[];
  raw.actors=[{label:"轮圈",shape:"wheel",at:[48,30,26,26,0,0]},
    {label:"左刹车片",shape:"block",at:[25,30,5,8,0,0]},
    {label:"右刹车片",shape:"block",at:[71,30,5,8,0,0]}];
  raw.steps.forEach((s,i)=>{s.label=["开始","夹紧","释放"][i];s.focus=i+1;s.move=[[2,25+3*i,30,5,8,0,0]];});
  const {frames}=inspectWorkshop(raw).lab.input;
  for(let i=0;i<=100;i++){
    const [wheel,left,right]=frameAt(frames,i).poses;
    const d=wheel[0]-wheel[2]/2-left[0]-left[2]/2;
    assert.ok(d>=-1e-6);near(d,right[0]-right[2]/2-wheel[0]-wheel[2]/2);
    if(i===50)near(d,0);
  }
  raw.actors=[{label:"拱圈",shape:"arc",at:[50,28,52,26,0,0]},
    {label:"左桥台",shape:"block",at:[19,44,10,8,0,0]},
    {label:"右桥台",shape:"block",at:[81,44,10,8,0,0]}];
  raw.links=[{from:2,to:3,kind:"force"}];raw.steps.forEach(s=>s.move=[]);
  const arch=inspectWorkshop(raw).lab.input;
  assert.deepEqual(arch.links,[]);assert.ok(arch.actors[0].masonry);
  assert.equal(arch.frames[0].poses[0][2],62);
});
