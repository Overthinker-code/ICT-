import { stageCompiler } from "../labs/stage-model.mjs";
import { stripCanvasCues } from "../shared/canvas-lesson.mjs";

const rim = /黑点|标记|记号|笔尖|标志点|轮缘点|圆周点/;
const carrier = /滚子|滚筒|转筒|卷筒|轮子|车轮|齿轮|滑轮|转轮|滚轮|圆轮|转盘|圆盘|轮毂|转子|圆柱/;
const turning = /[顺逆]时针/;

// Relative radii remove translation. In the stage's world coordinates y
// points up, so the signed cross product is positive for counterclockwise
// motion, independently of the angle convention in the explanation.
function rimTrace(frames, id) {
  const radii = [];
  for (const { shot, disk } of frames) {
    const p = shot.points[id],
      c = disk.nodes[0];
    const x = (p.x - c.x) / disk.r,
      y = (p.y - c.y) / disk.r;
    if (Math.abs(Math.hypot(x, y) - 1) > 1e-7) return;
    radii.push([x, y]);
  }
  return radii.slice(1).map(([x, y], i) => {
    const [u, v] = radii[i];
    return Math.atan2(u * y - v * x, u * x + v * y);
  });
}

function rotation(v) {
  if (
    v?.type !== "dynamicScene" ||
    !v.verification?.checked ||
    v.verification.ok === false ||
    v.evidence?.unresolved ||
    (v.evidence?.unchecked && !v.evidence?.contactMotion) ||
    v.controls?.length !== 1 ||
    !Array.isArray(v.stage?.objects) ||
    !Array.isArray(v.stage?.points)
  )
    return;
  const axis = v.controls[0];
  if (
    axis.discrete ||
    !(axis.key === v.driver) ||
    !(
      /^(?:s|ms|秒|毫秒|分钟|min|h|小时)$/.test(axis.unit) ||
      /时间|时刻|转过角|滚过角|转角|旋转角/.test(axis.label)
    )
  )
    return;
  const disks = v.stage.objects.filter((o) => ["circle", "wheel", "gear"].includes(o.type));
  if (disks.length !== 1 || disks[0].show != null) return;
  const disk = disks[0],
    index = v.stage.objects.indexOf(disk);
  const model = stageCompiler({ ...v.stage, controls: v.controls, driver: v.driver });
  // Include offset probes so a rotating marker is not sampled only at the
  // same phase each revolution. Reject large phase jumps or a reversal.
  const probes = Array.from({ length: 33 }, (_, i) => i / 32);
  probes.push(0.003151, 0.273147, 0.827319);
  const frames = probes
    .sort((a, b) => a - b)
    .map((t) => {
      const value = t === 1 ? axis.max : axis.min + t * (axis.max - axis.min);
      const shot = model.frame({ [axis.key]: value });
      return { shot, disk: shot.objects.find((o) => o.index === index) };
    });
  if (frames.some((f) => !f.disk || !(f.disk.r > 0) || Math.abs(f.disk.r / frames[0].disk.r - 1) > 1e-7))
    return;
  const traces = [];
  // Only wheel and gear actually render their angle. A bare circle without
  // a rim marker is rotationally symmetric, even if "angle" was supplied.
  if (disk.type !== "circle" && disk.angle != null)
    traces.push(frames.slice(1).map((f, i) => f.disk.angle - frames[i].disk.angle));
  const marks = new Set();
  for (const o of v.stage.objects) {
    if (o.show != null || !["point", "pin", "ball"].includes(o.type) || o.at === disk.at) continue;
    const p = v.stage.points.find((q) => q.id === o.at);
    const spoke = v.stage.objects.some(
      (link) =>
        ["line", "rod"].includes(link.type) &&
        link.show == null &&
        ((link.from === disk.at && link.to === o.at) || (link.to === disk.at && link.from === o.at)),
    );
    if (p?.center !== disk.at && !spoke && !rim.test(o.label)) continue;
    const trace = rimTrace(frames, o.at);
    if (!trace || trace.every((a) => Math.abs(a) < 1e-9)) continue;
    marks.add(o.at);
    traces.push(trace);
  }
  if (!traces.length) return;
  const first = traces[0],
    sign = Math.sign(first[0]);
  for (const trace of traces) {
    if (
      trace.some(
        (a, i) =>
          !Number.isFinite(a) ||
          sign * a < 1e-9 ||
          Math.abs(a) > Math.PI / 2 ||
          Math.abs(a - first[i]) > 1e-6,
      )
    )
      return;
  }
  const noun = disk.label?.match(carrier)?.[0];
  return {
    field: (noun || (disk.type === "gear" ? "齿轮" : "轮体")) + "转向",
    expected: sign > 0 ? "逆时针" : "顺时针",
    marked: marks.size > 0,
  };
}

// A named object's affirmative action or a short direction verdict only.
// A sign convention, a question and a hypothetical are not observations.
function assertion(raw, marked) {
  const s = raw
    .normalize("NFKC")
    .replace(/[\s*_]/g, "")
    .replace(/^(?:[-+#]+|\d{1,2}[.)、])/, "")
    .replace(/\$|\\[()]/g, "")
    .replace(/\^?\{?\\circ\}?/g, "°");
  if (
    !turning.test(s) ||
    /[?“”「」"'|\x60]|是否|哪|吗|呢|难道|为何|为什么|怎么|能否|可能|也许|还是|或者|或[顺逆]/.test(s) ||
    /假[设如]|若|如果|倘|约定|定义|规定|为正|为负|正方向|负方向|取[顺逆]|设[顺逆]|令[顺逆]|正向|负向/.test(
      s,
    ) ||
    /比较|相比|相较|相反|相对[于另]|分量|矢量|向量|力矩|扭矩|错误|不|并非|反例|误以为|猜测|改为|看向|背面|另一侧/.test(
      s,
    )
  )
    return;
  const directions = s.match(/[顺逆]时针/g);
  if (directions.length !== 1) return;
  const parts = s.split(",");
  for (const [i, part] of parts.entries()) {
    if (!turning.test(part)) continue;
    let clause = part
      .replace(/^.*(?:意味着|表明|可知|可见|说明)/, "")
      .replace(/^(?:故|所以|因此|于是|从而|即|结论:|答案:|此时|实际|可得)/, "");
    if (/^(?:旋转方向|转动方向|转向|旋向|滚动方向)(?:是|为|:)[顺逆]时针(?:方向)?$/.test(clause))
      return directions[0];
    if (
      marked &&
      i > 0 &&
      rim.test(parts[i - 1]) &&
      /已转过[^,]*圈/.test(parts[i - 1]) &&
      /^仍在[顺逆]时针绕行$/.test(clause)
    )
      return directions[0];
    const object = clause.match(carrier) ?? (marked ? clause.match(rim) : null);
    if (!object || object.index !== 0) continue;
    clause = clause.slice(object[0].length);
    if (
      /^(?:的)?(?:旋转方向|转动方向|转向|旋向|滚动方向)(?:是|为|:)[顺逆]时针(?:方向)?$/.test(clause) ||
      /^(?:相对轮心|绕轮心|从正上方|从正下方)?(?:应当|应该|应|必须|一定|必然|是|为|会|将|正|正在|保持|仍在|只能|要|作|做)?(?:沿着|沿|按|向|朝)?[顺逆]时针(?:方向)?(?:转动|旋转|滚动|绕行|转|转过)(?:了)?(?:[0-9.]+°)?(?:的)?$/.test(
        clause,
      )
    )
      return directions[0];
  }
}

export function directionClaims(text, verified) {
  if (typeof text !== "string" || !turning.test(text) || text.length > 16000) return [];
  try {
    const evidence = rotation(verified);
    if (!evidence) return [];
    const result = [];
    let fence;
    for (const [line, raw] of text.split("\n").entries()) {
      const block = raw.match(/^\s*(```|~~~)/)?.[1];
      if (block) {
        if (!fence || fence === block) fence = fence ? undefined : block;
        continue;
      }
      if (fence || /^\s*>/.test(raw)) continue;
      for (const sentence of stripCanvasCues(raw).split(/[。；;！!]|(?<=[?？])/)) {
        if (sentence.length > 500) continue;
        const direction = assertion(sentence, evidence.marked);
        if (!direction) continue;
        result.push({
          line,
          field: evidence.field,
          source: "转动方向",
          set: {},
          expected: evidence.expected,
          claim: sentence.trim(),
          conflict: direction !== evidence.expected,
        });
      }
    }
    return result;
  } catch {
    return [];
  }
}
