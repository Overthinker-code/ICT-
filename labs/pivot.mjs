import { dragOnCanvas } from "./experiments.mjs";
import { clamp,tau } from "./models.mjs";

const rad=Math.PI/180;
const fmt=x=>String(Number(x.toPrecision(4)));
const clean=x=>Math.abs(x)<1e-11?0:x;
const positive=x=>Math.max(0,clean(x));

export const pivotLimits={
  length:[.1,6],pegRatio:[5,95],releaseAngle:[5,90],gravity:[1,30],mass:[.01,10],
};

// Exact energy integral for a point pendulum. Near a turning point the
// substitution sin(theta/2)=k sin(u) removes the square-root singularity.
// Inverting the monotone time integral avoids drift and supports scrubbing.
function arcClock(radius,g,drop,limit){
  const scale=Math.sqrt(radius/g),k2=drop/(2*radius),k=Math.sqrt(k2);
  const turning=k2<=.75;
  const end=turning?(Math.abs(1-Math.cos(limit)-2*k2)<1e-13?Math.PI/2:
    Math.asin(clamp(Math.sin(limit/2)/k,0,1))):limit;
  const timeSlope=turning?u=>scale/Math.sqrt(1-k2*Math.sin(u)**2)
    :u=>scale/Math.sqrt(2*(2*k2-1+Math.cos(u)));
  const n=limit>Math.PI?1536:512,du=end/n;
  const times=new Float64Array(n+1),slopes=new Float64Array(n+1);
  let a=timeSlope(0);slopes[0]=1/a;
  for(let i=1;i<=n;i++){
    const b=timeSlope(i*du);
    times[i]=times[i-1]+du*(a+4*timeSlope((i-.5)*du)+b)/6;
    slopes[i]=1/b;a=b;
  }
  function at(t){
    if(t<=0)return 0;
    if(t>=times[n])return limit;
    let i=0,j=n;
    while(j-i>1){
      const m=(i+j)>>1;
      if(times[m]<=t)i=m;else j=m;
    }
    const h=times[j]-times[i],z=(t-times[i])/h;
    const u=i*du+z*z*(3-2*z)*du+h*z*(1-z)*((1-z)*slopes[i]-z*slopes[j]);
    return turning?2*Math.asin(clamp(k*Math.sin(u),0,1)):u;
  }
  return {duration:times[n],at};
}

export function pivotModel(state){
  const {length:L,releaseAngle,pegRatio,gravity:g,mass:m}=state;
  if(![L,releaseAngle,pegRatio,g,m].every(Number.isFinite)||
    !(L>0&&releaseAngle>0&&releaseAngle<=90&&pegRatio>0&&pegRatio<100&&g>0&&m>0))
    throw RangeError("需要竖直悬点下方的定钉，释放角在 0° 和 90° 之间。");
  const alpha=releaseAngle*rad,d=L*pegRatio/100,R=L-d;
  const h=L*2*Math.sin(alpha/2)**2;
  const ratio=h/R;
  const mode=ratio<=1+1e-12?"return":ratio>=2.5-1e-12?"loop":"slack";
  const limit=mode==="return"?Math.acos(clamp(1-ratio,-1,1))
    :mode==="loop"?tau:Math.acos(clamp(2*(1-ratio)/3,-1,1));
  const long=arcClock(L,g,h,alpha),short=arcClock(R,g,h,limit);
  const hit=long.duration,exit=hit+short.duration;
  const feature=mode==="loop"?hit+short.duration/2:exit;
  const unhook=exit+short.duration;
  const energy=m*g*h,bottomSpeed=Math.sqrt(2*g*h);
  const angularTolerance=1e-12;
  function circular(time,theta,sign,shortened){
    const radius=shortened?R:L,offset=shortened?d:0;
    const sin=Math.sin(theta),cos=Math.cos(theta);
    const height=radius*(1-cos);
    const speed=Math.abs(h-height)<angularTolerance*L?0:Math.sqrt(Math.max(0,2*g*(h-height)));
    const tension=positive(m*(g*cos+speed**2/radius));
    return {time,x:clean(radius*sin),y:offset+radius*cos,vx:clean(sign*speed*cos),vy:clean(-sign*speed*sin),
      theta,radius,height,tension,speed,kinetic:.5*m*speed**2,potential:m*g*height,shortened,free:false};
  }
  const leave=circular(exit,limit,1,true);
  // During the rising part of free flight the distance to the peg stays
  // strictly below R. Stop at the apex, before another constraint is needed.
  const end=mode==="return"?unhook+hit:mode==="loop"?exit:exit-leave.vy/g;
  function at(time,side="after"){
    time=clamp(time,0,end);
    if(time<hit||time===hit&&side==="before")return circular(time,-long.at(hit-time),1,false);
    if(Math.abs(time-feature)<1e-13&&mode==="loop")return circular(time,Math.PI,1,true);
    if(time<=exit)return circular(time,short.at(time-hit),1,true);
    if(mode==="return"){
      if(time<unhook||time===unhook&&side==="before")
        return circular(time,short.at(unhook-time),-1,true);
      return circular(time,-long.at(time-unhook),-1,false);
    }
    const dt=time-exit;
    const x=leave.x+leave.vx*dt,y=leave.y+leave.vy*dt+.5*g*dt*dt;
    const vx=leave.vx,vy=clean(leave.vy+g*dt),speed=Math.hypot(vx,vy),height=L-y;
    return {time,x,y,vx,vy,theta:null,radius:null,height,tension:0,speed,kinetic:.5*m*speed**2,
      potential:m*g*height,shortened:true,free:true};
  }
  // The two sides of a pivot change occupy different presentation frames
  // but the physical clock and tangential velocity stay exactly the same.
  const freeze=.54;
  const duration=end+3*freeze;
  const percent=u=>100*u/duration;
  const cues={release:0,before:percent(hit+freeze/2),catch:percent(hit+1.5*freeze),
    outcome:percent(feature+2.5*freeze)};
  function frame(progress){
    const u=clamp(progress,0,100)*duration/100;
    if(progress>=100)return {...at(end),marker:"end"};
    if(u<hit)return {...at(u),marker:"approach"};
    if(u<hit+freeze)return {...at(hit,"before"),marker:"before"};
    if(u<hit+2*freeze)return {...at(hit),marker:"catch"};
    if(u<feature+2*freeze)return {...at(u-2*freeze),marker:"rise"};
    if(u<feature+3*freeze)return {...at(feature),marker:"outcome"};
    return {...at(u-3*freeze),marker:"later"};
  }
  function progressAt(time){
    return percent(clamp(time,0,end)+(time>=hit?2*freeze:0)+(time>=feature?freeze:0));
  }
  const before=at(hit,"before"),after=at(hit);
  return {mode,ratio,alpha,L,d,R,g,m,h,limit,hit,feature,unhook,end,energy,bottomSpeed,
    before,after,duration,cues,at,frame,progressAt};
}

export function pivotLayout(w,h,model){
  const reserved=163;
  const room=Math.max(model.R,.36*model.L);
  const scale=Math.min((w-78)/(model.L+room),(h-reserved-42)/model.L);
  const x=w/2+.5*(model.L-room)*scale;
  const y=49+Math.max(0,h-reserved-42-model.L*scale)*.33;
  return {x,y,scale,peg:y+model.d*scale,base:y+model.L*scale,
    handle:x-27,graphLeft:47,graphRight:w-15,graphTop:h-71,graphBottom:h-23};
}

const teal="#087b6b",blue="#345f9d",gold="#ad591a",slate="#526c76",ink="#1b3e42";
function drawPivot(c,w,h,model,frame,trace){
  if(w<175||h<230)return;
  const {x,y,scale,peg,base,handle,graphLeft:left,graphRight:right,graphTop:top,graphBottom:bottom}=pivotLayout(w,h,model);
  const {mode,R,L,d,g,m,h:drop,alpha,limit,hit,feature,end,energy,bottomSpeed}=model;
  const px=p=>x+p*scale,py=p=>y+p*scale;
  const bx=px(frame.x),by=py(frame.y),compact=w<400;
  const sx=x-L*Math.sin(alpha)*scale,sy=py(L-drop);
  c.fillStyle="#fff";c.fillRect(0,0,w,h);c.lineCap="round";c.lineJoin="round";
  function label(text,a,b,fill=slate,align="left",size=11,max=w){
    c.font="550 "+size+"px system-ui,sans-serif";c.textAlign=align;c.textBaseline="middle";
    c.fillStyle=fill;c.fillText(text,a,b,Math.max(2,max));
  }
  function stroke(shade,width=1,dash=[]){
    c.setLineDash(dash);c.lineWidth=width;c.strokeStyle=shade;c.stroke();c.setLineDash([]);
  }
  function line(x,y,u,v,shade,width,dash){
    c.beginPath();c.moveTo(x,y);c.lineTo(u,v);stroke(shade,width,dash);
  }
  function dot(x,y,r,color,edge,width){
    c.beginPath();c.arc(x,y,r,0,tau);c.fillStyle=color;c.fill();
    if(edge)stroke(edge,width);
  }
  function arc(cx,cy,r,a,b,color,width,dash){
    c.beginPath();c.arc(cx,cy,r,Math.PI/2-b,Math.PI/2-a);stroke(color,width,dash);
  }
  function arrow(x,y,u,v,color){
    const length=Math.hypot(u,v);
    if(length<.5)return;
    c.save();c.translate(x,y);c.rotate(Math.atan2(v,u));
    line(0,0,length-1,0,color,1.8);
    const head=Math.min(6,length*.4);
    c.beginPath();c.moveTo(length,0);c.lineTo(length-head,-.57*head);c.lineTo(length-head,.57*head);
    c.closePath();c.fillStyle=color;c.fill();c.restore();
  }
  const caption=frame.marker==="before"?"碰钉前 · 定格":frame.marker==="catch"?"碰钉后 · 定格":
    frame.free?"松绳后 · 抛物线":frame.marker==="outcome"?mode==="return"?"短弧折返":mode==="slack"?"即将松绳":"经过圆顶":
    frame.marker==="end"?(mode==="loop"?"绕钉一周":"回到释放点"):frame.shortened?"绕钉运动":"原悬点运动";
  label(caption,10,16,ink,"left",compact?12:14,w*.43);
  label("t = "+fmt(frame.time)+" s",w-11,16,slate,"right",compact?11:13,w*.4);
  if(w>=385){
    const width=Math.min(116,w-296),start=(w-width)/2;
    label("动能",start-5,16,teal,"right");
    label("势能",start+width+5,blue);
    c.save();
    c.beginPath();c.roundRect(start,12,width,8,4);c.clip();
    c.fillStyle="#7098c9";c.fillRect(start,12,width,8);
    c.fillStyle=teal;c.fillRect(start,12,width*frame.kinetic/energy,8);
    c.restore();
  }
  line(10,31,w-10,31,"#e3ebea");
  // Ghost paths and equal-height reference use one physical scale.
  line(x-22,y,x+22,y,"#435963",4);
  for(let i=-20;i<22;i+=7)line(x+i,y-2,x+i+4,y-7,"#9aafb1");
  line(18,base,w-15,base,"#d3e0df",1,[4,4]);
  if(base-sy>23){
    line(sx-10,sy,mode==="return"?px(R*Math.sin(limit)):x,sy,"#bccbc9",1,[4,4]);
    label("h",sx-13,(sy+base)/2,slate,"right",11);
    line(sx-9,sy,sx-9,base,"#859fa4");
    line(sx-12,sy,sx-6,sy,slate);line(sx-12,base,sx-6,base,slate);
  }
  arc(x,y,L*scale,-alpha,0,"#89c0b2",2,[3,4]);
  arc(x,peg,R*scale,0,limit,"#95b4dc",2,[3,4]);
  if(mode==="slack"){
    c.beginPath();
    for(let i=0;i<=35;i++){
      const z=model.at(feature+(end-feature)*i/35);
      if(i)c.lineTo(px(z.x),py(z.y));else c.moveTo(px(z.x),py(z.y));
    }
    stroke(gold,2,[3,3]);
  }
  if(frame.time>0){
    const angle=frame.shortened?0:frame.theta;
    arc(x,y,L*scale,-alpha,angle,teal,2.1);
    if(frame.shortened)arc(x,peg,R*scale,0,frame.free?limit:frame.theta,blue,2.1);
    if(frame.free){
      c.beginPath();
      for(let j=0;j<=24;j++){
        const point=model.at(feature+(frame.time-feature)*j/24);
        if(j)c.lineTo(px(point.x),py(point.y));else c.moveTo(px(point.x),py(point.y));
      }
      stroke(gold,2.1);
    }
  }
  line(x,y,sx,sy,"#98acac",1,[3,4]);
  dot(sx,sy,9,"#fff",teal,1.2);dot(sx,sy,4.5,"#d1eae4");
  line(x,y,x,peg,frame.shortened?"#36555c":"#b8c9cb",1.7,frame.shortened?[]:[3,4]);
  line(x,frame.shortened?peg:y,bx,by,frame.free?"#94a8ab":"#3d535b",1.8,frame.free?[2,5]:[]);
  dot(x,y,4.6,"#fff","#354c58",2);
  line(x,peg,handle+8,peg,gold,1.6);
  c.beginPath();c.roundRect(handle-9,peg-8,18,16,5);c.fillStyle="#fff4e9";c.fill();stroke("#c98650",1);
  line(handle-4,peg-2,handle+4,peg-2,gold,1.6);line(handle-4,peg+2,handle+4,peg+2,gold,1.6);
  dot(x,peg,5,"#c77938","#fff",1.6);
  if(peg-y>34&&R*scale>25)label("钉",x+10,peg-10,gold,"left",11);
  const radius=compact?7:8;
  const speedFactor=Math.min(38,w*.09)/bottomSpeed;
  const forceFactor=42/model.after.tension;
  function vector(dx,dy,factor,color){
    const l=Math.hypot(dx,dy);
    if(l<1e-7)return;
    const norm=Math.min(42,factor*l)/l;
    const t=radius/l;
    arrow(bx+dx*t,by+dy*t,dx*norm,dy*norm,color);
  }
  vector(frame.vx,frame.vy,speedFactor,blue);
  if(!frame.free)vector(-Math.sin(frame.theta)*frame.tension,-Math.cos(frame.theta)*frame.tension,forceFactor,teal);
  vector(0,m*g,forceFactor,gold);
  const fill=c.createRadialGradient(bx-2.4,by-3,1,bx,by,radius);
  fill.addColorStop(0,"#f3fffe");fill.addColorStop(.44,"#56a69a");fill.addColorStop(1,"#0d645c");
  dot(bx,by,radius,fill,"#195951",1);
  // Motion in a small loop needs its own magnified view at short peg radii.
  if(R/L<.32 && y+L*scale-R*2*scale>y+66){
    const r=Math.min(30,(w-x-14)*.42),cx=w-r-14,cy=y+r+16;
    if(r>13){
      arc(cx,cy,r,0,tau,"#d7e6eb",1);
      line(cx,cy,cx,cy+r,"#b5c5cb",1,[2,2]);
      arc(cx,cy,r,0,limit,blue,1.5,[3,3]);
      dot(cx,cy,3,gold);
      if(frame.shortened){
        const xx=cx+r*frame.x/R,yy=cy+r*(frame.y-d)/R;
        line(cx,cy,xx,yy,slate,1.4,frame.free?[2,2]:[]);
        dot(xx,yy,4.2,teal);
      }
      label("短弧放大",cx,cy+r+12,slate,"center",10);
    }
  }
  const keyY=top-26;
  for(const [k,text,color] of [[0,"速度",blue],[1,"张力",teal],[2,"重力",gold]]){
    const dx=12+k*(compact?49:62);line(dx,keyY,dx+11,keyY,color,2.8);label(text,dx+16,keyY,color);
  }
  label("机械能 "+fmt(energy)+" J",w-11,keyY,ink,"right",11,w-(compact?164:204));
  const maxT=model.after.tension;
  const minT=Math.min(model.at(0).tension,model.at(feature).tension);
  const floorT=minT>.72*maxT?minT-(maxT-minT)*.15:0;
  const X=t=>left+t/end*(right-left),Y=T=>bottom-(T-floorT)/(maxT-floorT)*(bottom-top);
  for(const value of [floorT,maxT]){
    line(left,Y(value),right,Y(value),"#d9e5e4");
    label(fmt(value),left-6,Y(value),slate,"right",10,left-9);
  }
  label("T / N",left-6,(top+bottom)/2,teal,"right",10);
  for(const time of [0,hit,end]){
    if(time===hit&&Math.min(right-X(time),X(time)-left)<(compact?65:73))continue;
    const align=time===end?"right":time===0?"left":"center";
    label(fmt(time)+" s",X(time),bottom+13,slate,align,10,(right-left)*.29);
  }
  c.beginPath();trace.forEach(([time,T],i)=>i?c.lineTo(X(time),Y(T)):c.moveTo(X(time),Y(T)));stroke(teal,1.8);
  for(const datum of [model.before,model.after,model.at(feature)])dot(X(datum.time),Y(datum.tension),3.2,gold,"white",.9);
  line(X(frame.time),top-4,X(frame.time),bottom+3,"#597779",1);
  dot(X(frame.time),Y(frame.tension),4.4,blue,"#fff",1.1);
}

function trajectory(model){
  const {hit,feature,end,unhook,mode}=model;
  const parts=mode==="return"?[0,hit,feature,unhook,end]:[0,hit,feature,end];
  const points=[];
  for(let i=1;i<parts.length;i++){
    const a=parts[i-1],b=parts[i];
    for(let j=0;j<=120;j++){
      const time=j===120?b:a+(b-a)*j/120;
      const p=model.at(time,j===120?"before":"after");
      points.push([time,p.tension,p.x,p.y]);
    }
  }
  return points;
}

export function pivot(lab){
  let frame,model,trace,previous;
  function prepare(state){
    const key=[state.length,state.pegRatio,state.releaseAngle,state.gravity,state.mass].join(",");
    if(key!==previous){
      model=pivotModel(state);
      trace=trajectory(model);
      previous=key;
    }
    return model;
  }
  const view=lab.canvasView(lab.stage,(ctx,w,h)=>drawPivot(ctx,w,h,model,frame,trace));
  const canvas=lab.stage.querySelector("canvas");
  canvas.style.minHeight="409px";
  canvas.tabIndex=0;
  canvas.setAttribute("aria-label","拖动左侧摆球改变释放角，上下拖动橙色把手调整钉位，拖动张力图回看。左右键逐帧。");
  lab.stage.parentElement.querySelector(".metrics").style.gridTemplateColumns="repeat(auto-fit,minmax(min(100%,max(118px,28%)),1fr))";
  lab.control("progress","演示进度",0,100,.1,"%");
  lab.control("releaseAngle","释放角",...pivotLimits.releaseAngle,.1,"°",()=>({progress:0}));
  lab.control("pegRatio","钉距占摆长",...pivotLimits.pegRatio,.1,"%");
  lab.control("length","原摆长",...pivotLimits.length,.01," m");
  const stop=lab.animate("播放","progress",100,()=>100/prepare(lab.state).duration,{once:true});
  const update=p=>lab.set({progress:p});
  const seek=key=>{stop();update(prepare(lab.state).cues[key]);};
  lab.button("碰钉前",()=>seek("before"));
  lab.button("碰钉后",()=>seek("catch"));
  const eventButton=lab.button("折返",()=>seek("outcome"));
  const play=lab.stage.parentElement.querySelector(".toolbar button.primary");
  canvas.onkeydown=e=>{
    if(e.key===" "){e.preventDefault();play?.click();return;}
    if(!["Home","End","ArrowRight","ArrowLeft"].includes(e.key))return;
    e.preventDefault();stop();
    update(e.key==="Home"?0:e.key==="End"?100:lab.state.progress+(e.key==="ArrowRight"?.35:-.35));
  };
  dragOnCanvas(lab.stage,(u,v,w,h)=>{
    const rig=prepare(lab.state);
    const {x,y,scale,peg,handle,graphLeft,graphRight,graphTop}=pivotLayout(w,h,rig);
    const sx=x-rig.L*scale*Math.sin(rig.alpha),sy=y+(rig.L-rig.h)*scale;
    const near=(a,b,r=15)=>Math.hypot(a-u,b-v)<r;
    if(v>graphTop-10){
      stop();
      return (a,b)=>{
        const length=graphRight-graphLeft;
        const t=clamp((a-graphLeft)/length,0,1)*rig.end;
        if(Math.abs(t-rig.hit)<4*rig.end/length){
          const mid=(rig.before.tension+rig.after.tension)/(2*rig.after.tension);
          return update(rig.cues[b<graphTop+48*(1-mid)?"catch":"before"]);
        }
        if(Math.abs(t-rig.feature)<4*rig.end/length)return update(rig.cues.outcome);
        update(rig.progressAt(t));
      };
    }
    const release=near(sx,sy,12);
    if(!release&&(near(handle,peg,16)||near(x,peg,8))){
      stop();
      const current=lab.state.pegRatio,marker=frame.marker;
      return (_,b)=>{
        const pegRatio=clamp(current+100*(b-v)/(scale*rig.L),...pivotLimits.pegRatio);
        const next=prepare({...lab.state,pegRatio});
        lab.set({pegRatio,progress:next.cues[marker]??lab.state.progress});
      };
    }
    if(release || (u<x-5&&Math.abs(Math.hypot(u-x,v-y)-rig.L*scale)<19)){
      stop();
      const start=Math.atan2(x-u,v-y);
      return (a,b)=>{
        const value=(Math.atan2(Math.max(0,x-a),Math.max(0,b-y))-(release?start-rig.alpha:0))/rad;
        lab.set({releaseAngle:clamp(value,...pivotLimits.releaseAngle),progress:0});
      };
    }
    if(!near(x+frame.x*scale,y+frame.y*scale,19))return;
    stop();
    // Choose a continuous branch when the bowl-shaped path is retraced.
    const side=rig.mode==="return"?frame.time>=rig.feature?-1:1:0;
    const allowed=trace.filter(([t])=>(rig.feature-t)*side>=0);
    const offsetX=u-x-frame.x*scale,offsetY=v-y-frame.y*scale;
    return (a,b)=>{
      if(a===u&&b===v)return;
      let best=Infinity,target=frame.time;
      for(const [t,,px,py] of allowed){
        const distance=(x+px*scale+offsetX-a)**2+(y+py*scale+offsetY-b)**2;
        if(distance<best){best=distance;target=t;}
      }
      update(rig.progressAt(target));
    };
  });
  const cues=Object.fromEntries(["release","before","catch","outcome"].map(key=>
    [key,()=>({progress:prepare(lab.state).cues[key]})]));
  return {stop,cues,render(state){
    const rig=prepare(state);
    frame=rig.frame(state.progress);
    view(state);
    eventButton.textContent=rig.mode==="return"?"折返处":rig.mode==="loop"?"圆顶":"松绳点";
    const note=rig.mode==="return"?(Math.abs(rig.ratio-1)<1e-10?"短绳恰到水平，速率和张力同时为零，随后回摆。":"回摆，最高点等高。"):
      rig.mode==="loop"?(Math.abs(rig.ratio-2.5)<1e-10?"临界过顶，顶点张力为零。":"张力始终为正，能绕钉一周。"):
      "张力先降至零，脱离圆弧后作抛体运动。";
    const message=frame.marker==="before"||frame.marker==="catch"?
      "同一时刻，速率都是 "+fmt(rig.bottomSpeed)+" m/s。张力从 "+fmt(rig.before.tension)+" N 增至 "+fmt(rig.after.tension)+" N。":
      frame.free?"绳已松弛，虚线只标距离。演示到自由飞行最高点，不推算再次绷紧。":
      "拖左侧圆点改释放角，上下拖橙色把手改钉位。h/r ≈ "+fmt(rig.ratio)+"，"+note;
    if(lab.status.textContent!==message)lab.status.textContent=message;
    const {time,speed,tension,height,kinetic,potential,radius}=frame;
    return {time,speed,tension,height,kinetic,potential,radius};
  }};
}
