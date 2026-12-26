import { isProgramKind } from "./scene-kinds.mjs";
import { sceneAffinity } from "./scene-affinity.mjs";
import { localMathLesson } from "../local-math.mjs";
import { apparentLesson } from "./apparent-lesson.mjs";
import { directCalculus } from "./calculus-plan.mjs";
import { circuitLesson } from "./circuit-lesson.mjs";
import { conceptLab, instrumentModel, diagramCandidate, readConceptScene } from "./concept-lab.mjs";
import { electrostaticLesson } from "./electrostatic-lesson.mjs";
import { impactLesson } from "./impact-lesson.mjs";
import { inclineLesson } from "./incline-lesson.mjs";
import { instrumentRoute, lacksPhysicalDimension } from "./instrument-lesson.mjs";
import { canBuildConcept, timedPreparation } from "./lesson-policy.mjs";
import { wantsRelatedPapers } from "./literature.mjs";
import { provider, supportsEffort } from "./model.mjs";
import { orbitLesson } from "./orbit-lesson.mjs";
import { oscillatorLesson } from "./oscillator-lesson.mjs";
import { graphLesson } from "./plot-lesson.mjs";
import { fibreLesson } from "./plot-physics.mjs";
import { prismLesson } from "./prism-lesson.mjs";
import { reciprocalLesson } from "./reciprocal-lesson.mjs";
import { sceneConflict } from "./scene-intent.mjs";
import { sectionLesson } from "./section-lesson.mjs";
import { sineLesson } from "./sine-lesson.mjs";
import { row } from "./store.mjs";
import { writeAnswer } from "./teaching-turn.mjs";
import { throwLesson } from "./throw-lesson.mjs";
import { connectTools } from "./tools.mjs";
import { translationLesson } from "./translation-lesson.mjs";

export async function answer(context, entry, runtime, continued) {
  const { signal, emit } = runtime;
  const canVisualize = canBuildConcept(context, continued);
  let previous;
  const priorMessage=context.history.at(-1);
  if (canVisualize && priorMessage?.role==="assistant" && (
      /折射率|潜得|水下偏角|圆窗|再往|换一批|样本量|试验组数|按原来|翻倍|调大|调小|加倍|减半|再试|变细|加粗|纬度|地轴|月球|黄赤|极昼|正午|夏至|冬至|春分|秋分|北纬|南纬|交点方向|白道|相位|振幅|图里|那如果|那换|那在|还是这组/.test(context.q) ||
      /沿用|继续|接着|刚才|上面|上次|上一|前一|换成|改成|改为|换为|改到|调到|调成|保持|保留|不变|更新|剩余|剩下|还剩|降至|降到|观察|同一|同样|还是|之前|列表|原来|same (?:array|list)|这[个张里一]|注意力|QKV|归一化|残差|掩码|前馈|编码器|解码器|位置编码|因果遮|偷看未来|未来词|遮住后面|预测下一个词|下一词|多头|箭头/i.test(context.q))) {
    const prior = row(
      "SELECT a.html,a.server FROM artifacts a JOIN messages m ON a.message=m.id JOIN chats c ON m.chat=c.id WHERE m.chat=? AND c.user=? AND m.id=? AND a.server='visual' ORDER BY a.rowid DESC LIMIT 1",
      context.id, context.user.id, priorMessage.id,
    );
    if (prior?.server==="visual") previous=readConceptScene(prior.html);
  }
  const physical=canVisualize && context.enabled.some(s=>s.id==="physics") &&
    !wantsRelatedPapers(context.q);
  let priorBench;
  if(physical && priorMessage?.role==="assistant" && /继续|再|刚才|上[面个]|这个|那种|同样|保持|换|调/.test(context.q)){
    const prior=row("SELECT a.scene FROM artifacts a JOIN messages m ON a.message=m.id JOIN chats c ON m.chat=c.id WHERE m.chat=? AND c.user=? AND m.id=? AND a.server='physics' ORDER BY a.rowid DESC LIMIT 1",
      context.id,context.user.id,priorMessage.id);
    if(prior?.scene)priorBench=JSON.parse(prior.scene);
  }
  const standalone=canVisualize && !wantsRelatedPapers(context.q) &&
    !/只给提示|不要直接|不揭晓|先让我|不要.{0,4}(?:作图|画图|实验|可视化)/.test(context.user.instructions||"") &&
    (!context.history.length || !/同样|上次|之前|沿用|再把|这(次|道|里|个)|刚才|参数不变|刚刚|调到|改成|保持|上面/.test(context.q));
  const solverReady=supportsEffort || provider==="offline";
  const exact=standalone && solverReady && context.enabled.some(t=>t.id==="math") &&
    (fibreLesson(context.q) ?? graphLesson(context.q) ?? sectionLesson(context.q) ?? reciprocalLesson(context.q) ?? translationLesson(context.q) ?? sineLesson(context.q));
  const unitCircle=standalone && solverReady && !exact && !context.history.length &&
    !context.user.instructions && context.enabled.some(t=>t.id==="math") && /单位圆/.test(context.q) &&
    !/证明|推导|比较|tan|正切|反三角|相位|方程/.test(context.q) && localMathLesson(context.q);
  if(unitCircle?.render)context={...context,labDisplay:"canvas",resolvedCircle:unitCircle};
  const physics=physical && standalone && !exact && (inclineLesson(context.q) ?? orbitLesson(context.q) ?? electrostaticLesson(context.q) ?? apparentLesson(context.q) ?? oscillatorLesson(context.q) ?? prismLesson(context.q) ?? throwLesson(context.q) ?? circuitLesson(context.q) ?? impactLesson(context.q));
  if (exact || physics)context={...context,labDisplay:"canvas",resolvedMath:exact,resolvedPhysics:physics};
  // Detect a data shape before a broad concept matches one word of the question.
  // Existing exact subject plans, the user's display preference and source scopes win.
  const bench = physical && !unitCircle?.render && !exact && !physics && instrumentRoute(context.q,priorBench);
  const needsAssembly = bench && (bench.assembly ||
    !priorBench && standalone && !context.history.length && lacksPhysicalDimension(bench.type,context.q));
  const model = canVisualize && !unitCircle?.render && !exact && !physics && !needsAssembly && instrumentModel(context.q,previous);
  const affinity = !model && canVisualize && !unitCircle?.render && !exact && !physics && provider==="maas" &&
    supportsEffort && !wantsRelatedPapers(context.q) && context.enabled.some(s=>s.id==="math"||s.id==="physics") &&
    !/只给提示|不要直接|不揭晓|先让我|不要.{0,4}(?:作图|画图|实验|可视化)/.test(context.user.instructions||"")
    ? sceneAffinity(context.q,{editing:isProgramKind(previous?.kind),priorQuery:context.history.findLast(m=>m.role==="user")?.body}) ??
      (needsAssembly ? { interactive:true } : null) : null;
  if(affinity)context={...context,affinity};
  const candidate = canVisualize && !needsAssembly && !affinity?.method && !unitCircle?.render && !exact && !physics ? conceptLab(context.q,previous,model) : null;
  const knownLab = candidate && !sceneConflict(context.q,candidate.kind) ? candidate : null;
  const instrument=physics?.args?.type || !needsAssembly && !knownLab && !affinity?.method && bench?.type;
  if(instrument)context={...context,labDisplay:"canvas",instrument,priorBench};
  // Offline, a formatting preference must not disable the only exact solver.
  // Keep the original routing for restrictions and for cloud personalization.
  const allowsCalculus=!context.memory.length || provider==="offline" && context.memory.every(m=>
    !/提示|不要|禁止|仅|只能|别[画给]|不[画用给要]|不需要|先让我|不要直接|不直接|[a-z]/i.test(m.value));
  const calculus = canVisualize && !exact && !instrument && solverReady && !context.user.instructions && allowsCalculus && !context.history.length
    && context.enabled.some(server => server.id === "math") && !wantsRelatedPapers(context.q) ? directCalculus(context.q) : null;
  const wantsDiagram = canVisualize && !affinity && !exact && !instrument && !calculus && supportsEffort && diagramCandidate(context.q, context.labDisplay);
  const discoverEarly = !knownLab && !wantsDiagram && !continued && provider !== "offline" && context.mode === "explain" &&
    context.labDisplay === "canvas" && context.enabled.length > 0;
  const discovery = discoverEarly ? timedPreparation(emit, "mcp_discovery", () => connectTools(context.enabled, signal, { reuseDefinitions:true })) : null;
  // Observe the promise even if source preparation stops this turn before it can be used.
  discovery?.catch(() => {});
  try { return await writeAnswer(context, entry, runtime, continued, discovery, knownLab, calculus); }
  finally { await discovery?.then(clients => clients.close(), () => {}); }
}
