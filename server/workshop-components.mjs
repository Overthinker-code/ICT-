import { z } from "zod";

// Only for conceptual demonstrations with no dimensions to preserve.
// Each assembly constrains many moving parts with one independent variable.
export function componentFamily(query) {
  const q = query.normalize("NFKC");
  if (
    /\d|[°=<>%]|[两一二三四五六七八九十百半](?:倍|分之|度|米|厘米|毫米)|按图|原图|如图|给定|尺寸|求解|计算|精确|受力|附图|伸缩|松弛|卷扬|变长|收绳|绳长变化|绕过|滑轮|固定角度/.test(
      q,
    )
  )
    return;
  if (
    /绕|铰|支点|转动/.test(q) &&
    /臂|横杆|吊杆|横梁/.test(q) &&
    /末端|端点|另一端/.test(q) &&
    /竖直|下垂/.test(q) &&
    /吊绳|绳子|悬绳|悬挂|悬线|吊索/.test(q) &&
    !/双绳|(?:绳|重物|钩|负载).{0,5}摆动|惯性|不同长度|两根/.test(q)
  )
    return "hanging";
  if (
    /水泵|汲水器|活塞泵|压水机|抽水机|抽水筒/.test(q) &&
    /阀|活塞/.test(q) &&
    !/电机|旋转|离心|叶轮|飞轮|连杆|偏心轮|导轨|摇杆|双作用|气体|气筒|液压|真空|大气压强|最大高度|活塞上.{0,5}阀|阀.{0,3}装在|缸内阀|曲柄/.test(
      q,
    )
  )
    return "transfer";
}
const name = z.string().trim().min(1).max(12);
const body = z.object({
  title: z.string(),
  opening: z.string(),
  driver: name,
  link: name,
  follower: name,
  support: name,
});
const transfer = body.extend({ source: name, destination: name });
export function componentGuide(role) {
  const wet = role === "transfer";
  return [
    "请按问题命名装置中的每一个真实部件，用简短自然的两句话说明因果。装置尺寸为示意，后端求解各阶段的联动。不要猜读数和时间。所有名称要不同，限 8 个字。只输出以下 JSON，题设与此结构冲突时返回 {}。",
    wet
      ? '{"title":"标题","opening":"回答原问题","driver":"活塞名","link":"入口止回阀名","follower":"出口止回阀名","support":"工作腔名","source":"水源名","destination":"接水容器名"}'
      : '{"title":"标题","opening":"回答原问题","driver":"绕固定铰点抬起的杆或臂名","link":"竖直吊绳名","follower":"重物或挂钩名","support":"固定支座名"}',
    wet
      ? "采用预先灌水的单作用容积泵剖面。进、出口各有独立固定止回阀。上提吸水，下压排水，水不穿过活塞。说明压力差如何控制两只阀，不能把外置阀画法说成活塞内部有阀。"
      : "只考虑缓慢转动时的几何关系。绳上端固定在活动端，长度不变，下端悬挂一个重物，始终竖直，不考虑惯性摆动。",
  ].join("\n");
}
const actor = (label, shape, at, pin) => ({ label, shape, at, ...(pin && { pin }) });
function hanging({ driver, link, follower, support }, question) {
  const left = /左端.{0,5}(?:悬|吊|挂)|右端.{0,5}(?:固|支点|铰)/.test(question);
  const sign = left ? -1 : 1,
    x = left ? 78 : 22;
  const arm = (angle) => [50, 30, 49, 3.4, left ? 180 + angle : -angle, 0];
  const pivot = [support, 0, 0, -1, 0];
  const actors = [
    actor(support, "block", [x, 48, 12, 6, 0, 0]),
    actor(driver, "rod", arm(18), pivot),
    actor(link, "rod", [x + sign * 40, 32, 1.15, 14, 0, 0], [driver, 1, 0, 0, -1]),
    actor(follower, "block", [x + sign * 40, 41, 7, 6, 0, 0], [link, 0, 1, 0, -1]),
  ];
  const steps = [
    ["确定支点", driver, 18, driver + "绕" + support + "上的铰点转动。先找固定端，再看另一端画出的圆弧。"],
    [
      "慢慢抬高",
      link,
      38,
      "臂端抬高并靠近支座上方。只要绳子保持竖直，" + follower + "就会随之向上、向内移动。",
    ],
    [
      "比较高度",
      follower,
      58,
      "绳长固定，臂端升高多少，" + follower + "就升高多少。拖动臂端，观察水平方向也有变化。",
    ],
    ["放回原位", driver, 18, "放低时悬挂点沿原弧返回。这里假设转动缓慢，快速启停时还要考虑摆动。"],
  ].map(([label, focus, angle, text], i) => ({ label, focus, text, move: i ? [[driver, ...arm(angle)]] : [] }));
  return { actors, links: [], steps };
}
function pump({ driver, link, follower, support, source, destination }) {
  // Equal widths represent equal cross sections, allowing the transferred
  // volume to be checked directly from changes in three column heights.
  const tank = (x, depth) => [x, 40, 18, 32, 0, (100 * depth) / 32];
  const inlet = (a) => [31, 51, 7, 4, 0, a],
    outlet = (a) => [69, 51, 7, 4, 0, a];
  const piston = (y) => [50, y, 18, 2.6, 0, 0],
    chamber = (y) => [50, 33, 18, 46, 0, ((56 - y - 1.3) * 100) / 46];
  const actors = [
    actor(source, "vessel", tank(13, 27)),
    actor(link, "valve", inlet(0)),
    actor(support, "vessel", chamber(39)),
    actor(driver, "block", piston(39)),
    actor(follower, "valve", outlet(0)),
    actor(destination, "vessel", tank(87, 9)),
    actor("推拉杆", "rod", [50, 33, 1.8, 13, 0, 0], [driver, 0, -1, 0, 1]),
  ];
  const links = [
    [source, link],
    [link, support],
    [support, follower],
    [follower, destination],
  ].map(([from, to]) => ({ kind: "pipe", from, to }));
  const states = [
    [
      "初始状态",
      driver,
      39,
      27,
      9,
      0,
      0,
      "采用预先灌水的单作用泵，两只止回阀装在工作腔外侧。观察三处水位和活塞下方的水。",
    ],
    [
      "吸入",
      link,
      29,
      17,
      9,
      100,
      0,
      "提起" + driver + "，腔内容积增大、压强降低。水源侧压力推开" + link + "，" + follower + "关闭。",
    ],
    [
      "上止点",
      support,
      21,
      9,
      9,
      0,
      0,
      "吸入行程结束。" + source + "减少的水进入" + support + "，换向时两阀都闭合，防止倒流。",
    ],
    [
      "排出",
      follower,
      31,
      9,
      19,
      0,
      100,
      "下压使腔内压强升高，" + link + "关闭，水推开" + follower + "流向" + destination + "。",
    ],
    [
      "完成一轮",
      destination,
      39,
      9,
      27,
      0,
      0,
      "活塞回到原位。比较两边的水位变化，水沿一个方向转移。实际流量还取决于漏损与管路阻力。",
    ],
  ];
  const steps = states.map(([label, focus, y, a, b, open, release, text], i) => ({
    label,
    focus,
    text,
    move: i
      ? [
          [driver, ...piston(y)],
          [support, ...chamber(y)],
          [source, ...tank(13, a)],
          [destination, ...tank(87, b)],
          [link, ...inlet(open)],
          [follower, ...outlet(release)],
        ]
      : [],
  }));
  return { actors, links, steps };
}
export function componentLayout(raw, family, query) {
  const value = (family === "transfer" ? transfer : body).safeParse(raw);
  if (!value.success) return;
  const { title, opening } = value.data;
  return {
    layout: "workshop",
    title,
    opening,
    ...(family === "transfer" ? pump(value.data) : hanging(value.data, query)),
  };
}
