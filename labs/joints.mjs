// Anchors are fractions of the unrotated half-extents, relative to centre.
// Resolve positions after angle interpolation so attached points coincide
// throughout a turn, including between authored frames and during scrubbing.
export function anchor([x,y,w,h,angle],u,v){
  const a=angle*Math.PI/180,c=Math.cos(a),s=Math.sin(a);
  return [x+(w*u*c-h*v*s)/2,y+(w*u*s+h*v*c)/2];
}

export function constrain(poses,joints){
  for(const {base,part,on,at} of joints){
    const [x,y]=anchor(poses[base],...on);
    const pose=poses[part];
    const [cx,cy]=anchor(pose,...at);
    pose[0]+=x-cx;
    pose[1]+=y-cy;
  }
  return poses;
}

export function interpolate(a,b,t,joints){
  const poses=a.map((p,i)=>p.map((v,j)=>v+(b[i][j]-v)*t));
  return joints?constrain(poses,joints):poses;
}
