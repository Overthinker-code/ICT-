import { clamp,tau } from "./models.mjs";
import { dragOnCanvas } from "./experiments.mjs";

// Coordinates are for a teaching diagram only. One shared medial contour
// bounds the pore and both cell walls. Its endpoints stay joined throughout.
export function stomaShape(progress){
  const p=clamp(progress/100,0,1);
  const half=30*p*(.8+.2*p),pole=71+5*p,waist=54+28*p;
  const inner=y=>Math.abs(y)>=pole?0:half*(1-(y/pole)**2)**.74;
  const thickness=y=>2.1+4.7*Math.max(0,1-(y/80)**4);
  const outer=y=>{
    const u=clamp(Math.abs(y)/100,0,1);
    return waist*(1-.22*u**2-.145*u**4);
  };
  const middle=y=>.5*(inner(y)+thickness(y)+outer(y));
  const status=p===0?"闭合":p<.43?"微张":p<.92?"部分张开":"张开";
  return {p,half,pole,waist,inner,thickness,outer,middle,status};
}

export function stomaReading(state){
  return {state:stomaShape(state.progress).status};
}

export function stomaLayout(w,h){
  const narrow=w<425;
  const scale=clamp(Math.min((h-128)/208,(w-(narrow?117:160))/1.73/100),.4,1.7);
  return {cx:w/2,cy:h/2-3,scale,narrow};
}

const teal="#087661",ink="#223d3d",blue="#286f9f",wall="#265f47",light="#57716e";
const cueText=s=>s===0?"两侧内壁贴合":s===100?"两侧内壁分开":"孔隙随弯曲程度改变";
function draw(c,w,h,s,flow,labels){
  if(w<150||h<220)return;
  const g=stomaShape(s.progress),{cx,cy,scale:z,narrow}=stomaLayout(w,h);
  const X=x=>cx+z*x,Y=y=>cy+z*y;
  c.fillStyle="#fff";c.fillRect(0,0,w,h);c.lineJoin="round";c.lineCap="round";
  function paint(fill,color,width=1){
    if(fill){c.fillStyle=fill;c.fill();}
    if(color){c.strokeStyle=color;c.lineWidth=width;c.stroke();}
  }
  function line(x,y,a,b,color,width=1){
    c.beginPath();c.moveTo(x,y);c.lineTo(a,b);paint(null,color,width);
  }
  function dot(x,y,r,fill,color,width){
    c.beginPath();c.arc(x,y,r,0,tau);paint(fill,color,width);
  }
  function text(label,x,y,color=ink,align="left",size=12,limit=w){
    c.font="550 "+size+"px system-ui,sans-serif";c.textAlign=align;c.textBaseline="middle";
    c.fillStyle=color;c.fillText(label,x,y,Math.max(2,limit));
  }
  function gradient(x,y,a,b,colors){
    const fill=c.createLinearGradient(x,y,a,b);
    colors.forEach((color,i)=>fill.addColorStop(i/(colors.length-1),color));
    return fill;
  }
  function pathEdge(start,end,value,step=1){
    const dir=Math.sign(end-start);
    for(let y=start;dir*y<dir*end;y+=dir*step)c.lineTo(value(y),y);
    c.lineTo(value(end),end);
  }
  function outerPath(){
    const edge=g.outer(77);
    c.moveTo(0,-91);
    c.bezierCurveTo(10,-105,edge-6,-105,edge,-77);
    pathEdge(-77,77,g.outer);
    c.bezierCurveTo(edge-6,105,10,105,0,91);
  }
  function body(){
    c.beginPath();outerPath();
    pathEdge(91,-91,g.inner);
    c.closePath();
  }
  function leafSurface(){
    // Quiet neighbouring epidermal cell outlines give the surface context.
    c.save();c.translate(cx,cy);c.scale(z,z);
    const glow=c.createRadialGradient(0,0,58,0,0,145);
    glow.addColorStop(0,"#e6f3e8");glow.addColorStop(.66,"#f5faf3");glow.addColorStop(1,"#fff");
    c.fillStyle=glow;c.fillRect(-150,-145,300,290);
    for(const side of [-1,1]){
      c.save();c.scale(side,side);
      const e=g.waist;
      c.beginPath();c.moveTo(9,-94);c.bezierCurveTo(14,-112,35,-105,46,-114);
      c.bezierCurveTo(61,-122,57,-94,79,-96);
      c.bezierCurveTo(115,-101,87,-67,110,-59);
      c.bezierCurveTo(127,-55,114,-36,128,-29);
      c.bezierCurveTo(143,-19,110,1,124,19);paint(null,"#d9e8de",1.1/z);
      c.beginPath();c.moveTo(e-6,-45);c.bezierCurveTo(e+16,-55,85,-31,102,-51);
      c.lineTo(110,-59);c.moveTo(e-8,55);c.bezierCurveTo(99,71,79,18,106,20);
      c.bezierCurveTo(126,22,134,33,148,15);paint(null,"#d6e8dc",1/z);
      c.restore();
    }
    c.restore();
  }
  c.save();c.beginPath();c.rect(0,38,w,h-96);c.clip();leafSurface();
  c.save();c.translate(cx,cy);c.scale(z,z);
  if(g.half>0){
    c.beginPath();c.moveTo(0,-g.pole);
    pathEdge(-g.pole,g.pole,g.inner,.5);pathEdge(g.pole,-g.pole,y=>-g.inner(y),.5);
    c.closePath();
    paint(gradient(-g.half,0,g.half,0,["#376461","#153b40","#0b3035","#173d41","#376461"]));
  }
  const organelles=[];
  for(const side of [-1,1]){
    c.save();c.scale(side,1);body();
    paint(gradient(0,-96,50,105,["#b2d28b","#d6edab","#9ccc78","#8fbd67"]),wall,1.7/z);
    c.save();c.clip();
    // Vacuolar enlargement and the bending wall displace the chloroplasts
    // together. The inner wall thickening grows into the cell, not the pore.
    const space=y=>Math.max(0,g.outer(y)-g.inner(y)-g.thickness(y));
    const vac=y=>Math.sqrt(Math.max(0,1-(y/76)**4))*space(y)*(.175+.145*g.p);
    c.beginPath();c.moveTo(g.middle(-76),-76);
    pathEdge(-76,76,y=>g.middle(y)+vac(y));
    pathEdge(76,-76,y=>g.middle(y)-vac(y));
    c.closePath();
    paint(gradient(0,-80,0,80,["#b8ded0","#e5f4d1","#c1e9d9"]),"#639f78",.95/z);
    c.beginPath();c.moveTo(0,-91);
    pathEdge(-91,91,g.inner,.5);
    pathEdge(91,-91,y=>g.inner(y)+g.thickness(y),.5);
    c.closePath();
    paint(gradient(0,-88,0,88,["#698b48","#397641","#4c8950","#397641","#698b48"]));
    c.beginPath();c.moveTo(g.thickness(-85),-85);
    pathEdge(-85,85,y=>g.inner(y)+g.thickness(y)+1.7);
    paint(null,"#ebf6bb",1.35/z);
    // Chloroplasts remain attached to their own cell even when it closes.
    const ys=[-79,-61,-37,-11,17,44,67,80];
    for(let i=0;i<ys.length;i++){
      const y=ys[i]+(side<0?0:i%2?2:-2);
      const inner=i===0||i===7||i===5||i===2;
      const a=inner?g.inner(y)+g.thickness(y)+7+(i===0||i===7?6:0):g.outer(y)-8;
      const tilt=inner?.61*y/84:-.58*y/80;
      c.save();c.translate(a,y);c.rotate(tilt);
      c.beginPath();c.ellipse(0,0,4.1,7.4,0,0,tau);
      paint(gradient(-4,-4,4,4,["#61ab57","#35804c","#23674b"]),"#286638",.65/z);
      for(const d of [-3,0,3])line(-2.1,d,1.8,d+.45,"#a0d47c",.86/z);
      c.restore();
      organelles.push({x:a*side,y});
    }
    c.restore();
    c.beginPath();outerPath();paint(null,"#41744c",1.7/z);
    c.restore();
  }
  c.restore();
  if(g.p===0)line(cx,Y(-g.pole),cx,Y(g.pole),"#c2e49e",1.35);
  function marker(x,y,u,v,label,anchor,color){
    const sx=X(x),sy=Y(y),start=anchor==="left"?u+2:u-2;
    const width=Math.min(narrow?58:74,Math.max(40,Math.abs(sx-u)-6));
    c.beginPath();c.moveTo(start,v+10);c.lineTo(start+(anchor==="left"?1:-1)*(width-5),v+10);
    c.lineTo(sx,sy);paint(null,color,.95);
    dot(sx,sy,2.6,"#fff",color,1.35);
    text(label,u,v,color,anchor,narrow?11:12,width);
  }
  if(labels){
    const lx=12,rx=w-12;
    marker(-g.middle(-49),-49,lx,Y(-82), "保卫细胞","left",ink);
    marker(0,-10,rx,Y(-82),g.p===0?"闭合处":"气孔","right",ink);
    const chlor=organelles[6];
    marker(chlor.x,chlor.y,lx,Y(76),"叶绿体","left",wall);
    marker(g.inner(23)+.5*g.thickness(23),23,rx,Y(76),"加厚内壁","right",wall);
  }
  if(flow){
    for(const sign of [-1,1]){
      // Arrowheads show water crossing each outer wall, not entering the pore.
      const outer=X(sign*g.waist),length=Math.max(8,Math.min(28,Math.min(outer,w-outer)-8));
      const a=outer+sign*length,b=outer-sign*10;
      const start=flow>0?a:b,end=flow>0?b:a,dir=Math.sign(end-start);
      const y=Y(2);
      line(start,y,end,y,blue,2);
      c.beginPath();c.moveTo(end,y);c.lineTo(end-dir*6,y-4);c.lineTo(end-dir*6,y+4);c.closePath();paint(blue);
      const d=clamp(outer+sign*(length*.56),16,w-16);
      text("水",d,y-14,blue,"center",11);
    }
  }
  c.restore();
  line(12,36,w-12,36,"#e0ebe6");
  text("双子叶植物 · 叶表面示意",12,18,ink,"left",narrow?11:13,w*.64);
  const badge=flow>0?"吸水中":flow<0?"失水中":"气孔"+g.status;
  c.beginPath();c.roundRect(w-95,6,83,24,12);paint(flow?"#e9f4fb":"#e8f5ec");
  text(badge,w-53,18,flow?blue:teal,"center",12,75);
  line(12,h-54,w-12,h-54,"#e0ebe6");
  const stages=[["吸水", "失水"],["膨压升高","膨压下降"],["中部外弯","中部靠近"],["孔隙变大","孔隙变小"]];
  const active=flow>0?0:flow<0?1:null;
  const step=(w-20)/4;
  for(let i=0;i<4;i++){
    const x=10+(i+.5)*step;
    for(const row of [0,1]){
      const y=h-38+21*row,tint=active!==null&&row!==active?"#91a5a2":row?wall:blue;
      text(stages[i][row],x,y,tint,"center",narrow?10.5:12,step-14);
      if(i<3)text("→",x+step/2,y,tint,"center",12);
    }
  }
}

export function stoma(lab){
  let flow=0,labels=true,frame=0,previous=0,reportAt=0;
  const view=lab.canvasView(lab.stage,(c,w,h,s)=>draw(c,w,h,s,flow,labels));
  const canvas=lab.stage.querySelector("canvas");
  canvas.style.minHeight="370px";
  canvas.tabIndex=0;
  canvas.setAttribute("aria-label","双子叶植物气孔。向外拖动保卫细胞表示吸水，向内表示失水。左右方向键控制开合。");
  const main=lab.stage.parentElement,settings=main.querySelector(".controls");
  const group=document.createElement("label"),control=document.createElement("input");
  group.style.cssText="display:flex;grid-column:1/-1;align-items:center;gap:12px;font-size:13px;color:#385950;padding:7px 0";
  control.type="range";control.min=0;control.max=100;control.step=1;
  control.style.cssText="min-width:60px;flex:1;accent-color:#087661";
  control.setAttribute("aria-label","气孔开合示意");
  group.append("闭合",control,"张开");settings.append(group);
  function set(progress,report=true){
    lab.set({progress:clamp(progress,0,100)},report);
  }
  function stop(){
    if(frame)cancelAnimationFrame(frame);
    const active=flow||frame;
    frame=previous=flow=0;
    play.textContent="往复演示";
    if(active)set(lab.state.progress);
  }
  function start(direction,repeat){
    stop();
    if(!repeat&&(direction>0&&lab.state.progress>=100||direction<0&&lab.state.progress<=0))return;
    flow=direction;
    play.textContent="暂停";
    let wait=0;
    const tick=now=>{
      const delta=previous?Math.min(60,now-previous):0;
      previous=now;
      if(wait>0){
        wait-=delta;
        if(wait<=0){direction=-direction;flow=direction;}
      }else{
        const next=clamp(lab.state.progress+direction*delta/28,0,100);
        const report=now-reportAt>=240;
        if(report)reportAt=now;
        const atEnd=direction>0?next>=100:next<=0;
        if(atEnd)flow=0;
        set(next,report||atEnd);
        if(atEnd&&!repeat){stop();return;}
        if(atEnd)wait=550;
      }
      frame=requestAnimationFrame(tick);
    };
    frame=requestAnimationFrame(tick);
  }
  const play=lab.button("往复演示",()=>frame?stop():start(lab.state.progress>=100?-1:1,true),true);
  const open=lab.button("吸水张开",()=>start(1,false));
  const close=lab.button("失水闭合",()=>start(-1,false));
  const review=lab.button("遮住标注",()=>{
    labels=!labels;review.textContent=labels?"遮住标注":"显示标注";
    review.setAttribute("aria-pressed",String(!labels));view(lab.state);
  });
  function adjust(progress){
    if(frame)stop();
    flow=Math.sign(progress-lab.state.progress);
    set(progress);
  }
  control.oninput=()=>adjust(control.valueAsNumber);
  control.onchange=stop;control.onblur=stop;
  canvas.onkeydown=e=>{
    if(e.key===" "){e.preventDefault();play.click();return;}
    if(!["ArrowLeft","ArrowRight","Home","End"].includes(e.key))return;
    e.preventDefault();stop();
    set(e.key==="Home"?0:e.key==="End"?100:lab.state.progress+(e.key==="ArrowLeft"?-5:5));
  };
  dragOnCanvas(lab.stage,(x,y,w,h)=>{
    const {cx,cy,scale}=stomaLayout(w,h);
    if(Math.abs(y-cy)>100*scale||Math.abs(x-cx)>98*scale)return;
    stop();
    const before=lab.state.progress;
    let sign=Math.abs(x-cx)<4?0:Math.sign(x-cx);
    return u=>{
      if(!sign&&u!==x)sign=Math.sign(u-x);
      if(sign)adjust(clamp(before+100*sign*(u-x)/(30*scale),0,100));
    };
  });
  canvas.addEventListener("lostpointercapture",stop);
  return {stop,reset(){
    labels=true;review.textContent="遮住标注";review.setAttribute("aria-pressed","false");
    set(lab.scene.defaults.progress);
  },cues:{structure:()=>({progress:35}),absorb:()=>({progress:100}),release:()=>({progress:0})},
  render(state){
    const shape=stomaShape(state.progress);
    open.disabled=shape.p===1;close.disabled=shape.p===0;
    control.value=String(state.progress);
    control.setAttribute("aria-valuetext","气孔"+shape.status);
    view(state);
    const status=labels?"横向拖动保卫细胞。"+cueText(state.progress)+"。":"试着指出两细胞相接的两端、内壁和气孔，再显示标注核对。";
    if(lab.status.textContent!==status)lab.status.textContent=status;
    return stomaReading(state);
  }};
}
