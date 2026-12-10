// Kept self-contained so that exactly the same arithmetic can run in the offline iframe.
export function domainUtilities() {
  const palette = { mint:"#95ebbf", amber:"#ffcb82", blue:"#8cc3ff", rose:"#efa1bf", dim:"#91a69c", grid:"#31483e" };
  function format(x) {
    if (!Number.isFinite(x)) return "—";
    if (x !== 0 && Math.abs(x) < 0.0001) return x.toExponential(2);
    return Number(x.toFixed(5)).toString();
  }
  function field(label, min, max, step, initial) {
    return { label, min, max, step, ...(initial === undefined ? {} : {initial}) };
  }
  function readParams(spec, provided) {
    for (const key of Object.keys(provided)) {
      if (!Object.hasOwn(spec,key)) throw Error("此场景没有参数 "+key+"，请核对量名。");
    }
    const p = {};
    for (const [k,s] of Object.entries(spec)) {
      const v = provided[k] ?? s.initial;
      if (v === undefined) throw Error("请给出"+s.label+"。");
      if (!Number.isFinite(v) || v<s.min || v>s.max || (s.integer && !Number.isInteger(v))) {
        throw Error(s.label+"应在 "+s.min+" 到 "+s.max+" 之间"+(s.integer?"，并取整数。":"。"));
      }
      p[k] = v;
    }
    return p;
  }
  function integer(label,min,max,initial) { return {...field(label,min,max,1,initial),integer:true}; }
  function reading(key,label,value,unit="") {return {key,label,value,unit};}
  function line(points,color="mint",style={}) {return {points,color,...style};}
  function marker(x,y,label,style={}) {return {x,y,label,...style};}
  function plot(bounds,series=[],markers=[],extra={}) {return {kind:"plot",bounds,series,markers,...extra};}
  function assertKeys(o,keys) {
    if (!o || typeof o!=="object" || Array.isArray(o)) throw Error("请将对象和已知条件放在 inputs 对象中。");
    const bad=Object.keys(o).find(k=>!keys.includes(k));if(bad) throw Error("此题型尚未接收条件 "+bad+"，请确认题意。");
  }
  function listNumbers(values,name,max=9) {
    if (!Array.isArray(values)||!values.length||values.length>max||values.some(x=>!Number.isFinite(x)||Math.abs(x)>1e6)) {
      throw Error("请给出"+name+"的完整数值列表（最多 "+max+" 个）。");
    }
    return values;
  }
  function compactIntervals(intervals) {
    return intervals.map(({lo,hi,lClosed,rClosed})=>{
      if(lo===hi) return "{"+format(lo)+"}";
      return (lClosed?"[":"(")+(Number.isFinite(lo)?format(lo):"−∞")+", "+(Number.isFinite(hi)?format(hi):"+∞")+(rClosed?"]":")");
    }).join(" ∪ ")||"∅";
  }
  function gcd(a,b){while(b){[a,b]=[b,a%b];}return a;}
  function reduced(a,b){const d=gcd(a,b);return a/d+"/"+b/d;}
  function rng(seed) {
    let s=seed>>>0;
    return (n)=>{s=(Math.imul(1664525,s)+1013904223)>>>0;return Math.floor(s*n/4294967296);};
  }
  return {palette,format,field,integer,readParams,reading,line,marker,plot,assertKeys,listNumbers,compactIntervals,reduced,rng};
}
