import { readingText } from "../labs/reading-text.mjs";

// One sample per settled gesture. Playback frames, navigation and a return to
// the same value do not count as independent experiments or assessment data.
const targets = {
  tankAccel: ["depthGap", "保持水量不变，比较哪一侧先露出槽底。"],
  travelPercent: ["distance", "比较各个时刻的路程与位移大小。"],
  supply: ["totalCurrent", "保持两只电阻的连接方式不变，再把电压减半。"],
  cartAccel: ["tilt", "把水平加速度反过来，看看球偏向哪一边。"],
  triHeight: ["area", "保持底不变，高翻倍时面积也会翻倍吗？"],
  apexRatio: ["area", "只移动顶点，观察底和高有没有改变。"],
  sweep: ["painted", "比较两端和中间，哪一段增加得快？"],
  probePercent: ["gap", "把截线移到两条曲线相交处。"],
  termCount: ["overshoot", "留意峰值的高度，也比较它与跳变点的距离。"],
  rpm: ["period", "试试把转速减半。"],
  light: ["net", "找一找净交换恰好为零的位置。"],
  cap: ["shortage", "将上限抬高到市场均衡价以上。"],
  altitude: ["red", "让太阳慢慢升高，观察红色外缘。"],
  elongation: ["visibleLight", "把月球移到另一侧，比较明暗比例。"],
  blocked: ["transmission", "改变遮挡高度，比较通光面积。"],
  frequency: ["photon", "靠近截止频率，比较光子能量与逸出功。"],
  brightness: ["photon", "保持频率不变，再看单个光子的能量。"],
  separation: ["spacing", "缝距增大时，条纹会更密还是更疏？"],
  slopeAngle: ["raceTime", "只改变坡角，保持起点和终点不变。"],
};
export function exploration(before, after, fields, last) {
  const changes = Object.keys(after.values).filter((k) => before.values[k] !== after.values[k]);
  if (changes.length !== 1) return null;
  const key = changes[0],
    spec = targets[key];
  if (!spec) return null;
  const [reading, cue] = spec,
    field = fields?.[reading];
  const a = before.measurements[reading],
    b = after.measurements[reading];
  if (!field?.label || ![a, b].every(Number.isFinite)) return null;
  const fmt = (x) => readingText(x) + (field.unit ? " " + field.unit : "");
  const turns = key === last?.key ? last.turns + 1 : 1;
  const finding =
    field.label + " · " + (fmt(a) === fmt(b) ? "约 " + fmt(a) + "，显示值未变" : fmt(a) + " → " + fmt(b));
  return { key, turns, finding, cue: turns >= 3 ? "换一种试法。" + cue : cue };
}
