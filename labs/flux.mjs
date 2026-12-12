const deg=Math.PI/180;
const bound=(x,a,b)=>Math.max(a,Math.min(x,b));
const zero=x=>Math.abs(x)<1e-12 ? 0 : x;

// Magnet: dipole on the axis of a circular turn. The flux follows from
// ∮ A·dl on the rim at fixed radius R, with u = centre separation / R.
// Generator: a rotating loop in a uniform field. Velocity is du/dτ or
// dθ/dτ (radians). Each display uses its own normalized units; a closed
// resistive load has the same normalized trace as the induced emf.
export function fluxReading(mode,s,velocity=0){
  const sign=s.polarity===-1?-1:1;
  if(mode==="generator"){
    const angle=s.angle*deg;
    return {flux:zero(sign*Math.cos(angle)),current:zero(sign*Math.sin(angle)*velocity),velocity};
  }
  const u=s.position;
  return {flux:sign/(1+u*u)**1.5,current:zero(3*sign*u*velocity/(1+u*u)**2.5),velocity};
}

const colors={ink:"#203a42",muted:"#557077",north:"#bb4844",south:"#3b659d",current:"#b15424",flux:"#06766c"};
function paint(c){
  function line(points,color,width=1,dash=[]){
    c.beginPath();c.setLineDash(dash);
    points.forEach(([x,y],i)=>i?c.lineTo(x,y):c.moveTo(x,y));
    c.strokeStyle=color;c.lineWidth=width;c.stroke();c.setLineDash([]);
  }
  function box(x,y,w,h,r,fill,stroke){
    c.beginPath();c.roundRect(x,y,w,h,r);c.fillStyle=fill;c.fill();
    if(stroke){c.strokeStyle=stroke;c.lineWidth=1;c.stroke();}
  }
  function dot(x,y,r,fill,stroke){
    c.beginPath();c.arc(x,y,r,0,2*Math.PI);c.fillStyle=fill;c.fill();
    if(stroke){c.strokeStyle=stroke;c.lineWidth=1.5;c.stroke();}
  }
  function label(text,x,y,color=colors.ink,size=12,weight=550,align="center"){
    c.fillStyle=color;c.font=weight+" "+size+"px system-ui, sans-serif";
    c.textBaseline="middle";c.textAlign=align;c.fillText(text,x,y);
  }
  function arrow(x,y,x2,y2,color,width=1.5,dash=[]){
    const a=Math.atan2(y2-y,x2-x);
    line([[x,y],[x2,y2]],color,width,dash);
    line([[x2-6*Math.cos(a-.55),y2-6*Math.sin(a-.55)],[x2,y2],[x2-6*Math.cos(a+.55),y2-6*Math.sin(a+.55)]],color,width);
  }
  return {line,box,dot,label,arrow};
}

function gauge(c,draw,x,y,r,current){
  const {line,dot,label}=draw;
  dot(x,y,r+2,"#e2edeb","#a4bfbc");
  dot(x,y,r-2,"#fffffc","#fff");
  const pointer=(a,length)=>[x+r*length*Math.sin(a),y+.19*r-r*length*Math.cos(a)];
  for(let i=-6;i<=6;i++){
    const a=i/6*1.07;
    line([pointer(a,i%3?.79:.72),pointer(a,.88)],i<0?colors.south:i>0?colors.current:colors.ink,i%3?1:1.8);
  }
  label("−",x-r*.78,y+.02*r,colors.south,13,650);
  label("+",x+r*.78,y+.02*r,colors.current,13,650);
  label("0",x,y-r*.82,colors.muted,10);
  const ink=current<0?colors.south:current>0?colors.current:colors.ink;
  // The dial saturates for fast drags; the measured value is never clamped.
  line([[x,y+.19*r],pointer(bound(current/2,-1,1)*1.07,.81)],ink,2.6);
  dot(x,y+.19*r,4,ink,"#fff");
  const number=current&&Math.abs(current)<.005 ? "<0.005" : Math.abs(current).toFixed(2);
  label((current>0?"+":current<0?"−":"")+number,x,y+.57*r,ink,r>50?14:11,650);
}

function layout(width,height){
  const h=height*.63, y=h*.53, coilX=width*.52, rotorX=width*.33;
  const radius=Math.min(width*.108,h*.275);
  const pitch=(coilX-width*.1)/4;
  return {y,h,coilX,rotorX,radius,pitch};
}

function magnet(c,draw,w,layout,state,reading){
  const {line,label,arrow}=draw;
  const {y,h,coilX:x,radius:r,pitch}=layout;
  const cx=x-state.position*pitch;
  const sign=state.polarity;
  const length=w*.15, thickness=Math.min(40,w*.082);
  const copper=c.createLinearGradient(0,y-r,0,y+r);
  for(const [p,color] of [[0,"#7b3f21"],[.2,"#d87d3a"],[.5,"#ffa862"],[.72,"#ae5426"],[1,"#743d26"]])copper.addColorStop(p,color);
  function windings(front){
    for(let i=-2;i<=2;i++){
      // The near side of a winding spans the top and bottom of its loop.
      // Keeping it on the right leaves the near pole visible at small u.
      c.beginPath();c.ellipse(x+i*r*.13,y,r*.32,r,0,front?-Math.PI/2:Math.PI/2,front?Math.PI/2:1.5*Math.PI);
      c.strokeStyle="#7f492b";c.lineWidth=r*.114;c.stroke();
      c.strokeStyle=copper;c.lineWidth=r*.087;c.stroke();
    }
  }
  windings(false);
  line([[w*.025,y],[x+r*.86,y]],"#8baba8",1,[4,5]);
  line([[cx,y+thickness*.6],[cx,y+1.07*r]],"#bbcfcc",1,[2,4]);
  line([[cx,y+1.07*r],[x,y+1.07*r]],"#96adaf",1.25);
  for(const point of [cx,x])line([[point,y+1.07*r-3],[point,y+1.07*r+3]],"#779595",1);
  const start=cx-length*.5;
  c.save();c.beginPath();c.roundRect(start,y-thickness*.5,length,thickness,4);c.clip();
  c.fillStyle=sign===1?colors.south:colors.north;c.fillRect(start,y-thickness*.5,length,thickness);
  c.fillStyle=sign===1?colors.north:colors.south;c.fillRect(cx,y-thickness*.5,length*.5,thickness);
  const gloss=c.createLinearGradient(0,y-thickness*.5,0,y+thickness*.5);
  gloss.addColorStop(0,"#0000000e");gloss.addColorStop(.14,"#ffffff47");gloss.addColorStop(.24,"#ffffff05");gloss.addColorStop(.95,"#00000025");
  c.fillStyle=gloss;c.fillRect(start,y-thickness*.5,length,thickness);c.restore();
  label(sign===1?"S":"N",cx-length*.25,y,"white",w<400?12:14,700);
  label(sign===1?"N":"S",cx+length*.23,y,"white",w<400?12:14,700);
  if(reading.velocity){
    const side=Math.sign(-reading.velocity);
    arrow(cx-side*length*.34,y-thickness*.8,cx+side*length*.34,y-thickness*.8,colors.current,2.2);
  }
  // Direction through the coil, not a field-line density plot.
  for(const dy of [-.49,0,.49]){
    const middle=x+r*.77;
    arrow(middle-sign*r*.31,y+dy*r,middle+sign*r*.31,y+dy*r,colors.flux,1.7);
  }
  windings(true);
  label("磁铁 ↔",w*.15,15,colors.muted,12,600);
  label("线圈",x,15,colors.ink,12,600);
  label("距离 "+state.position.toFixed(2)+" R",Math.min((cx+x)*.5,w*.44),h-7,colors.ink,12);
}

function generator(c,draw,w,g,s){
  const {line,box,dot,label,arrow}=draw;
  const {y,h,rotorX:x,radius:r}=g,sign=s.polarity;
  const a=s.angle*deg,u=Math.cos(a),v=Math.sin(a),len=r*1.14;
  const half=w*.231,poleWidth=Math.min(35,w*.077);
  for(let i=-2;i<=2;i++){
    const yy=y+i*r*.44;
    arrow(x-sign*(half-6),yy,x+sign*(half-6),yy,"#83bbb4",1.2);
  }
  for(const side of [-1,1]){
    const north=side*sign===-1,px=x+side*(half+poleWidth*.5);
    box(px-poleWidth*.5,y-r,poleWidth,2*r,4,north?colors.north:colors.south);
    label(north?"N":"S",px,y,"white",14,700);
  }
  // Two small terminals indicate sliding contacts. The wires leave the
  // plane of rotation, so draw the fixed contacts in front of the pole.
  for(const side of [-1,1]){
    const yy=y+side*r*.24;
    const lead=[[x+r*.27,yy],[x+half+poleWidth+2,yy],[w*.653,yy],[w*.653,y+side*Math.min(w*.135,h*.29)*.56],[w*.824-Math.min(w*.135,h*.29)*.74,y+side*Math.min(w*.135,h*.29)*.56]];
    line(lead,"#ffffffbc",3.6);line(lead,side>0?"#3e6b87":"#915245",1.6);
    dot(x+r*.27,yy,3,side>0?"#3e6b87":"#915245","#fff");
  }
  c.beginPath();c.arc(x,y,len,0,Math.PI*2);c.setLineDash([3,4]);c.strokeStyle="#7b9d9e";c.lineWidth=1;c.stroke();c.setLineDash([]);
  const end=[x-v*len,y+u*len],back=[x+v*len,y-u*len];
  line([end,back],"#854322",9);line([end,back],"#e8984e",5);
  dot(...end,5.5,"#f6bc78","#863f1c");dot(...back,5.5,"#f6bc78","#863f1c");
  arrow(x,y,x+u*len*1.16,y+v*len*1.16,colors.ink,2.5,[4,3]);
  dot(x,y,5,colors.ink,"#fff");
  label("转动线圈 · 侧视",x,15,colors.ink,12,600);
  label("法线角 "+s.angle.toFixed(1)+"°",x,h-7,colors.ink,12);
}

function traces(c,draw,w,height,history,current,elapsed,span){
  const {line,label,dot}=draw;
  const y=height*.66, base=(y+height+21)/2, a=(height-y-34)/2;
  const left=19,right=w-17;
  label("磁通",left+6,y+12,colors.flux,12,650,"left");
  line([[left-10,y+12],[left+1,y+12]],colors.flux,2.4);
  label("电流",left+75,y+12,colors.current,12,650,"left");
  line([[left+58,y+12],[left+70,y+12]],colors.current,2.4,[3,2]);
  label("演示时间 · "+span+" 秒",right,y+12,colors.muted,11,500,"right");
  line([[left,base],[right,base]],"#a9c0bf");
  label("0",left-9,base,colors.muted,10);
  const divisions=span>12?span/2:span;
  for(let i=1;i<=divisions;i++)line([[left+(right-left)*i/divisions,base-a],[left+(right-left)*i/divisions,base+a]],"#d6e6e4",1,[2,4]);
  let limit=2;
  for(const sample of history)limit=Math.max(limit,Math.abs(sample.current));
  for(const key of ["flux","current"]){
    const value=key==="current"?limit:1;
    const points=history.map(item=>[right-(right-left)*(elapsed-item.time)/span,base-a*item[key]/value]);
    if(points.length>1)line(points,colors[key],2,key==="current"?[4,2]:[]);
    dot(right,base-a*current[key]/value,3.8,colors[key],"#fff");
  }
}

const rules=`
[data-kind=flux] .stage {min-height:0;padding:0;gap:0;overflow:hidden;background:linear-gradient(white 0%,#f7fbfa 65%,#fff 65%)}
[data-kind=flux] .stage canvas {height:clamp(278px,min(72vw,46vh),428px);touch-action:none;cursor:grab}
[data-kind=flux] .stage canvas:active{cursor:grabbing}
[data-kind=flux] .measure strong {font-variant-numeric:tabular-nums;font-size:16px}
[data-kind=flux] .measure:nth-child(1) strong {color:#06766c}
[data-kind=flux] .measure:nth-child(2) strong {color:#a44c1c}
[data-kind=flux] .metrics{grid-template-columns:repeat(3,minmax(0,1fr));gap:4px}
[data-kind=flux] .measure{min-width:0;padding:6px 8px}
[data-kind=flux] .status{font-size:13px;color:#3b5558}
[data-kind=flux] .toolbar{gap:6px}
[data-kind=flux] .flux-note{font-size:11.5px;margin:0;color:#566c70}
@media(max-width:420px){
[data-kind=flux] .toolbar button{padding:5px 8px;min-height:34px;font-size:12px}
[data-kind=flux] .measure{padding:4px 6px}
[data-kind=flux] .measure strong {font-size:14px}
}
`;

export function flux(lab){
  const {scene,state,stage,button,control,set}=lab;
  const {mode}=scene.input;
  const rotating=mode==="generator",defaults=scene.defaults;
  const style=document.createElement("style"),board=document.createElement("div");
  style.textContent=rules;stage.append(style,board);
  const note=document.createElement("p");
  note.className="flux-note";
  note.textContent="闭合纯电阻回路 · 尺寸示意。两条曲线各按自身量程绘制，读数为相对量；表盘超过 ±2 时满偏。";
  stage.closest("main").append(note);
  const history=[];
  let t=0,velocity=0,frame=0,prior=0,reported=0,track=null,idle=0,span=8;
  const draw=lab.canvasView(board,(c,w,h,{s,reading})=>{
    if(w<120||h<100)return;
    c.save();c.lineJoin=c.lineCap="round";
    const tools=paint(c),g=layout(w,h);
    const mx=w*.824,mr=Math.min(w*.135,g.h*.29),y=g.y;
    const {line,label}=tools;
    if(!rotating)for(const side of [-1,1]){
      const y1=y+side*g.radius*.8,y2=y+side*mr*.56;
      const x1=g.coilX+side*g.radius*.28;
      const bend=w*.642;
      const path=[[x1,y1],[bend,y1],[bend,y2],[mx-mr*.74,y2]];
      line(path,"#fff",4.6);
      line(path,side>0?"#3e6b87":"#915245",1.9);
    }
    if(rotating)generator(c,tools,w,g,s);else magnet(c,tools,w,g,s,reading);
    label("电流表",mx,15,colors.ink,12,600);
    gauge(c,tools,mx,y,mr,reading.current);
    const sign=reading.current;
    label(!sign?"回零":(sign<0?"左偏":"右偏")+(Math.abs(sign)>2?" · 满偏":""),mx,g.h-7,sign<0?colors.south:sign>0?colors.current:colors.muted,12,650);
    traces(c,tools,w,h,history,reading,t,span);
    c.restore();
  });
  const canvas=board.querySelector("canvas");
  canvas.setAttribute("aria-label",rotating?"拖动铜色线圈转动，或用下方滑杆选取角度":"左右拖动磁铁，或用下方滑杆选取距离");
  const steady=rotating?"拖动铜色线圈，或点「转一圈」。停转时电流为零。":"左右拖动磁铁，或点「往返」。停住后即使有磁通，电流也为零。";
  function record(values,dt,send=true){
    const reading=fluxReading(mode,{...state,...values},velocity);
    t+=dt;
    history.push({time:t,...reading});
    while(history.length&&(history[0].time<t-span||history.length>1500))history.shift();
    set(values,send);
  }
  function stop(){
    const moved=velocity!==0 || frame || track;
    clearTimeout(idle);cancelAnimationFrame(frame);
    frame=prior=velocity=0;track=null;
    play.textContent=rotating?"转一圈":"往返";
    if(moved)record({},0);
  }
  function clear(){
    stop();history.length=0;t=0;span=8;
  }
  // Each motion consists of physical positions with explicit hold times.
  // A cue starts a fresh trace so that changing the setup cannot look like a
  // large induced pulse. On release only that instant is stationary.
  function run(plan,initial={},windowSize=state.rate<1?16:8){
    clear();play.textContent="暂停";
    span=windowSize;
    const key=rotating?"angle":"position";
    record(initial,0);
    let index=0,used=0,start=state[key];
    function tick(now){
      if(!prior){prior=now;frame=requestAnimationFrame(tick);return;}
      const dt=Math.min(.08,(now-prior)/1000);
      if(dt<.015){frame=requestAnimationFrame(tick);return;}
      prior=now;
      const step=plan[index];
      const speed=step.speed??state.rate;
      const duration=step.hold??Math.abs(step.to-start)*(rotating?deg:1)/speed;
      const next=Math.min(duration,used+dt);
      velocity=step.hold||!duration?0:Math.sign(step.to-start)*speed;
      const point=step.hold?start:next>=duration?step.to:start+(step.to-start)*next/duration;
      const output=now-reported>160;
      if(output)reported=now;
      const values={[key]:rotating?(point%360+360)%360:point};
      if(step.speed)values.rate=step.speed;
      record(values,next-used,output);
      used=next;
      if(used>=duration){
        if(++index>=plan.length){stop();return;}
        start=point;used=0;
      }
      frame=requestAnimationFrame(tick);
    }
    frame=requestAnimationFrame(tick);
    return {};
  }
  const cycle=(angle=0,extra={})=>run([{to:angle+360},{hold:.6}],{angle,...extra});
  const toward=(position,polarity=state.polarity)=>run([{to:.55},{hold:.85}],{position,polarity});
  const away=position=>run([{to:4},{hold:.85}],{position});
  const sequence=()=>run([{to:.55},{hold:1.1},{to:4},{hold:.65}],{position:state.position<1?4:state.position});
  const play=button(rotating?"转一圈":"往返",()=>frame?stop():rotating?cycle(state.angle):sequence(),true);
  if(!rotating){
    button("推近",()=>toward(state.position<=.55?4:state.position));
    button("拉远",()=>away(state.position>=4?.55:state.position));
  }
  button(rotating?"反向磁场":"调换磁极",()=>{clear();set({polarity:-state.polarity});});
  if(rotating)control("angle","法线角",0,360,.1,"°");
  else control("position","轴向距离",.55,4,.01," R");
  control("rate","演示速度",.5,2,.05,"×");
  function stopDrag(){
    if(!track)return;
    clearTimeout(idle);
    if(velocity){velocity=0;record({},0);}
  }
  canvas.onpointerdown=e=>{
    if(!e.isPrimary||e.button!==0)return;
    const b=canvas.getBoundingClientRect(),g=layout(b.width,b.height);
    const x=e.clientX-b.left,y=e.clientY-b.top;
    if(y>g.h)return;
    if(rotating){
      const r=Math.hypot(x-g.rotorX,y-g.y);
      if(r<6||r>g.radius*1.65+14)return;
    }else if(Math.abs(x-(g.coilX-state.position*g.pitch))>b.width*.081+16||Math.abs(y-g.y)>b.width*.04+16)return;
    stop();
    canvas.setPointerCapture(e.pointerId);
    track={id:e.pointerId,when:performance.now(),x,y,b,g};
    record({},0);
  };
  canvas.onpointermove=e=>{
    if(e.pointerId!==track?.id)return;
    const {b,g}=track,now=performance.now();
    const x=e.clientX-b.left,y=e.clientY-b.top;
    const dt=bound((now-track.when)/1000,.008,.18);
    let values;
    if(rotating){
      if(Math.hypot(x-g.rotorX,y-g.y)<6)return;
      const delta=Math.atan2(y-g.y,x-g.rotorX)-Math.atan2(track.y-g.y,track.x-g.rotorX);
      const turn=Math.atan2(Math.sin(delta),Math.cos(delta));
      velocity=turn/dt;
      values={angle:(state.angle+turn/deg+360)%360};
    }else{
      const position=bound(state.position-(x-track.x)/g.pitch,.55,4);
      velocity=(position-state.position)/dt;
      values={position};
    }
    Object.assign(track,{when:now,x,y});
    record(values,dt,now-reported>80);
    if(now-reported>80)reported=now;
    clearTimeout(idle);idle=setTimeout(stopDrag,145);
  };
  canvas.onpointercancel=canvas.onlostpointercapture=canvas.onpointerup=e=>{
    if(e.pointerId!==track?.id)return;
    stop();
  };
  return {
    stop,reset(){clear();set(defaults);},
    render(s){
      const reading=fluxReading(mode,s,velocity);
      const message=velocity===0?steady:rotating
        ?"匀速转动时，磁通过零，电流的绝对值最大；磁通达到极值，电流为零。"
        :velocity<0?"磁铁靠近，磁通的绝对值增大。指针偏转方向由磁极和接线决定。"
        :"磁铁远离，磁通的绝对值减小。与靠近时相比，电流方向相反。";
      if(lab.status.textContent!==message)lab.status.textContent=message;
      draw({s,reading});
      return reading;
    },
    cues:rotating?{
      field:()=>{clear();return {angle:0,polarity:1};},
      quarter:()=>run([{to:90},{hold:.8}],{angle:0,polarity:1}),
      cycle:()=>cycle(0,{polarity:1}),
      speed:()=>run([{to:360,speed:.5},{to:720,speed:1},{hold:.6}],{angle:0,polarity:1},20)
    }:{
      approach:()=>toward(defaults.position<=.55?4:defaults.position,defaults.polarity),
      hold:()=>run([{hold:1.5}],{position:.55,polarity:defaults.polarity}),
      withdraw:()=>away(.55),
      reverse:()=>toward(defaults.position<=.55?4:defaults.position,-defaults.polarity)
    }
  };
}
