// Lower shorthand before the existing dependency solver, frame checks and
// renderer. The editor sees the author's dimensions, never generated IDs.
export const shapesGuide =
  "有厚度且由两端位置决定的直条实体用 {type:band,from:端点名,to:端点名,h:正数厚度}，端点是两端面中心，要始终分离。条带自动转向伸缩，相接处复用同一点，长度读数用 distance。" +
  "矩形与半平面求交用 {type:clip,x,y,w,h,halfplanes:[[a,b,c],...],fill?}，左下角 x,y，正宽高 w,h，自动保留矩形轮廓。每行保留 ax+by≤c，法向量非零，1–8 行取交，允许交集退化为线、点或空集。" +
  "也可将任一行写成 {nearer:[A,B]} 保留离点A不远于点B的区域（垂直平分线、对折原区域、最近站点），或 {leftOf:[A,B]} 保留有向线段AB的左侧。A、B 填已声明点名，交换顺序改变保留侧。用 shape 与 region 测交集面积，无需猜交点。" +
  "可变顶点数折线区域用 {type:contour,param:局部索引名,count:顶点数,x,y,fill?}，count 为 3–128 整数常量或离散表达式。x、y 依索引 0 至 count−1 生成各顶点，沿周界直线闭合，不得自交或重复首点。fill 控制不透明度。" +
  "两函数或线与函数所围曲边区用 area 的 vertices:[交点名,交点名] 和 boundaries:[两个边界物件的从0开始的编号]，curve 的 x 须为局部参数，无交点或相切时用 show 隐藏填色。普通 area 按周界给 vertices:[[x,y],点名,…]（3–12个坐标对或已有点名，不重复起点），也可给 points 点名数组；rect 给左下角 x,y 和宽高 w,h（可随控件减到零，不能为负），不传 at。解析曲线用 {type:curve,param:局部变量名,min,max,x,y}，局部变量与其他变量不同名，只在 x,y 表达式内有效，不能用折线代替曲边。x 严格单调时可选 baseY，自动沿曲线和水平基线填色，勿另画多边形代替曲边。坐标、尺寸均可用表达式。";
export const regionGuide =
  "用 {key,label,unit,region:区域名} 测实际面积，在对应 rect、area、contour、clip 或 circle 上给 shape:区域名。" +
  "覆盖率用 {key,overlap:[A,B],fractionOf:A,unit:'%'}，分母须是两者之一；省略单位返回比例。圆盘用 {type:circle,shape:A,at:[x,y],r}，直接参与交集；阴影自动随真实边界变动，不另画三角形代替弧线。" +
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
function xyPair(v) {
  if (!v || typeof v !== "object" || Array.isArray(v)) return v;
  if (Object.keys(v).length === 2 && Object.hasOwn(v, "x") && Object.hasOwn(v, "y")) return [v.x, v.y];
  if (Object.keys(v).length === 1 && Object.hasOwn(v, "id") && typeof v.id === "string") return v.id;
  throw Error("坐标请用 [x,y]；要附加名称、拖动或定位约束时须在 points 中声明，再引用点名。");
}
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
  return (item) => {
    const v = xyPair(item);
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

// Construct a solid from one pair of moving end-face centres. Each edge
// follows the same anchors as the distance reading, in world units. A band
// with coincident ends has no normal and must be remodelled, not frozen.
function bandVertices(o, vertex, known) {
  const { from, to, h, ...style } = o;
  if (!known(from) || !known(to) || from === to ||
      ["x","y","vertices","points","at","angle","w","r","dx","dy"].some(k => o[k] != null))
    throw Error("band 用两个不同的点 from 和 to 表示端面中心，不另指定位置或方向。");
  const thickness = scalar(h);
  if (!Number.isFinite(thickness) || thickness<=0)
    throw Error("band.h 需要正数厚度，不能为零或负数。");
  const dx = "("+to+"_x-"+from+"_x)", dy = "("+to+"_y-"+from+"_y)";
  const scale = "*"+(thickness/2)+"/hypot("+dx+","+dy+")";
  const corner = (p, positive) => vertex([
    p+"_x"+(positive?"-":"+")+dy+scale,
    p+"_y"+(positive?"+":"-")+dx+scale,
  ]);
  return {...style, type:"area", points:[
    corner(from,false),corner(to,false),corner(to,true),corner(from,true),
  ]};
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

// Compile directed geometric predicates to implicit inequalities. The same
// frame evaluator, boundary replay and area audit then apply to both syntaxes.
// Subtract squared distances before evaluation, avoiding division by slopes.
function halfplane(row, point) {
  if (!row || typeof row !== "object" || Array.isArray(row)) return row;
  const fields = Object.keys(row);
  const k = fields[0];
  const names = row[k];
  if (fields.length !== 1 || !["nearer", "leftOf"].includes(k) ||
      !Array.isArray(names) || names.length !== 2 || names[0] === names[1] ||
      !names.every(id => typeof id === "string" && /^[A-Za-z]\w{0,25}$/.test(id) && point(id)))
    throw Error("半平面须给出系数 [a,b,c] 或用 nearer、leftOf 指定两个不同的已有点。");
  const [a,b] = names;
  const dx = "(" + b + "_x-" + a + "_x)";
  const dy = "(" + b + "_y-" + a + "_y)";
  if (k === "leftOf") return [dy, "-" + dx, dy + "*" + a + "_x-" + dx + "*" + a + "_y"];
  return [dx, dy, "(" + dx + "*(" + a + "_x+" + b + "_x)+" + dy + "*(" + a + "_y+" + b + "_y))/2"];
}

// Measure an unsigned turn using the existing scalar graph. Normalising
// each ray before multiplication avoids over/underflow and ensures that
// a collapsed ray cannot turn into atan2(0, 0) = 0. Share common rays.
function angleReader(input, source) {
  const reserved = new Set(JSON.stringify(input).match(/[A-Za-z]\w*/g));
  const rays = new Map();
  const declared = new Set(input.points.map(p => p.id));
  let index = 0;
  source.angleKeys = [];
  function ray(tip, vertex) {
    const key = vertex + ":" + tip;
    if (rays.has(key)) return rays.get(key);
    const dx = "(" + tip + "_x-" + vertex + "_x)";
    const dy = "(" + tip + "_y-" + vertex + "_y)";
    const magnitude = "hypot(" + dx + "," + dy + ")";
    const pair = [dx,dy].map(component => {
      let id;
      do id = "unitRay" + index++; while (reserved.has(id));
      input.values.push({key:id, expr:component + "/" + magnitude});
      source.angleKeys.push(id);
      return id;
    });
    rays.set(key,pair);
    return pair;
  }
  return r => {
    const ids = r.angle;
    if (!Array.isArray(ids) || ids.length !== 3 || new Set(ids).size !== 3 ||
        !ids.every(id => typeof id === "string" && /^[A-Za-z]\w{0,25}$/.test(id) && declared.has(id)))
      throw Error("angle 需要三个不同的已声明点名 [A,B,C]，中间的 B 为顶点。");
    if (!["°","rad"].includes(r.unit)) throw Error("三点夹角单位只能是 ° 或 rad。");
    if (["expr","distance","area","region","fractionOf","overlap","rateOf"].some(k => r[k] != null))
      throw Error("angle 从三点实际位置测量，不能同时指定公式或其他测量。");
    const [a,b,c] = ids;
    const [x,y] = ray(a,b), [u,v] = ray(c,b);
    const cross = x + "*" + v + "-" + y + "*" + u;
    const dot = x + "*" + u + "+" + y + "*" + v;
    const expr = "atan2(abs(" + cross + ")," + dot + ")" + (r.unit === "°" ? "*180/pi" : "");
    return {...r,expr};
  };
}

// A measurement explicitly naming a pair of outgoing rays has its own
// geometric source. Resolve by identity only, never by nearest angle.
// A scalar used in the construction cannot be replaced by its measurement.
function anchorAngleMeasurements(input) {
  const endpoints = new Set(input.points.map(p => p.id));
  const pairs = new Map();
  for (const o of input.objects) {
    if (!["line", "ray", "arrow", "rod"].includes(o.type) || typeof o.label!=="string") continue;
    const label = o.label.replace(/\s/g, "");
    const name = label.replace(/(?:[₀-₉0-9]+|[一二甲乙])$/u, "");
    if (!name) continue;
    if (!pairs.has(name)) pairs.set(name, []);
    pairs.get(name).push(o);
  }
  for (const r of input.readings) {
    if (!r || !r.expr || !["rad","°"].includes(r.unit) ||
        Object.keys(r).some(k=>!["key","label","unit","expr"].includes(k) && r[k]!=null)) continue;
    const label = String(r.label).replace(/\s/g,"");
    const named = [...pairs].filter(([name]) =>
      [name+"夹角", "两"+name+"夹角", "两条"+name+"夹角", "两束"+name+"夹角", "两"+name+"的夹角"].includes(label)
    );
    if (named.length!==1 || named[0][1].length!==2) continue;
    const [a,b]=named[0][1];
    if (a.from!==b.from || a.show!=null || b.show!=null) continue;
    const ids=[a.to,a.from,b.to];
    if (new Set(ids).size!==3 || !ids.every(id=>endpoints.has(id))) continue;
    if (input.controls.some(c=>c.key===r.key) || input.values.filter(v=>v.key===r.key).length>1) continue;
    const sibling=input.values.find(v=>v.key===r.key);
    if (sibling && String(r.expr).trim()!==r.key) continue;
    const rest=[input.points,input.checks,input.values.filter(v=>v!==sibling),
      input.readings.filter(o=>o!==r),input.objects.map(({readout,...o})=>o)];
    if (JSON.stringify(rest).match(/[a-zA-Z]\w*/g)?.includes(r.key)) continue;
    if (sibling) input.values=input.values.filter(v=>v!==sibling);
    delete r.expr;
    r.angle=ids;
  }
}

export function compileShapes(input) {
  if (input.readings.some(r=>r?.expr && ["rad","°"].includes(r.unit))) anchorAngleMeasurements(input);
  if (input.readings.some((r) => Object.hasOwn(r, "fractionOf") && !Object.hasOwn(r, "region") && !r.overlap))
    throw Error("fractionOf 须与 region 或 overlap 一起给出，不能直接指定公式或顶点。");
  for (const o of input.objects) {
    if (o.type === "area" && o.r != null)
      throw Error("多边形按直线闭合，不能附加圆半径。弧形交集请用 circle 与另一 shape 的 overlap。");
    if (o.type === "circle" && o.points != null)
      throw Error("圆盘只需一个圆心 at 和半径 r，不能使用顶点列表。");
    if (o.type === "circle" && (o.x != null || o.y != null)) {
      if (o.at != null || o.x == null || o.y == null)
        throw Error("圆心只用 at 或完整 x,y 二者之一。");
      o.at = [o.x, o.y];
      delete o.x;
      delete o.y;
    }
  }
  const endpoints = ["from", "to", "at"];
  const inline = (v) => v != null && typeof v === "object";
  const compact = (o) =>
    endpoints.some((k) => inline(o[k])) ||
    (o.type === "area" && Array.isArray(o.points) && o.points.some(inline)) ||
    (o.type === "area" && o.points?.length === 2) ||
    o.type === "rect" ||
    // Transmission belts have a screen-space stroke. Only explicit world
    // thickness requests a solid with measurable area.
    (o.type === "band" && o.h != null) ||
    o.vertices !== undefined ||
    o.dx != null ||
    o.dy != null;
  if (
    !input.objects.some(
      (o) => o.type === "clip" || compact(o) || (["block", "tank"].includes(o.type) && (o.x != null || o.y != null)),
    ) &&
    !input.readings.some((r) => Object.hasOwn(r, "region") || Object.hasOwn(r, "angle"))
  )
    return;
  const source = {
    objects: input.objects,
    readings: input.readings,
    points: input.points.length,
    checks: input.checks.length,
  };
  const angle = input.readings.some(r => Object.hasOwn(r, "angle")) ? angleReader(input,source) : null;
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
    if (o.type === "clip" && Array.isArray(o.halfplanes))
      o = { ...o, halfplanes: o.halfplanes.map(row => halfplane(row, sourcePoint)) };
    if (o.type === "area" && o.points?.length === 2 && !o.vertices) {
      const {points,...rest} = o;
      o = {...rest, vertices:points};
    }
    if (!compact(o)) return o;
    // Some generators use the point-name field for a mixed list of
    // references and coordinate pairs. Resolve only exact, lossless forms.
    if (o.type === "area" && o.vertices == null && Array.isArray(o.points) && o.points.some(inline)) {
      const { points, ...rest } = o;
      o = { ...rest, vertices: points };
    }
    if (endpoints.some((k) => inline(o[k]))) {
      o = { ...o };
      for (const k of endpoints) if (inline(o[k])) o[k] = vertex(o[k]);
      if (!compact(o)) return o;
    }
    if (o.type === "band") return bandVertices(o, vertex, sourcePoint);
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
    if (!rect && Array.isArray(vertices) && vertices.length === 2) {
      const choices = input.objects.flatMap((row,i) =>
        row.type === "line" || row.type === "curve" && row.x === row.param ? [i] : []);
      if (o.boundaries != null || choices.length===2 && choices.some(i=>input.objects[i].type==="curve"))
        return { ...style, type:"area", points:vertices.map(vertex), boundaries:o.boundaries ?? choices };
    }
    if (!rect && (!Array.isArray(vertices) || vertices.length < 3 || vertices.length > 12))
      throw Error("按边界顺序提供 3 至 12 个顶点。");
    const points = rect ? rectangle(o, index, input.checks, vertex) : vertices.map(vertex);
    if (new Set(points).size !== points.length) throw Error("区域内顶点不能重复，末尾无需重写起点。");
    return { ...style, type: "area", points };
  });
  input.readings = input.readings.map((r) => {
    if (Object.hasOwn(r, "angle")) return angle(r);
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
    if (shape.boundaries || shape.type === "contour" || shape.type === "clip") return r;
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
  if (source.angleKeys) result.values = input.values.filter(v => !source.angleKeys.includes(v.key));
  result.objects = source.objects;
  result.readings = source.readings;
  result.points = input.points.slice(0, source.points);
  result.checks = input.checks.slice(0, source.checks);
  return result;
}
