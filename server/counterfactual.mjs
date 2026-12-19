// Keep the observation and the counterfactual on the same solver revision.
// No generated answer or value sent by the client participates in the key.
import { separation, sweepValues } from "./constructed-audit.mjs";
import { createHash } from "node:crypto";
import { currentObservation } from "./lab-replay.mjs";
import { liveConcept } from "./experiment-probes.mjs";

const n = (v) => Number(v.toPrecision(5));
const changes = {
  lamps: [
    "直流电路",
    "supply",
    "电源电压",
    " V",
    [3, 6, 9],
    "totalCurrent",
    "总电流",
    " A",
    "接线和电阻不变时，闭合电路的总电流与电压成正比，断路时没有电流。",
    "只要电阻不变，电流就不变",
    "先看回路是否连通。",
  ],
  ellipse_foci: [
    "椭圆焦点",
    "angle",
    "参数角",
    "°",
    [0, 90, 180],
    "sum",
    "两条焦半径之和",
    "",
    "同一椭圆上任一点到两焦点的距离和等于长轴长。",
    "离开长轴后距离和一定增加",
    "比较每段长度和总长度。",
  ],
  vector_complex: [
    "向量旋转",
    "angle",
    "旋转角",
    "°",
    [90, -45, 180],
    "norm",
    "向量模长",
    "",
    "旋转保持向量长度，坐标可以改变。",
    "转过的角度越大，模长越长",
    "比较原向量和旋转后向量的长度。",
  ],
  routeMotion: [
    "路程和位移",
    "travelPercent",
    "行程进度",
    "%",
    [50, 25, 100],
    "distance",
    "累计路程",
    " m",
    "路程逐段累加，折返不抵消，停止后路程不再增加。",
    "每次回头，路程就减小",
    "把每段路径的长度加起来。",
  ],
  rainbow: [
    "彩虹几何",
    "altitude",
    "太阳高度",
    "°",
    [15, 35, 55],
    "anti",
    "反日点仰角",
    "°",
    "反日点与太阳关于观察者中心对称，仰角取太阳高度的相反数。",
    "反日点和太阳一起升高",
    "背对太阳，想象把连线穿过眼睛继续延伸。",
  ],
  lunar: [
    "月相",
    "elongation",
    "日月角距",
    "°",
    [90, 180, 0],
    "visibleLight",
    "可见月面中明亮部分的比例",
    "%",
    "新月、半月、满月对应的比例依次约为 0、50%、100%。",
    "月球始终有一半受光，所以看到的亮面不变",
    "从地球看，有多少受光部分朝着你？",
  ],
  eclipses: [
    "日月食",
    "elongation",
    "月球轨道相位",
    "°",
    [90, 180, 0],
    "illuminated",
    "可见亮面比例（忽略遮挡）",
    "%",
    "月球相对太阳的位置决定能看到多少受光面，食相还取决于是否接近交点。",
    "亮面比例由影锥大小决定",
    "先忽略地球的影子，观察光从哪边照来。",
  ],
  leaf: [
    "光合与呼吸",
    "light",
    "相对光照",
    "",
    [20, 80, 0],
    "net",
    "净光合速率",
    "",
    "模型中呼吸速率固定，光合作用随光照增强而逐渐趋于饱和。",
    "只要有光，呼吸就停止",
    "净值要减去呼吸消耗。",
  ],
  trianglePair: [
    "三角形面积",
    "apexRatio",
    "顶点水平位置",
    "%",
    [0, 50, 120],
    "area",
    "面积",
    " cm²",
    "底和高不变，面积等于底乘高的一半。",
    "斜边变长面积一定增加",
    "找出哪条线段表示高。",
  ],
  fourierSquare: [
    "傅里叶级数",
    "termCount",
    "非零谐波项数",
    "",
    [3, 7, 21],
    "harmonic",
    "最高谐波次数",
    "",
    "对称方波的第 n 个非零谐波是第 2n−1 次谐波。",
    "每多一项，最高频次只增加 1",
    "列出 1、3、5 的规律。",
  ],
  cartPendulum: [
    "加速参考系",
    "cartAccel",
    "水平加速度",
    "m/s²",
    [-4, 0, 6],
    "tilt",
    "有符号偏角",
    "°",
    "平衡时 tan θ = −a/g，向右为正。",
    "偏角只看车速",
    "先确定加速度方向，再看竖直虚线。",
  ],
  curveArea: [
    "曲线围成的面积",
    "sweep",
    "扫过区间",
    "%",
    [25, 50, 100],
    "painted",
    "已涂面积",
    "",
    "每增加一条竖条，累积的是上、下函数之差。",
    "只计算上方函数的积分",
    "把新增部分看作一排竖条。",
  ],
  linkage: [
    "机械传动",
    "rpm",
    "曲柄转速",
    " r/min",
    [6, 15, 24],
    "period",
    "往返周期",
    " s",
    "每转一圈完成一次往返，周期为 60 除以每分钟转数。",
    "周期随转速成正比",
    "想想每分钟的圈数和每圈用时。",
  ],
  projectile: [
    "抛体运动",
    "vx",
    "水平初速",
    " m/s",
    [2, 6, 12],
    "speed",
    "同一时刻的速率",
    " m/s",
    "忽略空气阻力，水平和竖直速度按勾股关系合成。",
    "两个方向的速度直接相加",
    "竖直速度没有改变。",
  ],
  magnetic: [
    "磁场中的圆周运动",
    "mass",
    "质量",
    " kg",
    [1, 2, 3],
    "speed",
    "速率",
    " m/s",
    "洛伦兹力垂直于速度，不改变动能。",
    "质量增加使磁场做功",
    "检查磁场力与速度之间的夹角。",
  ],
  spring_oscillator: [
    "弹簧振动",
    "stiffness",
    "劲度系数",
    " N/m",
    [4, 16, 36],
    "period",
    "振动周期",
    " s",
    "同一质量下周期与劲度系数的平方根成反比。",
    "周期与劲度系数成正比",
    "用 T = 2π√(m/k) 检查比例。",
  ],
  coupled_spring_collision: [
    "碰撞与能量",
    "stiffness",
    "劲度系数",
    " N/m",
    [1, 3, 6],
    "energy",
    "系统总能量",
    "",
    "初态不变，弹力只改变能量分配。",
    "更硬的弹簧会给系统补充能量",
    "关注整个系统。",
  ],
  refraction: [
    "反射与折射",
    "n2",
    "第二介质折射率",
    "",
    [1, 1.5, 2],
    "reflection",
    "反射角",
    "°",
    "反射角等于入射角，折射率会影响折射光。",
    "反射角遵从折射定律",
    "这次看法线同侧的入射区。",
  ],
  wave: [
    "波的传播",
    "frequency",
    "频率",
    " Hz",
    [1, 2, 4],
    "waveSpeed",
    "模型中的波速",
    " m/s",
    "此处固定波长来比较不同波，波速为频率乘波长。",
    "波速只由振幅决定",
    "看清固定的是波长，不限定为同一介质。",
  ],
  gas: [
    "气体状态",
    "pressure",
    "初始压强",
    " Pa",
    [50000, 100000, 150000],
    "isothermal",
    "当前进度的等温压强",
    " Pa",
    "体积比不变，等温过程的压强与初始压强成正比。",
    "温度不变意味着压强一定不变",
    "比较两次实验中的体积比。",
  ],
  circuit: [
    "直流电路",
    "voltage",
    "电源电动势",
    " V",
    [3, 6, 9],
    "total",
    "总电流",
    " A",
    "开关断开时总电流为零，闭合时其大小由电动势和总电阻决定。",
    "电流只看支路数量",
    "先看开关，再看总电阻。",
  ],
  sorting: [
    "算法执行",
    "step",
    "动画帧序号（从 0 开始）",
    "",
    [1, 2, 0],
    "comparisons",
    "截至此帧的比较次数",
    " 次",
    "只有比较操作才增加比较次数，移动和交换单独计数。",
    "每一帧一定多比较一次",
    "观察两帧间有没有比较操作。",
  ],
};

function experiment(kind, p, input) {
  if (kind === "constructed_plot") {
    if (input.title === "阶跃光纤 · 导光与漏光" && input.controls?.theta)
      return [
        "光纤导光",
        "theta",
        "端面入射角",
        "°",
        sweepValues(input.controls.theta).reverse(),
        "incidence",
        "侧壁入射角",
        "°",
        "端面角增大时，芯内光与轴夹角增大，而它与侧壁法线的夹角减小。",
        "端面和侧壁的法线方向相同，所以入射角同步增大。",
        "找出两个界面各自的法线。",
      ];
    if (input.title === "旋转液面 · 从静止到刚好溢出" && input.controls?.omega)
      return [
        "旋转液面",
        "omega",
        "角速度",
        " rad/s",
        sweepValues(input.controls.omega).reverse(),
        "edge",
        "杯壁水深",
        " m",
        "稳定共转时液面向外升高，水量不变，中心同时降低。",
        "水量不变意味着各处的水深都不变。",
        "同时观察杯壁和中心处的液面。",
      ];
    if (input.title === "交叉连杆 · 等长中铰机构" && input.controls?.d)
      return [
        "定长连杆",
        "d",
        "两底端间距",
        " m",
        sweepValues(input.controls.d).reverse(),
        "height",
        "台面高度",
        " m",
        "整杆长度不变，水平跨度和高度的平方和固定。",
        "水平跨度增大，台面一定随之升高。",
        "把整杆看成直角三角形的斜边。",
      ];
    if (input.title === "靠墙矩形 · 等分围栏" && input.controls?.depth) {
      const end = input.controls.depth.max;
      return [
        "固定用料下的面积",
        "depth",
        "菜园宽度",
        " m",
        [end / 2, end / 4, (3 * end) / 4],
        "area",
        "菜园面积",
        " m²",
        "总长度一定，宽度变大会挤占沿墙长度。比较两个长宽乘积。",
        "宽度增加总能让菜园更大。",
        "看一眼各道隔栏用了多少篱笆。",
      ];
    }
    if (/平行四边形/.test(input.title) && Object.keys(input.controls ?? {}).length === 1) {
      const [[key, f]] = Object.entries(input.controls);
      const area = input.readings?.find((r) => /^面积/.test(r.label));
      if (area && Number.isFinite(Number(area.expression)))
        return [
          "平行四边形面积",
          key,
          f.label || key,
          "",
          sweepValues(f),
          area.key,
          area.label,
          "",
          "比较两次的底与对应的高。平行于底的移动不会改变垂直距离。",
          "边长改变，面积一定也会改变。",
          "画出高，再比较平移前后的垂直距离。",
        ];
    }
    if (input.title === "无盖盒 · 剪角与折线" && input.controls?.cut) {
      const { max, label } = input.controls.cut;
      return [
        "无盖盒的体积",
        "cut",
        label,
        "",
        [max * 0.8, max / 3, max / 6],
        "volume",
        input.readings.find((r) => r.key === "volume").label,
        "",
        "盒高等于剪角边长，底长和底宽却都缩短了。比较两次的底面积与盒高的乘积。",
        "剪角越大，盒子越高，体积就一定越大。",
        "把剪口调到短边的一半，看看盒底还剩多少。",
      ];
    }
    const pair = separation(input);
    if (pair && Object.keys(input.controls ?? {}).length === 1) {
      const [[key, field]] = Object.entries(input.controls);
      if (
        /时间|时刻/.test(field.label) &&
        String(pair.reading.expression)
          .match(/[A-Za-z][A-Za-z0-9_]*/g)
          ?.includes(key)
      )
        return [
          "相对运动与间距",
          key,
          field.label,
          "",
          sweepValues(field).reverse(),
          pair.reading.key,
          pair.reading.label,
          "",
          "分别计算两点横坐标之差和纵坐标之差，比较两次的平方和。",
          "只要两个点都在运动，它们的间距就一定越来越大。",
          "先看两点连线在水平和竖直方向上的投影。",
        ];
    }
    // Ask about a reading that actually depends on the selected control.
    for (const [key, f] of Object.entries(input.controls ?? {})) {
      const metric = [...(input.readings ?? [])].reverse().find(
        (r) =>
          String(r.expression).trim() !== key &&
          String(r.expression)
            .match(/[A-Za-z][A-Za-z0-9_]*/g)
            ?.includes(key),
      );
      if (!metric) continue;
      return [
        "变量与读数",
        key,
        f.label || key,
        "",
        sweepValues(f),
        metric.key,
        metric.label,
        "",
        "保持其余参数不变，把两次取值分别代入图中的关系式，再比较读数。",
        "控件增大时，所有读数都必然增大。",
        "先固定其他条件，再看这个量怎样参与计算。",
      ];
    }
  }
  if (kind === "progression")
    return input.mode === "interest"
      ? [
          "单利与复利",
          "periodIndex",
          "计息年数",
          " 年",
          [1, 2, input.limit],
          "extra",
          "复利与单利的差额",
          " 元",
          "正利率时，复利会在下一年对先前的利息再计息。",
          "只要利率相同，本息永远相等",
          "对照两种方式的计息基数。",
        ]
      : [
          "等差数列",
          "periodIndex",
          "项数",
          "",
          [1, 2, input.limit],
          "term",
          "最后一项的值",
          "",
          "每增加一项，末项就加一次公差，公差可以是负数或零。",
          "项数越大，末项一定越大",
          "先看公差的正负。",
        ];
  if (kind === "freeSurface" && !p.slosh)
    return [
      "加速水槽",
      "tankAccel",
      "水平加速度",
      " m/s²",
      [0, 2, -4],
      "depthGap",
      "两壁水深差的绝对值",
      " cm",
      "平衡液面斜率的大小为 |a|/g，露底后还要考虑实际湿底宽度。",
      "加速度只影响水槽速度，不影响液面",
      "对照铅垂方向和等效重力方向。",
    ];
  if (kind === "dissection")
    return input.mode === "odd"
      ? [
          "奇数求和",
          "placed",
          "拼好的层数",
          "",
          [0, 1, p.n],
          "tiles",
          "总方格数",
          " 格",
          "每加一层，方形的边长增加 1，总数等于层数的平方。",
          "每层增加同样多的方格",
          "看看最外层的形状。",
        ]
      : [
          "勾股拼图",
          "a",
          "直角边 a",
          "",
          [3, 5, 8],
          "frameArea",
          "外框面积",
          "",
          "外框是边长 a+b 的正方形。",
          "拼图总面积与边长无关",
          "沿外框数一数每一边由哪两段组成。",
        ];
  if (kind === "referenceFrames") {
    if (input.mode === "lift")
      return [
        "电梯中的支持力",
        "progress",
        "运动进度",
        "%",
        [12, 50, 88],
        "support",
        "秤对人的支持力",
        " N",
        "竖直向上为正，支持力等于质量乘以重力加速度与电梯加速度之和。",
        "秤的示数只由速度决定",
        "先确定当前是加速、匀速还是减速。",
      ];
    if (input.mode === "wheel")
      return [
        "滚动参考系",
        "progress",
        "运动进度",
        "%",
        [0, 50, 25],
        "speedRatio",
        "标记点与轮心的速率比",
        "",
        "平动速度与绕轮心转动的速度按向量相加。",
        "车速恒定时轮上各点速率相同",
        "看标记点在轮心上方还是下方。",
      ];
    return [
      "旋转参考系",
      "progress",
      "运动进度",
      "%",
      [25, 75, 0],
      "rotation",
      "有符号转角",
      "°",
      "转角等于角速度乘以经历的时间。",
      "转角只取决于半径",
      "注意角速度的正负。",
    ];
  }
  if (kind === "ceiling") {
    const eq = (input.intercept - (input.offset ?? 0)) / (input.demand + input.supply);
    return [
      "供需平衡",
      "cap",
      "最高限价",
      "",
      [eq * 0.5, eq, eq * 1.2],
      "shortage",
      "短缺量",
      "",
      "低于均衡价时短缺量等于需求减供给，高于均衡价时限价不生效。",
      "价格上限总是成交价",
      "把限价与交点的高度比较。",
    ];
  }
  if (kind === "division") {
    const meiosis = input.mode === "meiosis";
    return [
      "细胞分裂",
      "step",
      "阶段序号（从 1 开始）",
      "",
      input.mode ? (meiosis ? [5, 8, 9] : [3, 4, 6]) : [1, 2, 3],
      (m) => m[input.mode || "mitosis"].chromosomes,
      (meiosis ? "减数" : "有丝") + "分裂中每个细胞的染色体数",
      " 条",
      "按每个细胞中的着丝粒数计数，注意姐妹染色单体分离和胞质分裂的时点。",
      "DNA 复制后染色体数一定翻倍",
      "先数细胞，再数每个细胞里的着丝粒。",
    ];
  }
  if (kind === "transformer") {
    return [
      "注意力机制",
      "scale",
      "查询倍率",
      "",
      [0, 2, 1],
      (m) => Math.max(...m.rows[1].weights),
      "第 2 行最大权重",
      "",
      "同一掩码下，查询倍率改变有效分数的差距，等分时各有效位置平分权重。",
      "权重和为 1 所以最大权重永远不变",
      "比较有效位置上的分数差，忽略被遮住的列。",
    ];
  }
  if (kind === "opticalBench")
    return input.mode === "pair"
      ? [
          "透镜组合",
          "gap",
          "镜间距",
          " cm",
          [10, 20, 30],
          "offset",
          "第一焦点相对第二片镜的位置",
          " cm",
          "位置差为第一片焦距减镜间距。",
          "位置差与镜间距同向变化",
          "从第一片镜的中心量起。",
        ]
      : [
          "透镜成像",
          "blocked",
          "遮挡高度",
          "%",
          [0, 50, 80],
          "transmission",
          "通光面积占比",
          "%",
          "遮挡边缘扫过圆形孔径，通光面积随遮挡增加而减少。",
          "高度占比总等于面积占比",
          "看剩下的圆弓形区域。",
        ];
  return changes[kind];
}

export function predictChange(item, kind, p, input, reading, last, now = Date.now()) {
  const spec = experiment(kind, p, input);
  if (!spec) return;
  const [skill, key, label, unit, options, metric, name, suffix, basis, distractor, hint] = spec;
  const from = p[key];
  if (!Number.isFinite(from)) return;
  const read = (snap, state) =>
    typeof metric === "function"
      ? metric(liveConcept(kind, input, state).measurements)
      : snap.measurements[metric];
  const before = read(reading, p);
  if (!Number.isFinite(before)) return;
  const show = (v) => n(kind === "division" ? v + 1 : v) + unit;
  const start = ((last?.index ?? -1) + 1) % options.length;
  for (let i = 0; i < options.length; i++) {
    const index = (start + i) % options.length,
      to = options[index];
    if (to === from) continue;
    const values = { ...reading.values, [key]: to, ...(kind === "transformer" ? { panel: 1, row: 1 } : {}) };
    let other;
    try {
      other = currentObservation(item, { values, measurements: { t: reading.measurements.t } });
    } catch {
      continue;
    }
    if (!other.verification?.checked || other.values[key] !== to) continue;
    const after = read(other, { ...p, ...values });
    if (!Number.isFinite(after)) continue;
    const choices = ["变小", "不变", "变大"];
    const answer = 1 + Math.sign(n(after) - n(before));
    const prompt =
      label +
      "从 " +
      show(from) +
      " 调到 " +
      show(to) +
      "，" +
      name +
      "会怎样变化？（当前 " +
      n(before) +
      suffix +
      "）";
    const delayed = Boolean(
      last?.controlled &&
        last.status === "correct" &&
        last.due <= now &&
        last.index !== index &&
        last.prompt !== prompt &&
        last.skill === skill,
    );
    const fingerprint = createHash("sha256")
      .update(JSON.stringify([kind, prompt, index, before, after, delayed, Object.entries(p).sort()]))
      .digest("hex")
      .slice(0, 16);
    const reason = parseInt(fingerprint[0], 16) % 2;
    const reasons = reason ? [distractor, basis] : [basis, distractor];
    const comparison = {
      label: label + " " + show(to),
      values: other.values,
      measurements: other.measurements,
    };
    if (Number.isFinite(other.measurements.t)) comparison.view = { time: other.measurements.t };
    return {
      answer,
      reason,
      explanation: name + "从 " + n(before) + suffix + " 变为 " + n(after) + suffix + "。" + basis,
      comparisons: [comparison],
      public: {
        skill,
        index,
        controlled: true,
        delayed,
        previous: last?.id ?? null,
        prompt,
        choices,
        reasons: [...reasons, "还不确定"],
        hint,
        fingerprint,
      },
    };
  }
}
