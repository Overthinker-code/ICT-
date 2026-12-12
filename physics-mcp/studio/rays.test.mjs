import assert from "node:assert/strict";
import test from "node:test";
import { Script } from "node:vm";
import { renderRays } from "./rays.mjs";

// Execute the standalone document's script with a small SVG DOM. Test both the
// drawn objects and the exact, unrounded readings reported to the notebook.
function experiment(type,parameters){
  const elements=new Map(),posted=[],listeners={};
  const parent={postMessage:message=>posted.push(message)};
  const element=()=>({
    attributes:{},children:[],textContent:"",value:"",
    setAttribute(k,v){this.attributes[k]=v;},
    append(child){this.children.push(child);},
    replaceChildren(...children){this.children=children;},
    get valueAsNumber(){return Number(this.value);},
  });
  const get=id=>{
    if(!elements.has(id))elements.set(id,element());
    return elements.get(id);
  };
  let pending;
  const script=renderRays({type,parameters}).match(/<script>([\s\S]*)<\/script>/)[1];
  new Script(script).runInNewContext({
    document:{getElementById:get,createElementNS:element,documentElement:{style:{}}},
    parent,addEventListener(name,fn){listeners[name]=fn;},
    performance:{now:()=>0},requestAnimationFrame(fn){pending=fn;return 1;},
    cancelAnimationFrame(){pending=null;},
  });
  const send=(data,source=parent)=>listeners.message({data,source});
  const init=values=>send({type:"learning:init",values});
  const config=()=>posted.findLast(e=>e.type==="learning:config");
  assert.equal(config(),undefined,"嵌入时等待父页面恢复存档");
  init(parameters);
  return {get,init,config,send,posted,click:id=>get(id).onclick(),
    tick:()=>pending(2600),running:()=>!!pending};
}

test("临界前后不把无折射光当作零度，交换介质与恢复题设会重算曲线",()=>{
  const {get,config,click,init}=experiment("refraction",{angle:30,n1:1.5,n2:1});
  assert.ok(Math.abs(config().measurements.refraction-48.59037789072914)<1e-9);
  click("limit");
  assert.equal(config().values.angle,config().measurements.critical);
  assert.equal(config().measurements.refraction,90);
  assert.match(JSON.stringify(get("chart").children),/transmission/);
  click("cross");
  assert.equal(config().measurements.refraction,null);
  assert.doesNotMatch(JSON.stringify(get("chart").children),/transmission/);
  assert.doesNotMatch(JSON.stringify(get("curve").children),/"id":"point"/);
  click("swap");
  assert.equal(config().measurements.critical,null);
  assert.ok(get("limit").disabled);
  click("reset");
  assert.equal(config().values.angle,30);
  init({n1:1,n2:1,angle:0});
  assert.equal(config().measurements.refraction,0);
  assert.equal(config().measurements.critical,null);
  init({n1:4,n2:1,angle:89.99});
  assert.equal(config().measurements.refraction,null);
});

test("偏振光按实际转角与光强计算，灭光、光源关闭和步进播放分别处理",()=>{
  const {get,config,init,click,send,tick,running}=experiment("polarization",{angle:90,intensity:10});
  assert.equal(config().measurements.transmitted,0);
  assert.equal(config().measurements.minimaSpacing,180);
  const before=JSON.stringify(get("chart").children);
  click("play");tick();
  assert.notEqual(JSON.stringify(get("chart").children),before);
  assert.equal(get("play").textContent,"暂停");
  send({type:"learning:pause-demo"});
  assert.equal(get("play").textContent,"播放");
  assert.equal(running(),false);
  const prior=get("clock").textContent;
  click("step");assert.notEqual(get("clock").textContent,prior);
  click("at-45");assert.ok(Math.abs(config().measurements.transmitted-5)<1e-9);
  click("at-0");assert.equal(config().measurements.transmitted,10);
  init({angle:270,intensity:8});assert.equal(config().measurements.transmitted,0);
  init({angle:360,intensity:0});assert.equal(config().measurements.minimaSpacing,null);
  assert.equal(get("second").textContent,"—");
});

test("讲解切换仅高亮对应部位，保留手动调参，拒绝未知动作及非父窗口消息",()=>{
  for(const [type,values,keys] of [
    ["polarization",{angle:54,intensity:20},["axis","projection","intensity"]],
    ["refraction",{angle:36,n1:1.1,n2:1.5},["incidence","snell","critical"]],
  ]){
    const {config,get,send,posted}=experiment(type,values);
    send({type:"learning:init",values:{angle:18}},{});
    assert.equal(config().values.angle,values.angle);
    for(const key of [...keys,"unknown"]){
      send({type:"learning:cue",ticket:key,actions:[{kind:"plot",key}]});
      const receipt=posted.at(-1);
      assert.equal(receipt.type,"learning:cue-result");
      assert.equal(receipt.ticket,key);
      assert.equal(receipt.applied,key!=="unknown");
      if(receipt.applied)assert.equal(get("board").attributes["data-focus"],key);
      assert.equal(Number(get("angle").value),values.angle);
    }
  }
});
