// Each compiled interval has a fixed sign of requested net flow. A lookup
// from the clock is enough for arbitrary scrubbing, independent of frame rate.
export const balanceKeys = [
  "total",
  "excess",
  "deficit",
  "flow",
  "incoming",
  "demand",
  "discharge",
  "spill",
  "prior",
];

const mix = (a, b, f) => (1 - f) * a + f * b;

// Integrate the affine rate on [from, t]. After saturation only the area
// beyond the hitting time contributes to cumulative loss or unmet demand.
function sample(pieces, time, capacity) {
  const p = pieces.findLast((p) => p.at <= time);
  const dt = Math.min(time, p.end) - p.at;
  const f = dt / (p.end - p.at);
  const incoming = mix(p.in0, p.in1, f);
  const demand = mix(p.out0, p.out1, f);
  const flow = mix(p.q0, p.q1, f);
  const projected = p.start + (dt * (p.q0 + flow)) / 2;
  const saturated = p.hit != null && time >= p.hit;
  const full = saturated && p.q0 + p.q1 > 0;
  const empty = saturated && !full;
  const total = full ? capacity : empty ? 0 : Math.max(0, Math.min(capacity, projected));
  return {
    total,
    flow,
    incoming,
    demand,
    excess: p.excess + (full ? Math.max(0, projected - capacity) : 0),
    deficit: p.deficit + (empty ? Math.max(0, -projected) : 0),
    discharge: empty ? incoming : demand,
    spill: full ? flow : 0,
  };
}

export function balanceTerms({ current, curves }, { elapsed }) {
  const state = sample(curves.current, elapsed, current.capacity);
  const prior = curves.previous ? sample(curves.previous, elapsed, current.capacity).total : 0;
  return { ...state, prior };
}
