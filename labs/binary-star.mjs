import { readingText } from "./reading-text.mjs";
import {dragOnCanvas} from "./experiments.mjs";

const turn=2*Math.PI, rad=turn/360, au=149597870.7, year=365.25, rest=656.28;
const speedOfLight=299792.458;
const fmt = readingText;

// Circular two-body model. AU, solar masses and Julian years, G ≈ 4π².
// Positive line-of-sight velocity = receding. The system barycentre is at rest.
export function binaryFrame({massA,massB,separation,inclination,phase,resolution=18000}){
  if(![massA,massB,separation,inclination,phase,resolution].every(Number.isFinite)
     ||resolution<=0||Math.min(massA,massB,separation)<=0 || inclination<0 || inclination>90)
    throw new RangeError("双星需要正质量、正间距，倾角应在 0° 到 90° 之间");
  const total=massA+massB;
  const period=year*Math.sqrt(separation**3/total);
  const radiusA=separation*massB/total,radiusB=separation*massA/total;
  const speed=turn*au/(period*86400);
  const speedA=speed*radiusA,speedB=speed*radiusB;
  const sin=Math.sin(inclination*rad),cos=Math.cos(phase*rad);
  const projected=Math.abs(cos)<1e-12?0:sin*cos;
  const velocityA=speedA*projected,velocityB=-speedB*projected;
  const shiftA=rest*velocityA/speedOfLight,shiftB=rest*velocityB/speedOfLight;
  return {radiusA,radiusB,speedA,speedB,speedRatio:speedA/speedB,velocityA,velocityB,shiftA,shiftB,period,
    threshold:rest/resolution, projectedMass:total*sin**3, splitting:Math.abs(shiftA-shiftB),elapsed:period*phase/360};
}

const blue="#7ddcff",gold="#ffbe71",white="#f4fbff",muted="#a7c4d6";
function layout(w,h){
  const split=w*.48;
  return {cx:split/2,cy:(h-92)/2,R:Math.min(split/2-22,(h-186)/2),
    x0:split+13,x1:w-20,y0:(h-90)/2,scale:(h-218)/2};
}
function draw(c,w,h,s){
  if(w<250||h<290)return;
  const {cx,cy,R,x0,x1,y0,scale}=layout(w,h);
  const m=binaryFrame(s),a=s.phase*rad,peak=Math.max(m.speedA,m.speedB);
  const xMid=(x0+x1)/2,span=x1-x0;
  const mist=document.documentElement.dataset.look==="mist";
  const line=(x,y,u,v,color,width=1)=>{
    c.beginPath();c.moveTo(x,y);c.lineTo(u,v);c.strokeStyle=color;c.lineWidth=width;c.stroke();
  };
  const dot=(x,y,r,color)=>{
    c.beginPath();c.arc(x,y,r,0,turn);c.fillStyle=color;c.fill();
  };
  function label(str,x,y,color=white,align="left",size=12,max=w){
    c.font="600 "+size+"px system-ui,sans-serif";
    c.fillStyle=color;c.textAlign=align;c.textBaseline="middle";
    if(str==="A"||str==="B"){
      c.strokeStyle="#0e253c";c.lineWidth=3;c.strokeText(str,x,y,max);
    }
    c.fillText(str,x,y,max);
  }
  const bg=c.createRadialGradient(cx,cy,10,cx,cy,w*.72);
  bg.addColorStop(0,"#133959");bg.addColorStop(.54,"#0b2038");bg.addColorStop(1,"#071729");
  c.fillStyle=bg;c.fillRect(0,0,w,h);
  for(let j=1;j<100;j++)dot((j*j*67.3)%w,(j*43.3)%h,j%4===0?1:.6,"#aacbee50");
  label("轨道俯视",15,21,white,"left",14,cx-10);
  if(mist)label("间距 "+fmt(s.separation)+" AU",2*cx-4,21,muted,"right",12,2*cx-92);
  label("视向速度  /  km·s⁻¹",x0,21,white,"left",14,span);
  label("远离  +",x0,44,muted);
  label("靠近  −",x0,h-134,muted);
  label("量程 ±"+fmt(peak)+" km/s",x1,44,muted,"right",11,span-45);
  // Keep a readable inner orbit at small separations. Both orbits share
  // exactly the same scale, including while the distance slider moves.
  const spanFactor=mist ? .72+.28*Math.sqrt(s.separation/5) : 1;
  const base=Math.max(m.radiusA,m.radiusB)/spanFactor;
  const stars=[
    {id:"A",tone:blue,sign:1,r:m.radiusA/base*R,v:m.velocityA,speed:m.speedA,shift:m.shiftA},
    {id:"B",tone:gold,sign:-1,r:m.radiusB/base*R,v:m.velocityB,speed:m.speedB,shift:m.shiftB}
  ];
  for(const f of stars){
    f.x=cx+f.sign*f.r*Math.cos(a); f.y=cy+f.sign*f.r*Math.sin(a);
    c.beginPath();c.arc(cx,cy,f.r,0,turn);c.strokeStyle=f.tone+"66";c.lineWidth=1;c.stroke();
    for(let i=1;i<=28;i++){
      c.beginPath();c.arc(cx,cy,f.r,a+(f.sign<0?Math.PI:0)-i*.045,a+(f.sign<0?Math.PI:0)-(i-1)*.045);
      c.strokeStyle=f.tone;c.globalAlpha=(29-i)/34;c.lineWidth=2.6;c.stroke();
    }
    c.globalAlpha=1;
  }
  line(stars[0].x,stars[0].y,stars[1].x,stars[1].y,"#cbe2ec77");
  for(const f of stars){
    // Tangent vectors represent velocities in the orbital plane, not radial speeds.
    const dx=-Math.sin(a)*f.sign,dy=Math.cos(a)*f.sign;
    const length=10+f.speed/peak*Math.min(36,R*.32);
    const tipX=f.x+length*dx,tipY=f.y+length*dy;
    line(f.x,f.y,tipX,tipY,f.tone,1.7);
    for(const side of [-1,1])line(tipX,tipY,tipX-6*dx+side*3*dy,tipY-6*dy-side*3*dx,f.tone,1.7);
    const r=Math.min(10,f.r*.48);
    const glow=c.createRadialGradient(f.x,f.y,0,f.x,f.y,3*r);
    glow.addColorStop(0,white);glow.addColorStop(.3,f.tone);glow.addColorStop(1,f.tone+"00");
    dot(f.x,f.y,3*r,glow);dot(f.x,f.y,r*.62,white);
    label(f.id,f.x+f.sign*Math.cos(a)*15,f.y+f.sign*Math.sin(a)*15,f.tone,"center",12);
  }
  line(cx-4,cy,cx+4,cy,white,1.6);line(cx,cy-4,cx,cy+4,white,1.6);
  label("＋ 质心   ·   "+(mist?Math.round(s.phase):fmt(s.phase))+"°",cx,h-116,muted,"center",12,cx*2-9);
  const x=x0+span*s.phase/360;
  for(let i=0;i<=4;i++){
    const u=x0+i*span/4;
    line(u,y0-scale,u,y0+scale,"#bedfff22");
    label(i*90+"°",u,h-114,muted,"center",11,span/4);
  }
  for(const y of [y0-scale,y0,y0+scale])line(x0,y,x1,y,y===y0?"#bedfff99":"#bedfff33");
  line(x,y0-scale,x,y0+scale,white);
  for(const f of stars){
    const amp=scale*f.sign*f.speed*Math.sin(s.inclination*rad)/peak;
    c.beginPath();
    for(let j=0;j<=160;j++)c.lineTo(x0+span*j/160,y0-amp*Math.cos(j*turn/160));
    c.strokeStyle=f.tone;c.lineWidth=2.2;c.stroke();
    dot(x,y0-scale*f.v/peak,5,f.tone);dot(x,y0-scale*f.v/peak,2,"#0d2334");
  }
  line(14,h-96,w-14,h-96,"#badfff42");
  label("Hα  吸收线",15,h-79,white,"left",12,w*.25);
  label("蓝移  ←   656.28 nm   →  红移",xMid,h-79,muted,"center",12,span+10);
  const gradient=c.createLinearGradient(x0,0,x1,0);
  gradient.addColorStop(0,"#85beff");gradient.addColorStop(.5,"#e4e3d2");gradient.addColorStop(1,"#ff8376");
  stars.forEach((f,i)=>{
    const y=h-51+i*26;
    label(f.id+"   "+fmt(f.v)+" km/s",15,y,f.tone,"left",13,cx*1.2-14);
    label(readingText(rest+f.shift)+" nm",x0-12,y,white,"right",12,cx*.8-5);
    c.fillStyle=gradient;c.fillRect(x0,y-6,span,12);
    const pos=xMid+f.v/peak*span*.47;
    line(xMid,y-9,xMid,y+9,"#fff9");line(pos,y-7,pos,y+7,"#06101e",3);
  });
}
export function binaryStar(lab){
  const paint=lab.canvasView(lab.stage,draw);
  const canvas=lab.stage.querySelector("canvas");
  canvas.style.minHeight="376px";canvas.tabIndex=0;
  canvas.setAttribute("aria-label","双星轨道与视向速度。拖动恒星或速度曲线，左右键调整相位。");
  lab.control("phase","公转相位",0,360,1,"°");
  lab.control("inclination","轨道倾角",0,90,1,"°");
  lab.control("massA","A 质量",.5,4,.1," M☉");
  lab.control("massB","B 质量",.5,4,.1," M☉");
  lab.control("separation","星间距",.1,5,.01," AU");
  lab.control("resolution","光谱分辨本领 R",2000,100000,100,"");
  const stop=lab.animate("公转","phase",360,()=>24);
  const set=values=>{stop();lab.set(values);};
  lab.button("正面看",()=>set({inclination:0}));
  lab.button("侧面看",()=>set({inclination:90}));
  lab.button("谱线重合",()=>set({phase:90}));
  lab.button("最大分离",()=>set({phase:180}));
  canvas.addEventListener("keydown",e=>{
    if(!["ArrowLeft","ArrowRight"].includes(e.key))return;
    e.preventDefault();set({phase:(lab.state.phase+(e.key==="ArrowLeft"?359:1))%360});
  });
  dragOnCanvas(lab.stage,(x,y,w,h)=>{
    const {cx,cy,R,x0,x1}=layout(w,h);
    if(y>h-100)return;
    if(x>=x0-6){stop();return u=>lab.set({phase:Math.round(360*Math.min(1,Math.max(0,(u-x0)/(x1-x0))))});}
    if(Math.hypot(x-cx,y-cy)>R+18)return;
    stop();
    const start=lab.state.phase,origin=Math.atan2(y-cy,x-cx);
    return (u,v)=>lab.set({phase:Math.round(start+(Math.atan2(v-cy,u-cx)-origin)/rad+720)%360});
  });
  return {stop,cues:{orbit:()=>({phase:32}),velocity:()=>({phase:180}),spectrum:()=>({phase:90})},
    render(state){
      const m=binaryFrame(state);
      paint(state);
      const note=state.inclination===0?"正面观察，轨道运动没有视向分量。":
        !m.splitting?"两星都在横向运动，谱线暂时重合。":
        (m.velocityA>0?"A 远离，B 靠近。":"A 靠近，B 远离。");
      const message=note+(m.splitting>=m.threshold?" 线距达到一个分辨单元。":" 线距不足一个分辨单元。")+
        " 拖动曲线看相位。轨道自动缩放，谱带分行示意，动画一圈对应一个周期。";
      if(lab.status.textContent!==message)lab.status.textContent=message;
      return Object.fromEntries(Object.keys(lab.scene.quantities).map(k=>[k,m[k]]));
    }};
}
