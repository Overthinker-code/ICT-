import { solveCoupledSpring } from "./coupled-spring.mjs";
import { solveMagneticGap } from "./magnetic-gap.mjs";
import { solveMagneticChannel } from "./magnetic-channel.mjs";
import { prismModel } from "./studio/prism.mjs";
import { oscillatorModel } from "./studio/oscillator.mjs";
import { apparentModel } from "./studio/apparent.mjs";
import { stressReading } from "./studio/stress.mjs";
import { inclineModel } from "./studio/incline.mjs";
import { electrostaticModel } from "./studio/electrostatic.mjs";

const defaultGravity = 9.8;
const metric = (label, unit) => ({ label, unit });
const parameter = (label, unit, min, max) => ({ label, unit, min, max });

const gravity = { ...parameter("重力加速度 g","m/s²",0.01,100), defaultValue: defaultGravity };

// Both experiments can be on the same bench. Only the active solver's input
// is required. Keep the original key order for saved scene fingerprints.
export const opticalFields = {
  wavelength: parameter("波长","nm",380,780),
  separation: parameter("双缝间距","mm",0.01,10),
  distance: parameter("缝屏距离","m",0.1,20),
  work: parameter("逸出功","eV",0.1,10),
  frequency: parameter("光频率","10¹⁴ Hz",0,50),
  reverse: parameter("反向电压大小","V",0,25),
  brightness: parameter("相对光子通量","%",0,100),
  panel: {...parameter("观察模式（0 双缝、1 单光子、2 光电管）","",0,2),integer:true},
  marked: {...parameter("路径标记（1 开启）","",0,1),integer:true},
  hits: {...parameter("探测事件数","次",0,12000),integer:true},
  probe: parameter("探测位置","mm",-1000,1000),
  slitWidth: parameter("单缝宽度","mm",0,9.99),
  nextSlit: {...parameter("讲解中要遮住的缝","",1,2),integer:true},
  blocked: {...parameter("遮挡","",0,2),integer:true,states:["双缝全开","遮住上缝","遮住下缝"]},
  fluxFactor: parameter("光强对照倍数","倍",1,100),
  duality: {...parameter("波粒对照（1 同时讲解）","",0,1),integer:true},
};
const opticalInputs=required=>Object.fromEntries([...required,...Object.keys(opticalFields).filter(k=>!required.includes(k))]
  .map(k=>[k,required.includes(k)?opticalFields[k]:{...opticalFields[k],optional:true}]));

// One reference: two coherent slits at y=0. An orthogonal path label
// removes the cross term, whereas a shutter removes an entire amplitude.
export function slitIntensity(y,spacing,firstZero,marked,blocked) {
  // Return mathematical zeros at known diffraction and interference nodes.
  // Do not round away a true nonzero intensity on either side of a node.
  const order=firstZero ? y/firstZero : 0;
  const whole=x=>Math.abs(x-Math.round(x))<=4*Number.EPSILON*Math.max(1,Math.abs(x));
  if((Math.round(order)!==0&&whole(order))||(!blocked&&!marked&&whole(y/spacing-.5)))return 0;
  const beta=Math.PI*order;
  const envelope=Math.abs(beta)<1e-9?1:(Math.sin(beta)/beta)**2;
  return envelope*(blocked ? .25 : marked ? .5 : Math.cos(Math.PI*y/spacing)**2);
}

// Serialized into the isolated lab as well. No energy or stopping voltage is
// measured below threshold. The collector uses a uniform retarding field.
export function readLight(p) {
  const h=6.62607015e-34/1.602176634e-19;
  const photon=h*p.frequency*1e14, threshold=p.work/h;
  const delta=photon-p.work;
  const energy=delta < -1e-12 ? null : Math.abs(delta)<1e-12 ? 0 : delta;
  const arrival=energy!==null && energy-(p.reverse??0)>1e-12 && (p.brightness??100)>0;
  const spacing=p.wavelength*.001*p.distance/p.separation;
  const width=p.slitWidth || (p.blocked?p.separation/4:0);
  const firstZero=width ? p.wavelength*.001*p.distance/width : null;
  const intensity=slitIntensity(p.probe??0,spacing,firstZero,p.marked,p.blocked);
  return {photon,threshold,energy,stopping:energy,arrival,spacing,intensity,firstZero};
}

// Solvers also run inside the offline canvas. All inputs and outputs use SI units.
export const models = {
  ...(typeof apparentModel!=="undefined" && {apparent_depth:apparentModel}),
  ...(typeof oscillatorModel!=="undefined" && {spring_oscillator:oscillatorModel}),
  ...(typeof prismModel!=="undefined" && {prism:prismModel}),
  // The legacy inline renderer removes imports. Each custom lab instead
  // bundles its own evaluator and controls.
  ...(typeof inclineModel!=="undefined" && {incline_forces:inclineModel}),
  ...(typeof electrostaticModel!=="undefined" && {point_charges:electrostaticModel}),
  magnetic_channel: {
    title:"匀强磁场中的轴向飞行与管壁反弹",
    assumption:"取圆管的轴向平面。粒子沿轴线射入，洛伦兹力在该平面内，碰管壁只反转法向速度。管两端开口，相切不发生反弹。长管观察上限为 81 次有效边界事件。",
    fields:{radius:parameter("管道半径","m",.001,50),length:parameter("管道长度","m",.001,10000),mass:parameter("粒子质量","kg",1e-31,100),
      charge:parameter("带符号电荷","C",-100,100),field:parameter("磁场（出纸面为正）","T",-100,100),speed:parameter("入射速率","m/s",.000001,1e7)},
    metrics:{x:metric("轴向位置","m"),y:metric("径向位置","m"),vx:metric("轴向速度","m/s"),vy:metric("径向速度","m/s"),
      speed:metric("速率","m/s"),collisions:metric("已碰壁次数","次")},
    solve(parameters) { return solveMagneticChannel(parameters); },
  },
  spring_capture_track: {
    title:"双圆弧入轨、黏连与弹簧振动",
    assumption:"质点从双四分之一圆弧进入下方水平轨道，正碰后与弹簧一侧滑块永久粘连。观察两端滑块的后续振动。",
    fields:{massIncoming:parameter("入射滑块质量","kg",.03,200),massTarget:parameter("被撞滑块质量","kg",.03,200),
      massMate:parameter("弹簧另一端滑块质量","kg",.03,200),radius:parameter("圆弧半径 R","m",.02,12),
      launchSpeed:parameter("圆弧上端初速度","m/s",.1,35),stiffness:parameter("劲度系数 k","N/m",.05,5000),g:gravity},
  },
  magnetic_gap: {
    title:"双磁区与无场通道",
    assumption:"正粒子从左侧磁区平行边界向上发射，两侧磁场均朝出纸面。长度单位 r₁=mv₀/(qB)，时间单位 m/(qB)，速度单位 v₀。通道宽度为 0 时按回到原点的条件反求，正数时检验能否闭合。",
    fields:{offset:parameter("发射点距左边界","r₁",.015,1.985),fieldRatio:parameter("右、左磁感应强度比","",.05,30),gap:{...parameter("无场通道宽度（0 自动反求）","r₁",0,18),defaultValue:0}},
    timeUnit:"m/(qB)",
    metrics:{x:metric("水平位置","r₁"),y:metric("竖直位置","r₁"),speed:metric("速率","v₀"),passageGap:metric("两次穿越右边界的间距","r₁"),cycleTime:metric("闭合周期","m/(qB)"),channelWidth:metric("通道宽度","r₁"),returnOffset:metric("返程偏移","r₁"),radiusLeft:metric("左磁区半径","r₁"),radiusRight:metric("右磁区半径","r₁")},
    solve(parameters) { return solveMagneticGap(parameters); },
  },
  coupled_spring_collision: {
    title: "双弹簧耦合与临界再碰",
    assumption: "A 受两根相同弹簧约束，A₁、A₂ 在平行轨上对称运动且各为 3m/5。B 与 A 首次弹性正碰。位置、速度、时间、能量分别以 L₀、v₀、L₀/v₀、mv₀² 计。题设未给劲度，κ 为无量纲演示参数。画布停在二次接触或首次复原，只展示此后的边界事件。",
    timeUnit: "L₀/v₀",
    fields: {
      massRatio: { ...parameter("质量比 m/M","",0.02,5), defaultValue: 1 / 11 },
      stiffness: { ...parameter("无量纲劲度 κ","",0.25,20), defaultValue: 3 },
    },
    metrics: {
      a: metric("A 位置","L₀"), side: metric("A₁、A₂ 位置","L₀"), b: metric("B 位置","L₀"),
      va: metric("A 速度","v₀"), vs: metric("A₁、A₂ 速度","v₀"), vb: metric("B 速度","v₀"),
      elastic: metric("每根弹簧势能","mv₀²"), length: metric("弹簧长度","L₀"),
      gap: metric("A、B 间距","L₀"), energy: metric("系统总能量","mv₀²"),
    },
    solve(parameters) { return solveCoupledSpring(parameters); },
  },
  projectile: {
    title: "平抛与斜抛", assumption: "匀强重力，忽略空气阻力，地面为 y=0。",
    fields: { height: parameter("初始高度","m",0,50), vx: parameter("水平初速","m/s",-50,50), vy: parameter("竖直初速","m/s",-50,50), g: gravity },
    metrics: { x: metric("水平位移","m"), y: metric("高度","m"), vy: metric("竖直速度","m/s"), speed: metric("速率","m/s") },
    solve({ height, vx, vy, g = defaultGravity }) {
      const vertical = Math.sqrt(vy ** 2 + 2 * g * height);
      const end = vy < 0 ? 2 * height / (vertical - vy) : (vy + vertical) / g;
      return { end, events: [{ t: end, label: "落地" }], at(t) {
        return { x: vx*t, y: Math.max(0,height+vy*t-g*t*t/2), vy: vy-g*t, speed: Math.hypot(vx,vy-g*t) };
      }, position: ["x","y"] };
    },
  },
  magnetic: {
    title: "匀强磁场中的带电粒子", assumption: "非相对论，磁场覆盖整个示意区域。B>0 指向纸外，初速度沿 +x。",
    fields: { mass: parameter("质量","kg",0.01,10), charge: parameter("电荷","C",-10,10), field: parameter("磁感应强度（出纸面为正）","T",-10,10), speed: parameter("初速","m/s",0,30),
      turnAngle:{...parameter("定位到的偏转角","°",0,360),defaultValue:0} },
    metrics: { x: metric("x","m"), y: metric("y","m"), vx: metric("水平速度","m/s"), vy: metric("竖直速度","m/s"), speed: metric("速率","m/s"),radius:metric("轨道半径","m") },
    solve({ mass, charge, field, speed, turnAngle=0 }) {
      const w = charge*field/mass;
      const requested = w && speed && turnAngle ? turnAngle*Math.PI/180/Math.abs(w) : 0;
      const end = w ? Math.min(120, Math.max(requested,Math.min(5,2*Math.PI/Math.abs(w)))) : 5;
      const initial = requested <= end ? requested : 0;
      const events = [{t:0,label:"粒子入射"},...(initial?[{t:initial,label:"偏转 "+turnAngle+"°"}]:[])];
      return { end, initial, events, at(t) {
        const a=w*t, quarter=Math.round(a/(Math.PI/2));
        // Preserve tiny nonzero speeds. Only snap angular roundoff at an
        // exact quarter-turn shared by the trajectory, readout and export.
        const cardinal=quarter!==0&&Math.abs(a-quarter*(Math.PI/2))<=4*Number.EPSILON*Math.abs(a);
        const direction=((quarter%4)+4)%4;
        const sin=cardinal?[0,1,0,-1][direction]:Math.sin(a);
        const cos=cardinal?[1,0,-1,0][direction]:Math.cos(a);
        const drop=cardinal?1-cos:2*Math.sin(a/2)**2;
        return {x:a&&sin===0?0:a?speed*t*sin/a:speed*t,y:a&&drop?-speed*t*drop/a:0,
          vx:cos?speed*cos:0,vy:sin?-speed*sin:0,speed,radius:w?speed/Math.abs(w):null};
      }, position: ["x","y"] };
    },
  },
  spring_friction_track:{
    title:"弹簧释能与粗糙面滑行",
    assumption:"物块从静止释放，弹簧只推不拉。以弹簧原长处为原点，向右为正。",
    fields:{mass:parameter("质量","kg",.01,200),stiffness:parameter("劲度系数","N/m",.01,10000),
      compression:parameter("初始压缩量","m",0,20),friction:parameter("动摩擦因数","",0,3),g:gravity,
      staticFriction:{...parameter("静摩擦因数（空白时取动摩擦因数）","",0,5),optional:true},
      roughFromStart:{...parameter("摩擦起点（0 原长处 / 1 释放处）","",0,1),values:[0,1],defaultValue:0}},
    metrics:{x:metric("相对原长的坐标","m"),speed:metric("速率","m/s"),exitSpeed:metric("分离速率","m/s"),
      stopDistance:metric("分离后滑距","m"),stopPosition:metric("停点坐标","m"),totalDistance:metric("释放至停点路程","m"),
      springEnergy:metric("弹性势能","J"),kinetic:metric("动能","J"),heat:metric("摩擦耗散","J")},
    solve({mass,stiffness,compression,friction,staticFriction,g=defaultGravity,roughFromStart=0}){
      // While moving to the right in contact, x'' = -ω²(x + b).
      // Starting from x = -X, the first turning point is X - 2b.
      const w=Math.sqrt(stiffness/mass), a=friction*g;
      const b=roughFromStart?mass*a/stiffness:0;
      if(staticFriction!==undefined && staticFriction<friction)
        throw Error("请核对摩擦因数，本模型要求静摩擦因数不小于动摩擦因数。");
      const maxStatic=roughFromStart?(staticFriction??friction)*mass*g:0;
      const threshold=maxStatic/stiffness;
      const eps=32*Number.EPSILON*Math.max(compression,b,threshold);
      const held=compression<=threshold+eps, delta=compression-2*b;
      const reaches=!held && delta>=-eps, separates=!held && delta>eps;
      const amplitude=compression-b;
      const contactEnd=held?0:separates?Math.acos(-b/amplitude)/w:Math.PI/w;
      const exitSpeed=separates?w*Math.sqrt(compression*delta):null;
      const stopDistance=separates && a ? exitSpeed**2/(2*a) : null;
      const stopPosition=held?-compression:!reaches?delta:!separates?0:stopDistance;
      const totalDistance=stopPosition===null?null:compression+stopPosition;
      const end=contactEnd+(separates?(a?exitSpeed/a:3):0);
      const events=[{t:0,label:"释放"}];
      if(reaches)events.push({t:contactEnd,label:"弹簧恢复原长"});
      if(stopPosition!==null && end>0)events.push({t:end,label:"物块停下"});
      const assumption=roughFromStart
        ?"全程为同一水平面。"+(staticFriction===undefined?"未给静摩擦因数，演示时取它与动摩擦因数相等。":"静摩擦因数为 "+staticFriction+"。")+
          "弹力超过最大静摩擦力 "+Number(maxStatic.toPrecision(6))+" N 才会启动。"
        :"弹簧恢复原长前为光滑段，过原长后才按设定的摩擦因数滑行。";
      return {end,events,assumption,held,reaches,separates,contactEnd,maxStatic,at(t){
        const time=Math.max(0,Math.min(t,end));
        let x,speed;
        if(time===end && stopPosition!==null) {
          x=stopPosition;speed=0;
        } else if(time<contactEnd){
          x=-b-amplitude*Math.cos(w*time);
          speed=w*amplitude*Math.sin(w*time);
        } else {
          const free=time-contactEnd;
          x=exitSpeed*free-a*free**2/2;
          speed=Math.max(0,exitSpeed-a*free);
        }
        const heat=mass*a*Math.max(0,roughFromStart?compression+x:x);
        return {x,speed,exitSpeed,stopDistance,stopPosition,totalDistance,
          springEnergy:.5*stiffness*Math.min(0,x)**2,kinetic:.5*mass*speed**2,heat};
      }};
    },
  },
  faraday_half_loop:{
    title:"悬挂线框与变化磁场",
    assumption:"固定正方形线框的下半部在匀强磁场内。磁场垂直线框平面，出纸面为正，感应电流取逆时针为正。忽略自感。",
    fields:{edge:parameter("正方形边长","m",.001,30),resistancePerMeter:parameter("单位长度电阻","Ω/m",.000001,10000),
      fieldStart:parameter("初始磁感应强度","T",-20,20),fieldRate:parameter("磁场变化率","T/s",-20,20),
      duration:parameter("观测时长","s",.01,120),observationTime:{...parameter("定位观测时刻","s",0,120),defaultValue:0}},
    metrics:{field:metric("有向磁感应强度","T"),current:metric("感应电流（逆时针为正）","A"),
      force:metric("安培力（向上为正）","N"),heat:metric("累计焦耳热","J"),flux:metric("磁通量","Wb")},
    solve({edge,resistancePerMeter,fieldStart,fieldRate,duration,observationTime=0}){
      const area=edge**2/2, resistance=4*edge*resistancePerMeter;
      const current=-area*fieldRate/resistance, initial=Math.min(duration,observationTime);
      const events=[{t:0,label:"磁场开始变化"},...(initial>0&&initial<duration?[{t:initial,label:"观察题设时刻"}]:[]),
        {t:duration,label:"比较末端读数"}];
      return {end:duration,initial,events,at(t){
        const field=fieldStart+fieldRate*t;
        return {field,current,force:-field*current*Math.SQRT2*edge,heat:current**2*resistance*t,flux:area*field};
      }};
    },
  },
  circuit: {
    title: "并联电路与支路电流", assumption: "两条电阻支路并联，开关控制整个电路。",
    fields: {
      voltage: parameter("电源电动势","V",0,100),
      sourceResistance:{...parameter("电源内阻","Ω",0,100),defaultValue:0},
      r1:parameter("支路一电阻","Ω",0.01,1000),
      r2:parameter("支路二电阻","Ω",0.01,1000),
      ammeter:{...parameter("支路一电流表内阻","Ω",0,100),defaultValue:0},
      voltmeter:{...parameter("并接电压表内阻，不接或理想时省略","Ω",0.01,1e9),optional:true},
      closed:{...parameter("开关（0 断 / 1 通）","",0,1),defaultValue:1,values:[0,1]},
    },
    metrics: { terminal: metric("负载端电压","V"), i1: metric("支路一电流","A"), i2: metric("支路二电流","A"), meter: metric("电压表支路电流","A"), total: metric("总电流","A") },
    solve({ voltage, sourceResistance=0, r1, r2, ammeter=0, voltmeter, closed=1 }) {
      const conductance = 1/(r1+ammeter)+1/r2+(voltmeter===undefined?0:1/voltmeter);
      const terminal = closed ? voltage/(1+sourceResistance*conductance) : 0;
      const i1=terminal/(r1+ammeter),i2=terminal/r2,meter=voltmeter===undefined?0:terminal/voltmeter;
      return { end: 0, at() { return { terminal,i1,i2,...(voltmeter!==undefined&&{meter}),total:i1+i2+meter }; } };
    },
  },
  induction: {
    title: "双棒碰撞与电磁制动", assumption: "两棒在光滑导轨上作一维弹性碰撞。仅碰后金属棒 P 在有限匀强磁区闭合回路中受制动。B>0 指向轨道平面外；从轨道上方看，顺时针电流为正。磁通读数以碰撞位置为零，忽略自感。离轨后同高度水平抛出。",
    fields: { mass: parameter("金属棒 P 质量","kg",0.05,20), qMass: parameter("绝缘棒 Q 质量","kg",0.05,60), vp: parameter("P 碰前速度","m/s",0,50), vq: parameter("Q 碰前速度","m/s",0,50), field: parameter("磁感应强度","T",-10,10), width: parameter("导轨间距","m",0.05,10), resistance: parameter("总电阻","Ω",0.01,100), length: parameter("碰撞点至轨端距离","m",0.01,100), height: parameter("离轨高度","m",0,20), g: gravity },
    metrics: { x: metric("P 水平位置","m"), y: metric("P 高度","m"), qx: metric("Q 水平位置","m"), qy: metric("Q 高度","m"), qvx: metric("Q 水平速度","m/s"), flux: metric("有向磁通（参考碰撞位置）","Wb"), vx: metric("P 水平速度","m/s"), vy: metric("P 竖直速度","m/s"), emf: metric("感应电动势","V"), current: metric("感应电流","A"), force: metric("P 所受安培力","N"), heat: metric("焦耳热","J") },
    solve({ mass, qMass, vp, vq, field, width, resistance, length, height, g = defaultGravity }) {
      if (!(vq > vp)) throw Error("模型约定 Q 从后方追上 P，请确认碰前是否满足 vQ > vP。");
      const pAfter = vp+2*qMass*(vq-vp)/(mass+qMass);
      const qAfter = vq-2*mass*(vq-vp)/(mass+qMass);
      if (qAfter < 0) throw Error("该模型的导轨只覆盖向前运动，请确认 Q 碰后是否反向。");
      const k = (field*width)**2/resistance/mass;
      const exitSpeed = pAfter-k*length;
      const leaveP = exitSpeed > 0 ? (k ? -Math.log1p(-k*length/pAfter)/k : length/pAfter) : Infinity;
      const leaveQ = qAfter > 0 ? length/qAfter : Infinity;
      const flight = Math.sqrt(2*height/g);
      // If Q catches P again before either leaves, the one-collision model is invalid.
      const catchLimit = Math.min(leaveP,leaveQ);
      const pOnRail = t => k ? -pAfter*Math.expm1(-k*t)/k : pAfter*t;
      if (qAfter > 0 && (catchLimit === Infinity || qAfter*catchLimit > pOnRail(catchLimit)+1e-9))
        throw Error("Q 会在轨道上再次追上 P。请调整参数，或提供二次碰撞模型。");
      const end = Math.max(0,...[leaveP,leaveQ].filter(Number.isFinite))+flight;
      const horizon = Math.min(120,Math.max(end,Number.isFinite(leaveP) ? 0 : (k ? 6/k : 0),0.5));
      const events = [{ t: 0, label: "弹性碰撞后" }];
      for (const [name,leave] of [["P",leaveP],["Q",leaveQ]]) {
        if (leave <= horizon) events.push({ t: leave, label: name+" 离轨" });
        if (leave+flight <= horizon) events.push({ t: leave+flight, label: name+" 落地" });
      }
      return { end: horizon, events, position: ["x","y","qx","qy"], at(t) {
        const onRail = t < leaveP;
        const elapsed = Math.max(0,Math.min(t-leaveP,flight));
        const qElapsed = Math.max(0,Math.min(t-leaveQ,flight));
        const vx = onRail ? pAfter*Math.exp(-k*t) : exitSpeed;
        const emf = onRail ? field*width*vx : 0;
        const flux = onRail ? -field*width*pOnRail(t) : null;
        return { x: onRail ? pOnRail(t) : length+exitSpeed*elapsed,
          y: Math.max(0,height-g*elapsed**2/2),
          qx: t<leaveQ ? qAfter*t : length+qAfter*qElapsed, qy: Math.max(0,height-g*qElapsed**2/2),
          qvx: t>leaveQ+flight?0:qAfter, flux, vx: t>leaveP+flight?0:vx, vy: t>leaveP+flight?0:-g*elapsed, emf, current: emf/resistance, force: -field*width*emf/resistance,
          heat: mass*(pAfter**2-vx**2)/2 };
      } };
    },
  },
  collision_1d: {
    title: "水平轨道上的两体碰撞",
    assumption: "A 起初在 B 左侧。两物体沿同一光滑直线运动，间距按接触面计算，接触时间忽略。速度向右为正。",
    fields: {
      m1:parameter("A 的质量","kg",0.001,1000), m2:parameter("B 的质量","kg",0.001,1000),
      u1:parameter("A 初速度","m/s",-100,100), u2:parameter("B 初速度","m/s",-100,100),
      gap:parameter("初始间距","m",0,100), restitution:parameter("恢复系数","",0,1),
      duration:{...parameter("观察时长","s",0.01,120),defaultValue:4},
    },
    metrics: {
      x1:metric("A 接触面位置","m"), x2:metric("B 接触面位置","m"), v1:metric("A 速度","m/s"),
      v2:metric("B 速度","m/s"), momentum:metric("总动量","kg·m/s"), kinetic:metric("总动能","J"),
      dissipated:metric("已损失机械能","J"), impulse:metric("B 获得的冲量","N·s"),
    },
    solve({m1,m2,u1,u2,gap,restitution,duration=4}) {
      const closing=u1-u2;
      const contact=closing>0 ? gap/closing : Infinity;
      const impulse=(1+restitution)*closing*m1*m2/(m1+m2);
      const first=u1-impulse/m1, second=u2+impulse/m2;
      const initialKE=(m1*u1*u1+m2*u2*u2)/2;
      const events=contact<=duration ? [{t:contact,label:"两物体接触"}] : [];
      return {end:duration,events,position:["x1","track1","x2","track2"],at(t) {
        const hit=t>=contact, v1=hit?first:u1, v2=hit?second:u2;
        const before=Math.min(t,contact), after=Math.max(0,t-contact);
        const kinetic=(m1*v1*v1+m2*v2*v2)/2;
        return {x1:u1*before+first*after, x2:gap+u2*before+second*after, track1:0,track2:0,
          v1,v2,momentum:m1*v1+m2*v2,kinetic,dissipated:Math.max(0,initialKE-kinetic),impulse:hit?impulse:0};
      }};
    },
  },
  spring_rebound: {
    title:"弹簧释能、平抛与地面反弹",
    assumption:"离台时为零时刻。光滑桌面上弹性势能全部转化为水平动能。水平地面上切向速度不变，竖直速度反向并乘以恢复系数。观察至第二次触地前。",
    fields:{
      mass:parameter("球的质量","kg",0.0001,1000), energy:parameter("初始弹性势能","J",0.00001,10000),
      restitution:parameter("地面竖直恢复系数","",0.001,1), reboundHeight:parameter("首次反弹最大高度","m",0.00001,100), g:gravity,
    },
    metrics:{
      x:metric("距桌沿水平距离","m"), y:metric("离地高度","m"), vx:metric("水平速度","m/s"), vy:metric("竖直速度","m/s"),
      speed:metric("速率","m/s"), kinetic:metric("动能","J"), gravitational:metric("重力势能","J"), dissipated:metric("首次碰撞损失","J"),
    },
    solve({mass,energy,restitution,reboundHeight,g=defaultGravity}) {
      const exitSpeed=Math.sqrt(2*energy/mass);
      const launchHeight=reboundHeight/restitution**2;
      const hitTime=Math.sqrt(2*launchHeight/g);
      const up=Math.sqrt(2*g*reboundHeight), reboundPeak=hitTime+up/g, end=hitTime+2*up/g;
      const firstRange=exitSpeed*hitTime;
      const loss=mass*g*(launchHeight-reboundHeight);
      const observables={launchHeight,exitSpeed,firstRange,hitTime,reboundPeak};
      return {end,...observables,observables,position:["x","y"],events:[
        {t:0,label:"离台"},{t:hitTime,label:"首次触地反弹"},{t:reboundPeak,label:"反弹最高点"},{t:end,label:"再次触地"},
      ],at(t) {
        const elapsed=t-hitTime;
        const vy=elapsed<0 ? -g*t : up-g*elapsed;
        const y=Math.max(0,elapsed<0 ? launchHeight-g*t*t/2 : up*elapsed-g*elapsed*elapsed/2);
        const speed=Math.hypot(exitSpeed,vy);
        return {x:exitSpeed*t,y,vx:exitSpeed,vy,speed,kinetic:mass*speed**2/2,gravitational:mass*g*y,dissipated:elapsed<0?0:loss};
      }};
    },
  },
  spring_rebound_scaled: {
    title:"已知反弹高度的平抛（无量纲）",
    assumption:"原题只给符号。以反弹高度 h、离台速率 v₀=√(2Eₚ/m)、时间 T=√(2h/g) 定标。横坐标除以 v₀T，纵坐标除以 h；各轴使用各自单位。首次触地时竖直速度反向，切向速度保持。",
    timeUnit:"T",
    fields:{restitution:parameter("地面竖直恢复系数","",0.001,1)},
    metrics:{x:metric("水平距离","v₀T"),y:metric("高度","h"),vx:metric("水平速度","v₀"),vy:metric("竖直速度","gT")},
    solve({restitution}) {
      const hitTime=1/restitution, end=hitTime+2, reboundPeak=hitTime+1;
      const observables={launchHeight:hitTime**2,firstRange:hitTime,exitSpeed:1,hitTime,reboundPeak};
      return {end,...observables,observables,timeLabel:"时间 t/T",position:["x","y"],events:[
        {t:0,label:"离台"},{t:hitTime,label:"首次触地反弹"},{t:reboundPeak,label:"反弹最高点"},{t:end,label:"再次触地"},
      ],at(t) {
        const elapsed=t-hitTime;
        return {x:t,y:Math.max(0,elapsed<0 ? hitTime*hitTime-t*t : 2*elapsed-elapsed*elapsed),vx:1,vy:elapsed<0 ? -t : 1-elapsed};
      }};
    },
  },
  induction_same_landing: {
    title:"双棒同落点：由落点反推导轨上的运动",
    assumption:"金属 P 初静止，绝缘 Q 以 v₀ 从左侧追碰，弹性碰撞后各水平离开同一桌沿。两棒从同高度落在同一点。金属棒 P 在轨时与 U 形导轨组成闭合回路，离轨后回路断开，电流归零。取 τ=mR/(B²ℓ²)，速度以 v₀、位置以 v₀τ、时间以 τ 计。轨端标记保留各棒离轨读数。",
    timeUnit:"τ",
    fields:{
      massRatio:parameter("质量比 mQ/mP","",0.01,100),
      fieldSign:{...parameter("磁场方向（相对轨道平面，+1 出 / −1 入）","",-1,1),values:[-1,1]},
    },
    metrics:{
      px:metric("P 在轨位置","v₀τ"),qx:metric("Q 在轨位置","v₀τ"),
      pv:metric("P 水平速度（离轨后保留）","v₀"),qv:metric("Q 水平速度","v₀"),
      emf:metric("顺时针电动势","|B|ℓv₀"),current:metric("顺时针电流","|B|ℓv₀/R"),
      force:metric("向右安培力","mv₀/τ"),heat:metric("累计焦耳热","mv₀²"),
    },
    solve({massRatio,fieldSign}) {
      if (!(massRatio>1)) throw Error("这组质量无法使弹性碰撞后的 Q 向右离轨。请核对同落点条件和两棒质量。");
      if (![1,-1].includes(fieldSign)) throw Error("请确认磁场相对轨道平面朝外（+1）或朝内（−1）。");
      const pAfter=2*massRatio/(1+massRatio), qAfter=(massRatio-1)/(massRatio+1);
      // Equal time of flight from the same edge requires equal exit speeds.
      // In units of v0*tau the distance is pAfter - qAfter = 1.
      const leaveP=Math.log(pAfter/qAfter), leaveQ=1/qAfter;
      const observables={pAfter,qAfter,pExit:qAfter,railDistance:1,leaveP,leaveQ,heat:(pAfter-qAfter)*(pAfter+qAfter)/2};
      return {end:leaveQ,timeLabel:"碰后时间 t/τ",events:[{t:0,label:"弹性碰撞后"},{t:leaveP,label:"P 离轨"},{t:leaveQ,label:"Q 离轨"}],
        timeAtRailPosition(rod, distance) {
          const x=Math.min(1,Math.max(0,distance));
          return rod==="p" ? -Math.log1p(-x/pAfter) : x/qAfter;
        },
        observables,position:["px","track1","qx","track2"],at(t) {
          const onRail=t<leaveP, speed=onRail?pAfter*Math.exp(-t):qAfter;
          return {px:onRail?-pAfter*Math.expm1(-t):1,qx:Math.min(1,qAfter*t),track1:0,track2:0,pv:speed,qv:qAfter,
            emf:onRail?fieldSign*speed:0,current:onRail?fieldSign*speed:0,force:onRail?-speed:0,heat:(pAfter-speed)*(pAfter+speed)/2};
        }};
    },
  },
  magnetic_cylinder: {
    title:"匀强磁场中的粒子与光滑圆筒",
    assumption:"小孔 P 位于右端 (R,0)。粒子在横截面内运动，从指向圆心的方向朝 +y 偏转入射角。B>0 出纸面。碰壁只反射法向速度，回到理想点孔时出射。显示段数控制观察窗口。",
    fields:{
      radius:parameter("筒半径 R","m",0.001,50), mass:parameter("粒子质量","kg",1e-31,100),
      charge:parameter("带符号电荷","C",-100,100), field:parameter("磁感应强度","T",-100,100), speed:parameter("初速","m/s",0.000001,1e7),
      entryAngle:{...parameter("相对向心方向的入射角","°",-85,85), defaultValue:0},
      arcs:{...parameter("最多显示的运动段数","",1,48),defaultValue:8,integer:true},
    },
    metrics:{x:metric("水平坐标","m"),y:metric("竖直坐标","m"),vx:metric("水平速度","m/s"),vy:metric("竖直速度","m/s"),
      speed:metric("速率","m/s"),radial:metric("径向速度（向外为正）","m/s"),tangent:metric("沿逆时针切向的速度","m/s"),collisions:metric("已反射次数","次")},
    solve({radius,mass,charge,field,speed,entryAngle=0,arcs=8}) {
      if (!Number.isInteger(arcs)) throw Error("显示运动段数需要整数。");
      const omega=charge*field/mass, entry=entryAngle*Math.PI/180;
      const ux=-speed*Math.cos(entry), uy=speed*Math.sin(entry);
      // Solve |r(t)|²=R² at the next wall crossing. atan2 chooses the long arc when necessary.
      const phase=2*Math.atan2(radius*Math.abs(omega)*Math.cos(entry),speed+radius*omega*Math.sin(entry));
      const duration=omega===0 ? -2*radius*ux/(speed*speed) : phase/Math.abs(omega);
      function flight(t) {
        const s=omega*t, sinc=s?Math.sin(s)/s:1, cosc=s?2*Math.sin(s/2)**2/s:0;
        return {x:radius+t*(ux*sinc+uy*cosc),y:t*(uy*sinc-ux*cosc),
          vx:ux*Math.cos(s)+uy*Math.sin(s),vy:uy*Math.cos(s)-ux*Math.sin(s)};
      }
      const wall=flight(duration), step=Math.atan2(wall.y,wall.x);
      if (Math.abs(step)<1e-12) throw Error("相邻碰壁点在当前尺度下无法分辨。请换用与轨道半径相当的长度单位或参数。");
      let count=arcs, exit=false;
      const events=[{t:0,label:"从 P 入筒"}];
      for(let i=1;i<=arcs;i++){
        const angle=i*step;
        // Only a full turn (or multiple) returns to an ideal point hole.
        exit=Math.abs(angle)>Math.PI && Math.abs(Math.atan2(Math.sin(angle),Math.cos(angle)))<1e-10;
        events.push({t:duration*i,label:exit?"从 P 出筒":"碰壁 "+i+" 次"});
        if(exit){count=i;break;}
      }
      const end=count*duration;
      return {end,events,position:["x","y"],boundary:{shape:"circle",x:0,y:0,radius},
        observables:{arcTime:duration,wallAngle:step*180/Math.PI,reflections:count-(exit?1:0),exited:exit}, at(t){
          let index=Math.min(count,Math.floor(t/duration));
          // Match analytical wall times exactly, including values rounded slightly downward by division.
          if(index<count && t>=(index+1)*duration) index++;
          const through=exit && index===count;
          const seg=through ? count-1 : index;
          const local=flight(through?duration:Math.max(0,t-seg*duration));
          const theta=seg*step, c=Math.cos(theta), s=Math.sin(theta);
          const x=c*local.x-s*local.y,y=s*local.x+c*local.y,vx=c*local.vx-s*local.vy,vy=s*local.vx+c*local.vy;
          const r=Math.hypot(x,y);
          return {x,y,vx,vy,speed,radial:r>radius*1e-13?(x*vx+y*vy)/r:null,
            tangent:r>radius*1e-13?(x*vy-y*vx)/r:null,collisions:index-(through?1:0)};
        }};
    },
  },
  lamp_meter: {
    title:"小灯泡的伏安特性与电表接法",
    assumption:"使用题图或实测的 U–I 点，在相邻采样点之间线性插值。外接时 A 读灯电流与 V 支路电流之和；内接时 V 读灯电压与 A 内阻分压之和。比较两种接法在同一灯泡工作点的示数。",
    fields:{
      ammeter:parameter("电流表内阻","Ω",0,1e4), voltmeter:parameter("电压表内阻","Ω",0.01,1e10),
      sourceWiring:{...parameter("采样接法（0 灯本身、1 A外接、2 A内接）","",0,2),values:[0,1,2]},
      lampVoltage:parameter("所考察的灯端电压","V",0,1000),
    },
    metrics:{
      lampVoltage:metric("灯端电压","V"),lampCurrent:metric("灯的电流","A"),power:metric("灯功率","W"),
      outerV:metric("外接电压表示数","V"),outerI:metric("外接电流表示数","A"),innerV:metric("内接电压表示数","V"),innerI:metric("内接电流表示数","A"),
    },
    solve({ammeter,voltmeter,sourceWiring,lampVoltage},points=[]) {
      if(points.length<2) throw Error("请提供灯泡伏安曲线上至少两个已读出的 [电压 V, 电流 A] 数据点；可先核对坐标轴和电表接法。");
      if(![0,1,2].includes(sourceWiring)) throw Error("请确认这些测量点来自灯泡本身、安培表外接还是安培表内接。");
      const nodes=points.map(([u,i])=>sourceWiring===1?[u,i-u/voltmeter]:sourceWiring===2?[u-ammeter*i,i]:[u,i])
        .sort(([a],[b])=>a-b);
      if(nodes.some(([u,i],k)=>u<0||i<0||(k&&(u<=nodes[k-1][0]||i<nodes[k-1][1]))))
        throw Error("修正仪表误差后，灯泡的电压须递增、电流须非负且不递减。请核对接点、量程及采样点。");
      const min=nodes[0][0], max=nodes[nodes.length-1][0];
      if(lampVoltage<min || lampVoltage>max) throw Error("所选灯端电压超出图上可读区间 ["+min+", "+max+"] V，请给出更多数据点或选择区间内电压。");
      function reading(u) {
        const j=nodes.findIndex(node=>node[0]>=u);
        const [ub,ib]=nodes[j], [ua,ia]=nodes[Math.max(0,j-1)];
        const i=ub===ua ? ib : ia+(ib-ia)*(u-ua)/(ub-ua);
        return {lampVoltage:u,lampCurrent:i,power:u*i,outerV:u,outerI:i+u/voltmeter,innerV:u+ammeter*i,innerI:i};
      }
      const now=reading(lampVoltage);
      return {end:0,at(){return now;},curveCaption:"电压 / V · 电流 / A（蓝：A 外接；橙：A 内接）",
        lines:[nodes.map(([u,i])=>[u,i+u/voltmeter]),nodes.map(([u,i])=>[u+ammeter*i,i])],
        points:[[now.outerV,now.outerI],[now.innerV,now.innerI]]};
    },
  },
  field_stages: {
    title:"分区电场、漂移与有限磁场",
    assumption:"带电粒子依次进入匀强电场、无场区与垂直纸面的匀强磁场。分区方向默认向右，可按题图改为向下。各区沿边界方向无界，外部无场。忽略重力、辐射和相对论。边界保持速度连续，轨迹相切时不越界。",
    fields:{
      mass:parameter("粒子质量","kg",1e-31,100),charge:parameter("带符号电荷","C",-100,100),
      vx:parameter("沿分区方向的入射速度","m/s",0,1e7),vy:{...parameter("沿边界方向的入射速度","m/s",-1e7,1e7),defaultValue:0},
      ex:parameter("沿分区方向的电场分量","V/m",-1e5,1e5),ey:parameter("沿边界方向的电场分量","V/m",-1e5,1e5),
      eWidth:parameter("电场区宽度","m",0.001,1e4),gap:parameter("无场区宽度","m",0,1e4),
      field:parameter("垂直磁场（出纸面为正）","T",-1e3,1e3),bWidth:parameter("磁场区宽度","m",0.001,1e4),
      duration:parameter("观察时间","s",1e-7,60),
      vertical:{...parameter("分区方向（0 向右，1 向下）","",0,1),values:[0,1],defaultValue:0},
    },
    metrics:{x:metric("水平位置","m"),y:metric("竖直位置","m"),vx:metric("水平速度","m/s"),vy:metric("竖直速度","m/s"),
      speed:metric("速率","m/s"),fx:metric("场力水平分量","N"),fy:metric("场力竖直分量","N"),kinetic:metric("动能","J"),
      work:metric("累计电场功","J"),zone:metric("区域（1 电场，2 磁场，0 无场）","")},
    solve({mass,charge,vx,vy=0,ex,ey,eWidth,gap,field,bWidth,duration,vertical=0}) {
      const ax=charge*ex/mass, ay=charge*ey/mass, omega=charge*field/mass;
      if (vx === 0 && ax < 0) throw Error("入射速度为零时，电场力沿分区的反方向，粒子不能从起始边界进入。请核对入射方向。");
      const magneticStart=eWidth+gap, magneticEnd=magneticStart+bWidth;
      const regions=[{a:-Infinity,b:0,z:0},{a:0,b:eWidth,z:1}];
      if(gap>0) regions.push({a:eWidth,b:magneticStart,z:0});
      regions.push({a:magneticStart,b:magneticEnd,z:2},{a:magneticEnd,b:Infinity,z:0});
      const names=["无场区","电场区","磁场区"];
      let region=1, t0=0;
      let current={x:0,y:0,vx,vy};
      const initialKE=mass*(vx*vx+vy*vy)/2, events=[{t:0,label:"进入电场区"}],segments=[];
      function propagate(s,dt,z) {
        if(z===2 && omega!==0) {
          const u=omega*dt, a=u?Math.sin(u)/u:1, b=u?2*Math.sin(u/2)**2/u:0;
          return {x:s.x+dt*(a*s.vx+b*s.vy),y:s.y+dt*(a*s.vy-b*s.vx),vx:s.vx*Math.cos(u)+s.vy*Math.sin(u),vy:s.vy*Math.cos(u)-s.vx*Math.sin(u)};
        }
        const gx=z===1?ax:0,gy=z===1?ay:0;
        return {x:s.x+s.vx*dt+gx*dt*dt/2,y:s.y+s.vy*dt+gy*dt*dt/2,vx:s.vx+gx*dt,vy:s.vy+gy*dt};
      }
      function nextAt(s,wall,outward,z) {
        if(!Number.isFinite(wall)) return Infinity;
        const dx=wall-s.x, choices=[];
        if(z===2 && omega!==0) {
          // vx sin(u) − vy cos(u) = omega*(wall−x) − vy, with u=omega*t.
          const mag=Math.hypot(s.vx,s.vy);
          if(!mag) return Infinity;
          const arg=(omega*dx-s.vy)/mag;
          if(Math.abs(arg)>1+1e-13) return Infinity;
          const shift=Math.atan2(s.vy,s.vx), a=Math.asin(Math.max(-1,Math.min(1,arg)));
          for(const base of [shift+a,shift+Math.PI-a]) {
            let angle=(Math.sign(omega)*base)%(2*Math.PI);
            if(angle<0)angle+=2*Math.PI;
            const dt=angle/Math.abs(omega);
            if(dt>0) choices.push(dt);
            choices.push((angle+2*Math.PI)/Math.abs(omega));
          }
        } else {
          const g=z===1?ax:0;
          if(!g){if(s.vx)choices.push(dx/s.vx);}
          else {
            const discriminant=s.vx*s.vx+2*g*dx;
            if(discriminant>0){
              const root=Math.sqrt(discriminant);
              const q=-s.vx-(s.vx>=0?root:-root);
              choices.push(q/g, -2*dx/q);
            }
          }
        }
        let best=Infinity;
        for(const dt of choices) {
          if(!(dt>0) || dt>=best)continue;
          const at=propagate(s,dt,z);
          if(at.vx*outward>1e-12*Math.max(1,Math.hypot(at.vx,at.vy)))best=dt;
        }
        return best;
      }
      let electricWork=0;
      while(t0<duration) {
        if(segments.length>=100) throw Error("当前观察时间超过 100 次跨区事件，请缩短时间以清楚显示各次过界。");
        const {a,b,z}=regions[region], left=nextAt(current,a,-1,z), right=nextAt(current,b,1,z);
        const dt=Math.min(left,right), crosses=Number.isFinite(dt)&&dt<=duration-t0;
        const end=crosses?t0+dt:duration;
        if(crosses && !(end>t0)) throw Error("两次跨区时间在当前数值精度下重合，请核对物理单位。");
        segments.push({start:t0,end,z,s:current,work:electricWork});
        if (z === 2 && omega !== 0 && (current.vx || current.vy)) {
          const first = Math.atan2(-current.vx, current.vy) * Math.sign(omega);
          const angle = ((first % Math.PI) + Math.PI) % Math.PI;
          const span = Math.min((end-t0)*Math.abs(omega), 2*Math.PI);
          for (let turn = angle > 1e-12 ? angle : Math.PI; turn < span+1e-12; turn += Math.PI) {
            const interval=turn/Math.abs(omega), point=propagate(current,interval,z);
            const tolerance=1e-9*Math.max(1, b-a, Math.abs(point.x));
            if (Math.abs(point.x-a)<=tolerance || Math.abs(point.x-b)<=tolerance) {
              events.push({t:t0+interval,label:Math.abs(point.x-b)<=tolerance ? "与磁场远端边界相切" : "与磁场近端边界相切"});
            }
          }
        }
        if(!crosses)break;
        const next=propagate(current,dt,z);
        next.x=left<right?a:b;
        if(z===1) electricWork+=charge*(ex*(next.x-current.x)+ey*(next.y-current.y));
        current=next;t0=end;region+=left<right?-1:1;
        events.push({t:t0,label:"进入"+names[regions[region].z]});
        if(t0===duration) segments.push({start:t0,end:t0,z:regions[region].z,s:current,work:electricWork});
      }
      return {end:duration,events,position:["x","y"],vertical:Boolean(vertical),fieldRegions:[{from:0,to:eWidth,kind:"electric"},{from:magneticStart,to:magneticEnd,kind:"magnetic"}],at(t) {
        const seg=segments.findLast(part=>part.start<=t)??segments[0];
        const state=propagate(seg.s,t-seg.start,seg.z),speed=Math.hypot(state.vx,state.vy);
        const fx=seg.z===1?charge*ex:seg.z===2?charge*field*state.vy:0, fy=seg.z===1?charge*ey:seg.z===2?-charge*field*state.vx:0;
        const work=seg.work+(seg.z===1?charge*(ex*(state.x-seg.s.x)+ey*(state.y-seg.s.y)):0);
        const projected = vertical ? {x:state.y,y:-state.x,vx:state.vy,vy:-state.vx,fx:fy,fy:-fx} : {...state,fx,fy};
        return {...projected,speed,kinetic:mass*speed**2/2,work,zone:seg.z};
      },observables:{initialKinetic:initialKE}};
    },
  },
  spring_vertical_track: {
    title:"弹簧释放后进入竖直半圆轨道",
    assumption:"从圆弧底点向右进入光滑的右半圆内侧；轨道只能向圆心推物体。E 为释放前的弹性势能。位置除以 R，速率除以 √(gR)，时间除以 √(R/g)，力除以 mg。演示覆盖返回 B、沿轨到达最高点，或脱轨后抛体上升到最高处。",
    timeUnit:"√(R/g)",
    fields:{energyRatio:parameter("初始弹性势能 E/(mgR)","",0,30)},
    metrics:{x:metric("相对轨道底点的水平位置","R"),y:metric("相对轨道底点的高度","R"),speed:metric("速率","√(gR)"),
      vx:metric("水平速度","√(gR)"),vy:metric("竖直速度","√(gR)"),angle:metric("自底点起的圆心角","°"),
      normal:metric("轨道支持力","mg"),inward:metric("向心加速度","g"),kinetic:metric("动能","mgR"),potential:metric("重力势能","mgR")},
    solve({energyRatio}) {
      const w=2*energyRatio,turn=w<=2, detach=w>2 && w<5;
      const thetaEnd=turn?2*Math.asin(Math.sqrt(w)/2):detach?Math.acos((2-w)/3):Math.PI;
      const releaseHeight=2*Math.sin(thetaEnd/2)**2;
      const releaseSpeed=Math.sqrt(Math.max(0,w-2*releaseHeight));
      const releaseVy=detach?releaseSpeed*Math.sin(thetaEnd):0;
      const maxHeight=releaseHeight+releaseVy**2/2;
      // Use theta=end*(2u-u²) to remove the endpoint singularity at a turning point.
      const thetaAt=u=>thetaEnd*u*(2-u), parts=512, table=[0];
      function speed2(theta) {
        return turn ? Math.max(0,4*Math.sin((thetaEnd+theta)/2)*Math.sin((thetaEnd-theta)/2))
          : Math.max(0,w-4*Math.sin(theta/2)**2);
      }
      function dtdu(u) {
        if(!w) return 0;
        if(u===1) return turn ? Math.sqrt(2*thetaEnd/Math.sin(thetaEnd)) : 0;
        return 2*thetaEnd*(1-u)/Math.sqrt(speed2(thetaAt(u)));
      }
      let previous=dtdu(0);
      for(let i=1;i<=parts;i++) {
        const next=dtdu(i/parts);
        table.push(table[i-1]+(previous+next)/(2*parts));
        previous=next;
      }
      const ascent=table[parts],end=ascent*(turn?2:1)+releaseVy;
      const label=turn?"速度为零后折返":detach?"支持力为零，脱轨":"到达轨道最高点";
      const events=w?[{t:0,label:"从轨道底点入轨"},{t:ascent,label},...(turn?[{t:end,label:"返回轨道底点"}]:detach?[{t:end,label:"脱轨后到达最高处"}]:[])]:[{t:0,label:"静止在轨道底点"}];
      function thetaFromTime(time) {
        if(time<=0)return 0;
        if(time>=ascent)return thetaEnd;
        let lo=0,hi=parts;
        while(hi-lo>1){const mid=(hi+lo)>>1;if(table[mid]<time)lo=mid;else hi=mid;}
        return thetaAt((lo+(time-table[lo])/(table[hi]-table[lo]))/parts);
      }
      return {end,events,timeLabel:"时间 t/√(R/g)",position:["x","y"],observables:{
        energyRatio,criticalEnergy:2.5,topReachable:w>=5,maxAngle:thetaEnd*180/Math.PI,maxHeight,
        topSpeed:w>=5?Math.sqrt(w-4):null,topNormal:w>=5?w-5:null,
        finalCondition:!w?"rest":turn?"return":detach?"detachment":"top",
      },at(t) {
        if(detach&&t>ascent) {
          const dt=Math.min(releaseVy,t-ascent), vx=releaseSpeed*Math.cos(thetaEnd), vy=releaseVy-dt;
          const x=Math.sin(thetaEnd)+vx*dt,y=releaseHeight+releaseVy*dt-dt**2/2;
          const speed=Math.hypot(vx,vy);
          return {x,y,vx,vy,speed,angle:thetaEnd*180/Math.PI,normal:0,inward:null,kinetic:speed**2/2,potential:y,flight:true};
        }
        const down=turn&&t>ascent,theta=thetaFromTime(down?end-t:t),v2=speed2(theta),speed=Math.sqrt(v2),v=down?-speed:speed;
        const x=Math.sin(theta),y=2*Math.sin(theta/2)**2;
        return {x,y,vx:v*Math.cos(theta),vy:v*Math.sin(theta),speed,angle:theta*180/Math.PI,
          normal:Math.max(0,v2+Math.cos(theta)),inward:v2,kinetic:v2/2,potential:y};
      }};
    },
  },
  water_jet: {
    title:"由水柱落点反推管口流速与流量",
    assumption:"水从水平放置、满管且截面流速均匀的管口喷出，在空气中平抛，忽略阻力与水柱截面尺寸。坐标以管口正下方的水面点为原点。",
    fields:{height:parameter("管口至水面落差 h","m",0.0001,1000),range:parameter("水平射程 d","m",0.0001,1000),
      area:parameter("有效出水截面积 S","m²",1e-9,100),direction:{...parameter("出水朝向（向右+1 / 向左−1）","",-1,1),values:[-1,1],defaultValue:1},g:gravity},
    metrics:{x:metric("水平位置","m"),y:metric("距水面高度","m"),vx:metric("水平速度","m/s"),vy:metric("竖直速度","m/s"),
      speed:metric("出口速率","m/s"),flow:metric("体积流量","m³/s")},
    solve({height,range,area,direction=1,g=defaultGravity}) {
      const end=Math.sqrt(2*height/g),speed=range/end,flow=area*speed;
      return {end,position:["x","y"],events:[{t:0,label:"离开管口"},{t:end,label:"到达水面"}],observables:{flightTime:end,exitSpeed:speed,flow},at(t){
        return {x:direction*speed*t,y:Math.max(0,height-g*t*t/2),vx:direction*speed,vy:-g*t,speed,flow};
      }};
    },
  },
  water_jet_scaled: {
    title:"水平水柱的落点与流量（符号尺度）",
    assumption:"原题若只给符号，取 T=√(2h/g)、V=d/T、Q₀=SV。以原射程 d 与落差 h 为横、纵尺度，滑块调的是相对原题的倍数。水平放置、满管、稳定流出，水滴做平抛。",
    timeUnit:"T",
    fields:{heightRatio:{...parameter("落差 / 原落差","",0.05,8),defaultValue:1},rangeRatio:{...parameter("射程 / 原射程","",0.05,8),defaultValue:1},
      areaRatio:{...parameter("截面积 / 原截面积","",0.05,8),defaultValue:1},direction:{...parameter("出水朝向（向右+1 / 向左−1）","",-1,1),values:[-1,1],defaultValue:1}},
    metrics:{x:metric("水平位置","d"),y:metric("距水面高度","h"),vx:metric("水平速度","V"),vy:metric("竖直速度","h/T"),speed:metric("出口速率","V"),flow:metric("体积流量","Q₀")},
    solve({heightRatio=1,rangeRatio=1,areaRatio=1,direction=1}) {
      const end=Math.sqrt(heightRatio),speed=rangeRatio/end,flow=areaRatio*speed;
      return {end,timeLabel:"时间 t/T",position:["x","y"],events:[{t:0,label:"离开管口"},{t:end,label:"到达水面"}],observables:{flightTime:end,exitSpeed:speed,flow},at(t){
        return {x:direction*speed*t,y:Math.max(0,heightRatio-t*t),vx:direction*speed,vy:-2*t,speed,flow};
      }};
    },
  },
  wave: {
    title: "简谐行波", assumption: "一维无衰减正弦横波沿 +x 传播。轨迹图是固定观察点的时间曲线。",
    fields: { amplitude: parameter("振幅","m",0,2), wavelength: parameter("波长","m",0.05,20), frequency: parameter("频率","Hz",0.05,10), x: parameter("观察点","m",0,20) },
    metrics: { displacement: metric("观察点位移","m"), particleVelocity: metric("质点速度","m/s"), waveSpeed: metric("波速","m/s") },
    solve({ amplitude,wavelength,frequency,x }) {
      const omega=2*Math.PI*frequency;
      return { end: 2/frequency, at(t) {
        const phase=2*Math.PI*x/wavelength-omega*t;
        return { displacement: amplitude*Math.sin(phase), particleVelocity:-omega*amplitude*Math.cos(phase), waveSpeed:wavelength*frequency };
      }, profile(t) { return Array.from({length:121},(_,i)=>[i*wavelength/60, amplitude*Math.sin(2*Math.PI*i/60-omega*t)]); } };
    },
  },
  refraction: {
    title: "折射与全反射", assumption: "平直界面。入射角、反射角及折射角由法线量起。",
    fields: { n1: parameter("入射侧折射率","",1,4), n2: parameter("透射侧折射率","",1,4), angle: parameter("入射角","°",0,89.99) },
    metrics: { reflection: metric("反射角","°"), refraction: metric("折射角","°"), critical: metric("临界角","°") },
    solve({n1,n2,angle}) {
      const deg=Math.PI/180, sine=n1/n2*Math.sin(angle*deg);
      const refracted=sine>1+1e-12 ? null : (Math.abs(sine-1)<=1e-12 ? 90 : Math.asin(sine)/deg);
      return { end:0, at(){return { reflection:angle, refraction:refracted, critical:n1>n2 ? Math.asin(n2/n1)/deg : null };},
        lines: [[[-Math.sin(angle*deg),Math.cos(angle*deg)],[0,0]],[[0,0],[Math.sin(angle*deg),Math.cos(angle*deg)]],
          ...(refracted===null ? [] : [[[0,0],[Math.sin(refracted*deg),-Math.cos(refracted*deg)]]])] };
    },
  },
  gas: {
    title: "理想气体的等温与绝热过程", assumption: "从同一初态出发，准静态过程。绝热指数在模拟范围内固定。",
    fields: { pressure: parameter("初始压强","Pa",100,1e6), volume: parameter("初始体积","m³",0.001,2), ratio: parameter("末体积 / 初体积","",0.2,4), gamma: parameter("绝热指数","",1.01,2) },
    metrics: { volume: metric("体积","m³"), isothermal: metric("等温压强","Pa"), adiabatic: metric("绝热压强","Pa") },
    solve({pressure,volume,ratio,gamma}) {
      return { end:1, at(t) {
        const v=volume*(1+(ratio-1)*t);
        return { volume:v,isothermal:pressure*volume/v,adiabatic:pressure*(volume/v)**gamma };
      }, compare:["volume","isothermal","adiabatic"], timeLabel:"过程进度（0–1）" };
    },
  },
  photoelectric: {
    title: "光电效应", assumption: "采用爱因斯坦光电方程，忽略接触电势。逸出功以 eV 输入。",
    fields: opticalInputs(["work","frequency"]),
    metrics: { threshold: metric("截止频率","Hz"), photon:metric("光子能量","eV"), energy: metric("最大初动能","eV"), stopping: metric("遏止电压","V"), collected:metric("可到达收集极（1 是）","") },
    solve(p) {
      const {threshold,photon,energy,stopping,arrival}=readLight(p);
      return { end:0, at(){return { threshold,photon,energy,stopping,collected:Number(arrival) };},
        lines:[[[threshold/1e14,0],[Math.max(threshold/1e14,p.frequency),energy??0]]] };
    },
  },
  spring_launch: {
    title: "弹簧释能与离台平抛",
    assumption: "弹簧在光滑水平台面上释放，压缩段终点正好是台边。弹簧质量、空气阻力和转动忽略。",
    fields: {
      mass: parameter("滑块质量","kg",0.01,50),
      stiffness: parameter("弹簧劲度系数","N/m",0.1,5000),
      compression: parameter("初始压缩量","m",0,2),
      height: parameter("台面高度","m",0,50),
      g: gravity,
    },
    metrics: {
      x: metric("相对台边的位置","m"), y: metric("高度","m"),
      vx: metric("水平速度","m/s"), vy: metric("竖直速度","m/s"),
      elastic: metric("弹性势能","J"), kinetic: metric("动能","J"),
      gravitational: metric("重力势能","J"), total: metric("机械能","J"),
    },
    solve({mass,stiffness,compression,height,g=defaultGravity}) {
      const omega = Math.sqrt(stiffness/mass);
      const total = stiffness*compression**2/2 + mass*g*height;
      if (!compression) return { end:0, events:[], position:["x","y"], at() {
        return {x:0,y:height,vx:0,vy:0,elastic:0,kinetic:0,gravitational:total,total};
      } };
      const launch = Math.PI/(2*omega);
      const flight = Math.sqrt(2*height/g);
      const end = launch+flight;
      return { end, position:["x","y"], events:[
        {t:0,label:"释放"}, {t:launch,label:"离台"}, {t:end,label:"落地"},
      ], at(t) {
        const supported = t<launch;
        const elapsed = Math.max(0,t-launch);
        const x = supported ? -compression*Math.cos(omega*t) : compression*omega*elapsed;
        const y = supported ? height : Math.max(0,height-g*elapsed**2/2);
        const vx = compression*omega*(supported ? Math.sin(omega*t) : 1);
        const vy = -g*elapsed;
        return {x,y,vx,vy,elastic:supported ? stiffness*x*x/2 : 0,
          kinetic:mass*(vx*vx+vy*vy)/2,gravitational:mass*g*y,total};
      } };
    },
  },
  double_slit: {
    title: "双缝干涉",
    assumption: "等宽狭缝，采用远场近轴近似。给定缝宽时计入单缝衍射包络，否则按理想窄缝处理。相对光强以同条件下未标记双缝的中央为 1。",
    fields: opticalInputs(["wavelength","separation","distance"]),
    metrics:{spacing:metric("干涉条纹间距","mm"),intensity:metric("相对光强",""),firstZero:metric("衍射第一暗纹距中心","mm")},
    solve(p) {
      const {separation,distance,marked,blocked,slitWidth}=p;
      if(slitWidth>=separation)throw Error("单缝宽度必须小于两缝中心间距。");
      if(blocked&&marked)throw Error("请分开观察遮缝和两条路径的标记。");
      const {spacing,firstZero,intensity}=readLight(p);
      const extent = Math.min(5*spacing,50*distance);
      const intensityAt = x => slitIntensity(x,spacing,firstZero,marked,blocked);
      return {end:0,at(){return {...(!blocked&&!marked&&{spacing}),intensity,...(firstZero&&{firstZero})};}, intensityAt, lines:[
        Array.from({length:241},(_,i)=>{
          const x = extent*(i/120-1);
          return [x,intensityAt(x)];
        }),
      ]};
    },
  },
  stress_optics: {
    title:"透明薄片在偏振光下的颜色",
    assumption:"理想线偏振器之间放双折射薄片，起偏器轴为 0°，通过起偏器后的各色光强归一为 1。用三种波长示意，不反推实际应力或颜色。",
    fields:{axis:parameter("薄片主轴","°",0,180),analyzer:parameter("检偏器方向","°",0,180),
      retardation:parameter("光程差","nm",0,2000)},
    metrics:{red:metric("650 nm 透射比",""),green:metric("530 nm 透射比",""),blue:metric("460 nm 透射比","")},
    solve(parameters){return {end:0,at(){return stressReading(parameters);}};},
  },
  polarization: {
    title: "偏振片与马吕斯定律",
    assumption: "线偏振光入射理想检偏器。夹角从入射偏振方向量起，忽略检偏器的额外损耗。",
    fields: {
      angle: parameter("偏振方向夹角","°",0,360),
      intensity: parameter("入射光强","W/m²",0,1000),
    },
    metrics: {
      transmitted: metric("透射光强","W/m²"),
      minimaSpacing: metric("非零入射时的相邻极小间隔","°"),
    },
    solve({angle,intensity}) {
      const atAngle = degrees => degrees%180===90 ? 0 : intensity*Math.cos(degrees*Math.PI/180)**2;
      const transmitted = atAngle(angle);
      return {end:0,at(){return {transmitted,minimaSpacing:intensity ? 180 : null};},
        intensityAt:atAngle, points:[[angle,transmitted]],lines:[Array.from({length:181},(_,i)=>[2*i,atAngle(2*i)])]};
    },
  },
  piston: {
    title: "绝热活塞的回复力",
    assumption: "活塞初始平衡，外部载荷恒定。正位移使气体膨胀。绝热过程准静态，忽略摩擦。线性近似在平衡位置附近适用。",
    fields: {
      pressure: parameter("平衡压强","Pa",100,1e6),
      volume: parameter("平衡体积","L",0.1,1000),
      area: parameter("活塞面积","cm²",1,1000),
      gamma: parameter("绝热指数","",1.01,2),
      displacement: parameter("活塞位移","cm",-50,50),
    },
    metrics: {
      volume: metric("气体体积","L"), pressure: metric("气体压强","Pa"),
      force: metric("净回复力","N"), linear: metric("线性近似回复力","N"),
      relativeVolume: metric("体积相对变化","%"),
    },
    solve({pressure,volume,area,gamma,displacement}) {
      const surface = area/10000;
      const equilibrium = volume/1000;
      const at = x => {
        const change = surface*x/100/equilibrium;
        const logRatio = -gamma*Math.log1p(change);
        return {volume:volume*(1+change),pressure:pressure*Math.exp(logRatio),
          force:surface*pressure*Math.expm1(logRatio),
          linear:-surface*pressure*gamma*change,relativeVolume:100*change};
      };
      if (1+surface*displacement/100/equilibrium<=0)
        throw Error("压缩后的气体体积必须大于零，请减小压缩量。");
      const span = Math.max(Math.abs(displacement),Math.min(1,25*equilibrium/surface));
      const low = Math.max(-span, Math.min(displacement,-50*equilibrium/surface));
      const grid = Array.from({length:121},(_,i)=>low+(span-low)*i/120);
      const point = at(displacement);
      return {end:0,at(){return point;}, atDisplacement:at, points:[[displacement,point.force]],
        lines:["force","linear"].map(key=>grid.map(x=>[x,at(x)[key]]))};
    },
  },
  experiment: {
    title: "传感器数据与线性拟合", assumption: "使用带截距的普通最小二乘。t 与 x 分别用 s 与 m，样点等权。",
    fields: {}, metrics:{slope:metric("斜率","m/s"), intercept:metric("截距","m"), rmse:metric("残差均方根","m")},
    solve(_parameters,points) {
      if (points.length<2) throw Error("请提供至少两个含时间和位置的实测点。");
      const mean=(i)=>points.reduce((sum,p)=>sum+p[i],0)/points.length;
      const tx=mean(0), xy=mean(1);
      const variance=points.reduce((sum,[t])=>sum+(t-tx)**2,0);
      if (!variance) throw Error("请提供至少两个不同时间的采样点。");
      const slope=points.reduce((sum,[t,x])=>sum+(t-tx)*(x-xy),0)/variance;
      const intercept=xy-slope*tx;
      const residuals=points.map(([t,x])=>x-(intercept+slope*t));
      const rmse=Math.sqrt(residuals.reduce((sum,r)=>sum+r*r,0)/points.length);
      const times=points.map(([t])=>t), limits=[Math.min(...times),Math.max(...times)];
      return { end:0, at(){return {slope,intercept,rmse};}, points, residuals,
        lines:[limits.map(t=>[t,intercept+slope*t])] };
    },
  },
};
