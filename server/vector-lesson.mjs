import { evaluateDomain } from "../math-mcp/domains/index.mjs";

const number = "[+-]?(?:\\d{1,4}(?:\\.\\d{1,5})?|\\.\\d{1,5})";
const point = new RegExp("([a-z])?(?:=|为|是)?\\((" + number + "),(" + number + ")\\)", "g");
const fmt = (n) => String(Number(n.toPrecision(8)));
const pair = (x, y) => "(" + fmt(x) + "," + fmt(y) + ")";
const result = (args, ...text) => ({
  args: { ...args, output: "canvas" },
  body: text.join("\n\n"),
  linkedPlot: true,
});

// The two columns are the images of the unit basis. Bind the fourth corner to their sum.
function determinant(parameters) {
  const { ux, uy, vx, vy } = parameters;
  const size = Math.max(1, ...Object.values(parameters).map(Math.abs)) * 1.2;
  const span = 2.3 * size;
  const controls = Object.fromEntries(
    Object.keys(parameters).map((key) => [
      key,
      { label: key[0] + " 的 " + key[1] + " 坐标", min: -size, max: size, step: "any" },
    ]),
  );
  const inputs = {
    title: "两列向量与有向面积",
    window: [-span, span, -span, span],
    controls,
    points: [
      { label: "O", x: 0, y: 0 },
      { label: "U", x: "ux", y: "uy", dragX: "ux", dragY: "uy" },
      { label: "V", x: "vx", y: "vy", dragX: "vx", dragY: "vy" },
      { label: "W", x: "ux+vx", y: "uy+vy" },
    ],
    segments: [
      ["O", "U"],
      ["U", "W"],
      ["W", "V"],
      ["V", "O"],
    ].map(([from, to]) => ({ from, to })),
    readings: [
      { key: "det", label: "行列式", expression: "ux*vy-uy*vx" },
      { key: "area", label: "平行四边形面积", expression: "abs(ux*vy-uy*vx)" },
      { key: "triangle", label: "三角形面积", expression: "abs(ux*vy-uy*vx)/2" },
    ],
  };
  const args = { type: "constructed_plot", parameters, inputs };

  const d = Number((ux * vy - uy * vx).toFixed(10));
  const orientation =
    d === 0
      ? "两列线性相关，图形退化，面积为零。"
      : d > 0
        ? "行列式为正，变换保持定向。"
        : "行列式为负，变换翻转定向。";
  return result(
    args,
    "把 $u=" +
      pair(ux, uy) +
      "$ 和 $v=" +
      pair(vx, vy) +
      "$ 依次作为矩阵两列。单位正方形的相邻两边变成 $OU$ 和 $OV$，对角顶点变为 $W=u+v=" +
      pair(ux + vx, uy + vy) +
      "$。",
    "$D=u_xv_y-u_yv_x=(" +
      ux +
      ")(" +
      vy +
      ")-(" +
      uy +
      ")(" +
      vx +
      ")=" +
      fmt(d) +
      "$。" +
      orientation +
      "平行四边形面积 $|D|=" +
      fmt(Math.abs(d)) +
      "$，三角形 OUV 面积 $" +
      fmt(Math.abs(d) / 2) +
      "$。",
    "拖动 V 使它穿过直线 OU。经过共线位置时面积降到零，随后行列式变号。若 U 与原点重合，先拖开 U。",
  );
}

export function vectorLesson(question) {
  if (
    !/旋转|转动|顺时针|投影|夹角|点积|数量积|行列式|面积|线性变换/.test(question) ||
    /\d\s+\d|[²³]/.test(question)
  )
    return null;
  let q = question
    .normalize("NFKC")
    .toLowerCase()
    .replace(/\\vec\{([a-z])\}/g, "$1")
    .replace(/[−–]/g, "-")
    .replace(/\s|\$/g, "");
  const area = /行列式|面积|线性变换/.test(q);
  const matrix = q.match(/^([^\[]*)\[\[([^,\]]+),([^\]]+)\],?\[([^,\]]+),([^\]]+)\]\]/);
  if (matrix && area && matrix.slice(2).every((x) => new RegExp("^" + number + "$").test(x))) {
    const [all, prefix, a, b, c, d] = matrix;
    q = q.replace(all, prefix + "u=(" + a + "," + c + "),v=(" + b + "," + d + ")");
  }
  const coords = [...q.matchAll(point)];
  const rotation = q.match(new RegExp("(逆时针|顺时针)?(?:旋转|转动|转过|转)?(" + number + ")(?:°|度)"));
  if (rotation && !/旋转|转动|转过|顺时针/.test(rotation[0])) return null;
  if (rotation && /绕(?!着?原点)/.test(q)) return null;
  if (!rotation && /转过|旋转|转动|顺时针/.test(q)) return null;
  if (!coords.length || coords.length > 2 || (!rotation && coords.length !== 2)) return null;
  if (area && !matrix && !/向量|行列式|平行四边形|原点/.test(q)) return null;
  if (area && /投影|夹角|点积|数量积|旋转|转动|顺时针/.test(q)) return null;
  let tail = q.replace(point, "");
  if (rotation) tail = tail.replace(rotation[0], "");
  if (/顺时针|转动|旋转|转过/.test(tail)) return null;
  const [first, second] = coords;
  const [ux, uy, vx, vy] = [+first[2], +first[3], second ? +second[2] : 1, second ? +second[3] : 0];
  if (Math.max(...[ux, uy, vx, vy].map(Math.abs)) > 30) return null;
  if (second && first[1] && first[1] === second[1]) return null;
  if (/投影/.test(q) && second?.[1] && new RegExp(second[1] + "(?:在|到|沿|向|投影)").test(tail)) return null;
  if (rotation && second && /旋转|转动|转过|顺时针/.test(q.slice(second.index))) return null;
  const residue = tail.replace(
    /单位正方形|单位方形|平行四边形|三角形|张成|构成|围成|组成|有向|面积|行列式|矩阵|线性变换|基向量|向量|列向量|二维|坐标|方向|夹角|点积|内积|数量积|投影|正交|长度|模长|垂足|原点|绕着|结果|变成|位置|图像|图形|几倍|改变|变化|变换|分别|是多少|多少|哪里|得到|计算|说明|解释|演示|展示|可视化|拖动|观察|一下|看看|如何|怎么|以及|并且|已知|给出|给定|两个|一个|画出|求出|求|请|画|图|我|帮|把|将|给|和|与|及|并|后|上|到|在|的|为|是|了|再|看|绕|沿|用|对|点|[,.。:;?!、]/g,
    "",
  );
  if (residue.replace(/[abuv]/g, "")) return null;
  if (area) return determinant({ ux, uy, vx, vy });
  if (!second && /投影|夹角|点积|数量积/.test(q)) return null;
  const angle = rotation ? (rotation[1] === "顺时针" ? -1 : 1) * Number(rotation[2]) : 0;
  if (Math.abs(angle) > 720 || (rotation?.[1] && Number(rotation[2]) < 0)) return null;
  const parameters = { ux, uy, vx, vy, angle };
  const m = evaluateDomain("vector_complex", parameters).measurements;
  const body = [
    "图中 $u=" +
      pair(ux, uy) +
      "$" +
      (second ? "，参考向量 $v=" + pair(vx, vy) + "$。" : "，橙色参考向量沿正横轴。"),
  ];
  if (rotation && /矩阵/.test(q))
    body.push(
      "将坐标写成列向量，左乘旋转矩阵 $R(\\theta)=\\begin{pmatrix}\\cos\\theta&-\\sin\\theta\\\\\\sin\\theta&\\cos\\theta\\end{pmatrix}$，即 $u'=R(\\theta)u$。",
    );
  if (rotation)
    body.push(
      "绕原点逆时针为正，取 $\\theta=" +
        angle +
        "^\\circ$。由 $u'=(x\\cos\\theta-y\\sin\\theta,x\\sin\\theta+y\\cos\\theta)$ 得 $u'\\approx " +
        pair(m.rotatedX, m.rotatedY) +
        "$。模长不变，约为 $" +
        fmt(m.norm) +
        "$。",
    );
  if (second) {
    body.push(
      "数量积 $u'\\cdot v\\approx " +
        fmt(m.dot) +
        "$。" +
        (m.between === undefined
          ? "零向量与其他向量的夹角没有定义。"
          : "由数量积除以两向量模长的乘积，得到夹角的余弦，夹角约为 $" + fmt(m.between) + "^\\circ$。"),
    );
    if (m.projection === undefined) body.push("零向量不能指定投影方向。拖动 v 离开原点后再看垂足。");
    else {
      const k = m.dot / (vx * vx + vy * vy);
      body.push(
        "沿 $v$ 的有向投影 $u'\\cdot v/|v|\\approx " +
          fmt(m.projection) +
          "$，投影长度为 $" +
          fmt(Math.abs(m.projection)) +
          "$。投影向量 $\\overrightarrow{OH}=\\frac{u'\\cdot v}{v\\cdot v}v\\approx " +
          pair(k * vx, k * vy) +
          "$。",
      );
    }
  }
  body.push("拖动 u 或调整旋转角，绿色箭头表示旋转后的向量。观察它与橙色箭头垂直时，数量积怎样经过零。");
  return result({ type: "vector_complex", parameters }, ...body);
}
