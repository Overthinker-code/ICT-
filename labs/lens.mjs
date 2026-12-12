import { dragOnCanvas } from "./experiments.mjs";
import { clamp } from "./models.mjs";

const green="#007b67",blue="#325faf",ink="#28444b",red="#be501d",gold="#9a6014";
const clean=n=>Number(n.toPrecision(10));

// Positive distance on the outgoing side, with a real object on the left.
// OpenStax Physics 16.3: thin-lens equation and transverse magnification.
export function lensState(f,u) {
  if (!(f>0 && u>0 && Number.isFinite(f) && Number.isFinite(u))) throw RangeError("焦距和物距需要是正数。");
  const at=k=>Math.abs(u-k*f)<=1e-12*Math.max(f,u);
  if (at(1)) return {kind:"focus",imageDistance:null,magnification:null,label:"无有限像"};
  const v=at(2)?u:u*f/(u-f);
  const [kind,label]=u<f?["inside","正立放大虚像"]:at(2)?["equal","倒立等大实像"]:u>2*f?["far","倒立缩小实像"]:["near","倒立放大实像"];
  return {kind,label,imageDistance:clean(v),magnification:clean(-v/u)};
}

export function lensGeometry(w,h,{focal:f,objectDistance:u},limit) {
  const state=lensState(f,u);
  const cx=w/2,cy=h/2,scale=(cx-22)/limit;
  const x=cx-u*scale,focus=f*scale;
  const half=cy-30;
  const visible=state.imageDistance!==null && Math.abs(state.imageDistance)<=limit+1e-9;
  const height=Math.min(half*.65,visible?half*.88/Math.abs(state.magnification):Infinity);
  return {...state,cx,cy,scale,x,focus,half,visible,height,
    imageX:visible?cx+state.imageDistance*scale:null,imageY:visible?cy-state.magnification*height:null};
}

function diagram(ctx,w,h,s,limit) {
  if (w<120 || h<95) return;
  const g=lensGeometry(w,h,s,limit);
  const {cx,cy,half,x,focus,height,imageX,imageY,visible,kind}=g;
  const y=cy-height,virtual=kind==="inside";
  function line(x1,y1,x2,y2,color,width=1,dash=[]) {
    ctx.beginPath();ctx.moveTo(x1,y1);ctx.lineTo(x2,y2);ctx.strokeStyle=color;
    ctx.lineWidth=width;ctx.setLineDash(dash);ctx.stroke();ctx.setLineDash([]);
  }
  function arrowHead(x,y,angle,color,n){
    ctx.save();ctx.translate(x,y);ctx.rotate(angle);
    ctx.fillStyle=color;ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(-n,.43*n);
    ctx.lineTo(-n,-.43*n);ctx.closePath();ctx.fill();ctx.restore();
  }
  function text(content,x,y,color,align="center",halo=false){
    ctx.textAlign=align;
    if(halo){ctx.lineWidth=3;ctx.strokeStyle="white";ctx.strokeText(content,x,y);}
    ctx.fillStyle=color;ctx.fillText(content,x,y);
  }
  function dot(px,py,r,color) {
    ctx.beginPath();ctx.arc(px,py,r,0,2*Math.PI);ctx.fillStyle=color;ctx.fill();
  }
  function ray(x1,y1,x2,y2,color) {
    line(x1,y1,x2,y2,color,1.65);
    if(Math.hypot(x2-x1,y2-y1)>24)arrowHead(x1+.58*(x2-x1),y1+.58*(y2-y1),Math.atan2(y2-y1,x2-x1),color,7);
  }
  function upright(px,py,color,dashed=false){
    const sign=Math.sign(py-cy),head=Math.min(11,Math.abs(py-cy)*.6);
    line(px,cy,px,py-sign*head*.8,color,3.4,dashed?[4,3]:[]);
    arrowHead(px,py,sign*Math.PI/2,color,head);
  }
  ctx.save();
  ctx.fillStyle="#fff";ctx.fillRect(0,0,w,h);
  ctx.font='600 13px system-ui,"PingFang SC",sans-serif';ctx.textBaseline="middle";
  text("↑ 物体",13,15,green,"left");text("凸透镜",cx,15,ink);
  text(kind==="focus"?"平行出射":virtual?"↑ 虚像":"↓ 实像",w-13,15,blue,"right");
  line(9,cy,w-9,cy,"#789096",1.15);
  const radius=Math.min(18,w*.035,half*.19);
  ctx.beginPath();ctx.moveTo(cx,cy-half);
  ctx.bezierCurveTo(cx+radius,cy-half*.64,cx+radius,cy+half*.64,cx,cy+half);
  ctx.bezierCurveTo(cx-radius,cy+half*.64,cx-radius,cy-half*.64,cx,cy-half);
  ctx.fillStyle="#e5f2f8";ctx.fill();ctx.strokeStyle="#6087a0";ctx.lineWidth=1.35;ctx.stroke();
  line(cx,cy-half,cx,cy+half,"#a0bdcb",1,[3,3]);

  // Parallel incident ray exits through F′. The optical-centre ray is straight.
  // Clip to the plate, never clamp an offscreen intersection to a false image.
  const centerSlope=height/(cx-x),parallelSlope=height/focus;
  ray(x,y,cx,y,red);ray(x,y,cx,cy,gold);
  function outgoing(ya,slope,color) {
    const dx=Math.min(cx-9,(cy+half-ya)/slope);
    ray(cx,ya,cx+dx,ya+slope*dx,color);
  }
  outgoing(y,parallelSlope,red);outgoing(cy,centerSlope,gold);
  if(virtual) {
    function extension(origin,slope,fromX,fromY,color){
      const dx=Math.min(cx-9,(origin-cy+half)/slope,(visible?cx-imageX:Infinity));
      line(fromX,fromY,cx-dx,origin-slope*dx,color,1.5,[5,4]);
    }
    extension(y,parallelSlope,cx,y,red);
    extension(cy,centerSlope,x,y,gold);
  }
  ctx.font='italic 600 13px Georgia,serif';
  for (const side of [-1,1]) for (const k of [1,2]){
    const px=cx+side*k*focus;
    dot(px,cy,2.6,ink);
    if(k===1 || focus>=19)text((k===2?"2":"")+"F"+(side>0?"′":""),px+(side===1&&k===1?4:0),cy-side*14,ink,"center",true);
  }
  dot(cx,cy,2.7,ink);
  if(focus>22)text("O",cx-4,cy+15,ink,"center",true);
  if(visible)upright(imageX,imageY,blue,virtual);
  upright(x,y,green);
  dot(x,cy,6.5,"#fff");dot(x,cy,4.8,green);
  ctx.font='500 12px system-ui,"PingFang SC",sans-serif';
  const legend=kind==="focus"?"同一物点的出射光平行":!visible?(virtual?"← 虚像在图外":"实像在图外 →"):
    virtual?"虚线为出射光的反向延长线":"两条出射光交于实像顶端";
  text(legend,cx,h-14,"#4c646c");
  ctx.restore();
}

export function lens(lab) {
  const {defaults,input}=lab.scene;
  const f=defaults.focal, min=clean(f*.18), max=clean(Math.max(f*3.75,defaults.objectDistance,input.end??0));
  const digits=value=>String(clean(value)).split(".")[1]?.length??0;
  const precision=Math.max(2-Math.floor(Math.log10(f)),digits(min),digits(max),digits(defaults.objectDistance),
    digits(input.end??0),digits(.75*f),digits(1.25*f));
  const unit=10**(-precision);
  const draw=lab.canvasView(lab.stage,(ctx,w,h,state)=>diagram(ctx,w,h,state,max));
  const steps=[["far","2F 外",3],["equal","2F",2],["near","F 与 2F 间",1.5],["focus","F",1],["inside","F 内",.5]];
  const choices=document.createElement("div");
  choices.setAttribute("role","group");choices.setAttribute("aria-label","物体位置");
  choices.style.cssText="display:flex;align-items:center;justify-content:center;gap:3px;flex-wrap:wrap;background:white;padding:8px 2px 0";
  lab.stage.style.gap="0";
  lab.stage.prepend(choices);
  const buttons=steps.map(([,label,k])=>{
    const button=lab.button(label,()=>{stop();lab.set({objectDistance:clean(k*lab.state.focal)});},false,choices);
    button.style.cssText="font-size:12px;padding:4px clamp(4px,1.5vw,10px);min-height:30px";
    return button;
  });
  lab.control("objectDistance","物距 u",min,max,unit," cm");
  lab.control("focal","焦距 f",clean(.75*f),clean(1.25*f),unit," cm");
  let frame=0;
  const play=lab.button("演示移动",()=>{
    if (frame) {stop();return;}
    if(input.end!==undefined)lab.set(defaults);
    const current=lab.state.focal, start=performance.now();
    const timeline=input.end!==undefined?[[0,defaults.objectDistance],[4200,input.end]]:
      [[0,3*current],[1800,2*current],[3000,2*current],[5000,1.5*current],[6100,1.5*current],[7650,current],[9200,current],[11300,.5*current]];
    let last=-Infinity;
    play.textContent="暂停";
    function tick(now){
      const time=now-start,index=timeline.findIndex(([t])=>time<t);
      if(index<0){stop();lab.set({objectDistance:clean(timeline.at(-1)[1])});return;}
      const [t0,u0]=timeline[Math.max(0,index-1)],[t1,u1]=timeline[index];
      const p=clamp((time-t0)/Math.max(1,t1-t0),0,1);
      if(now-last>=40){
        const u=u0+(u1-u0)*p*p*(3-2*p);
        lab.set({objectDistance:clean(Math.round(u/unit)*unit)},false);last=now;
      }
      frame=requestAnimationFrame(tick);
    }
    frame=requestAnimationFrame(tick);
  },true);
  function stop(){
    if(frame){cancelAnimationFrame(frame);frame=0;play.textContent="演示移动";lab.set({});}
  }
  dragOnCanvas(lab.stage,(x,y,w,h)=>{
    const at=lensGeometry(w,h,lab.state,max);
    if (Math.abs(x-at.x)>20 || y<at.cy-at.height-20 || y>at.cy+23)return;
    stop();
    const offset=x-at.x;
    return px=>{
      const d=(at.cx-px+offset)/at.scale;
      const snap=[1,2].map(k=>k*lab.state.focal).find(n=>Math.abs(n-d)*at.scale<4);
      lab.set({objectDistance:clean(snap??Math.round(d/unit)*unit)});
    };
  });
  const cues=Object.fromEntries(steps.map(([key,,k])=>[key,()=>({focal:f,objectDistance:clean(k*f)})]));
  cues.given=()=>({...defaults});
  if(input.end!==undefined)cues.moved=()=>({focal:f,objectDistance:input.end});
  return {
    stop,cues,
    render(state){
      const {kind,label,imageDistance,magnification}=lensState(state.focal,state.objectDistance);
      draw(state);
      buttons.forEach((button,i)=>button.setAttribute("aria-pressed",String(steps[i][0]===kind)));
      const message=kind==="focus"?"物距等于焦距，有限距离内没有清晰的像。":
        label+"。"+(kind==="inside"?"像与物体同侧，无法用光屏承接。":"像在透镜右侧。")+"拖动绿色箭头改变物距。";
      if(lab.status.textContent!==message)lab.status.textContent=message;
      return {imageDistance,magnification};
    }
  };
}
