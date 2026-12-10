import { models } from "./models.mjs";

const display = n => Number(n.toPrecision(8));
function sampleNumbers(seed) {
  let value = 2166136261;
  for (const ch of String(seed ?? 0)) value = Math.imul(value ^ ch.codePointAt(0), 16777619) >>> 0;
  return options => {
    value = (Math.imul(value,1664525) + 1013904223) >>> 0;
    return options[Math.floor(value / 4294967296 * options.length)];
  };
}
function task(topic,method,prompt,answer,unit="",steps) {
  return {topic,method,prompt,answer:unit?display(answer)+" "+unit:display(answer),tolerance:unit?0.002:0,
    answerPolicy:unit?"exact-unit":"auto",...(steps?{steps}:{})};
}
function step(id,method,prompt,number,unit) {
  return {id,method,prompt,answer:display(number)+" "+unit,answerPolicy:"exact-unit",tolerance:0.002};
}
function reboundCoefficient(text) {
  const normalized=text.normalize("NFKC").replace(/\\(?:d|t)?frac\s*\{(\d+)\}\s*\{(\d+)\}/g,"$1/$2").replace(/\s+/g,"");
  if (/五分之四/.test(normalized)) return 0.8;
  const around=normalized.match(/(?:恢复系数|碰撞前瞬间的|竖直分速度(?:大小)?(?:变为|为|是)(?:原来的)?)[^。；，]{0,10}?(\d+\/\d+|0\.\d+|\d+%)/);
  const explicit=around?.[1] ?? normalized.match(/(?:^|[^\d])([1-9]\/[1-9])(?=倍|。|，|\.|竖直|小球)/)?.[1];
  if(!explicit) return undefined;
  const [a,b]=explicit.replace("%","").split("/");
  const result=Number(a)/(b?Number(b):explicit.endsWith("%")?100:1);
  return result>0 && result<=1 ? result : undefined;
}
function reboundProblem(text,pick) {
  // Set the rebound height from the chosen coefficient, then solve the inverse problem independently.
  const e=reboundCoefficient(text)??pick([.5,.75,.8]), m=pick([.2,.4,.5,1]), speed=pick([2,3,4,5]), flight=pick([.4,.6,.8,1]);
  const g=10,energy=m*speed**2/2,h=display(e*e*g*flight*flight/2);
  const solution=models.spring_rebound.solve({mass:m,energy,restitution:e,reboundHeight:h,g});
  return task("弹簧释能与平抛反弹","projectile",
    `同类变式。光滑水平桌面上，质量为 ${m} kg 的小球由轻弹簧从静止推出，初始弹性势能为 ${display(energy)} J。离开桌沿后水平抛出。第一次触地时，水平速度保持，竖直速度反向且大小变为碰前的 ${display(e)} 倍。第一次反弹最高处离地 ${h} m。取 g=10 m/s²。求第一次落地点到桌沿正下方的水平距离（单位 m，保留三位小数）。`,
    solution.firstRange,"m",[
      step("exit_speed","energy","先求小球刚离开桌沿的速率（单位 m/s）。",solution.exitSpeed,"m/s"),
      step("launch_height","projectile","利用反弹最高点与恢复系数求桌面离地高度（单位 m）。",solution.launchHeight,"m"),
      step("first_range","projectile","求首次落点到桌沿正下方的水平距离（单位 m）。",solution.firstRange,"m"),
    ]);
}
function inductionProblem(pick) {
  const m=pick([.2,.4,.5,1]), ratio=pick([2,3,4]), speed=pick([1.5,2,3,4]);
  const q=models.induction_same_landing.solve({massRatio:ratio,fieldSign:1}).observables;
  return task("碰撞与电磁制动","energy",
    `同类变式。光滑的水平 U 形导轨处在竖直向上的匀强磁场中。质量为 ${m} kg 的金属棒 P 初静止，质量为 P 的 ${ratio} 倍的绝缘棒 Q 从左侧以 ${speed} m/s 追上 P，两棒发生一次一维弹性碰撞。之后 P 受到电磁制动，Q 匀速运动，两棒从同一高度的轨端水平飞出并落在同一地点。轨道电阻、摩擦和空气阻力忽略。求金属棒在导轨上产生的焦耳热（单位 J，保留三位小数）。`,
    q.heat*m*speed*speed,"J",[
      step("post_collision","energy","先求碰后瞬间金属棒 P 的速率（单位 m/s）。",q.pAfter*speed,"m/s"),
      step("leave_speed","projectile","两棒等高同落点。求金属棒 P 离轨的速率（单位 m/s）。",q.pExit*speed,"m/s"),
      step("joule_heat","energy","求 P 在轨道上产生的焦耳热（单位 J）。",q.heat*m*speed*speed,"J"),
    ]);
}
function cylinderProblem(pick) {
  const [ratio,exact]=pick([[1,"1"],[Math.sqrt(3),"√3"],[1/Math.sqrt(3),"1/√3"]]);
  const sign=pick([1,-1]), result=models.magnetic_cylinder.solve({radius:1,mass:1,charge:sign,field:1,speed:ratio});
  return task("磁场中圆弧与边界反射","field",
    `同类变式。光滑绝缘圆筒内磁场沿筒轴，从横截面右端小孔 P 沿半径朝圆心射入一个${sign>0?"正":"负"}电荷。设筒半径为 R，粒子的回旋半径与 R 的比为 ${exact}。每次碰到内壁，法向速度反向，切向速度保持。首次从 P 射出前，粒子共发生几次筒壁反射？小孔处的出射不计入反射，只填次数。`,
    result.observables.reflections);
}
function slitProblem(pick) {
  const wavelength=pick([400,480,600,650]), separation=pick([.25,.4,.5]),distance=pick([.8,1,1.2,1.5]);
  const result=models.double_slit.solve({wavelength,separation,distance}).at(0);
  return task("双缝干涉条纹间距","units",
    `同类变式。用波长 ${wavelength} nm 的单色光垂直照射间距 ${separation} mm 的两条窄缝。光屏距双缝 ${distance} m。采用近轴近似，求中央附近相邻亮纹的间距（单位 mm，保留三位小数）。`,result.spacing,"mm");
}
function lampProblem(pick) {
  const lampVoltage=pick([3,4.5,6]), lampCurrent=pick([.2,.3,.4,.5]), ammeter=pick([.5,1,1.5,2]);
  const result=models.lamp_meter.solve({lampVoltage,ammeter,voltmeter:6000,sourceWiring:0},[[0,0],[lampVoltage,lampCurrent]]).at(0);
  return task("伏安法与仪表读数","units",
    `同类变式。小灯泡在灯端电压 ${lampVoltage} V 的某工作点实际消耗功率 ${display(lampVoltage*lampCurrent)} W。保持该工作点，将内阻为 ${ammeter} Ω 的电流表串入灯泡支路，电压表跨接在灯泡和电流表串联组合的两端。电压表应读多少（单位 V，保留三位小数）？`, result.innerV,"V");
}
function collisionProblem(pick) {
  const m1=pick([.5,1,1.5]),m2=pick([1,2,3]),u1=pick([2,3,4]),restitution=pick([0,.5,1]);
  const solution=models.collision_1d.solve({m1,m2,u1,u2:0,gap:0,restitution,duration:1});
  return task("一维碰撞","energy",
    `同类变式。取水平向右为正。光滑直轨上质量 ${m1} kg 的滑块 A 以 ${u1} m/s 向右撞上静止的 B，B 质量为 ${m2} kg。两块正碰，恢复系数为 ${restitution}。求碰撞后 A 的带符号速度（单位 m/s，保留三位小数）。`,solution.at(0).v1,"m/s");
}

export function makePhysicsVariant(selection, seed) {
  if (!selection || selection.uncertainty?.length || selection.uncertainties?.length) return null;
  const source=[selection.body,selection.question,selection.conditions,selection.target]
    .flat(2).filter(x=>typeof x==="string").join(" ").normalize("NFKC").replace(/\s+/g,"");
  const pick=sampleNumbers(seed);
  if (/弹[簧黄]|弹性势能/.test(source) && /反弹|弹起|弹回|反跳|碰撞后.*(?:地面|竖直|垂直)/.test(source) && /台|桌|平抛|水平飞出/.test(source))
    return reboundProblem(source,pick);
  if (/导轨/.test(source) && /金属棒|导体棒/.test(source) && /绝缘棒/.test(source) && /同一地点|同一(?:个)?落点|同一点|落在同一处/.test(source))
    return inductionProblem(pick);
  if (/圆筒|圆形容器|圆柱形容器/.test(source) && /磁场/.test(source) && /碰撞|反射|筒壁/.test(source) && /径向|向心|沿.{0,3}半径|圆心|沿PO/i.test(source))
    return cylinderProblem(pick);
  if (/双缝/.test(source) && /干涉|条纹|窄缝/.test(source)) return slitProblem(pick);
  if (/灯泡/.test(source) && /伏安|电流表|电压表/.test(source) && /电流|电压|功率/.test(source)) return lampProblem(pick);
  if (/滑块|小车|木块/.test(source) && /碰撞|正碰|相碰/.test(source) && /光滑|水平|轨道/.test(source)) return collisionProblem(pick);
  return null;
}
