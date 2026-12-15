import { dragOnCanvas } from "./experiments.mjs";
import { clamp } from "./models.mjs";

const degree=Math.PI/180;
const fmt=n=>Number(n.toFixed(3));
const trackWidth=w=>clamp(w*.19,68,98);

// Unit directions on a cone about the antisolar vector (0,cos h,-sin h).
// Plot azimuth and elevation at the same angular scale, with azimuth zero
// straight ahead. Only rays above a flat observer's horizon are visible.
function ring(ctx,cx,base,scale,altitude,radius,color,thickness) {
  if (altitude>=radius) return;
  const h=altitude*degree, r=radius*degree;
  const limit=Math.acos(clamp(Math.tan(h)/Math.tan(r),-1,1));
  const sinh=Math.sin(h), cosh=Math.cos(h), sinr=Math.sin(r), cosr=Math.cos(r);
  ctx.beginPath();
  for(let i=0;i<=112;i++){
    const phase=limit*(i/56-1);
    const cross=sinr*Math.cos(phase);
    const azimuth=Math.atan2(sinr*Math.sin(phase),cosr*cosh+cross*sinh);
    const elevation=Math.asin(clamp(cross*cosh-cosr*sinh,-1,1));
    ctx.lineTo(cx+scale*azimuth/degree,base-scale*elevation/degree);
  }
  ctx.strokeStyle=color;
  ctx.lineWidth=thickness;
  ctx.stroke();
}

function drawRainbow(ctx,w,h,{altitude,droplets}) {
  const track=trackWidth(w), cx=(track+w)/2, base=h*.74;
  const scale=Math.min((w-track)/94,(base-50)/42);
  const tip=base-scale*(42-altitude);
  const center=base+scale*altitude;
  function fade(y1,y2,colors) {
    const fill=ctx.createLinearGradient(0,y1,0,y2);
    colors.forEach((color,i)=>fill.addColorStop(i/(colors.length-1),color));
    return fill;
  }
  function circle(x,y,r,fill) {
    ctx.fillStyle=fill;
    ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fill();
  }
  function segment(x,y,u,v,color,dash=[]) {
    ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(u,v);
    ctx.strokeStyle=color;ctx.lineWidth=1;ctx.setLineDash(dash);
    ctx.stroke();ctx.setLineDash([]);
  }
  function label(text,x,y) {
    const width=ctx.measureText(text).width+15;
    ctx.fillStyle="#ffffffed";
    ctx.beginPath();ctx.roundRect(x-width/2,y-10,width,20,7);ctx.fill();
    ctx.fillStyle="#153f50";ctx.fillText(text,x,y+4);
  }
  ctx.save();
  ctx.font='600 12px system-ui,"PingFang SC",sans-serif';
  ctx.textAlign="center";
  ctx.fillStyle=fade(0,base,droplets?["#427eaa","#72b6d2","#e7efe1"]:["#3286c1","#67bae3","#f3f9ef"]);
  ctx.fillRect(track,0,w-track,base+1);
  if (droplets) {
    // Rain curtain, with deterministic positions so dragging stays smooth.
    for(let i=0;i<116;i++){
      const x=track+(w-track)*((i*71)%119)/119,y=base*((i*29)%113)/118;
      segment(x,y,x-1.7,y+5,"#e7faff42");
    }
  }
  ctx.fillStyle=fade(base,h,["#79a8ac","#336d7d"]);
  ctx.fillRect(track,base,w-track,h-base);
  for(let i=1;i<21;i++){
    const y=base+(h-base)*i/21;
    const x=track+(w-track)*((i*13)%23)/23;
    segment(x,y,Math.min(x+13+(i%5)*14,w),y,"#d1f7f939");
  }
  for (const [edge,direction] of [[track,1],[w,-1]]) {
    ctx.beginPath();
    ctx.moveTo(edge,base-h*.095);
    ctx.bezierCurveTo(edge+direction*12,base-h*.076,edge+direction*(w-track)*.15,base-h*.02,
      edge+direction*(w-track)*.25,base+3);
    ctx.lineTo(edge,base+10);ctx.fillStyle="#326e6c";ctx.fill();
  }
  if (droplets && altitude<42) {
    ctx.save();
    ctx.beginPath();ctx.rect(track,0,w-track,base);ctx.clip();
    const colors=["#ff6753","#ff9939","#ffdd4d","#a3ed75","#54e9bf","#63c4ff","#8880fb","#a261eb"];
    ring(ctx,cx,base,scale,altitude,41.9,"#ffffff55",scale*2+4);
    colors.forEach((color,i)=>ring(ctx,cx,base,scale,altitude,42-2*i/(colors.length-1),color,scale*.32+.72));
    ctx.restore();
    segment(cx,tip,cx,base,"#ffffffbe",[3,3]);
    label("虹顶 "+fmt(42-altitude)+"°",cx,tip-17);
  }else{
    label(!droplets?"前方没有水滴":altitude===42?"虹顶在地平线处":"虹顶低于地平线",cx,base*.53);
  }
  segment(track,base,w,base,"#0d4b58a1",[5,4]);
  if (center<h-6) {
    segment(cx,base,cx,center,"#dceeed",[3,3]);
    circle(cx,center,5,"white");circle(cx,center,3,"#144b58");
    label("反太阳点",cx-42,clamp(center,base+12,h-14));
  }else{
    label("反太阳点 ↓",cx,h-16);
  }
  ctx.fillStyle="#f8fffe";
  ctx.fillText("前方 · "+(droplets?"雨幕":"晴空"),cx,18);
  if (w-track>242) label("地平线",w-35,base+15);
  ctx.fillStyle=fade(0,h,["#eff9fb","#fff8e1"]);
  ctx.fillRect(0,0,track,h);
  const x=track/2, sy=h-40-(h-80)*altitude/90;
  segment(x,40,x,h-40,"#bd906c",[3,4]);
  const halo=ctx.createRadialGradient(x,sy,7,x,sy,28);
  halo.addColorStop(0,"#ffcf4488");halo.addColorStop(1,"#ffe38300");
  circle(x,sy,28,halo);
  for(let i=0;i<12;i++){
    const dx=Math.cos(i*Math.PI/6),dy=Math.sin(i*Math.PI/6);
    segment(x+dx*14,sy+dy*14,x+dx*18,sy+dy*18,"#c37716");
  }
  circle(x,sy,12,"#fff");circle(x,sy,10,"#f2a121");
  ctx.fillStyle="#6c4c2b";
  ctx.fillText("身后 · 太阳",x,18);
  ctx.fillText(fmt(altitude)+"°",x,h-10);
  ctx.restore();
}

export function rainbowReading({altitude,droplets}) {
  return {anti:-altitude,red:droplets?42-altitude:null,violet:droplets?40-altitude:null};
}

export function rainbow(lab) {
  const paint=lab.canvasView(lab.stage,drawRainbow);
  lab.control("altitude","太阳高度",0,90,.1,"°");
  lab.choice("droplets",[["有水滴",1],["移除水滴",0]]);
  lab.button("贴近地平线",()=>lab.set({altitude:3,droplets:1}));
  dragOnCanvas(lab.stage,(x,y,w)=>{
    if (x>trackWidth(w)) return;
    return (_,py,width,height)=>lab.set({altitude:Math.round(900*(height-40-py)/(height-80))/10});
  });
  return {
    cues:{
      observe:()=>lab.scene.defaults,
      raise:()=>({altitude:50,droplets:1}),
      clear:()=>({altitude:16,droplets:0}),
    },
    render(state) {
      const {altitude,droplets}=state;
      paint(state);
      lab.status.textContent=!droplets?"前方无水滴，主虹消失。蓝天依然可见。":
        altitude>=42?"红色虹顶已降至地平线或以下。向下拖动左侧太阳，找回主虹。":
        "上下拖动左侧太阳，观察前方的主虹。太阳每升高 1°，虹顶就降低 1°。";
      return rainbowReading(state);
    }
  };
}
