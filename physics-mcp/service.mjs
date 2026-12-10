import { createHash } from "node:crypto";
import { pathToFileURL } from "node:url";
import express from "express";
import { z } from "zod";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { models } from "./models.mjs";
import { formatNumber } from "./format.mjs";
import { render } from "./canvas.mjs";

const solverVersion = "1.0.0";
const text = z.string().trim().min(1).max(4000);
const numbers = z.record(z.string().max(40), z.number());
const sourceSchema = z.strictObject({
  reference: text.optional(), page: z.number().int().positive().optional(), question: text.optional(),
  figure: text.optional(), crop: z.tuple([z.number().nonnegative(),z.number().nonnegative(),z.number().positive(),z.number().positive()]).optional()
    .describe("裁剪框 [左,上,宽,高]，单位为源页图像像素"),
  originalText: text.optional(),
  uncertainties: z.array(text).max(12).optional().describe("待核对的场区方向、接点、单位与其他影响计算的歧义；第一项优先追问"),
});
const typeSchema = z.enum(Object.keys(models));
const pointsSchema = z.array(z.tuple([z.number().min(-1e9).max(1e9),z.number().min(-1e9).max(1e9)])).max(250);
const versionSchema = z.string().regex(/^[a-f0-9]{24}$/);
const snapshotSchema = z.strictObject({
  type: typeSchema, parameters: numbers, points: pointsSchema, source: sourceSchema.optional(),
});
const sceneSchema = snapshotSchema.extend({
  version: versionSchema, original: snapshotSchema,
});
const common = {
  output: z.enum(["compute","canvas"]).default("compute").describe("只讲解或检查用 compute；明确要求互动图时用 canvas"),
  time: z.number().nonnegative().optional().describe("查询时刻，单位 s；gas 使用 0–1 的过程进度。默认取初态、观测终点与关键事件。"),
};

const descriptions = Object.entries(models).map(([type,model]) =>
  type+" "+model.title+"："+Object.entries(model.fields).map(([key,{unit,min,max,defaultValue}])=>key+" "+(unit||"无量纲")+" ["+min+", "+max+"]"+(defaultValue===undefined?"":"，默认 "+defaultValue)).join("，")
).join("\n");

function snapshotHash(snapshot) {
  return createHash("sha256").update(JSON.stringify([solverVersion,snapshot])).digest("hex").slice(0,24);
}

function canonical({type, parameters, points=[], source}) {
  const {fields}=models[type];
  // Validate using the physical model’s supported parameter bounds.
  const missing=Object.keys(fields).find(key=>fields[key].defaultValue===undefined && !Object.hasOwn(parameters,key));
  if (missing) throw Error("请确认"+fields[missing].label+(fields[missing].unit?"（"+fields[missing].unit+"）":"")+"。");
  const extra=Object.keys(parameters).find(key=>!Object.hasOwn(fields,key));
  if(extra) throw Error("该模型没有参数 "+extra+"。请核对题设与模型是否匹配。");
  const ordered=Object.fromEntries(Object.entries(fields).filter(([key])=>Object.hasOwn(parameters,key)).map(([key,{label,min,max}])=>{
    const value=parameters[key];
    if(value<min || value>max || (key==="closed" && !Number.isInteger(value)))
      throw Error(label+"须在 "+min+" 至 "+max+" 之间"+(key==="closed"?"且为整数":"")+"。");
    return [key,value];
  }));
  if(points.length && type!=="experiment") throw Error("只有实验拟合模型接收实测点。");
  return {type,parameters:ordered,points,...(source ? {source: sourceSchema.parse(source)} : {})};
}

function makeScene(snapshot, original=snapshot) {
  return {...snapshot, original, version:snapshotHash([snapshot,original])};
}

const format = value => value===null ? "无" : formatNumber(value);

export function evaluate(args) {
  const type = args.scene?.type ?? args.type;
  const model = models[type];
  const title = model?.title ?? "物理实验";
  const question = summary => ({title,topic:"physics",summary,status:"needs_clarification"});
  if (!model) return question("请确认装置属于哪一类，以及题目要求观察的物理量。");
  try {
    let scene;
    if (args.scene) {
      const {original,version,...state}=sceneSchema.parse(args.scene);
      const prior = makeScene(canonical(state),canonical(original));
      if (prior.version!==version || prior.type!==prior.original.type)
        return question("场景版本或内容不一致，请重新提供上一次工具返回的 scene。");
      const base = args.reset ? prior.original : state;
      scene = makeScene(canonical({...base,parameters:{...base.parameters,...args.changes},
        points:args.points??base.points, source:args.source??base.source}),prior.original);
    } else {
      const issue=args.source?.uncertainties?.[0];
      if(issue) return question("请核对原图："+issue);
      scene = makeScene(canonical({type,parameters:args.parameters??{},points:args.points,source:args.source}));
    }
    const issue=scene.source?.uncertainties?.[0];
    if(issue) return question("请核对原图："+issue);
    const solution=model.solve(scene.parameters,scene.points);
    if(args.time!==undefined && args.time>solution.end)
      return question("请输入 0 至 "+format(solution.end)+(solution.timeLabel?" 的过程进度。":" s 范围内的时刻。"));
    const times = args.time===undefined
      ? [...new Set([0,...(solution.events||[]).map(event=>event.t),solution.end])].sort((a,b)=>a-b)
      : [args.time];
    const samples=times.map(t=>({t,...solution.at(t)}));
    const descriptions = samples.map(({t,...values})=>
      (solution.end ? (solution.timeLabel?"进度 ":"t=")+format(t)+(solution.timeLabel?"":" s")+"，" : "")+
      Object.entries(model.metrics).map(([key,{label,unit}])=>
        label+" "+format(values[key])+(unit&&values[key]!==null?" "+unit:"")).join("，"));
    const gravity = model.fields.g;
    const setup = gravity ? ["重力加速度 g = "+format(scene.parameters.g ?? gravity.defaultValue)+" m/s²"] : [];
    const result={title,topic:"physics",status:"ok",summary:[model.assumption,...setup,...descriptions].join("\n"),
      scene,solverVersion,assumptions:[model.assumption],metrics:model.metrics,timeUnit:solution.timeLabel?"1":"s",
      duration:solution.end, events:(solution.events||[]).slice().sort((a,b)=>a.t-b.t),samples,
      ...(solution.residuals ? {residuals:solution.residuals} : {})};
    if(args.output==="canvas") Object.assign(result,{defaults:{fontSize:15},preferenceKeys:["fontSize"],html:render(scene)});
    return result;
  } catch (error) {
    return question(error.message);
  }
}

function handler(args) {
  const result=evaluate(args);
  return {content:[{type:"text",text:result.summary}],structuredContent:result};
}

export function physicsApp() {
  const app=express();
  app.use(express.json({limit:"128kb"}));
  app.post("/mcp",async (req,res)=>{
    const mcp=new McpServer({name:"huiyu-physics-lab",title:"绘语物理实验",version:solverVersion});
    mcp.registerTool("physics_build",{
      description:"用已确认的高中物理对象与参数构建实验并计算，可生成离线互动画布。先从题干和附图整理参数、单位及来源，不清楚就填 uncertainties。不能将原图引用当作已识别数据。不能用于任意刚体、任意电路、空间变磁场或相对论。\n"+descriptions,
      inputSchema:{ type:typeSchema, parameters:numbers.optional(), points:pointsSchema.optional().describe("experiment 实测点 [时间 s, 位置 m]"),
        source:sourceSchema.optional(),...common },
    },handler);
    mcp.registerTool("physics_revise",{
      description:"计算或渲染已有实验。传回 physics_build 或 physics_revise 返回的完整 scene。changes 使用原键名及单位；reset 恢复初版，再应用同次传入的改动。",
      inputSchema:{scene:sceneSchema,changes:numbers.optional(),points:pointsSchema.optional(),source:sourceSchema.optional(),
        reset:z.boolean().optional(),...common},
    },handler);
    const transport=new StreamableHTTPServerTransport({sessionIdGenerator:undefined});
    res.on("close",()=>{ void mcp.close().catch(()=>{}); });
    await mcp.connect(transport);
    await transport.handleRequest(req,res,req.body);
  });
  app.all("/mcp",(req,res)=>res.set("Allow","POST").status(405).json({jsonrpc:"2.0",id:null,error:{code:-32000,message:"Use POST in stateless mode."}}));
  return app;
}

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  const host=process.env.PHYSICS_MCP_HOST||"127.0.0.1";
  const port=Number(process.env.PHYSICS_MCP_PORT||4421);
  physicsApp().listen(port,host,()=>console.log(`物理 MCP http://${host}:${port}/mcp`));
}
