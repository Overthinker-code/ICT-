import { eliminate } from "../labs/stage-linear.mjs";
import { terminalStates, transitionSpec } from "../labs/stage-transition.mjs";
import { same, fail } from "./experiment-rules.mjs";

export const transitionGuide =
  "有限状态的逐步转移、概率流或存量迁移，只传 title 和 system:{transition:{labels:[状态名],initial:[初值],matrix:[[从各来源行到各目标列的比例]],steps:步数,unit?:量单位}}。2–7 态，1–80 步。每行和为1，可用分数串或留一项为 null 反求。自动解算与绘制，queries 可读 p0,p1,…（从0起）、absorbed（吸收态总量），驱动 turn。";
const total = (a) => a.reduce((sum, v) => sum + v, 0);
export function expandTransition(raw) {
  const spec = transitionSpec(raw.system.transition);
  const { labels, initial, steps, unit, matrix } = spec;
  const controls = [
    {
      key: "turn",
      label: "转移步数",
      unit: "步",
      min: 0,
      max: steps,
      step: 1,
      discrete: true,
      value: spec.start,
    },
  ];
  const values = [],
    points = [],
    objects = [],
    readings = [];
  const sinks = terminalStates(spec);
  const amount = total(initial);
  for (const [i, label] of labels.entries()) {
    const key = "p" + i;
    values.push(
      { key, expr: "massAt(" + i + ",turn)" },
      { key: "prev" + i, expr: "massAt(" + i + ",max(turn-1,0))" },
    );
    readings.push({ key, label, unit, expr: key });
    for (const side of ["L", "R"]) {
      const id = side + i,
        current = side === "R";
      points.push({ id, x: current ? 3 : -3, y: (labels.length - 1) / 2 - i });
      objects.push({
        type: "block",
        at: id,
        w: 0.18,
        h: 0.78,
        fill: "clamp(" + (current ? key : "prev" + i) + "/" + amount + ",0,1)",
      });
    }
  }
  for (const [i, row] of matrix.entries())
    for (const [j, rate] of row.entries())
      if (rate > 0) objects.push({ type: "guide", from: "L" + i, to: "R" + j });
  points.push({ id: "cursor", x: "-3+6*turn/" + steps, y: -(labels.length + 1) / 2, drag: "turn" });
  objects.push({ type: "point", at: "cursor" });
  if (sinks.length)
    readings.push({ key: "absorbed", label: "已吸收总量", unit, expr: sinks.map((i) => "p" + i).join("+") });
  const graph = { controls, values, points, objects, readings, driver: "turn" };
  for (const [key, value] of Object.entries(graph)) {
    if (
      raw[key] != null &&
      !(Array.isArray(raw[key]) && raw[key].length === 0) &&
      JSON.stringify(raw[key]) !== JSON.stringify(value)
    )
      throw Error("状态流图由 transition 自动生成，请移除重复的 " + key + "，保留原始转移关系。");
  }
  const stops = raw.stops?.length
    ? raw.stops
    : [
        { title: "初始分布", set: { turn: 0 }, note: "左右两列都是初值，尚未发生转移。" },
        {
          title: "第一次转移",
          set: { turn: 1 },
          note: "从左向右看，每条带的宽度对应实际转移量。同一目标收到的各股相加，得到右侧新值。",
        },
        ...(steps > 1
          ? [
              {
                title: "第 " + steps + " 步",
                set: { turn: steps },
                note: "拖动下方时间点，比较相邻两步的流向和存量。",
              },
            ]
          : []),
      ];
  return { ...raw, ...graph, stops, system: { ...raw.system, transition: spec } };
}

// Independently back-propagate each unit payoff from the destination. This
// computes P(X_t=j | X_0=i) without reading the forward solver's snapshots.
export function transitionAudit(raw) {
  const spec = transitionSpec(raw);
  const { labels, matrix, initial, steps } = spec;
  const sinks = terminalStates(spec);
  const amount = total(initial);
  const dot = (a, b) => a.reduce((v, x, i) => v + x * b[i], 0);
  const target = labels.map((_, j) => {
    let payoff = labels.map((_, i) => Number(i === j));
    const trajectory = [initial[j]];
    for (let t = 1; t <= steps; t++) {
      payoff = matrix.map((row) => dot(row, payoff));
      trajectory.push(dot(initial, payoff));
    }
    return trajectory;
  });
  const expected = matrix.flatMap((row, i) => row.flatMap((v, j) => (v > 0 ? ["L" + i + "/R" + j] : [])));
  return ({ vars, measurements, objects, points }) => {
    const { turn } = vars;
    if (!Number.isInteger(turn) || turn < 0 || turn > steps) fail("transition", "转移步数越界。");
    const links = objects.filter((o) => o.type === "guide").map((o) => o.refs.join("/"));
    if (links.length !== expected.length || links.some((l, i) => l !== expected[i]))
      fail("transition", "流向与转移矩阵的非零项不一致。");
    const mass = target.map((row, i) => {
      const current = row[turn],
        before = row[Math.max(0, turn - 1)];
      same(labels[i] + "上一步", vars["prev" + i], before);
      same(labels[i] + "当前量", vars["p" + i], current);
      same(labels[i] + "显示读数", measurements["p" + i], current);
      for (const [side, value] of [
        ["L", before],
        ["R", current],
      ]) {
        const id = side + i,
          node = objects.find((o) => o.type === "block" && o.refs[0] === id);
        same(id + "图中份额", node?.fill, value / amount);
        same(id + "列位置", points[id]?.x, side === "L" ? -3 : 3);
        same(id + "行位置", points[id]?.y, (labels.length - 1) / 2 - i);
      }
      return measurements["p" + i];
    });
    same("各状态总量守恒", total(mass), amount);
    same("当前步位置", points.cursor?.x, (6 * turn) / steps - 3);
    if (sinks.length) same("已吸收总量", measurements.absorbed, total(sinks.map((i) => mass[i])));
  };
}

// First-hit probabilities solve h_i = sum_j T_ij h_j with boundary values
// 1 on the chosen sink, 0 on the others. A closed non-absorbing class has
// boundary value 0 for every sink and must be excluded before elimination.
function absorption(spec, sinks) {
  const { matrix, initial } = spec;
  const reaches = new Set(sinks);
  for (let n = 0; n < matrix.length; n++)
    matrix.forEach((row, i) => {
      if (row.some((v, j) => v > 0 && reaches.has(j))) reaches.add(i);
    });
  const transient = Array.from(reaches).filter((i) => !sinks.includes(i));
  const equations = transient.map((i) => [
    ...transient.map((j) => (i === j ? total(matrix[i].filter((_, k) => k !== i)) : -matrix[i][j])),
    ...sinks.map((j) => matrix[i][j]),
  ]);
  const solution = eliminate(equations);
  const payoff = initial.map((_, i) =>
    transient.includes(i) ? solution[transient.indexOf(i)] : sinks.map((j) => Number(i === j)),
  );
  for (const [i, row] of payoff.entries()) {
    if (row.some((p) => !Number.isFinite(p) || p < -1e-10 || p > 1 + 1e-10) || total(row) > 1 + 1e-10)
      throw Error("吸收概率越界。");
    for (const [j, p] of row.entries())
      same("终态首达方程", p, total(matrix[i].map((rate, k) => rate * payoff[k][j])));
  }
  return sinks.map((i, j) => ({
    state: spec.labels[i],
    key: "p" + i,
    amount: total(initial.map((v, k) => v * payoff[k][j])),
  }));
}

export function transitionEvidence(raw, model) {
  const spec = transitionSpec(raw);
  const { labels, steps } = spec;
  const sinks = terminalStates(spec);
  // Keep small experiments independently reproducible without appending
  // eighty redundant frames to the tutor's context.
  const result = { order: labels };
  if (steps <= 16)
    result.byStep = Array.from({ length: steps + 1 }, (_, turn) => {
      const shot = model.frame({ turn });
      return labels.map((_, i) => Number(shot.measurements["p" + i].toPrecision(10)));
    });
  if (sinks.length) {
    try {
      const limit = absorption(spec, sinks);
      const last = model.frame({ turn: steps }).measurements;
      if (limit.some(({ key, amount }) => last[key] > amount + 1e-9 * total(spec.initial)))
        throw Error("终态低于当前吸收量。");
      result.eventual = limit;
    } catch {
      result.limitUnavailable = "终态方程接近退化，只采用有限步结果。";
    }
  }
  return result;
}
