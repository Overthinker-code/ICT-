import { solveSpatial } from "./spatial.mjs";
import { vec } from "./geometry.mjs";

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

// Only directly stated line-to-line proof targets are used here. A three-point
// angle can be geometrically valid yet measure a different pair of lines.
export function spatialProofs(inputs, parameters, statement) {
  const known = new Map(Object.keys(inputs?.points || {}).map(name => [name.normalize("NFKC").toUpperCase(), name]));
  const measures = [...(Array.isArray(inputs?.measures) ? inputs.measures : [])];
  const normalized=normalizeLabels(statement).replaceAll("\\perp", "⊥").replaceAll("\\parallel", "∥");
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
  return {inputs:checked};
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
