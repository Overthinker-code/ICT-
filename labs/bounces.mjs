// Between impacts the exact free-flight solution avoids integration drift.
// Invert the cumulative geometric sum to skip the arbitrarily short last flights.
export function bounceAt({drop,bounceRatio,accelG,progress}){
  const e=Math.sqrt(bounceRatio/100),first=Math.sqrt(2*drop/accelG);
  const totalTime=e===1?null:first*(1+e)/(1-e);
  const totalDistance=e===1?null:drop*(1+e*e)/(1-e*e);
  const windowTime=Math.min(totalTime??Infinity,first*11);
  const elapsed=windowTime*Math.max(0,Math.min(progress,100))/100;
  let heightNow=0,flight=0,velocity=0;
  if(elapsed<first){
    heightNow=Math.max(0,drop-accelG*elapsed**2/2);velocity=-accelG*elapsed;
  }else if(e>0&&(e===1||elapsed<totalTime)){
    const rem=elapsed-first;
    const raw=e===1?rem/(2*first):Math.log1p(-Math.min(1-Number.EPSILON,rem/(totalTime-first)))/Math.log(e);
    flight=Math.floor(raw+1e-11)+1;
    const start=e===1?2*first*(flight-1):-(totalTime-first)*Math.expm1((flight-1)*Math.log(e));
    const dt=Math.max(0,rem-start),rise=first*e**flight;
    velocity=accelG*(rise-dt);heightNow=Math.max(0,accelG*dt*(rise-dt/2));
  }
  return {heightNow,flight,elapsed,velocity,totalTime,totalDistance,e,first,windowTime};
}
export function bounces({scene,button,control,animate,status,set,stage,canvasView,state}){
  stage.setAttribute("aria-label","竖直反弹轨迹与高度时间图，拖动小球调整释放高度，拖动右图改变时刻。");
  const stop=animate("播放反弹","progress",100,()=>100/(bounceAt(state).windowTime/bounceAt(state).first*1.8),{once:true});
  const f=v=>String(Number(v.toPrecision(4)));
  const jump=key=>{
    const r=bounceAt(state);
    return {progress:key==="limit"?100:(key==="drop"?r.first:r.first*(1+r.e))*100/r.windowTime};
  };
  button("首次落地",()=>{stop();set(jump("drop"));});
  button("反弹最高点",()=>{stop();set(jump("apex"));});
  button("不损失高度",()=>{stop();set({bounceRatio:100,progress:0});});
  control("drop","释放高度",.05,20,.05,"m");
  control("bounceRatio","反弹高度比",0,100,1,"%");
  control("accelG","重力加速度",1,25,.1,"m/s²");
  control("progress","时间进度",0,100,.01,"%");
  const draw=canvasView(stage,(c,w,h,s)=>{
    const r=bounceAt(s),floor=h-38,top=42,col=w*.27,ball=col*.55,X=t=>col+(w-18-col)*t/r.windowTime;
    const Y=v=>floor-(floor-top)*v/s.drop;
    const size=Math.min(16,col*.13);
    const seg=(x,y,u,v,color,b=1,dash=[])=>{
      c.strokeStyle=color;c.lineWidth=b;c.setLineDash(dash);
      c.beginPath();c.moveTo(x,y);c.lineTo(u,v);c.stroke();c.setLineDash([]);
    };
    function text(t,x,y,color="#37575c",align="left"){
      c.font="600 12px system-ui";c.textAlign=align;c.fillStyle=color;c.fillText(t,x,y);
    }
    const cyan="#08756b",orange="#b75d22",ink="#395e72";
    c.fillStyle="white";c.fillRect(0,0,w,h);c.fillStyle="#edf6f5";c.fillRect(0,0,col-12,h);
    text(f(s.drop)+" m",ball,19,ink,"center");
    text("高度 / m",col,19,ink);text("t = "+f(r.elapsed)+" s",w-16,19,cyan,"right");
    const B=Y(r.heightNow);
    for(const v of [s.drop,s.drop*.5,0])seg(10,Y(v),w-18,Y(v),"#d1e0df",1,[4,4]);
    seg(col,top-9,col,floor,ink);seg(col,floor,w-14,floor,ink);
    text("0",col,floor+20);text(f(r.windowTime)+" s",w-15,floor+20,ink,"right");
    seg(8,floor+size,col-20,floor+size,ink,2.5);
    c.fillStyle="#779293";c.beginPath();c.ellipse(ball,floor+size,size*.86,2.6,0,0,Math.PI*2);c.fill();
    seg(ball,top,ball,B,cyan,1.5,[2,5]);
    const gradient=c.createRadialGradient(ball-size*.43,B-size*.48,.4,ball,B,size);
    gradient.addColorStop(0,"#ffe8be");gradient.addColorStop(.55,"#de8848");gradient.addColorStop(1,"#a24e26");
    c.fillStyle=gradient;c.beginPath();c.arc(ball,B,size,0,Math.PI*2);c.fill();
    const x=X(r.elapsed);
    seg(col,B,x,B,"#b76b39",1.2,[4,4]);
    let t=r.first;
    c.save();c.beginPath();c.rect(col-1,top-3,w-16-col,floor-top+5);c.clip();
    const curve=new Path2D();
    curve.moveTo(col,top);curve.quadraticCurveTo(X(r.first/2),top,X(r.first),floor);
    for(let i=1;i<100&&t<r.windowTime&&r.e;i++){
      const dt=r.first*r.e**i;
      if(X(t+dt)-X(t)<.23)break;
      curve.quadraticCurveTo(X(t+dt),Y(2*s.drop*r.e**(2*i)),X(t+2*dt),floor);
      t+=2*dt;
    }
    c.strokeStyle="#89a8a9";c.lineWidth=2;c.stroke(curve);
    c.beginPath();c.rect(col-1,0,x-col+1,h);c.clip();c.strokeStyle=cyan;c.lineWidth=3;c.stroke(curve);c.restore();
    seg(x,floor,x,B,orange,1.7);
    c.fillStyle=orange;c.beginPath();c.arc(x,B,5,0,Math.PI*2);c.fill();
  });
  const canvas=stage.querySelector("canvas");canvas.style.cssText="touch-action:none;cursor:crosshair";
  let vertical,dragStart;
  function move(e){
    const r=canvas.getBoundingClientRect(),y=r.bottom-e.clientY-38;
    set(vertical?{drop:Math.round(100*dragStart.height*Math.exp((y-dragStart.y)*4/(r.height-80)))/100,progress:0}:{progress:(e.clientX-r.left-r.width*.27)/(r.width*.73-18)*100});
  }
  canvas.onpointerdown=e=>{
    stop();canvas.setPointerCapture(e.pointerId);
    const r=canvas.getBoundingClientRect();vertical=e.clientX-r.left<r.width*.25;
    if(!vertical)move(e);else {dragStart={height:state.drop,y:r.bottom-e.clientY-38};set({progress:0});}
  };
  canvas.onpointermove=e=>{if(canvas.hasPointerCapture(e.pointerId))move(e);};
  return {stop,cues:{drop:()=>jump("drop"),apex:()=>jump("apex"),limit:()=>jump("limit")},
    render(s){
      const {heightNow,elapsed,first,totalTime,windowTime,e,flight,velocity}=bounceAt(s);
      draw(s);
      const phase=elapsed<first-1e-9?"自由下落":Math.abs(elapsed-first)<1e-9?"首次触地":totalTime!=null&&elapsed>=totalTime-1e-9?"达到时间极限":flight?"第 "+flight+" 次反弹"+(Math.abs(velocity)<1e-6?"的顶点":velocity>0?"上升":"下降"):"首次落地";
      status.textContent=phase+"。"+(e===1?"高度不变，理想模型会一直弹下去。":("相邻两次往返的时间比为 "+f(e)+"。"))+
        ((totalTime??Infinity)>windowTime?"只画前 "+f(windowTime)+" 秒。":"")+"拖左侧调高度，拖右图查时刻。";
      return {heightNow,first,totalTime,elapsed};
    }};
}
