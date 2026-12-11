import { scalarCompiler } from "../math-mcp/scalar-expression.mjs";

const decimal = "[+-]?(?:\\d+(?:\\.\\d+)?|\\.\\d+)";
const bound = "(?:" + decimal + "(?:pi|π)?|[+-]?(?:pi|π))(?:/\\d+)?";
const bracket = new RegExp("\\[\\s*(" + bound + ")\\s*[,，]\\s*(" + bound + ")\\s*\\]");
const span = new RegExp("(?:从|在|由|[，。；;])\\s*(" + bound + ")\\s*(?:秒\\s*)?(?:到|至)\\s*(" + bound + ")(?=\\s*(?:秒|内|之间|上|的|[，。,.；;]|$))");
const accumulation = new RegExp("(?:^|为什么|看看|解释)\\s*([0-9a-z()+*/^ .-]+?)\\s*(?:在|从|由)\\s*(" + bound + ")\\s*(?:到|至)\\s*x\\s*(?:之间|的)");
const overview = /^(?:请|帮我|给我|能否|可以|想|用|做|画|一个|可视化|交互|互动|演示|来|讲解|讲|解释|理解|看看|一下|关于|什么是|怎样|如何|[，。？?！!\s])*微积分(?:的)?(?:基本原理|入门|原理|概念)?(?:是什么|怎么理解|给我看|讲清楚|怎么回事|[，。？?！!\s])*$/;

function normalize(value) {
  return value.normalize("NFC").replace(/[（［]/g, mark => mark === "（" ? "(" : "[")
    .replace(/[）］]/g, mark => mark === "）" ? ")" : "]")
    .replace(/[−－–]/g, "-").replace(/[×·]/g, "*").replace(/÷/g, "/")
    .replace(/([⁰¹²³⁴⁵⁶⁷⁸⁹]+)/g, (_, chars) => "^" + Array.from(chars, char => "⁰¹²³⁴⁵⁶⁷⁸⁹".indexOf(char)).join(""));
}

function expressionOf(raw, variable) {
  const value = raw.replace(/\s/g, "").replace(/π/g, "pi")
    .replace(new RegExp("\\b" + variable + "\\b", "g"), "x")
    .replace(new RegExp("(\\d|\\))" + variable + "(?![a-z])", "g"), "$1*x")
    .replace(/(\d|\))(?=(?:pi\b|(?:sin|cos|tan|sqrt|ln|exp|abs)\())/g, "$1*")
    .replace(/(\d|x|\))(?=\()/g, (part, _value, offset, input) => /[a-z\d_]/.test(input[offset-1] ?? "") && /[a-z]/.test(part) ? part : part + "*");
  if (!/^[0-9a-z()+*/^.\-]+$/.test(value)) return null;
  try { scalarCompiler({})(value, true); } catch { return null; }
  return value;
}

function readBound(raw) {
  const term = raw.replace(/π/g, "pi").replace(/(\d)(?=pi)/g, "$1*");
  try { return scalarCompiler({})(term)(); } catch { return NaN; }
}

function build(mode, expression, domain, parameters, variable = "x", flow = false) {
  const title = { integral: flow ? "净流入与总流量" : "定积分与正负面积", accumulation: "累积面积的变化率", relationship: "微积分的基本原理" }[mode];
  return { variable, flow, args: { type: "calculus", output: "canvas", inputs: { mode, expression, domain, title }, parameters } };
}

export function directCalculus(query) {
  if (query.length > 190 || /(?:只要|只用|仅用)文字|不要画|别画|严格|证明|符号积分|求原函数|逐项|极限定义|反常积分|分段函数|积分中值|额外|另外|同时.{0,8}(?:证明|再画)|路程|位移|第[一二三四1-4]问|上一(?:题|轮|个)|再(?:用|做|问|给|求|比较)|(?:分割|划分|分成|分为)\s*\d|\d+\s*(?:个|块)(?:小)?矩形|用(?:左端点|中点|右端点)|(?:左端点|中点|右端点)(?:法|取样|矩形)|n\s*=|取样(?:为|取)/.test(query)) return null;
  const q = normalize(query.trim());
  if (overview.test(q)) return build("relationship", "x^2", [-2, 2], { a: 0, b: 1.5, x0: 1, h: .5 });
  if (/基本定理/.test(q) && /累积|积累|条带/.test(q)) {
    const match = accumulation.exec(q);
    const expression = match && expressionOf(match[1], "x");
    const a = match && readBound(match[2]);
    if (expression && Number.isFinite(a) && Math.abs(a) <= 1000)
      return build("accumulation", expression, [a, a + 3], { a, x0: a + 1, h: .5 });
  }
  if (!/定积分|黎曼和|有向面积|净流入.{0,22}总(?:流量|量)|流过的总量/.test(q)) return null;
  const formula = Array.from(q.matchAll(/\b[a-z][a-z0-9_]*\(([xt])\)\s*[=＝]\s*([^，。！？；;\n]+?)(?=\s+(?:在|从|由|对|关于|于)\s*|[,，。！？；;\n]|$)/g));
  const intervals = [...q.matchAll(new RegExp(bracket.source + "|" + span.source, "g"))];
  if (formula.length !== 1 || intervals.length !== 1 || (q.match(/[=＝]/g) || []).length !== 1) return null;
  const [, variable, raw] = formula[0];
  const expression = expressionOf(raw, variable);
  const [, left, right, from, to] = intervals[0], a = readBound(left ?? from), b = readBound(right ?? to);
  if (!expression || !Number.isFinite(a) || !Number.isFinite(b) || Math.max(Math.abs(a), Math.abs(b)) > 9000 || Math.abs(a-b) < .001) return null;
  const start = Math.min(a, b), end = Math.max(a, b), margin = (end - start) / 5;
  const flow = variable === "t" && /净流入|流过的总量/.test(q);
  return build("integral", expression, [flow && start >= 0 ? Math.max(0, start-margin) : start-margin, end+margin], { a, b }, variable, flow);
}
