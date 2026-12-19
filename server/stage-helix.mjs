import { fail } from "./experiment-rules.mjs";

export const helixGuide =
  "匀强磁场中仅受磁力的螺旋运动，用 helix:{mass,charge,field,parallel,perpendicular}。直接交题面原值和单位或 SI 数值（kg,C,T,m/s），电量带符号，field、parallel 为沿 +z 的有向分量，perpendicular 为非负大小。纯几何螺线另用 {radius,pitch,period,hand:'cw'|'ccw'}，pitch 是每圈有向轴移，period 以秒计，旋向从 +z 看。不要预填计算结果。";

const tau = 2 * Math.PI;
function requireValue(ok, message) {
  if (!ok) fail("helix", message);
}
const units = {
  mass: {kg:1, g:1e-3, mg:1e-6, μg:1e-9, ng:1e-12, 千克:1, 公斤:1, 克:1e-3, 毫克:1e-6, 微克:1e-9},
  charge: {C:1, mC:1e-3, μC:1e-6, nC:1e-9, pC:1e-12, 库仑:1, 微库仑:1e-6, 毫库仑:1e-3, 纳库仑:1e-9},
  field: {T:1, mT:1e-3, μT:1e-6, nT:1e-9, 特斯拉:1, 毫特斯拉:1e-3, 微特斯拉:1e-6},
  speed: {"m/s":1, "km/s":1000, "cm/s":.01, "mm/s":.001, "km/h":1/3.6, "米/秒":1, "厘米/秒":.01},
};
const dimensions = {mass:"mass",charge:"charge",field:"field",parallel:"speed",perpendicular:"speed"};
const symbols = {mass:"质量", charge:"电荷量", field:"磁感应强度", parallel:"轴向分速度", perpendicular:"垂直分速度"};
const fieldKeys = Object.keys(dimensions);
const geometryKeys = ["radius","pitch","period","hand"];
const number = /[+-]?(?:\d+\.?\d*|\.\d+)(?:[Ee][+-]?\d+)?/;
const unitPattern = Object.values(units).flatMap(o=>Object.keys(o)).sort((a,b)=>b.length-a.length).join("|");
const matches = new RegExp("("+number.source+")\\s*("+unitPattern+")(?![a-zA-Z/])","gu");
function normalize(text) {
  return text.replace(/10([⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻]+)/g, "10^$1").normalize("NFKC")
    // A normalized transcript can have already flattened 10⁻⁶ to 10−6.
    // Only join a signed, adjacent exponent after a multiplication glyph.
    .replace(/([×⋅·]\s*10)([−+-]\d{1,3})(?![\d.])/g,"$1^$2")
    .replace(/[−–]/g, "-").replace(/\\(?:times|cdot)|×|⋅|·/g, "*")
    .replace(/\\(?:mu|micro)\s*|u(?=[gCT]\b)/g,"μ")
    .replace(/\\(?:mathrm|text)\{([^{}]+)\}/g,"$1").replace(/\\[,;!]|[~$]/g," ")
    .replace(/([+-]?(?:\d+\.?\d*|\.\d+))\s*\*\s*10\s*\^\s*\{?\s*([+-]?\d+)\s*\}?/g,"$1e$2")
    .replace(/(?<![\d.])10\s*\^\s*\{?\s*([+-]?\d+)\s*\}?/g,"1e$1")
    .replace(/([kcm]?m)\s*\*?\s*s\s*\^?\s*\{?-1\}?/g,"$1/s")
    .replace(/\s*\/\s*/g,"/").replace(/([+-])\s+(?=\d)/g,"$1");
}
const close = (x,y,scale = 0) => Number.isFinite(x) && Number.isFinite(y) &&
  Math.abs(x-y) <= 1e-9*Math.max(Math.abs(x),Math.abs(y),Math.abs(scale));
function parseSI(key, value) {
  if (typeof value==="number" && Number.isFinite(value)) return value;
  if (typeof value==="string" && value.length<=100) {
    const raw=normalize(value).trim(), hit=[...raw.matchAll(matches)][0];
    if (new RegExp("^"+number.source+"$").test(raw) && Number.isFinite(Number(raw))) return Number(raw);
    if (hit?.[0]===raw) {
      const factor=units[dimensions[key]][hit[2]];
      if (Number.isFinite(factor) && Number.isFinite(Number(hit[1])*factor)) return Number(hit[1])*factor;
    }
  }
  fail("helix",symbols[key]+"必须提供有限的 SI 数值或标明对应单位。");
}

function axisSign(text) {
  const neg=/(?:-\s*z|负\s*z|z(?:\s*轴)?\s*负)/i.test(text);
  const pos=/(?:\+\s*z|正\s*z|z(?:\s*轴)?\s*正)/i.test(text);
  return pos===neg ? 0 : neg ? -1 : 1;
}

// A field direction in its own clause applies to a stated magnitude.
// Do not read the velocity or the viewer's direction as the field axis.
function fieldDirection(text) {
  const signs=new Set();
  for(const part of text.split(/[，,。；;、]/)) {
    const start=part.search(/磁场|磁感应强度|\bB\b/);
    if (start<0 || /视|看|速度|分量|平行|垂直|沿磁场|m\/s/.test(part))continue;
    const sign=axisSign(part.slice(start));
    if (sign)signs.add(sign);
  }
  return signs.size===1 ? [...signs][0] : 0;
}

// Parse only explicit, unique quantities. A standalone speed with no direction
// cannot be used as either of the components. Never infer a missing sign from
// the sign of the other component or the observed sense of rotation.
export function helixQuantities(question) {
  const q=normalize(String(question||"").slice(0,5000)), found=new Map();
  const negative=/带负电|负电荷|负离子|(?<!正)电子(?:的)?(?:质量|以|沿|在|进入|从|速度|电荷量|带)|negatively charged|\belectron\b/i.test(q);
  const positive=/带正电|正电荷|正离子|正电子|质子|positively charged|\b(?:proton|positron)\b/i.test(q);
  const direction=fieldDirection(q);
  const quantities=[];
  for(const hit of q.matchAll(matches)) {
    const u=hit[2];
    if (/[\d./^*]/.test(q[hit.index-1]||"")) continue;
    const kind=Object.keys(units).find(k=>Object.hasOwn(units[k],u));
    quantities.push({kind,hit});
  }
  // Resolve signed fields before speeds, even when the speed is stated first.
  quantities.sort((a,b)=>Number(a.kind==="speed")-Number(b.kind==="speed"));
  for(const {kind,hit} of quantities) {
    const [all,n,u]=hit;
    const before=q.slice(Math.max(0,hit.index-38),hit.index).split(/[，,。；;、]/).pop();
    let key=kind, value=Number(n)*units[kind][u];
    if (kind==="speed") {
      const after=q.slice(hit.index+all.length,hit.index+all.length+22).split(/[，,。；;、]/)[0];
      const dir=/(?:垂直|横向|正交|⊥|v_?垂|perpendicular|transverse)|(?:平行|[沿逆]着?磁?场|轴向|纵向|∥|v_?[平z]|parallel|axial)/gi;
      const candidates=before.match(dir)??[];
      if (candidates.length>1 && /分别|依次/.test(before))continue;
      const label=candidates.at(-1) ?? after.match(dir)?.[0];
      if (!label) continue;
      key=/垂直|横向|正交|⊥|v_?垂|perpendicular|transverse/i.test(label)?"perpendicular":"parallel";
      if (key==="parallel" && !/^[+-]/.test(n)) {
        const clause=candidates.length?before:after;
        const along=/[沿逆]着?磁?场|与磁场同向|反平行|anti[ -]?parallel/i.test(clause);
        const reverse=/逆着?磁?场|反平行|反向|负向|anti[ -]?parallel/i.test(clause);
        const axis=axisSign(clause);
        const orientation=along ? Math.sign(found.get("field")||direction||1) : 1;
        value*=axis || orientation*(reverse?-1:1);
      }
    }
    if (kind==="charge" && negative && !positive && !/^[+-]/.test(n)) value=-value;
    if (kind==="field" && direction && !/^[+-]/.test(n)) value*=direction;
    if (!Number.isFinite(value)) continue;
    if (!found.has(key)) found.set(key,value);
    else if (!close(found.get(key),value)) found.set(key,null);
  }
  return Object.fromEntries([...found].filter(([,v])=>v!==null));
}

const fmt = n=>Number(n.toPrecision(6)).toString();
function canonical(source, question) {
  requireValue(source && typeof source==="object" && !Array.isArray(source),"请用 helix 提供磁场条件或几何条件。");
  const physical=!geometryKeys.some(k=>Object.hasOwn(source,k));
  const keys=physical?fieldKeys:geometryKeys;
  requireValue(Object.keys(source).every(k=>keys.includes(k)),"磁场原始条件与几何参数不能混用。");
  const given=helixQuantities(question);
  if (physical) {
    const s={};
    for (const key of keys) {
      const v=Object.hasOwn(source,key)?parseSI(key,source[key]):given[key];
      requireValue(Number.isFinite(v),"缺少"+symbols[key]+"。请给出题设值，不能自行假定。");
      requireValue(given[key]===undefined || close(v,given[key]),symbols[key]+"与题干单位换算不符，SI 值应为 "+given[key]+"。");
      s[key]=v;
    }
    requireValue(s.mass>0 && s.charge!==0 && s.field!==0,"磁回旋要求质量为正，且电荷量和磁场不能为零。");
    requireValue(s.perpendicular>0,"垂直速率应为正。垂直速率为零时只有沿轴的直线运动。");
    requireValue(Math.hypot(s.parallel,s.perpendicular)<299792458,"带质量粒子的速率必须小于光速。");
    return s;
  }
  requireValue(given.charge===undefined && given.field===undefined,"请使用磁场原始条件，不能用几何参数替代物理计算。");
  const {radius,pitch,period,hand}=source;
  requireValue(Number.isFinite(radius)&&radius>0&&Number.isFinite(pitch)&&Number.isFinite(period)&&period>0,"几何螺线须给定正半径、正周期与有向轴移。");
  const sense=typeof hand==="string" ? ({cw:-1,ccw:1,"顺时针":-1,"逆时针":1,"right":1,"left":-1})[hand] : 0;
  requireValue(Math.abs(sense)===1,"请指定从 +z 看是 cw 顺时针还是 ccw 逆时针。");
  const orientation=(hand==="right"||hand==="left") && pitch<0 ? -sense : sense;
  return {radius,pitch,period,hand:orientation===1?"ccw":"cw"};
}

export function compileHelix(raw, unit="", question="") {
  const source=canonical(raw,question), field=Object.hasOwn(source,"mass");
  const sign=field?-Math.sign(source.charge)*Math.sign(source.field):source.hand==="cw"?-1:1;
  const period=field?tau*source.mass/Math.abs(source.charge*source.field):source.period;
  const radius=field?source.perpendicular*period/tau:source.radius;
  const rise=field?source.parallel*period:source.pitch;
  const pitch=Math.abs(rise), speed=Math.hypot(tau*radius/period,rise/period);
  requireValue([period*2,radius,pitch*2,speed].every(v=>Number.isFinite(v)&&v<=1e12) &&
    period>0 && radius>0 && speed>0 && (!field||!source.parallel||pitch>0),"螺线的长度、速率或时间超出可靠读数范围。");
  unit=field?"m":unit||"m";
  const sense=sign<0?"顺时针":"逆时针";
  const law=(field?"经典匀强磁场，只有磁力。T=2πm/|qB|，r=v⊥T/(2π)，h=|v∥|T。":"h 为每圈轴移的绝对值。")+
    "取起点 (r,0,0)，从 +z 看"+sense+"，θ="+(sign<0?"−":"")+"2πt/T，x=r cosθ，y=r sinθ，z="+(field?"v∥t。":"Δz·t/T。")+
    "半径 "+fmt(radius)+" "+unit+"，周期 "+fmt(period)+" s，每圈轴移 "+fmt(rise)+" "+unit+"。";
  const helix={source,field,sign,radius,period,pitch,rise,speed,unit,law};
  const stops=[
    [0,"起点","从 +x 轴出发。"],
    [.25,"¼ 圈","横向投影落在 "+(sign===1?"+":"−")+"y 轴。"],
    [.5,"半圈","横向投影到达 −x 轴。"],
    [1,"一圈",pitch?"回到相同的横向位置，轴向距离等于一个螺距。":"回到起点，轴向位移为零。"],
    [2,"两圈","时间和轴向位移均为一圈时的两倍。"],
  ].map(([turn,title,note])=>({title,set:{turn},note}));
  return {
    helix,unit,driver:"turn",controls:[{key:"turn",label:"行进圈数",unit:"圈",min:0,max:2,value:0}],
    values:[{key:"phase",expr:(sign<0?"-":"")+"2*pi*turn"},{key:"sizeR",expr:radius},{key:"riseZ",expr:rise},{key:"cycleT",expr:period},
      {key:"unitX",expr:"select(abs(cos(phase))-0.00000000000001,cos(phase),0)"},
      {key:"unitY",expr:"select(abs(sin(phase))-0.00000000000001,sin(phase),0)"}],
    // Unit-circle anchors are a normalized transverse projection, so atomic
    // and macroscopic scales get exactly the same visible-motion audit.
    points:[{id:"O",x:0,y:0},{id:"P",x:"unitX",y:"unitY"}],
    objects:[{type:"guide",from:"O",to:"P"},{type:"point",at:"P"}],
    readings:[
      {key:"radius",label:"半径 r",expr:"sizeR",unit},
      {key:"pitch",label:"螺距 h",expr: pitch,unit},
      {key:"period",label:"周期 T",expr:"cycleT",unit:"s"},
      {key:"time",label:"经过时间 t",expr:"cycleT*turn",unit:"s"},
      {key:"x",label:"横坐标 x",expr:"sizeR*unitX",unit},
      {key:"y",label:"纵坐标 y",expr:"sizeR*unitY",unit},
      {key:"z",label:"轴向 z",expr:"riseZ*turn",unit},
      {key:"speed",label:"速率 v",expr:speed,unit:unit+"/s"},
    ],stops,
  };
}

// Reconstruct the physical orbit directly from the signed Lorentz equation.
// Never use the sign, scaling or expressions generated for rendering as an oracle.
export function verifyHelix(p,shot,input) {
  const s=canonical(p.source,""), r=shot.measurements, n=shot.vars.turn;
  const field=Object.hasOwn(s,"mass");
  const rate=field?-s.charge*s.field/s.mass:(s.hand==="cw"?-1:1)*tau/s.period;
  const T=tau/Math.abs(rate), R=field?s.perpendicular/Math.abs(rate):s.radius;
  const vz=field?s.parallel:s.pitch/T, step=vz*T, t=T*n;
  const check=(label,a,b,scale)=>requireValue(close(a,b,scale),label+"与独立轨迹复算不符。");
  requireValue(p.field===field && p.sign===Math.sign(rate)&&p.unit===input.unit &&
    (!field||p.unit==="m"),"轨迹方向、量纲或物理模型不一致。");
  check("周期",r.period,T); check("周期",p.period,T);
  check("时间",r.time,t); check("半径",r.radius,R); check("半径",p.radius,R);
  check("轴向位移",p.rise,step); check("螺距",p.pitch,Math.abs(step)); check("螺距",r.pitch,Math.abs(step));
  check("横向投影",Math.hypot(r.x,r.y),R);
  check("x",r.x,R*Math.cos(rate*t),R); check("y",r.y,R*Math.sin(rate*t),R);
  check("z",r.z,vz*t,Math.abs(step));
  check("横投影 x",shot.points.P.x,r.x/R,1); check("横投影 y",shot.points.P.y,r.y/R,1);
  check("速率",r.speed,Math.hypot(R*rate,vz)); check("速率",p.speed,r.speed);
  requireValue(input.readings.every(({key,unit})=>unit===(
    ["time","period"].includes(key)?"s":key==="speed"?p.unit+"/s":p.unit)),"位置、速率或时间读数单位有误。");
}
