import assert from "node:assert/strict";
import test from "node:test";
import { Script } from "node:vm";
import { models } from "../models.mjs";
import { processDomain, renderProcess } from "./processes.mjs";

const samples={
  gas:{pressure:100000,volume:.004,ratio:.5,gamma:1.4},
  piston:{pressure:100000,volume:2,area:50,gamma:1.4,displacement:2},
  wave:{amplitude:.05,frequency:2,wavelength:1.5,x:.84}
};

function mount(type,params=samples[type]){
  const nodes=new Map(),listeners={},events=[];
  const node=()=>({children:[],textContent:"",attributes:{},value:"",
    setAttribute(k,v){this.attributes[k]=v;},append(child){this.children.push(child);},
    replaceChildren(){this.children=[];},get valueAsNumber(){return Number(this.value);}});
  const get=id=>{if(!nodes.has(id))nodes.set(id,node());return nodes.get(id);};
  get("piston-curve").value=type==="wave"?"displacement":"force";
  const html=renderProcess({type,parameters:params});
  const script=new Script(html.match(/<script>([\s\S]+)<\/script>/)[1]);
  const parent={postMessage:data=>events.push(JSON.parse(JSON.stringify(data)))};
  const send=data=>listeners.message({source:parent,data});
  let pending=null;
  script.runInNewContext({document:{createElement:node,createElementNS:node,getElementById:get},parent,
    addEventListener:(name,fn)=>{listeners[name]=fn;},performance:{now:()=>0},
    requestAnimationFrame(fn){pending=fn;return 1;},cancelAnimationFrame(){pending=null;}});
  assert.equal(events.length,0);
  const last=()=>events.findLast(e=>e.type==="learning:config");
  send({type:"learning:init",values:params});
  return {get,last,send,events,frame:()=>pending?.(2600),
    cue:key=>{send({type:"learning:cue",ticket:21,actions:[{kind:"plot",key}]});return events.at(-1).applied;}};
}

test("gas processes share one volume; compare compression, hold and expansion",()=>{
  for(const ratio of [.2,.5,1,1.8,4]){
    const p={...samples.gas,ratio},ui=mount("gas",p);
    for(const [i,key] of ["initial","process","final"].entries()){
      assert.ok(ui.cue(key));
      const {measurements:m}=ui.last();
      const factor=1+(ratio-1)*i/2;
      assert.equal(m.t,i/2);
      assert.ok(Math.abs(m.isothermal*factor-p.pressure)<1e-8);
      assert.ok(Math.abs(m.adiabatic*factor**p.gamma-p.pressure)<1e-8);
      assert.equal(m.volume,p.volume*factor);
    }
  }
});

test("piston is a displacement scan, not an invented time; old chart controls still work",()=>{
  for(const displacement of [-34,0,2,45]){
    const params={...samples.piston,displacement},ui=mount("piston",params);
    const {get}=ui;
    assert.ok(get("apparatus").children.some(node=>node.textContent.includes("平衡位置")));
    assert.ok(get("chart").children.some(node=>node.attributes["stroke-dasharray"]==="5 4"));
    const curve=get("piston-curve");
    curve.value="pressure";curve.onchange();
    assert.ok(get("chart").children.some(node=>node.textContent.includes("压强 / kPa")));
    const before=JSON.stringify(get("chart").children);
    get("play").onclick();ui.frame();
    assert.notEqual(JSON.stringify(get("chart").children),before);
    assert.equal(get("play").textContent,"暂停");
    get("play").onclick();assert.equal(get("play").textContent,"播放");
    const prev=get("clock").textContent;get("step").onclick();assert.notEqual(get("clock").textContent,prev);
    for(const [i,key] of ["equilibrium","offset","compare"].entries()){
      assert.ok(ui.cue(key));
      const r=ui.last();
      assert.equal(r.measurements.t,0);
      assert.equal(r.values.displacement||0,displacement*i/2||0);
      const x=r.values.displacement;
      assert.ok(x===0?r.measurements.force===0:r.measurements.force*x<0);
      assert.ok(Math.abs(r.measurements.pressure-params.pressure/(1+x/40)**1.4)<1e-8);
    }
    ui.send({type:"learning:init",values:{...params,displacement:0}});
    assert.equal(ui.last().measurements.force,0);
    ui.cue("compare");assert.equal(ui.last().values.displacement,displacement);
  }
});

test("wave records a fixed coordinate; a crest travels a wavelength in a period",()=>{
  for(const x of [0,.84,7,19.999]){
    const p={...samples.wave,x},solution=models.wave.solve(p);
    const ui=mount("wave",p),domain=processDomain("wave",p,solution);
    ui.send({type:"learning:cue",automatic:true,ticket:9,actions:[{kind:"plot",key:"period"}]});
    ui.frame();ui.send({type:"learning:pause-demo"});
    assert.ok(ui.last().measurements.t>0&&ui.last().measurements.t<1/p.frequency);
    assert.ok(x>=domain.origin&&x<=domain.origin+2*p.wavelength);
    for(const [i,key] of ["source","quarter","period"].entries()){
      assert.ok(ui.cue(key));
      const r=ui.last(),time=[0,.25,1][i]/p.frequency;
      assert.equal(r.measurements.t,time);assert.equal(r.values.x,x);
      const phase=2*Math.PI*(x/p.wavelength-p.frequency*time);
      assert.ok(Math.abs(r.measurements.displacement-p.amplitude*Math.sin(phase))<1e-9);
    }
    assert.ok(!ui.cue("unrelated"));
    ui.send({type:"learning:init",values:p,view:{time:.147,metric:"particleVelocity"}});
    assert.equal(ui.last().trackState.metric,"particleVelocity");
    ui.get("play").onclick();ui.frame();
    ui.send({type:"learning:pause-demo"});
    assert.equal(ui.get("play").textContent,"播放");
    assert.ok(ui.last().measurements.t>.147);
  }
});
