import { sendWidgetAction } from "./actions.mjs";
import { attention, binarySearch, clamp, diceSupport, factorialTrace, fibonacciTrace, market, marketCeiling, montyRound, montySimulation, moonPosition, period, seaBreeze, signalAt, signalDuration, signalPhases } from "./models.mjs";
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
  const {items,prediction}=lab.scene.input;
  let playing=false, timer, wrong=-1;
  const trace=()=>binarySearch(items,lab.state.target);
  function stop(){playing=false;clearTimeout(timer);play.textContent="播放";}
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
    if(!next||next.mid===undefined)return;
    if(index===next.mid)move(lab.state.step+1);
    else { wrong=index; lab.set({}); }
  }
  const previous=lab.button("上一步",()=>{stop();move(lab.state.step-1);});
  const next=lab.button("下一步",()=>{stop();move(lab.state.step+1);},true);
  const play=lab.button("播放",()=>{if(playing)stop();else{playing=true;play.textContent="暂停";tick();}});
  const resetTarget=()=>{stop();wrong=-1;return {step:0};};
  lab.control("target","查找目标",-10000,10000,1,"",resetTarget,"number");
  lab.button("查找首项",()=>lab.set({target:items[0],...resetTarget()}));
  lab.button("查找末项",()=>lab.set({target:items.at(-1),...resetTarget()}));

  const head=element("div",undefined,"binary-head");
  const comparison=element("strong",undefined,"comparison");
  const targetLabel=element("span",undefined,"binary-target");
  head.append(comparison,targetLabel);
  const row=element("div",undefined,"tiles");
  row.style.setProperty("--tile-count",Math.min(items.length,8));
  const tiles=items.map((value,index)=>{
    const tile=prediction?lab.button("",()=>predict(index),false,row):element("div");
    tile.className="tile";
    tile.append(element("span",value),element("small",index,"tile-index"));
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
      const steps=binarySearch(items,target);
      const i=clamp(step,0,steps.length-1);
      const {low,high,mid,found,text}=steps[i];
      const nextStep=steps[i+1];
      const candidate=nextStep??steps[i];
      const guessing=prediction&&nextStep?.mid!==undefined;
      const count=found?1:Math.max(0,candidate.high-candidate.low+1);
      targetLabel.textContent="目标 "+target;
      comparison.textContent=mid===undefined?(i===0?"等待第一次比较":"候选区间为空")
        :items[mid]+(found?" = ":items[mid]<target?" < ":" > ")+target;
      head.dataset.result=found?"hit":mid===undefined?"idle":"compare";
      tiles.forEach((tile,index)=>{
        const active=index===mid;
        const retained=index>=candidate.low&&index<=candidate.high&&(!found||active);
        const discarded=index>=low&&index<=high&&!retained&&!active;
        tile.className="tile"+(active?(found?" hit":" current"):retained?" candidate":discarded?" discarded":" excluded")+
          (guessing&&wrong===index?" wrong":"");
        if(prediction){
          tile.disabled=!guessing||!retained;
          tile.setAttribute("aria-label","预测下标 "+index+"，数值 "+items[index]);
        } else {
          const marks=[active&&(found?"命中":"中点"),retained&&"保留",discarded&&"本轮排除"];
          tile.setAttribute("aria-label",[items[index],"下标 "+index,...marks.filter(Boolean)].join("，"));
        }
      });
      caption.textContent=guessing?"在保留范围内点击你预测的中点。":count===0?"数组中没有这个目标。":found?"命中下标 "+mid+"。":"保留范围：下标 "+candidate.low+" 至 "+candidate.high+"。";
      lab.status.textContent=guessing&&wrong>=0?"下标 "+wrong+" 不是中点。用左右边界的下标平均值向下取整，再试一次。":text;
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
  const groups=Array.from({length:heads},(_,head)=>tokens.map((_,i)=>(head===0?"score":"head2Score")+i));
  const sentence=element("p",undefined,"attention-query");
  for(const part of query.split(/(【[^】]+】)/).filter(Boolean))
    sentence.append(part.startsWith("【")?element("mark",part.slice(1,-1)):document.createTextNode(part));
  const header=element("div",undefined,"attention-head");
  header.append(element("span","词语 · 匹配分数"),element("span","归一化权重"));
  const tools=element("div",undefined,"attention-tools");
  if(heads>1)lab.choice("head",[["第一头",0],["第二头",1]],tools);
  lab.control("temperature","温度",.1,3,.1,"",null,"range",tools);
  const stack=element("div",undefined,"attention-bars");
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
    return {lane,bars,reading,dimensions};
  });
  lab.stage.dataset.panel="attention";
  lab.stage.append(sentence,tools,header,stack,outputStrip);
  const changedScores=(focus)=>Object.fromEntries(groups[lab.state.head??0].map((key,i)=>[key,i===0&&focus?4:0]));
  lab.button("均匀分配",()=>lab.set(changedScores(false)));
  lab.button("突出首词",()=>lab.set(changedScores(true)));
  lab.status.textContent=heads>1?"切换到另一个头，观察它保持自己的分数。两个头的输出并列显示。":"改变匹配分数，观察归一化权重与加权输出一起变化。";
  return {
    cues:{equal:()=>changedScores(false),focus:()=>changedScores(true)},
    render(state){
      const active=state.head??0;
      const results=groups.map(keys=>attention(keys.map(key=>state[key]),values,state.temperature));
      panes.forEach(({lane,bars,reading,dimensions},index)=>{
        lane.hidden=index!==active;
        const {weights,output}=results[index];
        const largest=Math.max(...weights), spread=largest-Math.min(...weights);
        bars.forEach(({row,fill,value},i)=>{
          row.toggleAttribute("data-most",spread>1e-9&&weights[i]===largest);
          fill.style.setProperty("--fill",weights[i]*100+"%");
          value.textContent=(weights[i]*100).toFixed(1)+"%";
        });
        reading.textContent="["+output.map(value=>value.toFixed(3)).join(", ")+"]";
        dimensions.forEach((fill,axis)=>fill.style.setProperty("--fill",clamp(output[axis],0,1)*100+"%"));
      });
      const {weights,output}=results[active];
      return {component1:output[0],component2:output[1],total:weights.reduce((a,b)=>a+b,0)*100};
    }
  };
};
makers.monty = lab => {
  const {doors}=lab.scene.input;
  let selection,seed,round;
  const newRound=()=>lab.set({seed:lab.state.seed+1,stage:0,outcome:-1});
  lab.control("trials","重复局数",1,10000,1," 局");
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
  const {observations}=lab.scene.input;
  const day=observations?12:14, night=observations?0:2;
  const draw=canvasView(lab.stage, (ctx,w,h,state)=>coast(ctx,w,h,{...state,observations}));
  const modes=element("div",undefined,"scene-controls");
  if(!observations){
    lab.control("hour","时间",0,24,.25," 时",null,"range",modes);
    lab.control("amplitude","陆地温度日振幅",2,12,.5," °C");
  }
  lab.stage.after(modes);
  const stop=observations?()=>{}:lab.animate("播放昼夜","hour",24,1.7);
  const dayButton=lab.button(observations?"白天数据":"下午 2 点",()=>{stop();lab.set({hour:day});},false,modes);
  const nightButton=lab.button(observations?"夜间数据":"凌晨 2 点",()=>{stop();lab.set({hour:night});},false,modes);
  return {stop,cues:{day:()=>({hour:day}),night:()=>({hour:night})},
    render(state){
      draw(state);const {land,sea,difference}=seaBreeze(state.hour,state.amplitude,observations);
      dayButton.setAttribute("aria-pressed",String(state.hour===day));
      nightButton.setAttribute("aria-pressed",String(state.hour===night));
      lab.status.textContent=(observations?"题给读数。":"示意温度。")+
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
  const {sides,face,event}=lab.scene.input;
  lab.choice("filtered",[["全部结果",0],["只看符合条件",1]]);
  return {cues:{sample:()=>({filtered:0}),condition:()=>({filtered:1})},
    render({filtered}){
      const {pairs,good}=diceSupport(sides,face,event);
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
makers.ceiling = lab => {
  const {supply,intercept,demand}=lab.scene.input;
  const eq=marketCeiling(0,supply,intercept,demand).equilibrium;
  const maximum=Math.max(eq*1.4,lab.state.cap);
  const draw=canvasView(lab.stage,(ctx,w,h,{cap,price,supply:qs,demand:qd})=>{
    const l=42,r=w-20,t=30,b=h-40;
    const point=(q,p)=>[l+(r-l)*q/intercept,b-(b-t)*p/maximum];
    function line(a,b,color,dashes=[]){
      ctx.setLineDash(dashes);ctx.strokeStyle=color;ctx.lineWidth=2;
      ctx.beginPath();ctx.moveTo(...point(...a));ctx.lineTo(...point(...b));ctx.stroke();ctx.setLineDash([]);
    }
    line([0,0],[0,maximum],"#97aaa3");line([0,0],[intercept,0],"#97aaa3");
    const supplyEnd=Math.min(maximum,intercept/supply), demandEnd=Math.min(maximum,intercept/demand);
    line([0,0],[supply*supplyEnd,supplyEnd],"#278271");
    line([intercept,0],[intercept-demand*demandEnd,demandEnd],"#435e9a");
    line([0,cap],[intercept,cap],"#b66e36",[5,4]);
    if(qd>qs+1e-8)line([qs,price],[qd,price],"#a34345");
    for(const [q,color] of [[qs,"#278271"],[qd,"#435e9a"]]){
      ctx.fillStyle=color;ctx.beginPath();ctx.arc(...point(q,price),4,0,2*Math.PI);ctx.fill();
    }
    ctx.font="12px system-ui";ctx.fillStyle="#3c5754";
    ctx.fillText("价格",10,t-10);ctx.fillText("数量",r-24,b+22);
    ctx.fillText("供给",r-31,t+12);ctx.fillStyle="#435e9a";ctx.fillText("需求",l+10,t+12);
    ctx.fillStyle="#986038";ctx.fillText("限价",l+8,Math.max(15,point(0,cap)[1]-7));
  });
  const sliderStep=10**Math.floor(Math.log10(maximum/100));
  lab.control("cap","最高限价",0,maximum,sliderStep);
  return {cues:{binding:()=>({cap:eq*.6}),free:()=>({cap:eq*1.18})},
    render({cap}){
      const result=marketCeiling(cap,supply,intercept,demand);
      draw({cap,...result});
      lab.status.textContent=cap<eq?"橙色虚线是限价。红线标出需求量和供给量之间的缺口。":"限价达到或超过均衡价，实际成交价停留在供需交点。";
      return result;
    }
  };
};
makers.osmosis = lab => {
  const draw=canvasView(lab.stage,(ctx,w,h,{volume,flow})=>{
    const cx=w/2,cy=h*.49,rw=Math.min(w*.29,125),rh=h*.29;
    const scale=Math.sqrt(volume/100);
    const box=(x,y,a,b,r,fill,stroke)=>{
      ctx.beginPath();ctx.roundRect(x,y,a,b,r);ctx.fillStyle=fill;ctx.fill();ctx.strokeStyle=stroke;ctx.lineWidth=2;ctx.stroke();
    };
    box(cx-rw-8,cy-rh-8,2*rw+16,2*rh+16,16,"#edf5ec","#478174");
    box(cx-rw*scale,cy-rh*scale,2*rw*scale,2*rh*scale,14,"#d4e6f3","#48778f");
    ctx.font="12px system-ui";ctx.textAlign="center";ctx.fillStyle="#37596c";ctx.fillText("液泡",cx,cy+4);
    ctx.fillStyle="#315a4f";ctx.fillText("细胞壁",cx,cy-rh-17);
    if(flow)for(const sign of [-1,1]){
      const x0=cx+sign*(flow>0?rw*.67:rw*1.37),x1=cx+sign*(flow>0?rw*1.37:rw*.67);
      const arrow=Math.sign(x1-x0);
      ctx.beginPath();ctx.moveTo(x0,cy);ctx.lineTo(x1,cy);ctx.lineTo(x1-arrow*7,cy-4);
      ctx.moveTo(x1,cy);ctx.lineTo(x1-arrow*7,cy+4);ctx.strokeStyle="#2b718f";ctx.lineWidth=2;ctx.stroke();
    }
  });
  lab.control("concentration","外液相对浓度（等渗为 100）",45,185,1,"% ",()=>({progress:0}));
  lab.control("progress","观察进度",0,100,1,"%");
  const stop=lab.animate("播放变化","progress",100,23);
  return {stop,cues:{concentrated:()=>({concentration:155,progress:0}),dilute:()=>({concentration:58,progress:0})},
    render({concentration,progress}){
      const flow=Math.sign(concentration-100);
      const volume=clamp(82-(concentration-100)*.7*progress/100,26,100);
      draw({volume,flow});
      lab.status.textContent=flow>0?"外液浓度较高，水净向外移。对比液泡与细胞壁。":flow<0?"外液浓度较低，水净流入细胞。":"等渗条件下没有净水流。";
      return {volume};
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

makers.recursion = lab => {
  const fibonacci = lab.scene.input.algorithm === "fibonacci";
  const name = n => fibonacci ? "F("+n+")" : n+"!";
  let timer=0;
  let snapshots;
  let tracedN;
  function trace(n){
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
  lab.control("n",fibonacci ? "Fibonacci n" : "阶乘 n",0,7,1,"",()=>({step:0}),"range",controls);
  const board=element("div",undefined,"stack-board");
  const frames=element("ol",undefined,"stack-frames");
  const empty=element("p","栈为空","stack-empty");
  const output=element("div",undefined,"stack-result");
  const outputName=element("span","当前返回值");
  const value=element("strong","—");
  const progress=element("span",undefined,"stack-progress");
  const repeats=element("p",undefined,"stack-progress");
  const tiles=Array.from({length:8},(_,index)=>{
    const tile=element("li");
    const call=element("strong",name(index));
    const description=element("span");
    tile.append(call,description);
    return {tile,description};
  });
  for(const {tile} of tiles)frames.append(tile);
  const stackPane=element("div",undefined,"stack-pane");
  stackPane.append(element("strong","调用栈"),frames,empty);
  output.append(outputName,value,progress);
  if (fibonacci) output.append(repeats);
  board.append(stackPane,output);
  lab.stage.dataset.panel="recursion";
  lab.stage.append(controls,board);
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
      tiles.forEach(({tile,description},index)=>{
        const shown=stack.includes(index);
        tile.hidden=!shown;
        tile.toggleAttribute("data-top",index===first);
        if(changed)tile.toggleAttribute("data-pushed",shown&&!previousStack.includes(index));
        description.textContent=index!==first?"等待子调用":phase==="base"?"基线返回 "+returned:phase==="return"?"刚收到返回值 "+returned:"当前栈顶";
      });
      empty.hidden=stack.length>0;
      outputName.textContent=current===all.length-1?"最终结果":"当前返回值";
      value.textContent=returned??"—";
      progress.textContent=current+" / "+(all.length-1)+" 步";
      if (fibonacci) {
        const repeated = Object.entries(visits).filter(([,count]) => count > 1);
        repeats.textContent = repeated.length ? "重复调用 · "+repeated.map(([key,count])=>name(key)+" × "+count).join("、") : "还没有重复调用";
      }
      lab.status.textContent=phase==="ready"?"按「下一步」开始求 "+name(n)+"。":phase==="call"?"把 "+name(first)+" 压入调用栈。":phase==="base"?name(first)+" = "+returned+"，开始回传。":"弹出 "+name(popped)+"，返回 "+returned+"。";
      previous.disabled=current===0;
      next.disabled=current===all.length-1;
      previousStack=stack;
      previousEvent=event;
      return {};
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
let lastChapter=-1;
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
  if(send){
    parent.postMessage({type:"learning:config",values:{...state},measurements:readings},"*");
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
function choice(key,options,owner){
  ranges[key]=[Math.min(...options.map(item=>item[1])),Math.max(...options.map(item=>item[1]))];
  const pair=options.map(([label,value])=>[button(label,()=>{widget.stop?.();set({[key]:value});},false,owner),value]);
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
      if(["braking","osmosis"].includes(scene.kind)&&value>=max){set({[key]:max});stop();return;}
      const report=now-reported>220;
      set({[key]:value%max},report);
      if(report)reported=now;
    }else if(previous){frame=requestAnimationFrame(tick);return;}
    previous=now;frame=requestAnimationFrame(tick);
  }
  return stop;
}
const widget=makers[scene.kind]({scene,stage,status,state,set,button,control,choice,animate});
const reset=button("重置实验",()=>{widget.stop?.();if(widget.reset)widget.reset();else set(scene.defaults);});reset.classList.add("reset");
settings.hidden=!settings.childElementCount;
addEventListener("resize",()=>render(false));
document.addEventListener("visibilitychange",()=>{if(document.hidden)widget.stop?.();});
addEventListener("message",event=>{
  if(event.source!==parent)return;
  const data=event.data;
  if(data?.type==="learning:init"){lastChapter=-1;set(data.values??{});}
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
