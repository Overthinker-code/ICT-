import { randomUUID } from "node:crypto";
import { figureSnapshot } from "../labs/architecture.mjs";
import { artifact, readingView } from "./artifacts.mjs";
import { readConceptScene } from "./concept-lab.mjs";
import { ownedMistake } from "./exercise-records.mjs";
import { bad, ownedChat, ownedProject, str } from "./http-input.mjs";
import { reviewPrediction } from "./lab-evidence.mjs";
import { currentObservation } from "./lab-replay.mjs";
import { fileInProject, fileList } from "./materials.mjs";
import { contextFor } from "./memory.mjs";
import { supportsEffort } from "./model.mjs";
import { ownedQuestions } from "./question-selections.mjs";
import { available, memories, prefs, row, rows } from "./store.mjs";
import { presentationMode } from "./subject-tools.mjs";
import { workshopSnapshot } from "./workshop.mjs";

export function prepareTurn(user, body, continued) {
  const q = str(body.query, 3000),
    chat = body.chat ? ownedChat(user.id, body.chat) : null;
  const id = chat?.id || randomUUID(),
    project = ownedProject(user.id, chat ? chat.project : body.project);
  let experiment = null;
  if (body.experiment != null) {
    const item = artifact(user.id, str(body.experiment.id, 80));
    if (!chat || item.chat !== chat.id)
      throw bad(400, "请选择当前对话中的实验");
    const ids = body.experiment.readingIds;
    let observation;
    if (ids !== undefined) {
      if (
        !Array.isArray(ids) ||
        ids.length < 1 ||
        ids.length > 2 ||
        new Set(ids).size !== ids.length ||
        ids.some((k) => typeof k !== "string")
      )
        throw bad(400, "请选择一至两条不同的实验记录");
      const readings = ids.map((key) => {
        const r = row(
          "SELECT id,captured,snapshot FROM experiment_readings WHERE artifact=? AND id=?",
          item.id,
          key,
        );
        if (!r) throw bad(404, "实验记录不存在");
        return readingView(r);
      });
      observation = { values: {}, measurements: {}, readings, readingIds: ids };
    } else observation = currentObservation(item, body.experiment);
    if(body.useMemory!==false && !body.experiment.trial){
      const review=reviewPrediction(user.id,item,observation,q);
      if(review)observation.coaching=review;
    }
    experiment = {
      id: item.id,
      title: item.title,
      ...(item.scene && { server: item.server, version: JSON.parse(item.scene).version }),
      ...observation,
      ...(item.server==="visual" && item.tool==="workshop" && !observation.readings &&
        {figure:workshopSnapshot(readConceptScene(item.html),observation.values)}),
      ...(item.server==="visual" && ["transformer","network"].includes(item.tool) &&
        {figure:figureSnapshot(readConceptScene(item.html),observation.values)}),
      quantities: JSON.parse(item.quantities),
    };
  }
  const origin =
    body.reviewOf == null
      ? null
      : ownedMistake(user.id, str(body.reviewOf, 80));
  const mode = body.studyMode ?? "explain";
  if (!["explain", "hint", "practice"].includes(mode))
    throw bad(400, "学习方式无效");
  const display = body.labDisplay ?? "auto";
  if (!["auto", "text", "canvas"].includes(display)) throw bad(400, "实验展示选项无效");
  // A figure cited from a canvas-first lesson is already on screen. Only
  // build another one if this follow-up asks for it.
  const readingFigure=(experiment?.figure||experiment?.coaching) && display==="canvas" && mode==="explain" &&
    !body.image && !body.files?.length && body.tools==null;
  const labDisplay = presentationMode(q,readingFigure?"auto":display);
  const reviewKind = origin ? (body.reviewKind ?? "variant") : "original";
  if (origin && !["transfer", "variant"].includes(reviewKind))
    throw bad(400, "复习方式无效");
  const effort =
    body.effort ??
    (supportsEffort ? chat?.effort : null) ??
    (supportsEffort ? prefs(user.id).effort : "none");
  if (
    !["none", "low", "high", "max"].includes(effort) ||
    (!supportsEffort && effort !== "none")
  )
    throw bad(400, "当前模型不支持该推理强度");
  const history = rows(
    "SELECT id,role,body,image FROM messages WHERE chat=? AND id<? AND length(body)>0 ORDER BY id DESC LIMIT 10",
    id,
    continued?.question ?? Number.MAX_SAFE_INTEGER,
  ).reverse();
  const useMemory = body.useMemory !== false;
  const image = body.image ?? null;
  if (
    image !== null &&
    (!supportsEffort ||
      typeof image !== "string" ||
      image.length > 700000 ||
      !/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+=*$/u.test(image))
  )
    throw bad(400, "请选择一张有效的小尺寸 JPEG 题图");
  const memory = contextFor(
    memories(user.id),
    q,
    useMemory && user.auto,
    project?.id,
  );
  const files = fileList(user.id, body.files ?? []),
    ids = files.map((f) => f.id);
  const questionSelections=ownedQuestions(user.id,body.questionIds ?? [],files);
  if (
    body.saving !== undefined &&
    !["auto", "ask", "chat"].includes(body.saving)
  )
    throw bad(400, "附件归属无效");
  const saveFiles =
    project && ids.length && (body.saving ?? prefs(user.id).saving) === "auto";
  if (saveFiles) fileInProject(user.id, project.id, ids);
  if (project && ids.length && (body.saving ?? prefs(user.id).saving) === "ask")
    throw bad(400, "请选择附件归入方式");
  const scope =
    body.tools === undefined
      ? chat?.tool_scope
        ? JSON.parse(chat.tool_scope)
        : null
      : body.tools;
  if (
    scope !== null &&
    (!Array.isArray(scope) ||
      scope.length > 26 ||
      scope.some((x) => typeof x !== "string"))
  )
    throw bad(400, "对话工具设置无效");
  const enabled = available(user.id).filter(
    (s) => scope === null || scope.includes(s.id),
  );
  const exclude = body.exclude ?? [];
  if (
    !Array.isArray(exclude) ||
    exclude.length > 256 ||
    exclude.some((id) => typeof id !== "string")
  )
    throw bad(400, "无效的来源选择");
  return {
    user,
    q,
    chat,
    id,
    project,
    origin,
    effort,
    history,
    useMemory,
    image,
    memory,
    files,
    ids,
    questionSelections,
    saveFiles,
    scope,
    enabled,
    labDisplay,
    exclude,
    experiment,
    mode,
    reviewKind,
  };
}
