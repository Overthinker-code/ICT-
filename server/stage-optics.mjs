import { fail, same } from "./experiment-rules.mjs";

// Compose a path in either direction. Two specified contacts define the
// internal ray; reversibility then fixes both exterior directions. With
// one contact the source itself must be known.
function pathCheck(ok, why) {
  if (!ok) fail("reflection", why);
}
// A two-mirror demonstration needs no invented physical scale. Keep both
// contacts in the interior, away from the common edge and grazing limits.
export function hingedMirrors(spec) {
  const values = [...new Set(spec.angles ?? [])];
  pathCheck(
    values.length > 0 && values.length <= 5 && values.every((x) => Number.isFinite(x) && x > 0 && x < 180),
    "两镜夹角用大于 0°、小于 180° 的角度，最多五个。",
  );
  const [initial] = values;
  const stops = values.map((x) => ({
    title: x + "°",
    set: { aperture: x },
    note:
      "两次反射合成一次转动，方向转过 " +
      Number((2 * x).toPrecision(6)) +
      "°，两条传播方向的较小夹角为 " +
      Number((2 * Math.min(x, 180 - x)).toPrecision(6)) +
      "°。",
  }));
  if (values.length === 1)
    stops.push({
      title: "对照",
      set: { aperture: initial === 90 ? 45 : 90 },
      note: "观察出射光方向怎样随镜面转动。",
    });
  return {
    controls: [
      {
        key: "aperture",
        label: "两镜夹角",
        unit: "°",
        min: Math.min(22, ...values),
        max: Math.max(156, ...values),
        value: initial,
        step: 1,
      },
    ],
    points: [
      { id: "O", x: 0, y: 0 },
      { id: "U", center: "O", radius: 10, angle: "aperture*pi/360", drag: "aperture" },
      { id: "V", center: "O", radius: 10, angle: "-aperture*pi/360", drag: "aperture" },
      { id: "A", between: ["O", "U"] },
      { id: "B", between: ["O", "V"] },
    ],
    optics: {
      surfaces: [
        { edge: ["O", "U"], hit: "A" },
        { edge: ["O", "V"], hit: "B" },
      ],
      span: 6.1,
    },
    stops,
  };
}
export function compileRayPath(input, spec, question) {
  const { objects, points, readings } = input;
  if (!spec) {
    if (!objects.some((o) => o.type === "ray")) return;
    const reflecting = objects.filter(
      (o) =>
        o.type === "mirror" ||
        (o.type === "line" && /(?:平面镜|镜[面子一二三A-Z1-9]?|mirror)/i.test(o.label)),
    );
    if (reflecting.length && !objects.some((o) => o.type === "lens") && !/折射|透射|透镜/.test(question)) {
      fail(
        "reflection",
        "镜面反射请改用 optics.surfaces，给出镜面端点和反射点；单镜再给光源 source，双镜只给两个反射点，工具按反射定律补齐首尾光线。",
      );
    }
    return;
  }
  const { surfaces, source, span } = spec;
  // The incident and terminal directions are derived from the light path.
  // Do not also display an unchecked model estimate of the same angle.
  for (let i = readings.length - 1; i >= 0; i--) {
    const r = readings[i];
    if (/入射.*出射.*夹角|出射.*入射.*夹角/.test(r.label) && !/补角|有向|预期|预测/.test(r.label))
      readings.splice(i, 1);
  }
  pathCheck(
    Array.isArray(surfaces) && surfaces.length >= 1 && surfaces.length <= 6,
    "optics.surfaces 需要 1 至 6 个有序反射面。",
  );
  const ids = new Set(points.map((p) => p.id));
  const chain = surfaces.map(({ edge, hit }) => {
    pathCheck(
      Array.isArray(edge) &&
        edge.length === 2 &&
        edge[0] !== edge[1] &&
        [hit, ...edge].every((id) => ids.has(id)),
      "用 edge:[起始点名,末点名] 和 hit:反射点名 标定每个反射面。",
    );
    return { edge, hit };
  });
  pathCheck(source ? ids.has(source) : chain.length > 1, "单镜需要指定已定义的入射光源 source。");
  const contacts = chain.map((s) => s.hit);
  const first = chain[0],
    last = chain.at(-1);
  // Presentation rays end before a possible next reflection. An explicit
  // physical source is never moved to make an impossible path appear valid.
  const clip = chain.map((s) => s.edge);
  const start = source || "beamStart";
  if (!source) points.push({ id: start, bounce: [contacts[1], first.hit, ...first.edge], span, clip });
  points.push({ id: "beamEnd", bounce: [contacts.at(-2) ?? start, last.hit, ...last.edge], span, clip });
  const path = [start, ...contacts, "beamEnd"];
  const preserved = objects.filter(
    (o) =>
      o.type !== "ray" &&
      o.type !== "mirror" &&
      !(o.type === "line" && chain.some((c) => c.edge.includes(o.from) && c.edge.includes(o.to))),
  );
  input.objects = [...preserved];
  const placed = new Set();
  for (const [
    i,
    {
      edge: [from, to],
      hit,
    },
  ] of chain.entries()) {
    const id = [from, to].sort().join("|");
    if (!placed.has(id)) {
      input.objects.push({ type: "mirror", from, to, label: "镜面 " + (placed.size + 1), tone: "ink" });
      placed.add(id);
    }
    if (!preserved.some((o) => o.at === hit)) input.objects.push({ type: "point", at: hit, tone: "blue" });
    const dx = hit + "_x-" + path[i] + "_x",
      dy = hit + "_y-" + path[i] + "_y";
    const angle =
      "atan2(" + dy + "," + dx + ")-atan2(" + to + "_y-" + from + "_y," + to + "_x-" + from + "_x)";
    if (i < 3)
      readings.push({
        key: "beamIncidence" + i,
        label: "入射角 " + (i + 1),
        expr: "acos(min(1,abs(sin(" + angle + "))))*180/pi",
        unit: "°",
      });
  }
  for (let i = 1; i < path.length; i++) {
    const incoming = i === 1,
      terminal = i === path.length - 1;
    input.objects.push({
      type: "ray",
      from: path[i - 1],
      to: path[i],
      label: incoming ? "入射" : terminal ? "出射" : "",
      tone: incoming ? "amber" : terminal ? "blue" : "jade",
    });
  }
  const firstAngle = "atan2(" + first.hit + "_y-" + start + "_y," + first.hit + "_x-" + start + "_x)";
  const lastAngle = "atan2(beamEnd_y-" + last.hit + "_y,beamEnd_x-" + last.hit + "_x)";
  readings.unshift({
    key: "beamChange",
    label: "入射与出射方向夹角",
    expr: "acos(cos(" + lastAngle + "-" + firstAngle + "))*180/pi",
    unit: "°",
  });
  input.optics = { surfaces: chain, path, source, span };
}
const sub = (a, b) => [a.x - b.x, a.y - b.y];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1];
const cross = (a, b) => a[0] * b[1] - a[1] * b[0];
const unit = (v) => {
  const len = Math.hypot(...v);
  pathCheck(len > 1e-9, "镜面和每段光线都需要非零长度。");
  return [v[0] / len, v[1] / len];
};
const angle = (u, v) => (Math.atan2(Math.abs(cross(u, v)), dot(u, v)) * 180) / Math.PI;
export function verifyRayPath(input, frame) {
  if (!input.optics) return;
  const { surfaces, path } = input.optics;
  const pos = frame.points;
  const edges = surfaces.map((s) => s.edge.map((id) => pos[id]));
  const rays = path.slice(1).map((id, i) => sub(pos[id], pos[path[i]]));
  const emitted = frame.objects.filter((o) => o.type === "ray");
  pathCheck(emitted.length === rays.length, "光路不完整。");
  for (const [i, ray] of rays.entries()) {
    pathCheck(
      emitted[i].refs[0] === path[i] && emitted[i].refs[1] === path[i + 1],
      "光线的起点、方向与传播次序不符。",
    );
    const point = pos[path[i]];
    for (const [a, b] of edges) {
      const s = sub(b, a),
        delta = sub(a, point),
        det = cross(ray, s);
      if (Math.abs(det) < 1e-10 * Math.hypot(...ray) * Math.hypot(...s)) continue;
      const t = cross(delta, s) / det,
        u = cross(delta, ray) / det;
      pathCheck(
        !(t > 1e-7 && t < 1 - 1e-7 && u >= -1e-7 && u <= 1 + 1e-7),
        "光线在到达标注位置前已撞到另一面镜子。请缩短外侧光段 span 或核对反射次序。",
      );
    }
  }
  for (const [i, [a, b]] of edges.entries()) {
    const p = pos[path[i + 1]],
      base = sub(b, a),
      ap = sub(p, a);
    const along = dot(ap, base) / dot(base, base);
    pathCheck(
      along >= -1e-8 && along <= 1 + 1e-8 && Math.abs(cross(base, ap)) <= 1e-8 * dot(base, base),
      "反射点不在对应的有限镜面上。",
    );
    const tangent = unit(base),
      approach = unit(rays[i]),
      exit = unit(rays[i + 1]);
    same("切向分量", dot(tangent, approach), dot(tangent, exit), 1);
    same("法向分量", cross(tangent, approach), -cross(tangent, exit), 1);
    pathCheck(Math.abs(cross(tangent, approach)) > 1e-8, "光线与镜面平行，反射位置不唯一。");
    if (i < 3)
      same("入射角", frame.measurements["beamIncidence" + i], Math.abs(90 - angle(tangent, approach)), 180);
  }
  const turned = angle(unit(rays[0]), unit(rays.at(-1)));
  same("入射与出射方向夹角", frame.measurements.beamChange, turned, 180);
  for (const r of input.readings)
    if (r.key !== "beamChange" && /入射.*出射.*夹角/.test(r.label))
      same(
        "光路与标注夹角",
        frame.measurements[r.key],
        r.unit === "rad" ? (turned * Math.PI) / 180 : turned,
        180,
      );
}
