const defaultGravity = 9.8;
const metric = (label, unit) => ({ label, unit });
const parameter = (label, unit, min, max) => ({ label, unit, min, max });

const gravity = { ...parameter("重力加速度 g","m/s²",0.01,100), defaultValue: defaultGravity };

// Solvers also run inside the offline canvas. All inputs and outputs use SI units.
export const models = {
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
    fields: { mass: parameter("质量","kg",0.01,10), charge: parameter("电荷","C",-10,10), field: parameter("磁感应强度","T",-10,10), speed: parameter("初速","m/s",0,30) },
    metrics: { x: metric("x","m"), y: metric("y","m"), vx: metric("水平速度","m/s"), vy: metric("竖直速度","m/s"), speed: metric("速率","m/s") },
    solve({ mass, charge, field, speed }) {
      const w = charge*field/mass;
      const end = w ? Math.min(5,2*Math.PI/Math.abs(w)) : 5;
      return { end, at(t) {
        const a = w*t;
        return { x: a ? speed*t*Math.sin(a)/a : speed*t, y: a ? -2*speed*t*Math.sin(a/2)**2/a : 0, vx: speed*Math.cos(a), vy: -speed*Math.sin(a), speed };
      }, position: ["x","y"] };
    },
  },
  circuit: {
    title: "分支电路与仪表", assumption: "电源含内阻。总开关串接电源与两条并联电阻支路。电压表并接两端，电流表串入支路一。",
    fields: { voltage: parameter("电动势","V",0,100), sourceResistance: parameter("电源内阻","Ω",0,100), r1: parameter("支路一电阻","Ω",0.01,1000), r2: parameter("支路二电阻","Ω",0.01,1000), ammeter: parameter("电流表内阻","Ω",0,100), voltmeter: parameter("电压表内阻","Ω",0.01,100000), closed: parameter("开关（0 断 / 1 通）","",0,1) },
    metrics: { terminal: metric("负载端电压","V"), i1: metric("支路一电流","A"), i2: metric("支路二电流","A"), meter: metric("电压表支路电流","A"), total: metric("总电流","A") },
    solve({ voltage, sourceResistance, r1, r2, ammeter, voltmeter, closed }) {
      const conductance = 1/(r1+ammeter)+1/r2+1/voltmeter;
      const terminal = closed ? voltage/(1+sourceResistance*conductance) : 0;
      return { end: 0, at() { return { terminal, i1: terminal/(r1+ammeter), i2: terminal/r2, meter: terminal/voltmeter, total: terminal*conductance }; } };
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
    fields: { work: parameter("逸出功","eV",0.1,10), frequency: parameter("光频率（单位 10¹⁴ Hz）","",0,50) },
    metrics: { threshold: metric("截止频率","Hz"), energy: metric("最大初动能","eV"), stopping: metric("遏止电压","V") },
    solve({work,frequency}) {
      const h=6.62607015e-34/1.602176634e-19;
      const energy=h*frequency*1e14-work;
      return { end:0, at(){return { threshold:work/h,energy:energy>=0?energy:null,stopping:energy>=0?energy:null };},
        lines:[[[work/h/1e14,0],[Math.max(work/h/1e14,frequency),Math.max(0,energy)]]] };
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
    assumption: "理想等强窄缝，采用小角度近似，忽略单缝衍射包络。光强以中央亮纹为 1。",
    fields: {
      wavelength: parameter("波长","nm",380,780),
      separation: parameter("双缝间距","mm",0.01,10),
      distance: parameter("屏到双缝距离","m",0.1,20),
    },
    metrics: { spacing: metric("相邻亮纹间距","mm") },
    solve({wavelength,separation,distance}) {
      const spacing = wavelength*1e-3*distance/separation;
      const extent = Math.min(5*spacing,50*distance);
      const intensityAt = x => Math.cos(Math.PI*x/spacing)**2;
      return {end:0,at(){return {spacing};}, intensityAt, lines:[
        Array.from({length:241},(_,i)=>{
          const x = extent*(i/120-1);
          return [x,intensityAt(x)];
        }),
      ]};
    },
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
