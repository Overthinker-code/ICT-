// Usage: node --env-file=.env.agentarts-personal --env-file="$HOME/.config/huiyu/runtime.env" scripts/invoke-huiyu.mjs "题目" [题图.jpg]
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { agentArtsFetch } from "../server/agentarts-iam.mjs";
import { protectedCall } from "../server/agent-envelope.mjs";

if (process.env.MAAS_ENV_FILE) process.loadEnvFile(process.env.MAAS_ENV_FILE);
const {HUIYU_AGENT_URL:url, MAAS_API_KEY:key} = process.env;
const [, , message, file] = process.argv;
if (!url || !key || !message) throw Error("请检查主智能体 URL、模型凭证与题目");
const session = randomUUID();
const call = protectedCall(agentArtsFetch(url,{session}), key, session);
const image = file && "data:image/jpeg;base64," + readFileSync(file).toString("base64");
if (image && (!image.startsWith("data:image/jpeg;base64,/9j/") || image.length > 700000))
  throw Error("请选择不超过 512 KB 的 JPEG 题图");
const start = Date.now();
const response = await call(url, {
  method: "POST", headers: { "content-type":"application/json" },
  body: JSON.stringify({message, effort:"max", image}), signal: AbortSignal.timeout(145000),
});
if (!response.ok) throw Error("AgentArts HTTP " + response.status);
const result = await response.json();
console.log(JSON.stringify({
  requestId:result.requestId, elapsedMs:Date.now()-start,
  tools:result.trace.map(({name,status,duration})=>({name,status,duration})),
  canvases:result.labs.map(({title,html})=>({title,bytes:Buffer.byteLength(html)})),
  usage:result.usage, answer:result.answer,
},null,2));
