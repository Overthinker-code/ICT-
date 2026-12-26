import { discreteLesson } from "./discrete-tool.mjs";
import { readIndexInput } from "./index-input.mjs";

export function indexLesson(question, prior, reuse = false) {
  const parsed = readIndexInput(question);
  if (!parsed) return null;
  const { source, explicitRoot, demo } = parsed;
  if (reuse) {
    if (
      prior?.kind !== "index" ||
      demo ||
      explicitRoot ||
      parsed.explicitRule ||
      source.pages ||
      (!source.range && !source.queries)
    )
      return null;
    source.separators = prior.separators;
    source.rule = prior.rule ?? "right";
    if (prior.pages) source.pages = prior.pages;
    if (prior.adjustable && source.range) source.adjustable = true;
  }
  const { range, separators } = source;
  try {
    const lab = discreteLesson("B+ 树 · " + (range ? "范围扫描" : "索引查找"), source);
    if (reuse) lab.opening = "沿用原来的索引和叶页。" + lab.opening;
    else if (demo)
      lab.opening =
        "以根分隔键 20、40 的三级索引为例，查找键值在 [13, 42) 内的记录。先从根定位起始叶页，后续沿叶链向右扫描，避免为每条匹配记录重新查根。" +
        (source.adjustable
          ? "拖动上下界，观察访问页数和命中条数如何变化。"
          : "拖动步数，观察访问页数和命中条数如何变化。");
    else if (!explicitRoot) lab.opening = "以根分隔键 " + separators.join("、") + " 为例。" + lab.opening;
    return lab;
  } catch (error) {
    if (error instanceof RangeError) return null;
    throw error;
  }
}
