export const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
export const tau = 2 * Math.PI;

export function binarySearch(items, target) {
  let low = 0, high = items.length - 1;
  const steps = [{ low, high, text: "搜索范围是整个有序数组。" }];
  while (low <= high) {
    const mid = Math.floor((low + high) / 2);
    const value = items[mid];
    if (value === target) {
      steps.push({ low, high, mid, found: true, text: value + " = " + target + "，在第 " + (mid + 1) + " 格找到目标。" });
      return steps;
    }
    steps.push({ low, high, mid, text: value < target
      ? value + " < " + target + "，排除中点及其左侧。"
      : value + " > " + target + "，排除中点及其右侧。" });
    if (value < target) low = mid + 1;
    else high = mid - 1;
  }
  return [...steps, { low, high, text: "候选区间为空，数组中没有 " + target + "。" }];
}

export function attention(scores, values, temperature) {
  const maximum = Math.max(...scores);
  const weights = scores.map(score => Math.exp((score - maximum) / temperature));
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  const normalized = weights.map(weight => weight / total);
  const output = values[0].map((_, column) => normalized.reduce((sum, weight, i) => sum + weight * values[i][column], 0));
  return { weights: normalized, output };
}

function random(seed) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

export function montyRound(doors, chosen, rng) {
  const prize = Math.floor(rng() * doors);
  const candidates = Array.from({ length: doors }, (_, index) => index)
    .filter(index => index !== prize && index !== chosen);
  const alternate = chosen === prize ? candidates.splice(Math.floor(rng() * candidates.length), 1)[0] : prize;
  return { prize, alternate, opened: candidates };
}

export function montySimulation(doors, chosen, times, seed) {
  const rng = random(seed);
  let stay = 0;
  for (let index = 0; index < times; index++) stay += Number(montyRound(doors, chosen, rng).prize === chosen);
  return { stay, switched: times - stay };
}

export function moonPosition(phase, spin) {
  const angle = phase / 360 * tau;
  const mark = Math.PI + angle * spin;
  return { angle, mark, facing: Math.cos(mark - angle - Math.PI) };
}

export function seaBreeze(hour, amplitude) {
  // Delayed daily temperature peaks. Values are illustrative, not forecasts.
  const oscillation = Math.cos((hour - 14) / 24 * tau);
  const land = 23 + amplitude * oscillation;
  const sea = 23 + amplitude * .3 * Math.cos((hour - 16) / 24 * tau);
  return { land, sea, difference: land - sea, daylight: hour >= 6 && hour < 18 };
}

export function beat(f1, f2, t) {
  return Math.sin(tau * f1 * t) + Math.sin(tau * f2 * t);
}

export function period(length, gravity = 9.81) {
  return tau * Math.sqrt(length / gravity);
}

export function diceSupport(sides, face, total) {
  const pairs = [];
  for (let a = 1; a <= sides; a++) for (let b = 1; b <= sides; b++) {
    if (a === face || b === face) pairs.push({ a, b, match: total ? a + b === total : a === face && b === face });
  }
  return { pairs, good: pairs.filter(pair => pair.match).length };
}

export function market(demandShift, costShift) {
  const quantity = (12 + demandShift - costShift) / 2;
  return { quantity, price: quantity + 2 + costShift };
}
