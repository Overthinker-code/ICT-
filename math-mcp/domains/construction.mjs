import { scalarCompiler } from "../scalar-expression.mjs";

// This factory is shared by the MCP solver and the offline canvas.
export function constructionDomain(h, inputs, lessonTargets) {
  h.assertKeys(inputs, ["title", "window", "controls", "curves", "points", "segments", "readings", "translation"]);
  const text = (v, limit) => typeof v === "string" && v.trim() && v.length <= limit;
  const bounded = v => Number.isFinite(v) && Math.abs(v) <= 1e6;
  const { title = "题设交互构造", controls = {}, window: bounds = [-8, 8, -6, 6] } = inputs;
  if (!text(title, 64) || !Array.isArray(bounds) || bounds.length !== 4 ||
      !bounds.every(bounded) || bounds[1] - bounds[0] < 1e-5 || bounds[3] - bounds[2] < 1e-5)
    throw Error("请填写有效的构造标题和作图范围 [xmin,xmax,ymin,ymax]。");
  if (!controls || typeof controls !== "object" || Array.isArray(controls) || Object.keys(controls).length > 10)
    throw Error("一次构造最多定义 10 个可调参数。");
  const reserved = new Set(["x", "t", "pi", "e", "sqrt", "cbrt", "abs", "sin", "cos", "tan", "asin", "acos", "atan", "ln", "log", "exp", "floor", "ceil"]);
  const fields = {};
  for (const [key, spec] of Object.entries(controls)) {
    h.assertKeys(spec, ["label", "min", "max", "step"]);
    const { label = key, min, max, step = "any" } = spec;
    if (!/^[A-Za-z][A-Za-z0-9_]{0,19}$/.test(key) || reserved.has(key) || !text(label, 44) ||
        !bounded(min) || !bounded(max) || max <= min ||
        (step !== "any" && (!Number.isFinite(step) || step <= 0 || step > max - min)))
      throw Error("请核对可调参数 " + key + " 的标识、范围和步长。");
    fields[key] = h.field(label, min, max, step);
  }

  if (inputs.translation !== undefined) {
    h.assertKeys(inputs.translation,["x","y","first"]);
    if(inputs.translation.first!==undefined&&!["horizontal","vertical"].includes(inputs.translation.first))
      throw Error("平移先后顺序应为横向或竖向。");
    for(const [key,value] of [["h",inputs.translation.x],["k",inputs.translation.y]]) {
      if(!fields[key]||!bounded(value)||value<fields[key].min||value>fields[key].max)
        throw Error("平移起点必须位于 h 与 k 的可调范围内。");
    }
  }
  const compile = scalarCompiler(fields);

  const colors = ["mint","amber","blue","rose"];
  const list = (key, max) => {
    const items = inputs[key] ?? [];
    if (!Array.isArray(items) || items.length > max) throw Error("请精简构造中的 " + key + "。");
    return items;
  };
  const curves = list("curves", 12).map((c,i) => {
    h.assertKeys(c, ["label","x","y","min","max"]);
    const { label = "曲线 " + (i+1), x = "t", y, min = bounds[0], max = bounds[1] } = c;
    if (!text(label,60) || !bounded(min) || !bounded(max) || max <= min)
      throw Error("请核对曲线名称与起止参数。");
    return { label, min, max, x: compile(x,true), y: compile(y,true), color: colors[i%colors.length] };
  });
  const points = new Map();
  for (const point of list("points", 16)) {
    h.assertKeys(point, ["label","x","y","dragX","dragY"]);
    const { label,x,y,dragX,dragY } = point;
    if (!text(label,16) || points.has(label) ||
        (dragX !== undefined && (dragX !== x || !Object.hasOwn(fields,dragX))) ||
        (dragY !== undefined && (dragY !== y || !Object.hasOwn(fields,dragY))))
      throw Error("请使用不同的点名，拖动轴需要直接对应一个可调参数。");
    points.set(label,{ x:compile(x), y:compile(y), dragX, dragY });
  }
  const segments = list("segments", 28).map(segment => {
    h.assertKeys(segment, ["from","to"]);
    if (!points.has(segment.from) || !points.has(segment.to) || segment.from === segment.to)
      throw Error("线段两端须引用不同的已定义点。");
    return segment;
  });
  const keys = new Set();
  const measurements = list("readings", 12).map(spec => {
    h.assertKeys(spec, ["key","label","expression"]);
    const { key,label,expression } = spec;
    if (!/^[A-Za-z][A-Za-z0-9_]{0,19}$/.test(key ?? "") || !text(label,60) ||
        keys.has(key) || Object.hasOwn(fields,key)) throw Error("请为每个读数设置独立的标识。");
    keys.add(key);
    return { key,label,evaluate:compile(expression) };
  });
  if (!curves.length && !points.size) throw Error("请至少构造一条曲线或一个点。");

  return { title, fields, lessonTargets, solve(p) {
    const series = [], markers = [], coordinates = new Map();
    for (const curve of curves) {
      let run = [];
      const flush = () => { if (run.length > 1) series.push(h.line(run,curve.color)); run = []; };
      const ySpan = bounds[3] - bounds[2];
      for (let i = 0; i <= 440; i++) {
        const t = curve.min + (curve.max-curve.min)*i/440;
        const x = curve.x(p,t), y = curve.y(p,t);
        if (!bounded(x) || !bounded(y)) { flush(); continue; }
        const previous = run.at(-1);
        if (previous && Math.abs(previous[1]-y)>2*ySpan &&
            (previous[1]-bounds[2])*(y-bounds[2])<0) flush();
        run.push([x,y]);
      }
      flush();
    }
    for (const [label,point] of points) {
      const x = point.x(p), y = point.y(p);
      if (!bounded(x) || !bounded(y)) throw Error("点 " + label + " 在当前参数下没有有效坐标。");
      coordinates.set(label,[x,y]);
      markers.push(h.marker(x,y,label,{color:"amber",dragX:point.dragX,dragY:point.dragY}));
    }
    for (const {from,to} of segments) series.push(h.line([coordinates.get(from),coordinates.get(to)],"dim",{dash:true}));
    if (!series.length && !markers.length) throw Error("当前参数下没有可绘制的实数点，请核对定义域。");
    const readings = measurements.map(({key,label,evaluate})=>h.reading(key,label,evaluate(p)));
    const pointsText = [...coordinates].map(([name,[x,y]])=>name+" ("+h.format(x)+", "+h.format(y)+")");
    const readText = readings.filter(r=>Number.isFinite(r.value)).map(r=>r.label+" = "+h.format(r.value));
    return {
      diagram:h.plot(bounds,series,markers,{ equal: curves.length === 0 }), readings,
      formula: inputs.translation ? "移动顶点 P("+h.format(p.h)+", "+h.format(p.k)+")" : title,
      summary: [...pointsText,...readText].join(" · ") || "已按本题给出的表达式绘制曲线。",
      details:["曲线按当前参数数值采样。辅助点、线段与数值读数由题设表达式重新计算。"],
      legend:curves.map(c=>[c.color,c.label]),
    };
  } };
}
