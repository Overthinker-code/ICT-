import { cartReadings } from "../labs/cart-pendulum.mjs";

export function cartIntent(q) {
  return (
    /(?:小车|车厢|汽车|公交|火车|列车|地铁|车里|车内|车顶|水平方向加速的支架)/.test(q) &&
    /单摆|摆锤|摆球|摆绳|悬线|悬挂|吊着|挂着|吊坠|吊线|吊球|摆线(?!轨迹|运动|方程)/.test(q) &&
    /加速|减速|启动|起步|制动|刹车|急刹|匀速|偏向|偏转|往哪|哪边/.test(q)
  );
}

export function cartLesson(question, previous) {
  const q = question.normalize("NFKC").replace(/\s/g, "").replaceAll("−", "-");
  const follow =
    previous?.kind === "cartPendulum" &&
    /^(那|如果|改|换|再|反|保持|假如)/.test(q) &&
    /加速|减速|匀速|刹车|制动/.test(q);
  if (!follow && !cartIntent(q)) return;
  // Only steady, horizontal translation. A sudden change can excite a transient.
  if (
    /轮子|轮缘|车轮|圆周|转弯|斜面|上坡|斜坡|电场|磁场|弹簧|竖直加速|电梯|浮力|气球|水中|最大|瞬时|瞬间|张力|拉力|周期|求加速度|角速度|摆幅|振幅|双摆|变加速|先.{0,10}再|摆线方程|半径|动能|轨迹|[零一二三四五六七八九十]米每/.test(
      q,
    )
  )
    return;
  let gravity = follow ? previous.defaults.gravity : 9.8,
    value;
  const units = /(?:m\/s\^?2|米每二次方秒|米每秒平方)/i.source;
  let rest = q.replace(
    new RegExp("(?:重力加速度|g)(?:取|为|=|:)?(\\d+(?:\\.\\d+)?)(?:" + units + ")?", "i"),
    (_, n) => {
      gravity = +n;
      return "";
    },
  );
  rest = rest.replace(new RegExp("([+-]?\\d+(?:\\.\\d+)?)" + units, "i"), (_, n) => {
    value = +n;
    return "";
  });
  if (/\d|[=°]/.test(rest) || gravity < 1 || gravity > 20 || Math.abs(value) > 20) return;
  const brake = /刹|减速|制动/.test(q);
  const left = /向左|往左|朝左|从右向左/.test(q);
  const right = /向右|往右|朝右|从左向右/.test(q);
  if ((left && right) || (/匀速/.test(q) && (brake || value || /加速行驶/.test(q)))) return;
  const sign = (left ? -1 : 1) * (brake && !/加速度(?:方向)?(?:为|是)?(?:朝|向|往)[左右]/.test(q) ? -1 : 1);
  if (value < 0 && sign > 0 && (left || right)) return;
  const cartAccel = /匀速/.test(q)
    ? 0
    : value < 0
      ? value
      : sign * (value ?? ((follow && Math.abs(previous.defaults.cartAccel)) || 4));
  const defaults = { cartAccel, gravity };
  const { tilt, effective } = cartReadings(defaults);
  const d = Math.abs(tilt).toFixed(2);
  const direction = !cartAccel
    ? "摆线竖直向下"
    : "摆球偏向" + (cartAccel > 0 ? "左" : "右") + "侧，与加速度反向";
  return {
    kind: "cartPendulum",
    title: "加速车厢中的单摆",
    input: {},
    defaults,
    quantities: {
      tilt: { label: "偏角（向右为正）", unit: "°" },
      effective: { label: "等效重力加速度", unit: "m/s²" },
    },
    opening:
      "以水平向右为正。" +
      (!left && !right && value == null && !/匀速/.test(q) ? "假定车向右行驶。" : "") +
      "在车内观察，达到相对平衡时，**" +
      direction +
      "**。刚起步时可能来回摆动，图中只比较平衡位置。",
    steps: [
      [
        "balance",
        "看球相对悬点的位置",
        "拖动摆球或改变水平加速度。" +
          (value === undefined ? "图中数值为演示条件。" : "") +
          "当 $a=" +
          cartAccel +
          "\\,\\mathrm{m/s^2}$，$g=" +
          gravity +
          "\\,\\mathrm{m/s^2}$ 时，绳与竖直线的夹角约为 $" +
          d +
          "^\\circ$。",
      ],
      [
        "forces",
        "把两个方向合起来",
        "在车厢参考系中，向下的重力和与加速度反向的惯性力合成等效重力。平衡时绳沿这个方向，$\\tan\\theta=-a/g$，等效重力加速度为 $\\sqrt{g^2+a^2}\\approx " +
          effective.toFixed(2) +
          "\\,\\mathrm{m/s^2}$。",
      ],
      [
        "reverse",
        "保持车速方向，改为制动",
        "把加速度反向，偏转也反向。车向右开时刹车，加速度向左，摆球的平衡位置向右偏。再点「匀速」，只要加速度为零，平衡位置就回到竖直线。",
      ],
    ],
  };
}
