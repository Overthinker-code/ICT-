import assert from "node:assert/strict";
import test from "node:test";
import { practiceSuggestion, protectReviewRetry, withoutSuggestion } from "./review-prompt.mjs";

const tip = "先判断初速度的方向，再列式。";
const item = { source:"exercise", id:"e", chat:"c", project:"p", practicePrompt:tip };
const data = {
  user:{ auto:1 }, attempts:[{ id:"e", chat:"c" }], reviewCounts:{ total:1 },
  chats:[{ id:"c", project:"p", mistakes:1 }], projects:[{ id:"p" }],
};

test("个性化练习只接受有效练习来源的单行有界提示", () => {
  assert.equal(practiceSuggestion(item,data,true),tip);
  assert.equal(practiceSuggestion(item,{ ...data, attempts:[] },true),tip);
  assert.equal(practiceSuggestion({ ...item, practicePrompt:"题".repeat(160) },data,true).length,160);
  for (const bad of [undefined, null, 42, [], {}, "  ", "题".repeat(161), "第一行\n第二行", "\u0000"]) {
    assert.equal(practiceSuggestion({ ...item, practicePrompt:bad },data,true),"");
  }
  for (const bad of [{ id:null },{ source:"experiment" },{ recycled:1 },{ chat:"x" },{ project:"other" }]) {
    assert.equal(practiceSuggestion({ ...item, ...bad },data,true),"");
  }
});

test("关闭自动记忆或本轮停用、无记录、失效课题与旧会话均不附加提示", () => {
  assert.equal(practiceSuggestion(item,data,false),"");
  assert.equal(practiceSuggestion(item,null,true),"");
  for (const bad of [
    { user:{auto:false} }, { user:{auto:0} }, { user:{auto:"0"} },
    { chats:[{ ...data.chats[0], mistakes:0 }] }, { chats:[] }, { projects:[] },
    { chats:[{ ...data.chats[0], deleted:1 }] }, { chats:[{ ...data.chats[0], archived:1 }] },
    { projects:[{ id:"p", archived:1 }] }, { projects:[{ id:"p", deleted:1 }] },
  ]) assert.equal(practiceSuggestion(item,{ ...data, ...bad },true),"");
});

test("存草稿和取消关联仅移除自动附加原句，保留学生编辑的内容", () => {
  const base = "围绕「物理」出一道题。";
  const own = " 请保留我的单位。";
  assert.equal(withoutSuggestion(base+" "+tip+own,tip),base+own);
  assert.equal(withoutSuggestion(tip+own,tip),own);
  assert.equal(withoutSuggestion(base+own,tip),base+own);
  assert.equal(withoutSuggestion(base+own,undefined),base+own);
});

test("失去授权后的待确认消息只保留查询编号和可编辑草稿，不重发原题、笔记和个性化提示", () => {
  const text = "我想自己试。 " + tip;
  const pending = {
    request:{ requestId:"test-request-id-0", chat:null, query:text, useMemory:true, reviewOf:"e" },
    draft:{ text, items:[{ id:"file" }], reviewOrigin:{ ...item, note:"不再使用的笔记" } },
    draftKey:"me/home",
  };
  assert.equal(protectReviewRetry(pending,data,true),pending);
  const checked = protectReviewRetry(pending,{ ...data, user:{ auto:0 } },true);
  assert.equal(checked.lookupOnly,true);
  assert.equal(checked.request.requestId,pending.request.requestId);
  assert.equal(checked.request.useMemory,false);
  assert.equal(checked.draft.text,"我想自己试。");
  assert.deepEqual(checked.draft.items,pending.draft.items);
  assert.equal(checked.draft.reviewOrigin,null);
  assert.doesNotMatch(JSON.stringify(checked),/初速度|不再使用的笔记|reviewOf/);
  assert.equal(protectReviewRetry(checked,data,true),checked);
  assert.deepEqual(protectReviewRetry(pending,data,false),checked);
  assert.deepEqual(protectReviewRetry(pending,{ ...data, chats:[] },true),checked);
  const plain = { request:{ query:"普通问题" }, draft:{ text:"普通问题" } };
  assert.equal(protectReviewRetry(plain,data,false),plain);
});
