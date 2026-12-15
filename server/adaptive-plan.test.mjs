import test, { after } from "node:test";
import assert from "node:assert/strict";
import express from "express";
import { once } from "node:events";

process.env.MODEL_PROVIDER = "offline";
process.env.DB_PATH = ":memory:";
const { db, run, row } = await import("./store.mjs");
const { mountAdaptive } = await import("./adaptive-plan.mjs");
const app = express(), trials = new Map();
app.use(express.json());
app.use((req, _, next) => { req.user = {id: req.get("x-owner")}; next(); });
mountAdaptive(app, owner => trials.get(owner) || []);
app.use((error, req, res, next) => res.status(error.status || 500).json({error:error.message}));
const server = app.listen(0, "127.0.0.1");
await once(server, "listening");
after(() => { server.close(); db.close(); });
const day = 86400000, now = Date.now();
function create(owner) {
  run("INSERT INTO users (id) VALUES (?)", owner);
  trials.set(owner, []);
  return async (body, status=200, project="") => {
    const res = await fetch("http://127.0.0.1:"+server.address().port+"/api/adaptive"+(project ? "?project="+project : ""),{
      headers: {"x-owner":owner,"content-type":"application/json"},
      method: body ? "PUT" : "GET", body: body ? JSON.stringify(body) : undefined
    });
    const payload=await res.json();
    assert.equal(res.status,status,JSON.stringify(payload));
    return payload;
  };
}
function exercise(user, id, topic, opts={}) {
  const {at=now, correct=0, kind="original", hinted=0, learn=1, project=null, review=null, submitted="2"} = opts;
  run("INSERT INTO chats(id,user,title,project,created) VALUES(?,?,?,?,?)",id,user,topic,project,at);
  const message=Number(run("INSERT INTO messages(chat,role,body,can_learn) VALUES(?,?,?,?)",id,"user",topic,learn).lastInsertRowid);
  run(`INSERT INTO exercises(id,user,chat,message,topic,prompt,gold,submitted,correct,created,graded_at,practice_kind,review_of)
        VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)`,id,user,id,message,topic,topic,"1",submitted,correct,at,at,kind,review);
  if (submitted != null) run("INSERT INTO exercise_attempts VALUES(?,?,?,?,?,?,?,?,?,1)",
    id,user,kind,topic,submitted,correct?"correct":"wrong","答题记录",hinted,at);
}
function trial(id, skill, fields={}) {
  return { id, skill, chat:id, title:skill, artifact:"lab-"+id, status:"wrong", topic:skill, at: now, ...fields };
}

test("先巩固阻塞其他技能的概念；实验和练习共享预算，且不把待核对的预测计错",async()=>{
  const get = create("a");
  exercise("a","a1","双缝干涉");
  exercise("a","a2","位移");
  trials.get("a").push(trial("a3","振幅与光强",{at:now-day,reading:{offset:0.4}}),trial("a4","测点位置",{status:"pending"}));
  const plan=await get({revision:0,minutes:3});
  assert.equal(plan.items.length,1);
  assert.equal(plan.items[0].experiment,"a3");
  assert.deepEqual(plan.items[0].reading,{offset:0.4});
  assert.match(plan.items[0].reason,/基础/);
  assert.equal(plan.used,3);
  assert.equal(plan.backlog.length,3);
  const pending=plan.skills.find(s=>s.name==="测点位置");
  assert.equal(pending.wrong,0);
  assert.equal(pending.tried,0);
  assert.equal(pending.status,"待确认");
  assert.deepEqual(plan.skills.find(s=>s.name==="干涉与路径").prerequisites,["振幅与光强","光程差"]);
});

test("保留锁定任务，预算冲突不写入；撤销后不会重复执行，陈旧版本不能覆盖", async()=>{
  const get = create("b");
  exercise("b","b1","功与能",{at:now-day});
  exercise("b","b2","二次函数");
  const change={revision:0,minutes:2,goal:"二次函数",lock:{id:"b1",locked:true},requestId:"uuid1"};
  const response = await get(change);
  assert.equal(response.items[0].id,"b1");
  assert.equal(response.items[0].locked,true);
  assert.ok(response.changes.some(s=>s.includes("已锁定")));
  assert.deepEqual(await get(change),response);
  await get({...change,minutes:7},409);
  await get({revision:0,minutes:8},409);
  await get({revision:1,minutes:1},409);
  assert.equal((await get()).revision,1);
  const second = await get({revision:1,lock:{id:"b1",locked:false}});
  assert.equal(second.items[0].id,"b2");
  const undo={revision:2,undo:true};
  const last=await get(undo);
  assert.equal(last.canUndo,false);
  assert.equal(last.items[0].id,"b1");
  assert.equal((await get(undo)).revision,3);
  await get({revision:3,undo:true},409);
  assert.equal(row("SELECT count(*) n FROM exercise_attempts WHERE owner='b'").n,2);
});

test("重排遇到删除、暂停或私密消息不再展示来源，撤销也不能恢复隐藏证据", async()=>{
  const get=create("c"),other=create("d");
  run("INSERT INTO projects(id,user,name) VALUES('p','c','数学')");
  exercise("c","c1","导数",{project:"p"});
  exercise("c","c2","天文");
  exercise("c","c3","排序",{learn:0,project:"p"});
  await other(null,404,"p");
  await other({revision:0,lock:{id:"c1",locked:true}},404);
  assert.equal((await get()).items.length,2);
  const plan=await get({revision:0,lock:{id:"c1",locked:true}},200,"p");
  assert.equal(plan.items.length,1);
  assert.equal(plan.skills.length,1);
  await get({revision:1,minutes:5},200,"p");
  run("UPDATE chats SET deleted=1 WHERE id='c1'");
  const reverted=await get({revision:2,undo:true},200,"p");
  assert.deepEqual(reverted.items,[]);
  assert.deepEqual(reverted.skills,[]);
  assert.ok(!JSON.stringify(reverted).includes("导数"));
  assert.equal((await get()).revision,0);
  run("UPDATE users SET auto=0 WHERE id='c'");
  const disabled=await get();
  assert.equal(disabled.enabled,false);
  assert.equal(disabled.items.length+disabled.skills.length,0);
  await get({revision:0,minutes:4},409);
  run("UPDATE projects SET archived=1 WHERE id='p'");
  await get(null,404,"p");
  run("UPDATE chats SET project=NULL WHERE project='p'");
  run("DELETE FROM projects WHERE id='p'");
  assert.equal(row("SELECT 1 FROM adaptive_preferences WHERE scope='p'"),undefined);
});

test("提示、待确认、逾期迁移、独立作答、原题背诵有各自证据边界",async()=>{
  const get=create("e");
  exercise("e","e1","定积分",{at:now-3*day});
  exercise("e","e2","定积分",{at:now-day,correct:1,hinted:1,review:"e1",kind:"variant"});
  exercise("e","e3","概率",{correct:1});
  exercise("e","e4","压强",{correct:1});
  run("INSERT INTO step_entries(exercise,revision,part,request_id,answer,status,reason,at) VALUES('e4',1,'p1','r','9','wrong','误算',?)",now);
  run("UPDATE exercises SET review_due=? WHERE id='e1'",now-100);
  let plan=await get();
  assert.equal(plan.items[0].action,"transfer");
  assert.equal(plan.skills.find(s=>s.name==="积分与有向面积").hinted,1);
  assert.equal(plan.skills.find(s=>s.name==="概率与抽样").independent,1);
  assert.equal(plan.skills.find(s=>s.name==="液体压强").independent,0);
  exercise("e","e5","定积分",{at:now,correct:1,review:"e1",kind:"transfer"});
  run("UPDATE exercises SET review_due=?,verified_at=? WHERE id='e1'",now+day*7,now);
  plan=await get();
  assert.equal(plan.items.length,0);
  assert.equal(plan.skills.find(s=>s.name==="积分与有向面积").verified,1);
  run("UPDATE chats SET archived=1 WHERE id='e5'");
  assert.equal((await get()).skills.find(s=>s.name==="积分与有向面积").verified,0);
  run("UPDATE chats SET deleted=1 WHERE id='e1'");
  assert.equal((await get()).skills.some(s=>s.name==="积分与有向面积"),false);
});

test("目标日期改变优先级、校验日期与范围、尊重推迟和未提交练习",async()=>{
  const get=create("f");
  exercise("f","f1","空间位置关系",{at:now-day});
  exercise("f","f2","化学");
  exercise("f","f3","微积分");
  exercise("f","f4","微积分",{kind:"variant",review:"f3",correct:null,submitted:null});
  await get({revision:0,targetDate:"2027-02-29"},400);
  await get({revision:0,minutes:0},400);
  await get({revision:0,goal:"学".repeat(81)},400);
  const targetDate=new Date(now+day).toISOString().slice(0,10);
  let plan=await get({revision:0,minutes:2,targetDate,goal:"空间位置关系"});
  assert.ok(plan.daysLeft>=0 && plan.daysLeft<=2);
  assert.equal(plan.items[0].unfinished.chat,"f4");
  run("UPDATE exercises SET deferred_until=? WHERE id='f3'",now+day);
  plan=await get();
  assert.equal(plan.items[0].id,"f1");
  assert.match(plan.items[0].reason,/临近/);
});

test("优先定位首错而非沿用数值的后续步骤，单位错误不误记概念薄弱",async()=>{
  const get=create("g");
  exercise("g","g1","机械能");
  const parts=[
    {id:"length",prompt:"形变量",method:"balance"},
    {id:"energy",prompt:"势能",method:"energy"},
  ];
  run("UPDATE exercises SET plan=? WHERE id='g1'",JSON.stringify({parts}));
  for (const [n,part] of parts.entries())
    run("INSERT INTO step_entries(exercise,revision,part,request_id,answer,status,reason,at) VALUES('g1',?,?,?,?,?,?,?)",
      n+1,part.id,"answer-"+n,"9","wrong",n ? "结果不符" : "量纲或单位错误",now);
  const plan=await get();
  assert.equal(plan.skills.length,1);
  assert.equal(plan.skills[0].name,"单位换算");
  assert.equal(plan.items[0].skill,"单位换算");
  assert.equal(plan.skills[0].wrong,1);
});

test("延迟验证不提前推送、实验事件幂等、跨学科学习目标可调整优先次序",async()=>{
  const get=create("h");
  const old=trial("h1","双缝干涉",{status:"correct",due:now+day,verified:true});
  const due=trial("h2","滚动",{status:"correct",due:now-100,at:now-day});
  const recent=trial("h3","导数与变化率");
  trials.get("h").push(old,old,due,recent);
  let plan=await get({minutes:3,revision:0,goal:"明天数学考试"});
  assert.equal(plan.items[0].experiment,"h3");
  assert.equal(plan.skills.find(s=>s.experiment==="h1").tried,1);
  assert.equal(plan.skills.find(s=>s.experiment==="h1").verified,1);
  assert.equal(plan.items.length+plan.backlog.length,2);
  plan=await get({revision:1,goal:"本周专项复习物理"});
  assert.equal(plan.items[0].experiment,"h2");
  assert.equal(plan.items[0].action,"transfer");
  assert.equal(plan.skills.find(s=>s.experiment==="h2").status,"复习到期");
  trials.get("h").length=0;
  plan=await get();
  assert.deepEqual(plan.items,[]);
  assert.deepEqual(plan.skills,[]);
  assert.deepEqual(plan.changes,["已更新学习目标"]);
});

test("同一图解只安排最新一次，保留历史证据计数；次日重新按目标排序",async()=>{
  const get=create("i");
  const latest=trial("i3","光电效应",{artifact:"lab",status:"correct",verified:true,due:now+day});
  const prior=trial("i2","光电效应",{artifact:"lab",at:now-day});
  trials.get("i").push(latest,prior,trial("i1","概率"),trial("i0","酸碱中和"));
  let plan=await get({revision:0,minutes:3,goal:"化学复习"});
  assert.equal(plan.items[0].experiment,"i0");
  assert.equal(plan.backlog.length,1);
  const skill=plan.skills.find(s=>s.name==="光电效应");
  assert.equal(skill.independent,1);
  assert.equal(skill.wrong,1);
  assert.equal(skill.verified,1);
  assert.equal(skill.status,"延迟迁移通过");
  plan=await get({revision:1,lock:{id:"experiment:i1",locked:true}});
  assert.equal(plan.items[0].experiment,"i1");
  run("UPDATE adaptive_preferences SET settings=json_set(settings,'$.locks[0].day','yesterday') WHERE owner='i'");
  plan=await get();
  assert.equal(plan.items[0].experiment,"i0");
  assert.equal(plan.items[0].locked,false);
});

test("同一张双面板图解按实验类型分别安排，重做一项不影响另一项的锁定和回放", async () => {
  const get = create("panels");
  const common = { artifact: "light", title: "光的波粒二象性" };
  const slit = trial("slit", "双缝干涉", {
    ...common, kind: "double_slit", reading: { values: { panel: 1 } }, at: now - day,
  });
  const photo = trial("photo", "光电效应", {
    ...common, kind: "photoelectric", reading: { values: { panel: 2 } },
  });
  const history = trials.get("panels");
  history.push(photo, slit, { ...slit, id: "earlier", at: now - 2 * day });
  const plan = await get();
  assert.deepEqual(plan.items.map(t => t.experiment), ["photo", "slit"]);
  assert.deepEqual(plan.items.map(t => t.reading), [photo.reading, slit.reading]);
  assert.deepEqual(plan.items.map(t => t.kind), ["photoelectric", "double_slit"]);
  assert.match(plan.items[0].topic, /光电效应/);
  assert.match(plan.items[1].topic, /双缝干涉/);
  assert.equal(plan.skills.find(s => s.experiment === "slit").wrong, 2);
  const lock = { id: "experiment:slit", locked: true };
  const pinned = await get({ revision: 0, minutes: 3, lock });
  assert.deepEqual(await get({ revision: 1, lock }), pinned);
  assert.equal(pinned.items[0].experiment, "slit");
  assert.equal(pinned.backlog[0].experiment, "photo");

  history.unshift({ ...photo, id: "retry", status: "correct", due: now + day });
  const afterRetry = await get();
  assert.deepEqual(afterRetry.items, pinned.items);
  assert.deepEqual(afterRetry.backlog, []);
  const restored = await get({ revision: 1, undo: true });
  assert.equal(restored.items[0].locked, false);
  assert.deepEqual(restored.items.map(t => t.experiment), ["slit"]);
});

test("计划编辑独立校验，空改动不消耗撤销记录，已失效的锁定不能被重放", async () => {
  const get = create("revisions");
  const history = trials.get("revisions");
  history.push(trial("one", "截面"));
  const first = await get({ revision: 0, minutes: 12, targetDate: "2028-02-29" });
  const same = await get({ revision: 1, minutes: 12, targetDate: "2028-02-29", goal: " " });
  assert.deepEqual(same, first);
  await get({ revision: 1, undo: true, minutes: 12 }, 400);
  await get({ revision: 1, unknown: true }, 400);
  const lock = { id: "experiment:one", locked: true };
  await get({ revision: 1, minutes: 1, lock }, 409);
  assert.deepEqual(await get(), first);
  history.length = 0;
  await get({ revision: 1, lock }, 404);
  const afterUndo = await get({ revision: 1, undo: true });
  assert.equal(afterUndo.minutes, 15);
  assert.equal(afterUndo.targetDate, "");
  assert.deepEqual(afterUndo.items, []);
});

test("跨周学习日只预排有记录的任务，未到期不提前复测，休息日可以手动固定", async () => {
  const get = create("weekly");
  const today = new Date(now).getDay();
  const tomorrow = (today + 1) % 7;
  exercise("weekly", "ready", "二次函数");
  const later = new Date(now);
  later.setDate(later.getDate() + 7);
  trials.get("weekly").push(trial("light", "光电效应", { status: "correct", due: later.getTime() }));
  for (const weekdays of [[], [8], [0, 0], [2.5]]) await get({revision:0,weekdays}, 400);
  const plan = await get({revision:0,weekdays:[tomorrow],minutes:3});
  assert.equal(plan.rest, true);
  assert.equal(plan.items.length, 0);
  assert.equal(plan.schedule.length, 14);
  assert.deepEqual(plan.schedule[1].tasks, ["二次函数"]);
  assert.deepEqual(plan.schedule[8].tasks, ["光电效应"]);
  assert.equal(plan.schedule.filter(d=>d.tasks.length).length,2);
  assert.ok(plan.schedule.every(d=>d.minutes<=3));
  assert.ok(plan.changes.some(c=>c.includes("学习日")));
  const fixed = await get({revision:1,lock:{id:"ready",locked:true}});
  assert.deepEqual(fixed.schedule[0].tasks,["二次函数"]);
  assert.deepEqual(fixed.schedule[1].tasks,[]);
  const reset = await get({revision:2,undo:true});
  assert.deepEqual(reset.schedule,plan.schedule);
  run("UPDATE chats SET archived=1 WHERE id='ready'");
  assert.deepEqual((await get()).schedule[1].tasks,[]);
});

test("成长报告严格使用可见作答，区分待确认、原题重做、提示和独立完成", async () => {
  const get=create("growth");
  exercise("growth","first","定积分",{at:now-9*day});
  exercise("growth","repeat","定积分",{kind:"repeat",review:"first",correct:1});
  exercise("growth","revise","定积分",{kind:"variant",review:"first",correct:1,hinted:1});
  exercise("growth","private","保密题",{learn:0});
  exercise("growth","future","未来题",{at:now+day});
  trials.get("growth").push(trial("a","光电效应",{status:"correct",verified:true,due:now+day,reading:{values:{panel:2}}}),
    trial("b","双缝",{status:"pending"}));
  const result = await get();
  assert.equal(result.report.today.checked,2);
  assert.equal(result.report.daily.length,14);
  assert.equal(result.report.daily.at(-1).checked,2);
  assert.equal(result.report.daily.reduce((sum,d) => sum+d.checked,0),3);
  assert.equal(result.report.today.pending,1);
  assert.equal(result.report.today.independent,1);
  assert.equal(result.report.today.verified,1);
  assert.equal(result.report.previous.checked,1);
  assert.equal(result.report.previous.correct,0);
  assert.equal(result.report.current.days,1);
  assert.equal(result.skills.find(s=>s.name==="光电效应").history[0].reading.values.panel,2);
  assert.ok(!JSON.stringify(result).includes("保密题"));
  run("UPDATE users SET auto=0 WHERE id='growth'");
  assert.equal((await get()).report,undefined);
});

test("跨周独立订正基于同一题或同一实验面板，重复答对不多计", async () => {
  const get=create("corrections");
  exercise("corrections","x0","抛体",{at:now-10*day});
  exercise("corrections","x1","抛体",{at:now-day,kind:"variant",review:"x0",correct:1,hinted:1});
  exercise("corrections","x2","抛体",{at:now-1,kind:"variant",review:"x0",correct:1});
  exercise("corrections","x3","抛体",{at:now,kind:"variant",review:"x0",correct:1});
  trials.get("corrections").push(
    trial("photo","光电效应",{artifact:"shared",kind:"photoelectric",status:"correct"}),
    trial("slit","双缝干涉",{artifact:"shared",kind:"double_slit",at:now-2*day}),
  );
  assert.equal((await get()).report.current.corrected,1);
  trials.get("corrections").unshift(trial("slit2","双缝干涉",{artifact:"shared",kind:"double_slit",status:"correct"}));
  assert.equal((await get()).report.current.corrected,2);
  run("UPDATE chats SET deleted=1 WHERE id='x0'");
  assert.equal((await get()).report.current.corrected,1);
});
