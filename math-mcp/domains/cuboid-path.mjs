// Coordinates are expressed in the two unfolding widths, the hinge direction,
// and the normal to the first face. Only the second face rotates about the hinge.
export function cuboidPathDomain(h,inputs={},lessonTargets=[]) {
  h.assertKeys(inputs,["cube","endpoints","notation","unit"]);
  const cube=inputs.cube===true,unit=inputs.unit??"";
  if(inputs.cube!==undefined&&typeof inputs.cube!=="boolean"||!["","cm","m","mm","dm"].includes(unit))throw Error("请核对几何体类型与边长单位。");
  const notation=inputs.notation??"letters";
  if(!["letters","subscript","prime"].includes(notation))throw Error("请确认顶点命名方式。");
  const lower=["A","B","D","C"],upper=notation==="letters"?["E","F","H","G"]:lower.map(v=>v+(notation==="subscript"?"₁":"′"));
  const names=[...lower,...upper],ends=inputs.endpoints??[names[0],names[7]];
  if(!Array.isArray(ends)||ends.length!==2||!ends.every(n=>names.includes(n))||(names.indexOf(ends[0])^names.indexOf(ends[1]))!==7)throw Error("请选择长方体的一对体对角顶点。");
  const startIndex=names.indexOf(ends[0]);
  const groups=[[0,1,2],[0,2,1],[1,2,0]],axis=["长","宽","高"];
  const lengths=cube?{side:h.field("正方体棱长",0,1e12,.1,1)}:{
    length:h.field("长",0,1e12,.1),width:h.field("宽",0,1e12,.1),height:h.field("高",0,1e12,.1)};
  const fields={...lengths,unfold:h.field("沿公共棱展开",0,100,1,0),
    route:{...h.integer("展开方式",0,3,0),choices:["自动选择最短","长＋宽，沿高","长＋高，沿宽","宽＋高，沿长"]},
    order:{...h.integer("经过的两面",0,1,0),choices:["第一组邻面","镜像的一组邻面"]}};
  function solve(p){
    const dims=cube?[p.side,p.side,p.side]:[p.length,p.width,p.height];
    if(!dims.every(x=>Number.isFinite(x)&&x>0))throw Error("长方体的三条棱长都须为正数。");
    const candidates=groups.map(([i,j,k])=>({span:dims[i]+dims[j],edge:dims[k],length:Math.hypot(dims[i]+dims[j],dims[k]),product:dims[i]*dims[j],names:axis[i]+"＋"+axis[j]+"，沿"+axis[k]}));
    // For positive edges, ordering two products which share a factor reduces
    // exactly to ordering the other two edges, including equal-edge ties.
    const ordered=[...dims].sort((a,b)=>a-b);
    const shortest=groups.map(([i,j],k)=>Math.min(dims[i],dims[j])===ordered[0]&&Math.max(dims[i],dims[j])===ordered[1]?k:-1).filter(i=>i>=0);
    const selected=p.route===0?shortest[0]:p.route-1;
    let [i,j,k]=groups[selected];if(p.order===1)[i,j]=[j,i];
    const first=dims[i],second=dims[j],hinge=dims[k],total=first+second,hit=hinge*(first/total);
    const t=p.unfold/100,rad=t*Math.PI/2,sin=t===1?1:Math.sin(rad),cos=t===1?0:Math.cos(rad);
    const base=[[0,0,0],[first,0,0],[first,hinge,0],[0,hinge,0]],move=(v,z)=>[first+z*sin,v,z*cos];
    const face=[move(0,0),move(hinge,0),move(hinge,second),move(0,second)];
    const H=[first,hit,0],origin=base[0],end=face[2];
    const nameFor=(u,v,z)=>names[startIndex^(u?1<<i:0)^(v?1<<k:0)^(z?1<<j:0)];
    const creaseNames=[nameFor(1,0,0),nameFor(1,1,0)];
    const geometry={first,second,hinge,base,face,H,origin,end,creaseNames,ends,t,piece:[origin,H,end],dims};
    const routeLength=candidates[selected].length,min=candidates[shortest[0]].length;
    return {formula:"展开矩形　("+h.format(first)+" + "+h.format(second)+") × "+h.format(hinge)+(unit?"　"+unit:""),
      summary:"沿 "+creaseNames.join("")+" 展开。当前路径 "+h.format(routeLength)+(unit?" "+unit:"")+"，"+(shortest.includes(selected)?"属于最短走法。":"最短长度为 "+h.format(min)+(unit?" "+unit:"")+"。"),
      exact:{candidates,selected,shortest,minimum:min,distinctShortestPaths:shortest.length*2,hitFraction:first/total,start:ends[0],end:ends[1],crease:creaseNames},
      readings:[h.reading("routeLength","当前表面路径",routeLength,unit),h.reading("shortest","最短路径",min,unit),h.reading("fromCreaseStart",creaseNames[0]+" 到 P",hit,unit),h.reading("turn","已展开",p.unfold*.9,"°"),...(!cube?candidates.map((c,i)=>h.reading("candidate"+i,c.names,c.length,unit)):[])],
      diagram:{kind:"cuboid",geometry},legend:[["mint","起点所在面"],["blue","展开的邻面"],["amber","表面路径"]],
      details:["虚线是公共棱，P 是展开图对角线与公共棱的交点。只有两段展开宽度相同时，P 才是公共棱中点。",
        "从起点三面走到终点三面时，总会经过两组面的公共棱。固定经过的点 P，两段都可在各自面内走直线。将两面摊平，最短折线连成矩形对角线。"]};
  }
  function paint(canvas,d,yaw,pitch,zoom,dark){
    const g=d.geometry,w=canvas.clientWidth,hh=canvas.clientHeight,device=Math.min(2,devicePixelRatio||1);
    if(!w||!hh)return null;
    if(canvas.width!==Math.round(w*device)||canvas.height!==Math.round(hh*device)){canvas.width=Math.round(w*device);canvas.height=Math.round(hh*device);}
    const c=canvas.getContext("2d");c.setTransform(device,0,0,device,0,0);c.clearRect(0,0,w,hh);
    const ink=dark?"#f0f5f3":"#263e40",muted=dark?"#aec4bb":"#526e68",gold=dark?"#ffd086":"#a65313",paper=dark?"#152129":"#fff";
    const xRot=.52*(1-g.t)+yaw,tilt=Math.max(-Math.PI/2,Math.min(Math.PI/2,.57*(1-g.t)+Math.PI/2*g.t+pitch));
    const cy=Math.cos(xRot),sy=Math.sin(xRot),sp=Math.sin(tilt),cp=Math.cos(tilt);
    const unitScale=Math.max(g.first,g.second,g.hinge);
    const project=([x,v,z])=>[(x*cy-v*sy)/unitScale,((x*sy+v*cy)*sp-z*cp)/unitScale,((x*sy+v*cy)*cp+z*sp)/unitScale];
    const original=Array.from({length:8},(_,n)=>[(n&1)?g.first:0,(n&2)?g.hinge:0,(n&4)?g.second:0]);
    const visible=[...g.base,...g.face,...original].map(project),xs=visible.map(v=>v[0]),ys=visible.map(v=>v[1]);
    const dx=Math.max(...xs)-Math.min(...xs),dy=Math.max(...ys)-Math.min(...ys),mx=(Math.max(...xs)+Math.min(...xs))/2,my=(Math.max(...ys)+Math.min(...ys))/2;
    const scale=Math.min((w-78)/Math.max(dx,1e-10),(hh-56)/Math.max(dy,1e-10))*zoom;
    const screen=p=>{const [x,y]=project(p);return [(x-mx)*scale+w/2,(y-my)*scale+hh/2];};
    const path=(arr,stroke,fill,width=1.5,dash=[])=>{
      c.beginPath();arr.forEach(([x,y],i)=>i?c.lineTo(x,y):c.moveTo(x,y));
      if(fill){c.closePath();c.fillStyle=fill;c.fill();}
      c.strokeStyle=stroke;c.lineWidth=width;c.setLineDash(dash);c.stroke();c.setLineDash([]);
    };
    const label=(point,text,ox,oy,color=ink)=>{
      c.font="600 12px system-ui";const tw=c.measureText(text).width;
      const x=Math.max(tw/2+3,Math.min(w-tw/2-3,point[0]+ox)),y=Math.max(12,Math.min(hh-7,point[1]+oy));
      c.textAlign="center";c.strokeStyle=paper;c.lineWidth=4;c.strokeText(text,x,y);c.fillStyle=color;c.fillText(text,x,y);
    };
    c.lineJoin="round";c.lineCap="round";
    if(g.t<.8){c.save();c.globalAlpha=(.74-.8*g.t);for(let n=0;n<8;n++)for(const k of [1,2,4])if(!(n&k))path([screen(original[n]),screen(original[n|k])],muted,null,1.15,[3,4]);c.restore();}
    const faces=[{p:g.base,stroke:dark?"#9bdac6":"#3e866f",fill:dark?"#29554b":"#dcefe8"},{p:g.face,stroke:dark?"#9ac6ed":"#527f9f",fill:dark?"#2b4b61":"#dceaf5"}];
    faces.sort((a,b)=>a.p.reduce((n,v)=>n+project(v)[2],0)-b.p.reduce((n,v)=>n+project(v)[2],0));
    for(const face of faces)path(face.p.map(screen),face.stroke,face.fill,1.8);
    path([screen(g.base[1]),screen(g.base[2])],muted,null,1.6,[5,4]);
    const pathPoints=g.piece.map(screen);path(pathPoints,paper,null,5.8);path(pathPoints,gold,null,2.9);
    pathPoints.forEach(([x,y],i)=>{c.beginPath();c.arc(x,y,i===2?6:3.8,0,Math.PI*2);c.fillStyle=i===1?paper:gold;c.fill();c.strokeStyle=gold;c.lineWidth=1.8;c.stroke();});
    label(pathPoints[0],g.ends[0],-13,-8);label(pathPoints[1],"P",1,17,gold);label(pathPoints[2],g.ends[1],13,-7,gold);
    const hinge0=screen(g.base[1]),hinge1=screen(g.base[2]);
    if(Math.hypot(hinge0[0]-hinge1[0],hinge0[1]-hinge1[1])>42){label(hinge0,g.creaseNames[0],g.t>.95?9:4,g.t>.95?13:-8,muted);label(hinge1,g.creaseNames[1],0,15,muted);}
    if(g.t>.95){
      const a=screen(g.base[0]),b=screen(g.face[3]),v=screen(g.base[3]);
      label([(a[0]+b[0])/2,(a[1]+b[1])/2],"展开宽 "+h.format(g.first+g.second),0,-13,muted);
      label([(a[0]+v[0])/2,(a[1]+v[1])/2],h.format(g.hinge),-13,2,muted);
    }
    return {tip:pathPoints[2]};
  }
  return {title:cube?"正方体表面的最短路径":"长方体表面的最短路径",fields,solve,paint,lessonTargets};
}
