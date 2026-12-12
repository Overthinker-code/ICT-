import { clamp } from "./models.mjs";

// Normalise distances to the width of the vessel. Each component of a free
// walk has variance 2 D t. The absolute time of this illustration is arbitrary.
export const particles=560;
const depth=.44, steps=480, bins=7, baseline=.064;
const fixed=n=>Number(n.toFixed(3));
// Dynamic viscosity of water (mPa s), interpolated between tabulated points.
// https://apo.sdsu.edu/open_channel_hydraulics_appendix.php (table A-1)
const viscosity=[[10,1.307],[20,1.002],[25,.890],[30,.798],[40,.653],[50,.547],[60,.466],[70,.404],[80,.354]];
export function diffusionFactor(temperature,diffusivity=1) {
  if(!(temperature>=10 && temperature<=80 && diffusivity>=.25 && diffusivity<=2))
    throw RangeError("水温限 10–80 °C，扩散倍率限 0.25–2。");
  const i=viscosity.findIndex(([t])=>t>=temperature);
  const [a,va]=viscosity[Math.max(0,i-1)], [b,vb]=viscosity[i];
  const eta=b===a?va:va+(vb-va)*(temperature-a)/(b-a);
  return diffusivity*((temperature+273.15)/298.15)*.890/eta;
}

// Mirrored, impermeable boundaries. The same normal increments are reused
// when seeking or changing temperature, so two states are comparable.
function reflect(x,width=1) {
  const period=2*width;
  return width-Math.abs((x%period+period)%period-width);
}
export function diffusionWalks(seed=0x84ac39) {
  let bits=seed>>>0;
  const random=()=>{
    bits=(Math.imul(1664525,bits)+1013904223)>>>0;
    return (bits+.5)/4294967296;
  };
  const stride=2*particles;
  const starts=new Float32Array(stride);
  const walk=new Float32Array((steps+1)*stride);
  const sigma=Math.sqrt(2*baseline/steps);
  for(let i=0;i<stride;i+=2) {
    const r=Math.sqrt(random())*.042, a=random()*2*Math.PI;
    starts[i]=.5+r*Math.cos(a);
    starts[i+1]=depth*.3+r*Math.sin(a);
  }
  for(let k=stride;k<walk.length;k+=2){
    const r=sigma*Math.sqrt(-2*Math.log(random())), a=2*Math.PI*random();
    walk[k]=walk[k-stride]+r*Math.cos(a);
    walk[k+1]=walk[k-stride+1]+r*Math.sin(a);
  }
  function at(i,frame,fraction,scale) {
    const k=frame*stride+i;
    const component=walk[k]+(fraction?(walk[k+stride]-walk[k])*fraction:0);
    return reflect(starts[i]+component*scale,i%2?depth:1);
  }
  return ({progress,temperature,diffusivity,trace})=>{
    const ratio=diffusionFactor(temperature,diffusivity),scale=Math.sqrt(ratio);
    const time=steps*clamp(progress/100,0,1),frame=Math.floor(time),portion=time-frame;
    const positions=new Float32Array(stride);
    const counts=Array(bins).fill(0);
    for(let i=0;i<stride;i+=2){
      positions[i]=at(i,frame,portion,scale);
      positions[i+1]=at(i+1,frame,portion,scale);
      counts[Math.min(bins-1,Math.floor(positions[i]*bins))]++;
    }
    const trail=[];
    if(Number.isInteger(trace) && trace>0 && trace<=particles) {
      const j=2*(trace-1);
      for(let n=Math.max(0,frame-60);n<=frame;n++)
        trail.push([at(j,n,0,scale),at(j+1,n,0,scale)]);
      trail.push([positions[j],positions[j+1]]);
    }
    const center=counts[(bins-1)/2];
    return {positions,counts,trail,readings:{center,outer:particles-center,relativeD:fixed(ratio)}};
  };
}

function geometry(w,h) {
  const width=Math.min(w-32,(h-125)/depth);
  return {width,left:(w-width)/2,top:37,bottom:37+width*depth};
}
function inkSpot() {
  const spot=document.createElement("canvas");
  spot.width=spot.height=40;
  const ctx=spot.getContext("2d"), color=ctx.createRadialGradient(20,20,0,20,20,20);
  color.addColorStop(0,"#267eb23c");color.addColorStop(.42,"#307bb51d");color.addColorStop(1,"#2474aa00");
  ctx.fillStyle=color;ctx.fillRect(0,0,40,40);
  return spot;
}

function paint(ctx,w,h,frame,spot,trace) {
  const {positions,counts,trail}=frame;
  const {width,left,top,bottom}=geometry(w,h),right=left+width;
  if (width<40)return;
  const step=width/bins;
  const px=x=>left+x*width, py=y=>top+y*width;
  const outline="#6a939d",green="#00796d",ink="#294c59",gold="#dc6927";
  function text(str,x,y,color=ink,align="center",size=12){
    ctx.textBaseline="middle";ctx.font="550 "+size+"px system-ui";ctx.textAlign=align;ctx.fillStyle=color;
    ctx.fillText(str,x,y);
  }
  function line(x,y,u,v,color,lw=1,dash=[]){
    ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(u,v);ctx.lineWidth=lw;ctx.strokeStyle=color;
    ctx.setLineDash(dash);ctx.stroke();ctx.setLineDash([]);
  }
  function dot(x,y,r,color) {
    ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fillStyle=color;ctx.fill();
  }
  ctx.save();
  ctx.fillStyle="#fff";ctx.fillRect(0,0,w,h);
  text("墨水扩散 · 模拟",left,17,ink,"left",13);
  if(trail.length)text("追踪 #"+trace,right,17,"#ae4c1a","right");
  const water=ctx.createLinearGradient(0,top,0,bottom);
  water.addColorStop(0,"#f3fafd");water.addColorStop(1,"#e7f4fa");
  ctx.fillStyle=water;ctx.fillRect(left,top,width,bottom-top);
  ctx.fillStyle="#21867412";ctx.fillRect(left+step*3,top,step,bottom-top);
  for(let i=1;i<bins;i++){
    const x=left+step*i;
    line(x,top,x,bottom,i===3||i===4?"#65ad9e":"#bdd6dc",1,[3,4]);
  }
  ctx.save();ctx.beginPath();ctx.rect(left,top,width,bottom-top);ctx.clip();
  const glow=clamp(width*.057,13,31),radius=clamp(width*.0037,1.1,2.05);
  for(let k=0;k<positions.length;k+=2)
    ctx.drawImage(spot,px(positions[k])-glow/2,py(positions[k+1])-glow/2,glow,glow);
  ctx.beginPath();
  for(let k=0;k<positions.length;k+=2){
    const x=px(positions[k]),y=py(positions[k+1]);
    ctx.moveTo(x+radius,y);ctx.arc(x,y,radius,0,2*Math.PI);
  }
  ctx.fillStyle="#195b9fc9";ctx.fill();
  if(trail.length) {
    ctx.lineCap="round";ctx.lineJoin="round";
    ctx.beginPath();
    for(const [x,y] of trail)ctx.lineTo(px(x),py(y));
    ctx.lineWidth=3.6;ctx.strokeStyle="#ffffffdc";ctx.stroke();
    ctx.lineWidth=1.8;ctx.strokeStyle=gold;ctx.stroke();
  }
  ctx.restore();
  line(left,top,right,top,"#96c8d9",1.5);
  ctx.beginPath();ctx.moveTo(left-2,top-7);ctx.lineTo(left-2,bottom+2);
  ctx.lineTo(right+2,bottom+2);ctx.lineTo(right+2,top-7);
  ctx.lineWidth=2;ctx.lineJoin="round";ctx.strokeStyle=outline;ctx.stroke();
  if(trail.length){
    const [x,y]=trail.at(-1);dot(px(x),py(y),6,"#fff");dot(px(x),py(y),4.3,gold);
  }
  const floor=h-28,chartHeight=floor-bottom-24;
  // Retain a fixed vertical scale. A moving maximum would make the tallest
  // bar look identical when it represents 560 particles or merely 100.
  const expected=particles/bins;
  line(left,floor,right,floor,"#cfdfdf");
  for(let i=0;i<bins;i++){
    const x=left+(i+.5)*step;
    const length=counts[i]/particles*chartHeight;
    ctx.fillStyle=i===3?green:"#8fb4d3";
    ctx.beginPath();ctx.roundRect(x-step*.32,floor-length,.64*step,length,[3,3,0,0]);ctx.fill();
    text(String(counts[i]),x,floor-length-10,i===3?green:ink);
  }
  text("各区粒子数",left,h-13,ink,"left",11);
  text(width>285?"均匀时每区约 "+expected+" 个":"中央区",w/2,h-13,green,"center",11);
  text("共 "+particles+" 个",right,h-13,ink,"right",11);
  ctx.restore();
}

export function diffusion(lab) {
  const simulate=diffusionWalks();
  const spot=inkSpot();
  let current;
  const draw=lab.canvasView(lab.stage,(ctx,w,h,frame)=>paint(ctx,w,h,frame,spot,lab.state.trace));
  const canvas=lab.stage.querySelector("canvas");
  canvas.style.minHeight="278px";
  canvas.style.cursor="crosshair";
  canvas.tabIndex=0;
  canvas.setAttribute("aria-label","墨水扩散模拟，点选一颗粒子，或用左右方向键更换追踪目标");
  lab.control("progress","演示进度",0,100,.01,"%");
  lab.control("temperature","水温",10,80,1," °C");
  lab.control("diffusivity","扩散倍率",.25,2,.05," ×");
  // A frame is sampled by elapsed time. Pause, seek and resume all use the
  // same state; the parent only needs a checkpoint every 220 ms.
  let animation=0;
  const speed=document.createElement("select");
  speed.setAttribute("aria-label","播放速度");
  for(const v of [.25,.5,1,1.5,2])speed.add(new Option(v+"×",v));
  speed.value="1";
  function stop(){
    if(!animation)return;
    cancelAnimationFrame(animation);animation=0;
    play.textContent="开始扩散";lab.set({});
  }
  const play=lab.button("开始扩散",()=>{
    if(animation){stop();return;}
    let previous=performance.now(),reported=0,percent=lab.state.progress>=100?0:lab.state.progress;
    play.textContent="暂停";
    function tick(now){
      percent+=clamp(now-previous,0,80)*Number(speed.value)*.005;
      previous=now;
      const send=now-reported>=220;
      lab.set({progress:Math.min(100,Number(percent.toFixed(2)))},send);
      if(send)reported=now;
      if(percent>=100){stop();return;}
      animation=requestAnimationFrame(tick);
    }
    animation=requestAnimationFrame(tick);
  },true);
  play.after(speed);
  let last=1;
  const follow=lab.button("隐藏轨迹",()=>lab.set({trace:lab.state.trace?0:last}));
  lab.button("看初态",()=>{stop();lab.set({progress:0});});
  lab.button("看末态",()=>{stop();lab.set({progress:100});});
  canvas.addEventListener("pointerdown",event=>{
    if(event.button!==0||!current)return;
    const box=canvas.getBoundingClientRect();
    const {width,left,top,bottom}=geometry(box.width,box.height);
    const x=event.clientX-box.left,y=event.clientY-box.top;
    if(x<left||x>left+width||y<top||y>bottom)return;
    let best=18*18,trace=0;
    for(let i=0;i<current.positions.length;i+=2){
      const distance=(left+width*current.positions[i]-x)**2+(top+width*current.positions[i+1]-y)**2;
      if(distance<best){best=distance;trace=i/2+1;}
    }
    if(trace)lab.set({trace});
  });
  canvas.addEventListener("keydown",e=>{
    if(!["ArrowLeft","ArrowRight"].includes(e.key))return;
    e.preventDefault();
    lab.set({trace:1+(last-1+(e.key==="ArrowLeft"?-1:1)+particles)%particles});
  });
  const {temperature,diffusivity}=lab.scene.defaults;
  const {cool,warm}=lab.scene.input;
  const compare=t=>({progress:18,temperature:t,diffusivity});
  return {
    stop,
    reset(){last=1;speed.value="1";lab.set(lab.scene.defaults);},
    cues:{
      walk:()=>({progress:7,trace:last,temperature,diffusivity}),
      spread:()=>({progress:90,temperature,diffusivity}),
      cool:()=>compare(cool), warm:()=>compare(warm),
    },
    render(state) {
      current=simulate(state);
      draw(current);
      if(state.trace)last=state.trace;
      follow.setAttribute("aria-pressed",String(!!state.trace));
      const action=state.trace?"隐藏轨迹":"追踪粒子";
      if (follow.textContent!==action)follow.textContent=action;
      const hint=state.trace ? "橙线是单颗粒子的近期轨迹。点选其他粒子，比较它们的运动。" :
        "每列代表一个等宽区域。点选蓝色粒子，观察它的随机运动。";
      if(lab.status.textContent!==hint)lab.status.textContent=hint;
      return current.readings;
    }
  };
}
