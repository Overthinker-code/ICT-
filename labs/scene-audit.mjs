// Geometry used to audit the displayed silhouettes in the 100 × 60 workshop.
// A glow, a selection ring or the empty corner of an inclined oval is not a solid.
const rad = (angle) => (angle * Math.PI) / 180;
const oval = new Set(["ball", "cell", "seed", "air", "gauge", "lens", "lamp", "heat"]);
const round = new Set(["wheel", "fan"]);
const rectangle = new Set(["block", "piston", "screen", "wall", "surface", "rod", "pipe", "vessel", "box"]);
const circle = Array.from({ length: 24 }, (_, i) => [
  Math.cos((i * Math.PI) / 12),
  Math.sin((i * Math.PI) / 12),
]);
const corners = [
  [-1, -1],
  [1, -1],
  [1, 1],
  [-1, 1],
];
const diamond = [
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0],
];
const solids = new Set(["block", "piston", "wall", "surface", "rod", "ball", "seed", "wheel", "screen"]);
export const rigidShapes = new Set([
  "block",
  "piston",
  "wall",
  "surface",
  "rod",
  "wheel",
  "fan",
  "boat",
  "car",
  "screen",
  "gauge",
  "box",
  "bottle",
  "hand",
  "person",
]);
export const isSolid = (actor) => solids.has(actor.shape);
export const isVisible = (actor, p) =>
  !(actor.attached || actor.shape === "root" || actor.shape === "stem") || p[5] > 0.5;

export function outline(actor, p) {
  const [x, y, w, h, angle] = p,
    a = rad(angle),
    cos = Math.cos(a),
    sin = Math.sin(a);
  const points =
    round.has(actor.shape) || oval.has(actor.shape)
      ? circle
      : rectangle.has(actor.shape)
        ? corners
        : actor.shape === "bottle"
          ? [
              [-0.28, -1],
              [0.28, -1],
              [1, -0.3],
              [1, 1],
              [-1, 1],
              [-1, -0.3],
            ]
          : actor.shape === "boat" || actor.shape === "car"
            ? [
                [-0.56, -1],
                [0.4, -1],
                [1, 0],
                [0.64, 1],
                [-0.7, 1],
                [-1, 0],
              ]
            : actor.shape === "spring"
              ? [
                  [-1, 0],
                  [0, -0.8],
                  [1, 0],
                  [0, 0.8],
                ]
              : actor.shape === "arc"
                ? [
                    [-1, 1],
                    [0, -1],
                    [1, 1],
                  ]
                : actor.shape === "arrow" || actor.shape === "membrane"
                  ? [
                      [-1, 0],
                      [1, 0],
                    ]
                  : diamond;
  const rx = (round.has(actor.shape) ? Math.min(w, h) : w) / 2,
    ry = (round.has(actor.shape) ? Math.min(w, h) : h) / 2;
  return points.map(([u, v]) => [x + rx * u * cos - ry * v * sin, y + rx * u * sin + ry * v * cos]);
}

export function bounds(polygon) {
  let l = Infinity,
    r = -Infinity,
    t = Infinity,
    b = -Infinity;
  for (const [x, y] of polygon) {
    l = Math.min(l, x);
    r = Math.max(r, x);
    t = Math.min(t, y);
    b = Math.max(b, y);
  }
  return { l, r, t, b };
}
const crosses = (a, b, p) => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
function area(poly) {
  let sum = 0;
  for (const [i, p] of poly.entries()) {
    const next = poly[(i + 1) % poly.length];
    sum += p[0] * next[1] - p[1] * next[0];
  }
  return Math.abs(sum) / 2;
}
const boxesTouch = (a, b) => a.r >= b.l && b.r >= a.l && a.b >= b.t && b.b >= a.t;

// Split each polygon edge at its intersections with the exact circle.
// An inside segment contributes a signed triangle, an outside segment a
// circular sector. This also covers a circle wholly inside a solid.
function diskOverlap({x,y,r},polygon) {
  let area=0;
  for (const [i,p] of polygon.entries()) {
    const q=polygon[(i+1)%polygon.length];
    const u=p[0]-x,v=p[1]-y,dx=q[0]-p[0],dy=q[1]-p[1];
    const length=dx*dx+dy*dy;
    if(length<1e-20)continue;
    const dot=u*dx+v*dy;
    const discriminant=length*r*r-(u*dy-v*dx)**2;
    const cuts=[0];
    if(discriminant>0) {
      const half=Math.sqrt(discriminant);
      for(const t of [(-dot-half)/length,(-dot+half)/length])if(t>0&&t<1)cuts.push(t);
    }
    cuts.push(1);
    for(let n=1;n<cuts.length;n++) {
      const a=cuts[n-1],b=cuts[n],m=(a+b)/2;
      const ax=u+a*dx,ay=v+a*dy,bx=u+b*dx,by=v+b*dy;
      const cross=ax*by-ay*bx;
      // At an exact tangency the midpoint can round just inside the
      // circle. It is never an interior chord without two intersections.
      const chord=discriminant>0&&(u+m*dx)**2+(v+m*dy)**2<r*r;
      area+=chord?cross:r*r*Math.atan2(cross,ax*bx+ay*by);
    }
  }
  return Math.abs(area)/2;
}

// Convex clipping avoids declaring a collision between the empty corners of
// two rotated bodies. Input outlines wind in their original local winding.
export function overlapOf(a, b) {
  const aa = a.bounds,
    bb = b.bounds;
  if (!boxesTouch(aa, bb) || a.polygon.length < 3 || b.polygon.length < 3) return 0;
  if (a.circle && b.circle) {
    const { x, y, r } = a.circle,
      { x: cx, y: cy, r: s } = b.circle,
      d = Math.hypot(cx - x, cy - y);
    if (d >= r + s) return 0;
    if (d <= Math.abs(s - r)) return 1;
    const small = Math.min(r, s);
    const angle = (a, b) => Math.acos(Math.max(-1, Math.min(1, (d * d + a * a - b * b) / (2 * d * a))));
    const product = (-d + r + s) * (d + r - s) * (d - r + s) * (d + r + s);
    const overlap = r * r * angle(r, s) + s * s * angle(s, r) - Math.sqrt(Math.max(0, product)) / 2;
    return Math.min(1, Math.max(0, overlap / (Math.PI * small * small)));
  }
  const sharedW = Math.min(aa.r, bb.r) - Math.max(aa.l, bb.l);
  const sharedH = Math.min(aa.b, bb.b) - Math.max(aa.t, bb.t);
  const smaller = Math.min(a.area, b.area);
  if (!(smaller > 1e-7) || sharedW <= 0 || sharedH <= 0) return 0;
  if(a.circle||b.circle) {
    const shared=a.circle?diskOverlap(a.circle,b.polygon):diskOverlap(b.circle,a.polygon);
    return shared<=1e-12*smaller?0:Math.min(1,shared/smaller);
  }
  let out = a.polygon;
  for (let i = 0; i < b.polygon.length && out.length; i++) {
    const line = b.polygon[i],
      next = b.polygon[(i + 1) % b.polygon.length];
    const input = out;
    out = [];
    let prev = input.at(-1),
      d0 = crosses(line, next, prev);
    for (const curr of input) {
      const d1 = crosses(line, next, curr);
      if (d0 >= 0 !== d1 >= 0) {
        const k = d0 / (d0 - d1);
        out.push([prev[0] + (curr[0] - prev[0]) * k, prev[1] + (curr[1] - prev[1]) * k]);
      }
      if (d1 >= 0) out.push(curr);
      prev = curr;
      d0 = d1;
    }
  }
  return Math.min(1, area(out) / smaller);
}

function segmentDistance(p, a, b) {
  const dx = b[0] - a[0],
    dy = b[1] - a[1];
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(p[0] - a[0] - dx * t, p[1] - a[1] - dy * t);
}
export function gapOf(a, b) {
  if (a.circle && b.circle)
    return Math.max(0, Math.hypot(a.circle.x - b.circle.x, a.circle.y - b.circle.y) - a.circle.r - b.circle.r);
  if(a.circle||b.circle) {
    const {x,y,r}=a.circle??b.circle;
    const vertices=(a.circle?b:a).polygon;
    const point=[x,y];
    if(vertices.every((p,i)=>crosses(p,vertices[(i+1)%vertices.length],point)>=0))return 0;
    return Math.max(0,Math.min(...vertices.map((p,i)=>segmentDistance(point,p,vertices[(i+1)%vertices.length])))-r);
  }
  // Disjoint convex sets have a separating edge normal. In an actual
  // intersection, computing only vertex-to-edge distance would be wrong.
  let separated = false;
  for (const [p, q] of [
    [a.polygon, b.polygon],
    [b.polygon, a.polygon],
  ]) {
    if (p.some((v, i) => q.every((w) => crosses(v, p[(i + 1) % p.length], w) < -1e-8))) {
      separated = true;
      break;
    }
  }
  if (!separated) return 0;
  let nearest = Infinity;
  for (const [p, q] of [
    [a.polygon, b.polygon],
    [b.polygon, a.polygon],
  ]) {
    for (const v of p)
      for (let i = 0; i < q.length; i++)
        nearest = Math.min(nearest, segmentDistance(v, q[i], q[(i + 1) % q.length]));
  }
  return nearest;
}
export function silhouette(actor, pose) {
  const polygon = outline(actor, pose);
  if (round.has(actor.shape) || (oval.has(actor.shape) && Math.abs(pose[2] - pose[3]) < 1e-9)) {
    const [x, y] = pose,
      r = Math.min(pose[2], pose[3]) / 2;
    return {
      polygon,
      bounds: { l: x - r, r: x + r, t: y - r, b: y + r },
      area: Math.PI * r * r,
      circle: { x, y, r },
    };
  }
  return { polygon, bounds: bounds(polygon), area: area(polygon) };
}

// A changed state field only counts if it moves visible material or a real
// signal on the drawing. For example, a different fill value cannot move a block.
export function rotationVisible(actor, pose) {
  return (
    !["ball", "air", "cell", "heat", "lamp", "cloud"].includes(actor.shape) ||
    Math.abs(pose[2] - pose[3]) >= 0.1
  );
}
export function visibleChange(actor, a, b) {
  if (isVisible(actor, a) !== isVisible(actor, b)) return Math.max(a[2], a[3], b[2], b[3]);
  if (!isVisible(actor, a)) return 0;
  let size = Math.max(Math.abs(a[2] - b[2]), Math.abs(a[3] - b[3])) * 0.5;
  const travel = Math.hypot(a[0] - b[0], a[1] - b[1]),
    r = Math.min(a[2], a[3]) / 2;
  if (round.has(actor.shape)) size = Math.abs(Math.min(a[2], a[3]) - Math.min(b[2], b[3])) / 2;
  const angle = rad(b[4] - a[4]);
  const rotation = !rotationVisible(actor, a)
    ? 0
    : 2 * (round.has(actor.shape) ? r : Math.max(a[2], a[3]) / 2) * Math.abs(Math.sin(angle / 2));
  const fraction = Math.abs(a[5] - b[5]) / 100;
  const signal =
    {
      vessel: a[3],
      gauge: r * 2.1,
      valve: r,
      wave: a[3] * 0.44,
      heat: r,
      lamp: r,
      cell: r * 0.26,
      arrow: 0.7,
      membrane: a[3] > 2 * a[2] ? a[2] : 0,
    }[actor.shape] ?? 0;
  return Math.max(travel, size, rotation, signal * fraction);
}
