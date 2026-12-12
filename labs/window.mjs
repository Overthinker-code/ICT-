const deg=Math.PI/180;
const clamp=(value,min,max)=>Math.min(max,Math.max(min,value));
const fmt=(value,digits=2)=>String(Number(value.toFixed(digits)));

// θ is measured from the upward normal at the observer. Trace the incoming
// path backwards, across a plane interface into air (n_air = 1). At equality
// the grazing direction is a limit, not a propagating ray from above.
export function windowReadings({depth,index,angle}){
  const critical=Math.asin(1/index)/deg;
  const edge=Math.abs(angle-critical)<1e-10;
  const reflected=Number(!edge&&angle>critical);
  const radius=depth/Math.sqrt(index*index-1);
  return {critical,aperture:2*critical,radius,
    ...(!reflected&&{skyAngle:edge?90:Math.asin(Math.min(1,index*Math.sin(angle*deg)))/deg}),
    reflected};
}

export function windowPreset(key,s){
  const {critical}=windowReadings(s);
  if(key==="window")return {angle:critical*.58};
  if(key==="edge")return {angle:critical};
  if(key==="reflection")return {angle:Math.min(critical+13,79)};
  if(key==="depth")return {depth:s.depth>4?s.depth/2:s.depth*2};
  return {};
}

export function windowLayout(w,h){
  const wide=w>=466&&h<=w*.65;
  const size=wide?Math.min(w*.433,h):Math.min(w*.68,h*.49);
  const top=wide?0:size;
  const x=wide?size:0;
  return {sky:{x:wide?size/2:w/2,y:wide?h/2:size/2,r:size*.447-3,size},
    side:{x,y:top,width:w-x,height:h-top}};
}

// Keep the cross-section isotropic. At a very oblique angle, zoom it out
// rather than clipping the ray or changing the apparent refraction angle.
// A continuous piecewise horizontal map keeps the grab always invertible.
export function windowSection(side,s){
  const {width:w,height:h}=side;
  const {critical}=windowReadings(s);
  const cx=w/2,surface=h*.355,room=w/2-9;
  // A depth change from 2 to 4 metres doubles both legs in a water
  // section. Zoom only when a large or very small triangle cannot fit.
  const roomY=(h-surface-35)*.975;
  const fixed=Math.min(roomY,room*.63*Math.sqrt(1.333**2-1))*s.depth/4;
  const maxDepth=Math.min(roomY,room*.63/Math.tan(critical*deg));
  const base=Math.min(maxDepth,Math.max(28,fixed));
  const cut=room*.65,limit=room*.843;
  const cutoff=Math.atan(cut/base)/deg;
  const offset=s.angle<=cutoff?base*Math.tan(s.angle*deg):cut+(s.angle-cutoff)*(limit-cut)/(82-cutoff);
  const px=s.angle<=cutoff?base:offset/Math.tan(s.angle*deg);
  const angleAt=distance=>distance<=cut?Math.atan(distance/base)/deg:
    clamp(cutoff+(distance-cut)*(82-cutoff)/(limit-cut),0,82);
  return {cx,surface,px,offset,angleAt,zoom:Math.abs(px-fixed)>.001};
}

function gradient(c,x,y,y2,stops){
  const g=c.createLinearGradient(x,y,x,y2);
  stops.forEach((color,i)=>g.addColorStop(i/(stops.length-1),color));
  return g;
}
function stroke(c,color,weight=1){
  c.lineWidth=weight;c.strokeStyle=color;c.stroke();
}
function path(c,points,color,weight=1,dash=[]){
  c.beginPath();
  for(const [x,y] of points)c.lineTo(x,y);
  c.setLineDash(dash);stroke(c,color,weight);c.setLineDash([]);
}
function dot(c,x,y,r,fill,edge,weight){
  c.beginPath();c.arc(x,y,r,0,Math.PI*2);
  if(fill){c.fillStyle=fill;c.fill();}
  if(edge)stroke(c,edge,weight);
}
function label(c,text,x,y,color,size=12,weight=600,align="center"){
  c.fillStyle=color;c.textBaseline="middle";c.textAlign=align;
  c.font=weight+" "+size+"px system-ui, sans-serif";c.fillText(text,x,y);
}
function mark(c,x,y){
  dot(c,x,y,10,"#ffbc3a42");
  dot(c,x,y,6.5,"#243839","#fff",2);
  dot(c,x,y,3.5,"#ffbd35");
}
function ray(c,from,to,ink){
  const points=[from,to];
  path(c,points,"#61412387",4.5);path(c,points,ink,2.6);
  const x=from[0]*.45+to[0]*.55,y=from[1]*.45+to[1]*.55;
  const distance=Math.hypot(to[0]-from[0],to[1]-from[1]);
  if(distance<26)return;
  c.save();c.translate(x,y);c.rotate(Math.atan2(to[1]-from[1],to[0]-from[0]));
  c.beginPath();c.moveTo(6,0);c.lineTo(-4,-4.8);c.lineTo(-4,4.8);c.closePath();
  c.fillStyle=ink;c.fill();stroke(c,"#754107",.8);c.restore();
}
function fish(c,x,y,len,rotation){
  c.save();c.translate(x,y);c.rotate(rotation);c.scale(len,len);
  c.beginPath();c.moveTo(.5,0);c.quadraticCurveTo(.2,-.32,-.23,-.04);
  c.lineTo(-.49,-.17);c.lineTo(-.45,0);c.lineTo(-.49,.17);c.lineTo(-.23,.04);
  c.quadraticCurveTo(.2,.32,.5,0);c.fillStyle="#073f50d6";c.fill();
  dot(c,.31,-.018,.025,"#d4ebdf");c.restore();
}
function skyDome(c,sky,s,m){
  const {x,y,r}=sky;
  const edge=r*m.critical/90;
  const bearing=s.bearing*deg;
  c.save();c.translate(x,y);
  const sea=c.createRadialGradient(0,0,edge,0,0,r);
  sea.addColorStop(0,"#378b91");sea.addColorStop(.62,"#175969");sea.addColorStop(1,"#0e3e52");
  dot(c,0,0,r,sea,"#548999",1);c.clip();
  // The annulus is underwater scenery reflected by the free surface.
  for(let i=0;i<96;i++){
    const a=(i*.723)%6.28,d=edge+(r-edge)*((i*13)%37)/37;
    c.beginPath();c.arc(0,0,d,a,a+.04+(i%7)*.018);
    stroke(c,i%3?"#9ff8e619":"#001a3f25",i%6+1);
  }
  for(const [angle,fraction,length] of [[2.3,.49,.29],[1.8,.7,.17],[4.3,.44,.24],[4.7,.7,.18],[.79,.57,.29]]){
    const d=edge+(r-edge)*fraction;
    fish(c,d*Math.cos(angle),d*Math.sin(angle),r*length,angle-Math.PI/2);
  }
  const skyRadius=angle=>r*Math.asin(Math.sin(angle*deg)/s.index)/deg/90;
  const fill=c.createRadialGradient(0,0,0,0,0,edge);
  fill.addColorStop(0,"#2884cb");fill.addColorStop(.66,"#67c8f0");fill.addColorStop(.96,"#eafbf9");fill.addColorStop(1,"#ffeac6");
  dot(c,0,0,edge,fill);
  c.save();c.clip();
  const sx=-skyRadius(34)*.64,sy=-skyRadius(34)*.77;
  const glow=c.createRadialGradient(sx,sy,edge*.1,sx,sy,edge*.45);
  glow.addColorStop(0,"#fff3adce");glow.addColorStop(1,"#fff6c400");
  dot(c,sx,sy,edge*.45,glow);dot(c,sx,sy,edge*.104,"#fffde9");
  for(const [az,alt,size] of [[.67,44,.29],[-.49,53,.22],[2.56,62,.23],[1.81,35,.14]]){
    const d=skyRadius(alt);
    c.save();c.translate(Math.cos(az)*d,Math.sin(az)*d);c.rotate(az-Math.PI/2);
    for(const [dx,dy,k] of [[-.53,.05,.28],[.02,-.02,.42],[.47,.09,.3]]){
      c.beginPath();c.ellipse(dx*size*edge,dy*size*edge,size*k*edge*1.52,size*k*edge*.71,0,0,2*Math.PI);
      c.fillStyle="#ffffffcd";c.fill();
    }
    c.restore();
  }
  // Distant features are projected by their actual sky angle, compressing
  // toward the horizon as its rays become nearly parallel to the surface.
  for(let i=0;i<152;i++){
    const az=i*Math.PI/76;
    const alt=76+Math.sin(az*4)*6+Math.cos(az*7)*4+Math.sin(az*13)*2;
    const d=skyRadius(alt);
    c.beginPath();c.arc(0,0,(edge+d)/2,az,az+.05);
    stroke(c,"#305f68",Math.max(.9,edge-d));
  }
  c.restore();dot(c,0,0,edge,null,"#ecfff6",1.8);
  const ux=Math.cos(bearing),uy=Math.sin(bearing);
  const dx=ux*r,dy=uy*r;
  path(c,[[-dx,-dy],[dx,dy]],"#fbfffc8c",1,[3,4]);
  const px=dx*s.angle/90,py=dy*s.angle/90;
  path(c,[[0,0],[px,py]],"#182e42ac",4);
  path(c,[[0,0],[px,py]],"#ffcf62",2.3);
  dot(c,0,0,3.4,"#f8fcff","#21475a");
  mark(c,px,py);c.restore();
}

function section(c,side,s,m){
  const {width:w,height:h}=side;
  const {cx,surface:y,px,offset,zoom}=windowSection(side,s);
  const eyeY=y+px,sideSign=Math.cos(s.bearing*deg)<-1e-8?-1:1;
  const hit=cx+sideSign*offset;
  const edge=px*Math.tan(m.critical*deg);
  const floor=h-28,air=m.skyAngle;
  c.save();c.translate(side.x,side.y);
  c.beginPath();c.rect(0,0,w,h);c.clip();
  c.fillStyle=gradient(c,0,0,y,["#9cd4ec","#effbff","#fff7de"]);c.fillRect(0,0,w,y);
  c.fillStyle=gradient(c,0,y,h,["#21828c","#155c71","#0a354a"]);c.fillRect(0,y,w,h-y);
  for(let i=0;i<40;i++){
    const a=(i*97)%w,b=y+((i*71)%(h-y));
    path(c,[[a,b],[a+6+i%17,b]],"#cceef622",1.2);
  }
  c.beginPath();c.moveTo(cx-edge,y);c.lineTo(cx,eyeY);c.lineTo(cx+edge,y);
  c.fillStyle="#b3feeb42";c.fill();
  path(c,[[0,y],[w,y]],"#effff8",1.4);
  path(c,[[cx-edge,y],[cx,eyeY],[cx+edge,y]],"#c7f5ed",1.4,[4,4]);
  path(c,[[cx,y-11],[cx,eyeY]],"#e6ffffbb",1.35,[3,4]);
  path(c,[[cx-edge,y],[cx+edge,y]],"#00655d",3.5);
  for(const x of [cx-edge,cx+edge])dot(c,x,y,3.3,"#00645d","#fff");
  // Mark the radius on the unselected side, clear of the incoming ray.
  const away=cx-sideSign*edge;
  path(c,[[away,y-5],[away,y-10],[cx,y-10],[cx,y-5]],"#14625c",1.3);
  const radiusCenter=cx-sideSign*Math.max(edge/2,43);
  label(c,"r = "+fmt(m.radius,2)+" m",radiusCenter,y-21,"#135952",11.5,650);
  const tint=m.reflected?"#ffb471":"#ffd765";
  const phi=(m.reflected?s.angle:air)*deg;
  const len=Math.min((w/2-offset-5)/Math.max(Math.sin(phi),1e-9),
    (m.reflected?floor-y:y-29)/Math.max(Math.cos(phi),1e-9));
  const source=[hit+sideSign*len*Math.sin(phi),y+(m.reflected?1:-1)*len*Math.cos(phi)];
  path(c,[[hit,28],[hit,floor]],"#123e5140",1.5,[4,4]);
  path(c,[[hit,y+4],[hit,floor]],"#e3fffda6",1.3,[4,4]);
  ray(c,source,[hit,y],tint);ray(c,[hit,y],[cx,eyeY],tint);
  if(m.reflected)dot(c,...source,3.4,"#ffc083","#fff");
  else if(air!==90)dot(c,...source,4.1,"#f49027","#fff");
  const rad=Math.min(px*.48,29);
  if(s.angle>2){
    c.beginPath();c.arc(cx,eyeY,rad,-Math.PI/2,-Math.PI/2+sideSign*s.angle*deg,sideSign<0);stroke(c,"#fff9ce",1.8);
  }
  // Draw the pupil toward the chosen line of sight.
  c.beginPath();c.ellipse(cx,eyeY,11,7,0,0,Math.PI*2);c.fillStyle="white";c.fill();
  dot(c,cx+sideSign*3*Math.sin(s.angle*deg),eyeY-2*Math.cos(s.angle*deg),4.6,"#194758");
  mark(c,hit,y);
  label(c,"竖直剖面",12,14,"#193e50",12,650,"left");
  label(c,(zoom?"自动缩放 · ":"")+"深 "+fmt(s.depth,3)+" m",w-12,14,"#193e50",11.5,550,"right");
  label(c,"水下 "+fmt(s.angle,2)+"°",12,h-14,"#fff5cf",12,650,"left");
  label(c,m.reflected?"水下反射":air===90?"天际线":("空气 "+fmt(air,2)+"°"),w-12,h-14,"#deefff",12,550,"right");
  c.restore();
}

const appearance=`
[data-kind=windowLab] .stage{padding:0;gap:0;overflow:hidden;background:#103348;border-color:#cbdddc}
[data-kind=windowLab] .stage canvas{height:clamp(226px,min(43vw,47vh),365px);touch-action:none;cursor:crosshair}
[data-kind=windowLab] .stage canvas:active{cursor:grabbing}
[data-kind=windowLab] .metrics{grid-template-columns:repeat(3,minmax(0,1fr))}
[data-kind=windowLab] .measure:nth-child(n+4){display:none}
[data-kind=windowLab] .measure{font-variant-numeric:tabular-nums}
[data-kind=windowLab] .status{font-size:13px;min-height:3.2em;line-height:1.55}
[data-kind=windowLab] .toolbar{gap:6px}
[data-kind=windowLab] .window-note{margin:0;font-size:11.5px;color:#547177}
@media(max-width:505px){
  [data-kind=windowLab] .stage canvas{height:clamp(360px,min(129vw,57vh),453px)}
  [data-kind=windowLab] .toolbar{gap:4px}
  [data-kind=windowLab] .toolbar button{font-size:12px;min-height:34px;padding:4px 7px}
}
@media(max-width:400px){
  [data-kind=windowLab] .controls{grid-template-columns:repeat(2,minmax(0,1fr))}
}
`;

export function windowLab(lab){
  const {stage,state,button,control,scene,set}=lab;
  const style=document.createElement("style"),holder=document.createElement("div"),note=document.createElement("p");
  style.textContent=appearance;stage.append(style,holder);
  note.className="window-note";
  note.textContent="圆心是正上方，白圈是天空边缘，最外沿是水平方向。按水下偏角等距投影。拖动圆盘或剖面上的金点，切换观察方向。";
  stage.closest("main").append(note);
  const draw=lab.canvasView(holder,(c,w,h,{s,m})=>{
    if(w<100||h<120)return;
    c.save();c.lineJoin=c.lineCap="round";
    c.fillStyle=gradient(c,0,0,h,["#173e51","#0c293a"]);c.fillRect(0,0,w,h);
    const {sky,side}=windowLayout(w,h);
    skyDome(c,sky,s,m);
    section(c,side,s,m);
    label(c,"水下仰视",10,14,"#e7fbff",12,600,"left");
    label(c,m.reflected?"倒影":m.skyAngle===90?"窗缘":"窗内",(side.x||w)-10,14,"#ffe69a",12,650,"right");
    c.restore();
  });
  const canvas=holder.querySelector("canvas");
  canvas.tabIndex=0;
  canvas.setAttribute("aria-label","水下圆窗及入眼光路。向上、向下调整水下偏角，向左、向右转动方位，按 Home 定位窗缘。");
  let frame=0,pointer=null,lastReport=0;
  function stop(){
    const active=frame||pointer;
    cancelAnimationFrame(frame);frame=0;pointer=null;
    scan.textContent="扫过窗缘";
    if(active)set({});
  }
  function pick(patch){
    stop();set(patch);
  }
  const scan=button("扫过窗缘",()=>{
    if(frame){stop();return;}
    const target=windowPreset("reflection",state).angle;
    const edge=windowPreset("edge",state).angle;
    if(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches){
      pick({angle:edge});return;
    }
    stop();scan.textContent="暂停";
    let last=0,time=0;
    function tick(now){
      if(last)time+=Math.min(.07,(now-last)/1000);
      last=now;
      const u=clamp(time/3.5,0,1),v=clamp((time-4.65)/2,0,1);
      const smooth=x=>x*x*(3-2*x);
      const angle=edge*smooth(u)+(target-edge)*smooth(v);
      const send=now-lastReport>150;
      if(send)lastReport=now;
      set({angle},send);
      if(time>=6.65)stop();else frame=requestAnimationFrame(tick);
    }
    frame=requestAnimationFrame(tick);
  },true);
  button("正对窗缘",()=>pick(windowPreset("edge",state)));
  button("看倒影",()=>pick(windowPreset("reflection",state)));
  const depthButton=button("深度加倍",()=>pick(windowPreset("depth",state)));
  control("angle","水下偏角",0,82,.1,"°");
  control("depth","眼睛深度",.25,8,.05," m");
  control("index","液体折射率",1.1,1.8,.001);
  function choose(e,begin=false){
    const b=canvas.getBoundingClientRect(),x=e.clientX-b.left,y=e.clientY-b.top;
    const {sky,side}=windowLayout(b.width,b.height);
    if(begin){
      const fromSky=side.y?y<side.y:x<side.x;
      if(fromSky&&Math.hypot(x-sky.x,y-sky.y)>sky.r+12)return;
      stop();
      const section=windowSection(side,state);
      const az=state.bearing*deg;
      const sx=fromSky ? sky.x+sky.r*state.angle/90*Math.cos(az)
        : side.x+section.cx+(Math.cos(az)<-1e-8?-1:1)*section.offset;
      const sy=fromSky ? sky.y+sky.r*state.angle/90*Math.sin(az) : side.y+section.surface;
      const near=Math.hypot(x-sx,y-sy)<9;
      pointer={id:e.pointerId,fromSky,dx:near?sx-x:0,dy:near?sy-y:0};
      canvas.setPointerCapture(e.pointerId);
      if(near)return;
    }
    if(pointer?.id!==e.pointerId)return;
    let angle,bearing=state.bearing;
    if(pointer.fromSky){
      const dx=x+pointer.dx-sky.x,dy=y+pointer.dy-sky.y;
      const r=Math.hypot(dx,dy);
      if(r>=2)bearing=(Math.atan2(dy,dx)/deg+360)%360;
      angle=r<2?0:90*r/sky.r;
    }else{
      const section=windowSection(side,state);
      const dx=x+pointer.dx-side.x-section.cx;
      angle=section.angleAt(Math.abs(dx));
      if(Math.abs(dx)>1)bearing=dx<0?180:0;
    }
    const edge=windowReadings(state).critical;
    angle=Math.abs(angle-edge)<.83 ? edge : clamp(angle,0,82);
    const now=performance.now(),send=begin||now-lastReport>90;
    if(send)lastReport=now;
    set({angle,bearing},send);
  }
  canvas.onpointerdown=e=>{if(e.button===0&&e.isPrimary)choose(e,true);};
  canvas.onpointermove=e=>{if(pointer)choose(e);};
  canvas.onlostpointercapture=canvas.onpointerup=canvas.onpointercancel=e=>{
    if(pointer?.id===e.pointerId)stop();
  };
  canvas.onkeydown=e=>{
    const amount=e.shiftKey?5:1;
    if(e.key==="Home")pick(windowPreset("edge",state));
    else if(e.key==="ArrowUp"||e.key==="ArrowDown")pick({angle:clamp(state.angle+(e.key==="ArrowUp"?-1:1)*amount,0,82)});
    else if(e.key==="ArrowLeft"||e.key==="ArrowRight")pick({bearing:(state.bearing+(e.key==="ArrowRight"?1:-1)*amount+360)%360});
    else return;
    e.preventDefault();
  };
  return {
    stop,
    render(s){
      const m=windowReadings(s);
      const info=m.reflected?"窗外发生全反射。水下的光在水面转向，倒影落进眼睛。":
        m.skyAngle===90?"正对窗缘。来自地平线的极限光线沿水面掠过，这是天空能达到的最大偏角。":
        "窗内能看见天空。拖动金点靠近白圈，空气侧光线会越来越贴近水面。";
      const text=info+" 角度从竖直方向量起。";
      if(lab.status.textContent!==text)lab.status.textContent=text;
      const depthLabel=s.depth>4?"深度减半":"深度加倍";
      if(depthButton.textContent!==depthLabel)depthButton.textContent=depthLabel;
      draw({s,m});
      return m;
    },
    cues:{
      window:()=>windowPreset("window",state),
      edge:()=>windowPreset("edge",state),
      reflection:()=>windowPreset("reflection",state),
      depth:()=>windowPreset("depth",scene.defaults)
    }
  };
}
