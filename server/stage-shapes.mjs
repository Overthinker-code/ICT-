// Lower shorthand before the existing dependency solver, frame checks and
// renderer. The editor sees the author's dimensions, never generated IDs.
export const shapesGuide =
  "矩形与半平面求交用 {type:clip,x,y,w,h,halfplanes:[[a,b,c],...],fill?}，左下角 x,y，正宽高 w,h，自动保留矩形轮廓。每行保留 ax+by≤c，法向量非零，1–8 行取交，允许交集退化为线、点或空集。" +
  "可变顶点数折线区域用 {type:contour,param:局部索引名,count:顶点数,x,y,fill?}，count 为 3–128 整数常量或离散表达式。x、y 依索引 0 至 count−1 生成各顶点，沿周界直线闭合，不得自交或重复首点。fill 控制不透明度。" +
  "area 按周界给 vertices:[[x,y],点名,…]（3–12个坐标对或已有点名，不重复起点），也可给 points 点名数组；rect 给左下角 x,y 和宽高 w,h（可随控件减到零，不能为负），不传 at。解析曲线用 {type:curve,param:局部变量名,min,max,x,y}，局部变量与其他变量不同名，只在 x,y 表达式内有效，不能用折线代替曲边。x 严格单调时可选 baseY，自动沿曲线和水平基线填色，勿另画多边形代替曲边。坐标、尺寸均可用表达式。";
export const regionGuide =
  "用 {key,label,unit,region:区域名} 测实际面积，在对应 rect、area、contour、clip 或 circle 上给 shape:区域名。" +
  "面积占比用 {key,label,region:部分名,fractionOf:整体名}，不传 expr。两者都是始终可见的 rect 或 area；整体须为非退化凸多边形，部分不能越界、自交。无单位返回 0–1，unit 为 % 返回 0–100。";

function scalar(value) {
  if (Number.isFinite(value)) return value;
  if (typeof value !== "string" || !value.trim() || value.length > 220)
    throw Error("每个顶点坐标和尺寸都需要有限数或短表达式。");
  const s = value.trim();
  if (/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(s) && Number.isFinite(+s)) return +s;
  // Only strip operator padding: "u v" must never alias the variable "uv".
  return s.replace(/\s*([+*/^(),-])\s*/g, "$1");
}

function offset(a, b) {
  if (a === 0) return b;
  if (typeof a === "number" && typeof b === "number") return a + b;
  const term = (v) => (Number.isFinite(v) || /^[A-Za-z]\w*$/.test(v) ? v : "(" + v + ")");
  return term(a) + "+" + term(b);
}

// Share equal expressions, not points that happen to coincide at t=0.
// Never make an undeclared symbol valid by allocating that name internally.
function vertexPool(input) {
  const names = new Set(input.points.map((p) => p.id));
  const reserved = new Set(JSON.stringify(input).match(/[A-Za-z]\w*/g));
  const pairs = new Map();
  const key = (x, y) => JSON.stringify([x, y]);
  for (const p of input.points) {
    pairs.set(key(p.id + "_x", p.id + "_y"), p.id);
    if (p.x != null && p.y != null) {
      const k = key(scalar(p.x), scalar(p.y));
      pairs.set(k, pairs.has(k) && pairs.get(k) !== p.id ? null : p.id);
    }
  }
  let next = 0;
  return (v) => {
    if (typeof v === "string" && names.has(v)) return v;
    if (!Array.isArray(v) || v.length !== 2) throw Error("vertices 每项需为 [x,y] 或已定义的点名。");
    const x = scalar(v[0]),
      y = scalar(v[1]),
      k = key(x, y);
    if (pairs.get(k)) return pairs.get(k);
    if (input.points.length >= 44) throw Error("合并重复坐标后锚点仍超过 44 个，请精简轮廓。");
    let id;
    do {
      id = "sv" + next++;
    } while (reserved.has(id) || reserved.has(id + "_x") || reserved.has(id + "_y"));
    pairs.set(k, id);
    input.points.push({ id, x, y });
    return id;
  };
}

function rectangle(o, index, checks, vertex) {
  const x = scalar(o.x),
    y = scalar(o.y),
    w = scalar(o.w),
    h = scalar(o.h);
  if ((Number.isFinite(w) && w <= 0) || (Number.isFinite(h) && h <= 0)) throw Error("rect 的宽高必须为正。");
  const right = offset(x, w),
    top = offset(y, h);
  const points = [
    [x, y],
    [right, y],
    [right, top],
    [x, top],
  ].map(vertex);
  if ([x, y, w, h].every(Number.isFinite)) {
    if (!(right > x && top > y)) throw Error("矩形尺寸过小，无法分辨两端。");
  } else {
    // Test rendered extents, including precision loss after a translation.
    const [a, , b] = points;
    checks.push({
      label: "矩形 " + (index + 1) + " 的宽高不得为负",
      op: "eq",
      right: 1,
      left: "select(min(" + b + "_x-" + a + "_x," + b + "_y-" + a + "_y)>=0,1,0)",
    });
  }
  return points;
}

// Offer a single direct handle per free coordinate. Leave named handles,
// discrete steps, conditional objects and non-linear inverses to the author.
function directHandles(input, start) {
  const free = new Set(input.controls.filter((c) => !c.discrete).map((c) => c.key));
  for (const p of input.points) {
    free.delete(p.drag);
    free.delete(p.dragY);
  }
  const visible = new Set(
    input.objects.filter((o) => o.type === "area" && o.show == null).flatMap((o) => o.points),
  );
  // Prefer moving a corner in both axes over two competing edge handles.
  const axes = (p) => Number(free.has(p.x)) + Number(free.has(p.y));
  const candidates = input.points.slice(start).sort((a, b) => axes(b) - axes(a));
  for (const p of candidates) {
    if (!visible.has(p.id)) continue;
    if (free.has(p.x) && free.has(p.y) && p.x !== p.y) {
      p.drag = p.x;
      p.dragY = p.y;
    } else if (free.has(p.x) && Number.isFinite(p.y)) p.drag = p.x;
    else if (free.has(p.y) && Number.isFinite(p.x)) p.drag = p.y;
    free.delete(p.drag);
    free.delete(p.dragY);
  }
}

export function compileShapes(input) {
  if (input.readings.some((r) => Object.hasOwn(r, "fractionOf") && !Object.hasOwn(r, "region")))
    throw Error("fractionOf 须与 region 一起给出，不能直接指定公式或顶点。");
  const endpoints = ["from", "to", "at"];
  const compact = (o) =>
    endpoints.some((k) => Array.isArray(o[k])) ||
    o.type === "rect" ||
    o.vertices !== undefined ||
    o.dx != null ||
    o.dy != null;
  if (
    !input.objects.some(
      (o) => o.type === "clip" || compact(o) || (["block", "tank"].includes(o.type) && (o.x != null || o.y != null)),
    ) &&
    !input.readings.some((r) => Object.hasOwn(r, "region"))
  )
    return;
  const source = {
    objects: input.objects,
    readings: input.readings,
    points: input.points.length,
    checks: input.checks.length,
  };
  const vertex = vertexPool(input);
  const sourcePoint = (id) => typeof id === "string" && input.points.find((p) => p.id === id);
  // Keep the clipping window visible even if the intersection vanishes.
  // Append once per distinct window, preserving every authored object index.
  const boxKey = ({ x,y,w,h }) => JSON.stringify([x,y,w,h]);
  const boxes = new Set(input.objects.filter(o => o.type === "rect" && o.show == null).map(boxKey));
  const windows = [];
  for (const o of input.objects) if (o.type === "clip" && !boxes.has(boxKey(o))) {
    const { x,y,w,h } = o;
    windows.push({ type:"rect", x,y,w,h, fill:0, tone:"mist" });
    boxes.add(boxKey(o));
  }
  input.objects = input.objects.concat(windows).map((o, index) => {
    if ((o.type === "block" || o.type === "tank") && (o.x != null || o.y != null))
      throw Error("block/tank 的 at 是中心点，不能混用左下角 x,y。按左下角定位请用 rect 并移除 at。");
    if (!compact(o)) return o;
    if (endpoints.some((k) => Array.isArray(o[k]))) {
      o = { ...o };
      for (const k of endpoints) if (Array.isArray(o[k])) o[k] = vertex(o[k]);
      if (!compact(o)) return o;
    }
    if (o.dx != null || o.dy != null) {
      const { dx, dy, from, ...style } = o;
      if (o.type !== "arrow" || o.to != null || !sourcePoint(from) || o.vertices != null)
        throw Error("向量分量只用于 arrow，请用 from 引用起点，dx,dy 给出两个分量，不另传 to。");
      const to = vertex([offset(from + "_x", scalar(dx)), offset(from + "_y", scalar(dy))]);
      return { ...style, from, to };
    }
    const rect = o.type === "rect";
    // A lower-left corner may be given by identity or by position.
    // Accept both only when the same authored point supplies both coordinates.
    if (rect && o.at != null) {
      const { at, ...rest } = o;
      const point = sourcePoint(at);
      if (!point) throw Error("矩形 at 须指向已有的左下角。");
      for (const axis of ["x", "y"]) {
        const key = at + "_" + axis;
        if (
          o[axis] != null &&
          scalar(o[axis]) !== key &&
          (point[axis] == null || scalar(point[axis]) !== scalar(o[axis]))
        )
          throw Error("左下角坐标与 at 不一致。只保留正确的一组。");
        rest[axis] = point[axis] ?? key;
      }
      o = rest;
    }
    if (!rect && o.type !== "area") throw Error("vertices 只用于 area。");
    const { x, y, w, h, vertices, ...style } = o;
    const conflict = rect ? ["vertices"] : ["x", "y", "w", "h"];
    if ([...conflict, "points", "at", "angle", "r", "from", "to"].some((k) => o[k] != null))
      throw Error("矩形只用左下角和宽高，普通多边形请在 vertices 与 points 中二选一。");
    if (!rect && (!Array.isArray(vertices) || vertices.length < 3 || vertices.length > 12))
      throw Error("按边界顺序提供 3 至 12 个顶点。");
    const points = rect ? rectangle(o, index, input.checks, vertex) : vertices.map(vertex);
    if (new Set(points).size !== points.length) throw Error("区域内顶点不能重复，末尾无需重写起点。");
    return { ...style, type: "area", points };
  });
  input.readings = input.readings.map((r) => {
    if (!Object.hasOwn(r, "region")) return r;
    const { region, ...field } = r;
    if (["area", "expr", "overlap", "distance"].some((k) => r[k] != null))
      throw Error("region 读数已绑定实际区域，请勿同时给其他公式或几何测量。");
    const shape = input.objects.find((o) => o.shape === region);
    if (typeof region !== "string" || !region || !shape || !["area", "circle", "contour","clip"].includes(shape.type))
      throw Error("region 必须引用已定义的 rect、area、contour、clip 或 circle 的 shape 名。");
    if (Object.hasOwn(r, "fractionOf")) {
      const whole = input.objects.find((o) => o.shape === r.fractionOf);
      if (
        !r.fractionOf ||
        r.fractionOf === region ||
        shape.type !== "area" ||
        whole?.type !== "area" ||
        shape.show != null ||
        whole.show != null
      )
        throw Error("面积占比的 region 和 fractionOf 须引用两个不同、始终可见的多边形。");
      if ((r.unit && r.unit !== "%") || r.rateOf != null)
        throw Error("面积占比无量纲，单位留空或填 %，不能兼作变化率。");
      return { ...r, area: shape.points };
    }
    if (shape.type === "contour" || shape.type === "clip") return r;
    if (shape.type === "circle") return { ...field, expr: "pi*(" + scalar(shape.r) + ")^2" };
    return { ...field, area: shape.points };
  });
  directHandles(input, source.points);
  input.shapeSource = source;
}

// Edits reconstruct compact rows first. Recompile/rebind even for mere
// changes to controls: generated anchors and guards must not accumulate.
export function authoredShapes(input) {
  if (!input.shapeSource) return input;
  const { shapeSource: source, ...result } = input;
  result.objects = source.objects;
  result.readings = source.readings;
  result.points = input.points.slice(0, source.points);
  result.checks = input.checks.slice(0, source.checks);
  return result;
}
