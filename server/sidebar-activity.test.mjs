import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { mountSidebarActivity, sidebarActivity } from "./sidebar-activity.mjs";

function fixture(t) {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  db.exec(`
    CREATE TABLE projects(id TEXT, deleted INTEGER);
    CREATE TABLE chats(id TEXT, user TEXT, project TEXT, deleted INTEGER, archived INTEGER);
    CREATE TABLE chat_runs(owner TEXT, status TEXT, created INTEGER, chat TEXT);
    CREATE TABLE exercises(id TEXT, user TEXT, chat TEXT, import_key TEXT);
    CREATE TABLE exercise_attempts(exercise TEXT, owner TEXT, at INTEGER);
    INSERT INTO projects VALUES ('removed',1);
    INSERT INTO chats VALUES ('active','me',NULL,0,0), ('archived','me',NULL,0,1), ('hidden','me','removed',0,0),
      ('deleted','me',NULL,1,0), ('other','someone',NULL,0,0);
    INSERT INTO exercises VALUES ('practice','me','active',NULL), ('imported','me','active','manual'),
      ('foreign','someone','other',NULL), ('trashed','me','deleted',NULL);
  `);
  return {
    rows: (sql,...params) => db.prepare(sql).all(...params),
    ask: (time, chat="active", status="done", owner="me") =>
      db.prepare("INSERT INTO chat_runs VALUES(?,?,?,?)").run(owner,status,Date.parse(time),chat),
    submit: (time, exercise="practice", owner="me") =>
      db.prepare("INSERT INTO exercise_attempts VALUES(?,?,?)").run(exercise,owner,Date.parse(time)),
  };
}

test("空账号有连续七个本地日期、每天 24 个空时段，无演示数据", t => {
  const {rows} = fixture(t);
  const result = sidebarActivity(rows,"me","Asia/Shanghai",Date.parse("2026-01-02T23:59:00Z"));
  assert.deepEqual(result.days.map(d => d.date), [
    "2025-12-28","2025-12-29","2025-12-30","2025-12-31","2026-01-01","2026-01-02","2026-01-03",
  ]);
  assert.equal(result.questions+result.attempts,0);
  for (const d of result.days)
    for (const bins of [d.questions,d.attempts]) assert.deepEqual(bins,Array(24).fill(0));
});

test("只统计本人的已完成提问和正式作答，排除删除、导入、未完成及未来时间", t => {
  const {rows,ask,submit} = fixture(t);
  const end = "2026-05-09T15:20:00Z";
  ask("2026-05-02T15:59:59Z");
  ask("2026-05-02T16:00:00Z");
  ask(end,"archived");
  submit(end);
  for (const name of ["deleted","hidden","other"]) ask(end,name);
  for (const status of ["running","cancelled","error"]) ask(end,"active",status);
  ask(end,"active","done","someone");
  ask(end,"other","done","someone");
  ask("2026-05-09T15:20:00.001Z");
  for (const id of ["imported","trashed","foreign"]) submit(end,id);
  submit(end,"practice","someone");
  const result = sidebarActivity(rows,"me","Asia/Shanghai",Date.parse(end));
  assert.equal(result.questions,2);
  assert.equal(result.attempts,1);
  assert.equal(result.days[0].questions[0],1);
  assert.equal(result.days[6].questions[23],1);
  assert.equal(result.days[6].attempts[23],1);
  assert.equal(sidebarActivity(rows,"someone","Asia/Shanghai",Date.parse(end)).questions,1);
  assert.doesNotMatch(JSON.stringify(result),/other|foreign|active|practice|someone/);
});

test("夏令时回拨的同一小时合并，支持非整点时区", t => {
  const {rows,ask} = fixture(t);
  ask("2026-11-01T05:15:00Z");
  ask("2026-11-01T06:15:00Z");
  ask("2026-11-01T06:14:59Z");
  const end = Date.parse("2026-11-01T12:00:00Z");
  const ny = sidebarActivity(rows,"me","America/New_York",end);
  assert.equal(ny.days[6].questions[1],3);
  const np = sidebarActivity(rows,"me","Asia/Kathmandu",end);
  assert.equal(np.days[6].questions[11],2);
  assert.equal(np.days[6].questions[12],1);
  const india = sidebarActivity(rows,"me","Asia/Kolkata",end);
  assert.equal(india.days[6].questions[10],1);
  assert.equal(india.days[6].questions[11],2);
});

test("活动路由绑定会话身份，对无效时区返回 400", t => {
  const {rows,ask} = fixture(t);
  ask(new Date().toISOString());
  let handler;
  mountSidebarActivity({ get(path,fn) { assert.equal(path,"/api/study/activity"); handler = fn; } }, rows);
  const res = { status(code) { this.code = code; return this; }, json(value) { this.payload = value; } };
  handler({user:{id:"me"},query:{tz:"UTC",owner:"someone"}},res);
  assert.equal(res.payload.questions,1);
  for (const tz of ["Bogus/Location", ["UTC","Asia/Shanghai"], "x".repeat(100)]) {
    handler({user:{id:"me"},query:{tz}},res);
    assert.equal(res.code,400);
    assert.match(res.payload.error,/时区/);
  }
});
