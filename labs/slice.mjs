import { readingText } from "./reading-text.mjs";
import { boxSection, vec } from "../math-mcp/geometry.mjs";
import { sectionTools } from "../math-mcp/solid-section.mjs";

const sectionUI = sectionTools(vec, boxSection);
const radians=angle=>angle*Math.PI/180;
const degrees=angle=>angle*180/Math.PI;
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const fmt = readingText;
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
  const bounds=sectionUI.supports(size,n);
  const {min,max,range}=bounds,offset=bounds.at(s.position/100);
  const data=boxSection({width:size[0],depth:size[1],height:size[2],nx:n[0],ny:n[1],nz:n[2],offset});
  const center=vec.mul(size,.5);
  // This basis stays continuous at a horizontal or a vertical cut.
  const u=[-Math.sin(az),Math.cos(az),0],v=vec.cross(n,u);
  const levels=bounds.levels.map(d=>100*bounds.fraction(d));
  const boundary=data.section;
  // Order in the view and in the triangulation must describe the same vertices.
  // Use edge order for the first label so rotating the camera cannot renumber it.
  const edges=data.edges.map(([a,b])=>[data.points[a],data.points[b]]);
  let first=0,lowest=Infinity;
  for(const [i,p] of boundary.entries()){
    const k=edges.findIndex(([a,b])=>sectionUI.onEdge(p,a,b));
    if(k>=0&&k<lowest){first=i;lowest=k;}
  }
  // boxSection keeps each zero-sign corner itself once; no second tolerance.
  const onPlane=p=>boundary.includes(p);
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
  const approximate=[...model.n,model.offset].some(v=>Number(fmt(v))!==v);
  return terms.join(" ")+(approximate?" ≈ ":" = ")+fmt(model.offset);
}

const paper="#fcfdfb",ink="#213d43",muted="#536c71",teal="#077969",blue="#225ca2";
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
function placeLabels(ctx,anchors,box,occupied=[],segments=[]){
  if(!anchors.length)return [];
  const mean=anchors.reduce((a,p)=>[a[0]+p[0]/anchors.length,a[1]+p[1]/anchors.length],[0,0]);
  const boxes=occupied.slice(),name=(i)=>"P"+subs(i+1);
  for(const [i,a] of anchors.entries()){
    let best;
    const start=Math.atan2(a[1]-mean[1],a[0]-mean[0]);
    for(const gap of [17,24,33,45,58])for(const shift of [0,.52,-.52,1,-1,1.57,-1.57,2.4,-2.4,Math.PI]){
      const x=a[0]+gap*Math.cos(start+shift),y=a[1]+gap*Math.sin(start+shift);
      if(x-9<box.l||x+9>box.r||y-7<box.t||y+7>box.b)continue;
      const collides=boxes.some(b=>Math.abs(b.x-x)<b.w+10&&Math.abs(b.y-y)<b.h+7);
      const covers=anchors.some(p=>Math.abs(p[0]-x)<11&&Math.abs(p[1]-y)<8);
      const crosses=segments.some(([[x0,y0],[x1,y1]])=>{
        const dx=x1-x0,dy=y1-y0;
        const u=clamp(((x-x0)*dx+(y-y0)*dy)/(dx*dx+dy*dy||1),0,1);
        return Math.abs(x-x0-u*dx)<9 && Math.abs(y-y0-u*dy)<7;
      });
      const cost=gap+Math.abs(shift)*4+1000*collides+400*covers+16*crosses;
      if(!best||cost<best.cost)best={x,y,w:9,h:7,gap,cost};
    }
    if(!best)continue;
    boxes.push(best);
    if(best.gap>18)path(ctx,[a,[best.x,best.y]],{stroke:"#658780",width:.8});
    text(ctx,[best.x,best.y],name(i),{font:"italic 600 14px Georgia,serif",color:"#14584e",align:"center",halo:true});
  }
  return boxes;
}
function cameraVector(yaw,pitch){
  return [Math.cos(yaw)*Math.cos(pitch),Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch)];
}
function homeView(n){
  const preferred=[radians(-26),radians(25)];
  if(Math.abs(vec.dot(cameraVector(...preferred),n))>.34)return preferred;
  const candidates=[-58,26,58,-124,128].map(yaw=>[radians(yaw),radians(31)]);
  const quality=q=>Math.abs(.57-Math.abs(vec.dot(cameraVector(...q),n)));
  return candidates.sort((a,b)=>quality(a)-quality(b))[0];
}
function projection(model,box,yaw,pitch){
  const eye=cameraVector(yaw,pitch),u=[-Math.sin(yaw),Math.cos(yaw),0],v=vec.cross(eye,u);
  const projected=p=>{const delta=vec.sub(p,model.center);return [vec.dot(delta,u),-vec.dot(delta,v)];};
  const corners=Object.values(model.box.points).map(projected);
  const span=axis=>Math.max(...corners.map(p=>p[axis]))-Math.min(...corners.map(p=>p[axis]));
  const k=Math.min((box.r-box.l-16)/(span(0)||1),(box.b-box.t-14)/(span(1)||1))*.88;
  const cx=(box.l+box.r)/2,cy=(box.t+box.b)/2;
  return {eye,screen:p=>{const [x,y]=projected(p);return [cx+x*k,cy+y*k];}};
}
function spatial(ctx,m,frame,camera,stage,gesture,hover){
  const {screen,eye}=camera,world=m.box.points;
  const faces=m.box.faces.map(face=>{
    const p=face.map(n=>world[n]),c=vec.mul(p.reduce((a,b)=>vec.add(a,b),[0,0,0]),1/p.length);
    let normal=vec.cross(vec.sub(p[1],p[0]),vec.sub(p[2],p[0]));
    if(vec.dot(vec.sub(c,m.center),normal)<0)normal=vec.mul(normal,-1);
    normal=vec.unit(normal);return {face,p,sight:vec.dot(normal,eye),normal};
  });
  const ui=sectionUI.view({size:m.size,box:m.box,section:m.points,n:m.n,offset:m.offset,
    screen,eye,frame,gesture,upper:true});
  const {xy}=ui;
  for(const f of faces.filter(f=>f.sight>1e-9)){
    const surface=ctx.createLinearGradient(frame.l,frame.t,frame.r,frame.b);
    const colors=f.normal[2]>.5?["#f4fbfc","#dceaf0"]:f.normal[0]>.5?["#e6f3f4","#c5dcdf"]:["#f5fafa","#dbe9ed"];
    surface.addColorStop(0,colors[0]);surface.addColorStop(1,colors[1]);
    path(ctx,f.p.map(screen),{close:true,fill:surface});
  }
  const edges=m.box.edges.map(([a,b])=>({p:[screen(world[a]),screen(world[b])],
    visible:faces.some(f=>f.sight>1e-9&&f.face.includes(a)&&f.face.includes(b))}));
  for(const e of edges.filter(e=>!e.visible))path(ctx,e.p,{stroke:"#94aeb3",width:1.15,dash:[4,4]});
  for(const e of edges.filter(e=>e.visible))path(ctx,e.p,{stroke:"#405e68",width:1.65});
  if(stage===2&&xy.length>=4)for(let i=2;i<xy.length-1;i++)path(ctx,[xy[0],xy[i]],{stroke:"#20695c",dash:[3,3],width:1});
  const obstacles=sectionUI.draw(ctx,ui,{section:teal,fill:"#40b29b",paper,ink,muted,blue,active:true,gesture,hover});
  placeLabels(ctx,xy,frame,obstacles,edges.map(e=>e.p));
  const {rail,railX,bounds}=ui;
  for(const t of [0,.5,1]){
    const x=railX(bounds.at(t));
    if(rail.span>215||t!==.5)text(ctx,[x,rail.y+13],t*100+"%",{align:"center",font:"10px system-ui",color:muted});
  }
  return ui;
}
function front(ctx,m,frame,stage,unit,zoom){
  const {l,r,t,b}=frame;const w=r-l,h=b-t;
  const enlarged=zoom&&m.points.length>1;
  const coordinates=p=>{const d=vec.sub(p,enlarged?m.centroid:m.center);return [vec.dot(d,m.u),vec.dot(d,m.v)];};
  const flat=enlarged?m.points.map(coordinates):m.flat;
  const fit=enlarged?flat:Object.values(m.box.points).map(coordinates);
  const wh=[0,1].map(i=>2*Math.max(...fit.map(p=>Math.abs(p[i]))));
  const k=Math.min(Math.max(1,w-(enlarged?90:31))/wh[0],Math.max(1,h-(enlarged?61:28))/wh[1])*.9;
  const cx=(l+r)/2,cy=(b+t)/2,xy=flat.map(([u,v])=>[cx+u*k,cy-v*k]);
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
  const labels=placeLabels(ctx,xy,frame);
  if(enlarged)for(let i=0;i<(xy.length===2?1:xy.length);i++){
    const j=(i+1)%xy.length,a=xy[i],d=vec.sub(xy[j],a),span=vec.norm(d);
    const value=fmt(vec.norm(vec.sub(m.points[i],m.points[j])))+(unit?" "+unit:"");
    const font="550 12px system-ui";ctx.font=font;
    const hw=ctx.measureText(value).width/2+4;
    if(span<Math.max(34,hw*1.4))continue;
    const outward=[-d[1]/span,d[0]/span];
    const clear=Math.abs(outward[0])*hw+Math.abs(outward[1])*9+7;
    for(const gap of [clear,clear+13,-clear]){
      const [x,y]=vec.add(vec.add(a,vec.mul(d,.5)),vec.mul(outward,gap));
      if(x-hw<l||x+hw>r||y-9<t||y+9>b||labels.some(q=>Math.abs(q.x-x)<q.w+hw&&Math.abs(q.y-y)<q.h+10))continue;
      text(ctx,[x,y],value,{align:"center",font,color:ink,halo:true});
      labels.push({x,y,w:hw,h:9});break;
    }
  }
  ctx.restore();
  const bar=Math.min(w-18,step*k),bx=l+6,by=b+10;
  path(ctx,[[bx,by-3],[bx,by],[bx+bar,by],[bx+bar,by-3]],{stroke:muted,width:1});
  text(ctx,[bx+bar+5,by],fmt(bar/k)+(unit?" "+unit:""),{font:"11px system-ui",color:muted});
}

export function slice(lab){
  const input=lab.scene.input,s=lab.state,unit=input.unit??"";
  const deg=String.fromCharCode(176);
  const home=homeView(sliceModel(s).n);
  let [yaw,pitch]=home;
  let frontOnly=false,gesture=null,hover=null,layout=null,model;
  const diagram=lab.canvasView(lab.stage,(ctx,w,h,state)=>{
    ctx.fillStyle=paper;ctx.fillRect(0,0,w,h);ctx.lineCap="round";ctx.lineJoin="round";
    const split=Math.round(w*(w<410?.53:.55)),pad=w<410?6:11;
    const look=ctx.canvas?.ownerDocument?.documentElement?.dataset.look;
    if(look==="mist" && !frontOnly){
      const wash=ctx.createLinearGradient(0,0,split,h);
      wash.addColorStop(0,"#e0f4f2");wash.addColorStop(.6,"#f8fbfd");wash.addColorStop(1,"#e3ebfa");
      ctx.fillStyle=wash;ctx.fillRect(0,0,split,h);
    }
    const left={l:pad,r:split-5,t:30,b:h-42},right={l:frontOnly?pad:split+pad,r:w-pad,t:30,b:h-30};
    const cam=projection(model,left,yaw,pitch);
    if(!frontOnly){
      text(ctx,[pad+4,15],"空间图",{font:"600 12px system-ui",color:ink});
      text(ctx,[left.r-5,15],split>305?"拖绿色交点沿棱移动   ·   拖蓝点转法向":"拖蓝点转法向",
        {font:"550 11px system-ui",align:"right",color:blue});
      path(ctx,[[split,8],[split,h-10]],{stroke:"#dae5e1",width:1});
      ctx.save();ctx.beginPath();ctx.rect(0,left.t-3,split-2,h-left.t+3);ctx.clip();
      layout=spatial(ctx,model,left,cam,state.stage,gesture?.pick,hover);ctx.restore();
      layout.split=split;
    }else layout={frontOnly:true};
    text(ctx,[right.l+2,15],"截面正视图",{font:"600 12px system-ui",color:ink});
    if(right.r-right.l>186)
      text(ctx,[right.r-1,15],model.name,{align:"right",color:teal,font:"550 12px system-ui"});
    front(ctx,model,right,state.stage,unit,frontOnly);
  });
  const canvas=lab.stage.querySelector("canvas");canvas.classList.add("direct");canvas.tabIndex=0;
  canvas.ownerDocument?.defaultView?.addEventListener("huiyu:repaint",()=>diagram(s));
  const instructions="拖切面平移，拖绿色交点沿棱移动，拖蓝点转法向，拖空白转视角。左右键平移，上下键改倾角，按 Shift 加快。";
  canvas.setAttribute("aria-label",instructions);
  canvas.setAttribute("aria-keyshortcuts","ArrowLeft ArrowRight ArrowUp ArrowDown Home");
  const details=document.createElement("details"),summary=document.createElement("summary"),sizes=document.createElement("div");
  details.style.gridColumn="1 / -1";summary.style.cssText="cursor:pointer;padding:3px 6px;color:#47635f";
  sizes.className="source-controls";sizes.style.cssText="display:grid;grid-template-columns:repeat(auto-fit,minmax(105px,1fr));gap:5px;margin-top:5px";
  const equation=document.createElement("p");
  equation.style.cssText="margin:6px;color:#47635f;font-variant-numeric:tabular-nums";
  details.append(summary,sizes,equation);
  function continuous(key,caption,lo,hi,increment,suffix,owner){
    lab.control(key,caption,lo,hi,increment,suffix,null,"range",owner,key==="tilt"?"截面倾角":caption);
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
    gesture=null;hover=null;cursor(null);
    canvas.setAttribute("aria-label",frontOnly?"等比放大的截面与边长。左右键平移，上下键改倾角，按 Shift 加快。":instructions);
    toggle.setAttribute("aria-pressed",String(frontOnly));lab.set({},false);
  });
  function setStage(stage){
    stop();lab.set({stage});
  }
  const fan=lab.button("展开面积分割",()=>setStage(s.stage===2?1:2));
  const near=lab.button("靠近一角",()=>{stop();lab.set({position:18});});
  const middle=lab.button("移至中心",()=>{stop();lab.set({position:50});});
  const local=e=>{const box=canvas.getBoundingClientRect();return [e.clientX-box.left,e.clientY-box.top];};
  function cursor(kind){
    canvas.dataset.gesture=kind||"rotate";
    canvas.style.cursor=kind==="rail"?"ew-resize":kind==="normal"?"crosshair":kind?"move":frontOnly?"default":"grab";
  }
  canvas.onpointerdown=e=>{
    if(e.button!==0||gesture||!layout||frontOnly)return;
    const [x,y]=local(e);if(x>layout.split)return;
    stop();
    const pick=layout.start(x,y);
    gesture={id:e.pointerId,x,y,pick,yaw,pitch};
    hover=null;cursor(pick?.kind);
    canvas.setPointerCapture(e.pointerId);e.preventDefault();
    if(pick?.kind==="rail")lab.set({position:pick.move(0,0).fraction*100});
    else diagram(s);
  };
  canvas.onpointermove=e=>{
    const [x,y]=local(e);
    if(!gesture){
      const next=frontOnly?null:layout?.hit(x,y);
      if(next?.kind!==hover?.kind||next?.mark?.index!==hover?.mark?.index){
        hover=next;cursor(next?.kind);diagram(s);
      }
      return;
    }
    if(gesture.id!==e.pointerId)return;
    const dx=x-gesture.x,dy=y-gesture.y;
    if(!gesture.pick){
      yaw=gesture.yaw-dx*.011;pitch=clamp(gesture.pitch+dy*.012,-1.48,1.48);diagram(s);
    }else{
      const moved=gesture.pick.move(dx,dy);
      if(!moved)return;
      const change={position:moved.fraction*100};
      if(gesture.pick.kind==="normal"){
        const [nx,ny,nz]=moved.n;
        if(nx||ny)change.azimuth=degrees(Math.atan2(ny,nx));
        change.tilt=degrees(Math.atan2(Math.hypot(nx,ny),nz));
      }
      lab.set(change);
    }
  };
  canvas.onpointerup=canvas.onlostpointercapture=canvas.onpointercancel=e=>{
    if(gesture?.id!==e.pointerId)return;
    gesture=null;hover=null;cursor(null);diagram(s);
  };
  canvas.onpointerleave=()=>{
    if(!gesture&&hover){hover=null;cursor(null);diagram(s);}
  };
  canvas.onkeydown=e=>{
    if(!["ArrowLeft","ArrowRight","ArrowUp","ArrowDown","Home"].includes(e.key))return;
    e.preventDefault();stop();
    if(e.key==="Home"){[yaw,pitch]=homeView(model.n);diagram(s);return;}
    const change=(e.key==="ArrowRight"||e.key==="ArrowUp"?1:-1)*(e.shiftKey?5:1);
    if(e.key==="ArrowLeft"||e.key==="ArrowRight")lab.set({position:clamp(s.position+change,-15,115)});
    else lab.set({tilt:clamp(s.tilt+change,0,90)});
  };
  return {stop,cues:{
    plane:()=>({stage:0,...(input.areaComparison?{position:input.areaComparison[0]}:input.topologyTour?{position:lab.scene.defaults.position}:{})}),
    polygon:()=>({stage:1,...(input.areaComparison?{position:input.areaComparison[1]}:input.topologyTour?{position:50}:{})}),
    area:()=>({stage:2,...(input.diagonalFamily?{position:50}: {})}),
  },chapter:state=>state.stage,
  reset(){
    stop();gesture=null;hover=null;frontOnly=false;cursor(null);[yaw,pitch]=home;
    canvas.setAttribute("aria-label",instructions);
    toggle.textContent="放大正视图";toggle.setAttribute("aria-pressed","false");lab.set(lab.scene.defaults);
  },
  render(state){
    const sd=Object.hasOwn(state,"side")?"棱长 "+fmt(state.side):[state.length,state.width,state.height].map(fmt).join(" × ");
    summary.textContent="盒体尺寸 · "+sd+(unit?" "+unit:"");
    // The host may mount the iframe before it has a drawable width.
    model=sliceModel(state);
    diagram(state);
    equation.textContent="以一个顶点为原点，x、y、z 分别沿长、宽、高。当前平面满足 "+planeEquation(model)+"。";
    fan.setAttribute("aria-pressed",String(state.stage===2));fan.textContent=state.stage===2?"收起面积分割":"展开面积分割";
    near.disabled=Math.abs(state.position-18)<1e-9;middle.disabled=Math.abs(state.position-50)<1e-9;
    const {area,vertices}=model.readings;
    if(vertices===0)lab.status.textContent="截平面在盒子外，交集为空。沿位置轨向盒子内移动。";
    else if(vertices<=2)lab.status.textContent="截平面仅接触"+model.name+"，截面积为 0。再向内移动，观察什么时候出现多边形。";
    else if(frontOnly)lab.status.textContent="沿法向正视"+model.name+"，按当前截面等比放大。边长与标尺同步更新，拖动下方滑杆可改变截面。";
    else if(state.stage===2)lab.status.textContent=model.name+"可分成 "+(vertices-2)+" 个三角形，面积之和为 "+fmt(area)+(unit?" "+unit+"²":" 平方单位")+"。两图中相同的编号对应同一顶点。";
    else if(model.coplanarEdges)lab.status.textContent="截平面包含 "+model.coplanarEdges+" 条完整的棱。共面棱保留两端，截面是有 "+vertices+" 个顶点的"+model.name+"。";
    else if(model.incidentVertices)lab.status.textContent="平面穿过 "+model.incidentVertices+" 个盒体顶点。相邻棱共用的顶点只计一次，截面是"+model.name+"。";
    else lab.status.textContent="截平面在 "+vertices+" 条棱上各交于一点，截面是"+model.name+"。拖切面平移，拖空白转动盒子。";
    if(input.diagonalFamily){
      const n=diagonalSlice(state.side,state.side,state.side);
      lab.status.textContent=(Math.abs(n.tilt-state.tilt)+Math.abs(n.azimuth-state.azimuth)<1e-6
        ? "x + y + z = "+fmt(3*state.side*state.position/100)+" · "
        : "法向已改变，当前不属于原平面族。")+lab.status.textContent;
    }
    return model.readings;
  }};
}
