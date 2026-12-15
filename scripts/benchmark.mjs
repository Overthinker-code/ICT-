import { parseArgs } from "node:util";
import { execFileSync } from "node:child_process";
import { open } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { select,corpusVersion } from "../benchmarks/cases.mjs";
import { offline,measure,textOnly,baseline } from "../benchmarks/measure.mjs";
import { summary } from "../benchmarks/summary.mjs";

const {values:o}=parseArgs({options:Object.fromEntries([
  ...["group","split","style","id","timeout","repeat","url","revision","out","model","effort"].map(s=>[s,{type:"string"}]),
  ...["help","live","release"].map(s=>[s,{type:"boolean"}])
])});
if(o.help){
  console.log("node scripts/benchmark.mjs --group B|C|D --split dev --style formal --out results.jsonl\n可选 --id M01-1 --timeout 60000 --repeat 1。保留集另加 --release。A 组及外部实验服务须显式传 --live --url，详见 benchmarks/README.md。");
  process.exit(0);
}
const group=o.group||"B";
const timeout=Number(o.timeout??"60000"), repeat=Number(o.repeat??"1");
if(!["A","B","C","D"].includes(group)||!Number.isInteger(timeout)||timeout<1||timeout>600000||
   !Number.isInteger(repeat)||repeat<1||repeat>20) throw Error("分组或时限、重复次数无效");
if(o.split && o.split!=="dev" && !o.release) throw Error("保留集仅限冻结后运行，请显式传入 --release");
if(Boolean(o.live)!==Boolean(o.url)||o.url && !/^http:\/\/127\.0\.0\.1:[1-9]\d{0,4}$/.test(o.url))
  throw Error("--live 须搭配 http://127.0.0.1:端口 形式的隔离服务地址");
if(o.live && !o.revision)throw Error("请标明实验服务版本 --revision");
if(group==="A" && (!o.live||!o.model))throw Error("A 组需要显式指定兼容服务及模型");
if(group!=="A" && (o.effort||o.model))throw Error("B/C/D 从服务读取模型和档位");
if(o.live && !o.out)throw Error("外部实验须以 --out 保存结果");
const rows=select(o);
const git=(...args)=>execFileSync("git",args,{cwd:fileURLToPath(new URL("..",import.meta.url))}).toString().trim();
const revision=o.live?o.revision:group==="B"?git("rev-parse",baseline):
  git("rev-parse","HEAD")+(git("status","--porcelain","--","server","shared","labs","physics-mcp","math-mcp","runtime","*.mjs","package-lock.json")?"+dirty":"");
const file=o.out?await open(o.out,"wx",0o600):null;
const results=[];
async function run(url){
  for(let round=1;round<=repeat;round++){
    for(const p of rows){
      const row={group,revision,corpusVersion,round,id:p.id,style:p.style,split:p.split,visual:p.visual,subject:p.subject};
      const t=performance.now();
      try{
        Object.assign(row,group==="A"?await textOnly(url,o.model,p.query,timeout,o.effort??"none"):
          await measure(url,group,p.query,timeout,!o.live));
      }catch(e){
        row.outcome=e.name==="TimeoutError"?"timeout":"error";
        row.failure=/^HTTP \d+$/.test(e.message)?e.message:e.name;
      }
      row.wallMs=Math.round(performance.now()-t);
      if(file)await file.write(JSON.stringify(row)+"\n");
      results.push(row);
    }
  }
}
try{
  if(o.live)await run(o.url);else await offline(group,run);
}finally{
  await file?.close();
}
console.log(JSON.stringify({group,revision,corpusVersion,all:summary(results),
  subjects:Object.fromEntries(["数学","物理","跨学科"].map(s=>[s,summary(results.filter(r=>r.subject===s))]))},null,2));
if(results.some(r=>["error","timeout"].includes(r.outcome)))process.exitCode=1;
