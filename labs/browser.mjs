import { trianglePair } from "./triangle-pair.mjs";
import { fourierSquare } from "./fourier-square.mjs";
import { transformer, network } from "./architecture.mjs";
import { sendWidgetAction } from "./actions.mjs";
import { challengeFor } from "./challenges.mjs";
import { braking } from "./models.mjs";
import { statistics } from "./statistics.mjs";
import { perspective } from "./perspective.mjs";
import { division } from "./division.mjs";
import { mountMirror } from "./mirror.mjs";
import { diceLesson } from "./dice-lesson.mjs";
import { permutation } from "./permutation.mjs";
import { lunar as lunarPhases } from "./lunar.mjs";
import { lens } from "./lens.mjs";
import { lookup } from "./lookup.mjs";
import { largeAngle } from "./large-angle.mjs";
import { gas } from "./gas.mjs";
import { eclipses } from "./eclipses.mjs";
import { sorting } from "./sorting.mjs";
import { dissection } from "./dissection.mjs";
import { diffusion } from "./diffusion.mjs";
import { crosswalk } from "./crosswalk.mjs";
import { workshop } from "./workshop.mjs";
import { journey } from "./journey.mjs";
import { strings } from "./strings.mjs";
import { lamps } from "./lamps.mjs";
import { hydrogen } from "./hydrogen.mjs";
import { machines } from "./machines.mjs";
import { bounces } from "./bounces.mjs";
import { pricing } from "./pricing.mjs";
import { river } from "./river.mjs";
import { condensation } from "./condensation.mjs";
import { tides } from "./tides.mjs";
import { neutralization } from "./neutralization.mjs";
import { projection } from "./projection.mjs";
import { fluids } from "./fluids.mjs";
import { progression } from "./progression.mjs";
import { routeMotion } from "./route-motion.mjs";
import { cartPendulum } from "./cart-pendulum.mjs";
import { referenceFrames } from "./reference-frames.mjs";
import { flux } from "./flux.mjs";
import { drive } from "./drive.mjs";
import { doppler } from "./doppler.mjs";
import { sampling } from "./sampling.mjs";
import { linkage } from "./linkage.mjs";
import { windowLab } from "./window.mjs";
import { expansion } from "./expansion.mjs";
import { sound } from "./sound.mjs";
import { accumulation } from "./accumulation.mjs";
import { slice } from "./slice.mjs";
import { pivot } from "./pivot.mjs";
import {predictionPanel} from "./prediction.mjs";
import {explainState,explainTrial} from "./coach.mjs";
import { liquid,columnReadings } from "./liquid.mjs";
import { opticalBench } from "./optical-bench.mjs";
import { curveArea } from "./curve-area.mjs";
import { rollingRace } from "./rolling-race.mjs";
import { freeSurface } from "./free-surface.mjs";
import { balance } from "./balance.mjs";
import { capillary } from "./capillary.mjs";
import { stoma } from "./stoma.mjs";
import { unet } from "./unet.mjs";
import { seasons } from "./seasons.mjs";
import { cellMap } from "./cell-map.mjs";
import { leaf } from "./leaf.mjs";
import { ecology } from "./ecology.mjs";
import { osmosis } from "./osmosis.mjs";
import { rainbow } from "./rainbow.mjs";
import { acidity } from "./acidity.mjs";
import { atmosphere, curve, dragOnCanvas, interference } from "./experiments.mjs";
import { monty } from "./monty.mjs";
import { attention, binarySearch, clamp, diceSupport, factorialTrace, fibonacciTrace, market, marketCeiling, moonPosition, period, seaBreeze, signalAt, signalDuration, signalPhases } from "./models.mjs";
import { busBraking, lunar, supplyDemand, waves } from "./visuals.mjs";
import { coast, pendulumFrame, pendulums } from "./dynamics.mjs";

import { affineScene } from "./affine.mjs";
import { traceScene } from "./trace.mjs";
import { dynamicScene } from "./stage.mjs";
const makers = { affineScene, traceScene, dynamicScene, progression, routeMotion, trianglePair, fourierSquare, unet, stoma, capillary, balance, freeSurface, curveArea, rollingRace, opticalBench, liquid, pivot, slice, accumulation, sound, expansion, windowLab, linkage, sampling, doppler, drive, flux, cartPendulum, referenceFrames, fluids, projection, workshop, neutralization, tides, condensation, river, pricing, bounces, machines, hydrogen, lamps, strings, journey, diffusion, dissection, sorting, eclipses, transformer, network, mirror:mountMirror, gas, lens, largeAngle, lookup, diceLesson, lunar:lunarPhases, permutation, statistics, perspective, division, cellMap, leaf, ecology, rainbow, acidity, curve, interference, seasons, sky: atmosphere };
const palette = ["#157b70","#365d9c","#a36434","#9c4669"];
function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
}
function canvasView(root, draw) {
  const canvas = element("canvas");
  canvas.setAttribute("role","img");
  canvas.setAttribute("aria-label",root.getAttribute("aria-label"));
  root.dataset.canvas = "";
  root.append(canvas);
  let width = 0, height = 0, ratio = 0;
  return state => {
    const nextWidth = canvas.clientWidth, nextHeight = canvas.clientHeight;
    const nextRatio = Math.min(devicePixelRatio || 1, 2);
    if (nextWidth !== width || nextHeight !== height || ratio !== nextRatio) {
      width = nextWidth; height = nextHeight; ratio = nextRatio;
      canvas.width = Math.round(width * ratio); canvas.height = Math.round(height * ratio);
    }
    const context=canvas.getContext("2d");
    context.setTransform(ratio,0,0,ratio,0,0);
    context.clearRect(0,0,width,height);
    draw(context,width,height,state);
  };
}
function meters(root, labels) {
  const rows = labels.map((label, index) => {
    const row = element("div",undefined,"meter");
    const track = element("i"), fill = element("b"), reading = element("strong");
    fill.style.setProperty("--color",palette[index%palette.length]);
    track.append(fill);
    row.append(element("span",label),track,reading);
    root.append(row);
    return {fill,reading};
  });
  return values => rows.forEach(({fill,reading},index) => {
    const value = clamp(values[index],0,100);
    fill.style.setProperty("--fill",value+"%");
    reading.textContent=value.toFixed(1)+"%";
  });
}
makers.binary = lab => {
  const input=lab.scene.input;
  const {items,prediction,base=0,english:en=false}=input;
  let playing=false, timer, wrong=-1;
  const trace=()=>binarySearch(items,lab.state.target,input);
  const playLabel=en?"Play":"播放";
  function stop(){playing=false;clearTimeout(timer);play.textContent=playLabel;}
  function move(step){
    wrong=-1;
    lab.set({step:clamp(step,0,trace().length-1)});
  }
  function tick(){
    if (lab.state.step>=trace().length-1){stop();return;}
    move(lab.state.step+1);
    timer=setTimeout(tick,900);
  }
  function predict(index){
    const next=trace()[lab.state.step+1];
    if(next?.mid===undefined)return;
    if(index===next.mid)move(lab.state.step+1);
    else { wrong=index; lab.set({}); }
  }
  const previous=lab.button(en?"Previous":"上一步",()=>{stop();move(lab.state.step-1);});
  const next=lab.button(en?"Next":"下一步",()=>{stop();move(lab.state.step+1);},true);
  const play=lab.button(playLabel,()=>{
    if(playing){stop();return;}
    if(lab.state.step>=trace().length-1)move(0);
    playing=true;
    play.textContent=en?"Pause":"暂停";
    tick();
  });
  const resetTarget=()=>{stop();wrong=-1;return {step:0};};
  lab.control("target",en?"Search target":"查找目标",-10000,10000,1,"",resetTarget,"number");
  lab.button(en?"Find first value":"查找首项",()=>lab.set({target:items[0],...resetTarget()}));
  lab.button(en?"Find last value":"查找末项",()=>lab.set({target:items.at(-1),...resetTarget()}));

  const head=element("div",undefined,"binary-head");
  const comparison=element("strong",undefined,"comparison");
  const targetLabel=element("span",undefined,"binary-target");
  head.append(comparison,targetLabel);
  const row=element("div",undefined,"tiles");
  row.style.setProperty("--tile-count",Math.min(items.length,8));
  const tiles=items.map((value,index)=>{
    const tile=prediction?lab.button("",()=>predict(index),false,row):element("div");
    tile.className="tile";
    tile.append(element("span",value),element("small",index+base,"tile-index"));
    if(!prediction)row.append(tile);
    return tile;
  });
  const caption=element("p",undefined,"binary-caption");
  lab.stage.dataset.panel="binary";
  lab.stage.append(head,row,caption);

  function onKey(event){
    if(prediction||event.altKey||event.ctrlKey||event.metaKey||!["ArrowLeft","ArrowRight"].includes(event.key))return;
    if(event.target.closest("input,button"))return;
    event.preventDefault();stop();move(lab.state.step+(event.key==="ArrowRight"?1:-1));
  }
  document.addEventListener("keydown",onKey);

  return {
    stop,
    reset(){wrong=-1;lab.set(lab.scene.defaults);},
    chapter:({step})=>step===0?0:step>=trace().length-1?2:1,
    cues:{ start:()=>({step:0}),compare:()=>({step:prediction?lab.state.step:1}),finish:()=>({step:prediction?lab.state.step:trace().length-1}) },
    render({target,step}){
      const steps=trace();
      const i=clamp(step,0,steps.length-1);
      const {low,high,mid,found,text,best}=steps[i];
      const nextStep=steps[i+1];
      const candidate=nextStep??steps[i];
      const guessing=prediction&&nextStep?.mid!==undefined;
      const count=found?1:Math.max(0,candidate.high-candidate.low+1);
      const hit=found?(best??mid):undefined;
      targetLabel.textContent=(en?"Target ":"目标 ")+target;
      comparison.textContent=found?(en?"Found at index ":"命中下标 ")+(hit+base)
        :mid===undefined?(i===0?(en?"Ready":"等待第一次比较"):(en?"No candidates":"候选区间为空"))
        :items[mid]+(items[mid]===target?" = ":items[mid]<target?" < ":" > ")+target;
      head.dataset.result=found?"hit":mid===undefined?"idle":"compare";
      tiles.forEach((tile,index)=>{
        const active=index===mid;
        const retained=index>=candidate.low&&index<=candidate.high&&!found;
        const discarded=index>=low&&index<=high&&!retained&&!active;
        tile.className="tile"+(index===hit?" hit":active||index===best?" current":retained?" candidate":discarded?" discarded":" excluded")+
          (guessing&&wrong===index?" wrong":"");
        tile.querySelector("small").textContent=index===best&&!found?(en?"Saved ":"暂存 ")+(index+base):index+base;
        if(prediction){
          tile.disabled=!guessing||!retained;
          tile.setAttribute("aria-label",en?"Guess index "+(index+base)+", value "+items[index]:"预测下标 "+(index+base)+"，数值 "+items[index]);
        } else {
          const marks=[index===hit&&(en?"Match":"命中"),active&&(en?"Midpoint":"中点"),retained&&(en?"Kept":"保留"),discarded&&(en?"Ruled out":"本轮排除")];
          tile.setAttribute("aria-label",[items[index],(en?"Index ":"下标 ")+(index+base),...marks.filter(Boolean)].join(en?", ":"，"));
        }
      });
      caption.textContent=guessing?(en?"Choose the midpoint in the remaining range.":"在保留范围内点击你预测的中点。")
        :found?(en?"Try another value in Search target.":"修改下方查找目标，再试一个不同的值。")
        :count===0?(best===undefined?(en?"Target not found.":"数组中没有这个目标。"):(en?"Use the saved index.":"区间已空，返回暂存下标。"))
        :(en?"Remaining indices ":"保留范围为下标 ")+(candidate.low+base)+" – "+(candidate.high+base);
      lab.status.textContent=guessing&&wrong>=0
        ?en?"Index "+(wrong+base)+" is not the midpoint. Average both boundaries and round down.":"下标 "+(wrong+base)+" 不是中点。用左右边界的下标平均值向下取整，再试一次。"
        :text;
      previous.disabled=i===0;
      play.hidden=prediction;
      next.hidden=guessing;
      next.disabled=i===steps.length-1;
      return { comparisons:i-Number(i>0&&mid===undefined),candidates:count };
    }
  };
};

makers.attention = lab => {
  const {tokens,values,query,heads=1}=lab.scene.input;
  const groups=Array.from({length:heads},(_,h)=>tokens.map((_,i)=>(h===0?"score":"head"+(h+1)+"Score")+i));
  const current=state=>clamp(Math.round(state.head??0),0,heads-1);
  const sentence=element("p",undefined,"attention-query");
  for(const part of query.split(/(【[^】]+】)/).filter(Boolean))
    sentence.append(part.startsWith("【")?element("mark",part.slice(1,-1)):document.createTextNode(part));
  const title=element("div",undefined,"attention-title");
  title.append(sentence,element("span",heads>1?"教学示例 · "+heads+" 头":"教学示例"));
  const choices=element("div",undefined,"attention-choices");
  choices.hidden=heads===1;
  choices.setAttribute("role","group");
  choices.setAttribute("aria-label","切换注意力头");
  choices.style.setProperty("--heads",Math.min(4,heads));
  const chooser=heads===1?[]:groups.map((_,index)=>{
    const name="第"+"一二三四五六七八"[index]+"头";
    const button=lab.button(name,()=>lab.set({head:index}),false,choices);
    button.setAttribute("aria-label",name);
    const cells=tokens.map(()=>{
      const cell=element("i");cell.setAttribute("aria-hidden","true");
      return cell;
    });
    const strip=element("span");
    strip.append(...cells);
    button.append(strip);
    return {button,cells};
  });
  const header=element("div",undefined,"attention-head");
  const groupLabel=element("span","归一化权重");
  header.append(element("span","词语 · 匹配分数"),groupLabel);
  const tools=element("div",undefined,"attention-tools");
  lab.control("temperature","温度",.1,3,.1,"",null,"range",tools,heads>1?"共用温度":"温度");
  const stack=element("div",undefined,"attention-bars");
  // Long examples get explicit pages rather than a second, easy-to-miss
  // scroll area. All tokens still participate in the same softmax.
  const pager=element("div",undefined,"attention-pages");
  const pageSize=tokens.length<=5?tokens.length:Math.ceil(tokens.length/Math.ceil(tokens.length/4));
  let page=0;
  pager.hidden=tokens.length<=pageSize;
  const prev=lab.button("上一组",()=>{page--;lab.set({});},false,pager);
  const position=element("span");
  pager.append(position);
  const next=lab.button("下一组",()=>{page++;lab.set({});},false,pager);
  const outputStrip=element("div",undefined,"attention-output");
  const panes=groups.map((keys,head)=>{
    const lane=element("div");
    stack.append(lane);
    const bars=tokens.map((token,i)=>{
      const row=element("div",undefined,"meter attention-row");
      const input=element("div",undefined,"attention-score");
      lab.control(keys[i],"「"+token+"」匹配分数",-6,6,.1,"",null,"range",input,token);
      const track=element("i"),fill=element("b"),value=element("strong");
      track.append(fill);
      row.append(input,track,value);
      lane.append(row);
      return {row,fill,value};
    });
    const reading=element("strong");
    const plot=element("div",undefined,"attention-vector");
    const dimensions=values[0].map((_, i)=>{
      const axis=element("i");
      const fill=element("b");
      axis.style.setProperty("--component",i===0?"#277b65":"#527da8");
      axis.append(fill);
      plot.append(axis);
      return fill;
    });
    const tag=element("div");
    tag.append(element("span",heads===1?"加权输出":"第 "+(head+1)+" 头输出"),reading,plot);
    outputStrip.append(tag);
    return {lane,bars,reading,dimensions,tag};
  });
  lab.stage.dataset.panel="attention";
  lab.stage.append(title,choices,tools,header,stack,pager,outputStrip);
  const changedScores=focus=>{
    if(focus)page=0;
    return Object.fromEntries(groups[current(lab.state)].map((key,i)=>[key,i===0&&focus?4:0]));
  };
  lab.button("均匀分配",()=>lab.set(changedScores(false)));
  lab.button("突出首词",()=>lab.set(changedScores(true)));
  const initialScores=()=>Object.fromEntries(groups[current(lab.state)].map(key=>[key,lab.scene.defaults[key]]));
  if(heads>1)lab.button("还原当前头",()=>lab.set(initialScores()));
  return {
    reset(){page=0;lab.set(lab.scene.defaults);},
    cues:{
      compare:()=>({head:0}),
      temperature:()=>({temperature:lab.scene.defaults.temperature,...initialScores()}),
      equal:()=>changedScores(false),focus:()=>changedScores(true)
    },
    render(state){
      const active=current(state);
      const begin=page*pageSize,end=Math.min(tokens.length,begin+pageSize);
      prev.disabled=page===0;
      next.disabled=end===tokens.length;
      if(!pager.hidden)position.textContent="第 "+(begin+1)+"–"+end+" 词，共 "+tokens.length+" 词";
      if(heads>1)groupLabel.textContent="第 "+(active+1)+" 头权重";
      const results=groups.map(keys=>attention(keys.map(key=>state[key]),values,state.temperature));
      panes.forEach(({lane,bars,reading,dimensions,tag},index)=>{
        lane.hidden=index!==active;
        const {weights,output}=results[index];
        const largest=Math.max(...weights), spread=largest-Math.min(...weights);
        // The miniature strips compare every head at once. Only the active
        // editor needs rows, and a pair still shows both output vectors.
        if(heads>1) {
          const {button,cells}=chooser[index];
          button.setAttribute("aria-pressed",String(index===active));
          button.title=tokens.map((word,i)=>word+" "+(100*weights[i]).toFixed(1)+"%").join(" · ");
          cells.forEach((cell,i)=>cell.style.opacity=String(.1+.9*Math.sqrt(weights[i])));
          tag.hidden=heads>2 && index!==active;
          tag.toggleAttribute("data-active",index===active);
        }
        const text="["+output.map(value=>value.toFixed(3)).join(", ")+"]";
        if(reading.textContent!==text)reading.textContent=text;
        if(index!==active && heads>2)return;
        bars.forEach(({row,fill,value},i)=>{
          row.hidden=i<begin||i>=end;
          row.toggleAttribute("data-most",spread>1e-9&&weights[i]===largest);
          fill.style.setProperty("--fill",weights[i]*100+"%");
          value.textContent=(weights[i]*100).toFixed(1)+"%";
        });
        dimensions.forEach((fill,axis)=>fill.style.setProperty("--fill",clamp(output[axis],0,1)*100+"%"));
      });
      const {weights,output}=results[active];
      const max=Math.max(...weights);
      const ties=tokens.filter((_,i)=>Math.abs(weights[i]-max)<1e-9);
      lab.status.textContent = max-Math.min(...weights)<1e-8
        ? "所有词得分相同，调温度也会均分。提高任意一个词的得分再试。"
        : (ties.length>1?ties.length+" 个词并列最高，各":"「"+tokens[weights.indexOf(max)]+"」权重最高，")+"占 "+(max*100).toFixed(1)+"%。"+(heads>1?"色块按词序排列，颜色越深权重越大。":"降低温度会让高分词更突出。");
      return {component1:output[0],component2:output[1],total:weights.reduce((a,b)=>a+b,0)*100,peak:max*100};
    }
  };
};
makers.monty = monty;
makers.moon = lab => {
  const draw=canvasView(lab.stage,lunar);
  lab.control("phase","公转角度",0,360,1,"°");
  const orbit=lab.stage.querySelector("canvas");
  orbit.style.touchAction="none";
  orbit.style.cursor="grab";
  let dragging=null;
  function seek(event){
    const {left,top,width,height}=orbit.getBoundingClientRect();
    const angle=Math.atan2(height/2-(event.clientY-top),event.clientX-left-width/2)*180/Math.PI;
    lab.set({phase:Math.round((angle+360)%360)});
  }
  orbit.addEventListener("pointerdown",event=>{
    if(lab.state.earthView || event.button>0)return;
    stop();
    dragging=event.pointerId;
    orbit.setPointerCapture(dragging);
    seek(event);
  });
  orbit.addEventListener("pointermove",event=>{if(event.pointerId===dragging)seek(event);});
  orbit.addEventListener("lostpointercapture",()=>{dragging=null;});
  lab.choice("spin",[["不自转",0],["同步自转",1]]);
  lab.choice("earthView",[["太空俯视",0],["地球视角",1]]);
  const stop=lab.animate("播放公转","phase",360,25);
  return {stop,cues:{half:()=>({phase:180,spin:0}),sync:()=>({phase:180,spin:1})},
    render(state){
      draw(state);
      const {facing}=moonPosition(state.phase,state.spin);
      lab.status.textContent=facing>1e-6?"这一刻标记朝向地球。拖动轨道上的位置，可以改变公转角度。":facing< -1e-6?"这一刻标记转到地球看不到的一面。":"这一刻标记到了月面边缘。";
      return {facing};
    }
  };
};
makers.breeze = lab => {
  const {observations}=lab.scene.input;
  const day=observations?12:14, night=observations?0:2;
  let windPhase=0;
  const draw=canvasView(lab.stage, (ctx,w,h,state)=>coast(ctx,w,h,{...state,observations,windPhase}));
  const modes=element("div",undefined,"scene-controls");
  if(!observations){
    lab.control("hour","时间",0,24,.25," 时",null,"range",modes);
    lab.control("amplitude","陆地温度日振幅",2,12,.5," °C");
  }
  lab.stage.after(modes);
  const stopClock=observations?()=>{}:lab.animate("播放昼夜","hour",24,1.25);
  let lastTime=0,windFrame=0;
  function flow(now){
    if (lastTime && now-lastTime>32){
      const {difference}=seaBreeze(lab.state.hour,lab.state.amplitude,observations);
      windPhase+=Math.min(100, now-lastTime)*Math.min(1,Math.abs(difference)/7)*.00072;
      draw(lab.state);
      lastTime=now;
    }
    lastTime ||= now;
    windFrame=requestAnimationFrame(flow);
  }
  function stopWind(){
    cancelAnimationFrame(windFrame);
    lastTime=windFrame=0;
    wind.textContent="显示气流";
  }
  function stop(){stopClock();stopWind();}
  function startWind(){
    if(!windFrame)windFrame=requestAnimationFrame(flow);
    wind.textContent="暂停气流";
  }
  const wind=lab.button("显示气流",()=>windFrame?stopWind():startWind());
  if(!matchMedia("(prefers-reduced-motion: reduce)").matches)startWind();
  if(!observations)dragOnCanvas(lab.stage,(x)=>{
    stopClock();
    const hour=lab.state.hour;
    return (next,_,width)=>lab.set({hour:clamp(Math.round((hour+(next-x)/width*24)*4)/4,0,24)});
  });
  const dayButton=lab.button(observations?"白天数据":"下午 2 点",()=>{stopClock();lab.set({hour:day});},false,modes);
  const nightButton=lab.button(observations?"夜间数据":"凌晨 2 点",()=>{stopClock();lab.set({hour:night});},false,modes);
  return {stop, pauseForCue:stopClock,cues:{day:()=>({hour:day}),night:()=>({hour:night})},
    render(state){
      draw(state);const {land,sea,difference}=seaBreeze(state.hour,state.amplitude,observations);
      dayButton.setAttribute("aria-pressed",String(state.hour===day));
      nightButton.setAttribute("aria-pressed",String(state.hour===night));
      lab.status.textContent=(observations?"题给读数。":"左右拖动切换时刻。")+
        (Math.abs(difference)<.25?"海陆温差很小，局地热力环流变弱。":difference>0?"海风，近地面从海洋吹向陆地。":"陆风，近地面从陆地吹向海洋。");
      return {land,sea,difference};
    }
  };
};
makers.beat = lab => {
  const draw=canvasView(lab.stage,waves);
  lab.control("f1","频率一",1,2000,1," Hz",null,"number");
  lab.control("f2","频率二",1,2000,1," Hz",null,"number");
  lab.choice("detail",[["观察包络",0],["12 ms 波形",1]]);
  const compare=lab.button("设为同频",()=>{
    const {f1,f2}=lab.state;
    lab.set({f2:f1===f2?f1+(f1<=1998?2:-2):f1,detail:0});
  });
  return {cues:{envelope:()=>({detail:0}),carrier:()=>({detail:1})},
    render(state){
      draw(state);
      const frequency=Math.abs(state.f1-state.f2);
      compare.textContent=frequency?"设为同频":"改为相差 2 Hz";
      lab.status.textContent=frequency?state.detail?"橙线是两波的和，绿色边界是振幅包络。":"频差为 "+frequency+" Hz。相邻强音间隔约 "+Number((1/frequency).toPrecision(5))+" 秒。":
        state.detail?"两个波同频同相，合波振幅恒定。橙线起伏表示振动，不代表有拍频。":"频率相同，包络保持水平，没有相邻强音间隔。";
      return {frequency,interval:frequency?1/frequency:null};
    }
  };
};
makers.pendulum = lab => {
  const draw=canvasView(lab.stage,pendulums);
  lab.control("left","左摆摆长",.2,4,.01," m");
  lab.control("right","右摆摆长",.2,4,.01," m");
  if ("gravity" in lab.state) lab.control("gravity","重力加速度",1,40,.01," m/s²",()=>({time:0}));
  lab.control("time","实验时间",0,30,.01," s");
  const stop=lab.animate("同时释放","time",30,1,{once:true});
  dragOnCanvas(lab.stage,(x,y,w,h)=>{
    stop();
    const {origin,floor,scale,range}=pendulumFrame(w,h);
    if(y>=floor){
      const span=2*Math.max(period(lab.state.left,lab.state.gravity),period(lab.state.right,lab.state.gravity));
      const first=Math.floor(lab.state.time/span)*span;
      return px=>lab.set({time:first+span*clamp((px-20)/(w-40),0,1)});
    }
    const index=Number(x>w/2);
    return (px,py)=>lab.set({
      [index?"right":"left"]:Math.round(Math.hypot(px-range[index],Math.max(0,py-origin))/scale*100)/100,
      time:0
    });
  });
  return {stop,cues:{compare:()=>({time:0}),after:()=>({time:period(lab.state.right,lab.state.gravity)})},
    render(state){
      draw(state);
      const leftPeriod=period(state.left,state.gravity),rightPeriod=period(state.right,state.gravity);
      lab.status.textContent="拖动摆球改变摆长，拖下方角度曲线回看。右摆走一周时，左摆完成 "+Number((rightPeriod/leftPeriod).toFixed(3))+" 个周期。";
      return {leftPeriod,rightPeriod,ratio:rightPeriod/leftPeriod};
    }
  };
};
makers.braking = lab => {
  const draw=canvasView(lab.stage,busBraking);
  lab.control("time","刹车后时间",0,1,.01," s");
  if ("initialSpeed" in lab.state) lab.control("initialSpeed","初速度",1,45,.1," m/s");
  lab.control("deceleration","公交车减速度",.1,12,.1," m/s²");
  lab.choice("busView",[["看地面",0],["坐在车内看",1]]);
  const stop=lab.animate("播放刹车","time",1,.55);
  return {stop,cues:{brake:()=>({time:1,busView:0}),relative:()=>({time:1,busView:1})},
    render(state) {
      draw(state);
      lab.status.textContent=state.busView?"车内看：人体相对公交车向前移动。":"地面看：车速度变小，人体仍近似保持原先的速度。";
      return braking(state);
    }
  };
};
makers.dice = lab => {
  const {sides,face,event}=lab.scene.input;
  lab.choice("filtered",[["全部结果",0],["只看符合条件",1]]);
  const options=[["至少一个 "+face,0],["第一枚为 "+face,1],["第二枚为 "+face,2]];
  if(Object.hasOwn(lab.state,"known")){
    const controls=element("div",undefined,"row");
    controls.setAttribute("role","group");
    controls.setAttribute("aria-label","更换已知条件");
    lab.choice("known",options,controls);
    lab.stage.append(controls);
  }
  const grid=element("div",undefined,"dice");
  grid.style.setProperty("--sides",sides);
  grid.style.gridAutoRows="1fr";
  lab.stage.append(grid);
  return {cues:{sample:()=>({filtered:0}),condition:()=>({filtered:1})},
    render({filtered,known=0}){
      const {pairs,good}=diceSupport(sides,face,event,["either","first","second"][known]);
      const byPosition=new Map(pairs.map(pair=>[(pair.a-1)*sides+pair.b-1,pair]));
      grid.replaceChildren();
      for(let i=0;i<sides*sides;i++){
        const item=byPosition.get(i);
        const cell=element("span",!item&&filtered?"":Math.floor(i/sides+1)+","+ (i%sides+1));
        if(item)cell.className=item.match?"match":"eligible";
        grid.append(cell);
      }
      lab.status.textContent=options[known][0]+" 时，绿色格共 "+pairs.length+" 个，其中深绿色 "+good+" 个。条件概率为 "+good+"/"+pairs.length+"。";
      return {eligible:pairs.length,good,chance:good/pairs.length*100};
    }
  };
};
makers.market = lab => {
  const draw=canvasView(lab.stage,supplyDemand);
  const withTemperature=Object.hasOwn(lab.state,"temperature");
  const baseline=withTemperature?{temperature:20}:{demand:0};
  const decrease=lab.scene.input.decrease;
  const increase=withTemperature?{temperature:30}:{demand:decrease?-3:4};
  const both={...increase,cost:withTemperature?3.5:decrease?3:4};
  if(withTemperature)lab.control("temperature","气温",20,40,1," °C");
  else lab.control("demand",decrease?"需求变化":"需求增量",decrease?-5:0,decrease?0:7,.25);
  lab.control("cost","供给成本增幅",0,decrease?5:7,.25);
  lab.button(withTemperature?"只升高气温":decrease?"只减少需求":"只增加需求",()=>lab.set({...increase,cost:0}));
  lab.button("两种冲击同现",()=>lab.set(both));
  return {cues:{base:()=>({...baseline,cost:0}),both:()=>both},
    render({temperature,demand,cost}){
      const shift=withTemperature?(temperature-20)*.35:demand;
      draw({demand:shift,cost});
      const {quantity,price}=market(shift,cost);
      lab.status.textContent="绿线是需求，蓝线是供给。交点表示均衡价格和数量。";
      return {quantity,price};
    }
  };
};
makers.ceiling = lab => {
  const {supply,intercept,demand}=lab.scene.input;
  const eq=marketCeiling(0,supply,intercept,demand).equilibrium;
  const given=lab.scene.defaults.cap;
  const maximum=Math.max(eq*1.45,given*1.15);
  const label=x=>Number(x.toPrecision(5)).toString();
  const top=34;
  const priceY=(p,h)=>h-33-(h-33-top)*p/maximum;
  const draw=canvasView(lab.stage,(ctx,w,h,{cap,price,supply:qs,demand:qd,shortage})=>{
    const l=54,r=w-20,t=top,b=h-33;
    const green="#0c7866",blue="#345ea4",orange="#b65a12",muted="#5b7174";
    const point=(q,p)=>[l+(r-l)*q/intercept,b-(b-t)*p/maximum];
    function text(s,x,y,color,align="center",maxWidth=76){
      ctx.textAlign=align;
      ctx.fillStyle=color;
      ctx.font="600 12px system-ui";
      ctx.fillText(s,x,y,maxWidth);
    }
    function line(a,b,color,dashes=[]){
      ctx.setLineDash(dashes);ctx.strokeStyle=color;ctx.lineWidth=2;
      ctx.beginPath();ctx.moveTo(...point(...a));ctx.lineTo(...point(...b));ctx.stroke();ctx.setLineDash([]);
    }
    ctx.fillStyle="#fff";ctx.fillRect(0,0,w,h);
    text("价格",12,20,muted,"left");
    text("供给",w*.29,20,green);
    text("需求",w*.48,20,blue);
    text("最高限价 "+label(cap),w-14,20,orange,"right",w*.36);
    text("数量",r,b+24,muted,"right");
    text("0",l-8,b+4,muted,"right");
    for(let i=1;i<5;i++){
      const p=i*maximum/5;
      line([0,p],[intercept,p],"#edf2f2",[2,5]);
    }
    const [ex,ey]=point(supply*eq,eq);
    line([0,eq],[supply*eq,eq],"#bac8c7",[3,4]);
    line([0,0],[0,maximum],"#a2b6b3");line([0,0],[intercept,0],"#a2b6b3");
    const supplyEnd=Math.min(maximum,intercept/supply), demandEnd=Math.min(maximum,intercept/demand);
    line([0,0],[supply*supplyEnd,supplyEnd],green);
    line([intercept,0],[intercept-demand*demandEnd,demandEnd],blue);
    line([0,cap],[intercept,cap],orange,[6,4]);
    const cy=priceY(cap,h);
    text(label(eq),l-7,ey+4,muted,"right",43);
    if(cap>0 && cy<b-16 && Math.abs(cy-ey)>15)text(label(cap),l-7,cy+4,orange,"right",43);
    const [left]=point(qs,price),[right]=point(qd,price);
    const gap=right-left;
    if(shortage>1e-8){
      line([qs,price],[qd,price],"#bd503c");
      if(gap>58) {
        text(label(qs),left,b+15,green,"center",46);
        text(label(qd),right,Math.min(b+15,h-19),blue,"center",36);
      }
    }
    for(const [q,color] of [[qs,green],[qd,blue]]){
      line([q,price],[q,0],color+"4d",[3,4]);
      ctx.fillStyle=color;ctx.beginPath();ctx.arc(...point(q,price),4,0,2*Math.PI);ctx.fill();
    }
    ctx.beginPath();ctx.arc(ex,ey,5,0,2*Math.PI);ctx.fillStyle="#193f44";ctx.fill();
    ctx.strokeStyle="#fff";ctx.lineWidth=1.5;ctx.stroke();
    text("E",ex>r-30?ex-14:ex+13,ey+(cy<ey && ey-cy<26?16:-8),"#193f44");
    const cx=r-8;
    ctx.beginPath();ctx.arc(cx,cy,11,0,2*Math.PI);ctx.fillStyle=orange+"2d";ctx.fill();
    ctx.beginPath();ctx.arc(cx,cy,6,0,2*Math.PI);ctx.fillStyle=orange;ctx.fill();
    ctx.strokeStyle="#fff";ctx.stroke();
  });
  const sliderStep=10**Math.floor(Math.log10(maximum/500));
  lab.control("cap","最高限价",0,maximum,sliderStep);
  dragOnCanvas(lab.stage,(_x,y,_w,h)=>{
    const offset=y-priceY(lab.state.cap,h);
    if(Math.abs(offset)>18)return;
    return (_x,next,_width,height)=>{
      const value=clamp((height-33-next+offset)*maximum/(height-33-top),0,maximum);
      const near=[eq,given].sort((a,b)=>Math.abs(a-value)-Math.abs(b-value))[0];
      const snap=Math.abs(value-near)*(height-33-top)/maximum<4;
      lab.set({cap:snap?near:Number((Math.round(value/sliderStep)*sliderStep).toPrecision(10))});
    };
  });
  lab.button("移到均衡价",()=>lab.set({cap:eq}));
  return {cues:{given:()=>({cap:given}),binding:()=>({cap:eq*.6}),free:()=>({cap:eq*1.18})},
    render({cap}){
      const result=marketCeiling(cap,supply,intercept,demand);
      draw({cap,...result});
      lab.status.textContent="上下拖动橙色限价线。"+(cap<eq?"红线标出需求量比供给量多出的 "+label(result.shortage)+" 个单位。":"限价达到或超过均衡价，成交价留在交点 E。");
      return result;
    }
  };
};
makers.osmosis = osmosis;
function diagramText(node, fragments) {
  if (typeof fragments === "string") {
    node.textContent=fragments;
    return node;
  }
  node.replaceChildren(...fragments.map(fragment=>{
    if (!fragment.math) return document.createTextNode(fragment.text);
    const math=element("span",undefined,"diagram-math");
    // MathML is rendered by the server with KaTeX trust disabled.
    math.innerHTML=fragment.math;
    return math;
  }));
  return node;
}

makers.recursion = lab => {
  const fibonacci = lab.scene.input.algorithm === "fibonacci";
  const gcd = lab.scene.input.algorithm === "gcd";
  const permutation=lab.scene.input.algorithm==="permutation";
  const named=gcd||permutation;
  const name = n => named ? n : fibonacci ? "F("+n+")" : n+"!";
  function permutationTrace(letters) {
    const stack=[],steps=[],results=[];
    const save=(phase,text)=>steps.push({phase,stack:[...stack],text,results:[...results]});
    function visit(prefix,remaining) {
      stack.unshift(prefix||"∅");
      save("call",prefix?"选 "+prefix.at(-1)+"，当前前缀为 "+prefix+"。":"从空前缀开始，先选第一个字符。");
      if (!remaining.length) {
        results.push(prefix);
        save("base","所有字符都用完了，记录 "+prefix+"。");
      }
      for(const char of remaining)visit(prefix+char,remaining.replace(char,""));
      stack.shift();
      save("return",prefix?"撤销 "+prefix.at(-1)+"，回到 "+stack[0]+"。":"所有分支都已遍历，共找到 "+results.length+" 种排列。");
    }
    save("ready","用下一步展开调用栈，或直接跳到下一种排列。");
    visit("",letters);
    return steps;
  }
  function euclideanTrace(a,b) {
    const stack=[],steps=[{phase:"ready",stack:[]}];
    // Both inputs are positive, bounded integers except that b may already be zero.
    while (true) {
      stack.unshift("gcd("+a+", "+b+")");
      steps.push({phase:"call",stack:[...stack],division:b ? a+" = "+Math.floor(a/b)+" × "+b+" + "+a%b : ""});
      if(!b)break;
      [a,b]=[b,a%b];
    }
    steps.push({phase:"base",stack:[...stack],returned:a});
    while(stack.length) {
      const popped=stack.shift();
      steps.push({phase:"return",stack:[...stack],returned:a,popped});
    }
    return steps;
  }
  let timer=0;
  let snapshots;
  let tracedN;
  function trace(n){
    if (permutation) return snapshots??=permutationTrace(lab.scene.input.letters);
    if (gcd) {
      const {a,b}=lab.state,tag=a+","+b;
      if(tracedN!==tag){tracedN=tag;snapshots=euclideanTrace(a,b);}
      return snapshots;
    }
    if(tracedN!==n){tracedN=n;snapshots=(fibonacci ? fibonacciTrace : factorialTrace)(n);}
    return snapshots;
  }
  function stop(){clearTimeout(timer);timer=0;play.textContent="播放";}
  function move(step){lab.set({step:clamp(step,0,trace(lab.state.n).length-1)});}
  function tick(){
    if(lab.state.step===trace(lab.state.n).length-1){stop();return;}
    move(lab.state.step+1);
    timer=setTimeout(tick,980);
  }
  const previous=lab.button("上一步",()=>{stop();move(lab.state.step-1);});
  const next=lab.button("下一步",()=>{stop();move(lab.state.step+1);},true);
  const play=lab.button("播放",()=>{
    if(timer){stop();return;}
    if(lab.state.step===trace(lab.state.n).length-1)move(0);
    play.textContent="暂停";tick();
  });
  const controls=element("div",undefined,"scene-controls");
  if(permutation) {
    const events=trace();
    lab.control("step","回溯进度",0,events.length-1,1,"",null,"range",controls);
    lab.button("下一种排列",()=>{
      stop();
      const start=lab.state.step===events.length-1?-1:lab.state.step;
      const position=events.findIndex((e,i)=>i>start && e.phase==="base");
      move(position<0?events.length-1:position);
    });
  } else if(gcd) {
    for(const [key,min] of [["a",1],["b",0]]) {
      lab.control(key,"整数 "+key,min,9999,1,"",()=>({step:0}),"number",controls);
      const input=controls.lastElementChild.querySelector("input");
      input.addEventListener("change",e=>{
        if (Number.isInteger(input.valueAsNumber) && input.checkValidity())return;
        e.stopImmediatePropagation();
        input.value=lab.state[key];
        lab.status.textContent="请输入 "+min+" 到 9999 之间的整数。";
      },true);
    }
  } else lab.control("n",fibonacci ? "Fibonacci n" : "阶乘 n",0,7,1,"",()=>({step:0}),"range",controls);
  const board=element("div",undefined,"stack-board");
  const frames=element("ol",undefined,"stack-frames");
  const empty=element("p","栈为空","stack-empty");
  const output=element("div",undefined,"stack-result");
  const outputName=element("span","当前返回值");
  const value=element("strong","—");
  const progress=element("span",undefined,"stack-progress");
  const repeats=element("p",undefined,"stack-progress");
  const tiles=Array.from({length:gcd?22:8},(_,index)=>{
    const tile=element("li");
    const call=element("strong",name(index));
    const description=element("span");
    tile.append(call,description);
    return {tile,description,call};
  });
  for(const {tile} of tiles)frames.append(tile);
  const stackPane=element("div",undefined,"stack-pane");
  stackPane.append(element("strong","调用栈"),frames,empty);
  output.append(outputName,value,progress);
  if (fibonacci) output.append(repeats);
  board.append(stackPane,output);
  lab.stage.dataset.panel="recursion";
  lab.stage.append(controls,board);
  if(permutation)lab.stage.append(repeats);
  let previousStack=[];
  let previousEvent;
  const chapter=state=>["ready","call","base","return"].indexOf(trace(state.n)[state.step]?.phase??"ready");
  const phaseIndex=(phase)=>trace(lab.state.n).findIndex(step=>step.phase===phase);
  return {
    stop,chapter,
    cues:{start:()=>({step:0}),call:()=>({step:phaseIndex("call")}),base:()=>({step:phaseIndex("base")}),return:()=>({step:phaseIndex("return")})},
    render({n,step}){
      const all=trace(n);
      const current=clamp(step,0,all.length-1);
      const event=all[current];
      const {stack,returned,phase,popped,visits}=event;
      const first=stack[0];
      const changed=previousEvent!==event;
      tiles.forEach(({tile,description,call},index)=>{
        const item=named?stack[index]:index;
        const shown=named?item!==undefined:stack.includes(item);
        tile.hidden=!shown;
        if(!shown)return;
        if(named)call.textContent=item;
        tile.toggleAttribute("data-top",item===first);
        if(changed)tile.toggleAttribute("data-pushed",!previousStack.includes(item));
        description.textContent=item!==first?"等待子调用":permutation?(phase==="base"?"已记录":"当前前缀"):phase==="base"?"基线返回 "+returned:phase==="return"?"刚收到返回值 "+returned:"当前栈顶";
      });
      empty.hidden=stack.length>0;
      outputName.textContent=current===all.length-1?"最终结果":"当前返回值";
      value.textContent=returned??"—";
      progress.textContent=current+" / "+(all.length-1)+" 步";
      if (fibonacci) {
        const repeated = Object.entries(visits).filter(([,count]) => count > 1);
        repeats.textContent = repeated.length ? "重复调用 · "+repeated.map(([key,count])=>name(key)+" × "+count).join("、") : "还没有重复调用";
      }
      const target=gcd?"gcd("+lab.state.a+", "+lab.state.b+")":name(n);
      if (permutation) {
        outputName.textContent="已找到的排列";
        value.textContent=event.results.length+" / "+all.at(-1).results.length;
        repeats.textContent=event.results.join(" · ");
        lab.status.textContent=event.text;
      } else lab.status.textContent=phase==="ready"?"按「下一步」开始求 "+target+"。":phase==="call"?"把 "+name(first)+" 压入调用栈。"+(event.division??""):phase==="base"?name(first)+" = "+returned+"，开始回传。":"弹出 "+name(popped)+"，返回 "+returned+"。";
      previous.disabled=current===0;
      next.disabled=current===all.length-1;
      previousStack=stack;
      previousEvent=event;
      return permutation?{generated:event.results.length}:{};
    }
  };
};

makers.signal = lab => {
  const scene=element("div",undefined,"signal-scene");
  const housing=element("div",undefined,"signal-housing");
  const bulbs=Object.fromEntries([...signalPhases].reverse().map(phase=>{
    const bulb=element("span",undefined,"signal-light");
    bulb.dataset.color=phase.key;
    bulb.setAttribute("aria-hidden","true");
    housing.append(bulb);
    return [phase.key,bulb];
  }));
  const readout=element("div",undefined,"signal-readout");
  const label=element("strong"), action=element("span"), countdown=element("span");
  const progress=element("progress");
  progress.max=1;
  progress.setAttribute("aria-label","本阶段计时进度");
  readout.append(label,action,countdown,progress);
  scene.append(housing,readout);
  lab.stage.dataset.panel="signal";
  lab.stage.append(scene);
  const road=lab.scene.input?.crosswalk?crosswalk(lab):null;
  const stop=lab.animate("播放循环","time",signalDuration,1);
  lab.button("上一步",()=>{
    stop();
    const {index,start}=signalAt(lab.state.time);
    lab.set({time:index===0?signalDuration-signalPhases.at(-1).duration:start-signalPhases[index-1].duration});
  });
  lab.button("下一步",()=>{stop();lab.set({time:signalAt(lab.state.time).end%signalDuration});});
  return {
    stop,
    chapter:state=>signalAt(state.time).index,
    cues:{green:()=>({time:0}),amber:()=>({time:signalPhases[0].duration}),red:()=>({time:signalDuration-signalPhases.at(-1).duration})},
    render({time}){
      const phase=signalAt(time);
      road?.({time});
      for(const [key,bulb] of Object.entries(bulbs))bulb.toggleAttribute("data-lit",key===phase.key);
      scene.dataset.phase=phase.key;
      label.textContent=phase.label;
      action.textContent=phase.action;
      countdown.textContent="剩余 "+Math.ceil(phase.remaining)+" 秒";
      progress.value=1-phase.remaining/phase.duration;
      lab.status.hidden=true;
      return {};
    }
  };
};

makers.sequence = lab => {
  const {layout="flow",steps,subjects}=lab.scene.input;
  const last=steps.length-1, flow=layout==="flow", compare=layout==="compare";
  const multi=subjects?.length>2, pair=[0,1];
  const narrow=multi && matchMedia("(max-width:"+(subjects.length===3?480:610)+"px)");
  let paired=multi && narrow.matches, mask, switchView;
  const pickers=[];
  const bar=element("div",undefined,"diagram-bar");
  const caption=element("span"), actions=element("div",undefined,"diagram-actions");
  const graph=element("div",undefined,"diagram");
  const detail=element("p",undefined,"diagram-detail");
  const modes=new Map(), revealed=new Set();
  let mode="", review, previous, next;
  bar.append(caption,actions);
  lab.stage.dataset.diagram=layout;
  lab.stage.append(bar);
  if (subjects) {
    const heading=element("div",undefined,"diagram-heading");
    heading.append(element("span","对照维度"),...subjects.map(subject=>element("strong",subject)));
    graph.append(heading);
    if (multi) {
      const dropdown=(where,label)=>{
        const select=element("select");
        select.setAttribute("aria-label",label);
        where.append(select);
        return select;
      };
      graph.classList.add("multi-compare");
      graph.style.setProperty("--subjects",subjects.length);
      switchView=lab.button("",()=>arrange(!paired),false,actions);
      mask=dropdown(actions,"遮住一列");
      mask.add(new Option("不遮挡",""));
      subjects.forEach((name,i)=>mask.add(new Option("遮住「"+name+"」",String(i))));
      mask.onchange=()=>practice(mask.value);
      for (const side of [0,1]) {
        const picker=dropdown(heading,side?"右列对象":"左列对象");
        subjects.forEach((name,i)=>picker.add(new Option(name,String(i))));
        picker.onchange=()=>{
          const next=Number(picker.value);
          if (pair[1-side]===next) pair[1-side]=pair[side];
          pair[side]=next;
          arrange(true);
          picker.focus({preventScroll:true});
        };
        pickers.push(picker);
      }
      narrow.addEventListener("change",()=>arrange(narrow.matches));
    }
  }
  if (layout==="causes") {
    graph.style.setProperty("--cause-count",String(steps.length));
    lab.stage.append(element("div",lab.scene.title,"diagram-result"));
  }
  lab.stage.append(graph);
  if (!compare) lab.stage.append(detail);
  if (flow) {
    previous=lab.button("上一步",()=>select(lab.state.step-1));
    next=lab.button("下一步",()=>select(lab.state.step+1),true);
  }
  if (subjects && !multi) {
    modes.set("left",lab.button("遮左列",()=>practice("left"),false,actions));
    modes.set("right",lab.button("遮右列",()=>practice("right"),false,actions));
  } else if (!compare) {
    review=lab.button(flow?"顺序练习":"匹配原因",()=>practice("quiz"),false,actions);
  }
  const nodes=steps.map(({label,text,left,right,cells},index)=>{
    const button=lab.button("",()=>{
      if (subjects && mode) {
        if (revealed.has(index)) revealed.delete(index);
        else revealed.add(index);
      }
      select(index);
    },false,graph);
    if (flow) {
      const number=element("span",index+1,"diagram-number");
      number.setAttribute("aria-hidden","true");
      button.append(number);
    }
    button.append(element("strong",label));
    if (subjects) {
      for (const [i,fragments] of (cells??[left,right]).entries()) {
        const cell=element("span");
        if (multi) cell.dataset.subject=subjects[i];
        cell.append(diagramText(element("span"),fragments));
        button.append(cell);
      }
    } else if (compare) button.append(diagramText(element("span"),text));
    return button;
  });
  function arrange(usePair) {
    paired=usePair;
    switchView.textContent=paired?"查看全部":"选两列";
    switchView.setAttribute("aria-pressed",String(paired));
    graph.classList.toggle("paired",paired);
    graph.classList.toggle("stacked",!paired && narrow.matches);
    graph.querySelectorAll(".diagram-heading strong").forEach(head=>head.hidden=paired);
    pickers.forEach((picker,i)=>{
      picker.hidden=!paired;
      picker.value=String(pair[i]);
    });
    subjects.forEach((_,i)=>{
      mask.options[i+1].hidden=paired && !pair.includes(i);
      mask.options[i+1].disabled=mask.options[i+1].hidden;
      for (const row of nodes) {
        const cell=row.children[i+1];
        cell.hidden=paired && !pair.includes(i);
        cell.style.order=paired?pair.indexOf(i)+1:i+1;
      }
    });
    if (mode) practice("");
    else show(lab.state);
  }
  if (multi) arrange(paired);
  function select(index) {
    const step=clamp(index,0,last);
    lab.set({step});
    parent.postMessage({type:"learning:select-step",index:step,locate:!mode},"*");
  }
  function show({step}) {
    if (mode==="quiz") return {};
    const position=clamp(Math.round(step),0,last);
    const covered=multi && mode?Number(mode):mode==="left"?0:mode==="right"?1:-1;
    nodes.forEach((button,index)=>{
      button.setAttribute("aria-pressed",String(position===index));
      if (!subjects) return;
      if (covered!==-1) button.setAttribute("aria-expanded",String(revealed.has(index)));
      else button.removeAttribute("aria-expanded");
      const label=[steps[index].label];
      for (const column of paired?pair:subjects.keys()) {
        const cell=button.children[column+1];
        const hidden=column===covered && !revealed.has(index);
        cell.classList.toggle("covered",hidden);
        label.push(subjects[column]+"，"+(hidden?"点开核对":cell.textContent));
      }
      button.setAttribute("aria-label",label.join("。"));
    });
    if (!compare) diagramText(detail,steps[position].text);
    if (flow) {
      previous.disabled=position===0;
      next.disabled=position===last;
    }
    if (mode) {
      caption.textContent="已核对 "+revealed.size+" / "+steps.length;
      lab.status.textContent=revealed.size===steps.length?"全部核对完毕。"+(multi?"选「不遮挡」恢复对照。":"点同一个遮挡按钮恢复对照。"):"先回忆「"+subjects[covered]+"」，再点对应行核对。";
    } else {
      caption.textContent=flow?"第 "+(position+1)+" 步，共 "+steps.length+" 步":
        multi?(paired?"两两对照":subjects.length+" 项对照"):compare?"并排对照":"共同因素";
      lab.status.textContent="";
    }
    lab.status.hidden=!mode;
    return {};
  }

  // Only flow has an order. For parallel causes, match a clue to its category.
  const quiz=element("section",undefined,"diagram-quiz");
  const clue=element("div",undefined,"quiz-clue"), choices=element("div",undefined,"quiz-choices");
  const feedback=element("div",undefined,"quiz-feedback");
  const recap=element("div",undefined,"quiz-recap");
  const retry=lab.button("再练一次",()=>{startQuiz();choices.firstChild.focus();},false,recap);
  clue.setAttribute("aria-live","polite");
  feedback.setAttribute("role","status");
  quiz.append(clue,choices,feedback,recap);
  quiz.hidden=true;
  lab.stage.append(quiz);
  function shuffled() {
    const ids=steps.map((_,i)=>i);
    for (let i=last;i>0;i--) {
      const pick=Math.floor(Math.random()*(i+1));
      [ids[i],ids[pick]]=[ids[pick],ids[i]];
    }
    return ids;
  }
  function startQuiz() {
    let count=0;
    const missed=new Set();
    const order=flow?steps.map((_,i)=>i):shuffled();
    const options=shuffled();
    if (options.length>2 && options.every((id,i)=>id===order[i])) options.push(options.shift());
    const answers=[];
    const prompt=()=>{
      caption.textContent=(flow?"顺序练习":"匹配原因")+" · "+count+" / "+steps.length;
      if (count===steps.length) {
        clue.textContent=flow?"顺序正确，试着说说相邻步骤的关系。":"全部匹配正确。";
        if (flow) choices.replaceChildren(...answers);
        if (missed.size) {
          clue.textContent=flow?"顺序已排好。可以再看一下刚才卡住的步骤。":"全部匹配完成。可以再看一下刚才不确定的原因。";
          for (const id of missed) {
            const inspect=lab.button("重看「"+steps[id].label+"」",()=>{
              practice("");
              select(id);
              nodes[id].focus();
            },false,recap);
            inspect.className="review-missed";
          }
        }
        recap.hidden=false;
        retry.focus();
      } else if (flow) {
        clue.textContent=count===0?"按这张图的顺序，先做什么？":"「"+steps[order[count-1]].label+"」之后是哪一步？";
      } else diagramText(clue,steps[order[count]].text);
    };
    choices.replaceChildren();
    feedback.replaceChildren();
    recap.hidden=true;
    recap.replaceChildren(retry);
    options.forEach(id=>{
      const option=lab.button("",()=>{
        const expected=order[count];
        choices.querySelector(".miss")?.classList.remove("miss");
        if (id!==expected) {
          missed.add(expected);
          option.classList.add("miss");
          feedback.dataset.correct="false";
          feedback.textContent=flow?"「"+steps[id].label+"」在后面。再想想前面还需要做什么。":"这段话对应另一个原因。再看一次描述。";
          return;
        }
        option.disabled=true;
        option.firstChild.textContent=flow?String(count+1):"✓";
        feedback.dataset.correct="true";
        if (flow) diagramText(feedback,steps[id].text);
        else feedback.textContent="匹配正确 · "+steps[id].label;
        count++;
        select(id);
        prompt();
        choices.querySelector("button:enabled")?.focus({preventScroll:true});
      },false,choices);
      option.append(element("span",undefined,"diagram-number"),element("strong",steps[id].label));
      answers[id]=option;
    });
    prompt();
  }
  function practice(key) {
    mode=key===mode?"":key;
    if (mask) mask.value=mode;
    revealed.clear();
    const testing=mode==="quiz";
    for (const [side,button] of modes) button.setAttribute("aria-pressed",String(side===mode));
    if (review) {
      review.textContent=testing?"返回图解":flow?"顺序练习":"匹配原因";
      graph.hidden=detail.hidden=testing;
      if (flow) previous.hidden=next.hidden=testing;
    }
    quiz.hidden=!testing;
    if (testing) startQuiz();
    else show(lab.state);
    parent.postMessage({type:"learning:practice",active:!!mode},"*");
  }
  lab.stage.addEventListener("keydown",event=>{
    if (event.key!=="Escape" || !mode) return;
    const button=review??mask??modes.get(mode);
    practice("");
    button.focus();
  });
  return {
    cues:Object.fromEntries(steps.map((_,i)=>["s"+i,()=>{
      if (mode) practice("");
      return {step:i};
    }])),
    reset() {
      if (multi) {
        pair[0]=0;
        pair[1]=1;
        arrange(narrow.matches);
      } else if (mode) practice("");
      lab.set(lab.scene.defaults);
    },
    render:show,
  };
};

const scene=JSON.parse(document.getElementById("lab-data").textContent);
const main=document.querySelector("main"), stage=element("div",undefined,"stage"), status=element("p",undefined,"status");
main.dataset.kind=scene.kind;
const toolbar=element("div",undefined,"toolbar"), settings=element("div",undefined,"controls"), metrics=element("div",undefined,"metrics");
stage.setAttribute("aria-label",scene.title);
status.setAttribute("aria-live","polite");
main.append(stage,status,metrics,toolbar,settings);
const state={...scene.defaults}, inputRefresh=[], ranges={};
const derived=Object.entries(scene.quantities);
let lastChapter=-1;
const metricViews=derived.map(([key,{label,unit}])=>{
  const block=element("div",undefined,"measure"), value=element("strong","—");
  block.append(element("span",label),value);metrics.append(block);
  return [key,value,unit];
});
metrics.hidden=!metricViews.length;
function render(send=true){
  const readings=widget.render(state);
  prediction?.update(readings);
  if (challenge && !challengeText.hidden) {
    const success=challenge.check(state,readings);
    challengeText.dataset.success=String(success);
    const message=success ? "做到了！"+challenge.result : challenge.prompt+" "+challenge.hint;
    if (challengeText.textContent!==message) challengeText.textContent=message;
  }
  for(const [key,text,unit] of metricViews){
    const exact=readings[key];
    const result=scene.input?.motion && Math.abs(exact)<1e-12 ? 0 : exact;
    if(scene.kind==="freeSurface"&&(key==="period"||key==="elapsed"))text.parentElement.hidden=!state.slosh;
    let output=Number.isFinite(result)?(unit==="元"?result.toFixed(2):Number(result.toPrecision(5)))+ (unit?" "+unit:""):"—";
    if(scene.input?.span&&key==="reachable"&&Number.isFinite(result))
      output=!result?"未接合":!readings.base?"无穷多解":!readings.height?"共线":"两种装配";
    if(text.textContent!==output)text.textContent=output;
  }
  if(send){
    const trial=prediction?.trial;
    parent.postMessage({type:"learning:config",values:{...state},measurements:readings,...(trial&&{trial})},"*");
    if(prediction)queueExplanation(readings);
    const chapter=widget.chapter?.(state);
    if(Number.isInteger(chapter)&&chapter!==lastChapter){
      const locate=lastChapter>=0;
      lastChapter=chapter;
      parent.postMessage({type:"learning:select-step",index:chapter,locate},"*");
    }
  }
}
function set(changes,send=true){
  for(const [key,value] of Object.entries(changes)){
    if(!Object.hasOwn(state,key)||!Number.isFinite(value))continue;
    const bounds=ranges[key];
    const next=scene.kind==="traceScene"?Math.round(value):value;
    state[key]=bounds?clamp(next,...bounds):next;
  }
  inputRefresh.forEach(update=>update());
  render(send);
}
function button(label, action, primary=false, owner=toolbar){
  const item=element("button",label,primary?"primary":"");
  item.type="button";item.onclick=action;owner.append(item);return item;
}
function control(key,label,min,max,step,unit="",paired=null,type="range",owner=settings,caption=label){
  ranges[key]=[min,max];
  const precise=type==="range" && (owner===settings||owner.closest(".source-controls"));
  const block=element(precise?"div":"label",undefined,"control"), title=element("span",caption), value=element("output");
  const input=element("input");input.type=type;input.min=min;input.max=max;input.step=step;
  input.setAttribute("aria-label",label);
  let previous;
  inputRefresh.push(()=>{
    if(previous===state[key] && Number.isFinite(input.valueAsNumber))return;
    previous=state[key];
    input.value=state[key];
    value.textContent=Number(state[key].toPrecision(5))+unit;
    if(type==="range")input.style.setProperty("--progress",100*(state[key]-min)/(max-min)+"%");
  });
  input.addEventListener(type==="number"?"change":"input",()=>{
    if(!Number.isFinite(input.valueAsNumber)){input.value=state[key];return;}
    widget.stop?.();set({[key]:input.valueAsNumber,...(typeof paired==="function"?paired(input.valueAsNumber):null)});
  });
  if(precise){
    const edit=element("button",undefined,"precision"), entry=element("input",undefined,"numeric-editor");
    edit.type="button";edit.title="输入精确数值";edit.setAttribute("aria-label","精确设置"+label);
    edit.append(value);
    entry.type="number";entry.inputMode="decimal";entry.step=Number.isInteger(step)?String(step):"any";
    entry.min=min;entry.max=max;entry.hidden=true;
    entry.setAttribute("aria-label",label+"数值");
    const finish=commit=>{
      if(entry.hidden)return;
      const n=entry.valueAsNumber;
      if(commit && (!Number.isFinite(n)||!entry.checkValidity())) {
        entry.setCustomValidity("请输入 "+min+" 到 "+max+unit+" 内的有效数值。");
        entry.reportValidity(); return;
      }
      entry.hidden=true;edit.hidden=false;
      if(commit) set({[key]:n,...(typeof paired==="function"?paired(n):null)});
    };
    edit.onclick=()=>{
      widget.stop?.();entry.setCustomValidity("");
      entry.value=state[key];entry.hidden=false;edit.hidden=true;entry.focus();entry.select();
    };
    entry.oninput=()=>entry.setCustomValidity("");
    entry.onkeydown=e=>{
      if(e.key==="Escape"||e.key==="Enter"){
        e.preventDefault();e.stopPropagation();
        finish(e.key==="Enter");
        if(entry.hidden)edit.focus();
      }
    };
    entry.onblur=()=>finish(entry.checkValidity()&&Number.isFinite(entry.valueAsNumber));
    title.prepend(edit,entry);
  } else if(type!=="number")title.prepend(value);
  block.append(title,input);owner.append(block);
}
function choice(key,options,owner){
  ranges[key]=[Math.min(...options.map(item=>item[1])),Math.max(...options.map(item=>item[1]))];
  const pair=options.map(([label,value])=>[button(label,()=>{widget.stop?.();set({[key]:value});},false,owner),value]);
  inputRefresh.push(()=>pair.forEach(([item,value])=>item.setAttribute("aria-pressed",String(state[key]===value))));
}
function animate(label,key,max,speed,{min=0,once=false,discrete=false,from=min,until=max}={}){
  const signed=until<from?-1:1;
  let frame=0,previous=0,reported=0,carry=0;
  const rate=element("select");
  rate.setAttribute("aria-label","播放速度");
  for (const factor of [.25,.5,1,1.5,2])rate.add(new Option(factor+"×",factor));
  rate.value="1";
  const play=button(label,()=>{if(frame)stop();else{if((state[key]-until)*signed>=0||(state[key]-from)*signed<0)set({[key]:from});play.textContent="暂停";frame=requestAnimationFrame(tick);}},true);
  play.after(rate);
  function stop(){
    const playing=!!frame;
    cancelAnimationFrame(frame);frame=previous=carry=0;play.textContent=label;
    if(playing)render(true);
  }
  function tick(now){
    if(previous&&now-previous>=30){
      const increment=Math.min(.1,(now-previous)/1000)*(typeof speed==="function"?speed():speed)*Number(rate.value)+carry;
      const value=state[key]+signed*(discrete?Math.floor(increment):increment);
      carry=discrete?increment%1:0;
      if(discrete && value===state[key]){previous=now;frame=requestAnimationFrame(tick);return;}
      if((once||["braking","osmosis"].includes(scene.kind))&&(value-until)*signed>=0){set({[key]:until});stop();return;}
      const report=now-reported>220;
      set({[key]:value>=max ? min + (value-min)%(max-min) : value},report);
      if(report)reported=now;
    }else if(previous){frame=requestAnimationFrame(tick);return;}
    previous=now;frame=requestAnimationFrame(tick);
  }
  stop.setVisible=enabled=>{play.hidden=rate.hidden=!enabled;};
  stop.setEnabled=enabled=>{
    play.disabled=rate.disabled=!enabled;
    if(!enabled&&frame)stop();
  };
  return stop;
}
const widget=makers[scene.kind]({scene,stage,status,state,set,button,control,choice,animate,canvasView});
const prediction=predictionPanel({scene,state,widget,set,button,toolbar});
// Keep the live readings immediate. Wait for a pause in the gesture or
// animation before computing a narrative, and don't reveal an answer early.
let coachTimer,coachReadings,fitAfterDrag,dragging=false;
function coachSummary(note,m){
  if(note.kind==="target")return note.finding.split("。")[0];
  if(note.kind!=="prediction")return "";
  if(scene.kind==="liquid"&&scene.input.mode!=="oil")
    return "右侧水位 "+Number(columnReadings(state).right.toPrecision(5))+" cm";
  const key={
    liquid:"freeGap",sampling:"standardError",pivot:"tension",
    slice:"area",opticalBench:"focal2" in state?"imageDistance":"transmission",capillary:"rise",
    freeSurface:"leftDepth",curveArea:"painted",rollingRace:"raceTime",balance:"margin"
  }[scene.kind];
  const field=scene.quantities[key];
  if(!field||!Number.isFinite(m[key]))return "";
  return field.label+" "+Number(m[key].toPrecision(5))+(field.unit?" "+field.unit:"");
}
function queueExplanation(readings){
  clearTimeout(coachTimer);
  coachReadings=readings;
  if(!readings||dragging||parent===window||prediction.active&&!prediction.trial)return;
  const trial=prediction.trial,values={...state};
  coachTimer=setTimeout(()=>{
    if(trial!==prediction.trial||prediction.active&&!trial||Object.keys(values).some(k=>values[k]!==state[k]))return;
    const feedback=trial?explainTrial(scene,values,readings,trial):explainState(scene,values,readings);
    if(feedback){
      prediction.settled(feedback);
      parent.postMessage({type:"learning:coach",values,feedback:{...feedback,summary:coachSummary(feedback,readings)}},"*");
    }
  },trial?.kind==="prediction"?0:340);
}
if(prediction||scene.kind==="dynamicScene"){
  addEventListener("pointerdown",event=>{
    if(!event.target.closest?.("canvas,svg,.drag-marker,input[type=range]"))return;
    clearTimeout(coachTimer);dragging=true;
    prediction?.hold();
  },true);
  for(const type of ["pointerup","pointercancel","blur","lostpointercapture"])addEventListener(type,event=>{
    if(!dragging||(type==="blur"&&event.target!==window))return;
    dragging=false;
    prediction?.release();
    fitAfterDrag?.();fitAfterDrag=undefined;
    if(prediction)queueExplanation(coachReadings);
  },true);
}
const challenge=challengeFor(scene);
const challengeText=element("p",undefined,"challenge");
if (challenge) {
  challengeText.hidden=true;
  challengeText.setAttribute("role","status");
  toolbar.before(challengeText);
  const toggle=button("动手挑战",()=>{
    challengeText.hidden=!challengeText.hidden;
    toggle.setAttribute("aria-pressed",String(!challengeText.hidden));
    status.hidden=!challengeText.hidden;
    render(false);
  });
  toggle.setAttribute("aria-pressed","false");
}
const reset=button(scene.input?.english?"Reset":"重置实验",()=>{
  widget.stop?.();
  prediction?.close();
  if(widget.reset)widget.reset();
  else set(scene.defaults);
  if (scene.kind==="sequence")parent.postMessage({type:"learning:select-step",index:0},"*");
});
reset.classList.add("reset");
settings.hidden=!settings.childElementCount;
if (stage.hasAttribute("data-canvas")) {
  const canvas=stage.querySelector("canvas");
  // Leave room for the live controls below the figure as annotations wrap.
  const fit=()=>{
    if(dragging){fitAfterDrag=schedule;return;}
    const fixed=main.offsetHeight-canvas.offsetHeight;
    const height=Math.floor(innerHeight-fixed-28);
    const minimum=Number(canvas.dataset.minHeight)||(scene.kind==="pendulum"?214:180);
    const wave=scene.kind==="interference";
    const target=clamp(height,minimum,Math.max(minimum,Math.min(435,(main.clientWidth-2)*(wave?5/8:.74))));
    if(wave)canvas.style.width=Math.min(main.clientWidth-2,target*8/5)+"px";
    const px=target+"px";
    if (canvas.style.height!==px)canvas.style.height=px;
    render(false);
  };
  let pending=0;
  const schedule=()=>{
    if(!pending)pending=requestAnimationFrame(()=>{pending=0;fit();});
  };
  const observer=new ResizeObserver(schedule);
  observer.observe(main);
  addEventListener("resize",schedule);
} else addEventListener("resize",()=>render(false));
document.addEventListener("visibilitychange",()=>{if(document.hidden)widget.stop?.();});
addEventListener("message",event=>{
  if(event.source!==parent)return;
  const data=event.data;
  if(data?.type==="learning:init"){
    if(data.reduceMotion)widget.stop?.();
    lastChapter=-1;
    set(data.values??{});
  }
  if(data?.type==="learning:pause-demo")widget.stop?.();
  if(data?.type==="learning:cue"){
    const action=data.actions?.find(item=>item.kind==="plot"&&Object.hasOwn(widget.cues??{},item.key));
    if(action && data.automatic && prediction?.active){
      parent.postMessage({type:"learning:cue-result",ticket:data.ticket,applied:false},"*");
      return;
    }
    if(action){
      prediction?.close();
      (widget.pauseForCue ?? widget.stop)?.();
      const type=scene.kind==="sequence"?"widget_reveal":"widget_setState";
      // Scrolling past a prediction must not take the decision away from the learner.
      if (!(data.automatic && scene.kind==="monty" && state.stage===0))
        sendWidgetAction({type,state:widget.cues[action.key]()},(_type,{state:next})=>set(next));
    }
    parent.postMessage({type:"learning:cue-result",ticket:data.ticket,applied:!!action},"*");
  }
});
set(scene.defaults,parent===window);
