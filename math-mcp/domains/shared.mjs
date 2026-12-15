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
  function closedLoops(segments){
  const adj=new Map();
  for(const {from,to} of segments)for(const [a,b] of [[from,to],[to,from]]){
    if(!adj.has(a))adj.set(a,new Set());
    adj.get(a).add(b);
  }
  const paths=[],seen=new Set();
  for(const k of adj.keys()){
    if(seen.has(k))continue;
    let v=k,prev,loop=[];
    while(!seen.has(v)&&adj.get(v)?.size===2){
      seen.add(v);loop.push(v);
      const next=[...adj.get(v)].find(n=>n!==prev);prev=v;v=next;
    }
    if(v===k&&loop.length>=3)paths.push(loop);
  }
  return paths;
}
  // Only compare terms with a declared common total. Do not put unrelated
  // readings (such as probability and distance) on the same bar scale.
  function additiveGroup(readings) {
    const families=[
      [/次品|不良品/,/总数|总量|合计|总件数/,/数|件/,/概率|比例|率|占比/],
      [/质量|用量|重量/,/总质量|总重量|总用量/,/质量|用量|重量/,/百分比|浓度|比率/],
      [/时间|用时/,/总时间|总用时|往返时间/,/去程|回程|返程|逆流|顺流/,/节省|增加|减少|差额/]
    ];
    for(const [topic,total,part,exclude] of families){
      const set=readings.filter(r=>topic.test(r.label)&&!exclude.test(r.label));
      const totals=set.filter(r=>total.test(r.label));
      const parts=set.filter(r=>part.test(r.label)&&!total.test(r.label));
      if(totals.length!==1||parts.length!==2)continue;
      const units=set.map(r=>r.label.match(/千克|公斤|kg|克|毫秒|小时|分钟|秒|每万件|每千件|每百件/i)?.[0]).filter(Boolean);
      if(new Set(units).size>1)continue;
      return {parts,total:totals[0]};
    }
  }
  return {additiveGroup,closedLoops,palette,format,field,integer,readParams,reading,line,marker,plot,assertKeys,listNumbers,compactIntervals,reduced,rng};
}
