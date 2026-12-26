// Isolated system-level screen. No outbound model access, no production store.
// node benchmarks/scene-transfer.mjs dev|blind|lock20 [--summary|--json] [--revision=<commit>|--browser]
// The optional browser check needs the current npm run build, Playwright
// and Chrome (or WEBKIT=1). Full JSON includes prompts; only expose blind
// results via --summary until all product changes under test are frozen.
//
// Each row is [subject, prompt, title regex or null, evidence regexes].
// D17 is the positive control from verify-scene-look. All other prompts were
// checked against commit 0cb225d for exact duplication. Null means the user
// asked for no visual. A fallback is NOT a successful answer to that request.
// A title match measures routing, not completeness. 'candidate' additionally
// requires a finished reply, anchors in its prose, and no detected structural
// or verification error. Manually check the actual task, visual fidelity, and
// calculations. An anchor can miss a valid synonym or match incidental text.
// 'checked' counts explicit verification responses, separate from readbacks.
// Frozen SHA-256 (dev, blind, lock20). All three have now been opened;
// future scores are regressions, not new blind runs.
// 120fc5b17c90bcb152c24b051141a0b0d117700b6c93f80661831da39cf3be41
// 5905aa8833845598d75fb937d769aa566ddee9c3bf4a94842650a90e6613baf8
// 25f6ce95a5c7385ebed3b46d4a6514df76ffddd27e9eef69a3d5ab7ec338aef6
import { readFile } from "node:fs/promises";
import { measure, offline } from "./measure.mjs";
const [split,...args]=process.argv.slice(2);
if(!["dev","blind","lock20"].includes(split)) throw Error("Choose dev, blind or lock20.");
const cases=JSON.parse(await readFile(new URL("./scene-transfer-"+split+".json",import.meta.url)));
const revision=args.find(k=>k.startsWith("--revision="))?.slice(11);
if(revision && !/^[0-9a-f]{7,40}$/.test(revision))throw Error("Use a commit ID.");
const group=revision?"B":"C";
const json=args.includes("--json");
const canon=s=>s.replace(/\(#canvas-[a-z0-9-]+\)/giu,"").normalize("NFKC").replace(/[、，]/gu,",").replace(/[−–]/gu,"-").replace(/[\s*$]/gu,"");
const matches=(text,re)=>new RegExp(re.replace(/(?<=\d)\.(?=\d)/g,"\\."),"iu").test(canon(text));
function validate(bank) {
  const seen=new Set();
  for (const [subject,prompt,expected,anchors] of bank) {
    if(!prompt || seen.has(canon(prompt)) || !anchors?.length || (subject==="negative")!==(expected===null))
      throw Error("Invalid or repeated case in "+split);
    seen.add(canon(prompt));
    for(const rule of [expected,...anchors])if(rule)new RegExp(rule,"iu");
  }
}
validate(cases);
async function run(url,[subject,prompt,expected,anchors],i) {
  const result={id:split[0].toUpperCase()+String(i+1).padStart(2,"0"),subject,prompt,expected,scenes:[]};
  try {
    const r=await measure(url,group,prompt,25000,true,async (artifacts,api)=>{
      for (const {id} of artifacts) {
        const path="artifacts/"+id, s=await api(path);
        const scene={title:s.title,server:s.server,tool:s.tool,parameters:s.parameterKeys?.length||0,
          html:typeof s.html==="string"&&s.html.length>100 && /<(canvas|script|svg|input|button|table)\b/i.test(s.html),
          verification:"unavailable"};
        result.scenes.push(scene);
        if(s.canVerify){
          const c=await api(path+"/check",{values:s.defaults,measurements:{invented:12345}});
          const reading=c.reading?.measurements;
          if (!reading || Object.hasOwn(reading,"invented") || c.verification?.ok===false) scene.verification="failed";
          else scene.verification=c.verification?.checked?"checked":"readback-only";
        }
      }
    });
    const selected=result.scenes.filter(s=>expected && matches(s.title,expected));
    const route=expected?selected.length>0:!result.scenes.length;
    const missing=anchors.filter(a=>!matches(r.answer,a));
    const outcome=r.outcome;
    const issue=!expected && !route?"unwanted":outcome!=="done"?outcome:!route?(result.scenes.length?"off-topic":"absent"):
      selected.some(s=>!s.html)?"no-html":selected.some(s=>s.verification==="failed")?"check-failed":
      missing.length?"inspect":"candidate";
    return {...result,route,missing,outcome,issue,answer:r.answer,ms:r.totalMs};
  }catch(e){
    return {...result,issue:"error",error:e.message};
  }
}
let browser;
if(revision && args.includes("--browser"))throw Error("Browser replay requires working dist/.");
const rows=await offline(group,async url=>{
  const out=[];
  for(let i=0;i<cases.length;i+=3)out.push(...await Promise.all(cases.slice(i,i+3).map((c,j)=>run(url,c,i+j))));
  if(args.includes("--browser"))browser=await (await import("./scene-transfer-browser.mjs")).inspectPages(url,out);
  return out;
},revision);
function summarize(rows) {
  const ordinary=rows.filter(x=>x.expected), negatives=rows.filter(x=>!x.expected);
  const count=(group,test)=>group.filter(test).length;
  const scenes=rows.flatMap(r=>r.scenes);
  return {browser,visual:ordinary.length,generated:count(ordinary,r=>r.scenes.length>0),
    matched:count(ordinary,r=>r.route),candidate:count(ordinary,r=>r.issue==="candidate"),
    negative:negatives.length,noUnwanted:count(negatives,r=>r.route),
    negativeCandidate:count(negatives,r=>r.issue==="candidate"),
    artifacts:scenes.length,checked:count(scenes,s=>s.verification==="checked"),
    readbackOnly:count(scenes,s=>s.verification==="readback-only"),
    notCheckable:count(scenes,s=>s.verification==="unavailable"),
    issues:Object.fromEntries(Object.entries(Object.groupBy(rows,r=>r.issue)).map(([k,v])=>[k,v.length]))};
}
const summary=summarize(rows);
if(args.includes("--summary")) console.log(JSON.stringify({revision:revision||"working",split,summary}));
else if(json) console.log(JSON.stringify({revision:revision||"working",split,summary,rows}));
else{
  for(const r of rows)console.log(r.id,r.issue,r.scenes.map(s=>s.title).join("/"),r.missing?.join("·")||r.error||"");
  console.log(summary);
}
if(summary.issues.error || rows.some(r=>r.scenes.some(s=>s.verification==="failed")) || browser?.failures.length)process.exitCode=1;
