import { resolveSteps, searchLesson } from "./trace-steps.mjs";
import { heapLesson } from "./heap-lesson.mjs";
import { mergeLesson } from "./merge-lesson.mjs";
import { traceLesson } from "./trace-tool.mjs";
import { routePlan, routeSource } from "./trace-route.mjs";
import { traceModel } from "../labs/trace-model.mjs";
import { indexLesson } from "./index-lesson.mjs";

// Only bypass model extraction for a complete, unambiguous data set. Keep
// the original symbols: page 01 and page 1 need not refer to the same page.
function cacheLesson(q) {
  const policy = q.match(/LRU|FIFO/i)?.[0].toLowerCase();
  if (
    !policy ||
    /LFU|MRU|已缓存|预加载|预先|非空|已有|初始页|开始时有|最优置换|写回|脏页|初始.{0,4}(?:有|为|是)|组相联|直接映射|多级|TTL/i.test(
      q,
    )
  )
    return null;
  const capacity = [
    ...q.matchAll(
      /(?:容量|页框数|缓存大小|物理块数|capacity)\s*(?:仅有|只有|为|是|=|:)?\s*(\d+)(?![.\d])|(?<![\d.])(\d+)\s*(?:个)?(?:页框|缓存槽|物理块)/gi,
    ),
  ];
  if (capacity.length !== 1) return null;
  const size = +(capacity[0][1] || capacity[0][2]);
  if (size < 1 || size > 12) return null;
  const lists = [
    ...q.matchAll(
      /(?:访问|引用|请求|页面走向|输入|依次读入|按(?:照)?|requests?)(?:页面|页号|串|流)?(?:序列|次序|顺序|顺次)?\s*(?:依次)?\s*(?:为|是|=|:)?\s*\[?\s*([A-Za-z0-9_]+(?:[\s、,→]+[A-Za-z0-9_]+)+)\s*\]?/gi,
    ),
  ];
  if (lists.length !== 1) return null;
  const tail = q.slice(lists[0].index + lists[0][0].length);
  if (
    /^(?:[、,→]\s*)?[A-Za-z0-9_]|^[、→]|^,?[./]/.test(tail) ||
    lists[0][0].includes("[") !== lists[0][0].includes("]")
  )
    return null;
  const items = lists[0][1].split(/[\s、,→]+/);
  if (items.length > 24 || items.some((t) => t.length > 9 || /^(fifo|lru)$/i.test(t))) return null;
  const rest = q.replace(lists[0][0], "").replace(capacity[0][0], "");
  if (/\d|\[|\]|[+\-]|[A-Za-z]、[A-Za-z]/.test(rest)) return null;
  const model = traceModel({ kind: "cache", items, capacity: size, policy });
  const lab = traceLesson("缓存置换 · LRU 与 FIFO", model);
  const replay = (view) => items.map((_, i) => model.frame({ cursor: i + 1, view }));
  const lru = replay(0),
    fifo = replay(1);
  const diverge = lru.findIndex((item, i) => item.read.hit !== fifo[i].read.hit);
  const evict = lru.findIndex((item, i) => item.evicted !== fifo[i].evicted);
  const summary = (f) => "命中 " + f.read.hits + " 次，未命中 " + f.read.misses + " 次";
  lab.opening =
    "容量 " +
    size +
    "，从空缓存开始依次访问 " +
    items.join("、") +
    "。" +
    items.length +
    " 次访问中，LRU " +
    summary(lru.at(-1)) +
    "，FIFO " +
    summary(fifo.at(-1)) +
    "。";
  if (evict >= 0)
    lab.opening +=
      "第 " +
      (evict + 1) +
      " 次访问时，LRU 换出 " +
      lru[evict].evicted +
      "，FIFO 换出 " +
      fifo[evict].evicted +
      "，淘汰对象首次不同。";
  if (diverge >= 0)
    lab.opening +=
      "第 " +
      (diverge + 1) +
      " 次访问 " +
      items[diverge] +
      "，第一次只有 " +
      (lru[diverge].read.hit ? "LRU" : "FIFO") +
      " 命中。";
  lab.steps = lab.input.landmarks.map((stop, k) => {
    const i = stop - 1;
    const detail = (f) =>
      (f.read.hit ? "命中" : "未命中" + (f.evicted !== undefined ? "，换出 " + f.evicted : "")) +
      "，从左到右为 " +
      f.after.join("、");
    return [
      "stop" + k,
      "第 " + (i + 1) + " 次 · 访问 " + items[i],
      "LRU " +
        detail(lru[i]) +
        "。FIFO " +
        detail(fifo[i]) +
        "。" +
        (i === 0
          ? "LRU 把最近访问的页放在右端，FIFO 只看首次进入当前队列的先后。"
          : i === evict
            ? "这一轮两种策略选中的淘汰页第一次不同。"
            : i === diverge
              ? "两种策略第一次出现一边命中、另一边未命中。"
              : ""),
    ];
  });
  return lab;
}

function graphLesson(q) {
  if (
    !/Dijkstra|迪[杰克]斯特拉|最短路|shortest path/i.test(q) ||
    /负权|负边|改(?:成|为)|改权|双向边|环路|必经|途经|经过指定|至多|个中转|第二短|次短|bellman|floyd/i.test(q)
  )
    return null;
  // “X 到 Y 3” is directional. A dash or a tuple alone does not specify direction.
  const text = /无向|双向|有向|undirected/i.test(q)
    ? q
    : q.replace(/([A-Za-z]\w*)\s*(?:到|至)\s*([A-Za-z]\w*)\s+(?=\d)/g, "$1→$2 ");
  const source = routeSource(text);
  if (!source) return null;
  const weights = text.match(/(?<![A-Za-z_\d])\d+(?:\.\d+)?/g) ?? [];
  if (weights.length !== source.edges.length || /\d\s*[/×%]/.test(text)) return null;
  const { lab } = routePlan("Dijkstra · 最短路径", source);
  lab.opening = (source.directed ? "按有向边计算。" : "按无向边计算。") + lab.opening;
  return lab;
}
// Use the same validated, multi-target trace as the interactive tool. Never
// reinterpret a boundary search, a prediction, or a custom midpoint rule.
function searchComparison(q) {
  if (
    !/二分(?:查找|搜索)|折半查找/.test(q) ||
    /首个|最后|第一个|最[左右]|有几个|上取整|大于|小于|边界条件|lower|upper|[<>≥≤]|预测|先猜|证明|数组旋转/.test(
      q,
    )
  )
    return null;
  const array = q.match(/\[\s*[+-]?\d+(?:\s*[,、]\s*[+-]?\d+)+\s*\]/);
  if (!array) return null;
  const rest = q.replace(array[0], "");
  const keys = rest.match(
    /(?:查找|搜索|目标值?|分别找|分别查)\s*(?:分别|依次)?\s*(?:为|是|:|=)?\s*([+-]?\d+(?:\s*[,、和与及]\s*[+-]?\d+){1,4})/,
  );
  if (!keys || /\d/.test(rest.replace(keys[0], ""))) return null;
  const items = array[0].match(/[+-]?\d+/g).map(Number),
    targets = keys[1].match(/[+-]?\d+/g).map(Number);
  const source = resolveSteps({ kind: "binary", items, target: targets[0], targets, op: "equal" }, q);
  return searchLesson("二分查找 · 目标对照", source);
}

export function algorithmLesson(q, previous) {
  if (!q || /画伪代码|代码实现|写代码|时间复杂度证明|只写|只输出|不用画|不要动图|翻译|转成|翻成|只回答/.test(q))
    return null;
  try {
    const reuse =
      /刚才|沿用|上(?:次|面|一[个张棵轮])|同一(?:棵|个|组)|这棵|原来|保持不变|继续用|(?:same|previous)\s+(?:tree|graph|input)/i.test(
        q,
      );
    if (reuse && /B\s*(?:\+|plus)\s*(?:树|tree)/i.test(q)) return indexLesson(q, previous?.input?.source, true);
    if (reuse && previous && !/\[\s*[+-]?\d/.test(q)) return null;
    const simple =
      heapLesson(q) ??
      mergeLesson(q) ??
      indexLesson(q) ??
      cacheLesson(q) ??
      graphLesson(q) ??
      searchComparison(q);
    if (simple) return simple;
    if (/最长公共子序列|\bLCS\b/i.test(q) && !/子串|编辑距离|忽略大小写|三条|三个|连续|\d/.test(q)) {
      const strings = q.replace(/\bLCS\b|\bDP\b/gi, "").match(/[a-z]+/gi);
      if (strings?.length === 2 && strings.every((s) => s.length <= 10)) {
        const [a, b] = strings,
          model = traceModel({ kind: "lcs", a, b });
        const lab = traceLesson("最长公共子序列 · 动态规划", model);
        lab.opening = lab.steps.at(-1)[2].replace(/。$/, "") + "。从右下方回溯，每个对角匹配都贡献一个字符。";
        return lab;
      }
    }
  } catch (error) {
    if (!(error instanceof RangeError)) throw error;
  }
  return null;
}
