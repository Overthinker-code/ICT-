// Persist explicit explanation preferences. Requests about a single exercise stay in chat history.
export function preferredStyle(question) {
  const intent = question.match(
    /(?:以后|今后|我喜欢|我更喜欢|我偏好|我希望|请记住)([^。！？\n]{0,80})/,
  );
  if (!intent) return null;
  const lead = question
    .slice(0, intent.index)
    .split(/[。！？；，,\n]/)
    .at(-1);
  const preference = intent[1].split(/[。！？；，,\n]/)[0];
  if (
    /这次|本次|这道题|今天先|暂时/.test(lead + preference) &&
    !/^(以后|今后)/.test(intent[0])
  )
    return null;

  const clause = intent[1]
    .split(/改成|改用|而是|换成|希望用|更喜欢|改为/)
    .at(-1);
  const choice = clause.match(/图示|图解|图像|画图|分步|逐步|公式|简洁|简短/);
  if (!choice || /不(?:要|喜欢|想|用)|别用/.test(clause.slice(0, choice.index)))
    return null;
  if (/图/.test(choice[0])) return "图示";
  if (/步/.test(choice[0])) return "分步";
  return choice[0] === "简短" ? "简洁" : choice[0];
}
// Keep the learner's own words, and replace the prior preference on the same subject.
export function explicitGuidance(question) {
  const match = question.match(
    /(?:^|[。！？])\s*(?:请记住|帮我记住|以后请|今后请)[，,:：\s]*([^。！？\n]{2,100})/,
  );
  if (!match || /只限这次|仅这次|今天先|假如/.test(match[1])) return null;
  const subjects = [
    ["hint", /提示|公布答案|给.{0,2}答案/],
    ["units", /单位|量纲/],
    ["notation", /符号|公式|记号/],
    ["examples", /举例|例子|例题/],
  ];
  const subject = subjects.find(([, pattern]) => pattern.test(match[1]));
  return subject
    ? { key: "guidance:" + subject[0], value: match[1].trim() }
    : null;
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
  return new Set(
    [...segmenter.segment(input.toLowerCase())]
      .filter((t) => t.isWordLike && t.segment.length > 1)
      .map((t) => t.segment),
  );
}
export function contextFor(memories, query, enabled, project) {
  if (!enabled) return [];
  const words = keywords(query),
    scored = [];
  const recall = /上次|我最近|接着学|继续复习|复习建议/.test(query);
  for (const memory of memories) {
    if (memory.paused || (memory.expires_at && memory.expires_at <= Date.now()))
      continue;
    if (memory.project && memory.project !== project) continue;
    if (memory.key.startsWith("config:")) continue;
    let rank =
      memory.key === "note" || memory.key.startsWith("note:")
        ? 10
        : memory.key === "style" || memory.key.startsWith("guidance:")
          ? 18
          : memory.key.startsWith("goal:") &&
              (!memory.project || memory.project === project)
            ? 12
            : 0;
    if (memory.project && memory.project === project) rank += 3;
    if (
      recall &&
      (memory.key.startsWith("recent:") || memory.key.startsWith("review:"))
    )
      rank += project && memory.project !== project ? 0 : 2;
    const topic = memory.topic || "";
    if (topic && query.toLowerCase().includes(topic.toLowerCase())) rank += 7;
    for (const word of keywords(topic)) if (words.has(word)) rank += 2;
    if (rank) scored.push({ memory, rank });
  }
  return scored
    .sort((a, b) => b.rank - a.rank || b.memory.updated - a.memory.updated)
    .slice(0, 8)
    .map(({ memory: { key, value, source, updated, revision } }) => ({
      key,
      revision,
      value,
      source,
      updated,
    }));
}
