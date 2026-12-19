import { auditOperands } from "./plot-domain.mjs";
import { z } from "zod";
import { scalarCompiler } from "../math-mcp/scalar-expression.mjs";

const label = z.string().trim().min(1).max(20);
const unit = z.string().trim().max(10);
const number = z.number().finite().min(-1e8).max(1e8);
const axis = z.object({ label, unit, min: number, max: number, initial: number })
  .refine(a => a.max - a.min > 1e-6 && a.initial >= a.min && a.initial <= a.max);

const curvePlan = z.strictObject({
  layout: z.literal("curve"),
  title: z.string().trim().min(2).max(42),
  opening: z.string().trim().min(10).max(400),
  x: axis,
  // Vertical bounds are calculated from samples; discard any model-suggested viewport.
  y: z.object({ label, unit, formula: z.string().max(130).optional() }),
  formula: z.string().trim().min(1).max(130),
  parameter: axis.nullish(),
  steps: z.array(z.strictObject({
    label, text: z.string().trim().min(4).max(240), at: number,
  })).min(2).max(4),
});

export const curveGuide = '可由一个连续函数解释时优先用 {layout:"curve",title,opening,x:{label,unit,min,max,initial},y:{label,unit},formula,parameter?,steps:[{label,text,at}]}。formula 为仅含自变量 x 和可选参数 k 的数值表达式，支持数字、+ - * / ^ () pi exp ln sqrt sin cos，乘号必须写 *，不用等号。参数 k 必须声明 parameter，结构同 x。无单位写空字符串。坐标、参数和单位遵守原题，教学假设在 opening 说清。只选有界、无断点且有变化的区间。at 是横坐标，第一步等于初值。解释因果和公式，读数由程序计算。';

export function curveLesson(raw) {
  const parsed = curvePlan.safeParse(raw?.y?.formula && !raw.formula ? { ...raw, formula:raw.y.formula } : raw);
  if (!parsed.success) return null;
  const { title, opening, x, y, formula, parameter, steps } = parsed.data;
  if (y.formula && y.formula.replace(/\s/g,"") !== formula.replace(/\s/g,"")) return null;
  if (steps.some(s => s.at < x.min || s.at > x.max) ||
      new Set(steps.map(s => s.at)).size < 2 || !/\bx\b/.test(formula) ||
      /\bt\b/.test(formula) || !!parameter !== /\bk\b/.test(formula)) return null;
  let evaluate;
  try {
    // This widget represents a *continuous* curve on a finite rectangle.
    // A separate renderer supports functions intentionally split into branches.
    const operands = [];
    const variables = parameter ? { k: parameter.initial, x: x.initial } : { x: x.initial };
    const atPoint = scalarCompiler(variables, 1e8, (...pair) => operands.push(pair))(formula);
    evaluate = (values, position) => atPoint({ x: position, k: values.k });
    if (operands.length) {
      const fields = [["x", x], ...(parameter ? [["k", parameter]] : [])];
      auditOperands(operands, fields, variables);
      if (parameter) for (const t of [0, .25, .5, .75, 1]) {
        auditOperands(operands, fields, {
          x: x.min + t * (x.max - x.min), k: parameter.min + t * (parameter.max - parameter.min)
        });
      }
    }
  } catch {
    return null;
  }
  const defaults = { position: x.initial, ...(parameter && { k: parameter.initial }) };
  const values = parameter ? new Set([parameter.initial,
    ...Array.from({length:17},(_,i)=>parameter.min+(parameter.max-parameter.min)*i/16)]) : [0];
  for (const k of values) {
    let low = Infinity, high = -Infinity;
    for (let i = 0; i <= 160; i++) {
      const value = evaluate({ k }, x.min + (x.max - x.min) * i / 160);
      if (!Number.isFinite(value) || Math.abs(value)>1e12) return null;
      low = Math.min(low, value);
      high = Math.max(high, value);
    }
    if (k === (parameter?.initial ?? 0) && high === low) return null;
  }
  const format = v => String(Number(v.toPrecision(6)));
  const narration = [];
  for (const [i, step] of steps.entries()) {
    const value = evaluate(defaults, step.at);
    if (!Number.isFinite(value)) return null;
    const reading = x.label + "为 " + format(step.at) + x.unit + " 时，" +
      y.label + "约为 " + format(value) + y.unit + "。";
    narration.push(["s" + i, step.label, reading + step.text]);
  }
  return {
    kind: "curve", title, opening, defaults, steps: narration,
    quantities: { ordinate: { label: y.label, unit: y.unit }, change: { label: "相对起点的变化", unit: y.unit } },
    input: { x, y, formula, parameter, stops: steps.map(s => s.at) },
  };
}

// Only reuse explicit initial values from the preceding decay plot, never its last probe reading.
export function halfLifeLesson(query,previous) {
  const q=query.normalize("NFKC").replace(/\s+/g,"");
  const prior=previous?.kind==="curve" && previous.input?.decay===true ? previous : null;
  if ((!/半衰期/.test(q) && !prior) || /药物|代谢|生物|给药|混合|测年|衰变链|求半衰期|不同|比较|证明|活度|分支|同位素比|剂量|下降了|减少了|又过|再过|再经过|从现在|还需|[-−+]\d|[^\d]\.\d|\d,\d{3}\b/.test(q)) return null;
  const seconds={秒:1,s:1,分钟:60,min:60,小时:3600,h:3600,天:86400,日:86400};
  const grams={千克:1000,kg:1000,克:1,g:1,毫克:.001,mg:.001,微克:1e-6,μg:1e-6};
  const times=[...q.matchAll(/(\d+(?:\.\d+)?)(小时|分钟|秒|年|天|日|min\b|h\b|s\b)/g)];
  const masses=[...q.matchAll(/(\d+(?:\.\d+)?)(千克|毫克|微克|克|kg\b|mg\b|μg\b|g\b)/g)];
  if (!times.length && !masses.length || times.length>2 || masses.length>2 ||
      times.length+masses.length!==(q.match(/\d+(?:\.\d+)?/g)?.length??0)) return null;
  const before=m=>q.slice(0,m.index), after=m=>q.slice(m.index+m[0].length);
  if ([...times,...masses].some(m=>/^[/半²³]|^每(?:秒|分钟|小时|天|年)/.test(after(m)))) return null;
  const halfToken=times.find(m=>/半衰期(?:约|大约|是|为|等于|长达|=|:|改成|改为|设为|调到|换成)*$/.test(before(m)) ||
    /^的半衰期/.test(after(m)));
  const observation=times.find(m=>m!==halfToken);
  if ((times.length>1 && !halfToken) || (observation && !/^(?:后|时|的剩余量)/.test(after(observation)))) return null;
  const target=masses.find(m=>/(?:降到|降至|衰减到|衰减至|减至|变成|变为|剩下|还剩|剩余质量|剩余量|目标质量)(?:为|是|只有|达到|:|=)?$/.test(before(m)));
  const start=masses.find(m=>m!==target);
  if ((masses.length>1 && !target) || (target && (observation || !/多久|多长时间|多少(?:时间|小时|分钟|秒|天|年)|何时|求时间/.test(q)))) return null;
  if (!target && !observation && /多久|还剩多少|剩余多少|多长时间|多少小时|多少分钟/.test(q)) return null;
  const explicitStart=start && (/(?:初始|开始|起初|最初|原有|起始|一开始|初值|如果有|假设有|起初有|从)(?:质量|只有|有|量|的质量)?(?:为|是|取|:|=)?$/.test(before(start))
    || /^(?:的)?(?:初始质量|样品|放射性)/.test(after(start)));
  // With several measurements, do not silently treat an unlabelled mass as m(0).
  if (start && !explicitStart && (observation || target || /剩余|剩下|还剩|降至|降到|样品现有|当前质量|多久/.test(q))) return null;
  if ((!halfToken || !start) && !(prior && /改成|改为|调到|换成|沿用|原来|刚才|上张|继续|保留|不变|^那|^如果改/.test(q))) return null;
  const half=halfToken?Number(halfToken[1]):prior.defaults?.half;
  const amount=start?Number(start[1]):prior.defaults?.amount;
  const duration=halfToken?.[2]??prior?.input.x?.unit, weight=start?.[2]??prior?.input.y?.unit;
  if (!Number.isFinite(half) || !Number.isFinite(amount) || half<.001 || amount<.001 || half>1e6 || amount>1e8 ||
      !Object.hasOwn(grams,weight) || duration!=="年" && !Object.hasOwn(seconds,duration)) return null;

  const format=v=>String(Number(v.toPrecision(7)));
  let position=half, answer="", focus;
  const reused=!start ? "沿用上张图的初始质量 "+amount+" "+weight+(!halfToken?" 和半衰期 "+half+" "+duration:"")+"。" :
    !halfToken?"沿用上张图设定的半衰期 "+half+" "+duration+"。":"";
  if (observation) {
    position=Number(observation[1])*(observation[2]===duration ? 1 : seconds[observation[2]]/seconds[duration]);
    if (!Number.isFinite(position)) return null;
    const intervals=position/half;
    const remaining=amount*2**(-intervals);
    answer=observation[1]+" "+observation[2]+"后，剩余质量约为 **"+format(remaining)+" "+weight+"**。";
    focus={label:"定位观察时刻",at:position,text:"把时间统一到"+duration+"。经过 "+format(position)+" "+duration+"，相当于 "+format(intervals)+" 个半衰期，剩余比例为 $2^{-"+format(intervals)+"}$。"};
  } else if (target) {
    const final=Number(target[1])*(grams[target[2]]/grams[weight]);
    if (!(final>0 && final<amount)) return null;
    const intervals=Math.log2(amount/final);
    position=half*intervals;
    answer=(!start?"":"从 "+amount+" "+weight)+"降到 "+target[1]+" "+target[2]+"需要"+
      (Number.isInteger(position)?"":"约")+" **"+format(position)+" "+duration+"**。";
    focus={label:"由目标质量反推时间",at:position,text:"统一质量单位后，初始质量与目标质量之比为 "+format(amount/final)+"。由 $t=T\\log_2(m_0/m)$ 得到经过 "+format(intervals)+" 个半衰期。"};
  }
  if (!Number.isFinite(position) || position/half>50) return null;
  const steps=[
    {label:"第一个半衰期",at:half,text:"从最初的 "+amount+" "+weight+" 出发，把总量对半分一次。"},
    {label:"第二个半衰期",at:2*half,text:"这次减掉上一刻的一半，所以还剩初始量的四分之一。"},
    {label:"再看四次减半",at:4*half,text:"四次减半后只剩最初的十六分之一。曲线逐渐变平，每次减少的绝对量也在变小。"},
  ];
  const lab=curveLesson({
    layout:"curve",title:"半衰期与剩余质量",
    opening:reused+answer+"每过一个半衰期，剩下的原子核中又有约一半衰变。对大量同种原子核，母核质量近似满足 $m(t)="+
      amount+"\\times (1/2)^{t/"+half+"}$，时间以"+duration+"计，质量以"+weight+"计。",
    x:{label:"经过时间",unit:duration,min:0,max:Math.max(5*half,position+half),initial:position},
    y:{label:"母核质量",unit:weight},formula:amount+"*0.5^(x/"+half+")",
    steps:focus?[focus,...steps.filter(s=>Math.abs(s.at-position)>half*1e-9)]:steps,
  });
  if (!lab) return null;
  lab.defaults.half=half;
  lab.defaults.amount=amount;
  lab.input.decay=true;
  return lab;
}
