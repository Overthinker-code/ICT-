import { readingText } from "./reading-text.mjs";
import { clamp, tau } from "./models.mjs";
import { dragOnCanvas } from "./experiments.mjs";

// A point source crosses x=0 at t=0. The receiver is fixed at (0,d).
// Invert t=u+hypot(v*u,d)/c for the *emission* time u. The other quadratic
// root would describe a signal from the future. f/f0=du/dt, not v(t)/c.
export function dopplerAt({sourceSpeed:v,soundSpeed:c,frequency:f,distance:d,time:t}) {
  if (![v,c,f,d,t].every(Number.isFinite) || c<=v || v<0 || d<0 || f<=0)
    throw RangeError("需静止听者、亚声速声源和正的声源频率");
  const m=v/c, closest=d/c;
  const root=Math.hypot(m*t,Math.sqrt(1-m*m)*closest);
  const u=t>0 ? (t-closest)*(t+closest)/(t+root) : (t-root)/(1-m*m);
  const path=Math.hypot(v*u,d);
  const ratio=v===0 ? 1 : path===0 ? null : 1/(1+m*(v*u/path));
  return {
    received:ratio==null ? null : f*ratio, ratio, delayMs:path*1000/c, emittedAt:u,
    carX:v*t, emittedX:v*u, path, closest, frontSpacing:(c-v)/f, backSpacing:(c+v)/f,
  };
}

const limit=2;
const ink="#385563", front="#08796a", rear="#3a6da5", copper="#be5c23";
const label = readingText;

function layout(w,h,s) {
  const divider=Math.round(h*.61), top=31, baseline=divider-44;
  const scale=Math.min((w/2-39)/Math.max(48,s.sourceSpeed*limit), (baseline-top-17)/Math.max(1,s.distance));
  return {divider,top,baseline,scale,center:w/2,left:40,right:w-18};
}

function line(c,x,y,x2,y2,color,width=1,dash=[]) {
  c.beginPath();c.moveTo(x,y);c.lineTo(x2,y2);c.strokeStyle=color;c.lineWidth=width;
  c.setLineDash(dash);c.stroke();c.setLineDash([]);
}
function dot(c,x,y,r,color) {
  c.beginPath();c.arc(x,y,r,0,tau);c.fillStyle=color;c.fill();
}
function text(c,str,x,y,color=ink,align="center",size=12) {
  c.fillStyle=color;c.textBaseline="middle";c.textAlign=align;
  c.font="550 "+size+"px system-ui";c.fillText(str,x,y);
}

// The beacon, rather than the bumper, marks the actual source position.
function van(c,x,y) {
  c.save(); c.translate(x,y);
  c.fillStyle="#46657830";c.beginPath();c.ellipse(0,31,31,3,0,0,tau);c.fill();
  c.fillStyle="white";c.strokeStyle="#496274";c.lineWidth=1.45;c.lineJoin="round";
  c.beginPath();c.roundRect(-28,4,35,22,3);c.fill();c.stroke();
  c.beginPath();c.moveTo(7,9);c.lineTo(18,9);c.lineTo(25,17);c.lineTo(29,18);
  c.lineTo(29,26);c.lineTo(7,26);c.closePath();c.fill();c.stroke();
  c.fillStyle="#73acbe";c.beginPath();c.moveTo(10,11);c.lineTo(17,11);c.lineTo(22,17);c.lineTo(10,17);c.fill();
  line(c,-27,21,28,21,"#d06545",2.7);
  for(const dx of [-17,18]) {dot(c,dx,26,5,"#334653");dot(c,dx,26,2,"#eff9fa");}
  for (const a of [0,Math.PI/3,-Math.PI/3]) {
    const dx=Math.cos(a)*4,dy=Math.sin(a)*4;
    line(c,-12-dx,12-dy,-12+dx,12+dy,rear,2);
  }
  c.fillStyle=front;c.beginPath();c.roundRect(-5,0,10,4,1);c.fill();
  c.restore();
}

function plot(c,w,h,s,r,g) {
  const {left,right,divider}=g, top=divider+34, bottom=h-24;
  const x=t=>left+(right-left)*(t+limit)/(2*limit);
  const m=s.sourceSpeed/s.soundSpeed;
  const amplitude=Math.max(.025,m/(1-m));
  const y=a=>top+(bottom-top)*(.5-(a-1)*.45/amplitude);
  const zero=y(1);
  text(c,"频率比",5,top+2,ink,"left",11);
  text(c,"1.00",left-8,zero,ink,"right",11);
  line(c,left,top,left,bottom,"#94acb7");
  line(c,left,bottom,right,bottom,"#94acb7");
  line(c,left,zero,right,zero,"#8caca9",1,[4,4]);
  line(c,x(0),top,x(0),bottom,"#91a5aa",1,[3,4]);
  text(c,"−2 s",left,bottom+13,ink,"left");
  text(c,"最近点  0 s",x(0),bottom+13);
  text(c,"2 s",right,bottom+13,ink,"right");
  const points=Math.max(96,Math.ceil((right-left)*.45));
  // Split at the arrival of the sound emitted at closest approach.
  // When d=0 there is a jump, not a sloping line through a fictitious value.
  for(const approaching of [true,false]) {
    const start=approaching?-limit:r.closest, end=approaching?r.closest:limit;
    c.strokeStyle=approaching?front:rear;c.lineWidth=2.2;c.beginPath();
    for(let i=0;i<=points;i++){
      const time=start+(end-start)*i/points;
      const ratio=!s.distance ? 1/(1+(approaching?-m:m)) : dopplerAt({...s,time}).ratio;
      if(i===0)c.moveTo(x(time),y(ratio));else c.lineTo(x(time),y(ratio));
    }
    c.stroke();
  }
  line(c,x(s.time),top,x(s.time),bottom,copper,1.3);
  if (r.ratio!==null) {
    dot(c,x(s.time),y(r.ratio),6,"white");
    dot(c,x(s.time),y(r.ratio),4,copper);
  }
}

function drawFrame(c,w,h,s) {
  const g=layout(w,h,s);
  const {divider,top,baseline,scale,center}=g;
  if(scale<=0 || w<180)return;
  const r=dopplerAt(s), receiverY=baseline-s.distance*scale;
  const {time:t,frequency:f,sourceSpeed:v,soundSpeed:velocity}=s;
  const x=n=>center+n*scale;
  const current=x(r.carX), emitted=x(r.emittedX);
  // Thin out real crests (every Nth), keeping the same N over the entire
  // playback. A new centre is frozen at each crest's position on emission.
  const maxAge=Math.hypot(w/scale,divider/scale)/(velocity-v);
  const stride=Math.max(1,Math.ceil(f*Math.max(17/(velocity*scale),2/((velocity-v)*scale),maxAge/240)));
  const period=stride/f;
  c.save();c.fillStyle="white";c.fillRect(0,0,w,h);
  const wavelength=w>=405?"波长 ":" ";
  text(c,"后方"+wavelength+label(r.backSpacing)+" m",12,16,rear,"left");
  text(c,"前方"+wavelength+label(r.frontSpacing)+" m",w-12,16,front,"right");
  if (w>340)text(c,"t = "+Number(t.toFixed(3))+" s",center,16);
  c.save();c.beginPath();c.rect(0,top,w,divider-top);c.clip();
  c.fillStyle="#f6fafb";c.fillRect(0,top,w,divider-top);
  c.fillStyle="#e4ecee";c.fillRect(0,baseline+12,w,divider-baseline);
  line(c,0,baseline+25,w,baseline+25,"#fff",2,[12,9]);
  line(c,center,top,center,divider,"#91a9a9",1,[3,4]);
  for(const side of [-1,1]){
    c.beginPath();
    const begin=side===1?-Math.PI/2:Math.PI/2;
    for(let n=Math.floor(t/period);n*period>=t-maxAge;n--){
      const u=n*period,radius=(t-u)*velocity*scale;
      if(radius<=0)continue;
      const cx=x(v*u);
      if(radius>Math.hypot(Math.max(w-cx,cx),divider))continue;
      c.moveTo(cx,baseline+radius*(side===1?-1:1));
      c.arc(cx,baseline,radius,begin,begin+Math.PI);
    }
    c.lineWidth=1.3;c.strokeStyle=side===1?"#27978988":"#638eba91";c.stroke();
  }
  van(c,current,baseline);
  line(c,emitted,baseline,center,receiverY,copper,1.8,[4,3]);
  if(r.path*scale>40){
    c.save();
    c.translate((emitted+center)/2,(baseline+receiverY)/2);
    c.rotate(Math.atan2(receiverY-baseline,center-emitted));
    c.fillStyle=copper;c.beginPath();c.moveTo(5,0);c.lineTo(-4,-3.5);c.lineTo(-4,3.5);c.fill();
    c.restore();
  }
  dot(c,current,baseline,5,"white");dot(c,current,baseline,3.5,front);
  if(Math.abs(emitted-current)>4) {
    dot(c,emitted,baseline,4.6,"#fff");dot(c,emitted,baseline,3,copper);
  }
  dot(c,center,receiverY,9,"#fff");
  dot(c,center,receiverY,6.5,ink);
  dot(c,center,receiverY,2.6,"#fff");
  c.restore();
  const legend=divider+15;
  const tags=[[front,"车上声源"],[copper,"发声位置"],[ink,"听者"]];
  let left=13;
  for(const [color,name] of tags){
    dot(c,left,legend,3.5,color);
    text(c,name,left+8,legend,ink,"left",11);
    left+=c.measureText(name).width+26;
  }
  const sample=stride>1?"每 "+stride+" 个波峰画 1 个":"画出全部波峰";
  if(left+c.measureText(sample).width<w-6)text(c,sample,w-10,legend,ink,"right",11);
  plot(c,w,h,s,r,g);
  c.restore();
}

export function doppler({scene,state,set,stage,canvasView,control,status,button}) {
  stage.setAttribute("aria-label","声源靠近再远离听者。拖车身或下方频率曲线改变时刻，上下拖听者调整离轨距离。");
  const paint=canvasView(stage,drawFrame);
  const canvas=stage.querySelector("canvas");
  canvas.style.minHeight="296px";
  const speedLimit=Math.min(scene.defaults.soundSpeed-.01,Math.max(100,Math.ceil(scene.defaults.sourceSpeed)));
  control("time","观察时刻",-limit,limit,.001," s");
  control("sourceSpeed","声源速度",0,speedLimit,.1," m/s");
  control("distance","离轨距离",0,40,.1," m");
  control("frequency","声源频率",20,4000,1," Hz");
  let timer=0;
  const speed=document.createElement("select");
  speed.setAttribute("aria-label","播放速度");
  for(const n of [.05,.1,.2,.5,1])speed.add(new Option(n+"×",n));
  speed.value="0.2";
  const play=button("播放经过",()=>{
    if(timer){stop();return;}
    if(state.time>=limit)set({time:-limit});
    let last=performance.now(),posted=0;
    play.textContent="暂停";
    function next(now){
      const time=Math.min(limit,state.time+clamp(now-last,0,80)*Number(speed.value)/1000);
      const flush=now-posted>220;
      last=now;
      set({time},flush);
      if(flush)posted=now;
      if(time===limit){stop();return;}
      timer=requestAnimationFrame(next);
    }
    timer=requestAnimationFrame(next);
  },true);
  play.after(speed);
  function stop(){
    if (!timer)return;
    cancelAnimationFrame(timer);timer=0;play.textContent="播放经过";set({});
  }
  const cues={
    approach:()=>({time:scene.defaults.time}), closest:()=>({time:0}),
    arrival:()=>({time:state.distance/state.soundSpeed}), recede:()=>({time:1.35}),
  };
  for(const [key,title] of [["approach","靠近"],["closest","正对"],["recede","远离"]])
    button(title,()=>{stop();set(key==="approach"?{time:-1.35}:cues[key]());});
  let roadside=scene.defaults.distance||16;
  const axis=button("沿线对照",()=>{stop();set({distance:state.distance?0:roadside});});
  dragOnCanvas(stage,(x,y,w,h)=>{
    const g=layout(w,h,state);
    const onGraph=y>=g.divider+23;
    const onListener=!onGraph && Math.hypot(x-g.center,y-g.baseline+state.distance*g.scale)<14;
    if(!onGraph&&!onListener&&!state.sourceSpeed)return;
    stop();
    if(onGraph)return X=>set({time:((X-g.left)/(g.right-g.left)*2-1)*limit});
    if(onListener)return (_,Y)=>set({distance:Math.round((g.baseline-Y)/g.scale*10)/10});
    return X=>set({time:(X-g.center)/g.scale/state.sourceSpeed});
  });
  return {stop,cues,
    reset(){speed.value="0.2";roadside=scene.defaults.distance||16;set(scene.defaults);},
    render(s){
      if(s.distance)roadside=s.distance;
      paint(s);
      const {ratio,received,emittedAt,delayMs}=dopplerAt(s);
      const phase=ratio==null?"声源与听者重合，瞬间音高未定义":s.sourceSpeed===0?"声源静止，音高不变":
        Math.abs(ratio-1)<1e-9?"原音刚传到这里":ratio>1?"听到的音调偏高":"听到的音调偏低";
      const hint=phase+"。拖动小车或曲线看时刻，上下拖听者改变距离。";
      if(status.textContent!==hint)status.textContent=hint;
      const label=s.distance?"沿线对照":"回到路旁";
      if(axis.textContent!==label)axis.textContent=label;
      return {received,ratio,delayMs,emittedAt};
    },
  };
}
