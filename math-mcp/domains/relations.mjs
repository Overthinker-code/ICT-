// Pure on purpose. The same function is embedded in the offline iframe and
// invoked on the server for initial, resampled and recorded measurements.
// Only infer a relation when the field names and dimensions are unambiguous.
export function plotRelations(input) {
  const { controls = {}, readings = [], points = [] } = input;
  const fields = Object.entries(controls);
  const name = (field) =>
    String(field.label ?? "")
      .normalize("NFKC")
      .replace(/\s/g, "");
  const limits = [];
  // Each row encodes sum(positive) <= sum(negative). A changed slider
  // restricts the other sliders without modifying their selected values.
  for (const [a, f] of fields) {
    const m = name(f).match(/^(.*?)(左端点?|下界|下限|起始日期|起始时间|最早日期)(\([^()]+\))?$/);
    if (!m || /积分|广义积分|定向|有向/.test(name(f) + " " + input.title)) continue;
    const pair = {
      左端: "右端",
      左端点: "右端点",
      下界: "上界",
      下限: "上限",
      起始日期: "结束日期",
      起始时间: "结束时间",
      最早日期: "最晚日期",
    };
    const matches = fields.filter(([, g]) => name(g) === m[1] + pair[m[2]] + (m[3] || ""));
    if (matches.length === 1)
      limits.push({
        terms: [
          [a, 1],
          [matches[0][0], -1],
        ],
        reason: "起点不能晚于终点或超过上界。",
      });
  }
  const total = fields.filter(([, f]) =>
    /^(?:全体|成年|总体|常住|总|样本|班级)*(?:人口总数|总人口|总人数|人数总计|总件数|样本总量|样本量)(?:\(.*\))?$/.test(
      name(f),
    ),
  );
  if (total.length === 1) {
    const population = total[0][0];
    for (const r of readings) {
      const parts = String(r.expression).replace(/\s/g, "").split("+");
      if (
        parts.length < 2 ||
        new Set(parts).size !== parts.length ||
        !parts.every((k) => k !== population && Object.hasOwn(controls, k) && controls[k].min >= 0)
      )
        continue;
      const classified = parts.every((k) =>
        /就业|失业|人数|人群|男性|女性|男生|女生|受访|件数|样本数/.test(name(controls[k])),
      );
      if (!classified || /重复|重叠|人次|复选|多选/.test(input.title + name(r))) continue;
      limits.push({
        terms: [...parts.map((k) => [k, 1]), [population, -1]],
        reason: "各组相加不能超过" + name(total[0][1]) + "。",
      });
    }
  }
  const labels = new Set(points.map((pt) => pt.label));
  const angles = readings.flatMap((r) => {
    const label = name(r);
    const m = label.match(/∠([A-Z]{3})(?![A-Z0-9'′])/);
    if (
      !m ||
      /外角|有向|反角|优角|弧长|sin|cos|tan|[=+÷*/\-]/i.test(label) ||
      label.split("∠").length !== 2 ||
      ![...m[1]].every((k) => labels.has(k)) ||
      new Set(m[1]).size !== 3
    )
      return [];
    return [{ ids: m[1], key: r.key, rad: /rad|弧度/i.test(label) }];
  });
  const bounds = (p, key) => {
    let { min, max } = controls[key];
    for (const { terms } of limits) {
      const sign = terms.find(([k]) => k === key)?.[1];
      if (!sign) continue;
      const other = terms.reduce((n, [k, c]) => (k === key ? n : n + c * p[k]), 0);
      if (sign === 1) max = Math.min(max, -other);
      else min = Math.max(min, other);
    }
    return [min === 0 ? 0 : min, max === 0 ? 0 : max];
  };
  function violation(p) {
    for (const { terms, reason } of limits)
      if (terms.reduce((n, [k, c]) => n + p[k] * c, 0) > 1e-8) return reason;
  }
  function inspect(coords, values) {
    for (const { ids, key, rad } of angles) {
      const [[ax, ay], [bx, by], [cx, cy]] = [...ids].map((id) => coords.get(id));
      const u = ax - bx,
        v = ay - by,
        w = cx - bx,
        z = cy - by;
      const lengths = [Math.hypot(u, v), Math.hypot(w, z)];
      if (Math.min(...lengths) <= 1e-10 * Math.max(1, ...lengths))
        throw Error("∠" + ids + " 的顶点与端点重合，角度无定义。请移开端点。");
      const expected = Math.atan2(Math.abs(u * z - v * w), u * w + v * z) * (rad ? 1 : 180 / Math.PI);
      const actual = values[key];
      if (!Number.isFinite(actual) || Math.abs(expected - actual) > 1e-5 * Math.max(1, expected))
        throw Error("∠" + ids + " 的读数与两条边的实际夹角不符，请按向量夹角复算并核对单位。");
    }
  }
  return {
    bounded: limits.length > 0,
    angles,
    bounds,
    violation,
    inspect,
    pairs: limits.filter((l) => l.terms.length === 2).map((l) => l.terms.map(([k]) => k)),
  };
}
