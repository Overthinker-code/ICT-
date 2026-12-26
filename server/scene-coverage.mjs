// Inspect the observable drawing, independent of the formulae used to generate
// the labels and readouts. The checks suggest one local repair; no geometric
// proxy is authoritative about what the learner meant.
import { onGrid, stageCompiler } from "../labs/stage-model.mjs";
import { alignExperiment } from "./scene-bindings.mjs";

const captions = {
  curve: "完整曲线或轨迹",
  region: "填色区域",
  arrow: "方向箭头",
  turn: "方向发生变化的图元",
  motion: "位置或形状变化的图元",
};

// The independent planner proposes a task. Require the student's own words
// to license both a visual request and the class of observation. A question
// about an angle or an area does not, on its own, require a rotating object or fill.
const visualIntent =
  /画|绘|拖|标出|显示|展示|演示|图上|图中|示意图|动画|想看|观察|看看|滑块|让.{0,8}看|show|draw|plot|animate|display|drag|visuali[sz]e/i;
const optOut =
  /(?:不必|不用|不要|无需|别|不需要).{0,4}(?:画|绘|显示|展示|动[画图])|(?:do not|don't|no need to) (?:draw|show|plot|animate)/i;
const anchors = {
  curve: /曲线|弧|轨迹|路径|轮廓|圆|椭圆|抛物线|图像|curve|arc|trajectory|path/i,
  region: /着色|阴影|填色|涂色|色块|填充|涂出|shade|filled|colou?r/i,
  arrow: /箭头|矢量|向量|arrow|vector/i,
  turn: /转动|旋转|转到|转过|转向|偏转|朝向|轴向|转角|指针|转盘|rotat|turn|orientation/i,
  motion: /拖动|移动|变形|升降|伸缩|滑动|运动|位移|mov|drag|deform/i,
};
export function wantsDiagram(text) {
  return typeof text === "string" && visualIntent.test(text) && !optOut.test(text);
}

// A model-only claim of a missing object cannot veto the drawing. Allow a
// repair hint only for a supported visual class absent from the entire graph.
const primitives = {
  arrow: ["arrow", "ray"],
  curve: ["circle", "curve", "trail", "contour"],
  region: ["area", "contour", "clip", "block", "tank", "curve"],
};
export function absentClass(quote, objects) {
  return Object.entries(primitives).some(
    ([kind, types]) => anchors[kind].test(quote) && !objects.some((o) => types.includes(o.type)),
  );
}

export function visualTasks(raw, question, controls) {
  if (!Array.isArray(raw) || !wantsDiagram(question)) return [];
  const tasks = [];
  for (const row of raw.slice(0, 6)) {
    const { quote, need, control, count = 1 } = row ?? {};
    if (
      typeof quote !== "string" ||
      quote.trim().length < 3 ||
      quote.length > 80 ||
      /[\u0000-\u001f`<>]/u.test(quote) ||
      !question.includes(quote) ||
      typeof need !== "string" ||
      !Object.hasOwn(captions, need) ||
      !anchors[need].test(quote) ||
      !Number.isInteger(count) ||
      count < 1 ||
      count > 24 ||
      ((need === "motion" || need === "turn" || control !== undefined) &&
        !controls.some((c) => c.key === control))
    )
      continue;
    // Counts inferred by the planner are not proof of a missing duplicate.
    const explicit =
      count === 1 ||
      quote.includes(String(count)) ||
      (count <= 10 && quote.includes("零一二三四五六七八九十"[count])) ||
      (count === 2 && /两|双/.test(quote));
    if (!tasks.some((t) => t.quote === quote && t.need === need && t.control === control))
      tasks.push({ quote, need, ...(control && { control }), count: explicit ? count : 1 });
  }
  return tasks;
}

const distinct = (a, b) =>
  a !== b &&
  (!Number.isFinite(a) ||
    !Number.isFinite(b) ||
    Math.abs(a - b) > 1e-10 * Math.max(1, Math.abs(a), Math.abs(b)));
const moving = (a, b) =>
  a.type !== b.type ||
  a.nodes.length !== b.nodes.length ||
  a.nodes.some(({ x, y }, i) => distinct(x, b.nodes[i].x) || distinct(y, b.nodes[i].y)) ||
  ["w", "h", "r", "fill", "baseY"].some((f) => distinct(a[f], b[f]));
function angle(o) {
  if (["gear", "wheel", "block", "tank", "lens"].includes(o.type)) return o.angle ?? 0;
  if (o.nodes.length !== 2) return;
  const [a, b] = o.nodes;
  if (distinct(a.x, b.x) || distinct(a.y, b.y)) return Math.atan2(b.y - a.y, b.x - a.x);
}

function visible(o, kind, source) {
  if (!primitives[kind]) return true;
  if (!primitives[kind].includes(source.type)) return false;
  if (kind === "arrow") return angle(o) !== undefined;
  if (kind === "curve") {
    if (o.type === "curve" || source.type === "contour")
      return o.nodes.some((p) => distinct(p.x, o.nodes[0].x) || distinct(p.y, o.nodes[0].y));
    return true;
  }
  if (o.type === "curve") return o.baseY != null && o.nodes.some((p) => distinct(p.y, o.baseY));
  if (o.fill === 0 || ["point", "line"].includes(o.type)) return false;
  if (o.type !== "area") return true;
  const [a] = o.nodes;
  const b = o.nodes.find((p) => distinct(p.x, a.x) || distinct(p.y, a.y));
  return !!b && o.nodes.some((p) => distinct((p.x - a.x) * (b.y - a.y), (b.x - a.x) * (p.y - a.y)));
}

// A saturating display is sometimes right. Distinguish it from a domain
// error by giving the reviewer actual endpoint and interior witnesses.
// Never use this observation alone to reject or edit a scene.
function plateau(model, control, fixed, frames, reads) {
  if (!reads.size || frames.length < 4) return;
  const same = (a, b) => [...reads].every((key) => !distinct(a.measurements[key], b.measurements[key]));
  for (const end of [frames, [...frames].reverse()]) {
    const a = end[0];
    const b = end.find((f) => Math.abs(f.value - a.value) >= 0.15 * (control.max - control.min));
    if (!b || !same(a, b)) continue;
    const moved = a.objects
      .filter((o) => {
        const other = b.objects.find((p) => p.index === o.index);
        return other && moving(o, other);
      })
      .map((o) => o.index);
    if (!moved.length) continue;
    const mid = onGrid(control, (a.value + b.value) / 2);
    if (mid === a.value || mid === b.value) continue;
    try {
      if (!same(a, model.frame({ ...fixed, [control.key]: mid }))) continue;
      return {
        at: [a.value, mid, b.value],
        moving: moved,
        constant: Object.fromEntries([...reads].map((k) => [k, Number(a.measurements[k].toPrecision(7))])),
      };
    } catch {
      /* do not infer values at a singularity */
    }
  }
}

function scan(model, control, base, fixed = model.defaults) {
  // Compare direction independently of length. A scalar bar can grow and
  // shrink without rotating. Include non-midpoint samples to avoid aliasing.
  const { key, min, max } = control;
  const indices = new Map(),
    turns = new Set(),
    moves = new Set(),
    reads = new Set();
  const steps = new Set([
    control.value,
    min,
    control.discrete ? onGrid(control, max) : max,
    ...[0.21, 0.5, 0.79].map((p) => onGrid(control, min + p * (max - min))),
  ]);
  const frames = [];
  for (const value of steps) {
    let frame;
    try {
      frame = value === control.value ? base : model.frame({ ...fixed, [key]: value });
    } catch {
      continue; // A partial sweep cannot establish absence.
    }
    for (const o of frame.objects) {
      const dir = angle(o);
      const first = indices.get(o.index);
      if (!first) indices.set(o.index, { o, dir });
      else {
        if (moving(o, first.o)) moves.add(o.index);
        if (dir === undefined) continue;
        first.dir ??= dir;
        if (1 - Math.cos(dir - first.dir) > 1e-10) turns.add(o.index);
      }
    }
    for (const [name, number] of Object.entries(frame.measurements)) {
      if (distinct(base.measurements[name], number)) reads.add(name);
    }
    frames.push({ value, objects: frame.objects, measurements: frame.measurements });
  }
  frames.sort((a, b) => a.value - b.value);
  const flat = plateau(model, control, fixed, frames, reads);
  return {
    key,
    complete: frames.length >= 2 && frames.length === steps.size,
    frames,
    changes: { moved: [...moves], turned: [...turns], readings: [...reads], ...(flat && { flat }) },
  };
}

function taskEvidence(task, index, sweeps, control, objects) {
  const relevant = control ? sweeps.filter((s) => s.key === control) : sweeps;
  let best = [];
  for (const { frames, changes } of relevant) {
    for (const frame of frames) {
      const seen = new Set();
      const candidates = frame.objects.filter((o) => {
        if (!visible(o, task.need, objects[o.index])) return false;
        if (task.need === "turn" && !changes.turned.includes(o.index)) return false;
        if (control && !changes.moved.includes(o.index) && !changes.turned.includes(o.index)) return false;
        if (task.count === 1) return true;
        const key = JSON.stringify([o.type, o.nodes, o.w, o.h, o.r, o.angle, o.baseY]);
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
      if (candidates.length > best.length) best = candidates.map((o) => o.index);
    }
  }
  const complete = !!relevant.length && relevant.every((s) => s.complete);
  return {
    id: "view:" + index,
    ...(control && { control }),
    candidates: best,
    ...(!complete && { inconclusive: true }),
    ...(complete && best.length < task.count && { shortfall: true }),
  };
}

// A freely moving marker may intentionally leave a track. Report an overrun
// only for bodies moving on the same fixed line and crossing its interior.
// The reviewer must check whether the question actually constrains contact.
function trackLimits({ frames, changes, key }) {
  if (frames.length < 3) return;
  const tracks = frames[0].objects.filter((o) => o.type === "track");
  if (tracks.length !== 1 || changes.moved.includes(tracks[0].index)) return;
  const {
    nodes: [a, b],
    index,
  } = tracks[0];
  const dx = b.x - a.x,
    dy = b.y - a.y,
    d2 = dx * dx + dy * dy;
  if (!(d2 > 1e-10)) return;
  for (const i of changes.moved) {
    const dots = [];
    for (const { value, objects } of frames) {
      const body = objects.find((o) => o.index === i);
      if (!objects.some((o) => o.index === index) || !["ball", "block", "wheel"].includes(body?.type)) break;
      const x = body.nodes[0].x - a.x,
        y = body.nodes[0].y - a.y;
      if (Math.abs(x * dy - y * dx) > 1e-7 * d2) break;
      dots.push({ value, u: (x * dx + y * dy) / d2 });
    }
    if (dots.length !== frames.length || !dots.some(({ u }) => u >= 0 && u <= 1)) continue;
    const outside = dots.filter(({ u }) => u < -1e-6 || u > 1 + 1e-6);
    if (outside.length) return { track: index, object: i, control: key, outside: outside.map((d) => d.value) };
  }
}

// Adjust visual extent only when the user has not specified the extent
// itself. A drag interval describes motion; a finite rail is a constraint.
const exitMotion =
  /离开|脱离|离轨|飞出|飞离|脱轨|掉下|掉落|落下|下落|坠|滑出|滑离|冲出|驶出|弹出|越过|超出|越界|出界|跌落|腾空|\b(?:off|past|beyond|outside|leave|leaves|leaving|left the|depart\w*|drop\w*|fall\w*|exit\w*|derail\w*|overflow\w*)\b/i;

function fixedTrack(text) {
  if (
    /两端(?:是|为|点|固定)|端点(?:为|坐标|固定)|端部|不能延长|不可延长|边界|总长|全长|长度|止挡|限位|端挡|尺寸|规格|\b(?:boundar\w*|endpoints?|dimensions?|size|length|limit stops?)\b/i.test(
      text,
    )
  )
    return true;
  return text
    .normalize("NFKC")
    .split(/[，,。;；！？!?]/)
    .some((clause) => {
      if (!/轨(?!迹)|\b(?:tracks?|rails?)\b/i.test(clause)) return false;
      if (
        /端|起点|终点|长|短|宽|有界|有限|固定|范围|区间|延伸|止于|起于|限定|连接|仅有|只有|\b(?:fixed|ends?|length|long|short|width|finite|limited|bounded|starts?|extends?|between|spans?|size|set to)\b/i.test(
          clause,
        )
      )
        return true;
      // Remove only an explicit drag interval, never a dimension supplied for
      // the rail itself. Unrecognised numbers near a rail are left untouched.
      const rest = clause
        .replace(
          /从\s*(?:[a-z]\s*=\s*)?[−+\d.\-]+\s*(?:米|cm|mm|m)?\s*(?:拖动?|移动|滑|拉|调)到\s*(?:[a-z]\s*=\s*)?[−+\d.\-]+\s*(?:米|cm|mm|m)?/gi,
          "",
        )
        .replace(/(\b(?:drag|move)\b.+?)\bfrom\s+[−+\d.\-]+\s+to\s+[−+\d.\-]+/i, "$1");
      return /(?:轨|rail|track).*\d|\d\s*(?:[mck]?m)?\s*的?(?:水平|倾斜|光滑|直|斜|平|滑|导){0,6}轨|米|英尺|公尺|厘米|毫米|尺|[（(\[]|(?:轨道?|导轨)\s*(?:为|是|[=:：])?\s*[A-Za-z]{2}|(?:轨|rail|track).{0,6}(?:从|由|自|至|到)|\b(?:m|cm|mm|metres?|meters?|feet|foot|from|to)\b/i.test(
        rest,
      );
    });
}

// Two branches that share an origin and reach a common transverse line
// can have correct unsigned lengths yet both land on the same side. Work in
// a frame attached to that line so translation and rotation are irrelevant.
// Without one identifiable pair and a fixed transverse line, do not infer
// the user's reference axis.
function foldedBranches({ frames, complete, changes, key }) {
  if (!complete || frames.length < 3) return;
  const pair = frames[0].objects.filter(
    (o) => ["line", "rod", "arrow", "ray", "rope"].includes(o.type) && changes.moved.includes(o.index),
  );
  if (pair.length !== 2) return;
  const delta = (a, b) => [a.x - b.x, a.y - b.y];
  const samples = [];
  for (const { value, objects } of frames) {
    const [a, b] = pair.map((p) => objects.find((o) => o.index === p.index));
    if (!a || !b) return;
    const [start, first] = a.nodes,
      [origin, second] = b.nodes;
    if (distinct(start.x, origin.x) || distinct(start.y, origin.y)) return;
    samples.push({ value, first: delta(first, start), second: delta(second, origin), d: delta(first, second) });
  }
  const size = ({ d }) => Math.hypot(...d);
  const witness = samples.reduce((a, b) => (size(a) > size(b) ? a : b));
  const span = size(witness);
  if (span < 1e-8) return;
  const [ux, uy] = witness.d.map((v) => v / span);
  const project = ([x, y]) => x * ux + y * uy;
  const height = ([x, y]) => y * ux - x * uy;
  const reference = height(witness.first);
  const eps = 1e-6 * Math.max(span, Math.abs(reference));
  let swapped = false;
  for (const { first, second } of samples) {
    if (Math.abs(height(first) - reference) > eps || Math.abs(height(second) - reference) > eps) return;
    const p = project(first),
      q = project(second);
    if (Math.min(Math.abs(p), Math.abs(q)) < eps || p * q <= 0) return;
    if (p + eps < q) swapped = true;
  }
  if (!swapped) return;
  return {
    objects: pair.map((o) => o.index),
    control: key,
    at: witness.value,
    offsets: [witness.first, witness.second].map((p) => Number(project(p).toPrecision(6))),
    samples: samples.length,
  };
}

// Compare actual rendered anchors, never readout captions (which repeat
// the scalar by construction). A fixed origin offset, scale or reversed
// axis cannot turn a changing coordinate into a constant one.
function coordinateWitness(stage, sweeps, question) {
  if (!wantsDiagram(question) || !stage.readings?.length || !stage.objects?.length) return;
  const context = [question, ...stage.objects.map(o => o.label)].join(" ");
  if (/示意|不按比例|非等比|局部坐标|相对坐标|极坐标|坐标变换|旋转坐标|参考系|随动|跟随|平移坐标|不同尺度|屏幕坐标|示图|schematic|not to scale|relative to|moving frame|polar coordinates/i.test(context)) return;
  const markers = stage.objects.flatMap((o, index) =>
    ["point", "pin", "ball", "source"].includes(o.type) ? [{...o,index}] : []);
  if (!markers.length) return;
  const tidy = s => String(s ?? "").normalize("NFKC").replace(/\s+/gu, "");
  const unit = u => ({ 米:"m", 厘米:"cm", 毫米:"mm", 像素:"px" }[u] ?? u ?? "");
  const stem = s => tidy(s).replace(/^点([A-Za-z]\d*)$|^([A-Za-z]\d*)点$/u, "$1$2");
  for (const r of stage.readings) {
    const parsed = /^(.+?)(?:的)?(横坐标|纵坐标|水平位置|竖直位置|[xyXY](?:坐标|位置)|[xyXY]-coordinate)$/.exec(tidy(r.label));
    if (!parsed) continue;
    const [, name, component] = parsed;
    const axis = /^(?:横|水平|[xX])/.test(component) ? "x" : "y";
    const pixels = unit(r.unit) === "px";
    // Across measurement planes compare only the presence of movement.
    // Require an explicit request for marks on an axis of fixed scale.
    const spatial = ["","m","cm","mm","km","px"];
    const frameUnit = unit(stage.axes?.[axis]?.unit || stage.unit);
    if (!spatial.includes(frameUnit) || !spatial.includes(unit(r.unit))) continue;
    const separate = frameUnit !== unit(r.unit);
    if (separate) {
      const direction = axis === "x" ? /横轴|水平轴|x\s*轴|x[- ]axis|horizontal axis/i :
        /纵轴|竖轴|竖直轴|垂直轴|y\s*轴|y[- ]axis|vertical axis/i;
      const explicit = question.split(/[。！；!?;\n]/).some(part =>
        direction.test(part) && /固定|同尺度|相同刻度|同一比例|等比例|统一刻度|同一刻度|fixed|same scale/i.test(part)
        && /画出|标出|标注|绘制|显示|标记|描出|draw|mark|plot|show/i.test(part));
      if (!explicit || !unit(r.unit) || !frameUnit) continue;
    }
    if (!separate && /相对|多视图|两套坐标|各自|分屏|分别以|局部放大/.test(question)) continue;
    const canonical = s => pixels ? stem(s).replace(/像素点?$/, "像点") : stem(s);
    const target = canonical(name);
    if (!target || /相对|初始|最大|最小|目标|预测|理论|参考|原始|平均|速度|加速度|分量|变化量/.test(target)) continue;
    const matches = markers.filter(o => [o.label, o.at].some(s => canonical(s) === target));
    if (matches.length !== 1) continue;
    const [point] = matches;
    if ((stage.points ?? []).some(p => canonical(p.id) === target && p.id !== point.at)) continue;
    if (/相对|参考|初始|假想|虚拟|目标|局部/.test(point.label)) continue;
    if (point.show != null || (point.readout && point.readout !== r.key)) continue;
    for (const {key, complete, frames} of sweeps) {
      if (!complete || frames.length < 3) continue;
      if (frames.some(f => f.objects.some(o => {
        const [a,b] = o.nodes;
        if (o.label === "原点" && a) return !!(a.x || a.y);
        if (!a || !b) return false;
        return /^(?:x|横)轴$/i.test(o.label) ? !!(a.y || b.y) :
          /^(?:y|纵)轴$/i.test(o.label) && !!(a.x || b.x);
      }))) continue;
      const samples = frames.map(f => ({
        at: f.value,
        drawn: f.objects.find(o => o.index === point.index)?.nodes[0]?.[axis],
        read: f.measurements[r.key],
      }));
      if (!samples.every(s => Number.isFinite(s.drawn) && Number.isFinite(s.read))) continue;
      const spread = k => {
        const a = samples.map(s => s[k]), min = Math.min(...a), max = Math.max(...a);
        return (max-min)/Math.max(1, Math.abs(min), Math.abs(max));
      };
      const drawn = spread("drawn"), read = spread("read");
      const changed = drawn < 1e-10 && read > 1e-5 ? "read" :
        !separate && read < 1e-10 && drawn > 1e-5 ? "drawn" : null;
      if (!changed) continue;
      samples.sort((a,b) => a[changed]-b[changed]);
      return { object:point.index, point:point.at, axis, control:key, reading:r.key,
        differentUnits:separate, samples:samples.length, witness:[samples[0],samples.at(-1)] };
    }
  }
}

// Report objective deficiencies even when planning timed out. Scope these
// hints to the user's explicit requested operation, not a subject or topic.
function directIssues(question, sweeps, track, controls, branches) {
  if (!wantsDiagram(question)) return {};
  const issues = {};
  if (branches) {
    const {
      objects: [a, b],
      control,
      at,
      offsets,
    } = branches;
    issues.sides = `objects[${a}] 和 objects[${b}] 同起点，沿两末端所在直线的有向投影在所有采样中同号，${control}=${at} 时分别为 ${offsets.join(" 和 ")}。对照题设的两侧关系检查端点的方向符号，保留正确的长度和垂直距离。`;
  }
  if (
    track &&
    /(?:沿|套在|贴着|顺着).{0,8}轨|along (?:the |a )?(?:track|rail)/i.test(question) &&
    !exitMotion.test(question)
  ) {
    const { track: rail, control, object, outside } = track;
    if (controls.length === 1 && sweeps[0].complete && !fixedTrack(question)) track.repairable = true;
    issues.track =
      `实测 ${control}=${outside.join("、")} 时 objects[${object}] 中心超出 objects[${rail}] 的两端范围。` +
      (track.repairable
        ? "为轨段设置能覆盖全程的独立端点，保留共用锚点和已有运动规律。"
        : "保留题设规定的端点，检查主体的运动约束。");
  }
  const axes = controls.filter((c) => /^(°|度|rad|deg|弧度)$/i.test(c.unit));
  if (axes.length === 1 && /朝向|轴向|转向|旋转过程|转动过程|orientation|show.{0,10}rotat/i.test(question)) {
    const axis = axes[0].key;
    const scans = sweeps.filter((s) => s.key === axis);
    if (scans.length && scans.every((s) => s.complete && !s.changes.turned.length)) {
      const moves = scans[0].changes.moved;
      const refs = moves.length
        ? "只有 " +
          moves
            .slice(0, 6)
            .map((i) => `objects[${i}]`)
            .join("、") +
          " 发生位移或尺寸变化，"
        : "";
      issues.turn = `调节 ${axis} 时${refs}未观察到图中朝向变化。保持读数，补上随该控件旋转的方向线，连接固定中心和按角度求得的端点。`;
    }
  }
  return issues;
}

export function inspectCoverage(verified, plan, question = "") {
  const model = stageCompiler({ ...verified.stage, controls: verified.controls, driver: verified.driver });
  const base = model.frame(model.defaults);
  const sweeps = verified.controls.map((c) => scan(model, c, base));
  const effects = Object.fromEntries(sweeps.map((s) => [s.key, s.changes]));
  const track = sweeps.map(trackLimits).find(Boolean);
  const branches =
    wantsDiagram(question) &&
    /两侧|两边|一左一右|一上一下|opposite sides/i.test(question) &&
    !/是否|同侧|同一侧|同边|same side/i.test(question) &&
    sweeps.map(foldedBranches).find(Boolean);
  const tasks =
    question && plan ? visualTasks(plan.spec.visual, question, plan.spec.controls) : (plan?.spec?.visual ?? []);
  const bound = plan && alignExperiment(plan, verified).spec;
  const unbound = bound?.controls.filter((c) => !Object.hasOwn(effects, c.key)).map((c) => c.key);
  const aliases = new Map(plan?.spec.controls.map((c, i) => [c.key, bound.controls[i].key]));
  const check = (t, i) => taskEvidence(t, i, sweeps, aliases.get(t.control), verified.stage.objects);
  // A second knob may be parked at a degenerate point (speed at time zero,
  // gain at zero input). Recheck only potential gaps, at most once per knob.
  if (verified.controls.length > 1) {
    const affected = new Set(
      tasks
        .map(check)
        .filter((r) => r.shortfall)
        .map((r) => r.control),
    );
    if (wantsDiagram(question) && anchors.turn.test(question)) {
      for (const c of verified.controls) if (/^(°|度|rad|deg|弧度)$/i.test(c.unit)) affected.add(c.key);
    }
    for (const c of verified.controls) {
      if (!affected.has(c.key)) continue;
      const when = Object.fromEntries(
        verified.controls
          .filter((k) => k !== c)
          .map((k) => {
            const mid = onGrid(k, k.min + 0.37 * (k.max - k.min));
            return [k.key, mid !== k.value ? mid : mid === k.max ? k.min : k.max];
          }),
      );
      const fixed = { ...model.defaults, ...when };
      try {
        const alternate = scan(model, c, model.frame(fixed), fixed);
        sweeps.push(alternate);
        effects[c.key].alternate = { when, ...alternate.changes };
      } catch {
        // If a coupled scan is impossible a default-only witness is too weak.
        sweeps.find((s) => s.key === c.key).complete = false;
      }
    }
  }
  const checks = tasks.map(check);
  const coordinate = coordinateWitness(verified.stage, sweeps, question);
  const evidence = {
    effects,
    ...(unbound?.length && { unbound }),
    ...(checks.length && { checks }),
    ...(track && { track }),
    ...(branches && { branches }),
    ...(coordinate && { coordinate }),
  };
  const gaps = checks.filter((c) => c.shortfall);
  const independent = directIssues(question, sweeps, track, verified.controls, branches);
  const issues = Object.values(independent);
  if (coordinate) {
    const { control, object, point, axis, reading, witness:[a,b] } = coordinate;
    const pair = k => [a[k],b[k]].map(v => Number(v.toPrecision(6))).join(" → ");
    issues.push(`实测 ${control} 取 ${pair("at")} 时，objects[${object}] 的点 ${point} 图上 ${axis} 分量为 ${pair("drawn")}，读数 ${reading} 为 ${pair("read")}，只有一项变化。核对坐标系、原点和单位，按同一状态驱动标记与读数；不同单位应在对应的轴上单独标出。`);
  }
  for (const check of gaps.slice(0, 2)) {
    const task = tasks[checks.indexOf(check)];
    if (task.need === "turn" && independent.turn) continue;
    const action = check.control ? "单独调节 " + check.control + " 时" : "";
    issues.push(
      "题设「" +
        task.quote +
        "」，" +
        action +
        captions[task.need] +
        "预计至少 " +
        task.count +
        " 个，采样最多观察到 " +
        check.candidates.length +
        " 个。",
    );
  }
  if (!issues.length) return { evidence };
  return {
    evidence,
    // A planner-only shortfall never suppresses semantic verification.
    measuredRepair: !!(independent.sides || independent.turn || track?.repairable),
    discrepancy: issues.join("") + "只补改缺失的结构，保留正确公式与读数；已有等效画法时保留。",
  };
}
