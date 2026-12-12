import { anchor, railCoordinates } from "./joints.mjs";

// A station is a coordinate on the guide, not travel as a fraction of
// the crank stroke. The two differ for offset mechanisms and long guides.
export function station(poses, j) {
  const guide = poses[j.base],
    p = poses[j.part];
  return Math.min(100, Math.max(0, 100 * (0.5 + railCoordinates(guide, p)[0] / guide[2])));
}
export function side(x, y) {
  const ax = Math.abs(x),
    ay = Math.abs(y);
  if (ax + ay < 1e-7) return "中心";
  const horizontal = x > 0 ? "右" : "左",
    vertical = y > 0 ? "下" : "上";
  return ax > ay * 3 ? horizontal + "侧" : ay > ax * 3 ? vertical + "方" : horizontal + vertical + "方";
}
export function railOrigin(guide) {
  const rad = (guide[4] * Math.PI) / 180;
  return side(-Math.cos(rad), -Math.sin(rad)).replace(/侧|方/, "端");
}
export function carriageReading(actors, j, poses) {
  const name = actors[j.part].label,
    rail = poses[j.base];
  const start = railOrigin(rail),
    position = Number(station(poses, j).toFixed(1));
  const info = { part: name, rail: actors[j.base].label, start, position };
  if (j.rod === undefined) return info;
  const spindle = poses[j.driver],
    [x, y] = anchor(spindle, ...j.driveAt);
  return {
    ...info,
    driver: actors[j.driver].label,
    rod: actors[j.rod].label,
    pin: side(x - spindle[0], y - spindle[1]),
  };
}
export function stationText({ part, start, position, driver, pin }) {
  return (
    (driver ? driver + "的连接点在" + pin + "。" : "") +
    "从导轨" +
    start +
    "算起，" +
    part +
    "位于 " +
    position +
    "% 处。"
  );
}
export function carriageOf(frames, id) {
  const slides = frames[0].joints?.filter((j) => j.kind === "slide");
  return slides?.find((j) => j.part === id || j.rod === id || j.driver === id || j.base === id) ?? slides?.[0];
}

export function rockerReading(actors, j, poses) {
  const driver = poses[j.driver],
    pin = anchor(driver, ...j.driveAt);
  const free = anchor(poses[j.part], -j.at[0], -j.at[1]);
  const pivot = anchor(poses[j.base], ...j.on);
  const d = side(pin[0] - driver[0], pin[1] - driver[1]);
  const location = side(free[0] - pivot[0], free[1] - pivot[1]);
  return {
    pin: d,
    location,
    text:
      actors[j.driver].label +
      "的连接点在" +
      d +
      "，" +
      actors[j.part].label +
      "的活动端位于支点" +
      location +
      "。",
  };
}

export function transferPhase(progress) {
  const gap = Math.min(Math.abs(progress), Math.abs(progress - 50), Math.abs(progress - 100));
  return gap < 0.001 ? "closed" : progress < 50 ? "intake" : "outlet";
}
export function transferReading(actors, progress) {
  const phase = transferPhase(progress);
  return phase === "closed"
    ? "活塞停在行程端点，两阀暂时关闭。"
    : phase === "intake"
      ? "吸入时，" + actors[1].label + "打开，" + actors[4].label + "关闭。水进入" + actors[2].label + "。"
      : "排出时，" + actors[1].label + "关闭，" + actors[4].label + "打开。水流向" + actors[5].label + "。";
}

// A valve changes state at the stroke boundary. A nearest-pose caption
// would call the intake closed already at 40% of the cycle.
export function transferChapter(progress) {
  const phase = transferPhase(progress);
  if (phase === "intake") return 1;
  if (phase === "outlet") return 3;
  return Math.round(progress / 50) * 2;
}
