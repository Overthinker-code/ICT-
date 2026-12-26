// A finite sweep can refute a global trend. It cannot prove monotonicity,
// infer a limit, or locate an exact stationary point on a continuous axis.
import { stageReadings } from "../labs/stage-model.mjs";
const short = (x) => +x.toPrecision(8);
export function sampleVariation(model) {
  if (model.controls.length !== 1 || !model.input.points?.length) return;
  const a = model.driver;
  const count = a.discrete ? Math.round((a.max - a.min) / a.step) : 32;
  if (!Number.isSafeInteger(count) || count < 2) return;
  const n = Math.min(32, count);
  try {
    const rows = Array.from({ length: n + 1 }, (_, i) => {
      const x =
        i === n ? a.max : a.min + Math.round((i * count) / n) * (a.discrete ? a.step : (a.max - a.min) / n);
      const state = model.probeState({ [a.key]: x });
      return { x, read: stageReadings(model.input, state.measurements) };
    });
    const readings = [];
    for (const f of model.input.readings) {
      const values = rows.map((r) => r.read[f.key]);
      if (!values.every(Number.isFinite)) continue;
      const slopes = values.slice(1).map((v, i) => (v - values[i]) / (rows[i + 1].x - rows[i].x));
      const peak = Math.max(...slopes.map(Math.abs));
      if (!Number.isFinite(peak) || peak === 0) continue;
      const tol = 1e-7 * peak;
      const increasing = slopes.every((d) => d > tol),
        decreasing = slopes.every((d) => d < -tol);
      const changes = slopes.slice(1).map((d, i) => Math.abs(d) - Math.abs(slopes[i]));
      const mixed = slopes.some((d) => d > tol) && slopes.some((d) => d < -tol);
      const pace = !(increasing || decreasing)
        ? ""
        : changes.every((d) => d > tol)
          ? "faster"
          : changes.every((d) => d < -tol)
            ? "slower"
            : "";
      if (!mixed && !pace) continue;
      const at = (i) => [short(rows[i].x), short(values[i])];
      // Retain endpoints, an interior point and any sampled reversals.
      const idx = new Set([0, Math.floor(n / 2), n]);
      if (mixed) {
        idx.add(values.indexOf(Math.min(...values)));
        idx.add(values.indexOf(Math.max(...values)));
        for (let i = 1; i < n && idx.size < 6; i++) if (slopes[i - 1] * slopes[i] < 0) idx.add(i);
      }
      const samples = [...idx].sort((p, q) => p - q).map(at);
      if (new Set(samples.map((v) => v[0])).size !== samples.length) continue;
      const slopesShown = samples.slice(1).map(([x, y], i) => (y - samples[i][1]) / (x - samples[i][0]));
      if (mixed && !(Math.min(...slopesShown) < 0 && Math.max(...slopesShown) > 0)) continue;
      if (
        pace &&
        !(pace === "faster"
          ? Math.abs(slopesShown[0]) < Math.abs(slopesShown[1])
          : Math.abs(slopesShown[0]) > Math.abs(slopesShown[1]))
      )
        continue;
      readings.push({
        key: f.key,
        trend: mixed ? "reversal" : increasing ? "up" : "down",
        ...(pace && { pace }),
        samples,
      });
    }
    if (readings.length) return { axis: a.key, readings: readings.slice(0, 6) };
  } catch {
    // Some positions can be singular. Do not extrapolate across them.
  }
}

// Only bind a complete field name, or an unambiguous noun suffix. Leave
// local claims, hypothetical alternatives and changes of direction alone.
export function variationClaim(sentence, line, v) {
  const sweep = v?.evidence?.variation;
  if (
    !sweep ||
    v.evidence.unchecked ||
    v.evidence.unresolved ||
    sentence.length > 350 ||
    /[?？“”「」]|如果|假[如设]|可能|不|并非|反例|错误|局部|附近|之间|初期|后期|减小到|反向|逆向|区间|一段|接近|小于|大于|直到|从.+到|\d/.test(
      sentence,
    )
  )
    return;
  const matches = [
    ...sentence.matchAll(/先慢后快|先快后慢|单调(?:递增|递减|增加|减少|上升|下降|增大|减小)/g),
  ];
  if (matches.length !== 1) return;
  const m = matches[0];
  const before = sentence
    .slice(0, m.index)
    .replace(/(?:始终|一直|是|会|呈|保持|变化|增长|增加|减小|下降|的速度|地)+$/, "");
  const fields = v.stage.readings.filter((r) => typeof r.label === "string" && r.label.length >= 2);
  const exact = fields.filter((r) => before.endsWith(r.label));
  const nouns =
    /面积|速度|距离|高度|宽度|深度|长度|体积|容积|角度|温度|压强|电压|电流|功率|位移|浓度|压力|速率|能量|强度/;
  const same = exact.length
    ? exact
    : fields.filter((r) => nouns.test(r.label.slice(-2)) && before.endsWith(r.label.slice(-2)));
  if (same.length !== 1) return;
  const f = same[0],
    obs = sweep.readings.find((r) => r.key === f.key);
  if (!obs) return;
  const change = m[0].startsWith("先");
  if (change && (!obs.pace || obs.trend !== "up" || !/增大|增加|上升|增长/.test(sentence))) return;
  const expected = change
    ? obs.pace === "faster"
      ? "单位输入的增量逐渐增大"
      : "单位输入的增量逐渐减小"
    : obs.trend === "reversal"
      ? "采样区间内既有增加也有减少"
      : obs.trend === "up"
        ? "采样值递增"
        : "采样值递减";
  const conflict = change
    ? (m[0] === "先快后慢") !== (obs.pace === "slower")
    : obs.trend === "reversal" || /增|升/.test(m[0]) !== (obs.trend === "up");
  return {
    line,
    claim: sentence,
    field: f.label,
    source: "趋势复算",
    set: { axis: sweep.axis, samples: obs.samples },
    expected,
    conflict,
  };
}
