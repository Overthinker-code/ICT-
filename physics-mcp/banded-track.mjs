import { canvasCue } from "../shared/canvas-lesson.mjs";

export const bandedTrackType = "banded_friction_track";
export const bandedTrackTitle = "两物块正碰与交替防滑带";

export const bandedTrackFields = {
  massP: { label: "物块 P 质量", unit: "kg", min: 0.1, max: 100 },
  massQ: { label: "物块 Q 质量", unit: "kg", min: 0.1, max: 100 },
  incoming: { label: "Q 碰前速度", unit: "m/s", min: 0.1, max: 50 },
  outgoingP: { label: "P 碰后速度", unit: "m/s", min: 0.01, max: 50 },
  gap: { label: "防滑带间光滑段", unit: "m", min: 0.1, max: 40 },
  width: { label: "防滑带宽度", unit: "m", min: 0.1, max: 40 },
  friction: { label: "动摩擦因数", min: 0.05, max: 2 },
  g: { label: "重力加速度", unit: "m/s²", min: 1, max: 30 },
};

export function solveBandedTrack({ massP, massQ, incoming, outgoingP, gap, width, friction, g }) {
  const outgoingQ = incoming - massP * outgoingP / massQ;
  if (outgoingQ < 0 || outgoingP < outgoingQ || outgoingP - outgoingQ > incoming + 1e-9)
    throw Error("这组碰后速度无法形成两物块都向右分离的无主动供能正碰。请核对速度和质量。");
  const moving = [outgoingP, outgoingQ];
  const bodies = [{id:"P", label:"P", mass:massP, radius:0}, {id:"Q", label:"Q", mass:massQ, radius:0}];
  const decel = friction * g, spacing = width + gap;
  const count = Math.max(1, Math.ceil(outgoingP ** 2 / (2 * decel * width) - 1e-10));
  if (count > 24) throw Error("当前参数会经过 24 条以上防滑带。请增大摩擦或防滑带宽度后再观察。");
  const events = [{ t:0, label:"P 与 Q 正碰", x:0 }];
  const zones = Array.from({length:count}, (_, i) => ({
    min:i*spacing, max:i*spacing + width, resistance:decel, label:`防滑带 ${i + 1}`,
  }));
  const stops = [];
  const pieces = moving.map((speed, i) => {
    const body = bodies[i].id;
    const segments = [];
    let x = 0, t = 0, v = speed;
    const add = (duration, a) => {
      if (duration <= 0) return;
      segments.push({t, x, v, a});
      t += duration;
      x += v * duration + a * duration ** 2 / 2;
      v = Math.max(0, v + a * duration);
    };
    for (const [index, zone] of zones.entries()) {
      if (v < 1e-8) break;
      if (index > 0) add(gap / v, 0);
      events.push({t, x, label:`${body} 进入第 ${index + 1} 条防滑带`});
      const next = Math.sqrt(Math.max(0, v * v - 2 * decel * width));
      add((v - next) / decel, -decel);
      if (v < 1e-8) break;
      events.push({t, x:zone.max, label:`${body} 离开第 ${index + 1} 条防滑带`});
    }
    events.push({t, x, label:`${body} 停止`});
    stops.push({ t, x });
    segments.push({t, x, v:0, a:0});
    return segments;
  });
  events.sort((a, b) => a.t - b.t);
  const end = Math.max(stops[0].t, stops[1].t, 0.1);
  function at(t) {
    const readings = pieces.map(segments => {
      const segment = segments.findLast(part => part.t <= t + 1e-10) ?? segments[0];
      const dt = Math.max(0, t - segment.t);
      return { x:segment.x + segment.v * dt + .5 * segment.a * dt * dt, v:segment.v + segment.a * dt };
    });
    return { t, x:readings.map(read => read.x), v:readings.map(read => read.v),
      kinetic:readings.reduce((sum, read, i) => sum + .5 * bodies[i].mass * read.v ** 2, 0), springEnergy:0 };
  }
  const collisionLoss = .5 * massQ * incoming ** 2 - at(0).kinetic;
  const readings = { collisionLoss, stopTimeP:stops[0].t, stopPositionP:stops[0].x, outgoingQ };
  return { end, bodies, zones, events, at, readings, springs:[], springSpan:[],
    frames:Array.from({length:401}, (_, i) => at(end * i / 400)) };
}

export function bandedTrackExplanation(parameters, solved) {
  const { massP, massQ, incoming, outgoingP, gap, width, friction, g } = parameters;
  const { collisionLoss, stopTimeP, stopPositionP, outgoingQ } = solved.readings;
  const f = number => Number(number.toFixed(5));
  const exits = solved.events.filter(event => /^P 离开/.test(event.label));
  const exitSpeeds = exits.map(event => f(solved.at(event.t).v[0]));
  const coast = exitSpeeds.map(speed => f(gap / speed));
  return [
    "## （1）碰撞的机械能损失",
    `${canvasCue("bands-impact")}P 与 Q 正碰的时间极短，用水平方向动量守恒。P 碰后速率为 ${outgoingP} m/s，Q 碰后仍向右，速率为 ${f(outgoingQ)} m/s。`,
    `$$m_Q u_Q=m_P v_P+m_Q v_Q,\\qquad v_Q=\\frac{${massQ}\\times${incoming}-${massP}\\times${outgoingP}}{${massQ}}=${f(outgoingQ)}\\,\\mathrm{m/s}.$$`,
    `碰撞前后动能相减，机械能损失为 **${f(collisionLoss)} J**。`,
    "$$\\Delta E=\\tfrac12m_Q u_Q^2-\\tfrac12m_P v_P^2-\\tfrac12m_Q v_Q^2.$$",
    "## （2）从碰后到停下",
    `P 从第一条防滑带左端起步。只在防滑带上减速，减速度大小 $\\mu g=${f(friction * g)}\\,\\mathrm{m/s^2}$。停下共需在粗糙段走 ${f(outgoingP ** 2 / (2 * friction * g))} m，每条带宽 ${width} m。`,
    ...exits.map((event, i) => `${canvasCue("bands-exit-" + (i+1))}${event.label}时速率为 ${exitSpeeds[i]} m/s。由 $v_{\\rm 出}^2=v_{\\rm 入}^2-2\\mu g\\ell_2$ 求速率，随后匀速穿过 ${gap} m 光滑段，用时 ${coast[i]} s。`),
    `${canvasCue("bands-stop")}P 停止时距起点 ${f(stopPositionP)} m。把防滑带上的减速时间合在一起是 $v_P/(\\mu g)=${f(outgoingP/(friction*g))}\\,\\mathrm s$，加上各光滑段用时，得到 **${f(stopTimeP)} s**。`,
    "可以拖动物块或速度曲线回看各次过界。改变摩擦后，停下的带号、位置和时间随轨迹重新计算。",
  ].join("\n\n");
}
