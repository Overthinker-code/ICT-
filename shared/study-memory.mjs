// Resolve only narrow, explicit choices. Free-form goals and complementary
// preferences can coexist. Never infer a preference from an exercise result.
export function preferenceScope(value) {
  return String(value ?? "")
    .trim()
    .replace(/^(?:以后|今后)?请?\s*/, "")
    .match(
      /^(?:当|讲解?|解释|遇到|做|学习|只在|每次讲|在|讲授|解答)?(数学|物理|几何|微积分|光学|代数|力学|电磁学|生物|化学)(?:课|实验|问题|题目|题)?(?:时|中|上|方面|先|请|要|用|[，,：:])/,
    )?.[1];
}

function answerOrder(text) {
  const value = text.replace(/\s+/g, "");
  if (/如果|假如|除非|有时|这次|不要先让我|不想先|不是先|别让我/.test(value)) return;
  const defer =
    /(?:不要|先别|别|不必|不想|不用|不需要)(?:先)?(?:直接|马上|立即)?(?:给(?:出|我)?|告诉我|公布|展示|揭晓|说出)(?:正确|最终|完整)?答案/;
  const first =
    /(?:先让我|等我)(?:自己|独立|先)?(?:试|思考|回答|做|作答|预测)|(?:先|只)(?:给我|给|提供)?(?:一[点个步]|个|关键)?提示/;
  const direct = /(?:直接|先)(?:给(?:出|我)?|告诉我|公布|展示|揭晓|说出)(?:正确|最终|完整)?答案|答案优先/;
  const wait = defer.test(value) || first.test(value);
  const show = direct.test(value.replace(defer, ""));
  if (wait === show) return;
  return wait ? "先试" : "先看答案";
}

function choice(m) {
  const family = m.key.split(":");
  if (!["style", "guidance", "note"].includes(family[0]) || family[1] === "study") return;
  const text = m.value.trim();
  const timing = answerOrder(text);
  if (timing) return { name: "作答顺序", value: timing };
  if (family[0] === "style") return { name: "讲解风格", value: text };
  const name =
    family[0] === "guidance" &&
    {
      hint: "提示方式",
      units: "单位书写",
      notation: "符号约定",
      examples: "举例方式",
      style: "讲解风格",
    }[family[1]];
  if (name) return { name, value: text };
}

// Input has already been scoped and filtered for this question. A dedicated
// project preference takes precedence. Within a known subject, prefer
// matching subject-specific guidance, then pinned and recent guidance.
// Identical choices are compatible and can carry complementary instructions.
export function preferenceConflicts(items, { separateProjects = false, matchSubject = false } = {}) {
  const priority = (m) => {
    const scope = matchSubject && preferenceScope(m.value);
    return !scope ? 0 : ["数学", "物理", "生物", "化学"].includes(scope) ? 1 : 2;
  };
  const order = [...items].sort(
    (a, b) =>
      Number(!!b.project) - Number(!!a.project) ||
      priority(b) - priority(a) ||
      Number(!!b.pinned) - Number(!!a.pinned) ||
      (b.updated || 0) - (a.updated || 0) ||
      a.key.localeCompare(b.key),
  );
  const winners = new Map(),
    conflicts = [];
  for (const m of order) {
    const selected = choice(m);
    if (!selected) continue;
    const subject = !matchSubject && preferenceScope(m.value);
    const key = JSON.stringify([selected.name, subject || "", separateProjects ? m.project : null]);
    const winner = winners.get(key);
    if (!winner) {
      winners.set(key, { item: m, value: selected.value });
      continue;
    }
    if (winner.value === selected.value) continue;
    const preferred = winner.item;
    const reason =
      preferred.project && !m.project
        ? "当前课题优先"
        : priority(preferred) > priority(m)
          ? "当前学科的具体要求优先"
          : preferred.pinned && !m.pinned
            ? "置顶偏好优先"
            : preferred.updated !== m.updated
              ? "最近更新的偏好优先"
              : "同时更新，按固定顺序选择";
    conflicts.push({ preferred, other: m, name: selected.name, reason });
  }
  return conflicts;
}
