import { readingScript } from "./format.mjs";
import { eventCueTime } from "../shared/canvas-lesson.mjs";
import { models } from "./models.mjs";
import { springWire } from "./studio/diagrams.mjs";

// A measured jet uses equal scales unless the aspect ratio would collapse
// a dimension. Symbolic h and d are always independent scales.
export function jetLayout(h,d,sign,scaled) {
  const scale=Math.min(260/d,132/h);
  const dx=Math.max(96,d*scale),dy=Math.max(54,h*scale);
  const source=220-sign*(dx/2+3),ground=193;
  return {source,ground,top:ground-dy,end:source+sign*dx,
    separate:scaled||dx>d*scale||dy>h*scale,
    point:s=>[source+s.x*dx/d,ground-s.y*dy/h]};
}

export function trackPick(samples,x,y,t,turn) {
  let distance=Infinity,nearest=t,snap=9,anchor;
  for(const sample of samples){
    if(turn!=null&&(t<turn?sample.t>turn:sample.t<turn))continue;
    const d=Math.hypot(sample.x-x,sample.y-y);
    if(d<distance){distance=d;nearest=sample.t;}
    if(sample.event && d<snap){snap=d;anchor=sample.t;}
  }
  return anchor??nearest;
}

function mountTrack(config,solve) {
  const get=id=>document.getElementById(id), panel=get("controls"), canvas=get("scene");
  const values={...config.parameters};
  for(const [key,field] of Object.entries(config.fields)) values[key]??=field.defaultValue;
  const entrance={...values},inputs=new Map(), ns="http://www.w3.org/2000/svg";
  const arc=config.type==="spring_vertical_track", scaled=config.type==="water_jet_scaled";
  const fmt=readingText;
  const teal="#086e66",blue="#256b9b",ink="#34545a",amber="#a75a1e";
  let solution,frame=0,animation=null,previous=0,lastReport=0;
  let layer,point,paint,samples,turn,drag;
  const attr=(el,attrs)=>{for(const [key,value] of Object.entries(attrs))el.setAttribute(key,String(value));return el;};
  function element(name,attrs,text) {
    const el=attr(document.createElementNS(ns,name),attrs);
    if(text!=null)el.textContent=text;
    layer.append(el);return el;
  }
  const path=(d,color,width=2,dash="")=>element("path",{d,fill:"none",stroke:color,"stroke-width":width,"stroke-linecap":"round","stroke-linejoin":"round","stroke-dasharray":dash});
  const label=(x,y,s,fill=ink,anchor="start",size=12)=>element("text",{x,y,fill,"text-anchor":anchor,"font-size":size,stroke:"#ffffff","stroke-width":2.8,"paint-order":"stroke"},s);
  function landmark(x,y,key,fallback,anchor="middle",max=75) {
    const title=label(x,y,config.landmarks[key]??fallback,ink,anchor);
    if(title.getComputedTextLength()>max)attr(title,{textLength:max,lengthAdjust:"spacingAndGlyphs"});
  }
  function arrow(x,y,dx,dy,color,s) {
    const len=Math.hypot(dx,dy);if(len<1e-8)return;
    const ex=dx/len,ey=dy/len,tx=x+dx,ty=y+dy;
    const head="m"+(-5*ex+3*ey)+" "+(-5*ey-3*ex)+"L"+tx+" "+ty+"l"+(-5*ex-3*ey)+" "+(-5*ey+3*ex);
    const d="M"+x+" "+y+"L"+tx+" "+ty+head;
    path(d,"#ffffffbe",4);attr(path(d,color,2.1),{"data-vector":s});
    const align=ex<-.3||s==="N"?"end":"start";
    const lx=tx+(align==="end"?-5:5),ly=ty+(ey<-.3?-4:ey>.3?10:4);
    attr(label(lx,ly,s,color,align),{"font-weight":650,"font-style":"italic"});
  }
  function ball(x,y) {
    element("circle",{cx:x,cy:y,r:9,fill:"#f1c56f",opacity:.25});
    element("circle",{cx:x,cy:y,r:5.6,fill:"url(#ball)",stroke:"#845229","stroke-width":1.1,id:"particle"});
  }
  function readings(items){
    const nodes=items.map(([title,unit])=>{
      const group=document.createElement("div"),name=document.createElement("dt"),value=document.createElement("dd");
      name.textContent=title+(unit?" / "+unit:"");group.append(name,value);
      return {group,value};
    });
    get("readings").replaceChildren(...nodes.map(o=>o.group));
    return (...list)=>list.forEach((v,i)=>{
      const text=typeof v==="string"?v:fmt(v);
      if(nodes[i].value.textContent!==text)nodes[i].value.textContent=text;
    });
  }
  function arcStage() {
    const cx=229,cy=121,r=78,base=cy+r;
    point=s=>[cx+r*s.x,base-r*s.y];
    const leave=solution.observables.finalCondition==="detachment"?solution.events[1]:null;
    const contactEnd=leave?solution.at(leave.t):null;
    const read=readings([["圆心角","°"],["高度","R"],["速率","√(gR)"],["支持力","mg"]]);
    const state=solution.observables.finalCondition;
    get("scale").textContent="箭头示方向，力的大小见读数";
    get("condition").textContent=state==="top" ? (solution.observables.topNormal===0?"临界到顶，顶点支持力为零，仍有重力。":"物体保持接触到达最高点。") :
      state==="return"?"速度在上升途中降为零，随后沿轨道返回。":state==="rest"?"底点静止。":"在 "+fmt(solution.observables.maxAngle)+"° 处支持力变为零，物体离轨。";
    const rail="M26 208H229A87 87 0 0 0 229 34";
    path(rail,"#476068",7.5);path(rail,"#8ea6aa",5);path(rail,"#dbe8e8",2.5);
    path("M229 43V199 M229 121H307","#8da9a7",1,"3 4");
    element("circle",{cx,cy,r:2.1,fill:ink});
    label(217,125,"O",ink,"middle");
    landmark(229,20,"top","顶点","middle",87);
    landmark(197,231,"entry","底点","middle",54);
    landmark(337,125,"side","侧点","start",92);
    landmark(114,231,"release","释放点");
    element("rect",{x:25,y:172,width:10,height:33,rx:1,fill:"#637880"});
    for(const y of [178,198])element("circle",{cx:30,cy:y,r:1.6,fill:"#d2e4e6"});
    const coil=springWire(35,199,73,5.5);
    path(coil,"#486975",2.3);path(coil,"#a9c6cd",.85);
    element("circle",{cx:114,cy:199,r:6,fill:"#fcf5e8",stroke:"#b28c54","stroke-dasharray":"3 2"});
    label(25,161,"释放前示意","#607478","start",11);
    element("rect",{x:13,y:12,width:146,height:98,rx:8,fill:"#f2f7f5",stroke:"#dceae5"});
    label(23,33,"机械能",ink);
    label(149,33,fmt(values.energyRatio)+" mgR",ink,"end");
    element("rect",{x:23,y:44,width:126,height:7,rx:2,fill:values.energyRatio?"#d89249":"#d8e4df"});
    const bar=element("rect",{x:23,y:44,width:0,height:7,rx:2,fill:teal});
    label(23,72,"动能",teal);label(23,96,"重力势能",amber);
    const kinetic=label(149,72,"",teal,"end"),potential=label(149,96,"",amber,"end");
    return s=>{
      const [x,y]=point(s),theta=s.angle*Math.PI/180;
      const [ax,ay]=s.flight?point(contactEnd):[x,y];
      if(s.angle>.01){
        path("M229 199A78 78 0 0 0 "+ax+" "+ay,"#368c7d",2.2);
        if(!s.flight)path("M229 121L"+x+" "+y,"#5a968d",1.1,"4 3");
      }
      if(s.flight){
        const controlX=(ax+x)/2,controlY=ay-r*contactEnd.vy*(frame-leave.t)/2;
        path("M"+ax+" "+ay+"Q"+controlX+" "+controlY+" "+x+" "+y,blue,2,"3 3");
        element("circle",{cx:ax,cy:ay,r:3.2,fill:blue});
      }
      const normal=s.normal>1e-10?19+34*s.normal/(2*values.energyRatio+1):0;
      arrow(x+4,y,0,20,amber,"mg");
      arrow(x-3,y-2,-Math.sin(theta)*normal,-Math.cos(theta)*normal,teal,"N");
      const speed=Math.hypot(s.vx,s.vy);
      if(speed>1e-10)arrow(x,y,32*s.vx/speed,-32*s.vy/speed,blue,"v");
      ball(x,y);
      kinetic.textContent=fmt(s.kinetic)+" mgR";potential.textContent=fmt(s.potential)+" mgR";
      attr(bar,{width:values.energyRatio?126*s.kinetic/values.energyRatio:0});
      const event=solution.events.find(e=>e.t===frame);
      get("phase").textContent=event?.label??(s.flight?"离轨上升":s.vy<0?"沿轨返回":"沿轨上升");
      read(s.flight?"—":s.angle,s.y,s.speed,s.normal<1e-10?0:s.normal);
    };
  }
  function jetStage() {
    const h=scaled?values.heightRatio:values.height,d=scaled?values.rangeRatio:values.range;
    const sign=values.direction,shape=jetLayout(h,d,sign,scaled);
    const {source,ground,top,end,separate}=shape;
    point=shape.point;
    const read=readings([["落水时间",scaled?"T":"s"],["出口速率",scaled?"V":"m/s"],["体积流量",scaled?"Q₀":"m³/s"]]);
    read(solution.end,solution.observables.exitSpeed,solution.observables.flow);
    get("scale").textContent=separate?"横纵轴分别缩放":"横纵轴等比例";
    get("condition").textContent="t = √(2h/g)　v₀ = d/t　Q = S v₀。"+(scaled?"T、V、Q₀ 为原题的飞行时间、出口速率和流量。":"")+
      "已知实测射程 d 和管口至下方水面的落差 h，按水平满管出流反推。h 不表示容器内液面高度。";
    element("rect",{x:17,y:ground,width:406,height:15,rx:2,fill:"#dff2f5"});
    path("M17 193H423","#40919e",1.8);
    for(let x=25;x<397;x+=39)path("M"+x+" 200q6 3 12 0t12 0","#93c8cf",1.1);
    const bracket=source-sign*67;
    path("M"+bracket+" "+top+"V193m-4 0h8M"+(bracket-4)+" "+top+"h8",ink,1);
    path("M"+source+" "+(top+12)+"V211 M"+end+" 193V211","#799a9d",1,"3 4");
    label(bracket+6*sign,(top+ground)/2+11,scaled?"h′ = "+fmt(h)+" h":"h = "+fmt(h)+" m",ink,sign>0?"start":"end");
    path("M"+source+" 215v8m0 -4H"+end+"m0 -4v8",ink,1.1);
    label((source+end)/2,239,scaled?"d′ = "+fmt(d)+" d":"d = "+fmt(d)+" m",ink,"middle");
    const full="M"+source+" "+top+"Q"+(source+end)/2+" "+top+" "+end+" "+ground;
    path(full,"#bfe4ef",6);path(full,"#569cbb",1.2);
    for(let i=1;i<10;i++){
      const [cx,cy]=point(solution.at(solution.end*i/10));
      element("circle",{cx,cy,r:2.5,fill:"#3484a3",stroke:"#f6ffff","stroke-width":.8});
    }
    const pipe=element("g",{transform:"translate("+source+" "+top+") scale("+sign+" 1)"});
    pipe.innerHTML='<rect x="-60" y="-10" width="59" height="20" rx="2" stroke="#4f6a78" fill="url(#metal)"/>'+
      '<rect x="-60" y="-3" width="59" height="6" fill="#6cb8d5"/><rect x="-11" y="-12" width="9" height="24" rx="2" fill="url(#metal)" stroke="#4f6a78"/>'+
      '<ellipse cx="-1" rx="3.5" ry="9.5" fill="#185677" stroke="#526d71"/><ellipse cx="0" rx="2.5" ry="6.5" fill="#73b6d1"/>';
    const area=scaled?"S′ = "+fmt(values.areaRatio)+" S":"S = "+fmt(values.area)+" m²";
    label(source-sign*20,top-24,area,ink,"middle");
    arrow(source+sign*12,top-13,sign*39,0,blue,"v₀");
    return s=>{
      const [x,y]=point(s);
      if(frame>0)path("M"+source+" "+top+"Q"+(source+x)/2+" "+top+" "+x+" "+y,"#217da3",2.5);
      if(frame===solution.end)element("ellipse",{cx:end,cy:ground+2,rx:17,ry:4,fill:"none",stroke:"#408fa0","stroke-width":1.6});
      ball(x,y);
      const hx=fmt(s.x)+(scaled?" d":" m"),hy=fmt(s.y)+(scaled?" h":" m");
      get("phase").textContent=(frame===0?"离开管口":frame===solution.end?"到达水面":"平抛")+"　x "+hx+"　y "+hy;
    };
  }
  function setupStage(){
    canvas.replaceChildren();layer=canvas;
    element("defs",{}).innerHTML='<linearGradient id="metal" x2="0" y2="1"><stop stop-color="#7f9eab"/><stop offset=".27" stop-color="#eaf4f5"/><stop offset=".65" stop-color="#afc7d1"/><stop offset="1" stop-color="#607d89"/></linearGradient>'+
      '<radialGradient id="ball" cx=".31" cy=".21" r=".78"><stop stop-color="#fff2ca"/><stop offset=".45" stop-color="#f4bf6f"/><stop offset="1" stop-color="#b46b24"/></radialGradient>';
    paint=arc?arcStage():jetStage();
    layer=element("g",{id:"moving"});
    turn=solution.observables.finalCondition==="return"?solution.events[1].t:null;
    const sample=(t,event=false)=>{const [x,y]=point(solution.at(t));return {x,y,t,event};};
    samples=Array.from({length:201},(_,i)=>sample(solution.end*i/200)).concat(solution.events.map(e=>sample(e.t,true)));
    attr(canvas,{"aria-valuemax":solution.end,"aria-disabled":!solution.end,tabindex:solution.end?0:-1});
    get("step").disabled=!solution.end;
  }
  function draw(force=true) {
    if(!solution)return;
    const s=solution.at(frame);layer.replaceChildren();paint(s);
    const text=fmt(frame)+" "+config.timeUnit;
    get("clock").textContent=text;
    get("time").value=solution.end?String(frame/solution.end):"0";
    attr(canvas,{"aria-valuenow":frame,"aria-valuetext":text+"，"+get("phase").textContent});
    for(const button of get("events").children)button.setAttribute("aria-pressed",String(Number(button.dataset.at)===frame));
    if(!force&&performance.now()-lastReport<200)return;
    lastReport=performance.now();
    const measures={};
    for(const key of Object.keys(config.metrics))if(Number.isFinite(s[key]))measures[key]=s[key];
    parent.postMessage({type:"learning:config",values,measurements:{...measures,t:frame}},"*");
  }
  function stop() {if(animation!==null)cancelAnimationFrame(animation);animation=null;get("play").textContent=solution?.end&&frame>=solution.end?"重播":"播放";}
  function seek(time){
    if(!solution||!Number.isFinite(time))return;
    frame=Math.max(0,Math.min(solution.end,time));stop();draw();
  }
  function locate(event){
    const pos=new DOMPoint(event.clientX,event.clientY).matrixTransform(canvas.getScreenCTM().inverse());
    seek(trackPick(samples,pos.x,pos.y,frame,turn));
  }
  canvas.onpointerdown=e=>{
    if(!solution?.end||e.button!==0)return;
    drag=e.pointerId;canvas.setPointerCapture(drag);locate(e);
  };
  canvas.onpointermove=e=>{if(drag===e.pointerId)locate(e);};
  canvas.onlostpointercapture=canvas.onpointerup=canvas.onpointercancel=()=>{drag=null;};
  canvas.onkeydown=e=>{
    if(!solution?.end||e.ctrlKey||e.metaKey||e.altKey)return;
    const step=solution.end*(e.shiftKey ? .05 : .01);
    const value={ArrowUp:frame+step,ArrowDown:frame-step,ArrowRight:frame+step,ArrowLeft:frame-step,Home:0,End:solution.end}[e.key];
    if(Number.isFinite(value)){e.preventDefault();seek(value);}
  };
  function update() {
    stop();const fraction=solution?.end?frame/solution.end:0;
    try {solution=solve(values);frame=Math.min(solution.end,Math.max(0,fraction*solution.end));get("warning").textContent="";}
    catch(e){solution=null;canvas.replaceChildren();get("readings").textContent="";get("warning").textContent=e.message;
      get("events").replaceChildren();get("condition").textContent="";return;}
    get("play").disabled=!solution.end;get("time").disabled=!solution.end;
    if(arc)get("energy").value=values.energyRatio;
    get("events").replaceChildren();for(const event of solution.events){
      const button=document.createElement("button");button.textContent=event.label;
      button.dataset.at=event.t;
      button.onclick=()=>seek(event.t);get("events").append(button);
    }
    setupStage();stop();draw();
  }
  for(const [key,field] of Object.entries(config.fields)){
    const l=document.createElement("label");l.textContent=key==="direction"?"出水朝向":field.label+(field.unit?" / "+field.unit:"");
    const el=field.values?document.createElement("select"):document.createElement("input");
    el.name=key;
    if(field.values){for(const v of field.values)el.add(new Option(key==="direction"?(v>0?"向右":"向左"):String(v),String(v)));}
    else {el.type="number";el.min=field.min;el.max=field.max;el.step="any";}
    el.value=values[key];inputs.set(key,el);l.append(el);panel.append(l);
    el.onchange=()=>{const n=Number(el.value);
      if(el.value!==""&&n>=field.min&&n<=field.max&&(!field.values||field.values.includes(n)))values[key]=n;
      else{
        el.value=values[key];
        get("warning").textContent=field.label+" 应在 "+field.min+" 和 "+field.max+" 之间，已保留上次有效值。";
        return;
      }
      el.value=values[key];update();};
  }
  function sync(){for(const [k,el] of inputs)el.value=values[k];update();}
  get("reset").onclick=()=>{Object.assign(values,entrance);frame=0;sync();};
  if(arc){
    panel.classList.add("energy");
    const slider=document.createElement("input"),field=config.fields.energyRatio;
    Object.assign(slider,{type:"range",min:field.min,max:field.max,step:.01,id:"energy"});
    slider.setAttribute("aria-label","调整初始弹性势能 E/(mgR)");
    slider.oninput=()=>{values.energyRatio=slider.valueAsNumber;sync();};
    panel.append(slider);
    for(const [label,ratio] of [["折返示例",.8],["脱轨示例",2],["取临界能量",2.5]]){
      const button=document.createElement("button");
      button.textContent=label;
      button.onclick=()=>{values.energyRatio=ratio;sync();};get("extras").append(button);
    }
  }
  get("time").oninput=e=>{if(solution)seek(e.target.valueAsNumber*solution.end);};
  get("step").onclick=()=>{if(solution)seek(frame+solution.end/120);};
  get("play").onclick=()=>{
    if(animation!==null){stop();draw();return;}
    if(!solution?.end)return;if(frame>=solution.end)frame=0;
    previous=performance.now();get("play").textContent="暂停";
    function tick(now){frame=Math.min(solution.end,frame+Math.max(0,Math.min(100,now-previous))*solution.end/4000);previous=now;draw(frame===solution.end);
      if(frame===solution.end)stop();else animation=requestAnimationFrame(tick);}
    animation=requestAnimationFrame(tick);
  };
  document.addEventListener("visibilitychange",()=>{if(document.hidden&&animation!==null){stop();draw();}});
  addEventListener("message",e=>{
    if(e.source!==parent)return;
    if(e.data?.type==="learning:pause-demo"){if(animation!==null){stop();draw();}return;}
    if(e.data?.type==="learning:cue" && Array.isArray(e.data.actions)){
      const time=eventCueTime(solution?.events,e.data.actions[0]);
      if(time!==null)seek(time);
      parent.postMessage({type:"learning:cue-result",ticket:e.data.ticket,applied:!e.data.actions.length || time!==null},"*");
      return;
    }
    if(e.source!==parent||e.data?.type!=="learning:init"||!e.data.values)return;
    const v=e.data.values;
    for(const [k,field] of Object.entries(config.fields))if(Number.isFinite(v[k])&&v[k]>=field.min&&v[k]<=field.max&&(!field.values||field.values.includes(v[k])))values[k]=v[k];
    if(Number.isInteger(v.fontSize)&&v.fontSize>=12&&v.fontSize<=22)document.documentElement.style.fontSize=v.fontSize+"px";
    sync();
  });update();
}

export function renderTrack(scene) {
  const model=models[scene.type];
  const data=JSON.stringify({type:scene.type,parameters:scene.parameters,metrics:model.metrics,fields:model.fields,timeUnit:model.timeUnit??"s",landmarks:scene.source?.landmarks??{}}).replaceAll("<","\\u003c");
  return `<!doctype html><html lang="zh-CN" data-paper-canvas><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>
:root{font:15px/1.45 system-ui,"PingFang SC",sans-serif;color:#213d3c;background:#fff;--line:#dce6e2;--green:#116c60;--soft:#f4f8f6}
*{box-sizing:border-box}body{max-width:890px;margin:auto;padding:9px 12px;font-variant-numeric:tabular-nums}
figure{margin:0;border:1px solid var(--line);border-radius:12px;background:#fff;overflow:hidden}
figcaption{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:4px;background:var(--soft);padding:8px 12px;font-size:.83rem}
#phase{color:#185c52;font-weight:620}#scale{font-size:.75rem;color:#516868}
svg{display:block;width:100%;height:clamp(208px,min(54vw,43vh),375px);touch-action:none;user-select:none;-webkit-user-select:none;background:linear-gradient(#e6efeb82 1px,transparent 1px),linear-gradient(90deg,#e6efeb82 1px,transparent 1px);background-size:26px 26px}
svg:not([aria-disabled=true]){cursor:grab}svg:active{cursor:grabbing}svg:focus-visible{outline-offset:-3px}
#readings{border-top:1px solid var(--line);padding:8px 0;margin:0;display:grid;grid-auto-flow:column;grid-auto-columns:1fr}
#readings div{padding:0 10px;min-width:0}#readings div+div{border-left:1px solid var(--line)}
dt{font-size:.73rem;color:#516868}dd{margin:0;color:#165e52;font-weight:620;overflow-wrap:anywhere}
#condition{padding:7px 10px;background:var(--soft);font-size:.8rem;border-radius:7px;color:#37574e}
.row,#events,#extras{display:flex;align-items:center;gap:7px;flex-wrap:wrap;margin:8px 0;font-size:.82rem}
.row input{flex:1;min-width:40px;accent-color:var(--green)}#clock{font-size:.78rem}
button,input,select{font:inherit;color:inherit;min-width:0}
button,select,input[type=number]{border:1px solid #cbdad4;border-radius:7px;background:white;padding:5px 9px}
button,select,input[type=range]{cursor:pointer}
button:hover,button[aria-pressed=true]{background:#e5f3ed;color:var(--green);border-color:#9fc9b5}
#play{background:var(--green);border-color:var(--green);color:white}
button:disabled{opacity:.48;cursor:default}
#controls{display:grid;grid-template-columns:repeat(auto-fit,minmax(121px,1fr));gap:8px;margin:10px 0}
#controls label{display:grid;align-content:end;gap:3px;font-size:.77rem}
#controls input,#controls select{width:100%}
#controls.energy{grid-template-columns:minmax(123px,1fr) 2fr;align-items:end}
#energy{accent-color:var(--green);margin:0;height:30px}
#warning{color:#97421e;font-size:.8rem;margin:0}
:focus-visible{outline:2px solid #b37f38;outline-offset:2px}
@media(max-width:460px){body{padding:6px}#readings div{padding:0 5px}figcaption{padding:7px}dt{font-size:.7rem}dd{font-size:.9rem}.row{gap:5px}button{padding:5px 7px}}
</style></head><body>
<figure><figcaption><span id="phase"></span><span id="scale"></span></figcaption>
<svg id="scene" viewBox="0 0 440 252" aria-label="拖动轨迹或用方向键回看运动" role="slider" aria-valuemin="0"></svg>
<dl id="readings"></dl></figure>
<div class="row"><button id="play">播放</button><button id="step">单步</button><input type="range" aria-label="实验进度" id="time" min="0" max="1" step=".001"><output id="clock"></output></div>
<div id="events"></div><div id="condition"></div><div id="controls"></div><div id="extras"><button id="reset">恢复题设</button></div><p id="warning" role="status"></p>
<script>${readingScript}${eventCueTime}\n${jetLayout}\n${trackPick}\n${springWire}\nconst defaultGravity=9.8;(${mountTrack})(${data},({${model.solve}}).solve)</script></body></html>`;
}
