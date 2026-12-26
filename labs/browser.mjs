import { readingText, transitionText } from "./reading-text.mjs";
import { sendWidgetAction } from "./actions.mjs";
import { rangeGrid } from "./range-grid.mjs";
import { challengeFor } from "./challenges.mjs";
import { predictionPanel } from "./prediction.mjs";
import { explainState, explainTrial } from "./coach.mjs";
import { columnReadings } from "./liquid.mjs";
import { clamp } from "./models.mjs";
import { element, canvasView } from "./lab-dom.mjs";

export function mountLab(maker) {
  const scene=JSON.parse(document.getElementById("lab-data").textContent);
  const main=document.querySelector("main"), stage=element("div",undefined,"stage"), status=element("p",undefined,"status");
  main.dataset.kind=scene.kind;
  const toolbar=element("div",undefined,"toolbar"), settings=element("div",undefined,"controls"), metrics=element("div",undefined,"metrics");
  stage.setAttribute("aria-label",scene.title);
  status.setAttribute("aria-live","polite");
  main.append(stage,status,metrics,toolbar,settings);
  const state={...scene.defaults}, inputRefresh=[], ranges={};
  const derived=Object.entries(scene.quantities).filter(([key])=>!(scene.input?.quotient&&key==="bounded"||scene.input?.imaging&&key==="finite"));
  let lastChapter=-1;
  const metricViews=derived.map(([key,{label,unit}])=>{
    const block=element("div",undefined,"measure"), value=element("strong","—");
    const digits=document.createTextNode("—");
    const suffix=element("small",unit ? " "+unit : "", "measure-unit");
    suffix.hidden=true;
    value.replaceChildren(digits,suffix);
    block.append(element("span",label),value);metrics.append(block);
    return [key,value,unit,digits,suffix];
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
    for(const [key,text,unit,digits,suffix] of metricViews){
      const exact=readings[key];
      const result=scene.input?.motion && Math.abs(exact)<1e-12 ? 0 : exact;
      if(scene.kind==="freeSurface"&&(key==="period"||key==="elapsed"))text.parentElement.hidden=!state.slosh;
      let output=Number.isFinite(result)?(unit==="元" && Math.abs(result)>=0.01 ? result.toFixed(2) : readingText(result))+ (unit?" "+unit:""):"—";
      if(scene.input?.transition)output=transitionText(scene.input.transition,result);
      if(scene.input?.imaging&&key==="focused")output=result?"是":"否";
      if(scene.input?.imaging&&key==="v"&&!Number.isFinite(result))output="无穷远";
      if(scene.input?.quotient&&key==="x"&&!readings.defined)output=scene.input.quotient.display.excluded;
      if(scene.input?.quotient&&key==="defined")output=result?"是":"否";
      if(scene.input?.quotient&&key==="fx"&&!Number.isFinite(result))output=readings.defined?"超量程":"未定义";
      if(scene.input?.levels&&key==="defined")output=result?"是":"否";
      if(scene.input?.levels&&key==="fvalue"&&!readings.defined)output="未定义";
      if((scene.input?.levels||scene.input?.intersections)&&key==="count"&&result===-1)output="无穷多";
      if(scene.input?.field&&key==="defined"&&Number.isFinite(result))output=result?"可读":"暂停";
      if(scene.input?.span&&key==="reachable"&&Number.isFinite(result))
        output=!result?"未接合":!readings.base?"无穷多解":!readings.height?"共线":"两种装配";
      const withUnit = unit && output.endsWith(" " + unit);
      const visible = withUnit ? output.slice(0, -unit.length - 1) : output;
      if (digits.data !== visible) digits.data=visible;
      if (suffix.hidden !== !withUnit) suffix.hidden=!withUnit;
    }
    if(send){
      const trial=prediction?.trial;
      parent.postMessage({type:"learning:config",values:{...state},measurements:readings,...(trial&&{trial})},"*");
      if(prediction)queueExplanation(readings);
      const chapter=widget.chapter?.(state);
      if(chapter===null && widget.chapterKey && lastChapter!==null){
        lastChapter=null;
        parent.postMessage({type:"learning:select-step",clear:true},"*");
      }
      if(Number.isInteger(chapter)&&chapter!==lastChapter){
        const locate=lastChapter===null || lastChapter>=0;
        lastChapter=chapter;
        const plotKey=widget.chapterKey?.(chapter);
        parent.postMessage({type:"learning:select-step",index:chapter,locate,...(plotKey&&{plotKey})},"*");
      }
    }
  }
  function set(changes,send=true){
    for(const [key,value] of Object.entries(changes)){
      if(!Object.hasOwn(state,key)||!Number.isFinite(value))continue;
      const bounds=ranges[key];
      const edgeWeight=scene.input?.source?.kind==="dijkstra" && /^weight\d+$/.test(key);
      const integerControl=scene.kind==="discreteScene" || (scene.kind==="traceScene"&&!edgeWeight);
      const next=integerControl?Math.round(value):value;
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
    const grid=type==="range" && rangeGrid(min,max,step);
    const input=element("input");input.type=type;input.min=min;input.max=max;input.step=grid?"any":step;
    input.setAttribute("aria-label",label);
    let previous;
    inputRefresh.push(()=>{
      if(previous===state[key] && Number.isFinite(input.valueAsNumber))return;
      previous=state[key];
      input.value=state[key];
      value.textContent=readingText(state[key])+unit;
      if(type==="range")input.style.setProperty("--progress",100*(state[key]-min)/(max-min)+"%");
    });
    const change=n=>{
      widget.stop?.();set({[key]:n,...(typeof paired==="function"?paired(n):null)});
    };
    input.addEventListener(type==="number"?"change":"input",()=>{
      if(!Number.isFinite(input.valueAsNumber)){input.value=state[key];return;}
      const next=grid ? grid.snap(input.valueAsNumber) : input.valueAsNumber;
      if(grid) input.value=next;
      change(next);
    });
    if(grid)input.addEventListener("keydown",event=>{
      if(event.altKey||event.ctrlKey||event.metaKey)return;
      const next=grid.key(state[key],event.key);
      if(next===undefined)return;
      event.preventDefault();
      change(next);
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
    // Render continuous motion once per display frame. Only publish slower
    // readouts to the host. Discrete steps run on their own accumulated clock.
    function tick(now){
      if(previous && now>previous){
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
  const metricBlocks=new Map(metricViews.map(([key,text])=>[key,text.parentElement]));
  const widget=maker({scene,stage,status,state,set,button,control,choice,animate,canvasView,metricBlocks});
  const prediction=predictionPanel({scene,state,widget,set,button,toolbar});
  // Keep the live readings immediate. Wait for a pause in the gesture or
  // animation before computing a narrative, and don't reveal an answer early.
  let coachTimer,coachReadings,fitAfterDrag,dragging=false;
  function coachSummary(note,m){
    if(note.kind==="target")return note.finding.split("。")[0];
    if(note.kind!=="prediction")return "";
    if(scene.kind==="liquid"&&scene.input.mode!=="oil")
      return "右侧水位 "+readingText(columnReadings(state).right)+" cm";
    const key={
      liquid:"freeGap",sampling:"standardError",pivot:"tension",
      slice:"area",opticalBench:"focal2" in state?"imageDistance":"transmission",capillary:"rise",
      freeSurface:"leftDepth",curveArea:"painted",rollingRace:"raceTime",balance:"margin"
    }[scene.kind];
    const field=scene.quantities[key];
    if(!field||!Number.isFinite(m[key]))return "";
    return field.label+" "+readingText(m[key])+(field.unit?" "+field.unit:"");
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
}
