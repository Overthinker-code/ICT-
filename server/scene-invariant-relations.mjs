// Trust only explicit, unambiguous premises. A target such as "何时 AB=CD"
// or "初始 AB=5 cm" is not a constraint on all states of the animation.
import { measurementUnit, unitScale } from "./scene-bindings.mjs";

const units = new Map([
  ["秒", "s"],
  ["毫秒", "ms"],
  ["千米", "km"],
  ["克", "g"],
  ["千克", "kg"],
  ["牛顿", "N"],
  ["安培", "A"],
  ["伏特", "V"],
  ["米", "m"],
  ["厘米", "cm"],
  ["毫米", "mm"],
  ["米/秒", "m/s"],
  ["厘米/秒", "cm/s"],
  ["米/秒2", "m/s2"],
  ["毫米/秒", "mm/s"],
  ["厘米/秒2", "cm/s2"],
  ["毫米/秒2", "mm/s2"],
  ["度", "°"],
  ["度/秒", "°/s"],
  ["度/秒2", "°/s2"],
  ["弧度", "rad"],
  ["焦耳", "J"],
  ["瓦特", "W"],
  ["圈/秒", "r/s"],
  ["转/分", "rpm"],
]);
const factors = {
  s: { min: 60, h: 3600, 分钟: 60, 小时: 3600 },
  "m/s": { "km/h": 1 / 3.6 },
  rad: { "°": Math.PI / 180, 圈: 2 * Math.PI, 转: 2 * Math.PI },
  "rad/s": { "°/s": Math.PI / 180, "r/min": Math.PI / 30, rpm: Math.PI / 30, "r/s": 2 * Math.PI },
  "rad/s2": { "°/s2": Math.PI / 180 },
};
function unit(input) {
  const name = measurementUnit(input);
  return units.get(name) ?? name;
}
export function inSI(input, target) {
  const u = unit(input);
  return Object.hasOwn(factors, target) && Object.hasOwn(factors[target], u)
    ? factors[target][u]
    : unitScale(u, target);
}
const round = (n) => Number(n.toPrecision(6));
const distance = (a, b) => Math.hypot(b.x - a.x, b.y - a.y);

function declarations(q) {
  if (/投影|立体|透视|俯视|三维|截面|缩放|比例尺|示意|不按比例|变形/.test(q)) return [];
  const constraints = [];
  for (const sentence of q.normalize("NFKC").split(/(?<=[。?!;\n])/)) {
    if (sentence.endsWith("?")) continue;
    if (
      /初始|起初|初态|最终|末态|如果|假如|若|仅当|当|有时|调至|是否|求证|判断|何时|能否|不成立|不满足/.test(
        sentence,
      )
    )
      continue;
    for (const clause of sentence.split(/[,、。!;\n]/)) {
      const text = clause
        .replace(/\s/g, "")
        .replace(/^(?:已知|始终|保持|设|且|其中|让|给定|满足|线段|连杆|杆|点)+/, "");
      let match;
      if ((match = text.match(/^([A-Z]{2})(?:始终)?(=|⊥|∥|\|\||垂直于|平行于)([A-Z]{2})$/))) {
        const [quote, a, op, b] = match;
        const kind = op === "=" ? "equal" : ["⊥", "垂直于"].includes(op) ? "normal" : "parallel";
        constraints.push({ quote, ids: a + b, kind });
      } else if ((match = text.match(/^([A-Z])(?:是|为)(?:线段)?([A-Z]{2})的?中点$/))) {
        constraints.push({ quote: text, ids: match[2] + match[1], kind: "midpoint" });
      } else if (
        (match = text.match(
          /^([A-Z]{2})(?:=|长度为|长为?|的长度为)(\d+(?:\.\d+)?)(mm|cm|m|km|毫米|厘米|米|千米)$/,
        ))
      ) {
        const value = Number(match[2]);
        if (value > 0 && Number.isFinite(value))
          constraints.push({ quote: text, ids: match[1], kind: "length", value, unit: unit(match[3]) });
      }
      if (constraints.length >= 12) return constraints;
    }
  }
  return constraints;
}

// Parse only source assertions about named anchors. Reconstruct incidence
// from the points actually visible at each setting, independently of how a
// builder produced them (or whether its own validation targets agree).
function incidences(q) {
  if (/立体|三维|透视|截面|曲线|圆弧|轨迹方程/.test(q)) return [];
  const out = [];
  const linePair = /(直线|线段|射线)?([A-Z]{2})(?:与|和|、|及|,)(直线|线段|射线)?([A-Z]{2})/;
  for (const sentence of q
    .normalize("NFKC")
    .replace(/\s/g, "")
    .split(/(?<=[。?!;\n])/)) {
    if (
      sentence.endsWith("?") ||
      /初始|起初|初态|最终|末态|如果|假如|若|当|有时|调至|是否|求证|判断|何时|能否|例外|不成立|不满足|延长|共线时/.test(
        sentence,
      )
    )
      continue;
    const text = sentence.replace(/[。!;]$/, "").replace(/,(?=(?:两线的?)?交点)/g, "");
    for (const pair of text.matchAll(new RegExp(linePair.source, "g"))) {
      const [quote, t, ab, u, cd] = pair;
      const before = text.slice(0, pair.index),
        after = text.slice(before.length + quote.length);
      if (!/^(?:.*?,)?(?:连接|连结|作|画|已知|设|令|取|让|使|交点|点?[A-Z](?:是|为))?$/.test(before))
        continue;
      const prefix = before.match(/(?:^|,)(?:点)?([A-Z])(?:是|为)$/);
      const suffix = after.match(
        /^(?:(?:相?交|会合)于|(?:的|两线的?)?交点(?:记作|记为|是|为|为点|叫做|称为|记做)?)(?:一点|点)?([A-Z])点?(?:,|$)/,
      );
      const mark = suffix?.[1] ?? (prefix && /^的?交点(?:,|$)/.test(after) ? prefix[1] : undefined);
      const first = t ?? (/连[接结]$/.test(before) ? "线段" : "直线");
      const lines = [
        { ids: ab, type: first },
        { ids: cd, type: u ?? first },
      ];
      if (mark) out.push({ lines, mark, quote: quote + " 的交点 " + mark });
      else {
        const common = after.match(
          /^(?:与|和|、|及|,)(直线|线段)?([A-Z]{2})(?:三线|三条直线)?(?:共点|共交于一点|交于一点)(?:,|$)/,
        );
        if (common)
          out.push({
            lines: [...lines, { ids: common[2], type: common[1] ?? first }],
            quote: quote + " 与 " + common[2] + " 共点",
          });
      }
    }
    for (const clause of text.split(",")) {
      const statement = clause.replace(/^(?:已知|设|令|取|让|使|且|动点|点)+/, "");
      const on = statement.match(
        /^([A-Z])(?:始终)?(?:在|位于|是|为|沿)(直线|线段|射线|边)?([A-Z]{2})(?:上(?:自由|往复)?(?:的一点|一点|滑动|移动|运动)?|移动|滑动|运动)$/,
      );
      if (on) out.push({ lines: [{ ids: on[3], type: on[2] ?? "线段" }], mark: on[1], quote: statement });
      const collinear = statement.match(/^([A-Z])、?([A-Z])、?([A-Z])(?:三点)?(?:始终)?共线$/);
      if (collinear)
        out.push({
          lines: [{ ids: collinear[1] + collinear[2], type: "直线" }],
          mark: collinear[3],
          quote: statement,
        });
    }
    if (out.length >= 12) break;
  }
  return out.slice(0, 12);
}

const delta = (a, b) => ({ x: a.x - b.x, y: a.y - b.y });
const cross = (a, b) => a.x * b.y - a.y * b.x;
function checkIncidence({ lines, mark, quote }, rows, record) {
  const names = [...lines.map((l) => l.ids).join(""), ...(mark ? [mark] : [])];
  for (const row of rows) {
    if (!names.every((k) => row.visible.has(k))) continue;
    const precision =
      128 * Number.EPSILON * Math.max(...names.map((k) => Math.hypot(row.points[k].x, row.points[k].y)));
    const spans = lines.map(({ ids, type }) => {
      const a = row.points[ids[0]],
        b = row.points[ids[1]],
        len = distance(a, b);
      return { a, ids, type, len, u: { x: (b.x - a.x) / len, y: (b.y - a.y) / len } };
    });
    if (spans.some((s) => s.len * 1e-6 <= precision)) continue;
    let p = mark ? row.points[mark] : undefined;
    let solution = "";
    if (spans.length >= 2) {
      const [f, g] = spans,
        det = cross(f.u, g.u);
      if (Math.abs(det) < 1e-6) continue; // no stable, unique intersection
      const t = cross(delta(g.a, f.a), g.u) / det;
      const point = { x: f.a.x + t * f.u.x, y: f.a.y + t * f.u.y };
      if (!Number.isFinite(point.x + point.y)) continue;
      p ??= point;
      solution = "按两线方向叉积求交，交点应为 (" + round(point.x) + "," + round(point.y) + ")。";
      if (mark)
        solution +=
          "请用 cross:" + JSON.stringify([...f.ids, ...g.ids]) + " 约束 " + mark + "，并更新从属读数。";
    }
    const violation = spans.find(({ a, type, len, u }) => {
      const d = delta(p, a),
        t = d.x * u.x + d.y * u.y;
      const eps = len * 1e-5 + precision;
      return (
        Math.abs(cross(u, d)) > eps ||
        (type !== "直线" && t < -eps) ||
        ((type === "线段" || type === "边") && t > len + eps)
      );
    });
    record(
      spans.length === 1 ? "incidence" : "intersection",
      row.set,
      violation
        ? "题设「" +
            quote +
            "」，" +
            (mark ?? "前两线交点") +
            " 实测 (" +
            round(p.x) +
            "," +
            round(p.y) +
            ") 不在" +
            violation.type +
            violation.ids +
            "上。" +
            solution
        : undefined,
    );
  }
}

// A fixed point is a local-coordinate constraint, not just a constant
// reading. Bind a named anchor only when one visible member determines
// the direction. A top-down planar drawing preserves this relation.
function fixedMarkers(q, stage) {
  if (/投影|透视|三维|比例尺|变形|伸缩|延长线|杆外|弯曲|不按比例/.test(q)) return [];
  const bindings = [];
  for (const clause of q
    .normalize("NFKC")
    .replace(/\s/g, "")
    .split(/[,。;?!]/)) {
    if (!/杆|棒|梁|尺|线段/.test(clause) || /如果|假如|不固定|何时|初始|滑动|可移动|能否|是否/.test(clause))
      continue;
    const match = clause.match(
      /(?:从|自|距|离)(?:点|端点)?([A-Z])(?:端|点)?(?:量出|量取|起)?(\d+(?:\.\d+)?)(mm|cm|m|km|毫米|厘米|米|千米)(?:处)?(?:固定|安装|标记|标出|取|设)[\u4e00-\u9fff]{0,7}([A-Z])$/,
    );
    if (!match) continue;
    const [, a, num, u, p] = match;
    const rods = stage.objects.filter(
      (o) => o.type === "rod" && [o.from, o.to].includes(a) && ![o.from, o.to].includes(p),
    );
    if (rods.length !== 1 || p === a) continue;
    const b = rods[0].from === a ? rods[0].to : rods[0].from;
    if (!/^[A-Z]$/.test(b)) continue;
    bindings.push({ ids: a + b + p, quote: match[0], kind: "marker", value: Number(num), unit: unit(u) });
  }
  return bindings;
}

// Reconstruct lengths and relative angles from independent, visible anchors.
// Require named points; a formula variable named "AB" alone proves nothing.
function checkGeometry(relation, stage, rows, record) {
  const { ids, kind, quote } = relation;
  const scale = ["length", "marker"].includes(kind) ? unitScale(relation.unit, unit(stage.unit)) : 1;
  if (!scale || ids[0] === ids[1] || (ids[2] && ids[2] === ids[3])) return;
  const anchors = [...ids];
  for (const row of rows) {
    if (!anchors.every((k) => row.visible.has(k))) continue;
    const [a, b, c, d] = anchors.map((k) => row.points[k]);
    const ab = distance(a, b),
      cd = d ? distance(c, d) : 0;
    const precision =
      128 * Number.EPSILON * Math.max(...anchors.map((k) => Math.hypot(row.points[k].x, row.points[k].y)));
    let error, detail;
    if (kind === "equal" || kind === "length") {
      const expected = kind === "equal" ? cd : relation.value * scale;
      const span = Math.max(ab, expected);
      if (span * 1e-5 <= precision) continue;
      error = Math.abs(ab - expected) / span;
      detail = ids.slice(0, 2) + " 的实测长度为 " + round(ab) + "，应为 " + round(expected) + "（画布单位）";
    } else if (kind === "marker") {
      if (ab * 1e-5 <= precision) continue;
      const ratio = (relation.value * scale) / ab;
      if (!Number.isFinite(ratio)) continue;
      const point = { x: a.x + (b.x - a.x) * ratio, y: a.y + (b.y - a.y) * ratio };
      error = distance(point, c) / ab;
      detail =
        ids[2] +
        " 应在 " +
        ids[0] +
        "→" +
        ids[1] +
        " 的 " +
        round(ratio) +
        " 处，坐标为 (" +
        round(point.x) +
        "," +
        round(point.y) +
        ")，实际为 (" +
        round(c.x) +
        "," +
        round(c.y) +
        ")。横、纵坐标须使用同一分点比";
    } else if (kind === "midpoint") {
      if (ab * 1e-5 <= precision) continue;
      const mid = { x: a.x + (b.x - a.x) / 2, y: a.y + (b.y - a.y) / 2 };
      error = distance(mid, c) / ab;
      detail = `两端坐标均值为 (${round(mid.x)},${round(mid.y)})，实测 ${ids[2]} 在 (${round(c.x)},${round(c.y)})`;
    } else {
      if (Math.min(ab, cd) * 1e-5 <= precision) continue;
      const u = (b.x - a.x) / ab,
        v = (b.y - a.y) / ab,
        x = (d.x - c.x) / cd,
        y = (d.y - c.y) / cd;
      error = Math.abs(kind === "normal" ? u * x + v * y : u * y - v * x);
      detail =
        "实测两线的较小夹角为 " +
        round((Math.atan2(Math.abs(u * y - v * x), Math.abs(u * x + v * y)) * 180) / Math.PI) +
        "°";
    }
    record(
      kind,
      row.set,
      error <= 1e-4
        ? undefined
        : "题设「" + quote + "」，" + detail + "。请从约束解出相关锚点，保留其他结构。",
    );
  }
}

// The independent relation is selected by physical quantities and units,
// never by a formula or a particular problem. Reject ambiguous ownership,
// approximate diagrams and incomplete observations rather than guessing.
const identities = [
  {
    kind: "period",
    fields: [
      ["周期", "s"],
      ["频率", "Hz"],
    ],
    law: "周期 = 1 / 频率",
    solve: (f) => 1 / f,
    skip: /拍频|基频|谐振频率|采样频率|相对论/,
  },
  {
    kind: "translationEnergy",
    fields: [
      ["平动动能|动能", "J"],
      ["质量", "kg"],
      ["速率|速度大小|速度", "m/s"],
    ],
    law: "平动动能 = 质量 × 速率² / 2",
    solve: (m, v) => (m * v * v) / 2,
    skip: /相对论|光速|转动|旋转|滚动|质心|多体|圆盘|刚体|转子|分量|系统|总动能/,
  },
  {
    kind: "electricPower",
    fields: [
      ["电功率|功率", "W"],
      ["电压", "V"],
      ["电流", "A"],
    ],
    law: "直流电功率 = 电压 × 电流",
    solve: (u, i) => u * i,
    require: /直流/,
    skip: /交流|内阻|电动势|相位|反向|有功|回馈|功率因数|效率/,
  },
  {
    kind: "springEnergy",
    fields: [
      ["弹性势能", "J"],
      ["劲度系数", "N/m"],
      ["形变量|压缩量|伸长量", "m"],
    ],
    law: "弹性势能 = 劲度系数 × 形变量² / 2",
    solve: (k, x) => (k * x * x) / 2,
    require: /理想弹簧|轻弹簧|胡克定律|线性弹簧/,
    skip: /非线性|预压|初始形变|零势能|串联|并联/,
  },
];

function identityFields(fields, question) {
  const checks = [];
  for (const identity of identities) {
    if (identity.skip.test(question) || (identity.require && !identity.require.test(question))) continue;
    const signals = identity.fields.map(([names, target]) => {
      const label = new RegExp("^(?:当前)?(?:" + names + ")$");
      const match = fields.filter((f) => label.test(f.label));
      if (match.length !== 1) return;
      const scale = inSI(match[0].unit, target);
      if (scale) return { key: match[0].key, scale };
    });
    if (signals.every(Boolean)) checks.push({ ...identity, signals });
  }
  return checks;
}

// Reassemble extensive quantities from individual bodies, even if the
// author supplies a constant "total". Bind only a closed, named system
// with a common axis and unambiguous current (not initial) velocities.
function systemConservation(verified, q, energy) {
  if (
    !/一维|同一直线|直线运动|正方向|向[左右上下]为正/.test(q) ||
    /相对论|参考系|质心系|变质量|增减质量|速率|速度大小|角动量|圆周|旋转|转动|滚动|二维|三维|相对速度|仅在|阶段|碰前|碰后/.test(
      q,
    )
  )
    return;
  // Kinetic energy need not be conserved during the compression phase
  // of a perfectly elastic encounter, even when the asymptotes agree.
  if (energy && /弹簧|形变|压缩|弹性势能|碰撞过程|接触过程|势能/.test(q)) return;
  const owner = /^(?:物体|质点|小车|小球|滑块|球|车)?([甲乙丙丁]|[A-Z]|[1-4])的?(质量|有向速度|速度)$/;
  const map = new Map();
  for (const f of [...verified.controls, ...verified.stage.readings]) {
    const name = measurementUnit(f.label ?? f.key)
      .replace(/^当前/, "")
      .replaceAll("_", "");
    const named = owner.exec(name);
    const symbol = /^([mv])([甲乙丙丁]|[A-Z]|[1-4])$/.exec(name);
    if (!named && !symbol) continue;
    const id = named?.[1] ?? symbol[2];
    const term = (named ? named[2] === "质量" : symbol[1] === "m") ? "m" : "v";
    if (term === "v" && !verified.stage.readings.includes(f)) return;
    const scale = inSI(f.unit, term === "m" ? "kg" : "m/s");
    const row = map.get(id) ?? {};
    if (!scale || row[term]) return;
    row[term] = (vars) => vars[f.key] * scale;
    map.set(id, row);
  }
  if (map.size < 2 || map.size > 4) return;
  const ids = [...map.keys()],
    rows = [...map.values()];
  if (!rows.every((b) => b.m && b.v)) return;
  const count = /([两二三四234])(?:个|辆|只|颗|台)?(?:物体|质点|小车|小球|滑块|球|车|体)/.exec(q);
  if (count) {
    const n = Number(count[1]) || "零一二三四".indexOf(count[1].replace("两", "二"));
    if (n !== rows.length) return;
  } else if (
    !ids.every((id) => /^[甲乙丙丁A-Z]$/.test(id) && q.includes(id)) ||
    !/系统|整体|总动量|总动能/.test(q) ||
    [...q].some((id) => /[甲乙丙丁]/.test(id) && !ids.includes(id))
  )
    return;
  const terms = (vars) =>
    rows.map((b) => {
      const m = b.m(vars),
        v = b.v(vars);
      return m > 0 ? (energy ? 0.5 * m * v * v : m * v) : NaN;
    });
  return {
    label: ids.join("、") + (energy ? " 的 Σmv²/2（J）" : " 的有向 Σmv（kg·m/s）"),
    read: (vars) => terms(vars).reduce((a, b) => a + b, 0),
    scale: (vars) => terms(vars).reduce((a, b) => a + Math.abs(b), 0),
  };
}

// When time is the replay variable, the user can explicitly require an
// extensive quantity to stay constant. Compare the observed total and, when
// both terms are present, its independently reconstructed sum. A run that
// changes a design parameter rather than advancing time is not comparable.
function conservedQuantities(verified, question) {
  const driver = verified.controls.find((c) => c.key === verified.driver);
  if (
    !inSI(driver?.unit, "s") ||
    /周期|延迟|时间常数|间隔|时长/.test(driver.label) ||
    /是否|能否|何时|判断|对比|比较|不守恒|非守恒|不满足|不再|违反|仅在|只在|近似守恒/.test(question)
  )
    return [];
  const fields = verified.stage.readings;
  const one = (names) => {
    const found = fields.filter((r) => names.includes(r.label));
    if (found.length === 1) return found[0];
  };
  const checks = [];
  for (const name of ["机械能", "动量", "角动量", "电荷量", "质量", "能量", "动能"]) {
    if (!new RegExp("(?<![角动势])" + name + "守恒").test(question)) continue;
    if (name === "动量" || name === "动能") {
      const sum = systemConservation(verified, question, name === "动能");
      if (sum) checks.push(sum);
    }
    const total = one(["总" + name, "系统" + name, "系统总" + name, ...(name === "机械能" ? [name] : [])]);
    if (total) checks.push({ label: total.label, read: (vars) => vars[total.key] });
    if (name === "机械能" && !/旋转|转动|多体|电场|碰撞|相对论/.test(question)) {
      const k = one(["动能"]),
        p = one(["重力势能", "势能", "弹性势能"]);
      const a = inSI(k?.unit, "J"),
        b = inSI(p?.unit, "J");
      if (
        k &&
        p &&
        a &&
        b &&
        !(p.label === "弹性势能" && /竖直|斜面|重力势能|上下运动/.test(question)) &&
        !(p.label === "重力势能" && /弹簧|弹性/.test(question))
      )
        checks.push({
          label: "动能与势能之和（J）",
          read: (vars) => vars[k.key] * a + vars[p.key] * b,
          scale: (vars) => Math.abs(vars[k.key] * a) + Math.abs(vars[p.key] * b),
        });
    }
  }
  return checks;
}
function checkConserved({ label, read, scale }, rows, record) {
  const values = rows.map((row) => read(row.vars));
  if (!values.every(Number.isFinite)) return;
  const reference = values[0],
    range = Math.max(...values.map(Math.abs));
  const roundoff = scale ? 128 * Number.EPSILON * Math.max(...rows.map((row) => scale(row.vars))) : 0;
  for (let i = 1; i < values.length; i++)
    record(
      "conserved",
      rows[i].set,
      Math.abs(values[i] - reference) <= 0.002 * range + 1e-12 + roundoff
        ? undefined
        : `题设要求守恒，${label} 从 ${round(reference)} 变为 ${round(values[i])}。请核对各项符号、单位和守恒系统边界。`,
    );
}

// A probability or share is bounded by the full population. Do not use
// percent alone to infer this: efficiencies, deltas and yields can exceed it.
function fractions(readings) {
  return readings.filter(
    (r) =>
      /概率$|占比$/.test(r.label) &&
      (!r.unit || r.unit === "%") &&
      !/对数|密度|比值|增长|增量|变化|下降|净|差|预测误差/.test(r.label),
  );
}

export function sourceRelations(verified, question) {
  const incidence = incidences(question);
  const geometry = [...declarations(question), ...fixedMarkers(question, verified.stage)];
  const physics = identityFields([...verified.controls, ...verified.stage.readings], question);
  const conserved = conservedQuantities(verified, question);
  const bounded = fractions(verified.stage.readings);
  if (!incidence.length && !geometry.length && !physics.length && !conserved.length && !bounded.length)
    return;
  return (rows, record) => {
    for (const { key, unit } of bounded)
      for (const row of rows) {
        const upper = unit === "%" ? 100 : 1;
        const x = row.vars[key];
        if (!Number.isFinite(x)) continue;
        record(
          "fraction",
          row.set,
          x >= -1e-8 && x <= upper * (1 + 1e-8)
            ? undefined
            : `${key} 表示概率或占比，应在 0 至 ${upper} 之间，读数为 ${round(x)}。请核对分母、单位与归一化方式。`,
        );
      }
    for (const constraint of incidence) checkIncidence(constraint, rows, record);
    for (const r of geometry) checkGeometry(r, verified.stage, rows, record);
    for (const constraint of conserved) checkConserved(constraint, rows, record);
    for (const { kind, signals, law, solve } of physics)
      for (const row of rows) {
        const [out, ...args] = signals.map(({ key, scale }) => row.vars[key] * scale);
        if (
          ![out, ...args].every(Number.isFinite) ||
          args[0] < 0 ||
          (kind === "electricPower" && (out < 0 || args[1] < 0))
        )
          continue;
        const expected = solve(...args);
        if (!Number.isFinite(expected)) continue;
        const diff = Math.abs(out - expected);
        record(
          kind,
          row.set,
          diff <= 0.002 * Math.max(Math.abs(out), Math.abs(expected))
            ? undefined
            : `按国际单位制复算「${law}」应为 ${round(expected)}，图中 ${signals[0].key} 为 ${round(out)}。请核对单位倍率及量的定义。`,
        );
      }
  };
}
