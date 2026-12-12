import assert from "node:assert/strict";
import { Script } from "node:vm";
import test from "node:test";
import { evaluate } from "../service.mjs";
import { readLight } from "../models.mjs";
import { electronPath, hitSampler, lightDefaults, lightReadings } from "./light.mjs";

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
  cue("eject");get("stop").onclick();assert.equal(last().measurements.collected,0);
  send({type:"learning:init",values:{panel:2,work:3,frequency:5}});
  assert.equal(last().measurements.energy,undefined);
  cue("slits");assert.equal(last().measurements.spacing,2.75);
  send({type:"learning:pause-demo"});assert.equal(onframe,undefined);
});
