import {targetFor,checkTarget} from "./target.mjs";
import {capillaryReadings} from "./capillary.mjs";
import {columnReadings} from "./liquid.mjs";
import {surfaceTrial} from "./free-surface.mjs";
import {sliceReadings} from "./slice.mjs";
import {pivotModel} from "./pivot.mjs";
import {opticalBenchReadings} from "./optical-bench.mjs";
import {rollingRaceReadings} from "./rolling-race.mjs";
import {balanceReading} from "./balance.mjs";

const fmt=x=>String(Number(x.toPrecision(5)));
const changed=(a,b,unit)=>fmt(a)+" → "+fmt(b)+(unit?" "+unit:"");
const options=["减小","不变","增大"];
function compare(prompt,patch,a,b,unit,reason){
  const delta=Math.abs(a-b)<=1e-9*Math.max(1,Math.abs(a),Math.abs(b))?0:Math.sign(b-a);
  return {prompt,patch,options,answer:delta+1,result:changed(a,b,unit)+"。"+reason};
}

// Questions are generated from the current controls. Each answer reuses
// the same geometry or physics calculation as the next displayed frame.
export function prediction({kind,input},s){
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
const supported=new Set(["liquid","freeSurface","slice","pivot","balance","rollingRace","opticalBench","capillary"]);
export function predictionPanel({scene,state,widget,set,button,toolbar}){
  if(!supported.has(scene.kind)||scene.input?.smooth)return;
  let before,current,quiz,target;
  const targetStatus=document.createElement("span");
  targetStatus.className="prediction-delta";
  const panel=document.createElement("section");
  panel.className="prediction";panel.hidden=true;
  const prompt=document.createElement("div");
  prompt.setAttribute("role","status");
  const choices=document.createElement("div");
  choices.className="row";
  panel.append(prompt,choices);
  toolbar.before(panel);
  function focusFirst(){
    choices.querySelector("button")?.focus();
    panel.scrollIntoView({block:"nearest"});
  }
  function close(){
    current=null;before=null;quiz=null;target=null;
    panel.hidden=true;
    toggle.setAttribute("aria-expanded","false");
    toggle.textContent="先猜再试";
  }
  function offerTarget(){
    const task=targetFor(scene,state);
    if(!task)return;
    button("调参挑战",()=>{
      widget.stop?.();
      target=task;
      current={...state};
      prompt.textContent=task.title+" 允许误差 ±"+task.tolerance+" "+task.unit+"。";
      prompt.append(targetStatus);
      choices.replaceChildren();
      const hint=button("看提示",()=>{
        hint.remove();choices.append(task.hint);
      },false,choices);
      button("结束挑战",()=>{close();toggle.focus({preventScroll:true});},false,choices);
      toggle.textContent="先猜再试";
      toggle.setAttribute("aria-expanded","false");
      set({});
      focusFirst();
    },false,choices).className="target-offer";
  }
  function resolve(i){
    const right=quiz.answer===i;
    current={...before,...quiz.patch};
    const result=(right?"猜对了。":"你选了「"+quiz.options[i]+"」。实际是「"+quiz.options[quiz.answer]+"」。")+quiz.result;
    set(quiz.patch);
    if(!current)return;
    prompt.textContent=result;
    panel.dataset.result=right?"yes":"no";
    choices.replaceChildren();
    button("还原刚才的设置",()=>{
      const original=before;
      close();set(original);toggle.focus({preventScroll:true});
    },false,choices);
    button("继续实验",()=>{close();toggle.focus({preventScroll:true});},false,choices);
    offerTarget();
    focusFirst();
  }
  const toggle=button("先猜再试",()=>{
    if(current&&!target){close();return;}
    if(target)close();
    widget.stop?.();
    before={...state};
    quiz=prediction(scene,before);
    if(!quiz)return;
    current=before;
    prompt.textContent=quiz.prompt;
    delete panel.dataset.result;
    choices.replaceChildren();
    quiz.options.forEach((name,i)=>button(name,()=>resolve(i),false,choices));
    offerTarget();
    panel.hidden=false;
    toggle.textContent="收起预测";
    toggle.setAttribute("aria-expanded","true");
    focusFirst();
  });
  close();
  panel.onkeydown=e=>{
    if(e.key==="Escape"){close();toggle.focus({preventScroll:true});}
  };
  return {
    get active(){return !!current;},
    close,
    update(readings){
      if(target){
        const r=checkTarget(target,state,readings);
        if(targetStatus.textContent!==r.text)targetStatus.textContent=r.text;
        panel.dataset.result=r.reached?"yes":"trying";
        return;
      }
      toggle.hidden=scene.kind==="rollingRace"&&(!Number.isFinite(readings.raceTime)||!readings.arrivalGap);
      if(current&&Object.keys(current).some(k=>current[k]!==state[k]))close();
    }
  };
}
