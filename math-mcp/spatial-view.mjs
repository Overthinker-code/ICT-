// Select once. Never move the camera in response to a point being dragged.
// Prefer views where a projected auxiliary line is clear of unrelated points.
export function spatialCamera(model) {
  const all=[], segments=[], pairs=new Set();
  function index(p) {
    const i=all.findIndex(q=>q.every((x,j)=>x===p[j]));
    if(i>=0)return i;
    all.push(p);return all.length-1;
  }
  function line(a,b) {
    const i=index(a),j=index(b),key=[i,j].sort().join(":");
    if(i!==j&&!pairs.has(key)){pairs.add(key);segments.push([i,j]);}
  }
  Object.values(model.points).forEach(index);
  const mark=Object.keys(model.drag).map(n=>index(model.points[n]));
  const polygons=model.values.filter(m=>m.kind==="area"||m.kind==="perimeter")
    .map(m=>m.points.map(name=>index(model.points[name])));
  for(const [a,b] of model.edges)line(model.points[a],model.points[b]);
  for(const names of model.faces)names.forEach((name,i)=>line(model.points[name],model.points[names[(i+1)%names.length]]));
  for(const {segment} of model.dash)line(...segment);
  const center=[0,1,2].map(i=>all.reduce((s,p)=>s+p[i],0)/all.length);
  const delta=all.map(p=>p.map((x,i)=>x-center[i]));
  const scale=Math.max(1e-12,...delta.map(p=>Math.hypot(...p)));
  let best;
  for(const yaw of [.60,.99,.39,-.54,-.94,2.10,2.58]) for(const pitch of [.48,.68,.34]){
    const c=Math.cos(yaw),s=Math.sin(yaw),cp=Math.cos(pitch),sp=Math.sin(pitch);
    const screen=delta.map(([x,y,z])=>[(c*x-s*y)/scale,(sp*(s*x+c*y)-cp*z)/scale,(cp*(s*x+c*y)+sp*z)/scale]);
    let score=.15*Math.abs(yaw-.60)+.45*Math.abs(pitch-.48);
    for(const face of polygons) {
      const [nx,ny,nz]=face.reduce((sum,i,j)=>{
        const [x,y,z]=screen[i],[u,v,w]=screen[face[(j+1)%face.length]];
        return [sum[0]+y*w-z*v,sum[1]+z*u-x*w,sum[2]+x*v-y*u];
      },[0,0,0]);
      const ratio=Math.abs(nz)/(Math.hypot(nx,ny,nz)||1);
      score+=2.5*Math.max(0,.58-ratio);
    }
    for(const i of mark)score+=.22*Math.max(0,-screen[i][2]);
    for(const [i,[x,y]] of screen.entries()){
      for(let j=0;j<i;j++)score+=8*Math.max(0,.18-Math.hypot(x-screen[j][0],y-screen[j][1]));
      for(const [a,b] of segments){
        if(i===a||i===b)continue;
        const [u,v]=screen[a],dx=screen[b][0]-u,dy=screen[b][1]-v;
        const t=((x-u)*dx+(y-v)*dy)/(dx*dx+dy*dy||1);
        if(t>0&&t<1)score+=6*Math.max(0,.09-Math.hypot(x-u-dx*t,y-v-dy*t));
      }
    }
    if(!best||score<best.score)best={yaw,pitch,score};
  }
  return best;
}

// Construct a sector in the actual measurement plane. Drawing an arc from
// two screen-space bearings would mark a different angle after rotation.
export function spatialAngleGuide(points, selection) {
  const {kind,points:names}=selection;
  const [a,b,c,d,e]=names.map(name=>points[name]);
  const sub=(u,v)=>u.map((x,i)=>x-v[i]),add=(u,v)=>u.map((x,i)=>x+v[i]),mul=(v,t)=>v.map(x=>x*t);
  const size=v=>Math.hypot(...v),unit=v=>mul(v,1/size(v)),dot=(v,w)=>v.reduce((s,x,i)=>s+x*w[i],0);
  const cross=([x,y,z],[p,q,r])=>[y*r-z*q,z*p-x*r,x*q-y*p];
  const reject=(v,n)=>sub(v,mul(n,dot(v,n)));
  let origin, first, second, radius, caption="", extension;
  if(kind==="angle"){
    origin=b;first=sub(a,b);second=sub(c,b);
    radius=Math.min(size(first),size(second))*.31;
  }else if(["dihedral","dihedralCos","dihedralSin"].includes(kind)){
    const axis=unit(sub(b,a));
    origin=mul(add(a,b),.5);
    first=reject(sub(c,a),axis);second=reject(sub(d,a),axis);
    radius=.38*Math.min(size(first),size(second),size(sub(a,b)));
    caption="过共棱 "+names[0]+names[1]+" 的中点作垂直截面，量两半平面内的射线夹角";
  }else if(kind==="linePlaneAngle"){
    const n=unit(cross(sub(d,c),sub(e,c)));
    const da=dot(sub(a,c),n),db=dot(sub(b,c),n);
    const swap=Math.abs(db)<Math.abs(da);
    const from=swap?b:a,to=swap?a:b;
    first=sub(to,from);second=reject(first,n);
    const perpendicular=size(second)<1e-10*size(first);
    if(perpendicular)second=sub(d,c);
    radius=.32*Math.min(size(first),size(second));
    const base=swap?db:da;
    origin=sub(from,mul(n,base));
    if(Math.abs(base)>1e-8*size(first)) {
      origin=from;
      caption="将面内方向平移至直线端点，比较直线与其正投影的方向";
    }else if(perpendicular)caption="直线垂直于平面，正投影为一点";
    else {
      extension=[from,add(from,second),to];
      caption="量直线 "+names.slice(0,2).join("")+" 与其在平面 "+names.slice(2).join("")+" 上的正投影之间的夹角";
    }
  }else if(kind==="lineLineAngle"){
    origin=a;first=sub(b,a);second=sub(d,c);
    if(dot(first,second)<0)second=mul(second,-1);
    radius=.31*Math.min(size(first),size(second));
    caption="平移至同一顶点，取两直线的锐夹角或直角";
  }else return null;
  const u=unit(first),v=unit(second),w=reject(v,u);
  const theta=Math.atan2(size(cross(u,v)),dot(u,v));
  const tangent=size(w)>1e-12?unit(w):null;
  const arc=tangent?Array.from({length:31},(_,i)=>{
    const t=theta*i/30;
    return add(origin,mul(add(mul(u,Math.cos(t)),mul(tangent,Math.sin(t))),radius));
  }):[];
  return {origin,angle:theta*180/Math.PI,arc,caption,extension};
}

// Orthographic screen coordinates are [CSS x, CSS y, signed depth].
// Clip an edge where it crosses a face outline or enters its plane. A
// single visibility test per edge misses both partial occlusion cases.
export function spatialVisibility(points, faces, edges) {
  const sub = (a,b) => a.map((v,i)=>v-b[i]);
  const cross = (a,b) => a[0]*b[1]-a[1]*b[0];
  const interpolate = (a,b,t) => a.map((v,i)=>v+(b[i]-v)*t);
  const depth = Object.values(points).map(p=>p[2]);
  const epsilon = Math.max(1e-14, (Math.max(...depth)-Math.min(...depth))*1e-8);
  function areaMap(names) {
    const polygon=names.map(name=>points[name]);
    const origin=polygon[0];
    let best=0, dx, dy;
    for(let i=1;i<polygon.length-1;i++) {
      const a=sub(polygon[i],origin),b=sub(polygon[i+1],origin);
      const determinant=cross(a,b);
      if(Math.abs(determinant)<=best)continue;
      best=Math.abs(determinant);
      dx=(a[2]*b[1]-b[2]*a[1])/determinant;
      dy=(b[2]*a[0]-a[2]*b[0])/determinant;
    }
    if(best<.015)return null;
    const sides=polygon.map((p,i)=>[p,polygon[(i+1)%polygon.length]]);
    const behind=([x,y,z])=>origin[2]+(x-origin[0])*dx+(y-origin[1])*dy-z;
    function inside([x,y]) {
      let result=false;
      for(const [[x0,y0],[x1,y1]] of sides){
        if((y0>y)!==(y1>y) && x<x0+(y-y0)*(x1-x0)/(y1-y0))result=!result;
      }
      return result;
    }
    return {sides, behind, inside};
  }
  const surfaces=faces.map(areaMap).filter(Boolean);
  const all=new Map();
  function edge(a,b,explicit) {
    const key=[a,b].sort().join("/");
    if(explicit||!all.has(key))all.set(key,{a,b,explicit});
  }
  for(const face of faces)face.forEach((name,i)=>edge(name,face[(i+1)%face.length],false));
  for(const [a,b] of edges)edge(a,b,true);
  const occluded=(p,candidates=surfaces)=>candidates.some(surface=>surface.behind(p)>epsilon&&surface.inside(p));
  const pieces=[];
  for(const {a,b,explicit} of all.values()){
    const start=points[a],end=points[b],v=sub(end,start);
    const cuts=[0,1], candidates=[];
    for(const face of surfaces){
      const s=face.behind(start),t=face.behind(end);
      if(Math.max(s,t)<=epsilon)continue;
      candidates.push(face);
      if(s*t<0)cuts.push(s/(s-t));
      for(const [p,q] of face.sides) {
        const side=sub(q,p),delta=sub(p,start),denominator=cross(v,side);
        if(Math.abs(denominator)<1e-10)continue;
        const u=cross(delta,side)/denominator, w=cross(delta,v)/denominator;
        if(u>0 && u<1 && w>=-1e-9 && w<=1+1e-9)cuts.push(u);
      }
    }
    cuts.sort((x,y)=>x-y);
    let last;
    for(let i=1;i<cuts.length;i++){
      if(cuts[i]-cuts[i-1]<1e-9)continue;
      const hidden=occluded(interpolate(start,end,(cuts[i]+cuts[i-1])/2),candidates);
      const stop=interpolate(start,end,cuts[i]);
      if(last && last.hidden===hidden)last.path[1]=stop;
      else {
        last={a,b,hidden,explicit,path:[interpolate(start,end,cuts[i-1]),stop]};
        pieces.push(last);
      }
    }
  }
  return {pieces,occluded};
}

// Trace the constrained point in the camera used at pointer-down. Use the
// nearest valid branch and refine on the actual curve, not its first tangent.
export function spatialTrack(low, high, initial, projectAt) {
  const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
  function sample(t) {
    try {
      const p=projectAt(t);
      return p && Number.isFinite(p[0]) && Number.isFinite(p[1]) ? {t,p} : null;
    } catch { return null; } // A singular posture divides the admissible path.
  }
  const count=32, range=high-low;
  const samples=Array.from(new Set([initial,...Array.from({length:count+1},(_,i)=>
    i===count?high:low+range*i/count)])).sort((a,b)=>a-b).map(sample);
  const i=samples.findIndex(s=>s?.t===initial), origin=samples[i];
  if(!origin)return null;
  let start=i,end=i;
  while(start>0&&samples[start-1])start--;
  while(end<samples.length-1&&samples[end+1])end++;
  const trace=samples.slice(start,end+1);
  if(!trace.some(s=>distance(s.p,origin.p)>.2))return null;
  let previous=origin;
  function ratio(a,b,target) {
    const dx=b.p[0]-a.p[0],dy=b.p[1]-a.p[1];
    return Math.max(0,Math.min(1,((target[0]-a.p[0])*dx+(target[1]-a.p[1])*dy)/(dx*dx+dy*dy||1)));
  }
  function seek(dx,dy) {
    const target=[origin.p[0]+dx,origin.p[1]+dy];
    let best=previous, error=distance(target,previous.p), winner, score=Infinity;
    for(let j=1;j<trace.length;j++){
      const a=trace[j-1],b=trace[j],q=ratio(a,b,target);
      const guess=a.p.map((x,k)=>x+(b.p[k]-x)*q);
      const cost=distance(guess,target)+Math.abs(a.t+(b.t-a.t)*q-previous.t)/range*.8;
      if(cost<score){score=cost;winner=j;}
    }
    let left=trace[winner-1],right=trace[winner];
    function consider(current) {
      const d=distance(current.p,target);
      if(d<error){error=d;best=current;}
    }
    consider(left);consider(right);
    for(let k=0;k<7 && error>.0001;k++){
      const q=ratio(left,right,target);
      if(q===0||q===1)break;
      const next=sample(left.t+(right.t-left.t)*q);
      if(!next)break;
      consider(next);
      if(ratio(left,next,target)<1)right=next;
      else left=next;
    }
    previous=best;
    return best.t;
  }
  return {seek, path:trace.map(q=>q.p)};
}
