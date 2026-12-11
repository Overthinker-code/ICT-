import { createTurn } from "./model.mjs";
import { springGraphLabels } from "../physics-mcp/spring-ramp-source.mjs";
import { solveSpringRamp } from "../physics-mcp/spring-ramp.mjs";

export async function readSpringGraph({ id, images, fields, signal }) {
  const next = createTurn({
    sessionId: id + "-graph", history: [], memory: [], project: null, tools: [], lesson: true,
    images, signal: AbortSignal.any([signal, AbortSignal.timeout(18000)]),
    query: JSON.stringify(Object.fromEntries(fields.map(key => [key, springGraphLabels[key]]))),
    instructions: "只复读原图曲线的指定字段，返回 JSON 对象，键仅限用户给出的英文键，值是题图直接读到的系数。"
      + "符号单位用 v₀ 和 t₀ 归一，数值题沿用 m/s 和 s。取曲线第一次相交处，不能读分离的终点。"
      + "只读刻度，看不清则省略该键。不要计算、猜测或重录其他题设。",
  });
  const check = await next([], { final: true, note: "只返回原图读数 JSON。" });
  const document=check.text?.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i)?.[1] ?? check.text;
  let readings;
  try { readings=JSON.parse(document); } catch {}
  return { usage: check.usage, readings };
}

export function checkedSpringSetup(readings) {
  const { exitA, exitB, travelA, slopeSin, attached, symbolic, mass, peakRatio, peakTime, originalText }=readings ?? {};
  if (![exitA,exitB,travelA,slopeSin,peakRatio,peakTime].every(value=>Number.isFinite(value)&&value>0) ||
      ![0,1].includes(attached) || ![0,1].includes(symbolic) ||
      typeof originalText!=="string" || !originalText.trim() || originalText.length>3000 ||
      !symbolic && !(Number.isFinite(mass)&&mass>0)) return null;
  const incoming=exitA-exitB, common=exitA/2;
  const observed = [
    Number.isFinite(readings?.incoming) && Math.abs(readings.incoming-incoming)<=Math.max(1e-6,.003*incoming),
    Number.isFinite(readings?.common) && Math.abs(readings.common-common)<=Math.max(1e-6,.003*common),
  ];
  if (!observed.some(Boolean)) return null;
  const parameters={ incoming,common,peakTime,travelA,slopeSin,attached,symbolic,peakRatio,...(!symbolic&&{mass}) };
  try {
    const result=solveSpringRamp(parameters);
    if (Math.abs(result.readings.exactCompression-result.readings.simCompression)>.08*result.readings.simCompression) return null;
  } catch { return null; }
  return {type:"spring_ramp_return",parameters,source:{originalText}};
}

export async function readSpringSetup({id,images,signal}) {
  const next=createTurn({
    sessionId:id+"-spring-source",history:[],memory:[],project:null,tools:[],lesson:true,
    images,signal:AbortSignal.any([signal,AbortSignal.timeout(19500)]),
    query:"从原图读取可见的题干和速度—时间图，确认是两物块接触弹簧、分离后斜面往返并再次碰撞的装置。",
    instructions:"只输出 JSON。键 originalText 抄题干，不增写推导。速度图横轴取 t，纵轴取 v。曲线按右端 A、B 标签向左追踪。依次读 t=0 处 B 的纵坐标 incoming、第一次交点的纵坐标 common 和横坐标 peakTime、分离时 A 的终值 exitA 与 B 的终值 exitB。初值、交点、终值分别读三条不同参考线，勿把最高的刻度作为 B 的初值。"+
      "同时读 A 到第一次交点的位移 travelA、斜面角的正弦 slopeSin、弹簧连接哪一个物块 attached（A=0，B=1）、是否是以 m、v0、t0 为基准的符号题 symbolic（是=1，否=0）、A 的质量 mass（符号题略去）、第二次与第一次最高点之比 peakRatio。只填能看清的原图信息，同高可写 1。除 originalText 外全部用数值，符号题用基准单位的系数。看不清的键省略。题型不符合则返回 {}。",
  });
  const result=await next([], {final:true,note:"只读原图。交点读取的是两条曲线同一时刻相交处。"});
  const raw=result.text?.match(/^\x60\x60\x60(?:json)?\s*([\s\S]*?)\s*\x60\x60\x60$/i)?.[1]??result.text;
  let readings;
  try { readings=JSON.parse(raw); } catch {}
  return {usage:result.usage,plan:checkedSpringSetup(readings)};
}
