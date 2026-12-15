import assert from "node:assert/strict";
import { randomInt, randomUUID } from "node:crypto";
import { select, corpusVersion } from "./cases.mjs";

const prompts = new Map(select({ split: "all" }).map(q => [q.id + "/" + q.style, q]));
const key = row => [row.id, row.style, row.round].join("/");
export const criteria = ["correct", "reasoning", "relevance", "visual", "interaction", "preference"];

// Only the organizer receives the key. The reviewer sees the question, reference and learner-facing output.
export function blind(runs) {
  const keys = [], reviews = [], groups = new Set();
  let expected;
  for (const rows of runs) {
    assert(rows.length, "空的测评文件");
    const {group, revision} = rows[0];
    assert(["A","B","C","D"].includes(group) && !groups.has(group), "组别重复或无效");
    groups.add(group);
    const seen = new Set();
    for (const row of rows) {
      assert(row.group === group && row.revision === revision && row.corpusVersion === corpusVersion, "版本或分组不一致");
      const item = prompts.get(row.id + "/" + row.style);
      assert(item && item.split === row.split && Number.isInteger(row.round) && row.round >= 1, "题目或轮次错误");
      assert(!seen.has(key(row)), "重复题目或轮次");
      seen.add(key(row));
      const token = randomUUID();
      keys.push({token, group, revision, id:row.id, style:row.style, round:row.round, outcome:row.outcome});
      if (row.outcome !== "done") continue;
      reviews.push({
        token, question:item.query, reference:item.reference, suggestScene:item.visual,
        answer:row.answer.replaceAll(/#canvas-[\w-]+/g, "#canvas"),
        titles:row.titles,
        ...Object.fromEntries(criteria.map(name => [name,null])), notes:"",
      });
    }
    expected ??= seen;
    assert.deepEqual(seen, expected, "各组题目、问法、轮次必须配对");
  }
  for (let i = reviews.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [reviews[j],reviews[i]] = [reviews[i],reviews[j]];
  }
  return {keys, reviews};
}

// Unreviewed answers remain unknown. Failed requests stay in the full denominator.
export function assess(keys, reviews) {
  const byToken = new Map(keys.map(k => [k.token,k]));
  assert.equal(byToken.size, keys.length, "答案键重复");
  const marks = new Map();
  for (const review of reviews) {
    assert(byToken.get(review.token)?.outcome === "done" && !marks.has(review.token), "未知或重复的评阅编号");
    for (const field of criteria) {
      assert([0,1,2,null].includes(review[field]), "评分必须是 0、1、2 或 null");
    }
    if (criteria.some(c => review[c] === 0)) assert(review.notes?.trim(), "零分请标明问题");
    marks.set(review.token,review);
  }
  const report = {};
  for (const [group, rows] of Object.entries(Object.groupBy(keys,k => k.group))) {
    const submitted = rows.map(r => marks.get(r.token)).filter(Boolean);
    const allScores = {};
    for (const field of criteria) {
      const scores = submitted.map(s => s[field]).filter(Number.isInteger);
      allScores[field] = {
        n:scores.length, zero:scores.filter(n => n === 0).length,
        mean:scores.length ? +(scores.reduce((a,b) => a+b,0) / scores.length).toFixed(3) : null,
      };
    }
    const fullyCorrect = row => marks.get(row.token)?.correct === 2;
    const byProblem = Object.values(Object.groupBy(rows,r => r.id));
    const triples = byProblem.filter(items => new Set(items.map(r => r.style)).size === 3);
    report[group] = {
      revision:rows[0].revision, total:rows.length,
      failed:rows.filter(r => r.outcome !== "done").length,
      ungraded:rows.filter(r => r.outcome === "done" && marks.get(r.token)?.correct == null).length,
      correct:rows.filter(fullyCorrect).length,
      allStyles:{ eligible:triples.length, correct:triples.filter(items => items.every(fullyCorrect)).length },
      criteria:allScores,
    };
  }
  return report;
}
