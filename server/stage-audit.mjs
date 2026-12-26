import { checkAxisClaims } from "./stage-vectors.mjs";
import { transitionAudit } from "./stage-transition.mjs";
import { vectorDisplayProbe } from "./stage-vector-display.mjs";
import { verifyLayers } from "./stage-layers.mjs";
import { verifyAccumulation } from "./stage-accumulation.mjs";
import { verifyHelix } from "./stage-helix.mjs";
import { verifyImaging } from "./stage-imaging.mjs";
import { verifyQuotient } from "./stage-quotient.mjs";
import { verifyLevelFrame } from "./stage-levels.mjs";
import { verifyIntersectionsFrame } from "./stage-intersections.mjs";
import { verifyProjectionsFrame } from "./stage-projections.mjs";
import { verifyFieldFrame } from "./stage-field.mjs";
import { verifyTrendsFrame } from "./stage-trends.mjs";
import { verifySliderFrame } from "./stage-slider.mjs";
import { verifySpanFrame } from "./stage-span.mjs";
import { stageCompiler, onGrid, stageReadings } from "../labs/stage-model.mjs";
import { axisSamples, jointSamples, auditOperands, polynomialRange } from "./plot-domain.mjs";
import { verifyRollingFrame } from "./stage-rolling.mjs";
import { verifyChainFrame } from "./stage-chain.mjs";
import { railMotion } from "../labs/stage-chain.mjs";
import { verifyRayPath } from "./stage-optics.mjs";
import { reconcileLinkageStops, verifyLinkageFrame } from "./stage-linkage.mjs";
import { verifyTransmissionFrame } from "./stage-transmission.mjs";
import { verifyFlightFrame } from "./stage-flight.mjs";
import { verifyProfileFrame } from "./stage-profile.mjs";
import { verifyMotionFrame } from "./stage-motion.mjs";
import { verifyBalance } from "./stage-balance.mjs";
import { stageBindings } from "./stage-bindings.mjs";
import { fail, result, same } from "./experiment-rules.mjs";

import { checkEvents } from "./stage-events.mjs";
import { auditRates, checkCurrentRates, strokeContacts, inspectAreas, measuredRegions, inspectOverlaps, inspectAngles } from "./stage-witness.mjs";

function auditModel(input) {
  const model = stageCompiler(input);
  const contours = new Map();
  for (const [i, o] of input.objects.entries()) {
    if (o.type !== "contour" && o.type !== "clip") continue;
    const areas = input.readings.filter(r =>
      (r.region != null && r.region === o.shape) ||
      (o.readout === r.key && !r.fractionOf && !r.overlap &&
        (/(?:面积|area)$/i.test(r.label) || /(?:\^2|²|2)$/i.test(r.unit))),
    );
    contours.set(i, areas);
  }
  const angles = input.readings.filter(r => r.angle);
  return { ...model, verifyTransfer: input.transition && transitionAudit(input.transition), contours, angles, bindings: stageBindings(input), regions: measuredRegions(input) };
}

// Check signed triangle area directly, without using the construction's
// projection/determinant parameter. Include coordinate round-off for a small
// construction translated far from zero.
function checkIncidence(id, P, A, B) {
  const x = B.x - A.x, y = B.y - A.y;
  const span = Math.hypot(x, y);
  const residual = Math.abs((P.x - A.x) * y - (P.y - A.y) * x) / span;
  const noise = 8 * Number.EPSILON * Math.max(Math.abs(P.x), Math.abs(P.y), Math.abs(A.x), Math.abs(A.y));
  if (residual > noise || !Number.isFinite(residual))
    same(id + " 交点与直线共线", residual, 0, Math.hypot(P.x - A.x, P.y - A.y));
}

// Independent from the ordered clipper: enumerate pairwise intersections
// of supporting lines, then retain only feasible candidates. The rectangle
// bounds the result, so these include every extreme point, even for a
// segment or isolated point. A coincident line needs no artificial vertex.
function checkClip({ box:[x,y,w,h], planes }, nodes) {
  const lines = [[-1,0,-x],[1,0,x+w],[0,-1,-y],[0,1,y+h], ...planes];
  const noise = 512 * Number.EPSILON * Math.max(Math.abs(x),Math.abs(y),w,h);
  const inside = p => lines.every(([a,b,c]) => a*p.x+b*p.y-c <= noise*Math.hypot(a,b));
  if (!nodes.every(inside)) fail("area","裁剪顶点超出矩形或半平面约束。");
  for (let i = 0; i < lines.length; i++) {
    const [a,b,c] = lines[i];
    for (let j = i+1; j < lines.length; j++) {
      const [d,e,f] = lines[j], det = a*e-b*d;
      const scale = Math.hypot(a,b)*Math.hypot(d,e);
      if (Math.abs(det) <= 64 * Number.EPSILON * scale) continue;
      const p = { x:(c*e-b*f)/det, y:(a*f-c*d)/det };
      if (inside(p) && !nodes.some(q => Math.hypot(q.x-p.x,q.y-p.y) <= 4*noise*scale/Math.abs(det)))
        fail("area","裁剪结果缺少满足全部约束的边界交点。");
    }
  }
}

// Back-substitute constraints in Cartesian coordinates independently of how
// the model finds the points. Squared lengths alone lose the elbow branch.
function inspectGeometry(model, { vars: s, points, objects }) {
  for (const g of model.geometric) {
    const P = points[g.id],
      origin = points[g.center ?? g.a],
      B = points[g.b];
    const dx = P.x - origin.x,
      dy = P.y - origin.y;
    const distance = Math.hypot(dx, dy);
    if (g.kind === "orbit") {
      same(g.id + " 轨道半径", distance, g.radius(s), g.radius(s));
      if (distance > 1e-9)
        same(g.id + " 相位", (Math.cos(g.angle(s)) * dx + Math.sin(g.angle(s)) * dy) / distance, 1);
    } else if (g.kind==="foot") {
      const S=points[g.source], u=B.x-origin.x, v=B.y-origin.y;
      const scale=(u*u+v*v)+Math.hypot(u,v)*Math.hypot(S.x-P.x,S.y-P.y);
      same(g.id+" 垂足与基线共线",dx*v-dy*u,0,scale);
      same(g.id+" 投影方向正交",(S.x-P.x)*u+(S.y-P.y)*v,0,scale);
    } else if (g.kind === "cross") {
      checkIncidence(g.id, P, origin, B);
      checkIncidence(g.id, P, points[g.c], points[g.d]);
    } else if (g.kind === "secant") {
      const A = points[g.a], x = B.x - A.x, y = B.y - A.y, r = g.radius(s);
      checkIncidence(g.id, P, A, B);
      const noise = 8 * Number.EPSILON * Math.max(Math.abs(origin.x), Math.abs(origin.y));
      if (Math.abs(distance - r) > noise) same(g.id + " 交点到圆心距离", distance, r);
      // Along the directed chord the radius has a signed projection. Merely
      // testing its length cannot distinguish the two roots.
      if ((dx * x + dy * y) * g.side(s) < -(1e-9 * r + noise) * Math.hypot(x, y))
        fail("branch", g.id + " 的线圆交点分支与指定方向不一致。");
    } else if (g.kind === "between") {
      const x = B.x - origin.x,
        y = B.y - origin.y,
        scale = x * x + y * y;
      same(g.id + " 共线", dx * y - dy * x, 0, scale);
      same(g.id + " 分点", dx * x + dy * y, g.ratio(s) * scale, scale);
    } else {
      same(g.id + " 第一杆长", distance, g.r1(s));
      same(g.id + " 第二杆长", Math.hypot(P.x - B.x, P.y - B.y), g.r2(s));
      const side = (B.x - origin.x) * dy - (B.y - origin.y) * dx;
      if (side * Math.sign(g.side(s)) < -1e-9 * g.r1(s) * g.r2(s))
        fail("branch", g.id + " 的装配方向发生翻转。");
    }
  }
  if (model.angles.length) inspectAngles(model.angles,points,s);
  for (const obj of objects) if (obj.integral != null) {
    const item = model.input.objects[obj.index];
    const areas = model.readings.filter(r => !r.fractionOf && !r.overlap && !r.rateOf &&
      (item.readout === r.key || r.region && r.region === item.shape || /^(?:.*面积|area)$/i.test(r.label)));
    const linked = areas.find(r => item.readout === r.key || r.region && r.region === item.shape)
      ?? (areas.length === 1 && model.input.objects.filter(o => o.type==="area").length === 1 ? areas[0] : null);
    if (linked && !linked.region && !linked.area && !linked.distance &&
        /面积|area/i.test(linked.label) && !/有向|带符号|signed/i.test(linked.label)) {
      const calculated = obj.integral;
      if (Math.abs(s[linked.key]-calculated)>1e-7+1e-5*Math.max(Math.abs(s[linked.key]),calculated))
        fail("area","曲边区域积分与" + linked.label + "不符，请检查交点或面积公式。");
    }
  }
  inspectAreas(model.regions,points,s,objects);
  if (model.readings.some(r => r.overlap)) inspectOverlaps(model.input,objects,s);
  for (const [index, sample] of model.clips) {
    const nodes = objects.find(o => o.index === index)?.nodes ?? [];
    checkClip(sample(s),nodes);
    if (!nodes.length) for (const r of model.contours.get(index))
      same(r.label + " 空集面积", s[r.key], 0);
  }
  // Bind the independent edge-integral witness to this frame's real vertices.
  // They are indexed locally; inventing global point names would leak indices
  // across contours and invalidate a replay when the vertex count changes.
  if (model.contours.size) for (const { index, nodes } of objects) {
    const areas = model.contours.get(index);
    if (!areas?.length) continue;
    const area = Array.from(nodes.keys());
    inspectAreas(areas.map(r => ({ ...r, area })), nodes, s);
  }
  for (const r of model.readings) {
    if (!r.distance) continue;
    const [a, b] = r.distance.map((id) => points[id]);
    same(r.label, s[r.key] ** 2, (a.x - b.x) ** 2 + (a.y - b.y) ** 2);
  }
}

function inspectFrame(model, p) {
  let shot;
  try {
    shot = model.frame(p);
  } catch (e) {
    const collapsed = model.input.shapeSource?.angleKeys?.some(key => e.message.startsWith("量 " + key + " "));
    fail(
      collapsed ? "angle" : "state",
      (collapsed ? "三点夹角的端点与顶点重合，射线方向未定义。请调整点位或参数范围。" : e.message) +
        " 对应参数 " +
        Object.entries(p)
          .map(([k, v]) => k + "=" + Number(v.toPrecision(6)))
          .join(", ") +
        "。",
    );
  }
  inspectGeometry(model, shot);
  model.verifyTransfer?.(shot);
  if (shot.objects.some(o => o.tangentTo)) strokeContacts(shot.objects);
  if(model.input.layers) verifyLayers(model.input.layers,shot);
  if(model.input.accumulation) verifyAccumulation(model.input.accumulation,shot);
  if(model.input.helix) verifyHelix(model.input.helix,shot,model.input);
  if(model.input.imaging) verifyImaging(model.input.imaging,shot);
  if(model.input.quotient) verifyQuotient(model.input.quotient,shot);
  if(model.input.levels) verifyLevelFrame(model.input.levels,shot);
  if(model.input.intersections) verifyIntersectionsFrame(model.input.intersections,shot,model.input);
  if(model.input.projections) verifyProjectionsFrame(model.input.projections,shot,model.input);
  verifyFieldFrame(model.input.field, shot, model.input);
  if(model.input.trends) verifyTrendsFrame(model.input.trends,shot,model.input);
  verifySliderFrame(model.input.slider,shot);
  verifySpanFrame(model.input.span, shot);
  verifyTransmissionFrame(model.input.transmission, shot);
  verifyFlightFrame(model.input.flight, shot);
  verifyProfileFrame(model.input.profile, shot);
  verifyMotionFrame(model.input.motion, shot);
  verifyBalance(model.input.balance, shot);
  verifyRollingFrame(model.input, shot);
  verifyChainFrame(model.input.chain, shot, model.input);
  verifyRayPath(model.input, shot);
  verifyLinkageFrame(model.input, shot);
  model.bindings.inspect(shot);
  if (
    !shot.objects.some(
      (o) =>
        o.type !== "trail" &&
        o.type !== "guide" &&
        (o.nodes.length === 1 ||
          o.nodes.some((n) => Math.hypot(n.x - o.nodes[0].x, n.y - o.nodes[0].y) > 1e-10)),
    )
  )
    fail("empty", "此时没有可见的主体，请保留装置或参考轮廓。");
  return shot;
}

export function checkStageFrame(input, p, m) {
  const model = auditModel(input);
  const shot = inspectFrame(model, p);
  const visible = stageReadings(input, shot.measurements);
  if(input.helix){
    if(Object.keys(m).length!==Object.keys(visible).length)fail("helix","须提交完整的轨迹读数。");
    // Atomic-scale positions and periods must not be rounded to zero by the
    // general absolute tolerance used for macroscopic diagrams.
    verifyHelix(input.helix,{...shot,measurements:m},input);
  }
  if(input.trends && (Object.keys(m).length!==Object.keys(visible).length||
    Object.keys(visible).some(k=>m[k]!==visible[k])))fail("trends","提交的观测序号、原始读数或对应的差值与时序不一致。");
  if(input.slider && Object.keys(m).some(k=>!Object.hasOwn(visible,k)))fail("slider","越界状态不能报告高度或标记坐标。");
  if(input.imaging?.parallel && (Object.keys(m).some(k=>!Object.hasOwn(visible,k)) ||
    (input.imaging.fixedScreen && Object.hasOwn(p,"screenAt"))))
    fail("imaging","平行光束只可提交实际可调的参数和屏上几何读数。未给束径时，只能记录直径比。");
  if(input.imaging && Object.keys(m).some(k=>!Object.hasOwn(visible,k)))
    fail("imaging","物在焦面时没有有限的像距或放大率。");
  if(input.quotient && Object.keys(m).some(k=>!Object.hasOwn(visible,k)))
    fail("quotient","定义域外或超过读数量程时不能提交函数值。");
  if(input.levels && Object.keys(m).some(k=>!Object.hasOwn(visible,k)))
    fail("levels","不能在没有函数值时提交探针读数。");
  if(input.intersections && Number.isFinite(visible.delta) && Number.isFinite(m.delta) &&
    Math.sign(visible.delta)!==Math.sign(m.delta))
    fail("intersections","判别式的符号与交点个数不一致。");
  if(input.intersections && Object.keys(m).some(k=>!Object.hasOwn(visible,k)))
    fail("intersections","只能记录当前方程中存在的实交点和有效读数。");
  if (input.field && !visible.defined && Object.keys(m).some(k => k !== "defined"))
    fail("singularity", "场源处方向和大小均未定义，不能记录为零。");
  if (input.chain?.rail && Object.keys(m).some(k => !Object.hasOwn(visible, k)))
    fail("assembly", "导轨在此处没有唯一装配，不能把示意位置当作实测读数。");
  for (const { key, label } of model.readings) {
    if (Object.hasOwn(visible, key) || m[key] !== undefined) same(label, m[key], shot.measurements[key]);
  }
  return result(
    "动态场景 · 当前状态",
    "控件范围",
    "读数复算",
    ...checkCurrentRates(model, p, shot.measurements),
    ...geometryChecks(model),
    ...(model.angles.length ? ["三点夹角独立复算"] : []),
    ...(model.regions.length?["区域边界与面积复算"]:[]),
    ...(model.verifyTransfer ? ["状态转移逆向复算", "总量守恒与流向核对"] : []),
    ...model.bindings.rules,
    ...model.checks.map((c) => c.label),
  );
}

function geometryChecks(model) {
  if (!model.geometric.length) return [];
  const rules = ["几何约束回代"];
  if (model.geometric.some(g => g.kind === "cross")) rules.push("交点与两直线共线");
  if (model.geometric.some(g => g.kind === "secant")) rules.push("线圆交点、半径与分支方向");
  return rules;
}

// Two sampled frames can both have finite intersections but lie on opposite
// sides of a pole. Probe the sign change, not just its endpoints. A stepped
// choice can switch directions discontinuously, so only reject a real failure
// of the solver and never interpolate across discrete settings.
function crossingProbe(model) {
  const crosses = model.geometric.filter(g => g.kind === "cross");
  if (!crosses.length) return;
  const discrete = model.controls.filter(c => c.discrete);
  const prior = new Map();
  let budget = 192;
  function sign(points, g) {
    const A = points[g.a], B = points[g.b], C = points[g.c], D = points[g.d];
    return Math.sign((B.x - A.x) * (D.y - C.y) - (B.y - A.y) * (D.x - C.x));
  }
  return (state, points) => {
    if (!budget) return;
    const key = discrete.map(c => state[c.key]).join(",");
    const before = prior.get(key);
    const signs = crosses.map(g => sign(points, g));
    prior.set(key, { state, signs });
    if (!before) return;
    for (const [i, g] of crosses.entries()) {
      if (signs[i] === before.signs[i]) continue;
      let a = before.state, b = state;
      for (let k = 0; k < 48 && budget; k++, budget--) {
        const m = Object.fromEntries(model.controls.map(({ key }) => [key, (a[key] + b[key]) / 2]));
        try {
          if (sign(model.probe(m), g) === signs[i]) b = m;
          else a = m;
        } catch (err) {
          fail("geometry", err.message + " 对应参数 " + JSON.stringify(m) + "。");
        }
      }
    }
  };
}

function framing() {
  let left = Infinity,
    right = -Infinity,
    bottom = Infinity,
    top = -Infinity;
  const include = (x, y, r = 0, h = r) => {
    left = Math.min(left, x - r);
    right = Math.max(right, x + r);
    bottom = Math.min(bottom, y - h);
    top = Math.max(top, y + h);
  };
  return {
    add({ objects }) {
      for (const o of objects) {
        const c = Math.abs(Math.cos(o.angle ?? 0)),
          s = Math.abs(Math.sin(o.angle ?? 0));
        const w = (o.w ?? 0) / 2,
          h = (o.h ?? 0) / 2;
        const r =
          (o.r ?? 0) *
          (o.type === "gear" ? 1 + 2 / (o.teeth || 12) : o.type === "rack" ? 5 / (o.teeth || 12) : 1);
        for (const p of o.nodes) include(p.x, p.y, Math.max(r, c * w + s * h), Math.max(r, s * w + c * h));
        if (o.baseY != null) include(o.nodes[0].x, o.baseY);
      }
    },
    get bounds() {
      const a = Math.max(right - left, top - bottom);
      if (!(a > 1e-10 && Number.isFinite(a))) fail("geometry", "画面缺少可分辨的空间尺度。");
      return { left, right, bottom, top };
    },
  };
}

function railSamples(model) {
  const rail=railMotion(model.input.chain);
  const positions=[...rail.stations,rail.clamp(rail.foot)];
  for(const [i,t] of rail.stations.slice(1).entries())positions.push((t+rail.stations[i])/2);
  return positions.map(t=>({...model.defaults,[rail.key]:rail.control(t)}));
}
// A direct switch can open and close between adjacent frames. Include the
// exact thresholds (especially equality) and an interior point per interval.
// These are extra observations, never a substitute for domain checking.
function switchSamples({ input, controls, defaults }, put) {
  const cut = new Map(controls.map(c => [c.key, new Set()]));
  const comparison = /\b([A-Za-z]\w*)\s*(?:[<>!=]=?|=)\s*([+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?)(?![.\w])/g;
  for (const table of [input.values, input.points, input.objects, input.readings, input.checks]) {
    for (const row of table ?? []) {
      for (const [field, expr] of Object.entries(row)) {
        if (typeof expr !== "string" || (field !== "show" && !expr.includes("select"))) continue;
        for (const [, name, n] of expr.matchAll(comparison)) {
          const positions = cut.get(name);
          if (positions && positions.size < 16) positions.add(Number(n));
        }
      }
    }
  }
  for (const c of controls) {
    const values = [...cut.get(c.key)].filter(x => x > c.min && x < c.max).sort((a, b) => a - b);
    if (!values.length) continue;
    let prior = c.min;
    for (const x of [...values, c.max]) {
      for (const v of [x, prior + (x - prior) / 2]) {
        // Do not count an inaccessible off-grid switch as a visible response.
        put({ ...defaults, [c.key]: c.step ? onGrid(c, v) : v });
      }
      prior = x;
    }
  }
}
function samples(model, presets) {
  const { controls, defaults, driver } = model;
  const entries = controls.map((c) => [c.key, c]);
  const states = new Map();
  function put(p) {
    const state = Object.fromEntries(
      controls.map((c) => [c.key, c.discrete ? onGrid(c, p[c.key]) : p[c.key]]),
    );
    states.set(Object.values(state).join(","), state);
  }
  put(defaults);
  switchSamples(model, put);
  if(model.input.chain?.rail) {
    // A line can cross the reachable annulus twice. Its admissible pieces
    // can be much narrower than one frame of the uniform sweep.
    for(const p of railSamples(model)){
      put(p);
      if("branch" in defaults)put({...p,branch:1-defaults.branch});
    }
  }
  if (model.input.span) {
    // At the greatest altitude the shorter member is perpendicular to
    // the base. A coarse sweep can miss it when the feasible interval is tiny.
    const {
      lower,
      upper,
      range: [min, max],
    } = model.input.span;
    const span = Math.sqrt(lower * upper);
    if (span >= min && span <= max) {
      if (controls.some((c) => c.key === "side"))
        for (const side of [-1, 1]) put({ ...defaults, span, side });
      else put({ ...defaults, span });
    }
  }
  for (const pre of presets) put({ ...defaults, ...pre.set });
  for (const c of controls) {
    if (c.discrete && c.step >= 1 && c.min >= 3 && c.max <= 128 &&
        model.input.objects.some(o => o.type === "contour" && o.count === c.key)) {
      for (let value = c.min; value <= c.max; value += c.step) put({ ...defaults, [c.key]: value });
    }
    for (const value of axisSamples(c, controls.length)) put({ ...defaults, [c.key]: value });
  }
  for (let i = 1; i < 128; i++)
    put({ ...defaults, [driver.key]: driver.min + ((driver.max - driver.min) * i) / 128 });
  for (const p of jointSamples(entries, defaults).states) put(p);
  return states.values();
}

const close = (a, b) => Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b));
function different(a, b) {
  if (a.objects.length !== b.objects.length) return true;
  return a.objects.some((o, i) => {
    const next = b.objects[i];
    return (
      o.index !== next.index || o.nodes.length !== next.nodes.length ||
      o.nodes.some((p, j) => !close(p.x, next.nodes[j].x) || !close(p.y, next.nodes[j].y)) ||
      ["angle", "fill", "shade", "r", "w", "h", "teeth", "baseY"].some((k) => !close(o[k] ?? 0, next[k] ?? 0))
    );
  });
}

function curveDomainCheck(curve, controls) {
  // A fixed parameter interval also permits an exact bivariate check with a
  // slider. A moving interval must be evaluated at its actual slider state.
  const deps = [...new Set(curve.operands.flatMap(([, tokens]) => tokens).concat(curve.abscissa?.keys ?? []))];
  let previous;
  return vars => {
    const field = curve.range(vars);
    const signature = [field.min, field.max, ...deps.map(k => vars[k])];
    if (previous && signature.every((v, i) => Object.is(v, previous[i]))) return 0;
    if (curve.abscissa) {
      const { expression, at } = curve.abscissa;
      const turns = polynomialRange(expression, curve.param, field, vars)?.points;
      if (turns?.length > 2) {
        const xs = [...new Set(turns)].sort((a, b) => a - b).map(t => at(vars, t));
        const direction = Math.sign(xs.at(-1) - xs[0]);
        if (xs.some((x, i) => i && (x - xs[i - 1]) * direction <= 0))
          fail("geometry", "填色曲线的横坐标在参数区间内折返，请拆成单调区间或移除 baseY。");
      }
    }
    const entries = [[curve.param, field]];
    if (!previous && curve.fixed) entries.push(...controls);
    previous = signature;
    return auditOperands(curve.operands, entries, { ...vars, [curve.param]: field.min });
  };
}

// Compute one camera envelope. Re-fitting on every tick would make expanding
// bodies look stationary. Replays still verify every incoming frame.
export function scanStage(input, defaults) {
  const model = auditModel(input);
  checkAxisClaims(model);
  const probeCrossing = crossingProbe(model);
  const vectors = vectorDisplayProbe(input);
  if (defaults) for (const c of model.controls) same(c.key, defaults[c.key], c.value);
  const controls = model.controls.filter((c) => !c.discrete).map((c) => [c.key, c]);
  let domainChecks = auditOperands(model.operands, controls, model.defaults);
  const curveChecks = model.curves.filter(c => c.operands.length || c.abscissa).map(c => curveDomainCheck(c, controls));
  const scene = framing(),
    primary = framing(),
    drag = new Set(),
    influence = new Set();
  const structure = input.assembly ? framing() : null;
  if (input.profile?.source.kind === "lift") {
    const radius = input.profile.base + input.profile.peak;
    const disk = { objects: [{ nodes: [{ x: 0, y: 0 }], r: radius }] };
    primary.add(disk);
    scene.add(disk);
  }
  // A moving boundary can coincide with an edge at a limit. Demand
  // positive extent somewhere in the sweep, not at every single instant.
  // Only inspect visible, labelled spans. Hidden annotations, isolated zero
  // crossings and arrows showing a legitimately zero force are permitted.
  const flatSpans = new Set(), liveSpans = new Set();
  const emptyRectangles = new Set();
  input.shapeSource?.objects.forEach((o,i) => {
    if (o.type === "rect") emptyRectangles.add(i);
  });
  let initial,
    n = 0,
    animated = false;
  for (const p of samples(model, input.stops ?? [])) {
    const shot = inspectFrame(model, p);
    probeCrossing?.(p, shot.points);
    vectors?.sample(shot);
    for (const inspect of curveChecks) domainChecks += inspect(shot.vars);
    for (const o of shot.objects) {
      if (!o.label || (o.type !== "dimension" && o.type !== "line") || liveSpans.has(o.index)) continue;
      const [a,b] = o.nodes;
      if (a.x === b.x && a.y === b.y) flatSpans.add(o.index);
      else {
        liveSpans.add(o.index);
        flatSpans.delete(o.index);
      }
    }
    for (const i of emptyRectangles) {
      const [a, , b] = input.objects[i].points.map(id => shot.points[id]);
      if (b.x > a.x && b.y > a.y) emptyRectangles.delete(i);
    }
    initial ??= shot;
    scene.add(shot);
    // Auxiliary circles can be orders of magnitude larger than a nearly
    // straight linkage. Keep the whole linkage in view over the full stroke.
    if (structure) structure.add({ objects: shot.objects.filter((o) => o.type !== "circle") });
    const { start, target } = input.rolling ?? {};
    const local = start != null && target != null && start !== target;
    if (
      (!local || (p[input.driver] - target) * (p[input.driver] - start) <= 0) &&
      model.controls.every((c) => c === model.driver || p[c.key] === c.value)
    )
      primary.add(shot);
    n++;
    const changed = model.controls.filter((c) => p[c.key] !== c.value);
    if (changed.length !== 1) continue;
    const control = changed[0];
    const moved = different(shot, initial);
    if (moved || model.readings.some((r) => !close(shot.measurements[r.key], initial.measurements[r.key])))
      influence.add(control.key);
    if (control === model.driver && moved) animated = true;
    for (const point of input.points) {
      if (point.drag !== control.key) continue;
      const P = shot.points[point.id],
        Q = initial.points[point.id];
      if (!close(P.x, Q.x) || !close(P.y, Q.y)) drag.add(point.id);
    }
  }
  for (const p of input.points)
    if (p.drag && !drag.has(p.id)) fail("drag", p.id + " 的位置不随 " + p.drag + " 变化，请检查拖动关系。");
  if (flatSpans.size) {
    const index = flatSpans.values().next().value;
    const {from,to} = input.objects[index];
    fail("empty", "objects[" + index + "] 标注的两端 " + from + " 和 " + to +
      " 在所有可见采样帧都重合。请检查基点、方向和长度，或移除多余标线。");
  }
  if (emptyRectangles.size)
    fail("empty", "矩形 " + ([...emptyRectangles][0]+1) + " 在采样范围内始终退化，请检查尺寸。");
  const inactive = model.controls.filter((c) => !influence.has(c.key) || (c === model.driver && !animated));
  for (const c of inactive) {
    // A secondary control may have no effect at t=0 or at a closed valve.
    // Exercise one degree of freedom while keeping every other variable
    // fixed. An out-of-reach initial target can mask both elbow branches.
    const probes = [...(input.stops ?? [])].map((s) => ({ ...model.defaults, ...s.set }));
    for (const fraction of [1, 0.5, 0.25, 0.75, 0, 0.3819660112501051]) {
      const setting = (knob) => {
        const v = knob.min + fraction * (knob.max - knob.min);
        return knob.discrete ? onGrid(knob, v) : v;
      };
      probes.push({ ...model.defaults, [model.driver.key]: setting(model.driver) });
      probes.push(Object.fromEntries(model.controls.map((k) => [k.key, setting(k)])));
    }
    if (input.chain?.rail) probes.push(...railSamples(model));
    else if (input.chain) {
      const {
        origin: [x, y],
        lengths,
      } = input.chain;
      probes.push({ ...model.defaults, gx: x + Math.max(...lengths), gy: y });
    }
    const driver = c === model.driver;
    const responsive = probes.some((q) => {
      // A zero initial amplitude can hide real motion. Require a pair of
      // visible frames with EVERY other control fixed. A moving readout
      // alone is insufficient. Probe the interior for a full return cycle.
      const measure = (v) => {
        const shot = inspectFrame(model, { ...q, [c.key]: c.step ? onGrid(c, v) : v });
        for (const inspect of curveChecks) domainChecks += inspect(shot.vars);
        scene.add(shot);
        n++;
        return shot;
      };
      const a = measure(c.min);
      return [c.max, c.min + (c.max - c.min) * 0.3819660112501051].some(v => {
        const b = measure(v);
        return different(a, b) || (!driver && model.readings.some(r => !close(a.measurements[r.key], b.measurements[r.key])));
      });
    });
    if (!responsive && driver)
      fail("feedback", "驱动参数 " + model.driver.key + " 改变后物体没有响应。请将坐标、尺寸、液面或角度与它关联。");
    if (!responsive) fail("unused", c.label + " 没有影响物体或读数。");
  }
  const rules = [
    "控件边界与组合",
    "运动与读数联动",
    ...(model.readings.some(r => r.overlap) ? ["可见边界与交集面积独立复算"] : []),
    ...(input.layers ? ["图层顺序、透过权重和合成通道"] : []),
    ...(input.accumulation ? ["原折线裁剪面积、过零点、两端变化率"] : []),
    ...(input.helix ? [input.helix.field?"磁力方向、等速回旋、轴向位移与周期":"半径、旋向、周期和轴向位移"] : []),
    ...(input.imaging ? [input.imaging.parallel ? "平行束边缘光线、焦面、屏上直径比及入射光强" : "光心射线、平行入射光与物像共轭"] : []),
    ...(input.quotient ? ["原分母定义域、截距及交叉相乘"] : []),
    ...(input.levels ? ["横线交点、孤立值与开闭端点"] : []),
    ...(input.intersections ? ["实根个数、交点坐标与退化方程"] : []),
    ...(input.projections ? ["投影轮廓、占位和堆叠数量边界"] : []),
    ...(input.field ? ["逐源方向、场强叠加与奇点"] : []),
    ...(input.trends?["多序列对齐、同一时刻的差值及阈值"]:[]),
    ...(input.slider?["端点与滑轨约束","实测杆长、分点与可达区间"]:[]),
    ...(input.span ? ["三角不等式、接点、垂足与面积复核"] : []),
    ...(input.transmission ? ["传动方向、节线长度与线角位移复核"] : []),
    ...(input.flight ? ["能量、飞行时间和水平位移回代"] : []),
    ...(input.profile ? ["折点回代与分段校验"] : []),
    ...(input.motion ? ["位置求导与数值差分复核"] : []),
    ...(input.linkage ? ["刚性杆长回代"] : []),
    ...(input.optics ? ["镜面交点与光路可逆性"] : []),
    ...(input.chain ? ["可达性与装配分支"] : []),
    ...(input.chain?.rail ? ["导轨端点、滑块共线与镜像关节复核"] : []),
    ...(input.rolling ? ["节线接触与无滑动传动"] : []),
    ...(input.balance ? ["分段收支与容量回代"] : []),
    ...(model.curves.length ? ["曲线区间及连续性采样"] : []),
    ...(model.contours.size > model.clips.size ? ["轮廓顶点数、边界退化与自交检查"] : []),
    ...(model.clips.size ? ["裁剪边界交点枚举与半平面约束回代"] : []),
    ...([...model.contours.values()].some(areas => areas.length) ? ["轮廓面积逐边复算"] : []),
    ...(input.objects.some(o => o.baseY != null) ? ["填色曲线横坐标单调性与基线范围"] : []),
    ...(domainChecks ? ["表达式定义域"] : []),
    ...geometryChecks(model),
    ...(model.angles.length ? ["三点夹角独立复算"] : []),
    ...(model.regions.length?["区域边界与面积复算"]:[]),
    ...checkEvents(input,model),
    ...auditRates(model),
    ...(model.verifyTransfer ? ["状态转移逆向复算", "总量守恒与流向核对"] : []),
    ...model.bindings.rules,
    ...model.checks.map((c) => c.label),
  ];
  if (input.linkage) reconcileLinkageStops(input,model);
  const focus = structure?.bounds ?? (animated ? primary : scene).bounds;
  const vectorDisplay = vectors?.finish(focus);
  return {
    ...(vectorDisplay && {vectorDisplay}),
    bounds: scene.bounds,
    // When secondary controls must first be engaged, the normal driver-only
    // sweep can have zero extent. Frame the validated joint motion instead.
    primary: focus,
    initial: initial.measurements,
    verification: {
      version: "stage-1",
      checked: true,
      ok: true,
      scope: "动态场景 · " + n + " 组状态",
      samples: n,
      domainChecks,
      rules,
      issues: [],
    },
  };
}

export function auditStage(input, defaults) {
  try {
    return scanStage(input, defaults).verification;
  } catch (e) {
    return {
      version: "stage-1",
      ok: false,
      checked: false,
      scope: "动态场景",
      rules: [],
      issues: [{ code: e.rule || "stage", message: e.message }],
    };
  }
}
