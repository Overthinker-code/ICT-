import {instrument,dragInstrument,fmt,aqua,clay,ink,mist,sea} from "./bench-drawing.mjs";

// Two-dimensional rectangular tank, unit depth. Lengths in cm, time in s.
// Each new acceleration is an independent trial starting at the initial fill.
export function surfaceTrial(s){
  const {tankWidth:width,tankHeight:height,liquidFill:fill,tankAccel:a,gravity:g}=s;
  if(![width,height,fill,a,g,s.progress,s.slosh].every(Number.isFinite)||![0,1].includes(s.slosh)||s.progress<0||s.progress>100||!(width>=6&&width<=300&&height>=6&&height<=240&&fill>=10&&fill<=90&&Math.abs(a)<=30&&g>=9&&g<=10))
    throw RangeError("液面模型参数超出量程");
  const depth=height*fill/100,rise=Math.abs(a)*width/g;
  // Integrating the linear surface clipped against bottom and rim gives a
  // trapezoid until the far wall dries, and a triangle beyond that point.
  const capacity=rise<=height?height-rise/2:height*height/(2*rise);
  const keep=Math.min(depth,capacity),dry=rise>2*keep;
  const high=Math.min(height,dry?Math.sqrt(2*keep*rise):keep+rise/2);
  const slope=Math.abs(a)/g;
  const spillAt=g/width*(depth>=height/2?2*(height-depth):height*height/(2*depth));
  const wet=dry?high/slope:width;
  const draw=x=>Math.max(0,high-slope*(a<0?width-x:x));
  const widthM=width*.01,depthM=depth*.01;
  const first=Math.PI/widthM;
  const omega=Math.sqrt(g*first*Math.tanh(first*depthM));
  const period=2*Math.PI/omega;
  // A small horizontal step excites the odd modes of a rectangular tank.
  // The equilibrium ramp has cosine coefficients 4 a L / (g n² π²).
  // Limit this transient view to small slopes and adequate freeboard.
  const allowed=rise<=.8*Math.min(depth,height-depth)&&slope<=.22;
  const dynamic=allowed&&!!s.slosh;
  const t=dynamic?4*period*s.progress/100:0;
  const modes=[];
  if(dynamic)for(let n=1;n<=15;n+=2){
    const k=n*first,wn=Math.sqrt(g*k*Math.tanh(k*depthM));
    const z=.09,b=Math.sqrt(1-z*z);
    const step=1-Math.exp(-z*wn*t)*(Math.cos(b*wn*t)+z/b*Math.sin(b*wn*t));
    modes.push([k*.01,4*a*width/g/(n*n*Math.PI**2)*step]);
  }
  const level=dynamic?x=>depth+modes.reduce((v,[k,A])=>v+A*Math.cos(k*x),0):draw;
  const readings={leftDepth:level(0),rightDepth:level(width),spillAt,
    overflow:Math.max(0,(depth-keep)/depth*100),period,...(dynamic?{elapsed:t}:{})};
  readings.depthGap=Math.abs(readings.leftDepth-readings.rightDepth);
  if(readings.overflow<1e-10)readings.overflow=0;
  return {readings,depth,high,wet,draw,level,allowed,dynamic,dry};
}

function apparatus(c,w,h,s,m){
  const {line,rect,dot,label,arrow,handle,font}=instrument(c,w);
  const {tankWidth:L,tankHeight:H,tankAccel:a,gravity:g}=s;
  const left=w*.16,right=w*.78,mid=(left+right)/2;
  const bottom=h-94,zoom=Math.min((right-left)/L,(bottom-52)/H),half=L*zoom/2;
  const X=x=>mid-half+x*zoom,Y=z=>bottom-z*zoom;
  const lowX=X(0),highX=X(L),top=Y(H);
  const {leftDepth,rightDepth,overflow}=m.readings;
  const head=a>0?"向右加速":a<0?"向左加速":"加速度为零";
  label(head+"   "+fmt(Math.abs(a))+" m/s²",mid,18,ink,w*.48);
  if(a)arrow(mid,36,mid+Math.sign(a)*Math.min(w*.27,22+Math.abs(a)*w*.01),36,clay);
  else dot(mid,36,3,clay);
  rect(lowX,top,2*half,bottom-top,"#fff",3);
  c.beginPath();c.rect(lowX,top,2*half,bottom-top);c.save();c.clip();
  const end=m.dry?m.wet:L,start=a<0?L-end:0;
  const points=f=>Array.from({length:113},(_,i)=>{
    const x=start+i*end/112;
    return [X(x),Y(f(x))];
  });
  const surf=points(m.level);
  const grad=c.createLinearGradient(0,Y(Math.max(m.high,leftDepth,rightDepth)),0,bottom);
  grad.addColorStop(0,"#abe5eabd");grad.addColorStop(.17,"#74cdded9");grad.addColorStop(1,"#237eb4c4");
  c.beginPath();c.moveTo(X(start),bottom);
  for(const pt of surf)c.lineTo(...pt);
  c.lineTo(X(start+end),bottom);c.fillStyle=grad;c.fill();
  line(surf,sea,2.5);
  if(m.dynamic)line(points(m.draw),aqua,1.7,[5,5]);
  else line([[lowX,Y(m.depth)],[highX,Y(m.depth)]],mist,1.4,[5,5]);
  c.restore();
  line([[lowX,top],[lowX,bottom],[highX,bottom],[highX,top]],"#547581",4);
  for(const side of [lowX,highX])for(let i=1;i<=9;i++){
    const at=Y(H*i/10);
    line([[side,at],[side+(side===lowX?6:-6),at]],"#557c8a",1);
  }
  rect(lowX-13,bottom+3,half*2+26,11,"#53717b",4);
  for(const x of [mid-half*.7,mid+half*.7]){
    dot(x,bottom+20,9,ink);dot(x,bottom+20,4,"#bdd2d6");
  }
  line([[12,bottom+30],[w-12,bottom+30]],mist,2);
  for(const [x,dir,dep] of [[lowX,-1,leftDepth],[highX,1,rightDepth]]){
    const y=Y(dep);
    label(fmt(dep)+" cm",x+dir*12,y,sea,w*.13,font-1,dir===1?"left":"right");
    handle(x,y,sea);
  }
  if(overflow>0){
    const x=a>0?lowX-6:highX+6,dir=Math.sign(-a);
    for(let k=0;k<3;k++)dot(x+dir*(5+3*k),top+20+9*k,2.8,sea);
    label("溢出",x+dir*16,top-24,clay,40);
  }
  const vx=w*.91,vy=64;
  if(top>132||highX<w*.72||Y(rightDepth)>105){
    const angle=Math.atan2(a,g),dx=-Math.sin(angle)*25,dy=Math.cos(angle)*25;
    arrow(vx,vy,vx+dx,vy+dy,aqua);dot(vx,vy,3,aqua);
    label("等效重力",vx,vy-15,aqua,w*.17,font-1);
  }
  const range=w*.68;
  const x=a=>w*.5+range*.5*a/30;
  const y=h-31;
  line([[x(-30),y],[x(30),y]],"#b7d4d4",6);
  if(m.readings.spillAt<=30)for(const sign of [-1,1])
    line([[x(30*sign),y],[x(sign*m.readings.spillAt),y]],"#d4865a",6);
  line([[x(0),y-7],[x(0),y+8]],ink,1);
  label("向左",w*.08,y,ink,w*.14);label("向右",w*.92,y,ink,w*.14);
  handle(x(a),y,clay);
  label(m.dynamic?"绿虚线 · 稳定液面":"灰虚线 · 初始液面",mid,h-10,mist,w*.74,font-1);
}
export function freeSurface({scene,stage,state,canvasView,control,button,animate,status,set}){
  let trial;
  const draw=canvasView(stage,(c,w,h,s)=>apparatus(c,w,h,s,trial));
  const canvas=stage.querySelector("canvas");
  canvas.dataset.minHeight="316";
  canvas.style.height="clamp(316px,58vw,410px)";
  const stop=animate("观察晃动","progress",100,11,{once:true});
  function setSlow(){
    const bound=Math.min(.18,.65*Math.min(state.liquidFill,100-state.liquidFill)/100*state.tankHeight/state.tankWidth)*state.gravity;
    const tankAccel=Math.sign(state.tankAccel||1)*Math.min(Math.abs(state.tankAccel)||1,Math.max(.01,Math.floor(bound*100)/100));
    return {tankAccel,slosh:1,progress:0};
  }
  let staticTrial;
  const toggle=button("小幅晃动",()=>{
    stop();
    if(trial.dynamic){set({slosh:0,progress:0,tankAccel:staticTrial??state.tankAccel});return;}
    staticTrial=state.tankAccel;
    set({...setSlow(),progress:6});
  });
  button("反向",()=>{stop();set({tankAccel:-state.tankAccel||1});});
  const edge=button("临界",()=>{stop();set({tankAccel:Math.sign(state.tankAccel||1)*trial.readings.spillAt,slosh:0});});
  control("tankAccel","水平加速度",-30,30,.01,"m/s²",()=>({slosh:0}));
  control("liquidFill","初始水量",10,90,.1,"%",()=>({slosh:0}));
  control("tankWidth","容器内宽",6,300,.1,"cm",()=>({slosh:0}));
  control("tankHeight","容器高度",6,240,.1,"cm",()=>({slosh:0}));
  dragInstrument(canvas,({x,y,w,h})=>{
    stop();const prev={...state};
    if(y>h-56){
      const move=p=>set({slosh:0,tankAccel:fmt((p.x/w-.5)*60/.68)});
      move({x});return move;
    }
    const scale=Math.min(w*.62/prev.tankWidth,(h-146)/prev.tankHeight);
    const side=x>w*.47?1:-1;
    return p=>set({slosh:0,tankAccel:fmt(prev.tankAccel+(p.y-y)*side*prev.gravity*2/(scale*prev.tankWidth))});
  });
  return {stop,cues:{slope:()=>({...scene.defaults}),reverse:()=>({tankAccel:-scene.defaults.tankAccel,slosh:0}),
    edge:()=>({slosh:0,tankAccel:Math.sign(scene.defaults.tankAccel||1)*Math.min(30,trial.readings.spillAt*1.12)}),
    slosh:()=>{staticTrial=state.tankAccel;return {...setSlow(),progress:14};}},
    render(s){
      trial=surfaceTrial(s);if(!trial.dynamic)staticTrial=undefined;
      draw(s);stop.setVisible(trial.dynamic);stop.setEnabled(trial.dynamic);
      edge.disabled=trial.readings.spillAt>30;
      edge.title=edge.disabled?"临界值超出量程，可加水或加宽水槽":"刚好到达槽口";
      toggle.textContent=trial.dynamic?"返回静态":"小幅晃动";
      const r=trial.readings;
      const tip=trial.dynamic?"微小加速的慢放示例，绿虚线是平衡位置。":
        (s.tankAccel===0?"两侧齐平。":(s.tankAccel>0?"左高右低。":"右高左低。"))+
        "两壁水深差 "+fmt(r.depthGap)+" cm。"+
        (r.overflow>0?"强加速时稳态最多能保留原水量的 "+fmt(100-r.overflow,1)+"%。":trial.dry?"较低一端已露底。":"拖动液面或底部橙点。")+
        "各次调参从原水量独立比较。";
      if(status.textContent!==tip)status.textContent=tip;
      return r;
    }};
}
