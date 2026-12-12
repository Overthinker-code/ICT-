import { z } from "zod";

// Describe a connection graph, not a sequence of redundant coordinates.
// The language model chooses components and motion. The same workshop solver
// places and audits every joint, including for independently authored scenes.
const label = z.string().trim().min(1).max(16);
const motion = z.object({
  layout: z.literal("mechanism"),
  title: z.string(),
  opening: z.string(),
  drive: label,
  link: label,
  follower: label,
  support: label,
  output: z.enum(["slide", "swing", "suspend", "parallel"]),
  radius: z.number().min(6).max(10).default(8),
  axis: z.enum(["right", "left", "down", "up"]).default("right"),
  offset: z.number().min(-10).max(10).default(0),
  attachment: label.nullish(),
  reverse: z.boolean().default(false),
});
const keepExact =
  /\d|[°＝=<>≤≥%]|[一二三四五六七八九十半两百千万](?:米|毫米|厘米|度|倍|分之)|尺寸|如图|原图|按图|给定|上图|沿用|算出|求解|定量|长度为|斜轨|倾斜|卡死|卡住|不能转|旋转不足|半圈|四分之一|伸缩|弹性绳|打滑|动滑轮|多级|两个轮|双曲柄|滑轮组|摩擦力|受力图|液压|阀|流路|流向|齿轮|皮带|并联/;
const parallel = (q) =>
  /平行(?:的)?(?:等长的?)?(?:吊|摆|悬)?(?:绳|索|杆)|(?:绳|索|吊杆|摆杆).{0,6}平行/.test(q) &&
  /悬|吊|荡|摆动|秋千/.test(q) &&
  !/不等长|非平行|是否|一长一短|长度不同|过顶|转一圈|翻转|交叉|松弛|弹性|不平行/.test(q);
export function mechanismCandidate(question) {
  const q = question.normalize("NFKC").replace(/\s+/g, "");
  if (keepExact.test(q)) return false;
  if (parallel(q)) return true;
  if (
    /对重|定滑轮|阿特伍德|曳引轮|atwood/i.test(q) &&
    /升降|电梯|两端|配重|砝码|两物|两个|两块|反向|对重/.test(q)
  )
    return true;
  return (
    /飞轮|曲柄|偏心轮|转盘|旋转|电机/.test(q) &&
    /连杆|铰接|推杆/.test(q) &&
    /导轨|滑块|活塞|往返|往复|踏板|摆杆|摇杆|摇臂|摆动|上下运动/.test(q)
  );
}

function requiredOutput(q) {
  if (parallel(q)) return "parallel";
  if (/定滑轮|对重|阿特伍德|曳引轮|atwood/i.test(q)) return "suspend";
  const swing = /摇杆|摇臂|踏板|摆杆|摆臂/.test(q);
  const slide = /滑块|滑轨|导轨|活塞|直线往复/.test(q);
  if (swing === slide) return null;
  return swing ? "swing" : "slide";
}

const description = [
  "只返回 JSON。为这次提问选择一组能表达因果关系的机械约束，只命名真实部件、说明作用。无需编写帧、坐标或读数。",
  '{"layout":"mechanism","title":"问题的简短标题","opening":"直接解释用户问的原理，说明具体哪个件如何约束另一个件","drive":"旋转件名称","link":"连杆或左端载荷名","follower":"从动件名","support":"支座或导轨名","output":"slide 或 swing 或 suspend 或 parallel","axis":"right","offset":0,"radius":8,"reverse":false,"attachment":null}',
  "每个物件名称必须不同且在 8 字内。旋转与摆动或滑动相连时 link 一律指两端都运动的连杆，follower 必须是题目中受导轨或固定铰点约束的那个物体（如踏板）。attachment 只允许题目明确提到会跟随滑块运动的工具（例如锯条），缸体和泵壳等固定件不得填入。用自己的话简短解释约束与因果，不能假设具体速度、力或数值。只演示一种连接结构，不能表达全部关键要素则返回 {}。",
  "slide 表示旋转件的偏心点经定长连杆带动滑块，axis 是滑块在轮心的哪侧，right/left 沿水平轴，up/down 沿竖直轴。offset 是水平轴相对轮心上下偏移（正数向下），竖直轴相对轮心左右偏移（正数向右），取 -10 至 10 的示意长度。若有额外的随滑块同步运动的工具，attachment 写工具短名。",
  "swing 表示定长连杆连接旋转件和绕固定支座摆动的杆。踏板、摆臂是 follower，飞轮或曲柄为 drive，支点为 support。旋转件与摆杆联动，选旋转角度描述姿态不代表它一定是动力来源。",
  "parallel 表示两条平行吊件与同一块板相连。drive 为左吊绳或左吊杆，link 为右吊绳或右吊杆，support 为上方固定横梁，follower 为木板或刚性平台。两根吊件长度相同，水平板保持水平。不要描述成单根绳绕定滑轮。",
  "suspend 表示绳子绕过上方一只固定轮，两端竖直，drive 写轮名，link 写左端物体，follower 写右端物体，support 写竖直导轨名。reverse=true 表示左端先下降，其他情况是逆时针。半径 radius 为 6 至 10 的示意长度。",
];

export function mechanismGuideFor(question) {
  const required = requiredOutput(question);
  if (!required) return description.join("\n");
  return (
    description
      .filter((s) => !/^(slide|swing|suspend|parallel) /.test(s) || s.startsWith(required + " "))
      .join("\n")
      .replace("slide 或 swing 或 suspend 或 parallel", required) +
    "\n所问的约束对应 " +
    required +
    "。只返回符合上述定义的 JSON。若有其他必要连接不能表达，返回 {}。"
  );
}

const component = (label, shape, at, extra) => ({ label, shape, at, ...extra });
const step = (label, focus, move, text) => ({ label, focus, move, text });
function carriage(m) {
  const h = 23 + m.radius,
    span = 30,
    top = 11;
  const strut = (x, angle = 0) => [x, top + h / 2, 1.25, h, angle, 0];
  const to = (s, angle) => [s < 0 ? m.drive : m.link, ...strut(50 + (s * span) / 2, angle)];
  const actors = [
    component(m.support, "wall", [50, top, 2 * span, 2.4, 0, 0]),
    ...[-1, 1].map((s) =>
      component(s < 0 ? m.drive : m.link, "rod", strut(50 + (s * span) / 2), {
        pin: [m.support, s / 2, 0, 0, -1],
      }),
    ),
    component(m.follower, "block", [50, top + h + 1.5, span, 3, 0, 0], { pin: [m.drive, 0, 1, -1, -1] }),
  ];
  const s = m.reverse ? -1 : 1;
  const angle = 16 + m.radius;
  const steps = [-s * angle, 0, s * angle, 0, -s * angle].map((theta, i) => {
    const moves = [to(-1, theta), to(1, theta)];
    const label =
      i === 4 ? "回到起点" : !i ? "一侧抬高" : theta ? "另一侧抬高" : i === 1 ? "经过最低点" : "再次经过最低点";
    return step(
      label,
      [m.support, m.drive, m.follower, m.link, m.follower][i],
      moves,
      [
        m.support + "上的两个支点固定。两边等长且平行，" + m.follower + "随两端一起移动。",
        "此时两个下端都在各自支点正下方，" + m.follower + "保持水平，中心降到最低。",
        "向" + (s > 0 ? "左" : "右") + "侧摆起后，两个连接点升高相同的距离。板的中心沿圆弧运动，板本身不转动。",
        "沿原路返回，比较两侧吊点的位置。它们的水平距离一直等于两支点的间距。",
        "试着拖动一侧，观察另一端怎样随动。进度条用于定位姿态，不代表真实摆动的快慢。",
      ][i],
    );
  });
  return { actors, steps };
}
function suspension(m) {
  const r = m.radius + 2,
    x = 50 - r,
    other = 50 + r;
  const top = 26,
    low = 46,
    initial = m.reverse ? top : low,
    opposite = m.reverse ? low : top;
  const cargo = (y) => [x, y, 10, 8, 0, 0];
  return {
    actors: [
      component(m.drive, "wheel", [50, 13, 2 * r, 2 * r, 0, 0], { rope: [m.link, m.follower] }),
      component(m.support, "surface", [x, 36, 26, 1, 90, 0]),
      component(m.link, "block", cargo(initial), { slide: m.support }),
      component(m.follower, "block", [other, opposite, 8, 9, 0, 0]),
    ],
    steps: [
      step("初始高度", m.drive, [], "观察绳的两个悬挂点。"),
      step("两端平齐", m.link, [[m.link, ...cargo(36)]], "对比物体的高度。"),
      step("高度交换", m.follower, [[m.link, ...cargo(opposite)]], "绳长不变，两个物体反向移动。"),
      step("反向回到起点", m.link, [[m.link, ...cargo(initial)]], "拖动任意一端回看。"),
    ],
  };
}
function crank(m) {
  const r = m.radius,
    drive = m.drive,
    swing = m.output === "swing";
  const vertical = m.axis === "up" || m.axis === "down",
    sign = m.axis === "up" || m.axis === "left" ? -1 : 1;
  const origin = swing ? [69, 19] : vertical ? [50, sign === 1 ? 10 : 50] : [sign === 1 ? 22 : 78, 30];
  const wheel = (angle) => [...origin, r * 2, r * 2, angle, 0];
  const actors = [component(drive, "wheel", wheel(0))];
  if (swing) {
    // The fixed pivots are separated by D. R+L > D+r and |R-L| < D-r
    // give two distinct intersections for every crank angle.
    const bx = 20,
      by = 41,
      d = Math.hypot(origin[0] - bx, origin[1] - by);
    actors.push(
      component(m.support, "block", [bx, by, 5, 5, 0, 0]),
      component(m.follower, "rod", [36, by, 32, 3.6, 0, 0], { pin: [m.support, 0, 0, -1, 0] }),
      component(m.link, "rod", [50, 30, d - 15, 2.6, 0, 0], { bar: [drive, 1, 0, m.follower, 1] }),
    );
  } else {
    const length = vertical ? 26 : 34;
    const gx = origin[0] + (vertical ? m.offset : sign * length),
      gy = origin[1] + (vertical ? sign * length : m.offset);
    const angle = vertical ? 90 : 0;
    actors.push(
      component(m.support, "surface", [gx, gy, 2 * r + 22, 1.5, angle, 0]),
      component(m.follower, "block", [gx, gy, 8, 7, angle, 0], { slide: m.support }),
      component(m.link, "rod", [50, 30, length, 2.5, angle, 0], { bar: [drive, 1, 0, m.follower, sign] }),
    );
    if (m.attachment)
      actors.push(
        component(m.attachment, "rod", [gx, gy, 12, 2, angle, 0], { pin: [m.follower, sign, 0, -sign, 0] }),
      );
  }
  const stages = ["起始位置", "转过 90°", "转过 180°", "转过 270°", "回到起点"];
  return {
    actors,
    steps: stages.map((caption, i) =>
      step(
        caption,
        [drive, m.link, m.follower, m.link, drive][i],
        i ? [[drive, ...wheel((m.reverse ? -1 : 1) * 90 * i)]] : [],
        "观察连接点。",
      ),
    ),
  };
}
export function constructMechanism(raw, question) {
  if (!mechanismCandidate(question)) return;
  const plan =
    raw?.output && raw.output !== "slide"
      ? { ...raw, axis: undefined, offset: undefined, attachment: undefined }
      : raw;
  const parsed = motion.safeParse(plan);
  if (!parsed.success) return;
  const m = parsed.data;
  const required = requiredOutput(question);
  if (required && m.output !== required) return;
  if (parallel(question) !== (m.output === "parallel")) return;
  if (m.output !== "suspend" && /对重|阿特伍德|定滑轮/.test(question)) return;
  if (m.output === "suspend" && !/对重|定滑轮|阿特伍德|曳引轮|atwood/i.test(question)) return;
  if (m.output === "swing" && !/摆|铰|踏板|摇|支点|支座/.test(question)) return;
  if (m.output === "swing") {
    // Mechanical input and the independent angular coordinate can be
    // different parts. Resolve the roles from the physical pivot, even
    // when the person drives the linkage from the rocker end.
    const pivotName = /踏板|摆臂|摇臂|摇杆|摆杆/;
    const rotary = /飞轮|偏心轮|驱动轮|转盘|曲柄轮|曲柄/;
    if (pivotName.test(m.drive)) {
      const lever = m.drive;
      const wheel = [m.follower, m.link].find((s) => rotary.test(s)) ?? question.match(rotary)?.[0];
      if (!wheel) return;
      if (wheel === m.link) m.link = m.follower;
      m.drive = wheel;
      m.follower = lever;
    }
    if (question.includes("踏板") && pivotName.test(m.follower) && !m.follower.includes("踏板"))
      m.follower = "踏板";
    if (/飞轮/.test(question) && /^(?:曲柄|曲柄轮|轮盘)$/.test(m.drive)) m.drive = "飞轮";
    // The link moves at both ends. The named pedal pivots on its support.
    if (/踏板|摆臂|摇臂|摇杆|摆杆/.test(m.link) && !/连杆|连接/.test(m.link)) {
      if (/连杆|连接杆/.test(m.follower)) [m.link, m.follower] = [m.follower, m.link];
      else if (question.includes(m.link)) {
        m.follower = m.link;
        m.link = "连杆";
      } else return;
    }
  }
  if (m.output === "suspend") {
    if (/上升.{0,4}下降|先上|先升|先提|上提/.test(question)) m.reverse = false;
    if (/下降.{0,4}上升|先降|先下/.test(question)) m.reverse = true;
  }
  if (m.output === "slide") {
    if (
      m.attachment &&
      (/缸|机壳|泵体|底座|机架|支座|导轨|轨道|外壳|基座|工作台|固定/.test(m.attachment) ||
        (!question.includes(m.attachment) && !(/锯/.test(question) && /锯[片条]/.test(m.attachment))))
    )
      m.attachment = null;
    if (/踏板|摆杆|摇杆|摇臂/.test(question) && !/滑块|活塞|滑轨/.test(question)) return;
    const portrait = /竖直|纵向/.test(question),
      landscape = /水平|横向/.test(question);
    if (portrait && landscape) return;
    if (landscape && ["up", "down"].includes(m.axis)) m.axis = "right";
    if (portrait && ["left", "right"].includes(m.axis)) m.axis = "down";
    const side = question.match(/(?:位于|放在|在)(?:轴心|轮心|转轴|轴线|轮轴|曲柄轴)的?([左右])([上下])方?/);
    if (side) {
      const horizontal = side[1] === "右" ? 1 : -1,
        vertical = side[2] === "下" ? 1 : -1;
      m.axis = portrait ? (vertical > 0 ? "down" : "up") : horizontal > 0 ? "right" : "left";
      m.offset = (portrait ? horizontal : vertical) * (Math.abs(m.offset) || 6);
    }
    const alongY = ["up", "down"].includes(m.axis);
    m.support = alongY ? m.support.replace(/水平|横向/g, "竖直") : m.support.replace(/竖直|纵向/g, "水平");
  }
  return {
    layout: "workshop",
    title: m.title,
    opening: m.opening,
    links: [],
    ...(m.output === "suspend" ? suspension(m) : m.output === "parallel" ? carriage(m) : crank(m)),
  };
}
