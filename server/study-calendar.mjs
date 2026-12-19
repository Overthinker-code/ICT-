// Compute day boundaries using the viewer's calendar. Midnight is not always
// 24 hours from the previous midnight. Bucket events by their calendar day,
// never by a hard-coded UTC offset.
export const day = 86400000;

export function studyCalendar(now, zone) {
  let formatter;
  try {
    if (zone !== undefined && (typeof zone !== "string" || !zone || zone.length > 80)) throw new RangeError();
    formatter = new Intl.DateTimeFormat("en-CA", {
      timeZone: zone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    });
  } catch {
    throw Object.assign(new Error("无法识别学习日历的时区"), { status: 400 });
  }

  const local = (at) => {
    const p = Object.fromEntries(formatter.formatToParts(at).map(({ type, value }) => [type, Number(value)]));
    return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  };
  const date = (at) => Math.floor(local(at) / day) * day;
  const today = date(now);
  const boundaries = new Map();
  function start(offset) {
    if (boundaries.has(offset)) return boundaries.get(offset);
    const midnight = today + offset * day;
    let at = midnight;
    // Corrections use the offset at the target date, including DST changes.
    for (let i = 0; i < 3; i++) {
      const delta = midnight - local(at);
      if (!delta) break;
      at += delta;
    }
    // Some regions skip or repeat midnight. Pick the first instant belonging
    // to the requested date even when local 00:00 does not exist.
    if (date(at) < midnight || date(at - 1) >= midnight) {
      let low = midnight - 2 * day,
        high = midnight + 2 * day;
      while (high - low > 1) {
        const mid = Math.floor((low + high) / 2);
        if (date(mid) >= midnight) high = mid;
        else low = mid;
      }
      at = high;
    }
    boundaries.set(offset, at);
    return at;
  }
  return {
    start,
    weekday: (offset = 0) => new Date(today + offset * day).getUTCDay(),
    date: new Date(today).toISOString().slice(0, 10),
    daysUntil: (target) => (target ? (Date.parse(target) - today) / day : null),
  };
}
