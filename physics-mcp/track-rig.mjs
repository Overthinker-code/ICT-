import { z } from "zod";

const key = z.string().regex(/^[A-Za-z][A-Za-z0-9_]{0,19}$/)
  .refine(name => !["constructor","prototype"].includes(name));
const scalar = z.union([z.number(),key]).describe("数值，或 parameters 中已定义的参数名");
const label = z.string().trim().min(1).max(60);
const body = z.strictObject({
  id:key,label:label.optional(),mass:scalar,position:scalar,velocity:scalar,radius:scalar.optional(),
  frictionRatio:scalar.optional().describe("相对沿斜面重力分力的摩擦力比例 μ/tanθ，0 光滑，1 表示摩擦力大小等于沿斜面的重力分力。需声明 incline。"),
});
const spring = z.strictObject({
  a:key,b:key.optional(),anchor:scalar.optional(),k:scalar,restLength:scalar,
  mode:z.enum(["attached","compression"]).optional(),
}).refine(spec => (spec.b === undefined) !== (spec.anchor === undefined), "弹簧须指定另一个物体 b 或固定端 anchor");
export const trackRig = z.strictObject({
  title:label,
  duration:scalar,
  scale:z.literal("slope").optional(),
  controls:z.record(key,z.strictObject({ label:label,min:z.number(),max:z.number(),unit:label.optional() })).optional(),
  bodies:z.array(body).min(1).max(6),
  entry:z.strictObject({body:key,radius:scalar,gravity:scalar.optional()}).optional()
    .describe("由两个等半径四分之一圆弧从上方切入下方水平轨道。body 的 velocity 为上端初速，position 为下端轨道接口；两端高差为 2R。"),
  springs:z.array(spring).max(8).optional(),
  acceleration:scalar.optional(),
  incline:z.strictObject({angle:scalar,gravity:scalar.optional()}).optional().describe("轨道向右上倾。angle 为倾角（度），gravity 缺省 9.8 m/s²。"),
  zones:z.array(z.strictObject({
    min:scalar,max:scalar,acceleration:scalar.optional(),resistance:scalar.optional(),label:label.optional(),
  })).max(8).optional(),
  walls:z.strictObject({ left:scalar.optional(),right:scalar.optional(),restitution:scalar }).optional(),
  collision:z.strictObject({ restitution:scalar, stick:z.tuple([key,key]).optional() }).optional()
    .describe("一维物体碰撞；题设明确持续粘连时 restitution=0 且 stick 填两物体 ID。"),
});

// Shared between Node and the iframe so the initial simulation and every
// subsequent control change use exactly the same equations.
export function solveTrack(spec, parameters) {
  const controls = spec.controls ?? {};
  if (Object.keys(controls).length > 12) throw Error("最多调整 12 个物理参数。");
  function value(item, min, max, label) {
    const n = typeof item === "string" && Object.hasOwn(parameters,item) ? parameters[item] : item;
    if (!Number.isFinite(n) || n < min || n > max)
      throw Error(label + " 须是 " + min + " 至 " + max + " 的数值或已给定的参数。");
    return n;
  }
  for (const key of Object.keys(parameters)) {
    if (!Object.hasOwn(controls,key)) throw Error("参数 " + key + " 未在 rig.controls 中声明。");
  }
  for (const [key, control] of Object.entries(controls)) {
    if (!Number.isFinite(control.min) || !Number.isFinite(control.max) || control.min >= control.max)
      throw Error("请核对 " + control.label + " 的可调范围。");
    value(key,control.min,control.max,control.label);
  }
  const end = value(spec.duration,.1,24,"实验时长");
  const incline = spec.incline && {
    angle:value(spec.incline.angle,1,80,"倾角"),
    gravity:value(spec.incline.gravity ?? 9.8,.1,100,"重力加速度"),
  };
  const slopeAcceleration = incline ? incline.gravity * Math.sin(incline.angle * Math.PI / 180) : 0;
  const baseAcceleration = value(spec.acceleration ?? 0,-100,100,"外加沿轨加速度") - slopeAcceleration;
  const idToIndex = new Map();
  const bodies = spec.bodies.map((body,index) => {
    if (idToIndex.has(body.id)) throw Error("物体标识不可重复。");
    idToIndex.set(body.id,index);
    return { id:body.id,label:body.label ?? body.id,
      mass:value(body.mass,.02,1000,"质量"),
      radius:value(body.radius ?? 0,0,10,"物体半宽"),
      x:value(body.position,-1000,1000,"初始位置"),
      v:value(body.velocity,-150,150,"初速度"),
      frictionRatio:value(body.frictionRatio ?? 0,0,incline?20:0,"相对斜面摩擦") };
  });
  function indexOf(id) {
    const index = idToIndex.get(id);
    if (index === undefined) throw Error("装置中没有物体 " + id + "。");
    return index;
  }
  let entry;
  if (spec.entry) {
    const i=indexOf(spec.entry.body), body=bodies[i];
    const radius=value(spec.entry.radius,.005,30,"入轨圆弧半径");
    const g=value(spec.entry.gravity??9.8,.1,100,"重力加速度");
    if (body.v<=0) throw Error("双圆弧入口需要向前的初速度。");
    const initialSpeed=body.v, exitSpeed=Math.sqrt(initialSpeed**2+4*g*radius);
    body.v=exitSpeed;
    let pathTime=0,corner=0;
    function where(i) {
      const second=i>120,theta=(second?i-120:i)*Math.PI/240;
      const x=body.x+(second?-radius*Math.cos(theta):radius*(Math.sin(theta)-2));
      const y=radius*(second?1-Math.sin(theta):1+Math.cos(theta));
      return {x,y,v:Math.sqrt(initialSpeed**2+2*g*(2*radius-y))};
    }
    const path=[{t:0,...where(0)}];
    for(let j=1;j<=240;j++) {
      const node=where(j);
      pathTime+=radius*Math.PI/240*(1/path.at(-1).v+4/where(j-.5).v+1/node.v)/6;
      path.push({t:pathTime,...node});
      if(j===120)corner=pathTime;
    }
    entry={i,path,duration:pathTime,corner,exitSpeed,support:body.mass*(g+exitSpeed**2/radius)};
  }
  const springs = (spec.springs ?? []).map(s => {
    const a = indexOf(s.a);
    const b = s.b === undefined ? null : indexOf(s.b);
    const anchor = b === null ? value(s.anchor,-1000,1000,"弹簧固定端位置") : null;
    if (a === b) throw Error("弹簧两端不可接在同一物体上。");
    if (Math.abs(bodies[a].x-(b===null?anchor:bodies[b].x))<1e-10)
      throw Error("弹簧初始两端重合，无法确定作用方向。");
    return { a,b,anchor,k:value(s.k,.01,5000,"劲度系数"),
      rest:value(s.restLength,.001,100,"原长"), mode:s.mode ?? "attached" };
  });
  const zones = (spec.zones ?? []).map((z,i) => ({
    label:z.label ?? "区段 "+(i+1),min:value(z.min,-1000,1000,"区段起点"),max:value(z.max,-1000,1000,"区段终点"),
    acceleration:value(z.acceleration ?? 0,-100,100,"区段附加加速度"),
    resistance:value(z.resistance ?? 0,0,5000,"区段动摩擦力"),
  })).sort((a,b)=>a.min-b.min);
  if (zones.some((z,i)=>z.max<=z.min || (i>0 && z.min<zones[i-1].max)))
    throw Error("各区段须有正宽度且互不重叠。");
  const left = spec.walls?.left === undefined ? -Infinity : value(spec.walls.left,-1000,1000,"左边界");
  const right = spec.walls?.right === undefined ? Infinity : value(spec.walls.right,-1000,1000,"右边界");
  const wallE = spec.walls ? value(spec.walls.restitution,0,1,"边界恢复系数") : 0;
  if (left >= right || bodies.some(b => b.x-b.radius<left || b.x+b.radius>right))
    throw Error("物体起点必须在边界内。");
  const pairE = spec.collision ? value(spec.collision.restitution,0,1,"碰撞恢复系数") : null;
  const sticky=spec.collision?.stick?.map(indexOf);
  if(sticky && (pairE!==0 || sticky[0]===sticky[1])) throw Error("粘连要求两个不同的物体且恢复系数为 0。");
  const order = bodies.map((_,i)=>i).sort((a,b)=>bodies[a].x-bodies[b].x);
  if (pairE !== null && order.some((index,i) => {
    if (!i) return false;
    const a = bodies[order[i-1]], b = bodies[index];
    return a.x+a.radius > b.x-b.radius;
  })) throw Error("碰撞模型的初始物体不可重叠。");

  const zoneAt = x => zones.find(z=>x>=z.min && x<z.max);
  const stiffness = springs.reduce((rates,s) => {
    rates[s.a] += s.k / bodies[s.a].mass;
    if (s.b !== null) rates[s.b] += s.k / bodies[s.b].mass;
    return rates;
  }, bodies.map(()=>0));
  const frequency = Math.max(300, 46*Math.sqrt(Math.max(...stiffness)));
  const steps = Math.ceil(end*frequency);
  if (steps > 60000) throw Error("这个质量、劲度和时长组合超出实时积分范围，请缩短时长。");
  const dt = end / steps;
  const frames = [], events = [];
  const velocities = bodies.map(b=>b.v), positions = bodies.map(b=>b.x);
  const framesEvery = Math.max(1,Math.floor(steps/1600));
  function extension(s, x) {
    const delta = (s.b === null ? s.anchor : x[s.b]) - x[s.a];
    const raw = Math.abs(delta)-s.rest;
    return { delta, stretch:s.mode==="compression" ? Math.min(0,raw) : raw };
  }
  const energy = (x,v) => ({
    kinetic:v.reduce((sum,n,i)=>sum+.5*bodies[i].mass*n*n,0),
    springEnergy:springs.reduce((sum,s)=>sum+.5*s.k*extension(s,x).stretch**2,0),
  });
  function state(t) {
    return { t, x:positions.slice(), v:velocities.slice(), ...energy(positions,velocities) };
  }
  const noted = new Map();
  function record(t,label,x) {
    if (events.length >= 36 || t-(noted.get(label) ?? -Infinity)<.04) return;
    noted.set(label,t);
    events.push({ t,label,x });
  }
  const force = bodies.map(()=>0);
  const initialMotion = bodies.map(body=>({ x:body.x,v:body.v }));
  const linked = bodies.map((_,i)=>i);
  const members=i=>linked.flatMap((root,j)=>root===linked[i]?[j]:[]);
  const groupMass=group=>group.reduce((sum,i)=>sum+bodies[i].mass,0);
  function halfKick(regions) {
    for (const [i,b] of bodies.entries())
      force[i] = b.mass*(baseAcceleration+(regions[i]?.acceleration ?? 0));
    for (const spring of springs) {
      const {delta,stretch}=extension(spring,positions);
      const f=spring.k*stretch*Math.sign(delta);
      force[spring.a]+=f;
      if (spring.b!==null) force[spring.b]-=f;
    }
    for (const i of new Set(linked)) {
      const group=members(i),half=dt/(2*groupMass(group));
      const free=velocities[i]+group.reduce((sum,k)=>sum+force[k],0)*half;
      const opposing=group.reduce((sum,k)=>
        sum+(regions[k]?.resistance??0)+bodies[k].mass*bodies[k].frictionRatio*slopeAcceleration,0)*half;
      const velocity=Math.sign(free)*Math.max(0,Math.abs(free)-opposing);
      for(const j of group)velocities[j]=velocity;
    }
  }
  function resolveContact(t) {
    if (pairE===null) return;
    for (let pass=0;pass<2;pass++) {
      for (let i=1;i<order.length;i++) {
        const j=order[i-1], k=order[i], a=bodies[j], b=bodies[k];
        if(linked[j]===linked[k])continue;
        const depth=positions[j]+a.radius-positions[k]+b.radius;
        if (depth<0) continue;
        const left=members(j),right=members(k),m1=groupMass(left),m2=groupMass(right);
        for(const l of left)positions[l]-=depth*m2/(m1+m2);
        for(const r of right)positions[r]+=depth*m1/(m1+m2);
        const approach=velocities[j]-velocities[k];
        if (approach<=1e-7) continue;
        const impulse=(1+pairE)*approach/(1/m1+1/m2);
        for(const l of left)velocities[l]-=impulse/m1;
        for(const r of right)velocities[r]+=impulse/m2;
        const sticks=sticky?.includes(j)&&sticky.includes(k);
        if(sticks)for(const r of right)linked[r]=linked[j];
        record(t,a.label+" 与 "+b.label+(sticks?" 正碰并粘连":" 碰撞"),positions[j]+a.radius);
      }
    }
  }
  resolveContact(0);
  const pushSprings=springs.flatMap((spring,index)=>spring.mode==="compression"?
    [{spring,index,previous:extension(spring,positions).stretch,closing:false}]:[]);
  function observeSprings(t){
    for(const entry of pushSprings){
      const {spring:s,index,previous}=entry;
      const {delta,stretch}=extension(s,positions);
      const closing=(velocities[s.a]-(s.b===null?0:velocities[s.b]))*Math.sign(delta)>1e-8;
      const prefix="弹簧 "+(index+1);
      if(stretch< -1e-10){
        if(t===0||previous>=-1e-10)record(t,prefix+(t===0?" 初始压缩":" 开始压缩"),positions[s.a]);
        else if(entry.closing&&!closing)record(t,prefix+" 最大压缩",positions[s.a]);
      }else if(previous< -1e-10)record(t,prefix+" 恢复原长",positions[s.a]);
      entry.previous=stretch;entry.closing=closing;
    }
  }
  observeSprings(0);
  for (let step = 0; step < steps; step++) {
    if (step%framesEvery===0 || events.at(-1)?.t===step*dt) frames.push(state(step*dt));
    const t = (step+1)*dt;
    const regions = positions.map(zoneAt);
    const upward = incline && velocities.map(v=>v>1e-7);
    halfKick(regions);
    for (let i=0;i<bodies.length;i++) positions[i]+=velocities[i]*dt;
    const nextRegions=positions.map(zoneAt);
    halfKick(nextRegions);
    for (const [i,b] of bodies.entries()) {
      if (positions[i]-b.radius<=left && velocities[i]<0) {
        const shift=left+b.radius-positions[i];
        for(const j of members(i)){ positions[j]+=shift;velocities[j]*=-wallE; }
        record(t,b.label+" 碰到左边界",left);
      }
      if (positions[i]+b.radius>=right && velocities[i]>0) {
        const shift=right-b.radius-positions[i];
        for(const j of members(i)){ positions[j]+=shift;velocities[j]*=-wallE; }
        record(t,b.label+" 碰到右边界",right);
      }
    }
    resolveContact(t);
    observeSprings(t);
    for (let i=0;i<bodies.length;i++) {
      const region=zoneAt(positions[i]);
      if(upward?.[i] && Math.abs(velocities[i])<=1e-7 && bodies[i].frictionRatio>=1)
        record(t,bodies[i].label+" 停在斜面",positions[i]);
      if (region!==regions[i] && region) record(t,bodies[i].label+" 进入"+region.label,positions[i]);
    }
  }
  frames.push(state(end));
  function at(t) {
    const event = events.find(mark => mark.t > t && mark.t - t < 1e-10);
    if (event) t = event.t;
    if (t<=0) return frames[0];
    if (t>=end) return frames.at(-1);
    let low=0,high=frames.length-1;
    while (high-low>1) {
      const mid=(high+low)>>1;
      if (frames[mid].t<=t) low=mid; else high=mid;
    }
    const a=frames[low],b=frames[high],ratio=(t-a.t)/(b.t-a.t);
    const x=a.x.map((n,i)=>n+(b.x[i]-n)*ratio);
    const crossedImpact=events.some(event=>event.label.includes("碰") && event.t>a.t && event.t<=b.t);
    const v=crossedImpact?(events.some(event=>event.label.includes("碰") && event.t>a.t && event.t<=t)?b.v:a.v).slice()
      : a.v.map((n,i)=>n+(b.v[i]-n)*ratio);
    return { t,x,v,...energy(x,v) };
  }
  const springSpan=springs.map(s=>{
    const extensions=frames.map(f=>extension(s,f.x).stretch);
    return Math.max(...extensions)-Math.min(...extensions);
  });
  if(!entry)return {end,bodies,springs,zones,left,right,frames,events,at,springSpan,incline,initialMotion,wallE,pairE,baseAcceleration,slopeAcceleration};
  const initial=frames[0];
  const phases=entry.path.slice(0,-1).map(({t,x,y,v})=>{
    const frame={t,x:initial.x.slice(),v:initial.v.slice(),height:bodies.map(()=>0),springEnergy:initial.springEnergy};
    frame.x[entry.i]=x;frame.v[entry.i]=v;frame.height[entry.i]=y;
    frame.kinetic=energy(frame.x,frame.v).kinetic;
    return frame;
  });
  const fromStart=t=>{
    if(t>=entry.duration) return {...at(t-entry.duration),t};
    const i=phases.findLastIndex(frame=>frame.t<=t),first=phases[Math.max(0,i)],second=phases[i+1]??{...initial,t:entry.duration,height:bodies.map(()=>0)};
    const ratio=(t-first.t)/(second.t-first.t),mix=key=>first[key].map((q,j)=>q+(second[key][j]-q)*ratio);
    const x=mix("x"),v=mix("v");
    return {t,x,v,height:mix("height"),...energy(x,v)};
  };
  return {end:end+entry.duration,bodies,springs,zones,left,right,entry,springSpan,
    frames:[...phases,...frames.map(f=>({...f,t:f.t+entry.duration}))],
    events:[{t:entry.corner,label:"两段圆弧的切点"},{t:entry.duration,label:"离开圆弧 · 到达平轨"},...events.map(e=>({...e,t:e.t+entry.duration}))],
    at:fromStart};
}

export function trackReadings({ t,x,v,kinetic,springEnergy }, bodies) {
  const values = { t, kinetic, springEnergy };
  for (const [i,b] of bodies.entries()) {
    values["x_"+b.id]=x[i];
    values["v_"+b.id]=v[i];
  }
  return values;
}

export function captureRig(parameters, fields) {
  const {massIncoming,massTarget,massMate,radius,launchSpeed,stiffness,g}=parameters;
  const joined=massIncoming+massTarget, reduced=joined*massMate/(joined+massMate);
  const after=massIncoming*Math.sqrt(launchSpeed**2+4*g*radius)/joined;
  const extension=after*Math.sqrt(reduced/stiffness);
  const restLength=Math.max(.5,2.6*extension), approach=Math.max(.15,.4*radius);
  const duration=Math.min(24,1.7*2*Math.PI*Math.sqrt(reduced/stiffness)+approach/launchSpeed);
  return { title:"双圆弧入轨、黏连与弹簧振动",duration,
    controls:Object.fromEntries(Object.entries(fields).map(([k,{label,unit,min,max}])=>[k,{label,unit,min,max}])),
    entry:{body:"a",radius:"radius",gravity:"g"},
    bodies:[{id:"a",mass:"massIncoming",position:0,velocity:"launchSpeed"},
      {id:"b",mass:"massTarget",position:approach,velocity:0},{id:"c",mass:"massMate",position:approach+restLength,velocity:0}],
    springs:[{a:"b",b:"c",k:"stiffness",restLength}],collision:{restitution:0,stick:["a","b"]} };
}
