import assert from "node:assert/strict";
import test from "node:test";
import {stringsLesson} from "./strings.mjs";
import {conceptLab,conceptLesson,buildConceptArtifact} from "./concept-lab.mjs";
import {stringModes,stringPositions,displacements} from "../labs/strings.mjs";
import {deriveObservation} from "./scene-observation.mjs";

const near=(actual,expected,tol=1e-10)=>assert.ok(Math.abs(actual-expected)<tol*Math.max(1,Math.abs(expected)),actual+" ≠ "+expected);
const query="一端固定另一端自由的弦长1.2米，波速为120米每秒，演示前两个允许的振型、波节、波腹和频率。";

test("给定波速时不捏造张力或线密度，讲解、控制与独立复算采用相同边界",()=>{
  const plan=conceptLab(query);
  assert.equal(plan.kind,"strings");
  assert.equal(plan.input.freeEnd,true);
  assert.equal(plan.defaults.waveSpeed,120);
  assert.equal(plan.defaults.span,120);
  assert.equal(plan.defaults.harmonic,1);
  assert.equal(plan.defaults.tension,undefined);
  assert.deepEqual(plan.input.order,["mode1","mode2","node","waves"]);
  assert.deepEqual(conceptLesson(plan,"mixed").steps.map(step=>step.actions[0].key),plan.input.order);
  assert.match(plan.opening,/25 Hz，波节在 0 m，波腹在 1\.2 m/);
  assert.match(plan.opening,/75 Hz，波节在 0、0\.8 m，波腹在 0\.4、1\.2 m/);
  const artifact=buildConceptArtifact(plan);
  assert.equal(artifact.quantities.waveSpeed.unit,"m/s");
  const first=deriveObservation(plan,{}),second=deriveObservation(plan,{harmonic:2});
  near(first.pitch,25);near(second.pitch,75);
  near(first.wavelength,480);near(second.wavelength,160);
  near(deriveObservation(plan,{span:75,waveSpeed:200,harmonic:3}).pitch,1000/3);
  for(const n of [0,1.5,3.14,7,NaN,Infinity]){
    assert.equal(deriveObservation(plan,{harmonic:n}),null);
    assert.equal(stringPositions(n,true),null);
    assert.equal(displacements(.4,n,0,true),null);
  }
});

test("固定端位移为零，自由端横向斜率为零，波腹最大振幅与相位无关",()=>{
  for(const free of [false,true])for(let n=1;n<=6;n++){
    const {nodes,antinodes}=stringPositions(n,free);
    assert.equal(nodes.length,free?n:n+1);
    assert.equal(antinodes.length,n);
    assert.equal((free?antinodes:nodes).at(-1),1);
    const moments=Array.from({length:33},(_,i)=>2*Math.PI*i/32);
    for(const t of moments){
      const value=x=>displacements(x,n,t,free)[2];
      for(const x of nodes)near(value(x),0);
      for(const x of antinodes)near(Math.abs(value(x)),Math.abs(Math.cos(t)));
      if(free){
        const derivative=(value(1+1e-5)-value(1-1e-5))/2e-5;
        near(derivative,0,1e-8);
        const [incoming,reflected]=displacements(1,n,t,true);
        near(incoming,reflected);
      }else near(value(1),0);
      const [left,right,sum]=displacements(.37,n,t,free);
      near(left+right,sum);
      near(sum,Math.sin(Math.PI*(free?n-.5:n)*.37)*Math.cos(t));
    }
    for(const span of [10,52.5,130,500,1000])for(const waveSpeed of [1,90,341,2000]){
      const r=stringModes({span,waveSpeed,harmonic:n},{freeEnd:free,specified:true});
      const k=free?2*n-1:2*n;
      near(r.pitch,k*waveSpeed/(4*span/100));
      near(r.wavelength,4*span/k);
      near(r.wavelength*r.pitch,100*waveSpeed);
      near(r.nodes,nodes.length);near(r.antinodes,antinodes.length);
      for(const x of nodes)near(2*x*span/r.wavelength,Math.round(2*x*span/r.wavelength));
      for(const x of antinodes)near(4*x*span/r.wavelength%2,1);
    }
  }
});

test("可改长度、波速、振型和固定条件，旧版两端固定保留 T 与 μ",()=>{
  const p=stringsLesson("一条弦左端固定，右端自由，L=2 m，v=160 m/s，画出前三阶驻波。");
  assert.equal(p.input.freeEnd,true);
  assert.deepEqual(p.input.order.slice(0,3),["mode1","mode2","mode3"]);
  near(deriveObservation(p,{harmonic:3}).pitch,100);
  const edited=stringsLesson("将波速改为200 m/s，弦长改成80 cm，调到第三振型。",p);
  near(deriveObservation(edited,{}).pitch,312.5);
  assert.equal(edited.input.freeEnd,true);
  const both=stringsLesson("换成两端固定，还是第三振型。",edited);
  near(deriveObservation(both,{}).pitch,375);
  assert.equal(both.input.freeEnd,false);
  const fromMaterial=stringsLesson("左端固定右端自由的琴弦长100cm，张力40N，线密度4 g/m，画出第2阶驻波。");
  near(deriveObservation(fromMaterial,{}).pitch,75);
  assert.equal(fromMaterial.defaults.waveSpeed,undefined);
  const prior=stringsLesson("两端固定的琴弦长80 cm，张力100 N，线密度5 g/m，画出第3阶驻波");
  near(stringModes(prior.defaults).pitch,3*Math.sqrt(100/.005)/1.6);
  assert.equal(prior.input.specified,undefined);
  const legacy=deriveObservation({...prior,input:{}},{harmonic:1});
  near(legacy.pitch,Math.sqrt(100/.005)/1.6);
});

test("保留振型序号和谐波倍数的区别，拒绝矛盾、负数或未支持条件",()=>{
  const q="一根弦一端固定一端自由，弦长90cm，波速72m/s，";
  const plan=stringsLesson(q+"画出第3次谐波。");
  assert.equal(plan.defaults.harmonic,2);
  assert.equal(stringsLesson(q+"画出三次谐波。").defaults.harmonic,2);
  assert.equal(stringsLesson(q+"第11次谐波。").defaults.harmonic,6);
  assert.deepEqual(stringsLesson(q+"第2阶和第四阶驻波").input.order,["mode2","mode4","node","waves"]);
  near(deriveObservation(plan,{}).pitch,60);
  for(const extra of ["强迫振动并有阻尼","第三个端点悬挂质量为2kg的物体","弦长30cm","波速=0m/s","第2次谐波","第1.5阶驻波","第7阶振型","另有一端拴弹簧","张力10N","两端固定","两端自由","求线密度"]){
    assert.equal(stringsLesson(q+extra),undefined,extra);
  }
  for(const bad of ["一端固定一端自由的弦，波速2m，画驻波","一端固定一端自由的弦，弦长120m/s，画驻波","一端固定一端自由的弦，波速32cm/s，画驻波","一端固定一端自由的弦，张力120cm，画驻波","两端自由的琴弦如何驻波？","波速-120m/s的一端固定一端自由的弦", "一端固定一端自由的空气柱长1m，波速300m/s","一根弦左端固定，右端自由，线密度4g/m，画出振型","一端固定一端自由的弦长0米，波速20米每秒"]){
    assert.equal(stringsLesson(bad),undefined,bad);
  }
});
