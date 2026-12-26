import { lessonReading } from "./scene-narration.mjs";
import { isProgramKind } from "./scene-kinds.mjs";
import { calculusOpening, calculusSampling } from "./calculus-answer.mjs";
import { canvasCue } from "../shared/canvas-lesson.mjs";
import { scheduleNarration } from "./trace-step-evidence.mjs";
import { canvasRecovery, checkCanvasClaims, withoutCanvas } from "./visual-answer.mjs";

// Settle model requests by ID before advancing to the next step.
const maxSteps = 6;
const maxCalls = 18;
const perBatch = 8;
const terminalPrompt =
  "工具阶段已结束。基于已取得的原文、工具结果和有效引用直接完成用户要求。证据未覆盖的内容要明确说明，不得声称已读未读到的页面，也不得继续请求工具。";
const canvasPrompt =
  "画布已展示。操作以实际控件为准，定值图引导观察。基于原题和这张画布逐问讲解。先给关键结论，再给推导和读数的对应关系。推导里的平方、正弦、角度与单位须分别核对。文字可以说明怎么用已存在的控件检验变式；不改变画布的初始题设。";

function stable(value) {
  if (Array.isArray(value)) return value.map(stable);
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(
    Object.keys(value)
      .sort()
      .map((key) => [key, stable(value[key])]),
  );
}
function keyFor(call) {
  return JSON.stringify([call.server, call.name, stable(call.arguments)]);
}

export async function runTurn({
  next,
  execute,
  describe,
  emit,
  signal,
  reading = false,
  resumed = null,
  input,
  details,
  onObservation,
  onCanvas,
  interpret,
  onTiming,
  requestCanvas = false,
  independentRebuild = false,
  finishCanvas = false,
  focusedCalculus = false,
  displayQuestion = "",
  verifiedExplanation = false,
  firstCall,
}) {
  const observations = resumed ? [...resumed] : [],
    trace = [],
    results = [];
  const prior = new Map();
  let usage = null,
    count = 0;
  function metering({ usage: value, timing }) {
    const { prompt_tokens, completion_tokens } = value || {};
    const cached =
      value?.prompt_tokens_details?.cached_tokens ??
      value?.prompt_cache_hit_tokens;
    if (
      !Number.isSafeInteger(prompt_tokens) ||
      !Number.isSafeInteger(completion_tokens)
    )
      return;
    usage ??= { input: 0, output: 0, requests: 0 };
    usage.input += prompt_tokens;
    usage.output += completion_tokens;
    // Count transport attempts, but only add tokens actually reported by the provider.
    usage.requests += timing?.attempts ?? 1;
    if (Number.isSafeInteger(cached))
      usage.cachedInput = (usage.cachedInput || 0) + cached;
  }
  function reportModel(step, started, response, continuation = false) {
    onTiming?.({ type: "turn-timing", stage: "model", step,
      duration: Math.round(performance.now() - started), calls: response?.calls?.length ?? 0,
      ...(response?.finish && { finish: response.finish }),
      ...(response?.timing && { ...response.timing }),
      ...(continuation && { continuation: true }),
    });
  }
  let final = !!resumed;
  let canvasAnswer = false;
  let calculusAnswer, opening = "", constructed, composed;
  let recovery = false, recoveryNext = false, fallbackText = "";
  let repairNext = false, repaired = false;
  let invalidStages = 0;
  const failedTools=new Map();
  const failureCounts=new Map();
  let repairCount=0;
  let rejectedRepeat=false;
  const modelledCanvas=/^(?:math|physics)_(?:build|revise)$|^(?:compose|revise)_scene$/;
  const evidenceNote = "按 evidence.initial 和 observations 中已复算的关键帧讲解，read 的数值名对应 values。讲清 law，分清控制量、测量量和单位。勿猜测装配、坐标或补造手势。";
  const toolSteps = reading ? 2 : maxSteps;
  for (let step = 1; step <= maxSteps + 1; step++) {
    signal.throwIfAborted();
    final ||= step > toolSteps || count >= maxCalls;
    const planCanvas = !reading && !final && (requestCanvas && (!observations.length || recoveryNext) || repairNext);
    const localPlan = step === 1 && firstCall;
    if (!localPlan) emit?.({ type: "model-step", step, final, ...(planCanvas && { planCanvas: true }),
      ...(repairNext && { repair:true }), ...(canvasAnswer && { canvasAnswer:true }) });
    const modelStarted = performance.now();
    let response;
    const view = !reading && observations.findLast(item => item.has_view);
    const cueOptions = view?.canvasCues;
    const schedule = scheduleNarration(view);
    const cueNote = schedule ? schedule.note : cueOptions?.length ? " 按语义选择少量正确的画布标记，原样放在对应段落开头或标题文字前面，并留一个空格。摘要不要加标记。可用标记：" +
      cueOptions.map(({ marker, label }) => marker + label).join("、") : "";
    const finishView = result => {
      const text = schedule ? schedule.bind(result.text) : result.text;
      return { ...result, ...(opening ? { text: opening + "\n\n" + text, closingText: text } : { text }), trace, results, usage };
    };
    const note = canvasAnswer ? canvasPrompt+(constructed?" 初始读数由公式复算，仍要独立核对公式是否满足题设。不要把示意当实测。先直接给所求量与理由，再给可复验的观察方法。若有 sweep，逐列核对初值和边界值，遵守 linkage.law 约束。若有 areaExtrema 或 metricExtrema，以 control 对应 x，使用已核验的 formula 与 candidates，配方或求导后代回极值点检查，不能改写最值。只推荐范围内能调到的值。只引用已给出的控件与读数，不猜测柱形、颜色、图例或额外操作。":"") : final ? terminalPrompt : recoveryNext ? canvasRecovery : repairNext
      ? "据反馈只修改不成立的参数和连接，保留题设。若不能表达，用正文解题或询问缺失的题设。正文不叙述报错、接口字段和尝试过程。" : "";
    try {
      response = localPlan ? { calls: [firstCall] } : await next(observations, {
        final, canvasAnswer, calculusAnswer, opening, note: note + (composed?evidenceNote:"") + cueNote, planCanvas,
        recoverFirstPlan: step === 1 && !final && !reading && !resumed && !observations.length,
        verifiedExplanation: (verifiedExplanation && !!calculusAnswer) || !!composed?.verified?.solvedByConstraint,
      });
    } catch (error) {
      signal.throwIfAborted();
      if (error?.code === "MODEL_STREAM_INTERRUPTED" && usage) error.turnUsage = { ...usage };
      if (!recovery || observations.some((item) => item.has_view)) throw error;
      return { calls: [], text: withoutCanvas(fallbackText, true), trace, results, usage, finish: "stop" };
    } finally {
      if (!localPlan) reportModel(step, modelStarted, response);
    }
    recoveryNext = false;
    repairNext = false;
    metering(response);
    if (!response.calls.length) {
      if (observations.some((item) => item.has_view)) {
        if (calculusAnswer && ["length", "reasoning-deadline"].includes(response.finish)) {
          // Keep whole paragraphs if the reasoning budget ran out during prose.
          const boundary = response.text?.lastIndexOf("\n\n") ?? -1;
          const completed = boundary > 0 ? response.text.slice(0, boundary).trim() : "";
          if (response.text) emit?.({ type: "answer", text: completed });
          emit?.({ type: "model-step", step: step + 1, final: true });
          const started = performance.now();
          let continuation;
          try {
            continuation = await next(observations, {
              final: true, canvasAnswer: false, synthesize: true, calculusAnswer, opening, completed,
              note: canvasPrompt + cueNote,
            });
            metering(continuation);
            if (!continuation.calls.length && continuation.text) {
              const text = [opening, completed, continuation.text].filter(Boolean).join("\n\n");
              return { ...continuation, text, closingText: continuation.text, trace, results, usage };
            }
          } catch (error) {
            signal.throwIfAborted();
            if (!opening && !completed) throw error;
          } finally {
            reportModel(step + 1, started, continuation, true);
          }
          return { ...response, text: [opening, completed].filter(Boolean).join("\n\n"), closingText: "", finish: "length", trace, results, usage };
        }
        if (!reading && ["length","reasoning-deadline"].includes(response.finish)) {
          const calculus = observations.some(item => item.has_view && item.verified?.type === "calculus");
          // The first max-effort attempt has exhausted its budget. Reuse the
          // evidence without replaying a second reasoning loop or building again.
          emit?.({type:"phase",phase:"recovering"});
          // A replacement owns the same visible paragraph as the draft.
          // Changing the display step would orphan the cut text in replay.
          const replaceFragment = !!response.text?.trim();
          emit?.({ type: "model-step", step: replaceFragment ? step : step + 1, final: true });
          const started=performance.now();
          let concise;
          try {
            concise = await next(observations, {
              ...(replaceFragment && { replaceFragment: true }),
              final: true,
              canvasAnswer: false,
              synthesize: true,
              opening,
              note: (calculus
                ? "基于已经核验的画布，直接写清学习者提出的概念、关键公式与对应操作。保留多问的必要结论。控制在约600字以内，以实际画布和工具读数为准。"
                : "按原问题逐项推导并代回核对量纲、方向和临界条件。实际读数只代表画布当前模型，若与原题冲突要指出。用具体输入和读数说明如何复验。") + cueNote,
            });
            metering(concise);
            if (!concise.calls.length && concise.text?.trim() &&
                (!["length","reasoning-deadline"].includes(concise.finish) || !replaceFragment)) {
              if (replaceFragment) emit?.({ type:"answer", text:concise.text });
              return finishView(concise);
            }
          } catch {
            signal.throwIfAborted();
          } finally {
            reportModel(step+1,started,concise,true);
          }
        }
        return finishView(response);
      }
      const badPlan = response.finish === "invalid-tool";
      const retryPlan = requestCanvas && !recovery && !final && step < toolSteps;
      // A failed graph can exhaust the reasoning budget partway through an
      // equation. Replace that fragment atomically instead of concatenating
      // a second explanation or accidentally opening the tool loop again.
      const cutAfterGraph = final && !reading && response.finish === "length" &&
        !!response.text?.trim() && observations.length > 0 &&
        observations.every(o => o.error && o.server === "visual" && o.tool === "compose_scene");
      if (cutAfterGraph || ((["length","reasoning-deadline"].includes(response.finish) || badPlan && !retryPlan)
          && !response.text?.trim() && !fallbackText)) {
        emit?.({ type:"phase",phase:"recovering" });
        emit?.({ type:"model-step", step:cutAfterGraph ? step : step + 1, final:true });
        const started = performance.now();
        let recovered;
        try {
          recovered = await next(observations, {
            final:true,synthesize:true,
            ...(cutAfterGraph && {replaceFragment:true}),
            note:"从题设列式并逐步计算，最后再给统一结论。先把结果代回约束核对并检查量纲，避免在推导前猜报数值。只使用已明确的题设与资料。没有生成画布，请用正文中的具体数字、公式、分组比较或示意辅助理解，不要提及打开实验或调用工具。",
          });
          metering(recovered);
          if (!recovered.calls.length && recovered.text?.trim() &&
              (!cutAfterGraph || !["length","reasoning-deadline"].includes(recovered.finish))) {
            if (cutAfterGraph) emit?.({type:"answer",text:withoutCanvas(recovered.text,true)});
            return {...recovered,text:withoutCanvas(recovered.text,requestCanvas),trace,results,usage};
          }
        } catch (error) {
          signal.throwIfAborted();
          if (cutAfterGraph) return {...response,text:withoutCanvas(response.text,true),trace,results,usage};
          // Keep any partial prose in the stream and record why the final
          // attempt stopped. Do not label the failed call as an empty answer.
          if (usage) error.turnUsage = { ...usage };
          throw error;
        } finally {
          reportModel(step+1,started,recovered,true);
        }
        if (cutAfterGraph) return {...response,text:withoutCanvas(response.text,true),trace,results,usage};
        return {...response,trace,results,usage};
      }
      const checked = checkCanvasClaims(response.text);
      if (retryPlan) {
        fallbackText = checked.text;
        recovery = true;
        recoveryNext = true;
        emit?.({ type: "answer", text: "" });
        continue;
      }
      const missing = requestCanvas && observations.some(item=>item.error && modelledCanvas.test(item.tool));
      const text = withoutCanvas(checked.text || fallbackText, checked.claimed || recovery || missing);
      return { ...response, text, trace, results, usage };
    }
    if (final) throw Error("上游忽略了收束指令，请重试本轮");
    if (response.calls.length > 64)
      throw Error("模型返回了异常数量的工具请求，请重试");
    let calculusScene;
    constructed = undefined;
    let admitted = 0,
      advanced = false,
      stopCanvas = false,
      repairable = false,
      solvedMathCanvas = false;
    for (const call of response.calls) {
      signal.throwIfAborted();
      const id = step + ":" + call.id;
      const action = {
        id,
        step,
        server: call.server,
        name: call.name,
        label: describe(call),
        ...(input && { input: input(call) }),
      };
      const key = keyFor(call);
      const readOnly = ["whatif.library", "whatif.literature"].includes(
        call.server,
      );
      let result = readOnly ? prior.get(key) : null;
      let status = "done";
      const started = Date.now();
      if (result) status = "cached";
      else if (stopCanvas && modelledCanvas.test(call.name)) {
        // Finish every call ID in this batch, without publishing a later
        // unchecked scene after the reviewer closed the repair window.
        status = "skipped";
        result = { error: true, summary: "本轮已停止建模，请按原问题讲解。" };
      }
      else if (failedTools.has(key)) {
        status="skipped";
        result={error:true, summary:"同一组建模条件已被拒绝，未重复执行。"+failedTools.get(key)};
        if (independentRebuild && invalidStages===1 && call.server==="visual" && call.name==="compose_scene" &&
            observations.length===1 && observations[0].error && observations[0].tool===call.name) {
          // Do not run the duplicate. Reserve the last attempt for an
          // independent reconstruction, with a fresh prompt and derivation.
          result.rebuildCanvas = result.repairCanvas = advanced = true;
        } else rejectedRepeat=true;
      }
      else if (admitted >= perBatch || count >= maxCalls) {
        status = "skipped";
        result = {
          summary:
            "本批其余请求已收束。请优先使用已取回的资料，合并页码后再补读关键页。",
          error: true,
        };
      } else {
        admitted++;
        count++;
        advanced = true;
        emit?.({ ...action, type: "tool-start" });
        try {
          let lastProgress = 0;
          result = await execute(call, (progress) => {
            const now = Date.now();
            if (now - lastProgress < 160 || signal.aborted) return;
            lastProgress = now;
            emit?.({ ...action, type: "tool-progress", progress });
          }, { invalidStages });
          if (result.error) status = "failed";
        } catch (error) {
          signal.throwIfAborted();
          status = "failed";
          result = {
            summary: "工具未能完成请求。请用已有证据继续，必要时换一种方式。",
            error: true,
            failure:
              error?.code === -32602
                ? "invalid-input"
                : error?.code === -32001
                  ? "timeout"
                  : "tool",
          };
        }
        signal.throwIfAborted();
        if (readOnly && !result.error) prior.set(key, result);
        if (!result.error) results.push(result);
      }
      if(modelledCanvas.test(call.name) && ["visual","math","physics"].includes(call.server) &&
        result.error && (result.repairCanvas || result.failure==="invalid-input") && !reading && !localPlan){
        // A schema rejection is deterministic; a timeout is not. Avoid both
        // replaying the same invalid object and rewriting irrelevant fields
        // while repeating the very same error.
        const reason=String(result.displaySummary||result.summary||"").slice(0,240);
        failedTools.set(key,reason);
        const signature=call.server+"."+call.name+" "+reason;
        const n=(failureCounts.get(signature)||0)+1;
        failureCounts.set(signature,n);
        invalidStages++;
        // A scoped patch cannot change the topology or control ranges.
        // A repeated symptom after a real edit still warrants one clean build.
        if(n>=2 && !call.patchCount && !(independentRebuild && invalidStages===2 &&
          call.server==="visual" && call.name==="compose_scene"))rejectedRepeat=true;
      }
      if (result.error && result.stopCanvas === true && call.server === "visual") stopCanvas = true;
      repairable ||= result.repairCanvas === true || result.failure === "invalid-input";
      const entry = {
        ...action,
        status,
        view: !!result.html,
        started,
        duration: Date.now() - started,
        ...(details && { details: details(call, result) }),
      };
      trace.push(entry);
      if (localPlan && result.error) {
        emit?.({ ...entry, type: "tool-end" });
        continue;
      }
      observations.push({
        callId: call.id,
        server: call.server,
        tool: call.name,
        summary: result.summary,
        ...(result.rebuildCanvas && {rebuildCanvas:true}),
        has_view: !!result.html,
        ...((requestCanvas || finishCanvas || (focusedCalculus && result.scene?.type === "calculus")) && result.html && result.artifactId && result.lessonTargets?.length && {
          canvasCues: result.lessonTargets.map(({ id, label }) => ({
            marker: canvasCue(result.artifactId + "-" + id), label,
          })),
        }),
        ...(result.verified && { verified: result.verified }),
        ...(result.status && { status: result.status }),
        ...(result.sceneRef && { sceneRef: result.sceneRef, version: result.scene?.version }),
        error: !!result.error,
      });
      onObservation?.(observations);
      emit?.({ ...entry, type: "tool-end" });
      if (entry.view && result.artifactId && !result.error) onCanvas?.(result);
      if (result.server==="visual" && isProgramKind(result.scene?.type) && result.verification?.ok && result.verified && result.artifactId && entry.view && !result.error)composed=result;
      const verifiedMath = result.server === "math" && !!result.verified && !!result.artifactId && entry.view && !result.error;
      solvedMathCanvas ||= verifiedMath;
      if(verifiedMath && result.scene?.type==="constructed_plot" && result.verification?.checked) constructed=result;
      if (verifiedMath && result.scene?.type === "calculus") calculusScene = result;
      if (requestCanvas && result.graphClarification) {
        emit?.({ type: "answer", text: result.summary });
        return { calls: [], text: result.summary, finish: "stop", trace, results, usage };
      }
      if ((requestCanvas || localPlan || finishCanvas) && !reading && response.calls.length === 1 && entry.view && !result.error && result.explanation) {
        if (localPlan && interpret) {
          emit?.({type:"text",text:result.explanation});
          const hint=await interpret(result);
          signal.throwIfAborted();
          const text=result.explanation+(hint?"\n\n**从图上再看一步**\n\n"+hint:"");
          return {calls:[],text,finish:"stop",trace,results,usage};
        }
        emit?.({ type: "answer", text: result.explanation });
        return { calls: [], text: result.explanation, finish: "stop", trace, results, usage };
      }
    }
    canvasAnswer = (finishCanvas || localPlan) && !reading && response.calls.length === 1 &&
      (!!composed || (solvedMathCanvas && (requestCanvas || !!constructed || (focusedCalculus && !!calculusScene))));
    if (canvasAnswer && composed && !opening) {
      opening=composed.summary;
      emit?.({type:"answer",text:opening});
    }
    if(canvasAnswer && constructed && !opening){
      const {values,controls}=constructed.verified;
      const list=Object.entries(values??{}).filter(([,r])=>Number.isFinite(r.value)).slice(0,3);
      if(list.length && controls?.length){
        const clean=s=>String(s).replace(/[\x00-\x1F\x7F<>\[\]*`$\\]/g,"").slice(0,36);
        const fmt=lessonReading(displayQuestion);
        const control=controls.find(c=>Number.isFinite(constructed.defaults?.[c.key]));
        if(control){
          opening="**先看初始状态。** "+clean(control.label)+"为 "+constructed.defaults[control.key]+" 时，"+
            list.map(([key,r])=>clean(key)+"约为 "+fmt(r.value)).join("，")+"。";
          emit?.({type:"answer",text:opening});
        }
      }
    }
    if (focusedCalculus && canvasAnswer && calculusScene) {
      const { scene, verified, lessonTargets = [] } = calculusScene;
      opening = calculusOpening({...calculusScene, displayQuestion});
      if (opening) emit?.({ type: "answer", text: opening });
      const initialParameters = calculusScene.defaults ?? scene.parameters;
      const values = Object.fromEntries(Object.entries(initialParameters).filter(([key]) => key !== "sample"));
      const sampling = calculusSampling(initialParameters);
      calculusAnswer = {
        inputs: scene.inputs,
        initialParameters: values,
        ...(sampling && { sampling }),
        readings: verified.values,
        ...(verified.signedRegions?.length && { signedRegions: verified.signedRegions }),
        controls: verified.controls,
        targets: lessonTargets.map(({ label, detail }) => ({ label, guidance: detail?.guidance })),
      };
    }
    final = stopCanvas || canvasAnswer || !advanced || count >= maxCalls || step === toolSteps || invalidStages >= 3 || rejectedRepeat;
    if ((requestCanvas || finishCanvas) && !reading && !final && (!repaired || (invalidStages>0 && repairCount<2)) && repairable && !observations.some(item => item.has_view)) {
      repairNext = true;
      repaired = true;
      repairCount++;
    }
  }
  throw Error("资料整理未完成，请重试本轮");
}
