import { readingScript } from "./format.mjs";
import { eventCueTime } from "../shared/canvas-lesson.mjs";
import { createScenePlayback } from "../shared/scene-playback.mjs";
import { solveCoupledSpring } from "./coupled-spring.mjs";
import { springWire } from "./studio/diagrams.mjs";

function mountCoupled(scene) {
  if (parent !== window) document.querySelector("h1").hidden = true;
  const by = id => document.getElementById(id);
  const start = -.5;
  const defaults = { massRatio: 1 / 11, stiffness: 3 };
  const values = { ...defaults, ...scene.parameters };
  const time = by("time");
  const stage = by("bench");
  const plot = by("graph");
  const playButton = by("play");
  let solution, t, mapX, scaleX, graphX, drag, maxGap, maxSpeed;
  const precision = readingText;
  const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
  const initial = { ...defaults, ...(scene.original?.parameters ?? scene.parameters) };
  const readings = Object.fromEntries(["va", "vs", "vb", "elastic", "gap"].map(key => [key, by(key)]));

  // Draw turns along the spring's own axis. Only this small moving group
  // changes while the table, rails and chart scales remain in the DOM.
  function coil(a,b,tint) {
    const dx=b[0]-a[0],dy=b[1]-a[1],length=Math.hypot(dx,dy);
    const wire=springWire(8,0,length-14,5.7);
    const turn="translate("+a.join(" ")+") rotate("+Math.atan2(dy,dx)*180/Math.PI+")";
    return '<g transform="'+turn+'" fill="none" stroke-linecap="round">'+
      '<path d="'+wire+'" stroke="#364d5a" stroke-width="3"/>'+
      '<path d="'+wire+'" stroke="'+tint+'" stroke-width="1.1" transform="translate(0 -.45)"/></g>';
  }
  function ball(name,[x,y],shade,label,radius) {
    const side=name==="a"?1:-1;
    return '<g data-particle="'+name+'"><ellipse cx="'+(x+4)+'" cy="'+(y+radius*.85)+'" rx="'+radius+'" ry="'+radius*.45+'" fill="#162d35" opacity=".28"/>'+
      '<circle cx="'+x+'" cy="'+y+'" r="'+radius+'" fill="url(#'+shade+')" stroke="#173c4850" stroke-width="1"/>'+
      '<text x="'+(x+side*(radius+6))+'" y="'+(y+6)+'" text-anchor="'+(side===1?"start":"end")+'">'+label+'</text>'+
      (name==="b"?'<circle cx="'+x+'" cy="'+y+'" r="18" fill="transparent"/>':"")+'</g>';
  }
  function velocity([x,y],offset,speed,color) {
    if(Math.abs(speed)<1e-9)return "";
    const sign=Math.sign(speed),end=x+sign*Math.max(12,40*Math.abs(speed)/maxSpeed);
    return '<g fill="none" stroke="'+color+'" stroke-width="2.4" stroke-linecap="round" pointer-events="none">'+
      '<path d="M'+x+' '+y+'v'+offset+'" stroke-dasharray="2 4" stroke-width="1.2" opacity=".8"/>'+
      '<path d="M'+x+' '+(y+offset)+'H'+end+'m'+(-sign*7)+' -4l'+(sign*7)+' 4 '+(-sign*7)+' 4"/></g>';
  }
  function diagram(data) {
    const along=(value,y)=>[mapX(value)+y*22,150+y*54];
    const a=along(data.a,0), upper=along(data.side,-1),lower=along(data.side,1),b=along(data.b,0);
    // The point-mass collision is represented by touching sphere surfaces.
    b[0]-=22;
    const contact=Math.abs(data.gap)<1e-8;
    const tint=data.elastic>solution.observables.maximumEach/2?"#ffd49a":"#c0e4ee";
    by("length").textContent="每根弹簧长  "+precision(data.length)+" L₀";
    by("parts").innerHTML=coil(a,upper,tint)+coil(a,lower,tint)+
      (contact?'<circle cx="'+(a[0]-11)+'" cy="'+a[1]+'" r="29" fill="url(#contact)"/>':"")+
      velocity(a,-21,data.va,"#087760")+velocity(b,21,data.vb,"#a85519")+
      velocity(upper,-18,data.vs,"#22648a")+velocity(lower,18,data.vs,"#22648a")+
      ball("a1",upper,"steel","A₁",9)+ball("a2",lower,"steel","A₂",9)+
      ball("b",b,"gold","B",12)+ball("a",a,"mint","A",10);
  }
  function phase() {
    if (t<0) return "B 接近 A";
    if (Math.abs(t)<1e-8) return "第一次弹性正碰";
    if (t>=solution.end-1e-8) return solution.relation;
    const turning=solution.events.find(event=>event.label.includes("势能"));
    if (turning && Math.abs(t-turning.t)<1e-7) return "两侧球与 A 瞬时同速 · 势能最大";
    return !turning || t<turning.t ? "两根弹簧拉伸" : "弹簧缩短，返还动能";
  }
  function paint() {
    const data=solution.at(t);
    time.value=t;
    time.setAttribute("aria-valuetext",precision(t)+" L₀/v₀，"+phase());
    by("clock").textContent=precision(t)+" L₀/v₀";
    by("phase").textContent=phase();
    for (const [key,node] of Object.entries(readings)) node.textContent=precision(data[key]);
    for (const button of by("events").children) {
      button.setAttribute("aria-pressed",String(Math.abs(Number(button.dataset.time)-t)<1e-8));
    }
    diagram(data);
    const cursor=graphX(t);
    by("graph-cursor").setAttribute("d","M"+cursor+" 16V94");
    by("energy-dot").setAttribute("cx",cursor);
    by("energy-dot").setAttribute("cy",47-30*data.elastic/Math.max(.001,solution.observables.maximumEach));
    by("gap-dot").setAttribute("cx",cursor);
    by("gap-dot").setAttribute("cy",94-30*data.gap/maxGap);
  }

  function report() {
    if (parent===window) return;
    parent.postMessage({type:"learning:config",values:{...values},measurements:{...solution.at(t),t},
      // View snapshots require nonnegative time. The measurement remains
      // signed relative to the instant of the first collision.
      trackState:{time:Math.abs(t),window:t<0?"approach":"outgoing",speed:by("speed").value}},"*");
  }
  let lastPost=0;
  const playback=createScenePlayback(value=>{
    t=value;paint();
    if(performance.now()-lastPost>=240){lastPost=performance.now();report();}
  },()=>{
    playButton.textContent="重播";
    report();
  });
  function pause() {
    playback.stop();
    playButton.textContent="播放";
  }
  function seek(value) {
    pause();
    t=clamp(value,start,solution.end);
    paint();
  }
  function rebuild() {
    pause();
    solution=solveCoupledSpring(values);
    t=start;
    time.max=solution.end;
    const total=solution.end-start;
    const samples=Array.from({length:241},(_,i)=>{
      const moment=start+total*i/240;
      return {t:moment,...solution.at(moment)};
    }).concat(solution.events.map(({t})=>({t,...solution.at(t)}))).sort((a,b)=>a.t-b.t);
    const low=Math.min(start,...samples.map(r=>r.b))-.18;
    const high=Math.max(.5,...samples.map(r=>Math.max(r.a,r.side,r.b)))+.18;
    scaleX=510/(high-low);
    mapX=x=>80+(x-low)*scaleX;
    graphX=value=>117+523*(value-start)/total;
    maxGap=Math.max(.001,...samples.map(s=>s.gap));
    maxSpeed=Math.max(1,...samples.flatMap(s=>[Math.abs(s.va),Math.abs(s.vs),Math.abs(s.vb)]));
    const maxEnergy=Math.max(.001,solution.observables.maximumEach);
    const line=(key,size,baseline,color)=>'<polyline fill="none" stroke="'+color+'" stroke-width="2" points="'+
      samples.map(s=>graphX(s.t).toFixed(2)+","+(baseline-30*s[key]/size).toFixed(2)).join(" ")+'"/>';
    by("curve").innerHTML='<path d="M117 47H640 M117 94H640" fill="none" stroke="#c5d9d0"/>'+
      solution.events.slice(0,-1).map(({t})=>'<path d="M'+graphX(t)+' 13V96" stroke="#94aca5" stroke-dasharray="3 5"/>').join("")+
      '<text x="19" y="35">每根势能</text><text x="19" y="83">A、B 间距</text>'+
      line("elastic",maxEnergy,47,"#a7561b")+line("gap",maxGap,94,"#137764");
    by("prediction").textContent=solution.relation;
    document.querySelectorAll("[data-ratio]").forEach(button=>button.setAttribute(
      "aria-pressed", String(Math.abs(Number(button.dataset.ratio)-values.massRatio)<1e-9),
    ));
    by("ratio").value=values.massRatio;
    by("stiffness").value=values.stiffness;
    by("events").replaceChildren(...solution.events.map(cue=>{
      const button=document.createElement("button");
      button.textContent=cue.label;
      button.dataset.time=cue.t;
      button.onclick=()=>{seek(cue.t);report();};
      return button;
    }));
    paint();
  }

  time.oninput=()=>{seek(time.valueAsNumber);report();};
  time.onkeydown=event=>{
    const step=(solution.end-start)*(event.shiftKey ? .05 : .01);
    const target={ArrowLeft:t-step,ArrowDown:t-step,ArrowRight:t+step,ArrowUp:t+step,Home:start,End:solution.end}[event.key];
    if(!Number.isFinite(target))return;
    event.preventDefault();
    seek(target);report();
  };
  playButton.onclick=()=>{
    if(playback.active) {pause();report();return;}
    if(t>=solution.end-1e-8)t=start;
    let from=start;
    const cues=solution.events.map((event,index)=>{
      const to=event.t;
      const segment={from,to,duration:index===0?1050:Math.max(1450,(to-from)*5700/solution.end),
        hold:index===0?900:to<solution.end?1000:0};
      from=to;
      return segment;
    });
    playButton.textContent="暂停";
    playback.start(t,cues,()=>Number(by("speed").value));
  };
  for(const input of [by("ratio"),by("stiffness")]) input.onchange=()=>{
    const key=input.id==="ratio"?"massRatio":"stiffness";
    if(!Number.isFinite(input.valueAsNumber) || !input.checkValidity()) {
      input.value=values[key];
      return;
    }
    values[key]=input.valueAsNumber;
    rebuild();report();
  };
  by("reset").onclick=()=>{Object.assign(values,initial);rebuild();report();};
  document.querySelectorAll("[data-ratio]").forEach(button=>button.onclick=()=>{
    values.massRatio=Number(button.dataset.ratio);
    rebuild();report();
  });
  const svgX=(svg,event)=>new DOMPoint(event.clientX,event.clientY).matrixTransform(svg.getScreenCTM().inverse()).x;
  for(const svg of [stage,plot]) {
    svg.onpointerdown=event=>{
      if(event.button!==0 || drag) return;
      const direct=svg===stage;
      const rate=solution.observables.initialB;
      if(direct && (!event.target.closest('[data-particle="b"]') || (t>0&&Math.abs(rate)<1e-9))) return;
      const x=svgX(svg,event);
      drag={svg,id:event.pointerId,x,t};
      svg.setPointerCapture(event.pointerId);
      if(direct) pause();
      else seek(start+(x-117)*(solution.end-start)/523);
    };
    svg.onpointermove=event=>{
      if(drag?.id!==event.pointerId) return;
      const x=svgX(svg,event);
      if(svg===stage) {
        const origin=solution.at(drag.t).b;
        const b=origin+(x-drag.x)/scaleX;
        const velocity=solution.observables.initialB;
        if(velocity>0)seek(b<0?b:b/velocity);
        else if(drag.t<0||Math.abs(velocity)<1e-9)seek(Math.min(0,b));
        else seek(Math.max(0,b/velocity));
      } else seek(start+(x-117)*(solution.end-start)/523);
    };
    svg.onlostpointercapture=event=>{
      if(drag?.id!==event.pointerId) return;
      drag=undefined;
      report();
    };
  }
  by("speed").onchange=report;
  document.addEventListener?.("visibilitychange",()=>{if(document.hidden&&playback.active){pause();report();}});
  addEventListener("message",({source,data})=>{
    if(source!==parent) return;
    if(data?.type==="learning:pause-demo"){pause();report();return;}
    if(data?.type==="learning:cue" && Array.isArray(data.actions)) {
      const actions=data.actions;
      const time=eventCueTime(solution?.events,actions[0]);
      if(time!==null) { seek(time);report(); }
      parent.postMessage({type:"learning:cue-result",ticket:data.ticket,applied:!actions.length || time!==null},"*");
      return;
    }
    if(source!==parent || data?.type!=="learning:init") return;
    const next=data.values;
    let changed=false;
    for(const [key,input] of [["massRatio",by("ratio")],["stiffness",by("stiffness")]]) {
      const v=next?.[key];
      if(Number.isFinite(v) && v>=Number(input.min) && v<=Number(input.max) && v!==values[key]) {
        values[key]=v;changed=true;
      }
    }
    if(changed) rebuild();
    if(Number.isFinite(data.view?.time)){
      if([...by("speed").options].some(o=>o.value===data.view.speed))by("speed").value=data.view.speed;
      seek(data.view.window==="approach"?-data.view.time:data.view.time);
    }
  });
  rebuild();
}

export function renderCoupledSpring(scene) {
  const state=JSON.stringify(scene).replaceAll("<","\\u003c");
  return `<!doctype html><html lang="zh-CN" data-paper-canvas><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>双弹簧耦合与临界再碰</title><style>
:root{font:14px/1.4 "PingFang SC","Microsoft YaHei",sans-serif;color:#1d453b;background:#ffffff}*{box-sizing:border-box}body{margin:0}main{margin:auto;max-width:930px;padding:12px}h1{font-size:1rem;margin:2px 0 9px}figure{margin:0;border:1px solid #dce5e1;border-radius:13px;overflow:hidden;background:#ffffff;color:#24332e;box-shadow:0 8px 24px #1d362207}figcaption{padding:9px 13px;color:#3d5650;background:#f7f9f8;font-weight:600}svg{display:block;width:100%;height:auto;touch-action:none}svg text{font:600 14px "PingFang SC",sans-serif;fill:#3d5650;paint-order:stroke;stroke:#ffffff;stroke-width:2}#bench{aspect-ratio:680/264;background:#fff}#bench [data-particle=b]{cursor:ew-resize}#graph{aspect-ratio:680/104;background:#f7f9f8;border-top:1px solid #dce5e1;cursor:ew-resize}#graph text{font-size:12px}.reads{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));padding:5px;border-block:1px solid #d3e0d4;margin:10px 0 6px}.reads div{padding:4px 7px;min-width:0}.reads div+div{border-left:1px solid #d3e0d4}.reads dt,small{font-size:.75rem;color:#5b786a}.reads dd{margin:0;font-variant-numeric:tabular-nums;font:600 clamp(16px,3vw,22px)/1.3 Georgia,serif}.reads small{white-space:nowrap}.bar,.events,.settings,.cases{display:flex;align-items:center;gap:7px;flex-wrap:wrap;margin:7px 0}.bar input{flex:1;min-width:35px;accent-color:#45886e}.bar output{inline-size:10ch;text-align:right;font-variant-numeric:tabular-nums}.settings label{display:flex;gap:5px;align-items:center;font-size:.8rem}.settings input{width:76px}button,select,input[type=number]{font:inherit;color:#315c4d;border:1px solid #bdcdc1;border-radius:6px;padding:4px 7px;background:#fff}button{cursor:pointer}button:focus-visible,select:focus-visible,input:focus-visible{outline:2px solid #b07c43;outline-offset:2px}#play,.events button[aria-pressed=true]{background:#265f4b;color:white;border-color:#306854}.events button,.cases button{font-size:.78rem}.cases{border-top:1px solid #d3e0d4;padding-top:8px}.cases strong{font-size:.83rem;margin-left:4px}footer{font-size:.77rem;color:#586f63;margin-top:8px}@media(max-width:450px){main{padding:7px}.reads div{padding:3px}.reads dt,small{font-size:.67rem}figcaption{font-size:.9rem}.bar,.settings{gap:4px}}
#bench text{font-size:17px;stroke-width:3}
#bench [data-particle] text{font-size:19px;stroke-width:3.5}
#bench [data-particle=b]:hover circle:first-of-type{stroke:#ba6d25;stroke-width:2.5}
#bench,#graph{user-select:none;-webkit-user-select:none}
#graph text{font-size:15px}
.cases [aria-pressed=true]{background:#e3f2eb;color:#19593e;border-color:#72a18d}
button:hover{border-color:#588570}
.reads dd{font-family:system-ui,sans-serif;font-size:clamp(14px,2.7vw,21px);font-variant-numeric:tabular-nums}
.reads small{font-size:.72em}
@media(max-width:540px){.reads dd small{display:block}.reads div{padding:2px 3px}.reads dt{font-size:.7rem}#graph text,#bench text{font-size:19px}#bench [data-particle] text{font-size:21px}}
</style><main><h1>双弹簧耦合与临界再碰</h1><figure><figcaption id="phase"></figcaption>
<svg id="bench" viewBox="0 0 680 264" aria-label="双轨、双弹簧及小球；拖动运动中的 B 回看">
<defs>
<radialGradient id="steel" cx=".3" cy=".25" r=".75"><stop stop-color="#ebf7fa"/><stop offset=".52" stop-color="#78a7b5"/><stop offset="1" stop-color="#354e63"/></radialGradient>
<radialGradient id="gold" cx=".31" cy=".24" r=".75"><stop stop-color="#fff1c2"/><stop offset=".55" stop-color="#cc9453"/><stop offset="1" stop-color="#785137"/></radialGradient>
<radialGradient id="mint" cx=".28" cy=".22" r=".78"><stop stop-color="#f0fff3"/><stop offset=".5" stop-color="#9cd1b5"/><stop offset="1" stop-color="#476d62"/></radialGradient>
<radialGradient id="contact"><stop stop-color="#ffe1a48a"/><stop offset="1" stop-color="#ffdd9b00"/></radialGradient>
<linearGradient id="deck" x2="1" y2="1"><stop stop-color="#e3ece9"/><stop offset="1" stop-color="#c4d2cc"/></linearGradient>
<linearGradient id="rail" x2="0" y2="1"><stop stop-color="#e2ebe8"/><stop offset=".55" stop-color="#aac4ce"/><stop offset="1" stop-color="#5b7886"/></linearGradient>
<pattern id="grid" width="28" height="28" patternUnits="userSpaceOnUse"><path d="M28 0H0V28" fill="none" stroke="#9dc2be25"/></pattern></defs>
<rect width="680" height="264" fill="url(#grid)"/>
<text id="length" x="23" y="35"></text><text x="511" y="35">速度正向</text><path d="M600 29h48m-9 -5 9 5-9 5" fill="none" stroke="#476662" stroke-width="2.1"/>
<path d="M18 59H604L667 234H81Z" fill="url(#deck)" stroke="#9bb4ad"/>
<path d="M81 234H667V244H81Z" fill="#637f81"/><path d="M18 59L81 234V244L18 69Z" fill="#405a63"/>
<path d="M81 236H667" stroke="#b3cccc"/><path d="M54 150H634" stroke="#6e948f" stroke-dasharray="6 7" stroke-width="1.2"/>
<g fill="url(#rail)" stroke="#617f86">
  <rect x="32" y="91" width="579" height="11" rx="2"/>
  <rect x="72" y="199" width="579" height="11" rx="2"/>
</g>
<g fill="#475e65" stroke="#ebf3f1">
  <circle cx="43" cy="96" r="2.8"/><circle cx="599" cy="96" r="2.8"/>
  <circle cx="83" cy="204" r="2.8"/><circle cx="639" cy="204" r="2.8"/>
</g>
<g id="parts"/></svg>
<svg id="graph" viewBox="0 0 680 104" aria-label="可拖动的势能与球间距曲线"><g id="curve"/><path id="graph-cursor" stroke="#9f6c37" stroke-width="1.4"/><circle id="energy-dot" r="4" fill="#a66633"/><circle id="gap-dot" r="4" fill="#137764"/></svg></figure>
<dl class="reads"><div><dt>A 速度</dt><dd><span id="va"></span> <small>v₀</small></dd></div><div><dt>侧球速度</dt><dd><span id="vs"></span> <small>v₀</small></dd></div><div><dt>B 速度</dt><dd><span id="vb"></span> <small>v₀</small></dd></div><div><dt>每根势能</dt><dd><span id="elastic"></span> <small>mv₀²</small></dd></div><div><dt>球间距</dt><dd><span id="gap"></span> <small>L₀</small></dd></div></dl>
<div class="bar"><button id="play">播放</button><input id="time" type="range" min="-.5" step="any" aria-label="实验时间"><output id="clock"></output><select id="speed" aria-label="演示速度"><option value=".5">0.5×</option><option value="1" selected>1×</option><option value="1.5">1.5×</option></select></div>
<div class="events" id="events"></div>
<div class="cases"><button data-ratio=".05">更轻的 A</button><button data-ratio="${1/11}">临界质量比 1/11</button><button data-ratio=".24">更重的 A</button><strong id="prediction"></strong></div>
<div class="settings"><label>质量比 m/M <input id="ratio" type="number" min=".02" max="5" step="any"></label><label>无量纲劲度 κ <input id="stiffness" type="number" min=".25" max="20" step="any"></label><button id="reset">恢复原题演示</button></div>
<footer>2026 江苏高考物理第 16 题。球径为展示比例，κ 用于演示。可拖 B 或下方曲线回看，画布播放到二次接触或首次复原。</footer>
</main><script>${readingScript}${eventCueTime}\n${springWire}\n${solveCoupledSpring}\n${createScenePlayback}\n(${mountCoupled})(${state});</script></html>`;
}
