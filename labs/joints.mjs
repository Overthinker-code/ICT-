// Anchors use half-extents in the object's unrotated local frame. Screen y
// increases downwards, so positive angles rotate clockwise.
const rad=Math.PI/180;
const eps=1e-9;
export function anchor([x,y,w,h,angle],u,v){
  const a=angle*rad,c=Math.cos(a),s=Math.sin(a);
  return [x+(w*u*c-h*v*s)/2,y+(w*u*s+h*v*c)/2];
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

export function constrain(poses,joints){
  for(const j of joints){
    const pose=poses[j.part];
    const base=poses[j.base];
    if(j.kind==="rocker"){
      rocker(poses,j);
      continue;
    }
    if(j.kind==="slide"){
      const q=coordinate(poses,j);
      [pose[0],pose[1]]=anchor(base,2*q/base[2],0);
      continue;
    }
    const [x,y]=anchor(base,...j.on);
    if(j.kind==="bar"){
      const [u,v]=j.targetAt?anchor(poses[j.target],...j.targetAt):poses[j.target];
      pose[0]=(u+x)/2;pose[1]=(v+y)/2;
      if(j.targetAt)continue; // rocker() already resolved the absolute angle.
      // Keep atan2's branch cut on the side opposite the selected assembly.
      const rail=poses[j.rail];
      const [along,across]=railCoordinates([x,y,0,0,rail[4]],[u,v]);
      pose[4]=rail[4]+(j.sign<0?180:0)+Math.atan2(across*j.sign,Math.abs(along))/rad;
      continue;
    }
    const [cx,cy]=anchor(pose,...j.at);
    pose[0]+=x-cx;
    pose[1]+=y-cy;
  }
  return poses;
}

export function interpolate(a,b,t,joints){
  const poses=a.map((p,i)=>p.map((v,j)=>v+(b[i][j]-v)*t));
  return joints?constrain(poses,joints):poses;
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
