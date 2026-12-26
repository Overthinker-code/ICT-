// Closed region between two graphs y=f(x). The references are to the
// *visible* functions/segments, never to separate model-supplied formulas.
import { compileCurve } from "./stage-curve.mjs";

// Positive nodes and weights of the symmetric 4- and 8-point
// Gauss–Legendre rules on [-1,1].
const coarse = [
  [0.3399810435848563, 0.6521451548625461],
  [0.8611363115940526, 0.3478548451374538],
];
const fine = [
  [0.1834346424956498, 0.362683783378362],
  [0.525532409916329, 0.3137066458778873],
  [0.7966664774136267, 0.2223810344533745],
  [0.9602898564975363, 0.1012285362903763],
];
function verify(ok, message) {
  if (!ok) throw Error("曲边区域" + message);
}

function point(vars, id) {
  return { x: vars[id + "_x"], y: vars[id + "_y"] };
}
function boundary(item, context) {
  verify(item && item.show == null, "必须引用始终可见的边界。");
  if (item.type === "curve" && item.param === item.x) {
    const curve = compileCurve(item, context);
    return (vars) => {
      const { min, max } = curve.range(vars);
      return (x) => {
        verify(x >= min - 1e-9 && x <= max + 1e-9, "端点超出函数定义区间。");
        return curve.ordinate(vars, x);
      };
    };
  }
  verify(item.type === "line", "需要形如 x=参数、y=表达式 的函数或直线。");
  return (vars) => {
    const a = point(vars, item.from),
      b = point(vars, item.to);
    return (x) => {
      const ratio = (x - a.x) / (b.x - a.x);
      verify(ratio >= -1e-9 && ratio <= 1 + 1e-9, "超出线段范围，或线段竖直。");
      return a.y + (b.y - a.y) * ratio;
    };
  };
}

export function compileRibbon(item, items, context) {
  const { points, boundaries } = item;
  verify(
    Array.isArray(points) &&
      points.length === 2 &&
      points[0] !== points[1] &&
      points.every(
        (id) => typeof id === "string" && ["_x", "_y"].every((k) => Object.hasOwn(context.names, id + k)),
      ),
    "需要两个不同的交点名。",
  );
  verify(
    Array.isArray(boundaries) &&
      boundaries.length === 2 &&
      boundaries.every(Number.isInteger) &&
      boundaries[0] !== boundaries[1],
    "需要两条边界的编号。",
  );
  const ends = boundaries.map((i) => boundary(items[i], context));
  const sample = (vars) => {
    const [a, b] = points.map((id) => point(vars, id));
    const [f, g] = ends.map((at) => at(vars));
    const dx = b.x - a.x;
    verify(dx !== 0, "退化为一点，请用 show 隐藏零宽区域。");
    let sign = 0,
      budget = 8192;
    const at = (t) => {
      verify(--budget >= 0, "变化过快，请分段绘制。");
      const x = t === 1 ? b.x : a.x + dx * t,
        y = f(x),
        z = g(x);
      verify(
        [x, y, z].every((v) => Number.isFinite(v) && Math.abs(v) <= 1e9),
        "在当前范围无定义。",
      );
      if (t === 0 || t === 1) {
        const p = t ? b : a;
        const eps = 1e-8 + Math.abs(p.y) * 1e-12;
        verify(Math.abs(y - p.y) <= eps && Math.abs(z - p.y) <= eps, "端点没有同时落在两条边界上。");
      } else {
        if (!sign) sign = Math.sign(y - z);
        verify(sign * (y - z) > 0, "内部出现交叉或重合，请在交点处分段。");
      }
      return { x, y, z };
    };
    // Different grids for drawing and quadrature. Geometric probes at
    // either end catch small additional lobes near a reported root.
    for (let step = 1 / 16; step >= 1 / 65536; step /= 4) {
      at(step);
      at(1 - step);
    }
    const forward = [],
      backward = [];
    const nodes = Array.from({ length: 98 }, (_, i) => at(i / 97));
    const span = (key) => Math.max(...nodes.map((p) => p[key])) - Math.min(...nodes.map((p) => p[key]));
    const height = Math.max(span("y"), span("z"), 1e-10);
    function trace(left, right, p, q, depth) {
      const mid = (left + right) / 2,
        m = at(mid);
      if (Math.max(Math.abs(m.y - (p.y + q.y) / 2), Math.abs(m.z - (p.z + q.z) / 2)) > height / 1600) {
        verify(depth < 12 && forward.length < 1536, "无法连续绘制该区间。");
        trace(left, mid, p, m, depth + 1);
        trace(mid, right, m, q, depth + 1);
        return;
      }
      forward.push({ x: p.x, y: p.y });
      if (left > 0) backward.push({ x: p.x, y: p.z });
    }
    for (let i = 0; i < 97; i++) trace(i / 97, (i + 1) / 97, nodes[i], nodes[i + 1], 0);
    forward.push({ x: b.x, y: b.y });
    function width(t) {
      const { y, z } = at(t);
      return Math.abs(y - z);
    }
    function gauss(mid, half, rule) {
      let total = 0;
      for (const [x, w] of rule) total += w * (width(mid - half * x) + width(mid + half * x));
      return half * total;
    }
    function integrate(left, right, depth) {
      const mid = (left + right) / 2,
        half = (right - left) / 2;
      const area = gauss(mid, half, fine),
        rough = gauss(mid, half, coarse);
      if (Math.abs(area - rough) < 1e-8 * (height + area)) return area;
      verify(depth < 15, "积分未收敛，请缩小范围或分段。");
      return integrate(left, mid, depth + 1) + integrate(mid, right, depth + 1);
    }
    let sum = 0;
    for (let i = 0; i < 7; i++) sum += integrate(i / 7, (i + 1) / 7, 0);
    return { nodes: forward.concat(backward.reverse()), area: sum * Math.abs(dx) };
  };
  sample.intersects = (vars) => {
    const p = point(vars, points[0]);
    return ends.every((at) => Math.abs(at(vars)(p.x) - p.y) <= 1e-10 * Math.max(1, Math.abs(p.y)));
  };
  return sample;
}
