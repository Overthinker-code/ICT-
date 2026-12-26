import { readFileSync } from "node:fs";

const subjects = {
  math: { port: 4424, app: async () => (await import("../math-mcp/service.mjs")).mathApp() },
  physics: { port: 4421, app: async () => (await import("../physics-mcp/service.mjs")).physicsApp() },
};
const catalogs = new Map();
const listeners = new Map();

export function subjectCatalog(configured) {
  if (process.env.MCP_BUILTINS === "0") return [];
  return Object.entries(subjects)
    .filter(([id]) => !configured.some((entry) => entry.id === id))
    .map(([id, subject]) => {
      if (!catalogs.has(id)) {
        const file = new URL("../" + id + "-mcp/local-registry.json", import.meta.url);
        catalogs.set(id, JSON.parse(readFileSync(file, "utf8"))[0]);
      }
      if (process.env.AGENTARTS_MCP_AUTH === "iam") {
        const url = process.env.AGENTARTS_MCP_URL;
        if (!url) throw Error("IAM 模式缺少学科 MCP 地址");
        return { ...catalogs.get(id), id, builtin: true, auth: "agentarts-iam", url };
      }
      const port = Number(process.env[id.toUpperCase() + "_MCP_PORT"] ?? subject.port);
      if (!Number.isInteger(port) || port < 0 || port > 65535)
        throw Error("学科 MCP 端口无效");
      return { ...catalogs.get(id), id, builtin: true, url: "http://127.0.0.1:" + port + "/mcp" };
    });
}

function listen(app, port) {
  return new Promise((resolve, reject) => {
    const server = app.listen(port, "127.0.0.1");
    server.once("error", reject);
    server.once("listening", () => {
      server.off("error", reject);
      server.unref();
      resolve(server);
    });
  });
}

// Sharing a running application is explicit in the external registry. If another
// workspace occupies our default port, keep this instance's requests isolated.
export function subjectEndpoint(entry) {
  if (!entry.builtin || entry.auth === "agentarts-iam") return entry.url;
  const key = entry.id + ":" + entry.url;
  if (!listeners.has(key)) {
    const start = async () => {
      const app = await subjects[entry.id].app();
      const port = Number(new URL(entry.url).port);
      let server;
      try {
        server = await listen(app, port);
      } catch (error) {
        if (error.code !== "EADDRINUSE") throw error;
        server = await listen(app, 0);
      }
      server.once("close", () => listeners.delete(key));
      return "http://127.0.0.1:" + server.address().port + "/mcp";
    };
    listeners.set(key, start().catch((error) => { listeners.delete(key); throw error; }));
  }
  return listeners.get(key);
}

export function isSubjectTool(server, name) {
  return Object.hasOwn(subjects, server) &&
    (name === server + "_build" || name === server + "_revise");
}

// A model may reference a stored scene. Its immutable geometry, source and
// original conditions remain server-side, so a revision cannot invent them.
export function chatTool(tool) {
  if(tool.server==="math"&&tool.name==="math_build")return {...tool,description:
    "文字题无需传 source，勿添加 known 或 targets。使用 constructed_plot 时，parameters 与 inputs.controls 的键必须一一对应，固定常量直接写数值，控件用 u、v 等，不能用 x、t、pi、e。曲线 min、max 与 window 只填数字，动态区间可用 t 从0到1插值。每条线段为 {from:'A',to:'B'}，引用 points 已有的 label。每条读数为 {key:'area',label:'面积',expression:'u*u'}，key 唯一且不与控件重名。公式只用已声明的控件、显式乘号和数字，曲线可额外用 t。要求展示运动或形变时，务必把参数绑定到实际变化的顶点坐标，不能只让读数变化。两物体间距要用同一时刻两坐标之差计算。先验算控制范围两端，避免根号负数、除零及脱离题设。\n"+tool.description};
  if (!isSubjectTool(tool.server, tool.name) || !tool.name.endsWith("_revise") ||
      !tool.inputSchema.properties?.scene) return tool;
  const { scene, ...properties } = tool.inputSchema.properties;
  return {
    ...tool,
    description: "在当前对话中修改已确认的实验。填写已有 sceneRef，省略时使用本学科最近一次实验。仅指定改变的条件，reset 恢复原题。",
    inputSchema: {
      ...tool.inputSchema,
      properties: { ...properties, sceneRef: { type: "string", description: "同一对话已有实验的引用编号" } },
      required: (tool.inputSchema.required || []).filter((name) => name !== "scene"),
    },
  };
}

export function calculusMode(query) {
  if (/微积分.{0,16}(?:原理|基本定理|联系|互逆)|微分(?:和|与)积分.{0,8}互逆|导数与积分.{0,8}互逆/.test(query))
    return "relationship";
  if (/净流入.{0,20}(?:总量|总流量)|流过的总量/.test(query)) return "integral";
  return null;
}

// A quoted subject in a translation or writing task does not request a lab.
export function translationRequest(text) {
  // A task can be a worked example inside a lesson. Treat a named example as
  // input to the explanation, without changing explicit translation requests.
  const directive=/(?:^|[。；，,;:：\n])\s*(?:请|帮我|请帮我|直接|只需|只要|只)?\s*(?:翻译(?:一下|这|下|成|为|以下|[：:「“"《])|译成|译为|英译中|中译英|translate\b)|(?:翻译|译|翻)(?:为|成)(?:中|英|德|日|法|韩|西班牙)|(?:将|把).{0,50}(?:译成|译为|翻译一下|翻译出来)/i;
  if (directive.test(text)) return true;
  if (/transformer/i.test(text)&&/掩码|交叉注意力|解码器/.test(text)&&/为什么|怎么|演示|讲解|动画/.test(text)&&
      !/(?:请|帮我|直接|给我|麻烦)(?:把.{0,24})?翻译|翻译[：:「“"]/.test(text)) return false;
  // A process clause describes what a system is doing, even when the
  // teaching question follows it. Explicit output-language directives win.
  if (/(?:翻译|译出)[^。！？\n]{0,22}(?:时|的过程中|的时候|是怎么|是如何)/.test(text) &&
      /编码器|解码器|机器翻译|注意力|transformers?|神经网络|模型/i.test(text) &&
      /架构|流程|原理|如何|怎么|为什么|机制|讲解|图解|解释/.test(text) &&
      !/(?:帮我|请你?|麻烦|需要你|为我|给我)(?:把.{0,24})?翻译|翻译[：:「“"]/.test(text)) return false;
  const example=/(?:机器|神经|文本|句子|自动|中英|英汉|语言)?翻译\s*(?:的)?(?:举例|例子|示例|案例|任务|场景|实验|过程|问题|流程|步骤|模型|为例)|(?:用|以|拿|通过).{0,14}翻译.{0,12}(?:来讲|为例|演示|说明)/;
  if (example.test(text) && /讲|原理|如何|怎么|为什么|过程|结构|演示|示意|展示|解释|说明|可视化|理解|图解/.test(text)) return false;
  return /(?:翻译|译成|译为|翻成|翻为|译文|中译英|英译中|用(?:英语|英文)怎么说)(?!软件|器|系统|工具|模型|原理|技术)|\btranslate\b/i.test(text)
    && !/(?:为什么|怎么|如何)(?:做|实现)?(?:机器|神经网络)?翻译|(?:转录|核糖体|蛋白质).{0,8}翻译|翻译.{0,8}(?:蛋白质|转录|核糖体)/.test(text);
}
export function independentExplanation(text) {
  return !translationRequest(text) && !/(?:请|只|仅)?(?:用|以)(?:英文|英语|日语|法语|德语|西班牙语)(?:来)?(?:解释|说明|讲|作答|回答)/.test(text) && !/(?:先|暂时|请)?(?:不要|别|不必|不用|不想|不需要)(?:直接|提前|给出|公布|告诉我|显示|说出|给我|提示|透露|揭晓){0,4}(?:答案|结果|解法)|只(?:需|要)?(?:给|说|告诉我)?(?:缺什么|缺哪些|提示|题目)|出(?:一|两|三|几|\d+)道(?:.{0,14})?(?:题|练习)|等我(?:回答|作答|答完)/.test(text);
}
// A standalone translation or verbal definition needs no scene schemas.
// Keep subject solvers for calculations, even when the answer must be text.
export function toolsForPrompt(context) {
  const { q, enabled } = context;
  const brief=context.labDisplay==="auto" && shortAnswerRequested(q);
  if ((!brief && context.labDisplay !== "text") || context.mode !== "explain" ||
      context.scope !== null || context.origin || context.experiment || context.image ||
      context.files.length || context.history.length || context.user.instructions ||
      q.length > 160 || /工具|核对|核算|验证|检验|验算|建模|测量|求|算|推导|证明|公式|概率|多少|几何|MCP|[=＝+\d]/i.test(q))
    return enabled;
  if (!brief && !translationRequest(q) && !/(?:[一两三几]句|简短|简要|通俗|简明|简洁|一句话).{0,12}(?:说清|解释|介绍|说明|讲清|概括|定义)/.test(q))
    return enabled;
  return enabled.filter(tool => !tool.builtin || !Object.hasOwn(subjects, tool.id));
}
export function presentationIntent(query) {
  // “别只用文字” asks for something visual. Preserve any later ban on drawings.
  return String(query || "").replace(/(?:不要|别|不能|不想)(?:只|仅)(?:给我|给|用|有|看|输出)?(?:纯)?文字/g, "");
}
// “模型怎么生成一句话” describes the object of study, not a length limit.
export function shortAnswerRequested(query) {
  return /(?:仅|只)(?:需|要|用)?(?:答|回答|输出)(?:有或没有|是或否|对或错|有无|对错|是否|是非)|(?:用|限|不超过|控制在|只需|只要|只说|最多|请|^)[一两二三123]句|[一两二三123]句话?(?:就行|就好|即可|足够|之内|以内|概括|介绍|解释|说明|讲清|说清|回答)/.test(query);
}
// Parameter changes with a requested numerical readout need a solver.
// A process diagram can describe the mechanism but cannot run this trial.
export function quantitativeInteraction(query){
  const q=query.replace(/\s/g,"");
  return /\d/.test(q) && /距离|长度|速[度率]|间距|质量|浓度|高度|宽度|概率|占比|读数|位置|时间|角度|温度|面积|体积|半径|直径|水位|产量/.test(q)
    && /可调|可从.{1,22}(?:调|变化)|(?:随|让).{0,22}(?:改变|变化)|拖动|滑块|调节|调高|调低/.test(q)
    && /图|画|演示|观察|可视化|模拟|读数|拖动|滑块|交互/.test(q)
    && !/不要拖|不用拖|不想拖|不用调|不要调|不要画|不画|只要文字|列成表格|对比表|流程图|关系图|思维导图/.test(q);
}

export function presentationMode(query, preference = "auto") {
  const text = presentationIntent(query);
  // In “上图” the same word can ask for an illustration or point at the
  // preceding figure. An explicit negative instruction takes precedence
  // over both the auto preference and any subject-specific suggestion.
  if (/(?:不用|不要|不必|无需|不需要|(?<![识区分辨鉴特判])别)(?:再|给我|给|帮我){0,2}(?:上|放|插|贴|加|带|附上|整)(?:一张|任何|什么|个)?(?:插图|配图|图(?:片|解|表)?|动图|动画|画布)|先不(?:配图|作图|上图|出图)/.test(text)) return "text";
  if (/不想(?:看|要|做|用)(?:任何|这个|看)?(?:图|画布|动画|实验|可视化)|只(?:用|要)?(?:回答|输出)?文字|(?:no|without)\s+(?:a\s+|any\s+)?(?:chart|diagram|visual|plot|graph|image)|text[- ]only/i.test(text)) return "text";
  if (translationRequest(text) || /仅(?:需|用|给|输出|限)?(?:纯)?文字|(?:纯文字|文字)(?:回答|讲解|说明|作答|解释)?(?:就好|即可|就行|足够)|(?:^|[，。！？,;；\s])(?:请)?(?:纯文字|不画图|不出图)|不(?:要|必|需|需要|用)?(?:再|给我|帮我)?(?:出图|配图|画图)|只告诉我缺/.test(text)) return "text";
  const negative = /(?:不(?:用|要|必|需要)|(?<![识区分辨鉴特判])别|无需)(?:再|帮我|给我|另外|生成|打开|使用|用|绘制|展示|显示|任何|附|配|作|做|画|出|示意|函数|可视化|可交互|互动|交互){0,5}(?:图|画布|动画|实验|可视化|轨迹)|只(?:要|需)?(?:用?文字|讲解|推公式)|(?<![识区分辨鉴特判])别(?:再)?画/;
  if (negative.test(text) || /(?:不要|不用|别|无需)把[^，。！？]{0,10}画(?:出来|出|成图)/.test(text) || /(?:请|仅|只)?用纯文字|只看文字/.test(text)) return "text";
  if (preference !== "auto") return preference;
  if (quantitativeInteraction(text)) return "canvas";
  // Imperatives can omit 动, 一下 or 图. Keep requests to manipulate text,
  // translate or give a short verbal answer out of the solver.
  if(!shortAnswerRequested(text) && !/(?:不要|不用|别|无需|不必)(?:再)?(?:拖|画|演示|测|动|调)|图书|拖延|拖欠/.test(text)
    && (/(?:帮我|我想|想|请|让我|能|可以|来|直接|[，。？！]|^)(?:不能|否|够|不能让我|看着)?拖(?:到|着|一?[拉拖]|时间|角度|坐标|滑杆|指针|滑块|参数|速度|位置|光线|物体|顶点|点[A-Z])/.test(text)
      || /(?:分开|分别|一起|同时|并排|逐[步层帧]|按比例)(?:给我)?画(?:出来|一下|一画|[，。？！]|$)/.test(text)
      || /(?:逐[步层帧轴]|动态|分段|按时间|按顺序)(?:显示|展示|演示|标出|标记|播放)/.test(text)))return "canvas";
  if (/\d/.test(text) && /(?:我想|想|请|让我|能否|能不能|可不可以|可以|让).{0,15}(?:移动|转动|调到|拖动|切换|旋转|拨动|滑动|拖拽|拖一下|演给我看|摆到|调节|滑块)|拖.{0,8}给我看/.test(text)
      && /[°度]|\d\s*(?:[mcdk]?m\b|[秒米]|kg|N\b)|(?:时间|角度|距离|物体|轨迹|运动|坐标|顶点|位置|平面)|[（(]\s*-?\d/.test(text)
      && !/不要|不用|别|无须|无需|不必|只需|只要|^求证/.test(text)) return "canvas";
  if (/(?:让我|能否|可以|能|试着|希望|想|想要|用鼠标)?拖(?:动|一拖|着|开)?(?:一下)?(?:\w+|宽度|高度|角度|位置|入射角|杆长|两脚|间距|顶点|滑块|半径|横坐标|纵坐标)|(?:横向|左右|上下)拖动/.test(text) && /[0-9]|坐标|角度|面积|长度|轨迹|曲线/.test(text) && !/不要拖|不用拖|不想拖/.test(text))return "canvas";
  if (/画布(?:上|里|中)?(?:来|进行|上)?(?:演示|展示|讲解|模拟|还原|重建|呈现|说明|解释|验证|复现)|(?:用|通过|借助)[^，。！？；\n]{0,16}画布(?:[，。！？；]|$)/.test(text)) return "canvas";
  if (calculusMode(text) === "relationship") return "canvas";
  if (/(?:给我|想看|能看|可否|做个|画个|画出|演示|展示|绘制|画|标出|标注)(?:一?[个张幅下]|对应的|一下|出|个)?(?:[一-龥]{0,6})(?:示意图|受力图|光路|轨迹|电路图|函数图|坐标系|几何图|场线|散点图|图像|动画|截面)|画[个张](?:图|示意|三维|立体)|(?:拖一拖|拉动|拖拽|滑动)(?:点|曲线|滑块|图形|角度|参数)/.test(text)) return "canvas";
  if (/(?:可视化|看图|用图|画图|动画)(?:来|地|演示|解释|讲解|讲|展示|说明|一下|弄懂|看懂|理解)|(?:交互|互动).{0,3}(?:演示|实验)|(?:可|能)(?:以)?操作的.{0,8}(?:演示|画布)/.test(text)) return "canvas";
  if (/(?:交互|互动)(?:式)?(?:的)?轨迹|可(?:交互|互动)(?:的)?(?:图像|图形|图表)/.test(text)) return "canvas";
  if (/可(?:直接)?拖(?:动)?(?:的)?[^，。！？；\n]{0,12}(?:图|场景|实验)/.test(text)) return "canvas";
  if (/(?:交互|互动|实验)(?:三维|立体)?画布(?:[，。；：,:\s]|优先|需要|用来|里展示|演示|$)/.test(text)) return "canvas";
  if (/(?:生成|做出|搭建|构建|打开|给我)[^，。！？；\n]{0,34}画布|(?:可|能)(?:以)?(?:直接)?拖着[^，。！？；\n]{0,24}(?:回看|调整)/.test(text)) return "canvas";
  if (/画(?:给我|出来|一下|出|一[个张幅]|图)|(?:作|绘|配|附)图|给我(?:一?[个幅张])?(?:示意)?图|(?:可|能|自己)(?:以)?(?:拖动|调参)|(?:给出|打开|做一?[个张幅]?|生成)(?:可视化|示意图)|(?:生成|打开|展示|做|看)(?:一[个幅张]|右侧)?(?:可)?(?:交互|互动|实验画布|动画)|绘制.{0,12}(?:图|轨迹)|(?:可视化|交互(?:式)?建模|互动演示)(?:一下|这道题|题目|过程|出来|。|$)/.test(text))
    return "canvas";
  return "auto";
}
