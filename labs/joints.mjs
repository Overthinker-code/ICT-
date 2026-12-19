// Anchors use half-extents in the object's unrotated local frame. Screen y
// increases downwards, so positive angles rotate clockwise.
const rad=Math.PI/180;
const eps=1e-9;
export function anchor([x,y,w,h,angle],u,v){
  const a=angle*rad,c=Math.cos(a),s=Math.sin(a);
  return [x+(w*u*c-h*v*s)/2,y+(w*u*s+h*v*c)/2];
}

// A point inside the rectangular pose is not necessarily on the part.
// In particular, a pin at (1,1) floats outside a circular crank.
export function anchorFits({shape},[, ,w,h],[u,v]){
  if(shape==="wheel"||shape==="fan")
    return Math.hypot(w*u,h*v)<=Math.min(w,h)+eps;
  if(["ball","seed","cell","air","heat","lens","lamp"].includes(shape))
    return Math.hypot(u,v)<=1+eps;
  return Math.abs(u)<=1&&Math.abs(v)<=1;
}

export function railCoordinates([x,y,,,angle],[px,py]){
  const c=Math.cos(angle*rad),s=Math.sin(angle*rad);
  return [(px-x)*c+(py-y)*s,(py-y)*c-(px-x)*s];
}

// Circle-circle closure. From the fixed rocker pivot O towards the moving
// crank pin A, take the signed normal on the declared side. The factored
// triangle area remains well-conditioned near a folded or extended toggle.
function rocker(poses,j){
  const arm=poses[j.part],bar=poses[j.rod],driver=poses[j.driver];
  const [ox,oy]=anchor(poses[j.base],...j.on);
  const [ax,ay]=anchor(driver,...j.driveAt);
  const ux=-j.at[0]*arm[2],uy=-j.at[1]*arm[3];
  const r=Math.hypot(ux,uy),length=bar[2],d=Math.hypot(ax-ox,ay-oy);
  if(d<=eps)throw new RangeError("驱动销与摇杆支点重合，交点不唯一");
  if(d>r+length+eps||d<Math.abs(r-length)-eps)throw new RangeError("两圆不相交，摇杆够不到连杆");
  const along=(d*d+(r-length)*(r+length))/(2*d);
  const gap=Math.min(Math.abs(d-r-length),Math.abs(d-Math.abs(r-length)));
  const area=(r+length+d)*(r+length-d)*(d+r-length)*(d-r+length);
  const height=gap<1e-12?0:Math.sqrt(Math.max(0,area))/(2*d);
  const base=Math.atan2(ay-oy,ax-ox)/rad;
  const reference=(j.reference??0)+(j.wind?driver[4]:0);
  const heading=base+360*Math.round((reference-base)/360);
  arm[4]=heading+j.sign*Math.atan2(height,along)/rad-Math.atan2(uy,ux)/rad;
  const [u,v]=anchor(arm,...j.at);
  arm[0]+=ox-u;arm[1]+=oy-v;
  bar[4]=heading+j.sign*Math.atan2(height,along-d)/rad;
}

// In the rail basis the slider's centre is (q,0). For a fixed length L
// and drive pin (a,b), (q-a)²+b² = L². The assembly branch is fixed once,
// independent of playback direction, previous draws or which pose was edited.
function coordinate(poses,j){
  const rail=poses[j.base];
  let q;
  if(j.rod===undefined){
    [q]=railCoordinates(rail,poses[j.part]);
  }else{
    const [a,b]=railCoordinates(rail,anchor(poses[j.driver],...j.driveAt));
    const length=poses[j.rod][2];
    if(Math.abs(b)>length+eps)throw new RangeError("连杆够不到导轨");
    // A tangent has one root. Avoid amplifying round-off into an apparent
    // displacement of order sqrt(machine epsilon) at an exact dead centre.
    const d=Math.abs(Math.abs(b)-length)<1e-12?length:Math.abs(b);
    q=a+j.sign*Math.sqrt(Math.max(0,(length-d)*(length+d)));
  }
  if(Math.abs(q)>rail[2]/2+eps)throw new RangeError("滑块超出导轨行程");
  return q;
}

// Positions are in the current viewport. Lengths exposed to an affine
// relation stay in the original drawing units, even after a camera fit.
export const channelIndex = {x:0,y:1,width:2,height:3,angle:4,amount:5};
export function channelValue(poses,id,field,rail,scale=1) {
  if(field==="travel")return railCoordinates(poses[rail],poses[id])[0]/scale;
  const k=channelIndex[field];
  return poses[id][k]/(k<4?scale:1);
}

// Reduce a physical transmission to its signed displacement law. The
// constant term is the first solved pose, so phase and preload are retained.
function transmission(edge,initial,byPart,scale) {
  const {from,to,kind}=edge, a=initial[from], b=initial[to];
  const fromRail=byPart.get(from)?.base, toRail=byPart.get(to)?.base;
  let input="angle",output="angle",gain=1;
  if(kind==="affine")({input,output,gain}=edge);
  else if(kind==="mesh"||kind==="belt"){
    gain=(kind==="mesh"||edge.crossed?-1:1)*a[2]/b[2];
  }else if(kind==="rack"){
    const forward=byPart.get(to)?.kind==="slide";
    const wheel=forward?a:b,rail=initial[forward?toRail:fromRail];
    const sign=Math.sign(railCoordinates(rail,wheel)[1]);
    const lengthPerDegree=sign*rad*wheel[2]/(2*scale);
    if(forward){output="travel";gain=lengthPerDegree;}
    else{input="travel";gain=1/lengthPerDegree;}
  }else if(kind!=="shaft")throw new RangeError("未声明的传动类型");
  const start=channelValue(initial,from,input,fromRail,scale);
  const end=channelValue(initial,to,output,toRail,scale);
  return {from,to,input,output,fromRail,toRail,gain,start,end};
}

// A target may have several scalar inputs, e.g. an angle AND a liquid
// level. A pin/slide then resolves the remaining positional coordinates.
// Reject a dependency cycle instead of depending on the authored order.
export function motionProgram({poses,joints=[],relations=[],unitScale=1}) {
  const byPart=new Map(joints.map(j=>[j.part,j]));
  const work=poses.map((_,part)=>{
    const joint=byPart.get(part);
    const needs=joint?[joint.base,joint.driver,joint.target].filter(Number.isInteger):[];
    return {part,joint,needs,inputs:[]};
  });
  for(const edge of relations) {
    const item=work[edge.to];
    item.needs.push(edge.from);
    item.inputs.push(transmission(edge,poses,byPart,unitScale));
  }
  const resolved=new Set(),order=[];
  for(let n=0;n<work.length;n++) {
    const before=resolved.size;
    for(const item of work) {
      if(resolved.has(item.part)||item.needs.some(id=>!resolved.has(id)))continue;
      order.push(item);
      resolved.add(item.part);
    }
    if(before===resolved.size)break;
  }
  if(resolved.size!==work.length)throw new RangeError("传动和铰接依赖成环，每个从动量只能有一个上游输入");
  return order;
}
function assign(poses,term,scale) {
  const {from,to,input,output,fromRail,toRail,gain,start,end}=term;
  const value=end+gain*(channelValue(poses,from,input,fromRail,scale)-start);
  if(!Number.isFinite(value))throw new RangeError("联动量无定义，请核对半径、量纲和比例");
  if(output==="travel") {
    const rail=poses[toRail];
    [poses[to][0],poses[to][1]]=anchor(rail,2*value*scale/rail[2],0);
  }else{
    const k=channelIndex[output];
    poses[to][k]=value*(k<4?scale:1);
  }
}

export function constrain(poses,joints=[],model) {
  if(model?.relations?.length) {
    for(const {inputs,joint} of motionProgram(model)) {
      for(const term of inputs)assign(poses,term,model.unitScale??1);
      if(joint)constrainOne(poses,joint);
    }
    return poses;
  }
  for(const j of joints)constrainOne(poses,j);
  return poses;
}
function constrainOne(poses,j){
    const pose=poses[j.part];
    const base=poses[j.base];
    if(j.kind==="rocker"){
      rocker(poses,j);
      return;
    }
    if(j.kind==="slide"){
      const q=coordinate(poses,j);
      [pose[0],pose[1]]=anchor(base,2*q/base[2],0);
      return;
    }
    const [x,y]=anchor(base,...j.on);
    if(j.kind==="bar"){
      const [u,v]=j.targetAt?anchor(poses[j.target],...j.targetAt):poses[j.target];
      pose[0]=(u+x)/2;pose[1]=(v+y)/2;
      if(j.targetAt)return; // rocker() already resolved the absolute angle.
      // Keep atan2's branch cut on the side opposite the selected assembly.
      const rail=poses[j.rail];
      const [along,across]=railCoordinates([x,y,0,0,rail[4]],[u,v]);
      pose[4]=rail[4]+(j.sign<0?180:0)+Math.atan2(across*j.sign,Math.abs(along))/rad;
      return;
    }
    const [cx,cy]=anchor(pose,...j.at);
    pose[0]+=x-cx;
    pose[1]+=y-cy;
}

export function interpolate(a,b,t,joints,model){
  const poses=a.map((p,i)=>p.map((v,j)=>v+(b[i][j]-v)*t));
  return joints||model?.relations?.length?constrain(poses,joints,model):poses;
}

// World-coordinate diagnostics for audits. Measure the actual endpoints;
// don't just run the solver a second time and compare with itself.
export function jointResiduals(poses,joints=[]){
  return joints.map(j=>{
    const {base,part,kind="pin"}=j;
    const p=poses[part];
    let error;
    if(kind==="slide"){
      const rail=poses[base];
      const [along,across]=railCoordinates(rail,p);
      error=Math.hypot(across,Math.max(0,Math.abs(along)-rail[2]/2));
      if(j.rod!==undefined){
        const [x,y]=anchor(poses[j.driver],...j.driveAt);
        const [a]=railCoordinates(rail,[x,y]);
        error=Math.max(error,Math.abs(Math.hypot(p[0]-x,p[1]-y)-poses[j.rod][2]),(a-along)*j.sign);
      }
    }else{
      const [x,y]=anchor(poses[base],...j.on);
      const [a,b]=anchor(p,...j.at);
      error=Math.hypot(a-x,b-y);
      if(kind==="bar"){
        const [u,v]=anchor(p,1,0);
        const [tx,ty]=j.targetAt?anchor(poses[j.target],...j.targetAt):poses[j.target];
        error=Math.max(error,Math.hypot(u-tx,v-ty));
      }else if(kind==="rocker"){
        const [u,v]=anchor(p,-j.at[0],-j.at[1]);
        const [cx,cy]=anchor(poses[j.driver],...j.driveAt);
        const d=Math.hypot(cx-x,cy-y);
        const side=((cx-x)*(v-y)-(cy-y)*(u-x))*j.sign;
        error=Math.max(error,Math.abs(Math.hypot(u-cx,v-cy)-poses[j.rod][2]),d>eps?-side/d:Infinity);
      }
    }
    return {kind,base,part,error};
  });
}
