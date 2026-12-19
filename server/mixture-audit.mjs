import { fail } from "./experiment-rules.mjs";

// The browser advances concentration from a residual and a refill. This
// independent ledger instead debits the withdrawn solute from the old stock
// and credits the incoming solute. Use decimal integers well below the least
// positive JSON number so that an extra decimal cannot bypass capacity checks.
const places = 348;
const scale = 10n ** BigInt(places);
const full = 100n * scale;
function decimal(value) {
  if (!Number.isFinite(value) || value < 0) fail("mixture", "液量或百分浓度无效。");
  const [mantissa, exponent] = value.toExponential().split("e");
  const digits = mantissa.replace(".", "");
  return BigInt(digits) * 10n ** BigInt(places + Number(exponent) - digits.length + 1);
}
const number = x => Number(x + "e-" + places);
const quotient = (a, b) => (a + b / 2n) / b;
const asVolume = u => ["L", "mL", "升", "毫升"].includes(u);

export function checkMixtureBasis(source, question) {
  const text = String(question ?? "").normalize("NFKC").replace(/\s+/g, "");
  const weight = /质量(?:百?分数|百分(?:比|率|含量|浓度))|按质量(?:计|算)|w\/w/i.test(text);
  const volume = /体积(?:百?分数|百分(?:比|率|含量|浓度))|按体积(?:计|算)|v\/v/i.test(text);
  const weighed = /\d(?:毫克|千克|公斤|克|(?:mg|kg|g)(?![a-z]))/i.test(text);
  const measured = /\d(?:毫升|升|(?:ml|l)(?![a-z]))/i.test(text);
  if ((asVolume(source.unit) ? weight || (weighed && !measured) : volume || (measured && !weighed)) ||
      /质量浓度|物质的量浓度|(?:mg|g|kg|mol|mmol)\/(?:L|mL)\b|(?:毫克|克|千克)\/(?:毫升|升)|w\/v|体积不(?:可)?相加/i.test(text))
    fail("mixture-basis", "请统一计量基准。质量分数配同单位质量，体积分数配可加体积，不能直接用质量除以体积当作百分浓度。");
}

// A unit-only edit preserves the physical amounts. Explicit replacements
// and appended operations are already expressed in the requested new unit.
export function changeMixtureUnit(source, patch, next) {
  if (asVolume(source.unit) !== asVolume(next.unit)) {
    const required = ["volume", "percent", "events", ...(source.capacity == null ? [] : ["capacity"])];
    if (!required.every(k => Object.hasOwn(patch, k)))
      fail("mixture-basis", "质量不能直接换算为体积。请按新单位重述初始液量、浓度、原有容量与完整操作。");
    return;
  }
  const power = u => ["L", "升", "kg", "千克"].includes(u) ? 3 : 0;
  const shift = power(source.unit) - power(next.unit);
  if (!shift) return;
  const convert = v => {
    const [mantissa, exponent] = v.toExponential().split("e");
    const value = Number(mantissa + "e" + (Number(exponent) + shift));
    if (!Number.isFinite(value) || (v && !value)) fail("mixture-basis", "新单位无法完整表示原有数量。");
    return value;
  };
  for (const k of ["volume", "capacity"])
    if (source[k] != null && !Object.hasOwn(patch, k)) next[k] = convert(source[k]);
  if (!Object.hasOwn(patch, "events"))
    next.events = next.events.map((e, i) => i >= source.events.length ? e :
      { ...e, out: convert(e.out), add: convert(e.add) });
}

export function mixtureLedger(source) {
  const start = decimal(source.volume), percent = decimal(source.percent);
  const cap = source.capacity === undefined ? null : decimal(source.capacity);
  if (!start || percent > full || (cap != null && start > cap)) fail("mixture", "初始液量、浓度或容量不符。");
  let volume = start, solute = quotient(start * percent, full);
  let taken = 0n, poured = 0n, supplied = 0n;
  const rows = [];
  function record(removed, added, retained, remaining) {
    const read = { volume: number(volume), solute: number(solute), percent: number(quotient(solute * full, volume)),
      removed: number(removed), added: number(added) };
    let single;
    if (rows.length > 1 && taken <= start) {
      const mass = quotient((start - taken) * percent, full) + supplied;
      single = { out: number(taken), add: number(poured), volume: number(start - taken + poured),
        solute: number(mass), percent: number(quotient(mass * full, start - taken + poured)) };
    }
    rows.push({ read, single, retained: number(retained), remaining: number(remaining) });
  }
  record(0n, 0n, volume, solute);
  for (const e of source.events) {
    const draw = decimal(e.out), add = decimal(e.add), fraction = decimal(e.percent ?? 0);
    const repeat = e.repeat ?? 1;
    if ((!draw && !add) || fraction > full || !Number.isSafeInteger(repeat) || repeat <= 0 ||
        rows.length + repeat > 1001) fail("mixture", "抽补步骤或重复次数不符。");
    const incoming = quotient(add * fraction, full);
    for (let j = 0; j < repeat; j++) {
      if (draw > volume) fail("mixture", "抽出量超过当前液量。");
      const removed = quotient(solute * draw, volume);
      solute -= removed;
      volume -= draw;
      const retained = volume, remaining = solute;
      taken += draw;
      poured += add;
      supplied += incoming;
      volume += add;
      solute += incoming;
      if (!volume || solute > volume || solute < 0n || (cap != null && volume > cap))
        fail("mixture", "液量越界，或溶质与剩余液量不相容。");
      record(removed, incoming, retained, remaining);
    }
  }
  return rows;
}

function agree(label, actual, expected, base = 0) {
  if (!Number.isFinite(actual) || !Number.isFinite(expected) ||
      Math.abs(actual - expected) > Math.max(base, Math.abs(expected)) * 2e-10)
    fail("mixture", label + "与逐轮守恒复算不符。");
}
export function checkMixtureFrame(model, source, p, m, ledger = mixtureLedger(source)) {
  if (!Object.hasOwn(p, "cursor") || Object.keys(p).length !== 1 || Array.isArray(p))
    fail("mixture", "只能提交已完成的整数轮次。");
  const row = ledger[p.cursor], frame = model.frame(p);
  if (!row || frame.cursor !== p.cursor || model.count !== ledger.length - 1 ||
      model.basis !== (asVolume(source.unit) ? "体积分数" : "质量分数") || model.unit !== source.unit)
    fail("mixture", "轮次或计量基准与原题不一致。");
  for (const [key, value] of Object.entries(row.read)) {
    if (!Object.hasOwn(m, key)) fail("mixture", "缺少" + model.quantities[key].label + "读数。");
    agree(model.quantities[key].label, m[key], value);
    agree("画面中的" + model.quantities[key].label, frame.read[key], value);
  }
  if (p.cursor) {
    agree("抽出后的剩余液量", frame.retained, row.retained);
    agree("抽出后的剩余溶质", frame.remaining, row.remaining);
  }
  if (Boolean(frame.single) !== Boolean(row.single)) fail("mixture", "一次抽取超过初始液量，不能显示该比较结果。");
  if (row.single) {
    for (const [key, expected] of Object.entries(row.single)) agree("相同总量一次抽补", frame.single[key], expected);
    agree("浓度差（百分点）", frame.single.points, row.read.percent - row.single.percent, 100);
  }
}
