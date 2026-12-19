// Remove only explicit zero-cost assumptions. A second, positive mention
// (e.g. a follow-up about a blocking I/O request) still takes precedence.
export function unsupportedSchedule(q) {
  const active = q
    .replace(
      /(?:没有|无|忽略|不考虑|不计|不发生|不存在)(?:任何)?(?:I\/O)?(?:阻塞|上下文切换(?:耗时|开销)?)(?:(?:和|与|及|、)(?:上下文)?切换(?:开销|耗时))?/gi,
      "",
    )
    .replace(/(?:上下文)?切换(?:开销|耗时|成本|时间)(?:为|是|=)?\s*0(?:\.0+)?(?![\d.])/g, "")
    .replace(/(?:阻塞与切换耗时|阻塞时间)(?:都|均)?为\s*0(?![\d.])/g, "");
  return /多核|双核|优先级|多级反馈|阻塞|上下文切换(?:需要|耗时)|priority|multi.?core|(?:切换|调度)(?:一次|需要|开销|耗时|成本|时间|需|用时){1,3}\s*(?:为|是|=)?\s*(?:[1-9]|0\.\d*[1-9])/.test(
    active.toLowerCase(),
  );
}

// Source order is not wire order. An explicit column heading is needed to
// distinguish arrival / execution pairs from a list of unlabeled coordinates.
export function declaredSchedule(q) {
  const heading =
    /(到达(?:时刻|时间)?|运行(?:时长|时间)?|执行时间|服务时间|要跑多久|CPU时间|arrival|burst)\s*[,、/]\s*(到达(?:时刻|时间)?|运行(?:时长|时间)?|执行时间|服务时间|要跑多久|CPU时间|arrival|burst)/gi;
  const [columns, extra] = q.matchAll(heading);
  if (!columns || extra) return;
  const arrival = (s) => /^(?:到达|arrival)/i.test(s);
  if (arrival(columns[1]) === arrival(columns[2])) return;
  const offset = columns.index + columns[0].length;
  const rows = [
    ...q
      .slice(offset)
      .matchAll(
        /(?:^|[^A-Za-z0-9_])([A-Za-z][A-Za-z0-9_]{0,11})\s*\(\s*(\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)\s*\)/g,
      ),
  ];
  if (rows.length < 2 || rows.length > 64 || new Set(rows.map((r) => r[1])).size !== rows.length) return;
  const first = arrival(columns[1]);
  return rows.map(([, id, x, y]) => [id, Number(first ? y : x), Number(first ? x : y)]);
}
