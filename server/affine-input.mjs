import { namedLines } from "./linear-input.mjs";

// Read only complete, explicitly declared single-variable maps. Do not turn
// inequalities, a graph of an unknown function or a nonlinear example into
// an affine exercise. Execution order is opposite to mathematical nesting.
export function declaredChain(question) {
  if (
    typeof question !== "string" ||
    question.length > 2200 ||
    /[⁰¹²³⁴⁵⁶⁷⁸⁹]|分段|求导|反函数|仅当|定义域|区间|正整数|有理数|整数解|二次函数|区分.*顺序/.test(question)
  )
    return;
  const q = question.normalize("NFKC").replaceAll("−", "-");
  const definitions = namedLines(q, /(?<![A-Za-z_])([a-zA-Z])\s*\(\s*x\s*\)\s*=(?!=)/g);
  if (!definitions?.lines.size || definitions.lines.has("x")) return;
  const { lines, rest } = definitions;
  const compact = rest.replace(/\s+/g, "");
  const forms = [...compact.matchAll(/(?<![A-Za-z])(?:[a-zA-Z]\(){2,}x\)+/g)];
  let names;
  if (forms.length === 1) {
    const chain = forms[0][0].toLowerCase();
    names = chain.split("x")[0].split("(").filter(Boolean).reverse();
    if (!chain.endsWith("x" + ")".repeat(names.length))) return;
  } else if (forms.length === 0) {
    const sequence = compact.match(
      /先(?:用|算|过|执行|作用)?([a-z])(?:\(x\))?[,，]?(?:再|然后)(?:用|算|过|执行|作用)?([a-z])/i,
    );
    const pair = compact.match(/([a-z])[∘◦○]([a-z])/i);
    const repeated = compact.match(
      /(?:迭代|连续(?:映射|作用|计算|调用|应用|复合|代入)|复合|套(?:用)?(?:自己|两层)?|嵌套|重复(?:作用|计算|应用))(\d+|[二两三四五六])(?:遍|次|层)/,
    );
    if (sequence || pair)
      names = (sequence ? [sequence[1], sequence[2]] : [pair[2], pair[1]]).map((k) => k.toLowerCase());
    else if (repeated && lines.size === 1) {
      const count = Number(repeated[1]) || { 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6 }[repeated[1]];
      if (count < 2 || count > 6) return;
      names = Array(count).fill(lines.keys().next().value);
    }
  }
  if (
    !names ||
    names.length < 2 ||
    names.length > 6 ||
    names.some((k) => !lines.has(k)) ||
    lines.size !== new Set(names).size
  )
    return;
  return names.map((name) => ({ name, ...lines.get(name) }));
}

// A direct declaration outranks a transcription. Report order/arity changes
// to the planner rather than applying a mix of two incompatible definitions.
export function bindAffine(source, question) {
  const pipeline = declaredChain(question);
  if (!pipeline) return source;
  if (
    !Array.isArray(source?.pipeline) ||
    source.pipeline.length !== pipeline.length ||
    !source.pipeline.every((v, i) => typeof v?.name === "string" && v.name.toLowerCase() === pipeline[i].name)
  )
    throw RangeError(
      "请用 pipeline，按原式从内到外的顺序列出各层函数 " + pipeline.map((v) => v.name).join(" → ") + "。",
    );
  return { ...source, pipeline };
}
export function interceptTriangle(q) {
  return (
    /(?:两[条个]?)?坐标轴|横轴.{0,10}纵轴|[xyXY]轴.{0,12}[xyXY]轴|coordinate axes/i.test(q) &&
    /三角形|围成|triangle/i.test(q) &&
    /直线|一次函数|[yY]\s*=|straight line/i.test(q) &&
    /面积|截距|area|intercept/i.test(q) &&
    !/抛物线|平方|圆|双曲|两条直线|两直线|\^|²/.test(q)
  );
}
