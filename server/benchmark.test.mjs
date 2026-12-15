import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { once } from "node:events";
import { select, parseCases, corpusVersion, questions, styles } from "../benchmarks/cases.mjs";
import { measure, observe, preference, textOnly } from "../benchmarks/measure.mjs";
import { summary } from "../benchmarks/summary.mjs";
import { assess, blind } from "../benchmarks/grading.mjs";

test("120 道题按题族隔离，正式、口语、辨误问法完整且不重复", () => {
  const dev = select(), holdout = select({ split:"holdout" });
  assert.equal(dev.length,240);
  assert.equal(holdout.length,120);
  assert.equal(new Set(questions.map(q => q.id)).size,120);
  const families = new Set(dev.map(r => r.family));
  assert.ok(holdout.every(r => !families.has(r.family)));
  assert.deepEqual(["数学","物理","跨学科"].map(subject => questions.filter(q => q.subject === subject).length),[45,45,30]);
  assert.equal(select({ style:"casual",id:"M01" }).length,5);
  assert.throws(() => select({ id:"M07" }));
  const text = readFileSync(new URL("../benchmarks/problems.txt",import.meta.url),"utf8");
  assert.throws(() => parseCases(text.replace(dev[1].query,dev[0].query)),/重复问法/);
  assert.throws(() => parseCases(text.replace(dev[0].reference,"")),/参考答案/);
});

const done = (body, titles=[]) => ({
  type:"done", result:{messages:[{body, artifacts:titles.map(title => ({title})), run:{status:"done"}}]},
});

test("计时只读取可见正文和可用图解，排除思考、空白及其他工具", () => {
  let now = 0;
  const tracker = observe(() => now);
  tracker.emit({type:"reasoning"});
  tracker.emit({type:"text",text:" "});
  tracker.emit({type:"tool-end",view:{}});
  now=7;
  tracker.emit({type:"tool-end",view:{},details:{artifact:"1"}});
  now=11;
  tracker.emit({type:"text",text:"正文"});
  now=17;
  tracker.emit(done("正文",["图"]));
  const r=tracker.finish();
  assert.deepEqual([r.firstMs,r.canvasMs,r.totalMs],[11,7,17]);
  const late = observe(() => 42);
  late.emit(done("结束时才到",["图"]));
  const missing = observe(() => 8);
  missing.emit(done("当前尚未连接云端模型"));
  const report = summary([r,late.finish(),missing.finish(),{outcome:"timeout"}]);
  assert.deepEqual(report.outcomes,{done:2,unsupported:1,timeout:1});
  assert.deepEqual(report.doneLatencyMs.first,{n:2,p50:11,p95:42});
  assert.deepEqual(report.atCompletionOnly,{text:1,canvas:1});
  assert.throws(() => observe(() => 1).finish(),/输出中断/);
});

test("A 只发原题，B/C 关闭记忆，D 在独立访客中写入一次偏好", async t => {
  const calls=[];
  let user=0;
  const service=createServer(async (req,res) => {
    let data="";
    for await (const chunk of req) data+=chunk;
    calls.push({route:req.url,cookie:req.headers.cookie,body:data && JSON.parse(data)});
    if (req.url==="/api/boot") {
      res.setHeader("set-cookie","session="+(++user)+"; Path=/");
      res.end(JSON.stringify({provider:"offline",supportsEffort:false}));
    } else if (req.url==="/api/memory") {
      res.end("{}");
    } else if (req.url==="/api/chat") {
      res.write('{"type":"text","text":"');
      res.end('正文"}\n'+JSON.stringify(done("正文")));
    } else if (req.url==="/v1/chat/completions") {
      res.end('data: {"choices":[{"delta":{"content":"正文"},"finish_reason":"stop"}]}\n\n');
    } else {
      res.writeHead(404).end();
    }
  });
  service.listen(0,"127.0.0.1");
  await once(service,"listening");
  t.after(() => service.close());
  const url = "http://127.0.0.1:"+service.address().port;
  const a = await textOnly(url,"test","问题",3000,"none");
  assert.equal(a.outcome,"done");
  assert.deepEqual(calls[0].body.messages,[{role:"user",content:"问题"}]);
  for(const group of ["B","C","D"]) assert.equal((await measure(url,group,"问题",3000,true)).answer,"正文");
  const chats = calls.filter(c => c.route==="/api/chat");
  assert.deepEqual(chats.map(c => c.body.useMemory),[false,false,true]);
  assert.deepEqual(chats.map(c => c.cookie),["session=1","session=2","session=3"]);
  const saved = calls.filter(c => c.route==="/api/memory");
  assert.equal(saved.length,1);
  assert.equal(saved[0].body.text,preference);
  assert.equal(saved[0].cookie,chats[2].cookie);
});

test("盲评隐藏分组，缺答和未评仍保留分母，拒绝不同题组或重复的评分", () => {
  const rows = styles.map(style => ({
    id:"P05-1",style,split:"dev",round:1,revision:"test",group:"B",corpusVersion,
    outcome:"done",answer:"[看图](#canvas-abcdef-v1) 结果",titles:["双缝"],
  }));
  const c = rows.map(r => ({...r,group:"C"}));
  c[2].outcome="unsupported";
  const {keys,reviews} = blind([rows,c]);
  assert.equal(reviews.length,5);
  assert.ok(reviews.every(r => !("group" in r) && !r.answer.includes("abcdef")));
  assert.equal(assess(keys,reviews).C.ungraded,2);
  reviews.forEach(r => r.correct=2);
  const final = assess(keys,reviews);
  assert.equal(final.B.allStyles.correct,1);
  assert.equal(final.C.allStyles.correct,0);
  assert.equal(final.C.failed,1);
  assert.equal(final.C.total,3);
  assert.equal(final.C.criteria.visual.mean,null);
  assert.throws(() => blind([rows,c.slice(1)]),/必须配对/);
  assert.throws(() => assess(keys,[reviews[0],reviews[0]]),/重复/);
  reviews[0].correct=3;
  assert.throws(() => assess(keys,reviews),/评分/);
});
