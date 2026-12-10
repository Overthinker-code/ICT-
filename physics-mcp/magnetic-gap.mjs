// Normalize length by the left cyclotron radius and time by m/(q B_left).
export function solveMagneticGap({ offset, fieldRatio, gap = 0 }) {
  const c=1-offset, s=Math.sqrt(1-c*c);
  const leftArc=Math.acos(c);
  const rightArc=Math.PI+2*Math.atan2(c,s);
  const inferred=gap===0;
  const width=inferred && Math.abs(c)>1e-10 ? (1/fieldRatio-1)*s*s/c : gap;
  if (!(width>0) || !Number.isFinite(width))
    throw Error("这组入射方向和两侧场强不能推得正的闭合间距，请填写通道实际宽度。");
  const drift=width/s, rightTime=rightArc/fieldRatio;
  const t=[0,leftArc,leftArc+drift,leftArc+drift+rightTime,leftArc+2*drift+rightTime,2*leftArc+2*drift+rightTime];
  const finalY=2*s*(1-1/fieldRatio)+2*c*drift, closes=Math.abs(finalY)<1e-8;
  const start=[
    [-offset,0,0,1,2,1],
    [0,s,s,c,0,0],
    [width,s+c*drift,s,c,1,fieldRatio],
    [width,s+c*drift-2*s/fieldRatio,-s,c,0,0],
    [0,s+2*c*drift-2*s/fieldRatio,-s,c,2,1],
  ];
  function at(time) {
    const clamped=Math.max(0,Math.min(time,t[5]));
    let i=4;
    while(clamped<t[i]) i--;
    const [x,y,vx,vy,zone,omega]=start[i],dt=clamped-t[i];
    const angle=omega*dt, sin=Math.sin(angle), cos=Math.cos(angle);
    const u=omega?vx*cos+vy*sin:vx,v=omega?vy*cos-vx*sin:vy;
    return {
      x:x+(omega?(vx*sin+vy*(1-cos))/omega:vx*dt),y:y+(omega?(vy*sin-vx*(1-cos))/omega:vy*dt),
      vx:u,vy:v,speed:Math.hypot(u,v),fx:omega*v,fy:-omega*u,zone,
      radiusLeft:1,radiusRight:1/fieldRatio,passageGap:2*s/fieldRatio,cycleTime:closes?t[5]:null,
      channelWidth:width,returnOffset:finalY,
    };
  }
  const end=t[5];
  return {
    end,at,magneticGap:true,timeLabel:"m/(qB)",position:["x","y"],
    fieldRegions:[{from:-offset,to:0,kind:"magnetic",sign:1,label:"左磁区",zone:2},{from:width,to:width+2/fieldRatio,kind:"magnetic",sign:1,label:"右磁区",zone:1}],
    events:[{t:0,label:"从 O 发射"},...["首次穿过 MN","首次穿过 PQ","第二次穿过 PQ","第二次穿过 MN",closes?"回到 O":"返回同一竖线，未回到 O"].map((label,i)=>({t:t[i+1],label}))],
    observables:{radiusLeft:1,radiusRight:1/fieldRatio,passageGap:2*s/fieldRatio,channelWidth:width,
      cycleTime:closes?end:null,returnOffset:finalY,closes,leftAngle:leftArc,rightAngle:rightArc,
      leftArcTime:leftArc, driftTime:drift, rightArcTime:rightTime},
  };
}
