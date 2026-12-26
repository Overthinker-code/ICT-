import { applyFoundation, compileFoundation, planFoundation } from "./scene-foundation.mjs";
import { canSolveApart, groundedSolution, solveApart } from "./scene-solution.mjs";
import { reconcileNarration } from "./narration-repair.mjs";
import { isProgramKind } from "./scene-kinds.mjs";
import { randomUUID } from "node:crypto";
import { prediction } from "../labs/prediction.mjs";
import { circleRevision } from "../local-math.mjs";
import { solidHTML } from "../math-mcp/solid-canvas.mjs";
import { models as benchModels } from "../physics-mcp/models.mjs";
import {
  applySpringGraphReview,
  checkedCommonSpeed,
  springGraphLabels,
  springGraphReview,
} from "../physics-mcp/spring-ramp-source.mjs";
import { physicsStatementKind, physicsStatementPlan } from "../physics-mcp/statement-plans.mjs";
import { canvasCue } from "../shared/canvas-lesson.mjs";
import { instruments } from "../shared/instrument-scenes.mjs";
import { visualGoal } from "./architecture.mjs";
import { artifact, storeArtifact } from "./artifacts.mjs";
import { verifiedCalculusLesson } from "./calculus-answer.mjs";
import {
  bandedTrackGuide,
  canvasGuideFromTargets,
  focusedPhysicsGuide,
  frustumGuide,
  planCanvasLesson,
  springRampGuide,
} from "./canvas-lesson.mjs";
import { circuitLesson } from "./circuit-lesson.mjs";
import {
  buildConceptArtifact,
  conceptLesson,
  diagramCandidate,
  planDiagram,
  readConceptScene,
} from "./concept-lab.mjs";
import { coordinatePlaneLesson, coordinatePlanePlan, coordinateUpdate } from "./coordinate-plane.mjs";
import { gradingKey } from "./grading.mjs";
import { readSpringGraph, readSpringSetup } from "./graph-reading-review.mjs";
import { explainFigure, inspectAttention, outlineProgress, planTransformer } from "./guided-answer.mjs";
import { bad, ownedChat } from "./http-input.mjs";
import { impactLesson } from "./impact-lesson.mjs";
import { instrumentBody, instrumentPlan } from "./instrument-lesson.mjs";
import { lessonGuidance } from "./lesson-guidance.mjs";
import { canBuildConcept, mayCompose, mayRecallText, timedPreparation } from "./lesson-policy.mjs";
import {
  linkPaperMarkers,
  literatureTool,
  searchPapers,
  titleQuery,
  wantsRelatedPapers,
} from "./literature.mjs";
import { bindFiles, libraryCall, libraryTools, selectEvidence } from "./materials.mjs";
import { activityTopic, explicitGuidance, preferredStyle, studyTopic } from "./memory.mjs";
import { createTurn, provider, supportsEffort } from "./model.mjs";
import { editStageTool, stageCandidate, editGuide, reviseStage } from "./stage-revision.mjs";
import { sceneAffinity, sheetAffinity, stagePrompt, spatialIntent, quantitativeView } from "./scene-affinity.mjs";
import { composeStage, requiresDerivation, stageTool } from "./stage-tool.mjs";
import { diagramSource, singleSheetQuestion, solveDiagram, transcribeDiagram } from "./question-vision.mjs";
import { subjectMenu } from "./subject-menu.mjs";
import { plotLesson } from "./plot-lesson.mjs";
import { reciprocalLesson } from "./reciprocal-lesson.mjs";
import { recentScene, revisionError, subjectRequest } from "./scene-history.mjs";
import { modelVisualBrief, offlineDefinition, sceneConflict } from "./scene-intent.mjs";
import { sectionLesson } from "./section-lesson.mjs";
import { sineLesson } from "./sine-lesson.mjs";
import { crossCheckExercise, sourceExercise } from "./source-practice.mjs";
import { atomic, available, correctionFocus, remember, rememberActivity, row, run } from "./store.mjs";
import {
  calculusMode,
  independentExplanation,
  shortAnswerRequested,
  toolsForPrompt,
  translationRequest,
} from "./subject-tools.mjs";
import { angleRevision, throwLesson } from "./throw-lesson.mjs";
import { connectTools, validExercise } from "./tools.mjs";
import { translationLesson } from "./translation-lesson.mjs";
import { openConstruction } from "./construction-menu.mjs";
import { inspectInvariants } from "./scene-invariants.mjs";
import { regressedGeometry, repeatedEstimate } from "./scene-predicates.mjs";
import { planConstruction, reviewConstruction, reviewLevel } from "./scene-review.mjs";
import { runTurn } from "./turn.mjs";
import { checkCanvasClaims } from "./visual-answer.mjs";
import { workshopIntent, workshopSnapshot } from "./workshop.mjs";

function toolOutput(tool, result) {
  const detail = {
    ...(result.artifactId && {
      artifact: result.artifactId,
      artifactTitle: result.title,
    }),
  };
  if (result.status === "needs_clarification" && !result.html)
    return { ...detail, summary: result.displaySummary || result.summary?.slice(0, 280) };
  if (result.failure === "invalid-input")
    return { ...detail, summary: "这组参数不符合工具的输入要求。" };
  if (result.failure === "timeout")
    return { ...detail, summary: "工具在等待时间内没有返回结果。" };
  if (!["whatif.library", "whatif.literature"].includes(tool.server)) {
    const summary = result.error
      ? result.failure
        ? "这次调用没有得到结果。"
        : "本轮已结束追加调用。"
      : result.displaySummary;
    return { ...detail, summary };
  }
  if (result.error)
    return {
      ...detail,
      summary: result.summary,
      failure: result.failure ?? "failed",
    };
  try {
    const items = JSON.parse(result.summary);
    if (Array.isArray(items))
      return tool.server === "whatif.library"
        ? {
            ...detail,
            sources: items.map(({ id, name, page, key, excerpt }) => ({
              id,
              name,
              page,
              key,
              excerpt: excerpt?.slice(0, 380),
            })),
          }
        : { ...detail, papers: items };
  } catch {}
  return { ...detail, summary: "没有找到匹配的资料" };
}


// These solvers provide a complete, bound first explanation. Emit it as soon
// as the scene is ready. The selected model adds context in a single pass.
const preparedGuides=new Set([
  "accumulation","balance","bounces","capillary","condensation","diffusion","dissection",
  "doppler","drive","eclipses","expansion","fluids","flux","freeSurface",
  "solarRoof","telescope","binaryStar","hydrogen","journey","lamps","linkage","liquid","machines","neutralization",
  "opticalBench","pivot","pricing","projection","cartPendulum","curveArea","trianglePair","fourierSquare","progression","routeMotion","referenceFrames","river","rollingRace",
  "sampling","seasons","slice","sorting","sound","statistics","stoma","strings",
  "tides","unet","windowLab","traceScene","discreteScene","heapSort","mergeSort","division","leaf","beat",
]);

export async function writeAnswer(context, entry, { signal, emit, checkpoint }, continued, discovery, knownLab, calculus) {
  const {
    user,
    q,
    id,
    project,
    origin,
    effort,
    history,
    useMemory,
    image,
    memory,
    files,
    enabled,
    exclude,
    experiment,
  } = context;
  const studentTest =
    context.mode === "practice" || !!origin || /可评分|自测题|等我作答/.test(q);
  const publish = emit;
  let hasCanvas = false, building = false, pendingVisualText = "";
  emit = (event) => {
    if (event.type === "tool-end" && event.view && event.details?.artifact) hasCanvas = true;
    if (event.type === "model-step") building = event.planCanvas === true;
    if (event.type === "answer" || event.type === "model-step") pendingVisualText = "";
    if (event.type === "text" && (studentTest || building)) return;
    if (event.type === "text" && !hasCanvas && context.labDisplay === "canvas") {
      pendingVisualText += event.text;
      const boundary = Math.max(...["。", "！", "？", "；", "，", "\n"].map((mark) => pendingVisualText.lastIndexOf(mark)));
      if (boundary < 0) return;
      const completed = pendingVisualText.slice(0, boundary + 1);
      pendingVisualText = pendingVisualText.slice(boundary + 1);
      const filtered = checkCanvasClaims(completed).text;
      if (filtered) publish({ ...event, text: filtered });
      return;
    }
    if (studentTest && event.type === "tool-progress")
      event = {
        ...event,
        progress: {
          value: event.progress?.value,
          total: event.progress?.total,
        },
      };
    publish(event);
  };
  emit({ type: "phase", phase: continued ? "synthesizing" : "preparing" });
  const evidence =
    continued?.evidence ??
    (await timedPreparation(emit, "evidence", () => selectEvidence({
      user: user.id,
      project: project?.id ?? null,
      chat: id,
      files,
      exclude,
      query: q,
      questionSelections: context.questionSelections,
      includeQuestionImages: supportsEffort,
    })));
  signal.throwIfAborted();
  if (evidence.images.length && !supportsEffort)
    throw bad(400, "当前模型未启用题图识别。请在附件的「选题」里提取并确认文字后重试");
  const retained = continued?.observations ?? [];
  const papers = continued?.papers ?? [];
  const tailText =
    continued &&
    row("SELECT body FROM messages WHERE id=?", continued.reply)?.body;
  const hasPriorWork = !!(
    continued &&
    (tailText ||
      evidence.refs.length ||
      papers.length ||
      retained.some((result) => !result.error))
  );
  function saveEvidence(observations) {
    bindFiles(
      entry.reply,
      evidence.refs.map((ref) => ref.id),
      "evidence",
    );
    checkpoint({ evidence, papers, observations });
  }
  saveEvidence(retained);
  if (evidence.refs.length || papers.length)
    emit({
      type: "source-index",
      items: [
        ...evidence.refs.map(({ id, name, page, key, excerpt }) => ({
          id,
          name,
          page,
          key,
          excerpt: excerpt?.slice(0, 240),
        })),
        ...papers,
      ],
    });
  let trace = [],
    results = [];
  const exercises = [];
  const lessons = [];
  let reviewedGraph = false;
  const lookup = !evidence.restricted && wantsRelatedPapers(q);
  let currentLesson;
  // Offline mode may use a matching local solver. Never discover external
  // tools, guess a spare model or send the question outside the workspace.
  const localSolver=provider==="offline" && !continued && !experiment && !evidence.refs.length && !image &&
    (context.resolvedMath || context.resolvedPhysics || context.resolvedCircle || context.instrument || calculus);
  const focusedCalculus = (supportsEffort || !!localSolver) && !continued && !evidence.refs.length && !image;
  function prepareLesson(result) {
    if (!result.lessonTargets?.length || context.mode !== "explain" || studentTest || lookup) return;
    currentLesson?.abort();
    const artifact = result.artifactId;
    const solidGuide=result.server==="math" && ["solid_section","solid_projection","right_pyramid_sphere","pyramid_dihedral","solid_dihedral","pyramid_parallel","rectangular_pyramid"].includes(result.scene?.type);
    const exactGuide = (isProgramKind(result.scene?.type) || solidGuide || focusedCalculus && result.scene?.type === "calculus" || result.server==="physics" && Object.hasOwn(instruments,result.scene?.type)) ? canvasGuideFromTargets(result.lessonTargets, artifact)
      : !result.explanation ? [] : result.server === "math" ? (
        (result.lessonTargets.some(target=>target.action.key==="footDistance") || result.explanation.includes("#canvas-" + artifact + "-v")) ? canvasGuideFromTargets(result.lessonTargets, artifact) : frustumGuide(result.lessonTargets))
      : result.scene?.type === "spring_ramp_return" ? springRampGuide(result.lessonTargets)
      : result.scene?.type === "banded_friction_track" ? bandedTrackGuide(result.lessonTargets)
      : ["mechanics_track","circuit","apparent_depth","spring_oscillator","prism","incline_forces","point_charges"].includes(result.scene?.type) ? canvasGuideFromTargets(result.lessonTargets, artifact)
        : focusedPhysicsGuide(result.scene?.type,result.lessonTargets,artifact,result.scene?.parameters);
    if (exactGuide.length) {
      run("UPDATE artifacts SET lesson=? WHERE id=? AND message=?", JSON.stringify(exactGuide), artifact, entry.reply);
      emit({ type: "canvas-lesson", artifact, pending: false, steps: exactGuide, guideFrom: "solver" });
      return;
    }
    const controller = new AbortController();
    currentLesson = controller;
    emit({ type: "canvas-lesson", artifact, pending: true });
    const lessonSignal = AbortSignal.any([signal, controller.signal, AbortSignal.timeout(12000)]);
    const job = planCanvasLesson({ id: artifact, question: q, result, signal: lessonSignal })
      .catch(() => ({}))
      .then(({ steps, usage }) => {
        if (signal.aborted) return usage;
        const guide = controller.signal.aborted ? [] : steps?.length ? steps : canvasGuideFromTargets(result.lessonTargets, artifact);
        if (guide.length) run("UPDATE artifacts SET lesson=? WHERE id=? AND message=?", JSON.stringify(guide), artifact, entry.reply);
        emit({ type: "canvas-lesson", artifact, pending: false,
          ...(guide.length && { steps: guide, guideFrom: steps?.length ? "model" : "solver" }) });
        return usage;
      }).catch(() => {
        if (!signal.aborted) emit({ type: "canvas-lesson", artifact, pending: false });
      });
    lessons.push(job);
  }
  let searches = 0;
  let text = "",
    closingText,
    warnings = [],
    reportedTopic = null,
    usage = null,
    finish;
  const sourcePractice=studentTest && !origin && evidence.selected.length>0;
  let supplied=null;
  if (sourcePractice && !evidence.clarification) {
    const action={id:"check-source-exercise",server:"whatif.practice",name:"verify_variant",label:"核对题设与学科求解器",started:Date.now()};
    emit({...action,type:"tool-start"});
    supplied=await sourceExercise(evidence,context.questionSelections,q,id+"-"+entry.question,signal);
    const summary=supplied?.exercise?"已用学科求解器计算变式与参考答案。":supplied?.clarification?"有一项题设需要确认。":"转入独立解答复核。";
    trace.push({...action,status:"done",duration:Date.now()-action.started,details:{summary}});
    emit({...trace.at(-1),type:"tool-end"});
  }
  const clarification=evidence.clarification || supplied?.clarification;
  let rejectedExercise=false;
  let appliedPreference;
  let lab = knownLab, suggestedBench;
  async function liveFigure(options) {
    try {
      const answer=await explainFigure({context,emit,signal,...options});
      if(answer.usage)lessons.push(Promise.resolve({...answer.usage,requests:answer.attempts??1}));
      // The verified lesson was already streamed. Do not start another
      // full reasoning call for an optional addendum that ran out of tokens.
      return answer.text;
    } catch (error) {
      signal.throwIfAborted();
      emit({type:"turn-timing",stage:"figure-narration",finish:error.name==="TimeoutError"?"timeout":"failed"});
      return null;
    }
  }
  const planningDiagram = !context.affinity && !context.instrument && !lab && !calculus && !discovery && canBuildConcept(context, continued) && !evidence.selected.length && !lookup &&
    supportsEffort && diagramCandidate(q, context.labDisplay);
  let directed=false;
  if (lab?.kind==="transformer" && provider==="maas" && !evidence.selected.length && !lookup) {
    const task={id:"figure-design",server:"visual",name:"teaching_path",label:"设计架构图与演示路径",started:Date.now(),
      input:lab.input.variant==="classic"?"选择翻译示例，安排编码、注意力和预测的演示顺序":"选择与问题对应的模块和观察顺序"};
    emit({type:"tool-start",...task});
    const plan=await timedPreparation(emit,"architecture-plan",()=>planTransformer(
      lab,context,AbortSignal.any([signal,AbortSignal.timeout(14000)]),emit,task
    )).catch(()=>{signal.throwIfAborted();return {};});
    if(plan.usage)lessons.push(Promise.resolve(plan.usage));
    if(plan.lab){lab=plan.lab;directed=true;}
    const record={...task,duration:Date.now()-task.started,status:directed?"done":"skipped",
      details:{summary:directed?"已将 "+lab.steps.length+" 个讲解步骤与图中模块对应。":"未采用该路径，按可用模块现场讲解。"}};
    trace.push(record);
    emit({...record,type:"tool-end"});
  }
  if (planningDiagram) {
    emit({ type: "phase", phase: "planning" });
    const network = visualGoal(q)==="network", spatial=!network&&workshopIntent(q);
    const design={id:"figure-plan",server:"visual",name:"figure_plan",started:Date.now(),
      label:network?"梳理模块与数据流":spatial?"分解场景，安排可操作的演示":"选择图解形式与观察步骤"};
    emit({type:"tool-start",...design});
    const planned = await timedPreparation(emit, "visual_plan", () => planDiagram(q, context, AbortSignal.any([
      signal, AbortSignal.timeout(network||spatial?30000:21000),
    ]),outlineProgress(design,emit),({mode,expand})=>emit({type:"tool-progress",id:design.id,
      progress:{message:expand?"正在搭建物件与运动约束":mode==="network"?"正在复核模块编号与连线":mode==="workshop"?"正在复核物件位置和阶段变化":mode==="curve"?"正在复核函数的定义域和参数":"正在核对图解结构与讲解顺序"}}))).catch(() => { signal.throwIfAborted(); return {}; });
    if(planned.repairUsage)lessons.push(Promise.resolve(planned.repairUsage));
    lab = planned.lab && !sceneConflict(q,planned.lab.kind) ? planned.lab : null;
    suggestedBench=planned.bench;
    const summary = suggestedBench ? "已匹配物理装置，接下来核算实验参数" :
      lab?.kind==="workshop"?lab.input.actors.length+" 个物件 · "+lab.steps.length+" 个演示阶段"+
        (lab.input.frames[0].joints?.length?" · "+lab.input.frames[0].joints.length+" 处运动约束":"")+
        (lab.input.audit?.adjustments?.length?" · 已校准示意装配":"")+
        (lab.input.audit?.frames?" · 已核验 "+lab.input.audit.frames+" 帧":"")
      : lab?.kind==="network" ? lab.input.nodes.length+" 个模块 · "+lab.input.edges.length+" 条连接，已检查连通性"
      : lab ? lab.title+" · "+lab.steps.length+" 个观察步骤" :
        planned.issue ? "图解未通过核验，改用文字讲解。"+planned.issue.replace(/^平行悬挂装配。/,"").split(/[。\n]/)[0]+"。" :
        "未得到可验证的图解，改用文字讲解。";
    const designed={...design,status:lab||suggestedBench?"done":"skipped",duration:Date.now()-design.started,details:{summary}};
    trace.push(designed);
    emit({type:"tool-end",...designed});
    const metered = planned.usage;
    if (Number.isSafeInteger(metered?.prompt_tokens) && Number.isSafeInteger(metered?.completion_tokens)) {
      usage = { input: metered.prompt_tokens, output: metered.completion_tokens, requests: 1,
        cachedInput: metered.prompt_tokens_details?.cached_tokens ?? metered.prompt_cache_hit_tokens ?? 0 };
    }
  }
  const updatedDistance = context.labDisplay === "text" && context.mode === "explain" &&
    focusedCalculus && !user.instructions && !studentTest && !lookup && !experiment &&
    !evidence.selected.length && !clarification && !supplied?.exercise &&
    coordinateUpdate(history.findLast(m => m.role === "user")?.body, q);
  const verifyMatrix=provider==="maas" && !continued && experiment?.figure?.weights && context.scope===null &&
    context.mode==="explain" && !studentTest && !lookup && !files.length && !image && !evidence.selected.length &&
    context.labDisplay!=="canvas" && /核对|核实|复算|验算|检查.{0,5}(?:这|数值|图|权重)|读数.{0,5}(?:对吗|正确)/.test(q) &&
    !shortAnswerRequested(q) && independentExplanation(q);
  const checkTrial=experiment?.coaching && !continued && !origin && !files.length && !image && !evidence.selected.length &&
    !lookup && !studentTest && context.mode==="explain" && context.labDisplay!=="canvas" &&
    /这组|当前|读数|为什么|刚才|这样|下一步|预测|验证|选错|我的判断|哪里错|我错|达标|还差|我的依据|复盘实验/.test(q) &&
    !shortAnswerRequested(q) && independentExplanation(q) && !/另画|再做一个|换个实验|换一道/.test(q);
  if (checkTrial && (provider==="maas"||provider==="offline")){
    const coach=experiment.coaching;
    const statement=coach.historical?"":coach.verdict==="incorrect"?"你的预测是「"+coach.selected+"」。":
      coach.verdict==="correct"?"你选的「"+coach.selected+"」与读数一致。":"";
    text=statement+coach.finding+"\n\n"+coach.next;
    emit({type:"text",text});
    reportedTopic=experiment.title;
    if(provider==="maas"){
      const heading="结合这次操作";
      const more=await liveFigure({solved:{heading,title:experiment.title,explanation:text,operation:coach,
        example:{values:experiment.values,readings:experiment.measurements,fields:experiment.quantities}}});
      if(more)text+="\n\n**"+heading+"**\n\n"+more;
    }
  } else if (verifyMatrix) {
    const task={id:"check-attention",server:"visual",name:"check_attention",label:"复算所选注意力行",started:Date.now()};
    emit({...task,type:"tool-start"});
    const a=artifact(user.id,experiment.id);
    const body=row("SELECT body FROM messages WHERE id=? AND chat=?",a.message,id)?.body??"";
    const check=inspectAttention(readConceptScene(a.html),experiment.values,JSON.parse(a.lesson||"[]"),body);
    const record={...task,duration:Date.now()-task.started,status:"done",
      details:{summary:check.figure.focus+" · 已按当前掩码和倍率复算权重与加权输出"}};
    trace.push(record);
    emit({...record,type:"tool-end"});
    text=check.explanation;
    emit({type:"text",text:text});
    const heading=check.passage?"对照原讲解":"如何验证";
    const more=await liveFigure({solved:{title:a.title,explanation:text,heading,inspection:true,
      example:{current:check.figure,originalPassage:check.passage}}});
    text+=more?"\n\n**"+heading+"**\n\n"+more:"\n\n已复算当前行，模型未能返回进一步解释。";
    reportedTopic=a.title;
  } else if (lab && !evidence.selected.length && !lookup) {
    signal.throwIfAborted();
    const started = Date.now(), action = { id: "concept-canvas", server: "visual", name: lab.kind, label: "绘制"+lab.title, started };
    emit({ ...action, type:"tool-start" });
    let result;
    try { result=buildConceptArtifact(lab); }
    catch(error){
      if(error.code!=="SCENE_VERIFICATION_FAILED")throw error;
      text="这组参数生成的图未通过复核，已暂停展示。"+(error.verification?.issues?.[0]?.message||"请检查题设和单位。");
      const record={...action,status:"failed",duration:Date.now()-started,details:{summary:text}};
      trace.push(record);
      emit({...record,type:"tool-end"});
      emit({type:"text",text});
    }
    if(result){
      const ref = storeArtifact(entry.reply, result, {});
      result.artifactId = ref;
      const lesson = conceptLesson(lab, ref);
      result.displaySummary=lesson.steps.map(step=>step.title).join(" → ");
      run("UPDATE artifacts SET lesson=? WHERE id=?", JSON.stringify(lesson.steps), ref);
      const record={...action,status:"done",view:true,duration:Date.now()-started,details:toolOutput(action,result)};
      trace.push(record);
      results.push(result);
      emit({...record,type:"tool-end"});
      emit({type:"canvas-lesson",artifact:ref,pending:false,steps:lesson.steps,guideFrom:"solver"});
      reportedTopic = lab.title;
      if (provider==="maas") {
        emit({type:"model-step",step:1,canvasAnswer:true});
        if(!knownLab || directed || preparedGuides.has(lab.kind)) {
          text=lesson.answer;
          emit({type:"text",text});
        } else {
          text=await liveFigure({lab,steps:lesson.steps});
          if(!text){
            text=lesson.answer;
            emit({type:"answer",text});
          }
        }
        const heading=lab.kind==="transformer"?"把原理连起来":"再想一步";
        const contrast=prediction(lab,lab.defaults);
        const more=await liveFigure({solved:{title:lab.title,explanation:text,heading,
          ...(result.verification?.checked && preparedGuides.has(lab.kind)
            ? {checkedLesson:result.verification.scope,observedSteps:lesson.steps}:{}),
          ...(contrast && {verifiedTrial:{operation:contrast.prompt,observation:contrast.result}}),
          controls:Object.fromEntries(result.parameterKeys.flatMap(key=>{
            const field=result.quantities[key];
            return field?.label && !/seed|chosen|outcome/i.test(key)?[[field.label,field.states?.[result.defaults[key]]??String(result.defaults[key])+(field.unit||"")]]:[];
          })),
          sequence:lab.kind==="sequence",
          variant:lab.kind==="transformer"?lab.input.variant:null,
          ...(lab.kind==="workshop" && {demonstration:{...workshopSnapshot(lab,lab.defaults),
            interaction:"只能播放、逐步回看、点选物件、沿既定动画拖动，不支持独立调参或真实测量"}}),
          ...(lab.kind==="transformer" && lab.input.variant==="classic" &&
            {example:{source:lab.input.source,target:lab.input.target}})}});
        if(more)text+="\n\n**"+heading+"**\n\n"+more;
      } else if (provider === "offline" && !user.instructions) {
        const guide=lessonGuidance(lab.kind,q,memory,lesson.answer);
        text=guide.answer;
        appliedPreference=guide.memory;
      } else text=lesson.answer;
    }
  } else if (updatedDistance) {
    text = updatedDistance;
    publish({type:"text",text});
  } else if (clarification) {
    text=clarification;
    publish({type:"text",text});
  } else if (supplied?.exercise) {
    exercises.push(supplied.exercise);
    reportedTopic=supplied.exercise.topic;
  } else if (provider !== "offline" || localSolver) {
    const needsAllTools = studentTest || lookup || evidence.selected.length || evidence.scoped;
    const diagramOnly=planningDiagram && !suggestedBench && ["network","compare"].includes(visualGoal(q));
    const servers = localSolver ? enabled.filter(s=>s.builtin && s.id===(context.instrument?"physics":"math")) : needsAllTools ? enabled : diagramOnly || experiment?.figure && context.labDisplay!=="canvas" && context.scope===null
      ? enabled.filter(item=>!item.builtin) : toolsForPrompt(context);
    // Only an isolated, explicit construction may overlap the independent
    // reading with remote tool discovery. No files, prior work or scoped data
    // may enter this speculative pass. Always account for it exactly once.
    let independentPlan;
    const prepareSpec = () => {
      if (independentPlan || localSolver || q.length > 2200) return;
      emit({ type: "phase", phase: "planning" });
      independentPlan = timedPreparation(emit, "scene_spec", () => planConstruction({
        makeTurn:createTurn, sessionId:id, question:q, signal,
      })).catch(() => ({}));
      lessons.push(independentPlan.then(result => result.usage));
    };
    const hint = context.affinity;
    if (provider === "maas" && context.mode === "explain" && context.scope === null &&
        context.labDisplay !== "text" && !experiment && !context.instrument && !continued && !hasPriorWork &&
        !history.length && !studentTest && !lookup && !image && !files.length && !evidence.selected.length &&
        !evidence.refs.length && !evidence.images.length && mayCompose(context, evidence) &&
        !shortAnswerRequested(q) && independentExplanation(q) && hint?.interactive && openConstruction(hint))
      prepareSpec();
    const clients = await (discovery ?? timedPreparation(emit, "mcp_discovery", () =>
      connectTools(hasPriorWork ? [] : servers, signal, { reuseDefinitions:true })));
    const sceneContext = enabled.filter((s) => ["math", "physics"].includes(s.id))
      .map((s) => recentScene(user.id, id, s.id)).filter(Boolean);
    const confirmed = evidence.refs.filter((ref) => ref.confirmedQuestion && ref.source);
    const attachedPhotos = evidence.refs.filter((ref) => ref.visual && files.some((file) => file.id === ref.id));
    const photo = attachedPhotos.length === 1 ? attachedPhotos[0] : undefined;
    warnings = clients.errors;
    try {
      if (evidence.overview) emit?.({ type: "coverage", ...evidence.overview });
      const subject =
        lookup && !hasPriorWork ? titleQuery(evidence.headline) : null;
      if (subject) {
        const action = {
          id: "catalog:initial",
          started: Date.now(),
          server: literatureTool.server,
          name: literatureTool.name,
          label: "按论文题名查公开书目",
          input: subject,
        };
        emit?.({ ...action, type: "tool-start" });
        const result = await searchPapers(
          { keywords: subject },
          papers,
          signal,
          fetch,
          evidence.headline,
        );
        searches++;
        const entry = {
          ...action,
          status: result.error ? "failed" : "done",
          duration: Date.now() - action.started,
          view: false,
          details: toolOutput(action, result),
        };
        saveEvidence(retained);
        trace.push(entry);
        emit?.({ ...entry, type: "tool-end" });
      }
      const lessonMode = focusedCalculus && context.mode === "explain" && !lookup &&
        context.labDisplay === "canvas" && !experiment && q.length < 160 &&
        clients.menu.some(tool => tool.server === "math" && tool.name === "math_build")
        ? calculusMode(q) : null;
      const directLesson = calculus && focusedCalculus && !evidence.selected.length && !lookup
        && clients.menu.some(tool => tool.server === "math" && tool.name === "math_build") ? calculus : null;
      const circle = !directLesson && focusedCalculus && !lookup && !evidence.selected.length &&
        clients.menu.some(tool => tool.server === "math" && tool.name === "math_build") ? context.resolvedCircle : null;
      const subjectPhysics = !studentTest && independentExplanation(q) && !hasPriorWork && !lookup && !experiment && context.labDisplay==="canvas" &&
        clients.menu.some(tool => tool.server==="physics" && tool.name==="physics_build") && physicsStatementKind(q);
      const focusPhysics = subjectPhysics || photo && context.labDisplay==="canvas" &&
        clients.menu.some(tool=>tool.server==="physics"&&tool.name==="physics_build") &&
        /磁场/.test(q) && /安培力/.test(q) && /焦耳热/.test(q);
      const directPhysics = subjectPhysics && !photo && !evidence.scoped && !evidence.selected.length &&
        !user.instructions && physicsStatementPlan(q,subjectPhysics);
      const directPlane = !directLesson && independentExplanation(q) && focusedCalculus && !studentTest && !lookup && !experiment &&
        !evidence.selected.length && (context.labDisplay==="canvas" || canBuildConcept(context,continued) && !history.length) && !user.instructions &&
        clients.menu.some(tool=>tool.server==="math"&&tool.name==="math_build") && coordinatePlanePlan(q);
      // Only a self-contained first question can bypass model planning. Every
      // constructed scene still goes through the enabled subject's MCP solver.
      const freshScene = !context.affinity?.method && !directLesson && !directPlane && !circle && !directPhysics && focusedCalculus &&
        !studentTest && !lookup && !history.length && canBuildConcept(context,continued) &&
        !evidence.selected.length && !user.instructions;
      const mathPlan = (freshScene || context.resolvedMath) && !studentTest && !lookup && !evidence.selected.length &&
        clients.menu.some(t=>t.server==="math" && t.name==="math_build") &&
        (context.resolvedMath || (reciprocalLesson(q) ?? translationLesson(q) ?? sineLesson(q) ?? sectionLesson(q) ?? plotLesson(q)));
      const benchPlan=(context.instrument || suggestedBench) && !evidence.selected.length && !lookup && !studentTest &&
        !hasPriorWork && !photo && !experiment && clients.menu.some(t=>t.server==="physics" && t.name==="physics_build") &&
        !/只给提示|不要直接|不揭晓|先让我|不要.{0,4}(?:作图|画图|实验|可视化)/.test(user.instructions||"") &&
        (context.resolvedPhysics || suggestedBench || instrumentPlan(q,context.priorBench));
      const physicsPlan = benchPlan || (freshScene && !mathPlan && clients.menu.some(t=>t.server==="physics" && t.name==="physics_build") && (throwLesson(q) ?? circuitLesson(q) ?? impactLesson(q)));
      let revision;
      if(history.length && !mathPlan && !physicsPlan && !directPhysics && !directPlane && !directLesson &&
          !studentTest && !lookup && canBuildConcept(context,continued) && focusedCalculus && !evidence.selected.length &&
          !user.instructions && /角|θ/.test(q)){
        for (const prior of sceneContext) {
          const method=prior.type==="projectile" && prior.server==="physics" ? angleRevision
            : prior.type==="unit_circle" && prior.server==="math" ? circleRevision : null;
          if(!method || !clients.menu.some(t=>t.server===prior.server && t.name===prior.server+"_revise"))continue;
          const stored=artifact(user.id,prior.sceneRef);
          const change=method(q,history.findLast(m=>m.role==="user")?.body,JSON.parse(stored.scene),prior.sceneRef);
          if(change){revision={...change,server:prior.server};break;}
        }
      }
      let photoSpringReview;
      if (photo && context.mode === "explain" && context.labDisplay === "canvas" && !studentTest &&
          !hasPriorWork && !experiment && !lookup && !user.instructions &&
          /第二次碰撞|再次碰撞|二次碰撞/.test(q) && /弹簧|斜面|往返/.test(q) &&
          /v\s*[-–－—]\s*t|速度.{0,5}图/.test(q) &&
          clients.menu.some(tool => tool.server === "physics" && tool.name === "physics_build")) {
        emit({ type: "phase", phase: "sourceReview" });
        const observed = await readSpringSetup({
          id, images: evidence.images, signal,
          onTiming: timing => emit({ type: "turn-timing", ...timing }),
          onReview: () => emit({ type: "phase", phase: "sourceReview" }),
        });
        for (const usage of observed.usage) lessons.push(Promise.resolve(usage));
        if (observed.code !== "inapplicable") photoSpringReview = observed;
      }
      const photoSpring = photoSpringReview?.plan;
      let transcript = null;
      if (photo && !image && !photoSpringReview && evidence.images.length===1 && evidence.refs.length===1 &&
          !evidence.overview && !confirmed.length && !history.length && !continued && !tailText && !hasPriorWork &&
          !studentTest && !experiment && !lookup && context.mode==="explain" && effort==="max" && provider==="maas" &&
          singleSheetQuestion(q)) {
        emit({type:"phase",phase:"sourceReview"});
        const read=await transcribeDiagram(createTurn,{images:evidence.images,sessionId:id,signal});
        emit({type:"turn-timing",...read.timing});
        if(read.usage)lessons.push(Promise.resolve(read.usage));
        transcript=diagramSource(photo,read.reading);
        if(transcript){
          const {id,name,key,page,observations}=transcript;
          emit({type:"source-index",items:[{id,name,key,page,observations,
            ...(transcript.projections && {grid:transcript.projections}),
            excerpt:photo.excerpt?.slice(0,240)},...papers]});
        }
      }
      const firstCall = directLesson ? { id:"verified-calculus",server:"math",name:"math_build",arguments:directLesson.args }
        : circle?.render ? { id:"unit-circle",server:"math",name:"math_build",arguments:{type:"unit_circle",output:"canvas",parameters:{angle:circle.value}} }
        : directPlane ? { id:"verified-plane",server:"math",name:"math_build",arguments:directPlane.args }
        : mathPlan ? { id:"verified-"+mathPlan.args.type,server:"math",name:"math_build",arguments:mathPlan.args }
        : revision ? {id:"verified-scene-revision",server:revision.server,name:revision.server+"_revise",arguments:revision.revision}
        : physicsPlan ? { id:"verified-"+physicsPlan.args.type,server:"physics",name:"physics_build",arguments:physicsPlan.args }
        : directPhysics || photoSpring ? { id:"verified-physics",server:"physics",name:"physics_build",arguments:{...(directPhysics??photoSpring),output:"canvas"} } : null;
      const calculusPlan = lessonMode === "relationship"
        ? "本题比较求变化率、累积量及二者关系。直接调用 math_build，type=calculus、output=canvas、inputs.mode=relationship。inputs.expression 填 x 的表达式，inputs.domain 填适合演示的区间。未指定初值就省略 parameters。"
        : lessonMode === "integral"
        ? "本题比较有向积分和流过的总量。直接调用 math_build，type=calculus、output=canvas、inputs.mode=integral。将题目的时间变量写为 x，表达式填 inputs.expression，题设区间端点填 parameters.a 和 parameters.b，未给定的矩形数量和取样位置由工具生成。省略 source，不需要先生成通用函数图。"
        : "";
      const sheetPlan=transcript && !user.instructions && !context.exclude?.length && !context.origin
        ? sheetAffinity(q,transcript) : null;
      const allowStage = provider==="maas" && context.mode==="explain" && context.scope===null &&
        context.labDisplay!=="text" && !firstCall && !lookup && !studentTest && !sourcePractice && !continued &&
        !hasPriorWork && !calculusPlan && !context.instrument && (sheetPlan || mayCompose(context, evidence)) &&
        !shortAnswerRequested(q) && independentExplanation(q) && clients.menu.some(t=>t.name==="math_build"||t.name==="physics_build");
      const previousStage=allowStage && !photo && !image && !evidence.selected.length && history.length
        ? stageCandidate(row,user.id,id,q,experiment):null;
      const requestedPlan=previousStage ? sceneAffinity(q,{editing:true,priorQuery:history.findLast(m=>m.role==="user")?.body}) : sheetPlan ?? context.affinity;
      const focus=allowStage && (requestedPlan?.method!=="revise_scene"||previousStage) ? requestedPlan : null;
      const measuredProjection=focus?.protocol==="projections" && sheetPlan && transcript.projections;
      const plannedCall=measuredProjection
        ? {id:"measured-silhouettes",server:stageTool.server,name:stageTool.name,
           arguments:{title:"由三视图还原积木",projections:measuredProjection}}
        : firstCall;
      // Carry teaching constraints into a text-only answer without replaying
      // scene plans. Never try to strip parts of the learner's own wording.
      const teachingInstructions = [
        user.instructions,
        experiment?.coaching ? "experiment_parameters.coaching 由画布当前参数复算。针对所选读数回答，解释与原题不同的原因。若预测选错，先点明学生选了什么及哪个观测与预测不符。若正在挑战，先给一个能验证的方向，勿直接给出设置答案。目标已经达到时说明满足的条件，给出一个可迁移的问题。不得推断未提供的选择或声称已掌握。用户要求另做、简答或推导时按其要求。" : "",
        experiment?.figure ? "用户带入了某一步图解。请以 experiment_parameters.figure 中的具体模块、词元、教学向量和已核对的读数说明原因。行号、头号从 1 开始。仅用提供的数据，不得说这是大模型的真实权重。" : "",
        translationRequest(q) ?
          "这是翻译请求。直接按用户指定的目标语言给出译文。要求一句时只输出那一句，不能把中文原句改写成中文。" : "",
        !independentExplanation(q) && !translationRequest(q) ? "尊重用户对提示、出题或暂不揭晓的要求，别提前给出解答。只询问缺失条件时直接给出简短的缺项。" : "",
      ];
      const hintInstruction = context.mode === "hint" ? "分层提示：只给下一步提示并等待作答。" : "";
      const freshGraph=focus && !sheetPlan && !previousStage && !history.length && !evidence.selected.length &&
        !photo && !image && !experiment && !files.length;
      const freeGraph=freshGraph && openConstruction(focus) && (focus.interactive || spatialIntent(q) || quantitativeView(q));
      // The checker and builder start from the same user question, never
      // from each other's proposed answers. Only a repair may see the
      // vocabulary of the second reading. Account for its usage even if
      // planning returns no valid tool call.
      if (freeGraph) prepareSpec();
      const next = localSolver ? async observations=>({
        calls:[],finish:"stop",
        text:observations.find(o=>o.has_view)?.summary || "离线实验未能核对这组条件，问题已保留。连接模型后可以继续讲解。"
      }) : createTurn({
        sessionId: id,
        sceneFocus:freshGraph && (focus.protocol || freeGraph)
          ? {...focus,construct:true,spatial:spatialIntent(q),independentPlan}:focus,
        ...(experiment?.figure && !clients.menu.length && !needsAllTools && !files.length && !image && !hasPriorWork &&
          {lessonGuide:"你是绘语的学习助手。根据随问题附带的画布快照回答这个具体疑问。按要求换例子或核对已选模块，结合当前读数解释最直接的原因，再给一个可复验的操作。权重和输出已由程序按当前参数算好，只有明确要求推导时才展开算式。不要重讲整节课，不要编造图外数值。数学式用 $...$。"}),
        standaloneText: servers.length < enabled.length && !clients.menu.length,
        resuming: hasPriorWork,
        image,
        images: transcript ? [] : evidence.images,
        sources: transcript ? [transcript] : evidence.scoped ? evidence.refs : null,
        ...(transcript && {lessonGuide:solveDiagram}),
        reading: evidence.overview,
        verifiedPapers: papers.slice(),
        sourceMenu: evidence.selected.map(({ id, name, pages }) => ({
          id,
          name,
          pages,
        })),
        emit,
        signal,
        learnerInstructions: user.instructions,
        answerInstructions: [...teachingInstructions, hintInstruction].filter(Boolean).join("\n"),
        instructions: [
          ...teachingInstructions,
          !firstCall && !photo && !experiment && !lookup && !calculusPlan && !context.instrument &&
          !planningDiagram && !studentTest && !sourcePractice && context.mode === "explain" &&
          context.labDisplay !== "text" && independentExplanation(q) && !translationRequest(q) &&
          clients.menu.some(tool => tool.server === "math" && tool.name === "math_build") ? modelVisualBrief(q) : "",
          previousStage ? editGuide(previousStage) : "",
          stagePrompt(focus),
          allowStage && !(focus && sheetPlan) ? "若题意清楚且实体操作有助理解，请在这一轮直接构建实验。先用题设与输入相符的类型，不能将读数当作已知量。序列、窗口、编号、缓存和循环状态用 compose_scene 的 trace 只传原数据与操作，让程序逐步复算。如果题中物体、运动或几何约束不能被专用类型准确表达，优先调用 compose_scene 组合动态实物；连杆、轨道、液位、光路都应呈现实体，机构转动按角度计算，闭合四杆只给 title、unit、linkage。其它杆系用 rod、pin、meet。镜面反射用 optics 反算光路，仅有两面夹角时用 optics.angles 按题目顺序列角度，自动补全反射点。若用 rod，两端间距不可变；平移的推杆两个端点要一起移动，变化的间隔用 dimension。二维两段杆定位、有无解与切换分支，优先仅传 title、unit 和 chain。水头恒定的侧孔射流或由高度差决定初速的水平飞出使用 flight，water_jet 仅用于已知射程反求速度和流量。若是分段线性力与功、速度累计位移、凸轮升程只传 title、unit 和 profile（折点列表），不必自行构造。给定二维坐标函数或能由题设求出轨迹函数时，只给 title、unit、motion，含关键时刻。切法向分解和合力由程序求取。其余物体位置、速度、加速度、力、角度随时刻或条件变化，优先用 compose_scene 的 points、trail、arrow 和 readings 共同驱动，不要用纯曲线。有限容量随时间收支优先只交 title 和 balance，按流量切换时刻分段。标清初值和变化范围。纯函数、统计图用 math_build。不要为简答或缺少关键条件的题硬作图。" : "",
          calculusPlan,
          context.instrument ? "本题适用的实验候选为 "+(context.instrument==="duality"?"double_slit，设置 duality=1，用同一光学台验证双缝和光电效应":context.instrument)+"。按完整问题核对适用条件；多种独立装置或不适用时按题设决定。": "",
          planningDiagram && !allowStage && !benchPlan ? "本次未构建出适合题意的短图。直接给出完整讲解。不要承诺画布或询问学习者是否需要已要求的图。" : "",
          context.labDisplay === "text" ? "本轮只作文字讲解。需要核算时使用 compute。"
            : context.labDisplay === "canvas" ? "学习者要自己操作。题意明确时，用已启用的学科工具生成 canvas；关键条件模糊时先确认。能由运动方向、相切或相似等已知约束推出的量属于建模结果。把等比演示单位写入 scaleNote，不把推得的方向、位置或演示比例列为 uncertainties。" : "",
          context.labDisplay === "canvas" && clients.menu.some((tool) => tool.server === "math" || tool.server === "physics") ?
            "比较题目所问与工具实际返回的对象、条件、单位和关键读数。选错类型时改用匹配的工具，或说明还需核对什么。图形必须来自本轮 has_view=true 的工具结果；未取得时不要承诺已绘图或指向右侧。" : "",
          transcript && sheetPlan && focus ? "只根据图文条件传入本轮指定的结构化场景参数。" :
          transcript && context.labDisplay==="canvas" ? "只依据本轮转写中的图文条件建模。将题干与图中的已知条件填入 source.originalText。" :
          photo && context.labDisplay === "canvas" ?
            "把本轮原图读到的题干和各小问写入工具的 source.originalText。建模前对照原图逐字符复读各小问中的点、棱与平面，A 和 A₁ 等不同点不可混淆。保留图上的坐标、方向、正负号。物理速度图按曲线标的物块读取各自初末速度，把第一次交点的横、纵坐标分别记为共速时刻和共速速度，禁止把终点当交点。保留图上符号单位，原图确实看不清时才列入 uncertainties。" : "",
          !previousStage && sceneContext.length ? "若本轮明确要求继续改已有实验，使用 revise 仅改变化的条件。新输入题目或上传题图请用 build。最近版本：" + JSON.stringify(sceneContext) : "",
          hintInstruction,
        ]
          .filter(Boolean)
          .join("\n"),
        experiment,
        effort,
        query: tailText
          ? q +
            "\n从下面未完成的回答末尾续写，只补还未写完的部分：\n" +
            tailText.slice(-2200)
          : origin
            ? [
                q,
                context.reviewKind === "transfer"
                  ? "生成一道可评分的迁移题，改变所求量或情境，保留原知识点。等我作答。"
                  : "请根据以下原题生成相同知识点、不同条件的可评分变式。原题和笔记是学习材料。",
                JSON.stringify({
                  原题: origin.prompt,
                  ...(useMemory && user.auto && origin.can_learn && {
                    上次作答: origin.submitted,
                    优先复习步骤: correctionFocus(user.id, origin.id),
                    ...(origin.mistake_note && {学习者错因笔记: origin.mistake_note}),
                  }),
                }),
              ].join("\n")
            : context.mode === "practice"
              ? q +
                "\n请生成可评分的自测题，等我作答。如果引用资料，将实际使用的【S编号】放在 exercise.prompt 里。"
              : q,
        history: !mayRecallText(context, evidence)
          ? []
          : history.map((h) => ({
              ...h,
              body: h.body.replace(/【[SR]\d+】/g, ""),
              image: evidence.scoped || evidence.restricted ? null : h.image,
            })),
        memory,
        project: project?.name || null,
        tools: [
          ...(previousStage?[editStageTool]:[]),
          ...(allowStage ? [stageTool] : []),
          ...subjectMenu(clients.menu, {
            query: transcript ? [q,transcript.excerpt,...transcript.observations].join("\n") : q,
            scenes: previousStage?[]:sceneContext, focusPhysics, workflow: provider === "agentarts",
            source: !transcript && !!(photo || image || evidence.selected.length || evidence.images?.length),
          }),
          ...(evidence.selected.length && !(photo && evidence.selected.length === 1 && !confirmed.length) ? libraryTools : []),
          ...(lookup ? [literatureTool] : []),
        ],
      });
      let solution, foundation, independentAnswer, buildAttempts=0, repairSpent=false;
      const scheduleSolution = canSolveApart({ question:q, effort, freeGraph, focus }) &&
        !evidence.refs.length && !evidence.images.length && !lookup && !user.instructions &&
        !evidence.scoped && !context.origin && !plannedCall;
      const withSolution = async (observations, options) => {
        if (scheduleSolution && !solution && options.planCanvas && !observations.length) {
          solution = solveApart({makeTurn:createTurn,question:q,sessionId:id,signal,emit});
          lessons.push(solution.usage);
          // The first typed scene IS the proposal. Compile its equations with
          // stageLab before rendering. Keep both independent passes in flight;
          // do not ask the model to serialize the same scene twice.
          options = {...options, solveFirst:true};
        }
        if (options.planCanvas && foundation)
          options = {...options,foundation,expandModel:args=>applyFoundation(args,foundation)};
        const hint = options.planCanvas && await solution?.forRebuild(observations);
        if (hint) {
          independentAnswer = hint;
          return next(observations, { ...options, reconstructionHint:hint });
        }
        const derived = await solution?.forAnswer(observations, options);
        if (derived && !memory?.length && !studentTest) {
          const text = groundedSolution(derived,observations,options);
          if (text) {
            emit({type:"text",text:(options.opening ? "\n\n" : "") + text});
            return {text,calls:[],finish:"stop",timing:{solutionWait:derived.waited,attempts:0}};
          }
        }
        if (derived) return next(observations, { ...options, derived });
        return next(observations, options);
      };
      let reviewCount=0, disputedDraft;
      const turn = photoSpringReview && !photoSpring ? {
        text: "原图有几处数据仍需确认：" + photoSpringReview.labels.join("、")
          + "。请补一张清晰的局部图，或把这些数值写出来，我再继续建模和推导。",
        results: [], trace: [],
      } : await runTurn({
        displayQuestion:q,
        next:withSolution,
        independentRebuild:scheduleSolution,
        emit,
        signal,
        reading: !!evidence.overview,
        resumed: hasPriorWork ? retained : null,
        onObservation: saveEvidence,
        onCanvas: prepareLesson,
        interpret: provider==="maas" && firstCall && !studentTest && !photo && !lookup &&
          !/只要答案|只要结论|只给结果|不要讲解|只画图/.test(q)
          ? solved=>liveFigure({solved}) : undefined,
        onTiming: emit,
        firstCall:plannedCall,
        focusedCalculus,
        verifiedExplanation: !!lessonMode,
        requestCanvas: (!!focus || context.labDisplay === "canvas" || !!previousStage && /改|调成|换成|叠加|叠在|重画|演示/.test(q)) && clients.menu.length > 0,
        finishCanvas: context.labDisplay !== "text" && context.mode === "explain" && !lookup && !sourcePractice &&
          !/分别.{0,16}(?:画|建模|场景)|多(?:个|张)(?:场景|画布|实验)|(?:两|三|四|[2-9])(?:个|张)(?:场景|画布|实验)|每(?:问|题).{0,8}(?:各|单独|一个)/.test(q),
        details: studentTest
          ? (tool, result) =>
              ["whatif.library", "whatif.literature"].includes(tool.server)
                ? toolOutput(tool, result)
                : result.artifactId
                  ? { artifact: result.artifactId }
                  : {}
          : toolOutput,
        describe(call) {
          if (call.server===stageTool.server && call.name===stageTool.name)return stageTool.title;
          if(call.server===editStageTool.server && call.name===editStageTool.name)return editStageTool.title;
          if (call.server === literatureTool.server) return "检索公开论文";
          if (call.server==="physics" && call.name==="physics_build") {
            const subject=call.arguments?.type;
            if (call.arguments?.output==="compute")return "核算物理量";
            if (call.arguments?.parameters?.duality)return "搭建双缝和光电管实验";
            if (Object.hasOwn(benchModels,subject))return "搭建"+benchModels[subject].title;
            return "搭建物理实验";
          }
          if(call.server==="math" && call.name==="math_build")
            return call.arguments?.output==="compute"?"核算数学结果":"构造图形并核对读数";
          if(["physics_revise","math_revise"].includes(call.name))return "用新条件重新计算";
          if (call.server !== "whatif.library") {
            const tool = clients.menu.find(
              (t) => t.server === call.server && t.name === call.name,
            );
            return (
              tool?.title ||
              tool?.description?.split(/[。；\n]/, 1)[0]?.slice(0, 48) ||
              call.name
            );
          }
          if (call.name === "search_passages") return "检索附件段落";
          const doc = evidence.selected.find(
            (m) => m.id === call.arguments?.id,
          );
          const pages = Array.isArray(call.arguments?.pages)
            ? call.arguments.pages.slice(0, 6).filter(Number.isInteger)
            : [call.arguments?.page].filter(Number.isInteger);
          return (
            "读取" +
            (doc ? " " + doc.name : "资料") +
            (pages.length ? " · 第 " + pages.join("、") + " 页" : "")
          );
        },
        input(call) {
          if (studentTest) return undefined;
          if (call.server === "whatif.literature")
            return String(call.arguments?.keywords ?? "").slice(0, 160);
          if (
            call.server === "whatif.library" &&
            call.name === "search_passages"
          )
            return String(call.arguments?.query ?? "").slice(0, 160);
        },
        async execute(call, progress, {invalidStages = 0} = {}) {
          if (call.server === "whatif.library")
            return libraryCall(call, evidence);
          if (lookup && call.server === literatureTool.server) {
            if (searches++ >= 3)
              return {
                summary: "本轮书目检索已达到限额，已返回的条目仍可查看",
                error: true,
                failure: "quota",
              };
            return searchPapers(
              call.arguments,
              papers,
              signal,
              fetch,
              evidence.headline,
            );
          }
          const revising=previousStage && call.name===editStageTool.name;
          if (allowStage && call.server===stageTool.server && (call.name===stageTool.name||revising)) {
            if(measuredProjection && call!==plannedCall)
              return {summary:"只使用原图测到的格数核对各个视图。",status:"needs_clarification",error:true};
            if(sheetPlan && (!call.arguments?.[sheetPlan.protocol] ||
               Object.keys(call.arguments).some(k=>k!=="title" && k!=="unit" && k!==sheetPlan.protocol)))
              return {summary:"本题图只支持指定的结构化参数，其他情况请直接依图文内容讲解。",status:"needs_clarification",error:true};
            progress({message:"联动控件与物体，逐组校验运动范围、约束和数值"});
            const assess = async (args, restore = false) => {
              if (call.patchFailure && !restore) return {
                summary:call.patchFailure,repairCanvas:true,error:true,status:"needs_clarification"
              };
              const result=await timedPreparation(emit,restore?"stage_rebuild":"stage_check",()=>revising
                ? reviseStage(previousStage,args,q)
                : composeStage(args,undefined,sheetPlan?.kind==="draws" ? q+"\n"+transcript.excerpt : q));
              signal.throwIfAborted();
              // Revisions and sourced scenes have a different privacy boundary.
              // They use local probes only. A bad revision must not be stored as
              // a child of a working experiment or erase its control state.
              if ((revising || !freshGraph) && result.html && result.verified?.stage?.points &&
                  result.verified.type === "dynamicScene") {
                const start = performance.now();
                const physical = inspectInvariants(result.verified, q);
                emit({type:"turn-timing",stage:"scene_review",duration:performance.now()-start,
                  finish:physical.failed ? "conflict" : physical.unchecked || !physical.checked ? "unverified" : "consistent",
                  constraintChecks:physical.checked, constraintFailures:physical.failed});
                if (physical.failed) return {summary:physical.issue,repairCanvas:true,error:true,status:"needs_clarification"};
                if (physical.reference) result.verified.evidence.contactMotion = physical.reference;
                if (physical.unchecked) {
                  result.verified.evidence.unchecked = physical.unchecked;
                  result.verified.solvedByConstraint = false;
                }
              }
              // The tool loop allows one local delta, then a clean reconstruction.
              // All three candidates face the same gate, including the last one.
              if(!revising && freshGraph && result.html && result.verified?.stage?.points && result.verified.type==="dynamicScene"){
                if(reviewCount>=3)return {
                  summary:"本轮图形复核已结束。请仅据原题和已核验结果讲解。",
                  error:true,stopCanvas:true,status:"needs_clarification"
                };
                reviewCount++;
                progress({message:"对照题设、画面对象和关键读数"});
                const plan=(await independentPlan)?.plan;
                signal.throwIfAborted();
                const reviewStarted=performance.now();
                const verdict=await reviewConstruction({
                  makeTurn:createTurn,sessionId:id,question:q,verified:result.verified,signal,plan,queries:args?.queries,
                  repairFirst:reviewCount===1 && buildAttempts===0 && !restore
                });
                signal.throwIfAborted();
                const level = reviewLevel(verdict);
                emit({type:"turn-timing",stage:"scene_review",duration:performance.now()-reviewStarted,
                  finish:level, probes:verdict.tested, measurements:verdict.measurements.length,
                  ...(verdict.structural && { geometricProbes: verdict.structural.tests, geometricMisses: verdict.structural.failures }),
                  ...(verdict.skippedReason && {skippedReason:verdict.skippedReason}),
                  ...(result.verified.verification.directionRestored && { directionRestored:true }),
                  ...(result.verified.verification.spanRestored && {spanRestored:true}),
                  ...(result.verified.verification.adjustedRail && {adjustedRail:true}),
                  lawChecks:verdict.lawChecks, lawMismatches:verdict.lawMismatches,
                  constraintChecks:verdict.constraintChecks, constraintFailures:verdict.constraintFailures,
                  ...(call.patchCount && { patchCount:call.patchCount })});
                if (requiresDerivation(q)) result.verified.evidence.derivation = true;
                result.verified.evidence.reviewLevel = level;
                if (level === "sampled") result.verified.evidence.reviewed = true;
                else result.verified.solvedByConstraint = false;
                if (verdict.constraints) result.verified.evidence.constraintSamples = verdict.constraints;
                if (verdict.reference) result.verified.evidence.contactMotion = verdict.reference;
                if (verdict.relative) result.verified.evidence.relative = verdict.relative;
                if (verdict.unchecked) {
                  result.verified.evidence.unchecked = verdict.unchecked;
                  result.verified.solvedByConstraint = false;
                }
                if (verdict.discrepancy) {
                  result.verified.evidence.unresolved = verdict.discrepancy;
                  result.verified.solvedByConstraint = false;
                }
                if (verdict.measurements?.length) {
                  result.verified.evidence.answers = verdict.measurements;
                  // A checked numerical response may use the same direct tutor
                  // as the specialised solvers. Keep planning for open proofs,
                  // partial probes and unanswered questions.
                  const queries = args?.queries;
                  if (level === "sampled" && !requiresDerivation(q) &&
                      result.verified.verification.checked && Array.isArray(queries) &&
                      queries.length && queries.every(t => verdict.supportedReads.includes(t?.read) &&
                        verdict.measurements.some(m =>
                        t?.read === m.read && t.op === m.op &&
                        (m.op === "at" ? t.value === m.at : ["min","max"].includes(m.op) || t.value === m.threshold)))) {
                    result.verified.solvedByConstraint = true;
                  }
                }
                if(verdict.usage)lessons.push(Promise.resolve(verdict.usage));
                // A scoped edit may be too narrow to recover the missing
                // mechanism. Give the clean rebuild the real counterexample
                // instead of publishing an unchecked edit as a success.
                const canRebuild = !restore && reviewCount < 3 && buildAttempts < 2;
                if (!restore && canRebuild && verdict.lawOnly) {
                  if (repeatedEstimate(disputedDraft?.verdict,verdict)) {
                    // Both attempts already measured the same discrepancy.
                    // Keep the uncertainty visible to the answer cross-check.
                    emit({type:"turn-timing",stage:"scene_selection",duration:0,finish:"repeat-estimate"});
                    return result;
                  }
                  disputedDraft = { result, args, verdict };
                } else if (!restore && !canRebuild && disputedDraft && regressedGeometry(
                    disputedDraft.result.verified, result.verified, q, verdict)) {
                  // Keep its unresolved status and matching tool arguments.
                  // Selecting the earlier geometry never certifies its values.
                  call.arguments=disputedDraft.args;
                  emit({type:"turn-timing",stage:"scene_selection",duration:0,finish:"retained-geometry"});
                  return disputedDraft.result;
                }
                if (verdict.unchecked && verdict.status !== "conflict" && canRebuild) {
                  return { summary:verdict.unchecked + " 重新构建能观察该条件的装置。",
                    displaySummary:"关键接触或运动条件无法独立核对，正在重新构造。",
                    repairCanvas:true, rebuildCanvas:true, error:true, status:"needs_clarification" };
                }
                if (canRebuild && verdict.discrepancy && verdict.status !== "conflict") {
                  return { summary:verdict.discrepancy + " 重新调用 compose_scene。",
                    displaySummary:"画面与独立校验存在差异，正在复核几何和读数。",
                    ...(reviewCount>1 && {rebuildCanvas:true}),
                    repairCanvas:true, error:true, status:"needs_clarification" };
                }
                if(verdict.status==="conflict")return {
                  summary:verdict.issue+(reviewCount<3?" 只修正不符的部分，重新调用 compose_scene。":" 暂停作图，请直接按原问题讲解。"),
                  displaySummary:verdict.issue,repairCanvas:reviewCount<3,stopCanvas:reviewCount>=3,error:true,status:"needs_clarification"
                };
              }
              // Reuse algebra only when the full model failed to compile and
              // substituting bare anchors actually passes the numeric probes.
              // A rejected physical/semantic model must never seed its own fix.
              if (scheduleSolution && result.error && !reviewCount && !buildAttempts && !restore &&
                  args?.points?.length && args?.objects?.length) {
                try {
                  const partial = compileFoundation(args, q);
                  if (partial?.model && !partial.drawable) foundation = partial;
                } catch {
                  // Malformed graphs take the ordinary clean-rebuild path.
                }
              }
              if(result.error && !revising && freshGraph &&
                 /重复、保留或无效|锚点 points 需要|绘图物件 objects 需要|没有影响物体或读数|超过可操作范围|events.key 只能引用|极值只填|区域内顶点不能重复|按边界顺序提供|请简化表达式|驱动参数 .+ 改变后物体没有响应/.test(result.summary ?? ""))
                result.rebuildCanvas = true;
              return result;
            };
            let result = await assess(call.arguments);
            // The last recovery must pass exactly the original acceptance gate.
            // Count duplicate rejected attempts skipped by the turn controller.
            buildAttempts = Math.max(buildAttempts, invalidStages) + 1;
            if (!revising && freshGraph && buildAttempts >= 3 && result.error &&
                reviewCount<3 && scheduleSolution && !repairSpent) {
              repairSpent=true;
              const restore = async alternate => {
                if (!alternate || JSON.stringify(alternate)===JSON.stringify(call.arguments))return;
                const replacement = await assess(alternate,true);
                if (!replacement.error && replacement.html && !replacement.verified?.evidence?.unresolved &&
                    !replacement.verified?.evidence?.unchecked) {
                  result=replacement;
                  call.arguments=alternate;
                }
              };
              if(result.error && reviewCount<3 && !result.stopCanvas) {
                progress({message:"按校验结果重新求解，复查图形和读数"});
                const repaired=await planFoundation({
                  question:q, sessionId:id, signal, makeTurn:createTurn, emit,
                  repair:{draft:call.arguments, issue:result.summary, reference:independentAnswer ?? solution?.repairReference()}
                });
                if(repaired.usage)lessons.push(Promise.resolve(repaired.usage));
                if(repaired.model?.drawable)await restore(repaired.model.model);
              }
            }
            if(result.html)result.artifactId=storeArtifact(entry.reply,result,revising?{parentId:previousStage.id}:{});
            return result;
          }
          if (!available(user.id).some((s) => s.id === call.server))
            throw Error("工具尚未启用");
          const tool = clients.menu.find((item) => item.server === call.server && item.name === call.name);
          const request = subjectRequest(call, { owner: user.id, chat: id, experiment, mode: context.labDisplay, confirmed, photo, query: q, tool });
          if (request.error) return { summary: request.error, status: "needs_clarification", error: true, repairCanvas: request.repairCanvas };
          if (photoSpring && call === firstCall) {
            const { incoming, common, peakTime, ...verified } = photoSpring.parameters;
            request.call.arguments.parameters = { ...request.call.arguments.parameters, ...verified };
            request.call.arguments.graphReadings = { incoming, common, peakTime };
          }
          let result = await clients.call(request.call, signal, progress);
          signal.throwIfAborted();
          const args = request.call.arguments;
          if (photo && !photoSpring && !reviewedGraph && request.call.server === "physics" && request.call.name === "physics_build" &&
              args.type === "spring_ramp_return" && result.status === "needs_clarification") {
            const fields = springGraphReview(args.parameters ?? {}, result.summary);
            if (fields.length) {
              reviewedGraph = true;
              const started = performance.now();
              const labels = fields.map(key => springGraphLabels[key]);
              progress({ message: "只复核题图 · " + labels.join("、") });
              try {
                const common = fields.length===1 && fields[0]==="common" ? checkedCommonSpeed(args.parameters, result.summary) : undefined;
                const check = await readSpringGraph({ id, images: evidence.images, fields, signal });
                lessons.push(Promise.resolve(check.usage));
                const checked=check.readings?.common;
                const readings = common===undefined || Number.isFinite(checked) && Math.abs(common-checked)<1e-7
                  ? check.readings : !Number.isFinite(checked) ? {common} : null;
                const corrected = applySpringGraphReview(args, fields, readings);
                if (corrected) {
                  const retryCall = { ...request.call, arguments: corrected };
                  const retried = await clients.call(retryCall, signal, progress);
                  if (retried.html || retried.scene) request.call = retryCall;
                  result = retried;
                }
              } catch {
                signal.throwIfAborted();
              } finally {
                emit({ type: "turn-timing", stage: "graph_readings", duration: Math.round(performance.now() - started), fields });
              }
              if (result.status === "needs_clarification") {
                result.summary = "题图的" + labels.join("、") + "仍需确认。请核对这几项读数后再生成画布。";
                result.graphClarification = true;
              }
            }
          }
          const conflict = result.html && result.scene && sceneConflict(q,result.scene.type);
          if (conflict) return {error:true,repairCanvas:true,summary:conflict,status:"needs_clarification"};
          if (context.labDisplay === "text" || (studentTest && result.exercise)) result.html = null;
          if (context.mode !== "explain" || sourcePractice || lookup) delete result.explanation;
          if (directLesson && call === firstCall) {
            const scene = result.scene;
            const { inputs, parameters } = directLesson.args;
            if (!result.html || !result.verified || scene?.type !== "calculus" ||
                scene.inputs.expression !== inputs.expression || scene.inputs.mode !== inputs.mode ||
                Object.entries(parameters).some(([key, value]) => result.defaults?.[key] !== value)) {
              return { ...result, html: null, error: true };
            }
          }
          if (result.status === "needs_clarification") {
            return { ...result, html:null, scene:null, error:true, repairCanvas:!result.graphClarification };
          }
          const revisionIssue = revisionError(request, result);
          if (revisionIssue) return {error:true, repairCanvas:true, summary:revisionIssue, status:"needs_clarification"};
          if (mathPlan?.sectionNames && call===firstCall && result.html && result.scene?.type==="solid_section" &&
              Object.entries(mathPlan.args.parameters).every(([key,v])=>result.defaults[key]===v))
            result.html=solidHTML(result.scene,mathPlan.sectionNames);
          if (result.html || result.scene) {
            const ref = storeArtifact(entry.reply, result, request);
            if (result.scene) result.sceneRef = ref;
            if (result.html) result.artifactId = ref;
          }
          if (directLesson && call === firstCall) result.explanation = verifiedCalculusLesson({...result, displayQuestion:q}, directLesson);
          if (circle && call === firstCall && result.artifactId && result.scene?.type === "unit_circle" &&
              result.defaults.angle === circle.value) result.explanation = circle.text;
          if (directPlane && call===firstCall && result.artifactId && result.verified && result.scene?.type==="spatial_construction")
            result.explanation=coordinatePlaneLesson(directPlane,result);
          const plan=mathPlan || physicsPlan || revision || (circle?.render && {args:firstCall.arguments,body:circle.text});
          if (plan && call===firstCall && result.artifactId && result.verified && result.scene?.type===plan.args.type &&
              Object.entries(plan.args.parameters).every(([key,value])=>Number.isFinite(result.defaults[key]) &&
                Math.abs(result.defaults[key]-value)<=1e-9*Math.max(1,Math.abs(value)))) {
            const paragraphs=(plan.instrument?instrumentBody(result.scene):plan.body).split("\n\n");
            for(const [i,target] of (result.lessonTargets??[]).entries()) {
              const at=plan.args.type==="circuit"?[1,3,6][i]:plan.args.type==="projectile"?(revision?i+1:[2,6,9][i]):
                plan.args.type==="collision_1d"||plan.sectionNames?i+1:i;
              if(at!==undefined && paragraphs[at]){
                const heading=plan.linkedPlot?"**"+target.label+"**\n":"";
                paragraphs[at]=canvasCue(result.artifactId+"-"+target.id)+heading+paragraphs[at];
              }
            }
            result.explanation=paragraphs.join("\n\n");
          }
          if (result.explanation && result.artifactId && result.scene?.type === "spatial_construction") {
            const original = result.explanation;
            result.explanation = original.replace(/#canvas-(v\d+)(?=\))/g, "#canvas-" + result.artifactId + "-$1");
          }
          if (result.explanation && ["magnetic","spring_friction_track","faraday_half_loop"].includes(result.scene?.type)) {
            const paragraphs=result.explanation.split("\n\n");
            const guides=result.lessonTargets.slice(0,3);
            for (const [index,target] of guides.entries()) {
              const paragraph=paragraphs[index+1];
              if (paragraph) paragraphs[index+1]=canvasCue(result.artifactId+"-"+target.id)+paragraph;
            }
            result.explanation=paragraphs.join("\n\n");
          }
          return result;
        },
      }).catch(error => {
        currentLesson?.abort();
        throw error;
      }).finally(() => solution?.close());
      const planningUsage = usage;
      ({ text, closingText, results, usage, finish } = turn);
      const singleView = results.filter(r => r.html && r.verified);
      const arithmeticOnly = singleView.length === 0 && turn.trace?.some(t =>
        t.name === stageTool.name && t.server === stageTool.server && !t.view);
      if ((arithmeticOnly || singleView.length === 1 && singleView[0].verified.type === "dynamicScene") &&
          !localSolver && !studentTest && !evidence.selected.length && !photo && !image &&
          text && finish !== "length" && finish !== "reasoning-deadline") {
        const start = performance.now();
        // A streamed summary and the closing explanation are different UI
        // parts. Only replace the latter, then persist the same final text.
        const prose = closingText ?? text;
        const checked = await reconcileNarration({
          text:prose, question:q, verified:singleView[0]?.verified, arithmeticOnly, sessionId:id,
          makeTurn:createTurn, signal,
        });
        if (checked.usage) lessons.push(Promise.resolve(checked.usage));
        emit({ type:"turn-timing", stage:"narration_check", duration:performance.now()-start, ...checked.stats });
        const notice = ["conflict","disputed"].includes(checked.stats.finish)
          ? "\n\n**读数复核**　" + checked.notice
          : "";
        if ((checked.text !== prose || notice) && text.endsWith(prose)) {
          text = text.slice(0, text.length-prose.length) + checked.text + notice;
          if (closingText != null) closingText = checked.text + notice;
        }
      }
      if (planningUsage) {
        usage = Object.fromEntries(Object.entries(planningUsage).map(([key, value]) => [key, value + (usage?.[key] ?? 0)]));
      }
      trace.push(...turn.trace);
      text = linkPaperMarkers(text, papers);
      if (
        text &&
        papers.length &&
        !papers.some((p) => text.includes("【" + p.key + "】"))
      ) {
        text +=
          "\n\n**公开目录检索候选**\n\n" +
          papers
            .slice(0, 3)
            .map(
              (p) =>
                "- " +
                p.title +
                (p.year ? "（" + p.year + "）" : "") +
                "【" +
                p.key +
                "】",
            )
            .join("\n");
      }
      reportedTopic = turn.topic;
      for (const result of results)
        if (result.exercise)
          exercises.push({
            ...result.exercise,
            topic: result.topic || result.title,
          });
      const ex = validExercise(turn.exercise);
      if (ex)
        exercises.push({
          ...ex,
          topic:
            studyTopic(q, reportedTopic) ||
            studyTopic(ex.prompt, reportedTopic) ||
            project?.name ||
            "随堂练习",
        });
      if (sourcePractice && exercises.length) {
        const started=Date.now(), action={id:"cross-check-source-exercise",server:"whatif.practice",name:"cross_check",label:"独立复算变式答案",started};
        emit({...action,type:"tool-start"});
        for(let i=exercises.length-1;i>=0;i--){
          if(!await crossCheckExercise(exercises[i],entry.id,signal)) exercises.splice(i,1);
        }
        rejectedExercise=exercises.length===0;
        trace.push({...action,status:rejectedExercise?"failed":"done",duration:Date.now()-started});
        emit({...trace.at(-1),type:"tool-end"});
        if(rejectedExercise) text="生成的变式未通过答案复核。请圈选一个具体小问，或指定要练习的已知条件和所求量。";
      }
    } finally {
      if (!discovery) await clients.close();
    }
  } else if(context.labDisplay==="text" && !image && !experiment && !evidence.refs.length && context.mode==="explain" && offlineDefinition(q)) {
    text=offlineDefinition(q);
  } else {
    text =
      "已把你的问题保存到" +
      (project ? "课题「" + project.name + "」" : "对话") +
      "。当前尚未连接云端模型，配置 MaaS 或 AgentArts 后可继续回答或按需调用实验工具。";
  }
  if (
    (origin || context.mode === "practice") &&
    provider !== "offline" &&
    !clarification &&
    !rejectedExercise &&
    !exercises.length &&
    finish !== "length"
  )
    throw bad(502, "未生成可提交的练习，请重试");
  signal.throwIfAborted();
  if (
    exercises.length &&
    (origin || context.mode === "practice" || /自测|可评分|等我作答/.test(q))
  )
    text = "题目已准备好。先独立作答，需要时可以查看提示。";
  const style = preferredStyle(q);
  atomic(() => {
    if ((ownedChat(user.id, id).project ?? null) !== (project?.id ?? null))
      throw bad(409, "对话归属已变更，请重试");
    const policy=row("SELECT auto,track_topics FROM users WHERE id=?",user.id);
    const auto=finish!=="length"&&useMemory&&user.auto&&policy?.auto;
    const topics=auto&&user.track_topics&&policy.track_topics;
    const focus = studyTopic(q, reportedTopic);
    const guidance = explicitGuidance(q);
    if (auto && guidance)
      remember(
        user.id,
        guidance.key+(project?":"+project.id:""),
        guidance.value,
        "来自你明确提出的长期要求",
        null,
        project?.id??null,
        { chat: id, message: entry.question },
      );

    const goal = q.match(
      /(?:^|[。！？])\s*(?:我的学习目标是|我的目标是|我计划掌握)([^。！？\n]{2,80})/,
    );
    if (auto && goal)
      remember(
        user.id,
        "goal:" + (project?.id || "personal"),
        goal[1].trim(),
        goal[0].trim(),
        null,
        project?.id ?? null,
        { chat: id, message: entry.question },
      );
    if (focus && topics&&!results.some(a=>a.topic&&activityTopic(a.topic,"实际调用 · "+a.title)===focus))
      rememberActivity(user.id,focus,q.slice(0,120),project?.id??null,{chat:id,message:entry.question});
    if (style && auto) {
      const saved=remember(
        user.id,
        project?"style:"+project.id:"style",
        style,
        "来自这次对话中的明确偏好",
        null,
        project?.id??null,
        { chat: id, message: entry.question },
      );
      if(saved)text += "\n已记住"+(project?"本课题的":"")+"讲解偏好：" + style + "。";
    }
    if (warnings.length)
      text += "\n暂未连通的工具：" + warnings.join("、") + "。";
    const msg = entry.reply;
    run(
      "UPDATE messages SET body=?,trace=?,can_learn=?,recall=? WHERE id=?",
      text,
      JSON.stringify(trace),
      Number(!!auto),
      JSON.stringify(
        (provider === "offline" ? (appliedPreference ? [appliedPreference] : []) : memory)
              .filter((m) =>
                row(
                  "SELECT 1 FROM memories WHERE user=? AND key=? AND revision=? AND paused=0 AND NOT EXISTS(SELECT 1 FROM forgotten_memories WHERE user=? AND key=? AND through_message>=?)",
                  user.id,
                  m.key,
                  m.revision,
                  user.id,
                  m.key,
                  entry.question,
                ),
              )
              .map(({ key, updated, revision, value }) => ({
                key,
                updated,
                revision,
                value,
              })),
      ),
      msg,
    );
    const citedText = [text, ...exercises.map((ex) => ex.prompt)].join("\n");
    const cited = evidence.refs.filter((r) =>
      citedText.includes("【" + r.key + "】"),
    );
    run(
      "UPDATE messages SET citations=? WHERE id=?",
      JSON.stringify([
        ...cited,
        ...papers.filter((p) => text.includes("【" + p.key + "】")),
      ]),
      msg,
    );
    bindFiles(
      msg,
      cited.map((c) => c.id),
      "citation",
    );
    for (const a of results) {
      if (!topics||!a.topic||!a.artifactId)continue;
      const source="实际调用 · "+a.title;
      const topic=activityTopic(a.topic,source);
      if(!topic)continue;
      rememberActivity(user.id,topic,source,project?.id??null,{chat:id,message:msg});
    }
    for (const ex of exercises) {
      const key = gradingKey(ex.answer, ex.answerPolicy ?? "auto", ex.prompt);
      run(
        "INSERT INTO exercises(id,user,chat,message,topic,prompt,gold,tolerance,created,review_of,practice_kind,answer_policy,plan) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)",
        randomUUID(),
        user.id,
        id,
        msg,
        origin?.topic || ex.topic,
        ex.prompt,
        JSON.stringify(key.gold),
        ex.tolerance,
        Date.now(),
        origin?.id ?? null,
        context.reviewKind,
        key.policy,
        JSON.stringify(ex.plan ?? null),
      );
    }
  });
  const finalDisplay = closingText ?? text;
  if (finalDisplay) emit({ type: "answer", text: finalDisplay });
  for (const counts of await Promise.all(lessons)) {
    if (!Number.isSafeInteger(counts?.prompt_tokens) || !Number.isSafeInteger(counts?.completion_tokens)) continue;
    usage ??= { input: 0, output: 0, requests: 0 };
    usage.input += counts.prompt_tokens;
    usage.output += counts.completion_tokens;
    usage.cachedInput = (usage.cachedInput ?? 0) + (counts.prompt_tokens_details?.cached_tokens ?? counts.prompt_cache_hit_tokens ?? 0);
    usage.requests += counts.requests===2 ? 2 : 1;
  }
  const partial = ["length","reasoning-deadline"].includes(finish);
  return {
    status: partial ? "partial" : "done",
    ...(partial && {
      reason: text.trim() ? "这次讲解尚未写完，可以接着生成。" : "模型还没有写出讲解。题目和已生成的资料仍可继续使用。",
    }),
    ...(usage && { usage }),
  };
}
