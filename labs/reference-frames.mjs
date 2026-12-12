const TAU=2*Math.PI;
const clean=v=>Math.abs(v)<1e-10?0:v;
export function frameValues({mode},s){
  const u=s.progress/100;
  if(mode==="lift"){
    const a=(s.upward?1:-1)*s.liftAccel,t=u*6;
    const acceleration=t<1.5?a:t<4.5?0:t<6?-a:0;
    const speedY=a*Math.min(t,1.5,6-t);
    const travel=t<1.5?.5*t*t:t<4.5?1.5*t-1.125:6.75-.5*(6-t)**2;
    return {support:clean(s.personMass*((s.gravity??9.8)+acceleration)),speedY:clean(speedY),acceleration:clean(acceleration),travel:a*travel};
  }
  if(mode==="wheel"){
    const t=u*TAU,r=s.markRadius,R=s.wheelRadius;
    return {angleTurn:u*360,pointX:clean(R*(t-r*Math.sin(t))),pointY:clean(R*(1-r*Math.cos(t))),
      speedRatio:clean(Math.hypot(1-r*Math.cos(t),r*Math.sin(t)))};
  }
  const seconds=3*u,angle=seconds*s.angularRate;
  return {seconds,rotation:angle*360/TAU,rotatingY:clean(-seconds*Math.sin(angle))};
}
function tools(c,w){
  const font=Math.max(11,Math.min(14,w/44));
  const line=(p,color="#648e90",width=1.6,dash=[])=>{
    c.beginPath();c.setLineDash(dash);c.strokeStyle=color;c.lineWidth=width;c.lineCap="round";
    for(const [x,y] of p)c.lineTo(x,y);c.stroke();c.setLineDash([]);
  };
  const arrow=(x,y,u,v,col)=>{
    const angle=Math.atan2(v-y,u-x);
    if(Math.hypot(x-u,y-v)<2)return;
    line([[x,y],[u,v]],col,2.7);
    for(const side of [-1,1])line([[u-8*Math.cos(angle+side*.5),v-8*Math.sin(angle+side*.5)],[u,v]],col,2.4);
  };
  const circle=(x,y,r,col,stroke,width=1.8)=>{
    c.fillStyle=col;c.beginPath();c.arc(x,y,r,0,TAU);c.fill();
    if(stroke){c.strokeStyle=stroke;c.lineWidth=width;c.stroke();}
  };
  const label=(str,x,y,col="#2b5559")=>{
    c.fillStyle=col;c.textAlign="center";c.textBaseline="middle";c.font="600 "+font+"px system-ui";c.fillText(str,x,y);
  };
  return {line,arrow,circle,label};
}
const sea="#087166",blue="#285f9c",rust="#b95024";
function wheel(c,w,h,s){
  const {line,circle,label,arrow}=tools(c,w);
  const R=Math.min((w-36)/(TAU+2.2),(h-68)/2),x0=18+R,y=h*.51;
  const theta=TAU*s.progress/100,cx=x0+theta*R;
  const mark=t=>[x0+R*(t-s.markRadius*Math.sin(t)),y+R*s.markRadius*Math.cos(t)];
  line([[5,y+R],[w-5,y+R]],"#829f9c",2);
  for(let x=18;x<w-5;x+=14)line([[x,y+R],[x-5,y+R+6]],"#b6c8c7");
  circle(cx,y,R,"#ddf1ee91",sea,3);
  for(let i=0;i<8;i++){
    const a=theta+TAU*i/8;line([[cx,y],[cx+R*Math.cos(a),y+R*Math.sin(a)]],"#9ac5bb");
  }
  line(Array.from({length:161},(_,i)=>mark(TAU*i/160)),"#b68c72",1.35,[3,4]);
  line(Array.from({length:161},(_,i)=>mark(theta*i/160)),rust,2.6);
  const [x,z]=mark(theta);
  line([[cx,y],[x,z]],"#485e74",2.3);circle(cx,y,5,sea,"#fff");
  const dx=1-s.markRadius*Math.cos(theta),dy=-s.markRadius*Math.sin(theta);
  const scale=Math.min(34,R*.7);
  arrow(x,z,x+scale*dx,z+scale*dy,blue);circle(x,z,6,rust,"white");
  label("轮心",cx,y-16,sea);
  label("●  标记点轨迹",w*.24,17,rust);label("→  瞬时速度",w*.76,17,blue);
  label("左右拖动轮子 · 蓝箭头长度按速度比显示",w/2,h-13);
}
function disk(c,w,h,s){
  const {line,circle,label}=tools(c,w);
  const u=s.progress/100,R=Math.min(w*.206,h*.5-36),y=h*.5+6;
  for(let j=0;j<2;j++){
    const x=w*(j?.75:.25),theta=3*s.angularRate*u;
    label(j?"随盘转动的视角":"地面固定的视角",x,19,j?blue:sea);
    circle(x,y,R,j?"#e4eff8":"#e3f2ee",j?blue:sea);
    for(let i=0;i<12;i++){
      const a=TAU*i/12+(j?0:theta);
      line([[x,y],[x+R*Math.cos(a),y-R*Math.sin(a)]],i?"#bdcfce":"#427b83",i?1:2.5);
    }
    const at=t=>[x+R*t*(j?Math.cos(3*s.angularRate*t):1),y+R*t*(j?Math.sin(3*s.angularRate*t):0)];
    line(Array.from({length:141},(_,i)=>at(u*i/140)),rust,2.6);
    circle(...at(u),6,rust,"#fff");circle(x+R*Math.cos(j?0:theta),y-R*Math.sin(j?0:theta),4,sea,"white");
  }
  label("绿色标记固定在盘沿 · 橙色为小球",w/2,h-14);
}
function elevator(c,w,h,s){
  const {line,circle,label,arrow}=tools(c,w);
  const {travel,acceleration,speedY,support}=frameValues({mode:"lift"},s);
  const x=w*.23,H=Math.min(h*.5,154),W=Math.min(153,w*.36);
  const floor=h-24-(h-H-50)*((s.upward?0:1)+travel/(s.liftAccel*6.75));
  c.fillStyle="#e9f1f4";c.fillRect(x-W*.54,0,W*1.08,h);
  for(let i=1;i<5;i++)line([[x-W*.56,h*i/5],[x+W*.56,h*i/5]],"#b7c8ce",1,[3,4]);
  c.fillStyle="#fff";c.fillRect(x-W*.5,floor-H,W,H);c.strokeStyle="#638691";c.lineWidth=3;c.strokeRect(x-W*.5,floor-H,W,H);
  line([[x,floor-H],[x,0]],"#6f8389",4);
  const a=H*.01;
  c.save();c.translate(x,floor-10);c.scale(a,a);
  c.fillStyle=sea;c.fillRect(-22,0,44,5);
  line([[-9,-1],[-6,-27],[6,-27],[9,-1]],"#355375",7);
  line([[-13,-27],[-8,-44],[8,-44],[13,-27]],sea,5);
  line([[0,-45],[0,-25]],sea,15);
  circle(0,-59,8,"#cf8152");c.restore();
  const y=h*.46,X=w*.61,Y=w*.81;
  label(s.progress>=100?"已停稳":Math.abs(acceleration)<.05?"匀速运动":acceleration*speedY>0||s.progress===0?"加速启动":"减速制动",w*.72,20);
  const base=.16*h;
  arrow(X,y+base/2,X,y+base/2-base*support/((s.gravity??9.8)*s.personMass),blue);
  arrow(Y,y-base/2,Y,y+base/2,rust);
  label("支持力",X,y+base*.92,blue);label("重力",Y,y+base*.92,rust);
  label("秤示数 "+clean(support/(s.gravity??9.8)).toFixed(1)+" kg",w*.71,h*.77,sea);
  line([[w*.5,h-27],[w*.96,h-27]],"#9eb1b6",3);
  circle(w*(.5+.46*s.progress/100),h-27,6,sea,"white");
  label(Number((s.progress*.06).toFixed(2))+" s",w*.73,h-11);
}
export function referenceFrames(lab){
  const {scene,button,control,stage,state,set,choice,animate,status,canvasView}=lab;
  const mode=scene.input.mode,drawFrame=({lift:elevator,disk,wheel})[mode];
  stage.setAttribute("aria-label",scene.title+"。拖动画面可在同一过程里来回观察。");
  const draw=canvasView(stage,(c,w,h,s)=>drawFrame(c,w,h,s));
  const stop=animate("播放运动","progress",100,mode==="lift"?10:8.5,{once:true});
  let cues;
  if(mode==="lift"){
    choice("upward",[["上行",1],["下行",0]]);
    control("personMass","质量",25,120,1,"kg");
    control("liftAccel","加速度大小",.5,5,.1,"m/s²");
    cues={start:()=>({progress:12}),steady:()=>({progress:50}),brake:()=>({progress:88})};
  }else if(mode==="wheel"){
    control("markRadius","标记半径 / 轮半径",0,1,.01);
    control("wheelRadius","轮半径",.2,3,.05,"m");
    button("标在轮心",()=>{stop();set({markRadius:0});});
    button("标在轮缘",()=>{stop();set({markRadius:1});});
    cues={bottom:()=>({progress:0,markRadius:1}),top:()=>({progress:50,markRadius:1}),full:()=>({progress:100})};
  }else{
    control("angularRate","盘面角速度",-2,2,.05,"rad/s");
    button("静止对照",()=>{stop();set({angularRate:0});});
    button("反向旋转",()=>{stop();set({angularRate:-state.angularRate||-1});});
    cues={start:()=>({progress:0}),turn:()=>({progress:48}),end:()=>({progress:100})};
  }
  control("progress","运动进度",0,100,.1,"%");
  const canvas=stage.querySelector("canvas");canvas.style.cssText="touch-action:none;cursor:grab";
  let start;
  canvas.onpointerdown=e=>{stop();start={x:e.clientX,y:e.clientY,p:state.progress};canvas.setPointerCapture(e.pointerId);};
  canvas.onpointermove=e=>{
    if(!canvas.hasPointerCapture(e.pointerId)||!start)return;
    const dx=e.clientX-start.x,dy=e.clientY-start.y;
    if(mode==="lift"&&Math.abs(dy)>Math.abs(dx)){
      const fraction=Math.min(1,Math.max(0,(Math.abs(frameValues(scene.input,{...state,progress:start.p}).travel)/state.liftAccel/6.75)-dy*(state.upward?1:-1)/Math.max(30,canvas.height/Math.min(2,devicePixelRatio||1)*.5-50)));
      const d=fraction*6.75,seconds=d<1.125?Math.sqrt(2*d):d>5.625?6-Math.sqrt(2*(6.75-d)):(d+1.125)/1.5;
      set({progress:seconds/6*100});
    }else set({progress:start.p+dx*100/(canvas.clientWidth*(mode==="wheel"?.74:.84))});
  };
  return {stop,cues,render(s){
    const m=frameValues(scene.input,s);draw(s);
    status.textContent=mode==="lift"? (m.acceleration===0?"秤显示正常体重。":m.acceleration>0?"向上加速或向下减速，秤比平时重。":"向下加速或向上减速，秤比平时轻。")+"拖动轿厢回看，运动范围随行程缩放。":
      mode==="disk"?s.angularRate?"地面上看是直线，转盘上看会弯曲。把转速降到零再比较。":"转盘停了。两个视角下小球都沿直线运动。":
      (m.speedRatio===0?"接触点瞬时速度为零。":"此时标记点的速率是轮心速率的 "+Number(m.speedRatio.toFixed(3))+" 倍。")+"改变标记半径，看尖点是否还存在。";
    return m;
  }};
}
