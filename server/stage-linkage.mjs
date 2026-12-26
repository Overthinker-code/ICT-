import { stageCompiler, onGrid } from "../labs/stage-model.mjs";
import { polynomialTools } from "../math-mcp/domains/polynomial.mjs";
import { fail } from "./experiment-rules.mjs";

export const linkageGuide = "平面闭合四杆只传 title、unit 和 linkage:{lengths:[a,b,c,d],fixed:机架序号,crank?:相邻主动杆序号,branch?:1或-1,initial?:题给初角度数0至360}。按题设顺序填 AB、BC、CD、DA 四个正长度，序号从1开始，主动杆默认机架的下一根。系统求全部可达角区、整转和奇异位置。";

const finite = Number.isFinite;
const text = value => String(value ?? "").normalize("NFKC").trim();
const show = n => Number(n.toPrecision(10));
const close = (a, b, scale = 0) => finite(a) && finite(b) &&
  Math.abs(a - b) <= 2e-8 * Math.max(Math.abs(a), Math.abs(b), scale) + 2e-11;
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
// An in-line slider crank has two fixed lengths, one centre and a rail
// through that centre. A generic four-bar, a moving pivot, an offset guide
// or a partial crank turn must not inherit the in-line stroke formula.
export function sliderCrankEvidence(input, model) {
  const edges=input?.linkage?.edges, handles=input?.rotaryHandles;
  if (edges?.length!==2 || handles?.length!==1 || input.controls?.length!==1 || !model) return;
  const {id:joint,center:pivot,rate}=handles[0], c=model.driver, tau=2*Math.PI;
  const period=({"°":360,"度":360,deg:360,rad:tau,"弧度":tau,"圈":1,"转":1})[c.unit];
  if (!period || c.discrete || !close(c.max-c.min,period) || !close(Math.abs(rate)*period,tau)) return;
  const others=edges.map(e=>e.from===joint?e.to:e.to===joint?e.from:null);
  if (!others.includes(pivot) || others.includes(null)) return;
  const slider=others.find(id=>id!==pivot);
  if (!slider) return;
  const raw=id=>input.points.find(p=>p.id===id);
  const fixed=v=>finite(v) || (typeof v==="string" && /^[-+]?(?:\d+\.?\d*|\.\d+)$/.test(v));
  if (!fixed(raw(pivot)?.x) || !fixed(raw(pivot)?.y))return;
  const rail=raw(slider);
  const cross=["x","y"].filter(key=>fixed(rail?.[key]) || rail?.[key]===pivot+"_"+key);
  if (cross.length!==1) return;
  const axis=cross[0]==="x"?"y":"x", side=cross[0];
  const pointsAt=value=>model.frame({[c.key]:value}).points;
  const first=pointsAt(c.min), o=first[pivot], a=first[joint], b=first[slider];
  const radius=distance(o,a), rod=distance(a,b), sign=Math.sign(b[axis]-a[axis]);
  if (!(radius>1e-8 && rod>radius && sign) || !close(o[side],b[side]))return;
  const phase=Math.atan2(a.y-o.y,a.x-o.x)-(axis==="y"?Math.PI/2:0);
  const midpoint=o[axis]+sign*rod, stroke=2*radius;
  const origin=b[axis];
  const unit=input.unit||"";
  const pose=value=>{
    const f=pointsAt(value), x=f[slider][axis], phi=phase+rate*(value-c.min);
    const dx=radius*Math.cos(phi), dy=radius*Math.sin(phi)*(axis==="y"?-1:1);
    if (!close(distance(f[pivot],o),0,radius) ||
        !close(f[joint][axis]-o[axis],dx,radius) || !close(f[joint][side]-o[side],dy,radius) ||
        !close(f[slider][side],o[side],radius) ||
        !close(x-o[axis],dx+sign*Math.sqrt(rod**2-dy**2),rod))return;
    return {value:show(value),unit:c.unit,coordinate:show(x),offsetFromStart:show(x-origin)};
  };
  const samples=[0,.25,.5,.75,1].map(t=>pose(c.min+t*period));
  if (!samples.every(Boolean) || ![.113,.357,.603,.816].every(t=>pose(c.min+t*period))) return;
  // With d measured along the guide from the pivot,
  // d² - 2dr cos(phi) + r² = L². At mid-stroke d = ±L.
  const cosine=sign*radius/(2*rod), angle=Math.acos(cosine);
  const halfTurns=[];
  for(const psi of [angle,-angle]){
    const delta=((psi-phase)*Math.sign(rate)%tau+tau)%tau;
    const value=c.min+(close(delta,tau)?0:delta/Math.abs(rate));
    const hit=pose(value);
    if (!hit || !close(hit.coordinate,midpoint,rod))return;
    halfTurns.push(hit);
  }
  halfTurns.sort((a,b)=>a.value-b.value);
  const range=[show(midpoint-radius),show(midpoint+radius)];
  let law="沿 "+axis+" 轴从 "+pivot+" 量有向距离 d，φ 为从该轴正向到曲柄的角。"+
    "d = r cosφ "+(sign>0?"+":"−")+" √(L² − r² sin²φ)。坐标范围 ["+range.join(", ")+"] "+unit+
    "，行程 "+show(stroke)+unit+"。在中点 d = "+show(sign*rod)+unit+
    "，由 d² − 2dr cosφ + r² = L² 得 cosφ = "+show(cosine)+
    "。这一圈两次到达中点，控制值约为 "+halfTurns.map(h=>Number(h.value.toPrecision(7))+c.unit).join("、")+"。";
  if (close(Math.abs(origin-midpoint),radius)) {
    const quarter=samples[1], travel=Math.abs(quarter.offsetFromStart), fraction=travel/stroke;
    const denom=Array.from({length:24},(_,i)=>i+1).find(d=>close(d*fraction,Math.round(d*fraction)));
    law+="从 "+samples[0].value+c.unit+" 转到 "+quarter.value+c.unit+" 时，"+slider+" 坐标为 "+
      quarter.coordinate+unit+"，已走 "+show(travel)+unit+"，约占全行程的 "+
      (denom?Math.round(fraction*denom)+"/"+denom:show(fraction))+"。";
  }
  return {axis,pivot,joint,slider,driver:c.key,radius:show(radius),rod:show(rod),unit,stroke:show(stroke),
    midPosition:show(midpoint),range,cosine:show(cosine),halfTurns,samples,law};
}
const pair = (a, b) => a < b ? a + ":" + b : b + ":" + a;
const caption = e => e.from + (e.from.length === 1 && e.to.length === 1 ? "" : "–") + e.to;
const variable = /伸缩|变长|可变长度|长度可变|弹性|液压缸|活塞杆|滑槽|telescop|variable length/i;
const rigid = /刚性|定长|刚杆|rigid|fixed length/i;
const design = /杆长|长度|臂长|半径|间距|尺寸|比例尺|尺度|radius|length|size/i;
// A projected segment belongs to image coordinates. Its endpoints may
// correspond to different instants, so a length constraint is meaningful
// only on the physical link. Explicit rod declarations still take priority.
const depiction = /投影|影像|成像|照片|图像|剪影|倒影|轮廓|阴影|视线|[杆棒]像|projection|silhouette|shadow|image of/i;
const mechanical = /杆|曲柄|机架|摇臂|连架|链节|linkage|\blinks?\b|\bbars?\b/i;
const fixedRole = /机架|地杆|固定杆|固定边|ground|fixed link/i;
const scales = new Map([
  ["m", 1], ["米", 1], ["mm", .001], ["毫米", .001], ["cm", .01], ["厘米", .01],
  ["dm", .1], ["分米", .1], ["km", 1000], ["千米", 1000], ["公里", 1000],
  ["in", .0254], ["英寸", .0254], ["ft", .3048], ["英尺", .3048],
]);
const units = "(?:毫米|厘米|分米|千米|公里|英寸|英尺|米|(?:mm|cm|dm|km|in|ft|m)(?![A-Za-z]))";
const numeral = "(?:[0-9]+(?:\\.[0-9]+)?|\\.[0-9]+)";
function need(ok, message) {
  if (!ok) fail("linkage", message);
}
function convert(x, from, to) {
  if (!from || !to || from === to) return x;
  const a = scales.get(text(from).toLowerCase()), b = scales.get(text(to).toLowerCase());
  need(a && b, "杆长单位 " + from + " 与作图单位 " + to + " 无法统一。");
  return x * (a / b);
}

// Preset prose is not a second kinematic model. Only bind explicit coordinate
// assignments to named rod endpoints. Never evaluate an authored expression.
const coordinateValue =
  "((?:[0-9.√+−\\-×*/^²=＝(){}]|\\\\?sqrt|\\s)+?)" +
  "(?:\\s*(" + units + "))?(?=\\s*(?:$|[，,。；;！!、（【]|处|时|位置))";

function endpointValue(input, points, id, axis, detailed) {
  const p = points[id], v = p[axis];
  const edges = input.linkage.edges.filter(e=>e.from===id || e.to===id);
  const suffix = input.unit ? " " + input.unit : "";
  const result = show(v) + suffix;
  if (!detailed || edges.length !== 1) return result;
  const e = edges[0], other = points[e.from===id ? e.to : e.from];
  const cross = axis==="x" ? "y" : "x";
  // At a simple endpoint the rod equation determines the projection.
  // Show the actual branch and offset; avoid a rounded identity when the
  // squares cannot be rendered exactly enough in a short button note.
  const base = other[axis], square = distance(p,other)**2, offset = (p[cross]-other[cross])**2;
  const [a,b,c,d] = [base,square,offset,v].map(show);
  if (![a,b,c,d].every(n=>Math.abs(n)<1e7) || !(b>c && c>0)) return result;
  const start = Math.abs(base)<Math.sqrt(square)*1e-12 ? 0 : a;
  const positive = v>base;
  if (!close(start+(positive?1:-1)*Math.sqrt(b-c),d)) return result;
  const prefix = start===0 ? (positive?"":"−") : start+(positive?" + ":" − ");
  return prefix+"√("+b+" − "+c+") = "+result;
}

// Called once after the numerical scan on both creation and archive load.
// Keep matching authored labels, unrelated numbers and the original controls.
export function reconcileLinkageStops(input, model) {
  if (!input.linkage || !input.stops?.length) return;
  const ids=[...new Set(input.linkage.edges.flatMap(e=>[e.from,e.to]))]
    .filter(id=>/^[A-Za-z][A-Za-z0-9_]*$/.test(id)).sort((a,b)=>b.length-a.length);
  if (!ids.length) return;
  const name="("+ids.join("|")+")";
  const assignment=new RegExp("(?<![A-Za-z0-9_])(?:"+name+
    "(?:点)?\\s*(?:的|在|位于|\\.)?\\s*([xXyY横纵])(?:\\s*坐标)?|([xXyY])_?\\{?"+name+
    "\\}?)\\s*(?:=|＝|为|是|等于)\\s*"+coordinateValue,"g");
  let changed=false;
  const stops=input.stops.map(stop=>{
    let points;
    const fixed=model.controls.every(c=>Object.hasOwn(stop.set,c.key) || c.min===c.max);
    function rewrite(raw, detailed) {
      if (typeof raw!=="string")return raw;
      return raw.replace(assignment,(matched,id1,axis1,axis2,id2,formula,unit,index)=>{
        const context=raw.slice(0,index).split(/[，。；?!？！]/).at(-1);
        if (/若|如果|假设|假如|设想|是否|错误示例/.test(context))return matched;
        const id=id1||id2, axis=/[xX横]/.test(axis1||axis2)?"x":"y";
        const expr=formula.trim().replaceAll("−","-");
        if (!/\d/.test(expr) || !/[\d)}²]$/.test(expr))return matched;
        if (unit && (!input.unit || !scales.has(input.unit)))return matched;
        // A partial preset leaves design parameters in the learner's hands.
        // Do not substitute a number for one arbitrary choice of those values.
        if (!fixed) return "按当前参数核对 "+id+" 的 "+axis+" 坐标";
        points ??= model.frame({...model.defaults,...stop.set}).points;
        const value=Number(expr);
        if (finite(value) && close(convert(value,unit,input.unit),points[id][axis]))return matched;
        return id+"."+axis+" = "+endpointValue(input,points,id,axis,detailed);
      });
    }
    const note=rewrite(stop.note,true), title=rewrite(stop.title,false);
    if (note===stop.note && title===stop.title)return stop;
    changed=true;
    return {...stop,title,note};
  });
  if(changed)input.stops=stops;
}

function namedPair(edge) {
  const link = (a, b) => a + "\\s*[-–—]?\\s*" + b;
  return "(?<![A-Za-z0-9_])(?:\\|\\s*)?(?:" + link(edge.from, edge.to) + "|" +
    link(edge.to, edge.from) + ")(?:\\s*\\|)?(?![A-Za-z0-9_])";
}

function declaredLength(q, edge, unit) {
  const declaration = new RegExp(namedPair(edge) +
    "\\s*(?:杆|边|段)?\\s*(?:的)?\\s*(?:长度|杆长|边长|长|距离)?\\s*(?:为|等于|=|:|是|长)\\s*" +
    "(" + numeral + ")(?:\\s*(" + units + "))?(?!\\s*(?:[a-zA-Z0-9./°+×*^=]|度|秒|克|千克|牛|弧度|圈|倍|%))", "g");
  const lengths = [...q.matchAll(declaration)].map(m => convert(Number(m[1]), m[2], unit));
  if (lengths.length) {
    need(lengths.every(n => n > 0 && close(n, lengths[0])), caption(edge) + " 的题给杆长不唯一或不是正数。");
    return lengths[0];
  }
}

// An ordinal alone (杆1, L2) carries no length. Require a length unit, a
// labelled assignment or a component size outside the ordinal range.
function labelledLength(item, count, unit, lengths) {
  const label = text(item.label);
  const match = label.match(new RegExp("^(.*?)(?:\\s*)(" + numeral + ")\\s*(" + units + ")?$"));
  if (!match) return;
  const [, prefix, raw, u] = match;
  const component = /^(?:曲柄|摇杆|连杆|机架|主动杆|从动杆|固定杆|地杆|摇臂|短杆|长杆)$/.test(prefix.trim());
  const assignment = /(?:长度|杆长|长|=|:)\s*$/.test(prefix) &&
    (/长/.test(prefix) || mechanical.test(prefix) || new RegExp(namedPair(item)).test(prefix));
  const corroborated = component && Number(raw) > count && lengths?.some(n => close(n, Number(raw)));
  if (u || assignment || corroborated) return convert(Number(raw), u, unit);
}

function namedReadings(input, edge) {
  const result = [];
  const mention = new RegExp(namedPair(edge));
  for (const item of input.readings ?? []) {
    const label = text(item.label);
    if (/角|比|总|之和|相加|和差|投影|分量|水平|竖直|坐标|变化|改变量|差值|速度|最[大短小长]|[+*/^−]/.test(label)) continue;
    const named = mention.test(label) || (mention.test(text(item.key)) && /长|间距|距离|杆|曲柄|机架/.test(label));
    if (!named || !(/长|间距|距离|杆|曲柄|机架/.test(label) ||
      new RegExp("^" + namedPair(edge) + "$").test(label))) continue;
    const u = text(item.unit);
    if (u && !scales.has(u.toLowerCase()) && u !== input.unit) continue;
    if (item.distance) need(pair(...item.distance) === pair(edge.from, edge.to),
      "读数「" + label + "」标出的端点和测量端点不一致。");
    result.push({ key: item.key, scale: convert(1, u, input.unit) });
  }
  return result;
}

function orderedLengths(q, unit) {
  if (!mechanical.test(q)) return;
  const sequence = /按(?:照)?顺序|依次|依序|顺次|分别|in order|respectively/gi;
  const expr = new RegExp("^(" + numeral + ")\\s*(" + units + ")?", "i");
  for (const anchor of q.matchAll(sequence)) {
    const prefix = q.slice(Math.max(0, anchor.index - 120), anchor.index);
    if (/(?:角度|转角|转速|速度|时间|质量|编号|次序|时刻|坐标|位移)\s*$/.test(prefix)) continue;
    const suffix = q.slice(anchor.index + anchor[0].length);
    const parts = suffix.match(/^\s*(?:(?:各|的|这几|四|三|两|每)?(?:根)?(?:杆件|杆|边)?(?:的)?(?:长度|杆长|边长|长)?(?:分别)?(?:为|是|等于|:|=)?\s*)/);
    if (!/杆|曲柄|机架|长|机构|link|bar/i.test(prefix + parts[0])) continue;
    let remaining = suffix.slice(parts[0].length), entries = [];
    for (let i = 0; i < 16; i++) {
      const m = remaining.match(expr);
      if (!m) break;
      remaining = remaining.slice(m[0].length);
      if (/^\s*(?:°|度|rad\b|弧度|秒|分钟|kg\b|千克|N\b|牛|倍|%|\/s)/i.test(remaining)) {
        entries = [];
        break;
      }
      entries.push({ length: Number(m[1]), unit: m[2] });
      const sep = remaining.match(/^\s*(?:、|,|;|\/|→|和|及|与|以及|and\b)\s*/i);
      if (!sep && /\s$/.test(m[0]) && /^\d/.test(remaining)) continue;
      if (!sep) break;
      remaining = remaining.slice(sep[0].length);
    }
    if (entries.length < 2) continue;
    const common = entries.at(-1).unit || unit;
    const lengths = entries.map(e => convert(e.length, e.unit || common, unit));
    need(lengths.every(l => l > 0 && finite(l)), "按顺序声明的杆长都必须是正数。");
    return { lengths, prefix };
  }
}

function groundIndex(q, size) {
  const fixed = "固定(?:住|的(?:是)?)?";
  const ordinal = "(最后(?:那|一)?|末|第[一二三四五六七八九十0-9]+)";
  const index = q.match(new RegExp(fixed + "\\s*" + ordinal + "\\s*(?:根|杆|条|段|边)"))?.[1] ??
    q.match(new RegExp(ordinal + "\\s*(?:根|杆|条|段|边)(?:杆|连杆)?\\s*(?:固定|为机架|作为机架|为固定杆)"))?.[1];
  if (!index) return;
  if (/最后|末/.test(index)) return size - 1;
  const n = Number(index.slice(1)) || "零一二三四五六七八九十".indexOf(index.slice(1));
  need(n >= 1 && n <= size, "题给固定杆的序号超出杆链范围。");
  return n - 1;
}

function groundNamed(q, e) {
  const pair = namedPair(e);
  return new RegExp("(?:固定住?|固定杆|机架)\\s*(?:杆|为|是)?\\s*" + pair + "|" +
    pair + "\\s*(?:杆|边)?\\s*(?:固定|为机架|作为机架)").test(q);
}

// Only pin coordinates explicitly stated to be fixed. A named initial
// position is checked at authoring time and may subsequently move.
function calibration(q, ids, initial, unit) {
  const result = [];
  const signed = "([+−-]?" + numeral + ")";
  const scalar = s => Number(s.replace("−", "-"));
  for (const id of ids) {
    const point = "(?<![A-Za-z0-9_])" + id + "(?![A-Za-z0-9_])";
    const fixed = new RegExp("(?:固定|静止)(?:的)?(?:点|铰点|铰链|支座|端点)?\\s*" + point +
      "|" + point + "\\s*(?:点|铰点)?\\s*(?:固定|保持不动|静止)").test(q);
    const position = new RegExp(point + "\\s*(?:点)?(?:的)?(?:初始|起始)?(?:坐标|位置)?\\s*" +
      "(?:为|是|=|:|在)?\\s*[(\\[]\\s*" + signed + "\\s*(" + units + ")?\\s*[,、]\\s*" +
      signed + "\\s*(" + units + ")?\\s*[)\\]]\\s*(" + units + ")?", "g");
    const matches = [...q.matchAll(position)];
    const p = initial[id];
    if (matches.length === 1) {
      const [, x, xUnit, y, yUnit, common] = matches[0];
      const expected = { x: convert(scalar(x), xUnit || common, unit), y: convert(scalar(y), yUnit || common, unit) };
      need(close(p.x, expected.x) && close(p.y, expected.y),
        "铰点 " + id + " 的题给坐标为 (" + show(expected.x) + ", " + show(expected.y) + ")，请核对标定位置和单位。");
    }
    if (fixed) result.push({ id, x: p.x, y: p.y });
  }
  return result;
}

// Traverse the actual connection graph. Object order, drawing orientation
// and swapping an individual rod's endpoints do not choose an ordering.
// A cycle admits rotations and reflection until the named anchors or a
// grounded link distinguish them.
function paths(edges, closed) {
  const next = new Map();
  for (const edge of edges) for (const key of [edge.from, edge.to]) {
    if (!next.has(key)) next.set(key, []);
    next.get(key).push(edge);
  }
  const ends = [...next.keys()].filter(k => next.get(k).length === 1);
  if ([...next.values()].some(list => list.length > 2) || (ends.length && (closed || ends.length !== 2))) return [];
  const result = [];
  for (const start of ends.length ? ends : next.keys()) for (const first of next.get(start)) {
    const order = [], vertices = [], visited = new Set();
    let current = start, edge = first;
    while (edge && !visited.has(edge)) {
      visited.add(edge);
      order.push(edge); vertices.push(current);
      current = edge.from === current ? edge.to : edge.from;
      edge = next.get(current).find(e => !visited.has(e));
    }
    if (order.length === edges.length && (!closed || current === start))
      result.push({ order, vertices: current === start ? vertices : [...vertices, current] });
  }
  return result;
}

function stationary(model, edges, initial) {
  const control = model.driver;
  const keys = new Set(edges.flatMap(e => [e.from, e.to]));
  for (const t of [0, .25, .5, .75, 1]) {
    const at = t === 1 ? control.max : control.min + (control.max - control.min) * t;
    const value = control.discrete ? onGrid(control, at) : at;
    const { points } = model.frame({ ...model.defaults, [control.key]: value });
    for (const key of keys) {
      const a = initial[key], b = points[key];
      if (!close(a.x, b.x) || !close(a.y, b.y)) keys.delete(key);
    }
  }
  return e => keys.has(e.from) && keys.has(e.to);
}

function bindOrder(input, q, model, initial, edges) {
  const sequence = orderedLengths(q, input.unit);
  if (!sequence) return;
  const { lengths, prefix } = sequence;
  const named = edges.map(e => ({ e, i: prefix.search(new RegExp(namedPair(e))) }))
    .filter(o => o.i >= 0).sort((a, b) => a.i - b.i).map(o => o.e);
  const count = lengths.length;
  const closed = /闭合|闭环|铰链四杆|四连杆|closed chain|four[- ]bar/i.test(q);
  let candidates;
  if (named.length === count) {
    need(!closed || paths(named, true).length, "指定端点未组成闭合杆链，请核对相邻铰点。");
    candidates = [named];
  }
  else {
    if (count !== edges.length) {
      need(!closed, "题给闭合杆链共有 " + count + " 根杆，请保留所有相邻铰点和机架。");
      return;
    }
    const walks = paths(edges, closed);
    need(walks.length, "指定顺序的杆链未按相邻端点连接，请检查闭合关系。");
    const indexed = walks.filter(w => w.vertices.every(id => /^[A-Za-z]$/.test(id)) &&
      new RegExp("(?<![A-Za-z])" + w.vertices.join("") + "(?![A-Za-z])").test(prefix));
    candidates = (indexed.length ? indexed : walks).map(w => w.order);
  }
  const fixed = groundIndex(q, count);
  if (input.assembly && count === 4) {
    if (!named.length)
      need(lengths.every((l, i) => close(l, input.assembly.lengths[i])),
        "四杆长度须保持题给顺序，不能重新排序或互换相邻杆。");
    if (fixed !== undefined)
      need(input.assembly.fixed === fixed + 1, "题目固定的是第 " + (fixed + 1) + " 根杆，请核对 fixed。");
  }
  if (fixed !== undefined) {
    const grounded = stationary(model, edges, initial);
    candidates = candidates.filter(order => grounded(order[fixed]));
    need(candidates.length, "题目固定的是第 " + (fixed + 1) + " 根杆，它的两个端点都应在运动中保持不动。");
  }
  const discrepancy = row => row.reduce((n, e, i) => n + Number(!close(e.length, lengths[i])), 0);
  candidates.sort((a, b) => discrepancy(a) - discrepancy(b));
  const order = candidates[0];
  for (const [i, e] of order.entries()) {
    const expected = lengths[i];
    need(close(e.length, expected), "按题给顺序，第 " + (i + 1) + " 根杆 " + caption(e) +
      " 应为 " + show(expected) + (input.unit || "") + "，端点实测 " + show(e.length) +
      (input.unit || "") + "。请逐段对应 " + lengths.map(show).join("、") + " 并核对交点两半径的顺序。");
    e.length = expected;
    e.source = "order";
    if (i === fixed) e.fixed = true;
  }
  return { order: order.map(e => e.index), lengths, ...(fixed !== undefined && { fixed }) };
}

export function prepareLinkage(input, question = "") {
  if (!input?.objects || input.chain || input.slider || input.span || input.balance || input.rolling) return;
  const q = text(question);
  const driver = input.controls?.find(c => c.key === input.driver);
  const sequence = orderedLengths(q, input.unit);
  const lines = input.objects.filter(o => ["rod", "line", "guide"].includes(o.type));
  const wholeChain = sequence && lines.length === sequence.lengths.length &&
    paths(lines, /闭合|闭环|四连杆/.test(q)).length > 0;
  const onlyRod = lines.filter(o => o.type === "rod").length === 1;
  const varyingSize = design.test(driver?.label) && !rigid.test(q) && !sequence;
  const links = input.objects.flatMap((o, index) => {
    const label = text(o.label);
    if (!(o.type === "rod" || (o.type === "line" || o.type === "guide") &&
      (wholeChain || fixedRole.test(label) || mechanical.test(q) && mechanical.test(label)))) return [];
    if (o.type !== "rod" && !wholeChain && !fixedRole.test(label) && depiction.test(label)) return [];
    if (!rigid.test(label) && (variable.test(label) || varyingSize || onlyRod && variable.test(q))) return [];
    return [{ index, from: o.from, to: o.to, label }];
  });
  if (!links.length) return;
  const model = stageCompiler(input), initial = model.frame().points;
  const controls = model.controls.filter(c => c !== model.driver && design.test(text(c.label))).map(c => c.key);
  const edges = links.map(e => {
    const length = distance(initial[e.from], initial[e.to]);
    need(length > 1e-10 && finite(length), caption(e) + " 的两端点重合，不能作为刚性杆。");
    return { ...e, length, source: "initial", fixed: fixedRole.test(e.label) || groundNamed(q, e) };
  });
  const ordered = bindOrder(input, q, model, initial, edges);
  if (input.assembly && /最短(?:的)?杆.{0,7}(?:主动|整周|整转|旋转|转动)/.test(q))
    need(close(input.assembly.a, Math.min(...input.assembly.lengths)),
      "题目指定最短杆作主动杆，请将 crank 设为与机架相邻的最短杆序号。");
  const anchors = calibration(q, new Set(edges.flatMap(e => [e.from, e.to])), initial, input.unit);
  for (const edge of edges) {
    const declared = declaredLength(q, edge, input.unit);
    if (declared !== undefined) {
      need(close(edge.length, declared), "题给 " + caption(edge) + " 长度为 " + show(declared) +
        (input.unit || "") + "，与端点实测 " + show(edge.length) + (input.unit || "") + " 不符。");
      edge.length = declared;
      edge.source = "endpoints";
    }
    const mark = labelledLength(edge, edges.length, input.unit, ordered?.lengths);
    if (mark !== undefined) need(close(edge.length, mark), caption(edge) + " 的杆长标注与端点实测不符。");
    edge.readings = namedReadings(input, edge);
    if (edge.fixed) edge.anchors = [initial[edge.from], initial[edge.to]];
  }
  return { version: 1, edges, controls, anchors, ...(ordered && { ordered }) };
}

// Length controls can change a design setting between trials. Compare
// motion with the same setting at the reference drive angle, never with
// a different design, and never use a live reading to define the length.
const models = new WeakMap();
function reference(input, shot) {
  const keys = input.linkage.controls;
  if (!keys.length || keys.every(key => input.controls.find(c => c.key === key)?.value === shot.vars[key])) return;
  if (!models.has(input)) models.set(input, stageCompiler(input));
  const model = models.get(input), state = { ...model.defaults };
  for (const key of keys) state[key] = shot.vars[key];
  return model.frame(state).points;
}

export function verifyLinkageFrame(input, shot) {
  const info = input?.linkage;
  if (input?.assembly) verifyAssembly(input, shot);
  if (!info) return;
  need(info.version === 1 && Array.isArray(info.edges) && info.edges.length > 0, "缺少可复核的杆件装配信息。");
  const baseline = reference(input, shot);
  for (const p of info.anchors)
    need(shot.points[p.id] && close(distance(p, shot.points[p.id]), 0), "固定铰点 " + p.id + " 在运动中改变了位置。");
  for (const e of info.edges) {
    const A = shot.points[e.from], B = shot.points[e.to];
    const geometry = input.objects[e.index];
    const name = caption(e);
    need(A && B && geometry?.from === e.from && geometry?.to === e.to, name + " 的绘图端点与装配信息不符。");
    const body = shot.objects.find(o => o.index === e.index);
    if (body || geometry.show == null)
      need(body?.type === geometry.type && body.refs[0] === e.from && body.refs[1] === e.to &&
        close(distance(body.nodes[0], A), 0, e.length) && close(distance(body.nodes[1], B), 0, e.length),
      name + " 的实际绘图位置与锚点不符。");
    const expected = baseline ? distance(baseline[e.from], baseline[e.to]) : e.length;
    const actual = distance(A, B);
    need(expected > 1e-10 && close(actual, expected), "刚性杆 " + name + " 在运动中应保持 " +
      show(expected) + (input.unit || "") + "，当前端点间距为 " + show(actual) + (input.unit || "") + "。");
    if (e.fixed) {
      const anchors = baseline ? [baseline[e.from], baseline[e.to]] : e.anchors;
      for (const [i, p] of [A, B].entries())
        need(close(distance(p, anchors[i]), 0, expected), "机架 " + name + " 的铰点移动，请核对固定端点。");
    }
    for (const { key, scale } of e.readings)
      need(close(shot.measurements[key] * scale, actual), "读数 " + key + " 与刚性杆 " + name + " 的实际长度不符。");
  }
}

const algebra = polynomialTools();
const degrees = rad => rad * 180 / Math.PI;
const radians = deg => deg * Math.PI / 180;
const labels = ["AB", "BC", "CD", "DA"];

// Compare sums and differences as decimal fractions, before converting to
// floating-point angles. A true collinear change point must not become a
// strict full turn through roundoff in e.g. 0.1 + 0.2.
function reach(a, b, c, d) {
  const { add, neg, decimal, number } = algebra;
  const minus = (x, y) => add(x, neg(y));
  const absolute = v => v[0] < 0n ? neg(v) : v;
  const [A, B, C, D] = [a, b, c, d].map(decimal);
  const lower = absolute(minus(A, D)), upper = add(A, D);
  const inside = absolute(minus(B, C)), outside = add(B, C);
  const first = minus(lower, inside)[0], last = minus(outside, upper)[0];
  const from = first < 0n ? inside : lower, to = last < 0n ? outside : upper;
  const [min, max, inner, outer, lo, hi] = [lower, upper, inside, outside, from, to].map(number);
  const ranges = "圆心距范围 [" + show(min) + ", " + show(max) + "]，两圆相交要求 [" +
    show(inner) + ", " + show(outer) + "]。";
  need(minus(to, from)[0] >= 0n, ranges + "两区间不相交，给定杆长不能装配。");
  // D²=(d-a)²+4ad sin²(θ/2). The half-angle form remains stable near
  // either tangency, including intervals that wrap through zero.
  const angle = length => degrees(2 * Math.atan2(
    Math.sqrt(Math.max(0, (length - min) * (length + min))),
    Math.sqrt(Math.max(0, (max - length) * (max + length))),
  ));
  const low = first >= 0n ? 0 : angle(lo);
  const high = last >= 0n ? 180 : angle(hi);
  need(minus(to, from)[0] !== 0n, ranges + "仅在 " + show(low) + "° 处共线，不能形成连续运动。");
  need(lo > 0, "0° 时两构造圆同心且等半径，交点不唯一。请提供通过重合位置的额外姿态约束或限定运动区间。");
  need(high - low > 1e-8 && (first >= 0n || low > 0) && (last >= 0n || high < 180),
    "有效角区太接近奇异位形，当前精度下不能可靠确定装配支路。");
  const fullTurn = first >= 0n && last >= 0n;
  const regular = first > 0n && last > 0n;
  const split = low > 0 && high < 180;
  const intervals = fullTurn ? [[0, 360]] : high === 180 ? [[low, 360 - low]] :
    [[low, high], [360 - high, 360 - low]];
  const span = !fullTurn && low === 0 ? [-high, high] : intervals[0];
  const tangent = new Set();
  if (first <= 0n) { tangent.add(low); if (low > 0) tangent.add(360 - low); }
  if (last <= 0n) { tangent.add(high); if (high < 180) tangent.add(360 - high); }
  return { min, max, inner, outer, lo, hi, low, high, intervals, span, fullTurn, regular, split,
    tangencies: [...tangent].sort((x, y) => x - y) };
}

function dimensions(raw) {
  need(raw && typeof raw === "object" && !Array.isArray(raw) &&
    Object.keys(raw).every(k => ["lengths", "fixed", "crank", "branch", "initial"].includes(k)),
  "linkage 仅接收杆长、固定杆序号、主动杆序号、装配支路和初角。");
  const { lengths, fixed, crank = fixed % 4 + 1, branch = 1 } = raw;
  need(Array.isArray(lengths) && lengths.length === 4 && lengths.every(l => finite(l) && l > 0),
    "请按闭合顺序给出四个正杆长。");
  need(Math.min(...lengths) >= 1e-6 && Math.max(...lengths) <= 1e8, "请统一长度单位，使铰点坐标能在作图精度内区分。");
  need([fixed, crank].every(i => Number.isInteger(i) && i >= 1 && i <= 4) &&
    Math.abs(fixed - crank) % 2 === 1, "固定杆与主动杆须为相邻的两根，序号从 1 到 4。");
  need(branch === 1 || branch === -1, "两圆交点支路 branch 只能选 1 或 -1。");
  const forward = crank === fixed % 4 + 1;
  const direction = forward ? 1 : -1;
  const vertex = i => "ABCD"[(crank - Number(forward) + i * direction + 4) % 4];
  const side = i => lengths[(crank - 1 + i * direction + 4) % 4];
  const [a, b, c, d] = [0, 1, 2, 3].map(side);
  const [O, P, Q, G] = [0, 1, 2, 3].map(vertex);
  return { lengths: [...lengths], fixed, crank, branch, a, b, c, d, O, P, Q, G };
}

function startingPose(assembly, initial) {
  const { fullTurn, split, span: [min, max] } = assembly;
  if (initial === undefined) return { angle: fullTurn ? 90 : (min + max) / 2, lobe: 0 };
  need(finite(initial) && initial >= 0 && initial <= 360, "初角 initial 必须是 0 至 360 的度数。");
  const lobe = Number(split && initial > 180);
  const angle = lobe ? 360 - initial : min < 0 && initial > 180 ? initial - 360 : initial;
  need(angle >= min - 1e-10 && angle <= max + 1e-10, "题给初角 " + initial + "° 不在可装配角区 " +
    assembly.intervals.map(([lo, hi]) => "[" + show(lo) + "°, " + show(hi) + "°]").join("、") + " 内。");
  return { angle: Math.max(min, Math.min(angle, max)), lobe };
}

function assemblyStops(assembly, unit, pose) {
  const { a, d, min, max, inner, outer, fullTurn, regular, split, span, tangencies } = assembly;
  const [start, end] = span;
  const fmt = n => Number(n.toPrecision(5));
  const condition = "圆心距范围 " + show(min) + "–" + show(max) + unit + "，两圆允许 " +
    show(inner) + "–" + show(outer) + unit + "。";
  const verdict = regular ? "全周均有两个交点，可整转。" : fullTurn ?
    "全周有解，存在共线奇异位形，不能据此保证平稳通过。" : "仅在可达角区能闭合，不能整转。";
  const stop = (v, lobe = 0) => {
    const theta = lobe ? 360 - v : v;
    const h = Math.hypot(d - a, 2 * Math.sqrt(a * d) * Math.sin(radians(theta) / 2));
    const contact = tangencies.some(t => close(t, (theta + 360) % 360));
    const role = contact ? close(h, inner) ? "内切" : "外切" :
      close(h, min) ? "最近" : close(h, max) ? "最远" : "相交";
    return { title: fmt(theta) + "° · " + role, set: { angle: v, ...(split && { lobe }) },
      note: "此时圆心距 " + fmt(h) + unit + "。" + condition + verdict +
        (split ? "两角区不连通，切换角区即重新装配。" : "") };
  };
  if (fullTurn) {
    const angles = [0, 90, 180, 270, 360];
    if (!angles.includes(pose.angle)) angles[pose.angle < 180 ? 1 : 3] = pose.angle;
    return angles.map(v => stop(v));
  }
  const middle = pose.angle > start && pose.angle < end ? pose.angle : (start + end) / 2;
  if (split) return [stop(start), stop(end), stop(end, 1), stop(start, 1), stop(middle, pose.lobe)]
    .sort((a, b) => a.set.lobe - b.set.lobe || (a.set.angle - b.set.angle) * (a.set.lobe ? -1 : 1));
  return [start, middle, end].map(v => stop(v));
}

export function compileLinkage(raw, unit = "") {
  const shape = dimensions(raw);
  const { a, b, c, d, O, P, Q, G, crank, fixed, branch } = shape;
  const assembly = { ...shape, ...reach(a, b, c, d) };
  const { split, span: [min, max], inner, outer } = assembly;
  const pose = startingPose(assembly, raw.initial);
  if (raw.initial !== undefined) assembly.initial = raw.initial;
  const controls = [{ key: "angle", label: split ? "主动杆与机架夹角" : "主动杆转角", unit: "°",
    min, max, value: pose.angle, step: Math.min(1, (max - min) / 100), discrete: false }];
  if (split) controls.push({ key: "lobe", label: "角区（0 上侧，1 下侧）", unit: "", min: 0,
    max: 1, step: 1, value: pose.lobe, discrete: true });
  const values = [{ key: "phi", expr: split ? "(1-2*lobe)*angle*pi/180" : "angle*pi/180" }];
  const points = [
    { id: O, x: 0, y: 0 }, { id: G, x: d, y: 0 },
    { id: P, center: O, radius: a, angle: "phi", drag: "angle" },
    { id: Q, meet: [P, G], radii: [b, c], side: branch },
  ];
  const objects = [
    { type: "circle", at: P, r: b, tone: "blue", label: P + Q + " 半径 " + show(b) + unit },
    { type: "circle", at: G, r: c, tone: "amber", label: Q + G + " 半径 " + show(c) + unit },
    { type: "guide", from: P, to: G, label: "圆心距", tone: "ink" },
    { type: "rod", from: O, to: G, label: "机架 " + labels[fixed - 1] + " " + show(d) + unit, tone: "mist" },
    { type: "rod", from: O, to: P, label: "主动杆 " + labels[crank - 1] + " " + show(a) + unit, tone: "jade" },
    { type: "rod", from: P, to: Q, tone: "blue" },
    { type: "rod", from: Q, to: G, tone: "amber" },
    ...[O, P, Q, G].map(at => ({ type: at === O || at === G ? "pin" : "point",
      at, label: at, tone: at === P ? "rose" : "ink" })),
  ];
  const readings = [
    { key: "rotation", label: "主动杆转角", unit: "°", expr: split ? "select(lobe-.5,360-angle,angle)" : "angle" },
    { key: "separation", label: "当前圆心距", unit, distance: [P, G] },
    { key: "nearest", label: "整周最小圆心距", unit, expr: assembly.min },
    { key: "farthest", label: "整周最大圆心距", unit, expr: assembly.max },
    { key: "inner", label: "两半径之差的绝对值", unit, expr: inner },
    { key: "outer", label: "两半径之和", unit, expr: outer },
  ];
  const checks = [{ label: "两圆内切下界", left: "separation", right: inner, op: "ge" },
    { label: "两圆外切上界", left: "separation", right: outer, op: "le" }];
  const input = { unit, driver: "angle", controls, values, points, objects, readings, checks,
    stops: assemblyStops(assembly, unit, pose), assembly };
  const model = stageCompiler(input);
  for (const s of input.stops) verifyAssembly(input, model.frame(s.set));
  return input;
}

// Recompute reachability from the four length declarations on deserialization.
// A sampled path by itself cannot justify a claim about a whole revolution.
const plans = new WeakMap();
function verifyAssembly(input, shot) {
  const plan = input.assembly;
  if (!plans.has(plan)) {
    const { lengths, fixed, crank, branch } = plan;
    const shape = dimensions({ lengths, fixed, crank, branch });
    const { a, b, c, d } = shape;
    plans.set(plan, { ...shape, ...reach(a, b, c, d) });
  }
  const expected = plans.get(plan);
  for (const [key, value] of Object.entries(expected))
    need(Array.isArray(value) ? JSON.stringify(value) === JSON.stringify(plan[key]) : value === plan[key],
      "整转判定或可达角区与给定杆长不符。");
  const knob = input.controls.find(c => c.key === "angle");
  need(knob?.min === expected.span[0] && knob.max === expected.span[1] &&
    (expected.split ? [0, 1].includes(shot.vars.lobe) : shot.vars.lobe == null),
    "主动杆控件未覆盖正确的可达角区。");
  const { O, P, Q, G, a, b, c, d, branch } = plan;
  const { angle, lobe } = shot.vars;
  const theta = radians(angle) * (lobe ? -1 : 1);
  const origin = shot.points[O], tip = shot.points[P], joint = shot.points[Q], end = shot.points[G];
  need(close(origin?.x, 0) && close(origin?.y, 0) && close(end?.x, d) && close(end?.y, 0),
    "机架的两个固定铰点与题设不符。");
  need(close(tip?.x, a * Math.cos(theta), a) && close(tip?.y, a * Math.sin(theta), a),
    "主动杆位置与相对机架的输入角不符。");
  const separation = Math.hypot(d - a, 2 * Math.sqrt(a * d) * Math.sin(theta / 2));
  const m = shot.measurements;
  need(close(separation, m.separation, a + d) && close(m.rotation, lobe ? 360 - angle : angle) &&
    close(m.nearest, Math.abs(a - d), d) && close(m.farthest, a + d) &&
    close(m.inner, Math.abs(b - c), b) && close(m.outer, b + c), "主动杆整周范围与两圆相交条件不符。");
  for (const [center, radius] of [[P, b], [G, c]]) {
    const circle = shot.objects.find(o => o.type === "circle" && o.refs[0] === center);
    need(circle && close(circle.r, radius) && close(distance(shot.points[center], joint), radius),
      "构造圆 " + center + " 的半径与相邻杆实长不符。");
  }
  const cross = (end.x - tip.x) * (joint.y - tip.y) - (end.y - tip.y) * (joint.x - tip.x);
  need(cross * branch >= -1e-8 * b * c, "连杆交点发生了装配支路翻转。");
}
