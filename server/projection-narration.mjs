import { orthographic } from "../labs/stage-projections-model.mjs";
import { falseEquality } from "./calculus-arithmetic.mjs";

// Use only an actual solved, single-view lesson. A question about a pupil's
// proposed (possibly wrong) construction must still be able to quote it.
export function projectionProof(views) {
  if (views.length !== 1) return;
  const { type, evidence } = views[0].verified ?? {};
  const p = evidence?.projections,
    axes = evidence?.initial?.projected;
  if (
    type !== "dynamicScene" ||
    !Array.isArray(p?.witnesses) ||
    axes?.rowOrder !== "frontFirst" ||
    !Array.isArray(axes.matching) ||
    !axes.front?.length ||
    !axes.right?.length
  )
    return;
  const min = p.witnesses.find((w) => w.kind === "minimum")?.heights;
  const max = p.minimum === p.maximum ? min : p.witnesses.find((w) => w.kind === "maximum")?.heights;
  const matches = (grid, count) => {
    if (
      grid?.length !== axes.right.length ||
      !grid.every(
        (row) =>
          Array.isArray(row) &&
          row.length === axes.front.length &&
          row.every((n) => Number.isSafeInteger(n) && n >= 0),
      )
    )
      return false;
    const projection = orthographic(grid);
    return (
      count === projection.count &&
      axes.right.every((n, i) => n === projection.right[i]) &&
      axes.front.every((n, i) => n === projection.front[i]) &&
      (!axes.topGiven || projection.top.every((row, y) => row.every((v, x) => axes.top?.[y]?.[x] === v)))
    );
  };
  if (!matches(min, p.minimum) || !matches(max, p.maximum)) return;
  const { matching, base } = axes;
  if (
    !matching.every(
      (g) =>
        g.witnesses === g.rows + g.columns - g.shared &&
        g.added === g.witnesses * (g.height - Number(axes.topGiven)),
    ) ||
    matching.reduce((n, g) => n + g.added, base) !== p.minimum
  )
    return;
  const all = p.arrangements;
  const complete =
    Array.isArray(all) &&
    String(all.length) === p.ways &&
    all.length <= 12 &&
    all.every((a) => matches(a.heights, a.count)) &&
    new Set(all.map((a) => JSON.stringify(a.heights))).size === all.length;
  return { axes, min, max, minimum: p.minimum, maximum: p.maximum, all: complete ? all : null };
}

const sum = (row) => row.reduce((a, b) => a + b, 0);
const gridLabel = (grid) => grid.map((row) => row.join("、")).join(" / ");
function example(grid, n) {
  const totals = grid.map(sum);
  const formula = totals.length > 1 ? totals.join("+") : grid[0].join("+");
  return "从前向后，各排从左到右的层数为 **" + gridLabel(grid) + "**，共 $" + formula + "=" + n + "$ 块。";
}

function contradictions(md) {
  // Keep worked counterexamples, code, quoted student attempts and ordinary
  // prose. Only exact numeric statements in the derivation are audited here.
  return md
    .replace(/^\x60{3}[\s\S]*?^\x60{3}/gm, "")
    .split(/\n\s*\n/)
    .some(
      (block) =>
        !/假设|错|误|反例|矛盾|不成立|不可能|不能|不对|不满足|不符合|猜|以为|你写|你算|^\s*>|\x60|[？?]/m.test(
          block,
        ) && falseEquality(block),
    );
}

// A mistyped addend may be the *height* that satisfies a required projection.
// Changing its sum in isolation would silently certify a different solid.
// Reconstruct the proof from the two checked height matrices instead.
export function checkedProjectionText(markdown, proof) {
  if (!proof || !contradictions(markdown)) return markdown;
  const { axes, min, max, minimum, maximum, all } = proof;
  const paragraphs = [
    "**从轮廓找下限**",
    "正面从左到右各列最高为 " +
      axes.front.join("、") +
      " 层，侧面从前到后各排最高为 " +
      axes.right.join("、") +
      " 层。" +
      (axes.topGiven
        ? "先在俯视图的每个占用格放一块，共 " + axes.base + " 块，空格保持不变。"
        : "题目没有限定底层占位，允许留空。"),
  ];
  if (axes.matching.length) {
    paragraphs.push("能同时满足一排和一列最高点的，是它们交叉处同等高度的一摞。让这样的交叉尽量多。");
    paragraphs.push(
      axes.matching
        .map(
          (g) =>
            "- 高 " +
            g.height +
            " 层的轮廓涉及 " +
            g.rows +
            " 排、" +
            g.columns +
            " 列，最多能共用 " +
            g.shared +
            " 摞。至少需要 " +
            g.witnesses +
            " 摞，" +
            (axes.topGiven ? "在底层上加 " : "合计 ") +
            g.added +
            " 块。",
        )
        .join("\n"),
    );
  }
  paragraphs.push("下限是 " + minimum + " 块。下面的搭法正好达到这个下限。" + example(min, minimum));
  paragraphs.push(
    "**再核对上限**",
    "每格都不能超过所在排与列之中较低的轮廓。把允许放积木的格子都搭到这个高度，逐排、逐列取最高点，仍与原图相符。" +
      (minimum === maximum ? "上下限相同，所以只能用 " + minimum + " 块。" : example(max, maximum)),
  );
  if (all)
    paragraphs.push(
      "**逐一核对所有 " + all.length + " 种搭法**",
      "按格尝试从下限到上限的层数，只保留正面和侧面轮廓都吻合的高度表。斜线分隔相邻两排，前排写在最前。",
      all.map((a) => "- " + a.count + " 块　" + gridLabel(a.heights)).join("\n"),
    );
  return paragraphs.join("\n\n");
}
