import { readingText } from "./reading-text.mjs";
import { dragOnCanvas } from "./experiments.mjs";
import { clamp } from "./models.mjs";

export const formatGas = readingText;
function niceStep(span,count) {
  const raw=span/count, base=10**Math.floor(Math.log10(raw));
  return ([1,2,2.5,5,10].find(x=>x*base>=raw)??10)*base;
}
export function gasReading({start,inverse},{position,gasReference}) {
  const gasFactor=inverse?start/position:position/start;
  return {gasValue:gasReference*gasFactor,gasFactor,gasConstant:inverse?gasReference*start:gasReference/start};
}

export function gas(lab) {
  const {input,defaults}=lab.scene;
  const {x,y,fixed,inverse,label,start,end,ratio}=input;
  const rigid=fixed==="volume";
  const min=Math.min(start,end)*.65, max=Math.max(start,end)*1.22;
  const fmt=formatGas, green="#087769", ochre="#bc581e", ink="#193b3d", gray="#516968";
  const range=w=>[w<350?50:65,w-22];
  const top=161;
  const vessel=w=>[16,w*.55-9];
  const volumeAt=t=>rigid?1:inverse && x.symbol==="p"?min/t:t/max;
  const sample=(s,t)=>gasReading(input,{...s,position:t}).gasValue;
  let kineticClock=0;
  const bounce=n=>1-Math.abs(((n%2)+2)%2-1);
  const draw=lab.canvasView(lab.stage,(ctx,w,h,s)=>{
    const {position:t}=s, {gasValue:current}=gasReading(input,s);
    const yMax=Math.max(sample(s,min),sample(s,max))*1.12;
    const [left,right]=range(w),bottom=h-35;
    const px=n=>left+(right-left)*(n-min)/(max-min);
    const py=n=>bottom-(bottom-top)*n/yMax;
    const small=w<340;
    function text(str,u,v,color=ink,align="left",size=12,maxWidth=w){
      ctx.fillStyle=color;ctx.font="550 "+size+"px system-ui";
      ctx.textAlign=align;ctx.textBaseline="middle";ctx.fillText(str,u,v,maxWidth);
    }
    function line(a,b,c,d,color,width=1,dash=[]){
      ctx.strokeStyle=color;ctx.lineWidth=width;ctx.setLineDash(dash);
      ctx.beginPath();ctx.moveTo(a,b);ctx.lineTo(c,d);ctx.stroke();ctx.setLineDash([]);
    }
    function rounded(x,y,w,h,r,color) {
      ctx.fillStyle=color;ctx.beginPath();ctx.roundRect(x,y,w,h,r);ctx.fill();
    }
    ctx.fillStyle="#fff";ctx.fillRect(0,0,w,h);
    rounded(1,1,w-2,116,14,"#f5f9f8");
    text(label+" · "+input.fixedLabel,13,17,ink,"left",small?11:13,w*.51);
    const [u,v]=vessel(w), piston=u+(v-u)*volumeAt(t), ghost=u+(v-u)*volumeAt(start);
    const heat=inverse?1:t/start;
    const gasColor=heat>1.01?"#d4783b":heat<.99?"#417bab":"#198778";
    const fill=ctx.createLinearGradient(0,34,0,101);
    fill.addColorStop(0,gasColor+"12");fill.addColorStop(.6,gasColor+"27");fill.addColorStop(1,gasColor+"19");
    rounded(u,34,piston-u,65,3,fill);
    // Keep the sample count fixed. Velocity markers scale as sqrt(T/T₀).
    ctx.save();ctx.beginPath();ctx.rect(u,34,piston-u,65);ctx.clip();
    const radius=clamp((piston-u)/45,1.35,3.5);
    for(let j=0;j<4;j++)for(let i=0;i<6;i++){
      const angle=i*4.1+j*1.7,r=Math.sqrt(heat)*7;
      const dx=Math.cos(angle),dy=Math.sin(angle);
      const span=Math.max(1,piston-u-2*radius),height=65-2*radius;
      const a0=(i+.48+.18*Math.sin(4*i+j))/6+kineticClock*dx;
      const b0=(j+.5+.17*Math.cos(i+j*3))/4+kineticClock*dy*(v-u)/height;
      const a=u+radius+span*bounce(a0),b=34+radius+height*bounce(b0);
      line(a-r*dx*(Math.floor(a0)%2?-1:1),b-r*dy*(Math.floor(b0)%2?-1:1),a,b,gasColor+"65",1.65);
      ctx.fillStyle=gasColor;ctx.beginPath();ctx.arc(a,b,radius,0,2*Math.PI);ctx.fill();
    }
    ctx.restore();
    const rail="#789490";
    line(u,33,v,33,rail,2.5);line(u,100,v,100,rail,2.5);line(u,33,u,100,rail,2.5);
    if(rigid)line(v,33,v,100,rail,2.5);
    else {
      line(ghost,34,ghost,99,"#647f7b",1,[4,4]);
      line(piston,66,v+6,66,"#7e9996",5);
      rounded(piston-4,34,8,65,3,"#365f5c");
      for(let i=-1;i<2;i++)line(piston-2,66+i*4,piston+2,66+i*4,"#c6e3db");
    }
    const textLeft=w*.58,space=w-textLeft-9;
    text(x.label,textLeft,19,gray,"left",11,space);
    text(fmt(t)+" "+x.unit,textLeft,39,green,"left",small?15:18,space);
    text(y.label,textLeft,69,gray,"left",11,space);
    text(fmt(current)+" "+y.unit,textLeft,91,ochre,"left",small?15:18,space);
    text(y.symbol+" / "+y.unit,11,137,ink,"left",12,w*.31);
    text("○ 初态",w-103,137,green,"left",11);
    text("● 当前",w-53,137,ochre,"left",11);
    const xStep=niceStep(max-min,(right-left)/56),yStep=niceStep(yMax,(bottom-top)/32);
    const showStartX=Math.abs(px(start)-px(t))>43;
    const showStartY=Math.abs(py(s.gasReference)-py(current))>16;
    for(let i=Math.ceil(min/xStep);i*xStep<=max;i++) {
      const value=i*xStep;
      line(px(value),top,px(value),bottom,"#e6eeed");
      if(Math.abs(px(value)-px(t))>43&&(!showStartX||Math.abs(px(value)-px(start))>43))
        text(fmt(value),px(value),bottom+14,gray,"center",11,39);
    }
    for(let i=0;i*yStep<=yMax;i++){
      const value=i*yStep;
      line(left,py(value),right,py(value),"#dce6e5",1,[3,4]);
      if(Math.abs(py(value)-py(current))>16&&(!showStartY||Math.abs(py(value)-py(s.gasReference))>16))
        text(fmt(value),left-7,py(value),gray,"right",11,left-10);
    }
    line(left,top,left,bottom,"#8da6a2");line(left,bottom,right,bottom,"#8da6a2");
    text(x.symbol+" / "+x.unit,right,bottom+29,ink,"right",11);
    ctx.setLineDash([]);ctx.beginPath();
    for(let i=0;i<=200;i++){
      const v=min+(max-min)*i/200;
      ctx.lineTo(px(v),py(sample(s,v)));
    }
    ctx.lineWidth=2.5;ctx.strokeStyle=green;ctx.stroke();
    const cx=px(t),cy=py(current);
    if (showStartX){
      line(px(start),py(s.gasReference),px(start),bottom,"#60958e",1,[3,4]);
      text(fmt(start),px(start),bottom+14,green,"center",11,39);
    }
    if (showStartY){
      line(left,py(s.gasReference),px(start),py(s.gasReference),"#60958e",1,[3,4]);
      text(fmt(s.gasReference),left-7,py(s.gasReference),green,"right",11,left-10);
    }
    line(left,cy,cx,cy,ochre,1,[4,3]);
    line(cx,cy,cx,bottom,ochre,1,[4,3]);
    text(fmt(current),left-7,cy,ochre,"right",12,left-9);
    text(fmt(t),cx,bottom+14,ochre,"center",12,42);
    function dot(u,v,color,border,r){
      ctx.beginPath();ctx.arc(u,v,r,0,2*Math.PI);ctx.fillStyle=color;ctx.fill();
      ctx.setLineDash([]);ctx.strokeStyle=border;ctx.lineWidth=2;ctx.stroke();
    }
    dot(px(start),py(s.gasReference),"#fff",green,5.5);
    dot(cx,cy,ochre,"#fff",5);
  });
  const canvas=lab.stage.querySelector("canvas");
  canvas.style.minHeight="297px";
  lab.control("position",x.label,min,max,(max-min)/500," "+x.unit);
  if(!ratio)lab.control("gasReference","初始"+y.label,defaults.gasReference*.5,defaults.gasReference*2,defaults.gasReference/200," "+y.unit);
  let playing=0,epoch,previous;
  const play=lab.button("演示过程",()=>{
    if(playing){stop();return;}
    kineticClock=0;epoch=previous=performance.now();play.textContent="暂停";playing=requestAnimationFrame(tick);
  },true);
  function stop(){
    if(playing)lab.set({});
    cancelAnimationFrame(playing);playing=0;play.textContent="演示过程";
  }
  let sent=0;
  function tick(now){
    const progress=clamp((now-epoch)/4600,0,1);
    const value=progress===1?end:start+(end-start)*(.5-.5*Math.cos(Math.PI*progress));
    kineticClock+=clamp(now-previous,0,80)*.00032*(inverse?1:Math.sqrt(value/start));
    previous=now;
    const send=now-sent>200;
    lab.set({position:value},send);if(send)sent=now;
    if(progress===1)stop();else playing=requestAnimationFrame(tick);
  }
  lab.button("看初态",()=>{stop();lab.set({position:start});});
  lab.button("看末态",()=>{stop();lab.set({position:end});});
  dragOnCanvas(lab.stage,(u,v,w)=>{
    stop();
    const piston=!rigid&&v>=28&&v<=104&&u<=w*.55;
    if(!piston&&v<120)return;
    const [a,b]=vessel(w),[left,right]=range(w);
    const delta=u-a-(b-a)*volumeAt(lab.state.position);
    const grab=Math.abs(delta)<13?delta:0;
    return px=>{
      const volume=clamp((px-a-grab)/(b-a),min/max,1);
      const t=piston?(inverse&&x.symbol==="p"?min/volume:max*volume):
        min+(max-min)*clamp((px-left)/(right-left),0,1);
      const snap=[start,end].find(p=>Math.abs(t-p)<(max-min)*4/(right-left));
      lab.set({position:snap??Number(t.toPrecision(6))});
    };
  });
  return {
    stop,
    reset(){kineticClock=0;lab.set(defaults);},
    cues:{initial:()=>({position:start}),process:()=>({position:(start+end)/2}),final:()=>({position:end})},
    render(state) {
      draw(state);
      const result=gasReading(input,state);
      lab.status.textContent=(rigid?"拖动图上读数点，容器体积不变。":"可拖动活塞或曲线上的点，虚线标出活塞初始位置。")+
        "当前"+y.label.replace("相对初值","")+"为初值的 "+fmt(result.gasFactor)+" 倍。";
      return result;
    }
  };
}
