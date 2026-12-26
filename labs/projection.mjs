import { readingText } from "./reading-text.mjs";
const ink={text:"#244348",muted:"#566c72",teal:"#08796f",blue:"#39769b",gold:"#b76517",faint:"#dbe4e4"};
const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
const format = readingText;

export function projectionReadings(mode,s){
  if(mode==="shadow"){
    const {lampHeight:H,personHeight:h,distance:d}=s;
    if(![H,h,d].every(Number.isFinite)||H<=0||h<=0)throw Error("灯高和身高须为正，位置须是有限数。");
    if(H<=h)return {shadowLength:null,tip:null};
    const tip=d*H/(H-h);
    return {shadowLength:Math.abs(d)*h/(H-h),tip};
  }
  if(mode!=="pinhole")throw Error("未知的投影方式。");
  const {screenDistance:v,objectDistance:u,objectHeight:h}=s;
  if(![v,u,h].every(n=>Number.isFinite(n)&&n>0))throw Error("物距、屏距、物高须为正。");
  return {imageHeight:h*v/u,magnification:v/u,signedScale:-v/u};
}

function stroke(ctx,points,color,width=1.4,dash=[]){
  ctx.beginPath();ctx.moveTo(...points[0]);for(const pt of points.slice(1))ctx.lineTo(...pt);
  ctx.strokeStyle=color;ctx.lineWidth=width;ctx.setLineDash(dash);ctx.stroke();ctx.setLineDash([]);
}
function fill(ctx,points,color){
  ctx.beginPath();ctx.moveTo(...points[0]);for(const pt of points.slice(1))ctx.lineTo(...pt);
  ctx.closePath();ctx.fillStyle=color;ctx.fill();
}
function dot(ctx,p,r,color){ctx.beginPath();ctx.arc(...p,r,0,2*Math.PI);ctx.fillStyle=color;ctx.fill();}
function label(ctx,x,y,str,align="center",color=ink.text){
  ctx.font="550 12px system-ui,sans-serif";ctx.textAlign=align;ctx.textBaseline="middle";
  const half=ctx.measureText(str).width/2;
  const w=ctx.canvas.clientWidth;
  if(align==="center")x=clamp(x,half+5,w-half-5);
  ctx.strokeStyle="#ffffffee";ctx.lineWidth=3.3;ctx.strokeText(str,x,y);
  ctx.fillStyle=color;ctx.fillText(str,x,y);ctx.textAlign="left";
}
function handle(ctx,p){
  dot(ctx,p,8,"#ffffff");ctx.strokeStyle=ink.teal;ctx.lineWidth=1.5;
  ctx.beginPath();ctx.arc(...p,7.2,0,2*Math.PI);ctx.stroke();dot(ctx,p,2.6,ink.teal);
}
function dimension(ctx,x1,x2,y,title,color){
  if(Math.abs(x2-x1)<2)return;
  stroke(ctx,[[x1,y],[x2,y]],color,1);
  for(const x of [x1,x2])stroke(ctx,[[x,y-3],[x,y+3]],color);
  if(Math.abs(x2-x1)>23)label(ctx,(x1+x2)*.5,y+11,title,"center",color);
}

// Uniform scale keeps the drawn rays straight and the two triangle angles equal.
function view(w,h,mode,s,m){
  const margin=Math.min(36,w*.075),base=h-49;
  if(mode==="shadow"){
    const d=s.distance,H=s.lampHeight,human=s.personHeight;
    const visible=Math.min(Math.abs(m.tip??Infinity),Math.max(Math.abs(d)*2.8,H*1.4,8));
    const extent=Math.max(4,Math.abs(d),visible,H*.45);
    const lo=d<0?-extent*1.08:-extent*.25,hi=d<0?extent*.25:extent*1.08;
    const scale=Math.min((w-2*margin)/(hi-lo),(base-38)/Math.max(H,human,.5));
    return {scale,ox:w/2-(lo+hi)*scale/2,oy:base};
  }
  const u=s.objectDistance,v=s.screenDistance,fullH=Math.max(s.objectHeight,m.imageHeight);
  // When a very large image extends beyond the screen, keep the apparatus
  // legible and let the rays run offscreen instead of relocating the image.
  const span=Math.max(u+v,1),height=Math.min(fullH,Math.max(s.objectHeight*3,span*.7));
  const scale=Math.min((w-2*margin)/(u+v), (h-86)/Math.max(.2,height));
  return {scale,ox:(w-(v-u)*scale)/2,oy:(h-12)*.5};
}

function street(ctx,w,h,s,m,v){
  const {scale:k,ox,oy}=v,xy=(x,y)=>[ox+x*k,oy-y*k];
  const d=s.distance,H=s.lampHeight,body=s.personHeight,sign=d<0?-1:1;
  const lamp=xy(0,H),head=xy(d,body),foot=xy(d,0),pole=xy(0,0);
  const bound=sign>0?w-7:7;
  const tip=m.tip===null?bound:clamp(xy(m.tip,0)[0],7,w-7);
  ctx.fillStyle="#eff4ef";ctx.fillRect(0,oy,w,h-oy);
  stroke(ctx,[[0,oy],[w,oy]],"#9db5a8",1.5);
  if(s.stage>=1&&m.tip!==null&&Math.abs(xy(m.tip,0)[0])<w*15){
    fill(ctx,[lamp,pole,xy(m.tip,0)],"#e4b96725");
    fill(ctx,[head,foot,xy(m.tip,0)],"#3d94863a");
  }
  stroke(ctx,[foot,[tip,oy]],"#4f7266",5);
  stroke(ctx,[pole,lamp],"#4e6269",3.6);
  stroke(ctx,[[pole[0]-8,oy],[pole[0]+8,oy]],"#374d55",3);
  if(Math.abs(d)>1e-8){
    const slope=(head[1]-lamp[1])/(head[0]-lamp[0]);
    const xEnd=m.tip===null?bound:tip;
    stroke(ctx,[lamp,[xEnd,lamp[1]+slope*(xEnd-lamp[0])]],ink.gold,1.8);
  } else stroke(ctx,[lamp,foot],ink.gold,1.5,[4,3]);
  const span=Math.abs(foot[1]-head[1]),r=clamp(span*.085,1.5,9),shoulder=[foot[0],head[1]+r*2.4];
  const waist=[foot[0],head[1]+span*.56],wide=Math.min(8,span*.09);
  dot(ctx,[head[0],head[1]+r],r,ink.teal);
  stroke(ctx,[shoulder,waist],ink.teal,clamp(span*.06,1.3,5));
  for(const side of [-1,1]){
    stroke(ctx,[shoulder,[foot[0]+side*wide,head[1]+span*.47]],ink.teal,2.3);
    stroke(ctx,[waist,[foot[0]+side*wide,foot[1]]],ink.teal,2.6);
  }
  dot(ctx,lamp,11,"#e4ad5538");handle(ctx,lamp);handle(ctx,foot);
  label(ctx,lamp[0],Math.max(12,lamp[1]-17),"灯头","center",ink.gold);
  if(Math.abs(d*k)>37)label(ctx,foot[0]+sign*8,head[1]-12,"人","center",ink.teal);
  if(m.tip!==null&&Math.abs(xy(m.tip,0)[0]-tip)<1&&Math.abs(tip-foot[0])>35){
    dot(ctx,[tip,oy],3.6,ink.gold);label(ctx,tip,oy-13,"影尖","center",ink.gold);
  }else if(m.tip===null||Math.abs(xy(m.tip,0)[0]-tip)>=1){
    label(ctx,sign>0?w-10:10,oy-13,sign>0?"影子延伸 →":"← 影子延伸",sign>0?"right":"left",ink.muted);
  }
  if(s.stage===2){
    dimension(ctx,pole[0],foot[0],oy+9,"人距 "+format(Math.abs(d))+" m",ink.muted);
    dimension(ctx,foot[0],tip,oy+23,m.shadowLength===null?"无有限影尖":format(m.shadowLength)+" m",ink.teal);
  }
  return [{key:"lampHeight",x:lamp[0],y:lamp[1],axis:"y",min:.1,max:30},
    {key:"distance",x:foot[0],y:foot[1],otherY:head[1],axis:"x",min:-30,max:30}];
}

function aperture(ctx,w,h,s,m,v){
  const {scale:k,ox,oy}=v,u=s.objectDistance,screen=s.screenDistance;
  const object=ox-u*k,image=ox+screen*k,top=oy-s.objectHeight*k/2,base=2*oy-top;
  const invTop=oy+m.imageHeight*k/2,invBase=2*oy-invTop;
  const bottom=h-42,limitY=val=>clamp(val,28,bottom);
  stroke(ctx,[[7,oy],[w-7,oy]],"#99abaf",1,[4,4]);
  const wall=Math.min(oy-27,bottom-oy);
  for(const side of [-1,1])stroke(ctx,[[ox,oy+side*8],[ox,oy+side*wall]],"#4f6266",4);
  ctx.fillStyle="#d6e9ee70";ctx.fillRect(image-2,25,7,bottom-25);
  stroke(ctx,[[image,25],[image,bottom]],"#93aeb8",2);
  if(s.stage>=1){fill(ctx,[[object,top],[object,oy],[ox,oy]],"#dab17027");
    fill(ctx,[[ox,oy],[image,oy],[image,invTop]],"#9dc3cf36");}
  ctx.save();ctx.beginPath();ctx.rect(5,23,w-10,bottom-23);ctx.clip();
  stroke(ctx,[[object,top],[image,invTop]],ink.gold,1.8);
  stroke(ctx,[[object,base],[image,invBase]],ink.blue,1.7);
  for(const [start,end,color] of [[top,invTop,ink.gold],[base,invBase,ink.blue]]){
    const angle=Math.atan2(end-start,image-object),c=Math.cos(angle),v=Math.sin(angle);
    for(const [from,to,y1,y2] of [[object,ox,start,oy],[ox,image,oy,end]]){
      if(to-from<64)continue;
      const px=(from+to)*.5,py=(y1+y2)*.5;
      fill(ctx,[[px+4*c,py+4*v],[px-3*c+3*v,py-3*v-3*c],[px-3*c-3*v,py-3*v+3*c]],color);
    }
  }
  function candle(x,flame,end,alpha){
    const dif=end-flame,direction=Math.sign(dif),len=Math.abs(dif),wide=clamp(len*.075,2,9),start=flame+dif*.20;
    ctx.globalAlpha=alpha;ctx.fillStyle="#b4d5cf";ctx.strokeStyle="#3e796e";
    ctx.lineWidth=1.1;ctx.fillRect(x-wide,Math.min(start,end),2*wide,Math.abs(end-start));
    ctx.strokeRect(x-wide,Math.min(start,end),2*wide,Math.abs(end-start));
    ctx.beginPath();ctx.moveTo(x,flame);ctx.quadraticCurveTo(x+direction*wide*1.35,flame+dif*.14,x,start);
    ctx.quadraticCurveTo(x-direction*wide*.85,flame+dif*.14,x,flame);ctx.fillStyle="#dc852f";ctx.fill();
    dot(ctx,[x,end],2.3,ink.blue);ctx.globalAlpha=1;
  }
  candle(object,top,base,1);candle(image,invTop,invBase,.82);ctx.restore();
  label(ctx,object,13,"蜡烛","center",ink.teal);label(ctx,ox,13,"小孔");label(ctx,image,13,"光屏","center",ink.blue);
  const objectGrip=[object,limitY(base)],screenGrip=[image,bottom];
  handle(ctx,objectGrip);handle(ctx,screenGrip);dot(ctx,[ox,oy],2.3,ink.gold);
  if(s.stage===2){dimension(ctx,object,ox,bottom+6,"物距 "+format(u)+" cm",ink.muted);dimension(ctx,ox,image,bottom+6,"屏距 "+format(screen)+" cm",ink.blue);}
  return [{key:"objectDistance",x:objectGrip[0],y:objectGrip[1],otherY:limitY(top),axis:"negX",min:.1,max:200},
    {key:"screenDistance",x:screenGrip[0],y:screenGrip[1],otherY:25,axis:"x",min:.1,max:200}];
}

export function projection(lab){
  const mode=lab.scene.input.mode,shadow=mode==="shadow",state=lab.state;
  let grips=[],camera,drag=null;
  const draw=lab.canvasView(lab.stage,(ctx,w,h,s)=>{
    const m=projectionReadings(mode,s);camera=drag?.camera??view(w,h,mode,s,m);
    ctx.fillStyle="#fbfcfa";ctx.fillRect(0,0,w,h);ctx.lineCap="round";ctx.lineJoin="round";
    grips=shadow?street(ctx,w,h,s,m,camera):aperture(ctx,w,h,s,m,camera);
  });
  const canvas=lab.stage.querySelector("canvas");canvas.classList.add("direct");canvas.tabIndex=0;
  canvas.setAttribute("aria-label",shadow?"人和路灯的侧视图，上下拖灯头，左右拖动脚下的圆点":"小孔成像光路图，水平拖动蜡烛底端或光屏下方的圆点");
  const coords=e=>{const rect=canvas.getBoundingClientRect();return [e.clientX-rect.left,e.clientY-rect.top];};
  canvas.onpointerdown=e=>{
    if(e.button!==0||drag)return;
    const [x,y]=coords(e),target=grips.map(g=>{const cy=g.otherY===undefined?g.y:clamp(y,Math.min(g.y,g.otherY),Math.max(g.y,g.otherY));return {...g,dist:Math.hypot(g.x-x,cy-y)};}).sort((a,b)=>a.dist-b.dist)[0];
    if(!target||target.dist>24)return;
    drag={target,start:state[target.key],x,y,camera,id:e.pointerId};canvas.setPointerCapture(e.pointerId);e.preventDefault();
  };
  canvas.onpointermove=e=>{
    if(!drag||drag.id!==e.pointerId)return;
    const [x,y]=coords(e),g=drag.target;
    const delta=(g.axis==="y"?drag.y-y:g.axis==="negX"?drag.x-x:x-drag.x)/drag.camera.scale;
    lab.set({[g.key]:Number(clamp(drag.start+delta,g.min,g.max).toFixed(3))});
  };
  const finish=()=>{if(drag){drag=null;draw(state);}};
  canvas.onlostpointercapture=finish;canvas.onpointercancel=finish;canvas.onpointerup=finish;
  if(shadow){
    lab.control("lampHeight","灯高",.1,30,.05," m");lab.control("personHeight","身高",.1,4,.05," m");
    lab.control("distance","相对灯脚的位置",-30,30,.1," m");
  }else{
    lab.control("objectDistance","蜡烛到小孔",.1,200,.1," cm");lab.control("screenDistance","光屏到小孔",.1,200,.1," cm");
    lab.control("objectHeight","蜡烛高度",.1,70,.1," cm");
  }
  const buttons=["看光路","比较三角形","量长度"].map((name,index)=>lab.button(name,()=>lab.set({stage:index})));
  return {cues:{rays:()=>({stage:0}),triangles:()=>({stage:1}),measure:()=>({stage:2})},chapter:s=>s.stage,
    render(s){draw(s);const m=projectionReadings(mode,s);buttons.forEach((b,i)=>b.setAttribute("aria-pressed",String(i===s.stage)));
      if(shadow){
        lab.status.textContent=m.shadowLength===null?(s.distance===0?"灯头与人体线段重合，理想点光源模型无法确定影尖。":"灯没有高过人的头顶，射线与地面平行或斜向上；地面上的影子向远处延伸。"):
          "人离灯脚 "+format(Math.abs(s.distance))+" m，影长 "+format(m.shadowLength)+" m。"+(s.distance===0?"人在灯的正下方，两点重合。":"拖动人的脚下圆点或灯头继续观察。");
      }else lab.status.textContent="烛焰顶部对应屏幕下方。像高 "+format(m.imageHeight)+" cm，是物高的 "+format(m.magnification)+" 倍。拖动屏幕下方的圆点改变屏距。";
      return m;
    }};
}
