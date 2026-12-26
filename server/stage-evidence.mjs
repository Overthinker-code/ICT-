import { transitionEvidence } from "./stage-transition.mjs";
import { lessonReading } from "./scene-narration.mjs";
import { sampleVariation } from "./scene-variation.mjs";
import { strokeContacts } from "./stage-witness.mjs";
import { beamCaption, fmtLens } from "../labs/stage-imaging-model.mjs";
import { sliderCrankEvidence } from "./stage-linkage.mjs";
import { verifiedWindow, windowComparisons } from "./stage-accumulation.mjs";
import { layerEvidence } from "./stage-layers.mjs";
import { layerStatus } from "../labs/stage-layers-model.mjs";
import { affineLabel, accumulationCaption,accumulationTerms,partLabel } from "../labs/stage-accumulation-model.mjs";
import { levelStatus, sliceGraph } from "../labs/stage-levels.mjs";
import { compactArrangements } from "../labs/stage-projections-model.mjs";
import { projectionEvidence, projectionOpening } from "./stage-projections.mjs";
import { stageCompiler, stageReadings } from "../labs/stage-model.mjs";
import { trendsOpening,trendsEvidence } from "./stage-trends.mjs";
import { railMotion } from "../labs/stage-chain.mjs";
export { queryStage } from "./stage-query.mjs";

// The tutor and the student must be looking at the same state. A direction
// to the goal is not a joint angle. A rate at a stop is not the accumulated
// quantity. Provide the actual values, field names, signs and units.
const rounded = (x) => Number(x.toPrecision(9));
function vector(pt) {
  return [rounded(pt.x), rounded(pt.y)];
}
function conclusions(input) {
  if (input.transition)
    return "初值为第 0 步。行向量 v 每步更新为 vT，T 的行是来源、列是目标。各流带表示上一步来源量乘以转移比例。byStep 从初值起按 order 排列。eventual 由各吸收态首达方程独立求解，勿作某一有限步的读数。";
  if(input.rigging?.law?.system==="fixedPulley")return "以重物向下为正。两物体位移大小相等、方向相反。重物加速度 a=(M−m)g/(M+m)，重物位移 v₀t+at²/2，绳张力 T=M(g−a)=m(g+a)。";
  if(input.rigging?.law?.system==="springSupport")return "接触后才有弹力。总弹力是每根弹簧的 k·max(压下量−起始间隙,0) 之和，分段斜率为已接触弹簧的刚度之和。";
  if (input.layers) return input.layers.law;
  if (input.accumulation) return input.accumulation.law;
  if (input.helix) return input.helix.law;
  if (input.imaging) return input.imaging.law;
  if (input.quotient) return input.quotient.law;
  if (input.levels) return input.levels.law;
  if (input.intersections) return input.intersections.law;
  if (input.trends) return "所有序列只使用同一时刻的实测值。"+(input.trends.source.patience?"逐项比较，记录首次停止及应恢复的最优轮次。早停后的假想观测不影响之前的决定。":"按给定横坐标读数，差值为第二组减第一组。");
  if (input.projections) return "每条视线上的最高堆叠决定对应轮廓，俯视由底层占位决定。保留全部约束，逐行核对堆高。";
  if (input.field) return input.field.law;
  if (input.chain?.rail)
    return "滑块只能在导轨两端之间移动。支点距离介于两杆长度差的绝对值和长度和之间时可闭合，严格在两界之间有两种镜像装配。两端重合且杆长相等时有无穷多解。不可达时，tip 只表示离滑块最近的杆端示例。可达区间按控制量计，斜轨从起点沿轨量距离。";
  if (input.slider) {
    const {offset:d,source:{length:L,crossed},unit}=input.slider;
    return "横向开度 w，竖直高度 h 满足 w²+h²="+L+"²。宽度超过杆长无解。"+
      (crossed?"两杆中点是共同铰点。":"")+(d===null?"":"P 从水平轨道上的底端 B 量 "+d+unit+"，从上端 A 量 "+(L-d)+unit+"。P=("+rounded(1-d/L)+"w, "+rounded(d/L)+"h)，轨迹两半轴 "+rounded(L-d)+" 和 "+d+"，相等时才是圆弧。");
  }
  if (input.span)
    return "两支点距离 d，杆长 a,b。|a−b|≤d≤a+b 时可接合，只有严格不等时形成非退化三角形。d=0 且 a=b 时接点有无穷多种。支点不同且可接合时才读垂足、高和面积。底边有向坐标从左端起算。";
  if (input.transmission) {
    const { source } = input.transmission;
    return source.kind === "belt"
      ? (source.exampleDistance ? "轴距和皮带总长为示例尺寸，不得当作题设。" : "") +
          "绕带方式 weave=0 为开口，1 为交叉。两轮无滑动，轮缘线速大小相同，转速比等于半径反比。开口时两轮同向，交叉时反向。转角逆时针为正。轴距影响带长，不改变传动比。"
      : "丝杠只旋转，螺母止转。导程=螺距×头数，移动距离=导程×圈数的绝对值。向右为正，正角为从" +
          (source.view === "right" ? "右" : "左") +
          "端看逆时针，当前螺纹" +
          (source.hand === "right" ? "右旋" : "左旋") +
          "。";
  }
  if (input.flight)
    return (
      "出口速度取决于供能落差，飞行时间取决于出口与落点的高度差；两者共同决定射程。没有供能落差时不会水平飞出，贴地时没有飞行段。按相同物理时刻比较两次位置。" +
      (input.flight.example ? "初始出口高度取总高度的三分之一作示例。" : "")
    );
  if (input.profile)
    return input.profile.source.kind === "lift"
      ? "升程由转角在各折点间线性插值。基圆仅作示意，推杆长度不变。"
      : "纵向读数是当前值，累计量是从起点至当前位置的有向面积，过零时负面积抵消正面积。";
  if (input.motion)
    return "先由坐标对时间求导获得速度和加速度，再沿瞬时速度及其法向投影。切向分量带符号，法向给出大小；速度为零时不能用单位切向量。位移与箭头的倍率不同。";
  if (input.chain)
    return "距离从基点量起。首段方位角从 x 正向量到第一段，和目标的方位角不同；相对转角从首段量到第二段，逆时针为正。按两杆长度差的绝对值与长度和判断可达性。弯折时对照两次装配的实际肘点。越界时分清请求位置和实际末端。";
  if (input.balance?.current?.interpolation === "linear")
    return "相邻时刻间流入和需求都线性变化。在净流量过零处分段积分，到达容量和零下限后分别累计溢出与未供给量。供需平衡与达到上下限的时刻须分别计算。intervals 按相邻折点的梯形面积给出净流量积分 net，shortage、overflow 是该段内缺量、溢出量，逐段代回核对。";
  if (input.balance)
    return "切换时刻的读数使用切换后的进出速率，存量连续。达到容量上限后，溢出量不能记入存量。";
  if (input.optics) return "每次入射角以局部法线为准。区分两镜夹角、单次入射角和首尾光束的方向夹角。";
  if (input.rolling)
    return "接触位置与随轮转动的标记点不同。无滑动时节圆接触处的两侧切向速度相同。符号按图中坐标轴与转动正向。";
  if (input.assembly)
    return "核对机架、主动杆与从动杆。仅在能闭合的角区间转动，到共线边界时说明哪两个交点重合。";
  return "读数由同一组参数求得。若使用几何约束，请指出哪一条约束在操作中保持不变。";
}
// Describe edges, not "short side"/"long side" guesses. For a circular
// mask the minimum distance is to the finite segment, not its supporting line.
function boundaryEvidence(input,shot){
  const regions=shot.objects.filter(o=>input.objects[o.index].shape);
  const name=o=>input.objects[o.index].shape;
  const result=[];
  for(const reading of input.readings){
    if(!reading.overlap || result.length>=2)continue;
    const pair=regions.filter(o=>reading.overlap.includes(name(o)));
    const circle=pair.find(o=>o.type==="circle");
    const polygon=pair.find(o=>o.type==="area");
    if(!circle || !polygon)continue;
    const center=circle.nodes[0];
    const edges=polygon.nodes.map((p,i)=>{
      const j=(i+1)%polygon.nodes.length;
      const q=polygon.nodes[j], x=q.x-p.x, y=q.y-p.y;
      const length=Math.hypot(x,y);
      const t=length ? Math.min(1,Math.max(0,((center.x-p.x)*x+(center.y-p.y)*y)/(length*length))) : 0;
      const nearest=Math.hypot(p.x-center.x+t*x,p.y-center.y+t*y);
      const farthest=Math.max(Math.hypot(p.x-center.x,p.y-center.y),Math.hypot(q.x-center.x,q.y-center.y));
      const tol=64*Number.EPSILON*Math.max(circle.r,nearest,farthest);
      const contact=nearest>circle.r+tol?"未接触":Math.abs(circle.r-nearest)<=tol?"刚接触":
        circle.r>=farthest-tol?"整段覆盖":"部分覆盖";
      return {edge:[polygon.refs[i],polygon.refs[j]],length:rounded(length),nearest:rounded(nearest),contact,
        midpoint:[rounded(p.x+x/2),rounded(p.y+y/2)]};
    });
    const lengths=edges.map(e=>e.length);
    const low=Math.min(...lengths),high=Math.max(...lengths);
    if(high>low)for(const e of edges){
      if(e.length===low)e.rank="最短边";
      if(e.length===high)e.rank="最长边";
    }
    result.push({read:reading.key,region:name(polygon),center:vector(center),radius:rounded(circle.r),edges});
  }
  return result;
}

function compactContact({ read, center, radius, edges }) {
  return { read, center, radius, edges: edges.map(e => [e.edge.join("–"), e.length, e.nearest, e.contact]) };
}

// A question can name an interior setting which isn't the initial state,
// an endpoint or an extremum. Replay small numeric candidates with the same
// compiler as the canvas. These are conditional observations, never inferred
// initial conditions. Keep specialised instruments on their own evidence path.
export function stageEvidence(lab, question = "") {
  const { input, defaults } = lab;
  const model = stageCompiler(input);
  function snapshot(p) {
    const shot=model.frame(p);
    const { measurements, points, vars } = shot;
    const read = Object.fromEntries(
      Object.entries(stageReadings(input, measurements)).map(([k, v]) => [k, rounded(v)]),
    );
    if(input.levels) {
      const {hits, intervals,probe}=sliceGraph(input.levels,vars.height,vars.abscissa);
      return {read,hits,intervals,probe};
    }
    if(input.trends)return {read,trends:trendsEvidence(input.trends,shot)};
    if(input.projections)return {read,projected:projectionEvidence(input.projections,shot)};
    if (input.span) {
      const contact = read.reachable && read.base ? { joint: vector(points.J), foot: vector(points.H) } : {};
      return { read, ...contact };
    }
    if (input.flight)
      return {
        read,
        H: rounded(vars.H),
        h: rounded(vars.h),
        position: vector(points.P),
        landing: vector(points.L),
      };
    if (input.motion)
      return {
        read,
        position: vector(points.P),
        decomposition: vars.direction ? [rounded(vars.aT), rounded(vars.aN)] : null,
      };
    if (input.chain?.rail) {
      const assembly = !vars.reachable ? "unreachable" :
        vars.singular ? "infinite" : vars.bipose ? "double" : "collinear";
      return {
        read, assembly, goal: vector(points.T), tip: vector(points.P),
        ...(vars.reachable && !vars.singular && { elbow: vector(points.J) }),
        ...(vars.bipose && { mirror: vector(points.K),
          midpointOnAxis: vector({x:(points.J.x+points.K.x)/2,y:(points.J.y+points.K.y)/2}) }),
      };
    }
    if (input.chain) {
      // At some singularities there are infinitely many nearest poses.
      // Only reference the pose actually drawn.
      return { read, elbow: vector(points.J), tip: vector(points.P), goal: vector(points.T) };
    }
    return { read };
  }
  const observations = input.stops.map((s, index) => ({
    index: index + 1,
    ...(s.event && {event:s.event}),
    set: s.set,
    ...snapshot({ ...defaults, ...s.set }),
  }));
  const move = input.points.filter((p) => p.drag).map(({ id, drag, dragY }) => ({ id, drag, dragY }));
  const evidence = { law: conclusions(input), initial: snapshot(defaults), observations, dragHandles: move };
  if (input.transition) {
    evidence.transition = transitionEvidence(input.transition, model);
    return evidence;
  }
  // A numeric readout alone cannot distinguish a point moving along a
  // guide from a changing value attached to a fixed point. Replay the
  // actual model at the same settings the learner can visit. Limit this
  // extra context to the free-graph path and to small diagrams.
  if (question && input.objects.some(o => ["circle", "wheel"].includes(o.type))) {
    const initial = strokeContacts(model.frame(defaults).objects, true);
    if (initial.length) evidence.initial.contacts = initial;
    for (const stop of observations.slice(0, 5)) {
      const contacts = strokeContacts(model.frame({ ...defaults, ...stop.set }).objects, true);
      if (contacts.length && JSON.stringify(contacts) !== JSON.stringify(initial)) stop.contacts = contacts;
    }
  }
  if (question && input.points.length <= 12) {
    const positions = (set) => {
      const { points } = model.frame({ ...defaults, ...set });
      return Object.fromEntries(input.points.map(({ id }) => [id, vector(points[id])]));
    };
    const initial = positions({});
    evidence.initial.xy = initial;
    for (const sample of observations.slice(0, 5)) {
      const changed = Object.entries(positions(sample.set)).filter(
        ([id, [x, y]]) => x !== initial[id][0] || y !== initial[id][1],
      );
      sample.changedXY = Object.fromEntries(changed);
    }
  }
  if(input.readings.some(r=>r.overlap)){
    const boundaries=boundaryEvidence(input,model.frame(defaults));
    if (boundaries.length) {
      evidence.initial.boundaries = boundaries;
      // Include contacts for presets too: a value already covered by a stop
      // is deliberately skipped when replaying literals below.
      for (const stop of observations.slice(0, 5)) {
        const frame = model.frame({ ...defaults, ...stop.set });
        stop.contact = boundaryEvidence(input, frame).map(compactContact);
      }
    }
  }
  if(question && model.controls.length===1 && !input.rigging && !input.optics) {
    const variation=sampleVariation(model);
    if(variation)evidence.variation=variation;
    const c=model.driver;
    const literals=question.slice(0,2200).normalize("NFKC").replace(/−/g,"-")
      .match(/[+-]?(?:[0-9]+(?:\.[0-9]+)?|\.[0-9]+)(?:[eE][+-]?[0-9]+)?/g)??[];
    const settings = new Set([defaults[c.key], ...observations.map(o=>o.set[c.key])]);
    const samples=[];
    for (const literal of literals) {
      const x=Number(literal);
      if (!Number.isFinite(x)||x<c.min||x>c.max||settings.has(x)) continue;
      if (c.discrete && Math.abs((x-c.min)/c.step-Math.round((x-c.min)/c.step))>1e-7) continue;
      settings.add(x);
      const set = {[c.key]:x};
      const sample={set,read:snapshot(set).read};
      if(evidence.initial.boundaries) {
        sample.contact = boundaryEvidence(input, model.frame(set)).map(compactContact);
      }
      samples.push(sample);
      if(samples.length===5)break;
    }
    if(samples.length)evidence.samples=samples;
  }
  if(input.rigging?.law) {
    const law=input.rigging.law;
    evidence.rigging={...law};
    if(law.system==="fixedPulley"){
      const M=Math.max(law.leftKg,law.rightKg), m=Math.min(law.leftKg,law.rightKg);
      evidence.rigging.forceBalance={
        M,m, positive:"重块向下、轻块向上，二者沿各自正向有同一加速度 a",
        equations:["M g − T = M a","T − m g = m a"],
        sum:"(M − m)g = (M + m)a",tension:"M(g − a) = m(g + a) = T",
      };
    }
  }
  const sliderCrank=sliderCrankEvidence(input,model);
  if(sliderCrank)evidence.sliderCrank=sliderCrank;
  if(input.slider) {
    const {source:{length:L},offset:d}=input.slider;
    evidence.slider={...input.slider};
    if(d!=null){
      const first=model.frame({w:0}).measurements.radius;
      const last=model.frame({w:L}).measurements.radius;
      evidence.slider.fullTravel={w:[0,L],originDistanceAtEnds:[first,last].map(rounded),
        range:[Math.min(first,last),Math.max(first,last)].map(rounded),law:"OP²=d²+(1−2d/L)w²"};
    }
  }
  if(input.layers) evidence.layers=layerEvidence(input,defaults);
  if(input.accumulation){
    const {source,maximum,minimum,events}=input.accumulation;
    const pieces=input.accumulation.pieces??[];
    const derivative=pieces.length<=16?pieces.map(({from,to,left,right,derivative})=>({
      u:[from,to],left:affineLabel(left),right:affineLabel(right),rightMinusLeft:affineLabel(derivative)
    })):undefined;
    const peak=accumulationTerms(input.accumulation,{start:maximum.intervals[0][0]});
    const decomposition=verifiedWindow(input.accumulation,maximum.intervals[0][0]);
    const comparison=windowComparisons(input.accumulation);
    evidence.accumulation={source,maximum,minimum,events,derivative,peak,decomposition,comparison};
  }
  if(input.helix) evidence.helix=input.helix;
  if(input.imaging?.parallel){
    const {screen,focal,unit,diameter,brightness,fixedScreen}=input.imaging;
    const mirror = 2 * focal - screen;
    const pair = !fixedScreen && input.stops.find(stop => stop.set.screenAt === mirror && mirror !== screen);
    const read = evidence.initial.read;
    evidence.imaging={parallel:true,screen,focal,unit,fixedScreen,brightness,
      ...(diameter!=null&&{diameter}),heightRatio:rounded((focal-screen)/focal),
      ...(pair && {symmetricScreens: {
        positions:[screen,rounded(mirror)],distanceToFocus:Math.abs(read.offset),
        spotRatio:read.spotRatio,...(diameter!=null && {spotWidth:read.spotWidth}),
      }}),
    };
  } else if(input.imaging){
    const {object,screen,sharp,unit,focal}=input.imaging;
    evidence.imaging={object,screen,sharp,unit,focal};
  }
  if(input.quotient) {
    const {excluded,limit,roots,allZero,yIntercept,cancelled,m,b,residue}=input.quotient;
    evidence.quotient={excluded,cancelled,limit,roots,allZero,yIntercept,m,b,residue};
  }
  if(input.levels) evidence.levels=input.levels.events.map(({range,count})=>({range,count}));
  if(input.intersections) evidence.intersections={events:input.intersections.events,initial:input.intersections.initialSummary};
  if(input.projections){
    const { minimum, maximum, unique, plans } = input.projections;
    // A user can reopen a variant first. Always supply both extremal
    // constructions and their row totals independently of the camera stops.
    const witnesses = plans.filter(p => p.kind !== "variant").map(({ kind, heights }) => ({
      kind, heights, rowTotals: heights.map(row => row.reduce((a, b) => a + b, 0)),
    }));
    const {ways,minimumWays}=input.projections;
    const arrangements=compactArrangements(input.projections);
    evidence.projections={minimum,maximum,unique,ways,minimumWays,witnesses,
      ...(arrangements?.length>1&&{arrangements})};
  }
  if (input.field) {
    const { roots, axisY, complete } = input.field;
    evidence.field = { roots, axisY, complete };
  }
  if (input.chain?.rail) {
    const rail = railMotion(input.chain);
    const coordinate = (t) => rounded(rail.control(t));
    evidence.rail = {
      endpoints: input.chain.rail,
      control: rail.key,
      reachable: rail.ranges.map(pair => pair.map(coordinate).sort((a,b) => a-b)),
      critical: rail.critical.map(coordinate),
    };
  }
  if (input.balance?.curves) {
    const { current, events, curves } = input.balance;
    // Supply the area of each signed lobe. A net integral over the entire
    // interval loses shortages and spill when either boundary is active.
    evidence.balance = { source: current, events };
    if (curves.current.length <= 12) {
      evidence.balance.intervals = curves.current.map(({ at,end,q0,q1,start }) => {
        const amount = (end-at)*(q0+q1)/2;
        const projected = start+amount;
        return { at,end,start,net:amount,shortage:Math.max(0,-projected),
          overflow:Math.max(0,projected-current.capacity),
          remaining:Math.min(current.capacity,Math.max(0,projected)) };
      });
    }
  }
  return evidence;
}

const clean = (x) =>
  String(x)
    .replace(/[\x00-\x1f<>\[\]*\x60$\\]/g, "")
    .slice(0, 36);

export function stageOpening(input, evidence) {
  const fmt = lessonReading(evidence.displayQuestion);
  const endpoint = x => {
    const text = fmt(x);
    return Number(text) === x ? text : "约 " + text;
  };
  const pair = (xy) => "(" + xy.map(fmt).join(", ") + ")";
  if (input.transition)
    return "左边是上一步的分布，右边是这一步的结果。流带越宽，转移量越大。拖动下方圆点，看看同一行的量从哪些状态汇入。";
  const located=input.stops?.find(s=>s.event);
  if(located) {
    const c=input.controls.find(k=>k.key===input.driver);
    const f=input.readings.find(k=>k.key===located.event.key);
    const {value,op}=located.event;
    // The solver may land one ulp off an exact root. Report the verified
    // target at equality; never round an unrelated small measurement away.
    const displayed = op === "first" && located.event.target === 0 && Math.abs(value) < 1e-12 ? 0 : value;
    const threshold = {atLeast:"不低于", atMost:"不高于", above:"超过", below:"低于"}[op];
    const action = threshold ? "首次"+threshold+located.event.target+clean(f.unit) :
      op==="first"?"达到目标":op==="min"?"取到采样低点":"取到采样高点";
    return "沿"+clean(c.label)+"从 "+endpoint(c.min)+clean(c.unit)+" 到 "+endpoint(c.max)+clean(c.unit)+" 观察，"+
      clean(f.label)+"在 "+fmt(located.set[c.key])+clean(c.unit)+(threshold?" 这一档":" 附近")+action+"，约为 "+fmt(displayed)+clean(f.unit)+"。";
  }
  if(input.rigging?.law){
    const law=input.rigging.law;
    if(law.system==="fixedPulley"){
      const side=law.heavy==="left"?"左":"右";
      const turn=law.turnAtSeconds;
      return side+"边较重，加速度向下，大小约为 "+fmt(law.heavyDownAcceleration)+" m/s²。两侧张力相同，都约为 "+fmt(law.tensionN)+" N。"+
        (turn?"到 "+fmt(turn)+" 秒时速度为零，随后反向。比较这一刻与计时起点的高度。":
         "拖动时间滑块，对照虚线量出两侧相反的位移。");
    }
    if(law.system==="springSupport"){
      const contacts=law.supports.map(o=>o.gap).sort((a,b)=>a-b);
      const cuts=[...new Set(contacts.filter(gap=>gap>0))].map(x=>x+" "+law.unit);
      return (cuts.length?"下压到 "+cuts.join("、")+" 时，有新的弹簧接触压板。":"各弹簧从一开始就接触压板。")+
        "拖动压板，看哪一根先缩短。每增加一根受压弹簧，总弹力的斜率就增加这根弹簧的劲度系数。";
    }
  }
  if(input.layers) return layerStatus(input.layers,stageCompiler(input).defaults);
  if (input.accumulation) {
    const p=input.accumulation, f=partLabel;
    const at=p.maximum.intervals.slice(0,5).map(([a,b])=>a===b?"u = "+f(a):f(a)+" ≤ u ≤ "+f(b));
    const all=p.maximum.intervals.length>5?"等位置":"";
    const name=input.readings[0].label;
    const d=evidence?.accumulation?.decomposition;
    const signs=d && d.belowMagnitude!=="0";
    const velocity=p.source.signal==="velocity";
    const why=signs?
      "看区间 ["+d.u+", "+d.end+"]。横轴上方面积为 "+d.above+"，下方面积为 "+d.belowMagnitude+"。"+
      "两部分相减得到"+(velocity?"位移":"定积分")+" "+d.signed+"，相加得到"+(velocity?"路程":"几何面积")+" "+d.absolute+"。":
      "窗口向右移动时，右侧多进来一条，左侧少掉一条。";
    return name+"最大为 "+f(p.maximum.value)+"，在 "+at.join(" 或 ")+all+" 时取得。"+why;
  }
  if(input.helix) return input.helix.law+" 拖动主图旋转视角，停在一圈处对比横向投影与轴向位移。";
  if(input.imaging?.parallel) {
    const p=input.imaging;
    const r=evidence.initial.read;
    const pair=evidence.imaging.symmetricScreens;
    const width=p.diameter!=null && Number.isFinite(r.spotWidth) && !r.focused
      ? "入射束径 "+fmtLens(p.diameter)+" "+p.unit+"，光斑直径 "+fmtLens(r.spotWidth)+" "+p.unit+"。" : "";
    const compare=pair
      ? "把屏移到镜后 "+fmtLens(pair.positions[1])+" "+p.unit+"，离焦距离相同，光斑一样大，但上下两条边缘光线的位置正好互换。"
      : p.fixedScreen ? "保持屏位，调节入射光强对照。" : "拖动光屏到焦平面前后对照。";
    return "平行光沿主轴入射。焦距 "+fmtLens(p.focal)+" "+p.unit+"，镜屏距 "+fmtLens(p.screen)+" "+p.unit+"。"+
      beamCaption(p,r)+width+compare;
  }
  if(input.imaging) return input.imaging.law+"平移蓝色透镜，观察从同一个物点发出的光能否在屏上重合。";
  if(input.quotient) return input.quotient.law+"拖动蓝色探针，直接对照原分母与函数值。";
  if (input.levels) return levelStatus(input.levels,stageCompiler(input).frame())+"沿纵向拖动横线，在空心点和折点处分别观察交点数的变化。";
  if (input.intersections) return input.intersections.opening;
  if(input.trends)return trendsOpening(input.trends,stageCompiler(input).frame());
  if (input.projections) return projectionOpening(input.projections,stageCompiler(input).frame());
  if (input.field) return input.field.opening;
  const { initial } = evidence,
    { read } = initial;
  const c = input.controls.find((k) => k.key === input.driver);
  const unit = clean(input.unit);
  if(input.slider){
    if(read.gap>0)return "水平开度超出杆长 "+fmt(read.gap)+unit+"，缩小开度后观察两端的运动。";
    const arc=input.slider.axes?.every(v=>v>0)? "P 的轨迹是第一象限内的四分之一"+(input.slider.axes[0]===input.slider.axes[1]?"圆":"椭圆")+"弧，包含两个轴上端点。":"";
    return arc+"水平开度 "+read.width+unit+"，竖直高度 "+fmt(read.height)+unit+"。"+
      (input.slider.offset==null?"拖动 B，观察两条直角边的变化。":"沿水平导轨拖动 B，观察 P 的轨迹和到原点的距离。");
  }
  if (input.span) {
    const { lower, upper } = input.span;
    const interval = "两支点相距 " + lower + " 到 " + upper + unit + " 时，两杆能接上。";
    if (!read.reachable)
      return interval + "当前相距 " + read.base + unit + "，两端至少还差 " + fmt(read.gap) + unit + "。";
    if (!read.base) return interval + "此时两支点重合，等长的两杆可以朝任意方向重合，不能围成三角形。";
    if (!read.height) return interval + "当前两杆在同一条直线上，面积为零。";
    return (
      interval +
      "底边长 " +
      read.base +
      unit +
      " 时，高为 " +
      fmt(read.height) +
      unit +
      "，面积为 " +
      fmt(read.area) +
      (unit ? unit + "²" : "") +
      "。"
    );
  }
  if (input.chain?.rail) {
    const [base, joint, slider] = input.chain.names ?? ["基点", "铰点", "滑块"];
    const { control, reachable } = evidence.rail;
    const key = control === "gx" ? "横坐标" : control === "gy" ? "纵坐标" : "距轨道起点";
    const intervals = reachable.map(([a,b]) => (a === b ? a : a + " 到 " + b) + unit);
    const domain = intervals.length
      ? slider + "沿导轨移动，" + key + "为 " + intervals.join(" 或 ") + " 时两杆能接上。"
      : "这段导轨上没有能让两杆接上的位置。";
    const target = slider + "现在位于 (" + initial.goal.join(", ") + ")";
    if (initial.assembly === "unreachable")
      return domain + target + "，杆端到它至少还差 " + fmt(read.residual) + unit + "。";
    if (initial.assembly === "infinite")
      return domain + target + "，与" + base + "重合。两杆等长，" + joint + "在圆周上有无穷多个位置。";
    if (initial.assembly === "collinear")
      return domain + target + "，两杆共线，" + joint + "只有一个位置 " + pair(initial.elbow) + "。";
    return domain + target + "，" + joint + "的两个位置为 " + pair(initial.elbow) +
      " 和 " + pair(initial.mirror) + "。切换分支可对照两者。";
  }
  if (input.chain) {
    const [a, b] = input.chain.lengths;
    const working =
      "两段杆的末端距基点最短 " + fmt(Math.abs(a - b)) + unit + "，最远 " + fmt(a + b) + unit + "。";
    const target = "目标 (" + initial.goal.join(", ") + ") 距基点 " + fmt(read.span) + unit;
    if (read.residual > 1e-10 * (a + b))
      return (
        working + target + "，最近能到 " + pair(initial.tip) + "，还差 " + fmt(read.residual) + unit + "。"
      );
    if (read.span < 1e-10 * (a + b)) return working + "目标在基点，两段等长的杆可以折回，转轴位置不唯一。";
    return (
      working +
      target +
      "。图中实线装配的转轴在 " +
      pair(initial.elbow) +
      "，第一段从水平向右量起转过 " +
      fmt(read.baseAngle) +
      "°，第二段相对第一段转过 " +
      fmt(read.jointAngle) +
      "°。"
    );
  }
  if (input.assembly) {
    const { min, max, inner, outer, fullTurn, regular } = input.assembly;
    return (
      "若主动杆转一整圈，两圆的圆心距会从 " +
      min +
      unit +
      " 变到 " +
      max +
      unit +
      "。两杆能接合的距离范围是 " +
      inner +
      " 到 " +
      outer +
      unit +
      "。" +
      (fullTurn
        ? regular
          ? "前一个区间完全落在后一个区间内，全程都有两个交点。"
          : "全周都能接合，但转到两圆相切处会出现临界位置。"
        : "部分角度的两圆没有交点，因而不能整转。")
    );
  }
  if (input.balance) {
    const { current } = input.balance;
    const change = evidence.observations.findLast((entry) => entry.set.elapsed > 0);
    if (change)
      return (
        clean(current.label) +
        "从 " +
        fmt(read.total) +
        clean(current.unit) +
        " 开始，经过 " +
        change.set.elapsed +
        clean(current.timeUnit) +
        " 后为 " +
        fmt(change.read.total) +
        clean(current.unit) +
        "。" +
        (change.read.prior != null
          ? "同一时刻，原方案为 " + fmt(change.read.prior) + clean(current.unit) + "。"
          : "")
      );
  }
  const fields = input.readings.filter((r) => r.key !== c.key &&
    !(r.expr === c.key && r.label === c.label && r.unit === c.unit));
  const label = (r, at) => {
    const value = at === read ? evidence.displayInitial?.[r.key] ?? at[r.key] : at[r.key];
    const text = fmt(value);
    return clean(r.label) + (Number(text) === value ? " " : "约 ") + text + clean(r.unit);
  };
  if (input.transmission?.source.kind === "belt") {
    const { rpm, angle, crossed, exampleDistance } = input.transmission.source;
    if (rpm && angle === undefined) {
      const speed = fields.find((r) => r.key === "beltSpeed");
      return (
        "主动轮每分钟转 " +
        rpm +
        " 圈，从动轮每分钟转 " +
        fmt(read.outRPM) +
        " 圈。" +
        (crossed ? "皮带交叉，两轮反向转动。" : "开口传动，两轮同向转动。") +
        "轮缘与皮带不打滑，" +
        label(speed, read) +
        "。" +
        (exampleDistance ? "图中轴距为示意值，转速比只取决于两个半径。" : "")
      );
    }
  }
  const main = input.transmission || input.rolling || input.optics;
  const target = input.transmission?.target ?? input.rolling?.target;
  const other = evidence.observations.find(
    (s) =>
      s.set[c.key] !== undefined && (target != null ? s.set[c.key] === target : s.set[c.key] !== c.value),
  );
  if (main && other) {
    const field = input.optics
      ? fields.find((r) => r.key === "beamChange")
      : (fields.find(
          (r) =>
            r.key ===
            (input.transmission
              ? input.transmission.source.kind === "belt"
                ? "output"
                : "shift"
              : input.rolling?.readings.output),
        ) ?? fields[0]);
    if (field)
      return (
        "把" +
        clean(c.label) +
        "调到 " +
        endpoint(other.set[c.key]) +
        clean(c.unit) +
        " 时，" +
        label(field, other.read) +
        "。"
      );
  }
  return (
    "初始" +
    clean(c.label) +
    "为 " +
    c.value +
    clean(c.unit) +
    (fields.length ? "，" : "") +
    fields
      .slice(0, 2)
      .map((r) => label(r, read))
      .join("，") +
    "。"
  );
}
