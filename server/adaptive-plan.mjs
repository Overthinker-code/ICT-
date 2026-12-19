// Personal study plans are projections over live evidence. The settings history
// stores no answers, labels or frozen diagnoses. Removing a source takes effect
// on the next read, even when the learner rolls back a previous plan edit.
import { createHash } from "node:crypto";
import { z } from "zod";
import { atomic, db, row, rows, run } from "./store.mjs";
import { growth, independent, outlook, recommendation } from "./adaptive-report.mjs";
import { day, studyCalendar } from "./study-calendar.mjs";
import { studyFocus } from "../shared/study-focus.mjs";
import { nextInterval, reviewReason, traceAttempt } from "./study-review.mjs";
import { studySources, permittedSource } from "./study-sources.mjs";
import { progress } from "./steps.mjs";

const hash = (text) => createHash("sha256").update(text).digest("hex");
const problem = (status, message) => Object.assign(new Error(message), { status });

// Prerequisites only reorder existing evidence. A missing skill never means
// that the learner is weak. Specific topics precede broader families.
const domains = {
  通用: [
    ["单位换算", /量纲|单位换算|单位转换/],
    ["控制变量", /控制变量|单一变量|对照实验/],
  ],
  物理: [
    ["矢量分解", /分运动|矢量|向量分解|正交分解|速度分解/],
    ["受力分析", /受力|力的平衡|弹簧平衡|摩擦力/, "矢量分解"],
    ["光电效应", /光电效应|截止频率|遏止电压|逸出功/, "光子能量"],
    ["电势与电势能", /电势能|电势差|等势面/, "功与能"],
    ["转动与滚动", /滚动|转动惯量|圆盘与圆环|滚下/, "功与能"],
    ["功与能", /能量守恒|动能|势能|功与能|机械能|能量转化/, "受力分析"],
    ["碰撞与动量", /碰撞|动量|冲量/, "矢量分解"],
    ["位移与路程", /位移|路程|速度时间图/],
    ["抛体运动", /斜抛|平抛|抛体/, "矢量分解", "位移与路程"],
    ["液体压强", /压强|液面差|液柱|连通器/, "单位换算"],
    ["电路分析", /串并联|电路|欧姆定律/],
    ["电磁感应", /电磁感应|楞次定律|磁通量/, "电路分析"],
    ["振幅与光强", /光强|振幅|振动叠加|振幅叠加/],
    ["光程差", /光程差|波程差|相位差/, "单位换算"],
    ["干涉与路径", /干涉|路径标记|双缝/, "振幅与光强", "光程差"],
    ["折射与成像", /透镜|折射|成像/],
    ["光子能量", /光子能量|光子频率|普朗克常量/],
    ["牛顿运动定律", /牛顿.*定律|加速度与力/, "受力分析"],
    ["匀变速直线运动", /匀加速|匀减速|匀变速|自由落体/, "位移与路程"],
  ],
  数学: [
    ["图像与斜率", /斜率|图像读数|读图/],
    ["导数与变化率", /导数|变化率|求导/, "图像与斜率"],
    ["积分与有向面积", /定积分|有向面积|积分上下限|黎曼和/, "图像与斜率"],
    ["二次函数", /二次函数|抛物线顶点|二次方程/],
    ["空间位置关系", /点线面|线面关系|异面直线|空间位置|二面角/],
    ["截面构造", /截面|截取平面|截得.*边形/, "空间位置关系"],
    ["概率与抽样", /概率|抽样|频率分布|大数定律/],
    ["三角函数", /三角函数|正弦函数|余弦函数|正切函数/],
    ["圆锥曲线", /椭圆|双曲线|圆锥曲线|离心率/],
    ["数列递推", /数列|通项公式|等差中项|等比中项/],
  ],
  化学: [
    ["物质的量", /物质的量|摩尔质量|摩尔浓度/],
    ["酸碱中和", /中和反应|酸碱中和|滴定曲线/, "物质的量"],
    ["化学平衡", /化学平衡|勒夏特列|平衡常数/, "物质的量"],
  ],
  计算机: [["算法执行", /排序|递归|循环不变量/]],
  生物: [
    ["细胞分裂", /染色体|有丝分裂|减数分裂/],
    ["光合与呼吸", /光合作用|细胞呼吸|呼吸作用/, "控制变量"],
  ],
};
const skills = Object.values(domains).flat();
const subjectOf = new Map(
  Object.entries(domains).flatMap(([subject, list]) => list.map(([name]) => [name, subject])),
);

function describe(skill, topic, prompt) {
  for (const value of [skill, topic, prompt]) {
    if (!value) continue;
    const match = skills.find(([name]) => name === value) || skills.find(([, test]) => test.test(value));
    if (match) return { name: match[0], prerequisites: match.slice(2) };
    // Retain an explicit rubric even if no prerequisite is known.
    if (value === skill && !["综合推理", "综合分析", "整理条件"].includes(skill))
      return { name: skill, prerequisites: [] };
  }
  return { name: topic || "综合练习", prerequisites: [] };
}

// Keep private, deleted, detached and out-of-scope evidence out of both the
// counts and the scheduling decisions, including attempts on a review variant.
function exerciseEvidence(owner, project, now) {
  const records = rows(
    `SELECT e.id,e.chat,c.project,e.topic,e.prompt,e.practice_kind kind,e.review_of,
      e.import_key,e.submitted,e.correct,e.mistake_note,e.deferred_until,e.verified_at,
      e.review_due,coalesce(a.at,e.graded_at,e.created,0) at,e.created,a.status,a.reason,
      a.hinted,a.grader_version,
      (SELECT v.id FROM exercises v WHERE v.user=e.user AND v.review_of=e.id AND v.correct IS NOT NULL
        AND v.practice_kind!='repeat' ORDER BY v.graded_at DESC,v.rowid DESC LIMIT 1) latest,
      CASE WHEN e.correct=0 THEN e.plan END plan,
      (SELECT json_group_array(json_object('revision',s.revision,'part',s.part,
        'status',s.status,'reason',s.reason,'parent_revision',s.parent_revision) ORDER BY s.revision)
        FROM step_entries s WHERE s.exercise=e.id) steps
     ${studySources}
     LEFT JOIN exercise_attempts a ON a.exercise=e.id AND a.owner=e.user
     WHERE e.user=? AND ${permittedSource} AND (? IS NULL OR c.project=?)
       AND (e.submitted IS NOT NULL OR e.review_of IS NOT NULL)
       AND coalesce(a.at,e.graded_at,e.created,0)<=?
     ORDER BY at,e.rowid`,
    owner,
    project,
    project,
    now,
  );
  const roots = new Map(records.filter((x) => !x.review_of && x.correct === 0).map((x) => [x.id, x]));
  const evidence = [],
    tasks = [];
  for (const x of records) {
    const root = roots.get(x.review_of);
    if (x.review_of && (!root || root.project !== x.project)) continue;
    if (x.submitted == null) {
      root.resume = { id: x.id, chat: x.chat };
      continue;
    }
    const pending = x.correct == null || x.status === "check";
    if (root && x.kind !== "repeat" && !pending) root.last = x;
    if (root && x.kind === "repeat") root.repeat = x.correct;
    const steps = JSON.parse(x.steps);
    const revised = steps.some((step) => step.status !== "correct");
    const parts = x.plan && steps.length ? progress(JSON.parse(x.plan), steps).parts : [];
    const focus = parts.find((p) => p.status === "wrong");
    x.coaching = studyFocus({ ...x, steps: parts }, (root || x).mistake_note);
    // A learner's tag can guide practice but must never relabel a grade.
    const skill = describe(
      x.coaching?.source === "note" ? null : x.coaching?.skill,
      root?.topic || x.topic,
      x.prompt,
    );
    x.skill = skill.name;
    x.focus = focus;
    // Manually collected questions are reminders, not graded failures.
    if (x.import_key || x.kind === "repeat") continue;
    const unverified = x.grader_version !== 1 || x.hinted == null;
    const verified =
      !unverified &&
      !x.hinted &&
      !revised &&
      x.correct === 1 &&
      x.kind === "transfer" &&
      (x.verified_at === x.at ||
        (x.review_due == null && root?.latest === x.id && root.verified_at === x.at));
    const due =
      x.correct && root ? ((root.latest === x.id ? root.review_due : x.review_due) ?? x.at + day) : null;
    x.due = due;
    x.independent = !unverified && !x.hinted && !revised && x.correct === 1;
    traceAttempt(root || x, x, parts, pending, verified);
    if (pending) {
      if (root) root.pending = x;
      else tasks.push(checkTask(x));
    }
    evidence.push({
      ...skill,
      project: x.project,
      chat: x.chat,
      exercise: x.id,
      series: "exercise:" + (root?.id || x.id),
      at: x.at,
      verified,
      due,
      unverified,
      selfChecked: x.grader_version === 2,
      suggestion: x.coaching?.suggestion,
      reason: focus?.reason || x.reason || (x.correct ? "已答对" : "需要订正"),
      status: pending ? "pending" : !x.correct ? "wrong" : "correct",
      hinted: !!x.hinted,
      revised,
    });
  }

  for (const root of roots.values()) {
    if (root.pending && (!root.last || root.last.at <= root.pending.at)) {
      tasks.push(checkTask(root.pending));
      continue;
    }
    const current = root.last || root;
    const due = root.last?.correct ? current.due : null;
    const availableAt = Math.max(root.deferred_until || 0, root.resume ? 0 : due || 0);
    const action = root.resume ? "resume" : due ? "transfer" : "variant";
    const title = root.resume
      ? "接着完成练习"
      : due
        ? "换个情境再验证"
        : root.repeat
          ? "用变式检验理解"
          : "订正这道错题";
    const coaching = !root.resume && !due ? current.coaching : null;
    const reason = reviewReason(root, current, due, coaching);
    tasks.push({
      id: root.id,
      chat: root.chat,
      project: root.project,
      source: "exercise",
      topic: root.topic,
      skill: current.skill,
      evidence: root.prompt,
      note: root.mistake_note,
      ...(coaching && {
        practicePrompt:
          coaching.practicePrompt +
          (root.prompts?.size > 1 ? "请分成可分别核对的两步，先让我自己完成关键一步。" : ""),
        focus: coaching.skill,
        suggestion: coaching.suggestion,
      }),
      trace: root.trace || [],
      repeated: coaching && root.prompts?.size > 1 ? root.prompts.size : 0,
      ...(due && {
        nextInterval: nextInterval(due, root.latest === current.id ? root.verified_at : current.verified_at),
      }),
      action,
      title,
      reason,
      unfinished: root.resume || null,
      minutes: due || root.repeat ? 3 : 2,
      at: current.at,
      due,
      availableAt,
    });
  }
  return { tasks, evidence };
}

function checkTask(entry) {
  return {
    id: entry.id,
    chat: entry.chat,
    project: entry.project,
    topic: entry.topic,
    skill: entry.skill,
    source: "exercise",
    action: "confirm",
    title: "核对本次作答",
    minutes: 2,
    reason: "作答已提交，请对照参考答案确认结果。",
    evidence: entry.prompt,
    at: entry.at,
    unfinished: { id: entry.id, chat: entry.chat },
    availableAt: 0,
  };
}

function collect(owner, project, now, experiments, calendar) {
  const { tasks, evidence } = exerciseEvidence(owner, project, now);
  const unique = new Set(),
    latest = new Set(),
    history = [];
  // Keep the full learning history, but a successful retry supersedes the
  // earlier failed task. The provider returns newest events first.
  for (const event of experiments(owner, true)) {
    if ((project && event.project !== project) || event.at > now) continue;
    if (unique.has(event.id) || !event.id || !["correct", "wrong", "pending"].includes(event.status))
      continue;
    unique.add(event.id);
    const skill = describe(event.skill, event.topic, event.title);
    const e = { ...event, ...skill, experiment: event.id, at: event.at || 0 };
    // One canvas may contain independent labs, e.g. slit and photoelectric.
    const key = JSON.stringify([event.artifact || event.id, event.kind || ""]);
    history.push({ ...e, series: key });
    if (latest.has(key)) continue;
    latest.add(key);
    if (event.status === "correct" && !event.due) continue;
    const revisit = event.status === "correct";
    const topic = event.title || event.topic || skill.name;
    const panel =
      event.kind === "double_slit" ? "双缝干涉" : event.kind === "photoelectric" ? "光电效应" : "";
    tasks.push({
      id: "experiment:" + event.id,
      experiment: event.id,
      kind: event.kind,
      artifact: event.artifact,
      reading: event.reading,
      chat: event.chat,
      project: event.project ?? null,
      topic: panel && !topic.includes(panel) ? topic + " · " + panel : topic,
      skill: skill.name,
      source: "experiment",
      action: revisit ? "transfer" : "variant",
      title: revisit ? "换条件再验证" : event.status === "wrong" ? "重现实验并订正" : "核对实验判断",
      reason: revisit ? "已到复习时间，换一组条件试试。" : event.reason || "回到上次的实验，解释你的判断。",
      evidence: event.reason || event.title,
      suggestion: recommendation(e),
      at: e.at,
      due: event.due,
      availableAt: event.due || 0,
      minutes: event.status === "pending" ? 2 : 3,
    });
  }
  const records = evidence.concat(history.reverse()).sort((a, b) => a.at - b.at);
  const active = new Map(records.map((e) => [e.series, e]));
  const blocked = new Set();
  const issues = new Map();
  for (const record of active.values()) {
    const key = (skill) => JSON.stringify([record.project ?? null, skill]);
    if (record.status === "wrong") issues.set(key(record.name), (issues.get(key(record.name)) || 0) + 1);
    if (!independent(record)) {
      for (const skill of record.prerequisites) blocked.add(key(skill));
    }
  }
  return {
    tasks: tasks.filter((t) => t.availableAt <= now),
    upcoming: tasks.filter((t) => t.availableAt > now).sort((a, b) => a.availableAt - b.availableAt),
    skills: diagnose(records, now, active),
    blocked,
    issues,
    report: growth(records, now, calendar),
  };
}

function diagnose(evidence, now, active) {
  const bySkill = new Map();
  for (const e of evidence) {
    const found = bySkill.get(e.name) || {
      id: hash(e.name).slice(0, 16),
      name: e.name,
      history: [],
      prerequisites: e.prerequisites,
      tried: 0,
      wrong: 0,
      open: 0,
      independent: 0,
      hinted: 0,
      verified: 0,
    };
    const own = independent(e);
    const verified = own && !!e.verified;
    const current = active.get(e.series) === e;
    found.tried += Number(e.status !== "pending");
    found.wrong += Number(e.status === "wrong");
    found.open += Number(current && e.status === "wrong");
    found.independent += Number(own);
    found.hinted += Number(!!e.hinted);
    found.verified += Number(verified);
    const status =
      e.status === "wrong"
        ? "需要订正"
        : e.status === "pending"
          ? "待确认"
          : current && e.due && e.due <= now
            ? "复习到期"
            : verified
              ? "延迟迁移通过"
              : own
                ? "独立完成"
                : e.selfChecked
                  ? "本人核对"
                  : e.unverified
                    ? "历史作答"
                    : e.hinted
                      ? "提示后完成"
                      : "订正后完成";
    found.history.unshift({
      at: e.at,
      status,
      reason: e.reason,
      exercise: e.exercise,
      chat: e.chat,
      artifact: e.artifact,
      reading: e.reading,
    });
    if (found.history.length > 3) found.history.pop();
    // Keep the advice attached to an unresolved exercise even when a more
    // recent, unrelated exercise on that skill was answered correctly.
    if (found.open && !(current && e.status === "wrong")) continue;
    Object.assign(found, {
      next: current ? recommendation(e) : "同一题已有后续作答，可回看当时的步骤。",
      exercise: e.exercise,
      status: current ? status : "有后续作答",
      at: e.at,
      due: current ? e.due || null : null,
      chat: e.chat,
      experiment: e.experiment,
      artifact: e.artifact,
      reason: e.reason || status,
    });
    bySkill.set(e.name, found);
  }
  return [...bySkill.values()].sort((a, b) => b.at - a.at);
}

function distribute(input, config, now, calendar) {
  const { minutes, goal, targetDate, locks, weekdays = defaults.weekdays } = config;
  const { skills, report, upcoming = [] } = input;
  const rest = !weekdays.includes(calendar.weekday());
  const daysLeft = calendar.daysUntil(targetDate);
  const keywords = new Set(goal.toLowerCase().match(/[\u3400-\u9fff]{2,}|[a-z0-9]{2,}/g) || []);
  for (const word of [...keywords]) {
    for (const pair of word.matchAll(/(?=([\u3400-\u9fff]{2}))/gu)) keywords.add(pair[1]);
  }
  const terms = [...keywords];
  const urgent = daysLeft !== null && daysLeft >= 0 && daysLeft <= 3;
  const today = calendar.date;
  const order = new Map();
  locks.forEach((lock, i) => {
    if (lock.day === today || lock.day === new Date(today + "T12:00:00").toDateString())
      order.set(lock.id, i);
  });
  const ranked = input.tasks
    .map((t) => {
      const key = JSON.stringify([t.project ?? null, t.skill]);
      const cases = input.issues.get(key) || 0;
      const prerequisite = cases > 0 && input.blocked.has(key);
      const subject = subjectOf.get(t.skill) || "";
      const text = [subject, t.skill, t.topic].join(" ").toLowerCase();
      const match = terms.some((key) => text.includes(key));
      const explanation = prerequisite
        ? "这是后续任务需要的基础。"
        : match
          ? urgent
            ? "与临近的学习目标相关。"
            : "与本次学习目标相关。"
          : cases > 1 && t.action === "variant"
            ? "「" + t.skill + "」有 " + cases + " 道题或实验待订正。"
            : "";
      const index = order.get(t.id);
      const priority =
        (t.unfinished ? 200 : 0) +
        (prerequisite ? 100 : 0) +
        (match ? (urgent ? 50 : 25) : 0) +
        (t.action === "variant" && (cases > 1 || t.repeated > 1) ? 10 : 0) +
        (t.action === "transfer" ? (urgent ? 15 : 5) : 0) +
        (t.due ? Math.min(14, Math.floor((now - t.due) / day)) : 0);
      const item = { ...t, locked: index !== undefined, reason: explanation + t.reason };
      if (item.locked) item.minutes = locks[index].minutes;
      return { item, priority: item.locked ? 1000 - index : priority };
    })
    .sort((a, b) => b.priority - a.priority || b.item.at - a.item.at || a.item.id.localeCompare(b.item.id));

  const items = [],
    backlog = [],
    seen = new Set();
  let used = 0;
  for (const { item } of ranked) {
    const key = JSON.stringify([item.project, item.skill]);
    if (!item.locked && (rest || used + item.minutes > minutes || seen.has(key))) {
      backlog.push(item);
    } else {
      items.push(item);
      seen.add(key);
      used += item.minutes;
    }
  }
  const forecast = outlook({ backlog, upcoming, minutes, weekdays, used, items }, now, calendar);
  return {
    items,
    backlog,
    skills,
    report,
    ...forecast,
    weekdays,
    rest,
    used,
    minutes,
    goal,
    targetDate,
    daysLeft,
    remaining: minutes - used,
  };
}

const command = z
  .object({
    revision: z.number().int().nonnegative(),
    weekdays: z
      .array(z.number().int().min(0).max(6))
      .min(1)
      .max(7)
      .refine((days) => new Set(days).size === days.length)
      .optional(),
    requestId: z.string().min(1).max(96).optional(),
    minutes: z.number().int().min(1).max(180).optional(),
    goal: z.string().trim().max(80).optional(),
    targetDate: z.union([z.literal(""), z.iso.date()]).optional(),
    lock: z
      .object({ id: z.string().min(1).max(200), locked: z.boolean() })
      .strict()
      .optional(),
    undo: z.literal(true).optional(),
  })
  .strict();

const defaults = { weekdays: [1, 2, 3, 4, 5, 6, 0], minutes: 15, goal: "", targetDate: "", locks: [] };

function diff(previous, plan) {
  const changes = [];
  if (previous.weekdays.join() !== plan.weekdays.join()) changes.push("已更新每周学习日");
  if (previous.minutes !== plan.minutes)
    changes.push("今日预算从 " + previous.minutes + " 分钟调至 " + plan.minutes + " 分钟");
  if (previous.goal !== plan.goal) changes.push(plan.goal ? "已更新学习目标" : "已取消学习目标");
  if (previous.targetDate !== plan.targetDate)
    changes.push(plan.targetDate ? "目标日期调整为 " + plan.targetDate : "已取消目标日期");
  const before = new Map(previous.items.map((t) => [t.id, t]));
  const after = new Map(plan.items.map((t) => [t.id, t]));
  for (const t of plan.items) {
    if (!before.has(t.id)) changes.push("加入「" + t.topic + "」");
    if (!!before.get(t.id)?.locked !== t.locked)
      changes.push((t.locked ? "已锁定" : "已解锁") + "「" + t.topic + "」");
  }
  for (const t of previous.items) {
    if (!after.has(t.id)) changes.push("稍后再练「" + t.topic + "」");
  }
  if (!changes.length && plan.items.some((item, i) => previous.items[i]?.id !== item.id))
    changes.push("已调整学习顺序");
  return changes;
}

function updateLocks(current, lock, day) {
  const locks = current.items.filter((t) => t.locked).map(({ id, minutes }) => ({ id, minutes, day }));
  if (!lock) return locks;
  const target = current.items.find((t) => t.id === lock.id) ?? current.backlog.find((t) => t.id === lock.id);
  if (!target) throw problem(404, "任务已完成或不在当前计划中");
  if (target.locked === lock.locked) return locks;
  if (!lock.locked) return locks.filter((t) => t.id !== lock.id);
  return [...locks, { id: target.id, minutes: target.minutes, day }];
}

function handle(owner, project, body, experiments, now, zone) {
  const calendar = studyCalendar(now, zone);
  if (
    project !== null &&
    (typeof project !== "string" ||
      !project ||
      !row("SELECT 1 FROM projects WHERE id=? AND user=? AND deleted=0 AND archived=0", project, owner))
  )
    throw problem(404, "该课题暂不可用");
  const scope = project || "";
  const state = row("SELECT * FROM adaptive_preferences WHERE owner=? AND scope=?", owner, scope);
  const config = state ? JSON.parse(state.settings) : defaults;
  const revision = state?.revision || 0;
  const enabled = !!row("SELECT auto FROM users WHERE id=?", owner)?.auto;
  if (!enabled && body !== undefined) throw problem(409, "学习记忆已关闭，暂不安排学习");
  const input = enabled ? collect(owner, project, now, experiments, calendar) : { tasks: [], skills: [] };
  const current = distribute(input, enabled ? config : defaults, now, calendar);
  const view = {
    ...current,
    enabled,
    revision,
    canUndo: enabled && !!state?.previous,
    changes:
      state?.previous && enabled
        ? diff(distribute(input, JSON.parse(state.previous), now, calendar), current)
        : [],
  };
  if (body === undefined) return view;
  const result = command.safeParse(body);
  if (!result.success) throw problem(400, "请检查目标、日期或时间预算（1 至 180 分钟）");
  const { requestId, undo, lock, revision: expected, ...updates } = result.data;
  const signature = hash(JSON.stringify(result.data));
  if (state?.signature === signature) return view;
  if (requestId && state?.request_id === requestId) throw problem(409, "本次请求内容已变更，请刷新计划");
  if (revision !== expected) throw problem(409, "计划已在其他页面更新，请刷新后再试");
  const changing = !!lock || Object.keys(updates).length > 0;
  if (!!undo === changing) throw problem(400, "请单独提交一次计划调整或撤销");
  if (undo && !state?.previous) throw problem(409, "没有可以撤销的调整");
  const next = undo
    ? JSON.parse(state.previous)
    : {
        ...config,
        ...updates,
        locks: updateLocks(current, lock, calendar.date),
      };
  if (!undo && JSON.stringify(config) === JSON.stringify(next)) return view;
  const plan = distribute(input, next, now, calendar);
  if (plan.remaining < 0) throw problem(409, "锁定任务超过今日预算，请先解锁任务或增加分钟数");
  run(
    `INSERT INTO adaptive_preferences(owner,scope,settings,previous,revision,request_id,signature)
       VALUES(?,?,?,?,?,?,?) ON CONFLICT(owner,scope) DO UPDATE SET
       settings=excluded.settings,previous=excluded.previous,revision=excluded.revision,
       request_id=excluded.request_id,signature=excluded.signature`,
    owner,
    scope,
    JSON.stringify(next),
    undo ? null : JSON.stringify(config),
    revision + 1,
    requestId || null,
    signature,
  );
  return { ...plan, enabled, revision: revision + 1, canUndo: !undo, changes: diff(current, plan) };
}

export function mountAdaptive(app, experiments = () => []) {
  db.exec(`CREATE TABLE IF NOT EXISTS adaptive_preferences(
    owner TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    scope TEXT NOT NULL, settings TEXT NOT NULL, previous TEXT, revision INTEGER NOT NULL,
    request_id TEXT, signature TEXT, PRIMARY KEY(owner,scope));
    CREATE TRIGGER IF NOT EXISTS adaptive_purge_project AFTER DELETE ON projects
    BEGIN DELETE FROM adaptive_preferences WHERE owner=OLD.user AND scope=OLD.id; END;`);
  app.get("/api/adaptive", (req, res) => {
    res
      .set("Cache-Control", "no-store")
      .json({
        accountKey: req.user.id,
        ...handle(req.user.id, req.query.project ?? null, undefined, experiments, Date.now(), req.query.tz),
      });
  });
  app.put("/api/adaptive", (req, res) => {
    const { accountKey, ...command } = req.body ?? {};
    if (accountKey !== undefined && accountKey !== req.user.id)
      throw problem(409, "账号已经切换，请重新打开学习计划");
    const result = atomic(() =>
      handle(req.user.id, req.query.project ?? null, command, experiments, Date.now(), req.query.tz),
    );
    res.json({ accountKey: req.user.id, ...result });
  });
}
