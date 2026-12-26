import assert from "node:assert/strict";
import { Script } from "node:vm";
import test from "node:test";
import { evaluate } from "../service.mjs";
import { readLight } from "../models.mjs";
import { detectorWindow,electronPath,hitSampler,lightDefaults,lightReadings,slitHandle } from "./light.mjs";

const base={type:"double_slit",parameters:{wavelength:550,separation:.2,distance:1}};
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-9, a+" versus "+b);
test("A new bench restores the original solver version, records only the active panel and validates controls",()=>{
  const r=evaluate({...base,output:"canvas"});
  assert.equal(r.status,"ok");assert.equal(r.measurements.spacing,2.75);
  const tube=lightDefaults({type:"photoelectric",parameters:{work:2,frequency:7}});
  near(lightReadings(tube).stopping,.8949673878467013);
  assert.equal(lightReadings(tube).spacing,undefined);
  const revised=evaluate({scene:r.scene,changes:{panel:2,work:2,frequency:7},output:"canvas"});
  assert.deepEqual(revised.measurements,lightReadings(tube));
  assert.equal(evaluate({scene:revised.scene,reset:true}).scene.version,r.scene.version);
  for(const invalid of [{panel:1.1},{marked:2},{brightness:-1},{hits:12001},{reverse:-.1}])
    assert.equal(evaluate({scene:r.scene,changes:invalid}).status,"needs_clarification");
});
test("One-photon threshold, positive kinetic energy and collection are separate events",()=>{
  const p={...lightDefaults(base),panel:2},r=readLight(p);
  for(const brightness of [0,1,20,65,100]){
    const settings={...p,brightness};
    const low=readLight({...settings,frequency:.98*r.threshold/1e14});
    assert.equal(low.energy,null);assert.equal(low.stopping,null);assert.equal(low.arrival,false);
    const marginal=readLight({...settings,frequency:r.threshold/1e14});
    assert.equal(marginal.energy,0);assert.equal(marginal.arrival,false);
    assert.equal(readLight(settings).energy,r.energy);
    assert.equal(readLight(settings).arrival,brightness>0);
    assert.equal(readLight({...settings,reverse:r.energy}).arrival,false);
  }
  for(const energy of [.02,.5,1,2.2,15]){
    for(const reverse of [0,energy*.5,energy,energy*2]){
      assert.equal(electronPath(energy,reverse,1000).done,reverse<energy?"collected":"returned");
      if(reverse>=energy)near(electronPath(energy,reverse,2*Math.sqrt(energy)/reverse).x,energy/reverse);
    }
  }
  assert.equal(electronPath(null,1,1),null);
});
test("Replayed detector hits follow the interference law and become uniform with path markers",()=>{
  const p=lightDefaults(base);
  for(const separation of [.1,.2,.6]){
    const settings={...p,separation},spacing=readLight(settings).spacing;
    near(readLight({...settings,probe:spacing/2}).intensity,0);
    near(readLight({...settings,probe:spacing}).intensity,1);
    near(readLight({...settings,probe:spacing/2,marked:1}).intensity,.5);
    for(const marked of [true,false]){
      const next=hitSampler(marked,spacing*5,spacing),again=hitSampler(marked,spacing*5,spacing);
      let avg=0;
      for(let i=0;i<12000;i++){
        const point=next();assert.deepEqual(point,again());
        avg+=Math.cos(Math.PI*10*point.y)/12000;
      }
      assert.ok(Math.abs(avg-(marked?0:.5))<.025,avg);
    }
  }
});

test("把手全量程可逆，偏移探针保留给定处的亮暗并按实际屏幕中心重新抽样",()=>{
  for(const distance of [.01,.02,.08,.2,.55,1,2,5,10])
    near(slitHandle(slitHandle(distance),true),distance);
  const p={...lightDefaults(base),probe:9.25,separation:1,wavelength:500};
  const {spacing,intensity}=readLight(p);
  const {half,center}=detectorWindow(p,spacing);
  assert.equal(half,3);assert.equal(center,9.25);near(intensity,0);
  const sample=hitSampler(false,half,spacing,center);
  let mean=0;
  for(let i=0;i<10000;i++)mean+=Math.cos(2*Math.PI*(center-half*sample().y)/spacing)/10000;
  near(Math.round(10*mean)/10,.5);
  for(const probe of [-1000,-45,0,6.2,999.9]){
    const window=detectorWindow({...p,probe},spacing);
    assert.ok(probe>=window.center-window.half&&probe<=window.center+window.half);
    assert.ok(Math.abs(window.center)+window.half<=1000);
  }
});

test("有限缝宽下，遮缝、双开和标记按同一入射条件计量；光点按探测数抽样",()=>{
  for(const slitWidth of [.025,.05,.08]){
    const p={...lightDefaults(base),slitWidth,panel:1};
    const {spacing,firstZero}=readLight(p);
    near(firstZero,.55/slitWidth);
    for(const [blocked,marked,peak] of [[0,0,1],[1,0,.25],[2,0,.25],[0,1,.5]]){
      const s={...p,blocked,marked};
      near(readLight(s).intensity,peak);
      near(readLight({...s,probe:firstZero}).intensity,0);
      const sample=lightReadings(s);
      assert.equal(sample.spacing,blocked||marked?undefined:spacing);
      const built=evaluate({type:"double_slit",parameters:s,output:"canvas"});
      assert.equal(built.status,"ok");
      near(built.samples[0].intensity,peak);
      near(built.measurements.peak,peak);
      const atHalf=readLight({...s,probe:firstZero/2}).intensity;
      if(blocked||marked)near(atHalf,peak*4/Math.PI**2);
      const {half}=detectorWindow(s,spacing);
      const next=hitSampler(marked,half,spacing,0,firstZero,blocked);
      let interference=0,central=0;
      for(let i=0;i<12000;i++){
        const x=next().y*half;
        interference+=Math.cos(2*Math.PI*x/spacing)/12000;
        central+=Number(Math.abs(x)<firstZero)/12000;
      }
      assert.ok(central>.90&&central<.99,central);
      assert.ok(Math.abs(interference-(blocked||marked?0:.5))<.035,interference);
    }
  }
  for(const change of [{slitWidth:.2},{blocked:3},{marked:1,blocked:1}]){
    assert.equal(evaluate({...base,parameters:{...base.parameters,...change}}).status,"needs_clarification");
  }
});

// The bench draws on a high-DPI canvas. Verify its actual drawing commands,
// playback clock and message events, independently from the SVG replay tests.
test("光学台实际播放、暂停、单步、路径对照与参数恢复",()=>{
  const nodes=new Map(),events=[],listeners={},lines=[];
  const noop=()=>{};
  const ctx=new Proxy({moveTo:(x,y)=>lines.push([x,y]),arc:(x,y)=>lines.push([x,y]),
    createLinearGradient:()=>({addColorStop:noop}),createRadialGradient:()=>({addColorStop:noop})},
    {get:(o,k)=>o[k]??noop});
  const node=()=>({width:1280,height:588,clientWidth:600,classList:{toggle:noop},
    getContext:()=>ctx,append:noop,setAttribute:noop});
  const get=id=>{if(!nodes.has(id))nodes.set(id,node());return nodes.get(id);};
  const html=evaluate({...base,output:"canvas"}).html;
  let onframe;
  const parent={postMessage:e=>events.push(e)};
  new Script(html.match(/<script>([\s\S]+)<\/script>/)[1]).runInNewContext({
    document:{getElementById:get,createElement:node,querySelectorAll:()=>[],addEventListener:noop},
    matchMedia:()=>({matches:true}),performance:{now:()=>100},parent,window:{},devicePixelRatio:2,
    ResizeObserver:class {observe(){}},addEventListener:(key,fn)=>listeners[key]=fn,
    requestAnimationFrame:fn=>{onframe=fn;return 1;},cancelAnimationFrame:()=>{onframe=undefined;},
  });
  const send=d=>listeners.message({source:parent,data:d});
  const cue=key=>{send({type:"learning:cue",ticket:7,actions:[{kind:"plot",key}]});
    assert.equal(events.at(-1).ticket,7);assert.equal(events.at(-1).applied,true);};
  const last=()=>events.findLast(e=>e.type==="learning:config");
  lines.length=0;get("play").onclick();onframe(100);const before=lines.splice(0);
  assert.equal(get("play").textContent,"暂停");
  onframe(180);assert.notDeepEqual(lines.splice(0),before);get("play").onclick();
  assert.equal(get("play").textContent,"播放");assert.equal(onframe,undefined);
  get("step").onclick();assert.notDeepEqual(lines.splice(0),before);
  cue("hits");get("clear").onclick();get("step").onclick();assert.equal(last().values.hits,1);
  get("burst").onclick();assert.equal(last().values.hits,1001);
  cue("marker");assert.equal(last().values.hits,0);assert.equal(last().values.marked,1);
  get("burst").onclick();get("burst").onclick();
  const snapshot=last();
  cue("hits");assert.equal(last().values.hits,1001);
  cue("marker");assert.equal(last().values.hits,2000);
  cue("slits");assert.equal(last().values.marked,0);
  send({type:"learning:init",values:snapshot.values,view:snapshot.trackState});
  assert.equal(last().values.hits,2000);assert.equal(last().values.marked,1);
  cue("hits");assert.equal(last().values.hits,1001);
  get("dark").onclick();near(last().measurements.intensity,0);
  assert.equal(get("reading-3").textContent,"0");
  cue("eject");get("stop").onclick();assert.equal(last().measurements.collected,0);
  get("threshold").onclick();assert.equal(last().measurements.energy,0);
  get("reset").onclick();assert.equal(last().values.panel,0);
  assert.equal(last().values.hits,0);assert.equal(last().trackState.time,0);
  send({type:"learning:init",values:{panel:0,probe:9.25,separation:1,wavelength:500}});
  assert.equal(last().values.probe,9.25);near(last().measurements.intensity,0);
  get("toggle").onclick();assert.equal(last().values.probe,0);near(last().measurements.intensity,1);
  send({type:"learning:init",values:{panel:2,work:3,frequency:5}});
  assert.equal(last().measurements.energy,undefined);
  cue("slits");assert.equal(last().measurements.spacing,2.75);
  const navigate=(key,shiftKey=false)=>get("bench").onkeydown({key,shiftKey,preventDefault:noop});
  send({type:"learning:init",values:{panel:0,probe:0}});
  navigate("ArrowUp");
  const increment=last().values.probe;
  assert.ok(increment>0);
  navigate("ArrowDown",true);
  near(last().values.probe,-9*increment);
  navigate("Home");
  assert.ok(last().values.probe<0);
  navigate("End");
  assert.ok(last().values.probe>0);
  send({type:"learning:init",values:{panel:2,reverse:.5}});
  navigate("ArrowRight");
  near(last().values.reverse,.51);
  navigate("ArrowLeft",true);
  near(last().values.reverse,.41);
  navigate("Home");navigate("ArrowLeft");
  near(last().values.reverse,0);
  send({type:"learning:init",values:{panel:2,frequency:7.125,work:2.03125}});
  assert.equal(Number(get("edit-frequency").value),7.125);
  assert.equal(Number(get("edit-work").value),2.03125);
  assert.equal(get("reading-0").textContent,"2.95 eV");
  assert.equal(get("reading-2").textContent,"0.92 eV");
  assert.equal(last().values.frequency,7.125);
  assert.notEqual(last().measurements.energy,.92);
  near(last().measurements.energy,readLight(last().values).energy);
  send({type:"learning:pause-demo"});assert.equal(onframe,undefined);
});
