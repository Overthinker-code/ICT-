import { dragOnCanvas } from "./experiments.mjs";

// Circular orbits at mean distances in km, spherical bodies and a finite Sun.
// The line of nodes is fixed for one illustration, not a monthly predictor.
// https://eclipse.gsfc.nasa.gov/help/moonorbit.html
export const lunarInclination=5.145;
const earth=6371, moon=1737.4, sun=695700, solarDistance=149597870.7, lunarDistance=384400;
const rad=Math.PI/180;
const wrap=angle=>(angle%360+360)%360;
const rounded=(x,places=3)=>Number(x.toFixed(places));
function latitudeAt(angle,node,inclination) {
  return Math.atan(Math.sin((angle-node)*rad)*Math.tan(inclination*rad));
}

// At opposition choose a node offset with the Moon's centre on the
// requested shadow boundary. Never change a user-specified inclination.
export function lunarContactNode(inclination,boundary) {
  const reference=eclipseReading({elongation:180,inclination,node:0});
  const latitude=Math.asin(reference[boundary]/lunarDistance);
  const value=Math.tan(latitude)/Math.tan(inclination*rad);
  return value>=0 && value<=1 ? rounded(Math.asin(value)/rad,3):null;
}

export function eclipseReading({elongation,inclination=lunarInclination,node=0}) {
  // x points toward the Sun. The signed angle is ecliptic longitude from
  // the Sun, not the Moon's true angular separation from it on the sky.
  const angle=wrap(elongation), beta=latitudeAt(angle,node,inclination);
  const x=lunarDistance*Math.cos(beta)*Math.cos(angle*rad);
  const y=lunarDistance*Math.cos(beta)*Math.sin(angle*rad);
  const z=lunarDistance*Math.sin(beta);
  const solar=x>=0;
  const source=solar?moon:earth, target=solar?earth:moon;
  const length=solar?Math.hypot(solarDistance-x,y,z):solarDistance;
  // Distance to the perpendicular plane through the receiving body's centre.
  const along=solar?(solarDistance*x-lunarDistance*lunarDistance)/length:-x;
  const factor=solar?solarDistance/length:1;
  const dx=factor*y,dy=factor*z;
  const offset=Math.hypot(dx,dy);
  const sinOuter=(sun+source)/length, sinInner=(sun-source)/length;
  const cosOuter=Math.sqrt(1-sinOuter**2),cosInner=Math.sqrt(1-sinInner**2);
  const penumbra=(source+along*sinOuter)/cosOuter;
  const umbra=(source-along*sinInner)/cosInner;
  // Distances to tangent rays, rather than a hard-coded tolerance in degrees.
  const enters=along>0 && (offset-penumbra)*cosOuter<target;
  const edge=(offset-umbra)*cosInner;
  const event=!enters?null:solar?"日食":edge<=-target?"月全食":edge<target?"月偏食":"半影月食";
  const longitudeGap=Math.min(angle,360-angle,Math.abs(180-angle));
  const phase=angle===0?"新月":angle<90?"蛾眉月":angle===90?"上弦月":angle<180?"盈凸月":
    angle===180?"满月":angle<270?"亏凸月":angle===270?"下弦月":"残月";
  return {solar,phase,event,longitudeGap,latitude:rounded(beta/rad,6),offset,dx,dy,penumbra,umbra,target,
    illuminated:rounded((1-x/lunarDistance)*50,3)};
}

const teal="#056e64",ink="#203b43",sub="#516c76",amber="#af6113",night="#27425c";
function dot(c,x,y,r,fill,stroke,width=1) {
  c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fillStyle=fill;c.fill();
  if(stroke){c.lineWidth=width;c.strokeStyle=stroke;c.stroke();}
}
function line(c,x,y,ex,ey,color,width=1,dash=[]) {
  c.beginPath();c.moveTo(x,y);c.lineTo(ex,ey);c.strokeStyle=color;c.lineWidth=width;
  c.setLineDash(dash);c.stroke();c.setLineDash([]);
}
function text(c,content,x,y,color=ink,size=12,weight=550) {
  c.textAlign="center";c.textBaseline="middle";c.fillStyle=color;
  c.font=weight+" "+size+"px system-ui,sans-serif";c.fillText(content,x,y);
}
function nightSky(c) {
  return c.canvas?.ownerDocument?.documentElement?.dataset.look==="mist";
}
function planet(c,x,y,r,half) {
  c.save();c.translate(x,y);c.scale(r,r);
  dot(c,0,0,1,"#81c3d3");c.clip();
  c.fillStyle="#70ab91";
  c.fill(new Path2D("M-.92 -.52L-.56 -.88L-.04 -.75L-.12 -.49L-.43 -.34L-.31 -.12L-.44 .13L-.27 .43L-.54 .81L-.65 .4L-.62 .04L-.92 -.13Z M.22 -.68L.34 -.82L.84 -.71L1.1 -.25L.66 -.3L.46 -.06L.24 -.31L-.06 -.37ZM.19 -.15L.52 -.08L.62 .08L.32 .57L.19 .32L.05 .12ZM.66 .38L1 .3L.9 .72L.49 .56Z"));
  if(nightSky(c)){
    const relief=c.createRadialGradient(.5,-.32,.1,.1,0,1.06);
    relief.addColorStop(0,"#fffffa47");relief.addColorStop(.72,"#00669e37");
    relief.addColorStop(.95,"#053d71a6");relief.addColorStop(1,"#abffffd7");
    c.fillStyle=relief;c.fillRect(-1,-1,2,2);
  }
  if(half){c.beginPath();c.arc(0,0,1,Math.PI/2,Math.PI*1.5);c.fillStyle="#0f354aab";c.fill();}
  c.restore();
}
function solarDisc(c,x,y,r) {
  const flare=c.createRadialGradient(x,y,0,x,y,r*1.5);
  flare.addColorStop(0,"#ffc343");flare.addColorStop(1,"#ffd56f00");
  dot(c,x,y,r*1.5,flare);
  const fire=c.createLinearGradient(x,y-r,x,y+r);
  fire.addColorStop(0,"#ffe9a0");fire.addColorStop(1,"#f5ad31");
  dot(c,x,y,r,fire,"#d39828");
}

export function eclipseLayout(w,h) {
  const split=.55*w,x=split*.427,y=(h-72)*.5;
  const r=Math.max(28,Math.min(.265*split,y-50));
  const handle=Math.min(17,r*.33);
  return {x,y,r,split,handle,small:w<435};
}
function top(c,h,layout,state,reading) {
  const {split,x,y,r,handle,small}=layout;
  const dark=nightSky(c);
  const phase=state.elongation*rad,n=state.node*rad;
  const mx=x+r*Math.cos(phase),my=y-r*Math.sin(phase);
  const moonRadius=Math.min(12,Math.max(7,r*.127));
  const solarX=.91*split,solarRadius=Math.min(24,split*.063);
  for(const d of [-1,0,1]) {
    const row=y+d*(r*.4);
    line(c,solarX-solarRadius-3,row,9,row,"#e8bc78",1.1);
    line(c,9,row,14,row-3,"#ce9231");line(c,9,row,14,row+3,"#ce9231");
  }
  solarDisc(c,solarX,y,solarRadius);
  text(c,"太阳",solarX,y+solarRadius+14,dark?"#ffe698":amber,small?10:12);
  // This is a longitude diagram. The second panel resolves out-of-plane motion.
  c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.strokeStyle=dark?"#8ccac9ae":"#8db9b4";c.lineWidth=1.7;c.stroke();
  if(state.inclination>0){
    const dx=(r+handle)*Math.cos(n),dy=-(r+handle)*Math.sin(n);
    line(c,x-dx,y-dy,x+dx,y+dy,dark?"#70bfff":"#1c72b0",1.4,[4,3]);
    dot(c,x+dx,y+dy,6.5,"#276daa","#fff",1.5);
    dot(c,x-dx,y-dy,3,"white","#276daa",1.5);
  }
  line(c,x,y,mx,my,dark?"#85d6ce":"#4e8d84",1.2);
  const earthRadius=Math.min(25,r*.285);
  planet(c,x,y,earthRadius,true);
  if(earthRadius>16)text(c,"地球",x,y,"white",11,680);
  dot(c,mx,my,moonRadius+3.7,"#fff8","#bc7530",1.6);
  dot(c,mx,my,moonRadius,night);
  c.beginPath();c.arc(mx,my,moonRadius,-Math.PI/2,Math.PI/2);c.fillStyle="#ffde9a";c.fill();
  text(c,reading.phase+" · "+(state.inclination?"拖月球或蓝点":"拖动月球"),split/2,16,dark?"#e3f5ff":ink,small?11:13,650);
  // Looking along the node, the tilted orbit projects to a line. The
  // projected Moon uses the same latitude as the shadow test.
  const ox=split/2,oy=h-52,a=state.inclination*rad;
  const orbit=Math.min(101,split*.383);
  line(c,ox-orbit,oy,ox+orbit,oy,dark?"#98b5d7":"#6481a1",1.25,[4,3]);
  line(c,ox-orbit*Math.cos(a),oy+orbit*Math.sin(a),ox+orbit*Math.cos(a),oy-orbit*Math.sin(a),dark?"#72ded2":teal,1.65);
  dot(c,ox,oy,4,dark?"#badeff":night);
  const beta=reading.latitude*rad;
  dot(c,ox+orbit*Math.cos(beta)*Math.sin(phase-n),oy-orbit*Math.sin(beta),5,"#ffcd6f","#a46320",1.2);
  text(c,state.inclination?"侧视 · 倾角 "+state.inclination+"°":"侧视 · 两轨道共面",split/2,h-14,dark?"#88efe1":teal,small?11:12);
}
function phaseDisc(c,cx,cy,r,state,reading) {
  dot(c,cx,cy,r,night);
  c.save();c.translate(cx,cy);
  if(wrap(state.elongation)>180)c.scale(-1,1);
  c.beginPath();c.arc(0,0,r,-Math.PI/2,Math.PI/2);
  for(let i=0;i<=80;i++){
    const a=i*Math.PI/80;
    c.lineTo(r*(1-2*reading.illuminated/100)*Math.sin(a),r*Math.cos(a));
  }
  c.fillStyle="#ffdf9d";c.fill();c.restore();
}

// A perpendicular section through the receiving body. Keep radii and distances
// on the same scale, fitting both the target and the shadow, even on a miss.
function alignment(c,w,h,layout,state,reading) {
  const {split,small}=layout,y=h/2;
  const centre=(split+w)/2,r=Math.min((w-split)/2-12,h/2-38);
  const {solar,offset,dx,dy,penumbra,umbra,event}=reading;
  const apart=reading.longitudeGap>10;
  const heading=apart?"从地球看月相":solar?"月影与地球":"地影与月球";
  text(c,heading,centre,18,ink,small?12:14,650);
  if(apart){
    phaseDisc(c,centre,y,r*.82,state,reading);
    text(c,"远离日地连线",centre,h-17,sub,small?11:12);
    return;
  }
  const fixed=solar?earth:penumbra, moving=solar?penumbra:moon;
  const span=Math.max(fixed,(fixed+offset+moving)/2);
  const scale=r/span, angle=Math.atan2(-dy,dx);
  const cx=centre-(span-fixed)*Math.cos(angle)*scale;
  const cy=y-(span-fixed)*Math.sin(angle)*scale;
  const px=cx+dx*scale,py=cy-dy*scale;
  if(offset>(fixed+moving)*1.1)line(c,cx,cy,px,py,"#8c9ea2",1,[3,3]);
  if(solar){
    planet(c,cx,cy,earth*scale,false);
    dot(c,px,py,penumbra*scale,"#172d4a91","#2e435f",1);
    dot(c,px,py,Math.max(1.1,Math.abs(umbra)*scale),"#172b48");
  } else {
    dot(c,cx,cy,penumbra*scale,"#dce3ea","#aabaca");
    dot(c,cx,cy,umbra*scale,night);
    dot(c,px,py,moon*scale,"#ffdf9d");
    c.save();c.clip();
    dot(c,cx,cy,penumbra*scale,"#795a4444");
    dot(c,cx,cy,umbra*scale,"#3e2b28bb");c.restore();
    dot(c,px,py,moon*scale,"transparent",event==="月全食"?"#f5d9aa":"#9a6a39",1.15);
  }
  text(c,event??"影子错开",centre,h-17,event?amber:sub,small?12:14,680);
}
function paint(c,w,h,state) {
  const layout=eclipseLayout(w,h);
  const reading=eclipseReading(state);
  c.fillStyle="white";c.fillRect(0,0,w,h);
  if(nightSky(c)){
    // Both projections share one geometric layout. Keep the detector
    // on paper so the umbra and penumbra retain their reference colours.
    const {x,y,r,split}=layout;
    const sky=c.createRadialGradient(x,y,0,x,y,Math.max(split,h)*.67);
    sky.addColorStop(0,"#224a63");sky.addColorStop(.55,"#142c48");sky.addColorStop(1,"#0f192e");
    c.fillStyle=sky;c.fillRect(0,0,split,h);
    c.beginPath();
    for(let i=1;i<116;i++){
      const u=split*((i*.754877666)%1),v=34+(h-120)*((i*.56984029)%1);
      if(Math.abs(Math.hypot(u-x,v-y)-r)>4)c.rect(u,v,i%7?1:1.6,i%7?1:1.6);
    }
    c.fillStyle="#b7deff64";c.fill();
    line(c,14,h-80,split-14,h-80,"#c4eaff36");
    const sheet=c.createLinearGradient(split,0,w,h);
    sheet.addColorStop(0,"#fff");sheet.addColorStop(1,"#ebf2fa");
    c.fillStyle=sheet;c.fillRect(split,0,w-split,h);
  }
  line(c,layout.split,10,layout.split,h-10,"#e0e9e8");
  top(c,h,layout,state,reading);alignment(c,w,h,layout,state,reading);
}

export function eclipses(lab) {
  const draw=lab.canvasView(lab.stage,paint);
  lab.stage.ownerDocument?.defaultView?.addEventListener("huiyu:repaint",()=>draw(lab.state));
  const initial=lab.scene.defaults;
  const at=(elongation,node,inclination=lunarInclination)=>({elongation,node,inclination});
  const cues={initial:()=>initial,solar:()=>at(0,0),lunar:()=>at(180,0),
    quarter:()=>at(90,90),
    missSolar:()=>at(0,90),missLunar:()=>at(180,90),flat:()=>at(initial.elongation,90,0),
    partial:()=>at(180,lunarContactNode(lunarInclination,"umbra")),
    penumbral:()=>at(180,lunarContactNode(lunarInclination,"penumbra"))};
  const rail=document.createElement("div"),style=document.createElement("style");
  style.textContent=`
    [data-kind=eclipses]{gap:9px}
    [data-kind=eclipses] .stage canvas{min-height:272px}
    [data-kind=eclipses] .metrics{grid-template-columns:repeat(3,minmax(0,1fr))}
    [data-kind=eclipses] .status{font-size:12px}
    [data-kind=eclipses] .eclipse-rail{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:5px}
    .eclipse-rail button{padding-inline:2px}
    @media(max-height:560px){
      [data-kind=eclipses]{gap:5px}
      [data-kind=eclipses] .stage canvas{min-height:250px}
    }
    @media(max-width:450px){
      [data-kind=eclipses] .measure strong{font-size:12px}
      [data-kind=eclipses] .measure{padding-inline:4px}
      .eclipse-rail button{font-size:12px}
    }`;
  rail.className="eclipse-rail";rail.setAttribute("role","group");rail.setAttribute("aria-label","朔望与交点位置");
  lab.stage.after(style,rail);
  const actions=[["新月",()=>({elongation:0})],["满月",()=>({elongation:180})],["交点对齐",()=>({node:0})],["交点错开",()=>({node:90})]];
  const buttons=actions.map(([name,change])=>lab.button(name,()=>{stop();lab.set(change());},false,rail));
  lab.control("elongation","从新月起",0,360,.05,"°");
  lab.control("inclination","轨道倾角",0,15,.005,"°");
  lab.control("node","交点方向",0,360,.1,"°");
  const stop=lab.animate("月球绕行","elongation",360,()=>{
    const gap=eclipseReading(lab.state).longitudeGap;
    return gap<=2?1.4:gap<10?5:24;
  });
  dragOnCanvas(lab.stage,(x,y,w,h)=>{
    const layout=eclipseLayout(w,h);
    const {x:cx,y:cy,r,handle,split}=layout;
    const d=Math.hypot(x-cx,y-cy);
    if(x>=split||Math.abs(d-r)>handle+14||d<r*.48)return;
    const n=lab.state.node*rad;
    const node=lab.state.inclination>0 && Math.hypot(x-cx-(r+handle)*Math.cos(n),y-cy+(r+handle)*Math.sin(n))<handle*.72;
    stop();
    return (px,py)=>{
      if(Math.hypot(px-cx,py-cy)<r*.4)return;
      const value=wrap(Math.atan2(cy-py,px-cx)/rad);
      const snap=Math.round(value/90)*90;
      lab.set({[node?"node":"elongation"]:wrap(Math.abs(value-snap)<.8?snap:rounded(value,1))});
    };
  });
  return {stop,cues,render(state){
    draw(state);
    const a=wrap(state.elongation),n=state.node%180;
    const selected=[a===0,a===180,n===0,n===90];
    buttons.forEach((button,i)=>{
      button.disabled=i>1 && state.inclination===0;
      button.setAttribute("aria-pressed",String(!button.disabled && selected[i]));
    });
    const {event,solar,latitude,longitudeGap,offset,illuminated}=eclipseReading(state);
    const note=longitudeGap>10?"没有食。亮面比例只看月相，图中北朝上。":
      (solar?"沿阳光看，灰斑是月影。":"沿阳光看，深色为地球本影，浅色为半影。")+
      (event?event+"，亮面占比未扣除遮挡。":solar?"月影没有落在地球上。":"月球没有进入地影。");
    if(lab.status.textContent!==note)lab.status.textContent=note;
    return {latitude:rounded(latitude),separation:Math.round(offset),illuminated:rounded(illuminated,1)};
  }};
}
