import { readingText } from "./reading-text.mjs";
import { clamp, tau, transmission, waveProbe } from "./models.mjs";
import { scalarCompiler } from "../math-mcp/scalar-expression.mjs";

const emerald = "#087e72", amber = "#cf691e", blue = "#366fbb", ink = "#204049";
const fmt = readingText;
function dot(ctx, x, y, r, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, tau);
  ctx.fill();
}

function tag(ctx, x, y, value, color = ink, background = "#ffffffef") {
  ctx.font = '600 12px system-ui,"PingFang SC",sans-serif';
  const w = ctx.measureText(value).width + 16;
  ctx.fillStyle = background;
  ctx.beginPath();
  ctx.roundRect(x-w/2, y-12, w, 24, 7);
  ctx.fill();
  ctx.fillStyle = color;
  ctx.textAlign = "center";
  ctx.fillText(value, x, y+4);
}

function stroke(ctx, color, width=1, dash=[]) {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.setLineDash(dash);
  ctx.stroke();
  ctx.setLineDash([]);
}

function segment(ctx, x, y, a, b, color, width, dash) {
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(a, b);
  stroke(ctx, color, width, dash);
}

export function dragOnCanvas(stage, start) {
  const canvas = stage.querySelector("canvas");
  canvas.classList.add("direct");
  let gesture;
  function position(event) {
    const box = canvas.getBoundingClientRect();
    return [event.clientX - box.left, event.clientY - box.top, box.width, box.height];
  }
  canvas.addEventListener("pointerdown", event => {
    if (event.button !== 0 || gesture) return;
    const args = position(event);
    const move = start(...args);
    if (!move) return;
    canvas.setPointerCapture(event.pointerId);
    gesture = { id: event.pointerId, move };
    move(...args);
  });
  canvas.addEventListener("pointermove", event => {
    if (event.pointerId === gesture?.id) gesture.move(...position(event));
  });
  canvas.addEventListener("lostpointercapture", event => {
    if (event.pointerId === gesture?.id) gesture = null;
  });
}

// Cache distance and phase per pixel. Animation then needs only one time rotation.
function interferenceField() {
  const buffer = document.createElement("canvas");
  const context = buffer.getContext("2d");
  const colors = ["#12324c","#1c5875","#1a8494","#57b7ba","#c3e9dc","#fff7ca"];
  const rgb = colors.map(value => value.slice(1).match(/../g).map(hex => parseInt(hex, 16)));
  const palette = new Uint8ClampedArray(256*4);
  for (let i=0; i<=255; i++) {
    const pos = i/255*(rgb.length-1);
    const j = Math.min(Math.floor(pos),rgb.length-2);
    for (let c=0;c<3;c++) palette[4*i+c] = rgb[j][c]+(rgb[j+1][c]-rgb[j][c])*(pos-j);
    palette[4*i+3]=255;
  }
  let cacheKey, image, sinL, cosL, sinR, cosR;
  const pixels = new Uint32Array(palette.buffer);
  return (ctx,w,h,state) => {
    const key = [w,h,state.spacing].join(",");
    if (cacheKey !== key) {
      cacheKey = key;
      const cols = buffer.width = Math.min(540, Math.ceil(w));
      const rows = buffer.height = Math.max(1, Math.ceil(cols*h/w));
      image = context.createImageData(cols,rows);
      sinL = new Float32Array(cols*rows);
      cosL = new Float32Array(cols*rows);
      sinR = new Float32Array(cols*rows);
      cosR = new Float32Array(cols*rows);
      for (let j=0; j<rows; j++) {
        const y = (j+.5-rows/2)*5/rows;
        for (let i=0; i<cols; i++) {
          const x=(i+.5-cols/2)*8/cols;
          const a = tau*Math.hypot(x+state.spacing/2,y);
          const b = tau*Math.hypot(x-state.spacing/2,y);
          const ix=j*cols+i;
          sinL[ix]=Math.sin(a);
          cosL[ix]=Math.cos(a);
          sinR[ix]=Math.sin(b);
          cosR[ix]=Math.cos(b);
        }
      }
    }
    const data = new Uint32Array(image.data.buffer);
    const a=Math.cos(tau*state.time), b=Math.sin(tau*state.time);
    const c=Math.cos(tau*(state.time+state.phase/360)), d=Math.sin(tau*(state.time+state.phase/360));
    const {ampLeft:l=1,ampRight:r=1}=state;
    const peak=Math.max(l+r,1e-9);
    for (let i=0; i<data.length; i++) {
      const u=a*cosL[i]+b*sinL[i], v=c*cosR[i]+d*sinR[i];
      const intensity = state.field
        ? (l*l+r*r+2*l*r*(u*v+(a*sinL[i]-b*cosL[i])*(c*sinR[i]-d*cosR[i])))/(peak*peak)
        : .5+.5*(l*u+r*v)/peak;
      data[i] = pixels[clamp(Math.round(intensity*255),0,255)];
    }
    context.putImageData(image,0,0);
    ctx.drawImage(buffer,0,0,w,h);
  };
}

function traceEdge(w){return w>=360 ? w-Math.min(156,w*.28) : w-16;}
function probeTrace(ctx,w,h,state,suffix) {
  const {probeX,probeY,spacing,phase,time,ampLeft=1,ampRight=1}=state;
  const delayLeft=Math.hypot(probeX+spacing/2,probeY);
  const delayRight=Math.hypot(probeX-spacing/2,probeY)-phase/360;
  const maxAmp=Math.max(ampLeft+ampRight,1);
  const left=16,right=traceEdge(w),axis=h*.5,scale=(h-78)/2/maxAmp;
  ctx.fillStyle="#f7fbfc";ctx.fillRect(0,0,w,h);
  ctx.font="600 12px system-ui";ctx.textAlign="left";
  const traces=[["左源",blue],["右源",amber],["合波",emerald]];
  for (let i=0;i<3;i++) {
    const labelX=left+i*63;
    segment(ctx,labelX,19,labelX+13,19,traces[i][1],2.6);
    ctx.fillStyle=traces[i][1];ctx.fillText(traces[i][0],labelX+18,23);
  }
  for (let i=-2;i<=2;i++)segment(ctx,left,axis+i*scale*maxAmp/2,right,axis+i*scale*maxAmp/2,"#dfebec",1,i?[3,4]:[]);
  for(let i=0;i<3;i++){
    ctx.beginPath();
    for(let n=0;n<=320;n++){
      const t=2*n/320;
      const a=ampLeft*Math.cos(tau*(t-delayLeft)), b=ampRight*Math.cos(tau*(t-delayRight));
      const value=i===0?a:i===1?b:a+b;
      ctx.lineTo(left+(right-left)*n/320,axis-scale*value);
    }
    stroke(ctx,traces[i][1],i===2?3:1.8,i===1?[5,3]:[]);
  }
  const cursor=left+(right-left)*time*.5;
  const u=tau*(time-delayLeft),v=tau*(time-delayRight);
  const value=ampLeft*Math.cos(u)+ampRight*Math.cos(v);
  segment(ctx,cursor,axis-maxAmp*scale,cursor,axis+maxAmp*scale,ink,1.2,[4,3]);
  dot(ctx,cursor,axis-value*scale,5,emerald);
  tag(ctx,(left+right)/2,h-17,"P 处位移  "+(Math.abs(value)<.005?0:value).toFixed(2)+suffix,ink);
  if(w>=360) {
    const cx=(right+w)/2,r=Math.min((w-right)/2-12,h/2-34),unit=r/maxAmp;
    dot(ctx,cx,axis,r,"#e7f0f0");
    segment(ctx,cx-r,axis,cx+r,axis,"#c3d6d6",1);
    segment(ctx,cx,axis-r,cx,axis+r,"#c3d6d6",1);
    const leftX=cx+unit*ampLeft*Math.cos(u),leftY=axis-unit*ampLeft*Math.sin(u);
    const sumX=cx+unit*value,sumY=leftY-unit*ampRight*Math.sin(v);
    segment(ctx,cx,axis,leftX,leftY,blue,2.5);
    segment(ctx,leftX,leftY,sumX,sumY,amber,2.5,[4,2]);
    segment(ctx,cx,axis,sumX,sumY,emerald,2.5);
    dot(ctx,leftX,leftY,3,blue);dot(ctx,sumX,sumY,4,emerald);
    tag(ctx,cx,axis+r+17,"相量相加",ink);
  }
}

export function interference(lab) {
  const field = interferenceField();
  const suffix=" "+(lab.scene.input?.amplitudeUnit??"A");
  const {defaults}=lab.scene;
  const limit=Math.max(2,Math.ceil(Math.max(defaults.ampLeft??1,defaults.ampRight??1)*1.4));
  const draw = lab.canvasView(lab.stage,(ctx,w,h,state) => {
    if(state.field===2) {
      probeTrace(ctx,w,h,state,suffix);
      return;
    }
    field(ctx,w,h,state);
    const x = w*(.5+state.probeX/8), y=h*(.5-state.probeY/5);
    const occupied=[[x,y,13,13]];
    function badge(label,candidates,halfWidth,color,background) {
      const options=candidates.map(([a,b])=>[clamp(a,halfWidth+4,w-halfWidth-4),clamp(b,16,h-16)]);
      const chosen=options.find(([a,b])=>occupied.every(([cx,cy,dx,dy])=>
        Math.abs(a-cx)>=halfWidth+dx+3 || Math.abs(b-cy)>=12+dy+3));
      if(!chosen)return;
      occupied.push([...chosen,halfWidth,12]);
      tag(ctx,...chosen,label,color,background);
    }
    const sources=[-1,1].map(sign=>w*(.5+sign*state.spacing/16));
    for(const sign of [-1,1]) {
      const source = w*(.5+sign*state.spacing/16);
      segment(ctx,source,h/2,x,y,"#ffffffcb",1.5,[4,4]);
      dot(ctx,source,h/2,13,"#fff5");
      dot(ctx,source,h/2,8,"#fff");
      dot(ctx,source,h/2,5,sign<0?emerald:amber);
      occupied.push([source,h/2,11,11]);
    }
    dot(ctx,x,y,12,"#ffffff55");
    dot(ctx,x,y,7,"white");
    dot(ctx,x,y,4,"#db5623");
    const readout="P  ·  "+waveProbe(state).amplitude.toFixed(2)+suffix;
    badge(readout,[[x,y-30],[x,y+30],[x-72,y],[x+72,y],[w/2,18],[w/2,h-18]],Math.max(50,readout.length*3.9+8),"#fff","#112832ec");
    sources.forEach((source,i)=>{
      const outer=source+(i?32:-32);
      badge(i?"S₂":"S₁",[[source,h/2+30],[source,h/2-30],[outer,h/2],[outer,h/2+30],[outer,h/2-30]],15);
    });
    badge(state.field?"振幅分布":"瞬时波形",[[56,h-19],[56,19],[w-56,h-19],[w-56,19]],40,"#fff","#122f44ca");
  });
  lab.stage.dataset.scene="interference";
  lab.choice("field",[["波面",0],["强弱",1],["P 点波形",2]]);
  lab.control("phase","初相差",0,360,1,"°");
  lab.control("spacing","两源间距",1,5,.05," λ");
  const stop=lab.animate("播放波动","time",2,()=>lab.state.frequency??.55);
  const play=lab.stage.parentElement.querySelector(".toolbar .primary"), speed=play.nextElementSibling;
  if("ampLeft" in lab.state){
    const more=document.createElement("details"), title=document.createElement("summary"), inputs=document.createElement("div");
    title.textContent="波源参数";inputs.className="controls";
    more.className="source-controls";more.append(title,inputs);lab.stage.parentElement.append(more);
    lab.control("ampLeft","左源振幅",0,limit,.01,suffix,null,"range",inputs);
    lab.control("ampRight","右源振幅",0,limit,.01,suffix,null,"range",inputs);
    lab.control("frequency","共同频率",.1,3,.05," Hz",null,"range",inputs);
  }
  function probe(x,y,w,h){
    lab.set({probeX:+clamp(8*(x/w-.5),-4,4).toFixed(3),probeY:+clamp(5*(.5-y/h),-2.5,2.5).toFixed(3)});
  }
  dragOnCanvas(lab.stage,()=>{
    if(lab.state.field!==2)return probe;
    stop();
    return (x,_,w)=>lab.set({time:2*clamp((x-16)/(traceEdge(w)-16),0,1)});
  });
  return {
    stop,
    cues: {
      reinforce:()=>({probeX:defaults.probeX,probeY:defaults.probeY,phase:defaults.phase,time:0,field:0}),
      cancel:()=>({phase:waveProbe(defaults).localPhase===180?0:180,probeX:0,probeY:1.25,field:0}),
      map:()=>({field:1}),
      trace:()=>({field:2}),
    },
    render(state){
      play.hidden=speed.hidden=state.field===1;
      draw(state);
      const result=waveProbe(state);
      const total=(state.ampLeft??1)+(state.ampRight??1);
      const level=!total?"两个波源均已关闭":result.amplitude<.005?"两列波几乎完全抵消":
        state.ampLeft===0||state.ampRight===0?"只有一个波源振动":result.amplitude>total-.005?"两列波几乎同相叠加":"合振幅为 "+fmt(result.amplitude)+suffix;
      lab.status.textContent=(state.field===2?"左右拖动可回看两个周期。":"拖动探针 P 比较不同位置。")+"此处"+level+"。";
      return result;
    },
  };
}

function gradient(ctx,top,bottom,colors) {
  const fill=ctx.createLinearGradient(0,top,0,bottom);
  colors.forEach((color,i)=>fill.addColorStop(i/(colors.length-1),color));
  return fill;
}

function hill(ctx,w,h,base,amp,phase,fill){
  ctx.beginPath();
  ctx.moveTo(0,h);
  for(let x=0;x<=w+2;x+=2) {
    const p=x/w;
    const ridge=Math.sin(p*9+phase)+.32*Math.sin(p*25+phase)+.15*Math.sin(p*57+phase);
    ctx.lineTo(x,h*base+amp*ridge);
  }
  ctx.lineTo(w,h);
  ctx.fillStyle=fill;ctx.fill();
}

function skyScene(ctx,w,h,state) {
  const {altitude,density}=state;
  const {red,blue:short}=transmission(state);
  const twilight = clamp((red-short)/50,0,1);
  const haze = clamp(density*3,0,1);
  const mix=(day,sunset)=>"rgb("+day.map((v,i)=>Math.round((v+(sunset[i]-v)*twilight)*haze+8*(1-haze))).join(",")+")";
  const ground=h*.79;
  ctx.fillStyle=gradient(ctx,0,ground,[mix([57,145,214],[72,72,125]),mix([122,196,238],[205,111,112]),mix([244,246,225],[255,194,103])]);
  ctx.fillRect(0,0,w,h);
  const observerX=w*.17;
  const angle=altitude*tau/360;
  const r=Math.min(h*.65,w*.73);
  const x=observerX+r*Math.cos(angle), y=ground-r*Math.sin(angle);
  ctx.beginPath();ctx.arc(observerX,ground,r,-Math.PI/2,0);stroke(ctx,"#ffffff91",1,[4,4]);
  const halo=ctx.createRadialGradient(x,y,2,x,y,80);
  halo.addColorStop(0,"#fffbd8");halo.addColorStop(.18,"#ffda8bad");halo.addColorStop(1,"#ffebc000");
  if (density) dot(ctx,x,y,80,halo);
  segment(ctx,observerX,ground,x,y,"#ffeaba55",10);
  segment(ctx,observerX,ground,x,y,"#fffbdd",1.7);
  ctx.save();
  ctx.shadowBlur=18;ctx.shadowColor="#ffc365";
  dot(ctx,x,y,14,mix([255,255,225],[255,146,68]));
  dot(ctx,x,y,12,density ? mix([255,255,242],[255,176,97]) : "#fff");
  ctx.restore();
  segment(ctx,observerX,ground,observerX+r,ground,"#ffffffc9",1,[4,3]);
  hill(ctx,w,h,.855,h*.049,2,"#39587076");
  hill(ctx,w,h,.927,h*.064,4,"#163e51cc");
  dot(ctx,observerX,ground,5,"#fff");
  tag(ctx,clamp(x+48,38,w-38),y,altitude+"°",ink);
  tag(ctx,w-62,21,"直射光","#fff","#173a557d");
  for(const [value,label,color,offset] of [[short,"蓝","#86dbff",50],[red,"红","#ffaf83",69]]){
    ctx.fillStyle=color;ctx.fillRect(w-92,offset-4,value*.8,5);
    ctx.font="12px system-ui";ctx.fillStyle="#fff";ctx.fillText(label,w-106,offset);
  }
}

export function atmosphere(lab) {
  const draw=lab.canvasView(lab.stage,skyScene);
  lab.control("altitude","太阳高度",0,90,1,"°");
  lab.control("density","相对大气密度",0,2,.05);
  const stop=lab.animate("模拟日出","altitude",90,6);
  dragOnCanvas(lab.stage,()=>{
    stop();
    return (x,y,w,h) => lab.set({altitude:Math.round(Math.atan2(Math.max(0,.79*h-y),Math.max(0,x-.17*w))*360/tau)});
  });
  return {
    stop,
    cues:{high:()=>({altitude:64,density:1}),low:()=>({altitude:5,density:1}),vacuum:()=>({density:0})},
    render(state) {
      draw({...state,altitude:Math.round(state.altitude)});
      const reading=transmission(state);
      lab.status.textContent=state.density===0?"没有大气散射，远离太阳的天空接近黑色。":"沿弧线拖动太阳。蓝光比红光多损失 "+(reading.red-reading.blue).toFixed(1)+" 个百分点。";
      return reading;
    }
  };
}

export function curve(lab) {
  const { x,y,parameter,formula,stops,decay,discrete }=lab.scene.input;
  const original=lab.scene.defaults;
  const evaluate=scalarCompiler(parameter ? {k:0} : {}, 1e8)(formula,true);
  const at=(s,v)=>decay ? s.amount * 2 ** (-v/s.half) : evaluate(s,v);
  const bounds = width => [width<400?46:62,width-22];
  const count=discrete?Math.min(x.max-x.min,600):240;
  const xs=Array.from({length:count+1},(_,i)=>x.min+(discrete?Math.round(i*(x.max-x.min)/count):i*(x.max-x.min)/count));
  const guides=s=>decay ? [...new Set([...(s.half===original.half?stops:[]),
    ...Array.from({length:Math.floor(x.max/s.half+1e-8)},(_,i)=>(i+1)*s.half)])].sort((a,b)=>a-b) : stops;
  const display=v=>y.unit==="元" ? v.toFixed(2):fmt(v);
  const safe = v => Number.isFinite(v) && Math.abs(v)<=1e12;
  const baseline=xs.map(v=>at(original,v));
  let validCurve=true;
  const draw=lab.canvasView(lab.stage,(ctx,w,h,s)=>{
    const [left,right]=bounds(w);
    const top=decay?55:47, bottom=h-36;
    const px=value=>left+(right-left)*(value-x.min)/(x.max-x.min);
    const adjusted=decay?s.half!==original.half||s.amount!==original.amount:s.k!==original.k;
    const ys=xs.map(v=>at(s,v));
    const initial=adjusted ? baseline : [];
    const finite=[...initial,...ys].filter(safe);
    const lo=Math.min(...finite,0), hi=Math.max(...finite,0);
    const py=v=>bottom-(v-lo)*(bottom-top)/(hi-lo||1);
    ctx.font='500 11px system-ui,"PingFang SC",sans-serif';
    for (let i=0;i<=4;i++){
      const v=lo+i*(hi-lo)/4;
      segment(ctx,left,py(v),right,py(v),"#dce8e7",1,i===0?[]:[3,4]);
      ctx.fillStyle="#607878";ctx.textAlign="right";ctx.fillText(fmt(v),left-7,py(v)+4,left-10);
    }
    const markers=guides(s);
    const divisions=discrete?Math.min(4,x.max-x.min):4;
    const ticks=decay?[0,...markers]:Array.from({length:divisions+1},(_,i)=>{
      const v=x.min+(x.max-x.min)*i/divisions;return discrete?Math.round(v):v;
    });
    let lastTick=-Infinity;
    for(const value of ticks) {
      if(px(value)-lastTick<36)continue;
      ctx.fillStyle="#607878";ctx.textAlign="center";ctx.fillText(fmt(value),px(value),bottom+20,49);
      lastTick=px(value);
    }
    ctx.textAlign="left";ctx.fillStyle=ink;ctx.font="600 12px system-ui";
    ctx.fillText(y.label+(y.unit?" · "+y.unit:""),14,23,w*.4);
    ctx.textAlign="right";ctx.fillText(x.label+(x.unit?" · "+x.unit:""),w-15,23,w*.36);
    if (decay) {
      const width=(w-28)/32, units=32*at(s,s.position)/s.amount;
      for(let i=0;i<32;i++){
        ctx.fillStyle="#dceae8";ctx.fillRect(14+i*width,32,width-2,8);
        ctx.fillStyle=emerald;ctx.fillRect(14+i*width,32,(width-2)*clamp(units-i,0,1),8);
      }
    }
    function path(points) {
      ctx.beginPath();
      points.forEach((v,i)=>{
        if (discrete && i)ctx.lineTo(px(xs[i]),py(points[i-1]));
        ctx.lineTo(px(xs[i]),py(v));
      });
    }
    if(initial.length){
      path(initial);stroke(ctx,"#82929f",1.6,[5,4]);
    }
    validCurve=ys.every(safe) && markers.every(v=>safe(at(s,v))) && safe(at(s,s.position));
    if(!validCurve)return;
    path(ys);
    ctx.lineTo(right,py(0));ctx.lineTo(left,py(0));
    ctx.fillStyle=gradient(ctx,top,bottom,["#0aa28f35","#17948106"]);ctx.fill();
    path(ys);stroke(ctx,emerald,2.5);
    for (const v of markers) {
      dot(ctx,px(v),py(at(s,v)),4,"#fff");
      dot(ctx,px(v),py(at(s,v)),2.5,emerald);
    }
    const value=at(s,s.position), cx=px(s.position), cy=py(value);
    if (!Number.isFinite(value)) return;
    segment(ctx,cx,bottom,cx,cy,emerald,1,[4,4]);
    segment(ctx,left,cy,cx,cy,emerald,1,[4,4]);
    dot(ctx,cx,cy,12,"#ed862632");dot(ctx,cx,cy,7,"white");dot(ctx,cx,cy,5,amber);
    tag(ctx,clamp(cx,76,w-76),cy<top+27?cy+26:cy-23,display(value)+" "+y.unit,"#fff",ink);
  });
  const step=discrete?1:(x.max-x.min)/500;
  lab.control("position",x.label,x.min,x.max,step," "+x.unit);
  if (parameter) lab.control("k",parameter.label,parameter.min,parameter.max,(parameter.max-parameter.min)/200," "+parameter.unit);
  if (decay){
    lab.control("half","半衰期",original.half/4,original.half*2,original.half/100," "+x.unit);
    lab.control("amount","初始质量",original.amount/4,original.amount*2,original.amount/100," "+y.unit);
  }
  const stop=lab.animate("播放变化","position",x.max,(x.max-x.min)/12,{min:x.min,once:true,discrete});
  dragOnCanvas(lab.stage,()=>{
    stop();
    return (v,_,w)=>{
      const [left,right]=bounds(w);
      const raw=x.min+clamp((v-left)/(right-left),0,1)*(x.max-x.min);
      const snap=guides(lab.state).find(stop=>Math.abs(stop-raw)<(x.max-x.min)*6/(right-left));
      lab.set({position:snap??(discrete?Math.round(raw):+raw.toPrecision(6))});
    };
  });
  return {
    stop,
    cues:Object.fromEntries(stops.map((at,i)=>["s"+i,()=>({...original,position:at})])),
    render(s) {
      draw(s);
      const ordinate=at(s,s.position), initial=at(s,x.min);
      if (!validCurve || !safe(ordinate) || !safe(initial)) {
        lab.status.textContent="当前范围内出现无定义或过大的值，请调整参数或重置实验。";
        return {};
      }
      const changed=decay?s.half!==original.half||s.amount!==original.amount:s.k!==original.k;
      lab.status.textContent=(changed?"灰色虚线为原题曲线。":"拖动曲线上的读数点。")+
        (decay?"经过 "+fmt(s.position/s.half)+" 个半衰期，还剩最初的 "+fmt(100*ordinate/s.amount)+"%。":
          x.label+"为 "+fmt(s.position)+" "+x.unit+" 时，"+y.label+"为 "+display(ordinate)+" "+y.unit+"。");
      return {ordinate, change:ordinate-initial};
    }
  };
}
