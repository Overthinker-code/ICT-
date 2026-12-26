// Separate presentation order (including stable object indices used in edits)
// from evaluation order. Tokenise only for dependency edges. The scalar parser
// still validates every expression, identifier, operator and function call.
function symbols(expr) {
  if (typeof expr !== "string" || expr.length > 220) return [];
  const tokens =
    expr.match(/(?:[0-9]+(?:\.[0-9]*)?|\.[0-9]+)(?:[eE][+-]?[0-9]+)?|[A-Za-z][A-Za-z0-9_]*|[^\s]/g) ?? [];
  return tokens.filter((token, i) => /^[A-Za-z]/.test(token) && tokens[i + 1] !== "(");
}
function ordered(nodes, dependencies) {
  const done = new Set(),
    path = [],
    out = [];
  function visit(row) {
    if (done.has(row)) return;
    const i = path.indexOf(row);
    if (i >= 0) {
      const chain = path
        .slice(i)
        .concat(row)
        .map((n) => String(n.id ?? n.key).slice(0, 31))
        .join(" → ");
      throw new RangeError("循环依赖 " + chain + "。请选择一个独立控制量，或使用几何约束解交点。");
    }
    path.push(row);
    for (const dep of dependencies(row)) if (dep) visit(dep);
    path.pop();
    done.add(row);
    out.push(row);
  }
  for (const row of nodes) visit(row);
  return out;
}

export function orderConstruction(values, points) {
  const anchors = new Map(points.map((p) => [p.id, p]));
  const quantities = new Map(values.map((v) => [v.key, v]));
  const axes = new Map();
  for (const p of points) {
    if (typeof p.id !== "string") continue;
    // Explicit Cartesian coordinates are two independent scalars. Compile
    // them before assembling the anchor, so P.y can use P_x even indirectly.
    // Constrained points (intersections, feet...) still solve both at once.
    const pair = p.x != null || p.y != null
      ? ["x","y"].map(axis => ({key:p.id+"_"+axis, expr:p[axis]})) : null;
    if (pair) axes.set(p, pair);
    quantities.set(p.id + "_x", pair?.[0] ?? p);
    quantities.set(p.id + "_y", pair?.[1] ?? p);
  }
  return ordered([...values, ...points], (row) => {
    if (axes.has(row)) return axes.get(row);
    if (!points.includes(row)) return symbols(row.expr).map((k) => quantities.get(k));
    const list = (x) => (Array.isArray(x) ? x : []);
    const parents = [
      row.center,
      ...list(row.foot),
      ...list(row.cross),
      ...list(row.secant),
      ...list(row.between),
      ...list(row.meet),
      ...list(row.bounce),
      ...list(row.clip).flat(),
    ];
    const terms = [row.x, row.y, row.ratio, row.side, row.radius, row.angle, row.span, ...list(row.radii)];
    return [...parents.map((k) => anchors.get(k)), ...terms.flatMap(symbols).map((k) => quantities.get(k))];
  });
}
export function orderReadings(readings) {
  const index = new Map(readings.map((r) => [r.key, r]));
  return ordered(readings, (r) =>
    r.distance || r.area || r.overlap || r.expr === r.key ? [] : symbols(r.expr).map((k) => index.get(k)),
  );
}
