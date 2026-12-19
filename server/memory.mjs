import { preferenceConflicts, preferenceScope } from "../shared/study-memory.mjs";

const singleRequest = /这次|这一次|本次|这道题|这题|本题|这个问题|今天先|暂时|临时|仅限|不要记|不必记|不用记|别保存|不要保存/;
const styleWords = /图示|图解|图像|画图|分步|逐步|公式|简洁|简短/;

// Persist explicit explanation preferences. Requests about a single exercise stay in chat history.
export function preferredStyle(question) {
  const intent = question.match(/(?:以后|今后|我喜欢|我更喜欢|我偏好|我希望|请记住)([^。！？\n]{0,80})/);
  if (!intent) return null;
  const lead = question
    .slice(0, intent.index)
    .split(/[。！？；，,\n]/)
    .at(-1);
  const preference = intent[1].split(/[。！？；，,\n]/)[0];
  if (singleRequest.test(lead + preference) || preferenceScope(intent[1])) return null;

  const clause = intent[1].split(/改成|改用|而是|换成|希望用|更喜欢|改为/).at(-1);
  const choice = clause.match(styleWords);
  if (!choice || /不(?:要|喜欢|想|用)|别用/.test(clause.slice(0, choice.index))) return null;
  if (/图/.test(choice[0])) return "图示";
  if (/步/.test(choice[0])) return "分步";
  return choice[0] === "简短" ? "简洁" : choice[0];
}
// Keep the learner's own words, and replace the prior preference on the same subject.
export function explicitGuidance(question) {
  const match = question.match(
    /(?:^|[。！？])\s*(?:请记住|帮我记住|以后请|今后请)[，,:：\s]*([^。！？\n]{2,100})/,
  );
  if (!match || singleRequest.test(match[1]) || /假如/.test(match[1])) return null;
  const scope = preferenceScope(match[1]);
  const subjects = [
    ["hint", /提示|公布答案|给.{0,2}答案|告诉我答案|先让我(?:自己|独立)?(?:作答|回答|思考|试)/],
    ["units", /单位|量纲/],
    ["notation", /符号|公式|记号/],
    ["examples", /举例|例子|例题/],
    ...(scope ? [["style", styleWords]] : []),
  ];
  const subject = subjects.find(([, pattern]) => pattern.test(match[1]));
  return subject ? { key: "guidance:" + subject[0] + (scope ? ":" + scope : ""), value: match[1].trim() } : null;
}
export function studyTopic(question, reported) {
  if (
    typeof reported === "string" &&
    reported.trim().length >= 2 &&
    reported.trim().length <= 36 &&
    question.includes(reported.trim())
  )
    return reported.trim();
  const explicit = question.match(
    /(?:我最近在学|我正在学|我想复习|我在复习)(?:习)?[「“]?([^。！？\n，,、”」]{2,30})/,
  );
  return explicit?.[1]?.trim() || null;
}
const segmenter = new Intl.Segmenter("zh-CN", { granularity: "word" });
function keywords(input) {
  // Segmenter splits some compact technical names (e.g. 双 / 缝).
  // Join adjacent single Han characters only inside a lexical run.
  const terms = new Set();
  let previous = "";
  for (const {segment: word, isWordLike} of segmenter.segment(input.normalize("NFKC").toLowerCase())) {
    const single = isWordLike && /^\p{Script=Han}$/u.test(word) && !/[之的地得与和在于中也了从而里是有无把被它他我你吗呢呀吧用该将]/.test(word);
    if (single && previous) terms.add(previous + word);
    if (isWordLike && word.length > 1 && /\p{L}/u.test(word)) terms.add(word);
    previous = single ? word : "";
  }
  return terms;
}
// Older MCP records sometimes used an English subject code as the full
// lesson. Recover their title on read without rewriting anyone's history.
export function activityTopic(topic, source) {
  const raw = String(topic || "").trim();
  const fallback = {
    物理: "物理实验",
    数学: "数学图解",
    physics: "物理实验",
    math: "数学图解",
    chemistry: "化学实验",
    biology: "生物图解",
    visual: "互动图解",
    general: "综合学习",
  };
  if (!Object.hasOwn(fallback, raw.toLowerCase())) return raw;
  const detail = String(source || "")
    .match(/^实际调用\s*[·:：]\s*(.+)$/)?.[1]
    ?.trim();
  return detail && !Object.hasOwn(fallback, detail.toLowerCase())
    ? detail.slice(0, 80)
    : fallback[raw.toLowerCase()];
}

export function memoryKind(key) {
  if (key.startsWith("goal:")) return "goal";
  if (key.startsWith("recent:")) return "topic";
  if (key.startsWith("review:")) return "review";
  if (key.startsWith("config:")) return "display";
  return "preference";
}

const normalized = (value) =>
  String(value ?? "")
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\s\p{P}]+/gu, "");
const filler = new Set([
  "中的", "里的", "之间", "里面", "其中", "以及", "这个", "这些", "那个", "怎么", "什么", "能否",
  "哪些", "一个", "可以", "有关", "比较", "不同", "相同", "给出", "需要", "计算", "求解", "观察",
  "原理", "定义", "结构", "含义", "意义", "关于", "示例", "例子", "情况", "运动", "模型", "变化",
  "the", "of", "and", "is", "are", "in", "how", "why", "does", "what", "from", "with", "example",
  "学习",
  "演示",
  "同学",
  "问题",
  "实验",
  "讲解",
  "方法",
  "关系",
  "介绍",
  "图解",
  "使用",
  "解释",
  "为什么",
  "分析",
  "验证",
  "过程",
  "怎样",
  "动态",
  "互动",
  "条件",
  "如何",
  "物理",
  "数学",
]);

// Apply explicit subject limits even for pinned notes. Leave ambiguous
// follow-ups to the model, where the previous turns are available.
const subjects = [
  [
    /数学|几何|代数|微积分|求导|导数|定积分|圆锥曲线|椭圆|双曲线|二次函数|数列|多项式|三角函数|不等式|二项式|矩阵|棱锥|棱柱|勾股|概率论|函数图/,
    /数学|几何|代数|微积分/,
  ],
  [
    /物理|力学|光学|电磁|电路|机械能|摩擦力|水压|液面|压强|磁场|电场|电阻|双缝|光电效应|弹簧|碰撞|牛顿|动量|折射|干涉|凸透镜|滑块|热力学|平抛|斜抛|抛体|自由落体|受力分析/,
    /物理|力学|光学|电磁学/,
  ],
  [/生物|细胞|遗传|有丝分裂|叶绿体|光合作用/, /生物/],
  [/化学|溶液|化合价|氧化还原|化学键/, /化学/],
];
const subfields = {
  光学: /光学|光电效应|双缝|折射|反射|干涉|透镜|光程差/,
  力学: /力学|机械能|摩擦力|弹簧|碰撞|牛顿|动量|滑块|平抛|斜抛|抛体|自由落体|受力分析/,
  电磁学: /电磁|电路|电场|磁场|电阻/,
  几何: /几何|圆锥曲线|椭圆|双曲线|棱锥|棱柱|勾股/,
  代数: /代数|不等式|二项式|矩阵|多项式|方程|数列/,
  微积分: /微积分|定积分|导数|求导|极限/,
};
function applies(value, topics, query) {
  if (!topics.length) return true;
  const subject = preferenceScope(value);
  return !subject || (topics.some(([, label]) => label.test(subject)) &&
    (!subfields[subject] || subfields[subject].test(query)));
}

// Ordinary questions should not pull in the last unrelated exercise just
// because it belongs to the same project. Preview and inference share this.
export function memorySelection(memories, query, enabled, project) {
  if (!enabled) return { items: [], conflicts: [] };
  const words = keywords(query),
    term = normalized(query);
  const recall = /上次|我最近|接着学|继续复习|复习建议|学到哪里|回顾|接着讲|^继续[吧呀啊。！! ]*$/.test(query);
  const scored = [],
    now = Date.now(),
    topics = subjects.filter(([re]) => re.test(query));
  for (const m of memories) {
    if (m.paused || (m.expires_at && m.expires_at <= now) || (m.project && m.project !== project)) continue;
    const kind = memoryKind(m.key);
    if (kind === "display" || (kind === "preference" && !applies(m.value, topics, query))) continue;
    const label = normalized(m.topic);
    const overlap = m.topic
      ? [...keywords(m.topic)].filter((w) => !filler.has(w) && (words.has(w) || (/\p{Script=Han}/u.test(w) && term.includes(w)))).sort((a,b) => b.length-a.length)
      : [];
    const exact = label && label.length > 1 && !filler.has(label) && /\p{L}/u.test(label) &&
      (/^[a-z0-9]+$/.test(label) ? words.has(label) : term.includes(label));
    const matches = !!exact || overlap.length > 0;
    const local = !!m.project;
    const activity = kind === "review" || kind === "topic";
    if (activity && !recall && !matches) continue;
    if (m.key.startsWith("guidance:study:") && m.topic && !matches && !recall) continue;
    let weight = activity
      ? kind === "review"
        ? 6
        : 3
      : kind === "goal"
        ? 12
        : /^(style|guidance)(:|$)/.test(m.key)
          ? 18
          : 10;
    weight += (local ? 3 : 0) + (exact ? 8 : Math.min(3, overlap.length) * 2) + (m.pinned ? 18 : 0);
    const why = matches
      ? "问题涉及「" + (exact ? m.topic : overlap[0]) + "」"
      : activity
        ? "你在询问最近的学习情况"
        : kind === "goal"
          ? "用于安排学习目标"
          : local
            ? "当前课题的讲解偏好"
            : "个人讲解偏好";
    scored.push({ m, kind, weight, why });
  }
  scored.sort((a, b) => b.weight - a.weight || b.m.updated - a.m.updated);
  const seen = new Set(),
    results = [];
  const preferences = scored.filter((x) => x.kind === "preference").map((x) => x.m);
  const pairs = preferenceConflicts(preferences, { matchSubject: topics.length === 1 });
  const local = new Set(preferences.filter((m) => m.project).map((m) => normalized(m.value)));
  const skipped = new Set(pairs.map(({ other }) => other.key));
  for (const { m, kind, why } of scored) {
    if (skipped.has(m.key)) continue;
    if (kind === "preference" && !m.project && local.has(normalized(m.value))) continue;
    const id =
      kind === "topic"
        ? kind + normalized(m.topic || m.value)
        : kind + normalized(m.value) + (kind === "review" ? normalized(m.topic) : "");
    if (seen.has(id)) continue;
    seen.add(id);
    results.push({
      key: m.key,
      revision: m.revision,
      updated: m.updated,
      kind,
      why,
      value: kind === "review" && m.topic ? m.topic + " · " + m.value : m.value,
    });
    if (results.length === 8) break;
  }
  // The model never sees excluded records. Only the local preview receives
  // revision-bound identifiers, not content from a second record or scope.
  const chosen = new Set(results.map((m) => m.key));
  const conflicts = pairs.filter(({ preferred }) => chosen.has(preferred.key)).slice(0, 8)
    .map(({ preferred, other, name, reason }) => ({
      preferred: preferred.key, preferredRevision: preferred.revision,
      other: other.key, otherRevision: other.revision, name, reason,
    }));
  return { items: results, conflicts };
}
export function selectMemories(memories, query, enabled, project) {
  return memorySelection(memories, query, enabled, project).items;
}
export function contextFor(memories, query, enabled, project) {
  return selectMemories(memories, query, enabled, project).map(({ why, ...record }) => record);
}
