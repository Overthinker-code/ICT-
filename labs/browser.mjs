import { sendWidgetAction } from "./actions.mjs";
import { attention, binarySearch, clamp, diceSupport, market, montyRound, montySimulation, moonPosition, period, seaBreeze } from "./models.mjs";
import { busBraking, coast, lunar, pendulums, supplyDemand, waves } from "./visuals.mjs";

const makers = {};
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
  const items=lab.scene.input.items;
  let playing=false, timer;
  function stop(){playing=false;clearTimeout(timer);play.textContent="播放";}
  function tick() {
    const last=binarySearch(items,lab.state.target).length-1;
    if(lab.state.step>=last){stop();return;}
    lab.set({step:lab.state.step+1});
    timer=setTimeout(tick,900);
  }
  const previous=lab.button("上一步",()=>{stop();lab.set({step:lab.state.step-1});});
  const next=lab.button("下一步",()=>{stop();lab.set({step:lab.state.step+1});},true);
  const play=lab.button("播放",()=>{if(playing)stop();else{playing=true;play.textContent="暂停";tick();}});
  lab.control("target","查找目标",Math.min(-100,items[0]-1),Math.max(100,items.at(-1)+1),1,"",()=>{stop();return {step:0};},"number");
  lab.button("查找首项",()=>{stop();lab.set({target:items[0],step:0});});
  lab.button("查找末项",()=>{stop();lab.set({target:items.at(-1),step:0});});

  const head=element("div",undefined,"binary-head");
  const comparison=element("strong",undefined,"comparison");
  const targetLabel=element("span",undefined,"binary-target");
  head.append(comparison,targetLabel);
  const row=element("div",undefined,"tiles");
  row.style.setProperty("--tile-count",Math.min(items.length,8));
  const tiles=items.map((value,index)=>{
    const tile=element("div",undefined,"tile");
    const indexLabel=element("small",index,"tile-index");
    tile.append(element("span",value),indexLabel);
    row.append(tile);
    return tile;
  });
  const caption=element("p",undefined,"binary-caption");
  lab.stage.dataset.panel="binary";
  lab.stage.append(head,row,caption);

  return {
    stop,
    cues:{compare:()=>({step:1}),finish:()=>({step:binarySearch(items,lab.state.target).length-1})},
    render({target,step}){
      const steps=binarySearch(items,target);
      const i=clamp(step,0,steps.length-1);
      const {low,high,mid,found,text}=steps[i];
      const candidate=steps[i+1]??steps[i];
      const count=found?1:Math.max(0,candidate.high-candidate.low+1);
      targetLabel.textContent="目标 "+target;
      comparison.textContent=mid===undefined?(i===0?"等待第一次比较":"候选区间为空")
        :items[mid]+(found?" = ":items[mid]<target?" < ":" > ")+target;
      head.dataset.result=found?"hit":mid===undefined?"idle":"compare";
      tiles.forEach((tile,index)=>{
        const active=index===mid;
        const retained=index>=candidate.low&&index<=candidate.high&&(!found||active);
        const discarded=index>=low&&index<=high&&!retained&&!active;
        tile.className="tile"+(active?(found?" hit":" current"):retained?" candidate":discarded?" discarded":" excluded");
        const marks=[active&&(found?"命中":"中点"),retained&&"保留",discarded&&"本轮排除"];
        tile.setAttribute("aria-label",[items[index],"下标 "+index,...marks.filter(Boolean)].join("，"));
      });
      caption.textContent=i===0?"所有元素都在候选区间内。":count===0?"数组中没有这个目标。":found?"命中下标 "+mid+"。":"高亮保留范围：下标 "+candidate.low+" 至 "+candidate.high+"。";
      lab.status.textContent=text;
      previous.disabled=i===0;next.disabled=i===steps.length-1;
      return { comparisons:i-Number(i>0&&mid===undefined),candidates:count };
    }
  };
};
makers.attention = lab => {
  const {tokens,values,query}=lab.scene.input;
  const keys=tokens.map((_,i)=>"score"+i);
  lab.control("temperature","温度",.1,3,.1);
  lab.button("均匀分配",()=>lab.set(Object.fromEntries(keys.map(key=>[key,0]))));
  lab.button("突出首词",()=>lab.set(Object.fromEntries(keys.map((key,i)=>[key,i===0?4:0]))));

  const sentence=element("p",undefined,"attention-query");
  for(const part of query.split(/(【[^】]+】)/).filter(Boolean)) {
    sentence.append(part.startsWith("【")?element("mark",part.slice(1,-1)):document.createTextNode(part));
  }
  const header=element("div",undefined,"attention-head");
  header.append(element("span","词语 · 匹配分数"),element("span","归一化权重"));
  const panel=element("div",undefined,"attention-bars");
  const bars=tokens.map((token,i)=>{
    const row=element("div",undefined,"meter attention-row");
    const input=element("div",undefined,"attention-score");
    lab.control(keys[i],"「"+token+"」匹配分数",-6,6,.1,"",null,"range",input,token);
    const track=element("i"),fill=element("b"),value=element("strong");
    track.append(fill);
    row.append(input,track,value);
    panel.append(row);
    return {row,fill,value};
  });
  lab.stage.dataset.panel="attention";
  lab.stage.append(sentence,header,panel);
  lab.status.textContent="调分数看权重如何重新分配，再对照下方的加权输出。";
  return {
    cues:{equal:()=>Object.fromEntries(keys.map(key=>[key,0])),focus:()=>Object.fromEntries(keys.map((key,i)=>[key,i===0?4:0]))},
    render(state){
      const {weights,output}=attention(keys.map(key=>state[key]),values,state.temperature);
      const largest=Math.max(...weights), spread=largest-Math.min(...weights);
      bars.forEach(({row,fill,value},i)=>{
        row.toggleAttribute("data-most",spread>1e-9&&weights[i]===largest);
        fill.style.setProperty("--fill",weights[i]*100+"%");
        value.textContent=(weights[i]*100).toFixed(1)+"%";
      });
      return {component1:output[0],component2:output[1],total:weights.reduce((a,b)=>a+b,0)*100};
    }
  };
};
makers.monty = lab => {
  const {doors}=lab.scene.input;
  let selection,seed,round;
  const newRound=()=>lab.set({seed:lab.state.seed+1,stage:0,outcome:-1});
  lab.control("trials","重复局数",10,5000,10," 局");
  lab.button("下一局",newRound);
  const reveal=lab.button("主持人开门",()=>lab.set({stage:1}),true);
  const stay=lab.button("坚持",()=>lab.set({stage:2,outcome:Number(round.prize===lab.state.chosen)}));
  const change=lab.button("换门",()=>lab.set({stage:2,outcome:Number(round.prize===round.alternate)}),true);
  lab.button("重新抽样",()=>lab.set({sampleSeed:lab.state.sampleSeed+1}));
  const row=element("div",undefined,"doors"), bars=element("div");
  const doorButtons=Array.from({length:doors},(_,index)=>lab.button("",()=>lab.set({chosen:index}),false,row));
  lab.stage.append(row,bars);
  const updateMeters=meters(bars,["坚持","换门"]);
  function rngFromSeed(seed) { let x=seed>>>0;return ()=>((x=(Math.imul(x,1664525)+1013904223)>>>0)/4294967296); }
  return {
    cues:{host:()=>({stage:1,outcome:-1}),compare:()=>({stage:1,outcome:-1})},
    render({trials,chosen,stage,outcome,sampleSeed,seed:currentSeed}){
      if(seed!==currentSeed||selection!==chosen){
        selection=chosen;seed=currentSeed;round=montyRound(doors,chosen,rngFromSeed(seed));
      }
      doorButtons.forEach((door,index)=>{
        const opened=stage>0&&round.opened.includes(index), won=stage===2&&round.prize===index;
        door.textContent=index+1+" 号门"+(won?" · 车":opened||stage===2?" · 羊":index===chosen?" · 已选":"");
        door.className="door"+(opened?" open":index===chosen?" chosen":"");
        door.disabled=stage>0;
        door.setAttribute("aria-pressed",String(index===chosen));
      });
      reveal.hidden=stage!==0;stay.hidden=change.hidden=stage!==1;
      const results=montySimulation(doors,chosen,trials,sampleSeed);
      const stayRate=100*results.stay/trials, switchRate=100*results.switched/trials;
      updateMeters([stayRate,switchRate]);
      lab.status.textContent=["先点一扇门。主持人会打开其余门里没有车的门，留一个选项。","现在选坚持或换门。下方两条是对相同随机局分别尝试两种策略的结果。",outcome===1?"这一局赢了。再试几局，单局输赢会变。":outcome===0?"这一局没赢。下方的长期频率仍可比较。":"车的位置已重新抽取。"][stage];
      return {stayRate,switchRate,stayWins:results.stay,switchWins:results.switched};
    }
  };
};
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
  const draw=canvasView(lab.stage,coast);
  lab.control("hour","时间",0,24,.25," 时");
  lab.control("amplitude","陆地温度日振幅",2,12,.5," °C");
  lab.button("下午 2 点",()=>{stop();lab.set({hour:14});});
  lab.button("凌晨 2 点",()=>{stop();lab.set({hour:2});});
  const stop=lab.animate("播放昼夜","hour",24,1.7);
  return {stop,cues:{day:()=>({hour:14}),night:()=>({hour:2})},
    render(state){
      draw(state);const {land,sea,difference}=seaBreeze(state.hour,state.amplitude);
      lab.status.textContent=Math.abs(difference)<.25?"海陆温差很小，局地热力环流变弱。":difference>0?"海风 · 近地面从海洋吹向陆地。":"陆风 · 近地面从陆地吹向海洋。";
      return {land,sea,difference};
    }
  };
};
makers.beat = lab => {
  const draw=canvasView(lab.stage,waves);
  lab.control("f1","频率一",1,2000,1," Hz",null,"number");
  lab.control("f2","频率二",1,2000,1," Hz",null,"number");
  lab.choice("detail",[["观察包络",0],["12 ms 波形",1]]);
  return {cues:{envelope:()=>({detail:0}),carrier:()=>({detail:1})},
    render(state){
      draw(state);
      const frequency=Math.abs(state.f1-state.f2);
      lab.status.textContent=frequency?state.detail?"放大时间轴，观察快速振动。":"绿色上下边界包住快速振动，观察包络强弱的起伏。":"频率相同，振幅没有周期性的起伏。";
      return {frequency,interval:frequency?1/frequency:null};
    }
  };
};
makers.pendulum = lab => {
  const draw=canvasView(lab.stage,pendulums);
  lab.control("left","左摆摆长",.2,4,.01," m");
  lab.control("right","右摆摆长",.2,4,.01," m");
  lab.control("time","实验时间",0,16,.01," s");
  const stop=lab.animate("启动双摆","time",16,1);
  return {stop,cues:{compare:()=>({time:0}),after:()=>({time:period(lab.state.right)})},
    render(state){
      draw(state);
      const leftPeriod=period(state.left),rightPeriod=period(state.right);
      lab.status.textContent="两摆以同样的小角度释放。拖时间可逐帧比较。";
      return {leftPeriod,rightPeriod,ratio:rightPeriod/leftPeriod};
    }
  };
};
makers.braking = lab => {
  const draw=canvasView(lab.stage,busBraking);
  lab.control("time","刹车后时间",0,1,.01," s");
  lab.control("deceleration","公交车减速度",1,8,.25," m/s²");
  lab.choice("busView",[["看地面",0],["坐在车内看",1]]);
  const stop=lab.animate("播放刹车","time",1,.55);
  return {stop,cues:{brake:()=>({time:.75,busView:0}),relative:()=>({time:.75,busView:1})},
    render(state) {
      draw(state);
      lab.status.textContent=state.busView?"车内看：人体相对公交车向前移动。":"地面看：车速度变小，人体仍近似保持原先的速度。";
      return {busSpeed:8-state.deceleration*state.time,offset:.5*state.deceleration*state.time**2};
    }
  };
};
makers.dice = lab => {
  const {sides,face,total}=lab.scene.input;
  lab.choice("filtered",[["全部结果",0],["只看符合条件",1]]);
  return {cues:{sample:()=>({filtered:0}),condition:()=>({filtered:1})},
    render({filtered}){
      const {pairs,good}=diceSupport(sides,face,total);
      const byPosition=new Map(pairs.map(pair=>[(pair.a-1)*sides+pair.b-1,pair]));
      const grid=element("div",undefined,"dice");
      grid.style.setProperty("--sides",sides);
      for(let i=0;i<sides*sides;i++){
        const item=byPosition.get(i);
        const cell=element("span",!item&&filtered?"":Math.floor(i/sides+1)+","+ (i%sides+1));
        if(item)cell.className=item.match?"match":"eligible";
        grid.append(cell);
      }
      lab.stage.replaceChildren(grid);
      lab.status.textContent="每格是一对有顺序的结果。浅绿保留，深绿是所求事件。";
      return {eligible:pairs.length,good,chance:good/pairs.length*100};
    }
  };
};
makers.market = lab => {
  const draw=canvasView(lab.stage,supplyDemand);
  const withTemperature=Object.hasOwn(lab.state,"temperature");
  const baseline=withTemperature?{temperature:20}:{demand:0};
  const increase=withTemperature?{temperature:30}:{demand:4};
  const both={...increase,cost:withTemperature?3.5:4};
  if(withTemperature)lab.control("temperature","气温",20,40,1," °C");
  else lab.control("demand","需求增量",0,7,.25);
  lab.control("cost","供给成本增幅",0,7,.25);
  lab.button(withTemperature?"只升高气温":"只增加需求",()=>lab.set({...increase,cost:0}));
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

makers.sequence = lab => {
  const {layout="flow",steps,subjects}=lab.scene.input, last=steps.length-1;
  function select(index) {
    const step=clamp(index,0,last);
    lab.set({step});
    parent.postMessage({type:"learning:select-step",index:step},"*");
  }
  lab.stage.dataset.diagram=layout;
  const graph=element("div",undefined,"diagram");
  const detail=element("article",undefined,"diagram-detail");
  const detailTitle=element("strong"), detailText=element("p",undefined,"explanation");
  detail.append(detailTitle,detailText);
  if (subjects) {
    const heading=element("div",undefined,"diagram-heading");
    heading.append(element("span","对照维度"),...subjects.map(subject=>element("strong",subject)));
    graph.append(heading);
  }
  const nodes=steps.map(({label,text,left,right},index)=>{
    const button=lab.button("",()=>select(index),false,graph);
    button.setAttribute("aria-label",label);
    if (layout==="flow") button.append(element("span",index+1,"diagram-number"));
    button.append(element("strong",label));
    if (subjects) button.append(diagramText(element("span"),left),diagramText(element("span"),right));
    else if (layout==="compare") button.append(element("span",text));
    return button;
  });
  if (layout==="causes") {
    const result=element("div",lab.scene.title,"diagram-result");
    lab.stage.append(result);
  }
  lab.stage.append(graph);
  if (layout!=="compare") lab.stage.append(detail);
  const previous=layout==="flow"?lab.button("上一步",()=>select(lab.state.step-1)):null;
  const next=layout==="flow"?lab.button("下一步",()=>select(lab.state.step+1),true):null;
  return {cues:Object.fromEntries(steps.map((_,index)=>["s"+index,()=>({step:index})])),
    render({step}){
      const position=clamp(step,0,last);
      nodes.forEach((button,index)=>button.setAttribute("aria-pressed",String(index===position)));
      detailTitle.textContent=steps[position].label;
      if (layout!=="compare") diagramText(detailText,steps[position].text);
      lab.status.textContent=layout==="flow"?"第 "+(position+1)+" 步，共 "+steps.length+" 步":"";
      lab.status.hidden=layout!=="flow";
      if (previous) previous.disabled=position===0;
      if (next) next.disabled=position===last;
      return {};
    }
  };
};

const scene=JSON.parse(document.getElementById("lab-data").textContent);
const main=document.querySelector("main"), stage=element("div",undefined,"stage"), status=element("p",undefined,"status");
const toolbar=element("div",undefined,"toolbar"), settings=element("div",undefined,"controls"), metrics=element("div",undefined,"metrics");
stage.setAttribute("aria-label",scene.title);
status.setAttribute("aria-live","polite");
main.append(stage,status,metrics,toolbar,settings);
const state={...scene.defaults}, inputRefresh=[], ranges={};
const derived=Object.entries(scene.quantities);
const metricViews=derived.map(([key,{label,unit}])=>{
  const block=element("div",undefined,"measure"), value=element("strong","—");
  block.append(element("span",label),value);metrics.append(block);
  return [key,value,unit];
});
metrics.hidden=!metricViews.length;
function render(send=true){
  const readings=widget.render(state);
  for(const [key,text,unit] of metricViews){
    const result=readings[key], output=Number.isFinite(result)?Number(result.toFixed(4))+ (unit?" "+unit:""):"—";
    if(text.textContent!==output)text.textContent=output;
  }
  if(send)parent.postMessage({type:"learning:config",values:{...state},measurements:readings},"*");
}
function set(changes,send=true){
  for(const [key,value] of Object.entries(changes)){
    if(!Object.hasOwn(state,key)||!Number.isFinite(value))continue;
    const bounds=ranges[key];
    state[key]=bounds?clamp(value,...bounds):value;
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
  const block=element("label",undefined,"control"), title=element("span",caption), value=element("output");
  const input=element("input");input.type=type;input.min=min;input.max=max;input.step=step;
  input.setAttribute("aria-label",label);
  inputRefresh.push(()=>{input.value=state[key];value.textContent=Number(state[key].toFixed(2))+unit;});
  input.addEventListener(type==="number"?"change":"input",()=>{
    if(!Number.isFinite(input.valueAsNumber)){input.value=state[key];return;}
    widget.stop?.();set({[key]:input.valueAsNumber,...(typeof paired==="function"?paired():null)});
  });
  if(type!=="number")title.prepend(value);
  block.append(title,input);owner.append(block);
}
function choice(key,options){
  ranges[key]=[Math.min(...options.map(item=>item[1])),Math.max(...options.map(item=>item[1]))];
  const pair=options.map(([label,value])=>[button(label,()=>{widget.stop?.();set({[key]:value});}),value]);
  inputRefresh.push(()=>pair.forEach(([item,value])=>item.setAttribute("aria-pressed",String(state[key]===value))));
}
function animate(label,key,max,speed){
  let frame=0,previous=0,reported=0;
  const play=button(label,()=>{if(frame)stop();else{if(state[key]>=max)set({[key]:0});play.textContent="暂停";frame=requestAnimationFrame(tick);}},true);
  function stop(){
    if(frame)render(true);
    cancelAnimationFrame(frame);frame=previous=0;play.textContent=label;
  }
  function tick(now){
    if(previous&&now-previous>=30){
      const value=state[key]+Math.min(.1,(now-previous)/1000)*speed;
      if(scene.kind==="braking"&&value>=max){set({[key]:max});stop();return;}
      const report=now-reported>220;
      set({[key]:value%max},report);
      if(report)reported=now;
    }else if(previous){frame=requestAnimationFrame(tick);return;}
    previous=now;frame=requestAnimationFrame(tick);
  }
  return stop;
}
const widget=makers[scene.kind]({scene,stage,status,state,set,button,control,choice,animate});
const reset=button("重置实验",()=>{widget.stop?.();set(scene.defaults);});reset.classList.add("reset");
settings.hidden=!settings.childElementCount;
addEventListener("resize",()=>render(false));
document.addEventListener("visibilitychange",()=>{if(document.hidden)widget.stop?.();});
addEventListener("message",event=>{
  if(event.source!==parent)return;
  const data=event.data;
  if(data?.type==="learning:init")set(data.values??{});
  if(data?.type==="learning:pause-demo")widget.stop?.();
  if(data?.type==="learning:cue"){
    const action=data.actions?.find(item=>item.kind==="plot"&&Object.hasOwn(widget.cues??{},item.key));
    if(action){
      widget.stop?.();
      const type=scene.kind==="sequence"?"widget_reveal":"widget_setState";
      sendWidgetAction({type,state:widget.cues[action.key]()},(_type,{state:next})=>set(next));
    }
    parent.postMessage({type:"learning:cue-result",ticket:data.ticket,applied:!!action},"*");
  }
});
set(scene.defaults);
