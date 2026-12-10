/** Intersect a homogeneous conic in coordinates [1,x,y] with a directed line. */
export function conicHit(matrix, x, y, dx, dy, endpoint) {
  const p = [1, x, y],
    d = [0, dx, dy];
  const product = (u, v) =>
    u.reduce(
      (sum, n, i) =>
        sum + n * matrix[i].reduce((part, c, j) => part + c * v[j], 0),
      0,
    );
  const a = product(d, d),
    b = (product(p, d) + product(d, p)) / 2,
    c = product(p, p);
  if (!(Math.abs(a) > 0)) {
    if (b === 0) return [NaN, NaN];
    const t = -c / (2 * b);
    return [x + t * dx, y + t * dy];
  }
  const discriminant = b * b - a * c;
  const tolerance = 64 * Number.EPSILON * (b * b + Math.abs(a * c));
  if (discriminant < -tolerance) return [NaN, NaN];
  const root = Math.sqrt(Math.max(0, discriminant));
  // Choose the stable root, then use the product of roots for the second.
  const q = -b - (b < 0 ? -root : root);
  let t1 = q === 0 ? -b / a : q / a;
  let t2 = q === 0 ? t1 : c / q;
  if (t1 > t2) [t1, t2] = [t2, t1];
  const t = endpoint === 1 ? t2 : t1;
  return [x + t * dx, y + t * dy];
}
