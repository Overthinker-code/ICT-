import { readingText } from "./reading-text.mjs";
import { dragOnCanvas } from "./experiments.mjs";
import { clamp } from "./models.mjs";

const rad=Math.PI/180;
const fmt = readingText;

// K(sin(a/2)) = π / (2 AGM(1,cos(a/2))). See NIST DLMF 19.8.5.
export function finiteAnglePeriod(degrees,length,gravity) {
  let a=1,b=Math.cos(degrees*rad/2);
  for(let i=0;i<12&&Math.abs(a-b)>Number.EPSILON;i++)[a,b]=[(a+b)/2,Math.sqrt(a*b)];
  return 2*Math.PI*Math.sqrt(length/gravity)/a;
}

// Integrate the undamped equation in τ=t√(g/L). Use one periodic lookup
// per release angle so long playback and scrubbing never accumulate drift.
export function pendulumMotion(degrees,length,gravity) {
  const period=finiteAnglePeriod(degrees,length,gravity),n=512;
  const h=period*Math.sqrt(gravity/length)/n, samples=new Float64Array(n+1);
  let a=degrees*rad,v=0;
  for(let i=0;i<n;i++){
    samples[i]=a/rad;
    const a1=v,b1=-Math.sin(a);
    const a2=v+h*b1/2,b2=-Math.sin(a+h*a1/2);
    const a3=v+h*b2/2,b3=-Math.sin(a+h*a2/2);
    const a4=v+h*b3,b4=-Math.sin(a+h*a3);
    a+=h*(a1+2*a2+2*a3+a4)/6;
    v+=h*(b1+2*b2+2*b3+b4)/6;
  }
  samples[n]=samples[0];
  return {period,degrees,length,gravity,at(seconds){
    const f=(seconds/period%1)*n,i=Math.floor(f);
    return samples[i]+(samples[i+1]-samples[i])*(f-i);
  }};
}

const colors=["#08786c","#3b66ac"],gray="#516b70",ink="#193738";
const pivot=49;
function geometry(w,h) {
  const floor=Math.round(h*.55),len=Math.max(1,Math.min(w/4-16,floor-pivot-19));
  return {floor,len,x0:29,x1:w-18,top:floor+35,bottom:h-25};
}
export function largeAngle(lab){
  const {defaults:d,input}=lab.scene;
  const duration=2.2*finiteAnglePeriod(90,Math.max(d.left,d.right),d.gravity);
  const motion=[];
  function pair(s){
    for(const [i,side] of ["left","right"].entries()){
      const old=motion[i],a=s[side+"Angle"];
      if(!old||old.degrees!==a||old.length!==s[side]||old.gravity!==s.gravity)
        motion[i]=pendulumMotion(a,s[side],s.gravity);
    }
    return motion;
  }
  const firstPeriod=()=>Math.min(...pair(lab.state).map(m=>m.period));
  const draw=lab.canvasView(lab.stage,(ctx,w,h,s)=>{
    if(w<100||h<100)return;
    const {floor,len,x0,x1,top,bottom}=geometry(w,h);
    const px=t=>x0+(x1-x0)*t/duration;
    const py=a=>top+(bottom-top)*(1-a)/2;
    const half=w/2;
    function label(text,x,y,color=ink,size=12,align="center",limit=w){
      ctx.fillStyle=color;ctx.font="550 "+size+"px system-ui, sans-serif";
      ctx.textAlign=align;ctx.textBaseline="middle";ctx.fillText(text,x,y,limit);
    }
    function path(color,width=1,dash=[]){
      ctx.lineWidth=width;ctx.strokeStyle=color;ctx.setLineDash(dash);ctx.stroke();ctx.setLineDash([]);
    }
    function line(x,y,u,v,color,width,dash) {
      ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(u,v);path(color,width,dash);
    }
    function ball(x,y,r,color,border){
      ctx.beginPath();ctx.arc(x,y,r,0,2*Math.PI);ctx.fillStyle=color;ctx.fill();
      if(border)path(border,1.3);
    }
    ctx.fillStyle="white";ctx.fillRect(0,0,w,h);
    line(half,11,half,floor-12,"#dfebe9");line(0,floor,w,floor,"#dfebe9");
    const pairData=pair(s);
    pairData.forEach(({degrees,length,at},i)=>{
      const color=colors[i],cx=(i+.5)*half,now=at(s.time),a=degrees*rad;
      const r=len*length/Math.max(s.left,s.right),ballSize=clamp(r*.09,6,10);
      const x=cx+r*Math.sin(now*rad),y=pivot+r*Math.cos(now*rad);
      const mark=i?(input.reference?"右 · 对照":"右摆"):"左摆";
      label(mark+" "+fmt(degrees)+"°  ·  "+fmt(length)+" m",cx,17,color,w<355?11:13,"center",half-12);
      line(cx,pivot,cx,pivot+r+8,"#97afad",1,[3,3]);
      ctx.beginPath();ctx.arc(cx,pivot,r,0,Math.PI);path("#e5eeed",1.1,[3,4]);
      ctx.beginPath();ctx.arc(cx,pivot,r,Math.PI/2-a,Math.PI/2+a);path(color+"55",2.1);
      const gx=cx+r*Math.sin(a),gy=pivot+r*Math.cos(a);
      if(Math.abs(now-degrees)*rad*r>ballSize+1){
        line(cx,pivot,gx,gy,color+"55",1,[3,4]);
        ball(gx,gy,ballSize-1,"white",color+"91");
      }
      line(cx-16,pivot-4,cx+16,pivot-4,"#99aead",3);
      line(cx,pivot,x,y,color,1.9);
      ball(cx,pivot,3.8,ink,"#fff");
      const light=ctx.createRadialGradient(x-ballSize*.35,y-ballSize*.43,.5,x,y,ballSize);
      light.addColorStop(0,"#ddfffe");light.addColorStop(.55,color);light.addColorStop(1,i?"#224171":"#075147");
      ball(x,y,ballSize,light,color);
    });
    label("相对摆角  θ / θ₀",12,floor+15,ink,12,"left",w*.55);
    label("t = "+readingText(s.time)+" s",w-12,floor+15,gray,12,"right",w*.4);
    for(const i of [-1,0,1]){
      line(x0,py(i),x1,py(i),i?"#e1ebeb":"#9eb7b6");
      label(String(i),x0-8,py(i),gray,10,"right");
    }
    const step=Math.ceil(2*duration/Math.max(2,Math.floor((x1-x0)/43)))/2;
    for(let t=0;t<duration;t+=step){
      line(px(t),top,px(t),bottom,"#e1ebeb");label(fmt(t),px(t),bottom+13,gray,10);
    }
    pairData.forEach(({period,degrees,at},i)=>{
      const color=colors[i];
      line(px(period),top-4,px(period),bottom,color+"8a",1,[3,4]);
      ctx.beginPath();
      const points=Math.ceil(Math.max((x1-x0)/2,duration/period*50));
      for(let j=0;j<=points;j++){
        const t=duration*j/points;
        ctx.lineTo(px(t),py(at(t)/degrees));
      }
      path(color,i?2.1:2.3,i?[6,3]:[]);
    });
    const x=px(s.time);
    line(x,top-5,x,bottom+3,"#304f52",1.2);
    pairData.forEach(({degrees,at},i)=>ball(x,py(at(s.time)/degrees),i?3.2:4.9,colors[i],"white"));
  });
  const canvas=lab.stage.querySelector("canvas");
  canvas.style.minHeight="278px";
  lab.control("leftAngle","左摆释放角",.1,90,.1,"°",()=>({time:0}));
  lab.control("rightAngle","右摆释放角",.1,90,.1,"°",()=>({time:0}));
  lab.control("time","共同时间",0,duration,.001," s");
  const stop=lab.animate("同时释放","time",duration,1,{once:true});
  lab.button("比较一周",()=>{stop();lab.set({time:firstPeriod()});});
  lab.button("设为同角",()=>{stop();lab.set({rightAngle:lab.state.leftAngle,time:0});});
  dragOnCanvas(lab.stage,(x,y,w,h)=>{
    const {floor,x0,x1}=geometry(w,h);
    if(y<30)return;
    stop();
    if(y>=floor)return u=>lab.set({time:duration*clamp((u-x0)/(x1-x0),0,1)});
    const i=Number(x>w/2),cx=w*(.25+.5*i);
    return (u,v)=>{
      const a=Math.atan2(Math.abs(u-cx),Math.max(0,v-pivot))/rad;
      lab.set({[i?"rightAngle":"leftAngle"]:clamp(Math.round(a*10)/10,.1,90),time:0});
    };
  });
  return {stop,cues:{
    release:()=>({time:0}),cross:()=>({time:firstPeriod()/4}),compare:()=>({time:firstPeriod()})
  },render(s){
    draw(s);
    const [{period:leftPeriod},{period:rightPeriod}]=pair(s),deltaPeriod=Math.abs(leftPeriod-rightPeriod);
    const verdict=deltaPeriod<1e-12?"两摆同步":(leftPeriod>rightPeriod?"左摆":"右摆")+"周期长 "+fmt(100*deltaPeriod/Math.min(leftPeriod,rightPeriod))+"%";
    const description=verdict+"。实线为左摆，虚线为右摆。拖摆球改角度，拖曲线看同一时刻。";
    if(lab.status.textContent!==description)lab.status.textContent=description;
    return {leftPeriod,rightPeriod,deltaPeriod};
  }};
}
