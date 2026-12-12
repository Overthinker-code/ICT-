import { clamp, period, seaBreeze, tau } from "./models.mjs";

function disk(ctx,x,y,r,fill) {
  ctx.beginPath();
  ctx.arc(x,y,r,0,tau);
  ctx.fillStyle=fill;
  ctx.fill();
}
function stroke(ctx,color,width=1,dash=[]) {
  ctx.strokeStyle=color;
  ctx.lineWidth=width;
  ctx.setLineDash(dash);
  ctx.stroke();
  ctx.setLineDash([]);
}
function vertical(ctx,y0,y1,colors) {
  const fill=ctx.createLinearGradient(0,y0,0,y1);
  colors.forEach((value,i)=>fill.addColorStop(i/(colors.length-1),value));
  return fill;
}
function caption(ctx,text,x,y,background="#ffffffed",color="#163f42") {
  ctx.font='600 12px system-ui, "PingFang SC", sans-serif';
  const width=ctx.measureText(text).width+16;
  ctx.fillStyle=background;
  ctx.beginPath();
  ctx.roundRect(x-width/2,y-11,width,22,7);
  ctx.fill();
  ctx.fillStyle=color;
  ctx.textAlign="center";
  ctx.fillText(text,x,y+4);
}
const opening=.21;
export function pendulumFrame(w,h) {
  const origin=32, floor=h*.69;
  const scale=(floor-origin-16)/4;
  return {origin,floor,scale,range:[w*.25,w*.75]};
}
export function pendulums(ctx,w,h,state){
  const {origin,floor,scale,range}=pendulumFrame(w,h);
  const {left,right,time,gravity}=state;
  ctx.fillStyle=vertical(ctx,0,floor,["#e8f0f2","#f8fafb","#e4eeed"]);
  ctx.fillRect(0,0,w,floor);
  ctx.fillStyle="#fff";
  ctx.fillRect(0,floor,w,h-floor);
  for(let i=1;i<=4;i++){
    const y=origin+i*scale;
    ctx.beginPath();ctx.moveTo(4,y);ctx.lineTo(w-4,y);stroke(ctx,"#adc0c563",1,[3,4]);
    ctx.fillStyle="#566e70";
    ctx.font="10px system-ui";ctx.textAlign="left";ctx.fillText(i+"m",6,y-3);
  }
  const span=2*Math.max(period(left,gravity),period(right,gravity));
  const first=Math.floor(time/span)*span;
  const px=t=>20+(w-40)*(t-first)/span;
  const mid=floor+(h-floor)*.47;
  const height=(h-floor)*.3;
  ctx.beginPath();ctx.moveTo(20,mid);ctx.lineTo(w-20,mid);stroke(ctx,"#d1dddf");
  for(const [i,length] of [left,right].entries()){
    const cx=range[i], r=scale*length, T=period(length,gravity);
    const color=i?"#3867ae":"#008778";
    const angle=t=>opening*Math.cos(tau*t/T);
    const x=cx+Math.sin(angle(time))*r, y=origin+Math.cos(angle(time))*r;
    ctx.beginPath();ctx.moveTo(cx,origin);ctx.lineTo(cx,origin+r);
    stroke(ctx,"#728c9288",1,[3,4]);
    ctx.beginPath();ctx.arc(cx,origin,r,Math.PI/2-opening,Math.PI/2+opening);
    stroke(ctx,color+"52",4);
    ctx.beginPath();
    ctx.moveTo(cx,origin);ctx.lineTo(x,y);stroke(ctx,"#456267",1.45);
    ctx.fillStyle="#52686f";
    ctx.beginPath();ctx.roundRect(cx-19,origin-4,38,4,2);ctx.fill();
    disk(ctx,cx,origin,4,"#335056");
    disk(ctx,cx,origin,1.6,"white");
    const radius=Math.min(13,Math.max(7,r*.46));
    const fill=ctx.createRadialGradient(x-radius*.32,y-radius*.5,.1,x,y,radius);
    fill.addColorStop(0,"#ffffff");fill.addColorStop(.25,i?"#91baed":"#87dfd0");
    fill.addColorStop(.63,color);fill.addColorStop(.9,i?"#1b3562":"#0a4847");fill.addColorStop(1,color);
    ctx.save();ctx.shadowBlur=6;ctx.shadowColor="#243d4838";ctx.shadowOffsetY=4;
    disk(ctx,x,y,radius,fill);ctx.restore();
    ctx.beginPath();ctx.arc(x,y,radius+4,0,tau);stroke(ctx,color+"66",1,[2,3]);
    const cycles=Math.floor(time/T+1e-9);
    caption(ctx,(w>308?(i?"右  ":"左  "):"")+Number(length.toFixed(3))+" m  ·  "+cycles+" 次",cx,14,"#ffffffed",color);
    ctx.beginPath();
    for(let n=0;n<=420;n++){
      const t=first+span*n/420;
      ctx.lineTo(px(t),mid-height*Math.cos(tau*t/T));
    }
    stroke(ctx,color,1.9,i?[5,3]:[]);
    disk(ctx,px(time),mid-height*Math.cos(tau*time/T),4,color);
  }
  ctx.beginPath();ctx.moveTo(px(time),floor+6);ctx.lineTo(px(time),h-17);stroke(ctx,"#c67a2b",1.4);
  caption(ctx,time.toFixed(2)+" s",clamp(px(time),40,w-40),h-12,"#fcf0da","#935116");
}

function direction(ctx,x,y,angle,color){
  ctx.save();
  ctx.translate(x,y);ctx.rotate(angle);
  ctx.beginPath();ctx.moveTo(-7,-5);ctx.lineTo(3,0);ctx.lineTo(-7,5);
  stroke(ctx,color,2.5);ctx.restore();
}
function tree(ctx,x,y,s,light){
  ctx.fillStyle=light?"#684a39":"#1b3541";
  ctx.fillRect(x-1,y-s*.77,2,s*.77);
  for (const [dx,dy,r] of [[0,-.9,.34],[-.22,-.65,.25],[.19,-.67,.28]]) {
    disk(ctx,x+dx*s,y+dy*s,r*s,light?(dx<0?"#528367":"#28644d"):"#193747");
  }
}
export function coast(ctx,w,h,{hour,amplitude,observations,windPhase=0}) {
  const {land,sea,difference}=seaBreeze(hour,amplitude,observations);
  const daylight=Math.cos((hour-12)/24*tau);
  const light=clamp((daylight+.2)/.49,0,1);
  const ground=h*.75,shore=w*.48;
  const blend=(night,day)=>"rgb("+night.map((v,i)=>Math.round(v+(day[i]-v)*light)).join(",")+")";
  ctx.fillStyle=vertical(ctx,0,ground,[blend([21,41,78],[117,188,227]),blend([56,83,123],[197,230,244]),blend([125,133,156],[255,248,217])]);
  ctx.fillRect(0,0,w,h);
  if(light<1){
    ctx.save();ctx.globalAlpha=1-light;
    for(let n=0;n<55;n++)disk(ctx,((n*653)%107)*w/107,((n*83)%67)*h/111,.45+n%4*.21,"#f8ffffa8");
    ctx.restore();
  }
  const phase=((hour+18)%12)/12;
  const x=w*(.09+.82*phase),y=ground-25-Math.sin(Math.PI*phase)*(ground-55);
  const glow=ctx.createRadialGradient(x,y,12,x,y,54);
  glow.addColorStop(0,light>.5?"#fff4bad9":"#e0f1ffaa");glow.addColorStop(1,"#ffffff00");
  disk(ctx,x,y,54,glow);
  disk(ctx,x,y,14,light>.5?"#fff6b6":"#fcfff4");
  if(light<.5)disk(ctx,x+5,y-3,11,"#c5d6dd");
  if (light>.5) {
    for (const [u,v] of [[.12,.17],[.76,.14],[.69,.61]]){
      for(const [a,b,r] of [[0,0,10],[12,-3,13],[25,2,7],[-8,3,6]])disk(ctx,u*w+a,v*h+b,r,"#ffffff54");
    }
  }
  for (let i=0;i<2;i++){
    ctx.fillStyle=i?blend([32,62,82],[102,153,129]):blend([54,81,107],[145,184,161]);
    ctx.beginPath();ctx.moveTo(shore,ground+1);
    for(let t=0;t<=1.01;t+=.01){
      const ridge= (.4+.27*Math.sin(t*8+4*i)+.12*Math.sin(t*19)+.05*Math.cos(52*t))*Math.min(t*3,1);
      ctx.lineTo(shore+(w-shore)*t,ground-ridge*h*(i?.17:.30));
    }
    ctx.lineTo(w,h);ctx.lineTo(shore,h);ctx.fill();
  }
  ctx.fillStyle=vertical(ctx,ground,h,[blend([54,107,142],[71,181,199]),blend([12,42,76],[21,106,153])]);
  ctx.fillRect(0,ground,shore+2,h-ground);
  for(let i=0;i<55;i++){
    const u=((i*357)%101)/101*shore,v=((i*17)%60)/60*(h-ground);
    ctx.fillStyle="#ffffff4a";ctx.fillRect(u,ground+v,6+9*Math.cos(i),1.1);
  }
  ctx.fillStyle=vertical(ctx,ground-20,h,[blend([68,94,87],[139,179,110]),blend([46,69,70],[193,156,102])]);
  ctx.beginPath();ctx.moveTo(shore-10,h);ctx.lineTo(shore-10,ground+4);
  ctx.quadraticCurveTo(w*.60,ground-16,w,ground-18);
  ctx.lineTo(w,h);ctx.fill();
  for (const [u,s] of [[.82,23],[.89,15],[.93,26],[.74,14]]) tree(ctx,w*u,ground-12,s,light>.5);
  const centerX=w*.5, centerY=h*.407, rx=w*.332, ry=h*.175;
  if(Math.abs(difference)>.25) {
    const sign=Math.sign(difference);
    const point=a=>[centerX+rx*Math.cos(a), centerY+ry*Math.sin(a)];
    const dark=light<.5;
    const cold=dark?"#84eaff":"#095a83",hot=dark?"#ffce90":"#b45318";
    ctx.beginPath();ctx.ellipse(centerX,centerY,rx,ry,0,0,tau);
    stroke(ctx,dark?"#ffffff40":"#ffffff96",5);
    stroke(ctx,dark?"#d8f2fc66":"#12557966",1.2);
    for(let n=0;n<26;n++){
      const a=n*tau/26-sign*windPhase;
      const color=Math.cos(a)*sign>0?hot:cold;
      ctx.beginPath();ctx.ellipse(centerX,centerY,rx,ry,0,a,a+.10);
      stroke(ctx,color,2.2);
    }
    for (const a of [0,Math.PI*.36,Math.PI,Math.PI*1.36]) {
      const [px,py]=point(a);
      direction(ctx,px,py,Math.atan2(-ry*Math.cos(a)*sign,rx*Math.sin(a)*sign),Math.cos(a)*sign>0?hot:cold);
    }
    caption(ctx,"高空回流",centerX,centerY-ry);
    caption(ctx,sign>0?"海风  →":"←  陆风",centerX,centerY+ry);
    caption(ctx,"上升",centerX+rx*sign*.69,centerY,"#fff0dd","#964317");
    caption(ctx,"下沉",centerX-rx*sign*.69,centerY,"#e6f6ff","#135579");
  } else caption(ctx,"温差很小 · 环流弱",centerX,centerY);
  caption(ctx,"海面 "+sea.toFixed(1)+" °C",w*.24,h-21,"#f0faffea","#155e79");
  caption(ctx,"陆地 "+land.toFixed(1)+" °C",w*.76,h-21,"#fff5e9ee","#754726");
}
