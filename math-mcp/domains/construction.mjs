import { plotRelations } from "./relations.mjs";
import { constructionFrame } from "./plot-layout.mjs";
import { scalarCompiler } from "../scalar-expression.mjs";

// This factory is shared by the MCP solver and the offline canvas.
export function constructionDomain(h, inputs, lessonTargets) {
  h.assertKeys(inputs, ["title", "window", "controls", "curves", "points", "segments", "readings", "translation"]);
  const text = (v, limit) => typeof v === "string" && v.trim() && v.length <= limit;
  const bounded = v => Number.isFinite(v) && Math.abs(v) <= 1e6;
  const { title = "题设交互构造", controls = {}, window: bounds = [-8, 8, -6, 6] } = inputs;
  if (!text(title, 64) || !Array.isArray(bounds) || bounds.length !== 4 ||
      !bounds.every(bounded) || bounds[1] - bounds[0] < 1e-5 || bounds[3] - bounds[2] < 1e-5)
    throw Error("请填写有效的构造标题和作图范围 [xmin,xmax,ymin,ymax]。");
  if (!controls || typeof controls !== "object" || Array.isArray(controls) || Object.keys(controls).length > 10)
    throw Error("一次构造最多定义 10 个可调参数。");
  const reserved = new Set(["x", "t", "pi", "e", "sqrt", "cbrt", "abs", "sin", "cos", "tan", "asin", "acos", "atan", "ln", "log", "exp", "floor", "ceil"]);
  const fields = {};
  for (const [key, spec] of Object.entries(controls)) {
    h.assertKeys(spec, ["label", "min", "max", "step"]);
    const { label = key, min, max, step = "any" } = spec;
    if (!/^[A-Za-z][A-Za-z0-9_]{0,19}$/.test(key) || reserved.has(key) || !text(label, 44) ||
        !bounded(min) || !bounded(max) || max <= min ||
        (step !== "any" && (!Number.isFinite(step) || step <= 0 || step > max - min)))
      throw Error("请核对可调参数 " + key + " 的标识、范围和步长。");
    fields[key] = h.field(label, min, max, step);
    // A named two-state selector has no intermediate positions. Retain a
    // numeric slider for ordinary measurements, including integer steps.
    if (Number.isInteger(min) && max===min+1 && step===1) {
      const options=[...label.normalize("NFKC").matchAll(/(?:^|[^\d.])(-?\d+)\s*(?:=|:|表示|代表)\s*([^,;，；、()]+)/g)];
      const names=[min,max].map(n=>options.find(m=>Number(m[1])===n)?.[2].trim());
      if(options.length===2&&names.every(Boolean)&&names[0]!==names[1])fields[key].choices=names;
    }
  }

  if (inputs.translation !== undefined) {
    h.assertKeys(inputs.translation,["x","y","first"]);
    if(inputs.translation.first!==undefined&&!["horizontal","vertical"].includes(inputs.translation.first))
      throw Error("平移先后顺序应为横向或竖向。");
    for(const [key,value] of [["h",inputs.translation.x],["k",inputs.translation.y]]) {
      if(!fields[key]||!bounded(value)||value<fields[key].min||value>fields[key].max)
        throw Error("平移起点必须位于 h 与 k 的可调范围内。");
    }
  }
  const compile = scalarCompiler(fields);

  const colors = ["mint","amber","blue","rose"];
  const list = (key, max) => {
    const items = inputs[key] ?? [];
    if (!Array.isArray(items) || items.length > max) throw Error("请精简构造中的 " + key + "。");
    return items;
  };
  const curves = list("curves", 12).map((c,i) => {
    h.assertKeys(c, ["label","x","y","min","max"]);
    const { label = "曲线 " + (i+1), x = "t", y, min = bounds[0], max = bounds[1] } = c;
    if (!text(label,60) || !bounded(min) || !bounded(max) || max <= min)
      throw Error("请核对曲线名称与起止参数。");
    const graph=["t","x"].includes(String(x).trim());
    const stepped=/\b(?:floor|ceil)\s*\(/.test(x+" "+y);
    return { label, min, max, x:compile(x,true), y:compile(y,true), graph, stepped, color:colors[i%colors.length] };
  });
  const points = new Map();
  for (const point of list("points", 16)) {
    h.assertKeys(point, ["label","x","y","dragX","dragY"]);
    const { label,x,y,dragX,dragY } = point;
    if (!text(label,16) || points.has(label) ||
        (dragX !== undefined && (dragX !== x || !Object.hasOwn(fields,dragX))) ||
        (dragY !== undefined && (dragY !== y || !Object.hasOwn(fields,dragY))))
      throw Error("请使用不同的点名，拖动轴需要直接对应一个可调参数。");
    const tokens=(String(x)+" "+String(y)).match(/[A-Za-z][A-Za-z0-9_]*/g)??[];
    const dynamic=tokens.some(key=>Object.hasOwn(fields,key));
    points.set(label,{ x:compile(x), y:compile(y), dragX, dragY, dynamic });
  }
  const segments = list("segments", 28).map(segment => {
    h.assertKeys(segment, ["from","to"]);
    if (!points.has(segment.from) || !points.has(segment.to) || segment.from === segment.to)
      throw Error("线段两端须引用不同的已定义点。");
    return segment;
  });
  const keys = new Set();
  const measurements = list("readings", 12).map(spec => {
    h.assertKeys(spec, ["key","label","expression"]);
    const { key,label,expression } = spec;
    if (!/^[A-Za-z][A-Za-z0-9_]{0,19}$/.test(key ?? "") || !text(label,60) ||
        keys.has(key) || Object.hasOwn(fields,key)) throw Error("请为每个读数设置独立的标识。");
    keys.add(key);
    return { key,label,evaluate:compile(expression) };
  });
  if (!curves.length && !points.size) throw Error("请至少构造一条曲线或一个点。");

  // A subtriangle may share vertices with a larger frame. Shade only
  // the named triangle when all three edges are actually present.
  const namedTriangle=measurements.filter(r=>r.label.includes("面积")).map(r=>r.label.replace(/\s/g,"").match(/(?:△|三角形|面积)([A-Z]{3})(?![A-Z])/)?.[1])
    .find(s=>s&&new Set(s).size===3&&[...s].every((a,i)=>{
      const b=s[(i+1)%3];
      return points.has(a)&&segments.some(e=>e.from===a&&e.to===b||e.to===a&&e.from===b);
    }));
  const metricPlane=segments.length>0&&/中点|轨迹|圆心|两圆|双曲线|椭圆|几何|光线|光路|焦点|反射|角度|梯子|垂直|垂足|抛物线|内接|平行四边形/.test(title);
  const bars=title==="交叉连杆 · 等长中铰机构";
  const loops=bars?[]:namedTriangle?[[...namedTriangle]]:h.closedLoops(segments);
  const liquid=title==="旋转液面 · 从静止到刚好溢出" && fields.omega && curves.length===2;
  const fibre=title==="阶跃光纤 · 导光与漏光" && fields.theta && keys.has("coreIndex") && keys.has("cladIndex");
  // Sample trajectories once. The same scalar functions drive the live positions.
  const [timeKey]=Object.keys(fields);
  const tracks=[];
  if(Object.keys(fields).length===1 && points.size===2 && segments.length===1 &&
     /时间|时刻/.test(fields[timeKey].label) && measurements.some(r=>/距离|间距/.test(r.label))){
    const {min,max}=fields[timeKey];
    for(const [i,pt] of [...points.values()].entries()){
      const path=Array.from({length:81},(_,j)=>{
        const state={[timeKey]:min+(max-min)*j/80};
        return [pt.x(state),pt.y(state)];
      });
      if(path.flat().every(bounded) && path.some(([x,y])=>x!==path[0][0]||y!==path[0][1]))
        tracks.push(h.line(path,i?"amber":"mint",{dash:true,width:2.4,arrow:true}));
    }
  }
  const frame=constructionFrame(h, inputs, bounds, curves, fields,
    tracks.length || namedTriangle || metricPlane || fibre || liquid, {loops, compiledPoints:points});

  // Keep the original grid and place exact vertices at graph abscissas
  // and direct curve parameters. Refine by chord error in display units.
  // Breadth-first subdivision prevents a pole at one end from consuming
  // all the samples. Bound the extra evaluations across the entire plot.
  function drawCurve(curve,p,coordinates,series) {
    const {min,max}=curve;
    const [x0,x1,y0,y1]=frame.bounds, dx=x1-x0,dy=y1-y0;
    const evaluate=t=>{
      const x=curve.x(p,t),y=curve.y(p,t);
      return {t,x,y,valid:bounded(x)&&bounded(y)};
    };
    const knots=new Set([min,max]);
    for(let i=1;i<440;i++)knots.add(min+(max-min)*i/440);
    const include=t=>{if(t>min&&t<max)knots.add(t);};
    if(curve.graph)for(const [x] of coordinates.values())include(x);
    for(const value of Object.values(p))include(value);
    const nodes=[...knots].sort((a,b)=>a-b).map(evaluate);
    let pending=nodes.slice(1).map((b,i)=>[nodes[i],b]);
    let budget=Math.min(3600,Math.floor(6144/curves.length));
    for(let depth=0;pending.length && depth<10 && budget;depth++){
      const next=[];
      // A non-midpoint first probe reveals oscillations whose zeros
      // coincide with every point and midpoint of the uniform grid.
      const f=depth===0?0.3819660112501051:.5;
      for(const [a,b] of pending){
        if(!budget)break;
        const t=a.t+f*(b.t-a.t);
        if(!(a.t<t && t<b.t))continue;
        const m=evaluate(t);
        budget--;
        if(!a.valid&&!m.valid&&!b.valid)continue;
        if(a.valid&&m.valid&&b.valid){
          const ex=Math.abs(m.x-(a.x+f*(b.x-a.x)))/dx;
          const ey=Math.abs(m.y-(a.y+f*(b.y-a.y)))/dy;
          if(ex*900<=.25 && ey*600<=.25){b.smooth=true;continue;}
          if(Math.max(a.x,m.x,b.x)<x0 || Math.min(a.x,m.x,b.x)>x1 ||
             Math.max(a.y,m.y,b.y)<y0 || Math.min(a.y,m.y,b.y)>y1)continue;
        }
        nodes.push(m);
        next.push([a,m],[m,b]);
      }
      pending=next;
    }
    let run=[];
    const flush=()=>{if(run.length>1)series.push(h.line(run,curve.color));run=[];};
    for(const {x,y,valid,smooth} of nodes.sort((a,b)=>a.t-b.t)){
      if(!valid){flush();continue;}
      const previous=run.at(-1);
      if(previous&&!smooth){
        const [u,v]=previous;
        // Split unresolved poles on either axis, while retaining a steep
        // but straight crossing that passed the chord check.
        if((Math.abs(u-x)>2*dx && (u-x0)*(x-x0)<0) ||
           (Math.abs(v-y)>2*dy && (v-y0)*(y-y0)<0) ||
           (curve.stepped && (Math.abs(v-y)/dy>.005 || Math.abs(u-x)/dx>.005)))flush();
      }
      run.push([x,y]);
    }
    flush();
  }

  const relations=plotRelations(inputs);
  return { title, fields, lessonTargets, relations, solve(p) {
    const reason=relations.violation(p);
    if(reason)throw Error(reason);
    const series = [], markers = [], coordinates = new Map();
    for (const [label,point] of points) {
      const x = point.x(p), y = point.y(p);
      if (!bounded(x) || !bounded(y)) throw Error("点 " + label + " 在当前参数下没有有效坐标。");
      coordinates.set(label,[x,y]);
      // A derived point may be controlled by an expression rather than
      // by its own drag handle. Keep both distinct from static references.
      const {dragX,dragY,dynamic}=point;
      let color=dragX||dragY?"amber":dynamic?"rose":"ink";
      if(dynamic){
        const matches=curves.filter(c=>c.graph&&c.label.length>=2&&label.startsWith(c.label.slice(0,2))&&
          x>=c.min&&x<=c.max&&Math.abs(y-c.y(p,x))<1e-7*Math.max(1,Math.abs(y)));
        if(matches.length)color=matches.at(-1).color;
      }
      const hollow=/(?:空心(?:端)?点?|空点|开端点|不含(?:端点)?|open\s+(?:end)?point|○)/i.test(label) && !/非空心|实心/.test(label);
      markers.push(h.marker(x,y,label,{color,dragX,dragY,dynamic,hollow}));
    }
    for(const curve of curves)drawCurve(curve,p,coordinates,series);
    const fills=loops.map(loop=>({points:loop.map(k=>coordinates.get(k)),color:"mint",alpha:"32"}));
    const closed=loops.flat();
    for (const {from,to} of segments) {
      // A labelled pair may already be joined by its own straight curve.
      // Keep that curve's legend and ink rather than painting it over twice.
      const a=coordinates.get(from),b=coordinates.get(to);
      const near=(p,q)=>Math.hypot(p[0]-q[0],p[1]-q[1])<1e-8;
      const samePath=curves.length && series.some(({points:path})=>path.length>2 &&
        ((near(path[0],a)&&near(path.at(-1),b))||(near(path[0],b)&&near(path.at(-1),a))) &&
        path.every(([x,y])=>Math.abs((x-a[0])*(b[1]-a[1])-(y-a[1])*(b[0]-a[0]))<1e-9));
      if (samePath) continue;
      const edge=closed.includes(from)&&closed.includes(to);
      series.push(h.line([coordinates.get(from),coordinates.get(to)],liquid?"ink":fibre?"amber":bars&&["AB","CD"].includes(from+to)?"ink":edge?"mint":"blue",{width:liquid||bars?3.8:edge?2.7:2}));
    }
    if(liquid&&series[0]?.points.length){
      const surface=series[0].points;
      fills.push({color:"blue",alpha:"43",points:[[surface[0][0],0],...surface,[surface.at(-1)[0],0]]});
      Object.assign(series[1],{color:"dim",dash:true,width:1.4});
      markers.splice(1,2);
    }
    if (!series.length && !markers.length) throw Error("当前参数下没有可绘制的实数点，请核对定义域。");
    const readings = measurements.map(({key,label,evaluate})=>{
      const v=evaluate(p);
      return h.reading(key,label,liquid&&key==="clearance"&&Math.abs(v)<1e-12?0:v);
    });
    if(relations.angles.length)relations.inspect(coordinates,Object.fromEntries(readings.map(r=>[r.key,r.value])));
    let guide,formula;
    if(tracks.length){
      series.unshift(...tracks);
      const [[ax,ay],[bx,by]]=[...coordinates.values()];
      markers[0].color="mint";
      const dx=Math.abs(bx-ax),dy=Math.abs(by-ay);
      if(dx>1e-8&&dy>1e-8)series.push(h.line([[ax,ay],[bx,ay],[bx,by]],"dim",{dash:true,width:1.4}));
      formula="彩色虚线标出运动轨迹，实线连接同一时刻的两个位置";
      guide="水平相差 "+h.format(dx)+"，竖直相差 "+h.format(dy)+"。两点的直线距离为 √("+h.format(dx)+"² + "+h.format(dy)+"²) ≈ "+h.format(Math.hypot(dx,dy))+"。";
    }
    if(title==="无盖盒 · 剪角与折线" && fields.cut && [..."ABCDEFGHIJKL"].every(k=>coordinates.has(k))){
      const xy=id=>coordinates.get(id);
      const base=[..."LCFI"].map(xy);
      const width=xy("D")[0],height=xy("H")[1],u=p.cut;
      const frame=[[0,0],[width,0],[width,height],[0,height],[0,0]];
      fills.splice(0,fills.length,{points:frame,color:"amber",alpha:"26"},
        {points:[..."ABCDEFGHIJKL"].map(xy),color:"mint",alpha:"85"},
        {points:base,color:"blue",alpha:"56"});
      series.push(h.line(frame,"dim",{dash:true,width:1.2}),
        h.line([...base,base[0]],"blue",{dash:true,width:2}));
      markers.splice(0,markers.length,h.marker(u,u,"剪角",{dragX:"cut",color:"amber"}));
      if(u>0&&u<fields.cut.max*.8)markers.push(h.marker(width/2,height/2,"盒底",{color:"blue"}));
      formula="沿蓝色虚线折起侧面，剪角边长就是盒高";
      guide=u<=0?"还没剪角，侧面高度为零。":u>=fields.cut.max?"对边的剪口相接，底面积缩为零。这是折盒的极限位置。":"向右拖动剪角。盒子变高的同时，底长和底宽各减少两倍的剪角增量。";
    }
    if(liquid){
      formula="水量不变，杯壁升高的距离等于中心下降的距离";
      guide=p.omega===0?"向右拖动角速度，比较蓝色液面和初始水位。":readings.find(r=>r.key==="clearance")?.value===0?"杯壁水面刚好到达杯口。继续加速会溢水，此后的水量将改变。":"观察杯口余量。越靠近外壁，水面上升得越快。";
    }
    if(bars){
      formula="两根杆的长度固定，交点始终位于各杆中点";
      guide="固定 A，向右拖动滑块 B。每根杆的水平跨度增大，台面降低，铰点高度始终是台面高度的一半。两杆重合或放平是理想极限。";
    }
    if(title==="靠墙矩形 · 等分围栏" && fields.depth){
      formula="靠墙一边免围，另一边与所有竖直围栏共用同一份材料";
      guide=p.depth===0||p.depth===fields.depth.max?"有一条边缩短到了零，矩形退化。":"拖动上沿。每增加一米宽度，沿墙长度要让出两侧和中间隔栏所用的材料。";
    }
    if(fibre){
      const m=Object.fromEntries(readings.map(r=>[r.key,r.value]));
      const slope=Math.tan(m.internal*Math.PI/180);
      const ray=[[0,0]],leaks=m.incidence<m.critical-1e-9;
      formula="端面看折射，侧壁比较入射角与临界角";
      const xEnd=bounds[1];
      guide=p.theta===0?"光沿轴线前进，没有照到侧壁。侧壁入射角显示极限值。":slope*xEnd<=1?"当前光路在图示范围内还没到侧壁，增大端面入射角试试。":leaks?"侧壁入射角低于临界角。红线显示透入包层的光，省略部分反射。":"光线在芯层内传播。向右调过接收半角，观察侧壁处的光路。";
      fills.push({points:[[0,-1],[xEnd,-1],[xEnd,1],[0,1]],color:"blue",alpha:"24"});
      for(const side of [-1,1]){
        fills.push({points:[[0,side],[xEnd,side],[xEnd,2.9*side],[0,2.9*side]],color:"dim",alpha:"17"});
        series.push(h.line([[0,side],[xEnd,side]],"blue"));
      }
      series.push(h.line([[0,-2.9],[0,2.9]],"dim"),h.line([[0,0],[xEnd,0]],"dim",{dash:true,width:1}));
      let x=0,y=0,d=1;
      for(let i=0;i<100;i++){
        const hit=slope>0?x+Math.abs(d-y)/slope:Infinity;
        if(hit>=xEnd){ray.push([xEnd,y+(xEnd-x)*slope*d]);break;}
        ray.push([hit,d]);
        if(!i){
          series.push(h.line([[hit,-.4],[hit,2.75]],"dim",{dash:true,width:1.3}));
          markers.push(h.marker(hit,d,leaks?"折射入包层":"全反射",{color:leaks?"rose":"amber"}));
        }
        if(leaks){
          const s=m.coreIndex*Math.cos(m.internal*Math.PI/180)/m.cladIndex;
          const k=Math.sqrt(Math.max(0,1-s*s))/s;
          const end=Math.min(xEnd,hit+1.9/k);
          series.push(h.line([[hit,1],[end,1+k*(end-hit)]],"rose",{arrow:true,width:3}));
          break;
        }
        x=hit;y=d;d=-d;
      }
      series.push(h.line(ray,"amber",{width:2.9,arrow:!leaks||ray.length===2&&ray[1][0]===xEnd}));
    }
    const group=h.additiveGroup(readings);
    const parts=group&&group.total.value>0&&group.parts.every(r=>r.value>=0)
      &&Math.abs(group.parts[0].value+group.parts[1].value-group.total.value)<1e-8*Math.abs(group.total.value)?group.parts:null;
    if(parts)guide=parts.map(r=>r.label+"占 "+h.format(100*r.value/group.total.value)+"%").join("，")+"。";
    const pointsText = [...coordinates].map(([name,[x,y]])=>name+" ("+h.format(x)+", "+h.format(y)+")");
    const readText = readings.filter(r=>Number.isFinite(r.value)).map(r=>r.label+" = "+h.format(r.value));
    return {
      diagram:h.plot(frame.bounds,series,markers,{ equal:frame.equal, fills }), readings, parts,
      formula: inputs.translation ? "移动顶点 P("+h.format(p.h)+", "+h.format(p.k)+")" : (formula || (markers.some(pt=>pt.dragX||pt.dragY) ? "拖动高亮点，观察图形与读数的变化。" : Object.keys(fields).length ? "调整下方参数，比较图形与读数。" : "")),
      coordinates: pointsText,
      summary: guide || [...pointsText,...readText].join(" · ") || "已按本题给出的表达式绘制曲线。",
      details:["曲线按当前参数数值采样。辅助点、线段与数值读数由题设表达式重新计算。"],
      legend:title==="无盖盒 · 剪角与折线"?[["amber","剪去"],["mint","侧面"],["blue","盒底与折线"]]:fibre?[["blue","芯层边界"],["amber","入射与导光"],["rose","透入包层"]]:liquid?[["mint","自由液面"],["dim","初始水位"]]:curves.map(c=>[c.color,c.label]),
      ...frame.panels(coordinates),
    };
  } };
}
