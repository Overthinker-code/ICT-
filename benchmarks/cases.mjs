import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import assert from "node:assert/strict";

const source = readFileSync(new URL("./problems.txt", import.meta.url), "utf8");
export const corpusVersion = createHash("sha256").update(source).digest("hex");
const subjects = { M: "数学", P: "物理", X: "跨学科" };
const held = new Set(["M07","M08","M09","P07","P08","P09","X05","X06"]);
export const styles = ["formal","casual","challenge"];

export function parseCases(text) {
  const questions = [], families = new Map(), prompts = new Set();
  let family, topic;
  for (const line of text.trim().split(/\r?\n/)) {
    if (line.startsWith("# ")) {
      const heading = /^# ([MPX]\d\d) (.+)$/.exec(line);
      assert(heading, "题族标题无效");
      [,family,topic] = heading;
      assert(!families.has(family), "重复题族");
      families.set(family, 0);
      continue;
    }
    assert(family, "题目缺少所属题族");
    const parts = line.split("|").map(value=>value.trim());
    assert(parts.length===5 && parts.every(Boolean) && ["文","图"].includes(parts[0]), "缺题干、参考答案或展示要求");
    const i = families.get(family) + 1;
    families.set(family, i);
    const id = family + "-" + i;
    for (const query of parts.slice(1,4)) {
      const key = query.normalize("NFKC").replace(/[\s\p{P}]/gu,"");
      assert(!prompts.has(key), "重复问法 " + id);
      prompts.add(key);
    }
    questions.push({ id,family,topic,subject:subjects[family[0]],visual:parts[0]==="图",
      split:held.has(family)?"holdout":"dev", queries:parts.slice(1,4),reference:parts[4] });
  }
  for (const [prefix,n] of [["M",9],["P",9],["X",6]]) {
    for(let i=1;i<=n;i++) assert.equal(families.get(prefix+String(i).padStart(2,"0")),5);
  }
  assert.equal(families.size,24);
  return questions;
}

export const questions=parseCases(source);
export function select({ split="dev", style="all", id }={}) {
  assert(["dev","holdout","all"].includes(split), "请选择 dev、holdout 或 all");
  assert(style==="all" || styles.includes(style), "问法需为 formal、casual、challenge 或 all");
  const rows = questions.filter(q=>(split==="all" || q.split===split) &&
    (!id || q.id===id || q.family===id)).flatMap(({queries,...q})=>queries.map((query,i)=>({
      ...q,query,style:styles[i],
    }))).filter(q=>style==="all" || style===q.style);
  assert(rows.length>0, "该分组没有匹配题目");
  return rows;
}
