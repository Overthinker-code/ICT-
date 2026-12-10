import { eventCueTime } from "../shared/canvas-lesson.mjs";
import { models } from "./models.mjs";

function mountTrack(config,solve) {
  const get=id=>document.getElementById(id), panel=get("controls"), canvas=get("scene");
  const values={...config.parameters};
  for(const [key,field] of Object.entries(config.fields)) values[key]??=field.defaultValue;
  const entrance={...values},inputs=new Map(), ns="http://www.w3.org/2000/svg";
  const arc=config.type==="spring_vertical_track", scaled=config.type==="water_jet_scaled";
  const fmt=n=>Number.isFinite(n)?String(Number(n.toPrecision(4))):"—";
  let solution, frame=0, animation=null,previous=0;
  function element(name,attrs,text) {
    const el=document.createElementNS(ns,name);
    for(const [attr,value] of Object.entries(attrs))el.setAttribute(attr,String(value));
    if(text!=null)el.textContent=text;
    canvas.append(el);return el;
  }
  const path=(d,color,width=2,dash="")=>element("path",{d,fill:"none",stroke:color,"stroke-width":width,"stroke-linecap":"round","stroke-linejoin":"round","stroke-dasharray":dash});
  const label=(x,y,s,fill="#344e43",anchor="start")=>element("text",{x,y,fill,"text-anchor":anchor,"font-size":12,stroke:"#ffffff","stroke-width":3,"paint-order":"stroke"},s);
  function arrow(x,y,dx,dy,color,s) {
    const len=Math.hypot(dx,dy);if(len<2)return;
    const ex=dx/len,ey=dy/len,tx=x+dx,ty=y+dy;
    path(`M${x} ${y} L${tx} ${ty} m${-5*ex+3*ey} ${-5*ey-3*ex} L${tx} ${ty} l${-5*ex-3*ey} ${-5*ey+3*ex}`,color,2);
    label(tx+(ex<0?-3:3),ty+(ey<0?-4:11),s,color,ex<0?"end":"start");
  }
  function circle(s) {
    const cx=195,cy=124,r=81;
    path("M26 205 H195 A81 81 0 0 0 195 43","#6b8578",3);
    path("M195 205 V43 M195 124 H276","#6a8679",1,"3 5");
    path("M29 181V203","#748f7c",1.4);
    const coils=Array.from({length:19},(_,i)=>[31+i*4,193+(i===0||i===18?0:i%2?5:-5)]);
    path(coils.map(([x,y],i)=>(i?"L":"M")+x+" "+y).join(" "),"#b5a485",1.35);
    element("rect",{x:103,y:185,width:19,height:17,rx:2,fill:"none",stroke:"#bcab85","stroke-dasharray":"3 3"});
    label(111,221,config.landmarks.release ?? "释放点","#876132","middle");
    label(28,174,"释能段示意","#46675b");

    label(182,221,config.landmarks.entry ?? "底点","#344e43","end");
    label(184,39,config.landmarks.top ?? "顶点","#344e43","end");
    if(config.landmarks.side)label(cx+r+7,124,config.landmarks.side);
    label(182,121,"O");
    const x=cx+r*s.x,y=205-r*s.y,theta=s.angle*Math.PI/180;
    if(s.angle>.05){
      const leave=solution.events.find(event=>event.label.includes("脱轨"));
      const boundary=leave?solution.at(leave.t):s;
      const ax=cx+r*boundary.x,ay=205-r*boundary.y;
      path(`M195 205 A81 81 0 0 0 ${ax} ${ay}`,"#a46824",3);
      if(s.flight){
        let trace=`M${ax} ${ay}`;
        for(let i=1;i<=28;i++){
          const f=solution.at(leave.t+(frame-leave.t)*i/28);
          trace+=` L${cx+r*f.x} ${205-r*f.y}`;
        }
        path(trace,"#237d91",2,"4 4");
      }
    }
    const forceScale=19/Math.max(1,(2*values.energyRatio+1)/3);
    arrow(x+3,y+3,0,forceScale,"#a55926","mg");
    arrow(x-3,y-3,-Math.sin(theta)*s.normal*forceScale,-Math.cos(theta)*s.normal*forceScale,"#23805b","N");
    const speed=Math.hypot(s.vx,s.vy);
    if(speed)arrow(x,y,33*s.vx/speed,-33*s.vy/speed,"#216a96","v");
    element("circle",{cx:x,cy:y,r:6,fill:"#f1bc70",stroke:"#293d2e","stroke-width":2});
    get("readings").textContent=(s.flight?"抛体飞行":"角度 "+fmt(s.angle)+"°")+"　　高度 "+fmt(s.y)+" R　　速率 "+fmt(s.speed)+" √(gR)　　支持力 "+fmt(s.normal)+" mg";
    const state=solution.observables.finalCondition;
    get("condition").textContent=state==="top" ? (solution.observables.topNormal===0?"临界到顶：顶点支持力为零，仍有重力。":"物体保持接触到达最高点。") :
      state==="return"?"速度在上升途中降为零，随后沿轨道返回。":state==="rest"?"底点静止。":"在 "+fmt(solution.observables.maxAngle)+"° 处支持力变为零，物体离轨。";
  }
  function jet(s) {
    const h=scaled?values.heightRatio:values.height,d=scaled?values.rangeRatio:values.range;
    const sign=values.direction,sourceX=sign<0?335:70,groundY=189,top=57;
    const xpix=real=>sourceX+real/d*225, ypix=y=>groundY-(groundY-top)*y/h;
    path("M29 190 H376","#80b6be",2);path("M29 196 H376","#38636b",1);
    path(`M${sourceX-28*sign} 46 H${sourceX} V58 H${sourceX-28*sign}`,"#ac8557",3);
    let line="";for(let i=0;i<=54;i++){const a=solution.at(solution.end*i/54);line+=(i?"L":"M")+xpix(a.x)+" "+ypix(a.y);}
    path(line,"#678c85",1,"3 4");
    for(let age=Math.max(0,frame-1.1*solution.end);age<=frame;age+=Math.max(.055*solution.end,1e-12)){
      const a=solution.at(age);element("circle",{cx:xpix(a.x),cy:ypix(a.y),r:2.5,fill:"#398f98"});
    }
    const x=xpix(s.x),y=ypix(s.y);
    element("circle",{cx:x,cy:y,r:5.4,fill:"#f2c076"});
    label(sourceX,35,scaled?"管口 S":"S = "+fmt(values.area)+" m²","#35584b","middle");
    const hullX=sourceX-sign*22;
    path(`M${hullX} ${top+8} V${groundY}`,"#849a8d",1,"4 4");
    label(hullX+2*sign,120,scaled?"h′ = "+fmt(h)+" h":fmt(h)+" m","#44675b",sign>0?"start":"end");
    path(`M${sourceX} 205 H${xpix(sign*d)}`,"#83a08e",1);
    label((sourceX+xpix(sign*d))/2,222,scaled?"d′ = "+fmt(d)+" d":fmt(d)+" m","#48695b","middle");
    get("readings").textContent="落水时间 "+fmt(solution.end)+(scaled?" T":" s")+"　　出口速率 "+fmt(s.speed)+(scaled?" V":" m/s")+"　　流量 "+fmt(s.flow)+(scaled?" Q₀":" m³/s");
    get("condition").textContent="t=√(2h/g)　v₀=d/t　Q=S v₀"+(scaled?"。T、V、Q₀ 各代表原题的飞行时间、流速、体积流量。":"。");
  }
  function draw() {
    if(!solution)return;
    const s=solution.at(frame); canvas.replaceChildren();
    if(arc)circle(s);else jet(s);
    get("clock").textContent=fmt(frame)+" "+config.timeUnit;
    get("time").value=solution.end?String(frame/solution.end):"0";
    const measures={};
    for(const key of Object.keys(config.metrics))if(Number.isFinite(s[key]))measures[key]=s[key];
    parent.postMessage({type:"learning:config",values,measurements:{...measures,t:frame}},"*");
  }
  function stop() {if(animation!==null)cancelAnimationFrame(animation);animation=null;get("play").textContent="播放";}
  function update() {
    stop();const fraction=solution?.end?frame/solution.end:0;
    try {solution=solve(values);frame=Math.min(solution.end,Math.max(0,fraction*solution.end));get("warning").textContent="";}
    catch(e){solution=null;canvas.replaceChildren();get("readings").textContent="";get("warning").textContent=e.message;
      get("events").replaceChildren();get("condition").textContent="";return;}
    get("play").disabled=!solution.end;get("time").disabled=!solution.end;
    get("events").replaceChildren();for(const event of solution.events){
      const button=document.createElement("button");button.textContent=event.label;
      button.onclick=()=>{stop();frame=event.t;draw();};get("events").append(button);
    }
    draw();
  }
  for(const [key,field] of Object.entries(config.fields)){
    const l=document.createElement("label");l.textContent=field.label+(field.unit?" / "+field.unit:"");
    const el=field.values?document.createElement("select"):document.createElement("input");
    if(field.values){for(const v of field.values)el.add(new Option(String(v),String(v)));}
    else {el.type="number";el.min=field.min;el.max=field.max;el.step="any";}
    el.value=values[key];inputs.set(key,el);l.append(el);panel.append(l);
    el.onchange=()=>{const n=Number(el.value);
      if(el.value!==""&&n>=field.min&&n<=field.max)values[key]=n;
      el.value=values[key];update();};
  }
  function sync(){for(const [k,el] of inputs)el.value=values[k];update();}
  get("reset").onclick=()=>{Object.assign(values,entrance);frame=0;sync();};
  if(arc){const critical=document.createElement("button");critical.textContent="取临界能量";critical.onclick=()=>{values.energyRatio=2.5;sync();};get("extras").append(critical);}
  get("time").oninput=e=>{if(!solution)return;stop();frame=e.target.valueAsNumber*solution.end;draw();};
  get("play").onclick=()=>{
    if(animation!==null){stop();return;}
    if(!solution?.end)return;if(frame>=solution.end)frame=0;
    previous=performance.now();get("play").textContent="暂停";
    function tick(now){frame=Math.min(solution.end,frame+Math.min(100,now-previous)*solution.end/4000);previous=now;draw();
      if(frame===solution.end)stop();else animation=requestAnimationFrame(tick);}
    animation=requestAnimationFrame(tick);
  };
  addEventListener("message",e=>{
    if(e.source!==parent)return;
    if(e.data?.type==="learning:cue" && Array.isArray(e.data.actions)){
      const time=eventCueTime(solution?.events,e.data.actions[0]);
      if(time!==null){stop();frame=time;draw();}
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
  return `<!doctype html><html lang="zh-CN" data-paper-canvas><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>*{box-sizing:border-box}body{margin:0;background:#fff;color:#2d4438;font:15px/1.45 "PingFang SC","Microsoft YaHei",sans-serif}svg{display:block;width:100%;height:clamp(205px,42vh,370px);background:radial-gradient(#d9e5e0 1px,transparent 1px) 0 0 / 18px 18px #fff;overflow:visible}#readings{background:#f7f9f8;color:#2f4e41;padding:9px 13px;font-variant-numeric:tabular-nums}#condition{padding:7px 12px}.row,#events,#controls,#extras{display:flex;align-items:center;gap:7px;flex-wrap:wrap;padding:6px 12px}.row input{flex:1;min-width:60px;accent-color:#387656}button,select,input[type=number]{border:1px solid #bac7b8;border-radius:5px;background:white;color:inherit;font:inherit;padding:4px 7px}button{cursor:pointer}#play{background:#28583e;color:white}#controls label{display:grid;gap:2px;font-size:.81rem}#controls input,#controls select{max-width:115px}#warning{color:#884823}button:focus-visible,input:focus-visible{outline:3px solid #c29e62}</style></head><body>
<svg id="scene" viewBox="0 0 400 236" aria-label="随参数与时刻改变的实验装置和观测值" role="img"></svg>
<div id="readings"></div><div class="row"><button id="play">播放</button><input type="range" aria-label="实验进度" id="time" min="0" max="1" step=".001"><output id="clock"></output></div>
<div id="events"></div><div id="condition"></div><div id="controls"></div><div id="extras"><button id="reset">恢复题设</button></div><p id="warning" role="status"></p>
<script>${eventCueTime}\nconst defaultGravity=9.8;(${mountTrack})(${data},({${model.solve}}).solve)</script></body></html>`;
}
