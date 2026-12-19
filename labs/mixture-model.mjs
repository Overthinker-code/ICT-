// Uniform mixing. All extensive quantities use one additive basis. No
// density, chemical reaction, or change of volume on mixing is inferred.
const massUnits = new Set(["g", "kg", "克", "千克"]);
const volumeUnits = new Set(["L", "mL", "升", "毫升"]);
const allowed = (o, keys) => o && typeof o === "object" && !Array.isArray(o) &&
  Object.keys(o).every(k => keys.includes(k));
const check = (ok, note) => { if (!ok) throw RangeError(note); };
const finite = Number.isFinite;
const amount = v => finite(v) && v >= 0;
const percent = x => amount(x) && x <= 100;
export const mixtureNumber = x => String(Number(x.toPrecision(5))).replace("-", "−");

// Compare and subtract the input decimal volumes exactly. In particular
// 0.3 - 0.1 - 0.2 is empty, whereas 0.3000000001 still has liquid left.
function measure(values) {
  const parts = new Map(values.map(v => {
    const [digits, exp = 0] = String(v).split("e");
    const places = (digits.split(".")[1]?.length ?? 0) - Number(exp);
    return [v, { digits: BigInt(digits.replace(".", "")), places }];
  }));
  const places = Math.max(0, ...Array.from(parts.values(), o => o.places));
  return {
    units(value) {
      const d = parts.get(value);
      return d.digits * 10n ** BigInt(places - d.places);
    },
    value(units) {
      const number = Number(units + "e-" + places);
      check(finite(number), "液量过大，请换用较大的计量单位。");
      return number;
    },
  };
}
function content(v, p) {
  const result = p === 100 ? v : p < 1 ? v * p / 100 : v * (p / 100);
  check(result > 0 || !v || !p, "该轮的溶质量已低于可记录精度，请缩小演示范围。");
  return result;
}
function event(e, i) {
  const at = "第 " + (i + 1) + " 组";
  check(allowed(e, ["out", "add", "percent", "repeat"]), at + "只传抽出量、补入量、补液浓度和重复次数。");
  const { out, add, percent: incoming = 0, repeat = 1 } = e;
  check(amount(out) && amount(add) && (out > 0 || add > 0), at + "抽出量和补入量必须非负，且至少一项大于零。");
  check(percent(incoming) && (add > 0 || !incoming), at + "补液浓度须为 0–100 的百分数，不补液时省略。");
  check(Number.isSafeInteger(repeat) && repeat >= 1 && repeat <= 1000, at + "重复次数应为 1–1000 的整数。");
  return { out, add, incoming, repeat };
}

function describe(f, model) {
  const { cursor, read: r, before, event: e } = f, { unit, basis } = model;
  const q = x => mixtureNumber(x) + " " + unit;
  const pct = x => mixtureNumber(x) + "%";
  if (!cursor)
    return "初始液量 " + q(r.volume) + "，" + basis + "为 " + pct(r.percent) + "，含溶质 " + q(r.solute) + "。" +
      (model.mass ? "各项均按质量计。" : "按体积可加计算。");
  const stages = [];
  if (e.out) stages.push("取出 " + q(e.out) + " 原液，按 " + pct(before.percent) + " 带走溶质 " + q(r.removed));
  if (e.add) stages.push("补入 " + q(e.add) + (e.incoming ? " 浓度为 " + pct(e.incoming) + " 的溶液，带入溶质 " + q(r.added) : " 纯溶剂"));
  let comparison = "";
  if (cursor === model.count && cursor >= 2) {
    if (f.single) {
      const once = [];
      if (f.single.out) once.push("一次取出 " + q(f.single.out));
      if (f.single.add) once.push("一次补入 " + q(f.single.add));
      comparison = "若从初始状态" + once.join("，再") + "，浓度为 " + pct(f.single.percent) + "。";
    } else comparison = "累计取出量超过初始液量，不能合并成一次抽取。";
  }
  return "第 " + cursor + " 次" + stages.join("。再") +
    "。混匀后溶质 " + q(r.solute) + "，占总量 " + q(r.volume) + " 的 " + pct(r.percent) + "。" + comparison;
}

export function mixtureQuantities(unit) {
  const mass = massUnits.has(unit);
  return {
    volume: { label: mass ? "溶液质量" : "溶液体积", unit },
    solute: { label: mass ? "溶质质量" : "溶质体积", unit },
    percent: { label: mass ? "质量分数" : "体积分数", unit: "%" },
    removed: { label: "本次带走溶质", unit },
    added: { label: "本次带入溶质", unit },
  };
}

export function mixturePlan(source, plan) {
  check(allowed(source, ["kind", "volume", "percent", "capacity", "unit", "events", "initial"]),
    "只需初始液量、百分浓度、单位、可选容量与原始抽补步骤。");
  const { volume, percent: initialPercent, unit, capacity, events, initial = 0 } = source;
  const mass = massUnits.has(unit);
  check(mass || volumeUnits.has(unit), "请用同一单位。体积用 L、mL、升或毫升，质量用 kg、g、千克或克。");
  check(amount(volume) && volume > 0 && percent(initialPercent), "初始液量须大于零，初始浓度用 0–100 的百分数表示。");
  check(capacity === undefined || (amount(capacity) && capacity >= volume), "容量不能小于初始液量。");
  check(Array.isArray(events) && events.length >= 1 && events.length <= 64, "请给出 1–64 组抽补操作。");
  const sequence = Array.from(events, event);
  const count = sequence.reduce((sum, row) => sum + row.repeat, 0);
  check(count <= 1000, "展开后的总操作次数不能超过 1000。");
  check(Number.isSafeInteger(initial) && initial >= 0 && initial <= count, "初始轮次超出范围。");
  const meter = measure([volume, capacity ?? volume, ...sequence.flatMap(e => [e.out, e.add])]);
  const start = meter.units(volume), cap = capacity == null ? null : meter.units(capacity);
  const basis = mass ? "质量分数" : "体积分数";
  const frames = [{
    cursor: 0, group: 0, repetition: 0,
    read: { volume, solute: content(volume, initialPercent), percent: initialPercent, removed: 0, added: 0 },
  }];
  let level = start, withdrawn = 0n, supplied = 0;
  const boundaries = [];
  for (const [i, e] of sequence.entries()) {
    const { out, add, incoming, repeat } = e;
    const draw = meter.units(out), pour = meter.units(add);
    for (let step = 1; step <= repeat; step++) {
      const cursor = frames.length, before = frames.at(-1).read;
      const left = level - draw;
      check(left >= 0n, "第 " + cursor + " 次抽出量超过当前液量。");
      level = left + pour;
      check(level > 0n, "第 " + cursor + " 次结束后容器为空，无法定义浓度。");
      check(cap == null || level <= cap, "第 " + cursor + " 次补液后超出容量。");
      const total = meter.value(level), retained = meter.value(left);
      const removed = content(out, before.percent), added = content(add, incoming);
      // Use the retained quantity directly, avoiding cancellation on nearly
      // complete replacement. Never round one frame into the next.
      const remaining = content(retained, before.percent);
      const pct = !left ? incoming : !add || before.percent === incoming ? before.percent :
        Math.min(100, remaining / total * 100 + added / total * 100);
      check(percent(pct) && (pct > 0 || (!remaining && !added)), "浓度已超出可记录精度，请缩小演示范围。");
      const solute = pct === 100 ? total : Math.min(total, remaining + added);
      const read = { volume: total, solute, percent: pct, removed, added };
      withdrawn += draw;
      supplied += added;
      // A single withdrawal of the cumulative amount may not be feasible.
      // It is a counterfactual from the same starting vessel, not round n+1.
      let single;
      if (cursor > 1 && withdrawn <= start) {
        const rest = content(meter.value(start - withdrawn), initialPercent);
        const s = Math.min(total, rest + supplied);
        const p = Math.min(100, s / total * 100);
        single = { out: meter.value(withdrawn), add: meter.value(level + withdrawn - start),
          volume: total, solute: s, percent: p, points: pct - p };
      }
      frames.push({ cursor, group: i + 1, repetition: step, event: e, before, retained, remaining, read, single });
    }
    boundaries.push(frames.length - 1);
  }
  const maxVolume = capacity ?? Math.max(...frames.map(f => f.read.volume));
  const meta = { frames, boundaries, count, unit, basis, mass, capacity, maxVolume };
  for (const frame of frames) frame.detail = describe(frame, meta);
  const spots = count <= 4 ? frames.map(f => f.cursor) :
    [0, 1, ...boundaries.slice(0, 2), Math.ceil(count / 2), count - 1, count];
  const selected = new Set([0, 1, count]);
  for (const cursor of spots) if (selected.size < 5) selected.add(cursor);
  const steps = [...selected].sort((a, b) => a - b).map(cursor => ({
    label: cursor === 0 ? "初始" : "第 " + cursor + " 次", set: { cursor },
  }));
  return plan(
    [{ key: "cursor", label: "已完成", min: 0, max: count, step: 1, value: initial, unit: "次", discrete: true }],
    mixtureQuantities(unit),
    steps, ({ cursor }) => frames[cursor], meta,
  );
}
