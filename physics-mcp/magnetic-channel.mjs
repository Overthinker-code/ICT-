// Planar motion through the axial section of a long, open cylindrical tube.
// The particle starts on the axis and the uniform magnetic field is out of plane.
export function solveMagneticChannel({ radius, length, mass, charge, field, speed }) {
  const omega=charge*field/mass, tau=2*Math.PI;
  const events=[{t:0,label:"从入口沿轴线进入"}], segments=[];
  const scale=Math.max(radius,length), walls=[
    {axis:"x",off:0,sign:-1,label:"从入口返回"}, {axis:"x",off:length,sign:1,label:"从另一端射出"},
    {axis:"y",off:-radius,sign:-1,label:"碰下管壁"}, {axis:"y",off:radius,sign:1,label:"碰上管壁"},
  ];
  let elapsed=0, reflections=0, exited=false;
  let state={x:0,y:0,vx:speed,vy:0};
  function flight(s,t) {
    const u=omega*t, sin=Math.sin(u), cos=Math.cos(u);
    const along=u ? t*sin/u : t, across=u ? 2*t*Math.sin(u/2)**2/u : 0;
    return {x:s.x+s.vx*along+s.vy*across,y:s.y+s.vy*along-s.vx*across,
      vx:s.vx*cos+s.vy*sin,vy:s.vy*cos-s.vx*sin};
  }
  function crossing(s,wall) {
    const velocity=wall.axis==="x"?s.vx:s.vy;
    if (!omega || Math.abs(omega)*scale/speed < 1e-10) {
      const time=(wall.off-s[wall.axis])/velocity;
      return time>0 && velocity*wall.sign>0 ? time : Infinity;
    }
    const a=velocity, b=wall.axis==="x"?-s.vy:s.vx;
    const target=(omega*(wall.off-s[wall.axis])+b)/speed;
    if (Math.abs(target)>1+1e-12) return Infinity;
    const angle=Math.asin(Math.min(1,Math.max(-1,target))), shift=Math.atan2(b,a);
    const roots=[angle-shift,Math.PI-angle-shift].map(root => {
      const phase=((root*Math.sign(omega))%tau+tau)%tau;
      return (phase<1e-11?phase+tau:phase)/Math.abs(omega);
    });
    return Math.min(...roots.filter(time => {
      const point=flight(s,time);
      return point["v"+wall.axis]*wall.sign>speed*1e-10;
    }));
  }
  for (let hit=0;hit<81;hit++) {
    let duration=Infinity, boundary;
    for (const wall of walls) {
      const time=crossing(state,wall);
      if (time<duration) {duration=time;boundary=wall;}
    }
    if (!boundary) duration=Math.abs(omega)>0 ? tau/Math.abs(omega) : length/speed;
    if (!Number.isFinite(duration) || duration<=0 || elapsed+duration<=elapsed) throw Error("场强及尺度下无法区分下一次边界事件。");
    segments.push({t:elapsed,state,reflections});
    elapsed+=duration;
    if (!boundary) break;
    state={...flight(state,duration),[boundary.axis]:boundary.off};
    if (boundary.axis==="x") exited=true;
    else { state.vy=-state.vy;reflections++; }
    events.push({t:elapsed,label:boundary.label});
    if (exited || hit===80) {segments.push({t:elapsed,state,reflections});break;}
  }
  return {
    end:elapsed,events,position:["x","y"],channel:{radius,length},
    fieldRegions:[{from:-radius,to:radius,kind:"magnetic",zone:2}],vertical:true,
    observables:{reflections,exited,curvatureRadius:omega?speed/Math.abs(omega):null},
    at(t) {
      const segment=segments.findLast(s=>s.t<=t)??segments[0];
      const at=flight(segment.state,t-segment.t);
      return {...at,speed,fx:charge*field*at.vy,fy:-charge*field*at.vx,zone:2,collisions:segment.reflections};
    },
  };
}
