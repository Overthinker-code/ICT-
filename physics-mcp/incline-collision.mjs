// Exact explanation for the subclass where the upper block comes to rest
// after each elastic impact, while the other returns from a lossless wall.
function impactRatios(r) {
  const backward = (r - 1)/(r + 1), forward = 2/(r + 1);
  const ratio = backward**2 - forward**2/2;
  if (!(ratio > 0 && ratio < 1)) return null;
  const threshold = (backward + forward/2 + Math.sqrt(ratio))/2;
  return { backward, forward, ratio, minimum: Math.max(0, (threshold**2 - backward**2)/2) };
}

// The symbolic problem provides ratios and inequalities. Normalize the
// drawing's scales only after all the initial conditions are present.
export function symbolicInclineRig(statement) {
  const source=(statement ?? "").normalize("NFKC").replace(/[\s$\\]/g,"");
  const masses=/([A-Z])[、,和与及]([A-Z])(?:两)?物块.{0,5}质量分别为(\d+(?:\.\d+)?)?m[、,和与及](\d+(?:\.\d+)?)?m/.exec(source);
  if (!masses || !/斜面/.test(source) || !/挡板/.test(source) || !/弹性碰撞/.test(source) ||
      !/均可视作质点|均可看成质点/.test(source) || !/速度减为零之前.{0,24}不会.{0,12}碰撞/.test(source) ||
      !/弹性挡板|挡板.{0,20}无动能损失/.test(source) || !/v_?[0₀]/.test(source)) return null;
  const [,p,q,pMass,qMass]=masses;
  const hasMeasuredScale=/\d+(?:\.\d+)?(?:kg|m\/s)|倾角(?:为|等于|=)\d|挡板.{0,10}距离(?:为|等于|=)\d/.test(source);
  if (hasMeasuredScale || !new RegExp(p+"与斜面间无摩擦").test(source) ||
      !new RegExp(q+"静止").test(source) ||
      !new RegExp(q+"与斜面间的动摩擦因数等于tan").test(source)) return null;
  const massRatio=Number(qMass ?? 1)/Number(pMass ?? 1);
  const ratios=impactRatios(massRatio);
  if (!ratios || massRatio<=1 || massRatio>1000) return null;
  const gap=Math.max(.1,1.6*ratios.minimum);
  const parameters={ gap, frictionQ:1 };
  const rig={
    title:"斜面上的挡板反弹与连续碰撞",duration:8,scale:"slope",
    controls:{
      gap:{label:"A 到挡板的距离",min:.003,max:Math.max(1,gap*2),unit:"v₀²/(g sinθ)"},
      frictionQ:{label:q+" 的摩擦力与沿斜面重力分力之比",min:0,max:2},
    },
    bodies:[
      {id:p,mass:1,position:"gap",velocity:1,frictionRatio:0},
      {id:q,mass:massRatio,position:"gap",velocity:0,frictionRatio:"frictionQ"},
    ],
    incline:{angle:30,gravity:2},
    walls:{left:0,restitution:1},
    collision:{restitution:1},
  };
  return {rig,parameters};
}

export function repeatedIncline(result) {
  const { incline, bodies, initialMotion, left, right, pairE, wallE, springs, zones, baseAcceleration, slopeAcceleration: a } = result;
  if (!incline || bodies.length !== 2 || pairE !== 1 || wallE !== 1 ||
      !Number.isFinite(left) || Number.isFinite(right) || springs.length || zones.length || Math.abs(baseAcceleration + a) > 1e-8) return null;
  const [p, q] = bodies, [sp, sq] = initialMotion;
  if (p.radius || q.radius || p.frictionRatio !== 0 || q.frictionRatio !== 1 ||
      Math.abs(sp.x - sq.x) > 1e-8 || sp.v <= 0 || Math.abs(sq.v) > 1e-8 || q.mass <= p.mass) return null;
  const r = q.mass / p.mass;
  const rates=impactRatios(r);
  if (!rates) return null;
  const {backward,forward,ratio,minimum}=rates;
  const minimumGap = minimum * sp.v**2/a;
  const gap = sp.x - left, firstRise = forward**2 * sp.v**2/(4*incline.gravity);
  return { r, backward, forward, ratio, firstRise, totalRise: firstRise/(1-ratio), minimumGap, gap,
    afterFirstP: -backward*sp.v, afterFirstQ: forward*sp.v, staysUntilStop: gap+1e-9>=minimumGap };
}

export function explainRepeatedIncline({ r, backward, forward, ratio, firstRise, totalRise, minimumGap, gap, staysUntilStop }, normalized = false) {
  const fmt = n => Number(n.toPrecision(5));
  const u = "\\frac{v_0^2}{g\\sin\\theta}";
  const unit=normalized ? `$${u}$` : "m";
  return [
    "### 先看首次碰撞",
    `画布沿斜面向上取正。设质量比 $r=m_Q/m_P$，本次为 $r=${fmt(r)}$。弹性碰撞给出 $p=(r-1)/(r+1)$、$q=2/(r+1)$。若碰前 $P$ 的速度为 $v_0$，碰后 $P$ 向下、速度大小 ${fmt(backward)} $v_0$，$Q$ 向上、速度大小 ${fmt(forward)} $v_0$。`,
    "### Q 的逐次上升",
    `记第 $n$ 次碰前的 $P$ 速率为 $u_n$。上滑的 $Q$ 同时受重力分力和摩擦，减速度为 $2g\\sin\\theta$，因此 $h_n=q^2u_n^2/(4g)$。$P$ 经挡板反弹时不损失能量。若 $Q$ 先停再碰，$u_{n+1}^2=(p^2-q^2/2)u_n^2$，这里递推比为 ${fmt(ratio)}，总升高是 $h_1/(1-p^2+q^2/2)$。按当前参数，第一次升高约 ${fmt(firstRise)} ${unit}，总升高约 ${fmt(totalRise)} ${unit}。`,
    "### 挡板离 A 至少多远",
    `取 $a=g\\sin\\theta$，$Q$ 停下需 $qv_0/(2a)$。令 $Wv_0$ 为 $P$ 撞挡板时的速率。回程上滑的时间为 $[p+q/2-W]v_0/a$。把此时 $P$ 的位置与 $Q$ 停下的位置相等，解得 $W=(p+q/2+\\sqrt{p^2-q^2/2})/2$。最小距离为 $(W^2-p^2)/2$ 乘以 $${u}$。逐次碰撞的初速度下降，且碰撞位置越来越远，首次条件最紧。`,
    `当前演示参数下，最小距离约 **${fmt(minimumGap)} ${unit}**，实际画布距离为 ${fmt(gap)} ${unit}。${staysUntilStop?"满足 Q 先停下的条件。":"Q 可能来不及完全停下，上一节的逐次递推在这组参数下不适用。"}`,
    "点击讲解步骤可跳到对应的碰撞、停下与反弹事件。调参后再点步骤，会按新的事件时刻定位。",
  ].join("\n\n");
}
