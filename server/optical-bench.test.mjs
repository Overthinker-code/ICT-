import test from "node:test";
import assert from "node:assert/strict";
import { opticalBenchLesson } from "./optical-bench.mjs";
import { opticalBenchReadings,opticalState,paraxialTrace,pupilFraction,benchPreset,benchGeometry,benchLimits,benchDistanceLabel } from "../labs/optical-bench.mjs";
import { conceptLab,buildConceptArtifact,readConceptScene,conceptLesson } from "./concept-lab.mjs";
import { deriveObservation } from "./scene-observation.mjs";

const aperture="用遮光板逐步挡住凸透镜的上半部分，蜡烛的像到底少一半还是变暗？能给我亲手挡住看看吗？";
const pair="一束平行光先后经过两片凸透镜，改变镜片间距，光最后总会会聚吗？拖动第二片透镜看看。";
const close=(x,y,eps=1e-8)=>assert.ok(Math.abs(x-y)<=eps,"expected "+x+" ≈ "+y);

test("遮挡与双镜分成两种实验，画布和记录使用同一组可见量",()=>{
  for(const [q,mode,keys] of [
    [aperture,"aperture",["initial","open","half","cover","focus"]],
    [pair,"pair",["converge","plane","virtual","parallel","far"]]
  ]){
    const lab=conceptLab(q);
    assert.equal(lab.kind,"opticalBench");
    assert.equal(lab.input.mode,mode);
    const art=buildConceptArtifact(lab),saved=readConceptScene(art.html);
    assert.deepEqual(saved.defaults,lab.defaults);
    assert.deepEqual(conceptLesson(lab,"lab").steps.map(x=>x.actions[0].key),keys);
    for(const key of keys){
      const s={...saved.defaults,...benchPreset(key,saved.defaults)};
      const output=opticalBenchReadings(s),actual=deriveObservation(saved,s);
      assert.deepEqual(Object.keys(actual).sort(),Object.keys(output).sort());
      for(const k of Object.keys(output))close(output[k],actual[k]);
      assert.ok(!JSON.stringify(output).includes("null"));
    }
  }
});

test("直边挡板按圆面积计算，四分之一高度不能当作四分之一面积",()=>{
  close(pupilFraction(25),.8044988905221148);
  close(pupilFraction(50),.5);close(pupilFraction(0),1);close(pupilFraction(100),0);
  let last=1;
  for(let blocked=0;blocked<=100;blocked++){
    const value=pupilFraction(blocked);
    assert.ok(value>=0&&value<=last);
    last=value;
    close(value+pupilFraction(100-blocked),1);
    // Independent midpoint integration of open horizontal chords.
    let sum=0;
    const dy=2*(1-blocked/100)/4096;
    for(let i=0;i<4096;i++)sum+=2*dy*Math.sqrt(1-(-1+(i+.5)*dy)**2);
    close(value,sum/Math.PI,.000002);
  }
});

test("分清下方挡板给定的直径比例和提问中的通光量猜测，首步保留题设",()=>{
  const blade="只用挡板从下方挡住凸透镜直径的25%，透过的光是原来四分之三吗？让我拖动挡板验证。";
  const lab=conceptLab(blade);
  assert.equal(lab.kind,"opticalBench");
  assert.equal(lab.input.lower,true);
  assert.equal(lab.defaults.blocked,25);
  assert.equal(lab.steps[0][0],"initial");
  assert.match(lab.opening,/80\.45%.*75%.*5\.45 个百分点/);
  const other=opticalBenchLesson("那换成从上方挡住直径的40%，透过的光只剩原来的一半吗？",lab);
  assert.equal(other.input.lower,false);
  assert.equal(other.defaults.blocked,40);
  assert.match(other.opening,/调整前/);
  assert.equal(opticalBenchLesson("把遮挡高度改为35%，透光率会变成75%吗？",other).defaults.blocked,35);
  assert.match(opticalBenchLesson(blade.replace("四分之三","80.45%")).opening,/估计相符/);
  for(const q of [
    "只用文字讲解挡住凸透镜直径的25%，透过的光是原来四分之三吗？",
    "用挡板挡住凸透镜面积的25%，透过的光是75%吗？",
    "用挡板挡住凸透镜的25%，透过的光是3/4吗？",
    "用挡板挡住凸透镜直径的25%，透过的光是75%，画一画",
    "挡板挡住凸透镜直径的25%，透过的光是原来的150%吗？",
    "用半透明挡板挡住凸透镜直径的25%，透过的光是75%吗？"
  ])assert.equal(opticalBenchLesson(q),null,q);
});

test("每个物点的未遮光线仍相交于对应的完整像点，遮光不改变位置",()=>{
  for(const u of [5.5,10,10.1,17,24,35])for(const blocked of [0,25,50,81,99.99]){
    const r=opticalBenchReadings({focal:10,objectDistance:u,blocked});
    const top=1-2*blocked/100;
    for(const y of [-.03,0,.07])for(const intercept of [-.99999,(top-1)/2,top+.01]){
      const [start,hit]=paraxialTrace({x:-u,y,slope:(intercept-y)/u},[{x:0,focal:10,max:top}]);
      close(hit.y,intercept);
      if(intercept>top){assert.equal(hit.blocked,true);assert.ok(!("slope" in hit));continue;}
      if(u===10){
        close(hit.slope,-start.y/10);
        assert.ok(!("imageDistance" in r||"magnification" in r));continue;
      }
      close(hit.y+r.imageDistance*hit.slope,start.y*r.magnification);
      close(1/r.imageDistance+1/u,.1);
      if(u>10)close(r.illumination,pupilFraction(blocked)*100);
      else assert.ok(!("illumination" in r));
    }
  }
  assert.deepEqual(opticalBenchReadings({focal:10,objectDistance:20,blocked:100}),{transmission:0,illumination:0});
});

test("双镜五种位置，镜距等于第一焦距时穿心发散，焦距之和处才平行",()=>{
  const scene=opticalBenchLesson(pair);
  for(const [gap,kind,v] of [[6,"converge",8/3],[10,"plane",0],[14,"virtual",-8],[18,"parallel",null],[26,"converge",16]]){
    const r=opticalState({...scene.defaults,gap});
    assert.equal(r.kind,kind);
    if(v===null)assert.ok(!("imageDistance" in r));else close(r.imageDistance,v);
  }
  for(const f of [1,7,10,12.34,43])for(const g of [1.5,4.5,8,10,25]){
    for(const d of [.22*f,.92*f,f,f+.2*g,f+.999*g,f+g,f+1.001*g,f+2*g,f+3*g]){
      const r=opticalState({focal:f,focal2:g,gap:d});
      for(const y of [-.1,-.01,.01,.1]){
        const [,first,second]=paraxialTrace({x:-1,y,slope:0},[{x:0,focal:f},{x:d,focal:g}]);
        close(first.y+first.slope*f,0);
        close(second.y,y*(1-d/f));
        if(r.kind==="parallel")close(second.slope,0);
        else close(second.y+second.slope*r.imageDistance,0);
        if(d===f){close(second.y,0);close(first.slope,second.slope);}
      }
    }
  }
});

test("临近共焦与物距等于焦距时显示足够小数位，保持极远交点和服务端一致",()=>{
  const lab=opticalBenchLesson(pair);
  for(const gap of [18.099,18.09999,18.1,18.10001,18.101]){
    const s={focal:11.4,focal2:6.7,gap};
    assert.equal(benchDistanceLabel(s)==="18.1",gap===18.1);
    assert.deepEqual(deriveObservation(lab,s),opticalBenchReadings(s));
  }
  const one=opticalBenchLesson(aperture);
  for(const objectDistance of [9.99999,10,10.00001,10.001]){
    const s={focal:10,blocked:0,objectDistance};
    assert.equal(benchDistanceLabel(s)==="10",objectDistance===10);
    assert.deepEqual(deriveObservation(one,s),opticalBenchReadings(s));
  }
});

test("移动第二片时入射光束不跳，两个退化位置都在可拖动的范围内",()=>{
  for(const defaults of [{focal:10,focal2:8,gap:6},{focal:12,focal2:24,gap:7}]){
    const ranges=benchLimits(defaults);
    for(const width of [300,480,715])for(const focal of ranges.focal)for(const focal2 of ranges.focal2){
      let baseline;
      for(const key of ["converge","plane","virtual","parallel","far"]){
        const s={focal,focal2,...benchPreset(key,{focal,focal2})};
        assert.ok(s.gap>=ranges.gap[0]&&s.gap<=ranges.gap[1]);
        const g=benchGeometry(width,348,s,defaults);
        close((g.second-g.lensX)/g.sx,s.gap);
        assert.ok(g.second>g.lensX && g.second<width-12);
        baseline??=g.beam*g.sy;close(g.beam*g.sy,baseline);
        assert.ok(g.beam*g.sy*Math.abs(1-s.gap/focal)<g.radius);
      }
    }
  }
});

test("焦距、物距、屏蔽方向、镜距和追问保留原值，普通单镜与其它遮挡不抢答",()=>{
  const p=opticalBenchLesson("平行光入射两片凸透镜，焦距分别是120毫米和6厘米，间距0.15米，演示光路");
  assert.deepEqual(p.defaults,{focal:12,focal2:6,gap:15});
  assert.deepEqual(opticalBenchLesson("那把间距改成十八厘米",p).defaults,{focal:12,focal2:6,gap:18});
  assert.equal(opticalBenchLesson("那把第二片移到第一片的焦点上呢",p).defaults.gap,12);
  assert.equal(opticalBenchLesson("如果 d = f1 + f2 呢",p).defaults.gap,18);
  assert.equal(opticalBenchLesson("那两镜共焦时会怎样？",p).defaults.gap,18);
  assert.deepEqual(opticalBenchLesson("平行光通过两片完全相同的凸透镜，焦距为8厘米，间距16厘米").defaults,{focal:8,focal2:8,gap:16});
  const a=opticalBenchLesson("凸透镜的下半片用纸挡住，焦距10厘米，物距20厘米，像变暗吗？");
  assert.equal(a.input.lower,true);
  assert.deepEqual(a.defaults,{focal:10,objectDistance:20,blocked:50});
  assert.equal(opticalBenchLesson("那改成挡住上半片呢",a).input.lower,false);
  assert.equal(opticalBenchLesson("把物距改为10厘米",a).defaults.objectDistance,10);
  assert.equal(opticalBenchLesson("再挡住直径的四分之一",a).defaults.blocked,25);
  assert.equal(conceptLab("焦距为10厘米的凸透镜，物距30厘米，像距是多少？画光路图。").kind,"lens");
  for(const q of ["画两片凸透镜光路图","两片凸透镜和点光源怎么成像","凸透镜物距10厘米焦距15厘米，画出虚像",
    "遮住凸透镜前面的蜡烛上半截，像还是完整的吗？","凸透镜的光屏上半部分被遮住，像还能完整吗？",
    "两片凸透镜，第一片焦距10厘米，一束平行光入射，求交点","平行光经过两片凸透镜，间距15厘米，求像距",
    "平行光通过一片凹透镜和一片凸透镜，演示光路","只用文字说明挡住凸透镜一半的结果",
    "不要画图，平行光入射两片凸透镜后怎样？","画出一束非平行光经过两片凸透镜的像",
    "只挡住凸透镜一部分，焦距为-8厘米，画图","把凸透镜遮住中间，衍射光斑会改变吗？"]){
    assert.equal(opticalBenchLesson(q),null,q);
  }
  assert.equal(opticalBenchLesson("再把双缝间距改为1厘米",p),null);
  assert.equal(opticalBenchLesson("那如果把光屏挡住一半呢？",a),null);
});
