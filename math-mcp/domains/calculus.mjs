import { scalarCompiler } from "../scalar-expression.mjs";

// This factory runs in the MCP and in the same offline canvas as the renderer.
export function calculusDomain(h, inputs, lessonTargets) {
  h.assertKeys(inputs, ["expression", "mode", "domain", "title", "fixedX"]);
  const { expression, mode = "relationship", domain = [-3, 3], title = "变化率与累积" } = inputs;
  if (!["integral", "derivative", "relationship", "accumulation"].includes(mode)) throw Error("请选择积分、导数、累积率或微积分总览。");
  if (!Array.isArray(domain) || domain.length !== 2 || !domain.every(Number.isFinite)
      || Math.abs(domain[0]) > 10000 || Math.abs(domain[1]) > 10000 || domain[1] - domain[0] < .001) {
    throw Error("请给出能观察函数变化的有限区间。");
  }
  if (typeof title !== "string" || !title.trim() || title.length > 64) throw Error("请给出简短的数学场景名称。");
  const [lo, hi] = domain;
  const width = hi - lo;
  const {fixedX}=inputs;
  if(fixedX!==undefined && (mode!=="derivative"||!Number.isFinite(fixedX)||fixedX<=lo||fixedX>=hi))
    throw Error("固定切点必须在导数画布的给定观察区间内部。");
  const middle = (lo + hi) / 2;
  const increment = Math.min(.1, width / 100);
  const hasArea = mode === "integral" || mode === "relationship";
  const hasRate = mode === "derivative" || mode === "relationship";
  const hasAccumulation = mode === "relationship" || mode === "accumulation";
  const compiled = scalarCompiler({})(expression, true);
  const f = x => {
    const value = compiled({}, x);
    return Number.isFinite(value) && Math.abs(value) <= 1e9 ? value : NaN;
  };
  const fields = {
    ...(hasArea && {
      a: h.field("积分下限 a", lo, hi, increment, lo + width / 6),
      b: h.field("积分上限 b", lo, hi, increment, hi - width / 6),
      n: h.integer("矩形数量 n", 1, 200, 8),
      sample: { ...h.integer("取样位置", 0, 2, 1), choices: ["左端点", "中点", "右端点"] },
    }),
    ...(mode === "accumulation" && {a:h.field("累积起点 a",lo,hi,increment,lo)}),
    ...((hasRate || hasAccumulation) && {
      x0:h.field("观察位置 x",lo,hi,increment,fixedX??middle),
      h:h.field("间隔 Δx",fixedX===undefined?-width:lo-fixedX,fixedX===undefined?width:hi-fixedX,increment/10,
        fixedX===undefined?width/8:Math.min(width/8,(hi-fixedX)/2)),
    }),
  };

  let sampleBudget=0;
  function simpson(fn, left, right, a, b, c, previous, tolerance, depth) {
    const mid = (left + right) * .5;
    const d = fn((left + mid) * .5);
    const e = fn((mid + right) * .5);
    const one = (mid - left) * (a + 4 * d + b) / 6;
    const two = (right - mid) * (b + 4 * e + c) / 6;
    if (!Number.isFinite(one + two)) return NaN;
    const error = one + two - previous;
    const estimate = one + two + error / 15;
    // Dyadic sample points can all land on zeros of the same periodic function.
    // A three-point Gauss estimate checks each panel at independent abscissae.
    const half=(right-left)/2,off=half*Math.sqrt(3/5),g1=fn(mid-off),g2=fn(mid+off);
    if(!Number.isFinite(g1)||!Number.isFinite(g2))return NaN;
    const gauss=half*((5/9)*(g1+g2)+(8/9)*b);
    tolerance??=1e-8*(right-left)*Math.max(Math.abs(a),Math.abs(b),Math.abs(c),Math.abs(d),Math.abs(e),Math.abs(g1),Math.abs(g2));
    if(Math.abs(error)<=15*tolerance&&Math.abs(gauss-estimate)<=4*tolerance)return estimate;
    if (!depth) return NaN;
    const leftArea=simpson(fn,left,mid,a,d,b,one,tolerance/2,depth-1);
    return Number.isFinite(leftArea)?leftArea+simpson(fn,mid,right,b,e,c,two,tolerance/2,depth-1):NaN;
  }
  function integral(fn, a, b) {
    if (a === b) return 0;
    function sampled(x) {
      if(sampleBudget<=0)return NaN;
      sampleBudget--;
      return fn(x);
    }
    const direction = Math.sign(b - a);
    const left = Math.min(a, b), dx = Math.abs(b - a) / 12;
    let area = 0;
    for (let i = 0; i < 12; i++) {
      const x = left + i * dx, y = left + (i + 1) * dx;
      const p=sampled(x),q=sampled((x+y)/2),r=sampled(y);
      const estimate = dx * (p + 4 * q + r) / 6;
      if (!Number.isFinite(estimate)) return NaN;
      area += simpson(sampled, x, y, p, q, r, estimate, undefined, 48);
      if (!Number.isFinite(area)) return NaN;
    }
    return direction * area;
  }
  function crossing(left,right,sign) {
    // Certify a zero at the origin before bisection. Never round a nearby nonzero root to 0.
    if (left<=0 && right>=0 && f(0)===0) return 0;
    for(let i=0;i<80;i++){
      const mid=left+(right-left)/2;
      if(mid===left||mid===right)break;
      const y=f(mid);if(!Number.isFinite(y))return null;
      if(y===0)return mid;
      if(Math.sign(y)===sign)left=mid;else right=mid;
    }
    return left+(right-left)/2;
  }
  function signedRegions(start, end, oriented, magnitude) {
    if (!(start < end) || !Number.isFinite(oriented) || !Number.isFinite(magnitude)) return [];
    const boundaries = [start];
    let previous;
    for (let i = 0; i <= 192; i++) {
      const x = start + (end - start) * (i / 192), y = f(x);
      if (!Number.isFinite(y)) return [];
      if (!y) continue;
      if (previous && Math.sign(y) !== previous.sign) {
        const root=crossing(previous.x,x,previous.sign);
        if(root===null)return [];
        boundaries.push(root);
        if (boundaries.length > 8) return [];
      }
      previous = { x, sign: Math.sign(y) };
    }
    boundaries.push(end);
    const regions = boundaries.slice(1).map((to, i) => {
      const from = boundaries[i];
      return { from, to, area: integral(f, from, to) };
    });
    const net = regions.reduce((sum, region) => sum + region.area, 0);
    const absolute = regions.reduce((sum, region) => sum + Math.abs(region.area), 0);
    const tolerance = 1e-6 * Math.max(1, magnitude);
    return Math.abs(net - oriented) < tolerance && Math.abs(absolute - magnitude) < tolerance ? regions : [];
  }
  function slopeAt(x) {
    const dx = width * .00002;
    const y = f(x);
    const left = x - 2 * dx < lo ? NaN : (3 * y - 4 * f(x - dx) + f(x - 2 * dx)) / (2 * dx);
    const right = x + 2 * dx > hi ? NaN : (-3 * y + 4 * f(x + dx) - f(x + 2 * dx)) / (2 * dx);
    const derivative = Math.abs(left - right) <= .0001 * Math.max(1, Math.abs(left), Math.abs(right)) ? (left + right) / 2 : NaN;
    return {left,right,derivative};
  }
  const curve = Array.from({ length: 401 }, (_, i) => {
    const x = lo + width * i / 400;
    return [x, f(x)];
  });
  const ys = curve.map(([, y]) => y).filter(Number.isFinite).sort((a, b) => a - b);
  if (ys.length < 2) throw Error("函数在给定区间内没有足够的有限实数值。");
  const yMin = Math.min(0, ys[Math.floor(ys.length * .008)]);
  const yMax = Math.max(0, ys[Math.ceil((ys.length - 1) * .992)]);
  const pad = Math.max(.2, (yMax - yMin) * .14);
  const bounds = [lo - width * .04, hi + width * .04, yMin - pad, yMax + pad];
  const displayExpression=String(expression).replace(/\bpi\b/g,"π")
    .replace(/([\d)π])\*(?=[xπ(])/g,"$1").replaceAll("*","·").replace(/\^(-?\d+)/g,(_all,n)=>
    [...n].map(ch=>ch==="-"?"⁻":"⁰¹²³⁴⁵⁶⁷⁸⁹"[Number(ch)]).join(""));

  function solve(p, _inputs, { focus, verifiedRegions } = {}) {
    sampleBudget=120000;
    if(fixedX!==undefined && p.x0!==fixedX)throw Error("P 的横坐标固定在 "+h.format(fixedX)+"。拖动 Q 或修改 Δx 即可。");
    const series = [h.line(curve, "ink")];
    const markers = [], readings = [], legend = [["ink",mode==="integral"||mode==="accumulation"?"被积函数 f(x)":"原函数"]], rectangles = [], fills = [];
    const notes = [];
    const add = (key, label, value) => readings.push(h.reading(key, label, value));
    const showArea = hasArea && !["secant", "tangent", "strip"].includes(focus);
    const showRate = hasRate && !["rectangles", "signed", "strip", "accumulation"].includes(focus);
    let accumulation, regions;

    if (showArea) {
      const start = Math.min(p.a, p.b), end = Math.max(p.a, p.b);
      const dx = (end - start) / p.n;
      let sum = 0, sumMagnitude = 0;
      for (let i = 0; i < p.n && dx > 0; i++) {
        const from = start + i * dx;
        // Left/right name the visible ends of each rectangle. Reversing the
        // orientation changes its signed width without changing the sample.
        const position = p.sample / 2;
        const y = f(from + position * dx);
        rectangles.push({ from, to: from + dx, y });
        sum += y * dx;
        sumMagnitude += Math.abs(y * dx);
      }
      if (Math.abs(sum)<sumMagnitude*Number.EPSILON*p.n) sum=0;
      if (p.b < p.a) sum = -sum;
      const raw = integral(f, p.a, p.b);
      const magnitude = integral(x => Math.abs(f(x)), start, end);
      // Discard only floating-point cancellation noise relative to the area.
      // A tiny positive function must keep its nonzero integral.
      const exact = Number.isFinite(magnitude) && Math.abs(raw) <= 16 * Number.EPSILON * magnitude ? 0 : raw;
      const oriented = Math.sign(p.b - p.a) * exact;
      add("integral", "净面积（有向积分）", exact);
      if(mode==="integral")add("geometricArea","几何总面积",magnitude);
      add("riemann", "黎曼和", sum);
      const difference = Math.abs(sum - exact);
      add("error", "绝对误差", difference <= 16*Number.EPSILON*Math.max(sumMagnitude,Math.abs(exact)) ? 0 : difference);
      add("positive", "轴上面积", Math.max(0,(magnitude + oriented) / 2));
      add("negative", "轴下面积大小", Math.max(0,(magnitude - oriented) / 2));
      if(mode==="integral")add("areaGap","总面积与净面积之差",Math.max(0,magnitude-exact));
      if (verifiedRegions && mode === "integral") regions = signedRegions(start, end, oriented, magnitude);
      markers.push(
        h.marker(p.a, 0, "a", { color: "blue", dragX: "a" }),
        h.marker(p.b, 0, "b", { color: "rose", dragX: "b" }),
      );
      const shaded=focus==="signed"||mode==="integral";
      if(shaded&&end>start&&Number.isFinite(magnitude)){
        let region=[],sign=0;
        function finish(){
          if(region.length>=2&&sign!==0){
            fills.push({color:sign>0?"blue":"rose",alpha:focus==="signed"?"4b":"21",
              points:[[region[0][0],0],...region,[region.at(-1)[0],0]]});
          }
          region=[];sign=0;
        }
        for(let i=0;i<=250;i++){
          const x=start+(end-start)*i/250,y=f(x);
          if(!Number.isFinite(y)){finish();continue;}
          const now=Math.sign(y),previous=region.at(-1);
          if(now===0){
            region.push([x,0]);finish();region=[[x,0]];continue;
          }
          if(previous&&sign!==0&&sign!==now){
            const zero=crossing(previous[0],x,sign);
            if(zero!==null)region.push([zero,0]);
            finish();if(zero!==null)region.push([zero,0]);
          }
          sign=now;region.push([x,y]);
        }
        finish();
        if(mode==="integral"&&end-start>.08*width){
          const d=p.b-p.a;
          series.push(h.line([[p.a+.43*d,0],[p.a+.57*d,0]],"dim",{arrow:true,role:"integration-direction",width:1.7}));
        }
      }
      if(focus==="signed")legend.push(["blue","轴上区域"],["rose","轴下区域"]);
      else legend.push(["blue","轴上矩形"],["rose","轴下矩形"]);
      if (!Number.isFinite(exact) || !Number.isFinite(magnitude)) notes.push("该区间内积分无法可靠核验。缩小范围或避开间断点。");
      if(p.b<p.a)notes.push("沿 a → b 从右往左，横向小段宽度为负。有向积分变号，轴上和轴下区域的几何面积保持不变。");
      if(p.b===p.a)notes.push("积分端点重合，区间宽度为零，有向积分和几何总面积都为零。");
    }
    if (showRate) {
      const x = p.x0, next = Math.max(lo, Math.min(hi, x + p.h)), dx = next - x;
      const y = f(x), other = f(next), {left,right,derivative:tangent} = slopeAt(x);
      const secant = dx ? (other - y) / dx : NaN;
      if(Number.isFinite(y)&&(fixedX===undefined||dx!==0))
        markers.push(h.marker(x,y,"P",{color:"blue",...(fixedX===undefined?{dragX:"x0"}:{}),labelSide:"left"}));
      if(Number.isFinite(other)&&(fixedX!==undefined||Math.abs(dx)>width*.000002))
        markers.push(h.marker(next,other,dx===0?"P = Q":"Q",{color:"amber",dragX:"h",originX:x}));
      const line = slope => [[lo, y + slope * (lo - x)], [hi, y + slope * (hi - x)]];
      if (Number.isFinite(secant)) {
        series.push(h.line(line(secant), "amber", { dash: true }));
        legend.push(["amber", "割线"]);
      }
      if (Number.isFinite(tangent) && (focus !== "secant" || fixedX!==undefined)) {
        series.push(h.line(line(tangent), "blue"));
        legend.push(["blue", "切线"]);
      }
      if(fixedX!==undefined){
        add("fixedPointX","固定点 P 横坐标",x);
        notes.push("固定点 P("+h.format(x)+", "+h.format(y)+")。拖动 Q 或调节 Δx，从 P 两侧比较割线和蓝色切线。");
      }
      add("interval", "实际间隔 Δx", dx);
      add("secant", "平均变化率", secant);
      add("derivative", "切线斜率（数值）", tangent);
      add("leftRate", "左侧斜率（数值）", left);
      add("rightRate", "右侧斜率（数值）", right);
      if (!dx) notes.push("P 和 Q 重合，割线斜率无定义。比较两侧的极限来判断导数。");
      if (!Number.isFinite(tangent)) notes.push("这个点没有可核验的双侧切线，可能在端点、尖点或间断处。");
    }
    if (hasAccumulation && (!focus || focus === "strip" || focus === "accumulation")) {
      const x = p.x0, next = Math.max(lo, Math.min(hi, x + p.h)), dx = next - x;
      const area = integral(f, p.a, x), delta = integral(f, x, next);
      const points = [[lo, integral(f, p.a, lo)]];
      const step = width / 120;
      for (let i = 1; i <= 120; i++) {
        const left = lo + step * (i - 1), right = left + step;
        const inc = step * (f(left) + 4 * f((left + right) / 2) + f(right)) / 6;
        points.push([right, points[i - 1][1] + inc]);
      }
      const valid = points.map(([, y]) => y).filter(Number.isFinite);
      if (valid.length) {
        const bottom = Math.min(0, ...valid), top = Math.max(0, ...valid), margin = Math.max(.15, (top - bottom) * .13);
        const accumulatedSeries = [h.line(points, "blue")];
        const tangentSpan = width*.13;
        const height = f(x);
        if (focus !== "accumulation" && Number.isFinite(area) && Number.isFinite(height)) {
          const left = Math.max(lo, x - tangentSpan), right = Math.min(hi, x + tangentSpan);
          accumulatedSeries.push(h.line([[left,area+height*(left-x)],[right,area+height*(right-x)]], "ink", {dash:true}));
          if (dx && Number.isFinite(delta)) {
            accumulatedSeries.push(h.line([[x,area],[next,area+delta]], "amber"));
          }
        }
        accumulation = h.plot([bounds[0], bounds[1], bottom - margin, top + margin],
          accumulatedSeries,
          [h.marker(x, area, "A(x)", { color: "blue", labelSide:"left" }), h.marker(next, area + delta, "A(x+Δx)", { color: "amber" })]
            .filter(point => Number.isFinite(point.y)),
          { caption: focus==="accumulation" ? "累积曲线 A(x)" : "累积曲线 A(x) · 虚线为切线", syncX: true });
      }
      const showAccumulated = focus === "accumulation";
      if (showAccumulated || focus === "strip" || mode === "accumulation") {
        markers.push(h.marker(x, 0, "x", { color: "blue", dragX: "x0", labelSide:"left" }),
          h.marker(showAccumulated?p.a:next, 0, showAccumulated?"a":"x+Δx",
            showAccumulated?{color:"blue",dragX:"a"}:{color:"amber",dragX:"h",originX:x}));
        const begin = showAccumulated ? p.a : x, end = showAccumulated ? x : next;
        const color = showAccumulated ? "blue" : "amber";
        const strip = [[begin,0], ...Array.from({length:73}, (_,i)=>{
          const s=begin+(end-begin)*i/72;
          return [s,f(s)];
        }), [end,0]];
        if (begin!==end && strip.every(([, y]) => Number.isFinite(y))) fills.push({points:strip,color});
        legend.push([color,showAccumulated?"累积面积":"新增条带"]);
      }
      add("accumulated", "到 x 的累积量 A(x)", area);
      add("added", "新增累积量 ΔA", delta);
      add("areaRate", "平均累积速率 ΔA/Δx", dx ? delta / dx : NaN);
      add("height", "函数高度 f(x)", f(x));
    }
    return {
      formula: "f(x) = " + displayExpression,
      diagram: h.plot(bounds, series, markers, { rectangles:focus==="signed"?[]:rectangles, fills }),
      secondary: accumulation,
      readings, legend, lessonTargets,
      ...(regions?.length && { signedRegions: regions }),
      controls: [...new Set([
        ...(showArea?["a","b","n","sample"]:[]),
        ...(showRate?(fixedX===undefined?["x0","h"]:["h"]):[]),
        ...(accumulation?["a","x0","h"]:[]),
      ])],
      details: [
        ...(hasArea || hasAccumulation ? ["参考积分由自适应数值积分计算。正面积与负面积大小按曲线与横轴之间的区域分别计算。"] : []),
        ...(hasRate ? ["割线用两点差商，切线用左右两侧分别取样。两侧趋近不同的值时，这里没有双侧导数。"] : []),
        ...notes,
      ],
      summary: notes.join(" ") || (focus === "accumulation" ? "拖动上限，观察面积如何积累到下方的 A(x)。"
        : focus === "strip" || mode === "accumulation" ? "上图的新增条带与下图的累积增量对应。"
        : hasArea && showArea ? "拖动区间端点，或改变矩形数量与取样位置。" : "拖动 P、Q，对照割线和切线斜率。"),
    };
  }
  return { title, fields, lessonTargets, solve };
}
