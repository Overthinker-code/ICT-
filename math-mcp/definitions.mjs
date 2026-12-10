const length = (label) => ({ label, min: 1e-6, max: 1000 });
const number = (label, min, max, unit = "") => ({ label, min, max, unit });
const optional = (field) => ({ ...field, optional: true });
const lengths = {
  AC: length("底面对角线 AC"),
  AB: length("底边 AB"),
  BC: length("底边 BC"),
  PA: length("垂直底面的高 PA"),
};
const dihedral = {
  dihedral: ["二面角", "°"],
  sine: ["二面角正弦", ""],
  cosine: ["二面角余弦", ""],
};
export const geometryTypes = {
  right_pyramid_sphere: {
    title: "直角梯形棱锥与四点共球",
    fields: { AB: length("底边 AB"), AD: length("底边 AD"),
      BC: length("底边 BC"), PA: length("棱锥高度 PA") },
    flags: "四棱锥 P–ABCD，PA 垂直底面，AB⊥AD，BC∥AD。求过 P、B、C、D 的球心、半径、球心到底面有向高度及 AC 与 PO 的锐角。勿把未指定的 A 放到球面上。2025 新课标 I 卷第 17 题适用。",
    quantities: {
      planeAngle: ["平面 PAB 与 PAD", "°"],
      sphereHeight: ["球心有向高度", ""],
      sphereRadius: ["外接球半径", ""],
      lineCosine: ["异面角余弦", ""],
      lineAngle: ["异面直线夹角", "°"],
    },
  },
  pyramid_parallel: {
    title: "棱锥中的线面平行",
    fields: { ...lengths, AD: optional(length("底边 AD")) },
    flags:
      "条件：PA 垂直底面、AD⊥PB。演示或核验 AD 与平面 PBC。未给 AD 时仅用于示意。",
    quantities: {
      AD: ["底边 AD", ""],
      linePlaneAngle: ["AD 与平面 PBC 的夹角", "°"],
      parallel: ["是否平行（1 为是）", ""],
    },
  },
  pyramid_dihedral: {
    title: "沿棱 CP 观察二面角",
    fields: {
      ...lengths,
      sinTarget: optional(number("给定二面角正弦", 0, 1)),
      AD: optional(length("给定底边 AD")),
    },
    flags:
      "条件：PA 垂直底面，AD⊥DC。给 sinTarget 或 inputs.sinSquared=[正弦平方分子,分母] 反求 AD；给 AD 正向测量 A–CP–D。不要混入 AD⊥PB。",
    quantities: { AD: ["底边 AD", ""], ADsquared: ["AD²", ""], ...dihedral },
  },
  solid_dihedral: {
    title: "空间点与两个半平面",
    fields: {},
    flags:
      "inputs 用 {points:{A:[x,y,z],…},faces:[[A,B,C],…],common:[棱两端点],witness:[第一个半平面点,第二个半平面点]}。点名都用字符串、坐标单位一致，凸多面体围面按边界顺序。",
    quantities: dihedral,
  },
  rectangular_pyramid: {
    title: "四条侧棱与棱锥的高",
    fields: { width: length("底边 AB"), depth: length("底边 AD") },
    flags: "矩形或正方形底面，四条侧棱已知，求高和垂足。inputs.lateralEdges 用 {PA,PB,PC,PD}；题干只给四条侧棱长度、没有配点时用四个正数的数组，无需根据图形猜对应边。",
    quantities: {
      footX: ["垂足横坐标", ""], footY: ["垂足纵坐标", ""],
      heightSquared: ["高的平方", ""], height: ["棱锥的高", ""],
    },
  },
  solid_projection: {
    title: "点到平面的距离与棱锥体积",
    fields: {},
    flags: "inputs 用 {points:{A:[x,y,z],…},faces:[[A,B,C],…],point:顶点名,plane:[底面三点名]}。faces 只给外表面，辅助点可只列在 points。按题设构造所有点。求两平面夹角用 solid_dihedral。",
    quantities: { distance: ["点面距离", ""], baseArea: ["底面三角形面积", ""], volume: ["三棱锥体积", ""] },
  },
  solid_section: {
    title: "截平面与长方体",
    fields: {
      width: length("x 方向棱长"),
      depth: length("y 方向棱长"),
      height: length("z 方向棱长"),
      nx: number("平面法向 x", -100, 100),
      ny: number("平面法向 y", -100, 100),
      nz: number("平面法向 z", -100, 100),
      offset: number("平面常数 d", -1e5, 1e5),
    },
    flags:
      "取一角为原点，正向三棱从此出发；截平面 nx·x+ny·y+nz·z=offset。未知尺寸不得由图比例猜。",
    quantities: {
      vertices: ["截面顶点数", ""],
      sectionArea: ["截面面积", "平方单位"],
    },
  },
  hyperbola_line: {
    title: "双曲线与过点直线",
    fields: {
      a: length("水平半轴 a"),
      b: length("竖直半轴 b"),
      px: number("过点横坐标", -2000, 2000),
      py: number("过点纵坐标", -2000, 2000),
      angle: { ...number("方向角", 0, 180, "°"), default: 0 },
      verticalAxis: {
        ...number("开口方向（0 左右，1 上下）", 0, 1),
        default: 0,
      },
      ox: { ...number("中心横坐标", -2000, 2000), default: 0 },
      oy: { ...number("中心纵坐标", -2000, 2000), default: 0 },
    },
    flags:
      "轴对齐双曲线。参数 a、b 始终分别指水平、竖直半轴。求过点直线全部只有一个交点的斜率，须区分相切、渐近方向（联立降为一次）、竖直线。双曲线请勿以椭圆代替。",
    quantities: {
      intersectionCount: ["当前交点数", ""],
      singleSlopeCount: ["唯一交点的有限斜率数", ""],
      verticalSingle: ["竖直线是否仅有一交点", ""],
      hitX: ["交点横坐标", ""],
      hitY: ["交点纵坐标", ""],
    },
  },
  ellipse_chord: {
    title: "椭圆动弦与中点轨迹",
    fields: {
      a: length("水平半轴 a"),
      b: length("竖直半轴 b"),
      p: number("定点 P 横坐标", -2000, 2000),
      q: number("定点 P 纵坐标", -2000, 2000),
      angle: { ...number("直线方向角", 0, 180, "°"), default: 35 },
      ox: { ...number("中心横坐标", -2000, 2000), default: 0 },
      oy: { ...number("中心纵坐标", -2000, 2000), default: 0 },
      anchorX: optional(number("三角形另一顶点横坐标", -2000, 2000)),
      anchorY: optional(number("三角形另一顶点纵坐标", -2000, 2000)),
    },
    flags:
      "轴对齐椭圆；过固定点 P 旋转割线。可同时给 anchorX、anchorY 检查以整条弦为底的三角形面积；P 在椭圆上时用 inputs.targetArea 反求全部有限斜率并另查竖直线。正竖直用 angle=90。",
    quantities: {
      intersectionCount: ["交点数", ""],
      chordLength: ["弦长", ""],
      midX: ["中点 x", ""],
      midY: ["中点 y", ""],
      triangleArea: ["三角形面积", "平方单位"],
      eccentricity: ["离心率", ""],
    },
  },
};
