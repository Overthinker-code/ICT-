// The local route handles only unambiguous, integral, unique-key input.
// Leave edits, other orders and unparsed data to the general planner.
const numberList = /-?\d+(?:\s*(?:[,、]|和|与|及|and\b|\s)\s*-?\d+)*/i;
function valuesAfter(q, label) {
  const match = label.exec(q);
  if (!match) return null;
  const tail = q.slice(match.index + match[0].length);
  const list = numberList.exec(tail);
  if (!list || !/^[\s:=\[【(]*$/.test(tail.slice(0, list.index))) return null;
  return {
    numbers: list[0].match(/-?\d+/g).map(Number),
    text: match[0] + tail.slice(0, list.index + list[0].length),
  };
}
function scanInput(q) {
  const between = /between\s*(-?\d+)\s+and\s+(-?\d+)/i.exec(q);
  if (between) return { range: between.slice(1).map(Number), bounds: "[]", text: between[0] };
  const inequalities = /(-?\d+)\s*(<|<=|≤)\s*(?:k|id|key|键值?)\s*(<=|<|≤)\s*(-?\d+)/i.exec(q);
  if (inequalities) {
    const [, lo, l, r, hi] = inequalities;
    return {
      range: [+lo, +hi],
      bounds: (l === "<" ? "(" : "[") + (r === "<" ? ")" : "]"),
      text: inequalities[0],
    };
  }
  if (
    !/范围|区间|链扫|[\])]\s*(?:之?内|范围|之间|的所有|中的)|所有键|扫描|range|scan|从\s*-?\d+\s*(?:至|到)|[[(]\s*-?\d+\s*,\s*-?\d+\s*\)/i.test(
      q,
    )
  )
    return null;
  const interval = /([[(])\s*(-?\d+)\s*[,、]\s*(-?\d+)\s*([\])])/.exec(q);
  if (interval)
    return { range: [+interval[2], +interval[3]], bounds: interval[1] + interval[4], text: interval[0] };
  const span = /(-?\d+)\s*(?:到|至|~|…|\.\.|\bto\b)\s*(-?\d+)/i.exec(q);
  if (!span) return null;
  const openLeft = /左开|不包?含(?:左端|下界|下限)|开区间/.test(q);
  const openRight = /右开|不包?含(?:右端|上界|上限)|开区间/.test(q);
  return {
    range: span.slice(1).map(Number),
    bounds: (openLeft ? "(" : "[") + (openRight ? ")" : "]"),
    text: span[0],
  };
}
function parseLeaves(q, roots, rule) {
  const cue =
    /(?:叶(?:子)?(?:页|节点|结点)|leaves|leaf pages?)\s*(?:链|依次)?\s*(?:为|是|有|are)?\s*[:=]?\s*(?=\[)/i.exec(
      q,
    );
  if (!cue) return null;
  const tail = q.slice(cue.index + cue[0].length);
  const chain =
    /^\[\s*-?\d+(?:\s*[,、]\s*-?\d+)?\s*\](?:(?:\s*(?:[,、]|->|→|⇒|—|\s)\s*)\[\s*-?\d+(?:\s*[,、]\s*-?\d+)?\s*\])*/.exec(
      tail,
    );
  if (!chain) return null;
  const pages = Array.from({ length: roots.length + 1 }, () => []);
  for (const m of chain[0].matchAll(/\[([^\]]+)\]/g)) {
    const keys = m[1].match(/-?\d+/g).map(Number);
    const branch = roots.filter((v) => keys[0] > v || (rule === "right" && keys[0] === v)).length;
    if (pages.slice(branch + 1).some((group) => group.length)) return null;
    pages[branch].push(keys);
  }
  return { pages, text: cue[0] + chain[0] };
}
export function readIndexInput(question) {
  let q = question.normalize("NFKC").replace(/[−﹣]/g, "-");
  if (
    !/B\s*(?:\+|plus)\s*(?:树|tree)/i.test(q) ||
    /插入|删除|分裂|重平衡|反向|倒序|降序|重复键|非唯一|insert|delete|descending|reverse|split|duplicate|\d\.\d|[一二四五六七八九十0-24-9]\s*(?:阶|层)/i.test(
      q,
    )
  )
    return null;
  q = q.replace(/3\s*(?:阶|层)/g, "");
  const root = valuesAfter(
    q,
    /(?:根(?:页|部|节点|结点)?(?:的)?\s*(?:分隔键|分界键|分割键|关键字|分隔值|键值?|索引键)?|分隔键|root(?:\s+(?:page|node))?(?:\s+(?:separator[s]?|keys?))?)\s*(?:是|为|有|分别为|is|are)?\s*(?=[:=\[【(\d-])/i,
  );
  if (root) q = q.replace(root.text, "");
  const left = /相等.{0,4}左|等于.{0,5}左|左(?:侧|孩子|子树|页)?(?:的)?最大|equal.{0,8}left/i.test(q);
  const right = /相等.{0,4}右|等于.{0,5}右|右(?:侧|孩子|子树|页)?(?:的)?最小|equal.{0,8}right/i.test(q);
  if (left && right) return null;
  const rule = left ? "left" : "right";
  const leaves = root && parseLeaves(q, root.numbers, rule);
  if (leaves) q = q.replace(leaves.text, "");
  let scan = scanInput(q);
  const demo =
    !root &&
    !scan &&
    !/\d/.test(q) &&
    /范围(?:查询|查找|扫描|检索|搜索)|区间(?:查询|查找|扫描)|range (?:scan|search|query)/i.test(q);
  if (demo) scan = { range: [13, 42], bounds: "[)", text: "" };
  const point = scan
    ? null
    : valuesAfter(
        q,
        /(?:查找|查询|查|检索|搜索|点查|lookup|look up|search(?: for)?|find|query)\s*(?:键值?|关键字|目标|keys?)?\s*(?:为|是)?\s*(?=[:=\[【(\d-])/i,
      );
  const remaining = q.replace(scan?.text ?? point?.text ?? "", "");
  if (/\d/.test(remaining) || (!scan && /扫描|区间|范围|range|scan/i.test(q))) return null;
  if (!root && !scan && !point && !/查找|查询|搜索|检索|索引|lookup|search/i.test(q)) return null;
  const center = scan?.range[0] ?? point?.numbers[0] ?? 20;
  const pivot = Math.min(9960, Math.max(-9960, center));
  const separators = root?.numbers ?? (demo ? [20, 40] : [pivot - 6, pivot + 10]);
  const adjustable =
    scan &&
    /(?:拖|调|改|移动|改变|滑动).{0,8}(?:区间|上下界|端点|范围|上界|下界)|(?:drag|adjust|move).{0,10}(?:range|bound|endpoint)/i.test(
      q,
    );
  const source = {
    kind: "index",
    separators,
    rule,
    ...(adjustable ? { adjustable: true } : {}),
    ...(leaves ? { pages: leaves.pages } : {}),
    ...(scan ? { range: scan.range, bounds: scan.bounds } : point ? { queries: point.numbers } : {}),
  };
  return { source, explicitRoot: !!root, explicitRule: left || right, demo };
}

// A well-formed tree can still be solving a different query. Compare with
// recognizable givens before treating the cloud tool result as verified.
export function checkIndexInput(question, source) {
  if (!question) return;
  const parsed = readIndexInput(question);
  if (!parsed) return;
  if (parsed.source.adjustable && source.adjustable !== true)
    throw RangeError("请启用 adjustable 以便拖动区间端点。");
  if (parsed.demo) return;
  const { source: given, explicitRoot, explicitRule } = parsed;
  const equal = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  if (explicitRoot && !equal(source.separators, given.separators)) throw RangeError("请保留题给根分隔键。");
  if (explicitRule && (source.rule ?? "right") !== given.rule) throw RangeError("请保留相等时的路由约定。");
  if (given.pages && !equal(given.pages, source.pages)) throw RangeError("请按原题顺序保留每个叶页与分支。");
  if (given.range && (!equal(given.range, source.range) || given.bounds !== (source.bounds ?? "[]")))
    throw RangeError("请用 range 和 bounds 保留范围扫描的端点及开闭约定。");
  if (given.queries && !equal(given.queries, source.queries))
    throw RangeError("请用 queries 保留题给点查键与次序。");
}
