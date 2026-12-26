// Mechanics uses Cartesian coordinates. A force in a taut string points
// away from its tail along the string. Match sets of rays at a joint; labels,
// colours and ordering need not match. Avoid inferring the direction of
// unrelated arrows or vector components.
import { stageCompiler, onGrid } from "../labs/stage-model.mjs";
import { fail } from "./experiment-rules.mjs";

const delta = (a, b) => ({ x: b.x - a.x, y: b.y - a.y });
const size = (v) => Math.hypot(v.x, v.y);
const aligned = (a, b) =>
  a.x * b.x + a.y * b.y > 0 && Math.abs(a.x * b.y - a.y * b.x) < 1e-5 * size(a) * size(b);
// An explicit geometric direction is an independently testable claim.
// "水平分量", "与水平夹角" and "初始水平" are not persistent constraints.
function fixedDirection(text) {
  const label = text.normalize("NFKC").trim();
  if (
    /初始|起始|原先|参考系|相对|投影|分量|夹角|倾角|转角|垂直于|不再|非水平|非竖直|initial|projection|component/i.test(
      label,
    )
  )
    return;
  const name =
    /^(水平|竖直|铅直)(?:方向|直线|线段|线|轴线|轴|杆|轨道|导轨|横梁|基准线)?$/u.exec(label)?.[1] ??
    /\((水平|竖直|铅直|horizontal|vertical)\)$/i.exec(label)?.[1] ??
    /^(horizontal|vertical)(?: (?:line|segment|axis|rod|rail))?$/i.exec(label)?.[1];
  if (name) return /水平|horizontal/i.test(name) ? "水平" : "竖直";
}

function angleBinding(stage, item) {
  // Require an explicit angular binding and an orientation-bearing label.
  // Changing a motor angle may merely translate a rack or extend a spring.
  const label = item.label?.trim();
  if (
    !label ||
    /投影|分量|伸缩|伸长|长度|宽度|高度|角度条|长度条|角条|角标|刻度|角尺|角度计|角平分|参考|零位|投射|坐标轴|转轴$|旋转轴$|projection|component|scale|reference/i.test(
      label,
    )
  )
    return;
  const field = item.readout && stage.readings.find((r) => r.key === item.readout);
  const control = stage.controls?.find((c) => c.key === (field?.expr ?? item.readout));
  const source = control ?? field;
  if (!source) return;
  const scale = /^(°|度|deg|degrees?)$/i.test(source.unit)
    ? Math.PI / 180
    : /^(rad|弧度|radians?)$/i.test(source.unit)
      ? 1
      : 0;
  if (!scale || /相位|夹角|内角|入射角|折射角|视角|角速度|投影|相对|夹持|phase/i.test(source.label)) return;
  const named =
    /轴线|光轴|方向轴|主轴|指针|径向线|半径|转动杆|摆杆|旋转杆|拨杆|导向轴|axis|pointer|spoke/i.test(label);
  const ownAngle =
    source.label?.includes(label) && /转角|角度|方向角|倾角|旋角|转动|旋转|angle/i.test(source.label);
  if (!named && !(ownAngle && /轴|片|线|杆|臂|镜|针|梁|天线|pointer|arm|needle|axis/i.test(label))) return;
  return { key: source.key, scale };
}

function segmentClaims(stage) {
  return stage.objects.flatMap((item, i) => {
    if (
      !["line", "rod", "guide", "track"].includes(item.type) ||
      typeof item.label !== "string" ||
      !item.label
    )
      return [];
    const fixed = fixedDirection(item.label);
    const angle = fixed ? undefined : angleBinding(stage, item);
    if (!fixed && !angle) return [];
    return [
      {
        i,
        fixed,
        angle,
        name: "objects[" + i + "]「" + item.label + "」(" + item.from + "→" + item.to + ")",
      },
    ];
  });
}

function checkSegment(claim, rows, record) {
  const { i, fixed, angle, name } = claim;
  const samples = [];
  for (const row of rows) {
    const nodes = row.objects.get(i)?.nodes;
    if (!nodes || nodes.length !== 2) continue;
    const d = delta(...nodes),
      n = size(d);
    if (n < 1e-9) continue;
    if (fixed) {
      const axis = fixed === "水平" ? "y" : "x";
      const wrong = Math.abs(d[axis]) > 1e-6 * n;
      record(
        "lineDirection",
        row.set,
        wrong
          ? name +
              " 标为" +
              fixed +
              "，两端 " +
              axis +
              " 不同。请将端点的 " +
              axis +
              " 设为同一值，保留原中心和跨度。"
          : undefined,
      );
      if (wrong) return;
    } else {
      const value = row.vars[angle.key];
      if (Number.isFinite(value)) samples.push({ value, d, n, set: row.set });
    }
  }
  if (!angle || samples.length < 3) return;
  const first = samples[0];
  // Undirected axes may exchange endpoints. A half-turn alone proves
  // nothing; require a nonparallel intermediate angle, in the same sweep.
  const other = samples.find((s) => Math.abs(Math.sin((s.value - first.value) * angle.scale)) > 1e-4);
  if (!other) return;
  const locked = samples.every(
    ({ d, n }) => Math.abs(d.x * first.d.y - d.y * first.d.x) <= n * first.n * 1e-6,
  );
  record(
    "fixedAxisAngle",
    other.set,
    locked
      ? name +
          " 绑定 " +
          angle.key +
          "，从 " +
          first.value +
          " 变到 " +
          other.value +
          " 时端点连线仍平行。请保持轴长，绕中心用同一转角同时更新 x 和 y，不要只缩放投影。"
      : undefined,
  );
}

// The compilation gate also checks a secondary angular control when
// another control is the main driver. Do no work on unrelated scenes.
export function checkAxisClaims(model) {
  const claims = segmentClaims(model.input);
  if (!claims.length) return;
  const failures = new Set();
  const record = (_, set, reason) => {
    if (reason) failures.add(reason);
  };
  for (const c of model.controls) {
    const relevant = claims.filter(
      (k) => k.fixed || (model.controls.find((v) => v.key === k.angle.key) ?? model.driver) === c,
    );
    if (!relevant.length) continue;
    const ticks = new Set([c.value, c.min, c.max]);
    for (const f of [0.177, 0.37, 0.5, 0.73]) ticks.add(onGrid(c, c.min + f * (c.max - c.min)));
    const rows = [...ticks].map((t) => {
      const set = { ...model.defaults, [c.key]: t };
      const { objects, vars } = model.probeState(set);
      return { set, vars, objects: new Map(objects.map((o) => [o.index, o])) };
    });
    for (const claim of relevant) checkSegment(claim, rows, record);
  }
  if (failures.size) fail("lineDirection", [...failures].slice(0, 3).join(" "));
}

export function forceLinks(stage) {
  const groups = new Map();
  for (const [i, o] of stage.objects.entries()) {
    if (o.type !== "arrow" || !o.from || !o.to) continue;
    // The diagram may show an exact symbol in place of a readout.
    // No prefix or fuzzy matching. An explicit binding always wins.
    const key = o.readout ?? o.label?.trim();
    const field = key && stage.readings.find((r) => r.key === key);
    const label = [o.label, field?.label].filter(Boolean).join(" ");
    if (!/张力|绳力|绳拉力|tension/i.test(label) || /分力|分量|合力|差|比|反作用|component/i.test(label))
      continue;
    const arrows = groups.get(o.from) ?? [];
    arrows.push(i);
    groups.set(o.from, arrows);
  }
  const joints = [];
  for (const [id, arrows] of groups) {
    const ropes = stage.objects.flatMap((o, i) =>
      (o.type === "rope" || (o.type === "line" && /绳$|绳索$|rope$/i.test(o.label || ""))) &&
      (o.from === id || o.to === id)
        ? [{ i, other: o.from === id ? o.to : o.from }]
        : [],
    );
    if (ropes.length === arrows.length && arrows.length <= 6) joints.push({ id, arrows, ropes });
  }
  return [...joints, ...segmentClaims(stage).map((segment) => ({ segment }))];
}

function matches(forces, links) {
  // One-to-one matching even when two rays lie on the same line.
  const used = new Map();
  function insert(i, seen) {
    for (const [j, ray] of links.entries()) {
      if (seen.has(j) || !aligned(forces[i], ray)) continue;
      seen.add(j);
      if (!used.has(j) || insert(used.get(j), seen)) {
        used.set(j, i);
        return true;
      }
    }
    return false;
  }
  return forces.every((_, i) => insert(i, new Set()));
}

function check(joint, row, position = row.points[joint.id]) {
  const { arrows, ropes } = joint;
  if (![...arrows, ...ropes.map((r) => r.i)].every((i) => row.objects.has(i))) return;
  const links = ropes.map((r) => delta(position, row.points[r.other]));
  const forces = arrows.map((i) => delta(...row.objects.get(i).nodes));
  if ([...links, ...forces].some((v) => size(v) < 1e-9)) return;
  return matches(forces, links);
}
export function checkLinks(joints, rows, record) {
  for (const joint of joints) {
    if (joint.segment) {
      checkSegment(joint.segment, rows, record);
      continue;
    }
    for (const row of rows) {
      const ok = check(joint, row);
      if (ok !== undefined)
        record(
          "linkDirection",
          row.set,
          ok
            ? undefined
            : "点 " +
                joint.id +
                " 的张力箭头未分别沿绳段指向另一端。请核对坐标正方向，用另一端减作用点计算向量。",
        );
    }
  }
}

// Resolve a reflection ambiguity only when every independent arrow agrees
// on one alternative, other anchors are fixed on the mirror, and physical
// lengths are invariant under reflection. The caller recompiles everything.
export function mirrorAlternative(raw, input, question) {
  if (
    input.controls.length !== 1 ||
    input.axes ||
    !Array.isArray(raw?.points) ||
    /坐标系|正方向|原点|坐标为|向[上下左右]为正|投影|镜像|对称变换/.test(question)
  )
    return;
  const joints = forceLinks(input).filter((j) => !j.segment);
  if (joints.length !== 1 || joints[0].ropes.length < 2) return;
  const joint = joints[0],
    { id, ropes } = joint;
  const p = raw.points.find((v) => v.id === id);
  if (!p || p.drag || p.dragY || p.at || p.center) return;
  if (
    input.objects.some(
      (o) =>
        o.type === "arrow" &&
        o.from === id &&
        !joint.arrows.includes(input.objects.indexOf(o)) &&
        !String(input.points.find((q) => q.id === o.to)?.y).includes(id + "_y") &&
        !String(raw.points.find((q) => q.id === o.to)?.y).includes(p.y),
    )
  )
    return;
  const c = input.controls[0];
  if (!Number.isFinite(c.step) || c.step <= 0 || (c.max - c.min) / c.step > 512) return;
  const model = stageCompiler(input);
  const frames = new Set([c.min, c.max, c.value]);
  for (let i = 0; i <= (c.max - c.min) / c.step; i++) frames.add(onGrid(c, c.min + c.step * i));
  const rows = Array.from(frames, (v) => {
    const shot = model.frame({ [c.key]: v });
    return {
      points: shot.points,
      objects: new Map(shot.objects.map((o) => [o.index, o])),
      measurements: shot.measurements,
    };
  });
  if (rows.length < 3 || !rows.some((row) => check(joint, row) === false)) return;
  const candidates = [];
  for (const axis of ["x", "y"]) {
    if (p[axis] !== c.key && p[axis] !== "-" + c.key) continue;
    if (!rows.every((row) => ropes.every((r) => row.points[r.other][axis] === 0))) continue;
    if (
      !rows.every((row) => check(joint, row, { ...row.points[id], [axis]: -row.points[id][axis] }) === true)
    )
      continue;
    const candidate = structuredClone(raw);
    const node = candidate.points.find((v) => v.id === id);
    node[axis] = p[axis] === c.key ? "-" + c.key : c.key;
    // A dependent arrow endpoint may use the coordinate expression
    // directly. Only translate a literal offset of that coordinate.
    for (const o of candidate.objects) {
      if (o.from !== id || o.type !== "arrow" || !o.to) continue;
      const tip = candidate.points.find((v) => v.id === o.to);
      if (!tip || input.objects.filter((a) => [a.from, a.to, a.at].includes(o.to)).length > 1) return;
      const value = String(tip[axis]).replace(/\s/g, "");
      const suffix = value.slice(p[axis].length);
      if (!value.startsWith(p[axis]) || !(suffix === "" || /^[+-]\d+(?:\.\d+)?$/.test(suffix))) return;
      tip[axis] = node[axis] + suffix;
    }
    candidates.push(candidate);
  }
  if (candidates.length !== 1) return;
  return {
    source: candidates[0],
    verify(rebuilt) {
      const next = stageCompiler(rebuilt);
      return Array.from(frames).every((v, i) => {
        const shot = next.frame({ [c.key]: v });
        return (
          check(joint, { points: shot.points, objects: new Map(shot.objects.map((o) => [o.index, o])) }) ===
            true &&
          Object.entries(rows[i].measurements).every(
            ([key, x]) => Math.abs(shot.measurements[key] - x) <= 1e-9 * Math.max(1, Math.abs(x)),
          )
        );
      });
    },
  };
}
