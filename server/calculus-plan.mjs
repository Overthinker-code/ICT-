import { scalarCompiler } from "../math-mcp/scalar-expression.mjs";
import { polynomialTools } from "../math-mcp/domains/polynomial.mjs";
import { presentationMode } from "./subject-tools.mjs";

const decimal = "[+-]?(?:\\d+(?:\\.\\d+)?|\\.\\d+)";
const bound = "(?:" + decimal + "(?:pi|π)?|[+-]?(?:pi|π))(?:/\\d+)?";
const bracket = new RegExp("\\[\\s*(" + bound + ")\\s*[,，]\\s*(" + bound + ")\\s*\\]");
const span = new RegExp("(?:从|在|由|[，。；;])\\s*(" + bound + ")\\s*(?:秒\\s*)?(?:到|至)\\s*(" + bound + ")(?=\\s*(?:秒|内|之间|上|的|积分|[，。,.；;！!？?]|$))");
const interval = new RegExp(bracket.source + "|" + span.source, "g");
const limits = "(?:\\{\\s*(" + bound + ")\\s*\\}|(" + bound + ")(?![\\d.]))";
const integralSign = new RegExp("∫\\s*_\\s*" + limits + "\\s*\\^\\s*" + limits +
  "\\s*([0-9a-zπ()+*/^.\\s-]+?)\\s*d\\s*([xt])");
const accumulation = new RegExp("(?:^|为什么|看看|解释)\\s*([0-9a-z()+*/^ .-]+?)\\s*(?:在|从|由)\\s*(" + bound + ")\\s*(?:到|至)\\s*x\\s*(?:之间|的)");
const overview = /^(?:请|帮我|给我|能否|可以|想|用|做|画|一个|可视化|交互|互动|演示|来|讲解|讲|解释|理解|看看|一下|关于|什么是|怎样|如何|[，。？?！!\s])*微积分(?:的)?(?:基本原理|入门|原理|概念)?(?:是什么|怎么理解|给我看|讲清楚|怎么回事|[，。？?！!\s])*$/;

function normalize(value) {
  return value.normalize("NFC").replace(/[（［]/g, mark => mark === "（" ? "(" : "[")
    .replace(/[）］]/g, mark => mark === "）" ? ")" : "]")
    .replace(/[−－–]/g, "-").replace(/[×·]/g, "*").replace(/÷/g, "/")
    .replace(/\\\((.*?)\\\)|\\\[(.*?)\\\]/gs, "$1$2")
    .replace(/\\int(?=\s*_)/g, "∫").replace(/\\pi\b/g, "pi")
    // Preserve the order of the two limits before superscripts become exponents.
    .replace(/∫\s*([₊₋]?[₀-₉]+)\s*([⁺⁻]?[⁰¹²³⁴⁵⁶⁷⁸⁹]+)/g, (_, lower, upper) =>
      "∫_{" + lower.normalize("NFKC").replace("−", "-") + "}^{" + upper.normalize("NFKC").replace("−", "-") + "}")
    .replace(/([⁰¹²³⁴⁵⁶⁷⁸⁹]+)/g, (_, chars) => "^" + Array.from(chars, char => "⁰¹²³⁴⁵⁶⁷⁸⁹".indexOf(char)).join(""));
}

function expressionOf(raw, variable) {
  if(/\d\s+\d|\/\s*[+-]?(?:\d+(?:\.\d+)?|\.\d+)(?=\s*(?:[xt(π]|pi))/.test(raw))return null;
  const input=raw.replace(/\s+/g,"");
  const scanner=/(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?|asin|acos|atan|sqrt|cbrt|floor|ceil|abs|sin|cos|tan|exp|log|ln|pi|π|[ext()+*/^.-]/gy;
  const parts=[];let index=0,previous="";
  while(index<input.length){
    scanner.lastIndex=index;
    const match=scanner.exec(input);if(!match)return null;
    let token=match[0];index=scanner.lastIndex;
    if((token==="x"||token==="t")&&token!==variable)return null;
    if(token===variable)token="x";if(token==="π")token="pi";
    const previousValue=/^(?:\d|\.)/.test(previous)||["x","pi","e",")"].includes(previous);
    const nextFactor=token==="("||/^[a-z]+$/.test(token);
    if(previous==="x"&&token==="x")return null;
    if(previousValue&&nextFactor)parts.push("*");
    parts.push(token);previous=token;
  }
  const value=parts.join("");
  try { scalarCompiler({x:0})(value); } catch { return null; }
  return value;
}

function readBound(raw) {
  const term = raw.replace(/π/g, "pi").replace(/(\d)(?=pi)/g, "$1*");
  try { return scalarCompiler({})(term)(); } catch { return NaN; }
}

function integralData(q) {
  const intervals = [];
  const rest = q.replace(interval, (_, left, right, from, to) => {
    intervals.push([readBound(left ?? from), readBound(right ?? to)]);
    return " ";
  });
  // Keep an unresolved second interval (e.g. [0,a]) on the model path.
  if (/[\[\]]|(?:从|在|由)\s*[+\-.a-z0-9π/]+\s*(?:到|至)/i.test(rest)) return null;
  let variable, raw;
  if (q.includes("∫")) {
    if (/[=＝]/.test(q) || q.indexOf("∫") !== q.lastIndexOf("∫")) return null;
    const input = q.replace(/\\(?:,|;|!|quad\b)/g, " ").replace(/\\(sin|cos|ln|exp)\b/g, "$1");
    const match = integralSign.exec(input);
    if (!match) return null;
    // Do not silently drop an external coefficient, a second term or a mismatched differential.
    if (/[a-z0-9π+\-*/^()]\s*$/i.test(input.slice(0, match.index)) ||
        /^\s*[a-z0-9π+\-*/^()]/i.test(input.slice(match.index + match[0].length))) return null;
    const [, lower, simpleLower, upper, simpleUpper, expression, differential] = match;
    intervals.push([readBound(lower ?? simpleLower), readBound(upper ?? simpleUpper)]);
    variable = differential;
    raw = expression;
  } else {
    if (!/积分|黎曼和|有向面积|正负面积|净面积|几何总?面积|净流入.{0,22}总(?:流量|量)|流过的总量/.test(q) ||
        /不定积分|积分方程|二重积分|分部积分|换元|导数|求导|旋转体|围成|两条曲线/.test(q)) return null;
    const formula = /\b(?:[a-z][a-z0-9_]*\(([xt])\)|y)\s*[=＝]\s*([^，。！？；;\n]+?)(?=在|从|由|对|关于|于|的(?:定积分|图像?|曲线|净面积|几何面积)|[,，。！？；;\n]|$)/.exec(q);
    if (!formula || (q.match(/[=＝]/g) ?? []).length !== 1) return null;
    [, variable, raw] = formula;
    variable ??= "x";
  }
  if (!intervals.length) return null;
  const [a, b] = intervals[0];
  // A natural-language span and its bracketed restatement must agree in direction too.
  if (intervals.some(([from, to]) => from !== a || to !== b)) return null;
  const expression = expressionOf(raw, variable);
  return expression ? { a, b, expression, variable } : null;
}

function build(mode, expression, domain, parameters, variable = "x", flow = false) {
  const title = { integral: flow ? "净流入与总流量" : "定积分与正负面积", accumulation: "累积面积的变化率", relationship: "微积分的基本原理", derivative:"从割线到切线" }[mode];
  return { variable, flow, args: { type: "calculus", output: "canvas", inputs: { mode, expression, domain, title }, parameters } };
}

// A point and a polynomial fully determine this construction. Leave extra
// constraints, non-smooth functions and unspecified points to model planning.
function derivativeData(q) {
  if(!/导数|割线|切线斜率|切线方程|求切线|瞬时变化率/.test(q)||
      /积分|(?<!切线)方程|法线|截距|极值|最值|单调|参数|分段|切点坐标|[<>≤≥\[\]]/.test(q))return null;
  const formula=/\b(?:[a-z]\(x\)|y)\s*[=＝]\s*([0-9x^*+().\s/-]+?)(?=\s*(?:在|当|上|的|[,，。！？；;\n]|$))/.exec(q);
  if(!formula)return null;
  const rest=q.replace(formula[0],"");
  const at=new RegExp("\\bx\\s*[=＝]\\s*("+decimal+")(?=\\s*(?:附近|处|点|时|上|的|[,，。！？；;]|$))").exec(rest);
  const fixed=/(?:固定|选定|选取|任取|任选|先取)(?:曲线上)?(?:某一|某个|一|一个|个)?(?:点|切点)|固定.{0,5}点\s*[pP]\b/.test(q);
  const example=fixed&&/割线/.test(q)&&/切线/.test(q)&&/靠近|接近|逼近|趋向|趋近|趋于|移动|拖动/.test(q)&&/动态|演示|示意|直观|画|图|拖/.test(q);
  if(!at&&!example)return null;
  const tail=at?rest.replace(at[0],""):rest;
  if(/[0-9=＝<>]|坐标为|必过|两条切线|求根|另求|另画|给出证明/.test(tail))return null;
  const expression=expressionOf(formula[1],"x"),x0=at?Number(at[1]):1;
  if(!expression||Math.abs(x0)>50||!expression.includes("x"))return null;
  const terms=expression.match(/[+-]?[^+-]+/g);
  const simple=terms&&terms.join("")===expression&&terms.every(t=>/^[+-]?(?:(?:\d{1,4}\*)?x(?:\^[1-8])?|\d{1,4})$/.test(t));
  if(!simple){
    if(!example)return null;
    try{polynomialTools().parse(expression);}catch{return null;}
  }
  const f=scalarCompiler({})(expression,true);
  if([x0-2,x0,x0+2].some(x=>!Number.isFinite(f({},x))||Math.abs(f({},x))>1e8))return null;
  const plan=build("derivative",expression,[x0-2,x0+2],{x0,h:example?1:.5});
  if(example){plan.args.inputs.fixedX=x0;plan.examplePoint=!at;}
  return plan;
}

// Only attach a partition when both the number of strips and the sampling
// position are explicit. Never substitute the default midpoint for a request.
function rectangleRequest(text) {
  const positions = [...text.matchAll(/左端点?|中点|右端点?|[左右](?=(?:小)?矩形)/g)];
  const counts = [...text.matchAll(/(?<![\d.+\-一二三四五六七八九十百])(\d{1,3}|[一二两三四五六七八九十])\s*(?:段|份|等份|个|块)(?=\s*(?:等宽|[左右中]|小?矩形|作|取|用|[，,。]|$))/g)];
  if (positions.length !== 1 || counts.length !== 1 ||
      /不等|非均匀|梯形|辛普森|上和|下和|以外|改用|不用|别用|不要用|分段函数|极限|[<>≤≥]|n\s*=/.test(text)) return null;
  const raw=counts[0][1], n=raw==="两"?2:Number(raw)||"零一二三四五六七八九十".indexOf(raw);
  if(n<1||n>200) return null;
  const sample="左中右".indexOf(positions[0][0][0]);
  // Remove instructions before parsing the formula and interval. Keep the
  // ordinary ambiguity checks (second formula, extra interval, etc.) intact.
  const rest=text.replace(counts[0][0],"").replace(positions[0][0],"")
    .replace(/(?:等分为?|分成|分为|划分为?)\s*(?:作|取|用)?\s*(?:法|小?矩形)?/g,"，");
  if(!/积分|黎曼和|矩形|误差|∫/.test(text) || /(?:\d|[一二两三四五六七八九十])\s*(?:段|份|等份|个|块)/.test(rest))return null;
  return {rest,n,sample};
}

export function directCalculus(query) {
  if (query.length > 190 || presentationMode(query) === "text" || /(?:只|仅)(?:要|看|需|给我?|输出)?(?:最终)?(?:答案|结果|数值)/.test(query)) return null;
  const strips=rectangleRequest(query);
  if (strips) query=strips.rest;
  else if (/(?:左端点?|右端点?|中点|[左右](?=小?矩形))/.test(query) && /矩形|分为|等分|黎曼|取样|中点法/.test(query)) return null;
  if (/(?:只要|只用|仅用)文字|不要画|别画|不画图|严格|证明|符号积分|求原函数|逐项|极限定义|反常积分|分段函数|积分中值|额外|另外|同时.{0,8}(?:证明|再画)|路程|位移|第[一二三四1-4]问|上一(?:题|轮|个)|再(?:用|做|问|给|求|比较)|(?:分割|划分|(?<!积)分成|(?<!积)分为)\s*\d|\d+\s*(?:个|块)(?:小)?矩形|用(?:左端点|中点|右端点)|(?:左端点|中点|右端点)(?:法|取样|矩形)|n\s*=|取样(?:为|取)/.test(query)) return null;
  let q = normalize(query.trim());
  if(strips) {
    if (/导数|累积|微积分|求导|净流入|总流量|证明|反常|不定积分/.test(q))return null;
    if (!/[=＝∫]/.test(q)) {
      // Require exactly one self-contained expression in the remaining text.
      const expressions=[...q.matchAll(/(?<![a-z0-9*/^.+-])(?:sin\s+x|cos\s+x|x(?:\^\d+)?)(?![a-z0-9*/^.+-])/g)];
      if(expressions.length!==1)return null;
      const [{index,0:term}]=expressions;
      if (/[+\-*/^a-z0-9.(]\s*$/i.test(q.slice(0,index)) || /^\s*[+*/^a-z0-9.)-]/i.test(q.slice(index+term.length)))return null;
      q=q.replace(term,"，y="+term.replace(/^(sin|cos)\s+x$/,"$1(x)")+"，");
    }
    q+="，定积分";
  }
  if (overview.test(q)) return build("relationship", "x^2", [-2, 2], { a: 0, b: 1.5, x0: 1, h: .5 });
  const derivative=derivativeData(q);
  if(derivative)return derivative;
  if (/基本定理/.test(q) && /累积|积累|条带/.test(q)) {
    const match = accumulation.exec(q);
    const expression = match && expressionOf(match[1], "x");
    const a = match && readBound(match[2]);
    if (expression && Number.isFinite(a) && Math.abs(a) <= 1000)
      return build("accumulation", expression, [a, a + 3], { a, x0: a + 1, h: .5 });
  }
  const parsed = integralData(q);
  if (!parsed) return null;
  const { a, b, variable, expression } = parsed;
  if (!Number.isFinite(a) || !Number.isFinite(b) || Math.max(Math.abs(a), Math.abs(b)) > 9000) return null;
  const start=Math.min(a,b),end=Math.max(a,b);
  if(start===end && !Number.isFinite(scalarCompiler({})(expression,true)({},start)))return null;
  const margin=start===end?1:Math.max(.001,(end-start)/5);
  const flow = variable === "t" && /净流入|流过的总量/.test(q);
  const domain = [Math.max(flow && start >= 0 ? 0 : -10000, start - margin), Math.min(10000, end + margin)];
  return {...build("integral",expression,domain,strips?{a,b,n:strips.n,sample:strips.sample}:{a,b},variable,flow),
    explicitSample:!!strips,
    functionName:q.match(/\b([a-z])\s*\([xt]\)\s*[=＝]/)?.[1]??(flow?"q":"f"),
    explainCancellation:/积分.{0,5}(?:0|零).{0,24}面积|面积.{0,16}积分.{0,5}(?:0|零)|(?:正负|两[边侧]).{0,4}抵消/.test(q),
    compareGap:/差多少|相差|差额|差值|两者.{0,4}差多少/.test(q)};
}
