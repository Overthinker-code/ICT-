import { boxSection, vec } from "../math-mcp/geometry.mjs";

const radians=angle=>angle*Math.PI/180;
const degrees=angle=>angle*180/Math.PI;
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const fmt=x=>String(Number(x.toPrecision(5)));
const subs=n=>[...String(n)].map(d=>"₀₁₂₃₄₅₆₇₈₉"[d]).join("");

export function diagonalSlice(length,width,height){
  const n=vec.unit([1/length,1/width,1/height]);
  return {azimuth:degrees(Math.atan2(n[1],n[0])),tilt:degrees(Math.acos(n[2]))};
}

function polygonName(polygon){
  const n=polygon.length;
  if(n<=2)return ["未相交","一个顶点","一条线段"][n];
  const vectors=polygon.map((p,i)=>vec.sub(polygon[(i+1)%n],p));
  const lengths=vectors.map(vec.norm);
  const unit=vectors.map(v=>vec.unit(v));
  const turns=unit.map((v,i)=>vec.dot(v,unit[(i+1)%n]));
  const equal=lengths.every(l=>Math.abs(l-lengths[0])<=1e-7*Math.max(...lengths));
  const equiangular=turns.every(c=>Math.abs(c-turns[0])<1e-7);
  if(n===3){
    if(equal)return "等边三角形";
    const isosceles=lengths.some((v,i)=>Math.abs(v-lengths[(i+1)%3])<=1e-7*Math.max(...lengths));
    const right=turns.some(c=>Math.abs(c)<1e-7);
    return (isosceles?"等腰":"")+(right?"直角":"")+"三角形";
  }
  if(n===4){
    const right=turns.every(c=>Math.abs(c)<1e-7);
    if(right)return equal?"正方形":"矩形";
    if(equal)return "菱形";
    const parallel=[0,1].filter(i=>vec.norm(vec.cross(unit[i],unit[i+2]))<1e-7).length;
    return ["四边形","梯形","平行四边形"][parallel];
  }
  return n===5?(equal&&equiangular?"正五边形":"五边形"):(equal&&equiangular?"正六边形":"六边形");
}

// All lengths use one physical unit. A slider value of 0 or 100 is the
// supporting plane at the corresponding extreme of dot(normal, vertex).
export function sliceModel(s) {
  const size=s.side===undefined?[s.length,s.width,s.height]:[s.side,s.side,s.side];
  if(!size.every(v=>Number.isFinite(v)&&v>0&&v<=1e6)||
    ![s.azimuth,s.tilt,s.position].every(Number.isFinite)||s.tilt<0||s.tilt>90)
    throw Error("请提供正的三条棱长、截平面方位、倾角（0° 至 90°）和位置。");
  const az=radians(s.azimuth),incl=radians(s.tilt);
  const snap=n=>Math.abs(n)<1e-14?0:n;
  const n=[Math.sin(incl)*Math.cos(az),Math.sin(incl)*Math.sin(az),Math.cos(incl)].map(snap);
  const spans=size.map((v,i)=>v*n[i]),min=spans.reduce((sum,k)=>sum+Math.min(0,k),0),max=spans.reduce((sum,k)=>sum+Math.max(0,k),0);
  const range=max-min,offset=min+range*s.position/100;
  const data=boxSection({width:size[0],depth:size[1],height:size[2],nx:n[0],ny:n[1],nz:n[2],offset});
  const center=vec.mul(size,.5);
  // This basis stays continuous at a horizontal or a vertical cut.
  const u=[-Math.sin(az),Math.cos(az),0],v=vec.cross(n,u);
  const levels=Object.values(data.points).map(p=>100*(vec.dot(n,p)-min)/range).sort((a,b)=>a-b)
    .filter((x,i,all)=>i===0||Math.abs(all[i-1]-x)>1e-7);
  const boundary=data.section;
  // Order in the view and in the triangulation must describe the same vertices.
  // Use edge order for the first label so rotating the camera cannot renumber it.
  const length=Math.max(...size),eps=2e-8*length;
  const edges=data.edges.map(([a,b])=>[data.points[a],data.points[b]]);
  let first=0,lowest=Infinity;
  for(const [i,p] of boundary.entries()){
    const k=edges.findIndex(([a,b])=>{
      const ab=vec.sub(b,a),ap=vec.sub(p,a);
      return vec.norm(vec.cross(ab,ap))/vec.norm(ab)<=eps&&vec.dot(ap,ab)>=-eps*vec.norm(ab)&&vec.dot(vec.sub(p,b),ab)<=eps*vec.norm(ab);
    });
    if(k>=0&&k<lowest){first=i;lowest=k;}
  }
  const onPlane=p=>Math.abs(vec.dot(n,p)-offset)<=1e-9*length;
  const coplanarEdges=edges.filter(([a,b])=>onPlane(a)&&onPlane(b)).length;
  const incidentVertices=Object.values(data.points).filter(onPlane).length;
  const points=boundary.slice(first).concat(boundary.slice(0,first));
  const centroid=points.length?vec.mul(points.reduce((sum,p)=>vec.add(sum,p),[0,0,0]),1/points.length):vec.add(center,vec.mul(n,offset-vec.dot(n,center)));
  const flat=points.map(p=>{const diff=vec.sub(p,center);return [vec.dot(diff,u),vec.dot(diff,v)];});
  const perimeter=points.length>=3?points.reduce((sum,p,i)=>sum+vec.norm(vec.sub(p,points[(i+1)%points.length])),0):null;
  return {size,center,n,u,v,min,max,range,offset,levels,coplanarEdges,incidentVertices,box:data,points,flat,centroid,name:polygonName(points),
    readings:{vertices:points.length,area:data.measurements.sectionArea,perimeter}};
}
export function sliceReadings(state){return sliceModel(state).readings;}

function planeEquation(model){
  const terms=[];
  for(const [i,c] of model.n.entries()){
    if(!c)continue;
    const sign=c<0?"−":terms.length?"+":"";
    const magnitude=Math.abs(c)===1?"":fmt(Math.abs(c));
    terms.push(sign+magnitude+["x","y","z"][i]);
  }
  const approximate=[...model.n,model.offset].some(v=>Number(v.toPrecision(5))!==v);
  return terms.join(" ")+(approximate?" ≈ ":" = ")+fmt(model.offset);
}

const paper="#fcfdfb",ink="#213d43",muted="#536c71",teal="#077969",amber="#af5a18";
function path(ctx,points,{stroke,fill,width=1.5,dash=[],close=false}={}){
  if(!points.length)return;
  ctx.beginPath();ctx.moveTo(...points[0]);for(const p of points.slice(1))ctx.lineTo(...p);if(close)ctx.closePath();
  if(fill){ctx.fillStyle=fill;ctx.fill();}
  if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=width;ctx.setLineDash(dash);ctx.stroke();ctx.setLineDash([]);}
}
function dot(ctx,p,r,fill,outline){
  ctx.beginPath();ctx.arc(...p,r,0,Math.PI*2);ctx.fillStyle=fill;ctx.fill();
  if(outline){ctx.strokeStyle=outline;ctx.lineWidth=1.3;ctx.stroke();}
}
function text(ctx,p,value,{color=ink,align="left",font="550 12px system-ui,sans-serif",halo=false}={}){
  ctx.textAlign=align;ctx.font=font;ctx.textBaseline="middle";
  if(halo){ctx.strokeStyle=paper;ctx.lineWidth=3.4;ctx.strokeText(value,...p);}
  ctx.fillStyle=color;ctx.fillText(value,...p);
}
function insidePolygon(p,list){
  if(list.length<3)return false;
  const sides=list.map((a,i)=>{const b=list[(i+1)%list.length];return (b[0]-a[0])*(p[1]-a[1])-(b[1]-a[1])*(p[0]-a[0]);});
  return sides.every(v=>v>=-1e-5)||sides.every(v=>v<=1e-5);
}
function placeLabels(ctx,anchors,box,occupied=[]){
  if(!anchors.length)return;
  const mean=anchors.reduce((a,p)=>[a[0]+p[0]/anchors.length,a[1]+p[1]/anchors.length],[0,0]);
  const boxes=occupied.slice(),name=(i)=>"P"+subs(i+1);
  for(const [i,a] of anchors.entries()){
    let best;
    const start=Math.atan2(a[1]-mean[1],a[0]-mean[0]);
    for(const gap of [13,22,33,45])for(const shift of [0,.52,-.52,1,-1,1.57,-1.57,2.4,-2.4,Math.PI]){
      const x=a[0]+gap*Math.cos(start+shift),y=a[1]+gap*Math.sin(start+shift);
      if(x-9<box.l||x+9>box.r||y-7<box.t||y+7>box.b)continue;
      const collides=boxes.some(b=>Math.abs(b.x-x)<b.w+10&&Math.abs(b.y-y)<b.h+7);
      const covers=anchors.some(p=>Math.abs(p[0]-x)<11&&Math.abs(p[1]-y)<8);
      const cost=gap+Math.abs(shift)*4+1000*collides+400*covers;
      if(!best||cost<best.cost)best={x,y,w:9,h:7,gap,cost};
    }
    if(!best)continue;
    boxes.push(best);
    if(best.gap>18)path(ctx,[a,[best.x,best.y]],{stroke:"#658780",width:.8});
    text(ctx,[best.x,best.y],name(i),{font:"italic 600 12px Georgia,serif",color:"#226159",align:"center",halo:true});
  }
}
function cameraVector(yaw,pitch){
  return [Math.cos(yaw)*Math.cos(pitch),Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch)];
}
function projection(model,box,yaw,pitch,faceOn){
  if(faceOn){
    let n=model.n;
    if(vec.dot(cameraVector(yaw,pitch),n)<0)n=vec.mul(n,-1);
    yaw=Math.atan2(n[1],n[0]);pitch=Math.asin(clamp(n[2],-1,1));
  }
  const eye=cameraVector(yaw,pitch),u=[-Math.sin(yaw),Math.cos(yaw),0],v=vec.cross(eye,u);
  const projected=p=>{const delta=vec.sub(p,model.center);return [vec.dot(delta,u),-vec.dot(delta,v)];};
  const corners=Object.values(model.box.points).map(projected);
  const span=axis=>Math.max(...corners.map(p=>p[axis]))-Math.min(...corners.map(p=>p[axis]));
  const k=Math.min((box.r-box.l-16)/(span(0)||1),(box.b-box.t-14)/(span(1)||1))*.88;
  const cx=(box.l+box.r)/2,cy=(box.t+box.b)/2;
  return {eye,k,screen:p=>{const [x,y]=projected(p);return [cx+x*k,cy+y*k];},
    direction:p=>[vec.dot(p,u)*k,-vec.dot(p,v)*k]};
}
function clippedSheet(m){
  const pad=Math.min(...m.size)*.16, dims=m.size.map(x=>x+2*pad);
  const boundary=boxSection({width:dims[0],depth:dims[1],height:dims[2],nx:m.n[0],ny:m.n[1],nz:m.n[2],
    offset:m.offset+pad*m.n.reduce((a,b)=>a+b,0)}).section;
  if(boundary.length>2)return boundary.map(p=>p.map(v=>v-pad));
  // A plane beyond a support face is still draggable when the section is empty.
  const c=m.centroid,r=pad;
  return [[-1,-1],[1,-1],[1,1],[-1,1]].map(([a,b])=>vec.add(c,vec.add(vec.mul(m.u,r*a),vec.mul(m.v,r*b))));
}
function spatial(ctx,m,frame,camera,stage){
  const {screen,eye}=camera,world=m.box.points;
  const faces=m.box.faces.map(face=>{
    const p=face.map(n=>world[n]),c=vec.mul(p.reduce((a,b)=>vec.add(a,b),[0,0,0]),1/p.length);
    let normal=vec.cross(vec.sub(p[1],p[0]),vec.sub(p[2],p[0]));
    if(vec.dot(vec.sub(c,m.center),normal)<0)normal=vec.mul(normal,-1);
    normal=vec.unit(normal);return {face,p,sight:vec.dot(normal,eye),depth:vec.dot(c,eye)};
  }).sort((a,b)=>a.depth-b.depth);
  const xy=m.points.map(screen),sheet=clippedSheet(m).map(screen);
  for(const f of faces.filter(f=>f.sight>1e-9))path(ctx,f.p.map(screen),{close:true,fill:"rgba(201,221,223,"+(.09+f.sight*.15)+")"});
  const edges=m.box.edges.map(([a,b])=>({p:[screen(world[a]),screen(world[b])],visible:faces.some(f=>f.sight>1e-9&&f.face.includes(a)&&f.face.includes(b))}));
  for(const e of edges.filter(e=>!e.visible))path(ctx,e.p,{stroke:"#98adb0",width:1.1,dash:[4,4]});
  path(ctx,sheet,{close:true,fill:"#56aa9c18",stroke:"#79a99d",dash:[4,4],width:1});
  if(xy.length>=3)path(ctx,xy,{close:true,fill:"#50a99574",stroke:teal,width:2.5});
  else if(xy.length===2)path(ctx,xy,{stroke:teal,width:3});
  for(const e of edges.filter(e=>e.visible))path(ctx,e.p,{stroke:"#4c686d",width:1.5});
  for(const p of xy)dot(ctx,p,3,teal,"#f7fcf9");
  if(stage===2&&xy.length>=4)for(let i=2;i<xy.length-1;i++)path(ctx,[xy[0],xy[i]],{stroke:"#20695c",dash:[3,3],width:1});
  const c=screen(m.centroid),normal=camera.direction(m.n);
  let slide=normal.map(d=>d*m.range/100);
  if(Math.hypot(...slide)<.4)slide=[0,-(frame.b-frame.t)/100];
  const pixels=Math.hypot(...slide),unit=slide.map(d=>d/pixels);
  const grip=[c[0]+19*unit[0],c[1]+19*unit[1]];
  path(ctx,[c,grip],{stroke:amber,width:1.7});
  dot(ctx,grip,6.6,paper,amber);dot(ctx,grip,2.1,amber);
  if(stage>0)placeLabels(ctx,xy,frame,[{x:grip[0],y:grip[1],w:8,h:8}]);
  return {grip,sheet,section:xy,slide};
}
function front(ctx,m,frame,stage,unit){
  const {l,r,t,b}=frame;const w=r-l,h=b-t;
  const boxUV=Object.values(m.box.points).map(p=>{const d=vec.sub(p,m.center);return [vec.dot(d,m.u),vec.dot(d,m.v)];});
  const wh=[0,1].map(i=>2*Math.max(...boxUV.map(p=>Math.abs(p[i]))));
  const k=Math.min((w-31)/(wh[0]||1),(h-28)/(wh[1]||1))*.9;
  const cx=(l+r)/2,cy=(b+t)/2,xy=m.flat.map(([u,v])=>[cx+u*k,cy-v*k]);
  const unitStep=10**Math.floor(Math.log10(Math.max(w,h)/5/k));
  const step=[1,2,5,10].map(v=>v*unitStep).find(value=>k*value>=Math.min(24,w/6))??10*unitStep;
  const grid=step*k;
  ctx.save();ctx.beginPath();ctx.rect(l,t,w,h);ctx.clip();
  if(grid>5)for(const [start,limit,origin,vertical] of [[l,r,cx,true],[t,b,cy,false]]){
    for(let v=origin+Math.ceil((start-origin)/grid)*grid;v<limit;v+=grid){
      path(ctx,vertical?[[v,t],[v,b]]:[[l,v],[r,v]],{stroke:"#e4edeb",width:.7});
    }
  }
  if(xy.length>2){
    if(stage===2){
      for(let i=1;i<xy.length-1;i++)path(ctx,[xy[0],xy[i],xy[i+1]],{close:true,fill:i%2?"#79bda06b":"#a5cbba6b"});
      for(let i=2;i<xy.length-1;i++)path(ctx,[xy[0],xy[i]],{stroke:"#4d8572",dash:[3,4],width:1});
    }else path(ctx,xy,{close:true,fill:"#70b6a66e"});
    path(ctx,xy,{close:true,stroke:teal,width:2.3});
  }else if(xy.length===2)path(ctx,xy,{stroke:teal,width:2.4});
  else if(!xy.length)text(ctx,[cx,cy],"当前没有截面",{align:"center",color:muted});
  for(const p of xy)dot(ctx,p,3.2,teal,paper);
  placeLabels(ctx,xy,frame);
  ctx.restore();
  const bar=Math.min(w-18,step*k),bx=l+6,by=b+10;
  path(ctx,[[bx,by-3],[bx,by],[bx+bar,by],[bx+bar,by-3]],{stroke:muted,width:1});
  text(ctx,[bx+bar+5,by],fmt(bar/k)+(unit?" "+unit:""),{font:"11px system-ui",color:muted});
}

export function slice(lab){
  const input=lab.scene.input,s=lab.state,unit=input.unit??"";
  const deg=String.fromCharCode(176);
  let yaw=radians(-26),pitch=radians(25),frontOnly=false,gesture=null,layout=null,model;
  const diagram=lab.canvasView(lab.stage,(ctx,w,h,state)=>{
    model=sliceModel(state);
    ctx.fillStyle=paper;ctx.fillRect(0,0,w,h);ctx.lineCap="round";ctx.lineJoin="round";
    const split=Math.round(w*(w<410?.53:.55)),pad=w<410?6:11;
    const left={l:pad,r:split-5,t:30,b:h-38},right={l:frontOnly?pad:split+pad,r:w-pad,t:30,b:h-30};
    const cam=projection(model,left,yaw,pitch,false);
    if(!frontOnly){
      text(ctx,[pad+4,15],"空间图",{font:"600 12px system-ui",color:ink});
      path(ctx,[[split,8],[split,h-10]],{stroke:"#dae5e1",width:1});
      ctx.save();ctx.beginPath();ctx.rect(left.l,left.t,left.r-left.l,left.b-left.t);ctx.clip();
      layout=spatial(ctx,model,left,cam,state.stage);ctx.restore();
      const rail={l:left.l+9,r:left.r-9,y:h-16};
      path(ctx,[[rail.l,rail.y],[rail.r,rail.y]],{stroke:"#b7c8c3",width:1.5});
      const railX=percent=>rail.l+(rail.r-rail.l)*(percent+15)/130;
      for(const level of model.levels){
        const px=railX(level);
        path(ctx,[[px,rail.y-3],[px,rail.y+3]],{stroke:"#6c8480",width:1.2});
      }
      dot(ctx,[railX(state.position),rail.y],5,amber,paper);
      layout={...layout,split,rail,frontOnly:false};
    }else layout={frontOnly:true};
    text(ctx,[right.l+2,15],"截面正视图",{font:"600 12px system-ui",color:ink});
    if(right.r-right.l>186)
      text(ctx,[right.r-1,15],model.name,{align:"right",color:teal,font:"550 12px system-ui"});
    front(ctx,model,right,state.stage,unit);
  });
  const canvas=lab.stage.querySelector("canvas");canvas.classList.add("direct");canvas.tabIndex=0;
  canvas.setAttribute("aria-label","盒体与截面正视图并排显示。拖动绿色截平面或下方位置轨可以平移，拖动空白旋转。左右键平移，按住 Shift 加快。");
  const details=document.createElement("details"),summary=document.createElement("summary"),sizes=document.createElement("div");
  details.style.gridColumn="1 / -1";summary.style.cssText="cursor:pointer;padding:3px 6px;color:#47635f";
  sizes.className="source-controls";sizes.style.cssText="display:grid;grid-template-columns:repeat(auto-fit,minmax(105px,1fr));gap:5px;margin-top:5px";
  const equation=document.createElement("p");
  equation.style.cssText="margin:6px;color:#47635f;font-variant-numeric:tabular-nums";
  details.append(summary,sizes,equation);
  function continuous(key,caption,lo,hi,increment,suffix,owner){
    lab.control(key,caption,lo,hi,increment,suffix,null,"range",owner);
    const range=[...(owner??lab.stage.closest("main")).querySelectorAll('input[type="range"]')].find(x=>x.getAttribute("aria-label")===caption);
    // An analytic diagonal rarely lies on a half-degree grid. Keep the thumb,
    // numerical readout and true normal in agreement after reset or a drag.
    range.step="any";
    range.onkeydown=e=>{
      const offsets={ArrowLeft:-1,ArrowDown:-1,ArrowRight:1,ArrowUp:1,PageDown:-10,PageUp:10};
      if(!Object.hasOwn(offsets,e.key) && e.key!=="Home" && e.key!=="End")return;
      e.preventDefault();stop();
      const next=e.key==="Home"?lo:e.key==="End"?hi:s[key]+offsets[e.key]*increment;
      lab.set({[key]:clamp(Number(next.toPrecision(14)),lo,hi)});
    };
  }
  function scaleControl(key,caption){
    const base=lab.scene.defaults[key],lo=Math.min(.05,base),hi=Math.max(10,base*3);
    continuous(key,caption,lo,hi,Math.min(.05,base/50),unit?" "+unit:"",sizes);
  }
  continuous("position","截平面位置",-15,115,.1,"%");
  continuous("tilt","截面与底面夹角",0,90,.5,deg);
  continuous("azimuth","法向水平方位",-180,180,.5,deg);
  if(input.shape==="cube") scaleControl("side","正方体棱长");
  else {scaleControl("length","盒长");scaleControl("width","盒宽");scaleControl("height","盒高");}
  lab.stage.closest("main").querySelector(".controls").append(details);
  const stop=lab.animate("扫过盒子","position",100,14,{min:0,once:true});
  const toggle=lab.button("放大正视图",()=>{
    frontOnly=!frontOnly;toggle.textContent=frontOnly?"返回双视图":"放大正视图";
    toggle.setAttribute("aria-pressed",String(frontOnly));diagram(s);
  });
  function setStage(stage){
    stop();lab.set({stage});
  }
  const fan=lab.button("展开面积分割",()=>setStage(s.stage===2?1:2));
  const near=lab.button("靠近一角",()=>{stop();lab.set({position:18});});
  const middle=lab.button("移至中心",()=>{stop();lab.set({position:50});});
  const local=e=>{const box=canvas.getBoundingClientRect();return [e.clientX-box.left,e.clientY-box.top];};
  canvas.onpointerdown=e=>{
    if(e.button!==0||gesture||!layout||frontOnly)return;
    const [x,y]=local(e);if(x>layout.split)return;
    stop();
    const rail=layout.rail;
    let kind;
    if(Math.abs(y-rail.y)<12)kind="rail";
    else if(Math.hypot(x-layout.grip[0],y-layout.grip[1])<15||insidePolygon([x,y],layout.sheet))kind="plane";
    else kind="camera";
    gesture={id:e.pointerId,kind,x,y,origin:s.position,slide:layout.slide,rail,yaw,pitch};
    canvas.setPointerCapture(e.pointerId);e.preventDefault();
    if(kind==="rail")lab.set({position:clamp(-15+130*(x-rail.l)/(rail.r-rail.l),-15,115)});
  };
  canvas.onpointermove=e=>{
    if(!gesture||gesture.id!==e.pointerId)return;
    const [x,y]=local(e),dx=x-gesture.x,dy=y-gesture.y;
    if(gesture.kind==="camera"){
      yaw=gesture.yaw-dx*.011;pitch=clamp(gesture.pitch+dy*.012,-1.48,1.48);diagram(s);
    }else if(gesture.kind==="rail"){
      const rail=gesture.rail;lab.set({position:clamp(-15+130*(x-rail.l)/(rail.r-rail.l),-15,115)});
    }else{
      const [a,b]=gesture.slide;
      const delta=(dx*a+dy*b)/(a*a+b*b);
      lab.set({position:clamp(Number((gesture.origin+delta).toFixed(5)),-15,115)});
    }
  };
  canvas.onpointerup=canvas.onlostpointercapture=canvas.onpointercancel=()=>{gesture=null;};
  canvas.onkeydown=e=>{
    if(!["ArrowLeft","ArrowRight","ArrowUp","ArrowDown","Home"].includes(e.key))return;
    e.preventDefault();stop();
    if(e.key==="Home"){yaw=radians(-26);pitch=radians(25);diagram(s);return;}
    const change=(e.key==="ArrowRight"||e.key==="ArrowUp"?1:-1)*(e.shiftKey?5:1);
    if(e.key==="ArrowLeft"||e.key==="ArrowRight")lab.set({position:clamp(s.position+change,-15,115)});
    else lab.set({tilt:clamp(s.tilt+change,0,90)});
  };
  return {stop,cues:{
    plane:()=>({stage:0,...(input.topologyTour?{position:lab.scene.defaults.position}:{})}),
    polygon:()=>({stage:1,...(input.topologyTour?{position:50}:{})}),
    area:()=>({stage:2}),
  },chapter:state=>state.stage,
  reset(){stop();gesture=null;frontOnly=false;yaw=radians(-26);pitch=radians(25);toggle.textContent="放大正视图";toggle.setAttribute("aria-pressed","false");lab.set(lab.scene.defaults);},
  render(state){
    const sd=Object.hasOwn(state,"side")?"棱长 "+fmt(state.side):[state.length,state.width,state.height].map(fmt).join(" × ");
    summary.textContent="盒体尺寸 · "+sd+(unit?" "+unit:"");
    diagram(state);
    equation.textContent="以一个顶点为原点，x、y、z 分别沿长、宽、高。当前平面满足 "+planeEquation(model)+"。";
    fan.setAttribute("aria-pressed",String(state.stage===2));fan.textContent=state.stage===2?"收起面积分割":"展开面积分割";
    near.disabled=Math.abs(state.position-18)<1e-9;middle.disabled=Math.abs(state.position-50)<1e-9;
    const {area,vertices}=model.readings;
    if(vertices===0)lab.status.textContent="截平面在盒子外，交集为空。沿位置轨向盒子内移动。";
    else if(vertices<=2)lab.status.textContent="截平面仅接触"+model.name+"，截面积为 0。再向内移动，观察什么时候出现多边形。";
    else if(state.stage===2)lab.status.textContent=model.name+"可分成 "+(vertices-2)+" 个三角形，面积之和为 "+fmt(area)+(unit?" "+unit+"²":" 平方单位")+"。两图中相同的编号对应同一顶点。";
    else if(model.coplanarEdges)lab.status.textContent="截平面包含 "+model.coplanarEdges+" 条完整的棱。共面棱保留两端，截面是有 "+vertices+" 个顶点的"+model.name+"。";
    else if(model.incidentVertices)lab.status.textContent="平面穿过 "+model.incidentVertices+" 个盒体顶点。相邻棱共用的顶点只计一次，截面是"+model.name+"。";
    else lab.status.textContent="截平面在 "+vertices+" 条棱上各交于一点，截面是"+model.name+"。拖绿色切面平移，拖空白转动盒子。";
    return model.readings;
  }};
}
