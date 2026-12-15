import { oscillatorModel } from "../physics-mcp/studio/oscillator.mjs";

// A single ideal spring at one deformation. F and x below are magnitudes.
// The attached mass changes the playback clock but not F or stored energy.
export function springState(q) {
  if (
    !/弹簧/.test(q) ||
    !/\d/.test(q) ||
    !/弹力|拉力|回复力|储能|储存|储藏|势能|弹性能|劲度|形变|伸长|压缩|胡克|倔强|弹性系数|周期|频率/.test(q)
  )
    return;
  if (
    /竖|悬|挂|吊|垂|下拉|上拉|重力|斜|摩擦|阻尼|空气|外力|恒力|电场|磁场|非理想|不连接|弹射|弹出|分离|平均|受迫|不同|相同|相互|断开|出一道|碰|反弹|撞|脱离|耦合|松弛|断裂|串联|并联|多根|两端各|两根|两个|另一|多次|再次|加倍|倍数|先后|再压|再拉|继续|动能|速度|加速度|相位|功率|做功|作功|最大|最小|平衡点外|非线性|原长|短了多少|图中|题图|如图|证明|上次|改为|改成|之前|只给|只要|文字|别画|不要|禁止|无图|不画|代码|未知外力|[<>±≈%]|[一二两三四五六七八九十百半]+(?:倍|厘米|分米|米|毫米|牛|千克|焦)/.test(
      q,
    )
  )
    return;
  let rest = q.replace(/n[·⋅*]?m(?:\^?-1|⁻1)/g, "n/m");
  const num = "(\\d+(?:\\.\\d+)?|\\.\\d+)",
    is = "(?:的)?(?:大小)?(?:为|是|等于|达到|=|:|了|有)?";
  function take(prefix, units) {
    const m = rest.match(new RegExp(prefix + is + num + units));
    if (!m) return;
    rest = rest.replace(m[0], "#");
    return Number(m[1]);
  }
  const K = take("(?:劲度系数|弹性系数|倔强系数|k)?", "(?:n/m|牛顿/米|牛/米|牛顿每米|牛每米)(?![a-z])");
  const mass = take("(?:质量|m)?", "(?:kg|千克)");
  const X = take(
    "(?:压缩量?|缩短|拉伸量?|拉长|拉开|伸长量?|形变量?|初始位移|振幅|x|a)",
    "(?:m|米)(?![a-z每/])",
  );
  const F = take("(?:弹力|拉力|回复力|压力|f)?", "(?:n|牛顿?)(?![a-z/每])");
  const E = take("(?:弹性势能|弹性能|势能|储能|储存|e_?p|e)?", "(?:j|焦耳?)(?![a-z])");
  if (
    /[\d=+\-/√]|内能|热量|电能|机械能|总能量|克|负|向左|向右|从.{1,5}到|重物|缓慢|绳子|初速|位移随|平均力/.test(
      rest,
    )
  )
    return;
  if (/周期|频率|简谐|振动/.test(q) && mass === undefined) return;
  if (mass === undefined && /质量|多久|时间|速率/.test(rest)) return;
  const known = [K, X, F, E].filter((v) => v !== undefined);
  if (known.length !== 2 || known.some((v) => !Number.isFinite(v) || v <= 0)) return;
  const k = K ?? (X !== undefined ? (F !== undefined ? F / X : (2 * E) / X ** 2) : F ** 2 / (2 * E));
  const x = X ?? (F !== undefined ? F / k : Math.sqrt((2 * E) / k));
  const force = k * x,
    energy = (force * x) / 2;
  if (!(energy > 1e-10 && force > 1e-10)) return;
  const compressed = /压缩|缩短/.test(q);
  if (compressed && /拉伸|拉长|伸长/.test(q)) return;
  const p = {
    mass: mass ?? 1,
    stiffness: k,
    vertical: 0,
    g: 9.8,
    displacement: compressed ? -x : x,
    velocity: 0,
    length: 0,
    duration: 0,
  };
  if (Object.entries(oscillatorModel.fields).some(([key, f]) => !(p[key] >= f.min && p[key] <= f.max)))
    return;
  const model = oscillatorModel.solve(p),
    initial = model.at(0);
  const f = (n) => String(+n.toPrecision(6));
  const note =
    mass === undefined
      ? "计算弹力和弹性势能不需要质量。为演示能量转换，画布另取 1 kg 物块，与水平轻弹簧相连。"
      : "画布使用质量为 " + f(mass) + " kg 的物块，水平放置，忽略摩擦。";
  const period =
    mass === undefined
      ? ""
      : "固有周期 $T=2\\pi\\sqrt{m/k}\\approx " +
        f(model.period) +
        "\\,\\mathrm{s}$，频率约 " +
        f(1 / model.period) +
        " Hz。";
  const relation =
    K === undefined
      ? X !== undefined
        ? F !== undefined
          ? "k=F/x"
          : "k=2E/x^2"
        : "k=F^2/(2E)"
      : X !== undefined
        ? "F=kx"
        : F !== undefined
          ? "x=F/k"
          : "x=\\sqrt{2E/k}";
  const first =
    "在弹性限度内，形变量和弹力均取大小。本题 $k\\approx " +
    f(k) +
    "\\,\\mathrm{N/m}$，$x\\approx " +
    f(x) +
    "\\,\\mathrm m$，弹力约 **" +
    f(Math.abs(initial.elasticForce)) +
    " N**，储存的弹性势能约 **" +
    f(initial.elastic) +
    " J**。由 $F=kx$ 和 $E=kx^2/2$ 可得 $" +
    relation +
    "$。";
  const motion =
    note +
    (compressed
      ? "向左压缩，弹力向右。"
      : /拉伸|拉长|伸长/.test(q)
        ? "向右拉伸，弹力向左。"
        : "以向右拉伸为例，同样大小的压缩储能相同。") +
    "从静止释放，弹力始终指向原长位置。" +
    period;
  const exchange =
    "弹力大小随形变量从零线性增加到 " +
    f(force) +
    " N。力与形变量图像下的三角形面积给出 $E=Fx/2\\approx " +
    f(energy) +
    "\\,\\mathrm J$。在能量图上拖回起点看储能，再拖到平衡点，全部振动能量转为动能。";
  return {
    args: { type: "spring_oscillator", parameters: p, output: "canvas", source: { scaleNote: note } },
    linkedPlot: true,
    body: [first, motion, exchange].join("\n\n"),
  };
}
