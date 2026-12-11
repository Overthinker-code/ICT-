import { solveSpatial } from "./spatial.mjs";
import { vec } from "./geometry.mjs";
import { canvasCue, lessonTargets } from "../shared/canvas-lesson.mjs";

const normalizeLabels = statement => statement.normalize("NFKC").replace(/([A-Z])\s*_\{?(\d)\}?/g, "$1$2");

export function bindSpatialConstraints(inputs, parameters, statement, allowDrag) {
  const points={...(inputs.points ?? {})};
  const names=new Map(Object.keys(points).map(name=>[name.normalize("NFKC").toUpperCase(),name]));
  const controls={...(inputs.controls ?? {})}, drag={...(inputs.drag ?? {})};
  const values={...(parameters ?? {})};
  const source=normalizeLabels(statement);
  for (const [,middle,a,b] of source.matchAll(/([A-Z]\d?)\s*(?:为|是)\s*([A-Z]\d?)([A-Z]\d?)\s*(?:的)?中点/g)) {
    if (new Set([middle,a,b]).size===3 && [middle,a,b].every(name=>names.has(name))) {
      points[names.get(middle)]={along:[names.get(a),names.get(b)],at:.5};
    }
  }
  for (const [, point, first, second] of source.matchAll(/(?:点\s*)?([A-Z]\d?)\s*在\s*(?:棱|线段)\s*([A-Z]\d?)([A-Z]\d?)\s*上/g)) {
    const moving = names.get(point), endpoints = [names.get(first), names.get(second)];
    const definition = points[moving], control = drag[moving], range = controls[control];
    if (!range || typeof control !== "string" || !Number.isFinite(values[control]) || definition?.at !== control ||
        !endpoints.every(name => definition.along?.includes(name))) continue;
    if (range.min === 0 && range.max === 1) continue;
    controls[control] = { ...range, label: point + " 沿 " + first + second + " 的位置比例", min: 0, max: 1 };
    values[control] = Math.max(0, Math.min(1, values[control]));
  }
  const segment=(a,b)=>[a,b].sort().join("–");
  const equalLengths=Array.from(source.matchAll(/([A-Z]\d?[A-Z]\d?(?:\s*=\s*[A-Z]\d?[A-Z]\d?)+)/g), ([chain]) =>
    chain.split("=").map(label=>segment(...label.trim().match(/[A-Z]\d?/g))));
  for (const [,a,center,b,c,vertex,d,angle] of source.matchAll(/∠\s*([A-Z]\d?)([A-Z]\d?)([A-Z]\d?)\s*=\s*∠\s*([A-Z]\d?)([A-Z]\d?)([A-Z]\d?)\s*=\s*(\d+(?:\.\d+)?)\s*°/g)) {
    if (center!==vertex) continue;
    const moving=[a,b].find(name=>[c,d].includes(name));
    const left=a===moving?b:a, right=c===moving?d:c;
    if (new Set([moving,center,left,right]).size!==4 || ![moving,center,left,right].every(name=>names.has(name))) continue;
    const reference=[left,right].find(name=>equalLengths.some(chain=>
      chain.includes(segment(center,moving)) && chain.includes(segment(center,name))));
    if (!reference || !(Number(angle)>0 && Number(angle)<180)) continue;
    const [point,from,first,second]=[moving,center,left,right].map(name=>names.get(name));
    let side=1;
    try {
      const {points:current}=solveSpatial({...inputs,points,faces:[],measures:[]},values);
      const offset=name=>vec.sub(current[name],current[from]);
      if (vec.dot(offset(point),vec.cross(offset(first),offset(second)))<0) side=-1;
    } catch {}
    points[point]={from,directions:[first,second],angles:[Number(angle),Number(angle)],lengthTo:names.get(reference),side};
  }
  const vectors=source.matchAll(/向量\s*([A-Z]\d?)([A-Z]\d?)\s*=\s*(?:向量\s*)?([A-Z]\d?)([A-Z]\d?)/g);
  for (const [,origin,end,tail,head] of vectors) {
    if (new Set([origin,end,tail,head]).size<3 || [origin,tail,head].includes(end) ||
        ![origin,end,tail,head].every(name=>names.has(name))) continue;
    const [from,to,a,b]=[origin,end,tail,head].map(name=>names.get(name));
    const prior=points[to];
    let factor = !Array.isArray(prior) && typeof prior?.factor === "string" && values[prior.factor] === 1
      && prior.from === from && prior.vector?.[0] === a && prior.vector?.[1] === b ? prior.factor : undefined;
    if (!factor && allowDrag && Object.keys(controls).length<8) {
      factor=to+"Ratio";
      if (!/^[A-Za-z][A-Za-z0-9_]{0,10}$/.test(factor)) factor="vectorRatio";
      while (Object.hasOwn(controls,factor)) factor+="a";
      controls[factor]={label:origin+end+" 的向量倍数",min:.2,max:1.8};
      values[factor]=1;
    }
    if (factor && allowDrag) drag[to]=factor;
    points[to]={from,vector:[a,b],factor:factor ?? 1};
  }
  const frustum=/三棱台\s*([A-Z]\d?)([A-Z]\d?)([A-Z]\d?)\s*[-−–—]\s*([A-Z]\d?)([A-Z]\d?)([A-Z]\d?)/.exec(source);
  if (frustum && frustum.slice(1).every(name=>names.has(name))) {
    const lower=frustum.slice(1,4).map(name=>names.get(name)), upper=frustum.slice(4,7).map(name=>names.get(name));
    const free=lower.findIndex(name=>Object.hasOwn(drag,name));
    if (free>=0) {
      const fixed=[0,1,2].filter(index=>index!==free);
      points[upper[free]]={from:lower[free],similar:[...fixed.map(index=>lower[index]),...fixed.map(index=>upper[index])]};
    }
  }
  return {inputs:{...inputs,points,controls,drag},parameters:values};
}

export function spatialAngleExtremum(inputs, parameters, statement, query) {
  if (!/初始.{0,16}(?:极值|最大|最小)/.test(query)) return parameters;
  const extremum=/所成.{0,5}角.{0,4}(最大|最小)/.exec(statement)?.[1];
  const controls=[...new Set(Object.values(inputs.drag ?? {}))];
  const measures=inputs.measures?.filter(item=>item.kind==="linePlaneAngle") ?? [];
  if (!extremum || controls.length!==1 || measures.length!==1) return parameters;
  const [control]=controls, field=inputs.controls?.[control];
  if (!(field?.max>field?.min) || !Number.isFinite(parameters[control])) return parameters;
  const valueAt = value => {
    try {
      const {values}=solveSpatial(inputs,{...parameters,[control]:value});
      return (extremum==="最大"?1:-1)*values.find(item=>item.key===measures[0].key).value;
    } catch { return -Infinity; }
  };
  const samples=Array.from({length:25},(_,i)=>field.min+(field.max-field.min)*i/24);
  const readings=samples.map(valueAt);
  const peak=readings.indexOf(Math.max(...readings));
  if (peak<=0 || peak>=samples.length-1 || !Number.isFinite(readings[peak-1]+readings[peak+1]) ||
      readings[peak]-Math.min(readings[peak-1],readings[peak+1])<1e-6) return parameters;
  let low=samples[peak-1], high=samples[peak+1];
  for (let i=0;i<35;i++) {
    const a=(2*low+high)/3, b=(low+2*high)/3;
    if (valueAt(a)<valueAt(b)) low=a;
    else high=b;
  }
  const value=(low+high)/2;
  return valueAt(value)>valueAt(parameters[control])+1e-8 ? {...parameters,[control]:value} : parameters;
}

const givenDihedral = /二面角\s*([A-Z]\d?)\s*[-−–—]\s*([A-Z]\d?)([A-Z]\d?)\s*[-−–—]\s*([A-Z]\d?)\s*(?:为|是|等于|=)\s*(\d+(?:\.\d+)?)\s*(?:°|度)/g;
const markedAngles = value => normalizeLabels(value).replaceAll("$", "").replace(/\^?\{?\\circ\}?/g, "°");

function dihedralPositions(inputs, parameters, measure, target) {
  const moving = measure.points.slice(2).filter(name => {
    const point = inputs.points[name];
    return point?.along && typeof point.at === "string" && point.at === inputs.drag?.[name];
  });
  if (moving.length !== 1) return null;
  const control = inputs.drag[moving[0]];
  const range = inputs.controls?.[control];
  if (!range || !Number.isFinite(parameters[control]) || !(range.max > range.min)) return null;
  const valuesAt = value => {
    try {
      const { values } = solveSpatial({ ...inputs, measures: [measure] }, { ...parameters, [control]: value });
      return values[0].value - target;
    } catch { return NaN; }
  };
  // Locate all crossings so a valid branch near the initially shown point wins.
  const steps = 40;
  const roots = [];
  let low = range.min;
  let previous = valuesAt(low);
  for (let index = 1; index <= steps; index++) {
    const high = range.min + (range.max - range.min) * index / steps;
    const next = valuesAt(high);
    if (index === 1 && Math.abs(previous) < 1e-8) roots.push(low);
    if (Math.abs(next) < 1e-8) roots.push(high);
    if (previous * next < 0) {
      let left = low, right = high;
      for (let i = 0; i < 30; i++) {
        const middle = (left + right) / 2;
        const error = valuesAt(middle);
        if (!Number.isFinite(error)) break;
        if (Math.sign(error) === Math.sign(previous)) left = middle;
        else right = middle;
      }
      const value = (left + right) / 2;
      if (Math.abs(valuesAt(value)) < 1e-5) roots.push(value);
    }
    previous = next;
    low = high;
  }
  roots.sort((a, b) => Math.abs(a - parameters[control]) - Math.abs(b - parameters[control]) || b - a);
  return { control, range, roots };
}

// Only directly stated line-to-line proof targets are used here. A three-point
// angle can be geometrically valid yet measure a different pair of lines.
export function spatialProofs(inputs, parameters, statement) {
  const known = new Map(Object.keys(inputs?.points || {}).map(name => [name.normalize("NFKC").toUpperCase(), name]));
  const measures = [...(Array.isArray(inputs?.measures) ? inputs.measures : [])];
  const normalized=markedAngles(statement).replaceAll("\\perp", "⊥").replaceAll("\\parallel", "∥");
  const uniqueMeasureKey = name => {
    while (Object.hasOwn(inputs.controls ?? {}, name) || measures.some(item => item?.key === name)) name += "a";
    return name;
  };
  const matches = normalized.matchAll(/(?:证明|验证)\s*[:：]?\s*(?:直线|线段)?([A-Z]\d?)([A-Z]\d?)\s*([⊥∥])\s*(?:直线|线段)?([A-Z]\d?)([A-Z]\d?)/g);
  const checks=[];
  for (const [,a,b,relation,c,d] of matches) {
    if (![a,b,c,d].every(name=>known.has(name))) continue;
    const fragments=[a+b,c+d], points=[a,b,c,d].map(name=>known.get(name));
    const duplicate = checks.some(({fragments:names})=>names.join("|")===fragments.join("|"));
    if (duplicate) continue;
    const at=measures.findIndex(item=>["angle","lineLineAngle"].includes(item?.kind) &&
      typeof item.label==="string" && fragments.every(line=>item.label.normalize("NFKC").includes(line)));
    const key=at>=0 ? measures[at].key : uniqueMeasureKey("proofLines"+checks.length);
    const measure={kind:"lineLineAngle",key,label:fragments.join(" 与 ")+" 的夹角",points};
    if (at<0) measures.push(measure);
    else measures[at]=measure;
    checks.push({key,relation,fragments});
  }
  let checkedTarget=false;
  let dihedralTarget;
  for (const [, c, a, b, d, angle] of normalized.matchAll(givenDihedral)) {
    const target = Number(angle);
    if (!(target > 0 && target < 180) || new Set([a, b, c, d]).size !== 4 || ![a, b, c, d].every(name => known.has(name))) continue;
    const points = [a, b, c, d].map(name => known.get(name));
    const at = measures.findIndex(item => item?.kind === "dihedral" &&
      points.every(name => Array.isArray(item.points) && item.points.includes(name)));
    const key = at >= 0 ? measures[at].key : uniqueMeasureKey("givenDihedral");
    const measure = { kind: "dihedral", key, label: "二面角 " + c + "-" + a + b + "-" + d, points };
    if (at < 0) measures.push(measure);
    else measures[at] = measure;
    dihedralTarget = { measure, target };
    checkedTarget = true;
  }
  for (const [,c,a,b,d] of normalized.matchAll(/二面角\s*([A-Z]\d?)\s*[-−–—]\s*([A-Z]\d?)([A-Z]\d?)\s*[-−–—]\s*([A-Z]\d?)\s*(?:的)?\s*正弦/g)) {
    if (![a,b,c,d].every(name=>known.has(name))) continue;
    const points=[a,b,c,d].map(name=>known.get(name));
    const at=measures.findIndex(item=>
      ["dihedralSin","planeAngleSin"].includes(item?.kind) &&
      points.every(name=>Array.isArray(item.points) && item.points.includes(name)));
    const key=at>=0 ? measures[at].key : uniqueMeasureKey("dihedralSine");
    const measure={kind:"dihedralSin",key,label:"二面角 "+c+"-"+a+b+"-"+d+" 的正弦",points};
    if (at<0) measures.push(measure);
    else measures[at]=measure;
    checkedTarget=true;
  }
  for (const [,a,b,c,d,e] of normalized.matchAll(/([A-Z]\d?)([A-Z]\d?)\s*(?:与|和平面|和)\s*(?:平面)?\s*([A-Z]\d?)([A-Z]\d?)([A-Z]\d?)\s*(?:所成|夹角|线面角)/g)) {
    if (![a,b,c,d,e].every(name=>known.has(name))) continue;
    const points=[a,b,c,d,e].map(name=>known.get(name));
    const at=measures.findIndex(item=>item?.kind==="linePlaneAngle" && Array.isArray(item.points) &&
      points.slice(0,2).every(name=>item.points.slice(0,2).includes(name)));
    if (at<0) continue;
    checkedTarget=true;
    measures[at]={...measures[at],points,label:a+b+" 与平面 "+c+d+e+" 的线面角"};
  }
  if (!checks.length && !checkedTarget) return { inputs };
  const checked={...inputs,measures};
  try {
    const {values}=solveSpatial(checked,parameters??{});
    for (const {key,relation,fragments} of checks) {
      const observed=values.find(item=>item.key===key).value, expected=relation==="⊥"?90:0;
      if (Math.abs(observed-expected)>1e-4) return { error:`原题要求证明 ${fragments.join(relation)}，当前构造的两直线夹角为 ${Number(observed.toFixed(4))}°。请按原题约束重新核对参与证明的点。` };
    }
  } catch (error) { return { error:error.message }; }
  const fitted = dihedralTarget && dihedralPositions(checked, parameters, dihedralTarget.measure, dihedralTarget.target);
  return { inputs: checked, ...(fitted?.roots.length && { parameters: { ...parameters, [fitted.control]: fitted.roots[0] } }) };
}

// Coordinates inferred from a frustum's similarity are usable when the
// supplied geometry itself passes the parallelism and scale checks.
export function resolvedFrustumNotes(source, inputs, parameters) {
  const notes=source?.uncertainties;
  if (!notes?.length || !Array.isArray(inputs?.measures) || !inputs.measures.some(item=>item?.kind==="frustumVolume")) return source;
  const remaining=notes.filter(note=> !(/(?:具体位置|位置|坐标).{0,12}未(?:直接)?标注|(?:未|没有)(?:直接)?标(?:注|出).{0,10}(?:位置|坐标)/.test(note) &&
    /按.{0,14}(?:棱台|底面).{0,10}相似|按.{0,16}(?:相似|位似)(?:比|约束)/.test(note) && /缩放|确定|求出|得到/.test(note) &&
    !/看不清|模糊|无法辨认|矛盾|连接点不清|不确定是否/.test(note)));
  if (remaining.length===notes.length) return source;
  try { solveSpatial(inputs,parameters ?? {}); }
  catch { return source; }
  return {...source,uncertainties:remaining};
}

// Only assemble the complete proof when the source names both the parallel
// lines and the distance to find, and the canvas independently verifies them.
export function verifiedDihedralExplanation(scene, statement, result) {
  const source = markedAngles(statement).replaceAll("\\parallel", "∥");
  const angle = [...new Set([...source.matchAll(givenDihedral)].map(match => JSON.stringify(match.slice(1))))];
  const parallel = /证明\s*[:：]?\s*([A-Z]\d?)([A-Z]\d?)\s*∥\s*([A-Z]\d?)([A-Z]\d?)/.exec(source);
  const length = /求\s*(?:线段\s*)?([A-Z]\d?)([A-Z]\d?)(?:\s*的长度)?(?=[。？？，；.)\s]|$)/.exec(source);
  if (angle.length !== 1 || !parallel || !length || /[（(]\s*[3-9]\s*[)）]/.test(source)) return;
  const [c, a, b, d, target] = JSON.parse(angle[0]);
  const names = new Map(Object.keys(result.points).map(key => [normalizeLabels(key).toUpperCase(), key]));
  const [axis1, axis2, side1, side2] = [a, b, c, d].map(name => names.get(name));
  const [f, g, h, i] = parallel.slice(1).map(name => names.get(name));
  const [k, l] = length.slice(1).map(name => names.get(name));
  const distanceEndpoints = [k, l];
  const controls = scene.inputs.measures;
  const measure = controls.find(item => item.kind === "dihedral" && item.points.join("|") === [axis1, axis2, side1, side2].join("|"));
  const distance = controls.find(item => item.kind === "distance" && distanceEndpoints.every(key => item.points.includes(key)));
  const proof = controls.find(item => item.kind === "lineLineAngle" && item.points.join("|") === [f, g, h, i].join("|"));
  if (!measure || !distance || !proof || Math.abs(result.measurements[measure.key] - Number(target)) > 1e-5 ||
      !(result.measurements[proof.key] < 1e-5)) return;

  const options = dihedralPositions(scene.inputs, scene.parameters, measure, Number(target));
  if (!options?.roots.length) return;
  const { control, range, roots } = options;
  const moving = [side1, side2].find(name => scene.inputs.drag[name] === control);
  const fixed = moving === side1 ? side2 : side1;
  const ends = scene.inputs.points[moving].along;
  const pointAt = t => solveSpatial(scene.inputs, { ...scene.parameters, [control]: t });
  let endpoints;
  try { endpoints = [pointAt(range.min).points, pointAt(range.max).points]; } catch { return; }
  const constant = [axis1, axis2, fixed, ...ends, f, g, h, i].every(key =>
    vec.norm(vec.sub(endpoints[0][key], endpoints[1][key])) < 1e-8);
  if (!constant || range.min !== 0 || range.max !== 1 || !distanceEndpoints.includes(moving)) return;
  const distanceAt = root => pointAt(root).values.find(item => item.key === distance.key).value;
  const span = result.measurements[distance.key];
  if (roots.some(root => Math.abs(distanceAt(root) - span) > 1e-6)) return;

  const p = result.points;
  const axis = vec.sub(p[axis2], p[axis1]);
  const offset = vec.sub(p[ends[0]], p[axis1]);
  const step = vec.sub(p[ends[1]], p[ends[0]]);
  const fixedOffset = vec.sub(p[fixed], p[axis1]);
  const tex = name => normalizeLabels(name).replace(/([A-Z])(\d+)/g, "$1_{$2}");
  const scalar = n => Number(n.toFixed(6)).toString();
  const tuple = numbers => "(" + numbers.map(scalar).join(",") + ")";
  const arrow = (from, to) => "\\overrightarrow{" + tex(from) + tex(to) + "}";
  const targets = lessonTargets(scene);
  const show = key => canvasCue(targets.find(item => item.action.key === key).id);
  return [
    show(proof.key) + "**（1）证明两直线平行。** 在画布坐标系下，方向向量 $" + arrow(f, g) + "=" + tuple(vec.sub(p[g], p[f])) +
      "$，$" + arrow(h, i) + "=" + tuple(vec.sub(p[i], p[h])) + "$。这两个非零向量成比例，所以原题两直线平行。",
    show(measure.key) + "**（2）用共棱的垂直投影计算二面角。** 设动点 $" + tex(moving) + "$ 从 $" + tex(ends[0]) +
      "$ 到 $" + tex(ends[1]) + "$ 的比例为 $t\\in[0,1]$。以 $" + tex(axis1) + "$ 为起点，共棱方向 $s=" + tuple(axis) +
      "$，指向动点的向量 $p(t)=" + tuple(offset) + "+t" + tuple(step) + "$，指向另一侧的向量 $q=" + tuple(fixedOffset) + "$。",
    "把两个向量投影到垂直于共棱的平面。设 $u=p(t)-\\frac{p(t)\\cdot s}{s\\cdot s}s$，$v=q-\\frac{q\\cdot s}{s\\cdot s}s$，则方向角满足",
    "$$u\\cdot v=\\cos(" + target + "^\\circ)\\,\\lVert u\\rVert\\lVert v\\rVert.$$",
    "代入上述向量，平方解方程，再用原式核对内积符号，在线段范围内得到 $t=" +
      roots.slice().sort((x, y) => x - y).map(scalar).join("\\quad\\text{或}\\quad ") + "$。",
    show(distance.key) + "把动点坐标代入两点距离公式，得到 $" + tex(k) + tex(l) + "=" + scalar(span) +
      "$。拖动动点可以同时查看角度与线段长度，恢复题设可回到满足角度条件的位置。",
  ].join("\n\n");
}
