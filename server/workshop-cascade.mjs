import { channelIndex, interpolate, motionProgram, railCoordinates } from "../labs/joints.mjs";

// Intervals are in world coordinates, angles in degrees. The analytic
// single-loop certificate remains the tighter test for an isolated crank.
// This extension encloses the image of an entire time interval through a
// *chain* of closures, then bisects only when an enclosure meets a limit.
const rad = Math.PI / 180, eps = 1e-10;
const range = (a,b=a) => a < b ? [a,b] : [b,a];
const add = ([a,b],[c,d]) => [a+c,b+d];
const sub = ([a,b],[c,d]) => [a-d,b-c];
const scale = ([a,b],s) => range(a*s,b*s);
const mul = ([a,b],[c,d]) => [Math.min(a*c,a*d,b*c,b*d),Math.max(a*c,a*d,b*c,b*d)];
const norm = ([a,b]) => Math.max(Math.abs(a),Math.abs(b));
const square = ([a,b]) => [a*b<=0?0:Math.min(a*a,b*b),Math.max(a*a,b*b)];
const sqrt = ([a,b]) => [Math.sqrt(Math.max(0,a)),Math.sqrt(Math.max(0,b))];
const clamp = ([a,b],low,high) => [Math.max(low,Math.min(a,high)),Math.max(low,Math.min(b,high))];
const inside = ([a,b],low,high) => a >= low-eps && b <= high+eps;
function cosine([a,b],shift=0) {
  a-=shift;
  b-=shift;
  if (b-a>=360) return [-1,1];
  const u=Math.cos(a*rad), v=Math.cos(b*rad);
  return [Math.ceil((a-180)/360)*360+180<=b?-1:Math.min(u,v),
    Math.ceil(a/360)*360<=b?1:Math.max(u,v)];
}

function turn(p) {
  p[6]=cosine(p[4]);
  p[7]=cosine(p[4],90);
}
function anchor(p,[u,v]) {
  const x=scale(p[2],u/2), y=scale(p[3],v/2);
  return [add(p[0],sub(mul(x,p[6]),mul(y,p[7]))),add(p[1],add(mul(x,p[7]),mul(y,p[6])))];
}
function local(rail,[x,y]) {
  const a=sub(x,rail[0]), b=sub(y,rail[1]);
  return [add(mul(a,rail[6]),mul(b,rail[7])),sub(mul(b,rail[6]),mul(a,rail[7]))];
}
function locate(p,rail,q) {
  p[0]=add(rail[0],mul(q,rail[6]));
  p[1]=add(rail[1],mul(q,rail[7]));
}
function pin(p,on,at) {
  const d=anchor([range(0),range(0),...p.slice(2)],at);
  p[0]=sub(on[0],d[0]);
  p[1]=sub(on[1],d[1]);
}

function assign(poses,term,unit) {
  const {from,to,input,output,fromRail,toRail,gain,start,end}=term;
  const source=poses[from], target=poses[to];
  const k=channelIndex[input], n=channelIndex[output];
  const value=input==="travel"?scale(local(poses[fromRail],source)[0],1/unit):
    scale(source[k],k<4?1/unit:1);
  const result=add(range(end),scale(sub(value,range(start)),gain));
  if(output==="travel") locate(target,poses[toRail],scale(result,unit));
  else target[n]=scale(result,n<4?unit:1);
}

// The actual angle is continuous on a fixed assembly branch. A bound on
// the unit-vector chord relative to the midpoint gives an unwrapped angle
// bound, including when atan2 would jump at ±180 degrees.
function orient(p,cos,sin,angle) {
  p[6]=clamp(cos,-1,1);
  p[7]=clamp(sin,-1,1);
  const chord=Math.hypot(norm(sub(p[6],range(Math.cos(angle*rad)))),
    norm(sub(p[7],range(Math.sin(angle*rad)))));
  const delta=chord<2 ? 2*Math.asin(chord/2)/rad : Infinity;
  p[4]=[angle-delta,angle+delta];
}

function rocker(poses,j,pose,angle,knownReachable) {
  const pivot=anchor(poses[j.base],j.on);
  const pinPos=anchor(poses[j.driver],j.driveAt);
  const dx=sub(pinPos[0],pivot[0]),dy=sub(pinPos[1],pivot[1]);
  const ux=-j.at[0]*pose[2][0],uy=-j.at[1]*pose[3][0];
  const radius=Math.hypot(ux,uy),length=poses[j.rod][2][0];
  // Reuse the exact distance certificate of a fixed-axis input near
  // tangency. Bounding its two coordinate projections separately loses
  // their correlation, even though the true pin never leaves the annulus.
  const raw=add(square(dx),square(dy)),d=sqrt(raw);
  if(d[0]<=1e-7||!knownReachable&&!inside(d,Math.abs(radius-length),radius+length))return false;
  const d2=clamp(raw,(radius-length)**2,(radius+length)**2);
  const inv=[1/d2[1],1/d2[0]];
  const factor=scale(add(range(1),scale(inv,(radius-length)*(radius+length))),.5);
  const area=mul(sub(range((radius+length)**2),d2),sub(d2,range((radius-length)**2)));
  const normal=scale(mul(sqrt(area),inv),j.sign/2);
  const x=sub(mul(dx,factor),mul(dy,normal));
  const y=add(mul(dy,factor),mul(dx,normal));
  orient(pose,scale(add(scale(x,ux),scale(y,uy)),1/radius**2),
    scale(sub(scale(y,ux),scale(x,uy)),1/radius**2),angle);
  pin(pose,pivot,j.at);
  return true;
}

// When a driver is already the output of a closure, or one of its pose
// coordinates has a scalar input, it need not trace a sum of circles.
export function compositeDriver(joint, parents, affected) {
  let id=joint.driver;
  for(let hop=0;hop<=parents.size;hop++){
    const parent=parents.get(id);
    if(affected.has(id)||parent?.kind==="bar"||parent?.rod!==undefined)return true;
    if(!parent||parent.kind==="slide")return false;
    id=parent.base;
  }
  throw new RangeError("驱动件存在循环依赖");
}

export function certifyCascade(frames,joints,complex,racks=[],guard) {
  const model={...frames[0],joints};
  const program=motionProgram(model), unit=model.unitScale??1;
  const tethers = new Map();
  for (const {wheel,rack,base,length} of racks) {
    const [contact]=railCoordinates(model.poses[base],model.poses[wheel]);
    const old=tethers.get(rack)??[-Infinity,Infinity];
    tethers.set(rack,[Math.max(old[0],contact-length/2),Math.min(old[1],contact+length/2)]);
  }
  let budget=guard?8192:32768;
  for(let i=0;i<frames.length-1;i++){
    const a=frames[i].poses, b=frames[i+1].poses;
    const prefix="第 "+(i+1)+" 到 "+(i+2)+" 步之间，";
    function fail(message,fraction) {
      const progress=(i+fraction)*100/(frames.length-1);
      throw Object.assign(new RangeError(prefix+message),{progress});
    }
    function bound(lo,hi,sample,fraction) {
      const poses=a.map((p,id)=>p.map((v,k)=>range(v+(b[id][k]-v)*lo,v+(b[id][k]-v)*hi)));
      for(const {part,joint:j,inputs} of program) {
        const p=poses[part], middle=sample[part];
        for(const term of inputs) {
          assign(poses,term,unit);
          const k=channelIndex[term.output];
          if(k===5||k===4||k===2||k===3) {
            const [min,max]=k===5 ? [0,100] : k===4 ? [-1440,1440] : [.35*unit,(k===2?100:60)*unit];
            const message=k===5?"联动量值超出 0 至 100":k===4?"联动转角超过允许范围":"联动尺寸超出允许范围";
            if(!inside(range(middle[k]),min,max))fail(message,fraction);
            if(!inside(p[k],min,max))return message;
          }
        }
        turn(p);
        if(!j)continue;
        const base=poses[j.base];
        if(j.kind==="slide") {
          let q;
          if(j.rod===undefined) {
            [q]=local(base,p);
          } else {
            const [along,across]=local(base,anchor(poses[j.driver],j.driveAt));
            const length=poses[j.rod][2][0];
            if(complex.has(j.part)&&norm(across)>length+eps)return "连杆够不到导轨";
            const s=sub(range(length**2),square(across));
            const offset=sqrt(s);
            if(norm(across)>=length-1e-12)offset[0]=0;
            q=add(along,scale(offset,j.sign));
          }
          const half=base[2][0]/2;
          if((j.rod===undefined||complex.has(j.part))&&!inside(q,-half,half))return "滑块超出导轨行程";
          // For an independently certified crank, the true coordinate is
          // already known to lie inside both end stops. Retain that bound.
          q=clamp(q,-half,half);
          if(tethers.has(j.part)) {
            const limits=tethers.get(j.part);
            if(!inside(range(railCoordinates(sample[j.base],middle)[0]),...limits))
              fail("齿条末端越过轮缘接触点",fraction);
            if(!inside(q,...limits))return "齿条末端越过轮缘接触点";
          }
          locate(p,base,q);
        } else if(j.kind==="rocker") {
          if(!rocker(poses,j,p,middle[4],!complex.has(j.part)))return "摇杆支点重合或两圆不相交";
        } else if(j.kind==="bar") {
          const start=anchor(base,j.on);
          const end=j.targetAt?anchor(poses[j.target],j.targetAt):poses[j.target];
          const length=p[2][0];
          p[0]=scale(add(start[0],end[0]),.5);
          p[1]=scale(add(start[1],end[1]),.5);
          orient(p,scale(sub(end[0],start[0]),1/length),scale(sub(end[1],start[1]),1/length),middle[4]);
        } else pin(p,anchor(base,j.on),j.at);
      }
      return guard?.({poses,sample,program,lo,hi,segment:i,fraction})??null;
    }
    function prove(lo,hi,depth) {
      const mid=(lo+hi)/2;
      if(--budget<0||depth>38)fail("无法证明复合机构全程可达，请核对长度、行程及装配分支",mid);
      let middle;
      try { middle=interpolate(a,b,mid,joints,model); }
      catch (error) {
        if(!(error instanceof RangeError))throw error;
        fail(error.message,mid);
      }
      const issue=bound(lo,hi,middle,mid);
      if(!issue)return;
      if(depth===38)fail("无法排除"+issue+"，请保留足够行程",mid);
      prove(lo,mid,depth+1);
      prove(mid,hi,depth+1);
    }
    prove(0,1,0);
  }
}
