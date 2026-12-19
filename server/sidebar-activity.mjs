const day = 86_400_000;

function localClock(zone) {
  if (zone !== undefined && (typeof zone !== "string" || !zone || zone.length > 80))
    throw new RangeError("Invalid time zone");
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: zone, year:"numeric", month:"2-digit", day:"2-digit", hour:"2-digit", hourCycle:"h23",
  });
}

function localSlot(clock, time) {
  const parts = Object.fromEntries(clock.formatToParts(time).map(({type, value}) => [type, value]));
  return { date:parts.year + "-" + parts.month + "-" + parts.day, hour:Number(parts.hour) };
}

// Use the study/week definition of activity. Group by minute in SQLite before
// applying the viewer's time zone so half-hour offsets and DST remain correct.
export function sidebarActivity(rows, owner, zone, now = Date.now()) {
  const clock = localClock(zone);
  const today = localSlot(clock, now).date;
  const start = Date.parse(today + "T00:00:00Z") - 6 * day;
  const days = Array.from({ length:7 }, (_, index) => ({
    date:new Date(start + index * day).toISOString().slice(0, 10),
    questions:Array(24).fill(0), attempts:Array(24).fill(0),
  }));
  const byDate = new Map(days.map(item => [item.date, item]));
  // The first local midnight may precede its nominal UTC date.
  const events = rows(
    `WITH activity AS (
       SELECT r.created at, r.chat, 1 question FROM chat_runs r
       WHERE r.owner=? AND r.status='done' AND r.created BETWEEN ? AND ?
       UNION ALL
       SELECT a.at, e.chat, 0 FROM exercise_attempts a JOIN exercises e ON a.exercise=e.id AND e.user=a.owner
       WHERE a.owner=? AND a.at BETWEEN ? AND ? AND e.import_key IS NULL
     )
     SELECT CAST(a.at/60000 AS INTEGER) AS minute, sum(question) questions, count(*)-sum(question) attempts
     FROM activity a JOIN chats c ON c.id=a.chat LEFT JOIN projects p ON p.id=c.project
     WHERE c.user=? AND c.deleted=0 AND coalesce(p.deleted,0)=0
     GROUP BY minute`,
    owner, start-day, now, owner, start-day, now, owner,
  );
  let questions = 0, attempts = 0;
  for (const event of events) {
    const {date, hour} = localSlot(clock, event.minute * 60_000);
    const slot = byDate.get(date);
    if (!slot) continue;
    slot.questions[hour] += event.questions;
    slot.attempts[hour] += event.attempts;
    questions += event.questions;
    attempts += event.attempts;
  }
  return { timeZone:clock.resolvedOptions().timeZone, days, questions, attempts };
}

export function mountSidebarActivity(app, rows) {
  app.get("/api/study/activity", (req, res) => {
    try {
      res.json(sidebarActivity(rows, req.user.id, req.query.tz));
    } catch (error) {
      if (error instanceof RangeError) return res.status(400).json({ error:"无法识别当前时区，请检查设备时间设置。" });
      throw error;
    }
  });
}
