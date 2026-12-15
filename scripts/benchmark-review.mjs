import { readFile, writeFile } from "node:fs/promises";
import { blind, assess } from "../benchmarks/grading.mjs";

const load = async file => (await readFile(file,"utf8")).split(/\r?\n/).filter(Boolean).map(line => JSON.parse(line));
const save = (file, rows) => writeFile(file,rows.map(row => JSON.stringify(row)+"\n").join(""),{flag:"wx",mode:0o600});
const [action, path, ...input] = process.argv.slice(2);
if (action === "prepare" && path && input.length) {
  const {keys,reviews} = blind(await Promise.all(input.map(load)));
  await save(path+".key.jsonl",keys);
  await save(path+".review.jsonl",reviews);
  console.log("共 "+keys.length+" 条请求，待盲评 "+reviews.length+" 条。仅将 .review.jsonl 交予评阅人。");
} else if (action === "score" && path && input.length === 1) {
  console.log(JSON.stringify(assess(await load(path),await load(input[0])),null,2));
} else {
  throw Error("prepare 输出前缀 结果文件... 或 score 答案键 评阅文件");
}
