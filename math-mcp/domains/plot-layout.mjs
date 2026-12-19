// Compiled once for both the MCP and the browser. Use geometry or the
// topology of the data, not the natural-language question, to select axes.
export function constructionFrame(h, inputs, bounds, curves, fields, geometry, { loops = [], compiledPoints } = {}) {
  const { points = [], segments = [] } = inputs;
  // A closed outline can illustrate a time graph in the same coordinate
  // system. Only relax its aspect ratio when a moving graph point has a
  // time abscissa, a matching ordinate reading, and a curve following it.
  // Explicit metric constructions and periodic paths keep equal scales.
  function measuredTimeAxis() {
    const normalized = (source) => String(source).replace(/\s+/g, "");
    const same = (a, b) => Number.isFinite(a) && Number.isFinite(b) &&
      Math.abs(a - b) <= 1e-8 * Math.max(1, Math.abs(a), Math.abs(b));
    const mid = Object.fromEntries(Object.entries(fields).map(([k, f]) => [k, (f.min + f.max) / 2]));
    for (const { x, y, label } of points) {
      if (!Object.hasOwn(fields, x) || !/时刻|时间|分钟|小时|\btime\b/i.test(fields[x].label)) continue;
      if (!(inputs.readings ?? []).some((r) => normalized(r.expression) === normalized(y))) continue;
      if (!(String(y).match(/[A-Za-z][A-Za-z0-9_]*/g) ?? []).includes(x)) continue;
      const { min, max } = fields[x];
      const read = compiledPoints.get(label).y;
      const agrees = (curve, at) =>
        [min, mid[x], max].every((v) => {
          const p = { ...mid, [x]: v };
          const t = at(v);
          return t >= curve.min && t <= curve.max && same(curve.x(p, t), v) && same(curve.y(p, t), read(p));
        });
      if (curves.some((c) => agrees(c, (t) => t) || agrees(c, () => c.max) || agrees(c, () => c.min))) return true;
    }
    return false;
  }
  const metric = geometry || (loops.length && (!curves.length || !measuredTimeAxis()));
  const next = new Map(points.map((pt) => [pt.label, []]));
  for (const { from, to } of segments) {
    next.get(from)?.push(to);
    next.get(to)?.push(from);
  }
  const xy = new Map(points.map(({ label, x }) => [label, Number(x)]));
  function sequences() {
    if (metric || curves.length || points.length < 3 || ![...xy.values()].every(Number.isFinite)) return;
    const used = new Set(),
      chains = [];
    const seeds = points.filter((pt) => next.get(pt.label).length === 1);
    for (const { label } of seeds) {
      if (used.has(label)) continue;
      const chain = [];
      let name = label;
      while (name && !used.has(name)) {
        const edges = next.get(name);
        if (!edges || edges.length > 2) return;
        used.add(name);
        chain.push(name);
        name = edges.find((pt) => !used.has(pt));
      }
      if (chain.length < 3) return;
      if (xy.get(chain[0]) > xy.get(chain.at(-1))) chain.reverse();
      if (chain.slice(1).some((pt, i) => xy.get(pt) <= xy.get(chain[i]))) return;
      chains.push(chain);
    }
    if (used.size !== points.length || !chains.length || chains.length > 4) return;
    const xs = chains[0].map((pt) => xy.get(pt));
    if (!chains.every((c) => c.length === xs.length && c.every((v, i) => xy.get(v) === xs[i]))) return;
    const dx = xs[1] - xs[0];
    const regularlySpaced = xs.every((x, i) => Math.abs(x - xs[0] - i * dx) < 1e-8 * Math.abs(dx));
    // Don't stretch a geometric polyline just because the abscissas happen
    // to be ordered. Require repeated labels, shared abscissas or data units.
    const caption = (labels) => {
      let prefix = labels[0];
      for (const label of labels) while (prefix && !label.startsWith(prefix)) prefix = prefix.slice(0, -1);
      return prefix.replace(/[\s_\-（(第0-9]+$/gu, "");
    };
    const titles = chains.map(caption);
    const evidence =
      chains.length > 1 ||
      titles.some((name) => name.length >= 2) ||
      /折线|序列|时间|统计|总量|比率|趋势|样本|观测|年度|增长|指数/.test(inputs.title ?? "");
    if (!evidence || (!regularlySpaced && chains.length === 1)) return;
    if (points.some((pt) => pt.dragX || pt.dragY)) return;
    return { chains, titles, xs, dx: regularlySpaced ? dx : null };
  }
  const ordered = sequences();
  // Recognise bars by a shared zero baseline and a one-to-one correspondence
  // with computed quantities. Do not turn a set of stilts into a bar chart.
  function verticalMeasures() {
    if (metric || curves.length || segments.length < 2 || segments.length * 2 !== points.length) return;
    const rows = [],
      used = new Set();
    for (const segment of segments) {
      const ends = [segment.from, segment.to].map((id) => points.find((p) => p.label === id));
      if (ends.some((p) => !p || p.dragX || p.dragY || used.has(p.label))) return;
      if (Number(ends[0].y) !== 0) ends.reverse();
      const [base, tip] = ends;
      const x = xy.get(tip.label);
      if (!Number.isFinite(x) || xy.get(base.label) !== x || Number(base.y) !== 0 || rows.some((r) => r.x === x))
        return;
      const match = (inputs.readings ?? []).filter((r) => String(r.expression).trim() === String(tip.y).trim());
      if (match.length !== 1) return;
      rows.push({ x, label: match[0].label, name: tip.label });
      ends.forEach((p) => used.add(p.label));
    }
    return rows.sort((a, b) => a.x - b.x);
  }
  const columns = verticalMeasures();
  // A row of numeric values on a single axis is a ruler. Permit only a
  // horizontal baseline and ticks; never hide a non-constant function.
  function rulerValues() {
    if (metric || Object.keys(fields).length || segments.length || points.length < 2 || points.length > 8) return;
    if (
      !points.every(
        (p) =>
          /^[+−-]?(?:\d+(?:\.\d+)?|\.\d+)$/.test(p.label) &&
          Number(p.label.replace("−", "-")) === Number(p.x) &&
          Number(p.y) === Number(points[0].y),
      )
    )
      return;
    const values = points.map((pt) => ({ x: Number(pt.x), label: pt.label })).sort((a, b) => a.x - b.x);
    if (values.some((v, i) => !Number.isFinite(v.x) || (i && v.x <= values[i - 1].x))) return;
    for (const c of inputs.curves ?? []) {
      if (["t", "x"].includes(c.x ?? "t") && Number(c.y) === 0) continue;
      if (!values.some((p) => p.x === Number(c.x)) || !["t", "x"].includes(c.y)) return;
    }
    return values;
  }
  const ruler = rulerValues();
  const periodic = [];
  for (const [i, c] of (inputs.curves ?? []).entries()) {
    const usesAngle = (expression) => /\b(?:sin|cos)\s*\(/.test(String(expression));
    if (usesAngle(c.x) && usesAngle(c.y)) periodic.push(curves[i]);
  }
  // A rotor, orbit or arc should neither turn into an ellipse nor change its
  // apparent radius when the orbit just touches a clipped side. Enlarge a
  // small proposed frame once across the whole control range, not per tick.
  const stable = bounds.slice();
  const dims = Object.entries(fields);
  if (periodic.length && dims.length <= 2) {
    let states = [{}];
    for (const [name, { min, max }] of dims)
      states = states.flatMap((state) => [min, (min + max) / 2, max].map((value) => ({ ...state, [name]: value })));
    for (const curve of periodic)
      for (const state of states)
        for (let i = 0; i <= 64; i++) {
          const t = curve.min + ((curve.max - curve.min) * i) / 64;
          const point = [curve.x(state, t), curve.y(state, t)];
          point.forEach((v, axis) => {
            const k = axis * 2,
              span = bounds[k + 1] - bounds[k];
            if (!Number.isFinite(v) || v < bounds[k] - span || v > bounds[k + 1] + span) return;
            stable[k] = Math.min(stable[k], v - 0.045 * span);
            stable[k + 1] = Math.max(stable[k + 1], v + 0.045 * span);
          });
        }
  }
  const spread = (bounds[3] - bounds[2]) / (bounds[1] - bounds[0]);
  const separateUnits = !metric && !segments.length && points.length >= 3 && (spread > 8 || spread < 1 / 8);
  const equal = !!metric || periodic.length > 0 || (!ordered && !curves.length && !separateUnits);
  function panels(coordinates) {
    if (ruler) return { diagram: h.plot(bounds, [], [], { ruler }), legend: [] };
    if (columns) {
      const marks = columns.map(({ x, name, label }, i) => {
        const y = coordinates.get(name)[1];
        return h.marker(x, y, h.format(y), {
          pointTitle: label,
          pointValue: h.format(y),
          color: ["mint", "blue", "amber", "rose"][i % 4],
        });
      });
      const ys = marks.map((pt) => pt.y);
      const extra = Math.max(1, ...ys.map(Math.abs)) * 0.12;
      const extent = [
        bounds[0],
        bounds[1],
        Math.min(0, bounds[2], ...ys.map((y) => (y < 0 ? y - extra : 0))),
        Math.max(bounds[3], ...ys.map((y) => y + extra)),
      ];
      return {
        diagram: h.plot(extent, [], marks, { columns, ordinate: true, slots: columns.map((c) => c.x) }),
        legend: [],
      };
    }
    if (!ordered) return;
    const { chains, titles, xs, dx } = ordered;
    const colors = ["mint", "blue", "amber", "rose"];
    const group = chains.map((names, i) => {
      const coords = names.map((key) => coordinates.get(key));
      const color = colors[i];
      const entries = coords.map(([x, y], j) =>
        h.marker(x, y, names[j], { color, pointTitle: names[j], pointValue: h.format(Number(y.toPrecision(5))) }),
      );
      return { name: titles[i] || "序列 " + (i + 1), color, entries, line: h.line(coords, color, { width: 2.5 }) };
    });
    const range = (items, base = bounds) => {
      const ys = items.flatMap((o) => o.entries.map((pt) => pt.y));
      const lo = Math.min(...ys),
        hi = Math.max(...ys),
        span = Math.max(hi - lo, Math.abs(hi) * 0.1, 1);
      return [bounds[0], bounds[1], Math.min(base[2], lo - span * 0.1), Math.max(base[3], hi + span * 0.15)];
    };
    const ratio = group.map(({ name }) => /(?:%|百分比|得分率|折合率|比例|占比|百分率)/.test(name));
    const split = group.length === 2 && ratio[0] !== ratio[1];
    const main = split ? group.filter((_, i) => !ratio[i]) : group;
    const lower = split && group.find((_, i) => ratio[i]);
    const panel = (items, extent, options) =>
      h.plot(
        extent,
        items.map((o) => o.line),
        items.flatMap((o) => o.entries.map((pt) => ({ ...pt, label: items.length === 1 ? pt.pointValue : pt.label }))),
        { ordinate: true, slots: xs, step: dx, ...options },
      );
    return {
      diagram: panel(main, range(main), {}),
      legend: group.map((o) => [o.color, o.name]),
      ...(lower && { secondary: panel([lower], range([lower], [0, 0, 0, 100]), { syncX: true, caption: lower.name }) }),
    };
  }
  return { equal, bounds: stable, panels };
}
