import { once } from "node:events";
import { spawn, execFileSync } from "node:child_process";
import { mkdtemp, rm, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { createServer } from "node:net";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../",import.meta.url));
export const baseline = "0fff0e6";
export const preference = "我希望先用身边的具体例子说明，再推导公式，最后给一个可以自己检查的步骤。";

export async function offline(group, run, revision = baseline) {
  const dir = await mkdtemp(join(tmpdir(),"huiyu-eval-"));
  let child;
  try {
    let cwd = root;
    if (group==="B") {
      cwd = dir;
      const bundle = execFileSync("git",["archive",revision],{cwd:root,maxBuffer:64*1024*1024});
      execFileSync("tar",["-xf","-"],{cwd,input:bundle});
      await symlink(join(root,"node_modules"),join(cwd,"node_modules"),"dir");
    }
    const reserve=createServer();
    reserve.listen(0,"127.0.0.1");
    await once(reserve,"listening");
    const port=reserve.address().port;
    await new Promise(resolve=>reserve.close(resolve));
    const url="http://127.0.0.1:"+port;
    // Do not inherit credentials, .env paths, MCP registries or external provider settings.
    child=spawn(process.execPath,["server/index.mjs"],{cwd,env:{
      PATH:process.env.PATH,HOME:dir,HOST:"127.0.0.1",PORT:String(port),
      DB_PATH:join(dir,"isolated.sqlite"),MODEL_PROVIDER:"offline",PHYSICS_MCP_PORT:"0",MATH_MCP_PORT:"0"
    },stdio:["ignore","pipe","pipe"]});
    child.stderr.resume();
    await new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>reject(Error("服务启动超时")),15000);
      child.once("error",reject);
      child.once("exit",()=>{clearTimeout(timer);reject(Error("隔离服务已退出"));});
      child.stdout.once("data",()=>{clearTimeout(timer);resolve();});
    });
    child.stdout.resume();
    return await run(url,join(dir,"isolated.sqlite"));
  } finally {
    if(child?.pid && child.exitCode===null && !child.signalCode){
      const exit=once(child,"exit");
      child.kill();
      const timer=setTimeout(()=>child.kill("SIGKILL"),2000);
      await exit;
      clearTimeout(timer);
    }
    await rm(dir,{recursive:true,force:true});
  }
}

export function timer(){
  const start=performance.now();
  return ()=>Math.round(10*(performance.now()-start))/10;
}

async function stream(response, emit){
  if(!response.ok)throw Error("HTTP "+response.status);
  let pending="";
  const lines=s=>{
    for(const line of s){
      if(!line.trim())continue;
      emit(JSON.parse(line));
    }
  };
  for await(const chunk of response.body.pipeThrough(new TextDecoderStream())){
    const split=(pending+chunk).split("\n");
    pending=split.pop();
    lines(split);
  }
  lines([pending]);
}

export function observe(now) {
  let text="", first=null, canvas=null, result;
  return {
    emit(event) {
      if(event.type==="tool-end" && event.view && event.details?.artifact) canvas??=now();
      if(event.type==="answer" || event.type==="text"){
        text=(event.type==="answer"?"":text)+(event.text??"");
        if(text.trim())first??=now();
      }
      if(event.type==="done")result=event.result;
      if(event.type==="error")throw Error("服务流错误");
    },
    get artifacts(){return result?.messages?.at(-1)?.artifacts??[];},
    finish(){
      const reply=result?.messages?.at(-1);
      if(!reply)throw Error("输出中断");
      const answer=reply.body||"";
      const fallback=/当前尚未连接云端模型|离线实验未能核对/.test(answer);
      const status=reply.run?.status;
      const total=now();
      const titles=(reply.artifacts??[]).map(item=>item.title);
      return {
        outcome:fallback?"unsupported":status!=="done"?status||"incomplete":!answer.trim()?"empty":"done",
        titles,answer,firstMs:fallback?null:first??(answer.trim()?total:null),
        textAtEnd:!!(!fallback && answer.trim() && first===null),
        canvasMs:titles.length?(canvas??total):null,canvasAtEnd:!!(titles.length && canvas===null),
        totalMs:total, recalled:reply.recall?.length??0,
        tools:(reply.trace??[]).map(t=>({name:t.name,status:t.status,duration:t.duration})),
      };
    }
  };
}

export async function measure(url, group, query, timeout, local, inspect) {
  const signal=AbortSignal.timeout(timeout);
  const request=async(path,cookie,body,accept="application/json")=>{
    const r=await fetch(url+"/api/"+path,{
      method:body?"POST":"GET",redirect:"error", signal,
      headers:{"content-type":"application/json",accept,...(cookie&&{cookie})},
      ...(body&&{body:JSON.stringify(body)})
    });
    if(!r.ok)throw Error("HTTP "+r.status);
    return r;
  };
  const boot=await request("boot");
  const cookie=boot.headers.get("set-cookie")?.split(";")[0];
  if(!cookie)throw Error("隔离访客无法初始化");
  const {provider,model,supportsEffort}=await boot.json();
  if(local && provider!=="offline")throw Error("非离线服务");
  if(group==="D"){
    const saved=await request("memory",cookie,{text:preference,pinned:true});
    await saved.json();
  }
  const effort=supportsEffort?"max":"none";
  const now=timer(), watcher=observe(now);
  const res=await request("chat",cookie,{
    query,effort,labDisplay:"auto",useMemory:group==="D"
  },"application/x-ndjson");
  await stream(res,watcher.emit);
  const report={provider,model,effort,...watcher.finish()};
  if(inspect)await inspect(watcher.artifacts,async(path,body)=>(await request(path,cookie,body)).json());
  return report;
}

// A requires an explicitly selected local OpenAI-compatible text server.
export async function textOnly(url,model,query,timeout,effort){
  const now=timer();
  const res=await fetch(url+"/v1/chat/completions",{
    method:"POST",redirect:"error",signal:AbortSignal.timeout(timeout),
    headers:{"content-type":"application/json"},
    body:JSON.stringify({model,messages:[{role:"user",content:query}],stream:true,
      ...(effort!=="none" && {reasoning_effort:effort})})
  });
  if(!res.ok)throw Error("HTTP "+res.status);
  let firstMs=null,answer="",finish;
  const {readCompletion}=await import("../server/stream.mjs");
  const result=await readCompletion(res,event=>{
    if(event.type==="text" && event.text.trim())firstMs??=now();
  });
  answer=result.choices[0].message.content;
  finish=result.choices[0].finish_reason;
  const totalMs=now();
  return {provider:"text",model,effort,answer,firstMs:firstMs??(answer?.trim()?totalMs:null),totalMs,
    canvasMs:null,titles:[],outcome:!answer?.trim()?"empty":finish==="stop"?"done":"incomplete"};
}
