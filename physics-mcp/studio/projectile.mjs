import { models } from "../models.mjs";
import { createScenePlayback } from "../../shared/scene-playback.mjs";
import { eventCueTime } from "../../shared/canvas-lesson.mjs";

// Limit the peak to the part of the flight above ground.
export function flightMarks(p, solve) {
  const model=solve(p);
  const top=Math.min(model.end,Math.max(0,p.vy/p.g));
  const landing=model.at(model.end);
  return {...model,top,apex:model.at(top),landing,range:Math.abs(landing.x)};
}

// Share a single physical scale across x, y and the two shots.
export function flightPlot(width,height,flights) {
  const left=40,right=width-40,floor=height-50;
  const min=Math.min(0,...flights.map(f=>f.landing.x)),max=Math.max(0,...flights.map(f=>f.landing.x));
  const high=Math.max(...flights.map(f=>f.apex.y));
  const scale=Math.min(max>min?(right-left)/(max-min):Infinity,high?(floor-56)/high:Infinity);
  const pixels=Number.isFinite(scale)?scale:1;
  const zero=(left+right-(min+max)*pixels)/2;
  return {left,right,floor,zero,pixels,point:(x,y)=>[zero+x*pixels,floor-y*pixels]};
}

// A vertical flight visits the same pixel twice. Keep the active branch until
// the apex is reached, or until the pointer goes below the release height.
export function flightPick(samples,t,x,y,top,end,spatial){
  const [,x0,y0]=samples[0], [,x1]=samples.at(-1);
  const vertical=spatial && top>0 && Math.abs(x1-x0)<2;
  const rising=vertical && t<top && y<=y0+4;
  let distance=Infinity,best=0;
  for(const [u,sx,sy] of samples){
    if(vertical && (rising?u>top:u<top))continue;
    const d=(x-sx)**2+(y-sy)**2;
    if(d<distance-1e-8 || Math.abs(d-distance)<1e-8 && Math.abs(u-t)<Math.abs(best-t)){
      distance=d;best=u;
    }
  }
  let snap=49;
  for(const [u,sx,sy] of samples){
    if(u!==0 && u!==top && u!==end)continue;
    if(vertical && (rising?u>top:u<top))continue;
    const d=(x-sx)**2+(y-sy)**2;
    if(d<snap){best=u;snap=d;}
  }
  return best;
}

function mountProjectile({current,original,fields,metrics},solve){
  const el=id=>document.getElementById(id);
  const svg=el("chart"),view=el("view"),metric=el("metric"),time=el("time");
  const form=el("parameters"),angle=el("angle"),compare=el("compare");
  const base=flightMarks(original,solve),keys=Object.keys(fields);
  const text=(id,value)=>{if(el(id).textContent!==value)el(id).textContent=value;};
  const round=n=>String(Math.abs(n)<1e-10?0:Math.abs(n)<.01||Math.abs(n)>9999?Number(n.toPrecision(4)):Number(n.toFixed(2)));
  const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
  const valid=(k,n)=>Number.isFinite(n)&&n>=fields[k].min&&n<=fields[k].max;
  const teal="#00786e",gold="#b45f1f",blue="#346b9d",ink="#243e43",muted="#556c72";
  let p={...current},model,t=0,point,cursor,arrow,trace,times,changed,validForm=true;
  let covered,components,halo;
  let savedSpeed=Math.hypot(p.vx,p.vy);
  const clock=createScenePlayback(value=>{t=value;draw();},()=>{text("play","重播");report();});
  if(parent!==window)el("heading").hidden=true;
  function node(tag,attrs,content){
    const child=document.createElementNS("http://www.w3.org/2000/svg",tag);
    for(const [name,value] of Object.entries(attrs))child.setAttribute(name,value);
    if(content!=null)child.textContent=content;
    svg.append(child);return child;
  }
  function line(x,y,u,v,stroke,width=1,dash=""){
    node("line",{x1:x,y1:y,x2:u,y2:v,stroke,"stroke-width":width,"stroke-dasharray":dash});
  }
  function label(x,y,caption,fill=muted,anchor="middle",size=11){
    return node("text",{x,y,fill,"font-size":size,"text-anchor":anchor,"paint-order":"stroke",stroke:"white","stroke-width":3},caption);
  }
  function formatted(x,y){return "("+round(x)+", "+round(y)+")";}
  function projected(f,u){
    const m=f.at(u);
    return view.value==="position"?point(m.x,m.y):point(u,m[metric.value]);
  }
  function trajectory(f,color,dashed=false){
    const path=Array.from({length:121},(_,i)=>i*f.end/120).concat(f.top).sort((a,b)=>a-b);
    node("polyline",{points:path.map(u=>projected(f,u).join(",")).join(" "),stroke:color,fill:"none",
      "stroke-width":dashed?1.8:2.5,"stroke-dasharray":dashed?"5 5":"","stroke-linejoin":"round"});
  }
  function mark(id,x,y,caption,above,color,w){
    const lx=clamp(x,99,w-99),ly=above?y-24:y+36;
    if(above)line(x,y,lx,ly+7,color,1.1);
    else {
      line(x,y,x,ly-17,color,1.1);
      line(x,ly-17,lx,ly-12,color,1.1);
    }
    node("circle",{id,cx:x,cy:y,r:4.5,fill:color,stroke:"#fff","stroke-width":1.5});
    const title=label(lx,ly,caption,color,"middle",12);
    title.setAttribute("font-weight",600);
    const len=title.getComputedTextLength();
    if(len>188)title.setAttribute("font-size",12*188/len);
  }
  function axes(w,h,flights){
    const {left,right,floor,zero,pixels,point:map}=flightPlot(w,h,flights);
    point=map;
    const raw=58/pixels,unit=10**Math.floor(Math.log10(raw));
    const interval=([1,2,5,10].find(n=>n*unit>=raw)??10)*unit,step=interval*pixels;
    if(Number.isFinite(step)&&step>0){
      const endX=map(model.landing.x,0)[0];
      for(let i=Math.ceil((left-zero)/step-1e-8);i<=(right-zero)/step+1e-8;i++){
        const x=zero+i*step;
        if(i!==0)line(x,38,x,floor,"#e8eff0");
        if(Math.abs(x-endX)<17) {
          if(i===0)label(x+(endX>=x?-11:11),floor+16,"0");
        } else {
          line(x,floor,x,floor+4,"#809799");label(x,floor+16,round(i*interval));
        }
      }
      for(let i=1;floor-i*step>43;i++){
        const y=floor-i*step;
        line(left,y,right,y,"#e8eff0");
        const n=label(zero+(zero<w/2?-6:6),y+3,round(i*interval),muted,zero<w/2?"end":"start");
        if(n.getComputedTextLength()>31)n.remove();
      }
    }
    line(left-8,floor,right+12,floor,"#708885",1.3);line(zero,floor,zero,18,"#708885",1.3);
    node("path",{d:"M"+(zero-3)+" 24l3 -6 3 6 M"+(right+6)+" "+(floor-3)+"l6 3 -6 3",fill:"none",stroke:"#849899","stroke-width":1.3});
    label(zero,15,"y / m");label(w-5,floor-12,"x / m",muted,"end");
  }
  function graph(w,h,flights){
    const key=metric.value;
    const vals=flights.flatMap(f=>[f.at(0)[key],f.apex[key],f.landing[key]]);
    const low=Math.min(...vals,0),high=Math.max(...vals,0),max=Math.max(...flights.map(f=>f.end))||1;
    const span=high-low||1;
    point=(u,v)=>[49+u*(w-87)/max,h-37-(v-low)*(h-82)/span];
    for(let i=0;i<=4;i++){
      const yVal=low+span*i/4,xVal=max*i/4,[x,y]=point(xVal,yVal);
      line(x,42,x,h-37,"#e8eff0");line(49,y,w-32,y,"#e8eff0");
      label(43,y+4,round(yVal),muted,"end");label(x,h-20,round(xVal));
    }
    line(49,42,49,h-37,"#839b9e");line(49,point(0,0)[1],w-30,point(0,0)[1],"#839b9e");
    label(14,23,metrics[key].label+" / "+metrics[key].unit,ink,"start",12);label(w-7,h-6,"t / s",muted,"end");
  }
  function plot(){
    const w=Math.max(230,svg.clientWidth),h=Math.max(190,svg.clientHeight);
    const spatial=view.value==="position",overlay=changed&&compare.checked;
    el("motion").hidden=!spatial;
    svg.replaceChildren();svg.setAttribute("viewBox","0 0 "+w+" "+h);
    node("defs",{}).innerHTML='<radialGradient id="ball" cx=".3" cy=".2" r=".8"><stop stop-color="#c2efe0"/><stop offset=".44" stop-color="#229585"/><stop offset="1" stop-color="#005a58"/></radialGradient>';
    const flights=overlay?[base,model]:[model];
    if(spatial)axes(w,h,flights);else graph(w,h,flights);
    if(overlay)trajectory(base,"#8a9baf",true);
    const [ax,ay]=projected(model,model.top),[bx,by]=projected(model,model.end);
    if(spatial&&by-ay>5)line(ax,ay,ax,by,"#b57b4e",1,"4 4");
    trajectory(model,spatial?"#73aea6":teal);
    const [ox,oy]=projected(model,0);
    covered=node("path",{id:"traversed",stroke:teal,fill:"none","stroke-width":3,"stroke-linecap":"round"});
    node("circle",{cx:ox,cy:oy,r:4,fill:teal,stroke:"white","stroke-width":1.5});
    if(spatial){
      for(let i=1;i<8;i++){
        const [cx,cy]=projected(model,i*model.end/8);
        if(Math.hypot(cx-ax,cy-ay)>9 && Math.hypot(cx-bx,cy-by)>9)
          node("circle",{cx,cy,r:2.8,fill:teal,stroke:"#fff","stroke-width":1.1});
      }
      mark("apex",ax,ay,(model.top===0?"起点即最高点":"最高点")+" "+formatted(model.apex.x,model.apex.y),true,gold,w);
      mark("landing",bx,by,"落点 "+formatted(model.landing.x,0),false,blue,w);
    }
    trace=node("path",{fill:"none",stroke:"#408f83","stroke-dasharray":"3 4"});
    components=node("path",{fill:"none",stroke:"#b86a2c","stroke-dasharray":"3 2","stroke-width":1.35});
    arrow=node("path",{id:"velocity",fill:"none",stroke:"#9c4b17","stroke-width":2.2,"stroke-linecap":"round","stroke-linejoin":"round"});
    halo=node("circle",{r:12,fill:"#2b928b",opacity:.16});
    cursor=node("circle",{id:"current",r:7,fill:"url(#ball)",stroke:"white","stroke-width":1.5});
    times=Array.from({length:160},(_,i)=>i*model.end/160).concat(model.top,model.end).map(u=>[u,...projected(model,u)]);
    draw();
  }
  function draw(){
    const m=model.at(t),[x,y]=projected(model,t);
    cursor.setAttribute("cx",x);cursor.setAttribute("cy",y);
    halo.setAttribute("cx",x);halo.setAttribute("cy",y);
    const spatial=view.value==="position",[x0,y0]=point(0,0);
    trace.setAttribute("d","M"+x+" "+y0+"V"+y+"H"+x0);
    if(spatial){
      const [ox,oy]=point(0,p.height),[cx,cy]=point(m.x/2,p.height+p.vy*t/2);
      covered.setAttribute("d","M"+ox+" "+oy+"Q"+cx+" "+cy+" "+x+" "+y);
      text("phase",!model.end?"静止":t===model.end?"落地":t===model.top?"最高点":t<model.top?"上升":"下降");
      text("velocity-read","vₓ "+round(p.vx)+"　vᵧ "+round(m.vy)+" m/s");
    }
    if(spatial&&m.speed>.0001&&t<model.end){
      const length=clamp(38*m.speed/Math.max(model.landing.speed,savedSpeed,.001),14,38),dir=Math.atan2(-m.vy,p.vx);
      const dx=length*Math.cos(dir),dy=length*Math.sin(dir);
      components.setAttribute("d",Math.min(Math.abs(dx),Math.abs(dy))>5?"M"+x+" "+y+"h"+dx+"v"+dy:"");
      arrow.setAttribute("transform","translate("+x+" "+y+") rotate("+dir*180/Math.PI+")");
      arrow.setAttribute("d","M7 0H"+length+"l-6 -3.5m6 3.5l-6 3.5");
    }else {arrow.removeAttribute("d");components.removeAttribute("d");}
    time.value=t;text("clock",round(t)+" s");
    svg.setAttribute("aria-valuenow",String(t));
    svg.setAttribute("aria-valuetext",round(t)+" 秒，高度 "+round(m.y)+" 米");
    for(const key of Object.keys(metrics))text("value-"+key,round(m[key]));
    for(const key of ["begin","peak","land"])el(key).setAttribute("aria-pressed",String(t===Number(el(key).dataset.at)));
  }
  function report(){
    if(parent===window)return;
    const label=t===model.end?"落地":t===0?"起点":t===model.top?"最高点":null;
    parent.postMessage({type:"learning:config",valid:validForm,values:{...p,fontSize:Number(el("size").value)},
      measurements:{...model.at(t),t},trajectory:{events:["起点",...(model.top>0?["最高点"]:[]),"落地"]},
      trackState:{time:t,graph:view.value,metric:metric.value,overlay:compare.checked,
        focus:label?{kind:"event",label,occurrence:0}:null}},"*");
  }
  function pause(){clock.stop();text("play",t===model.end&&t>0?"重播":"播放");}
  function seek(u){t=clamp(u,0,model.end);pause();draw();report();}
  function setup(next,requested=0,updateSpeed=true,send=true){
    clock.stop();p={...next};model=flightMarks(p,solve);t=clamp(requested,0,model.end);
    changed=keys.some(k=>Math.abs(original[k]-p[k])>1e-9);
    validForm=true;
    for(const k of keys){
      const input=form.elements.namedItem(k);
      if(document.activeElement!==input)input.value=Number(p[k].toPrecision(8));
    }
    if(updateSpeed)savedSpeed=Math.hypot(p.vx,p.vy);
    angle.disabled=!savedSpeed||savedSpeed>fields.vx.max+1e-9;
    angle.value=Math.atan2(p.vy,p.vx)*180/Math.PI;
    text("angle-value",round(Number(angle.value))+"°");text("initial-speed",round(savedSpeed)+" m/s");
    time.max=model.end;svg.setAttribute("aria-valuemax",model.end);
    for(const key of ["play","time","step"])el(key).disabled=!model.end;
    for(const [key,u,name] of [["begin",0,"起点"],["peak",model.top,"最高点"],["land",model.end,"落地"]]){
      el(key).dataset.at=u;text(key,name+" "+round(u)+" s");
    }
    el("peak").hidden=model.top===0;el("comparison").hidden=!changed;
    const diff=n=>(n>1e-8?"+":"")+round(n);
    text("difference","较原题　高度 "+diff(model.apex.y-base.apex.y)+" m　射程 "+diff(model.range-base.range)+" m");
    text("status",!model.end?"起点在地面且没有向上初速，飞行时间为零。":angle.disabled?"请通过下方分量调整初速度。":"");
    plot();pause();if(send)report();
  }
  for(const [key,field] of Object.entries(fields)){
    const label=document.createElement("label"),input=document.createElement("input");
    label.textContent=field.label+" / "+field.unit;
    Object.assign(input,{name:key,type:"number",min:field.min,max:field.max,step:"any"});
    label.append(input);form.append(label);
    input.oninput=()=>{
      const next={...p};
      for(const name of keys){
        const entry=form.elements.namedItem(name);
        if(!valid(name,entry.valueAsNumber)){
          pause();validForm=false;
          const field=fields[name];
          text("status",field.label+"应在 "+field.min+" 至 "+field.max+" 之间。画布保留上一次有效值。");
          report();return;
        }
        if(entry===input || !validForm)next[name]=entry.valueAsNumber;
      }
      setup(next);
    };
    input.onblur=()=>{if(!validForm)setup(p,t);};
  }
  form.onsubmit=e=>e.preventDefault();
  for(const [key,field] of Object.entries(metrics)){
    metric.add(new Option(field.label,key));
    const group=document.createElement("div"),dt=document.createElement("dt"),dd=document.createElement("dd");
    dt.textContent=field.label+" / "+field.unit;
    dd.id="value-"+key;group.append(dt,dd);el("readings").append(group);
  }
  metric.value="y";
  for(const key of ["begin","peak","land"])el(key).onclick=()=>seek(Number(el(key).dataset.at));
  el("reset").onclick=()=>{compare.checked=true;setup(original);};
  time.oninput=()=>seek(time.valueAsNumber);
  el("step").onclick=()=>seek(t+model.end/120);
  angle.oninput=()=>{
    const radians=Number(angle.value)*Math.PI/180;
    const component=v=>Math.abs(v)<1e-12?0:clamp(v,-fields.vx.max,fields.vx.max);
    setup({...p,vx:component(savedSpeed*Math.cos(radians)),vy:component(savedSpeed*Math.sin(radians))},0,false);
  };
  compare.onchange=()=>{plot();report();};
  view.onchange=()=>{pause();plot();report();};
  metric.onchange=()=>{view.value="curve";view.onchange();};
  el("size").oninput=e=>{document.documentElement.style.fontSize=e.target.value+"px";report();};
  el("play").onclick=()=>{
    if(clock.active){pause();report();return;}
    if(t>=model.end)t=0;
    const milestones=[0,...(model.top>0?[model.top]:[]),model.end];
    const segments=milestones.slice(1).map((to,i)=>({
      from:milestones[i],to,duration:Math.max(600,4000*(to-milestones[i])/model.end),
      hold:to===model.top?650:0
    }));
    text("play","暂停");draw();
    clock.start(t,segments,()=>Number(el("rail-speed").value));
  };
  function locate(event){
    const rect=svg.getBoundingClientRect();
    const x=(event.clientX-rect.left)*svg.viewBox.baseVal.width/rect.width;
    const y=(event.clientY-rect.top)*svg.viewBox.baseVal.height/rect.height;
    seek(flightPick(times,t,x,y,model.top,model.end,view.value==="position"));
  }
  svg.onpointerdown=e=>{if(e.button===0){svg.setPointerCapture(e.pointerId);locate(e);}};
  svg.onpointermove=e=>{if(svg.hasPointerCapture(e.pointerId))locate(e);};
  svg.onkeydown=e=>{
    const next={ArrowLeft:t-model.end/50,ArrowRight:t+model.end/50,Home:0,End:model.end};
    if(Object.hasOwn(next,e.key)){e.preventDefault();seek(next[e.key]);}
  };
  document.addEventListener("visibilitychange",()=>{if(document.hidden){pause();report();}});
  addEventListener("message",event=>{
    if(event.source!==parent)return;
    const d=event.data;
    if(d?.type==="learning:pause-demo"){pause();report();}
    if(d?.type==="learning:init"){
      const next={...current};
      for(const k of keys)if(valid(k,d.values?.[k]))next[k]=d.values[k];
      if(["position","curve"].includes(d.view?.graph))view.value=d.view.graph;
      if(Object.hasOwn(metrics,d.view?.metric))metric.value=d.view.metric;
      compare.checked=d.view?.overlay!==false;
      const size=d.values?.fontSize;
      if(Number.isInteger(size)&&size>=12&&size<=22){
        el("size").value=size;document.documentElement.style.fontSize=size+"px";
      }
      setup(next,Number.isFinite(d.view?.time)?d.view.time:0);
    }
    if(d?.type==="learning:cue"&&Array.isArray(d.actions)){
      const events=[{t:0,label:"起点"},{t:model.top,label:"最高点"},...model.events];
      const target=eventCueTime(events,d.actions[0]);
      if(target!==null)seek(target);
      parent.postMessage({type:"learning:cue-result",ticket:d.ticket,applied:!d.actions.length||target!==null},"*");
    }
  });
  // Do not overwrite a saved angle or time before the parent sends learning:init.
  setup(p,0,true,false);
  new ResizeObserver(plot).observe(svg);
}

const style = `
:root{color-scheme:light;font:15px/1.5 system-ui,"PingFang SC",sans-serif;color:#183638;background:white;--teal:#00786e;--muted:#51686b;--line:#dfe9e8;--soft:#f4f8f8}
*{box-sizing:border-box}body{margin:0}section{max-width:920px;margin:auto;padding:8px 14px 14px}
h1{font-size:1.1rem;margin:6px 0 12px}p{margin:0}small,summary,footer{color:var(--muted);font-size:.8rem}
button,input,select{font:inherit;color:inherit;accent-color:var(--teal);min-width:0}
button,select,input[type=number]{border:1px solid var(--line);padding:5px 9px;border-radius:8px;background:white}
button,select,summary,input[type=range]{cursor:pointer}
button:hover,button[aria-pressed=true]{background:#e3f3ef;color:var(--teal);border-color:#bcdcd5}
button:disabled{opacity:.45}button:focus-visible,input:focus-visible,summary:focus-visible,svg:focus-visible{outline:2px solid var(--teal);outline-offset:1px}
#chart{display:block;width:100%;height:clamp(208px,37vh,405px);touch-action:none;user-select:none;cursor:grab;font-variant-numeric:tabular-nums}#chart:active{cursor:grabbing}
#chart{background:linear-gradient(#fff,#f8fbfa);border-radius:10px;box-shadow:inset 0 0 0 1px var(--line);margin-bottom:8px;-webkit-user-select:none}
#motion{display:flex;align-items:center;gap:8px;flex-wrap:wrap;font-size:.8rem;margin:1px 0 8px;line-height:1.8;color:var(--muted)}
#phase{border-radius:6px;padding:1px 9px;color:var(--teal);background:#e5f3ef}
#velocity-read{color:#934817;font-weight:600;font-variant-numeric:tabular-nums}
#motion small{margin-left:auto}
nav,.row,#events,#comparison{display:flex;align-items:center;gap:6px;flex-wrap:wrap;font-size:.8rem}
#events{margin-bottom:8px}#events button{flex:1 0 auto;padding-inline:5px}
#readings{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));margin:10px 0;padding:8px 0;border-block:1px solid var(--line)}
#readings div{padding:0 9px}#readings div+div{border-left:1px solid var(--line)}
dt{color:var(--muted);font-size:.74rem}dd{margin:0;font-weight:650;color:var(--teal);font-variant-numeric:tabular-nums;overflow-wrap:anywhere}
#play{background:var(--teal);border-color:var(--teal);color:#fff}#reset{margin-left:auto}
.row{margin:8px 0;gap:8px}.row input{flex:1;width:50px}.row output{min-width:6ch;text-align:right;font-variant-numeric:tabular-nums}
.angle{padding:7px 10px;background:var(--soft);border-radius:9px}
#comparison{justify-content:space-between;font-size:.76rem;padding:3px 4px;color:var(--muted)}
#comparison label{display:flex;align-items:center;gap:4px}
details{padding-top:6px;font-size:.8rem}form{display:grid;gap:8px;grid-template-columns:repeat(auto-fit,minmax(110px,1fr));margin:8px 0}form label{display:grid;gap:3px}form input{width:100%}
footer{margin-top:8px}#status{color:#a65724}[hidden]{display:none!important}
@media(max-width:420px){section{padding:4px 9px 12px}#readings div{padding:0 5px}#reset{margin-left:0}#play{padding-inline:12px}.angle small{flex-basis:100%}}
@media(max-width:330px){#readings{grid-template-columns:repeat(2,minmax(0,1fr));row-gap:6px}#readings div:nth-child(3){border:0}}
`;

export function renderProjectile(scene) {
  const {fields,metrics,solve,title,assumption}=models.projectile;
  const defaults={g:fields.g.defaultValue};
  const current={...defaults,...scene.parameters};
  const original={...defaults,...(scene.original?.parameters??scene.parameters)};
  const data=JSON.stringify({current,original,fields,metrics}).replaceAll("<","\\u003c");
  return `<!doctype html><html lang="zh-CN" data-paper-canvas data-projectile="2"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><style>${style}</style>
<section>
<header id="heading"><h1>${title}</h1></header>
<div id="motion"><strong id="phase"></strong><span id="velocity-read"></span><small>圆点为等时位置</small></div>
<svg id="chart" role="slider" tabindex="0" aria-label="沿抛体轨迹拖动回看运动" aria-valuemin="0"></svg>
<div id="events"><button id="begin"></button><button id="peak"></button><button id="land"></button></div>
<dl id="readings" aria-label="即时实验读数"></dl>
<nav><button id="play">播放</button><button id="step">单步</button>
<select id="rail-speed" aria-label="演示速度"><option value="0.25">0.25×</option><option value="0.5">0.5×</option><option value="1" selected>1×</option><option value="2">2×</option></select>
<select id="view" aria-label="视图"><option value="position">飞行轨迹</option><option value="curve">读数曲线</option></select>
<select id="metric" aria-label="曲线读数"></select><button id="reset">恢复题设参数</button></nav>
<label class="row">实验时间<input id="time" type="range" min="0" step="any" value="0"><output id="clock"></output></label>
<label class="row angle">方向角<input aria-label="初速度方向角" id="angle" type="range" min="-180" max="180" step="0.1"><output id="angle-value"></output><small>初速保持 <span id="initial-speed"></span></small></label>
<div id="comparison" hidden><label><input type="checkbox" id="compare" checked>虚线对照原题</label><span id="difference"></span></div>
<details><summary>更改题设参数</summary><form id="parameters"></form><label class="row">画布字号<input id="size" type="range" min="12" max="22" value="15"></label></details>
<footer><p id="status" role="status"></p>拖动轨迹回看运动。方向角从水平向右逆时针量起。${assumption}</footer>
</section>
<script>${flightMarks}\n${flightPlot}\n${flightPick}\n${eventCueTime}\n${createScenePlayback}\n(${mountProjectile})(${data},({${solve}}).solve);</script></html>`;
}
