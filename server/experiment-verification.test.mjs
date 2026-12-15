import test from "node:test";
import assert from "node:assert/strict";
import { evaluateMath } from "../math-mcp/service.mjs";
import { evaluate as evaluatePhysics } from "../physics-mcp/service.mjs";
import { lightDefaults,lightReadings } from "../physics-mcp/studio/light.mjs";
import { boxSection } from "../math-mcp/geometry.mjs";
import { rollingRaceReadings } from "../labs/rolling-race.mjs";
import { linkageSolver } from "../labs/linkage.mjs";
import { ions } from "../labs/neutralization.mjs";
import { sortingTrace } from "../labs/sorting.mjs";
import { sliceModel } from "../labs/slice.mjs";
import { buildConceptArtifact,refreshConceptView,conceptLab } from "./concept-lab.mjs";
import { verifyExperiment,verifyToolExperiment } from "./experiment-verification.mjs";
import { verifyConcept,livePhysics,liveLinkage,liveConcept } from "./experiment-probes.mjs";

function pass(r) {
  assert.equal(r.ok,true,JSON.stringify(r));
  assert.equal(r.checked,true,JSON.stringify(r));
  assert.ok(r.version&&r.scope&&r.rules.length);
}
function fail(r) {
  assert.equal(r.ok,false,JSON.stringify(r));
  assert.equal(r.checked,false);
  assert.ok(r.issues[0].message&&r.issues[0].code);
}
test("圆盘与薄环的纯滚动、光滑、摩擦不足和到达后定格分别按各自假设复核",()=>{
  const kind="rollingRace";
  for(const bodies of [["disk","ring"],["ring","sphere","disk"]]){
    for(const options of [{},{smooth:true},{staticFriction:.1},{staticFriction:.5}]){
      const input={bodies,...options};
      for(const raceProgress of [0,42,90,100]){
        const parameters={slopeLength:4,slopeAngle:30,wheelRadius:.1,accelG:9.8,raceProgress};
        const measurements=rollingRaceReadings(parameters,input);
        const verify=()=>verifyExperiment({kind,input,parameters,measurements});
        pass(verify());
        if(measurements.blocked)measurements.raceTime=1;
        else {
          measurements.distanceGap+=.1;
          fail(verify());
          measurements.distanceGap-=.1;
          measurements.bodies[1].rotation+=.005;
        }
        fail(verify());
        pass(verifyConcept({kind,input,defaults:parameters}));
      }
    }
  }
});

test("四杆和滑块在整周、换向处都检查杆长、分支与销的相对速度",()=>{
  const kind="linkage";
  for(const input of [{mechanism:"rocker",ground:12,arm:6.8},{mechanism:"slider"}]){
    for(const rpm of [3,12,30])for(const radius of [1.5,3.5,4.5]){
      const parameters={angle:83,radius,rpm,rod:12};
      const r=verifyConcept({kind,input,defaults:parameters});
      pass(r);
      assert.ok(r.samples>=24);
      const measurements=liveLinkage(input,parameters);
      assert.deepEqual(measurements,linkageSolver(input,parameters).at(parameters.angle).readings);
      measurements[input.mechanism==="slider"?"speed":"swingSpeed"]+=.1;
      fail(verifyExperiment({kind,input,measurements,parameters}));
    }
  }
});

test("定积分与几何面积独立求积，倒置区间保留同一画面采样位置",()=>{
  for(const expression of ["x^2-1","sin(x)","x^3","abs(x-.27)","exp(x)"]){
    for(const [a,b] of [[-2,2],[2,-2],[1,1],[.1,2.4]]) for(const sample of [0,1,2]) {
      const data=evaluateMath({type:"calculus",inputs:{mode:"integral",expression},parameters:{a,b,sample,n:13}});
      const verify=()=>verifyToolExperiment("math",data);
      pass(verify());
      if(data.signedRegions?.length){
        const original=structuredClone(data.signedRegions);
        data.signedRegions[0].area+=.1;
        fail(verify());
        data.signedRegions=original;
      }
      for(const field of ["integral","positive","negative","geometricArea","riemann","areaGap","error"]){
        const saved=data.measurements[field];
        data.measurements[field]=saved+.1;
        fail(verify());
        data.measurements[field]=saved;
      }
    }
  }
});

test("跨越极点不把矩形和宣称为积分，未知场景不显示通过",()=>{
  const data=evaluateMath({type:"calculus",inputs:{mode:"integral",expression:"1/x"},parameters:{a:-1,b:1}});
  const skipped=verifyToolExperiment("math",data);
  assert.equal(skipped.checked,false);
  assert.equal(skipped.ok,true);
  assert.match(skipped.scope,/未确认/);
  data.measurements.integral=0;
  fail(verifyToolExperiment("math",data));
  assert.equal(verifyExperiment({kind:"unmodelled"}).checked,false);
  assert.equal(verifyToolExperiment("third-party",data),undefined);
});

test("截平面遍历不同主轴、共面、退化点、线段、六边形；拒绝乱序顶点及错面积",()=>{
  for(const [nx,ny,nz] of [[1,1,1],[-1,2,3],[1,0,1],[0,0,1],[0,-1,0],[3,2,.6]]){
    for(const offset of [-10,0,1,1.5,2,3,5]){
      const parameters={width:1,depth:1,height:1,nx,ny,nz,offset};
      const {section,measurements}=boxSection(parameters);
      const verify=()=>verifyExperiment({kind:"solid_section",parameters,measurements,section});
      pass(verify());
      if(section.length>3) {
        section.reverse();
        pass(verify());
        [section[1],section[2]]=[section[2],section[1]];
        fail(verify());
      }
    }
  }
  const data=evaluateMath({type:"solid_section",parameters:{width:1,depth:1,height:1,nx:1,ny:1,nz:1,offset:1.5}});
  pass(verifyToolExperiment("math",data));
  data.measurements.sectionArea+=.1;
  fail(verifyToolExperiment("math",data));
  for(const azimuth of [-140,0,45,90,130])for(const tilt of [0,51,90]){
    const parameters={azimuth,tilt,length:5,width:3,height:4,position:35};
    const {readings,points}=sliceModel(parameters);
    pass(verifyConcept({kind:"slice",defaults:parameters,input:{}}));
    readings.perimeter+=.1;
    fail(verifyExperiment({kind:"slice",measurements:readings,parameters,section:points}));
  }
});

test("光学台独立区分相干、正交标记与遮缝，光子能量不随通量改变",()=>{
  for(const kind of ["double_slit","photoelectric"]) {
    const cases=kind==="double_slit"?[{}, {marked:1}, {blocked:1},{blocked:2,slitWidth:.04}]:
      [{frequency:2},{frequency:7,brightness:0},{frequency:7,reverse:2},{frequency:7,brightness:60}];
    for(const setup of cases)for(const probe of [-2,0,.5,2]){
      const parameters=lightDefaults({type:kind,parameters:{...setup,probe,distance:1,wavelength:500,separation:.5}});
      const measurements=lightReadings(parameters);
      pass(verifyExperiment({kind,measurements,parameters}));
      measurements[kind==="double_slit"?"intensity":"photon"]+=.1;
      fail(verifyExperiment({kind,measurements,parameters}));
    }
  }
});

test("复核实际 MCP 首帧和事件样本，故意破坏末次读数不会继续发布",()=>{
  for(const [type,parameters,key] of [
    ["double_slit",{wavelength:500,separation:.5,distance:1,work:2,frequency:7,panel:2},"intensity"],
    ["photoelectric",{frequency:2,work:2},"photon"],
    ["coupled_spring_collision",{massRatio:1/11,stiffness:3},"vs"],
    ["spring_oscillator",{mass:1,stiffness:10,displacement:.3,vertical:1,velocity:1},"elasticForce"],
    ["magnetic",{speed:2,mass:1,charge:1,field:-2,turnAngle:30},"vx"],
    ["projectile",{height:3,vx:4,vy:-2},"speed"],
    ["refraction",{n1:1.5,n2:1,angle:60},"critical"],
    ["gas",{pressure:100000,volume:.8,ratio:.5,gamma:1.4},"adiabatic"],
    ["wave",{wavelength:1,frequency:3,amplitude:1,x:.25},"particleVelocity"],
    ["circuit",{voltage:6,r1:1,r2:2,ammeter:.2,voltmeter:100,sourceResistance:1},"total"],
  ]){
    for(const output of ["canvas","compute"]){
      const data=evaluatePhysics({type,parameters,output});
      const initial=structuredClone(data.scene);
      const r=verifyToolExperiment("physics",data);
      pass(r);
      assert.deepEqual(data.scene,initial);
      if(!["double_slit","photoelectric"].includes(type)){
        const final=livePhysics(type,data.scene,parameters,data.samples.at(-1).t);
        assert.equal(final[key],data.samples.at(-1)[key]);
        pass(verifyExperiment({kind:type,parameters,measurements:final}));
        assert.throws(()=>livePhysics(type,data.scene,parameters,data.duration+1),RangeError);
      }
      data.samples.at(-1)[key]+=.05;
      const invalid=verifyToolExperiment("physics",data);
      fail(invalid);
      assert.equal(invalid.probe,r.samples);
    }
  }
});

test("酸碱滴定用电荷平衡反推，排序逐步检查元素、计数和稳定性",()=>{
  for(const acid of [true,false])for(const addedVolume of [0,24.99,25,25.01,50]){
    const measurements=ions(addedVolume,acid);
    const verify=()=>verifyExperiment({kind:"neutralization",parameters:{addedVolume},input:{acid},measurements});
    pass(verify());measurements.pH+=.01;fail(verify());
  }
  for(const algorithm of ["bubble","insertion","selection"]) for(const descending of [true,false]){
    const input={algorithm,values:[3,2,3,1,2],descending};
    const measurements=sortingTrace(input);
    const verify=()=>verifyExperiment({kind:"sorting",input,measurements});
    pass(verify());measurements.frames[1].order[1]=0;fail(verify());
  }
});

test("生成时记录复核版本和探针数量，异常状态不发布，旧页面不还原错误图解",()=>{
  const lab={kind:"neutralization",title:"中和",defaults:{addedVolume:24},input:{acid:true},quantities:{}};
  const a=buildConceptArtifact(lab);
  pass(a.scene.verification);
  assert.equal(a.scene.verification.samples,6);
  lab.defaults.addedVolume=-10;
  assert.throws(()=>buildConceptArtifact(lab),e=>e.code==="SCENE_VERIFICATION_FAILED"&&!e.verification.ok);
  const refreshed=refreshConceptView('<script type="application/json" id="lab-data">'+JSON.stringify(lab)+'</script>');
  assert.match(refreshed,/已停用/);
  assert.doesNotMatch(refreshed,/script/);
  const fake={kind:"workshop",input:{audit:{frames:999},actors:[],frames:[],links:[]}};
  fail(verifyConcept(fake));
});

test("MCP 生成入口拒发数据不一致的图、参数、答案与模型提示，仍可修正重试",async t=>{
  const {connectTools}=await import("./tools.mjs");
  const data=evaluateMath({type:"solid_section",parameters:{width:1,depth:1,height:1,nx:1,ny:1,nz:1,offset:1.5}});
  let corrupt=true;
  t.mock.method(globalThis,"fetch",async(_url,init)=>{
    const {id,method}=JSON.parse(init.body);
    if(method==="notifications/initialized")return new Response(null,{status:202});
    const clone=structuredClone(data);
    if(corrupt)clone.section[0]=[1,1,1];
    const result=method==="initialize"?{
      protocolVersion:"2025-03-26",capabilities:{tools:{}},serverInfo:{name:"test",version:"1"},
    }:method==="tools/list"?{tools:[{name:"math_build",inputSchema:{type:"object"}}]}:{
      content:[],structuredContent:{...clone,html:"<main>模型输出</main>",summary:"模型输出",explanation:"模型输出"},
    };
    return Response.json({id,jsonrpc:"2.0",result});
  });
  const tools=await connectTools([{id:"math",url:"http://127.0.0.1:0/mcp"}]);
  try{
    const request={server:"math",name:"math_build",arguments:{}};
    const blocked=await tools.call(request);
    fail(blocked.verification);
    assert.equal(blocked.status,"needs_clarification");
    assert.equal(blocked.html,null);
    assert.equal(blocked.scene,null);
    assert.equal(blocked.verified,undefined);
    assert.doesNotMatch(JSON.stringify(blocked),/模型输出/);
    corrupt=false;
    const passed=await tools.call(request);
    pass(passed.verification);
    assert.ok(passed.html);
    assert.deepEqual(passed.scene,data.scene);
  }finally{await tools.close();}
});

test("光具座按圆孔通光面积与近轴光路复核，不把无穷远像写成有限读数",()=>{
  const kind="opticalBench";
  for(const gap of [6,10,12,18-1e-8,18,18+1e-8,24]){
    const input={mode:"pair"},parameters={focal:10,focal2:8,gap};
    pass(verifyConcept({kind,input,defaults:parameters}));
    const state={kind,input,parameters,...liveConcept(kind,input,parameters)};
    pass(verifyExperiment(state));
    state.measurements.imageDistance=1;
    fail(verifyExperiment(state));
  }
  for(const blocked of [0,25,50,95,99.99999,100])for(const objectDistance of [5,10,20]){
    const input={mode:"aperture"},parameters={focal:10,objectDistance,blocked};
    const state={kind,input,parameters,...liveConcept(kind,input,parameters)};
    pass(verifyExperiment(state));
    state.measurements.transmission+=.1;
    fail(verifyExperiment(state));
  }
});

test("有丝、减数和两者对照按阶段复核，拒绝提前分胞、重复复制和步骤错配",()=>{
  for(const q of ["人体的有丝分裂","2n=24 时的减数分裂","有丝和减数分裂有什么区别？"]){
    const lab=conceptLab(q);
    assert.equal(lab.kind,"division");
    const {input,kind}=lab;
    const r=verifyConcept(lab);
    pass(r);
    assert.equal(r.samples,input.phases?.length??6);
    for(let step=0;step<r.samples;step++){
      const parameters={step};
      for(const field of ["chromosomes","centromeres","dna","cells"]){
        const data=liveConcept(kind,input,parameters);
        data.measurements[input.mode??"mitosis"][field]++;
        fail(verifyExperiment({kind,input,parameters,...data}));
      }
    }
    if(input.mode){
      input.phases[4].anchor=1;
      fail(verifyConcept(lab));
    }
  }
});

test("Transformer 三种架构逐头逐行检查教学矩阵，未来词泄漏、权重偏移和错输出均检出",()=>{
  for(const q of ["讲解 Transformer 的架构","GPT 怎么生成一句话？","BERT 的结构是什么？"]){
    const lab=conceptLab(q);
    assert.equal(lab.kind,"transformer");
    const {kind,input,defaults:parameters}=lab;
    const result=verifyConcept(lab);
    pass(result);
    assert.ok(result.samples>=7);
    for(const change of [
      rows=>rows[1].value[0]+=.1,
      rows=>rows[1].weights[0]+=.01,
      rows=>rows[3].scores[0]+=.1,
      rows=>rows[1].K=rows[1].K.slice(1),
    ]){
      const data=liveConcept(kind,input,parameters);
      change(data.measurements.rows);
      fail(verifyExperiment({kind,input,parameters,...data}));
    }
    if(input.variant!=="encoder"){
      const masked={...parameters,mode:1,mask:1,head:1,scale:0};
      const data=liveConcept(kind,input,masked);
      data.measurements.rows[0].weights[3]=.01;
      fail(verifyExperiment({kind,input,parameters:masked,...data}));
    }
  }
});
