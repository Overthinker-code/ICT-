import { canvasCue } from "../shared/canvas-lesson.mjs";
import { springRampType } from "./spring-ramp.mjs";

const normalize = text => (text ?? "").normalize("NFKC").replace(/\\(?:mathrm|text)\{([^{}]*)\}/g,"$1")
  .replace(/\\(?:theta|vartheta)/g,"θ").replace(/([vt])_?\{?(\d)\}?/g,"$1$2").replace(/[\s$]/g,"");
const number = "(\\d+(?:\\.\\d+)?)";
const asNumber = (source, pattern) => {
  const value=new RegExp(pattern).exec(source)?.[1];
  return value===undefined ? undefined : Number(value);
};
function heightRatio(source) {
  const given = asNumber(source, "第二次[^，。；,.;]{0,12}(?:最高点|高度)[^，。；,.;]{0,10}(?:为|是|等于)第一次(?:的)?(?:最高点)?(?:高度)?(?:的)?" + number + "倍")
    ?? asNumber(source, "h_?2/h_?1=" + number);
  if (given !== undefined) return given;
  if (/最高点.{0,10}(?:相同|一样)|到达同一最高点|达到的最高点与前一次相同/.test(source)) return 1;
}

export function springRampIntent(statement) {
  const source=normalize(statement);
  return /弹簧/.test(source) && /光滑.{0,4}水平|光滑水平面|水平.{0,5}光滑/.test(source) &&
    /粗糙(?:的)?斜面/.test(source) && /(?:再次|第二次|二次)碰撞/.test(source) &&
    heightRatio(source) !== undefined;
}

export function hasSpringSymbolicUnits(statement) {
  const source = normalize(statement).replaceAll("₀", "0");
  return /v0t0/.test(source) && /t=?[02]?t0|t=0/.test(source) && !/m\/s/.test(source);
}

export function springRampRequest(args, request, confirmed) {
  const source=confirmed ?? args.source;
  const statement=[request,source?.originalText,...(source?.known ?? []),source?.figure].filter(Boolean).join("\n");
  if (!springRampIntent(statement)) return;
  const s=normalize(statement);
  const symbolic = /\bv0t0\b|\bv0t0|t=t0/.test(s) && !/m\/s/.test(s);
  const peakTime=symbolic ? 1 : asNumber(s,"t="+number+"s.{0,20}(?:共速|速度相同)");
  const incoming=symbolic
    ? asNumber(s,"(?:B(?:的速度)?(?:从|由)|B.{0,9}初速(?:度)?(?:为|=)?|vB\\(0\\)=|vB0=)"+number+"v0")
    : asNumber(s,"(?:v0=|B.{0,10}初速(?:度)?(?:为|=)?)"+number+"m/s");
  const common=symbolic ? (/(?:同速|共速|速度同为|共同速度)(?:为|=)?v0/.test(s)?1:
    asNumber(s,"(?:同速|共速|速度相等|共同速度)(?:为|=)?"+number+"v0"))
    : asNumber(s,"(?:v1=|共速(?:的速度)?(?:为|是|=))"+number+"m/s");
  const travelA=asNumber(s,"(?:xA=|(?:距离|位移|前进)(?:为|是|=)?)"+number+(symbolic?"v0t0":"m(?!/)"));
  const slopeSin=asNumber(s,"sin(?:θ|\\(?\\d+(?:\\.\\d+)?°?\\)?)="+number);
  const mass=symbolic?undefined:asNumber(s,"(?:质量m=|m=)"+number+"kg");
  const g=asNumber(source?.reference?s:normalize(request),"g="+number+"m/s");
  const attached=/B(?:物块)?与(?:轻质|轻)?弹簧连接|弹簧.{0,8}(?:装|连|固定)在B/.test(s)?1
    : /A(?:物块)?与(?:轻质|轻)?弹簧连接|弹簧.{0,8}(?:装|连|固定)在A/.test(s)?0:undefined;
  const typed=Object.fromEntries(Object.entries({incoming,common,peakTime,travelA,slopeSin,mass,g,attached}).filter(([,value])=>value!==undefined));
  const complete=[incoming,common,peakTime,travelA,slopeSin].every(Number.isFinite) && (symbolic || Number.isFinite(mass));
  if (args.type!==springRampType && !complete) return {needsNumbers:true};
  const data=args.type===springRampType ? args.parameters ?? {} : {};
  const allow=["incoming","common","peakTime","travelA","slopeSin","mass","attached","symbolic"];
  const parameters={...Object.fromEntries(Object.entries(data).filter(([key])=>allow.includes(key))),...typed,...args.graphReadings};
  if (symbolic) parameters.symbolic=1;
  if (Number.isFinite(mass) && !symbolic) parameters.symbolic=0;
  if (parameters.symbolic===1) {
    delete parameters.mass;
    delete parameters.g;
  }
  parameters.peakRatio=heightRatio(normalize(request)) ?? heightRatio(s);
  const notes=(source?.uncertainties ?? []).filter(note=>!/未(?:提供|给|标).{0,18}(?:劲度|原长|重力加速度|水平段长度)|(?:劲度|原长|重力加速度|坡脚位置|水平段长度).{0,10}(?:未给|未提供|未知|示意)/.test(note) ||
      /速度|时刻|位移|角度|看不清|模糊/.test(note));
  if (parameters.symbolic !== 1 && !Number.isFinite(parameters.mass)) return {needsNumbers:true};
  return {parameters,...(source && {source:{...source,uncertainties:notes}})};
}

export const springGraphLabels = {
  incoming: "B 的入射速度",
  common: "第一次交点的共速速度",
  peakTime: "从接触到第一次交点的时刻",
};

export function springGraphReview(parameters, summary) {
  const fields = Object.keys(springGraphLabels);
  const missing = fields.filter(key => !(parameters[key] > 0));
  if (missing.length && /速度|时刻|时间|差异|向右/.test(summary)) return missing;
  if (/第一次分离后两物块仍向右/.test(summary) && parameters.slopeSin > 0 && parameters.slopeSin < 1 &&
      !(parameters.incoming > parameters.common && parameters.incoming < 2 * parameters.common))
    return ["incoming", "common"];
  if (/位移与速度图给出的压缩量差异过大/.test(summary)) return fields;
  if (/^请核对原图/.test(summary)) {
    const conflicts = [
      ["incoming", /入射|初速|纵轴截距/],
      ["common", /共速|交点.{0,5}速度|交点.{0,4}纵坐标/],
      ["peakTime", /时刻|时间|交点.{0,4}横坐标/],
    ];
    if (!/位移|斜面|倾角|质量|连接/.test(summary))
      return conflicts.filter(([, match]) => match.test(summary)).map(([key]) => key);
  }
  return [];
}

export function applySpringGraphReview(args, fields, observations) {
  if (!observations || typeof observations !== "object" || Array.isArray(observations)) return;
  const graphReadings = Object.fromEntries(fields.filter(key => Object.hasOwn(springGraphLabels, key)
    && Number.isFinite(observations[key]) && observations[key] > 0).map(key => [key, observations[key]]));
  if (!Object.keys(graphReadings).length) return;
  const source = args.source;
  const uncertainties = source?.uncertainties?.filter(note => {
    const conflicts = springGraphReview({...args.parameters, ...graphReadings}, "请核对原图：" + note);
    return !conflicts.length || !conflicts.every(key => Object.hasOwn(graphReadings, key));
  });
  return { ...args, graphReadings, parameters: { ...args.parameters, ...graphReadings },
    ...(source && { source: { ...source, uncertainties } }) };
}

export function checkedCommonSpeed(parameters, evidence) {
  // A begins at rest. For an elastic spring contact, its exit speed
  // equals 2V and B's exit speed equals 2V minus its incoming speed.
  const text=normalize(evidence);
  const coefficient="(\\d+(?:\\.\\d+)?)";
  const aExit=asNumber(text,"A(?:曲线|的速度|的)?(?:末速度|终值|分离(?:速率|速度))(?:标为|为|=|是)?"+coefficient);
  const bExit=asNumber(text,"B(?:曲线|的速度|的)?(?:末速度|终值|分离(?:速率|速度))(?:标为|为|=|是)?"+coefficient);
  const crossing=asNumber(text,"(?:交点(?:的)?纵坐标|共速(?:速度)?)(?:标为|为|=|是)?"+coefficient);
  const sample=[aExit,bExit,crossing,parameters.incoming];
  if (!sample.every(value=>Number.isFinite(value)&&value>0) ||
      crossing>=parameters.incoming || parameters.incoming>=2*crossing ||
      Math.abs(aExit-2*crossing)>1e-7 || Math.abs(bExit+parameters.incoming-2*crossing)>1e-7) return;
  return crossing;
}

const decimal=value=>Number(value.toFixed(6)).toString();
export function springRampExplanation(parameters, solution) {
  const {common,peakTime,travelA,peakRatio,symbolic}=parameters;
  const r=solution.readings;
  const fmt=(value,unit)=>"$"+(value===1&&!unit.startsWith("\\,")?"":decimal(value))+unit+"$";
  const massB=fmt(r.massB,symbolic?"m":"\\,\\mathrm{kg}");
  const energy=fmt(r.firstSpringEnergy,symbolic?"mv_0^2":"\\,\\mathrm J");
  const compression=fmt(r.exactCompression,symbolic?"v_0t_0":"\\,\\mathrm m");
  const simulated=fmt(r.simCompression,symbolic?"v_0t_0":"\\,\\mathrm m");
  const firstTime=fmt(peakTime,symbolic?"t_0":"\\,\\mathrm s");
  const returns=fmt(r.speedReturn,symbolic?"v_0":"\\,\\mathrm{m/s}");
  const up=fmt(2*common,symbolic?"v_0":"\\,\\mathrm{m/s}");
  const same=peakRatio===1;
  return [
    "第一次最大弹性势能为 "+energy+"，最大压缩量为 "+compression+"，斜面动摩擦因数为 $"+decimal(r.inferredMu)+"$。由速度关系还可求得 $m_B$ 为 "+massB+"。",
    "## "+canvasCue("ramp-compression")+"第一次压缩和分离",
    "设 $u$ 为 B 的入射速度，$V$ 为两物块第一次共速的速度。接触期间水平外力为零，动量守恒。到 "+firstTime+" 时相对速度第一次为零，弹簧压缩最大。",
    "$$m_Bu=(m_A+m_B)V,\\qquad E_{\\max}=\\frac12m_Bu^2-\\frac12(m_A+m_B)V^2.$$",
    ...(travelA===undefined?[
      "设从接触到共速的时间为 $\\tau$，它是相对简谐运动的四分之一周期。因此 $\\omega=\\pi/(2\\tau)$，最大压缩量为 $2u\\tau/\\pi$。"
    ]:[
      "质心在这段时间前进了 $V\\tau$。设 A 前进的距离为题给的 $x_A$，由质心位移与两块之间缩短量的关系，得到",
      "$$\\Delta x_{\\max}=\\frac{m_A+m_B}{m_B}(V\\tau-x_A).$$",
    ]),
    "## 第一次分离，A 上坡",
    "弹簧恢复原长后，A 与 B 的速度分别是 $2V$ 和 $2V-u$，之后各自在光滑水平段匀速。",
    canvasCue("ramp-first-top")+"A 第一次到达最高点时沿斜面的速度减为零，B 仍在光滑水平面上运动。",
    "## 斜面往返和第二次碰撞",
    canvasCue("ramp-return")+"设 A 第一次上坡速率为 $U=2V$，滑回水平面时向左，速率为 $w$。"+(same?"两次最高点相同，所以 A 第二次分离后必须同样以 $U$ 向右上坡。":"两次上升高度比为 $h_2/h_1$，因此第二次分离速度为 $U\\sqrt{h_2/h_1}$。")+" 用第二次弹性接触的动量守恒及相对速度反向，得到",
    canvasCue("ramp-second-contact")+"第二次接触时 A 向左、B 向右，两物块开始重新压缩弹簧。",
    "$$v_{A,2}=\\frac{m_B-m_A}{m_A+m_B}w+\\frac{2m_B}{m_A+m_B}(2V-u).$$",
    "从而 $w$ 为 "+returns+"，第一次上坡速率为 "+up+"。斜面往返的路程相同，上滑和下滑的加速度大小分别为 $g(\\sin\\theta+\\mu\\cos\\theta)$ 与 $g(\\sin\\theta-\\mu\\cos\\theta)$，所以",
    "$$\\frac{w^2}{U^2}=\\frac{\\sin\\theta-\\mu\\cos\\theta}{\\sin\\theta+\\mu\\cos\\theta},\\qquad \\mu=\\tan\\theta\\frac{U^2-w^2}{U^2+w^2}="+decimal(r.inferredMu)+".$$",
    "## 在画布里验证",
    canvasCue("ramp-second-top")+"比较 A 第二次到达最高点时的高度。"
      +(same?"恢复题设后，两个最高点等高。":"恢复题设后，用两个最高点读数验证 $h_2/h_1="+decimal(peakRatio)+"$。")
      +"改变斜面摩擦后，返回速率和第二次高度会重新计算。",
    ...(Math.abs(r.exactCompression-r.simCompression)>1e-7 ? [
      "题给位移计算的压缩量是 "+compression+"。画布按给定共速时间用理想胡克弹簧拟合速度曲线，模拟峰值为 "+simulated+"；两组独立输入有小幅差异，读数同时保留。",
    ] : []),
    "坡脚位置及弹簧原长取一组与题设相容的演示值。"+(symbolic?"画布使用 $t_0$、$v_0$ 和 $v_0t_0$ 作单位。":parameters.g===undefined?"题干未指定 $g$，画布取 $9.8\\,\\mathrm{m/s^2}$。":""),
  ].join("\n\n");
}
