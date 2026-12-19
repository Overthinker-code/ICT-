import { scalarCompiler } from "../math-mcp/scalar-expression.mjs";
import { fail } from "./experiment-rules.mjs";
import { affineCoefficients, tokensOf } from "./plot-domain.mjs";

const clock=/时间|时刻|历时|分钟|小时|秒钟|\btime\b/i;
const event=/装满|加满|注满|充满|耗尽|用完|排空|放空|到达终点|完工|完成|结束|终止|终点|饱和|filled|finish|completion|empty/i;
const instant=/时间|时刻|历时|用时|分钟|小时|秒|[(（/]\s*(?:s|min|h)\b|\btime\b/i;
const ceiling=/上限|容量|最高限|最大容积|capacity|upper limit/i;
const floor=/下限|最低限|lower limit/i;
const unbounded=/溢出|溢流|超额|过量|超出|累计输入|继续增长|继续进水|外推|假设不限|不考虑容量|overflow|extrapolat/i;
const finite=Number.isFinite;
const close=(a,b)=>finite(a)&&finite(b)&&Math.abs(a-b)<=1e-8*Math.max(1,Math.abs(a),Math.abs(b));

function constant(source,compile,keys){
  if(tokensOf(source).some(k=>keys.includes(k)||k==="t"||k==="x"))return;
  const value=compile(source)({});
  if(finite(value))return value;
}

function declarations(spec,compile){
  const {controls={},readings=[],curves=[]}=spec;
  const entries=Object.entries(controls);
  if(entries.length!==1||!curves.length||!readings.length)return;
  const [[key,field]]=entries;
  if(!clock.test(field.label??"")||[spec.title,...curves.map(c=>c.label),...readings.map(r=>r.label)]
    .some(s=>unbounded.test(s??"")))return;
  const events=[];
  for(const r of readings){
    if(!instant.test(r.label)||!event.test(r.label))continue;
    const time=constant(r.expression,compile,[key]);
    if(finite(time)&&time>field.min)
      events.push({time,reading:r,stem:r.label.split(event)[0].trim()});
  }
  if(!events.length)return;
  const metrics=readings.filter(r=>tokensOf(r.expression).includes(key));
  return {key,field,events,metrics,compile};
}

// A finite process can be drawn in full (x=t), or traced from the start
// to a moving endpoint. In the second form neither the moving point nor
// the reading is evidence of what the actual curve does between its ends.
function processTrace(spec,limit,key,compile){
  const traces=spec.curves.filter(c=>c!==limit);
  if(traces.length!==1)return;
  const [curve]=traces;
  const x=compile(curve.x??"t",true),y=compile(curve.y,true);
  const a=curve.min??spec.window?.[0]??-8,b=curve.max??spec.window?.[1]??8;
  if(["t","x"].includes(curve.x??"t")){
    return {law:affineCoefficients(curve.y,["t","x"]),check(p,part){
      return a<=part.a && b>=part.b && close(y(p,part.a),part.start) && close(y(p,part.b),part.finish) &&
        close(y(p,p[key]),part.constant+part.slope*p[key]);
    }};
  }
  for(const end of [a,b]){
    const atEnd=source=>tokensOf(source).map(t=>t==="t"||t==="x"?"("+end+")":t).join("");
    const axis=affineCoefficients(atEnd(curve.x),[key]);
    if(!axis||!close(axis.constant,0)||!close(axis.slope,1))continue;
    return {law:affineCoefficients(atEnd(curve.y),[key]),check(p,part){
      if(!close(x(p,end),p[key]))return false;
      for(const f of [0,.25,.5,.75,1]){
        const t=a+(b-a)*f,u=x(p,t);
        if(!finite(u)||u>p[key]+1e-8||!close(y(p,t),part.constant+part.slope*u))return false;
      }
      return true;
    }};
  }
}

// Require independent evidence for a stop. A horizontal reference line
// alone may be a threshold intended to be crossed. Here the declared end
// time, a named limit, a moving point and the affine quantity all agree.
function boundedPath(spec,declarations){
  const {events,field,key,metrics,compile}=declarations;
  if(events.length!==1)return;
  const limits=spec.curves.flatMap(c=>{
    const direction=ceiling.test(c.label)?1:floor.test(c.label)?-1:0;
    const y=direction&&constant(c.y,compile,[key]);
    return direction&&finite(y)?[{direction,y,curve:c}]:[];
  });
  const markers=(spec.points??[]).filter(pt=>pt.x===key);
  if(limits.length!==1||markers.length!==1)return;
  const {time,reading}=events[0],{direction,y,curve}=limits[0];
  const point=markers[0];
  const trace=processTrace(spec,curve,key,compile);
  const marker=affineCoefficients(point.y,[key]);
  const matches=(a,b)=>a&&b&&close(a.constant,b.constant)&&close(a.slope,b.slope);
  const possible=metrics.filter(r=>{
    const line=affineCoefficients(r.expression,[key]);
    return matches(line,marker)||matches(line,trace?.law);
  });
  if(possible.length>1)return;
  const metric=possible[0]??(metrics.length===1&&matches(marker,trace?.law)&&
    /当前|实时|余量|存量|剩余/.test(metrics[0].label)?metrics[0]:undefined);
  if(!metric)return;
  const law=trace?.law??marker;
  if(!law||law.slope*direction<=0)return;
  const end=(y-law.constant)/law.slope;
  if(!(end>field.min&&finite(end)))return;
  if(!close(end,time))fail("terminal","终止时刻与图中量值到达上下限的时刻不符，请核对单位和变化率。");
  return {end,paths:[{point,metric,reading,stop:end,trace,parts:[
    {...law,a:field.min,b:end,start:law.constant+field.min*law.slope,finish:y},
  ]}]};
}

const begins=(text,stem)=>!!stem&&String(text??"").trim().startsWith(stem);
const hasTime=(point,key)=>[point.x,point.y].some(s=>tokensOf(s).includes(key));

// Reconstruct only a uniquely connected family of finite affine graphs.
// All start at the same point, each junction has a unique continuation,
// and the last ordinate and the separately declared terminal times agree.
// A generic polyline or a slope change alone is not evidence of a stop.
function finitePaths(spec,declarations){
  const {key,field,events,metrics}=declarations;
  if(events.length<2||events.length>6)return;
  const remaining=new Set();
  for(const c of spec.curves){
    const {min:a,max:b}=c;
    if(!finite(a)||!finite(b)||a>=b||!["t","x"].includes(c.x??"t"))return;
    const law=affineCoefficients(c.y,["t","x"]);
    if(!law)return;
    if(law.slope===0&&(ceiling.test(c.label)||floor.test(c.label)))continue;
    const value=x=>law.constant+law.slope*x;
    remaining.add({...law,a,b,start:value(a),finish:value(b),label:c.label});
  }
  const roots=[...remaining].filter(p=>close(p.a,field.min));
  if(roots.length!==events.length||!roots.every(p=>close(p.start,roots[0].start)))return;
  const paths=[];
  const refs=new Set(events);
  const live=(spec.points??[]).filter(pt=>hasTime(pt,key));
  for(const root of roots){
    const parts=[root];
    remaining.delete(root);
    for(;;){
      const prior=parts.at(-1);
      const next=[...remaining].filter(p=>close(p.a,prior.b)&&close(p.start,prior.finish));
      if(!next.length)break;
      if(next.length!==1)return;
      parts.push(next[0]);
      remaining.delete(next[0]);
    }
    const last=parts.at(-1);
    const named=[...refs].filter(r=>parts.every(p=>begins(p.label,r.stem)));
    const eligible=named.length?named:[...refs].filter(r=>close(r.time,last.b));
    if(eligible.length!==1)return;
    const chosen=eligible[0];
    refs.delete(chosen);
    const stem=chosen.stem;
    if(!stem||!parts.every(p=>begins(p.label,stem)))return;
    const readings=metrics.filter(r=>begins(r.label,stem));
    const points=live.filter(pt=>begins(pt.label,stem));
    if(readings.length>1||points.length>1)return;
    paths.push({parts,stem,reading:chosen.reading,time:chosen.time,point:points[0],metric:readings[0],stop:last.b});
  }
  if(remaining.size||refs.size||!paths.some(p=>p.metric||p.point))return;
  const start=roots[0].start,finish=paths[0].parts.at(-1).finish;
  if(close(start,finish)||!paths.every(({parts})=>close(parts.at(-1).finish,finish)&&
      parts.every(p=>(finish-start)*p.slope>=0)))return;
  for(const path of paths)if(!close(path.stop,path.time))
    fail("terminal","分段曲线的终点与 "+path.reading.label+" 不一致，请核对时间范围。");
  return {end:Math.max(...paths.map(p=>p.stop)),paths};
}

function trajectory(spec){
  const compile=scalarCompiler(spec.controls??{});
  const state=declarations(spec,compile);
  if(!state)return;
  const path=boundedPath(spec,state)??finitePaths(spec,state);
  return path&&{...state,...path};
}

const numeric=n=>String(Number(n.toPrecision(15)));
const signed=n=>(n>=0?"+":"")+numeric(n);
function twicePositive(key,offset){
  const delta=offset===0?key:key+signed(-offset);
  return "("+delta+"+abs("+delta+"))";
}

// The graph remains unchanged. Express a moving point on it using linear
// hinges, plus a final zero-slope segment for an earlier-finishing path.
function expressions(key,parts,end,compile){
  const last=parts.at(-1),saturate=!close(last.b,end);
  const x=saturate?key+"-"+twicePositive(key,last.b)+"/2":key;
  let y=numeric(parts[0].constant)+signed(parts[0].slope)+"*"+key;
  for(const [i,part] of parts.entries()){
    const slope=i+1<parts.length?parts[i+1].slope:saturate?0:part.slope;
    if(slope!==part.slope)y+=signed((slope-part.slope)/2)+"*"+twicePositive(key,part.b);
  }
  compile(x);
  compile(y);
  return {x,y};
}

export function prepareTrajectory(spec,initial){
  const plan=trajectory(spec);
  if(!plan)return;
  const {key,field,end,paths,compile}=plan;
  if(field.max<end&&!close(field.max,end)||initial[key]>end&&!close(initial[key],end))
    fail("terminal","初值或可调时间范围与声明的终止时刻不符，不能改动初始条件。");
  if(field.max>end&&initial[key]<=end){
    field.max=end;
    if(finite(field.step)&&field.step>field.max-field.min)field.step="any";
  }
  if(paths.length<2)return;
  const source=paths.find(p=>p.metric);
  const suffix=source?.metric.label.slice(source.stem.length)||"当前纵坐标";
  const used=new Set([...Object.keys(spec.controls),...spec.readings.map(r=>r.key)]);
  const points=spec.points??=[];
  for(const [i,path] of paths.entries()){
    const {x,y}=expressions(key,path.parts,end,compile);
    if(!path.point){
      const label=path.stem+"当前点";
      if(points.length>=16||label.length>16||points.some(p=>p.label===label))
        fail("terminal","请为各条过程曲线保留一个可移动的当前点。");
      points.push({label,x,y,...(x===key&&{dragX:key})});
    }
    if(!path.metric){
      let id="path"+(i+1);
      while(used.has(id))id+="_";
      used.add(id);
      if(spec.readings.length>=12||id.length>20||path.stem.length+suffix.length>60)
        fail("terminal","请为各条过程曲线保留一个实时量值。");
      spec.readings.push({key:id,label:path.stem+suffix,expression:y});
    }
  }
}

export function trajectoryRules(spec){
  const plan=trajectory(spec);
  if(!plan)return [];
  const {key,field,end,paths}=plan;
  if(!close(end,field.max))
    fail("terminal","时间范围与终止时刻不符，量值达到上限或下限后不能继续外推。");
  return [{
    name:"分段过程与终止量值",
    critical:paths.flatMap(path=>path.parts.map(p=>({key,value:p.b}))),
    check(coords,m,p){
      for(const {point,metric,reading,stop,parts,trace} of paths){
        if(!point||!metric)fail("terminal","每个有限过程应有随时间更新的当前点和对应读数。");
        const t=Math.min(p[key],stop),part=parts.find(segment=>t<=segment.b)??parts.at(-1);
        const expected=part.start+part.slope*(t-part.a);
        const [x,y]=coords.get(point.label);
        if(trace&&!trace.check(p,part))fail("terminal","过程曲线与动态点、终止量值不符，请核对轨迹和参数区间。");
        if(!close(x,t)||!close(y,expected)||!close(m[metric.key],expected)||!close(m[reading.key],stop))
          fail("terminal","请核对 "+point.label+" 的位置与读数。分段交界必须连续，达到终止量值后不再延伸。");
      }
    },
  }];
}
