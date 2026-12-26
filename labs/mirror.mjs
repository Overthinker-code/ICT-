import { readingText } from "./reading-text.mjs";
import { dragOnCanvas } from "./experiments.mjs";

const teal="#00796e",blue="#3b69a3",ink="#213f43",amber="#ad5a1c";
const fmt = readingText;
const reach=w=>w/2-24;

export function mirrorGeometry(w,h,distance,max) {
  const center=w/2, span=distance/max*reach(w);
  const x=center-span, image=center+span, top=h*.32, base=h*.57;
  // Choose each reflection point so the outgoing ray has a visible endpoint
  // on the left, and its backward extension passes exactly through the image.
  const rays=[h*.17,h*.61].map(y=>{
    const hit=top+(y-top)*span/(span+center-11);
    return {hit,end:[11,y]};
  });
  return {center,x,image,top,base,rays};
}

function diagram(ctx,w,h,state,input){
  const {distance}=state, {start,max,unit}=input;
  const {center,x,image,top,base,rays}=mirrorGeometry(w,h,distance,max);
  function line(x,y,u,v,color,width=1,dash=[]){
    ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(u,v);
    ctx.strokeStyle=color;ctx.lineWidth=width;ctx.setLineDash(dash);ctx.stroke();ctx.setLineDash([]);
  }
  function label(text,u,v,color,bold=false,width=w*.3){
    ctx.font=(bold?"600 ":"")+"12px system-ui,sans-serif";ctx.fillStyle=color;
    ctx.textAlign="center";ctx.textBaseline="middle";ctx.fillText(text,u,v,width);
  }
  function wedge(px,py,angle,color,length){
    ctx.save();ctx.translate(px,py);ctx.rotate(angle);
    ctx.fillStyle=color;ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(-length,length*.43);
    ctx.lineTo(-length,-length*.43);ctx.fill();ctx.restore();
  }
  function ray(x1,y1,x2,y2){
    line(x1,y1,x2,y2,amber,1.45);
    if(Math.hypot(x2-x1,y2-y1)>16)wedge((x1+x2)/2,(y1+y2)/2,Math.atan2(y2-y1,x2-x1),amber,7);
  }
  function object(u,color,virtual){
    const size=Math.min(13,h*.053,Math.max(4,(center-x)*.55));
    line(u,base,u,top+size*.73,color,4,virtual?[5,3]:[]);
    wedge(u,top,-Math.PI/2,color,size);
    line(u-7,base,u+7,base,color,2);
  }
  function dimension(a,b,y){
    line(a,y,b,y,"#708988",1.1);
    if(b-a>21){wedge(a,y,Math.PI,"#708988",6);wedge(b,y,0,"#708988",6);}
  }

  ctx.fillStyle="white";ctx.fillRect(0,0,w,h);
  ctx.fillStyle="#f3f7fc";ctx.fillRect(center,0,w-center,base+11);
  for(let y=32;y<base+8;y+=9)line(center,y,center+6,y-5,"#b3c6d5");
  line(center,26,center,base+10,"#324f59",2.4);
  label("物体",w*.21,16,teal,true);
  label("平面镜",center,16,ink,true);
  label("虚像",w*.79,16,blue,true);
  line(10,base,w-10,base,"#bccfce",1);
  const previous=start*reach(w)/max;
  if(Math.abs(previous-(center-x))>9){
    for(const u of [center-previous,center+previous])line(u,base,u,top,"#91a7a9",1.5,[4,4]);
  }
  if(state.rays && distance>0){
    for(const {hit,end} of rays){
      ray(x,top,center,hit);ray(center,hit,...end);
      line(center,hit,image,top,blue,1.4,[4,4]);
    }
  }
  if(distance===0){
    line(center,top,center,base,teal,4);
    label("物像重合",center,base+25,ink,true);
  }else{
    object(x,teal,false);object(image,blue,true);
    for(const [u,color] of [[x,teal],[image,blue]]){
      ctx.beginPath();ctx.arc(u,base,5,0,Math.PI*2);ctx.fillStyle=color;ctx.fill();
    }
    const measure=h*.745;
    for(const u of [x,center,image])line(u,base+8,u,u===center?measure+4:h-18,"#90a8ac",1,[3,4]);
    dimension(x,center,measure);dimension(center,image,measure);
    const offset=Math.max((center-x)/2,Math.min(43,w*.16));
    label(fmt(distance)+" "+unit,center-offset,measure-11,teal,true,offset*1.55);
    label(fmt(distance)+" "+unit,center+offset,measure-11,blue,true,offset*1.55);
    dimension(x,image,h-16);
  }
  const span="间距 "+fmt(distance*2)+" "+unit;
  const gap=Math.min(w-22,ctx.measureText(span).width+18);
  ctx.fillStyle="white";ctx.fillRect(center-gap/2,h-25,gap,19);
  label(span,center,h-16,ink,true,gap-4);
}

export function mountMirror(lab){
  const {start,end,max,unit}=lab.scene.input;
  const draw=lab.canvasView(lab.stage,(ctx,w,h,s)=>diagram(ctx,w,h,s,lab.scene.input));
  const step=10**(Math.floor(Math.log10(max))-2);
  lab.control("distance","物距",0,max,step," "+unit);
  let frame=0;
  function stop(){
    if(!frame)return;
    cancelAnimationFrame(frame);frame=0;play.textContent="演示移动";
    lab.set({});
  }
  const play=lab.button("演示移动",()=>{
    if(frame){stop();return;}
    const begin=performance.now();
    play.textContent="暂停";
    function tick(now){
      const p=Math.min(1,(now-begin)/2500);
      if(p===1){stop();lab.set({distance:end});return;}
      lab.set({distance:start+(end-start)*(p*p*(3-2*p))},false);
      frame=requestAnimationFrame(tick);
    }
    frame=requestAnimationFrame(tick);
  },true);
  play.hidden=start===end;
  lab.button("移动后",()=>{stop();lab.set({distance:end});});
  const rays=lab.button("显示光路",()=>lab.set({rays:lab.state.rays?0:1}));
  dragOnCanvas(lab.stage,()=>{
    stop();
    return (px,_,w)=>{
      const d=Math.min(max,Math.abs(px-w/2)/reach(w)*max);
      const snap=[0,start,end].find(value=>Math.abs(d-value)*reach(w)/max<=4);
      lab.set({distance:snap??Math.min(max,Number((Math.round(d/step)*step).toPrecision(9)))});
    };
  });
  return {
    stop,
    cues:{
      start:()=>({distance:start,rays:0}),
      move:()=>({distance:end,rays:0}),
      rays:()=>({distance:end||start,rays:1}),
    },
    render(s){
      draw(s);
      rays.setAttribute("aria-pressed",String(!!s.rays));
      rays.textContent=s.rays?"隐藏光路":"显示光路";
      const delta=s.distance-start;
      lab.status.textContent=!s.distance?"在物距趋于零的极限下，物像间距也趋于零。":
        s.rays?"实线是实际光路，蓝色虚线是反射光线向镜后的延长线。":
        Math.abs(delta)<1e-10?"左右拖动绿色箭头，对照镜后等大的虚像。":
        "物体"+(delta<0?"靠近":"远离")+"镜面 "+fmt(Math.abs(delta))+" "+unit+"，物像间距"+(delta<0?"缩短":"增大")+" "+fmt(2*Math.abs(delta))+" "+unit+"。";
      return {object:s.distance,image:s.distance,gap:2*s.distance};
    }
  };
}
