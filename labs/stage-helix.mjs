import { readingText } from "./reading-text.mjs";
import { scanScene } from "./stage-scan.mjs";
import { element } from "./lab-dom.mjs";

const tau = 2 * Math.PI;
const deg = Math.PI / 180;
const base = { azimuth: -42, elevation: 37, roll: 26 };
const views = [
  ["空间", base],
  ["正对轴", { azimuth: -90, elevation: 90, roll: 0 }],
  ["侧视", { azimuth: -90, elevation: 0, roll: 0 }],
];
const ink = "#163d47", muted = "#5a737c", teal = "#087b73", blue = "#406aba";
const orange = "#cf6026", violet = "#805896", line = "#cfdfdf";
const fmt = readingText;
const bound = (n,lo,hi) => Math.min(hi, Math.max(lo, n));

// All projections share the same signed angle and axial displacement.
// A proper 3-D rotation followed by orthographic projection preserves
// handedness: looking down +z gives x right, y up.
function projection(camera) {
  const a=camera.azimuth*deg, b=camera.elevation*deg, d=camera.roll*deg;
  const ca=Math.cos(a), sa=Math.sin(a), cb=Math.cos(b), sb=Math.sin(b);
  const cd=Math.cos(d), sd=Math.sin(d);
  return (x,y,z) => {
    const u=x*ca+y*sa, v=-x*sa+y*ca, w=v*sb+z*cb;
    return [w*cd+u*sd, -w*sd+u*cd, z*sb-v*cb];
  };
}

function chart(ctx, width, height, p, camera, n, read) {
  const narrow=width<490;
  const aside=narrow?0:Math.max(188,Math.round(width*.355));
  const w=width-aside, h=narrow?height-161:height;
  const tauN=p.sign*tau;
  const q=(s)=>[Math.cos(tauN*s), Math.sin(tauN*s)];
  const axisLabel=p.rise<0?"−z":"+z";
  const origin=p.rise<0?-1:1;
  const natural=p.pitch/p.radius;
  const spacing=p.pitch ? bound(natural,.55,8) : 0;
  const compressed=natural!==spacing;
  const rot=projection(camera);
  const ex=rot(1,0,0), ey=rot(0,1,0), ez=rot(0,0,1);
  const extent=i=>Math.hypot(ex[i],ey[i])+Math.abs(ez[i])*spacing;
  const scale=Math.min((w-86)/(2*extent(0)),(h-94)/(2*extent(1)),Math.min(w,h)*.4);
  const center=[w/2,h/2+2];
  const project=(x,y,s)=>{
    const [u,v,d]=rot(x,y,(s-1)*spacing*origin);
    return [center[0]+scale*u,center[1]+scale*v,d];
  };
  const axis=s=>project(0,0,s);
  const orbit=s=>project(...q(s),s);
  const sample=(fn,from=0,to=1,steps=72)=>Array.from({length:steps+1},(_,i)=>fn(from+(to-from)*i/steps));

  function path(points,color,weight=1,dash=[],fill=null) {
    ctx.beginPath();
    for (const [x,y] of points) ctx.lineTo(x,y);
    if (fill) { ctx.closePath();ctx.fillStyle=fill;ctx.fill(); }
    if (weight) {
      ctx.setLineDash(dash);ctx.lineWidth=weight;ctx.strokeStyle=color;ctx.stroke();
    }
  }
  function text(value,x,y,color=ink,size=12,align="left",weight=560) {
    ctx.font=weight+" "+size+"px 'Avenir Next','PingFang SC','Microsoft YaHei',sans-serif";
    ctx.textAlign=align;ctx.textBaseline="middle";ctx.fillStyle=color;
    ctx.fillText(value,x,y);
  }
  function dot([x,y],radius,color) {
    ctx.beginPath();ctx.arc(x,y,radius,0,tau);ctx.fillStyle=color;ctx.fill();
  }
  function particle(a) {
    dot(a,10,"#e9763029");dot(a,6.4,"white");dot(a,4.7,orange);
  }
  function tip(a,b,color,size=6) {
    const dx=b[0]-a[0],dy=b[1]-a[1],len=Math.hypot(dx,dy);
    if (len<.1)return;
    const u=dx*size/len,v=dy*size/len;
    path([b,[b[0]-u-.52*v,b[1]-v+.52*u],[b[0]-u+.52*v,b[1]-v-.52*u]],color,0,[],color);
  }
  function arrow(a,b,color,weight=1.35) {
    path([a,b],color,weight);tip(a,b,color);
  }

  ctx.lineCap="round";ctx.lineJoin="round";
  const background=ctx.createLinearGradient(0,0,w,h);
  background.addColorStop(0,"#f9fcfb");background.addColorStop(1,"#ecf5f4");
  ctx.fillStyle=background;ctx.fillRect(0,0,w,h);
  text(p.field?"带电粒子":"空间轨迹",14,19,ink,13);
  text((p.field?"B 沿 "+(p.source.field>0?"+z":"−z")+"   ·   ":"")+"俯仰 "+Math.round(camera.elevation)+"°",w-14,19,muted,11,"right");
  const a=axis(0), b=axis(2);
  const dx=b[0]-a[0],dy=b[1]-a[1],length=Math.hypot(dx,dy);
  // Exact in all three axes at ordinary aspect ratios. Extremely slender
  // coils keep separate axes, labelled as a schematic, rather than vanishing.
  if (length>16) {
    const u=dx/length, v=dy/length;
    const edge=(s,dir)=>[axis(s)[0]-v*scale*dir,axis(s)[1]+u*scale*dir];
    path([edge(0,1),edge(2,1),edge(2,-1),edge(0,-1)],null,0,[],"#72bfb112");
    for(const side of [-1,1])path([edge(0,side),edge(2,side)],"#bbd8d5",1,[3,5]);
    const head=[b[0]+u*22,b[1]+v*22];
    path([[a[0]-u*15,a[1]-v*15],head],"#567782",1.2,[5,4]);
    tip(b,head,ink);
    text(axisLabel,b[0]+u*33,b[1]+v*33,ink,12,"center");
    if (length>79) {
      const at=s=>[axis(s)[0]-v*(scale+13),axis(s)[1]+u*(scale+13)];
      path([at(0),at(1)],violet,1.2);
      for(const s of [0,1])path([edge(s,1),[at(s)[0]-3*v,at(s)[1]+3*u]],violet,1);
      text("h",at(.5)[0]-v*11,at(.5)[1]+u*11,violet,13,"center",700);
    }
  }
  for(const s of spacing ? [0,1,2] : [0]) {
    const ring=sample(t=>project(...q(t),s));
    path(ring,"#abcac7",1,[],s===1?"#9ccbc414":"#cce6e53a");
    dot(axis(s),2.5,"#6d9199");
  }
  if (spacing && length>18) {
    path(sample(t=>project(...q(t),n)), "#49a39a",1,[4,3],"#65b9b61d");
  }
  // Draw at the same radius and angle as the live point. The bright section
  // is the travelled arc; the remainder is a thin, desaturated guide.
  path(sample(orbit,0,2,216),"#7bb5b1",2.3);
  for(const s of [.20,.69,1.22,1.76])tip(orbit(s-.012),orbit(s),teal,6);
  if (n>0)path(sample(orbit,0,n,Math.ceil(110*n)),teal,3.1);
  const live=project(read.x/p.radius,read.y/p.radius,n);
  path([axis(n),live],orange,1.8);
  dot(axis(n),2.6,orange);
  particle(live);
  text("r  "+fmt(p.radius)+" "+p.unit,14,h-16,teal,12);
  text("h  "+fmt(p.pitch)+" "+p.unit,w-14,h-16,violet,12,"right");
  if(compressed)text("轴向示意",w/2,h-16,muted,10,"center");

  const left=narrow?0:w, top=narrow?h:0;
  const pw=narrow?width/2:aside, ph=narrow?161:height*.52;
  ctx.fillStyle="#fbfdfd";ctx.fillRect(left,top,width-left,height-top);
  if (narrow)path([[0,h],[width,h]],line);
  else path([[w,0],[w,height]],line);
  const cx=left+pw/2,cy=top+ph/2+9,rad=Math.min(pw/2-32,ph/2-33);
  text("xy 投影",left+11,top+16,ink,12);
  text("从 +z 看",left+pw-11,top+16,muted,11,"right");
  const xy=(x,y)=>[cx+rad*x,cy-rad*y];
  path(sample(t=>xy(...q(t))),"#8bbfbc",1.8,[],"#deefee50");
  arrow([cx-rad-11,cy],[cx+rad+11,cy],muted,1);
  arrow([cx,cy+rad+10],[cx,cy-rad-11],muted,1);
  text("x",cx+rad+18,cy,teal,12,"center");text("y",cx+7,cy-rad-13,blue);
  const px=xy(read.x/p.radius,read.y/p.radius);
  path([[px[0],cy],px,[cx,px[1]]],"#7f9ca6",1,[3,3]);
  const disk=t=>xy(...q(t));
  if(n)path(sample(disk,0,Math.min(n,1)),teal,2.6);
  for(const s of [.125,.625])tip(disk(s-.012),disk(s),teal,7);
  path([[cx,cy],px],orange,1.6);dot([cx,cy],2.3,muted);particle(px);

  const lx=narrow?pw:w, ty=narrow?h:ph, dh=height-ty;
  path(narrow?[[pw,h],[pw,height]]:[[w,ty],[width,ty]],line);
  text("x",lx+11,ty+16,teal,13);text("y",lx+28,ty+16,blue,13);
  text(p.pitch?"沿 "+axisLabel+" 展开":"按时间展开",width-11,ty+16,muted,11,"right");
  const zw=pw-39,mid=ty+dh/2+4,amp=(dh-76)*.5;
  const zAt=s=>lx+17+zw*s/2, point=(s,v)=>[zAt(s),mid-v*amp];
  for (const y of [1,0,-1])path([point(0,y),point(2,y)],line,1,y?[3,3]:[]);
  for (const s of [0,1,2]) {
    path([point(s,-1),point(s,1)],line);
    text(s?(p.pitch?s+"h":s+"T"):"0",zAt(s),mid+amp+15,muted,11,"center");
  }
  path([point(n,-1.1),point(n,1.1)],orange,1.3);
  [teal,blue].forEach((color,i)=>{
    path(sample(t=>point(t,q(t)[i]),0,2,130),color,1.9);
    const pt=point(n,(i?read.y:read.x)/p.radius);
    dot(pt,5,"white");dot(pt,3.3,color);
  });
}

export function helixScene(lab) {
  const p=lab.scene.input.helix;
  const canvas=element("canvas"), tools=element("div",undefined,"stage-tools");
  canvas.tabIndex=0;
  canvas.setAttribute("role","img");
  canvas.setAttribute("aria-label","空间轨迹、xy 投影与横向分量。拖动或按方向键转动视角，Home 恢复空间视角。");
  canvas.style.cssText="display:block;width:100%;touch-action:none;cursor:grab;outline-offset:-3px";
  tools.style.cssText="position:static;padding:8px 10px;border-top:1px solid #dbe5e4";
  let camera={...base}, drag, lastRead, widget;
  const presets=[];
  function draw() {
    if (!lastRead) return;
    const width=canvas.clientWidth;
    if (!width)return;
    // The host fits the available height after laying out controls. Use the
    // actual CSS box, not an assumed aspect ratio, for equal x and y scales.
    const minimum=width<490?415:302;
    if (canvas.dataset.minHeight!==String(minimum)) {
      canvas.dataset.minHeight=String(minimum);
      canvas.style.minHeight=minimum+"px";
      const metrics=lab.stage.parentElement?.querySelector(".metrics");
      if(metrics)metrics.style.gridTemplateColumns="repeat("+(width<490?2:4)+", minmax(0, 1fr))";
    }
    const height=canvas.clientHeight;
    const dpi=bound(window.devicePixelRatio||1,1,2);
    if(canvas.width!==Math.round(width*dpi)||canvas.height!==Math.round(height*dpi)) {
      canvas.width=Math.round(width*dpi);canvas.height=Math.round(height*dpi);
    }
    const ctx=canvas.getContext("2d");
    ctx.setTransform(dpi,0,0,dpi,0,0);
    chart(ctx,width,height,p,camera,lab.state.turn,lastRead);
    presets.forEach(([button,target])=>button.setAttribute("aria-pressed",String(
      target.azimuth===camera.azimuth && target.elevation===camera.elevation && target.roll===camera.roll
    )));
  }
  function turnCamera(pose) {
    widget.stop();camera={...pose};draw();
  }
  canvas.addEventListener("pointerdown",e=>{
    if (!e.isPrimary||e.button!==0)return;
    widget.stop();canvas.focus({preventScroll:true});
    canvas.setPointerCapture(e.pointerId);canvas.style.cursor="grabbing";
    drag={x:e.clientX,y:e.clientY,start:camera};
  });
  canvas.addEventListener("pointermove",e=>{
    if (!drag||!canvas.hasPointerCapture(e.pointerId))return;
    const {start,x,y}=drag;
    camera={...start,azimuth:start.azimuth+(e.clientX-x)*.52,elevation:bound(start.elevation+(e.clientY-y)*.45,-90,90)};
    draw();
  });
  canvas.addEventListener("lostpointercapture",()=>{drag=null;canvas.style.cursor="grab";});
  canvas.addEventListener("keydown",e=>{
    const directions={ArrowUp:[0,6],ArrowDown:[0,-6],ArrowLeft:[-6,0],ArrowRight:[6,0]};
    if (e.key==="Home") { e.preventDefault();turnCamera(base);return; }
    if (!Object.hasOwn(directions,e.key))return;
    e.preventDefault();
    const [x,y]=directions[e.key];
    turnCamera({...camera,azimuth:camera.azimuth+x,elevation:bound(camera.elevation+y,-90,90)});
  });
  widget=scanScene(lab,{
    play:"播放",seconds:13,tolerance:1e-8,
    mount(stage) {
      stage.dataset.canvas="";
      stage.append(canvas,tools);
      for(const [label,pose] of views)presets.push([lab.button(label,()=>turnCamera(pose),false,tools),pose]);
      const hint=element("span","拖动或用方向键转动");
      hint.style.cssText="margin-left:auto;color:#5a737c;font-size:12px";
      tools.append(hint);
      new ResizeObserver(draw).observe(canvas);
      return (_,read)=>{lastRead=read;draw();};
    },
    extras(move) {
      lab.button("上一步",()=>move(lab.state.turn-1/32));
      lab.button("下一步",()=>move(lab.state.turn+1/32));
    },
    caption(n,r) {
      return "从 +z 看"+(p.sign<0?"顺时针":"逆时针")+" · "+fmt(n)+" 圈，经过 "+fmt(r.time)+" s，轴移 "+
        fmt(r.z)+" "+p.unit+"。"+(p.pitch?"一圈的轴向距离就是螺距。":"轴向速度为零，轨迹是圆。");
    },
  });
  const reset=widget.reset;
  widget.reset=()=>{camera={...base};reset();};
  return widget;
}
