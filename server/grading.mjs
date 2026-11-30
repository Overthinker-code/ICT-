// Accept the equivalent numeric notation a learner can type on a phone.
function quantity(text) {
  const match = text.match(
    /^([+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?)(?:\s*\/\s*([+-]?\d+))?\s*([^\d\s].*)?$/i,
  );
  if (!match) return null;
  const n = Number(match[1]) / (match[2] === undefined ? 1 : Number(match[2]));
  const unit = (match[3] || "").replace(/\s+/g, "");
  return Number.isFinite(n) ? { n, unit } : null;
}
export function gradeAnswer(answer, gold, tolerance) {
  const normalize = (v) =>
    String(v).normalize("NFKC").trim().replaceAll("−", "-");
  const input = normalize(answer),
    key = normalize(gold);
  const expected = quantity(key),
    actual = quantity(input);
  if (expected) {
    if (!actual || actual.unit !== expected.unit) return false;
    const roundoff =
      Number.EPSILON *
      Math.max(tolerance || 0, Math.abs(expected.n), Math.abs(actual.n));
    return Math.abs(actual.n - expected.n) <= (tolerance || 0) + roundoff;
  }
  return input.toLowerCase() === key.toLowerCase();
}
