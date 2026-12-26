import { readingText } from "./reading-text.mjs";
import {sliceGraph,levelText} from "./stage-levels.mjs";
import {summarizeSample,sampleExtent,displayNumber} from "./statistics.mjs";
import {relativeAmplitude} from "./strings.mjs";
import {targetFor,checkTarget} from "./target.mjs";
import {capillaryReadings} from "./capillary.mjs";
import {columnReadings} from "./liquid.mjs";
import {surfaceTrial} from "./free-surface.mjs";
import {sliceReadings} from "./slice.mjs";
import {pivotModel} from "./pivot.mjs";
import {opticalBenchReadings} from "./optical-bench.mjs";
import {rollingRaceReadings} from "./rolling-race.mjs";
import {balanceReading} from "./balance.mjs";
import {populationModel} from "./sampling.mjs";

const fmt = readingText;
const changed=(a,b,unit)=>fmt(a)+" → "+fmt(b)+(unit?" "+unit:"");
const options=["减小","不变","增大"];
function compare(prompt,patch,a,b,unit,reason){
  const delta=Math.abs(a-b)<=1e-9*Math.max(1,Math.abs(a),Math.abs(b))?0:Math.sign(b-a);
  return {prompt,patch,options,answer:delta+1,result:changed(a,b,unit)+"。"+reason};
}

// Questions are generated from the current controls. Each answer reuses
// the same geometry or physics calculation as the next displayed frame.
export function prediction({kind,input,defaults},s){
  if(kind==="dynamicScene" && input.levels){
    const p=input.levels;
    const current=sliceGraph(p,s.height,s.abscissa);
    const ordered=p.events.filter(e=>e.k!==s.height).sort((a,b)=>Math.abs(a.k-s.height)-Math.abs(b.k-s.height));
    const pick=ordered.find(e=>e.count!==current.count)??ordered[0];
    if(!pick)return;
    const {count,hits}=sliceGraph(p,pick.k,s.abscissa);
    const reason=count<0?"有水平段与横线重合。":!count?"没有符合条件的点。":
      "一共 "+count+" 个交点，横坐标是 "+hits.map(levelText).join("、")+"。";
    return {prompt:"横线移到 k = "+levelText(pick.k)+" 时，有几个不同的解？",
      patch:{height:pick.k},options:["没有解","恰好一个","多个有限解","无穷多"],
      answer:count<0?3:Math.min(2,count),result:reason+"空心端点不取，公共折点只算一次。"};
  }
  if(kind==="statistics"){
    const {values,unit=""}=input, {index,value}=s;
    if(!Number.isInteger(index)||index<0||index>=values.length||!Number.isFinite(value))return;
    const {lo,hi,step}=sampleExtent([...values,defaults.value]);
    const original=values[index];
    // Prefer a value already in the sample. A repeated sample can always
    // move one tick. Every proposed change is within the displayed range.
    const next=original!==value?original:
      values.find(n=>n!==value)??Number((value+step<=hi?value+step:value-step).toFixed(4));
    if(next<lo||next>hi||next===value)return;
    const a=summarizeSample(values.with(index,value));
    const b=summarizeSample(values.with(index,next));
    const num=x=>displayNumber(x)+unit;
    return {
      prompt:"只把第 "+(index+1)+" 项从 "+num(value)+" 调到 "+num(next)+"，中位数会怎样？",
      patch:{value:next},options,answer:1+Math.sign(b.median-a.median),
      result:"中位数"+(b.median===a.median?"仍是 "+num(a.median):"从 "+num(a.median)+" 变为 "+num(b.median))+
        "。重新排序后看居中位置。平均数由 "+num(a.mean)+" 变为 "+num(b.mean)+"，它取决于总和。"
    };
  }
  if(kind==="strings" && input?.specified){
    const harmonic=s.harmonic===6?5:s.harmonic+1;
    const a=relativeAmplitude(s,input),b=relativeAmplitude({...s,harmonic},input);
    if(a==null||b==null)return;
    const x=fmt(s.span*s.probe/1e4);
    return compare("保持探针在距固定端 "+x+" m 处，从第 "+s.harmonic+" 振型切到第 "+harmonic+" 振型。该处振幅会怎样？",
      {harmonic,clock:0},a,b,"A","A 是波腹的振幅。探针位置不变，新的振型决定这里距波节有多近。振幅取一个周期内位移绝对值的最大值。");
  }
  if(kind==="sampling"){
    const {variance}=populationModel(s.population,input.probability);
    const sampleSize=s.sampleSize<=25?4*s.sampleSize:Math.round(s.sampleSize/4);
    return compare("总体不变，把每组样本量从 "+s.sampleSize+" 改为 "+sampleSize+"，样本均值的理论标准差会怎样？",
      {sampleSize},Math.sqrt(variance/s.sampleSize),Math.sqrt(variance/sampleSize),"",
      "理论标准差等于总体标准差除以样本量的平方根。注意区分它和有限次抽样的实际波动。");
  }
  if(kind==="liquid"){
    const oil=input.mode==="oil",r=columnReadings(s);
    const density=oil&&s.oilDepth>0;
    const patch=density?{oilDensity:s.oilDensity<780?920:600,probe:100}:
      oil?{oilDepth:12,probe:100}:{applied:s.applied===0?600:-s.applied,probe:60};
    const name=density?"保持厚度，把油的密度改为 "+patch.oilDensity+" kg/m³，油面与右水面的高度差会怎样？":
      oil?"在左管加 12 cm 油，左侧油面与右侧水面的高度差会怎样？":
      "把左端表压设为 "+fmt(patch.applied)+" Pa，右管水位会怎样变化？";
    if(oil&&Object.hasOwn(s,"probeLevel")){
      delete patch.probe;
      patch.probeLevel=columnReadings({...s,...patch}).left;
    }
    const n=columnReadings({...s,...patch});
    return compare(name,patch,oil?r.freeGap:r.right,oil?n.freeGap:n.right,"cm",
      (density?(patch.oilDensity>s.oilDensity?"油变密，界面表压升高，水位差增大，最上面两液面更接近。":"油变轻，界面表压降低，水位差减小，最上面两液面更远。"):oil?"油比水轻，水位差小于油层厚度。" :patch.applied>s.applied?"提高左端表压，右侧水面升高。":"降低左端表压，右侧水面降低。")+
      "看绿色探针，同一高度两侧水的表压都为 "+fmt(n.pRight)+" Pa。");
  }
  if(kind==="capillary"){
    const bore=s.bore<.75?1.25:.35;
    const a=capillaryReadings(s),b=capillaryReadings({...s,bore});
    return compare("保持接触角不变，把实验管内径调到 "+bore+" mm，液面相对水槽的平均高度会怎样？",{bore},a.rise,b.rise,"mm",
      s.contact===90?"接触角为 90°，表面张力没有竖直分量。":"内径越小，毛细升降幅度越大。"+(s.contact>90?"此时液面低于槽面，注意高度为负。":"此时管中液面升高。"));
  }
  if(kind==="freeSurface"){
    const a=s.tankAccel===0?3:-s.tankAccel,patch={tankAccel:a,slosh:0,progress:0};
    const n=surfaceTrial({...s,...patch}).readings;
    return {prompt:"从初始水量出发，向"+(a>0?"右":"左")+"加速 "+fmt(Math.abs(a))+" m/s²。稳定后哪端水更深？",
      patch,options:["左端","一样深","右端"],answer:n.leftDepth>n.rightDepth?0:2,
      result:"左 "+fmt(n.leftDepth)+" cm，右 "+fmt(n.rightDepth)+" cm。等效重力偏向加速度的反方向。"+
        (n.overflow>0?"有水溢出，稳态水量减少 "+fmt(n.overflow)+"%。":"")};
  }
  if(kind==="slice"){
    const position=Math.abs(s.position-50)>1?50:13;
    const patch={position,stage:2};
    const a=sliceReadings(s),b=sliceReadings({...s,...patch});
    return compare("方向不变，把截平面移到行程的 "+position+"%，截面面积会怎样？",patch,a.area,b.area,input.unit?input.unit+"²":"平方单位",
      "正视图中的截面有 "+b.vertices+" 个顶点。经过中心的平行截面面积最大，也可能有一段面积相同。");
  }
  if(kind==="pivot"){
    const m=pivotModel(s),before=m.frame(m.cues.before),after=m.frame(m.cues.catch);
    return compare("摆线刚碰钉子，绳子的拉力与碰钉前一瞬相比怎样变化？",{progress:m.cues.catch},
      before.tension,after.tension,"N","速率仍为 "+fmt(after.speed)+" m/s。半径缩短，同样的速率需要更大的向心力。");
  }
  if(kind==="opticalBench"){
    if("focal2" in s){
      const gap=Number(((s.gap>s.focal&&s.gap<s.focal+s.focal2)?s.focal+2*s.focal2:s.focal+.5*s.focal2).toPrecision(10));
      const r=opticalBenchReadings({...s,gap});
      return {prompt:"把两镜间距改为 "+gap+" cm，第二片透镜后的光束怎样传播？",patch:{gap},
        options:["会聚","平行","发散"],answer:r.imageDistance<0?2:0,result:"相对第二片的像距为 "+fmt(r.imageDistance)+" cm。"+
          (r.imageDistance<0?"第一片的焦点在第二片焦距以内，出射光发散。":"第一片的焦点在第二片焦距以外，光束再次会聚。")};
    }
    const patch={blocked:s.blocked<45?50:25};
    const a=opticalBenchReadings(s),b=opticalBenchReadings({...s,...patch});
    return compare("遮挡高度调到 "+patch.blocked+"%，通过透镜的光量怎样变？",patch,
      a.transmission,b.transmission,"%","通过的光量与圆形孔径的未遮挡面积成正比。露出的部分仍接收来自物体各点的光。");
  }
  if(kind==="balance"){
    const m=balanceReading(s);
    if(!m)return;
    const step=Math.min(.08*s.beamLength,.55*m.maxLeft);
    const d=m.rightLimit+step<=s.beamLength*1.4?step:-Math.min(.07*s.beamLength,.5*s.deskWidth);
    const offset=m.rightLimit+d;
    if(Math.abs(offset)>1.4*s.beamLength)return;
    const b=balanceReading({...s,offset});
    return {prompt:"把尺子右端伸出桌沿 "+fmt(b.rightOver)+" cm，当前载荷下放手会怎样？",patch:{offset},
      options:["保持平衡","临界","向右翻倒"],answer:b.margin<0?2:b.margin>0?0:1,
      result:"合重心"+(d>0?"越过右桌沿 ":"在右桌沿内侧 ")+fmt(Math.abs(d))+" cm。"+(d>0?"桌面已无法在重心正下方提供支持。":"支持力还能通过合重心。")};
  }
  if(kind==="rollingRace"){
    const r=rollingRaceReadings(s,input);
    if(r.blocked)return;
    const names=r.bodies.map(b=>b.name);
    const leaders=r.bodies.filter(b=>Math.abs(b.arrival-r.first)<1e-9);
    if(leaders.length!==1)return;
    return {prompt:"坡角和路程不变，谁先触线？",patch:{raceProgress:100*r.first/r.last},
      options:names,answer:r.bodies.indexOf(leaders[0]),result:leaders[0].name+"用时 "+fmt(r.first)+" s。"+
        "纯滚动时，I/(mR²) 越小，沿斜面的加速度越大。相比平动，转动分到的能量更少。"};
  }
}


// This panel operates on a snapshot. If the learner moves anything else,
// drop the snapshot and never write it back over the learner's new state.
const supported=new Set(["statistics","strings","liquid","freeSurface","slice","pivot","balance","rollingRace","opticalBench","capillary","sampling"]);
export function predictionPanel({scene,state,widget,set,button,toolbar}){
  const graph=scene.kind==="dynamicScene" && scene.input?.levels;
  if(!(graph || supported.has(scene.kind))||scene.input?.smooth||(scene.kind==="strings"&&!scene.input?.specified))return;
  let before,current,quiz,target,trial,feedback,hintOpen=false,holding=false;
  const targetStatus=document.createElement("span");
  targetStatus.className="prediction-delta";
  const panel=document.createElement("section");
  panel.className="prediction";panel.hidden=true;
  panel.style.cssText="font-size:13px;line-height:1.6;padding:10px 12px;gap:7px";
  const prompt=document.createElement("div");
  const live=document.createElement("span");
  live.setAttribute("role","status");
  live.style.cssText="position:absolute;clip-path:inset(50%);width:1px;height:1px;overflow:hidden";
  const choices=document.createElement("div");
  choices.className="row";
  panel.append(prompt,choices,live);
  toolbar.before(panel);
  function focusFirst(){
    choices.querySelector("button")?.focus({preventScroll:true});
    panel.scrollIntoView({block:"nearest"});
  }
  function close(){
    if(trial||current)parent.postMessage({type:"learning:trial-clear"},"*");
    current=null;before=null;quiz=null;target=null;
    trial=null;feedback=null;hintOpen=false;live.textContent="";
    delete panel.dataset.result;
    if(holding){
      // Dismissing a stale prediction must not move a canvas handle
      // underneath the pointer. The panel collapses on pointer release.
      prompt.textContent="条件已改变，松手后可直接查看新的解释。";
      choices.replaceChildren();
    }else panel.hidden=true;
    toggle.setAttribute("aria-expanded","false");
    toggle.textContent="先猜再试";
  }
  function offerTarget(){
    const task=targetFor(scene,state);
    if(!task)return;
    button("调参挑战",()=>{
      widget.stop?.();
      target=task;hintOpen=false;
      current={...state};
      trial={kind:"target",before:current};
      prompt.textContent=task.title+"  误差 ±"+task.tolerance;
      prompt.append(targetStatus);
      choices.replaceChildren();
      const hint=button("看提示",()=>{
        hintOpen=!hintOpen;
        hint.setAttribute("aria-expanded",String(hintOpen));
        hint.textContent=hintOpen?"收起提示":"看提示";
        feedback.hidden=!hintOpen;
      },false,choices);
      hint.setAttribute("aria-expanded","false");
      feedback=document.createElement("div");feedback.hidden=true;
      feedback.style.cssText="font-weight:400;font-size:13px;line-height:1.5";
      feedback.textContent=task.hint;
      prompt.append(feedback);
      button("回到起点",()=>{widget.stop?.();set(current);},false,choices);
      button("结束挑战",()=>{close();toggle.focus({preventScroll:true});},false,choices);
      toggle.textContent="先猜再试";
      toggle.setAttribute("aria-expanded","false");
      delete panel.dataset.result;
      set({});
      live.textContent=task.title;
      focusFirst();
    },false,choices).className="target-offer";
  }
  function resolve(i){
    const right=quiz.answer===i;
    current={...before,...quiz.patch};
    trial={kind:"prediction",before,choice:i};
    const result=(right?"猜对了，答案是「"+quiz.options[i]+"」。":"你选了「"+quiz.options[i]+"」。实际是「"+quiz.options[quiz.answer]+"」。")+quiz.result;
    set(quiz.patch);
    if(!current)return;
    prompt.textContent=result;
    live.textContent=result;
    panel.dataset.result=right?"yes":"no";
    choices.replaceChildren();
    if(!right)button("再试一次",()=>{
      const original=before;
      close();set(original);begin();
    },false,choices);
    button("还原刚才的设置",()=>{
      const original=before;
      close();set(original);toggle.focus({preventScroll:true});
    },false,choices);
    button("继续实验",()=>{close();toggle.focus({preventScroll:true});},false,choices);
    offerTarget();
    focusFirst();
  }
  function begin(){
    widget.stop?.();
    before={...state};
    quiz=prediction(scene,before);
    if(!quiz)return;
    parent.postMessage({type:"learning:trial-clear"},"*");
    current=before;
    prompt.textContent=quiz.prompt;
    live.textContent=quiz.prompt;
    delete panel.dataset.result;
    choices.replaceChildren();
    quiz.options.forEach((name,i)=>button(name,()=>resolve(i),false,choices));
    offerTarget();
    panel.hidden=false;
    toggle.textContent="收起预测";
    toggle.setAttribute("aria-expanded","true");
    focusFirst();
  }
  const toggle=button("先猜再试",()=>{
    if(current&&!target){close();return;}
    if(target)close();
    begin();
  });
  close();
  panel.onkeydown=e=>{
    if(e.key==="Escape"){close();toggle.focus({preventScroll:true});}
  };
  return {
    get active(){return !!current;},
    get trial(){return trial;},
    close,
    hold(){
      if(panel.hidden||holding)return;
      holding=true;
      panel.style.height=panel.getBoundingClientRect().height+"px";
      panel.style.overflow="hidden";
    },
    release(){
      if(!holding)return;
      holding=false;
      panel.style.height=panel.style.overflow="";
      if(!current)panel.hidden=true;
    },
    settled(note){
      if(!target)return;
      if(feedback&&feedback.textContent!==note.next)feedback.textContent=note.next;
      if(live.textContent!==note.finding)live.textContent=note.finding;
    },
    update(readings){
      if(target){
        const r=checkTarget(target,state,readings);
        if(targetStatus.textContent!==r.text)targetStatus.textContent=r.text;
        const result=r.reached?"yes":"trying";
        if(panel.dataset.result!==result)panel.dataset.result=result;
        if(!holding&&feedback&&!r.reached&&feedback.textContent!==r.hint)feedback.textContent=r.hint;
        return;
      }
      toggle.hidden=scene.kind==="rollingRace"&&(!Number.isFinite(readings.raceTime)||!readings.arrivalGap);
      if(current&&Object.keys(current).some(k=>current[k]!==state[k]))close();
    }
  };
}
