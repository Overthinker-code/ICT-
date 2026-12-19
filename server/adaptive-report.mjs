import { studyCalendar } from "./study-calendar.mjs";

export function independent(record) {
  return record.status === "correct" && !record.hinted && !record.revised && !record.unverified;
}

function summarize(rows) {
  const checked = rows.filter((e) => e.status !== "pending");
  const own = checked.filter(independent);
  return {
    checked: checked.length,
    days: new Set(checked.map((e) => e.date)).size,
    correct: checked.filter((e) => e.status === "correct").length,
    assisted: checked.filter((e) => e.status === "correct" && (e.hinted || e.revised)).length,
    selfChecked: checked.filter((e) => e.selfChecked).length,
    independent: own.length,
    pending: rows.length - checked.length,
    verified: own.filter((e) => e.verified).length,
    corrected: new Set(own.filter((e) => e.corrected).map((e) => e.series)).size,
  };
}

export function growth(rows, now, calendar = studyCalendar(now)) {
  // Only a later independent answer on the same root exercise or lab
  // counts as a correction. Repeated attempts count once per reporting window.
  const errors = new Set();
  const days = Array.from({ length: 14 }, (_, i) => ({ at: calendar.start(i - 13), entries: [] }));
  for (const e of rows) {
    if (e.at > now) continue;
    if (e.status === "wrong") errors.add(e.series);
    const corrected = independent(e) && errors.delete(e.series);
    if (e.at < days[0].at) continue;
    const bucket = days.findLast((d) => e.at >= d.at);
    bucket.entries.push({ ...e, corrected, date: bucket.at });
  }
  const daily = days.map(({ at, entries }) => ({ at, ...summarize(entries) }));
  return {
    today: summarize(days.at(-1).entries),
    daily,
    current: summarize(days.slice(7).flatMap((d) => d.entries)),
    previous: summarize(days.slice(0, 7).flatMap((d) => d.entries)),
  };
}

// Future tasks contain no prompt or answer. A review due later today is
// shown with its exact time, even if it rolls into tomorrow's study session.
export function outlook(
  { backlog, upcoming, minutes, weekdays, used, items },
  now,
  calendar = studyCalendar(now),
) {
  const schedule = Array.from({ length: 14 }, (_, i) => ({
    at: calendar.start(i),
    rest: !weekdays.includes(calendar.weekday(i)),
    minutes: i ? 0 : used,
    tasks: i ? [] : items.map((t) => t.topic),
  }));
  const seen = schedule.map(() => new Set());
  let unscheduled = 0;
  for (const task of [...upcoming, ...backlog]) {
    const key = JSON.stringify([task.project, task.skill]);
    const slot = schedule.findIndex(
      (d, i) =>
        i > 0 &&
        !d.rest &&
        d.minutes + task.minutes <= minutes &&
        !seen[i].has(key) &&
        calendar.start(i + 1) > (task.availableAt || now),
    );
    if (slot < 0) {
      unscheduled++;
      continue;
    }
    schedule[slot].minutes += task.minutes;
    schedule[slot].tasks.push(task.topic);
    seen[slot].add(key);
  }
  const next = upcoming.slice(0, 5).map(({ topic, availableAt, due, id }) => ({
    id,
    topic,
    at: availableAt,
    deferred: availableAt > (due || 0),
  }));
  return { schedule, unscheduled, next, tomorrow: calendar.start(1) };
}

export function recommendation(record) {
  if (record.status === "pending") return "先核对结论和理由，待确认的记录不参与对错统计。";
  if (record.status === "wrong") {
    if (record.suggestion) return record.suggestion;
    if (/量纲|单位/.test(record.reason)) return "先把已知量换成同一单位，保留单位代入，再检查结果量纲。";
    if (/符号|正负|方向/.test(record.reason)) return "先标出正方向，再逐个核对式子中的正负号。";
    if (record.experiment) return "回放上次条件，只改变一个量，先预测读数再核对依据。";
    return "对照原题找出第一处差异，再换一组条件检验。";
  }
  if (record.unverified) return "这次未计入独立答对。下次可独立提交一道可核对的变式。";
  if (record.hinted || record.revised) return "先合上提示，独立把关键一步再做一次。";
  if (record.verified) return "已在不同情境下独立答对，可以尝试关联知识点。";
  return "下一次换个情境再验证，避免只记住原题。";
}
