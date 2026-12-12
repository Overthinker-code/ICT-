import { dragOnCanvas } from "./experiments.mjs";

const rad=Math.PI/180;
const names=["新月","蛾眉月","上弦月","盈凸月","满月","亏凸月","下弦月","残月"];
const ink="#203d45", muted="#516b72", sun="#a86624", teal="#007669";
const wrap=a=>(a%360+360)%360;

// Distant Sun, circular orbit and no eclipses. The terminator projects to
// a semiellipse with signed horizontal radius cos(angle) times the disc radius.
export function lunarReading(angle) {
  const a=wrap(angle);
  const index=a===0?0:a<90?1:a===90?2:a<180?3:a===180?4:a<270?5:a===270?6:7;
  return {name:names[index],waxing:a>0 && a<180,lit:50,
    visibleLight:Number((50*(1-Math.cos(a*rad))).toFixed(2))};
}

function dot(ctx,x,y,r,color) {
  ctx.beginPath();ctx.arc(x,y,r,0,2*Math.PI);ctx.fillStyle=color;ctx.fill();
}

function line(ctx,coords,color,width=1,dash=[]) {
  ctx.beginPath();ctx.setLineDash(dash);
  for (const [x,y] of coords)ctx.lineTo(x,y);
  ctx.strokeStyle=color;ctx.lineWidth=width;ctx.stroke();ctx.setLineDash([]);
}

function label(ctx,text,x,y,color=ink,size=12,weight=550) {
  ctx.fillStyle=color;ctx.textAlign="center";ctx.textBaseline="middle";
  ctx.font=weight+" "+size+"px system-ui, sans-serif";ctx.fillText(text,x,y);
}

function disc(ctx,x,y,r,angle,texture=false) {
  const a=wrap(angle), k=Math.cos(a*rad);
  ctx.save();
  ctx.translate(x,y);
  dot(ctx,0,0,r,"#293e50");
  if (a!==0) {
    ctx.save();
    if (a>180) ctx.scale(-1,1);
    ctx.beginPath();
    ctx.arc(0,0,r,-Math.PI/2,Math.PI/2);
    for (let i=0;i<=96;i++){
      const t=Math.PI*i/96;
      ctx.lineTo(r*k*Math.sin(t),r*Math.cos(t));
    }
    ctx.closePath();
    const light=ctx.createLinearGradient(-r,-r,r,r);
    light.addColorStop(0,"#f9d18d");light.addColorStop(.7,"#fff1c8");light.addColorStop(1,"#fbdca5");
    ctx.fillStyle=light;ctx.fill();ctx.restore();
  }
  if (texture) {
    for(const [px,py,size] of [[-.46,-.24,.17],[-.28,-.47,.18],[.15,-.36,.12],[.48,-.22,.15],
      [.29,-.13,.14],[.12,.15,.08],[.26,.38,.12],[-.52,.12,.12],[-.31,.48,.075],[-.09,.53,.06]])
      dot(ctx,px*r,py*r,size*r,"#7659421f");
  }
  ctx.beginPath();ctx.arc(0,0,r,0,2*Math.PI);
  ctx.strokeStyle="#354d56";ctx.lineWidth=1.1;ctx.stroke();ctx.restore();
}

export function lunarLayout(w,h) {
  const border=w*.6, cx=border*.455, cy=h*.51;
  const radius=Math.max(18,Math.min((h-99)/2,(border-54)*.46));
  return {cx,cy,border,radius};
}

function paint(ctx,w,h,{elongation}) {
  const {cx,cy,border,radius}=lunarLayout(w,h);
  const small=w<420, mid=(w+border)/2;
  const a=elongation*rad, dx=Math.cos(a), dy=-Math.sin(a);
  const x=cx+dx*radius, y=cy+dy*radius;
  const earth=Math.min(23,Math.max(12,radius*.226)), moon=Math.min(18,Math.max(9,radius*.19));
  const disk=Math.min((w-border)*.345,(h-94)/2);
  ctx.fillStyle="#fff";ctx.fillRect(0,0,w,h);
  line(ctx,[[border,12],[border,h-12]],"#d8e5e4");
  label(ctx,"从太空俯视",border/2,17,ink,small?12:14,650);
  label(ctx,"从地球看",mid,17,ink,small?12:14,650);
  // The light is parallel everywhere, including at full moon: this projection
  // intentionally ignores the orbital tilt and does not model Earth's shadow.
  const start=border-7,end=8;
  for(const dy of [-.66,-.33,0,.33,.66]){
    const row=cy+dy*radius;
    line(ctx,[[start,row],[end,row],[end+5,row-3]],"#dbac63",1);
    line(ctx,[[end,row],[end+5,row+3]],"#dbac63",1);
  }
  ctx.beginPath();ctx.arc(cx,cy,radius,0,Math.PI*2);
  ctx.strokeStyle="#87aeb3";ctx.lineWidth=1.3;ctx.stroke();
  for(let i=0;i<8;i++)dot(ctx,cx+radius*Math.cos(i*Math.PI/4),cy-radius*Math.sin(i*Math.PI/4),2.4,"#62898d");
  line(ctx,[[cx,cy],[x,y]],teal,1.6,[4,3]);
  ctx.save();ctx.translate(cx,cy);ctx.scale(earth/20,earth/20);
  dot(ctx,0,0,20,"#4b95b4");
  ctx.clip();
  ctx.fillStyle="#a1cdb9";
  ctx.fill(new Path2D("M-22 -12L-9 -17L-3 -11L-8 -4L-2 0L-3 8L-10 15L-12 4L-21 0ZM4 -18L17 -16L23 -1L12 -6L6 2L1 -9ZM5 5L14 0L20 9L9 16Z"));
  ctx.beginPath();ctx.arc(0,0,20,Math.PI/2,Math.PI*1.5);ctx.fillStyle="#15344a8c";ctx.fill();
  ctx.restore();
  label(ctx,"地球",cx,cy,"#fff",Math.min(12,earth*.78),700);
  disc(ctx,x,y,moon,90);
  // The marked semicircle faces the observer, independently of the solar terminator.
  ctx.beginPath();ctx.arc(x,y,moon+3,Math.PI/2-a,1.5*Math.PI-a);
  ctx.strokeStyle=teal;ctx.lineWidth=2.8;ctx.stroke();
  const phase=lunarReading(elongation);
  disc(ctx,mid,cy,Math.max(13,disk),elongation,true);
  label(ctx,"← 太阳光",border/2-(small?38:49),h-15,sun,small?11:12);
  label(ctx,"绿弧朝向地球",border/2+(small?29:38),h-15,teal,small?11:12);
  label(ctx,phase.name,mid,h-15,teal,small?12:14,650);
}

export function lunar(lab) {
  const draw=lab.canvasView(lab.stage,paint);
  const rail=document.createElement("div");
  rail.className="lunar-rail";
  rail.setAttribute("role","group");rail.setAttribute("aria-label","八个月相位置");
  const style=document.createElement("style");
  style.textContent=".lunar-rail{display:grid;grid-template-columns:repeat(8,minmax(0,1fr));gap:4px}.lunar-rail button{padding:4px 1px;display:grid;justify-items:center;gap:4px;font-size:12px;line-height:1.3}.lunar-rail canvas{width:22px;height:22px}.lunar-rail button[aria-pressed=true]{background:#e6f4f0;color:#045e56;border-color:#52978c}@media(max-width:415px){.lunar-rail{grid-template-columns:repeat(4,minmax(0,1fr))}.lunar-rail button{display:flex;align-items:center;justify-content:center;gap:2px;font-size:11px}.lunar-rail canvas{width:17px;height:17px}}";
  lab.stage.append(style);
  lab.stage.after(rail);
  const buttons=names.map((name,i)=>{
    const b=lab.button(name,()=>{stop();lab.set({elongation:i*45});},false,rail);
    const icon=document.createElement("canvas");icon.width=icon.height=44;icon.setAttribute("aria-hidden","true");
    disc(icon.getContext("2d"),22,22,20,i*45);
    b.prepend(icon);
    return b;
  });
  lab.control("elongation","从新月起的角度",0,360,Number.isInteger(lab.scene.defaults.elongation)?1:.1,"°");
  const stop=lab.animate("播放月相","elongation",360,18);
  dragOnCanvas(lab.stage,(x,y,w,h)=>{
    const {cx,cy,border,radius}=lunarLayout(w,h);
    if (x>=border || Math.hypot(x-cx,y-cy)<radius*.4)return;
    stop();
    return (px,py)=>{
      if (Math.hypot(px-cx,py-cy)<radius*.2)return;
      const angle=wrap(Math.atan2(cy-py,px-cx)/rad);
      const mark=Math.round(angle/45)*45;
      lab.set({elongation:Math.abs(angle-mark)<2.7?wrap(mark):Math.round(angle)});
    };
  });
  return {
    stop,
    cues:{start:()=>lab.scene.defaults,new:()=>({elongation:0}),first:()=>({elongation:90}),full:()=>({elongation:180}),last:()=>({elongation:270})},
    render(state) {
      draw(state);
      const {name,lit,visibleLight}=lunarReading(state.elongation);
      buttons.forEach((b,i)=>b.setAttribute("aria-pressed",String(names[i]===name)));
      const message=name==="新月"?"亮面背向地球。":name==="满月"?"亮面朝向地球。":state.elongation<180?"亮区逐渐变大。":"亮区逐渐变小。";
      const text="拖动小月球。"+message+"月面图北朝上，尺寸未按比例，不模拟月食。";
      if(lab.status.textContent!==text)lab.status.textContent=text;
      return {lit,visibleLight};
    }
  };
}
