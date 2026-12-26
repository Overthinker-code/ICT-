import { readingText } from "./reading-text.mjs";
import {dragOnCanvas} from "./experiments.mjs";

export const rollingObjects={
  sphere:{name:"实心球",k:2/5,fraction:"2/5",color:"#b35a22",light:"#ffc98b",dark:"#893711"},
  disk:{name:"圆盘",k:1/2,fraction:"1/2",color:"#087b70",light:"#79d8c4",dark:"#055047"},
  ring:{name:"圆环",k:1,fraction:"1",color:"#4066b3",light:"#99bbff",dark:"#253f85"},
};
export const rollingControls={
  slopeAngle:["坡角",1,75,.5,"°"],
  slopeLength:["坡长",.1,100,.1," m"],
  wheelRadius:["半径",.005,2,.005," m"],
  accelG:["重力加速度",.5,30,.01," m/s²"],
};
const clamp=(x,a,b)=>Math.max(a,Math.min(x,b));
const tau=2*Math.PI;

// Saved frames already contain both physical coordinates. Pair them only
// on an angle gesture, preserving the *current* drop after any length edit.
// At either end of the length control, stop at the feasible angle instead
// of clipping L independently and silently changing the available energy.
export function rollingAnglePatch(state,angle,input){
  if(input.verticalDrop==null)return {slopeAngle:angle};
  const h=state.slopeLength*Math.sin(state.slopeAngle*Math.PI/180);
  const [,short,long]=rollingControls.slopeLength;
  const [,low,high]=rollingControls.slopeAngle;
  const at=L=>Math.asin(Math.min(1,h/L))*180/Math.PI;
  const slopeAngle=clamp(angle,Math.max(low,at(long)),Math.min(high,at(short)));
  const slopeLength=clamp(h/Math.sin(slopeAngle*Math.PI/180),short,long);
  return {slopeAngle,slopeLength};
}

// The shared clock uses the last finish as 100%. Hold each body at its
// finish-line snapshot; continuing along the next surface is a different model.
export function rollingRaceReadings(state,input){
  const {slopeLength:L,slopeAngle,wheelRadius:R,accelG:g,raceProgress}=state;
  const angle=slopeAngle*Math.PI/180;
  // Insufficient static friction alone supplies no kinetic law. Only an
  // explicitly smooth plane guarantees zero torque after release from rest.
  const smooth=!!input.smooth && state.smooth!==0;
  const bodies=input.bodies.map(id=>{
    const {k,name}=rollingObjects[id];
    const needed=k/(1+k)*Math.tan(angle);
    return {id,k,name:input.labels?.[id]??name,needed,slips:smooth||input.staticFriction!=null && input.staticFriction+1e-12<needed};
  });
  const minFriction=Math.max(...bodies.map(b=>b.needed));
  const blocked=!smooth&&bodies.some(b=>b.slips);
  const verticalDrop=L*Math.sin(angle);
  if(blocked)return {bodies,blocked,minFriction,verticalDrop};
  const pull=g*Math.sin(angle);
  for(const b of bodies){
    b.acceleration=smooth?pull:pull/(1+b.k);
    b.arrival=Math.sqrt(2*L/b.acceleration);
  }
  const last=Math.max(...bodies.map(b=>b.arrival));
  const first=Math.min(...bodies.map(b=>b.arrival));
  const raceTime=last*clamp(raceProgress,0,100)/100;
  for(const b of bodies){
    b.finishProgress=100*b.arrival/last;
    b.arrived=raceTime>=b.arrival-1e-12;
    const t=b.arrived?b.arrival:raceTime;
    b.speed=b.acceleration*t;
    b.distance=b.arrived?L:.5*b.acceleration*t*t;
    b.rotation=smooth?0:b.distance/R;
    b.turns=b.rotation/tau;
    b.omega=smooth?0:b.speed/R;
    b.slips=smooth&&b.speed>0;
    b.contactSpeed=smooth?b.speed:0;
    b.translation=b.speed*b.speed/2;
    b.spin=smooth?0:b.k*b.translation;
    b.potential=(L-b.distance)*pull;
  }
  const distances=bodies.map(b=>b.distance);
  const distanceGap=Math.max(...distances)-Math.min(...distances);
  return {bodies,blocked,smooth,minFriction,first,last,raceTime,arrivalGap:last-first,distanceGap,energy:L*pull,verticalDrop};
}

// Switching hypotheses replays the run from rest at the same physical time.
// If all objects had already arrived in that run, show its final snapshot.
export function surfaceSnapshot(state,input,smooth){
  const now=rollingRaceReadings(state,input);
  const next=rollingRaceReadings({...state,smooth},input);
  return {smooth,raceProgress:clamp(100*now.raceTime/next.last,0,100)};
}

const ink="#183a42",muted="#526d73",amber="#b75a22";
const fmt=x=>Number(x.toPrecision(4));
function compactNumber(x){
  if(x>0 && x<.01)return x.toExponential(x<1e-9?0:1).replace(".0e","e");
  return String(x<1?Number(x.toFixed(x<.1?4:3)):fmt(x));
}
function line(c,x,y,dx,dy,color,lw=1){
  c.strokeStyle=color;c.lineWidth=lw;c.beginPath();c.moveTo(x,y);c.lineTo(dx,dy);c.stroke();
}
function dot(c,x,y,r,fill,stroke,lw=1){
  c.beginPath();c.arc(x,y,r,0,tau);
  if(fill){c.fillStyle=fill;c.fill();}
  if(stroke){c.strokeStyle=stroke;c.lineWidth=lw;c.stroke();}
}
function label(c,str,x,y,align,color,size=12,bold=550){
  c.fillStyle=color;c.textAlign=align;c.textBaseline="middle";
  c.font=bold+" "+size+'px system-ui,"PingFang SC",sans-serif';c.fillText(str,x,y);
}
function body(c,b,x,y,r){
  const {light,color,dark}=rollingObjects[b.id];
  c.save();c.translate(x,y);
  const shadow=c.createRadialGradient(0,r,0,0,r,r);
  shadow.addColorStop(0,"#102f4259");shadow.addColorStop(1,"#102f4200");
  c.save();c.translate(0,r);c.scale(.98,.21);c.translate(0,-r);dot(c,0,r,r,shadow);c.restore();
  const shade=c.createRadialGradient(-.36*r,-.55*r,.02*r,-.07*r,-.15*r,1.17*r);
  shade.addColorStop(0,light);shade.addColorStop(.6,color);shade.addColorStop(1,dark);
  if(b.id==="ring"){
    dot(c,0,0,r*.855,null,shade,r*.29);
    dot(c,0,0,r,null,dark);
    dot(c,0,0,r*.71,null,dark);
    dot(c,0,0,r*.91,null,"#ffffff66",1);
  }else{
    dot(c,0,0,r,shade,dark);
    if(b.id==="disk"){
      dot(c,0,0,.89*r,null,"#ffffff75",1);
      dot(c,0,0,.68*r,null,"#063b3e40",1);
    }
  }
  c.rotate(b.rotation??0);
  if(b.id==="sphere"){
    c.beginPath();c.ellipse(0,0,r*.52,r,-.35,0,tau);
    c.strokeStyle="#ffffff87";c.lineWidth=1.25;c.stroke();
  }
  if(b.id!=="ring"){
    line(c,0,0,0,-.77*r,"#ffffffdc",2);
    dot(c,0,0,.13*r,"#f9fffe",dark);
  }
  const marker=b.id==="ring"?.845:.758;
  dot(c,0,-r*marker,Math.max(2.8,r*.158),"#fff",dark,1.15);
  c.restore();
}

function layout(w,h,s,n){
  const angle=s.slopeAngle*Math.PI/180,co=Math.cos(angle),si=Math.sin(angle);
  // A newly mounted iframe can report a zero-sized canvas before layout.
  // Fit in a safe logical viewport until the first ResizeObserver callback.
  w=Math.max(w,180);
  h=Math.max(h,170);
  const width=w-26,height=h-48,ratio=s.wheelRadius/s.slopeLength;
  // All lanes lie in one rotated frame. Fit the true body size when legible
  // and disclose enlargement for very small objects or long inclines.
  const space=n*10;
  const exact=Math.min((width-space*si)/(co+(2*n*si+2)*ratio),
    (height-space*co)/(si+(2*n*co+2)*ratio));
  const r=clamp(exact*ratio,Math.min(15,height/(n*4)),Math.min(30,height/((n+1)*3.2)));
  const lane=2*r+10,band=n*lane;
  const span=Math.min((width-band*si-2*r)/co,(height-band*co-2*r)/si);
  return {angle,co,si,r,lane,band,span,schematic:Math.abs(r-span*ratio)>.01,
    originX:(w-span*co+band*si)/2,originY:18+(h-span*si-band*co)/2};
}

function drawTrack(c,w,h,s,m){
  const g=layout(w,h,s,m.bodies.length);
  const {angle,r,lane,band,span,originX,originY}=g;
  c.fillStyle="#fff";c.fillRect(0,0,w,h);
  const title=fmt(s.slopeAngle)+"°  ·  坡长 "+fmt(s.slopeLength)+" m";
  label(c,title,14,20,"left",ink,w<350?12:14,650);
  const subtitle=m.blocked?"静摩擦不足":m.smooth?"同速 · 无自转":m.raceTime>0?"位移差 "+compactNumber(m.distanceGap)+" m":"同时释放 · 起点对齐";
  label(c,subtitle,w-14,20,"right",m.blocked?amber:muted,w<350?11:12,600);
  c.save();c.translate(originX,originY);c.rotate(angle);
  const left=-r-3,right=span+r+3;
  c.fillStyle="#dce5e8";c.beginPath();c.roundRect(left,4,right-left,band,6);c.fill();
  const track=c.createLinearGradient(0,0,0,band);
  track.addColorStop(0,"#edf6f5");track.addColorStop(.46,"#f7fafa");track.addColorStop(1,"#e9f0f2");
  c.fillStyle=track;c.beginPath();c.roundRect(left,0,right-left,band,6);c.fill();
  c.strokeStyle="#bdcfce";c.lineWidth=1;c.stroke();
  line(c,0,0,0,band,"#8da6a9",1.4);
  for(let i=1;i<4;i++){
    c.setLineDash([2,4]);line(c,i*span/4,0,i*span/4,band,"#acc0c4",1);c.setLineDash([]);
  }
  const check=band/Math.round(band/4.5);
  for(let i=0;i<Math.round(band/check);i++){
    c.fillStyle="#ffffff";c.fillRect(span,i*check,check*2,check+.35);
    c.fillStyle="#687e82";c.fillRect(span+i%2*check,i*check,check,check+.35);
  }
  for(const [i,b] of m.bodies.entries()){
    const color=rollingObjects[b.id].color;
    const y=i*lane+lane/2;
    const x=span*(b.distance??0)/s.slopeLength;
    line(c,left+3,y+r,right-3,y+r,"#a5babb",1.2);
    for(let j=0;j<=20;j++){
      line(c,span*j/20,y+r+1,span*j/20,y+r+(j%5?3:5),"#779197",.9);
    }
    if(x>0){
      c.fillStyle=color+"17";c.fillRect(0,y-r,x,2*r);
      line(c,0,y+r,x,y+r,color,2.2);
    }
    if(x>r*1.8){
      c.setLineDash([2,3]);dot(c,0,y,r-.5,null,color+"8c");c.setLineDash([]);
    }
    body(c,b,x,y,r);
  }
  c.restore();
  const x=originX+span*g.co-band*g.si,y=originY+span*g.si+band*g.co;
  const arc=Math.min(50,x-10);
  if(arc>15){
    c.setLineDash([4,3]);line(c,x-arc-6,y+4,x,y+4,"#849b9b");c.setLineDash([]);
    c.strokeStyle="#4b726f";c.beginPath();c.arc(x,y+4,arc*.66,Math.PI,Math.PI+angle);c.stroke();
  }
  // Fit a magnified rotational view in the lower-left triangle when it
  // doesn't intersect the inclined plane, including at very steep angles.
  const size=m.bodies.length===2?22:18,step=2*size+7;
  const top=h-18-step*m.bodies.length-16;
  const freeX=originX+left*g.co-(band+5)*g.si;
  const freeY=originY+left*g.si+(band+5)*g.co;
  if(!m.blocked && top>42 && freeX+Math.max(0,top-freeY-10)*g.co/g.si>150 && x-arc>145){
    label(c,"角速度  ·  rad/s",16,top,"left",muted,11);
    for(const [i,b] of m.bodies.entries()){
      const y=top+16+i*step+size;
      body(c,{...b,rotation:b.rotation+angle},16+size,y,size);
      label(c,String(fmt(b.omega)),25+size*2,y,"left",rollingObjects[b.id].color,14,650);
    }
  }
  if(g.schematic)label(c,"轮径示意",w/2,20,"center",muted,10);
}


const styles=
  '[data-kind=rollingRace] .stage{background:white;gap:0;min-width:0;grid-template-columns:minmax(0,1fr)}'+
  '[data-kind=rollingRace] .rr-surface{display:flex;gap:4px;margin:8px auto 0;padding:3px;border-radius:11px;background:#edf4f3}'+
  '[data-kind=rollingRace] .rr-surface button{font-size:12px;border:0;min-height:29px;background:transparent}'+
  '[data-kind=rollingRace] .rr-surface button[aria-pressed=true]{background:#fff;color:#05655a;box-shadow:0 1px 4px #1c4e4321}'+
  '[data-kind=rollingRace] canvas{min-height:245px}'+
  '[data-kind=rollingRace] .toolbar{order:-1}'+
  '[data-kind=rollingRace] .rr-time{display:flex;align-items:center;gap:9px;padding:5px 14px;border-block:1px solid #e3eceb;border-radius:0;background:#fbfdfd;font:550 13px system-ui;color:#275954;font-variant-numeric:tabular-nums}'+
  '[data-kind=rollingRace] .rr-time input{flex:1;min-width:0;margin:0;cursor:ew-resize}'+
  '[data-kind=rollingRace] .rr-time span{flex:none;color:#315652;font-size:12px}'+
  '[data-kind=rollingRace] .rr-time strong{min-width:5.9em;font-size:13px;text-align:right}'+
  '[data-kind=rollingRace] table{width:100%;border-collapse:collapse;table-layout:fixed;text-align:center;font:500 13px system-ui;font-variant-numeric:tabular-nums}'+
  '[data-kind=rollingRace] th{font-size:12px;color:#62777d;font-weight:500}'+
  '[data-kind=rollingRace] th,[data-kind=rollingRace] td{padding:5px 1px}'+
  '[data-kind=rollingRace] th:last-child{width:23%}'+
  '[data-kind=rollingRace] th:first-child{width:16%}'+
  '[data-kind=rollingRace] tbody tr{border-top:1px solid #edf2f2}'+
  '[data-kind=rollingRace] tbody th{font-weight:650;color:var(--race)}'+
  '[data-kind=rollingRace] td button{padding:4px 2px;min-height:29px;color:var(--race);font:inherit;min-width:90%;border:1px solid #d7e3e4;border-radius:7px}'+
  '[data-kind=rollingRace] td button:hover{border-color:var(--race)}'+
  '[data-kind=rollingRace] td button.arrived{color:white;background:var(--race);border-color:var(--race)}'+
  '[data-kind=rollingRace] .rr-share{height:6px;margin:1px 8px 4px;display:flex;background:#e5ecef;border-radius:4px;overflow:hidden}'+
  '[data-kind=rollingRace] .rr-share b{background:#148375}'+
  '[data-kind=rollingRace] .rr-share i{background:#d38835}'+
  '[data-kind=rollingRace] .rr-share+span{font-size:11px}'+
  '[data-kind=rollingRace] .rr-key{display:flex;justify-content:center;align-items:center;gap:10px;color:#637278;font-size:11px;padding:5px 2px 9px;flex-wrap:wrap}'+
  '[data-kind=rollingRace] .rr-key span:before{display:inline-block;content:"";background:var(--key);border-radius:3px;width:10px;height:6px;margin-right:4px;vertical-align:middle}'+
  '[data-kind=rollingRace] .metrics{grid-template-columns:repeat(3,minmax(0,1fr))}'+
  '@media(max-width:480px){[data-kind=rollingRace] th,[data-kind=rollingRace] td{font-size:11px;padding:4px 0}[data-kind=rollingRace] td button{min-width:96%;padding-inline:0}[data-kind=rollingRace] .rr-share{margin-inline:4px}[data-kind=rollingRace] .rr-key{gap:7px}[data-kind=rollingRace] .toolbar button{padding-inline:7px;font-size:12px}}'+
  '@media(max-width:340px){[data-kind=rollingRace] .toolbar{gap:4px}[data-kind=rollingRace] .toolbar button{padding-inline:5px}[data-kind=rollingRace] .toolbar select{width:48px}}';
function element(tag,text,owner,className){
  const e=document.createElement(tag);
  if(text!=null)e.textContent=text;
  if(className)e.className=className;
  owner.append(e);return e;
}

export function rollingRace(lab){
  const {scene,stage,status,state,set,button,control,animate,canvasView}=lab;
  const {input,defaults}=scene;
  element("style",styles,document.head);
  const modes=[];
  if(input.smooth){
    const group=element("div",null,stage,"rr-surface");
    group.setAttribute("role","group");
    group.setAttribute("aria-label","切换斜面条件，比较同一时刻");
    for(const [text,smooth] of [["光滑 · 无摩擦",1],["对照 · 纯滚动",0]]){
      const el=button(text,()=>{stop();set(surfaceSnapshot(state,input,smooth));},false,group);
      modes.push({el,smooth});
    }
  }
  const draw=canvasView(stage,(c,w,h,model)=>drawTrack(c,w,h,state,model));
  const canvas=stage.querySelector("canvas");
  if(input.bodies.length===3)canvas.style.minHeight="275px";
  const timeline=element("label",null,stage,"rr-time control");
  element("span","拖动时间",timeline);
  const slider=element("input",null,timeline);
  Object.assign(slider,{type:"range",min:0,max:100,step:.01});
  slider.setAttribute("aria-label","时间进度");
  const clock=element("strong",null,timeline);
  const table=element("table",null,stage);
  table.setAttribute("aria-label","按赛道顺序比较位移、速度、转数、触线时间及能量");
  const header=element("tr",null,element("thead",null,table));
  for(const title of ["物体","位移 m","速率 m/s","圈数","触线 s","能量分配"])element("th",title,header).scope="col";
  const body=element("tbody",null,table);
  const rows=input.bodies.map((id,i)=>{
    const row=element("tr",null,body);
    row.style.setProperty("--race",rollingObjects[id].color);
    const name=input.labels?.[id]??rollingObjects[id].name;
    element("th",name,row).scope="row";
    const cells=["distance","speed","turns"].map(k=>[element("td",null,row),k]);
    const jump=button("—",()=>{
      const m=rollingRaceReadings(state,input);
      if(!m.blocked)seek(m.bodies[i].finishProgress);
    },false,element("td",null,row));
    jump.setAttribute("aria-label","定位"+name+"触线");
    const share=element("td",null,row);
    const bar=element("div",null,share,"rr-share");
    return {cells,jump,translation:element("b",null,bar),spin:element("i",null,bar),value:element("span",null,share)};
  });
  const keys=element("div",null,stage,"rr-key");
  for(const [title,color] of [["剩余势能","#d6e0e3"],["平动","#148375"],["转动","#d38835"]]){
    element("span",title,keys).style.setProperty("--key",color);
  }
  element("small","百分数为转动占总能量的比例",keys);
  const stop=animate("播放","raceProgress",100,()=>{
    const turns=state.smooth?0:state.slopeLength/(tau*state.wheelRadius);
    return 100/Math.max(7.5,Math.min(30,turns/2));
  },{once:true});
  function seek(progress){stop();set({raceProgress:clamp(progress,0,100)});}
  slider.oninput=()=>seek(slider.valueAsNumber);
  const back=button("回起点",()=>seek(0));
  const first=button("首个触线",()=>{const m=rollingRaceReadings(state,input);seek(100*m.first/m.last);});
  const safe=input.testAngle?button("减小坡角",()=>{stop();set({...defaults,...rollingAnglePatch(defaults,input.testAngle,input),raceProgress:0});}):null;
  for(const [key,args] of Object.entries(rollingControls)){
    if(key==="slopeAngle"&&input.verticalDrop!=null){
      control(key,...args,n=>rollingAnglePatch(state,n,input),"range",undefined,"坡角 · 保持落差");
    }else control(key,...args);
  }
  dragOnCanvas(stage,(x,y,w,h)=>{
    const m=rollingRaceReadings(state,input);
    if(m.blocked)return;
    const g=layout(w,h,state,m.bodies.length);
    const project=(px,py)=>(px-g.originX)*g.co+(py-g.originY)*g.si;
    const along=project(x,y);
    const normal=(y-g.originY)*g.co-(x-g.originX)*g.si;
    if(along<-g.r-5||along>g.span+g.r+5||normal<0||normal>g.band)return;
    const b=m.bodies[clamp(Math.floor(normal/g.lane),0,m.bodies.length-1)];
    const offset=along-b.distance/state.slopeLength*g.span;
    const grab=Math.abs(offset)<=g.r+4?offset:0;
    stop();
    return (px,py)=>{
      const fraction=clamp((project(px,py)-grab)/g.span,0,1);
      set({raceProgress:Math.sqrt(fraction)*b.finishProgress});
    };
  });
  const start=rollingRaceReadings(defaults,input);
  return {
    stop,
    cues:{
      initial:()=>defaults,first:()=>({...defaults,raceProgress:100*start.first/start.last}),
      end:()=>({...defaults,raceProgress:100}),friction:()=>({...defaults,raceProgress:60}),
      boundary:()=>({...defaults,...rollingAnglePatch(defaults,input.testAngle??defaults.slopeAngle,input)}),
      ...(input.smooth?{
        glide:()=>({...defaults,raceProgress:65}),
        contrast:()=>({...defaults,...surfaceSnapshot({...defaults,raceProgress:100},input,0)}),
      }:{}),
    },
    render(s){
      const m=rollingRaceReadings(s,input);
      draw(m);
      for(const {el,smooth} of modes)el.setAttribute("aria-pressed",String(s.smooth===smooth));
      const jumpText=m.smooth?"同时触线":"首个触线";
      if(first.textContent!==jumpText)first.textContent=jumpText;
      slider.disabled=first.disabled=back.disabled=m.blocked;
      stop.setEnabled(!m.blocked);
      if(safe)safe.hidden=!m.blocked;
      slider.value=m.blocked?0:s.raceProgress;
      slider.style.setProperty("--progress",slider.value+"%");
      clock.textContent=m.blocked?"—":readingText(m.raceTime)+" s";
      slider.setAttribute("aria-valuetext",clock.textContent);
      for(const [i,b] of m.bodies.entries()){
        const {cells,jump,translation,spin,value}=rows[i];
        for(const [cell,key] of cells){
          cell.textContent=m.blocked?"—":compactNumber(b[key]);
          cell.title=m.blocked?"":String(fmt(b[key]));
        }
        jump.disabled=m.blocked;
        jump.classList.toggle("arrived",!!b.arrived);
        jump.textContent=m.blocked?"—":compactNumber(b.arrival);
        const t=m.blocked?0:b.translation/m.energy;
        const r=m.blocked?0:b.spin/m.energy;
        translation.style.width=100*t+"%";
        spin.style.width=100*r+"%";
        value.textContent=m.blocked?"—":(100*r).toFixed(1)+"%";
        value.parentElement.title=m.blocked?"纯滚动条件不成立":"平动 "+fmt(b.translation)+"，转动 "+fmt(b.spin)+"，势能 "+fmt(b.potential)+" J/kg";
      }
      const slips=m.bodies.filter(b=>b.slips).map(b=>b.name).join("、");
      const arrived=m.bodies.filter(b=>b.arrived).map(b=>b.name).join("、");
      const tip=m.blocked?"静摩擦因数 "+input.staticFriction+" 不足，"+slips+" 会打滑。"+
        (input.staticFriction>=m.minFriction*Math.tan(Math.PI/180)/Math.tan(s.slopeAngle*Math.PI/180)?"降低坡角后再试。":"当前坡角范围内无法保证全部纯滚动。"):
        m.smooth?(arrived?"同时到底。所有物体都只平移，转动动能为零。":"白点朝向不变。无摩擦时只平移，切换对照可看同一时刻的纯滚动。"):
        arrived?arrived+"已触线。先到者保留到达瞬间的读数。":
        input.smooth?"对照条件为静摩擦足够。各物体均从静止开始纯滚动。":
        s.slopeLength/(tau*s.wheelRadius)>60?"转动很快，画面可能跳帧。读数按实际圈数和用时计算。":
        "拖动物体或时间轴同步回放。点按触线时间，比较同一刻的位置。";
      if(status.textContent!==tip)status.textContent=tip;
      const info={minFriction:m.minFriction,...(input.verticalDrop!=null?{verticalDrop:m.verticalDrop}:{})};
      return m.blocked?info:{...info,raceTime:m.raceTime,arrivalGap:m.arrivalGap,distanceGap:m.distanceGap};
    },
  };
}
