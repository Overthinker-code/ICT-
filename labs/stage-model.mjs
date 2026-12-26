import {accumulationKeys,accumulationTerms} from "./stage-accumulation-model.mjs";
import {imagingKeys,beamKeys,imagingTerms,imagingReadings} from "./stage-imaging-model.mjs";
import {quotientKeys,quotientTerms,quotientReadings} from "./stage-quotient-model.mjs";
import {trendsKeys,trendsTerms} from "./stage-trends-model.mjs";
import {levelKeys,levelTerms,levelReadings} from "./stage-levels.mjs";
import { intersectionKeys,intersectionTerms,intersectionReadings } from "./stage-intersections.mjs";
import { stageCaptions } from "./stage-captions.mjs";
import { layerTerms, layerKeys } from "./stage-layers-model.mjs";
import { overlapArea } from "./stage-overlap.mjs";
import { orderConstruction, orderReadings } from "./stage-order.mjs";
import { compileCurve } from "./stage-curve.mjs";
import { scalarCompiler } from "../math-mcp/scalar-expression.mjs";

// An acyclic, data-only scene graph. The same bounded expressions drive
// graphics, measurements, replay and inverse dragging. Angles are radians.
const math = {
  min: (a, b) => Math.min(a, b),
  max: (a, b) => Math.max(a, b),
  clamp: (x, a, b) => Math.max(a, Math.min(b, x)),
  hypot: (x, y) => Math.hypot(x, y),
  atan2: (y, x) => Math.atan2(y, x),
  mod: (a, b) => a - b * Math.floor(a / b),
  step: (x) => (x >= 0 ? 1 : 0),
  // switch on a threshold, including equality on the upper branch
  select: (x, ge, lt) => (x >= 0 ? ge : lt),
};
// Constants and object internals cannot be bound. Ordinary host functions
// occupy the call namespace only, so e.g. a slider "step" is unambiguous.
const reserved = new Set(["pi", "e", "NaN", "Infinity", "constructor", "prototype"]);
const limit = 1e12;
const test = (condition, message) => {
  if (!condition) throw new RangeError(message);
};
const within = (n, bound = limit) => Number.isFinite(n) && Math.abs(n) <= bound;
const pointTypes = ["point", "pin", "ball", "wheel", "circle", "gear", "block", "tank", "source", "lens"];
const links = [
  "mirror",
  "rack",
  "line",
  "guide",
  "rod",
  "rope",
  "spring",
  "arrow",
  "ray",
  "track",
  "dimension",
  "band",
];
export const stageTypes = [...pointTypes, ...links, "area", "trail", "curve"];
const requireList = (a, min, max, field) => {
  test(
    Array.isArray(a) && a.length >= min && a.length <= max,
    field + " 需要 " + min + " 至 " + max + " 项。",
  );
  return a;
};
export function onGrid(knob, value) {
  const step = knob.step;
  const n = step ? knob.min + Math.round((value - knob.min) / step) * step : value;
  return Math.min(knob.max, Math.max(knob.min, Number(n.toPrecision(12))));
}
// Cancellation is relative to the two terms of the same quantity. Never
// apply an absolute speed cutoff to release from rest or a very short step.
export function pulleyMotion(law, time) {
  const v0 = law.heavyDownInitialSpeed, change = law.heavyDownAcceleration * time;
  const limit = delta => 8 * Number.EPSILON * Math.max(Math.abs(v0), Math.abs(delta));
  const speedError = limit(change), meanError = limit(change / 2);
  return {
    speed: Math.abs(v0 + change) <= speedError ? 0 : v0 + change,
    origin: time === 0 || Math.abs(v0 + change / 2) <= meanError,
    speedError, distanceError: time * meanError,
  };
}
export function stageCompiler(input, observeCall) {
  const controls = requireList(input.controls, 1, 8, "可操作参数 controls");
  const names = Object.create(null),
    anchors = new Set(),
    operations = [],
    geometric = [];
  const operands = [];
  const compile = scalarCompiler(names, limit, (op, tokens) => operands.push([op, tokens]), math, observeCall);
  const safeName = (key) =>
    test(
      typeof key === "string" &&
        /^[A-Za-z][a-zA-Z0-9_]{0,30}$/.test(key) &&
        !reserved.has(key) &&
        !Object.hasOwn(Object.prototype, key) &&
        !Object.hasOwn(names, key) &&
        !anchors.has(key),
      "名称 " + String(key).slice(0, 32) + " 重复、保留或无效。",
    );
  const connected = (id) => {
    test(anchors.has(id), "先定义锚点 " + String(id).slice(0, 32) + "，再使用。");
    return id;
  };
  const add = (key, resolve) => {
    safeName(key);
    names[key] = true;
    operations.push((s) => {
      const value = resolve(s);
      test(within(value), "量 " + key + " 超出定义域，请检查分母、根式和数值范围。");
      s[key] = value;
    });
  };
  for (const k of controls) {
    safeName(k.key);
    names[k.key] = true;
    test(
      [k.min, k.max, k.value].every((n) => within(n)) &&
        k.max > k.min &&
        k.value >= k.min &&
        k.value <= k.max,
      k.key + " 的初始值与范围不匹配。",
    );
    test(k.step == null || (within(k.step) && k.step > 0 && k.step <= k.max - k.min), k.key + " 步长无效。");
    if (k.discrete)
      test(
        k.step > 0 &&
          [k.value, k.max].every(
            (x) => Math.abs((x - k.min) / k.step - Math.round((x - k.min) / k.step)) <= 1e-7,
          ),
        k.key + " 的初值和上限都要落在离散刻度上。",
      );
  }
  const keys = new Set(controls.map((k) => k.key));
  test(keys.has(input.driver), "driver 须引用一个控件。");
  const driver = controls.find((c) => c.key === input.driver);
  for(const [family,termsFor,keys] of [[input.layers,layerTerms,layerKeys],[input.accumulation,accumulationTerms,accumulationKeys],[input.imaging,imagingTerms,input.imaging?.parallel?beamKeys:imagingKeys],[input.quotient,quotientTerms,quotientKeys],[input.trends,trendsTerms,trendsKeys],[input.levels,levelTerms,levelKeys],[input.intersections,intersectionTerms,intersectionKeys]]){
    if(!family)continue;
    for (const key of keys){safeName(key);names[key]=true;}
    operations.push(s=>{
      const terms=termsFor(family,s);
      for(const key of keys){
        test(within(terms[key]),"动态场景读数超出范围。");
        s[key]=terms[key];
      }
    });
  }
  const values=requireList(input.values ?? [], 0, 42, "中间量 values");
  const curves = [];
  const curveOnly = Array.isArray(input.objects) && input.objects.every(o => o?.type === "curve");
  const points=requireList(input.points, curveOnly ? 0 : 1, 44, "锚点 points");
  for (const p of orderConstruction(values,points)) {
    if (!points.includes(p)) {
      add(p.key,compile(p.expr));
      continue;
    }
    const { id } = p;
    safeName(id);
    test(
      (p.x != null || p.y != null ? 1 : 0) +
        Number(!!p.center) +
        Number(!!p.between) +
        Number(!!p.foot) +
        Number(!!p.meet) +
        Number(!!p.bounce) ===
        1,
      id + " 只用一种定位约束。",
    );
    if (p.drag) test(keys.has(p.drag), id + " 绑定了不存在的控件。");
    if (p.dragY)
      test(
        keys.has(p.dragY) && p.dragY !== p.drag && p.x === p.drag && p.y === p.dragY,
        "二维拖动需将两个不同控件分别直接绑定至横纵坐标。",
      );
    let solve;
    if (p.bounce) {
      const [source, hit, a, b] = requireList(p.bounce, 4, 4, "反射约束").map(connected);
      const clip = (p.clip ?? []).map((edge) => requireList(edge, 2, 2, "镜面端点").map(connected));
      const distance = p.span != null ? compile(p.span) : null;
      solve = (s, points) => {
        const S = points[source],
          P = points[hit],
          A = points[a],
          B = points[b];
        const t = Math.atan2(B.y - A.y, B.x - A.x),
          arrival = Math.atan2(P.y - S.y, P.x - S.x);
        let length = distance ? distance(s) : Math.hypot(B.x - A.x, B.y - A.y) * 0.46;
        test(within(length) && length > 0, "镜外光段的长度必须为正。");
        const ux = Math.cos(2 * t - arrival),
          uy = Math.sin(2 * t - arrival);
        for (const [m, n] of clip) {
          const a = points[m],
            b = points[n],
            ex = b.x - a.x,
            ey = b.y - a.y;
          const denom = ux * ey - uy * ex;
          if (Math.abs(denom) <= 1e-11 * Math.hypot(ex, ey)) continue;
          const dx = a.x - P.x,
            dy = a.y - P.y;
          const ahead = (dx * ey - dy * ex) / denom,
            where = (dx * uy - dy * ux) / denom;
          if (ahead > 1e-8 && where >= -1e-8 && where <= 1 + 1e-8) length = Math.min(length, 0.85 * ahead);
        }
        return { x: P.x + length * ux, y: P.y + length * uy };
      };
    } else if (p.center) {
      const center = connected(p.center),
        radius = compile(p.radius),
        angle = compile(p.angle);
      solve = (s, points) => {
        const base = points[center],
          r = radius(s),
          a = angle(s);
        test(within(r) && r >= 0 && within(a), id + " 的转动半径或角度无效。");
        return { x: base.x + r * Math.cos(a), y: base.y + r * Math.sin(a) };
      };
      geometric.push({ id, kind: "orbit", center, radius, angle });
    } else if (p.foot) {
      const [source,a,b] = requireList(p.foot,3,3,"垂足 [源点,直线端点,直线端点]").map(connected);
      solve = (_,points) => {
        const P=points[source], A=points[a], B=points[b];
        const dx=B.x-A.x, dy=B.y-A.y;
        const norm=Math.hypot(dx,dy);
        test(norm>1e-12, id+" 的投影基线退化为一点。");
        const ux=dx/norm, uy=dy/norm;
        const along=(P.x-A.x)*ux+(P.y-A.y)*uy;
        return {x:A.x+along*ux, y:A.y+along*uy};
      };
      geometric.push({id,kind:"foot",source,a,b});
    } else if (p.between) {
      const [a, b] = requireList(p.between, 2, 2, "分点基准").map(connected),
        ratio = compile(p.ratio ?? 0.5);
      solve = (s, points) => {
        const A = points[a],
          B = points[b],
          f = ratio(s);
        return { x: A.x + (B.x - A.x) * f, y: A.y + (B.y - A.y) * f };
      };
      geometric.push({ id, kind: "between", a, b, ratio });
    } else if (p.meet) {
      const [a, b] = requireList(p.meet, 2, 2, "圆心").map(connected);
      const [r1, r2] = requireList(p.radii, 2, 2, "两段定长").map((x) => compile(x));
      const side = compile(p.side ?? 1);
      solve = (s, points) => {
        const A = points[a],
          B = points[b],
          dx = B.x - A.x,
          dy = B.y - A.y,
          d = Math.hypot(dx, dy),
          r = r1(s),
          t = r2(s),
          sigma = side(s);
        test(
          r > 0 && t > 0 && within(r) && within(t) && within(sigma) && sigma !== 0,
          id + " 的杆长必须为正，分支方向不能为零。",
        );
        const tol = 16 * Number.EPSILON * Math.max(d, r, t);
        test(d > tol, id + " 的两圆心重合，无法唯一定位。");
        test(
          d >= Math.abs(r - t) - tol && d <= r + t + tol,
          id + " 不可达，圆心距必须在两段长度之差与和之间。",
        );
        const along = ((r - t) * (r + t) + d * d) / (2 * d);
        const h = Math.sign(sigma) * Math.sqrt(Math.max(0, (r + along) * (r - along)));
        return { x: A.x + (along * dx - h * dy) / d, y: A.y + (along * dy + h * dx) / d };
      };
      geometric.push({ id, kind: "meet", a, b, r1, r2, side });
    } else {
      // orderConstruction already compiled the Cartesian scalar producers.
      solve = (s) => ({ x: s[id + "_x"], y: s[id + "_y"] });
    }
    anchors.add(id);
    if (p.x == null && p.y == null) for (const suffix of ["_x", "_y"]) {
      safeName(id + suffix);
      names[id + suffix] = true;
    }
    operations.push((s, points) => {
      const P = solve(s, points);
      test(within(P.x, 1e9) && within(P.y, 1e9), id + " 在这里没有有限坐标。");
      points[id] = P;
      s[id + "_x"] = P.x;
      s[id + "_y"] = P.y;
    });
  }
  const items = requireList(input.objects, 1, 64, "绘图物件 objects");
  // Named regions bind measurements to visible geometry. Resolve them before
  // readings so a shape cannot depend on the overlap that it defines.
  const regions = new Map();
  for (const item of items) {
    if (item.shape == null) continue;
    test(typeof item.shape==="string" && /^[a-zA-Z][a-zA-Z0-9_]{0,30}$/.test(item.shape) &&
      !regions.has(item.shape), "区域 shape 必须是唯一的英文标识。");
    test(item.show==null, "测量区域须全程可见。");
    if(item.type==="circle") {
      const name=connected(item.at),radius=compile(item.r);
      regions.set(item.shape, s=>({type:"circle",nodes:[coordinate(s,name)],r:radius(s)}));
    } else {
      test(item.type==="area","只给圆盘 circle 或凸多边形 area 指定 shape。");
      const ids=requireList(item.points,3,16,"区域顶点").map(connected);
      regions.set(item.shape,s=>({type:"area",nodes:ids.map(id=>coordinate(s,id))}));
    }
  }
  function coordinate(s,id) { return {x:s[id+"_x"],y:s[id+"_y"]}; }
  const readings = requireList(input.readings, 1, 9, "读数 readings");
  for (const r of orderReadings(readings)) {
    test([r.distance,r.area,r.overlap].filter(Boolean).length<=1,r.key+" 只能使用一种几何测量。");
    if (r.overlap) {
      const [a,b]=requireList(r.overlap,2,2,"交叠区域");
      test(a!==b && regions.has(a) && regions.has(b),"overlap 须引用两个不同的 shape 区域名。");
      test(r.expr==null,"交叠面积由图形直接测量，请移除同一读数的 expr。");
      const left=regions.get(a),right=regions.get(b);
      add(r.key,s=>overlapArea(left(s),right(s)));
    } else if (r.area) {
      const ids = requireList(r.area,3,r.fractionOf ? 16 : 12,"区域顶点").map(connected);
      test(new Set(ids).size===ids.length,"区域应沿边界列出不同顶点，不必重复起点。");
      let whole;
      if (r.fractionOf != null) {
        const part = items.find(o => o.shape === r.region), all = items.find(o => o.shape === r.fractionOf);
        test(part?.type==="area" && all?.type==="area" && part!==all && r.expr==null &&
          (!r.unit || r.unit==="%") && JSON.stringify(part.points)===JSON.stringify(ids),
          "面积占比须绑定两个不同的可见多边形，单位留空或填 %。");
        whole = regions.get(r.fractionOf);
        test(whole && regions.has(r.region),"区域名称无效。");
      }
      const side = (a,b,c) => (b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x);
      // Fan triangulation relative to the first vertex, stable under large translations.
      function twice(nodes) {
        let sum = 0;
        for (let i=2; i<nodes.length; i++) sum += side(nodes[0],nodes[i-1],nodes[i]);
        return sum;
      }
      add(r.key,s=>{
        const part = ids.map(id=>coordinate(s,id)), num = Math.abs(twice(part));
        if (!whole) return num/2;
        const ring = whole(s).nodes, den = twice(ring), dir = Math.sign(den);
        test(Number.isFinite(den) && dir!==0,"整体面积须大于零。");
        for (const [i,a] of ring.entries()) {
          const b = ring[(i+1)%ring.length];
          for (const p of ring) if (p!==a && p!==b)
            test(dir*side(a,b,p)>0,"整体须为严格凸多边形。");
          for (const p of part)
            test(dir*side(a,b,p)>=-64*Number.EPSILON*Math.abs(den),"部分区域超出整体。");
        }
        // Consecutive corners may coalesce as the area vanishes at an endpoint.
        const edge = part.filter((p,i)=>{
          const q = part[(i+1)%part.length];
          return p.x!==q.x || p.y!==q.y;
        });
        if (edge.length>=3 && edge.some(p=>side(edge[0],edge[1],p)!==0)) {
          for (const [i,a] of edge.entries()) {
            const b=edge[(i+1)%edge.length];
            for (let j=i+2; j<edge.length; j++) {
              if (!i && j===edge.length-1) continue;
              const c=edge[j], d=edge[(j+1)%edge.length];
              if (["x","y"].some(k=>Math.max(a[k],b[k])<Math.min(c[k],d[k]) ||
                                     Math.max(c[k],d[k])<Math.min(a[k],b[k]))) continue;
              test(side(a,b,c)*side(a,b,d)>0 || side(c,d,a)*side(c,d,b)>0,"部分区域边界自交。");
            }
          }
        }
        const ratio = num/Math.abs(den);
        test(ratio<=1+1e-12,"面积占比超出范围。");
        return Math.min(1,ratio)*(r.unit==="%" ? 100 : 1);
      });
    } else if (r.distance) {
      const [a, b] = requireList(r.distance, 2, 2, "距离").map(connected);
      add(r.key, (s) => Math.hypot(s[a + "_x"] - s[b + "_x"], s[a + "_y"] - s[b + "_y"]));
    } else if (r.expr === r.key && Object.hasOwn(names, r.key) && !keys.has(r.key)) {
      // A named intermediate can also be a visible measurement.
    } else add(r.key, compile(r.expr));
  }
  test(new Set(readings.map((r) => r.key)).size === readings.length, "读数名不能重复。");
  const bindCaption = stageCaptions(input);
  const shapes = items.map((item, index) => {
    const { type } = item;
    test(stageTypes.includes(type), "未知物件 " + String(type).slice(0, 30) + "。");
    let curve;
    if (type === "curve") {
      safeName(item.param);
      test(curves.length < 8, "每个场景最多绘制 8 条参数曲线。");
      test(["at", "from", "to", "points", "w", "h", "r", "angle", "teeth"].every(k => item[k] == null),
        "curve 由局部参数及 x、y 坐标定义，请移除无关的锚点和尺寸。");
      curve = compileCurve(item, { compile, names, math, limit, globals: operands });
      curves.push(curve);
    }
    const refs = curve ? [] : (
      type === "area"
        ? requireList(item.points, 3, 16, "填色区域")
        : links.includes(type)
          ? [item.from, item.to]
          : [item.at]
    ).map(connected);
    const fields = Object.create(null);
    if (item.baseY != null) {
      test(type === "curve", "水平填色基线 baseY 仅用于 curve。");
      fields.baseY = compile(item.baseY);
    }
    if (["circle", "gear", "wheel", "rack"].includes(type)) test(item.r != null, "轮与圆环需给出正半径 r。");
    if (["tank", "block", "lens"].includes(type))
      test(item.w != null && item.h != null, "容器、方块和透镜需给出宽 w 和高 h。");
    if (item.shade!=null) test(type==="tank" && item.fill!=null,"颜色深浅须绑定有液位的容器。");
    if(item.fill!=null)test(["tank","block","area"].includes(type),"液位只用于 tank，透明度用于 block 和填色区域。");
    if(item.texture!=null)test(type==="block" && item.texture==="landscape","示意图纹理需使用 block 的 landscape。");
    if (type === "rack") test(item.teeth != null, "齿条应给出配对齿轮的齿数。");
    for (const name of ["w", "h", "r", "angle", "fill", "shade", "show", "teeth"])
      if (item[name] != null) {
        // Only visibility predicates accept comparisons. Arithmetic remains a
        // bounded grammar (no eval, no object access, no chained conditions).
        const value = item[name];
        const predicate =
          name === "show" && typeof value === "string" && /[=<>!]/.test(value) && !value.includes("select");
        fields[name] = compile(predicate ? "select(" + value + ",1,0)" : value);
      }
    if (item.tangentTo != null) {
      test(["line", "rod", "band", "rope", "ray"].includes(type), "相切约束需要直线段。");
      const targets = requireList(item.tangentTo, 1, 4, "tangentTo");
      test(new Set(targets).size === targets.length && targets.every(id =>
        typeof id === "string" && items.filter(o => (o.type === "circle" || o.type === "wheel") && o.at === id).length === 1),
        "每个相切目标须用唯一的圆心点名指明。");
    }
    const caption = bindCaption(item);
    return (s, points) => {
      const obj = {
        index,
        type,
        tone: item.tone,
        ...(item.texture && {texture:item.texture}),
        ...(item.tangentTo != null && {tangentTo:item.tangentTo}),
        label: caption(s, points),
        refs,
        nodes: curve ? curve.sample(s) : refs.map((id) => points[id]),
      };
      for (const [f, run] of Object.entries(fields)) {
        const n = run(s);
        test(within(n, 1e9), "第 " + (index + 1) + " 个物件的 " + f + " 无效。");
        if (["w", "h", "r"].includes(f)) test(n > 0, "第 " + (index + 1) + " 个物件的尺寸必须为正。");
        if (f === "shade") test(n>=-1e-8 && n<=1+1e-8,"颜色深浅须归一化到 0 到 1。");
        if (f === "fill")
          test(n >= -1e-8 && n <= 1 + 1e-8, type!=="tank" ? "不透明度必须在 0 到 1 之间。" : "液面比例必须在 0 与 1 之间，请计算溢出或放空的时刻。");
        if (f === "teeth") test(Number.isInteger(n) && n >= 4 && n <= 96, "齿数需为 4 到 96 的整数。");
        obj[f] = n;
      }
      return obj;
    };
  });
  const checks = requireList(input.checks ?? [], 0, 12, "约束 checks").map((c) => {
    test(["eq", "ge", "le"].includes(c.op ?? "eq"), "约束运算须为 eq、ge 或 le。");
    return { label: c.label, op: c.op ?? "eq", left: compile(c.left), right: compile(c.right) };
  });
  const defaults = Object.fromEntries(controls.map((c) => [c.key, c.value]));
  function evaluate(parameters, draw) {
    const vars = Object.create(null),
      points = Object.create(null);
    for (const c of controls) {
      const value = parameters[c.key];
      test(within(value) && value >= c.min && value <= c.max, c.key + " 超过可操作范围。");
      if (c.discrete) test(Math.abs(onGrid(c, value) - value) <= c.step * 1e-7, c.key + " 不在离散刻度上。");
      vars[c.key] = value;
    }
    for (const run of operations) run(vars, points);
    const objects = draw.map((build) => build(vars, points)).filter((o) => o.show == null || o.show > 0);
    const measurements = Object.fromEntries(readings.map(({ key }) => [key, vars[key]]));
    // Older hoists used a direct sum. Correct only a verified zero event
    // whose stored expression also falls inside its own rounding bound.
    const law = input.rigging?.law;
    if (input.rigging?.spec?.hoist && law?.system === "fixedPulley" && law.unit === "m") {
      const m = pulleyMotion(law, vars[law.time]);
      if (!m.speed && Math.abs(measurements.rightSpeed) <= m.speedError) measurements.rightSpeed = 0;
      if (m.origin && Math.abs(measurements.rightPosition) <= m.distanceError) measurements.rightPosition = 0;
    }
    for (const check of checks) {
      const l = check.left(vars),
        r = check.right(vars),
        t = 1e-7 * Math.max(1, Math.abs(l), Math.abs(r));
      test(
        within(l) &&
          within(r) &&
          (check.op === "eq" ? Math.abs(l - r) <= t : check.op === "ge" ? l >= r - t : l <= r + t),
        "约束未满足：" + check.label + (Number.isFinite(l) && Number.isFinite(r)
          ? "，左侧 "+Number(l.toPrecision(7))+"，右侧 "+Number(r.toPrecision(7))+"。"
          : "，表达式未定义。若为比例约束，请使用等价乘积式并核对零点，不要删除约束。"),
      );
    }
    return { vars, points, measurements, objects };
  }
  const frame = (parameters = defaults) => evaluate(parameters, shapes);
  // Drag inversion and trails inspect dozens of positions per tick. Do not
  // tessellate unrelated curves for these off-screen point probes. The actual
  // displayed frame and all audited frames always go through the full graph.
  const probes = curves.length ? shapes.filter((_, i) => items[i].type !== "curve") : shapes;
  const probe = (parameters = defaults) => evaluate(parameters, probes).points;
  return { input, frame, probe, defaults, controls, driver, geometric, readings, checks, operands, curves };
}

// Keep fixed-width numeric frames for drawing. An impossible construction
// has no height, area or foot: do not forward placeholder zeroes to the tutor.
export function stageReadings(input, readings){
  if(input.slider && readings.gap>0)return {width:readings.width,gap:readings.gap};
  if(input.imaging)return imagingReadings(readings);
  if(input.quotient)return quotientReadings(readings);
  if(input.levels)return levelReadings(readings);
  if(input.intersections)return intersectionReadings(input.intersections,readings);
  if (input.field && !readings.defined) return {defined: 0};
  if(input.chain?.rail && (readings.residual>0 || readings.span===0)){
    // The nearby pose is only an illustration. It is not a solution at
    // the requested slider position, nor a unique pose at coincident pivots.
    const {elbowX,elbowY,baseAngle,jointAngle,...defined}=readings;
    return defined;
  }
  if(input.span && (!readings.base || !readings.reachable)){
    const {height, area, foot, ...meaningful}=readings;
    return meaningful;
  }
  return readings;
}
