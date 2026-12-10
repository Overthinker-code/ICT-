export function solveCoupledSpring({ massRatio = 1 / 11, stiffness = 3 }) {
  const initialA = 2 / (1 + massRatio);
  const initialB = (1 - massRatio) / (1 + massRatio);
  const centerSpeed = 5 * initialA / 11;
  const maximumEach = 3 * initialA ** 2 / 22;
  const stretchMax = Math.sqrt(2 * maximumEach / stiffness);
  const relativeMax = Math.sqrt(stretchMax * (2 + stretchMax));
  const intervals = 512;
  const step = Math.PI / intervals;
  const stretch = displacement => displacement ** 2 / (Math.hypot(1, displacement) + 1);
  // Parameterizing separation by sin(phase) removes the turning-point singularity.
  function timeSlope(phase) {
    const separation = relativeMax * Math.sin(phase);
    return stretchMax / initialA * Math.sqrt(
      (1 + stretchMax + Math.hypot(1, separation)) / (stretchMax + stretch(separation)),
    );
  }
  const times = [0];
  for (let i = 0; i < intervals; i++) {
    const phase = i * step;
    times.push(times[i] + step * (timeSlope(phase) + 4 * timeSlope(phase + step / 2) +
      timeSlope(phase + step)) / 6);
  }
  const restored = times[intervals];
  const peak = times[intervals / 2];
  function phaseAt(t) {
    if (t <= 0) return 0;
    if (t >= restored) return Math.PI;
    let low = 0, high = intervals;
    while (high - low > 1) {
      const index = (low + high) >> 1;
      if (times[index] <= t) low = index;
      else high = index;
    }
    return step * (low + (t - times[low]) / (times[high] - times[low]));
  }
  function at(t) {
    if (t < 0) return { a: 0, side: 0, b: t, va: 0, vs: 0, vb: 1, elastic: 0, length: 1,
      gap: -t, kinetic: .5 / massRatio, energy: .5 / massRatio };
    const phase = phaseAt(t);
    const separation = t >= restored ? 0 : relativeMax * Math.sin(phase);
    const s = stretch(separation);
    const speed = initialA * Math.cos(phase) * relativeMax / stretchMax *
      Math.sqrt((stretchMax + s) / (1 + stretchMax + Math.hypot(1, separation)));
    const a = centerSpeed * t + 6 * separation / 11;
    const b = initialB * t;
    const side = centerSpeed * t - 5 * separation / 11;
    const va = centerSpeed + 6 * speed / 11;
    const vs = centerSpeed - 5 * speed / 11;
    const elastic = .5 * stiffness * s ** 2;
    const kinetic = .5 * (va ** 2 + 1.2 * vs ** 2 + initialB ** 2 / massRatio);
    return { a, side, b, va, vs, vb: initialB, elastic, length: 1 + s, gap: a - b,
      kinetic, energy: kinetic + 2 * elastic };
  }
  const criticalRatio = 1 / 11;
  const matching = Math.abs(massRatio - criticalRatio) < 1e-9;
  const early = massRatio < criticalRatio && !matching;
  let end = restored;
  if (early) {
    // The gap starts positive and decreases to zero exactly once in this interval.
    let lo = 0, hi = restored;
    for (let i = 0; i < 54; i++) {
      const mid = (lo + hi) / 2;
      if (at(mid).gap > 0) lo = mid;
      else hi = mid;
    }
    end = hi;
  }
  const relation = matching ? "复原时恰好再碰" : early ? "复原前再次相碰" : "首次复原前未相碰";
  const events = [{ t: 0, label: "第一次弹性正碰" }];
  if (peak < end) events.push({ t: peak, label: "每根弹簧势能最大" });
  events.push({ t: end, label: early ? "再次相碰 · 弹簧未复原" :
    matching ? "复原与二次碰撞同刻" : "弹簧首次复原" });
  return { end, events, at, relation, observables: {
    initialA, initialB, criticalRatio, maximumEach,
    visiblePeakEach: at(Math.min(end, peak)).elastic,
    restoredTime: early ? null : restored,
    firstRecontact: early || matching ? end : null,
  } };
}
