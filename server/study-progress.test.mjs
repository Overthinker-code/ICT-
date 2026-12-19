import assert from "node:assert/strict";
import test, { after } from "node:test";
import { once } from "node:events";
import express from "express";
import { day, studyCalendar } from "./study-calendar.mjs";
import { reviewAfter } from "./study-review.mjs";

process.env.DB_PATH = ":memory:";
process.env.MODEL_PROVIDER = "offline";
const { db, row, run, dashboard, reviewBook } = await import("./store.mjs");
const { mountAdaptive } = await import("./adaptive-plan.mjs");
const { practiceRoutes } = await import("./practice-routes.mjs");
const { reviewRoutes } = await import("./review-routes.mjs");
const app = express();
app.use(express.json());
app.use((req, res, next) => {
  req.user = row("SELECT id,auto FROM users WHERE id=?", req.get("x-user"));
  next();
});
mountAdaptive(app);
practiceRoutes(app);
reviewRoutes(app);
app.use((err, req, res, next) => res.status(err.status ?? 500).json({ error: err.message }));
const listener = app.listen(0, "127.0.0.1");
await once(listener, "listening");
after(() => {
  listener.close();
  db.close();
});

function learner(owner) {
  run("INSERT INTO users(id) VALUES(?)", owner);
  return async (path, data, status = 200, method = data ? "POST" : "GET") => {
    const res = await fetch("http://127.0.0.1:" + listener.address().port + "/api/" + path, {
      method,
      headers: { "content-type": "application/json", "x-user": owner },
      body: data && JSON.stringify(data),
    });
    const result = await res.json();
    assert.equal(res.status, status, JSON.stringify(result));
    return result;
  };
}

function exercise(
  owner,
  id,
  {
    root = null,
    kind = root ? "variant" : "original",
    learn = 1,
    gold = "8 m",
    policy = "auto",
    at = Date.now(),
    project = null,
    prompt = "水平位移是多少？",
  } = {},
) {
  run("INSERT INTO chats(id,user,title,created,project) VALUES(?,?,?,?,?)", id, owner, prompt, at, project);
  const message = Number(
    run("INSERT INTO messages(chat,role,body,can_learn) VALUES(?,?,?,?)", id, "user", prompt, learn)
      .lastInsertRowid,
  );
  run(
    `INSERT INTO exercises(id,user,chat,message,topic,prompt,gold,answer_policy,tolerance,created,practice_kind,review_of)
    VALUES(?,?,?,?,?,?,?,?,0,?,?,?)`,
    id,
    owner,
    id,
    message,
    "平抛运动",
    prompt,
    JSON.stringify(gold),
    policy,
    at,
    kind,
    root,
  );
}

test("一次判分、计划和错题本使用同一份可核对的错因；普通数值错误不推断概念", async () => {
  const a = learner("student-a"),
    b = learner("student-b");
  exercise("student-a", "measure");
  await a("exercises/measure", { answer: "8 s" });
  const task = (await a("adaptive")).items[0];
  assert.equal(task.focus, "单位换算");
  assert.equal(task.skill, "单位换算");
  assert.match(task.practicePrompt, /先换算/);
  const original = (await a("mistakes")).items[0];
  assert.equal(original.practicePrompt, task.practicePrompt);
  assert.equal(original.coaching.source, "grade");
  assert.equal((await b("adaptive")).items.length, 0);
  await b("mistakes/measure/history", null, 404);
  await b("mistakes/measure/note", { text: "越界" }, 404, "PUT");
  exercise("student-a", "wrong-number", { root: "measure" });
  await a("exercises/wrong-number", { answer: "9 m" });
  assert.equal((await a("adaptive")).items[0].practicePrompt, undefined);
  assert.equal((await a("mistakes")).items[0].coaching, undefined);
  const note = "漏看条件：跳过本题，抄录答案。";
  await a("mistakes/measure/note", { text: note, base: "" }, 200, "PUT");
  await a("mistakes/measure/note", { text: "旧页面", base: "" }, 409, "PUT");
  const edited = (await a("mistakes")).items[0];
  assert.equal(edited.note, note);
  assert.equal(edited.coaching.source, "note");
  assert.doesNotMatch(edited.practicePrompt, /抄录答案/);
  const plan = await a("adaptive");
  assert.equal(plan.items[0].practicePrompt, edited.practicePrompt);
  assert.equal(plan.items[0].skill, "抛体运动");
  assert.equal(plan.skills.find((s) => s.name === "单位换算").open, 0);
  run("UPDATE messages SET can_learn=0 WHERE chat='measure'");
  assert.equal((await a("mistakes")).items[0].practicePrompt, undefined);
  assert.equal((await a("adaptive")).items.length, 0);
  run("UPDATE messages SET can_learn=1 WHERE chat='measure'");
  run("UPDATE users SET auto=0 WHERE id='student-a'");
  assert.equal((await a("mistakes")).items[0].practicePrompt, undefined);
  assert.equal((await a("adaptive")).items.length, 0);
});

test("保留每次实际通过的延迟验证，稍后出错只重置当前间隔", async (t) => {
  const api = learner("spacing");
  const start = Date.now();
  let now = start;
  t.mock.method(Date, "now", () => now);
  exercise("spacing", "initial");
  await api("exercises/initial", { answer: "8 s" });
  now += 1000;
  exercise("spacing", "next", { root: "initial" });
  await api("exercises/next", { answer: "8 m" });
  let first = await api("adaptive");
  assert.equal(first.items.length, 0);
  assert.equal(first.next[0].at, now + day);
  for (const [id, interval] of [
    ["transfer1", 7],
    ["transfer2", 14],
  ]) {
    now = first.next[0].at + 10;
    assert.equal((await api("adaptive")).items[0].action, "transfer");
    exercise("spacing", id, { root: "initial", kind: "transfer" });
    await api("exercises/" + id, { answer: "8 m" });
    first = await api("adaptive");
    assert.equal(first.next[0].at, now + interval * day);
  }
  now += 1000;
  exercise("spacing", "new-error", { root: "initial" });
  await api("exercises/new-error", { answer: "7 m" });
  const report = await api("adaptive");
  assert.equal(report.skills.find((s) => s.name === "抛体运动").verified, 2);
  assert.equal(report.report.current.verified + report.report.previous.verified, 2);
  assert.equal(report.items[0].action, "variant");
  const history = await api("mistakes/initial/history");
  assert.equal(history.filter((e) => !!e.verified_at).length, 2);
  run("UPDATE chats SET archived=1 WHERE id='transfer1'");
  assert.equal((await api("adaptive")).skills.find((s) => s.name === "抛体运动").verified, 1);
});

test("待核对作答有直达入口；本人核对、提示和返工都不能伪装为独立答对", async () => {
  const api = learner("self-check");
  exercise("self-check", "open", { policy: "open" });
  await api("exercises/open", { answer: "我还想再核对" });
  const pending = await api("adaptive");
  assert.equal(pending.items[0].action, "confirm");
  assert.equal(pending.report.today.pending, 1);
  assert.equal(pending.report.today.checked, 0);
  await api("exercises/open/correction", { status: "correct" });
  const plan = await api("adaptive");
  assert.equal(plan.items.length, 0);
  assert.equal(plan.report.today.checked, 1);
  assert.equal(plan.report.today.independent, 0);
  assert.equal(plan.report.today.pending, 0);
  assert.equal(plan.skills[0].status, "本人核对");
  const at = 100 * day;
  const mature = { correct: true, independent: true, transfer: true, created: at, at, due: at };
  assert.deepEqual(reviewAfter({ ...mature, verifiedAt: at - 14 * day }), {
    verifiedAt: at,
    due: at + 30 * day,
  });
  for (const change of [{ independent: false }, { created: at - 1 }, { transfer: false }, { due: null }]) {
    assert.deepEqual(reviewAfter({ ...mature, ...change }), { verifiedAt: null, due: at + day });
  }
});

test("学习日与设备时区一致，跨夏令时不按固定 24 小时推迟到明天", async () => {
  const now = Date.parse("2026-03-08T16:00:00Z");
  const pacific = studyCalendar(now, "America/Los_Angeles");
  assert.equal(pacific.start(1) - pacific.start(0), 23 * 3600000);
  assert.equal(pacific.date, "2026-03-08");
  assert.equal(pacific.weekday(), 0);
  const shanghai = studyCalendar(now, "Asia/Shanghai");
  assert.equal(shanghai.date, "2026-03-09");
  assert.equal(shanghai.daysUntil("2026-03-10"), 1);
  assert.equal(shanghai.start(0), now);
  const api = learner("clock");
  await api("adaptive?tz=bad-zone", null, 400);
  exercise("clock", "clock-task");
  await api("exercises/clock-task", { answer: "7 m" });
  await api("mistakes/clock-task/later", { tz: "Asia/Shanghai" });
  const plan = await api("adaptive?tz=Asia%2FShanghai");
  assert.equal(plan.items.length, 0);
  assert.equal(plan.next[0].deferred, true);
  assert.equal(plan.next[0].at, studyCalendar(Date.now(), "Asia/Shanghai").start(1));
  assert.equal(plan.next[0].at, plan.schedule[1].at);
});

test("到期队列按真实时间、账号和可用来源筛选，恢复后重现；已推迟题目不进入队列", async (t) => {
  const api = learner("due-a"),
    other = learner("due-b");
  let now = Date.now();
  t.mock.method(Date, "now", () => now);
  const project = "due-project";
  run("INSERT INTO projects(id,user,name) VALUES(?,?,?)", project, "due-a", "运动");
  exercise("due-a", "due-root", { project });
  await api("exercises/due-root", { answer: "8 s" });
  exercise("due-a", "due-pass", { root: "due-root", project });
  const { state } = await api("exercises/due-pass", { answer: "8 m" });
  assert.equal(state.learningEvidence[0].independent, 1);
  assert.equal(state.learningEvidence[0].tried, 2);
  exercise("due-a", "due-repeat", { root: "due-root", kind: "repeat", project });
  const repeat = await api("exercises/due-repeat", { answer: "8 m" });
  assert.deepEqual(repeat.state.learningEvidence, state.learningEvidence);
  const queue = () => api("mistakes?filter=due");
  now += day - 1;
  assert.equal((await queue()).dueCount, 0);
  assert.equal((await queue()).nextDue, now + 1);
  now++;
  assert.equal((await queue()).items[0].id, "due-root");
  assert.equal((await queue()).nextDue, null);
  assert.equal((await api("mistakes?filter=done")).count, 1);
  assert.equal((await api("mistakes?filter=pending")).count, 0);
  assert.equal((await api("mistakes?filter=due&q=not-found")).count, 0);
  assert.equal((await other("mistakes?filter=due")).dueCount, 0);
  await other("mistakes/due-root/note", null, 404);
  for (const [target, field, hidden, shown] of [
    ["chats", "deleted", 1, 0],
    ["chats", "archived", 1, 0],
    ["projects", "deleted", 1, 0],
    ["projects", "archived", 1, 0],
    ["messages", "can_learn", 0, 1],
    ["users", "auto", 0, 1],
  ]) {
    const condition = {
      chats: "id='due-pass'",
      messages: "chat='due-root'",
      projects: "id='due-project'",
      users: "id='due-a'",
    }[target];
    const set = (value) => run("UPDATE " + target + " SET " + field + "=? WHERE " + condition, value);
    set(hidden);
    assert.equal((await queue()).count, 0);
    assert.ok(!(await api("mistakes?filter=done")).items[0].review_eligible);
    set(shown);
    assert.equal((await queue()).count, 1);
  }
  await api("mistakes/due-root/later", { tz: "Asia/Shanghai" });
  assert.equal((await queue()).count, 0);
  assert.equal((await queue()).nextDue, studyCalendar(now, "Asia/Shanghai").start(1));
  now = studyCalendar(now, "Asia/Shanghai").start(1);
  assert.equal((await queue()).count, 1);
});

test("重复失误按独立题目计数，同题排版、提示、本人判断和单纯笔记不构成重复证据", async () => {
  const owner = "signals";
  const api = learner(owner);
  const wrong = async (id, prompt, hint = false) => {
    exercise(owner, id, { root: id === "first" ? null : "first", prompt });
    if (hint) await api("exercises/" + id + "/hint", { level: 1 });
    await api("exercises/" + id, { answer: "8 s" });
    return (await api("adaptive")).items[0];
  };
  const initial = await wrong("first", "位移为几 m？");
  assert.equal(initial.repeated, 0);
  assert.equal((await wrong("copy", "位移为几　ｍ？")).repeated, 0);
  assert.equal(dashboard(owner).guidanceSuggestions.length, 0);
  const repeated = await wrong("changed", "另一个小球水平飞行了多远？");
  assert.equal(repeated.repeated, 2);
  assert.match(repeated.practicePrompt, /两步/);
  assert.deepEqual(
    repeated.trace.map((s) => s.id),
    ["changed", "copy", "first"],
  );
  assert.equal(dashboard(owner).guidanceSuggestions.length, 1);
  assert.equal((await wrong("with-hint", "第三个小球的水平射程是多少？", true)).repeated, 0);
  assert.equal((await wrong("later-error", "又一次抛出后的小球水平射程是多少？")).repeated, 0);
  exercise(owner, "mark", { root: "first", policy: "open" });
  await api("exercises/mark", { answer: "请核对" });
  await api("exercises/mark/correction", { status: "wrong" });
  await api("mistakes/first/note", { text: "计算失误：重算" }, 200, "PUT");
  const marked = (await api("adaptive")).items[0];
  assert.equal(marked.repeated, 0);
  assert.match(marked.reason, /你标记/);
  assert.doesNotMatch(marked.practicePrompt, /两步/);
});

test("私密、归档、跨课题、撤回或迁移的来源不能触发新建议与自动记忆", async () => {
  const owner = "permissions";
  const api = learner(owner);
  exercise(owner, "origin", { learn: 0 });
  await api("exercises/origin", { answer: "8 s" });
  exercise(owner, "child", { root: "origin", prompt: "从另一高度飞出的水平距离是多少？" });
  await api("exercises/child", { answer: "8 s" });
  const isExcluded = async () => {
    const state = dashboard(owner);
    for (const group of [state.today, state.learningEvidence, state.guidanceSuggestions])
      assert.deepEqual(group, []);
    const item = (await api("mistakes")).items[0];
    assert.ok(!item.canCoach);
    assert.ok(!item.practicePrompt);
    const plan = await api("adaptive");
    assert.deepEqual(plan.skills, []);
    if (plan.enabled) assert.equal(plan.report.current.checked, 0);
    else assert.equal(plan.report, undefined);
  };
  await isExcluded();
  assert.deepEqual(dashboard(owner).memories, []);
  run("UPDATE messages SET can_learn=1 WHERE chat='origin'");
  const permitted = dashboard(owner);
  assert.equal(permitted.guidanceSuggestions.length, 1);
  assert.equal(permitted.learningEvidence[0].tried, 2);
  assert.match(permitted.today[0].practicePrompt, /换算/);
  run("UPDATE chats SET archived=1 WHERE id='origin'");
  await isExcluded();
  run("UPDATE chats SET archived=0 WHERE id='origin'");
  assert.deepEqual(dashboard(owner).guidanceSuggestions, permitted.guidanceSuggestions);
  run("INSERT INTO projects(id,user,name) VALUES('other-project',?,'新课题')", owner);
  run("UPDATE chats SET project='other-project' WHERE id='child'");
  assert.equal(dashboard(owner).learningEvidence[0].tried, 1);
  assert.equal(dashboard(owner).guidanceSuggestions.length, 0);
  assert.equal((await api("adaptive")).items[0].trace.length, 1);
  run("UPDATE chats SET project=NULL WHERE id='child'");
  run("UPDATE messages SET can_learn=0 WHERE chat='child'");
  assert.deepEqual(
    (await api("adaptive")).items[0].trace.map((x) => x.id),
    ["origin"],
  );
  assert.equal(dashboard(owner).guidanceSuggestions.length, 0);
  run("UPDATE messages SET can_learn=1 WHERE chat='child'");
  assert.equal(dashboard(owner).guidanceSuggestions.length, 1);
  run("UPDATE users SET auto=0 WHERE id=?", owner);
  await isExcluded();
});

test("长期错题分页只看本人的最新有效变式，等时按插入顺序，新草稿和重做不改写状态", () => {
  const owner = "long-notebook";
  learner(owner);
  const now = Date.now() - 100;
  for (let i = 0; i < 128; i++) {
    const root = "long-" + i;
    exercise(owner, root, { at: now, prompt: "历史编号 " + i + "。" });
    exercise(owner, root + "-old", { at: now, root });
    exercise(owner, root + "-new", { at: now, root });
    exercise(owner, root + "-repeat", { at: now, root, kind: "repeat" });
    exercise(owner, root + "-draft", { at: now, root });
    run(
      `UPDATE exercises SET submitted='已提交',graded_at=?,correct=CASE
      WHEN id=? THEN 0 WHEN id=? THEN ? ELSE 1 END
      WHERE user=? AND (id=? OR review_of=?) AND id!=?`,
      now,
      root,
      root + "-new",
      i % 2,
      owner,
      root,
      root,
      root + "-draft",
    );
  }
  const state = dashboard(owner);
  assert.equal(state.reviewCounts.total, 128);
  assert.equal(state.reviewCounts.pending, 64);
  assert.equal(state.attempts.length, 40);
  const matches = reviewBook(owner, "pending", "历史编号 0。", 1, now + day);
  assert.equal(matches.items[0].id, "long-0");
  assert.equal(matches.items[0].variant_id, "long-0-new");
  assert.equal(matches.items[0].unfinished.id, "long-0-draft");
  assert.equal(matches.items[0].tries, 2);
  const page = reviewBook(owner, "due", "", 999, now + day);
  assert.equal(page.count, 64);
  assert.equal(page.page, 6);
  assert.equal(page.items.length, 4);
  assert.ok(page.items.every((r) => r.last_correct && r.review_ready));
});

test("提前练习和较旧答案的补核不延长、不缩短已有验证间隔，旧库通过记录在重排后仍可回看", async (t) => {
  const owner = "late-check",
    api = learner(owner);
  let now = Date.now();
  t.mock.method(Date, "now", () => now);
  const root = "late-root";
  exercise(owner, root);
  await api("exercises/" + root, { answer: "7 m" });
  now += day;
  exercise(owner, "late-pending", { root, policy: "open" });
  await api("exercises/late-pending", { answer: "稍后核对" });
  now += day;
  exercise(owner, "late-pass", { root });
  await api("exercises/late-pass", { answer: "8 m" });
  now += day;
  exercise(owner, "late-verified", { root, kind: "transfer" });
  await api("exercises/late-verified", { answer: "8 m" });
  const schedule = () => row("SELECT review_due,verified_at FROM exercises WHERE id=?", root);
  const first = schedule();
  assert.equal(first.review_due, now + 7 * day);
  // Before per-attempt snapshots the marker only existed on the root.
  run("UPDATE exercises SET review_due=NULL,verified_at=NULL WHERE id='late-verified'");
  now += day;
  await api("exercises/late-pending/correction", { status: "wrong" });
  assert.deepEqual(schedule(), first);
  exercise(owner, "late-early", { root, kind: "transfer" });
  await api("exercises/late-early", { answer: "8 m" });
  assert.deepEqual(schedule(), first);
  const history = await api("mistakes/" + root + "/history");
  assert.equal(history.find((h) => h.id === "late-early").verified_at, null);
  assert.equal(history.find((h) => h.id === "late-verified").verified_at, first.verified_at);
  assert.equal((await api("adaptive")).report.current.verified, 1);
  now = first.review_due;
  assert.equal((await api("adaptive")).items[0].nextInterval, 14);
});

test("相同计划版本下拒绝旧账号的保存与收录；旧客户端仍按当前身份读取和写入", async () => {
  const api = learner("account-live"),
    other = learner("account-old");
  const { accountKey } = await other("adaptive");
  assert.equal(accountKey, "account-old");
  assert.equal((await api("mistakes")).accountKey, "account-live");
  const change = { revision: 0, minutes: 4, goal: "复习平抛" };
  await api("adaptive", { accountKey, ...change }, 409, "PUT");
  assert.equal((await api("adaptive")).revision, 0);
  const saved = await api("adaptive", change, 200, "PUT");
  assert.equal(saved.accountKey, "account-live");
  assert.equal(saved.revision, 1);
  assert.equal((await other("adaptive")).goal, "");
  const mistake = {
    requestId: "legacy-import",
    prompt: "水平位移是多少？",
    reference: "8 m",
    submitted: "8 s",
    topic: "平抛",
  };
  await api("mistakes", { ...mistake, accountKey }, 409);
  assert.equal((await api("mistakes")).count, 0);
  const { id } = await api("mistakes", mistake);
  assert.equal((await api("mistakes", { ...mistake, accountKey: "account-live" })).id, id);
  assert.equal((await api("mistakes")).count, 1);
  assert.equal((await other("mistakes")).count, 0);
});

test("另一道同知识点答对后保留未订正题的建议，历史仍按时间显示", async () => {
  const owner = "cross-series",
    api = learner(owner);
  exercise(owner, "initial-wrong");
  await api("exercises/initial-wrong", { answer: "7 m" });
  exercise(owner, "different-question", { prompt: "另一次平抛的水平位移？" });
  await api("exercises/different-question", { answer: "8 m" });
  const [skill] = (await api("adaptive")).skills;
  assert.equal(skill.open, 1);
  assert.equal(skill.independent, 1);
  assert.equal(skill.exercise, "initial-wrong");
  assert.equal(skill.history[0].exercise, "different-question");
  assert.match(skill.next, /第一处差异/);
});
