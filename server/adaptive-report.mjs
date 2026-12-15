// All windows follow the calendar used by study/week. Adding local dates also
// works on days that have 23 or 25 hours.
function calendar(now, offset) {
  const day = new Date(now);
  day.setHours(0, 0, 0, 0);
  day.setDate(day.getDate() + offset);
  return day;
}

function summarize(rows) {
  const checked = rows.filter((e) => e.status !== "pending");
  const independent = checked.filter((e) => e.status === "correct" && !e.hinted && !e.revised);
  return {
    checked: checked.length,
    days: new Set(checked.map((e) => calendar(e.at, 0).getTime())).size,
    correct: checked.filter((e) => e.status === "correct").length,
    independent: independent.length,
    pending: rows.length - checked.length,
    verified: independent.filter((e) => e.verified).length,
    corrected: new Set(independent.filter((e) => e.corrected).map((e) => e.series)).size,
  };
}

export function growth(rows, now) {
  const today = calendar(now, 0).getTime();
  const week = calendar(now, -6).getTime();
  const start = calendar(now, -13).getTime();
  // Only a later independent answer on the same root exercise or lab
  // counts as a correction. Repeated attempts count once per reporting window.
  const errors = new Set();
  const recent = [];
  for (const e of rows) {
    if (e.at > now) continue;
    if (e.status === "wrong") errors.add(e.series);
    const corrected = e.status === "correct" && !e.hinted && !e.revised && errors.delete(e.series);
    if (e.at >= start) recent.push(corrected ? { ...e, corrected } : e);
  }
  const byDay = new Map(Array.from({ length: 14 }, (_, i) => [calendar(now, i - 13).getTime(), []]));
  for (const entry of recent) byDay.get(calendar(entry.at, 0).getTime()).push(entry);
  const current = recent.filter((e) => e.at >= week);
  return {
    today: summarize(byDay.get(today)),
    daily: [...byDay].map(([at, entries]) => ({ at, ...summarize(entries) })),
    current: summarize(current),
    previous: summarize(recent.filter((e) => e.at < week)),
  };
}

// Keep tentative future tasks lightweight. No earlier access to a delayed
// transfer, and no fabricated work on days without supporting evidence.
export function outlook({ backlog, upcoming, minutes, weekdays, used, items }, now) {
  const schedule = Array.from({ length: 14 }, (_, i) => {
    const date = calendar(now, i);
    return {
      at: date.getTime(),
      rest: !weekdays.includes(date.getDay()),
      minutes: i ? 0 : used,
      tasks: i ? [] : items.map((t) => t.topic),
    };
  });
  const seen = schedule.map(() => new Set());
  let unscheduled = 0;
  for (const task of [...upcoming, ...backlog]) {
    const key = JSON.stringify([task.project, task.skill]);
    // Ready tasks left over from today start tomorrow. A pending review due
    // later today is included at the first future study session.
    const available = calendar(task.availableAt || now, 0).getTime();
    const slot = schedule.findIndex(
      (d, i) =>
        i > 0 && d.at >= available && !d.rest && d.minutes + task.minutes <= minutes && !seen[i].has(key),
    );
    if (slot < 0) {
      unscheduled++;
      continue;
    }
    const day = schedule[slot];
    day.minutes += task.minutes;
    day.tasks.push(task.topic);
    seen[slot].add(key);
  }
  return { schedule, unscheduled };
}

export function recommendation(record) {
  if (record.status === "pending") return "先核对结论和理由，待确认的记录不参与对错统计。";
  if (record.status === "wrong") {
    if (/量纲|单位/.test(record.reason)) return "先把已知量换成同一单位，保留单位代入，再检查结果量纲。";
    if (/符号|正负|方向/.test(record.reason)) return "先标出正方向，再逐个核对式子中的正负号。";
    if (record.experiment) return "回放上次条件，只改变一个量，先预测读数再核对依据。";
    return "对照原题找出第一处差异，再换一组条件检验。";
  }
  if (record.hinted || record.revised) return "先合上提示，独立把关键一步再做一次。";
  if (record.verified) return "已在不同情境下独立答对，可以尝试关联知识点。";
  return "下一次换个情境再验证，避免只记住原题。";
}
