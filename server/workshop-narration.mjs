import { frameAt } from "../labs/workshop.mjs";
import { rockerReading, carriageOf, carriageReading, stationText, station } from "../labs/workshop-motion.mjs";

// Resolve a short, explicit positional clause against the model's named parts.
// Never guess the referent of a displacement or a hypothetical comparison.
const location =
  /^(.{1,16}?)(?:应当|应该|要求|必须|要)?(?:位于|设在|放在|在)(.{1,16}?)(?:的)?(左上|右上|左下|右下|上|下|左|右)(?:方|侧|边|面)?$/;
export function positionIssue(actors, frames, query) {
  for (const clause of query.split(/[。；，、！：？!,;\n]/)) {
    const match = clause.replace(/\s+/g, "").match(location);
    if (!match) continue;
    const [, part, reference, dir] = match;
    const find = (name) => actors.findIndex((a) => a.label === name);
    const id = find(part);
    if (id < 0) continue;
    let ref = find(reference);
    if (ref < 0 && /^(?:转轴|轴心|轮心|轮轴|曲柄轴|飞轮轴)$/.test(reference)) {
      const driven = frames[0].joints?.find((j) => j.kind === "slide" && j.part === id);
      if (driven && actors[driven.driver]?.shape === "wheel") ref = driven.driver;
    }
    if (!(ref >= 0) || id === ref) continue;
    const [x, y] = frames[0].poses[id],
      [x0, y0] = frames[0].poses[ref];
    if (
      (dir.includes("右") && x <= x0) ||
      (dir.includes("左") && x >= x0) ||
      (dir.includes("下") && y <= y0) ||
      (dir.includes("上") && y >= y0)
    )
      return (
        part +
        "应在" +
        reference +
        dir +
        "方。请一起调整导轨和滑块的中心，x 向右增大，y 向下增大，重新核对行程。"
      );
  }
}

// Describe displacement between two *solved* poses. A crank can turn back
// inside a chapter; avoid claiming monotonic travel or speed from endpoints.
export function alignCarriages({ frames, actors }) {
  if (!frames[0].joints?.some((j) => j.kind === "slide" && j.rod !== undefined)) return;
  for (const [i, frame] of frames.entries()) {
    const j = carriageOf(frames, frame.focus);
    if (!j || j.rod === undefined) continue;
    if (frames[0].relations?.length && ![j.part,j.driver,j.base,j.rod].includes(frame.focus)) continue;
    const reading = carriageReading(actors, j, frame.poses);
    const position = stationText(reading);
    if (i === 0) {
      frame.text = position + "拖动连接点，观察定长的" + reading.rod + "怎样改变方向。";
      continue;
    }
    const from = frames[i - 1].poses;
    const diff = station(frame.poses, j) - station(from, j);
    const steps = Math.max(8, Math.ceil(Math.abs(frame.poses[j.driver][4] - from[j.driver][4]) / 8));
    let lo = 0,
      hi = 0;
    for (let k = 1; k <= steps; k++) {
      const { poses } = frameAt(frames, ((i - 1 + k / steps) * 100) / (frames.length - 1));
      const shift = station(poses, j) - station(from, j);
      lo = Math.min(lo, shift);
      hi = Math.max(hi, shift);
    }
    let note = "";
    if (lo < Math.min(diff, 0) - 0.1 || hi > Math.max(diff, 0) + 0.1)
      note = "回拖这一段，可以看见" + reading.part + "在途中换向。";
    else if (Math.abs(diff) > 0.1)
      note =
        reading.rod +
        "两端距离不变，" +
        reading.part +
        "比上一步更靠近导轨" +
        (diff < 0 ? reading.start : opposite(reading.start)) +
        "。";
    else note = "与上一步相比，" + reading.part + "在导轨上的位置几乎相同。";
    frame.text = position + note;
    if (
      /(?:销|接点|铰点|曲柄|轮|滑块|推杆|活塞|行程).*(?:上|下|左|右|回|前|后|高|低|端)|推[进出]|回缩|伸出|回程|去程/.test(
        frame.label,
      )
    )
      frame.label =
        "连接点在" +
        reading.pin +
        (frames.slice(0, i).some((f) => f.label === "连接点在" + reading.pin) ? " · " + (i + 1) : "");
  }
}
function opposite(start) {
  return start.replace(/[上下左右]/g, (c) => ({ 上: "下", 下: "上", 左: "右", 右: "左" })[c]);
}

// The crank angle is a configuration parameter even when a person drives the
// rocker. Do not infer the direction of power transmission or motor speed.
export function alignRockers({ frames, actors }) {
  const devices = frames[0].joints?.filter((j) => j.kind === "rocker");
  if (!devices?.length) return;
  for (const [i, f] of frames.entries()) {
    const j = devices.find((j) => [j.driver, j.part, j.rod].includes(f.focus)) ?? devices[0];
    if (frames[0].relations?.length && ![j.part,j.driver,j.base,j.rod].includes(f.focus)) continue;
    const note = rockerReading(actors, j, f.poses);
    const part = actors[j.part].label,
      rod = actors[j.rod].label,
      driver = actors[j.driver].label;
    if (!i) {
      f.label = "固定支点";
      f.text = note.text + part + "绕支点摆动，" + rod + "连接两个活动铰点。";
      continue;
    }
    const from = frames[i - 1].poses;
    const upstream=frames[0].joints.find(up=>up.part===j.driver);
    if(upstream?.kind==="slide"||upstream?.kind==="rocker") {
      const delta=f.poses[j.part][4]-from[j.part][4];
      f.text=note.text+part+(Math.abs(delta)<.1?"与上一步朝向相同，拖动查看中途位置。":
        "相对上一步"+(delta>0?"顺时针":"逆时针")+"偏转 "+Math.abs(delta).toFixed(1)+"°。");
      continue;
    }
    const d = f.poses[j.driver][4] - from[j.driver][4];
    const change = f.poses[j.part][4] - from[j.part][4];
    const turn = Math.round(Math.abs(d) * 10) / 10 + "°";
    const total = f.poses[j.driver][4] - frames[0].poses[j.driver][4];
    f.label = "转过 " + Math.round(Math.abs(total) * 10) / 10 + "°";
    if (i === frames.length - 1 && Math.abs(total) > 1 && Math.abs(total % 360) < 1e-6)
      f.label = "回到起始姿态";
    else if (frames.slice(0, i).some((frame) => frame.label === f.label))
      f.label = (d > 0 ? "顺时针" : "逆时针") + "转 " + turn;
    const comparison =
      Math.abs(change) > 0.1
        ? part +
          "相对上一步" +
          (change > 0 ? "顺时针" : "逆时针") +
          "偏转了 " +
          Math.round(10 * Math.abs(change)) / 10 +
          "°。"
        : part + "的朝向与上一步几乎相同。";
    f.text = note.text + (i === 1 ? "拖动" + part + "，留意" + rod + "的两个铰点始终相连。" : comparison);
    if (i === frames.length - 1)
      f.text = note.text + rod + "长度固定，" + driver + "的转角与" + part + "的摆角相互制约。";
  }
}
