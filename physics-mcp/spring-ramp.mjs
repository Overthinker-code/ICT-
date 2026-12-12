export const springRampType = "spring_ramp_return";
export const springRampTitle = "弹簧碰撞与粗糙斜面往返";

// The browser and MCP use the same pure solver. All positions are distances
// along the rail; the view projects the portion beyond its foot onto the slope.
export function solveSpringRamp(p) {
  const { incoming, common, peakTime, travelA, slopeSin, mass = 1, symbolic = 0, attached = 0 } = p;
  const gravity = p.g ?? (symbolic ? common / peakTime : 9.8);
  const cos = Math.sqrt(1-slopeSin*slopeSin), tangent = slopeSin/cos;
  if (!(incoming>common && incoming<2*common && common>0 && peakTime>0 && mass>0 && cos>0 && slopeSin>0))
    throw Error("需要核对入射速度、第一次共速速度、压缩时间和斜面倾角。该过程要求第一次分离后两物块仍向右。");
  const ratio=common/(incoming-common), massB=ratio*mass;
  const speedA1=2*common, speedB1=2*common-incoming;
  const omega=Math.PI/(2*peakTime);
  const energy=massB*incoming*(incoming-common)/2;
  const compressionModel=incoming/omega;
  const compression=travelA===undefined ? compressionModel : (common*peakTime-travelA)*(1+ratio)/ratio;
  const compressionDelta=compressionModel-compression;
  if (!(compression>0) || Math.abs(compressionDelta)>.035*compressionModel)
    throw Error("位移与速度图给出的压缩量差异过大。请核对 B 初速 " + incoming
      + "、第一次共速 " + common + "、从接触到共速用时 " + peakTime
      + " 和 A 同期位移 " + travelA + "。符号题使用 v₀、t₀、v₀t₀ 对应的系数。");

  const peakRatio=p.peakRatio ?? 1;
  const returnSpeed=(speedA1*Math.sqrt(peakRatio)*(1+ratio)-2*ratio*speedB1)/(ratio-1);
  if (!(returnSpeed>0 && returnSpeed<=speedA1*(1+1e-9)))
    throw Error("给出的两次最高点之比与此装置的速度、摩擦约束不相容。");
  const mu=Math.max(0,tangent*(speedA1**2-returnSpeed**2)/(speedA1**2+returnSpeed**2));
  const friction=p.rampFriction ?? mu;
  const rest=Math.max(incoming,speedA1+speedB1)/omega*1.32;
  const aUp=gravity*(slopeSin+friction*cos), aDown=gravity*(slopeSin-friction*cos);
  const nominalUp=gravity*(slopeSin+mu*cos), nominalDown=gravity*(slopeSin-mu*cos);
  const nominalRound=speedA1/nominalUp+returnSpeed/nominalDown;
  const firstDistance=2*common*peakTime;
  const nominalV2=speedA1*Math.sqrt(peakRatio);
  const nominalCenter=(ratio*speedB1-returnSpeed)/(1+ratio);
  const b2=2*nominalCenter-speedB1;
  const coast2=Math.max(0,b2)*nominalV2/nominalUp / (1-Math.max(0,b2)/nominalV2);
  const gap=(coast2+common*peakTime+2*peakTime*Math.max(0,nominalCenter))*(speedB1+returnSpeed)/returnSpeed;
  // The horizontal length is unspecified. Use a layout with both complete
  // compressions on the flat rail, then keep it fixed while changing friction.
  const runway=(speedB1*nominalRound+gap)/(1-speedB1/speedA1);
  const foot=firstDistance+runway;
  const stiffness=mass*massB/(mass+massB)*omega**2;
  const events=[], pieces=[];
  let total=0, terminal="", stoppedByFriction=false;
  const addEvent=(label,t=total)=>events.push({label,t});
  const addPiece=(duration,state)=>{
    if (duration>1e-10) { pieces.push({start:total,end:total+duration,state});total+=duration; }
  };
  const first={x:[0,-rest],v:[0,incoming]};
  function contact(initial, ordinal) {
    const [a,b]=initial.v, center=(a+ratio*b)/(1+ratio), relative=b-a, stretch=relative/omega;
    if (!(relative>0)) throw Error("第二次接触的相对速度未闭合，请核对斜面条件。");
    const state=t=>{
      const c=t<=1e-12||t>=2*peakTime-1e-12?0:Math.max(0,stretch*Math.sin(omega*t)), v=relative*Math.cos(omega*t);
      return {x:[initial.x[0]+center*t-ratio*c/(1+ratio),initial.x[1]+center*t+c/(1+ratio)],
        v:[center-ratio*v/(1+ratio),center+v/(1+ratio)],compression:c};
    };
    addEvent("第"+ordinal+"次接触");
    addEvent("第"+ordinal+"次最大压缩",total+peakTime);
    addPiece(2*peakTime,state);
    addEvent("第"+ordinal+"次分离");
    return state(2*peakTime);
  }
  function motion(initial, duration, acceleration=0) {
    // Keep the problem's moving B on the horizontal section. Changing
    // friction can invalidate that premise; stop at the actual boundary.
    const boundary=initial.v[1]>0?(foot-rest-initial.x[1])/initial.v[1]:Infinity;
    const reachesBoundary=boundary<duration-1e-8;
    const span=reachesBoundary?Math.max(0,boundary):duration;
    const state=t=>({x:[initial.x[0]+initial.v[0]*t+.5*acceleration*t*t,initial.x[1]+initial.v[1]*t],
      v:[initial.v[0]+acceleration*t,initial.v[1]],compression:0});
    addPiece(span,state);
    if (reachesBoundary) {
      terminal=attached?"B 的弹簧端先到坡脚，已超出题设的水平碰撞条件":
        "B 距坡脚只剩一个弹簧原长，不能再保证下一次接触只发生在水平段。";
      addEvent(attached?"B 的弹簧端到坡脚":"B 距坡脚一个弹簧原长");
    }
    return state(span);
  }

  let current=contact(first,"一");
  current=motion(current,runway/speedA1);
  let firstHeight=null, secondHeight=null, speedReturn=null, secondOutgoing=null, maxCompression2=null;
  if (!terminal) {
    addEvent("A 第一次进入斜面");
    current=motion(current,speedA1/aUp,-aUp);
    if (!terminal) {
      firstHeight=(current.x[0]-foot)*slopeSin;
      addEvent("A 第一次到达最高点");
      if (!(aDown>1e-10)) {
        terminal="摩擦达到静止条件，A 停在最高点";
        stoppedByFriction=true;
      } else {
        current=motion(current,Math.sqrt(2*(current.x[0]-foot)/aDown),-aDown);
        if (!terminal) {
          speedReturn=-current.v[0];
          addEvent("A 返回水平面");
          const gap=current.x[0]-current.x[1]-rest;
          current=motion(current,Math.max(0,gap)/(speedB1+speedReturn));
          if (!terminal) {
            const center=(current.v[0]+ratio*current.v[1])/(1+ratio);
            if (current.x[0]+Math.max(0,center)*2*peakTime>=foot-1e-8) {
              terminal="第二次压缩会跨越坡脚，已超出纯水平碰撞条件";
              addEvent("第二次将接触坡脚附近");
            } else {
              maxCompression2=(current.v[1]-current.v[0])/omega;
              current=contact(current,"二");
              secondOutgoing=current.v[0];
              current=motion(current,(foot-current.x[0])/secondOutgoing);
              if (!terminal) {
                addEvent("A 第二次进入斜面");
                current=motion(current,secondOutgoing/aUp,-aUp);
                if (!terminal) {
                  secondHeight=(current.x[0]-foot)*slopeSin;
                  addEvent("A 第二次到达最高点");
                }
              }
            }
          }
        }
      }
    }
  }
  const readings={firstSpringEnergy:energy,exactCompression:compression,simCompression:compressionModel,
    inferredMu:mu,friction,massB,firstHeight,secondHeight,speedReturn,secondOutgoing,maxCompression2};
  function at(t) {
    const time=Math.max(0,Math.min(total,t));
    const piece=pieces.find(part=>time<=part.end+1e-10) ?? pieces.at(-1);
    const state=piece.state(Math.max(0,Math.min(piece.end-piece.start,time-piece.start)));
    const v=state.v.map(speed=>Math.abs(speed)<=32*Number.EPSILON*incoming ? 0 : speed);
    const [a,b]=v;
    return {t:time,...state,v,kinetic:.5*(mass*a*a+massB*b*b),springEnergy:.5*stiffness*state.compression**2};
  }
  const times=new Set(Array.from({length:701},(_,i)=>i*total/700));
  // A 10 ms compression may be embedded in a minute-long approach. Sample
  // each piece independently so the contact graph and scrubbing stay usable.
  for(const piece of pieces){
    const count=events.some(e=>e.label.endsWith("次接触")&&e.t===piece.start)?128:40;
    for(let i=1;i<count;i++)times.add(piece.start+(piece.end-piece.start)*i/count);
  }
  events.forEach(event=>times.add(event.t));
  return {end:total,events,at,frames:[...times].sort((a,b)=>a-b).map(at),readings,terminal,stoppedByFriction,
    bodies:[{id:"A",label:"物块 A",radius:0},{id:"B",label:"物块 B",radius:0}],
    springs:[{a:attached?1:0,b:attached?0:1,rest,oneSided:true}],zones:[],
    ramp:{foot,sin:slopeSin,cos},symbolic:!!symbolic};
}
