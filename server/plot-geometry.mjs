import { scalarCompiler } from "../math-mcp/scalar-expression.mjs";
import { fail } from "./experiment-rules.mjs";
import { affineCoefficients, axisSamples, criticalStates, jointSamples, polynomialRange, tokensOf } from "./plot-domain.mjs";

const finite=Number.isFinite;
const pointRole=/波腹|波节|波峰|波谷|峰值点|最低点|最高点|极大值点|极小值点|拐点|驻点|过零点|零点|曲线上|图像上|函数图象上|on(?:the)?curve/i;
const extremum=/波腹|波峰|波谷|峰值点|极大值点|极小值点/;
const bounded=(v,min,max)=>finite(v)&&v>=min-1e-9&&v<=max+1e-9;
const close=(a,b)=>finite(a)&&finite(b)&&Math.abs(a-b)<=1e-6*Math.max(1,Math.abs(a),Math.abs(b));
const parameter=t=>t==="t"||t==="x";
const identity=curve=>parameter(String(curve.x??"t").trim());
const extent=(curve,window)=>[curve.min??window[0],curve.max??window[1]];
const defaultWindow=[-8,8,-6,6];
export const closeUp=spec=>/局部放大|放大镜|截取|局部视图|细节放大|zoom/i.test(spec.title??"");

// Only a field that explicitly names *both* states is a switch. A keyboard
// increment of one alone never takes away continuous dragging or typed input.
function switches(controls) {
  return Object.entries(controls).filter(([,f])=>{
    if(!Number.isInteger(f.min)||!Number.isInteger(f.max)||f.max-f.min!==1||f.step!==1)return false;
    const options=[...String(f.label??"").normalize("NFKC").matchAll(/(?:^|[^\d.])(-?\d+)\s*(?:=|:|表示|代表)\s*([^,;，；、()]+)/g)];
    const names=[f.min,f.max].map(n=>options.find(m=>Number(m[1])===n)?.[2].trim());
    return options.length===2&&names.every(Boolean)&&names[0]!==names[1];
  });
}

function makeDiscrete(spec,fields) {
  for(const [key,{min,max}] of fields){
    const expression="floor("+key+"+0.5)";
    const replace=value=>{
      if(typeof value!=="string"||!tokensOf(value).includes(key))return value;
      const result=value.split(expression).map(part=>part.replace(/[A-Za-z][A-Za-z0-9_]*/g,
        name=>name===key?expression:name)).join(expression);
      if(result.length>220)fail("selector","请精简离散状态 "+min+"、"+max+" 的坐标公式。");
      return result;
    };
    for(const point of spec.points??[]){
      for(const axis of ["x","y","at"])if(axis in point)point[axis]=replace(point[axis]);
      for(const drag of ["dragX","dragY"])if(point[drag]===key)delete point[drag];
    }
    for(const path of spec.curves??[]){
      if("x" in path)path.x=replace(path.x);
      path.y=replace(path.y);
    }
    for(const m of spec.readings??[])m.expression=replace(m.expression);
  }
}

function validateParameter(at,limits,controls,initial,compile,label,assertions) {
  const value=compile(at);
  const expressions=[at,...assertions.flatMap(a=>[a.authored,a.derived])];
  const keys=new Set(expressions.flatMap(tokensOf));
  const entries=Object.entries(controls).filter(([key])=>keys.has(key));
  const check=p=>{
    const t=value(p);
    if(!bounded(t,...limits))fail("curve-point","标志点 "+label+" 的参数超出曲线区间，请核对 at 和曲线范围。");
    for(const {axis,read,expected} of assertions)if(!close(read(p),expected(p)))
      fail("curve-point","点 "+label+" 的 "+axis+" 与声明的曲线坐标冲突。使用 curve 和 at 时可省略手填坐标。");
  };
  check(initial);
  for(const [key,field] of entries){
    const exact=polynomialRange(at,key,field,initial);
    const tests=assertions.length?axisSamples(field,entries.length):exact?.points??axisSamples(field,entries.length);
    for(const v of tests)check({...initial,[key]:v});
  }
  for(const state of jointSamples(entries,initial).states)check({...initial,...state});
  if(entries.length>=2||assertions.length)for(const state of criticalStates(expressions,entries,initial))check(state);
}

// A point may be authored by naming a curve and its parameter. Lower this
// to the established scalar language, so the offline canvas, status reader,
// and replay use exactly the same parametric path without runtime eval.
function substitute(expression,at,compile){
  const source=String(expression).trim();
  if(parameter(source))return at;
  if(!tokensOf(source).some(parameter))return expression;
  const raw=tokensOf(source).map(t=>parameter(t)?"("+at+")":t).join("");
  compile(raw);
  return raw;
}

function lowerPoint(point,spec,initial,compile){
  if(point.curve===undefined&&point.at===undefined)return;
  const options=(spec.curves??[]).filter(c=>c.label===point.curve);
  if(typeof point.curve!=="string"||options.length!==1||point.at===undefined)
    fail("curve-point","标志点 "+point.label+" 需要唯一的曲线原名 curve 和曲线参数 at。");
  const curve=options[0],at=point.at,assertions=[];
  for(const axis of ["x","y"]){
    const expression=substitute(curve[axis]??(axis==="x"?"t":undefined),at,compile);
    if(point[axis]!==undefined)assertions.push({axis,authored:point[axis],derived:expression,
      read:compile(point[axis]),expected:compile(expression)});
    point[axis]=expression;
  }
  validateParameter(at,extent(curve,spec.window??defaultWindow),spec.controls??{},initial,compile,point.label,assertions);
  delete point.curve;
  delete point.at;
}

// Recover the common parameter from the exact expressions produced by
// lowerPoint. In particular, an existing named locus may be traversed
// backwards or along a subinterval. Never replace it by a shorter curve
// just because the point also has the conventional label "P".
export function boundParameter(curve,point){
  const xy=[curve.x??"t",curve.y].map(tokensOf);
  const pt=[point.x,point.y].map(tokensOf);
  const axis=xy.findIndex(tokens=>tokens.some(parameter));
  if(axis<0)return;
  const start=xy[axis].findIndex(parameter);
  let at;
  if(xy[axis].length===1)at=pt[axis].join("");
  else if(pt[axis][start]==="("){
    let depth=1,i=start+1;
    while(i<pt[axis].length&&depth){
      const token=pt[axis][i++];
      if(token==="(")depth++;
      if(token===")")depth--;
    }
    if(depth===0)at=pt[axis].slice(start+1,i-1).join("");
  }
  if(!at)return;
  if(xy.every((tokens,i)=>(tokens.length===1&&parameter(tokens[0])?at:
      tokens.map(t=>parameter(t)?"("+at+")":t).join(""))===pt[i].join("")))return at;
}

function markerClaims(spec){
  const {points=[],curves=[]}=spec;
  if(!curves.length)return [];
  const indexed=points.map(pt=>{
    const label=String(pt.label??"").replace(/\s+/g,"");
    // A number inside a coordinate, e.g. x=2L/3, is not a curve index.
    const circled=label.match(/^[①-⑫]/)?.[0];
    const explicit=label.match(/^(?:第|曲线)(\d+)(?:条|幅|组|线|[.、:：])/);
    return circled?circled.charCodeAt(0)-"①".charCodeAt(0):explicit?Number(explicit[1])-1:undefined;
  });
  const groups=new Set(indexed.filter(i=>i!==undefined));
  const numbered=groups.size===curves.length&&curves.every((_,i)=>groups.has(i));
  const claims=[];
  for(const [id,point] of points.entries()){
    const label=String(point.label??"").replace(/\s+/g,"");
    if(!pointRole.test(label)||/轴上投影|投影点|示意位置|标签|范围外/.test(label))continue;
    const named=curves.flatMap((c,i)=>typeof c.label==="string"&&c.label.length>1&&
      label.includes(c.label.replace(/\s+/g,""))?[i]:[]);
    const index=named.length===1?named[0]:curves.length===1?0:numbered?indexed[id]:undefined;
    const curve=curves[index];
    if(!curve||!identity(curve))continue;
    claims.push({point,curve,index,id});
  }
  return claims;
}

function stationary(read,p,x,min,max){
  const h=(max-min)*1e-5;
  const a=Math.max(min,x-h),b=Math.min(max,x+h);
  const y=read(p,x),left=read(p,a),right=read(p,b);
  let second=Math.abs((left-y)+(right-y));
  if(![y,left,right].every(finite)||!(b>a))return false;
  // Use second-order one-sided differences at a curve endpoint.
  let slope=right-left;
  if(a===x){
    const next=read(p,x+2*h);
    slope=-3*y+4*right-next;
    second=Math.abs(y-2*right+next);
  }
  if(b===x){
    const next=read(p,x-2*h);
    slope=3*y-4*left+next;
    second=Math.abs(y-2*left+next);
  }
  return Math.abs(slope)<=Math.max(2*second,1e-9*Math.max(1,Math.abs(y)));
}

// For a single harmonic, a vertical plotting offset is immaterial. In
// particular the ordinate of a node need not be zero on a stacked graph.
// Recognise only affine combinations of one sine or cosine, not a product
// of two waves or an arbitrary expression that happens to contain one.
function harmonic(curve,compile){
  const tokens=tokensOf(curve.y);
  const fn=tokens.findIndex(k=>k==="sin"||k==="cos");
  if(fn<0||tokens[fn+1]!=="(")return;
  let depth=0,end=fn+1;
  for(;end<tokens.length;end++){
    if(tokens[end]==="(")depth++;
    if(tokens[end]===")"&&--depth===0)break;
  }
  const outside=[...tokens.slice(0,fn),"component",...tokens.slice(end+1)];
  if(outside.some(parameter))return;
  const scale=affineCoefficients(outside.join(""),["component"]);
  if(!scale?.slope)return;
  const phase=compile(tokens.slice(fn+2,end).join(""),true);
  const wave=tokens[fn]==="sin"?Math.sin:Math.cos;
  return (p,x)=>wave(phase(p,x));
}

function checkRole(point,read,component,p,x,y,min,max){
  const label=point.label;
  if(/零点/.test(label)&&!close(y,0))
    fail("curve-point","标志点 "+label+" 的纵坐标不为零。");
  if(/波节/.test(label)&&component&&Math.abs(component(p,x))>1e-5)
    fail("curve-point","标志点 "+label+" 并非波节，请核对曲线相位。");
  if(extremum.test(label)||/驻点/.test(label)){
    if(!stationary(read,p,x,min,max))
      fail("curve-point","标志点 "+label+" 处曲线仍有斜率，请核对极值点的位置。");
    if(/波腹/.test(label)&&component&&Math.abs(Math.abs(component(p,x))-1)>1e-5)
      fail("curve-point","标志点 "+label+" 并非波腹，请核对曲线相位。");
    const sign=/波峰|极大值点/.test(label)?1:/波谷|极小值点/.test(label)?-1:0;
    const d=(max-min)*.001;
    if(sign&&[Math.max(min,x-d),Math.min(max,x+d)].some(t=>sign*(read(p,t)-y)>1e-9))
      fail("curve-point","曲线在 "+label+" 的局部增减方向与标记不符。");
  }
}

function alignMarkers(spec,initial,compile){
  const claims=markerClaims(spec);
  for(const {point,curve,index} of claims){
    const [min,max]=extent(curve,spec.window??defaultWindow);
    const x=compile(point.x)(initial),y=compile(point.y)(initial),read=compile(curve.y,true);
    if(!bounded(x,min,max)||!finite(y)||close(read(initial,x),y))continue;
    // A literal ordinate alone is weak evidence. Only move it when the
    // named graph is corroborated by another mark and the role is valid.
    if(typeof point.y!=="number"||!finite(read(initial,x))||
        /[yY]\s*[=＝]|坐标给定/.test(point.label)||
        extremum.test(point.label)&&!stationary(read,initial,x,min,max))continue;
    const confirmed=claims.some(other=>{
      if(other.point===point||other.index!==index)return false;
      const u=compile(other.point.x)(initial),v=compile(other.point.y)(initial);
      return bounded(u,min,max)&&!close(u,x)&&close(read(initial,u),v);
    });
    if(!confirmed)continue;
    const derived=substitute(curve.y,point.x,compile);
    point.y=tokensOf(derived).some(k=>Object.hasOwn(spec.controls??{},k))?derived:read(initial,x);
  }
}

// A complete, finite closed path should not lose its lower arc simply
// because the supplied viewport only considered labelled points. Preserve
// an intentional close-up and never rescale to include an asymptote.
function includeClosedPaths(spec,p,compile){
  if(!Array.isArray(spec.window)||spec.window.length!==4||!spec.window.every(finite)||closeUp(spec))return;
  for(const curve of spec.curves??[]){
    if(identity(curve)||!finite(curve.min)||!finite(curve.max))continue;
    const x=compile(curve.x,true),y=compile(curve.y,true);
    const values=Array.from({length:129},(_,i)=>{
      const t=curve.min+(curve.max-curve.min)*i/128;
      return [x(p,t),y(p,t)];
    });
    if(values.some(a=>!a.every(finite)))continue;
    const boxes=[0,1].map(i=>{
      const data=values.map(a=>a[i]);
      return [Math.min(...data),Math.max(...data)];
    });
    if(!boxes.every(([a,b],i)=>b-a>1e-8&&Math.abs(values[0][i]-values.at(-1)[i])<(b-a)*1e-5))continue;
    for(const [i,[a,b]] of boxes.entries()){
      const j=i*2,lo=spec.window[j],hi=spec.window[j+1],span=hi-lo;
      if(!(span>0)||a<lo-span||b>hi+span)continue;
      const pad=(b-a)*.05;
      if(a<lo-1e-8*span)spec.window[j]=a-pad;
      if(b>hi+1e-8*span)spec.window[j+1]=b+pad;
    }
  }
}

export function prepareGeometry(spec,initial) {
  const controls=spec.controls??{},compile=scalarCompiler(controls);
  makeDiscrete(spec,switches(controls));
  for(const pt of spec.points??[])lowerPoint(pt,spec,initial,compile);
  alignMarkers(spec,initial,compile);
  includeClosedPaths(spec,initial,compile);
}

// Independent replay uses the curve, not the lowered point expression.
// It also checks arbitrary typed values between two selector positions.
export function plotGeometryRules(spec,compile) {
  const rules=[];
  for(const {point,curve} of markerClaims(spec)){
    const [min,max]=extent(curve,spec.window??defaultWindow);
    const read=compile(curve.y,true),component=harmonic(curve,compile);
    rules.push({name:"曲线标志点",check(coords,m,p){
      const [x,y]=coords.get(point.label);
      if(!bounded(x,min,max)||!close(read(p,x),y))
        fail("curve-point","标志点 "+point.label+" 不在曲线 "+(curve.label??"")+" 上，请用相同参数计算坐标。");
      checkRole(point,read,component,p,x,y,min,max);
    }});
  }
  for(const [key] of switches(spec.controls??{})){
    const points=(spec.points??[]).filter(pt=>[pt.x,pt.y].some(e=>tokensOf(e).includes(key)))
      .map(pt=>[pt.label,compile(pt.x),compile(pt.y)]);
    const metrics=(spec.readings??[]).filter(r=>tokensOf(r.expression).includes(key))
      .map(r=>[r.key,compile(r.expression)]);
    if(!points.length&&!metrics.length)continue;
    rules.push({name:"离散位置切换",check(coords,m,p){
      const state={...p,[key]:Math.round(p[key])};
      const valid=points.every(([id,x,y])=>close(coords.get(id)[0],x(state))&&close(coords.get(id)[1],y(state)))&&
        metrics.every(([id,evaluate])=>close(m[id],evaluate(state)));
      if(!valid)fail("selector","控件 "+key+" 指定的是两个独立状态，请勿在不同位置之间直线过渡。");
    }});
  }
  return rules;
}
