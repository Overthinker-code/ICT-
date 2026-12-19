// Recover a literal axis binding, not an answer. Only use a complete,
// unambiguous declaration; a lone pair can equally well denote an interval.
const decimal = String.raw`[-+]?(?:\d+(?:\.\d+)?|\.\d+)`;
const pair = new RegExp("\\(\\s*(" + decimal + ")\\s*[,，]\\s*(" + decimal + ")\\s*\\)", "g");
const normalize = (s) => String(s).normalize("NFKC").replaceAll("−", "-");
export function orderedCoordinates(question) {
  const runs = [];
  const q = normalize(question);
  let last = -1;
  for (const m of q.matchAll(pair)) {
    if (last < 0 || !/^[\s,，、;；和与及→到]*$/.test(q.slice(last, m.index))) runs.push([]);
    last = m.index + m[0].length;
    runs.at(-1).push([Number(m[1]), Number(m[2])]);
  }
  const complete = runs.filter((r) => r.length >= 3);
  if (complete.length !== 1) return null;
  const [coords] = complete;
  if (!coords.every(([x], i) => !i || coords[i - 1][0] < x)) return null;
  return coords;
}
export function alignWindow(data, question) {
  if (!data || !question || !Array.isArray(data.vertices)) return data;
  const q = normalize(question),
    coordinates = orderedCoordinates(q);
  // Pairs in time/velocity order and explicit Cartesian vertices represent
  // measured inputs. Do not override inferred breakpoints of a supplied function.
  const namedPoints = /折线|依次连|直线段|分段线性|顶点|polyline|line segments/i.test(q);
  const velocityAxis = /速度|velocity|[vV]\s*[-–]\s*t/.test(q) && /位移|路程|distance|displacement/i.test(q);
  const next = { ...data };
  if (namedPoints && coordinates && !/额外|另加|还经过|补上|断开|空心/.test(q)) next.vertices = coordinates;
  if (velocityAxis) next.signal = "velocity";
  return next;
}
function explicitAxis(q, axis, length) {
  const region =
    axis === "side"
      ? /(?:右视(?:图)?|侧视(?:图)?|侧面看|从右(?:边|侧)?看)([^。；;\n]{1,62})/g
      : /(?:正视(?:图)?|从正面看|正面看)([^。；;\n]{1,62})/g;
  const order =
    axis === "side"
      ? /(前|后)(?:面|排|方)?\s*(?:、|,|到|至|往|向|再|→)\s*(前|后)(?:面|排|方)?/
      : /(左|右)(?:端|边)?\s*(?:、|,|到|至|往|向|再|→)\s*(左|右)/;
  const samples = [];
  for (const [, part] of q.matchAll(region)) {
    const label = part.split(/正视|右视|侧视|从右边看|从正面看|正面看|侧面看|俯视/)[0];
    const dir = order.exec(label);
    if (!dir || dir[1] === dir[2]) continue;
    const tail = label.slice(dir.index + dir[0].length);
    if (/低于|大于|至少|不超过|不低于|能否|不是|假设/.test(tail)) continue;
    const list = tail.match(/(?:^|[^\d.\-])(\d+(?:\s*[,、]\s*\d+)+)(?![\d.])/);
    if (!list) continue;
    const row = list[1].split(/[,、]/).map(Number);
    if (row.length !== length) continue;
    samples.push(dir[1] === "后" || dir[1] === "右" ? row.reverse() : row);
  }
  return samples.length === 1 ? samples[0] : null;
}

function indexValue(s) {
  if (/^\d+$/.test(s)) return Number(s);
  const digit = (v) => "一二三四五六七八九".indexOf(v.replace("两", "二")) + 1;
  const [a, b] = s.split("十");
  return b === undefined ? digit(a) : 10 * (a ? digit(a) : 1) + (b ? digit(b) : 0);
}
function position(label, size, axis) {
  const row = axis === "row";
  const clean = label.replace(row ? /[排行]$/ : /[格列]$/, "").replace(/的$/, "");
  if (/^(?:正中|正中间|中间|中央|中)$/.test(clean)) return size % 2 ? (size - 1) / 2 : null;
  if ((row ? /^(?:最?前|首)$/ : /^(?:最?左|左端)$/).test(clean)) return 0;
  if ((row ? /^(?:最?后|末)$/ : /^(?:最?右|右端)$/).test(clean)) return size - 1;
  const ordinal = clean.match(/^(?:从|由)?([前后左右])?(?:起|数|往后数|往前数)?第?([1-6一二三四五六])$/);
  if (!ordinal || (row ? !["前", "后"].includes(ordinal[1]) : ["前", "后"].includes(ordinal[1]))) return null;
  const n = indexValue(ordinal[2]);
  if (n > size) throw Error("俯视图中指定的格子超出了投影的排数或列数。");
  return /[后右]/.test(ordinal[1]) ? size - n : n - 1;
}
function planCell(text, w, h) {
  const corner = text.match(/^([左右])([前后])角$/);
  if (corner) return [position(corner[2], h, "row"), position(corner[1], w, "column")];
  const parts = text.match(/^(.+?[排行])的?(.+)$/);
  if (!parts) return;
  const y = position(parts[1], h, "row"),
    x = position(parts[2], w, "column");
  if (x !== null && y !== null) return [y, x];
}

// Physical positions refer to the board, independent of how a matrix is
// printed on paper. Parse only definite occupancy assertions. In particular
// “第一排” in an unlabeled drawing does not establish a front/back convention.
function planFacts(q, w, h) {
  const cells = Array.from({ length: h }, () => Array(w).fill(null));
  const put = (y, x, value) => {
    if (cells[y][x] !== null && cells[y][x] !== value) throw Error("俯视图对同一格给出了相互矛盾的占位。");
    cells[y][x] = value;
  };
  for (const sentence of q.split(/[。;；\n]/)) {
    if (
      /假设|如果|若|比如|例如|可能|或者|还是|是否|能否|不确定|假如|不是|并非|改成|改为|[?？]/.test(sentence)
    )
      continue;
    const region = sentence
      .replace(/\s+/g, "")
      .match(/(?:俯视(?:图)?|从上(?:面|方)?(?:往下)?看|占位图)(.{1,150})/);
    if (!region) continue;
    const clause = region[1]
      .split(/正视|正面看|右视|侧视|侧面看|请|求/)[0]
      .replace(/^(?:看|中|上)?[,:]?/, "")
      .replace(/,$/, "");
    // Rows can also be supplied directly, in either physical order.
    const patterns = Array.from(
      clause.matchAll(/(?:^|[,、])((?:最?[前后]|中间)排)(?:为|是|:)?\[?([01](?:[,、]?[01])*)\]?(?=,|$)/g),
    );
    for (const [, row, bits] of patterns) {
      const y = position(row, h, "row"),
        values = bits.replace(/[,、]/g, "");
      if (y !== null && values.length === w) [...values].forEach((s, x) => put(y, x, Number(s)));
    }
    const statement = clause.match(
      /^(只有|仅有|仅|只)?(.{2,64}?)(?:均为|为|是|都)?(空格|空着|空的|为空|空|没有积木|没有方块|有积木|有方块|占用|非空)(.*)$/,
    );
    if (!statement) continue;
    const [, only, names, state, tail] = statement;
    const places = names.split(/[、和与及,]/).map((name) => planCell(name, w, h));
    if (places.some((p) => !p)) continue;
    const occupied = Number(/^(有|占用|非空)/.test(state));
    const rest = tail.match(
      /^,?(?:其余|剩下|其他)([0-9一二三四五六七八九十两]+)?(?:个)?(?:格子|格|位置)?(?:全都|都|均|全)?(?:是|为)?(有|有积木|有方块|占用|非空|空格|空着|空的|空)$/,
    );
    if (tail && !rest) continue;
    for (const [y, x] of places) put(y, x, occupied);
    if (rest || only) {
      const others = rest ? Number(/^(有|占用|非空)/.test(rest[2])) : 1 - occupied;
      const specified = new Set(places.map(([y, x]) => y * w + x));
      if ((only && occupied === others) || (rest?.[1] && indexValue(rest[1]) !== w * h - specified.size))
        throw Error("请核对俯视图给出的格子总数及空格、占位描述。");
      for (let i = 0; i < w * h; i++) if (!specified.has(i)) put(Math.floor(i / w), i % w, others);
    }
  }
  return cells;
}

function alignFootprint(data, q) {
  const w = data.front.length,
    h = data.right.length;
  if (!w || !h || w > 6 || h > 6 || !["frontFirst", "backFirst", undefined].includes(data.rowOrder))
    return data;
  const facts = planFacts(q, w, h);
  if (facts.flat().every((v) => v === null)) return data;
  const given = [data.top, data.variant].filter((m) => m !== undefined);
  if (data.top === undefined && facts.flat().includes(null))
    throw Error("只指定了部分格子的俯视占位，请补充其余格子是否允许留空。");
  const matches = (order) =>
    given.every((m) =>
      facts.every((r, y) =>
        r.every((v, x) => v === null || Number(m?.[order === "backFirst" ? h - 1 - y : y]?.[x] > 0) === v),
      ),
    );
  const bind = (plan) =>
    plan.top === undefined
      ? { ...plan, top: plan.rowOrder === "backFirst" ? facts.slice().reverse() : facts }
      : plan;
  if (matches(data.rowOrder)) return bind(data);
  const flipped = data.rowOrder === "backFirst" ? "frontFirst" : "backFirst";
  if (matches(flipped)) return bind({ ...data, rowOrder: flipped });
  throw Error("请重新核对俯视图的空格和占位。按前排或后排先写都与题给位置不符。");
}
export function alignProjections(data, question) {
  if (!question || !Array.isArray(data?.front) || !Array.isArray(data?.right)) return data;
  const q = normalize(question);
  // The order of rows in a plan and the order of the heights in the side
  // elevation are independent. Align each axis using its own ordered evidence.
  const out = { ...data };
  for (const [key, name] of [
    ["front", "front"],
    ["right", "side"],
  ]) {
    const measured = explicitAxis(q, name, data[key].length);
    if (!measured) continue;
    const equal = (a, b) => a.every((x, i) => x === b[i]);
    if (!equal(measured, data[key]) && !equal(measured, data[key].slice().reverse()))
      throw Error("请重新核对" + (key === "right" ? "侧视" : "正视") + "各列的最大高度与题设。");
    out[key] = measured;
    if (key === "right") out.rightOrder = "frontFirst";
  }
  return alignFootprint(out, q);
}
