import { dragOnCanvas } from "./experiments.mjs";
import { clamp } from "./models.mjs";

// A dimensionless saturating response, with light 20 chosen as the balance point.
export function exchange(light) {
  const gross=6*light/(light+40);
  const respiration=2;
  return {gross,respiration,net:gross-respiration};
}

const pine="#087668", blue="#356696", ink="#21403e", rust="#a34c25";
const round=value=>String(Number(value.toFixed(2)));

function stroke(ctx, points, color, width=1, dash=[]) {
  ctx.beginPath();
  for (const [x,y] of points) ctx.lineTo(x,y);
  ctx.strokeStyle=color;
  ctx.lineWidth=width;
  ctx.setLineDash(dash);
  ctx.stroke();
  ctx.setLineDash([]);
}

function circle(ctx,x,y,r,color) {
  ctx.beginPath();
  ctx.arc(x,y,r,0,Math.PI*2);
  ctx.fillStyle=color;
  ctx.fill();
}

function text(ctx, value, x, y, color=ink, size=12, align="center") {
  ctx.textAlign=align;
  ctx.textBaseline="middle";
  ctx.fillStyle=color;
  ctx.font="600 "+size+'px system-ui,"PingFang SC",sans-serif';
  ctx.fillText(value,x,y);
}

function paintLeaf(ctx,cx,cy,size,light,mist) {
  ctx.save();
  ctx.translate(cx,cy);
  ctx.scale(size/100,size/100);
  const blade=new Path2D("M-34 17 C-33 -31 3 -16 41 -35 C40 7 20 42 -34 17Z");
  const depth=clamp(light/65,0,1);
  const color=ctx.createLinearGradient(-6,-34,16,34);
  color.addColorStop(0,"hsl(106 47% "+(34+depth*25)+"%)");
  color.addColorStop(.5,"hsl(146 45% "+(28+depth*13)+"%)");
  color.addColorStop(1,"hsl(163 50% "+(20+depth*9)+"%)");
  ctx.fillStyle=color;
  if(mist){
    ctx.save();
    ctx.shadowBlur=14;ctx.shadowColor="#034b463b";ctx.shadowOffsetY=8;
    ctx.fill(blade);
    ctx.restore();
  }else ctx.fill(blade);
  ctx.save();
  ctx.clip(blade);
  ctx.beginPath();
  ctx.moveTo(-34,17);
  ctx.bezierCurveTo(-14,3,9,10,41,-35);
  ctx.lineTo(41,-52);
  ctx.lineTo(-46,-52);
  ctx.fillStyle="#c7f4a72d";
  ctx.fill();
  if(mist){
    // Fine branches are clipped to the leaf, never drawn over the gas arrows.
    ctx.strokeStyle="#ddffbb56";
    ctx.lineWidth=.35;
    ctx.beginPath();
    for(const [x,y] of [[-22,11],[-9,6],[4,.6],[16,-7],[27,-18]]){
      for(const d of [5,11,17]){
        ctx.moveTo(x-1.5,y-d);
        ctx.quadraticCurveTo(x-6,y-d-1.2,x-9,y-d-6);
        ctx.moveTo(x+d,y+1.5);
        ctx.quadraticCurveTo(x+d+1,y+5,x+d+6,y+8);
      }
    }
    ctx.stroke();
  }
  ctx.strokeStyle="#d3f3bcac";
  ctx.lineWidth=1;
  for(const [x,y] of [[-22,11],[-9,6],[4,.6],[16,-7],[27,-18]]){
    ctx.beginPath();
    ctx.moveTo(x,y);
    ctx.quadraticCurveTo(x-5,y-14,x+4,y-31);
    ctx.moveTo(x,y);
    ctx.quadraticCurveTo(x+14,y+5,x+38,y-9);
    ctx.stroke();
  }
  ctx.restore();
  ctx.beginPath();
  ctx.moveTo(-45,33);
  ctx.quadraticCurveTo(-39,22,-34,17);
  ctx.strokeStyle="#397758";
  ctx.lineWidth=3;
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-34,17);
  ctx.bezierCurveTo(-14,3,9,10,40,-34);
  ctx.strokeStyle="#daf4b6";
  ctx.lineWidth=2;
  ctx.stroke();
  ctx.restore();
}

function organelle(ctx,x,y,scale,photo) {
  ctx.save();
  ctx.translate(x,y);
  ctx.scale(scale,scale);
  ctx.rotate(-.2);
  ctx.lineWidth=1.4;
  if(photo) {
    ctx.beginPath();
    ctx.ellipse(0,0,20,11,0,0,Math.PI*2);
    ctx.fillStyle="#d8f0bb";
    ctx.strokeStyle="#418754";
    ctx.fill();
    ctx.stroke();
    stroke(ctx,[[-16,0],[16,0]],"#78a969",1.6);
    for(const pos of [-10,0,10]) {
      for(let n=-1;n<=1;n++) stroke(ctx,[[pos-3,n*3.6],[pos+3,n*3.6]],"#358155",2.65);
    }
  } else {
    const outline=new Path2D("M-20 2C-20-9-7-13 4-10C19-6 25 5 16 10C5 16 4 5-6 9C-15 13-20 8-20 2Z");
    ctx.fillStyle="#fce3bc";
    ctx.strokeStyle="#ac5c32";
    ctx.fill(outline);
    ctx.stroke(outline);
    const folds=new Path2D("M-16 4 Q-16-2-11-4 C-9-5-13 7-9 5 S-7-14-4-5 S-2 9 1-2 Q3-10 5-3 C7 6 7 9 10 1 S13 7 16 5");
    ctx.stroke(folds);
  }
  ctx.restore();
}

function processBar(ctx,x,y,w,size,photo,rate) {
  const color=photo?pine:rust;
  organelle(ctx,x+size*20,y,size,photo);
  const start=x+size*42+7;
  const source=photo?"叶绿体":"线粒体";
  const process=photo?"光合固定 CO₂":"呼吸释放 CO₂";
  text(ctx,w>217 ? source+" · "+process : process,start,y-6,color,12,"left");
  text(ctx,round(rate),x+w,y-6,color,12,"right");
  stroke(ctx,[[start,y+9],[x+w,y+9]],"#e8eeed",5);
  if(rate>0)stroke(ctx,[[start,y+9],[start+(w+x-start)*rate/4.5,y+9]],color,5);
}

function drawLight(ctx,w,light,mist) {
  const x=24+(w-48)*light/100, y=23;
  if(mist){
    // Keep the full rail reachable, especially near the label at 50%.
    const rail=ctx.createLinearGradient(24,0,w-24,0);
    rail.addColorStop(0,"#7792be");rail.addColorStop(.2,"#5fafa0");rail.addColorStop(1,"#ffb738");
    stroke(ctx,[[24,y],[w-24,y]],rail,4);
    const zero=24+(w-48)*.2;
    stroke(ctx,[[zero,y-6],[zero,y+6]],"#2f7266",1.2);
    if(w>360 && light!==20)text(ctx,"补偿点",zero,y+19,light===0?"#aadbd1":ink,11);
  }else {
  stroke(ctx,[[24,y],[w-24,y]],"#dae5e6",3);
  stroke(ctx,[[24,y],[x,y]],"#dfa033",3);
  }
  if (light===0) {
    circle(ctx,x,y,13,"#e9eff7");
    circle(ctx,x,y,10,blue);
    circle(ctx,x+4,y-3,8,"#e9eff7");
  } else {
    for(let i=0;i<10;i++){
      const dx=Math.cos(i*Math.PI/5),dy=Math.sin(i*Math.PI/5);
      stroke(ctx,[[x+13*dx,y+13*dy],[x+16*dx,y+16*dy]],"#c6861a",1.5);
    }
    circle(ctx,x,y,12,"white");
    circle(ctx,x,y,9,"#f0aa29");
  }
  const label=light===0?"夜间 · 无光":light===20?"光补偿点":light<20?"弱光":"光照 "+round(light)+"%";
  if(mist){
    text(ctx,label,w-16,44,light===0?"#d0e4ff":"#74430a",12,"right");
    return;
  }
  const left=light>=50;
  ctx.fillStyle="white";
  ctx.fillRect(left?0:w-92,y-11,92,22);
  text(ctx,label,left?12:w-12,y,light===0?blue:"#905214",12,left?"left":"right");
}

function canopy(ctx,w,h,light){
  const sun=24+(w-48)*light/100;
  const sky=ctx.createRadialGradient(sun,20,2,sun,20,w*.9);
  if(light>0){
    sky.addColorStop(0,"#fff0bb");sky.addColorStop(.38,"#edfaf7");sky.addColorStop(1,"#d5e5f4");
  }else{
    sky.addColorStop(0,"#3d6082");sky.addColorStop(.54,"#193d5a");sky.addColorStop(1,"#12263e");
  }
  ctx.fillStyle=sky;ctx.fillRect(0,0,w,h);
  if(light>0){
    const rays=ctx.createLinearGradient(0,25,0,h*.8);
    rays.addColorStop(0,"#fff");rays.addColorStop(1,"#fff4b700");
    ctx.fillStyle=rays;ctx.save();ctx.globalAlpha=light*.007;
    for(let n=0;n<7;n++){
      const x=w*(.08+n*.13);
      ctx.beginPath();ctx.moveTo(sun,23);ctx.lineTo(x-w*.052,h*.8);ctx.lineTo(x+w*.035,h*.8);ctx.fill();
    }
    ctx.restore();
  }else{
    ctx.fillStyle="#dbefff80";
    for(let n=0;n<62;n++)ctx.fillRect(w*(n*.754878%1),50+(h-70)*(n*.56984%1),1.2,1.2);
  }
}

function flow(ctx,x,y,carbon,dark,r){
  const oxygen=dark?"#9edfff":"#397eb7";
  const center=dark?"#b6fae3":"#196353";
  for(const i of [-1,0,1]){
    if(!carbon && !i)continue;
    const dx=i*r*(carbon?1.37:.77);
    const size=r*(i ? .91 : 1.08);
    circle(ctx,x+dx,y,size+1,dark?"#122c45":"white");
    circle(ctx,x+dx,y,size,i?oxygen:center);
    circle(ctx,x+dx-size*.27,y-size*.3,size*.24,"#ffffffa1");
  }
}

// The illustrative model assumes equal and opposite molar exchange.
// Use one sign test for the arrows, screen reader and live observation.
function flux(net) {
  const label=inward=>net===0?"净交换为零":inward?"净吸收":"净释放";
  const gases=[{gas:"CO₂",inward:net>0},{gas:"O₂",inward:net<0}];
  return gases.map(g=>({...g,label:label(g.inward)}));
}

function fluxText(net) {
  return net===0?"CO₂ 和 O₂ 净交换均为零":flux(net).map(g=>g.label+" "+g.gas).join("、");
}

function diagram(ctx,w,h,light,{gross,respiration,net},mist,t) {
  const stacked=w<406;
  const floor=h-(stacked?69:50);
  const cx=w/2,cy=(floor+40)/2, size=Math.min(w*.39,(floor-39)*1.16);
  const night=mist && light===0;
  if(mist)canopy(ctx,w,floor,light);
  drawLight(ctx,w,light,mist);
  paintLeaf(ctx,cx,cy,size,light,mist);
  const gases=flux(net);
  for (const side of [-1,1]) {
    const carbon=side<0;
    const color=night?(carbon?"#c0f4e1":"#b8deff"):(carbon?ink:blue);
    const outer=side<0?12:w-12, inner=cx+side*(size*.45+8);
    const mid=(outer+inner)/2;
    const {gas,inward,label}=gases[carbon?0:1];
    text(ctx,gas,mid,cy-18,color,w<380?15:17);
    text(ctx,label,mid,cy+18,color,w<380?11:12);
    if(net===0){
      stroke(ctx,[[outer,cy],[inner,cy]],"#8caaa4",1.5,[3,4]);
      continue;
    }
    const end=inward?inner:outer, start=inward?outer:inner;
    const back=end-Math.sign(end-start)*7;
    stroke(ctx,[[start,cy],[end,cy]],color,1.7+Math.abs(net)*.68);
    stroke(ctx,[[back,cy-5],[end,cy],[back,cy+5]],color,2.5);
    if(mist && Math.abs(end-start)>32){
      const distance=Math.abs(end-start);
      const n=distance>125?2:1;
      const travel=end-start-30*Math.sign(end-start);
      for(let j=0;j<n;j++){
        const p=(j/n+.22+t)%1;
        ctx.save();
        ctx.globalAlpha=Math.min(1,p*9,(1-p)*9);
        flow(ctx,start+13*Math.sign(end-start)+travel*p,cy,carbon,night,distance>72?4.5:3.3);
        ctx.restore();
      }
    }
  }
  stroke(ctx,[[12,floor],[w-12,floor]],"#e1ebe8");
  if(mist && floor>193){
    text(ctx,"叶片与外界的净交换",cx,floor-15,night?"#d0e4ff":"#456264",12);
  }
  if (stacked) {
    processBar(ctx,12,floor+17,w-24,.78,true,gross);
    processBar(ctx,12,floor+49,w-24,.78,false,respiration);
  } else {
    processBar(ctx,14,floor+24,cx-29,1,true,gross);
    processBar(ctx,cx+15,floor+24,cx-29,1,false,respiration);
  }
}

function graph(ctx,w,h,light,net) {
  const x=v=>35+v/100*(w-58);
  const y=v=>30+(3-v)/5.5*(h-62);
  text(ctx,"CO₂ 净吸收 · 相对值",12,15,ink,12,"left");
  text(ctx,round(net),w-18,15,net<0?rust:pine,14,"right");
  for(const v of [-2,-1,0,1,2,3]){
    text(ctx,v,x(0)-9,y(v),ink,11,"right");
    stroke(ctx,[[x(0),y(v)],[x(100),y(v)]],v===0?"#628783":"#e6eeee",v===0?1.25:1);
  }
  for(const v of [0,20,40,60,80,100]) text(ctx,v+"%",x(v),h-15,ink,11);
  stroke(ctx,[[x(20),y(-2.5)],[x(20),y(3)]],"#9cb3ad",1.2,[3,4]);
  for(const [begin,end,color] of [[0,20,rust],[20,100,pine]]) {
    const path=[];
    for(let n=begin;n<=end;n++) path.push([x(n),y(exchange(n).net)]);
    stroke(ctx,path,color,2.7);
  }
  const labelX=x(20);
  ctx.fillStyle="#fff";
  ctx.fillRect(labelX-21,y(2.2)-8,42,16);
  text(ctx,"补偿点",labelX,y(2.2),ink,12);
  circle(ctx,labelX,y(0),4,pine);
  const pointColor=net<0?rust:pine;
  stroke(ctx,[[x(light),y(net)],[x(light),y(-2.5)]],pointColor,1.2,[4,3]);
  circle(ctx,x(light),y(net),10,pointColor+"2e");
  circle(ctx,x(light),y(net),6,"#fff");
  circle(ctx,x(light),y(net),4.5,pointColor);
}

export function leaf(lab) {
  const mist=()=>lab.stage.ownerDocument?.documentElement?.dataset?.look==="mist";
  let t=0, frame=0, last=0, reduced=false;
  const draw=lab.canvasView(lab.stage,(ctx,w,h,state)=>{
    ctx.save();
    ctx.fillStyle="#fff";
    ctx.fillRect(0,0,w,h);
    ctx.lineCap="round";
    ctx.lineJoin="round";
    const readings=exchange(state.light);
    if (state.graph) graph(ctx,w,h,state.light,readings.net);
    else diagram(ctx,w,h,state.light,readings,mist(),t);
    ctx.restore();
  });
  lab.choice("light",[["无光",0],["弱光",8],["补偿点",20],["强光",80]]);
  lab.control("light","相对光照",0,100,1,"%");
  const change=lab.button("看净吸收曲线",()=>lab.set({graph:lab.state.graph?0:1}));
  const canvas=lab.stage.querySelector("canvas");
  const win=canvas.ownerDocument?.defaultView;
  const reducedMotion=win?.matchMedia("(prefers-reduced-motion: reduce)");
  const motion=lab.button("演示净交换",()=>{
    if(frame)stop();
    else if(!motion.disabled){
      motion.textContent="暂停";
      frame=requestAnimationFrame(tick);
    }
  });
  function stop(){
    if(frame)cancelAnimationFrame(frame);
    last=frame=0;
    motion.textContent="演示净交换";
  }
  function tick(now){
    if(!canvas.isConnected){stop();return;}
    if(!last || now-last>=15){
      // Integrate the travel phase; varying the light must not teleport molecules.
      const dt=last?Math.min(.1,(now-last)/1000):0;
      t=(t+dt*.28*Math.abs(exchange(lab.state.light).net))%1;
      last=now;
      draw(lab.state);
    }
    frame=requestAnimationFrame(tick);
  }
  function sync(state){
    const available=mist() && !state.graph;
    motion.hidden=!available;
    motion.disabled=state.light===20 || reduced || !!reducedMotion?.matches;
    if(!available || motion.disabled)stop();
    if(!canvas.setAttribute)return;
    if(mist()){
      canvas.tabIndex=0;
      canvas.setAttribute("role","slider");
      canvas.setAttribute("aria-label","相对光照，方向键调节");
      canvas.setAttribute("aria-valuemin","0");
      canvas.setAttribute("aria-valuemax","100");
      canvas.setAttribute("aria-valuenow",String(state.light));
      canvas.setAttribute("aria-valuetext",state.light+"%，"+fluxText(exchange(state.light).net));
    }else{
      for(const key of ["tabindex","aria-valuemin","aria-valuemax","aria-valuenow","aria-valuetext"])canvas.removeAttribute(key);
      canvas.setAttribute("role","img");
      canvas.setAttribute("aria-label",lab.scene.title);
    }
  }
  reducedMotion?.addEventListener("change",()=>sync(lab.state));
  win?.addEventListener("huiyu:repaint",()=>{sync(lab.state);draw(lab.state);});
  win?.addEventListener("message",event=>{
    if(event.source===parent&&event.data?.type==="learning:init")reduced=!!event.data.reduceMotion;
  });
  canvas.addEventListener("keydown",event=>{
    if(!mist())return;
    const v=lab.state.light,k=event.shiftKey?10:1;
    const target={ArrowLeft:v-k,ArrowDown:v-k,ArrowRight:v+k,ArrowUp:v+k,Home:0,End:100}[event.key];
    if(target==null)return;
    event.preventDefault();lab.set({light:clamp(target,0,100)});
  });
  dragOnCanvas(lab.stage,(_x,y)=>{
    if(!lab.state.graph && y>47)return;
    return (x,_y,w)=>{
      const ratio=lab.state.graph?(x-35)/(w-58):(x-24)/(w-48);
      lab.set({light:clamp(Math.round(ratio*100),0,100)});
    };
  });
  return {
    stop,
    cues:{
      bright:()=>({light:80,graph:0}), dark:()=>({light:0,graph:0}),
      dim:()=>({light:8,graph:0}), balance:()=>({light:20,graph:0}), curve:()=>({light:20,graph:1}),
    },
    render(state){
      sync(state);
      const result=exchange(state.light);
      draw(state);
      change.textContent=state.graph?"返回叶片":"看净吸收曲线";
      const tip=state.light===0?"光合停止，呼吸继续"
        : result.net===0?"光合与呼吸等强"
        : result.net<0?"光合弱于呼吸"
        : "光合强于呼吸";
      lab.status.textContent=(state.graph?"拖动曲线读数点。":"拖动上方光源。")+tip+"，"+fluxText(result.net)+"。读数为示意值。";
      return result;
    }
  };
}
