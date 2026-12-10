import { solveBandedTrack } from "./banded-track.mjs";
import { eventCueTime } from "../shared/canvas-lesson.mjs";
import { createScenePlayback } from "../shared/scene-playback.mjs";
import { captureRig, solveTrack, trackReadings } from "./track-rig.mjs";
import { solveSpringRamp } from "./spring-ramp.mjs";

function mountTrack(spec, initial, initialTime, captureFields, springRamp) {
  const by = id => document.getElementById(id);
  const layout = by("track"), graph = by("trace");
  const time = by("timeline"), play = by("play");
  const palette = ["#137764","#a7561b","#2e659e","#984960","#786629","#674d9c"];
  const controls = spec.controls ?? {};
  const values = { ...initial };
  const units = springRamp && initial.symbolic
    ? {time:"t₀",position:"v₀t₀",velocity:"v₀",energy:"mv₀²"}
    : spec.scale==="slope"
      ? {time:"v₀/(g sinθ)",position:"v₀²/(g sinθ)",velocity:"v₀",energy:"mv₀²"}
      : {time:"s",position:"m",velocity:"m/s",energy:"J"};
  const inputs = new Map();
  let result, t, lo, hi, drag, focus = null;
  let allReadings = false, lastPositionPost = 0;
  let traceRange;
  let metrics = new Map();
  const format = n => Number.isFinite(n) ? Number(n.toFixed(4)).toString() : "—";
  by("title").textContent = spec.title;
  if (parent !== window) by("title").hidden = true;
  if (spec.scale==="slope") {
    by("graph-view").value="velocity";
    by("track-notes").textContent="归一化演示。时间单位为 v₀/(g sinθ)，沿轨距离单位为 v₀²/(g sinθ)。";
  }
  if (spec.banded) {
    by("graph-view").value="velocity";
    by("track-notes").textContent="从正碰起计时。粗糙带内匀减速，光滑段匀速。可拖动物体或曲线回看。";
  }
  if (springRamp) {
    by("graph-view").value="velocity";
    by("graph-window").hidden=false;
    by("graph-window").value="first";
    by("track-notes").textContent=spec.note;
  }

  function context(canvas) {
    const w=canvas.clientWidth,h=canvas.clientHeight,dpr=Math.min(2,devicePixelRatio||1);
    if (!w||!h) return null;
    const width=Math.round(w*dpr),height=Math.round(h*dpr);
    if (canvas.width!==width || canvas.height!==height) { canvas.width=width; canvas.height=height; }
    const ctx=canvas.getContext("2d");
    ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,w,h);
    return {ctx,w,h};
  }
  function stroke(ctx,points,ink,width=1) {
    if (!points.length) return;
    ctx.beginPath();ctx.moveTo(...points[0]);
    for (let i=1;i<points.length;i++) ctx.lineTo(...points[i]);
    ctx.strokeStyle=ink;ctx.lineWidth=width;ctx.lineCap="round";ctx.lineJoin="round";ctx.stroke();
  }
  function trackX(x,w) { return 26+(w-52)*(x-lo)/(hi-lo); }
  function rampProjection(w,h) {
    const {foot,cos,sin}=result.ramp;
    const flat=s=>s<=foot?s:foot+(s-foot)*cos;
    const width=flat(hi)-flat(lo), height=Math.max(0,hi-foot)*sin;
    const scale=Math.min((w-58)/width,h*.46/Math.max(height,.001));
    const left=(w-width*scale)/2, floor=h*.67;
    return {
      X:s=>left+(flat(s)-flat(lo))*scale,
      Y:s=>floor-Math.max(0,s-foot)*sin*scale,
      railAt:x=>{
        const projected=(x-left)/scale+flat(lo);
        return projected<=foot?projected:foot+(projected-foot)/cos;
      },
    };
  }
  function bodyFocused(body, index) {
    if (!focus) return false;
    if (spec.banded && /^[PQ] (?:进入|离开|停止)/.test(focus.label)) return focus.label.startsWith(body.id+" ");
    return index===0 || focusKind()!=="slope";
  }
  function focusKind() {
    if (!focus) return "";
    if (/接触|压缩|碰撞|相碰|分离/.test(focus.label)) return "contact";
    if (/停止/.test(focus.label)) return "stop";
    if (/最高点|水平面|斜面/.test(focus.label)) return "slope";
    return "motion";
  }
  function trackReason() {
    if (spec.scale==="slope") {
      const q=result.bodies[1];
      if (q.frictionRatio<1) return q.id+" 的静摩擦不足以抵消沿斜面的重力分力，因而不会停在斜面上。";
      const collisions=result.events.filter(event=>event.label.endsWith(" 碰撞"));
      if (collisions.slice(1).some((event,index)=>!result.events.some(stop=>
          stop.label===q.label+" 停在斜面" && stop.t>collisions[index].t && stop.t<=event.t)))
        return "当前挡板距离使入射物块在另一物块停稳前就追上了它，轨迹偏离了原题的“先停后碰”条件。";
    }
    if (!result.stoppedByFriction) return result.terminal ?? "";
    const threshold = format(result.ramp.sin / result.ramp.cos);
    return "当前摩擦因数 " + format(result.readings.friction) + " 达到静止阈值 " + threshold
      + "。按此仿真采用的最大静摩擦等于滑动摩擦，A 上滑至速度为零时停住，因此没有返回水平面和第二次碰撞。";
  }
  function drawTrack(frame) {
    const surface=context(layout);
    if (!surface) return;
    const {ctx,w,h}=surface,level=h*.62;
    const projection=result.ramp && rampProjection(w,h);
    const X=projection?.X ?? (x=>trackX(x,w));
    const slope=Math.min(h*.47,(w-52)*Math.tan((result.incline?.angle ?? 0)*Math.PI/180));
    const rail=projection?.Y ?? (x=>level+slope*(.45-(x-lo)/(hi-lo)));
    const Y=y=>level-y*Math.min((w-52)/(hi-lo),h*.56/Math.max(.5,result.entry?.path[0].y??1));
    const floor=ctx.createLinearGradient(0,level,0,h);
    floor.addColorStop(0,"#d8e0de"); floor.addColorStop(.15,"#e7ecea");floor.addColorStop(1,"#f2f5f4");
    if (result.ramp) {
      const foot=result.ramp.foot;
      const start=[X(lo),rail(lo)], joint=[X(foot),rail(foot)], end=[X(hi),rail(hi)];
      lineFill([start,joint,end,[end[0],h*.89],[start[0],h*.89]],"#eff3f2");
      stroke(ctx,[start,joint],"#829590",3);
      stroke(ctx,[joint,end],"#a78162",3);
      ctx.fillStyle="#465f57";ctx.font="11px system-ui";
      ctx.fillText("光滑水平段",start[0]+4,h*.94);
      ctx.fillStyle="#815630";ctx.fillText("粗糙斜面",Math.min(joint[0]+7,w-51),h*.94);
      stroke(ctx,[[joint[0],joint[1]-9],[joint[0],joint[1]+7]],"#9a6032",1.5);
      if (focusKind()==="slope") {
        stroke(ctx,[joint,end],"#a45d25",4);
        ctx.beginPath();ctx.arc(...joint,6,0,2*Math.PI);
        ctx.fillStyle="#a45d25";ctx.fill();
        ctx.fillText("坡脚",Math.min(joint[0]+9,w-33),joint[1]-9);
      }
    } else if(result.incline){
      const base=Number.isFinite(result.left)?Math.max(lo,result.left):lo;
      lineFill([[X(base),rail(base)],[X(hi),rail(hi)],[X(hi),h*.91],[X(base),h*.91]],"#edf2f1");
      stroke(ctx,[[X(base),rail(base)],[X(hi),rail(hi)]],"#7d948b",2.7);
      ctx.fillStyle="#466756";ctx.font="12px system-ui";ctx.fillText("沿斜面 · "+format(result.incline.angle)+"°",w-112,h-11);
    } else {ctx.fillStyle=floor;ctx.fillRect(21,level,w-42,h*.17);}
    function lineFill(path,fill){
      ctx.beginPath();ctx.moveTo(...path[0]);for(const p of path.slice(1))ctx.lineTo(...p);
      ctx.closePath();ctx.fillStyle=fill;ctx.fill();
    }
    for (const z of result.zones) {
      if (z.max<lo || z.min>hi) continue;
      const x=Math.max(21,X(z.min)),end=Math.min(w-21,X(z.max));
      const focusedBand=spec.banded && focus && z.label.endsWith(focus.label.match(/第 (\d+) 条防滑带/)?.[1] ?? "\0");
      ctx.fillStyle=focusedBand?"#dfaa7248":z.resistance?"#efdbc480":"#dbece980";ctx.fillRect(x,level,end-x,h*.17);
      ctx.fillStyle="#6f543d";ctx.font="11px system-ui";
      ctx.fillText(z.label,x+5,level+h*.12,Math.max(1,end-x-9));
    }
    if(!result.incline && !result.ramp)stroke(ctx,[[21,level],[w-21,level]],"#829590",2);
    if(result.entry) {
      const path=result.entry.path.map(({x,y})=>[X(x),Y(y)]);
      stroke(ctx,path,"#e5ecea",9);stroke(ctx,path,"#718e85",2.8);
      for(const [at,name] of [[0,"D"],[120,"E"],[240,"F"]]) {
        const [x,y]=path[at];ctx.fillStyle="#4b665c";ctx.font="12px system-ui";ctx.fillText(name,x-7,y+19);
      }
    }
    ctx.fillStyle="#5b6d67";ctx.font="10px system-ui";
    const tickCount = w<380 ? 3 : 5;
    for (let i=0;i<=tickCount;i++) {
      const x=lo+(hi-lo)*i/tickCount;
      stroke(ctx,[[X(x),rail(x)+4],[X(x),rail(x)+8]],"#a8b8b2");
      if (result.ramp && h<125) continue;
      const label=String(Number(x.toFixed(2)))+(spec.scale==="slope"?"":" "+units.position);
      const labelX=Math.min(w-9-ctx.measureText(label).width,Math.max(9,X(x)-13));
      ctx.fillText(label,labelX,(result.incline||result.ramp)?rail(x)+22:h-9);
    }
    for (const x of [result.left,result.right].filter(Number.isFinite)) {
      const lit=focus?.label.includes(x===result.left?"左边界":"右边界");
      stroke(ctx,[[X(x),rail(x)-44],[X(x),rail(x)]],lit?"#a45d25":"#809b9b",lit?7:5);
    }
    const center=level-15;
    for (const spring of result.springs) {
      const first=frame.x[spring.a], peer=spring.b===null?spring.anchor:frame.x[spring.b];
      const second=spring.oneSided ? first+Math.sign(peer-first)*Math.min(spring.rest,Math.abs(peer-first)) : peer;
      const [a,b]=[X(first),X(second)], start=spring.oneSided?rail(first)-15:center, end=spring.oneSided?rail(second)-15:center;
      const points=[[a,start]];
      for (let i=1;i<21;i++) points.push([a+(b-a)*i/22,start+(end-start)*i/22+(i%2?5:-5)]);
      points.push([b,end]);
      if (spring.b===null) stroke(ctx,[[b,level-39],[b,level]],"#819691",4);
      if (focusKind()==="contact") stroke(ctx,points,"#d9ac7560",6);
      stroke(ctx,points,"#986036",1.7);
    }
    for (const [i,body] of result.bodies.entries()) {
      const x=X(frame.x[i]), radius=Math.max(8,Math.min(19,body.radius*(w-52)/(hi-lo)));
      const color=palette[i];
      const previous=frame.x.slice(0,i).filter(other=>Math.abs(X(other)-x)<radius+9).length;
      const lift=Math.min(previous,3)*17, base=rail(frame.x[i]);
      const center=Y(frame.height?.[i]??0)+base-level-radius-lift;
      if (lift) stroke(ctx,[[x,center],[x,base]],color+"66");
      if (bodyFocused(body,i)) {
        ctx.beginPath();ctx.arc(x,center,radius+6,0,2*Math.PI);
        ctx.fillStyle=color+"24";ctx.fill();
        ctx.strokeStyle=color;ctx.lineWidth=1.3;ctx.stroke();
      }
      ctx.fillStyle="#152b2124";ctx.beginPath();ctx.ellipse(x+4,base+3,radius,4,0,0,2*Math.PI);ctx.fill();
      const glow=ctx.createRadialGradient(x-3,center-5,1,x,center,radius);
      glow.addColorStop(0,"#ffffff");glow.addColorStop(.53,color+"83");glow.addColorStop(1,color+"d8");
      ctx.fillStyle=glow;ctx.beginPath();
      if (result.ramp || spec.banded) ctx.roundRect(x-radius,center-radius,2*radius,2*radius,3);
      else ctx.arc(x,center,radius,0,2*Math.PI);
      ctx.fill();ctx.strokeStyle=color;ctx.lineWidth=1;ctx.stroke();
      const v=frame.v[i];
      if (Math.abs(v)>.025) {
        const size=Math.sign(v)*Math.min(58,14+7*Math.sqrt(Math.abs(v)));
        const y=center-radius-7;
        const onRamp=result.ramp && frame.x[i]>result.ramp.foot;
        const tilt=onRamp ? -Math.atan2(result.ramp.sin,result.ramp.cos) :
          result.incline ? Math.atan2(rail(hi)-rail(lo),X(hi)-X(lo)) : 0;
        ctx.save();ctx.translate(x,y);ctx.rotate(tilt);
        stroke(ctx,[[0,0],[size,0],[size-Math.sign(v)*5,-4]],color,focus?2:1.4);
        stroke(ctx,[[size,0],[size-Math.sign(v)*5,4]],color,focus?2:1.4);
        ctx.restore();
      }
      ctx.fillStyle=color;ctx.font="bold 12px system-ui";ctx.fillText(body.id,x+radius+4,center+4,40);
    }
  }
  function drawGraph() {
    const surface=context(graph);
    if (!surface) return;
    const {ctx,w,h}=surface;
    const window=by("graph-window");
    const edge=label=>result.events.find(event=>event.label===label)?.t;
    const bounds=window.value==="first"?[0,edge("第一次分离")]:window.value==="second"
      ? [edge("第二次接触"),edge("第二次分离")] : [0,result.end];
    const zoomed=bounds.every(Number.isFinite) && bounds[0]<bounds[1] && t>=bounds[0]-1e-8 && t<=bounds[1]+1e-8;
    traceRange=zoomed?bounds:[0,result.end];
    if (!zoomed && springRamp) window.value="all";
    const [from,to]=traceRange;
    const X=s=>35+(w-52)*(s-from)/(to-from);
    const view=by("graph-view").value;
    const frames=springRamp ? result.frames.filter(frame=>frame.t>=from-1e-9 && frame.t<=to+1e-9) : result.frames;
    const series=view==="energy"
      ? [frames.map(f=>f.kinetic),frames.map(f=>f.springEnergy)]
      : result.bodies.map((_,i)=>frames.map(f=>view==="velocity"?f.v[i]:f.x[i]));
    const extents=series.flat();
    const low=view==="position"?lo:Math.min(0,...extents), high=view==="position"?hi:Math.max(.01,...extents);
    const Y=x=>h-12-(h-30)*(x-low)/(high-low);
    ctx.font="9px system-ui";
    for (const ratio of [0,.5,1]) {
      const reading=low+(high-low)*ratio,y=Y(reading);
      stroke(ctx,[[35,y],[w-17,y]],ratio===.5?"#e7eeea":"#edf1ef");
      ctx.fillStyle="#526860";
      const label=String(Number(reading.toPrecision(2)));
      if (ctx.measureText(label).width<27) ctx.fillText(label,31-ctx.measureText(label).width,y-2);
    }
    for (let i=0;i<=4;i++) {
      const tick=from+(to-from)*i/4;
      stroke(ctx,[[X(tick),15],[X(tick),h-14]],"#e4eae7");
      if ((springRamp || spec.banded) && i%2===0) {
        ctx.fillStyle="#526860";ctx.font="9px system-ui";
        const label=format(tick);
        ctx.fillText(label,Math.min(X(tick)-6,w-6-ctx.measureText(label).width),h-3);
      }
    }
    for (const [i,values] of series.entries()) {
      const lit = view!=="energy" && bodyFocused(result.bodies[i],i);
      stroke(ctx,frames.map((f,j)=>[X(f.t),Y(values[j])]),palette[i],lit?2.45:1.45);
    }
    for (const event of result.events) {
      if (event.t>=from && event.t<=to) {
        ctx.fillStyle="#b19072";ctx.fillRect(X(event.t)-1,11,2,5);
      }
    }
    if (focus) {
      const state=result.at(t);
      const readings=view==="energy" ? [state.kinetic,state.springEnergy] : view==="velocity" ? state.v : state.x;
      ctx.fillStyle="#227d6513";ctx.fillRect(X(t)-7,4,14,h-13);
      for (const [i,value] of readings.entries()) {
        ctx.beginPath();ctx.arc(X(t),Y(value),view!=="energy" && !bodyFocused(result.bodies[i],i)?2.8:4.5,0,2*Math.PI);
        ctx.fillStyle=palette[i];ctx.fill();
        ctx.strokeStyle="#ffffff";ctx.lineWidth=1.3;ctx.stroke();
      }
    }
    stroke(ctx,[[X(t),11],[X(t),h-9]],"#6d827b",1.25);
    ctx.fillStyle="#526860";ctx.font="10px system-ui";ctx.fillText(units[view],4,11);
    ctx.fillText(units.time, w-7-ctx.measureText(units.time).width, 13);
    if (view==="energy") {
      ctx.fillStyle=palette[0];ctx.fillText("动能",40,12);
      ctx.fillStyle=palette[1];ctx.fillText("弹簧势能",79,12);
    }
  }
  function paint() {
    const frame=result.at(t), readings={...trackReadings(frame,result.bodies),...modelReadings()};
    time.value=t;by("clock").textContent=format(t)+" "+units.time;
    const kind=focusKind();
    const important=spec.banded ? (kind==="contact" ? ["collisionLoss","outgoingQ"] : ["stopTimeP","stopPositionP"])
      : kind==="contact"
      ? ["v_A","v_B","compression","springEnergy","firstSpringEnergy","exactCompression"]
      : kind==="slope"
        ? ["v_A","firstHeight","secondHeight","speedReturn","secondOutgoing"]
        : ["kinetic","springEnergy"];
    for (const [key,output] of metrics) {
      output.textContent=format(readings[key]);
      output.parentElement.classList.toggle("featured",!!focus && (important.includes(key) || /^v_/.test(key)));
    }
    by("readings").classList.toggle("focused",!!focus && !allReadings);
    by("reading-toggle").hidden=!focus;
    by("reading-toggle").setAttribute("aria-expanded",String(allReadings));
    by("reading-toggle").textContent=allReadings?"收起其余读数":"显示全部读数";
    const featured = by("featured");
    featured.hidden = !focus;
    if (focus) featured.textContent = [
      ...result.bodies.slice(0, 2).map(body => [body.id+" 速度", readings["v_"+body.id], units.velocity]),
      ...(springRamp ? [kind === "contact" ? ["压缩量", readings.compression, units.position] :
        ["高度 A", Math.max(0, frame.x[0] - result.ramp.foot) * result.ramp.sin, units.position]] : []),
      ...(spec.banded ? [kind === "contact" ? ["碰撞损失", readings.collisionLoss, "J"] :
        [kind === "stop" ? "P 停止时间" : "P 位置", kind === "stop" ? readings.stopTimeP : readings.x_P,
          kind === "stop" ? units.time : units.position]] : []),
    ].filter(([, value]) => Number.isFinite(value)).map(([label, value, unit]) =>
      label + " " + format(value) + " " + unit).join("  ·  ");
    layout.dataset.focus=focus?.label ?? "";
    graph.dataset.focus=layout.dataset.focus;
    for (const button of by("events").children)
      button.setAttribute("aria-current", String(Number(button.dataset.time)===t));
    const cue=result.events.find(event=>Math.abs(t-event.t)<.012);
    by("phase").textContent=cue?.label ?? (t===0?"题设初态":t===result.end?result.terminal || "观察结束":"沿轨道运动");
    drawTrack(frame);drawGraph();
  }
  function post() {
    if (parent!==window) parent.postMessage({type:"learning:config",values:{...values},
      measurements:{...trackReadings(result.at(t),result.bodies),...modelReadings()},
      trackState:{time:t, speed:by("speed").value, graph:by("graph-view").value,
        window:by("graph-window").value, focus},
      trajectory:{events:result.events.slice(0,40).map(event=>event.label),reason:trackReason()}},
    "*");
  }
  function modelReadings() {
    if (springRamp) return {...result.readings,compression:result.at(t).compression};
    if (spec.banded) return result.readings;
    const values=Object.fromEntries(result.springSpan.map((span,i)=>["springSpan"+(i+1),span]));
    if(result.entry){values.entrySpeed=result.entry.exitSpeed;values.entrySupport=result.entry.support;}
    return values;
  }
  const playback=createScenePlayback(value=>{
    t=value;paint();
    const now=performance.now();
    if (now-lastPositionPost>=250) {lastPositionPost=now;post();}
  },()=>{play.textContent="重播";post();});
  function pause() { playback.stop();play.textContent="播放"; }
  function seek(target, action=null) {
    pause();focus=action;t=Math.max(0,Math.min(result.end,target));paint();
  }
  function rebuild(next, clock=0, action=null) {
    const solved=springRamp ? solveSpringRamp(next) : spec.banded ? solveBandedTrack(next) : solveTrack(captureFields?captureRig(next,captureFields):spec,next);
    pause();result=solved;Object.assign(values,next);
    const anchored=eventCueTime(result.events,action);
    focus=anchored===null ? null : action;
    t=Math.max(0,Math.min(result.end,anchored ?? clock));time.max=result.end;
    const points=result.frames.flatMap(f=>f.x).concat(spec.banded ? result.zones.flatMap(zone => [zone.min,zone.max]) : [])
      .concat(result.springs.filter(s=>s.b===null).map(s=>s.anchor),[result.left,result.right].filter(Number.isFinite));
    const min=Math.min(...points),max=Math.max(...points),pad=Math.max(.4,(max-min)*.105);
    lo=min-pad;hi=max+pad;
    for (const [key,{input,range}] of inputs) { input.value=values[key]; range.value=values[key]; }
    const reads=[["kinetic","总动能",units.energy],["springEnergy","弹簧总势能",units.energy]];
    if (springRamp) reads.push(...Object.entries(spec.metrics).map(([key,{label,unit}])=>[key,label,unit]));
    if(spec.banded) reads.push(["collisionLoss","碰撞机械能损失","J"],["stopTimeP","P 停止时间","s"],
      ["stopPositionP","P 停止位置","m"],["outgoingQ","Q 碰后速度","m/s"]);
    if(result.entry)reads.push(["entrySpeed","圆弧出口速率","m/s"],["entrySupport","圆弧出口支持力","N"]);
    for(const [i] of (result.springSpan ?? []).entries())reads.push(["springSpan"+(i+1),"弹簧 "+(i+1)+" 观测长度差","m"]);
    for (const body of result.bodies) {
      reads.push(["x_"+body.id,body.label+(springRamp?" 沿轨位置":" 位置"),units.position],["v_"+body.id,body.label+" 速度",units.velocity]);
    }
    metrics=new Map();
    by("readings").replaceChildren(...reads.map(([key,label,unit])=>{
      const cell=document.createElement("div"), name=document.createElement("small"), number=document.createElement("b");
      name.textContent=label+(unit?" · "+unit:"");number.dataset.reading=key;metrics.set(key,number);cell.append(name,number);return cell;
    }));
    const counts=new Map();
    by("events").replaceChildren(...result.events.slice(0,12).map(event=>{
      const button=document.createElement("button");
      const occurrence=counts.get(event.label) ?? 0;
      counts.set(event.label,occurrence+1);
      button.dataset.time=event.t;
      const label=spec.scale==="slope" ? event.label.replace("碰到左边界","撞挡板反弹") : event.label;
      button.textContent=format(event.t)+" "+units.time+" · "+label;
      button.onclick=()=>{seek(event.t,{kind:"event",label:event.label,occurrence});post();};return button;
    }));
    by("error").textContent=parent===window ? trackReason() : "";paint();
  }
  for (const [key,control] of Object.entries(controls)) {
    const label=document.createElement("label"), input=document.createElement("input"), range=document.createElement("input");
    label.textContent=control.label+(control.unit?" · "+control.unit:"");
    input.type="number";input.min=control.min;input.max=control.max;input.step="any";
    input.setAttribute("aria-label",control.label);
    range.type="range";range.min=control.min;range.max=control.max;range.step="any";
    range.setAttribute("aria-label",control.label+" 滑杆");
    const update=source=>{
      try {
        const anchor=focus;
        rebuild({...values,[key]:source.valueAsNumber},t,anchor);
        if (anchor && !focus && result.terminal) seek(result.end);
        post();
      }
      catch (error) { by("error").textContent=error.message;input.value=values[key];range.value=values[key]; }
    };
    input.onchange=()=>update(input);
    range.oninput=()=>update(range);
    inputs.set(key,{input,range});label.append(range,input);by("settings").append(label);
  }
  by("graph-view").onchange=()=>{drawGraph();post();};
  by("speed").onchange=post;
  by("reading-toggle").onclick=()=>{allReadings=!allReadings;paint();};
  by("graph-window").onchange=()=>{
    const event=by("graph-window").value==="second" && result.events.find(event=>event.label==="第二次接触");
    if (by("graph-window").value==="first" || event) seek(event?.t ?? 0);
    else drawGraph();
    post();
  };
  by("reset").onclick=()=>{
    if (springRamp) by("graph-window").value="first";
    by("graph-view").value=springRamp || spec.banded || spec.scale==="slope"?"velocity":"position";
    by("speed").value="1";
    allReadings=false;
    rebuild(initial,initialTime);post();
    layout.closest(".stage").scrollIntoView({block:"nearest"});
  };
  time.oninput=()=>{seek(time.valueAsNumber);post();};
  play.onclick=()=>{
    if (playback.active) { pause();post();return; }
    if (t>=result.end) t=0;
    focus=null;
    const marks=[...new Set(result.events.map(event=>event.t).concat(result.end))];
    let from=0;
    const cues=marks.map(to=>{
      const cue={from,to,duration:springRamp?Math.min(2700,Math.max(540,(to-from)*1050/(values.peakTime??1))):Math.max(260,(to-from)*1350),hold:to===result.end?0:680};
      from=to;return cue;
    });
    play.textContent="暂停";playback.start(t,cues,()=>Number(by("speed").value));
  };
  graph.onpointerdown=event=>{graph.setPointerCapture(event.pointerId);moveGraph(event);};
  graph.onpointermove=event=>{if(graph.hasPointerCapture(event.pointerId))moveGraph(event);};
  graph.onlostpointercapture=post;
  function moveGraph(event) {
    const rect=graph.getBoundingClientRect();
    const [from,to]=traceRange??[0,result.end];
    const portion=Math.max(0,Math.min(1,(event.clientX-rect.left-35)/(rect.width-52)));
    seek(from+portion*(to-from));
  }
  layout.onpointerdown=event=>{
    const rect=layout.getBoundingClientRect(),x=event.clientX-rect.left;
    const current=result.at(t);
    const position=result.ramp?rampProjection(rect.width,rect.height).X:u=>trackX(u,rect.width);
    const index=current.x.map((u,i)=>[Math.abs(position(u)-x),i]).sort((a,b)=>a[0]-b[0])[0];
    if (index[0]>24) return;
    pause();drag={ index:index[1],time:t };layout.setPointerCapture(event.pointerId);
  };
  layout.onpointermove=event=>{
    if (!drag || !layout.hasPointerCapture(event.pointerId)) return;
    const rect=layout.getBoundingClientRect(),p=result.ramp
      ? rampProjection(rect.width,rect.height).railAt(event.clientX-rect.left)
      : lo+(hi-lo)*(event.clientX-rect.left-26)/(rect.width-52);
    let best=Infinity,target=t;
    for (const frame of result.frames) {
      const cost=Math.abs(frame.x[drag.index]-p)+Math.abs(frame.t-drag.time)*(hi-lo)*.014/result.end;
      if (cost<best) {best=cost;target=frame.t;}
    }
    seek(target);drag.time=target;
  };
  layout.onlostpointercapture=()=>{drag=undefined;post();};
  addEventListener("message",event=>{
    if(event.source!==parent) return;
    if(event.data?.type==="learning:cue" && Array.isArray(event.data.actions)) {
      const actions=event.data.actions;
      const time=eventCueTime(result?.events,actions[0]);
      if (time!==null) {
        seek(time,actions[0]);
        layout.closest(".stage").scrollIntoView({block:"nearest"});
      } else if (!actions.length) seek(t);
      post();
      parent.postMessage({type:"learning:cue-result",ticket:event.data.ticket,
        applied:!actions.length || time!==null,...(time===null && actions.length && {reason:trackReason()})},"*");
      return;
    }
    if (event.source!==parent || event.data?.type!=="learning:init") return;
    const next={...values};
    for (const key of Object.keys(controls)) if (Number.isFinite(event.data.values?.[key])) next[key]=event.data.values[key];
    const saved=event.data.view;
    try {
      for (const [id,key] of [["speed","speed"],["graph-view","graph"],["graph-window","window"]]) {
        const select=by(id);
        if ([...select.options].some(option=>option.value===saved?.[key])) select.value=saved[key];
      }
      if (saved || Object.keys(controls).some(key=>next[key]!==values[key]))
        rebuild(next,Number.isFinite(saved?.time)?saved.time:initialTime,saved?.focus);
    } catch {
      rebuild(initial,initialTime);
    }
    post();
  });
  rebuild(initial,initialTime);
  const resize=new ResizeObserver(()=>paint());resize.observe(layout);resize.observe(graph);
}

export function renderTrack(spec, parameters, time, captureFields, springRamp=false) {
  const data=JSON.stringify([spec,parameters,time,captureFields,springRamp]).replaceAll("<","\\u003c");
  return `<!doctype html><html lang="zh-CN" data-paper-canvas><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<style>
:root{font:14px/1.45 system-ui;color:#24332e;background:#fff}*{box-sizing:border-box}body{margin:0}
main{max-width:940px;margin:auto;padding:12px}h1{font-size:1.05rem;margin:0 0 8px}
.stage{border-radius:10px;border:1px solid #dce5e1;background:#fff;color:#24332e;overflow:hidden;box-shadow:0 3px 12px #1d362207}
#phase{padding:8px 12px;font-weight:650;background:#f7f9f8;border-bottom:1px solid #edf1ef}canvas{display:block;width:100%;touch-action:none}#track{height:clamp(130px,25vw,235px);cursor:ew-resize;background:#fff}#trace{height:93px;background:#fcfdfd;cursor:ew-resize;border-top:1px solid #e1e7e4}
#featured{background:#edf6f2;color:#245848;padding:5px 9px;font-size:.76rem;font-variant-numeric:tabular-nums;line-height:1.4}
@media(max-height:550px){.stage{position:sticky;top:0;z-index:1}#track{height:clamp(79px,28vh,148px)}#trace{height:clamp(55px,17vh,88px)}#phase{padding:5px 9px}html{scroll-padding-top:clamp(192px,54vh,270px)}}
#readings{display:grid;grid-template-columns:repeat(auto-fit,minmax(108px,1fr));gap:1px;background:#e1e7e4;border-block:1px solid #e1e7e4;margin:10px 0}#readings.focused div:not(.featured){display:none}#readings .featured{background:#edf6f2}#events [aria-current=true]{border-color:#508c70;background:#e0f1e6;font-weight:650}#reading-toggle{margin-top:7px;font-size:.8rem}#readings div{display:grid;gap:4px;background:#fff;padding:6px}small{font-size:.75rem;color:#56736b}b{font:650 1.15rem system-ui,sans-serif;font-variant-numeric:tabular-nums}
.bar,#events,#settings{display:flex;align-items:center;flex-wrap:wrap;gap:6px;margin:8px 0}button,select,input[type=number]{font:inherit;color:#2c5648;background:white;border:1px solid #b9ccc0;padding:4px 7px;border-radius:6px}button{cursor:pointer}#play{background:#245844;color:white}#timeline{flex:1;min-width:45px}input[type=range]{accent-color:#41816b}#clock{font-variant-numeric:tabular-nums}#events button,#settings label{font-size:.8rem}#settings label{display:flex;align-items:center;flex-wrap:wrap;gap:5px}input[type=number]{width:82px}#settings input[type=range]{width:min(122px,24vw)}#error{color:#9a492e}footer{font-size:.77rem;color:#5d7267}
</style><main><h1 id="title"></h1><section class="stage">
<div id="phase" aria-live="off"></div><canvas id="track" aria-label="在轨道上拖动物体回看运动"></canvas><canvas id="trace" aria-label="可拖动的时序曲线"></canvas><div id="featured" hidden></div></section>
<button type="button" id="reading-toggle" hidden aria-controls="readings">显示全部读数</button><section id="readings"></section><div class="bar"><button id="play">播放</button><input id="timeline" type="range" min="0" step="any" aria-label="实验时间"><output id="clock"></output><select id="speed" aria-label="演示速度"><option value=".5">0.5×</option><option value="1" selected>1×</option><option value="1.5">1.5×</option></select><select id="graph-view" aria-label="曲线读数"><option value="position">位置</option><option value="velocity">速度</option><option value="energy">能量</option></select><select id="graph-window" aria-label="曲线范围" hidden><option value="all">全程</option><option value="first">第一次碰撞</option><option value="second">第二次碰撞</option></select></div>
<div id="events"></div><div id="settings"></div><button id="reset">恢复题设</button><p id="error" role="status"></p>
<footer id="track-notes">数值模拟 · 轨道按米刻度，物体图标按可读性缩放。可拖动物体或时间曲线查看过程。</footer></main>
<script>${eventCueTime}\n${captureRig}\n${solveTrack}\n${springRamp?solveSpringRamp:""}\n${spec.banded?solveBandedTrack:""}\n${trackReadings}\n${createScenePlayback}\n(${mountTrack})(...${data});</script></html>`;
}
