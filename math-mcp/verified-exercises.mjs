import { createHash } from "node:crypto";
import { pyramid } from "./geometry.mjs";
import { ellipse } from "./ellipse.mjs";

const scalar = "(?:√?[0-9]+(?:[.][0-9]+)?(?:/√?[0-9]+(?:[.][0-9]+)?)?)";
function tidy(text) {
  return String(text ?? "")
    .normalize("NFKC")
    .replace(/\\(?:left|right|,|;|!)/g, "")
    .replace(/\\sqrt\s*\{(\d+(?:\.\d+)?)\}/g, "√$1")
    .replace(/\\sqrt\s*(\d+)/g, "√$1")
    .replace(/\\[dt]?frac\s*\{([^{}]+)\}\s*\{([^{}]+)\}/g, "$1/$2")
    .replace(/\\perp/g, "⊥")
    .replace(/\\parallel/g, "∥")
    .replace(/[\s$`{}]/g, "")
    .replace(/[−–—]/g, "-")
    .replace(/²/g, "^2");
}
function readScalar(raw) {
  if (!raw) return NaN;
  const [a, b = "1"] = raw.split("/");
  const n = (s) =>
    s.startsWith("√") ? Math.sqrt(Number(s.slice(1))) : Number(s);
  return n(a) / n(b);
}
function dimensions(text) {
  const result = { literal: {} };
  const pattern = new RegExp(
    "((?:(?:PA|AP|AC|CA|AB|BA|BC|CB)=)+)(" + scalar + ")",
    "g",
  );
  const keys = { AP: "PA", CA: "AC", BA: "AB", CB: "BC" };
  for (const match of text.matchAll(pattern)) {
    const value = readScalar(match[2]);
    for (const name of match[1].split("=").filter(Boolean)) {
      const key = keys[name] || name;
      if (result[key] !== undefined && Math.abs(result[key] - value) > 1e-8)
        return {};
      result[key] = value;
      result.literal[key] = match[2];
    }
  }
  return result;
}
function pretty(x) {
  return Number(x.toFixed(6)).toString();
}
function numeric(topic, prompt, answer, method, tolerance = 0.001) {
  if (!Number.isFinite(answer)) return null;
  return { topic, prompt, answer, tolerance, method, answerPolicy: "auto" };
}
function pyramidVariant(text, originTarget, random) {
  if (
    !/(?:PA|AP)(?:⊥|垂直(?:于)?)(?:底面|平面)/.test(text) ||
    !/(?:AD⊥(?:DC|CD)|(?:DC|CD)⊥AD|AD垂直(?:于)?(?:DC|CD))/.test(text) ||
    !/(?:A-CP-D|D-CP-A|A-PC-D|D-PC-A)/i.test(text)
  )
    return null;
  if (
    !/(?:求|计算|确定|长度|长).{0,14}AD|AD.{0,10}(?:长|值|是多少)/.test(
      originTarget,
    ) ||
    /证明|证出|平行/.test(originTarget)
  )
    return null;
  const original = dimensions(text);
  if (["PA", "AC", "AB", "BC"].some((k) => !(original[k] > 0))) return null;
  const m = text.match(
    new RegExp(
      "(?:正弦(?:值)?(?:为|等于|是|=)?|sin(?:∠?A-CP-D)?=)(" + scalar + ")",
      "i",
    ),
  );
  if (!m) return null;
  const sinTarget = readScalar(m[1]);
  if (!(sinTarget > 0 && sinTarget < 1)) return null;
  const { PA, AC, AB, BC } = original;
  const factor = 2 + (random % 4);
  // Write exact multiples symbolically so a pre-rounded radical never changes the problem.
  const next = { PA: factor * PA, AC, AB, BC, sinTarget };
  try {
    const { measurements } = pyramid("pyramid_dihedral", next);
    const { literal } = original;
    const prompt =
      "二面角变式。在四棱锥 P–ABCD 中，PA⊥底面，AC=" +
      literal.AC +
      "，AB=" +
      literal.AB +
      "，BC=" +
      literal.BC +
      "。把高改为原来的 " +
      factor +
      " 倍，即 PA=" +
      factor +
      "×(" +
      literal.PA +
      ")。若 AD⊥DC，二面角 A–CP–D 的正弦为 " +
      m[1] +
      "，求 AD 长度，保留三位小数。";
    return numeric(
      "二面角与底边长度",
      prompt,
      measurements.AD,
      "geometry",
      0.001,
    );
  } catch {
    return null;
  }
}
export function makeMathVariant(selection, seed) {
  if (
    !selection ||
    typeof selection !== "object" ||
    String(selection.uncertainty || "").trim()
  )
    return null;
  const clean = tidy([selection.body, selection.conditions].join(" ")),
    target = tidy(selection.target);
  if (!clean || !target) return null;
  const h = createHash("sha256")
    .update(String(seed ?? ""))
    .digest()
    .readUInt32LE(0);
  if (/(?:四棱锥|棱锥|空间几何)/.test(clean) && /二面角/.test(clean))
    return pyramidVariant(clean, target, h);
  if (
    /椭圆/.test(clean) &&
    /割线|直线/.test(clean) &&
    /面积/.test(clean) &&
    /直线|斜率|面积/.test(target)
  ) {
    const a = 4 + (h % 4),
      b = 2 + ((h >>> 4) % 2),
      T = a * b * 0.75;
    const result = ellipse(
      { a, b, ox: 0, oy: 0, p: a, q: 0, anchorX: 0, anchorY: b, angle: 0 },
      { targetArea: T },
    );
    const prompt =
      "椭圆割线变式。椭圆的水平半轴为 " +
      a +
      "、竖直半轴为 " +
      b +
      "，中心为原点。令 A=(0," +
      b +
      ")、P=(" +
      a +
      ",0)。直线过 P，再交椭圆于异于 P 的 B。若 △ABP 面积为 " +
      pretty(T) +
      "，所有满足条件的有限斜率之和是多少？填数值，保留三位小数。";
    return numeric(
      "割线面积与斜率",
      prompt,
      result.slopes.reduce((sum, k) => sum + k, 0),
      "geometry",
    );
  }
  if (
    /二次函数|二次方程|[xy][²2]|x\^?2/i.test(clean) &&
    /零点|重根|实根|判别式/.test(clean + target)
  ) {
    const center = 2 + (h % 7),
      lead = 1 + ((h >>> 8) % 3);
    return numeric(
      "二次函数重根",
      "二次函数变式。y=" +
        (lead === 1 ? "" : lead) +
        "x²−" +
        2 * lead * center +
        "x+c 的图像恰好与 x 轴相切，求 c。",
      lead * center ** 2,
      "roots",
      0,
    );
  }
  if (
    /ln|对数/.test(clean) &&
    /(?:导数|单调|f['′])/.test(clean + target) &&
    /x\/?\(?2-x|x\)?\/\(?2-x|x2-x/.test(clean)
  ) {
    const width = 3 + (h % 7);
    return numeric(
      "对数函数的单调性",
      "对数函数变式。在 0 < x < " +
        width +
        " 上，f(x)=ln[x/(" +
        width +
        "−x)]+a·x。要使 f′(x) 始终非负，a 的最小值是多少？填数值，保留三位小数。",
      -4 / width,
      "derivative",
    );
  }
  return null;
}
