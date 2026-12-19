import {
  isStepTrace,
  isTableStep,
  stepsModel,
  intervalText,
  binaryDetail,
  scheduleDetail,
  sliceText,
} from "../labs/trace-steps-model.mjs";
import { stepsLandmarks } from "./trace-steps-audit.mjs";
import { buildConceptArtifact } from "./concept-artifact.mjs";
import { tableDetail } from "../labs/trace-dp.mjs";

export const stepsGuide =
  "背包正逆序对照 trace:{kind:'knapsack',capacity,items:[[物品名,重量,价值],…],unit}。格子边框 trace:{kind:'border',shape:[行数,列数],thickness:层数}。" +
  "二分 trace:{kind:'binary',items:原数组,order:'asc'升序或'desc'降序,target:首个目标,targets:可选全部目标,op:'lower'首个≥(降序≤)或'upper'首个>(降序<)或'equal'命中即停,base:0或1,interval:'halfOpen'左闭右开或'closed'闭区间}，中点向下取整。单核时间片轮转 trace:{kind:'roundrobin',jobs:[[名称,运行时长,到达时刻可省默认0],…],quantum:时间片,unit}，最多10个任务128个运行片段。两者只给原始数据，不用预估走势。";
const must = (ok, detail) => {
  if (!ok) throw new RangeError(detail);
};
const numeric = "[-+]?(?:\\d+(?:\\.\\d+)?|\\.\\d+)";
const series = (n) => n + "(?:\\s*[,、]\\s*" + n + ")+";
const normalize = (q) =>
  String(q ?? "")
    .normalize("NFKC")
    .replace(/[−–]/g, "-")
    .replace(/\\(?:geq?|geqslant)\b|>=/g, "≥")
    .replace(/\\(?:leq?|leqslant)\b|<=/g, "≤")
    .replace(/[$\x60]/g, "");
const sameSequence = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
const split = (list) => list.split(/\s*[,、]\s*/u);
const searchCue = /二分(?:法|查找|搜索)?|折半查找|lower[_ ]?bound|upper[_ ]?bound|binary search/i;
const scheduleCue = /时间片|轮转调度|round.?robin|\bRR\b/i;
const jobCue = /进程|任务|单核|就绪|轮流|cpu|process|job/i;

// Only recover from a generic series when all original inputs are explicit.
// A claimed time grid or manually chosen midpoint is never accepted as data.
function binaryFacts(q) {
  const facts = {};
  const groups = [...q.matchAll(/\[([^\[\]]{0,1024})\]/gu)];
  const candidates = groups.filter((m) => {
    const prefix = q.slice(Math.max(0, m.index - 16), m.index);
    if (/区间|范围|边界|interval|起始|初始|目标|门槛|阈值|targets?/i.test(prefix) && !/(?:数组|序列|items|列表)[^,。]{0,8}$/i.test(prefix))
      return false;
    return !m[1].trim() || split(m[1]).every((x) => new RegExp("^" + numeric + "$").test(x.trim()));
  });
  if (candidates.length === 1)
    facts.items = candidates[0][1].trim() ? split(candidates[0][1]).map(Number) : [];
  const bound = q.match(
    /(?:(?:初始|起始)(?:区间)?|搜索区间|下标范围|左闭右开|闭区间|interval)(?:\s*为)?\s*(?:左闭右开|闭区间)?\s*[:=]?\s*\[\s*(\d+)\s*,\s*(-?\d+)\s*([\])])/iu,
  );
  const base = q.match(
    /(?:下标|索引|编号)\s*(?:从|起点为|以)?\s*([01])\s*(?:起|开始|算|计|到|至|为起点)|\b([01])[- ]based\b/i,
  );
  if (bound) {
    facts.base = Number(bound[1]);
    facts.end = Number(bound[2]);
    facts.interval = bound[3] === "]" ? "closed" : "halfOpen";
    if (base)
      must(Number(base[1] ?? base[2]) === facts.base, "当前演示搜索完整数组，请核对初始区间与下标起点。");
  } else {
    if (base) facts.base = Number(base[1] ?? base[2]);
    if (/左闭右开|半开区间|half.?open/i.test(q)) facts.interval = "halfOpen";
    else if (/闭区间|左右闭|closed interval/i.test(q)) facts.interval = "closed";
  }
  const asc = /(?<![非不])升序|非降序|从低到高|从小到大|非递减|(?<![非不])递增|ascending/i.test(q);
  const desc = /(?<![非不])降序|非升序|从高到低|从大到小|非递增|(?<![非不])递减|descending/i.test(q);
  if (asc !== desc) facts.order = desc ? "desc" : "asc";
  else if (facts.items?.length > 1 && facts.items[0] !== facts.items.at(-1))
    facts.order = facts.items[0] > facts.items.at(-1) ? "desc" : "asc";
  const relation = /(?:第一(?:个|处|项)|首个|最左|first\b)[^,。?;]{0,15}?(不小于|不少于|不低于|不大于|不超过|不高于|大于等于|小于等于|大于或等于|小于或等于|大于|超过|高于|小于|低于|少于|≥|≤|>|<)/iu.exec(q);
  if (relation) {
    const comparator = relation[1];
    const direction = /^(?:不大于|不超过|不高于|小于|低于|少于|≤|<)/.test(comparator) ? "desc" : "asc";
    must(facts.order === undefined || direction === facts.order,
      "查找方向与数组次序不符。升序边界查找用 ≥ 或 >，降序用 ≤ 或 <，不能颠倒原下标。");
    facts.order = direction;
    facts.op = /^不|等于|≥|≤/.test(comparator) ? "lower" : "upper";
  } else if (/lower[_ ]?bound/i.test(q)) facts.op = "lower";
  else if (/upper[_ ]?bound/i.test(q)) facts.op = "upper";
  else if (/(?:只要|要求|允许)(?:找到)?(?:相等|命中|匹配)(?:即|就)(?:停|退出|返回)|任意一个匹配/.test(q))
    facts.op = "equal";
  const key = "(?:门槛(?:值)?|阈值|目标(?:值)?|targets?|查找值|要找)";
  const values = new RegExp(key + "\\s*(?:分别|依次)?\\s*(?:为|是|=|:|改为|改成|取)?\\s*\\[?\\s*(" +
    numeric + "(?:\\s*(?:[,、和跟及与]|and)\\s*(?:" + key + ")?\\s*" + numeric + ")*)", "giu");
  const found = [...q.matchAll(values)].flatMap(m => m[1].match(new RegExp(numeric, "g")).map(Number));
  if (!found.length && relation) {
    const direct = new RegExp("^\\s*(" + numeric + ")").exec(q.slice(relation.index + relation[0].length));
    if (direct) found.push(Number(direct[1]));
  }
  const targets = [...new Set(found)];
  if (targets.length) facts.target = targets[0];
  if (targets.length > 1) facts.targets = targets;
  const absent = /(?:找不到|未找到|不存在|未命中)(?:时|就|则|要|\s)*返回\s*(-?\d+)(?![\d.])/.exec(q);
  if (absent) facts.absent = Number(absent[1]);
  return facts;
}
function resolveSearch(raw, q) {
  const facts = binaryFacts(q);
  if (
    raw.kind === "series" &&
    (facts.items === undefined || facts.target === undefined || facts.op === undefined)
  )
    throw Error("二分过程请用 trace.kind=binary 并输入原始有序数组、目标值和查找方式。");
  must(!/中点[^,。]{0,6}向上取整|右闭左开|左开右闭/.test(q), "当前二分支持左闭右开或闭区间，中点向下取整。");
  const { end, absent, ...given } = facts;
  const candidate = raw.kind === "series" ? { kind: "binary", ...given } : { ...given, ...raw };
  const s = stepsModel(candidate).source;
  if (given.order) must((s.order ?? "asc") === given.order, "请保留题设的原始排序方向。");
  if (given.targets) must(sameSequence(given.targets, s.targets ?? []), "请按原题顺序保留每一个查询目标。");
  if (absent !== undefined && s.op !== "equal")
    must(absent === s.base + s.items.length, "当前边界查找未找到时返回末后位置，不能替换成其他哨兵。");
  if (facts.items) must(sameSequence(facts.items, s.items), "请按原顺序保留有序数组，包括所有重复值。");
  for (const key of ["target", "op", "base", "interval"])
    if (given[key] !== undefined)
      must(s[key] === given[key], "二分参数 " + key + " 与题设不符，应为 " + given[key] + "。");
  if (end !== undefined)
    must(
      end === s.base + s.items.length - Number(s.interval === "closed"),
      "题设初始区间与完整数组不一致，不能替换为其他查找范围。",
    );
  return s;
}

const units = { 毫秒: "ms", 秒: "s", 微秒: "μs", 分钟: "min", 小时: "h", us: "μs", µs: "μs" };
function schedulingFacts(q) {
  const facts = {};
  const m = q.match(
    new RegExp(
      "(?:时间片(?:长度|大小|时长)?|(?:time )?quantum)\\s*(?:为|是|:|=|改为|改成|设为|取)?\\s*(" +
        numeric +
        ")\\s*(毫秒|微秒|分钟|小时|秒|ms|[μµu]s|min|s|h)?",
      "iu",
    ),
  );
  if (m) {
    facts.quantum = Number(m[1]);
    if (m[2]) facts.unit = units[m[2]] ?? m[2];
  }
  const names = series("[A-Za-z0-9_]{1,12}");
  const a =
    q.match(new RegExp("(" + names + ")\\s*(?:这?[一二三四五六七八九十\\d]+个?)?(?:任务|进程|作业)", "iu")) ??
    q.match(
      new RegExp("(?:任务|进程|作业|入队顺序|排队顺序)\\s*(?:依次)?(?:为|是|:)?\\s*(" + names + ")", "iu"),
    );
  const b =
    q.match(
      new RegExp(
        "(?:分别|依次)[^\\d,。]{0,18}(?:运行|用时|跑|服务时间|时长|执行|耗时|需|需要|长度|工作量)[^\\d,。]{0,5}(" +
          series(numeric) +
          ")",
        "iu",
      ),
    ) ??
    q.match(
      new RegExp(
        "(?:执行时间|运行时间|服务时间|所需时间|处理时间|运行时长|CPU 时间)\\s*(?:分别|依次)?(?:为|是|:)?\\s*(" +
          series(numeric) +
          ")",
        "iu",
      ),
    );
  if (a) facts.names = split(a[1]);
  if (b) facts.bursts = split(b[1]).map(Number);
  if (
    /同时(?:到达|入队|进入)|都在\s*\d+(?:\.\d+)?\s*(?:ms|毫秒|秒)?\s*(?:时刻|时)?到达|一起到达|arrive together/i.test(
      q,
    )
  ) {
    const t = q.match(/(?:在|时刻|t\s*=)\s*(\d+(?:\.\d+)?)\s*(?:ms|毫秒|秒)?\s*(?:时刻|时)?(?:同时)?到达/iu);
    facts.arrival = t ? Number(t[1]) : 0;
  }
  return facts;
}
function resolveSchedule(raw, q) {
  const facts = schedulingFacts(q);
  must(
    !/(?:切换|调度)(?:一次|需要|开销|耗时|成本|时间|需|用时){1,3}\s*(?:为|是)?\s*(?:[1-9]|0\.\d*[1-9])|多核|双核|多级反馈|带优先级/.test(
      q,
    ),
    "此演示只支持单核、无切换开销、无阻塞的时间片轮转。",
  );
  let candidate = raw;
  if (raw.kind === "series") {
    must(
      facts.names &&
        facts.bursts &&
        facts.names.length === facts.bursts.length &&
        facts.quantum !== undefined &&
        facts.arrival !== undefined,
      "轮转的时刻要按就绪队列重新计算，请给 trace.kind=roundrobin、各任务的运行时长与到达时刻及时间片。",
    );
    candidate = {
      kind: "roundrobin",
      jobs: facts.names.map((name, i) => [name, facts.bursts[i], facts.arrival]),
      quantum: facts.quantum,
    };
  }
  if (facts.unit && !candidate.unit) candidate = { ...candidate, unit: facts.unit };
  const s = stepsModel(candidate).source;
  if (facts.quantum !== undefined)
    must(s.quantum === facts.quantum, "请按原题的时间片长度 " + facts.quantum + " 重新运行。");
  if (facts.unit) must((units[s.unit] ?? s.unit) === facts.unit, "请统一时间单位并核对题设时间片。");
  if (facts.names)
    must(
      sameSequence(
        facts.names,
        s.jobs.map((row) => row[0]),
      ),
      "请保留题中任务名称及给定的入队顺序。",
    );
  if (facts.bursts)
    must(
      sameSequence(
        facts.bursts,
        s.jobs.map((row) => row[1]),
      ),
      "请按任务顺序保留最初所需的运行时长。",
    );
  if (facts.arrival !== undefined)
    must(
      s.jobs.every((row) => row[2] === facts.arrival),
      "请保留题给的同时到达时刻。",
    );
  return s;
}

function resolveTables(raw, q) {
  const recover = ["series","grid"].includes(raw?.kind);
  if (raw?.kind === "knapsack" || (recover && /背包/.test(q) && /0\s*[/\-]\s*1|每件|每种/.test(q))) {
    must(!/分数背包|必须装满|恰好装满|可分割|多维背包/.test(q), "本图比较整数容量、每件至多一次与允许重复选择，不能强制装满或切分。");
    const cap = /(?:容量|最多(?:可)?装|载重上限|承重上限)\s*(?:为|是|:|=)?\s*(\d+)(?![\d.])\s*(kg|千克|公斤|克|g)?/i.exec(q);
    const numbers = label => {
      const m = new RegExp(label + "\\s*(?:依次|分别)?\\s*(?:为|是|:|=)?\\s*(\\d+(?:\\s*[,、]\\s*\\d+)+)(?![\\d.])").exec(q);
      return m && split(m[1]).map(Number);
    };
    const weights = numbers("(?:重量|质量)"), values = numbers("(?:价值|收益|价格)");
    const names = /([A-Za-z]\w*(?:\s*[,、]\s*[A-Za-z]\w*)+)\s*的?\s*(?:重量|质量)/.exec(q);
    const labels = names && split(names[1]);
    const given = cap && weights && values && labels && weights.length === values.length && labels.length === values.length;
    if (recover && !given) return;
    const source = recover ? {kind:"knapsack",capacity:+cap[1],unit:cap[2]??"",
      items:labels.map((name,i)=>[name,weights[i],values[i]])} : raw;
    const s = stepsModel(source).source;
    if (cap) must(s.capacity === +cap[1],"请保留题给的背包容量。");
    for (const [i,list] of [labels,weights,values].entries())
      if (list) must(sameSequence(s.items.map(row=>row[i]),list),"请按物品原顺序输入名称、重量和价值。");
    return s;
  }
  if (raw?.kind === "border" || (recover && /外圈|最外|边框/.test(q) && /涂|着色|染|留白|几格|多少格/.test(q))) {
    must(!/格点|顶点|周长|交点/.test(q),"此表按小方格逐格计数，不能代替点或线的计量。");
    const wide = /(?:横(?:着|向)?|宽度?)\s*(?:有|为|是)?\s*(\d+)\s*格/.exec(q);
    const tall = /(?:竖(?:着|向)?|纵向|高(?:度)?)\s*(?:有|为|是)?\s*(\d+)\s*格/.exec(q);
    const grid = /(\d+)\s*行\s*(\d+)\s*列/.exec(q);
    const shape = wide && tall ? [+tall[1],+wide[1]] : grid ? [+grid[1],+grid[2]] : null;
    const mark = /(?:最?外(?:面|侧)?|边框)\s*(\d+|一|两|二|三)\s*(?:圈|层)/.exec(q);
    const thickness = mark && ({一:1,两:2,二:2,三:3}[mark[1]] ?? Number(mark[1]));
    if (recover && !shape) return;
    const s = stepsModel(recover ? {kind:"border",shape,thickness:thickness ?? 1} : raw).source;
    if (shape) must(sameSequence(s.shape,shape),"请按小方格的行数、列数输入，不可用格点数或交换行列。");
    if (mark) must(s.thickness===thickness,"请核对着色的圈数。");
    return s;
  }
}

export function resolveSteps(raw, question = "") {
  const q = normalize(question);
  const table = resolveTables(raw,q);
  if (table) return table;
  if (
    raw?.kind === "binary" ||
    (raw?.kind === "series" && searchCue.test(q) && /数组|下标|索引|interval|array|index/i.test(q))
  )
    return resolveSearch(raw, q);
  if (raw?.kind === "roundrobin" || (raw?.kind === "series" && scheduleCue.test(q) && jobCue.test(q)))
    return resolveSchedule(raw, q);
  return null;
}

export function updateSteps(prior, patch, question = "") {
  const s = prior.input.source;
  must(
    isStepTrace(s.kind) &&
      patch &&
      typeof patch === "object" &&
      !Array.isArray(patch) &&
      (!Object.hasOwn(patch, "kind") || patch.kind === s.kind) &&
      Object.keys(patch).some((k) => k !== "kind"),
    "请沿用原算法，只给需要改变的原始数据或回放位置。",
  );
  const out = { ...s, ...patch };
  if (s.kind === "binary") {
    if (Object.hasOwn(patch, "target") && !Object.hasOwn(patch, "targets")) delete out.targets;
    if (Object.hasOwn(patch, "targets") && !Object.hasOwn(patch, "target")) delete out.target;
  }
  if (!Object.hasOwn(patch, "at")) delete out.at;
  return resolveSteps(out, question);
}

function binaryEvidence(model, cursor) {
  const { source: s, final, total } = model;
  const observations = Array.from({ length: total }, (_, i) => {
    const { read, ...frame } = model.frame({ cursor: i + 1 });
    return { ...frame, ...(s.targets && { target: read.target }), interval: intervalText(s, frame) };
  });
  const answer = (model.runs ?? [{ source:s, start:1, total, final }]).map(run => {
    const rows = observations.slice(run.start - 1, run.start + run.total - 1);
    const trace = rows.filter(f => !f.done).map(f => f.mid);
    const lead = trace.length ? "依次检查下标 " + trace.join("、") + "。" : "数组为空，没有读取中点。";
    return (model.runs ? "目标 " + run.source.target + "，" : "") + lead +
      binaryDetail(run.source, rows.at(-1), run.final);
  }).join("\n");
  const desc = s.order === "desc";
  const method =
    s.op === "lower"
      ? "找首个 " + (desc ? "≤" : "≥") + " 目标的下标，等于目标时继续收紧右界。"
      : s.op === "upper"
        ? "找首个 " + (desc ? "<" : ">") + " 目标的下标，等于目标时排除中点和左侧，右移左界。"
        : "命中即停，未命中时位置为 null。";
  const law =
    (model.runs ? "切换目标时从完整区间重新开始，每个目标单独计数。" : "") +
    (desc ? "数组按降序排列。" : "数组按升序排列。") +
    method +
    (s.interval === "closed" ? "闭区间，lo > hi 时为空。" : "左闭右开，hi 不包含在区间内，lo = hi 时为空。") +
    "中点向下取整。边界查找允许返回数组末尾之后的位置，不能将该位置当下标读取。";
  return { source: s, initial: observations[cursor - 1], observations, final, answer, law };
}
function scheduleEvidence(model, cursor) {
  const { source: s, final, slices, total } = model;
  const all = Array.from({ length: total }, (_, i) => {
    const f = model.frame({ cursor: i + 1 });
    return { cursor: f.cursor, time: f.time, queue: f.queue, slice: f.slice };
  });
  const intervals = slices.length <= 16 ? slices.map(sliceText).join("，") + "。" : "";
  const waits = final.rows
    .map(
      (r) =>
        r.name +
        " 等待 " +
        r.wait +
        s.unit +
        "（完成 " +
        r.finish +
        " − 到达 " +
        r.arrival +
        " − 运行 " +
        r.burst +
        "）",
    )
    .join("，");
  const answer = intervals + waits + "。";
  // Preserve every interval even for a long run, without copying the whole
  // ready queue and every task's metrics into every evidence record.
  const observations =
    total <= 24 ? all : all.map(({ cursor, time, slice }) => ({ cursor, time, job: slice?.job ?? null }));
  const initial = { ...all[cursor - 1], rows: model.frame({ cursor }).rows };
  const law =
    "单核、无阻塞、无切换开销。每次出队重新分配完整时间片，未用完的时间片不转交。新到任务按到达时刻入队，同刻按原输入次序，恰在片尾到达的先于旧任务回队。等待为周转减运行，响应为首次开始减到达。";
  return { source: s, initial, observations, final, answer, law };
}

function tableEvidence(model,cursor) {
  const {source:s,final}=model;
  const initial=model.frame({cursor});
  if (s.kind==="border") {
    const [r,c]=s.shape,t=s.thickness;
    const innerRows=Math.max(0,r-2*t),innerCols=Math.max(0,c-2*t);
    const answer="共 "+r+" × "+c+" = "+final.total+" 格。内部 "+innerRows+" × "+innerCols+" = "+final.white+
      " 格，外圈 "+final.blue+" 格。横竖边带合计 "+(final.blue+final.overlap)+" 格，有 "+final.overlap+" 格重合，需要各减一次。";
    return {source:s,initial,final,answer,law:"按行逐格数，单独核对总格数减内部白格。边带重合的每格只能计一次。"};
  }
  const bad=final.first;
  const answer=(bad ? "第一次分歧在物品 "+bad.name+"、容量 "+bad.capacity+s.unit+"。正序读了本轮已更新的 dp["+
    bad.origin+"] = "+bad.current+"，又选了一次同一件物品。逆序仍读上一行的 "+bad.prior+"。" : "本例两种顺序的各行恰好相同。")+
    "最大价值 "+final.best+"，一种最优方案为"+(final.chosen.join("、")||"不选物品")+"。正序末格为 "+final.unbounded+"。";
  return {source:s,initial,final,answer,law:"容量表示上限。once 为每轮逆序更新后的完整行，forward 为正序更新后的完整行，第 0 行全零。按物品原顺序列出两表并解释首次分歧。逆序保证 dp[j-w] 仍是上一轮结果。"};
}

export function composeSteps(title, raw, question = "") {
  const model = stepsModel(raw);
  const { source, controls, quantities, total, final } = model;
  const binary = source.kind === "binary",
    defaults = { cursor: controls[0].value },
    landmarks = stepsLandmarks(model);
  const at = (cursor) => model.frame({ cursor });
  const explain = frame => {
    if (isTableStep(source.kind)) return tableDetail(source,frame,final);
    if (!binary) return scheduleDetail(source, frame);
    const run = model.runs?.[frame.query - 1];
    return run ? (frame.done ? "目标 " + run.source.target + "，" : "") + binaryDetail(run.source, frame, run.final)
      : binaryDetail(source, frame, final);
  };
  const steps = landmarks.map((cursor, i) => {
    const f = at(cursor);
    if (isTableStep(source.kind)) {
      const label = tableCellLabel(source,f,final);
      return ["stop"+i,label,explain(f)];
    }
    const label = binary
      ? f.done
        ? "结束"
        : "比较 " + (f.step ?? cursor)
      : f.slice
        ? (f.slice.job ?? "空闲") + " · " + f.time + source.unit
        : "初始队列";
    return ["stop" + i, (model.runs ? f.read.target + " · " : "") + label, explain(f)];
  });
  const opening = explain(at(defaults.cursor));
  const lab = {
    kind: "traceScene",
    title,
    input: { source, controls, landmarks },
    defaults,
    quantities,
    steps,
    opening,
  };
  const result = buildConceptArtifact(lab);
  const evidence = isTableStep(source.kind) ? tableEvidence(model, defaults.cursor)
    : binary ? binaryEvidence(model, defaults.cursor) : scheduleEvidence(model, defaults.cursor);
  result.lessonTargets = steps.map(([key, label, guidance], i) => ({
    id: "v" + (i + 1),
    label,
    action: { kind: "plot", key },
    detail: { guidance },
  }));
  result.displaySummary = source.kind==="knapsack" ? source.items.length+" 件物品 · 容量 "+source.capacity+source.unit :
    source.kind==="border" ? source.shape.join(" × ")+" 格 · "+source.thickness+" 层外圈" : binary
    ? source.items.length + " 个元素 · " + (model.runs ? model.runs.length + " 个目标 · 共" : "") + "比较 " + final.comparisons + " 次"
    : source.jobs.length + " 个任务 · " + (total - 1) + " 个时间段 · 总时长 " + final.time + source.unit;
  result.verified = {
    type: lab.kind,
    evidence,
    stage: { source, landmarks },
    verification: result.verification,
    controls,
    solvedByConstraint: !/详细推导|严谨证明|证明题|逐式|prove|derive in detail/i.test(question),
    values: Object.fromEntries(
      Object.entries(at(defaults.cursor).read).map(([k, value]) => [k, { ...quantities[k], value }]),
    ),
  };
  return result;
}

function tableCellLabel(source,frame,final) {
  if(source.kind==="border")return "第 "+frame.read.row+" 行 · "+frame.read.column+" 列";
  if(frame.cursor===final.first?.cursor)return "首次分歧";
  return source.items[frame.read.row-1][0]+" · 容量 "+frame.read.capacity;
}
