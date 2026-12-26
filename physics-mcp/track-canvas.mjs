import { readingScript, axisLabels } from "./format.mjs";
import { solveBandedTrack } from "./banded-track.mjs";
import { eventCueTime } from "../shared/canvas-lesson.mjs";
import { createScenePlayback } from "../shared/scene-playback.mjs";
import { captureRig, solveTrack, trackReadings } from "./track-rig.mjs";
import { solveSpringRamp } from "./spring-ramp.mjs";
import { springWire } from "./studio/diagrams.mjs";

// The two arcs use one physical scale. The long horizontal run has its own
// scale. Reserve icon widths outside the gaps so a and b visibly touch exactly
// at their model collision, and b–c keep the model's spring length.
export function captureProjection(width,height,radius,limit) {
  const half=width<430?9:11,entry=30,span=Math.min(height*.46,width*.24),joint=entry+span;
  const base=height*.69,curve=span/(2*radius),flat=Math.max(1,width-27-joint-4*half)/limit;
  return {half,base,joint,
    X:(value,index=0)=>joint+2*half*index+value*(value<0?curve:flat),
    Y:y=>base-y*curve,
    inverse:(x,index=0)=>{
      const local=x-joint-2*half*index;
      return local/(local<0?curve:flat);
    }};
}

export function captureTangent(path,t) {
  if(t<=0 || t>=path.at(-1).t)return 0;
  if(t===path[Math.floor(path.length/2)].t)return Math.PI/2;
  const at=path.findIndex(p=>p.t>=t);
  const a=path[at-1],b=path[Math.min(path.length-1,at+1)];
  return Math.atan2(a.y-b.y,b.x-a.x);
}

// Keep a drag on one continuous leg of a trajectory. A point on a ramp may
// have the same position at four different times; changing branch requires a
// new gesture or the time graph. At a turning point follow the outgoing leg.
export function dragInterval(frames,index,time){
  const last=frames.length-1;
  if(last<1)return null;
  const sign=j=>Math.sign(frames[j+1].x[index]-frames[j].x[index]);
  let k=frames.findLastIndex(f=>f.t<=time);
  k=Math.min(last-1,Math.max(0,k));
  let pivot=k;
  while(pivot<last&&!sign(pivot))pivot++;
  if(pivot===last){pivot=k;while(pivot>=0&&!sign(pivot))pivot--;}
  if(pivot<0)return null;
  const direction=sign(pivot);
  let from=pivot,to=pivot;
  while(from>0&&sign(from-1)===direction)from--;
  while(to<last-1&&sign(to+1)===direction)to++;
  return {start:frames[from].t,end:frames[to+1].t,direction};
}

export function timeOnLeg(result,index,leg,target,fallback){
  if(!leg)return fallback;
  let {start,end,direction}=leg;
  const x=t=>direction*result.at(t).x[index];
  const value=target*direction;
  if(Math.abs(x(fallback)-value)<1e-11)return fallback;
  if(value<=x(start))return start;
  if(value>=x(end))return end;
  for(let i=0;i<36;i++){
    const mid=(start+end)/2;
    if(x(mid)<value)start=mid;else end=mid;
  }
  return (start+end)/2;
}

export function compressionWindow(events,t){
  const begin=events.findLast(e=>e.label.endsWith("次接触") && e.t<=t+1e-10);
  if(!begin)return null;
  const finish=events.find(e=>e.t>begin.t && e.label.endsWith("次分离"));
  if(!finish||t>finish.t+1e-10)return null;
  return {from:begin.t,to:finish.t,second:begin.label.startsWith("第二")};
}

// The two blocks move symmetrically about their centre in the enlarged
// contact view. Use the half-cycle of the grab to resolve the two equal
// compressions, and invert the harmonic compression law on that half only.
export function timeAtCompression(fraction,interval,releasing){
  const phase=Math.asin(Math.max(0,Math.min(1,fraction)))/Math.PI;
  return interval.from+(interval.to-interval.from)*(releasing?1-phase:phase);
}

export function springEndpoints(spring,positions){
  const first=positions[spring.a],peer=spring.b===null?spring.anchor:positions[spring.b];
  const moving=spring.mode==="compression"||spring.oneSided;
  const detached=moving&&Math.abs(peer-first)>spring.rest+1e-10;
  // When the other end is fixed to a wall, that end stays fixed even while
  // the block is out of contact; a block-mounted spring moves with its owner.
  const base=spring.b===null?peer:first,other=spring.b===null?first:peer;
  return {base,tip:detached?base+Math.sign(other-base)*spring.rest:other,detached,
    compression:Math.max(0,spring.rest-Math.abs(peer-first))};
}

function mountTrack(spec, initial, initialTime, captureFields, springRamp) {
  const by = id => document.getElementById(id);
  const layout = by("track"), graph = by("trace");
  by("reading-toggle").before(by("play").parentElement);
  if (springRamp) {
    by("reading-toggle").before(by("settings"));
    by("contact-steps").hidden=false;
    by("phase").hidden=by("events").hidden=true;
    layout.title="拖动物块或弹簧可回看碰撞，大小按示意比例绘制";
  }
  const time = by("timeline"), play = by("play");
  if(captureFields){
    layout.classList.add("capture");
    layout.tabIndex=0;layout.setAttribute("role","slider");layout.setAttribute("aria-valuemin","0");
    by("track-notes").textContent="圆弧与平轨分段缩放，图标尺寸不计入位移。拖动物块或曲线回看，也可用方向键逐步观察。";
  }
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
  let traceRange, contactLens, contactBar, handles=[], replay=null,manualWindow=false;
  if(springRamp) layout.classList.add("contact-track");
  let metrics = new Map();
  const format = n => Number.isFinite(n) && Math.abs(n)<1e-11 ? "0" : readingText(n);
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
    const half=Math.max(9,Math.min(12,w*.021));
    const normalLength=Math.max(40,Math.min(70,w*.098));
    const floor=h-34, corner=half*sin/(1+cos);
    // Allow room for the two block icons and the free end of the spring.
    // Their added width is constant so it cannot advance a contact event.
    const scale=Math.min((w-28-2*half-normalLength)/width,Math.max(15,floor-52)/Math.max(height,.001));
    const extra=Math.max(0,normalLength-result.springs[0].rest*scale);
    const offset=2*half+extra;
    const left=(w-width*scale+offset)/2;
    return {
      half, floor, scale, extra, offset, corner,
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
    if (spec.scale==="slope" && result.incline && result.bodies.length===2 && spec.collision) {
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
  function drawCoil(ctx,x1,y,x2,turns,r) {
    const sign=Math.sign(x2-x1)||1, width=Math.abs(x2-x1);
    ctx.save();ctx.translate(x1,y);ctx.scale(sign,1);
    const pin=Math.min(10,width*.1),pitch=(width-pin*2)/turns;
    const wire=ctx.createLinearGradient(0,-r,0,r);
    wire.addColorStop(0,"#243d46");wire.addColorStop(.26,"#748c94");
    wire.addColorStop(.45,"#374f59");wire.addColorStop(.84,"#293f48");wire.addColorStop(1,"#677e87");
    stroke(ctx,[[0,0],[pin,0]],"#365361",2.5);
    stroke(ctx,[[width-pin,0],[width,0]],"#365361",2.5);
    ctx.beginPath();ctx.moveTo(pin,0);
    for(let i=0;i<turns;i++){
      const start=pin+i*pitch;
      ctx.bezierCurveTo(start+pitch*.18,-r*1.35,start+pitch*.32,-r*1.35,start+pitch*.50,0);
      ctx.bezierCurveTo(start+pitch*.68,r*1.35,start+pitch*.82,r*1.35,start+pitch,0);
    }
    ctx.lineCap="round";ctx.strokeStyle=wire;ctx.lineWidth=Math.min(2.6,Math.max(1.35,pitch*.29));ctx.stroke();
    ctx.restore();
  }
  function lens(ctx,w,interval,beam,frame){
    const left=12,top=6,width=Math.min(254,Math.max(175,w*.56));
    const middle=top+36,lower=top+63;
    const fraction=Math.min(1,Math.max(0,(t-interval.from)/(interval.to-interval.from)));
    const original=width-72,remaining=original*Math.max(.08,1-frame.compression/beam.rest);
    const center=left+width/2,first=center-remaining/2,last=center+remaining/2;
    ctx.save();
    ctx.fillStyle="#f4f8f8";ctx.strokeStyle="#dbe6e5";ctx.lineWidth=1;
    ctx.beginPath();ctx.roundRect(left,top,width,71,10);ctx.fill();ctx.stroke();
    ctx.textBaseline="middle";ctx.textAlign="left";ctx.font="600 11px system-ui";ctx.fillStyle="#224d4b";
    ctx.fillText(interval.second?"二次碰撞 · 放大":"首次碰撞 · 放大",left+9,top+12,width*.42);
    ctx.textAlign="right";ctx.fillStyle="#9c521f";
    ctx.fillText("Δx "+format(frame.compression)+" "+units.position,left+width-9,top+12,width*.52);
    ctx.setLineDash([3,3]);
    for(const x of [center-original/2,center+original/2])stroke(ctx,[[x,middle-13],[x,middle+13]],"#97acb1",1);
    ctx.setLineDash([]);
    drawCoil(ctx,first,middle,last,8,6.6);
    for(const [x,name,color] of [[first-11,"B",palette[1]],[last+11,"A",palette[0]]]){
      ctx.fillStyle=color;ctx.beginPath();ctx.roundRect(x-11,middle-10,22,20,4);ctx.fill();
      ctx.textAlign="center";ctx.fillStyle="#fff";ctx.fillText(name,x,middle);
    }
    const start=left+13,end=left+width-13,tick=start+(end-start)*fraction;
    stroke(ctx,[[start,lower],[end,lower]],"#c6d9d5",3);
    stroke(ctx,[[start,lower],[tick,lower]],palette[0],3);
    stroke(ctx,[[center,lower-3],[center,lower+3]],"#829f9d",1);
    ctx.fillStyle=palette[0];ctx.beginPath();ctx.arc(tick,lower,4,0,Math.PI*2);ctx.fill();
    ctx.restore();
    const peak=result.at((interval.from+interval.to)/2).compression;
    return {...interval,left:start,width:end-start,top,bottom:top+71,lower,tick,
      middle,a:last+11,b:first-11,phase:frame.compression/peak,releasing:fraction>=.5-1e-9,
      stroke:original*peak/(2*beam.rest)};
  }
  function drawRamp(ctx,w,h,frame,p) {
    const {foot,sin,cos}=result.ramp, hinge=p.X(foot), rail=p.floor;
    const theta=Math.atan2(sin,cos), r=p.half;
    const beam=result.springs[0], attached=beam.a;
    // Put each block's bottom face on the rail. Their centres stay continuous
    // as the bases turn through the corner at the foot of the ramp.
    const x0=hinge-p.corner;
    const center=d=>[x0+(d<0?d:d*cos),rail-r-(d>0?d*sin:0)];
    const pos=(frame.x[0]-foot)*p.scale;
    const points=[center(pos),[p.X(frame.x[1])-p.offset-p.corner,rail-r]];
    const xs=14, xe=p.X(hi),ye=p.Y(hi);
    ctx.save();
    ctx.fillStyle="#eef4f3";ctx.beginPath();ctx.moveTo(xs,rail);ctx.lineTo(hinge,rail);
    ctx.lineTo(xe,ye);ctx.lineTo(xe,rail+9);ctx.lineTo(xs,rail+9);ctx.closePath();ctx.fill();
    stroke(ctx,[[xs,rail+1],[hinge,rail+1]],"#7e9794",2);
    stroke(ctx,[[hinge,rail+1],[xe,ye+1]],focusKind()==="slope"?"#aa642c":"#ad8a62",2.4);
    const slopeLength=Math.hypot(xe-hinge,ye-rail);
    for(let d=7;d<slopeLength-4;d+=6) {
      const x=hinge+d*cos,y=rail-d*sin;
      stroke(ctx,[[x,y+3],[x+3.5,y+6.5]],"#ba9a756e",1);
    }
    ctx.fillStyle="#576d6a";ctx.font="11px system-ui";
    ctx.fillText("光滑水平面",xs,rail+25);
    ctx.fillStyle="#956638";ctx.textAlign="right";ctx.fillText("粗糙斜面",xe,rail+25);
    if(hinge-xs>138 && xe-hinge>70) {
      ctx.textAlign="center";ctx.fillStyle="#637b76";ctx.fillText("坡脚",hinge,rail+25);
      stroke(ctx,[[hinge,rail+3],[hinge,rail+11]],"#96aaa5",1.1);
    }
    const length=(beam.rest-frame.compression)*p.scale+p.extra;
    const coilHeight=Math.min(5.8,r*.52);
    const start=attached===1?points[1][0]+r:points[0][0]-r;
    if(attached===1 || pos<=0) {
      drawCoil(ctx,start,rail-r,start+(attached===1?length:-length),7,coilHeight);
    } else {
      // For a spring fixed to A, its free end follows the rail around the corner.
      const path=[], tail=length*.09;
      for(let j=0;j<=124;j++) {
        const d=j*length/124, s=pos-r-d;
        const [x,y]=center(s);
        const wave=d<tail || d>length-tail ? 0:coilHeight*Math.sin((d-tail)/(length-2*tail)*14*Math.PI);
        path.push([x+(s>0?sin*wave:0),y+(s>0?cos:1)*wave]);
      }
      stroke(ctx,path,"#425e67",1.6);
    }
    const touching=compressionWindow(result.events,t);
    contactLens=touching?{...touching,left:points[1][0]+r,width:length,y:rail-r}:null;
    contactBar=touching?lens(ctx,w,touching,beam,frame):null;
    if(!touching){
      const free=attached===1?[start+length,rail-r]:center(pos-r-length);
      stroke(ctx,[[free[0],free[1]-4],[free[0],free[1]+4]],"#415c65",2);
    }
    if(!touching&&pos*sin>5){
      const y=rail-pos*sin,x=hinge-7;
      ctx.setLineDash([3,3]);stroke(ctx,[[x,y],[points[0][0],y]],"#b08459",1.1);ctx.setLineDash([]);
      stroke(ctx,[[x,rail],[x,y]],"#b08459",1.4);
      for(const u of [rail,y])stroke(ctx,[[x-4,u],[x+4,u]],"#b08459",1.3);
      ctx.textAlign="right";ctx.fillStyle="#895122";ctx.font="600 11px system-ui";
      ctx.fillText("h = "+format(pos/p.scale*sin)+" "+units.position,x-8,Math.min(y-5,rail-44),Math.max(5,x-20));
    }
    handles=[];
    for(const [i,[x,y]] of points.entries()){
      const tilt=i===0 && pos>0?-theta:0;
      handles.push({index:i,x,y,r});
      ctx.save();ctx.translate(x,y);ctx.rotate(tilt);
      const fill=ctx.createLinearGradient(0,-r,0,r);
      fill.addColorStop(0,i?"#cf843a":"#239a8d");fill.addColorStop(1,i?"#9c501a":"#096557");
      ctx.fillStyle=fill;ctx.beginPath();ctx.roundRect(-r,-r,2*r,2*r,3.4);ctx.fill();
      stroke(ctx,[[-r+3,-r+1.4],[r-3,-r+1.4]],"#ffffff59",1);
      ctx.fillStyle="#fff";ctx.font="650 "+Math.round(r*1.15)+"px system-ui";
      ctx.textAlign="center";ctx.fillText(result.bodies[i].id,0,r*.4,2*r-3);
      const v=frame.v[i], sign=Math.sign(v);
      if(Math.abs(v)>.025){
        const size=sign*Math.min(18,5+3.3*Math.sqrt(Math.abs(v)));
        const top=-r-10;
        stroke(ctx,[[-size,top],[size,top],[size-4*sign,top-3.4]],palette[i],1.85);
        stroke(ctx,[[size,top],[size-4*sign,top+3.4]],palette[i],1.85);
      }
      ctx.restore();
    }
    ctx.restore();
  }
  let captureRail;
  function drawCapture(ctx,w,h,frame) {
    const {half,base,joint,X,Y}=captureProjection(w,h,values.radius,hi),entry=result.entry;
    const heights=frame.height??[0,0,0],arc=entry.path;
    const x=frame.x.map((v,i)=>X(v,i)),y=heights.map(Y),tilt=captureTangent(arc,t);
    const joined=t>=entry.duration && Math.abs(frame.x[0]-frame.x[1])<1e-7;
    const floor=base+half;
    const text=(s,x,y,color,align="center",size=12)=>{
      ctx.fillStyle=color;ctx.textAlign=align;ctx.font="600 "+size+"px system-ui";ctx.fillText(s,x,y);
    };
    if(captureRail?.arc!==arc||captureRail.w!==w||captureRail.h!==h){
      const path=arc.map((point,i)=>{
        const a=arc[Math.max(0,i-1)],b=arc[Math.min(i+1,arc.length-1)];
        const tangent=Math.atan2(a.y-b.y,b.x-a.x);
        return [X(point.x)-(half+3)*Math.sin(tangent),Y(point.y)+(half+3)*Math.cos(tangent)];
      });
      path.push([w-15,floor+3]);captureRail={arc,w,h,path};
    }
    const {path}=captureRail;
    stroke(ctx,path,"#516974",7);stroke(ctx,path,"#aec0c2",4.6);stroke(ctx,path,"#e6efef",2);
    for(let i=joint+10;i<w-16;i+=14)
      stroke(ctx,[[i,floor+7],[i-4,floor+13]],"#9daead",1);
    const [ex,ey]=path[120];
    text("D",X(arc[0].x)-19,Y(arc[0].y)+5,"#486562");
    text("E",ex-11,ey+4,"#486562");
    text("F",joint,floor+25,"#486562");
    const left=x[1]+half,right=x[2]-half,rest=result.springs[0].rest;
    const delta=frame.x[2]-frame.x[1]-rest;
    const state=Math.abs(delta)<1e-7?"原长":Math.abs(delta)<rest*.001?"接近原长":delta<0?"压缩":"伸长";
    text("弹簧"+state+(state.endsWith("原长")?"":" "+format(Math.abs(delta))+" m"),w-16,19,"#486562","right",11);
    const coil=(x1,x2,y,r,turns)=>{
      const wire=new Path2D(springWire(x1,y,x2-x1,r,turns));
      ctx.lineCap="round";ctx.strokeStyle="#385461";ctx.lineWidth=2.3;ctx.stroke(wire);
      ctx.strokeStyle=delta<0?"#e9b779":"#abc9d3";ctx.lineWidth=.8;ctx.stroke(wire);
    };
    if(right-left<36){
      stroke(ctx,[[left,base],[right,base]],"#43666d",2);
      const middle=Math.max(w*.42,Math.min(w-49,(left+right)/2));
      const extent=Math.max(17,Math.min(39,27*(frame.x[2]-frame.x[1])/rest));
      ctx.setLineDash([3,3]);
      stroke(ctx,[[left,base-half-1],[middle-extent,42]],"#7d9c9e");
      stroke(ctx,[[right,base-half-1],[middle+extent,42]],"#7d9c9e");
      ctx.setLineDash([]);
      coil(middle-extent,middle+extent,40,5,7);
    }else coil(left,right,base,6.5,9);
    const arrow=(x,y,velocity,angle,color)=>{
      if(Math.abs(velocity)<1e-6)return;
      ctx.save();ctx.translate(x,y);ctx.rotate(angle);ctx.translate(0,-half-9);
      const sign=Math.sign(velocity),end=sign*Math.min(39,12+23*Math.abs(velocity)/entry.exitSpeed);
      stroke(ctx,[[0,0],[end,0],[end-sign*5,-3.5]],color,2);
      stroke(ctx,[[end,0],[end-sign*5,3.5]],color,2);
      ctx.restore();
    };
    handles=[];
    for(const [i,body] of result.bodies.entries()){
      const color=palette[i];
      handles.push({index:i,x:x[i],y:y[i],r:half+3});
      ctx.save();ctx.translate(x[i],y[i]);ctx.rotate(i===0?tilt:0);
      if(focus && (i===0||i===1&&joined)){
        ctx.fillStyle=color+"26";ctx.beginPath();ctx.roundRect(-half-4,-half-4,2*half+8,2*half+8,6);ctx.fill();
      }
      const paint=ctx.createLinearGradient(0,-half,0,half);
      paint.addColorStop(0,color+"cc");paint.addColorStop(.55,color);paint.addColorStop(1,color);
      ctx.fillStyle=paint;ctx.beginPath();ctx.roundRect(-half,-half,2*half,2*half,3);
      ctx.fill();ctx.strokeStyle=color;ctx.lineWidth=1;ctx.stroke();
      stroke(ctx,[[-half+3,-half+2],[half-3,-half+2]],"#ffffff8a",1.25);
      ctx.restore();
      text(body.id,x[i],y[i]+4,"#ffffff");
      if(!joined || i>1)arrow(x[i],y[i],frame.v[i],i===0?tilt:0,color);
    }
    if(joined){
      const mid=(x[0]+x[1])/2;
      stroke(ctx,[[mid-7,base+half-2],[mid+7,base+half-2]],"#fad58e",2.2);
      arrow(mid,base,frame.v[0],0,palette[0]);
    }
  }
  function drawTrack(frame) {
    const surface=context(layout);
    if (!surface) return;
    const {ctx,w,h}=surface,level=h*.62;
    if(captureFields)return drawCapture(ctx,w,h,frame);
    const projection=result.ramp && rampProjection(w,h);
    const X=projection?.X ?? (x=>trackX(x,w));
    const slope=Math.min(h*.47,(w-52)*Math.tan((result.incline?.angle ?? 0)*Math.PI/180));
    const rail=projection?.Y ?? (x=>level+slope*(.45-(x-lo)/(hi-lo)));
    const Y=y=>level-y*Math.min((w-52)/(hi-lo),h*.56/Math.max(.5,result.entry?.path[0].y??1));
    const floor=ctx.createLinearGradient(0,level,0,h);
    floor.addColorStop(0,"#d8e0de"); floor.addColorStop(.15,"#e7ecea");floor.addColorStop(1,"#f2f5f4");
    if (result.ramp) {
      drawRamp(ctx,w,h,frame,projection);
      return;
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
    for (const spring of result.springs) {
      const {base:first,tip:second,detached}=springEndpoints(spring,frame.x);
      const [a,b]=[X(first),X(second)], start=rail(first)-12, end=rail(second)-12;
      if (spring.b===null) stroke(ctx,[[a,start-22],[a,start+12]],"#819691",4);
      if (detached) stroke(ctx,[[b,end-6],[b,end+6]],"#7c513c",2);
      if(Math.abs(b-a)<48){
        const y=Math.max(10,Math.min(start,end)-54);
        const width=Math.max(38,Math.abs(b-a)),l=(a+b-width)/2,r=l+width;
        ctx.setLineDash([3,2]);
        stroke(ctx,[[Math.min(a,b),a<b?start:end],[l,y]],"#82999a");
        stroke(ctx,[[Math.max(a,b),a<b?end:start],[r,y]],"#82999a");
        ctx.setLineDash([]);
        drawCoil(ctx,l,y,r,5,6);
        continue;
      }
      const points=[[a,start]];
      for (let i=1;i<21;i++) points.push([a+(b-a)*i/22,start+(end-start)*i/22+(i%2?5:-5)]);
      points.push([b,end]);
      if (focusKind()==="contact") stroke(ctx,points,"#d9ac7560",6);
      stroke(ctx,points,"#986036",1.7);
    }
    const positions=frame.x.map(X);
    const pairGap=Math.abs(positions[0]-positions[1]);
    const paired=positions.length===2 && pairGap<68 && !result.entry;
    const midpoint=Math.min(w-62,Math.max(62,(positions[0]+positions[1])/2));
    handles=[];
    for (const [i,body] of result.bodies.entries()) {
      const x=positions[i], nominal=Math.max(8,Math.min(19,body.radius*(w-52)/(hi-lo)));
      const radius=paired ? Math.min(nominal,Math.max(3,(pairGap-3)/2)) : nominal;
      const color=palette[i];
      const previous=frame.x.slice(0,i).filter(other=>Math.abs(X(other)-x)<radius+9).length;
      const lift=paired?(pairGap<7?i*7:0):Math.min(previous,3)*17, base=rail(frame.x[i]);
      const center=Y(frame.height?.[i]??0)+base-level-radius-lift;
      handles.push({index:i,x,y:center,r:Math.max(7,radius)});
      if (lift) stroke(ctx,[[x,center],[x,base]],color+"66");
      if (!paired && bodyFocused(body,i)) {
        ctx.beginPath();ctx.arc(x,center,radius+6,0,2*Math.PI);
        ctx.fillStyle=color+"24";ctx.fill();
        ctx.strokeStyle=color;ctx.lineWidth=1.3;ctx.stroke();
      }
      if (paired) {
        // Preserve the actual positions on the scale. Separate callouts, never the data.
        const side=(Math.abs(positions[0]-positions[1])<1e-7?
          (result.frames[0].x[0]>result.frames[0].x[1]?1:-1):Math.sign(positions[0]-positions[1]))*(i===0 ? 1:-1);
        const anchor=midpoint+side*30;
        const y=Math.max(14,Math.min(rail(frame.x[0]),rail(frame.x[1]))-39);
        handles.push({index:i,x:anchor,y});
        stroke(ctx,[[x,center],[anchor,y+10]],color,1.35);
        ctx.save();
        ctx.fillStyle=color;ctx.beginPath();ctx.roundRect(anchor-26,y-11,52,22,7);ctx.fill();
        ctx.fillStyle="#fff";ctx.font="bold 12px system-ui";ctx.textAlign="center";
        const speed=frame.v[i], sign=Math.sign(speed);
        ctx.fillText(body.id,anchor-(Math.abs(speed)>.025?14:0),y+4,Math.abs(speed)>.025?17:44);
        if (Math.abs(speed)>.025) {
          const end=sign*Math.min(11,4+2.5*Math.sqrt(Math.abs(speed)));
          ctx.translate(anchor+8,y);
          if(result.incline)ctx.rotate(Math.atan2(rail(hi)-rail(lo),X(hi)-X(lo)));
          stroke(ctx,[[-sign*10,0],[end,0],[end-sign*4,-3.5]],"#fff",1.7);
          stroke(ctx,[[end,0],[end-sign*4,3.5]],"#fff",1.7);
        }
        ctx.restore();
        ctx.fillStyle=color;
        ctx.beginPath();ctx.roundRect(x-radius,center-radius,2*radius,2*radius,Math.min(2,radius));ctx.fill();
        continue;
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
      ctx.fillStyle=color;ctx.font="bold 12px system-ui";
      if(result.entry || positions.length>2){
        ctx.textAlign="center";ctx.fillStyle="#fff";
        ctx.beginPath();ctx.arc(x,center,radius-.8,0,Math.PI*2);ctx.fill();
        ctx.fillStyle=color;ctx.fillText(body.id,x,center+4,radius*1.7);ctx.textAlign="left";
      }else{
        const before=x+radius+17>w;
        ctx.fillText(body.id,x+(before?-radius-13:radius+4),center+4,40);
      }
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
    if (!zoomed && springRamp) {window.value="all";manualWindow=false;}
    const [from,to]=traceRange;
    const X=s=>44+(w-65)*(s-from)/(to-from);
    const view=by("graph-view").value;
    const frames=springRamp ? result.frames.filter(frame=>frame.t>=from-1e-9 && frame.t<=to+1e-9) : result.frames;
    const series=view==="energy"
      ? [frames.map(f=>f.kinetic),frames.map(f=>f.springEnergy)]
      : result.bodies.map((_,i)=>frames.map(f=>view==="velocity"?f.v[i]:f.x[i]));
    const extents=series.flat();
    const low=view==="position"?lo:Math.min(0,...extents), high=view==="position"?hi:Math.max(.01,...extents);
    const Y=x=>h-19-(h-41)*(x-low)/(high-low);
    ctx.font="10px system-ui";
    const xTicks=axisLabels([from,(from+to)/2,to],format);
    const yTicks=axisLabels([low,(low+high)/2,high],format);
    for (const ratio of [0,.5,1]) {
      const reading=low+(high-low)*ratio,y=Y(reading);
      stroke(ctx,[[44,y],[w-21,y]],ratio===.5?"#e7eeea":"#edf1ef");
      ctx.fillStyle="#526860";
      const label=yTicks[ratio*2];
      ctx.textAlign="right";ctx.fillText(label,37,y+3,35);ctx.textAlign="left";
    }
    if(low<0 && high>0) stroke(ctx,[[44,Y(0)],[w-21,Y(0)]],"#a8bfbb");
    for (let i=0;i<=4;i++) {
      const tick=from+(to-from)*i/4;
      stroke(ctx,[[X(tick),21],[X(tick),h-18]],"#e4eae7");
      if (i%2===0) {
        ctx.fillStyle="#526860";ctx.font="10px system-ui";
        const label=xTicks[i/2];
        ctx.fillText(label,Math.min(X(tick)-ctx.measureText(label).width/2,w-5-ctx.measureText(label).width),h-5);
      }
    }
    for (const [i,values] of series.entries()) {
      const lit = view!=="energy" && bodyFocused(result.bodies[i],i);
      stroke(ctx,frames.map((f,j)=>[X(f.t),Y(values[j])]),palette[i],lit?2.45:1.45);
    }
    for (const event of result.events) {
      if (event.t>=from && event.t<=to) {
        ctx.fillStyle="#b19072";ctx.fillRect(X(event.t)-1,16,2,4);
      }
    }
    if (focus || t>0) {
      const state=result.at(t);
      const readings=view==="energy" ? [state.kinetic,state.springEnergy] : view==="velocity" ? state.v : state.x;
      ctx.fillStyle="#227d6513";ctx.fillRect(X(t)-7,19,14,h-36);
      for (const [i,value] of readings.entries()) {
        ctx.beginPath();ctx.arc(X(t),Y(value),view!=="energy" && !bodyFocused(result.bodies[i],i)?2.8:4.5,0,2*Math.PI);
        ctx.fillStyle=palette[i];ctx.fill();
        ctx.strokeStyle="#ffffff";ctx.lineWidth=1.3;ctx.stroke();
      }
    }
    stroke(ctx,[[X(t),18],[X(t),h-17]],"#6d827b",1.25);
    ctx.fillStyle="#526860";ctx.font="10px system-ui";ctx.fillText(units[view],4,11);
    ctx.fillText(units.time, w-7-ctx.measureText(units.time).width, 13);
    if (view==="energy") {
      ctx.fillStyle=palette[0];ctx.fillText("动能",56,12);
      ctx.fillStyle=palette[1];ctx.fillText("弹簧势能",93,12);
    } else {
      const slot=Math.max(12,Math.min(60,(w-126)/result.bodies.length));
      result.bodies.forEach((body,i)=>{
        const x=55+slot*i;stroke(ctx,[[x,8],[x+7,8]],palette[i],2);
        ctx.fillStyle=palette[i];ctx.fillText(body.id,x+10,11,Math.max(4,slot-12));
      });
    }
  }
  function paint() {
    const frame=result.at(t), readings={...trackReadings(frame,result.bodies),...modelReadings()};
    time.value=t;by("clock").textContent=format(t)+" "+units.time;
    const contact=springRamp && compressionWindow(result.events,t);
    const kind=focusKind()||(contact?"contact":springRamp?"slope":"");
    const compact=!!focus||springRamp||!!captureFields;
    const important=captureFields?["kinetic","springEnergy","entrySupport"]:spec.banded ? (kind==="contact" ? ["collisionLoss","outgoingQ"] : ["stopTimeP","stopPositionP"])
      : kind==="contact"
      ? ["v_A","v_B","compression","springEnergy",...(contact?.second?["maxCompression2"]:["firstSpringEnergy","exactCompression"])]
      : kind==="slope"
        ? ["v_A","firstHeight","secondHeight","speedReturn","secondOutgoing"]
        : ["kinetic","springEnergy"];
    for (const [key,output] of metrics) {
      output.textContent=format(readings[key]);
      output.parentElement.classList.toggle("featured",compact && (important.includes(key) || /^v_/.test(key))&&Number.isFinite(readings[key]));
    }
    by("readings").classList.toggle("focused",compact && !allReadings);
    by("reading-toggle").hidden=!compact;
    by("reading-toggle").setAttribute("aria-expanded",String(allReadings));
    by("reading-toggle").textContent=allReadings?"收起其余读数":"显示全部读数";
    const featured = by("featured");
    featured.hidden = !!captureFields || !focus && !springRamp;
    if (focus || springRamp) featured.textContent = [
      ...result.bodies.slice(0, 2).map(body => [body.id+" 速度", readings["v_"+body.id], units.velocity]),
      ...(springRamp ? [kind === "contact" || (kind!=="slope" && frame.compression>1e-8) ? ["模拟压缩量", readings.compression, units.position] :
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
    const cue=result.events.find(event=>Math.abs(t-event.t)<1e-8&&event.label===focus?.label)
      ??result.events.find(event=>Math.abs(t-event.t)<1e-8);
    by("phase").textContent=cue?.label ?? (t===0?"题设初态":t===result.end?result.terminal || "观察结束":"沿轨道运动");
    if(captureFields){
      if(!cue)by("phase").textContent=t<result.entry.corner?"沿第一段圆弧下滑":t<result.entry.duration?"沿第二段圆弧下滑":
        Math.abs(frame.x[0]-frame.x[1])<1e-7?"a、b 黏连 · 共同运动":"平轨上接近 b";
      layout.setAttribute("aria-valuemax",String(result.end));
      layout.setAttribute("aria-valuenow",String(t));
      layout.setAttribute("aria-valuetext",format(t)+" 秒，"+by("phase").textContent);
    }
    if (springRamp) {
      const list=by("keyframe");
      const active=result.events.indexOf(cue);
      list.selectedIndex=active+1;
      by("previous-event").disabled=t<=1e-8;
      by("next-event").disabled=t>=result.end-1e-8;
      if(active===-1)list.options[0].textContent=frame.compression>1e-8?
        (frame.v[1]>frame.v[0]?"弹簧压缩中":"弹簧回弹中"):by("phase").textContent;
    }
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
  },()=>{replay=null;play.textContent=t>=result.end?"重播":"播放";post();});
  function pause() { playback.stop();play.textContent="播放"; }
  function seek(target, action=null) {
    pause();replay=null;focus=action;t=Math.max(0,Math.min(result.end,target));
    if(springRamp && action?.kind==="event"){
      manualWindow=false;
      by("graph-window").value=!/接触|分离|压缩/.test(action.label)?"all":
        action.label.startsWith("第二次")?"second":"first";
    }
    paint();
  }
  function rebuild(next, clock=0, action=null) {
    const solved=springRamp ? solveSpringRamp(next) : spec.banded ? solveBandedTrack(next) : solveTrack(captureFields?captureRig(next,captureFields):spec,next);
    pause();replay=null;result=solved;Object.assign(values,next);
    const anchored=eventCueTime(result.events,action);
    focus=anchored===null ? null : action;
    t=Math.max(0,Math.min(result.end,anchored ?? clock));time.max=result.end;
    const points=result.frames.flatMap(f=>f.x).concat(spec.banded ? result.zones.flatMap(zone => [zone.min,zone.max]) : [])
      .concat(result.springs.filter(s=>s.b===null).map(s=>s.anchor),[result.left,result.right].filter(Number.isFinite));
    const min=Math.min(...points),max=Math.max(...points),pad=Math.max(.4,(max-min)*.105);
    lo=min-pad;hi=max+pad;
    for (const [key,{input,range}] of inputs) {
      input.value=Number(values[key].toPrecision(9)); range.value=values[key];
    }
    const reads=[["kinetic","总动能",units.energy],["springEnergy","弹簧总势能",units.energy]];
    if (springRamp) reads.push(...Object.entries(spec.metrics).map(([key,{label,unit}])=>[key,label,unit]));
    if (springRamp && Number.isFinite(result.readings.maxCompression2)&&!spec.metrics.maxCompression2)
      reads.push(["maxCompression2","第二次最大压缩量",units.position]);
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
    if (springRamp) {
      const placeholder=new Option("沿轨道运动","");
      placeholder.disabled=true;
      by("keyframe").replaceChildren(placeholder,...result.events.map((event,index)=>
        new Option(event.label+" · "+format(event.t)+" "+units.time,String(index))));
      by("graph-window").querySelector('[value="second"]').disabled=!result.events.some(event=>event.label==="第二次接触");
    }
    by("events").replaceChildren(...result.events.slice(0,12).map(event=>{
      const button=document.createElement("button");
      const occurrence=counts.get(event.label) ?? 0;
      counts.set(event.label,occurrence+1);
      button.dataset.time=event.t;
      const label=spec.scale==="slope" ? event.label.replace("碰到左边界","撞挡板反弹") : event.label;
      button.textContent=format(event.t)+" "+units.time+" · "+label;
      button.onclick=()=>{
        seek(event.t,{kind:"event",label:event.label,occurrence});post();
        layout.closest(".stage").scrollIntoView({block:"nearest"});
      };return button;
    }));
    by("error").textContent=trackReason();paint();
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
  if (springRamp) by("settings").append(by("reset"));
  by("graph-view").onchange=()=>{drawGraph();post();};
  by("speed").onchange=post;
  by("reading-toggle").onclick=()=>{allReadings=!allReadings;paint();};
  by("graph-window").onchange=()=>{
    const event=by("graph-window").value==="second" && result.events.find(event=>event.label==="第二次接触");
    manualWindow=by("graph-window").value==="first" || !!event;
    if (manualWindow) seek(event?.t ?? 0);
    else {pause();replay=null;drawGraph();}
    post();
  };
  by("reset").onclick=()=>{
    if (springRamp) by("graph-window").value="first";
    by("graph-view").value=springRamp || spec.banded || spec.scale==="slope"?"velocity":"position";
    by("speed").value="1";
    allReadings=false;manualWindow=false;
    rebuild(initial,initialTime);post();
    layout.closest(".stage").scrollIntoView({block:"nearest"});
  };
  time.oninput=()=>{seek(time.valueAsNumber);post();};
  if(captureFields)layout.onkeydown=e=>{
    if(e.ctrlKey||e.metaKey||e.altKey)return;
    const delta=result.end*(e.shiftKey ? .05 : .01);
    const target={ArrowRight:t+delta,ArrowLeft:t-delta,Home:0,End:result.end}[e.key];
    if(Number.isFinite(target)){e.preventDefault();seek(target);post();}
  };
  if(springRamp) {
    const go=index=>by("events").children[index]?.click();
    by("keyframe").onchange=e=>go(Number(e.currentTarget.value));
    by("previous-event").onclick=()=>go(result.events.findLastIndex(event=>event.t<t-1e-8));
    by("next-event").onclick=()=>go(result.events.findIndex(event=>event.t>t+1e-8));
    by("replay-contact").onclick=()=>{
      const begin=result.events.findLast(event=>event.label.endsWith("次接触") && event.t<=t+1e-8)??result.events[0];
      const peak=result.events.find(event=>event.t>begin.t && event.label.endsWith("次最大压缩"));
      const end=result.events.find(event=>event.t>begin.t && event.label.endsWith("次分离"));
      if(!peak || !end)return;
      const leave=result.events.find(event=>event.t>end.t)?.t??result.end;
      const after=Math.min(leave,end.t+(peak.t-begin.t));
      const segments=[
        {from:begin.t,to:peak.t,duration:1150,hold:720},
        {from:peak.t,to:end.t,duration:1150,hold:280},
      ];
      if(after>end.t)segments.push({from:end.t,to:after,duration:550});
      seek(begin.t,{kind:"event",label:begin.label,occurrence:0});
      focus=null;
      play.textContent="暂停";
      replay=segments;
      playback.start(t,segments,()=>Number(by("speed").value));
    };
  }
  play.onclick=()=>{
    if (playback.active) { pause();post();return; }
    if (replay && t<replay.at(-1).to) {
      play.textContent="暂停";playback.start(t,replay,()=>Number(by("speed").value));return;
    }
    if (t>=result.end) t=0;
    focus=null;
    const [start,stop]=manualWindow && traceRange?traceRange:[0,result.end];
    if(t>=stop||t<start){t=start;paint();}
    const marks=[...new Set(result.events.map(event=>event.t).concat(stop))].filter(to=>to>start&&to<=stop);
    let from=start;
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
    const portion=Math.max(0,Math.min(1,(event.clientX-rect.left-44)/(rect.width-65)));
    seek(from+portion*(to-from));
  }
  layout.onpointerdown=event=>{
    const rect=layout.getBoundingClientRect(),x=event.clientX-rect.left;
    const y=event.clientY-rect.top;
    if(captureFields){
      if(event.button!==0)return;
      const chosen=handles.filter(p=>Math.hypot(x-p.x,y-p.y)<=p.r+7)
        .sort((a,b)=>Math.hypot(x-a.x,y-a.y)-Math.hypot(x-b.x,y-b.y))[0];
      if(!chosen)return;
      pause();
      drag={index:chosen.index,leg:dragInterval(result.frames,chosen.index,t),offset:x-chosen.x};
      layout.setPointerCapture(event.pointerId);return;
    }
    if(contactBar && y>=contactBar.top && y<=contactBar.bottom && x>=contactBar.left-10 && x<=contactBar.left+contactBar.width+10){
      pause();
      const {a,b,middle,stroke}=contactBar;
      const block=Math.abs(y-middle)<=12&&Math.min(Math.abs(a-x),Math.abs(b-x))<=12;
      const grab=block || Math.abs(x-contactBar.tick)<9 || y<contactBar.lower-12;
      drag={lens:contactBar,offset:grab?x-contactBar.tick:0,
        ...(block&&{grip:x,rate:(Math.abs(a-x)<Math.abs(b-x)?-1:1)/stroke})};
      layout.setPointerCapture(event.pointerId);
      if (!grab) moveContact(x);
      return;
    }
    const marker=handles.find(handle=>Math.abs(x-handle.x)<=(handle.r??26) && Math.abs(y-handle.y)<=(handle.r??12));
    if (marker) {
      pause();
      const position=result.ramp?rampProjection(rect.width,rect.height).X:u=>trackX(u,rect.width);
      drag={index:marker.index,leg:dragInterval(result.frames,marker.index,t),offset:x-position(result.at(t).x[marker.index])};
      layout.setPointerCapture(event.pointerId);
      return;
    }
    if (contactLens && Math.abs(y-contactLens.y)<18 && x>=contactLens.left && x<=contactLens.left+contactLens.width) {
      const {left,width,from,to}=contactLens;
      drag={lens:contactLens,offset:x-left-width*(t-from)/(to-from)};
      layout.setPointerCapture(event.pointerId);
      moveContact(x);
      return;
    }
    const current=result.at(t);
    const position=result.ramp?rampProjection(rect.width,rect.height).X:u=>trackX(u,rect.width);
    const index=current.x.map((u,i)=>[Math.abs(position(u)-x),i]).sort((a,b)=>a[0]-b[0])[0];
    if (index[0]>24) return;
    pause();drag={index:index[1],leg:dragInterval(result.frames,index[1],t),offset:x-position(current.x[index[1]])};layout.setPointerCapture(event.pointerId);
  };
  function moveContact(x) {
    const {left,width,from,to}=drag.lens;
    if(drag.rate){
      const ratio=drag.lens.phase+(x-drag.grip)*drag.rate;
      seek(timeAtCompression(ratio,drag.lens,drag.lens.releasing));
      return;
    }
    const portion=Math.max(0,Math.min(1,(x-left-drag.offset)/width));
    seek(from+(to-from)*portion);
  }
  layout.onpointermove=event=>{
    if (!drag || !layout.hasPointerCapture(event.pointerId)) return;
    if (drag.lens) return moveContact(event.clientX-layout.getBoundingClientRect().left);
    const rect=layout.getBoundingClientRect(),x=event.clientX-rect.left-(drag.offset??0);
    const p=captureFields?captureProjection(rect.width,rect.height,values.radius,hi).inverse(x,drag.index):
      result.ramp ? rampProjection(rect.width,rect.height).railAt(x) : lo+(hi-lo)*(x-26)/(rect.width-52);
    seek(timeOnLeg(result,drag.index,drag.leg,p,t));
  };
  layout.onlostpointercapture=()=>{drag=undefined;post();};
  document.addEventListener?.("visibilitychange",()=>{if(document.hidden&&playback.active){pause();post();}});
  addEventListener("message",event=>{
    if(event.source!==parent) return;
    if(event.data?.type==="learning:pause-demo"){pause();post();return;}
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
      if (saved || Object.keys(controls).some(key=>next[key]!==values[key])) {
        manualWindow=false;
        rebuild(next,Number.isFinite(saved?.time)?saved.time:initialTime,saved?.focus);
      }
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
  return `<!doctype html><html lang="zh-CN" data-paper-canvas data-track-version="4"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<style>
:root{font:14px/1.45 system-ui;color:#24332e;background:#fff}*{box-sizing:border-box}body{margin:0}
main{max-width:940px;margin:auto;padding:12px}h1{font-size:1.05rem;margin:0 0 8px}
.stage{border-radius:10px;border:1px solid #dce5e1;background:#fff;color:#24332e;overflow:hidden;box-shadow:0 3px 12px #1d362207}
#phase{padding:8px 12px;font-weight:650;background:#f7f9f8;border-bottom:1px solid #edf1ef}canvas{display:block;width:100%;touch-action:none}#track{height:clamp(130px,25vw,235px);cursor:ew-resize;background:#fff}#trace{height:93px;background:#fcfdfd;cursor:ew-resize;border-top:1px solid #e1e7e4}
#featured{background:#edf6f2;color:#245848;padding:5px 9px;font-size:.76rem;font-variant-numeric:tabular-nums;line-height:1.4}
@media(max-height:550px){.stage{position:sticky;top:0;z-index:1}#track{height:clamp(79px,28vh,148px)}#trace{height:clamp(55px,17vh,88px)}#phase{padding:5px 9px}html{scroll-padding-top:clamp(192px,54vh,270px)}}
#readings{display:grid;grid-template-columns:repeat(auto-fit,minmax(108px,1fr));gap:1px;background:#e1e7e4;border-block:1px solid #e1e7e4;margin:10px 0}#readings.focused div:not(.featured){display:none}#readings .featured{background:#edf6f2}#events [aria-current=true]{border-color:#508c70;background:#e0f1e6;font-weight:650}#reading-toggle{margin-top:7px;font-size:.8rem}#readings div{display:grid;gap:4px;background:#fff;padding:6px}small{font-size:.75rem;color:#56736b}b{font:650 1.15rem system-ui,sans-serif;font-variant-numeric:tabular-nums}
.bar,#events,#settings{display:flex;align-items:center;flex-wrap:wrap;gap:6px;margin:8px 0}button,select,input[type=number]{font:inherit;color:#2c5648;background:white;border:1px solid #b9ccc0;padding:4px 7px;border-radius:6px}button{cursor:pointer}#play{background:#245844;color:white}#timeline{flex:1;min-width:45px}input[type=range]{accent-color:#41816b}#clock{font-variant-numeric:tabular-nums}#events button,#settings label{font-size:.8rem}#settings label{display:flex;align-items:center;flex-wrap:wrap;gap:5px}input[type=number]{width:82px}#settings input[type=range]{width:min(122px,24vw)}#error{color:#9a492e}footer{font-size:.77rem;color:#5d7267}
#track.contact-track{height:clamp(165px,30vw,226px)}
#track.capture{height:clamp(169px,31vw,250px);background:linear-gradient(#fff,#f7faf9);cursor:grab}
#track.capture:active{cursor:grabbing}
#track.capture:focus-visible{outline:2px solid #3a8976;outline-offset:-3px}
#track:not(.contact-track){min-height:129px}
#trace{min-height:80px}
@media(max-height:420px){.stage:has(.contact-track){position:relative}}
#contact-steps{display:flex;align-items:center;gap:4px;padding:7px 9px;background:#f6f9f9}
#contact-steps[hidden],#events[hidden]{display:none}
#contact-steps button,#keyframe{border:none;background:transparent;min-height:30px;color:#254b47;font-weight:600;font-size:13px}
#contact-steps button:not(:disabled):hover,#keyframe:hover{background:#e6f0ee}
#contact-steps button:disabled{opacity:.36;cursor:default}
#contact-steps button:not(#replay-contact){font:22px/1 system-ui;width:26px;padding:0 2px}
#keyframe{max-width:245px;min-width:0;text-overflow:ellipsis;flex:1;cursor:pointer}
#contact-steps #replay-contact{margin-left:auto;color:#006a62;background:#e0f0ed;white-space:nowrap;padding:4px 10px}
.stage:has(.contact-track) + .bar{font-size:13px}
#settings #reset{font-size:12px;margin-left:auto;border-color:transparent;color:#156d65;background:#f2f7f6}
@media(max-width:390px){#contact-steps{padding:5px;gap:1px}#contact-steps #replay-contact,#keyframe{padding-inline:5px;font-size:12px}}
#readings{grid-template-columns:repeat(3,minmax(0,1fr));background:white;border-block:0;gap:4px}
#readings div{border-radius:8px;padding:7px 9px;background:#f5f8f8;align-content:space-between}
#readings small{line-height:1.35}#readings b{font-size:1.06rem}
@media(max-width:420px){#readings{grid-template-columns:repeat(2,minmax(0,1fr))}}
button,select,input[type=number]{border-color:#d5e2df;border-radius:8px}
button:hover{background:#f4f8f8}#play{background:#006a62}input[type=range]{accent-color:#007c70}
</style><main><h1 id="title"></h1><section class="stage">
<div id="contact-steps" hidden><button id="previous-event" aria-label="上一关键时刻">‹</button><select aria-label="关键时刻" id="keyframe"></select><button id="next-event" aria-label="下一关键时刻">›</button><button id="replay-contact" title="慢放从接触到回弹、分离的过程">回放碰撞</button></div>
<div id="phase" aria-live="off"></div><canvas id="track" aria-label="在轨道上拖动物体回看运动"></canvas><canvas id="trace" aria-label="可拖动的时序曲线"></canvas><div id="featured" hidden></div></section>
<button type="button" id="reading-toggle" hidden aria-controls="readings">显示全部读数</button><section id="readings"></section><div class="bar"><button id="play">播放</button><input id="timeline" type="range" min="0" step="any" aria-label="实验时间"><output id="clock"></output><select id="speed" aria-label="演示速度"><option value=".5">0.5×</option><option value="1" selected>1×</option><option value="1.5">1.5×</option></select><select id="graph-view" aria-label="曲线读数"><option value="position">位置</option><option value="velocity">速度</option><option value="energy">能量</option></select><select id="graph-window" aria-label="曲线范围" hidden><option value="all">全程</option><option value="first">第一次碰撞</option><option value="second">第二次碰撞</option></select></div>
<div id="events"></div><div id="settings"></div><button id="reset">恢复题设</button><p id="error" role="status"></p>
<footer id="track-notes">数值模拟 · 轨道按米刻度，物体图标按可读性缩放。可拖动物体或时间曲线查看过程。</footer></main>
<script>${readingScript}${axisLabels}\n${captureFields?[springWire,captureProjection,captureTangent].join("\n"):""}\n${timeAtCompression}\n${dragInterval}\n${timeOnLeg}\n${compressionWindow}\n${springEndpoints}\n${eventCueTime}\n${captureRig}\n${solveTrack}\n${springRamp?solveSpringRamp:""}\n${spec.banded?solveBandedTrack:""}\n${trackReadings}\n${createScenePlayback}\n(${mountTrack})(...${data});</script></html>`;
}
