import { overlapArea } from "../labs/stage-overlap.mjs";
import { inSI } from "./scene-invariant-relations.mjs";
import { onGrid } from "../labs/stage-model.mjs";
// Only unbounded scenery can be extended. Measured surfaces, finite
// containers, target zones, force arrows and the actual track of a moving
// body have distinct roles. Never move the body onto a guessed path.
const axes = ["x", "y"];
const round = (x) => Number(x.toPrecision(7));
const span = (box, axis) => box[axis][1] - box[axis][0];
const center = (box, axis) => (box[axis][1] + box[axis][0]) / 2;
const extent = (nodes, axis) => {
  const values = nodes.map((p) => p[axis]);
  return [Math.min(...values), Math.max(...values)];
};
const finite =
  /有限|长度为|长度是|撞击|出界|驶出|飞出|脱离|穿出|离开|越过|超出|边缘|掉落|活塞杆|投影|三维|局部放大|示意图|透视/;
const backdrop =
  /^(?:[上下左右东西南北]?[河江湖海水]面|河道|航道|跑道|路面|水域|河流|流场|河|水道|泳道|地面|场地|通道|channel|water|ground|road|corridor)$/i;
const journey = /航迹|航线|轨迹|路线|路径|路程|实际位移|行程|path|trajectory|route/i;
const exclude =
  /预测|计划|目标|期望|理想|假想|如果|延长|分量|方向|速度|加速度|投影|辅助|参照|参考|反射|延伸|虚线/;

function rectangle(o) {
  if (o?.type === "block" && !o.angle) {
    const { x, y } = o.nodes[0];
    return { x: [x - o.w / 2, x + o.w / 2], y: [y - o.h / 2, y + o.h / 2] };
  }
  if (o?.type !== "area" || o.nodes.length !== 4 || o.refs.length !== 4) return;
  const shape = { x: extent(o.nodes, "x"), y: extent(o.nodes, "y") };
  if (!axes.every((a) => span(shape, a) > 0)) return;
  for (const [i, p] of o.nodes.entries()) {
    const next = o.nodes[(i + 1) % 4];
    if (!axes.every((a) => shape[a].includes(p[a])) || (p.x === next.x) === (p.y === next.y)) return;
  }
  if (new Set(o.nodes.map((p) => p.x + ":" + p.y)).size === 4) return shape;
}

const fixed = (rows, object) =>
  rows.every((row) => {
    const o = row.objects.get(object.index);
    return (
      o &&
      o.nodes.length === object.nodes.length &&
      o.nodes.every((p, i) => p.x === object.nodes[i].x && p.y === object.nodes[i].y)
    );
  });

// Identify a line between opposite sides of a stationary strip. Both
// endpoints must remain incident on those lines over the entire sweep.
// Require the path to start within the strip on at least one probe.
function strip(rows, o, box, record, propose) {
  if (!o.virtual && (o.type !== "area" || !backdrop.test(o.label) || !fixed(rows, o))) return;
  const lines = [...rows[0].objects.values()].filter(
    (x) => ["line", "track", "guide"].includes(x.type) && fixed(rows, x),
  );
  for (const path of rows[0].objects.values()) {
    if (
      !["line", "arrow", "rod"].includes(path.type) ||
      !journey.test(path.label) ||
      exclude.test(path.label)
    )
      continue;
    const samples = rows.map((row) => row.objects.get(path.index)?.nodes);
    if (samples.some((s) => !s)) continue;
    for (const a of axes) {
      const b = a === "x" ? "y" : "x";
      const eps = 1e-6 * Math.min(span(box, a), span(box, b));
      const along = (p, k, axis) => Math.abs(p[axis] - box[axis][k]) < eps;
      const start = along(samples[0][0], 0, b) ? 0 : 1;
      if (!samples.every(([u, v]) => along(u, start, b) && along(v, 1 - start, b))) continue;
      const fixedEnd = [0, 1].filter((i) => samples.every((s) => Math.abs(s[i][a] - samples[0][i][a]) < eps));
      if (fixedEnd.length !== 1) continue;
      const [min, max] = box[a];
      const covers = (p) => p[a] >= min - eps && p[a] <= max + eps;
      if (!samples.some((s) => s.every(covers))) continue;
      const moving = samples.map((s) => s[1 - fixedEnd[0]]);
      const [lo, hi] = extent(moving, a);
      if (hi - lo < eps) continue;
      const sides = [0, 1].map((k) =>
        lines.filter(
          (line) =>
            line.nodes.every((p) => along(p, k, b)) &&
            line.nodes.some((p) => along(p, 0, a)) &&
            line.nodes.some((p) => along(p, 1, a)),
        ),
      );
      // A crop without marked edges might deliberately be a partial view.
      if (!sides.every((s) => s.length === 1)) continue;
      for (const [i, p] of moving.entries()) {
        if (!covers(p))
          record(
            "supportExtent",
            rows[i].set,
            `objects[${path.index}] 的运动端点 ${a}=${round(p[a])} 已离开 objects[${o.index}] 的显示范围 [${round(min)},${round(max)}]。沿 ${a} 方向扩展背景及两条边界以覆盖整个行程，不要截断轨迹。`,
          );
      }
      if (lo < min - eps || hi > max + eps) {
        const pad = 0.06 * Math.max(max - min, hi - lo);
        const next = [lo < min - eps ? lo - pad : min, hi > max + eps ? hi + pad : max];
        if (next[1] - next[0] < 5 * (max - min)) propose?.({ o, sides: sides.flat(), axis: a, box, next });
      }
    }
  }
}

function guidedBodies(rows, o, box, record) {
  if (!/(?:缸|缸体|缸筒|导槽|滑槽|套筒|cylinder|sleeve|channel)$/i.test(o.label) || !fixed(rows, o)) return;
  for (const body of rows[0].objects.values()) {
    if (!/(?:活塞|滑块|滑座|滑片|piston|slider)/i.test(body.label) || exclude.test(body.label)) continue;
    const frames = rows.map((row) => rectangle(row.objects.get(body.index)));
    if (frames.some((f) => !f)) continue;
    for (const a of axes) {
      const b = a === "x" ? "y" : "x";
      const tolerance = span(box, b) * 1e-5;
      if (
        span(frames[0], b) < 0.65 * span(box, b) ||
        span(frames[0], b) > span(box, b) + tolerance ||
        !frames.every(
          (f) =>
            Math.abs(center(f, b) - center(box, b)) < tolerance &&
            axes.every((ax) => Math.abs(span(f, ax) - span(frames[0], ax)) < tolerance),
        )
      )
        continue;
      const [lo, hi] = box[a];
      if (
        frames[0][a][0] < lo - tolerance ||
        frames[0][a][1] > hi + tolerance ||
        frames.filter((f) => center(f, a) >= lo - tolerance && center(f, a) <= hi + tolerance).length < 2
      )
        continue;
      for (const [i, f] of frames.entries()) {
        if (f[a][1] < lo - tolerance || f[a][0] > hi + tolerance)
          record(
            "supportExtent",
            rows[i].set,
            `objects[${body.index}] 的 ${a} 范围 [${f[a].map(round)}] 与容纳它的 objects[${o.index}] 的 [${box[a].map(round)}] 完全分离。检查坐标比例和全行程，并保持运动物体在对应槽体内。`,
          );
      }
    }
  }
}

// Sometimes a background consists only of its two parallel boundaries.
// Require a unique named pair with identical longitudinal station limits.
const edge = (o) =>
  ["line", "guide", "track"].includes(o.type) &&
  /^(?:[东西南北上下左右对两河近远]?岸|[上下左右]边界|[上下左右]侧边|[上下左右]缘|[上下左右]沿)$/.test(
    o.label,
  );
function edgeStrip(rows, record, propose) {
  const objects = [...rows[0].objects.values()];
  if (objects.some((o) => o.type === "area" && backdrop.test(o.label))) return;
  const pair = objects.filter((o) => edge(o) && fixed(rows, o));
  if (pair.length !== 2) return;
  for (const a of axes) {
    const b = a === "x" ? "y" : "x";
    const all = pair.flatMap((o) => o.nodes);
    const box = { x: extent(all, "x"), y: extent(all, "y") };
    if (
      !axes.every((ax) => span(box, ax) > 0) ||
      !pair.every(
        (o) => o.nodes[0][b] === o.nodes[1][b] && Math.abs(o.nodes[0][a] - o.nodes[1][a]) === span(box, a),
      )
    )
      continue;
    strip(rows, { virtual: true, nodes: all, index: pair[0].index }, box, record, propose);
  }
}

const containedMaterial =
  /^(?:内部|罐内|容器内|管内|剩余)?(?:液体|液相|气相|油|油液|燃油|水|空气|气体|fluid|liquid|oil|water|air)(?:区域|区|层|域|部分|截面)?$/i;
const envelope = /截面|剖面|容器|罐|腔|管壁|内壁|圆槽|tank|vessel/i;
const intersectionArea =
  /^(?:两圆|两圆盘|圆盘)?(?:重叠|交叠|交集|相交|公共)(?:部分|区|区域)?面积$|^overlap area$/i;

// A clip is applied to its own rectangle, never to the circle painted
// behind it. Test actual post-clip vertices. Convexity of the circular
// envelope makes this sufficient, even for a concave liquid polygon.
function containedRegions(rows, question, stage, record) {
  if (
    !/容器|罐|管道|管内|管腔|槽内|圆槽|球壳|腔体|vessel|tank/i.test(question) ||
    !/液|油|水|流体|气体|fluid|water|oil/i.test(question) ||
    /溢|漏|洒|喷|排出|流出|外部|外侧|浸入|浸没|水下|漂浮|浮力|内外|流入|管口|对比|比较/.test(question)
  )
    return;
  const disks = stage.objects.filter((o) => o.type === "circle");
  if (disks.length !== 1 || !envelope.test(disks[0].label)) return;
  const index = stage.objects.indexOf(disks[0]);
  const disk = rows[0].objects.get(index);
  if (!disk || !fixed(rows, disk) || !rows.every((row) => row.objects.get(index).r === disk.r)) return;
  const c = disk.nodes[0];
  for (const row of rows)
    for (const body of row.objects.values()) {
      if (
        body.type !== "area" ||
        body.fill === 0 ||
        body.nodes.length < 3 ||
        !containedMaterial.test(body.label)
      )
        continue;
      const furthest = Math.max(...body.nodes.map((p) => Math.hypot(p.x - c.x, p.y - c.y)));
      const outside = furthest > disk.r * 1.005;
      record(
        "regionExtent",
        row.set,
        outside
          ? "objects[" +
              body.index +
              "] 的填色顶点距圆心最远 " +
              round(furthest) +
              "，超过 objects[" +
              index +
              "] 的半径 " +
              round(disk.r) +
              "。矩形裁剪不会自动受圆限制。请按实际边界用 contour 描出交点及圆弧，保留原读数并核对空、满状态。"
          : undefined,
      );
    }
}

// Audit authored scalar expressions against a separate geometry kernel.
// A named overlap is not a proxy for chord existence: full containment
// can make the entire inner disk common, even without a common chord.
function overlapReadout(rows, question, stage, record) {
  if (
    !/圆|circle|disk|disc/i.test(question) ||
    !/重叠|交叠|交集|相交面积|公共面积|overlap/i.test(question) ||
    stage.objects.filter((o) => o.type === "circle").length !== 2
  )
    return;
  const fields = stage.readings.filter((r) => intersectionArea.test(r.label));
  if (fields.length !== 1 || fields[0].expr == null) return;
  const field = fields[0],
    scale = inSI(stage.unit, "m"),
    areaScale = inSI(field.unit, "m2");
  if (!scale || !areaScale || Math.abs((scale * scale) / areaScale - 1) > 1e-9) return;
  for (const row of rows) {
    const pair = [...row.objects.values()].filter((o) => o.type === "circle");
    const reported = row.vars[field.key];
    if (pair.length !== 2 || !Number.isFinite(reported)) continue;
    const [a, b] = pair,
      expected = overlapArea(a, b);
    const tolerance = 0.001 * Math.PI * Math.min(a.r, b.r) ** 2;
    record(
      "overlapReadout",
      row.set,
      Math.abs(reported - expected) > tolerance
        ? "按两个可见圆盘的实际交集，" +
            field.key +
            " 应为 " +
            round(expected) +
            " " +
            field.unit +
            "，读数为 " +
            round(reported) +
            "。圆心距不超过半径差时交集为小圆盘，达到半径和才归零。请使用两圆的 shape 绑定 overlap 或修正面积分段。"
        : undefined,
    );
  }
}

export function hasSupports(objects) {
  const disks = objects.filter((o) => o.type === "circle");
  if (
    disks.length === 2 ||
    (disks.length === 1 &&
      envelope.test(disks[0].label) &&
      objects.some((o) => ["clip", "contour", "area"].includes(o.type) && containedMaterial.test(o.label)))
  )
    return true;
  return objects.some(
    (o) =>
      (o.type === "area" &&
        (backdrop.test(o.label) || /缸|槽|套筒|cylinder|sleeve|channel/i.test(o.label))) ||
      guide(o) ||
      edge(o),
  );
}

export function inspectExtents(rows, question, record, propose, stage) {
  if (
    stage &&
    !/三维|透视|示意图|投影|比例尺|不按比例|缩放|放大图|局部放大|多视图|环形|圆环|空心/.test(question)
  ) {
    containedRegions(rows, question, stage, record);
    overlapReadout(rows, question, stage, record);
  }
  if (finite.test(question)) return;
  if (!/[轨道槽]长|导轨(?:长度)?[为是]?\s*\d|比例尺|边界条件|截取/.test(question))
    tracks(rows, record, propose);
  if (!/长\s*\d|总长|长度|面积|比例尺|边界条件|截取/.test(question)) edgeStrip(rows, record, propose);
  for (const o of rows[0].objects.values()) {
    if (o.type !== "area") continue;
    const box = rectangle(o);
    if (!box) continue;
    guidedBodies(rows, o, box, record);
    if (!/长\s*\d|总长|长度|面积|比例尺|边界条件|截取/.test(question)) strip(rows, o, box, record, propose);
  }
}

// Extend display geometry with fresh anchors. Original anchor coordinates,
// authored equations, editable shapeSource and physical output never change.
export function extendBackground(input, rows, question) {
  const plans = [];
  inspectExtents(
    rows,
    question,
    () => {},
    (plan) => plans.push(plan),
  );
  if (
    plans.length !== 1 ||
    input.points.length > 40 ||
    input.controls.length !== 1 ||
    input.readings.some((r) => r.area || r.overlap || r.region || r.distance)
  )
    return;
  const { o, sides, axis, box, next, rail } = plans[0];
  const sources = rail ? [rail] : o.virtual ? sides : [o, ...sides];
  if (
    sources.some((obj) => {
      const source = input.objects[obj.index];
      return (
        source.readout ||
        source.tangentTo ||
        source.shape ||
        obj.refs.some((id) =>
          input.points.some(
            (p) => p.id === id && (p.drag || p.dragY || !Number.isFinite(+p.x) || !Number.isFinite(+p.y)),
          ),
        )
      );
    })
  )
    return;
  const nodes = rail?.nodes ?? o.nodes;
  const ids = nodes.map((p, i) => {
    const id = "supportEdge" + i;
    input.points.push({ id, x: p.x, y: p.y, [axis]: next[box[axis].indexOf(p[axis])] });
    return id;
  });
  if (rail) {
    [input.objects[rail.index].from, input.objects[rail.index].to] = ids;
    return;
  }
  if (!o.virtual) input.objects[o.index].points = ids;
  for (const edge of sides) {
    const source = input.objects[edge.index];
    [source.from, source.to] = edge.nodes.map(
      (v) => ids[o.nodes.findIndex((p) => p.x === v.x && p.y === v.y)],
    );
  }
}

// A lower and upper bound in the same clause as an unambiguous, named
// control are independent of the model's plan. A larger supported interval
// is not a contradiction. Never infer a control from unit or magnitude alone.
const number = "([+-]?\\d+(?:\\.\\d+)?)";
const unit = "(毫米|厘米|千米|米|毫秒|分钟|秒|弧度|度|°|%|[a-zA-ZΩ]+)";
const interval = new RegExp(
  "从" +
    number +
    unit +
    "?(?:拖动?|调(?:节)?|滑动?|变|拉|推入|移|增(?:大)?|减(?:少)?)?(?:至|到)" +
    number +
    unit +
    "(?![a-zA-Z0-9/²³每])",
  "g",
);
function conversion(u, target) {
  if (u === target) return 1;
  for (const basis of ["m", "s", "rad", "Ω", "N", "Pa", "A", "V", "W", "Hz", "kg"]) {
    const a = inSI(u, basis),
      b = inSI(target, basis);
    if (a && b) return a / b;
  }
}

export function inspectReach(controls, question, record) {
  const q = question.normalize("NFKC").replaceAll("−", "-").replace(/\s/g, "");
  for (const match of q.matchAll(interval)) {
    const [, left, unitLeft, right, unitRight] = match;
    const before = q.slice(Math.max(0, match.index - 45), match.index).replace(/.*[。,;!？?]/, "");
    if (/假如|如果|不想|不要|不用|错误|并非|无法|原来|对比|例如|假设|忽略|区间外|不让|不能/.test(before))
      continue;
    if (!/推|调|拖|拉|滑|移动|改|设|控制|范围/.test(before + match[0])) continue;
    const eligible = controls.filter((c) => {
      const label = String(c.label ?? "")
        .normalize("NFKC")
        .replace(/\s/g, "");
      return (
        label.length >= 2 &&
        before.endsWith(label) &&
        !/初始|原始|参考|开始|终点|最大|最小|平均|间隔|频率/.test(label)
      );
    });
    if (eligible.length !== 1) continue;
    const [c] = eligible;
    const a = conversion(unitLeft || unitRight, c.unit),
      b = conversion(unitRight, c.unit);
    if (!a || !b) continue;
    for (const x of [a * Number(left), b * Number(right)]) {
      const eps = Math.max(Math.abs(x), Math.abs(c.max - c.min)) * 1e-6;
      if (!Number.isFinite(x) || !(eps > 0)) continue;
      if (x < c.min - eps || x > c.max + eps || (c.discrete && Math.abs(onGrid(c, x) - x) > eps))
        record(
          "unreachable",
          {},
          `控件 ${c.key} 的范围 [${c.min},${c.max}] ${c.unit} 无法选到题设端点 ${round(x)} ${c.unit}。请保持题设单位，覆盖全部行程并检查刻度。`,
        );
    }
  }
}

// Compare a varying translational displacement to the subject's geometry,
// not to text or another formula. A frame of reference, an endpoint-only
// motion or duplicate depictions would make this inference unsafe.
const travel = /^(.{2,16}?)(?:的)?(?:位移(?:量)?|(?:移动|推出|推入|平移|滑动|伸出|缩回)距离)$/;
export function displacementClaims(verified, question) {
  if (/相对|参考系|跟随|投影|视角|示意|比例尺|最大|最小|比较|局部放大|切换/.test(question)) return;
  const fields = verified.stage.readings.filter((f) => inSI(f.unit, "m") && travel.test(f.label));
  if (!fields.length) return;
  return (rows, record) => {
    for (const field of fields) {
      const label = travel.exec(field.label)[1];
      if (/初始|理论|实际|累计|相对|参照|对比|目标|预测|最大|最小|剩余|水平|竖直|垂直|平均|参考/.test(label))
        continue;
      const targets = [...rows[0].objects.values()].filter((o) => o.label === label);
      if (targets.length !== 1) continue;
      const [o] = targets;
      if (
        !["area", "block", "point", "pin", "ball"].includes(o.type) ||
        !fixed(rows, o) ||
        !rows.every((r) => r.objects.get(o.index).label === label)
      )
        continue;
      if (
        o.type === "block" &&
        !rows.every((r) => {
          const b = r.objects.get(o.index);
          return b.w === o.w && b.h === o.h && b.angle === o.angle;
        })
      )
        continue;
      const values = rows.map((r) => r.vars[field.key]);
      const range = Math.max(...values) - Math.min(...values);
      if (!(range > 1e-6 * Math.max(1, ...values.map(Math.abs)))) continue;
      const i = values.findIndex((v) => Math.abs(v - values[0]) > range * 0.25);
      if (i >= 0)
        record(
          "stationarySubject",
          rows[i].set,
          `读数「${field.label}」从 ${round(values[0])} 变为 ${round(values[i])} ${field.unit}，但同名物体 objects[${o.index}] 的所有可见锚点全程不动。请让物体位置也绑定这个位移。`,
        );
    }
  };
}

const guide = (o) =>
  ["track", "line", "guide"].includes(o.type) &&
  /槽|导轨|滑轨|滑道|轨道|滑槽|guide|rail|slot/i.test(o.label) &&
  !/长|有限|刻度|端点|目标|区间/.test(o.label);
// A stationary guide constrains one coordinate of a translating block.
// If it is a line of travel, not a dimensioned rail or a stop, grow only
// the rendered baseline. A pin or a projected link is not a slider.
function tracks(rows, record, propose) {
  const first = [...rows[0].objects.values()];
  const rails = first.filter((o) => guide(o) && fixed(rows, o));
  for (const rail of rails) {
    const a = rail.nodes[0].x === rail.nodes[1].x ? "y" : "x",
      b = a === "x" ? "y" : "x";
    const [lo, hi] = extent(rail.nodes, a),
      mid = rail.nodes[0][b],
      eps = (hi - lo) * 1e-6;
    if (
      !(hi > lo) ||
      rail.nodes[1][b] !== mid ||
      rails.some((other) => other !== rail && other.nodes.every((p) => Math.abs(p[b] - mid) < eps))
    )
      continue;
    const centers = [];
    for (const o of first) {
      if (!/滑块|滑座|滑车|滑片|滑套|slider|carriage/i.test(o.label) || exclude.test(o.label)) continue;
      const shapes = rows.map((row) => rectangle(row.objects.get(o.index)));
      if (shapes.some((f) => !f || Math.abs(center(f, b) - mid) > eps)) continue;
      const positions = shapes.map((f) => center(f, a));
      if (Math.max(...positions) - Math.min(...positions) < eps || !positions.some((x) => x >= lo && x <= hi))
        continue;
      for (const [k, x] of positions.entries())
        if (x < lo - eps || x > hi + eps)
          record(
            "supportExtent",
            rows[k].set,
            `objects[${o.index}] 的中心 ${a}=${round(x)} 在导向线 objects[${rail.index}] 的范围 [${round(lo)},${round(hi)}] 外，请延长导向线并保留物体的完整位移。`,
          );
      centers.push(...positions);
    }
    if (!centers.length) continue;
    const left = Math.min(...centers),
      right = Math.max(...centers),
      pad = (hi - lo) * 0.06;
    if ((left < lo - eps || right > hi + eps) && right - left < 4 * (hi - lo))
      propose?.({
        rail,
        axis: a,
        box: { [a]: [lo, hi] },
        next: [Math.min(lo, left - pad), Math.max(hi, right + pad)],
      });
  }
}

// Require a centre-labeled position in length units and a unique rectangular
// subject moving along one axis. Detect a persistent half-width error by
// comparing the reading to the actual edges over the full travel. Projected,
// shifted or relative frames are not interchangeable with absolute position.
export function centreClaims(verified, q) {
  if (/相对|参考系|跟随|投影|透视|局部|比例尺|示意|偏移|平移原点|画面原点|放大|坐标变换/.test(q)) return;
  const unit = inSI(verified.stage.unit, "m");
  if (!unit) return;
  const fields = verified.stage.readings.flatMap((f) => {
    const m = /^(.{1,10}?)(?:的)?(?:中心|几何中心)(?:位置|坐标|横坐标|纵坐标|[xyXY])?$/.exec(f.label);
    const scale = inSI(f.unit, "m") / unit;
    return m && scale && !/初始|起始|参考|目标|理论|碰前|碰后|最终|位移|距离|最[大小]/.test(m[1])
      ? [{ f, scale, name: m[1] }]
      : [];
  });
  if (!fields.length) return;
  return (rows, record) => {
    for (const { f, scale, name } of fields) {
      const hit = [...rows[0].objects.values()].filter((o) => {
        const src = verified.stage.objects[o.index];
        if (!src?.label || (src.readout && src.readout !== f.key)) return false;
        return (
          src.label === name || (/^(?:[A-Z甲乙丙丁]|\d+)车$/.test(name) && src.label === name.slice(0, -1))
        );
      });
      if (hit.length !== 1) continue;
      const [body] = hit;
      const frames = rows.map((row) => rectangle(row.objects.get(body.index)));
      if (frames.some((x) => !x)) continue;
      for (const a of axes) {
        if (a === "x" ? /纵坐标|[yY]$/.test(f.label) : /横坐标|[xX]$/.test(f.label)) continue;
        const b = a === "x" ? "y" : "x",
          eps = span(frames[0], a) * 1e-5;
        if (
          !frames.every(
            (frame) =>
              Math.abs(span(frame, a) - span(frames[0], a)) < eps &&
              Math.abs(center(frame, b) - center(frames[0], b)) < eps,
          ) ||
          frames.every((frame) => Math.abs(center(frame, a) - center(frames[0], a)) < eps)
        )
          continue;
        const values = rows.map((row) => row.vars[f.key] * scale);
        if (![0, 1].some((side) => frames.every((frame, i) => Math.abs(frame[a][side] - values[i]) < eps)))
          continue;
        record(
          "centreAnchor",
          rows[0].set,
          `读数「${f.label}」在全行程中都落在 objects[${body.index}] 边缘。此刻 ${a} 范围为 [${frames[0][a].map(round)}]，中心应为 ${round(center(frames[0], a))} ${verified.stage.unit}。请让矩形以中心坐标对称展开，或使用以中心为锚点的 block。`,
        );
      }
    }
  };
}
