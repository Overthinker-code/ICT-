// Bind only a complete one-dimensional partition. The origin, every joint
// and the free end must already have independently authored reference marks.
import { isDeepStrictEqual as same } from "node:util";
import { stageCompiler, onGrid } from "../labs/stage-model.mjs";
import { affineTravel } from "./stage-query.mjs";
import { authoredShapes, compileShapes } from "./stage-shapes.mjs";

const near = (a, b) => Math.abs(a - b) <= 1e-9;
const at = (frame, i) => frame.objects.find((o) => o.index === i);
const fixed = (o) => /固定|锚固|固支|fixed|anchor/i.test([o.label, o.role].join(" "));
const reference = (o) =>
  o.dashed || /原位|初始|原始|基准|reference|initial/i.test([o.label, o.role].join(" "));

function layout(boxes, guides, markers, rows, axis, centered) {
  const [cross, extent] = axis === "x" ? ["y", "w"] : ["x", "h"];
  // Some authors used the centre convention of block when giving rect.at.
  // Try both conventions globally. Never translate a literal x/y corner.
  const pieces = boxes
    .map(({ index, nodes: [a, , b] }) => {
      const size = b[axis] - a[axis],
        thickness = b[cross] - a[cross];
      const start = a[axis] - (centered ? size / 2 : 0);
      return { index, start, end: start + size, thickness, mid: a[cross] + (centered ? 0 : thickness / 2) };
    })
    .sort((a, b) => a.start - b.start);
  const mid = pieces[0].mid;
  if (!pieces.every((o, i) => near(o.mid, mid) && (!i || near(o.start, pieces[i - 1].end)))) return;
  const boundaries = [pieces[0].start, ...pieces.map((o) => o.end)];
  const anchor = guides.find(fixed);
  const base = boundaries.map((x) =>
    guides.filter((o) => {
      const [p, q] = at(rows[0], o.index).nodes;
      return near(p[axis], x) && near(q[axis], x) && (p[cross] - mid) * (q[cross] - mid) < 0;
    }),
  );
  if (base.some((list) => list.length !== 1)) return;
  const pinned = base.findIndex(([g]) => g === anchor);
  if (pinned !== 0 && pinned !== pieces.length) return;
  const positions = markers.map((o) => rows.map((f) => f.points[o.at]));
  if (positions.some((ps) => !ps.every((p) => near(p[cross], mid)) || near(ps[0][axis], ps[1][axis]))) return;
  const ordered = markers.slice().sort((a, b) => rows[0].points[a.at][axis] - rows[0].points[b.at][axis]);
  ordered.splice(pinned, 0, null);
  const ends = (f) => ordered.map((o, i) => (o ? f.points[o.at][axis] : boundaries[i]));
  // A single common rest state, not separate coincidences at different times.
  if (!rows.some((f) => ends(f).every((x, i) => near(x, boundaries[i])))) return;
  if (rows.some((f) => ends(f).some((x, i, a) => i && !(x > a[i - 1] + 1e-8)))) return;
  const key = (i) => (ordered[i] ? ordered[i].at + "_" + axis : boundaries[i]);
  function bind(objects) {
    pieces.forEach(({ index, thickness }, i) => {
      const o = objects[index];
      delete o.at;
      o[axis] = key(i);
      o[cross] = mid - thickness / 2;
      o[extent] = "(" + key(i + 1) + ")-(" + key(i) + ")";
    });
  }
  function fits(frame, original) {
    const x = ends(original);
    return pieces.every(({ index, thickness }, i) => {
      const nodes = at(frame, index)?.nodes;
      return (
        nodes?.length === 4 &&
        nodes.every((p, j) => {
          const right = j === 1 || j === 2,
            top = j > 1;
          const high = axis === "x" ? right : top;
          const outer = axis === "x" ? top : right;
          return near(p[axis], x[high ? i + 1 : i]) && near(p[cross], mid + (outer ? 0.5 : -0.5) * thickness);
        })
      );
    });
  }
  return { bind, fits };
}

export function spanAlternative(raw, input, question) {
  if (
    !question ||
    !/形变|变形|伸长|缩短|压缩|伸缩|分界|边界|伸展|收缩|expansion|deform|compress|stretch|boundary/i.test(
      question,
    ) ||
    input.controls?.length !== 1 ||
    !input.shapeSource ||
    input.axes ||
    !Array.isArray(raw?.objects) ||
    raw.objects.length !== input.objects.length ||
    /长度不变|定长|不可伸|刚体|不变形|仅移动标记|rigid|inextensible/i.test(question)
  )
    return;
  const rects = raw.objects.flatMap((o, i) => (o?.type === "rect" ? [i] : []));
  if (rects.length < 2 || rects.length > 10) return;
  if (
    rects.some((i) => {
      const o = raw.objects[i];
      return (
        o.shape ||
        o.show != null ||
        o.angle != null ||
        ![o.w, o.h, ...(Array.isArray(o.at) ? o.at : [o.x, o.y])].every(Number.isFinite)
      );
    })
  )
    return;
  const guides = input.objects.flatMap((o, index) =>
    ["line", "guide"].includes(o.type) && (fixed(o) || reference(o)) ? [{ ...o, index }] : [],
  );
  const markers = input.objects.filter((o) => o.type === "point" || o.type === "pin");
  if (
    guides.length !== rects.length + 1 ||
    guides.filter(fixed).length !== 1 ||
    markers.length !== rects.length ||
    [...markers, ...guides].some((o) => o.show != null)
  )
    return;
  const [c] = input.controls;
  if (!(c.step > 0) || (c.max - c.min) / c.step > 512) return;
  const model = stageCompiler(input);
  // Check affine motion symbolically. Positive endpoint gaps then imply no
  // crossing, even between two sampled positions on a continuous slider.
  if (
    !markers.every((o, i) => affineTravel(model, guides[i], o)) ||
    !affineTravel(model, guides.at(-1), markers[0])
  )
    return;
  const values = new Set([c.min, c.max, c.value]);
  for (let i = 0; i < (c.max - c.min) / c.step; i++) values.add(onGrid(c, c.min + i * c.step));
  const sets = Array.from(values, (v) => ({ [c.key]: v }));
  const rows = sets.map((s) => model.frame(s));
  const boxes = rects.map((i) => at(rows[0], i));
  if (boxes.some((o) => o?.type !== "area" || o.nodes.length !== 4)) return;
  const plans = [];
  for (const axis of ["x", "y"]) {
    for (const center of rects.every((i) => Array.isArray(raw.objects[i].at)) ? [false, true] : [false]) {
      const plan = layout(boxes, guides, markers, rows, axis, center);
      if (plan) plans.push(plan);
    }
  }
  if (plans.length !== 1) return;
  const [plan] = plans;
  const source = structuredClone(raw);
  plan.bind(source.objects);
  const expected = structuredClone(authoredShapes(input));
  plan.bind(expected.objects);
  compileShapes(expected);
  // Archived scenes omit undefined style fields. Normalize optional metadata
  // but compare the lowered expressions as well, including generated guards.
  const signature = (graph) =>
    JSON.parse(
      JSON.stringify(
        ["driver", "controls", "values", "points", "objects", "readings", "checks", "shapeSource"].map(
          (key) => graph[key],
        ),
      ),
    );
  const target = signature(expected);
  return {
    source,
    verify(after) {
      if (!same(target, signature(after))) return false;
      const next = stageCompiler(after);
      return rows.every((original, i) => {
        const rebuilt = next.frame(sets[i]);
        return (
          same(rebuilt.measurements, original.measurements) &&
          plan.fits(rebuilt, original) &&
          original.objects.every((o) => rects.includes(o.index) || same(o.nodes, at(rebuilt, o.index)?.nodes))
        );
      });
    },
  };
}
