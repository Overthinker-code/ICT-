import test from "node:test";
import assert from "node:assert/strict";
import { Script } from "node:vm";
import { stressReading,renderStress } from "./stress.mjs";

const channels={red:650,green:530,blue:460};
const initial={axis:45,analyzer:90,retardation:500};
const near=(a,b)=>assert.ok(Math.abs(a-b)<2e-13,a+" ≠ "+b);

// Independently rotate the incident field into the two principal axes, apply
// the phase lag to the second component, rotate back, then project and square.
function jones({axis,analyzer,retardation},lambda){
  const t=axis*Math.PI/180,b=analyzer*Math.PI/180;
  const c=Math.cos(t),s=Math.sin(t),a=Math.cos(b),d=Math.sin(b);
  const lag=2*Math.PI*retardation/lambda;
  const realX=c*c+s*s*Math.cos(lag),imagX=s*s*Math.sin(lag);
  const realY=c*s*(1-Math.cos(lag)),imagY=-c*s*Math.sin(lag);
  return (realX*a+realY*d)**2+(imagX*a+imagY*d)**2;
}

test("三种波长的归一化强度与独立 Jones 投影一致，正交的两个输出互补",()=>{
  for(const axis of [0,12.3,45,75,90,129,180])
    for(const analyzer of [0,18,34.7,45,84,90,135,180])
      for(const retardation of [0,115,230,265,325,460,500,530,650,1011.3,2000]){
        const p={axis,analyzer,retardation};
        const m=stressReading(p);
        const other=stressReading({...p,analyzer:(analyzer+90)%180});
        for(const [key,lambda] of Object.entries(channels)){
          assert.ok(m[key]>=0&&m[key]<=1);
          near(m[key],jones(p,lambda));
          near(m[key]+other[key],1);
        }
      }
});

test("无延迟时只随检偏器改变明暗，正交时不同波长有各自的极值",()=>{
  for(const analyzer of [0,45,90,180]){
    const result=stressReading({...initial,retardation:0,analyzer});
    for(const value of Object.values(result))near(value,Math.cos(analyzer*Math.PI/180)**2);
  }
  for(const [key,lambda] of Object.entries(channels)){
    assert.equal(stressReading({...initial,retardation:lambda/2})[key],1);
    assert.equal(stressReading({...initial,retardation:lambda})[key],0);
    near(stressReading({...initial,retardation:lambda/4})[key],.5);
    assert.equal(stressReading({...initial,axis:0})[key],0);
  }
  const {red,green,blue}=stressReading(initial);
  assert.ok(red>blue&&blue>green);
});

test("离线画布从场景恢复参数、色带选点和联动，均匀片在不同位置读数相同",()=>{
  const nodes=new Map(),events=[],listeners={};
  const parent={postMessage:d=>events.push(d)};
  const get=id=>{
    if(!nodes.has(id)){
      const context={createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),
        putImageData(buffer){this.image=buffer.data;},fillRect(){}};
      nodes.set(id,{textContent:"",value:"",style:{setProperty(){}},dataset:{},clientWidth:101,clientHeight:41,
        setAttribute(k,v){this[k]=v;},getContext:()=>context,setPointerCapture(){},
        getBoundingClientRect:()=>({width:100,height:40,top:0,left:0})});
    }
    return nodes.get(id);
  };
  const html=renderStress({parameters:initial});
  const script=new Script(html.match(/<script>([\s\S]*)<\/script>/)[1]);
  script.runInNewContext({parent,window:{devicePixelRatio:1},document:{getElementById:get},
    ResizeObserver:class{observe(){}},addEventListener(k,fn){listeners[k]=fn;}});
  const post=data=>listeners.message({source:parent,data});
  const last=()=>events.findLast(m=>m.type==="learning:config");
  const probe=(id,x,y)=>get(id).onpointerdown({button:0,isPrimary:true,clientX:x,clientY:y});
  assert.equal(events.length,0);
  post({type:"learning:init",values:initial});
  const image=get("sample").getContext().image,colors=get("section").getContext().image;
  assert.deepEqual(image.slice(20*101*4,21*101*4),colors);
  probe("sample",35,10);
  const picked=last();
  assert.notEqual(picked.values.retardation,initial.retardation);
  for(const key of Object.keys(channels))near(picked.measurements[key],stressReading(picked.values)[key]);
  assert.deepEqual(image.slice(10*101*4,11*101*4),colors);
  get("uniform").onclick();
  probe("section",75,20);
  assert.equal(last().values.retardation,picked.values.retardation);
  get("clear").onclick();
  assert.equal(last().measurements.red,0);
  post({type:"learning:init",values:picked.values,camera:picked.camera});
  assert.deepEqual(last().camera,picked.camera);
  assert.deepEqual(last().measurements,picked.measurements);
  for(const key of ["polarizers","plate","colors"]){
    post({type:"learning:cue",ticket:key,actions:[{kind:"plot",key}]});
    assert.equal(events.at(-1).applied,true);
    assert.equal(get("lab").dataset.focus,key);
    assert.deepEqual(last().values,picked.values);
  }
  probe("axis",90,20);
  assert.equal(last().values.axis,90);
  assert.equal(last().measurements.green,0);
  probe("analyzer",50,0);
  assert.equal(last().measurements.blue,1);
});
