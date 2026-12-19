import { certifyCascade } from "./workshop-cascade.mjs";
import { frameAt } from "../labs/workshop.mjs";
import { gapOf, overlapOf, silhouette } from "../labs/scene-audit.mjs";

const rad=Math.PI/180;
const precision=.002; // drawing units, including the authored 0.001 grid
const shift=([a,b],[x,y])=>[a-y,b-x];
const near=([a,b])=>a*b<=0?0:Math.min(Math.abs(a),Math.abs(b));
const far=([a,b])=>Math.max(Math.abs(a),Math.abs(b));
function dot(x,y,[u,v]) {
  const a=x[0]*u,b=x[1]*u,c=y[0]*v,d=y[1]*v;
  return [Math.min(a,b)+Math.min(c,d),Math.max(a,b)+Math.max(c,d)];
}
function radial(shape,p) {
  return shape==="wheel"||(["ball","seed"].includes(shape)&&p[2][0]===p[2][1]&&
    p[3][0]===p[3][1]&&p[2][0]===p[3][0]);
}
function extent(shape,p,axis) {
  if(radial(shape,p))return Math.min(p[2][1],p[3][1])/2;
  const x=p[2][1]*far(dot(p[6],p[7],axis))/2;
  const y=p[3][1]*far(dot(p[6],p[7],[axis[1],-axis[0]]))/2;
  return shape==="ball"||shape==="seed"?Math.hypot(x,y):x+y;
}
function axes(a,b) {
  const axes=[];
  function unit(dx,dy) {
    const d=Math.hypot(dx,dy);
    if(d>1e-10)axes.push([dx/d,dy/d]);
  }
  unit(a[0]-b[0],a[1]-b[1]);
  for(const [p,q] of [[a,b],[b,a]]) {
    const c=Math.cos(p[4]*rad),s=Math.sin(p[4]*rad);
    axes.push([c,s],[-s,c]);
    // Circle against a corner has a radial separating axis.
    for(const u of [-p[2]/2,p[2]/2])for(const v of [-p[3]/2,p[3]/2])
      unit(p[0]-q[0]+u*c-v*s,p[1]-q[1]+u*s+v*c);
  }
  return axes;
}
function linearCentres(program,a,b) {
  const linear=new Set(),channels=[];
  const fixedAngle=i=>channels[i].has("angle")&&a[i][4]===b[i][4];
  const linearOffset=i=>fixedAngle(i)&&channels[i].has("width")&&channels[i].has("height");
  for(const {part,joint:j,inputs} of program) {
    const fields=channels[part]=new Set(["x","y","width","height","angle","amount","travel"]);
    for(const {from,input,output} of inputs)if(!channels[from].has(input))fields.delete(output);
    if(j){
      if(j.rod!==undefined||j.kind==="bar"){
        fields.delete("x");fields.delete("y");fields.delete("travel");
        if(j.kind!=="slide")fields.delete("angle");
      }else if(j.kind==="slide"?!fields.has("travel"):!(
        linear.has(j.base)&&linearOffset(j.base)&&linearOffset(part)
      )){
        fields.delete("x");fields.delete("y");
      }
    }
    if(fields.has("x")&&fields.has("y"))linear.add(part);
  }
  return linear;
}
const fixed=(shape,p)=>p[2][0]===p[2][1]&&p[3][0]===p[3][1]&&(p[4][0]===p[4][1]||radial(shape,p));
function movement(shape,p,mid) {
  const dev=k=>Math.max(Math.abs(p[k][0]-mid[k]),Math.abs(p[k][1]-mid[k]));
  const size=Math.hypot(p[2][1],p[3][1])/2;
  return Math.hypot(dev(0),dev(1))+Math.hypot(dev(2),dev(3))/2+
    (radial(shape,p)?0:size*Math.min(2,dev(4)*rad));
}

// A sample can disprove a claim. It can never prove separation. At each
// subdivision we need one fixed axis whose interval projections stay apart
// for the *entire* subinterval. No sampled chord is treated as a trajectory.
export function certifyClearance(actors,frames,pairs) {
  if(!pairs.length)return;
  const last=frames.length-1;
  const keyframes=frames.map((_,i)=>frameAt(frames,100*i/last).poses);
  const linear=[];
  let pending;
  function guard({poses,sample,program,lo,hi,segment,fraction}){
    const a=keyframes[segment],b=keyframes[segment+1];
    const straight=linear[segment]??=linearCentres(program,a,b);
    for(const {from:i,to:j,kind} of pairs){
      const p=poses[i],q=poses[j],s=actors[i].shape,t=actors[j].shape;
      const x=sample[i],y=sample[j];
      const step=segment+2,progress=100*(segment+fraction)/last;
      pending={ids:[i,j],step,progress};
      const projected=axis=>{
        if(!straight.has(i)||!straight.has(j))return dot(shift(p[0],q[0]),shift(p[1],q[1]),axis);
        // The difference of two linear motions is itself linear. Preserve
        // this correlation for translating objects just grazing a face.
        const at=frame=>(frame[i][0]-frame[j][0])*axis[0]+(frame[i][1]-frame[j][1])*axis[1];
        const first=at(a),delta=at(b)-first;
        const left=first+delta*lo,right=first+delta*hi;
        return [Math.min(left,right),Math.max(left,right)];
      };
      const clear=axes(x,y).some(axis=>near(projected(axis))>=extent(s,p,axis)+extent(t,q,axis)-1e-8);
      if(clear&&kind==="separate")continue;
      const one=silhouette(actors[i],x),two=silhouette(actors[j],y);
      const overlap=overlapOf(one,two);
      if(overlap>1e-5)throw Object.assign(new RangeError("实体穿透"), pending,{code:"penetration",score:overlap});
      if(!clear)return "实体穿透";
      const gap=gapOf(one,two);
      if(gap>precision)throw Object.assign(new RangeError("接触间隙"), pending,{code:"missing-contact",score:gap});
      // For two translating convex solids the separation distance is
      // convex in time. Both endpoint contacts were already checked in
      // the main pose audit, so the maximum gap is bounded there too.
      if(straight.has(i)&&straight.has(j)&&fixed(s,p)&&fixed(t,q))continue;
      if(gap+movement(s,p,x)+movement(t,q,y)>precision)return "接触间隙";
    }
  }
  try{
    // Reach, guide limits and quantities have already been proved. Reuse
    // their interval propagation without trusting saved audit flags.
    certifyCascade(frames,frames[0].joints??[],new Set(),[],guard);
  }catch(error){
    if(error?.code==="penetration"||error?.code==="missing-contact")return error;
    return {code:"uncertain-clearance",...pending};
  }
}
