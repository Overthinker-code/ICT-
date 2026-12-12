import { gzip } from "node:zlib";
import {workshopIntent,workshopSnapshot} from "./workshop.mjs";
import { prediction } from "../labs/prediction.mjs";
import { deriveObservation } from "./scene-observation.mjs";
import { buildConceptArtifact, conceptSource, conceptLab, conceptLesson, diagramCandidate, planDiagram, readConceptScene, refreshConceptView } from "./concept-lab.mjs";
import { circleRevision, localMathLesson } from "../local-math.mjs";
import { crossCheckExercise, sourceExercise } from "./source-practice.mjs";
import { bindQuestions, ownedQuestions } from "./question-selections.mjs";
import { checkPart, finishParts, progress } from "./steps.mjs";
import { assessAnswer, practiceHint, gradingKey } from "./grading.mjs";
import {
  explicitGuidance,
  preferredStyle,
  contextFor,
  studyTopic,
} from "./memory.mjs";
import { registry, connectTools, scalars, validExercise } from "./tools.mjs";
import { readSpringGraph, readSpringSetup } from "./graph-reading-review.mjs";
import { renderSpatial } from "../math-mcp/spatial.mjs";
import { solidHTML } from "../math-mcp/solid-canvas.mjs";
import { explainFigure, planTransformer, outlineProgress, inspectAttention } from "./guided-answer.mjs";
import { visualGoal } from "./architecture.mjs";
import { figureSnapshot } from "../labs/architecture.mjs";
import { impactLesson } from "./impact-lesson.mjs";
import { circuitLesson } from "./circuit-lesson.mjs";
import { throwLesson, angleRevision } from "./throw-lesson.mjs";
import { sectionLesson } from "./section-lesson.mjs";
import { sineLesson } from "./sine-lesson.mjs";
import { plotLesson, graphLesson } from "./plot-lesson.mjs";
import { prismLesson } from "./prism-lesson.mjs";
import { oscillatorLesson } from "./oscillator-lesson.mjs";
import { apparentLesson } from "./apparent-lesson.mjs";
import { inclineLesson } from "./incline-lesson.mjs";
import { orbitLesson } from "./orbit-lesson.mjs";
import { electrostaticLesson } from "./electrostatic-lesson.mjs";
import { translationLesson } from "./translation-lesson.mjs";
import { reciprocalLesson } from "./reciprocal-lesson.mjs";
import { domainTypes, renderDomain } from "../math-mcp/domains/index.mjs";
import { evaluate as evaluatePhysics } from "../physics-mcp/service.mjs";
import { instruments, lightObservation } from "../shared/instrument-scenes.mjs";
import { models as benchModels } from "../physics-mcp/models.mjs";
import { isLight, lightMetadata, lightDefaults, lightReadings } from "../physics-mcp/studio/light.mjs";
import { instrumentIntent, instrumentPlan, instrumentBody } from "./instrument-lesson.mjs";
import { physicsStatementKind, physicsStatementPlan } from "../physics-mcp/statement-plans.mjs";
import { applySpringGraphReview, checkedCommonSpeed, springGraphLabels, springGraphReview } from "../physics-mcp/spring-ramp-source.mjs";
import express from "express";
import { createHash, randomUUID } from "node:crypto";
import path from "node:path";
import {
  dashboard,
  atomic,
  reviewBook,
  studyToday,
  guidanceSuggestions,
  correctionFocus,
  run,
  row,
  rows,
  guest,
  session,
  loginCookie,
  password,
  matches,
  remember,
  available,
  memories,
  db,
} from "./store.mjs";
import { createTurn, provider, supportsEffort } from "./model.mjs";
import { directCalculus } from "./calculus-plan.mjs";
import { coordinatePlaneLesson, coordinatePlanePlan, coordinateUpdate } from "./coordinate-plane.mjs";
import { verifiedCalculusLesson } from "./calculus-answer.mjs";

import {
  materialRoutes,
  fileList,
  fileInProject,
  selectEvidence,
  bindFiles,
  storedFiles,
  libraryCall,
  libraryTools,
} from "./materials.mjs";
import { workspaceRoutes } from "./workspace.mjs";
import { prefs } from "./store.mjs";
import { runTurn } from "./turn.mjs";
import { bandedTrackGuide, canvasGuideFromTargets, focusedPhysicsGuide, frustumGuide, planCanvasLesson, springRampGuide } from "./canvas-lesson.mjs";
import { checkCanvasClaims } from "./visual-answer.mjs";
import { labViewSnapshot, validParameter } from "../shared/lab-parameters.mjs";
import { calculusMode, chatTool, independentExplanation, presentationMode, shortAnswerRequested, toolsForPrompt, translationRequest } from "./subject-tools.mjs";
import { canvasCue, lessonTargets } from "../shared/canvas-lesson.mjs";
import { sceneDetails, recentScene, subjectRequest } from "./scene-history.mjs";
import {
  chatRun,
  launchRun,
  newRun,
  publicRun,
  runForRequest,
  stopRun,
  watchRun,
} from "./runs.mjs";
import {
  literatureTool,
  searchPapers,
  wantsRelatedPapers,
  linkPaperMarkers,
  titleQuery,
} from "./literature.mjs";
const app = express();
const staticFiles = path.resolve(process.env.HUIYU_DIST_DIR || process.env.WHATIF_DIST_DIR || "dist");
app.disable("x-powered-by");
app.use(express.json({ limit: "1mb" }));
const bad = (status, msg) => Object.assign(new Error(msg), { status });
function str(v, max) {
  if (typeof v !== "string" || !v.trim() || v.length > max)
    throw bad(400, "请检查输入内容");
  return v.trim();
}
app.use("/api", (req, res, next) => {
  if (req.method !== "GET" && req.headers.origin) {
    try {
      if (new URL(req.headers.origin).host !== req.headers.host) throw Error();
    } catch {
      return res.sendStatus(403);
    }
  }
  res.set("Cache-Control", "no-store");
  req.user = session(req);
  next();
});
app.get("/api/boot", (req, res) =>
  res.json(dashboard(req.user?.id || guest(res))),
);
app.use("/api", (req, res, next) =>
  req.user
    ? next()
    : res.status(401).json({ error: "请刷新页面，重新进入学习空间" }),
);
materialRoutes(app);
workspaceRoutes(app);
const throttles = new Map();
app.post("/api/auth", async (req, res) => {
  const ip = req.ip,
    now = Date.now(),
    prior = throttles.get(ip);
  if (!prior || prior.until < now) {
    for (const [key, entry] of throttles)
      if (entry.until < now) throttles.delete(key);
    throttles.set(ip, { count: 0, until: now + 600000 });
  }
  if (throttles.get(ip).count >= 20) throw bad(429, "登录尝试过多，请稍后再试");
  const name = str(req.body.name, 40),
    pwd = req.body.password;
  if (typeof pwd !== "string" || pwd.length < 8 || pwd.length > 128)
    throw bad(400, "密码需要 8 至 128 个字符");
  let id;
  if (req.body.mode === "register") {
    if (req.user.name) throw bad(409, "请先退出当前账号");
    const encoded = await password(pwd);
    if (row("SELECT id FROM users WHERE name=?", name))
      throw bad(409, "此用户名已被使用");
    id = req.user.id;
    run("UPDATE users SET name=?,pass=? WHERE id=?", name, encoded, id);
  } else {
    const user = row("SELECT * FROM users WHERE name=?", name);
    if (!user || !(await matches(pwd, user.pass))) {
      throttles.get(ip).count++;
      throw bad(401, "账号或密码不正确");
    }
    id = user.id;
  }
  run("DELETE FROM sessions WHERE token=?", req.user.token);
  loginCookie(res, id);
  res.json(dashboard(id));
});
app.post("/api/logout", (req, res) => {
  run("DELETE FROM sessions WHERE token=?", req.user.token);
  res.json(dashboard(guest(res)));
});
app.put("/api/settings", (req, res) => {
  if (typeof req.body.auto !== "boolean") throw bad(400, "设置无效");
  run("UPDATE users SET auto=? WHERE id=?", Number(req.body.auto), req.user.id);
  res.json(dashboard(req.user.id));
});
app.put("/api/instructions", (req, res) => {
  const { text } = req.body;
  if (typeof text !== "string" || text.length > 2000)
    throw bad(400, "学习指令最多 2000 字");
  run("UPDATE users SET instructions=? WHERE id=?", text.trim(), req.user.id);
  res.json(dashboard(req.user.id));
});
app.post("/api/memory", (req, res) => {
  const text = str(req.body.text, 200);
  const scope = ownedProject(req.user.id, req.body.project ?? null);
  remember(
    req.user.id,
    "note:" + randomUUID(),
    text,
    "本人添加",
    null,
    scope?.id ?? null,
  );
  res.json(dashboard(req.user.id));
});
app.patch("/api/memory/:key", (req, res) => {
  const key = req.params.key;
  if (
    Object.hasOwn(req.body, "project") ||
    Object.hasOwn(req.body, "ttlDays")
  ) {
    const existing = row(
      "SELECT * FROM memories WHERE user=? AND key=?",
      req.user.id,
      key,
    );
    if (!existing) throw bad(404, "记忆不存在");
    const days = req.body.ttlDays;
    if (days !== undefined && ![0, 7, 30].includes(days))
      throw bad(400, "请选择有效期限");
    const project = Object.hasOwn(req.body, "project")
      ? (ownedProject(req.user.id, req.body.project)?.id ?? null)
      : existing.project;
    if (!/^(note:|guidance:|goal:|style$)/.test(key))
      throw bad(400, "此记录的来源范围由实际活动决定");
    run(
      "UPDATE memories SET scope_locked=1,project=?, expires_at=?, revision=revision+1, updated=? WHERE user=? AND key=?",
      project,
      days === undefined
        ? existing.expires_at
        : days
          ? Date.now() + days * 86400000
          : null,
      Date.now(),
      req.user.id,
      key,
    );
    return res.json(dashboard(req.user.id));
  }
  if (Object.hasOwn(req.body, "paused")) {
    if (typeof req.body.paused !== "boolean" || Object.hasOwn(req.body, "text"))
      throw bad(400, "无效的记忆设置");
    if (
      !run(
        "UPDATE memories SET paused=? WHERE user=? AND key=?",
        +req.body.paused,
        req.user.id,
        key,
      ).changes
    )
      throw bad(404, "记忆不存在");
    return res.json(dashboard(req.user.id));
  }
  if (!/^(note(:|$)|style$|goal:|guidance:)/.test(key))
    throw bad(400, "这条记录由实际活动生成");
  const changed = run(
    "UPDATE memories SET value=?,source=?,updated=?,revision=revision+1 WHERE user=? AND key=?",
    str(req.body.text, 200),
    "本人纠正",
    Date.now(),
    req.user.id,
    key,
  );
  if (!changed.changes) throw bad(404, "记忆不存在");
  res.json(dashboard(req.user.id));
});
app.delete("/api/memory/:key", (req, res) => {
  atomic(() => {
    // Remove historical snapshots as well, including those from earlier generations of this key.
    const records = rows(
      "SELECT id,recall FROM messages WHERE chat IN(SELECT id FROM chats WHERE user=?) AND recall IS NOT NULL",
      req.user.id,
    );
    for (const record of records) {
      const refs = JSON.parse(record.recall);
      if (!Array.isArray(refs)) continue;
      const kept = refs.filter((x) => (x?.key ?? x) !== req.params.key);
      if (kept.length !== refs.length)
        run(
          "UPDATE messages SET recall=? WHERE id=?",
          JSON.stringify(kept),
          record.id,
        );
    }
    run(
      "INSERT INTO forgotten_memories(user,key,through_message) VALUES(?,?,(SELECT coalesce(max(id),0) FROM messages)) ON CONFLICT(user,key) DO UPDATE SET through_message=max(through_message,excluded.through_message)",
      req.user.id,
      req.params.key,
    );
    run(
      "DELETE FROM memories WHERE user=? AND key=?",
      req.user.id,
      req.params.key,
    );
  });
  res.json(dashboard(req.user.id));
});
app.put("/api/tools/:id", (req, res) => {
  const id = req.params.id;
  if (
    !registry().some((s) => s.id === id) ||
    typeof req.body.enabled !== "boolean"
  )
    throw bad(400, "未知工具服务");
  if (req.body.enabled)
    run("INSERT OR IGNORE INTO installed VALUES(?,?)", req.user.id, id);
  else run("DELETE FROM installed WHERE user=? AND server=?", req.user.id, id);
  res.json(dashboard(req.user.id));
});
function ownedProject(uid, id) {
  if (id == null) return null;
  const result = row(
    "SELECT id,name FROM projects WHERE user=? AND id=? AND deleted=0",
    uid,
    id,
  );
  if (!result) throw bad(404, "课题不存在");
  return result;
}
function ownedChat(uid, id) {
  const c = row(
    "SELECT * FROM chats WHERE user=? AND id=? AND deleted=0 AND NOT EXISTS(SELECT 1 FROM projects WHERE projects.id=chats.project AND projects.deleted>0)",
    uid,
    id,
  );
  if (!c) throw bad(404, "对话不存在");
  return c;
}
app.post("/api/projects", (req, res) => {
  const id = randomUUID();
  run(
    "INSERT INTO projects(id,user,name,created) VALUES(?,?,?,?)",
    id,
    req.user.id,
    str(req.body.name, 50),
    Date.now(),
  );
  res.json({ id, state: dashboard(req.user.id) });
});
app.patch("/api/projects/:id", (req, res) => {
  ownedProject(req.user.id, req.params.id);
  if (typeof req.body.archived === "boolean")
    run(
      "UPDATE projects SET archived=? WHERE id=?",
      +req.body.archived,
      req.params.id,
    );
  else
    run(
      "UPDATE projects SET name=? WHERE id=?",
      str(req.body.name, 50),
      req.params.id,
    );
  res.json(dashboard(req.user.id));
});
app.patch("/api/chats/:id", (req, res) => {
  ownedChat(req.user.id, req.params.id);
  const fields = [],
    values = [];
  if (Object.hasOwn(req.body, "project")) {
    requireIdle(req.params.id);
    fields.push("project=?");
    values.push(ownedProject(req.user.id, req.body.project)?.id ?? null);
  }
  if (Object.hasOwn(req.body, "title")) {
    fields.push("title=?");
    values.push(str(req.body.title, 80));
  }
  if (Object.hasOwn(req.body, "pinned")) {
    if (typeof req.body.pinned !== "boolean") throw bad(400, "置顶设置无效");
    fields.push("pinned=?");
    values.push(+req.body.pinned);
  }
  if (Object.hasOwn(req.body, "archived")) {
    if (typeof req.body.archived !== "boolean") throw bad(400, "归档设置无效");
    fields.push("archived=?");
    values.push(+req.body.archived);
  }
  if (Object.hasOwn(req.body, "tools")) {
    const tools = req.body.tools;
    if (
      !Array.isArray(tools) ||
      tools.length > 24 ||
      tools.some((x) => typeof x !== "string")
    )
      throw bad(400, "无效的工具选择");
    const installed = new Set(available(req.user.id).map((s) => s.id));
    fields.push("tool_scope=?");
    values.push(
      JSON.stringify([...new Set(tools)].filter((x) => installed.has(x))),
    );
  }
  if (!fields.length) throw bad(400, "缺少要修改的字段");
  run(
    "UPDATE chats SET " + fields.join(",") + " WHERE id=? AND user=?",
    ...values,
    req.params.id,
    req.user.id,
  );
  res.json(dashboard(req.user.id));
});
function conversation(chat) {
  const messages = rows(
    "SELECT id,role,body,image,trace,recall,citations FROM messages WHERE chat=? ORDER BY id",
    chat,
  );
  const artifacts = rows(
    "SELECT a.id,a.message,a.title,a.server,a.tool,a.lesson FROM artifacts a JOIN messages m ON m.id=a.message WHERE m.chat=? AND a.html IS NOT NULL ORDER BY a.rowid",
    chat,
  );
  const practice = rows(
    `SELECT e.id,e.plan,e.message,e.prompt,e.submitted,e.correct,e.used_hint,e.practice_kind,a.status,a.reason,CASE WHEN e.submitted IS NOT NULL THEN json_extract(e.gold,'$') END AS reference
      FROM exercises e LEFT JOIN exercise_attempts a ON a.exercise=e.id WHERE e.chat=? ORDER BY e.created,e.rowid`,
    chat,
  );
  const works = new Map(
    rows("SELECT * FROM chat_runs WHERE chat=?", chat).map((r) => [
      r.reply,
      publicRun(r),
    ]),
  );
  const experiments = new Map(
    rows(
      `
    SELECT question, json_extract(options,'$.experiment') AS experiment FROM chat_runs
    WHERE chat=? AND json_type(options,'$.experiment.title')='text'
  `,
      chat,
    ).map(({ question, experiment }) => [question, JSON.parse(experiment)]),
  );
  return messages.map((m) => ({
    ...(works.has(m.id) && { run: works.get(m.id) }),
    ...(experiments.has(m.id) && { experiment: experiments.get(m.id) }),
    ...m,
    files: storedFiles(m.id),
    citations: JSON.parse(m.citations || "[]"),
    recall: m.recall ? JSON.parse(m.recall) : [],
    trace: m.trace ? JSON.parse(m.trace) : [],
    artifacts: artifacts.filter((a) => a.message === m.id).map(({ lesson, ...a }) => ({ ...a, ...(lesson && { lesson: JSON.parse(lesson) }) })),
    exercises: practice
      .filter((e) => e.message === m.id)
      .map(({ plan: raw, ...e }) => {
        const plan = JSON.parse(raw ?? "null");
        const h = e.used_hint
          ? row(
              "SELECT focus,level FROM exercise_hints WHERE exercise=? AND part=''",
              e.id,
            )
          : null;
        return {
          ...e,
          hintFocus: h?.focus ?? "",
          hintLevel: h?.level ?? e.used_hint,
          ...(plan?.parts.length && {
            work: workFor(e.id, plan, e.submitted !== null),
          }),
          hint: e.used_hint
            ? practiceHint(
                e.prompt,
                h?.level ?? e.used_hint,
                plan?.method,
                h?.focus,
              )
            : null,
        };
      }),
  }));
}
app.get("/api/chats/:id", (req, res) => {
  ownedChat(req.user.id, req.params.id);
  res.json(conversation(req.params.id));
});
function artifact(uid, id) {
  const a = row(
    "SELECT a.*,m.can_learn,c.project,c.id AS chat FROM artifacts a JOIN messages m ON m.id=a.message JOIN chats c ON c.id=m.chat WHERE a.id=? AND c.user=?",
    id,
    uid,
  );
  if (!a) throw bad(404, "实验不存在");
  ownedChat(uid, a.chat);
  if (a.server==="physics" && a.scene && a.html) {
    const scene=JSON.parse(a.scene);
    if (isLight(scene.type)) {
      const meta=lightMetadata(scene);
      for(const [key,value] of Object.entries(meta)){
        const column=key.replace(/[A-Z]/g,c=>"_"+c.toLowerCase());
        a[column]=JSON.stringify(value);
      }
    }
    if(!a.lesson && Object.hasOwn(instruments,scene.type))
      a.lesson=JSON.stringify(canvasGuideFromTargets(lessonTargets(scene),a.id));
  }
  return a;
}
function experimentValues(
  a,
  values,
  keys = JSON.parse(a.parameter_keys ?? a.preference_keys),
) {
  const defaults = JSON.parse(a.defaults), optional = JSON.parse(a.optional_parameters || "{}");
  if (!values || typeof values !== "object" || Array.isArray(values)) return {};
  // Iterate this scene's declared inputs first. Multi-head attention can contain
  // 8 × 12 scores, which the generic tool payload limit would silently truncate.
  const declared=keys.filter(key=>Object.hasOwn(values,key)&&validParameter(defaults,optional,key,values[key]));
  return scalars(Object.fromEntries(declared.map(key=>[key,values[key]])),a.server==="visual"?100:28);
}
function currentObservation(item, body) {
  const values = experimentValues(item, body.values);
  const allowed = item.measurement_keys ? JSON.parse(item.measurement_keys) : Object.keys(JSON.parse(item.measurements));
  const measurements = Object.fromEntries(
    Object.entries(scalars(body.measurements)).filter(
      ([k, v]) => allowed.includes(k) && Number.isFinite(v),
    ),
  );
  if (!Object.keys(values).length && !Object.keys(measurements).length)
    throw bad(400, "还没有可以引用的参数或读数");
  if(item.server==="physics" && item.scene && isLight(JSON.parse(item.scene).type)){
    const base=JSON.parse(item.scene);
    const state=lightDefaults({...base,parameters:{...base.parameters,...values}});
    return {values:lightObservation(state),measurements:lightReadings(state),...labViewSnapshot(body)};
  }
  if(item.server==="visual" && Object.keys(values).length){
    const lab=readConceptScene(item.html);
    let derived;
    try{derived=deriveObservation(lab,values);}
    catch{throw bad(400,"这组实验参数无法计算，请重置后再试。");}
    if(derived)return {values,measurements:derived,...labViewSnapshot(body)};
  }
  return { values, measurements, ...labViewSnapshot(body) };
}
function readingView(r) {
  return { id: r.id, captured: r.captured, ...JSON.parse(r.snapshot) };
}
app.post("/api/artifacts/:id/readings", (req, res) => {
  const item = artifact(req.user.id, req.params.id);
  const id = str(req.body.id, 80);
  if (!/^[a-zA-Z0-9_-]{16,80}$/.test(id)) throw bad(400, "记录编号无效");
  const observation = currentObservation(item, req.body);
  const snapshot = JSON.stringify(observation);
  const result = atomic(() => {
    run(
      "INSERT OR IGNORE INTO experiment_readings(artifact,id,captured,snapshot) VALUES(?,?,?,?)",
      item.id,
      id,
      Date.now(),
      snapshot,
    );
    const saved = row(
      "SELECT * FROM experiment_readings WHERE artifact=? AND id=?",
      item.id,
      id,
    );
    if (saved.snapshot !== snapshot)
      throw bad(409, "这个编号已经保存过另一组读数");
    return readingView(saved);
  });
  res.json(result);
});
function artifactConfig(owner, a) {
  const base = "config:" + a.server + "/" + a.tool;
  const legacy = row(
    "SELECT key,project,value,paused FROM memories WHERE user=? AND key=?",
    owner,
    base,
  );
  const scoped = base + ":" + (a.project || "personal");
  const key =
    (legacy && legacy.project !== a.project) ||
    row("SELECT 1 FROM memories WHERE user=? AND key=?", owner, scoped)
      ? scoped
      : base;
  const current = row(
    "SELECT value,paused FROM memories WHERE user=? AND key=? AND project IS ? AND (expires_at IS NULL OR expires_at>?) AND NOT EXISTS (SELECT 1 FROM chats c WHERE c.id=memories.origin_chat AND c.deleted>0)",
    owner,
    key,
    a.project,
    Date.now(),
  );
  return { key, current };
}
function currentCanvasView(artifact) {
  const { html } = artifact;
  if (!artifact.scene || !html) return html;
  if (artifact.server === "visual") return refreshConceptView(html);
  const scene = JSON.parse(artifact.scene);
  if (artifact.server === "math") {
    try {
      if (html.includes('<canvas id="solid"') && !html.includes('data-solid-version="2"')) return solidHTML(scene);
      if (scene.type === "spatial_construction" && html.includes('<canvas id="spatial"'))
        return renderSpatial(scene.parameters, scene.inputs);
      if (domainTypes.includes(scene.type) && html.includes('<canvas id="plot"')) {
        const view=renderDomain(scene.type,scene.parameters,scene.inputs);
        return typeof view==="string"?view:view.html;
      }
    } catch { return html; }
  }
  const legacyView = Object.hasOwn(instruments,scene.type) || (scene.type === "projectile" && !html.includes('data-projectile="2"')) ||
    (scene.type === "circuit_network" && !html.includes('data-circuit-network="2"')) ||
    (["circuit","spring_friction_track","collision_1d"].includes(scene.type) && !html.includes('data-instrument-version="2"')) ||
    (scene.type==="mechanics_track" && scene.rig?.bodies?.length===1 && scene.rig.scale==="slope");
  if (!legacyView && html.includes("data-paper-canvas") && (!html.includes('<canvas id="track"') || html.includes('data-track-version="4"'))) return html;
  if (artifact.server !== "physics" || (!legacyView && !/<(?:canvas id="track"|svg id="(?:chart|bench|diagram)")/.test(html))) return html;
  const { t } = JSON.parse(artifact.measurements);
  try {
    const updated = evaluatePhysics({ scene, time: Number.isFinite(t) && t >= 0 ? t : undefined, output: "canvas" });
    return updated.html ?? html;
  } catch { return html; } // Old scenes can predate the current solver's schema.
}

// Only project the metadata here. Fetching the HTML for a full account can
// otherwise transfer hundreds of bundled teaching widgets for one list.
app.get("/api/figures", (req,res)=>{
  const filters=["c.user=?","c.deleted=0","c.archived=0","COALESCE(p.deleted,0)=0",
    "COALESCE(p.archived,0)=0","a.html IS NOT NULL"];
  const args=[req.user.id];
  const saved=req.query.saved==="1";
  if(saved)filters.push("a.bookmarked_at>0");
  const query=String(req.query.q??"").trim().slice(0,150);
  for(const word of query.split(/\s+/).filter(Boolean).slice(0,8)){
    filters.push("instr(lower(a.title || ' ' || coalesce(c.title,'') || ' ' || coalesce(p.name,'') || ' ' || coalesce(q.body,'')),lower(?))>0");
    args.push(word);
  }
  const offset=Math.max(0,Math.min(1000000,parseInt(req.query.offset,10)||0));
  const items=rows(`SELECT a.id,a.title,a.server,a.tool,a.bookmarked_at AS saved,a.message,
    CASE WHEN json_valid(a.scene) THEN json_extract(a.scene,'$.type') END AS sceneType,
    c.id AS chat,c.title AS chatTitle,p.name AS project,substr(q.body,1,200) AS question,
    coalesce(r.created,c.created) AS created,
    (SELECT count(*) FROM experiment_readings er WHERE er.artifact=a.id) AS readings
    FROM chats c JOIN messages m ON m.chat=c.id JOIN artifacts a ON a.message=m.id
    LEFT JOIN projects p ON c.project=p.id LEFT JOIN chat_runs r ON r.reply=m.id AND r.owner=c.user
    LEFT JOIN messages q ON q.id=r.question AND q.chat=c.id
    WHERE ${filters.join(" AND ")}
    ORDER BY ${saved?"a.bookmarked_at DESC,":""} m.id DESC,a.rowid DESC LIMIT 25 OFFSET ?`,...args,offset);
  res.json({items:items.slice(0,24),more:items.length>24});
});
app.put("/api/artifacts/:id/bookmark",(req,res)=>{
  const a=artifact(req.user.id,req.params.id);
  if(typeof req.body?.saved!=="boolean" || !a.html)throw bad(400,"无法更新图解收藏");
  const saved=req.body.saved ? a.bookmarked_at || Date.now() : 0;
  run("UPDATE artifacts SET bookmarked_at=? WHERE id=?",saved,a.id);
  res.json({id:a.id,saved});
});
app.get("/api/artifacts/:id", (req, res) => {
  const a = artifact(req.user.id, req.params.id);
  const config =
    req.user.auto && a.can_learn && artifactConfig(req.user.id, a).current;
  const base = JSON.parse(a.defaults), defaults = { ...base },
    keys = JSON.parse(a.preference_keys),
    parameters = JSON.parse(a.parameter_keys ?? a.preference_keys),
    saved = config && !config.paused ? JSON.parse(config.value) : {};
  for (const k of keys)
    if (Object.hasOwn(saved, k) && typeof saved[k] === typeof defaults[k])
      defaults[k] = saved[k];
  const payload={
    id: a.id,
    saved: a.bookmarked_at,
    ...(a.lesson && { lesson: JSON.parse(a.lesson) }),
    ...sceneDetails(req.user.id, a),
    title: a.title,
    html: currentCanvasView(a),
    summary: a.summary,
    server: a.server,
    tool: a.tool,
    defaults,
    preferenceKeys: keys,
    parameterKeys: parameters,
    quantities: JSON.parse(a.quantities),
    readings: rows(
      "SELECT id,captured,snapshot FROM experiment_readings WHERE artifact=? ORDER BY captured,id",
      a.id,
    ).map(readingView),
    measurements: JSON.parse(a.measurements),
    optionalParameters: JSON.parse(a.optional_parameters || "{}"),
    measurementKeys: a.measurement_keys ? JSON.parse(a.measurement_keys) : Object.keys(JSON.parse(a.measurements)),
    initialMeasurements: parameters.some((key) => defaults[key] !== base[key])
      ? {}
      : JSON.parse(a.measurements),
    canRemember: !!(req.user.auto && a.can_learn && !config?.paused),
  };
  res.vary("Accept-Encoding");
  if (payload.html?.length>16384 && req.acceptsEncodings("gzip","identity")==="gzip") {
    const body=JSON.stringify(payload);
    return gzip(body,{level:3},(error,data)=>{
      if(res.destroyed)return;
      if(error)return res.json(payload);
      res.type("application/json").set("Content-Encoding","gzip").send(data);
    });
  }
  res.json(payload);
});
app.post("/api/artifacts/:id/config", (req, res) => {
  const a = artifact(req.user.id, req.params.id);
  const values = experimentValues(
    a,
    req.body.values,
    JSON.parse(a.preference_keys),
  );
  if (req.user.auto && a.can_learn && Object.keys(values).length) {
    const { key, current: prior } = artifactConfig(req.user.id, a);
    if (prior?.paused) return res.sendStatus(204);
    remember(
      req.user.id,
      key,
      JSON.stringify({ ...(prior && JSON.parse(prior.value)), ...values }),
      a.title + " · 显示偏好",
      a.topic,
      a.project,
      { chat: a.chat, message: a.message },
    );
  }
  res.sendStatus(204);
});
function ownedMistake(user, id) {
  const item = row(
    "SELECT id,chat,topic,prompt,submitted,mistake_note,review_due FROM exercises WHERE id=? AND user=? AND correct=0 AND review_of IS NULL AND detached_variant=0",
    id,
    user,
  );
  if (!item) throw bad(404, "错题不存在");
  return item;
}
app.post("/api/mistakes", (req, res) => {
  const user = req.user.id,
    body = req.body,
    key = str(body.requestId, 80);
  const prompt = str(body.prompt, 700),
    gold = str(body.reference, 200),
    submitted = str(body.submitted, 200),
    topic = str(body.topic, 36);
  const proj = ownedProject(user, body.project ?? null);
  const files = fileList(user, body.file ? [body.file] : []);
  const id = atomic(() => {
    const prior = row(
      `SELECT e.id,e.prompt,e.gold,e.topic,e.submitted,c.project,(SELECT material FROM message_materials WHERE message=e.message AND kind='attachment' LIMIT 1) AS file
        FROM exercises e JOIN chats c ON c.id=e.chat WHERE e.user=? AND e.import_key=?`,
      user,
      key,
    );
    if (prior) {
      if (
        prior.prompt !== prompt ||
        JSON.parse(prior.gold) !== gold ||
        prior.topic !== topic ||
        prior.submitted !== submitted ||
        prior.file !== (files[0]?.id ?? null)
      )
        throw bad(409, "这次收录的内容已变更，请重新保存");
      return prior.id;
    }
    const chat = randomUUID(),
      id = randomUUID(),
      now = Date.now();
    run(
      "INSERT INTO chats(id,user,title,created,project) VALUES(?,?,?,?,?)",
      chat,
      user,
      "错题 · " + topic,
      now,
      proj?.id ?? null,
    );
    const message = Number(
      run(
        "INSERT INTO messages(chat,role,body,can_learn) VALUES(?,?,?,?)",
        chat,
        "user",
        "我收录了一道「" + topic + "」错题。",
        Number(!!req.user.auto),
      ).lastInsertRowid,
    );
    bindFiles(
      message,
      files.map((f) => f.id),
      "attachment",
    );
    run(
      `INSERT INTO exercises(id,user,chat,message,topic,prompt,gold,tolerance,created,submitted,correct,graded_at,practice_kind,import_key)
      VALUES(?,?,?,?,?,?,?,0,?,?,0,?,'manual',?)`,
      id,
      user,
      chat,
      message,
      topic,
      prompt,
      JSON.stringify(gold),
      now,
      submitted,
      now,
      key,
    );
    run(
      "INSERT INTO exercise_attempts VALUES(?,?,?,?,?,?,?,?,?,1)",
      id,
      user,
      "manual",
      prompt,
      submitted,
      "wrong",
      "本人核对并收录",
      0,
      now,
    );
    return id;
  });
  res.json({ id, state: dashboard(user) });
});
app.get("/api/mistakes", (req, res) => {
  const { filter = "pending", q = "", page = "1" } = req.query;
  if (
    !["all", "pending", "done"].includes(filter) ||
    typeof q !== "string" ||
    q.length > 100 ||
    !/^\d{1,8}$/.test(page) ||
    Number(page) < 1
  )
    throw bad(400, "无效的错题筛选条件");
  res.json(reviewBook(req.user.id, filter, q.trim(), Number(page)));
});
app.put("/api/mistakes/:id/note", (req, res) => {
  ownedMistake(req.user.id, req.params.id);
  if (typeof req.body.text !== "string" || req.body.text.length > 500)
    throw bad(400, "错因笔记最多 500 字");
  run(
    "UPDATE exercises SET mistake_note=? WHERE user=? AND id=?",
    req.body.text.trim(),
    req.user.id,
    req.params.id,
  );
  res.json({ note: req.body.text.trim() });
});
app.post("/api/study/guidance/:id", (req, res) => {
  const owner = req.user.id,
    choice = req.params.id,
    action = req.body.action;
  if (!["accept", "dismiss"].includes(action))
    throw bad(400, "无效的学习偏好选择");
  atomic(() => {
    if (
      row(
        "SELECT 1 FROM study_choices WHERE owner=? AND choice=?",
        owner,
        choice,
      )
    )
      return;
    const item = guidanceSuggestions(owner).find((r) => r.key === choice);
    if (!item) throw bad(404, "这条建议已失效");
    if (action === "accept")
      remember(
        owner,
        "guidance:study:" + choice,
        item.value,
        "本人根据两次独立作答选择采用",
        item.topic,
        item.project,
        { chat: item.examples[0].chat, message: item.examples[0].message },
      );
    run("INSERT INTO study_choices VALUES(?,?)", owner, choice);
  });
  res.json(dashboard(owner));
});
app.get("/api/study/today", (req, res) => {
  const project = ownedProject(req.user.id, req.query.project ?? null);
  res.json(studyToday(req.user.id, project?.id ?? null));
});
// An activity day records completed conversations or submitted work only.
// Opening the homepage, partial answers and repeated page views do not count.
app.get("/api/study/week", (req,res)=>{
  const today=new Date();
  today.setHours(0,0,0,0);
  const days=Array.from({length:7},(_,i)=>{
    const d=new Date(today);
    d.setDate(d.getDate()+i-6);
    return {start:d.getTime(),questions:0,attempts:0};
  });
  const ts=days[0].start, owner=req.user.id;
  const events=rows(
    `WITH activity AS (
       SELECT r.created at, r.chat, 'questions' kind FROM chat_runs r
       WHERE r.owner=? AND r.status='done' AND r.created>=?
       UNION ALL
       SELECT a.at, e.chat, 'attempts' FROM exercise_attempts a JOIN exercises e ON a.exercise=e.id
       WHERE a.owner=? AND a.at>=? AND e.import_key IS NULL
     )
     SELECT a.at,a.kind FROM activity a JOIN chats c ON c.id=a.chat LEFT JOIN projects p ON p.id=c.project
     WHERE c.user=? AND c.deleted=0 AND coalesce(p.deleted,0)=0 AND a.at<=?`,owner,ts,owner,ts,owner,Date.now());
  for(const {at,kind} of events)days.findLast(day=>day.start<=at)[kind]++;
  res.json({days});
});
app.post("/api/mistakes/:id/later", (req, res) => {
  ownedMistake(req.user.id, req.params.id);
  const midnight = new Date();
  midnight.setHours(24, 0, 0, 0);
  run(
    "UPDATE exercises SET deferred_until=? WHERE id=? AND user=?",
    midnight.getTime(),
    req.params.id,
    req.user.id,
  );
  res.json(dashboard(req.user.id));
});
app.get("/api/mistakes/:id/history", (req, res) => {
  ownedMistake(req.user.id, req.params.id);
  res.json(
    rows(
      `SELECT e.id,e.plan,a.kind,a.status,a.at,a.hinted,a.submitted,a.reason,a.prompt FROM exercise_attempts a
    JOIN exercises e ON e.id=a.exercise WHERE a.owner=? AND (e.id=? OR e.review_of=?) ORDER BY a.at DESC`,
      req.user.id,
      req.params.id,
      req.params.id,
    ).map(({ plan, ...entry }) => ({
      ...entry,
      ...(plan && { steps: workFor(entry.id, JSON.parse(plan), true).parts }),
    })),
  );
});
app.post("/api/mistakes/:id/repeat", (req, res) => {
  const entry = atomic(() => {
    const root = ownedMistake(req.user.id, req.params.id);
    ownedChat(req.user.id, root.chat);
    const existing = row(
      "SELECT id,chat FROM exercises WHERE user=? AND review_of=? AND practice_kind='repeat' AND submitted IS NULL",
      req.user.id,
      root.id,
    );
    if (existing) return existing;
    const id = randomUUID();
    run(
      `INSERT INTO exercises(id,user,chat,message,topic,prompt,gold,tolerance,answer_policy,created,review_of,practice_kind,plan)
      SELECT ?,user,chat,message,topic,prompt,gold,tolerance,answer_policy,?,id,'repeat',plan FROM exercises WHERE id=?`,
      id,
      Date.now(),
      root.id,
    );
    return { id, chat: root.chat };
  });
  res.json(entry);
});
function ownedExercise(owner, id) {
  const a = row(
    "SELECT e.*,m.can_learn FROM exercises e JOIN messages m ON m.id=e.message WHERE e.user=? AND e.id=?",
    owner,
    id,
  );
  if (!a) throw bad(404, "练习不存在");
  ownedChat(owner, a.chat);
  return a;
}
function stepLog(id) {
  return rows(
    "SELECT * FROM step_entries WHERE exercise=? ORDER BY revision",
    id,
  );
}
function workFor(id, plan, reveal) {
  const state = progress(plan, stepLog(id), reveal);
  const hints = rows("SELECT * FROM exercise_hints WHERE exercise=?", id);
  for (const [i, p] of state.parts.entries()) {
    const h = hints.find((x) => x.part === p.id);
    if (h) {
      p.usedHint = h.level;
      p.hint = practiceHint(p.prompt, h.level, plan.parts[i].method, h.focus);
    }
  }
  return state;
}
app.get("/api/exercises/:id/steps", (req, res) => {
  const a = ownedExercise(req.user.id, req.params.id);
  res.json(workFor(a.id, JSON.parse(a.plan), a.submitted !== null));
});
app.post("/api/exercises/:id/steps/:part", (req, res) => {
  const work = atomic(() => {
    const a = ownedExercise(req.user.id, req.params.id),
      plan = JSON.parse(a.plan),
      entries = stepLog(a.id);
    const value = str(req.body.answer, 200),
      key = str(req.body.requestId, 80);
    if (!/^[\w-]{16,80}$/.test(key)) throw bad(400, "无效的作答编号");
    const prior = entries.find((e) => e.request_id === key);
    if (prior && (prior.part !== req.params.part || prior.answer !== value))
      throw bad(409, "这次作答的内容已变更");
    if (prior) return workFor(a.id, plan, a.submitted !== null);
    if (a.submitted !== null) throw bad(409, "这道题已经提交");
    const result = checkPart(
      plan,
      entries,
      req.params.part,
      value,
      req.body.revision,
    );
    run(
      "INSERT INTO step_entries VALUES(?,?,?,?,?,?,?,?,?)",
      a.id,
      (entries.at(-1)?.revision ?? 0) + 1,
      req.params.part,
      key,
      value,
      result.status,
      result.reason,
      result.parent,
      Date.now(),
    );
    return workFor(a.id, plan, false);
  });
  res.json(work);
});
app.post("/api/exercises/:id/correction", (req, res) => {
  const user = req.user.id;
  atomic(() => {
    const a = ownedExercise(user, req.params.id);
    const attempt = row(
      "SELECT status FROM exercise_attempts WHERE exercise=?",
      a.id,
    );
    const status = req.body?.status ?? "wrong";
    if (!["wrong", "correct"].includes(status))
      throw bad(400, "无效的核对结果");
    if (
      attempt?.status === status &&
      row("SELECT grader_version FROM exercise_attempts WHERE exercise=?", a.id)
        .grader_version === 2
    )
      return;
    if (attempt?.status !== "check" || a.submitted == null)
      throw bad(409, "只可核对待确认的作答");
    const correct = Number(status === "correct");
    run("UPDATE exercises SET correct=? WHERE id=?", correct, a.id);
    run(
      "UPDATE exercise_attempts SET status=?,reason=?,grader_version=2 WHERE exercise=?",
      status,
      correct ? "本人对照参考答案确认" : "本人核对后选择订正",
      a.id,
    );
    if (a.review_of && a.practice_kind !== "repeat")
      run(
        "UPDATE exercises SET review_due=?,verified_at=NULL WHERE id=?",
        correct ? Date.now() + 86400000 : null,
        a.review_of,
      );
  });
  res.json(dashboard(user));
});
app.post("/api/exercises/:id/hint", (req, res) => {
  const a = ownedExercise(req.user.id, req.params.id);
  if (a.submitted != null) throw bad(409, "此练习已经提交");
  const level = req.body?.level ?? 1;
  if (![1, 2].includes(level)) throw bad(400, "提示层级无效");
  const plan = JSON.parse(a.plan),
    part = plan?.parts.find((p) => p.id === req.body.part);
  if (req.body.part && !part) throw bad(400, "无效的步骤");
  const key = part?.id ?? "",
    focus = req.body.focus ?? null;
  if (
    focus !== null &&
    !["conditions", "model", "calculation", "units"].includes(focus)
  )
    throw bad(400, "无效的提示方向");
  const previous = row(
    "SELECT level,focus FROM exercise_hints WHERE exercise=? AND part=?",
    a.id,
    key,
  );
  const shown = Math.max(previous?.focus === focus ? previous.level : 0, level);
  atomic(() => {
    run(
      "UPDATE exercises SET used_hint=max(used_hint,?) WHERE id=?",
      shown,
      a.id,
    );
    run(
      "INSERT INTO exercise_hints VALUES(?,?,?,?) ON CONFLICT(exercise,part) DO UPDATE SET focus=excluded.focus,level=excluded.level",
      a.id,
      key,
      focus,
      shown,
    );
  });
  res.json({
    hint: practiceHint(
      part?.prompt ?? a.prompt,
      shown,
      part?.method ?? plan?.method,
      req.body.focus,
    ),
    level: shown,
  });
});
app.post("/api/exercises/:id", (req, res) => {
  const user = req.user.id;
  const result = atomic(() => {
    const a = ownedExercise(user, req.params.id);
    const { gold, policy } = gradingKey(
      JSON.parse(a.gold),
      a.answer_policy,
      a.prompt,
    );
    const plan = JSON.parse(a.plan);
    const prior = row(
      "SELECT status,reason FROM exercise_attempts WHERE exercise=?",
      a.id,
    );
    if (prior)
      return {
        gold,
        ...prior,
        correct: a.correct === null ? null : !!a.correct,
      };
    const work = plan?.parts.length ? workFor(a.id, plan, false) : null;
    const grade = work
      ? finishParts(work, req.body.revision)
      : assessAnswer(str(req.body.answer, 200), gold, a.tolerance, policy);
    const value = work
      ? work.parts.map((p, i) => i + 1 + ". " + p.answer).join(" / ")
      : str(req.body.answer, 200);
    const revised = work?.parts.some((p) =>
      p.history.some((h) => h.status !== "correct"),
    );
    const now = Date.now();
    const ok = grade.correct == null ? null : Number(grade.correct);
    const kind =
      a.review_of && a.practice_kind === "original"
        ? "variant"
        : a.practice_kind;
    run(
      "UPDATE exercises SET submitted=?,correct=?,graded_at=?,gold=?,answer_policy=? WHERE id=?",
      value,
      ok,
      now,
      JSON.stringify(gold),
      policy,
      a.id,
    );
    run(
      "INSERT INTO exercise_attempts(exercise,owner,kind,prompt,submitted,status,reason,hinted,at,grader_version) VALUES(?,?,?,?,?,?,?,?,?,1)",
      a.id,
      user,
      kind,
      a.prompt,
      value,
      grade.status,
      grade.reason,
      a.used_hint,
      now,
    );
    if (a.review_of && ok !== null && kind !== "repeat") {
      const root = ownedMistake(user, a.review_of);
      const previous =
        root.review_due == null
          ? row(
              "SELECT correct,graded_at FROM exercises WHERE review_of=? AND id!=? AND practice_kind!='repeat' AND correct IS NOT NULL ORDER BY graded_at DESC,rowid DESC LIMIT 1",
              root.id,
              a.id,
            )
          : null;
      const due =
        root.review_due ??
        (previous?.correct ? previous.graded_at + 86400000 : null);
      const verified =
        ok &&
        kind === "transfer" &&
        !a.used_hint &&
        !revised &&
        due &&
        a.created >= due;
      run(
        "UPDATE exercises SET review_due=?,verified_at=?,deferred_until=NULL WHERE id=?",
        ok ? now + (verified ? 7 : 1) * 86400000 : null,
        verified ? now : null,
        root.id,
      );
    }
    if (req.user.auto && a.can_learn && ok !== null) {
      const scope = ownedChat(user, a.chat).project;
      const stats = rows(
        `SELECT e.correct FROM exercises e JOIN messages m ON m.id=e.message JOIN chats c ON c.id=e.chat
        WHERE e.user=? AND e.topic=? AND c.project IS ? AND m.can_learn=1 AND e.correct IS NOT NULL AND e.import_key IS NULL
        AND c.deleted=0 ORDER BY coalesce(e.graded_at,e.created) DESC,e.rowid DESC LIMIT 5`,
        user,
        a.topic,
        scope,
      );
      remember(
        user,
        "review:" + (scope || "personal") + ":" + a.topic,
        (ok ? "最近一次答对" : "建议复习") +
          "，最近 " +
          stats.length +
          " 次作答中答对 " +
          stats.filter((x) => x.correct).length +
          " 次",
        a.prompt,
        a.topic,
        scope,
        { chat: a.chat, message: a.message },
      );
    }
    return { gold, ...grade, ...(work && { work: workFor(a.id, plan, true) }) };
  });
  res.json({ ...result, state: dashboard(req.user.id) });
});
function requireIdle(chat) {
  if (row("SELECT 1 FROM chat_runs WHERE chat=? AND status='running'", chat))
    throw bad(409, "这段对话还有一个问题正在处理");
}
function acceptRun(user, body) {
  if (
    typeof body.requestId !== "string" ||
    !/^[\w-]{16,100}$/.test(body.requestId)
  )
    throw bad(400, "缺少有效的提交编号");
  const signature = createHash("sha256")
    .update(JSON.stringify(body))
    .digest("hex");
  let def, context, continued;
  atomic(() => {
    def = runForRequest(user.id, body.requestId);
    if (def) {
      ownedChat(user.id, def.chat);
      if (signature !== def.signature)
        throw bad(409, "这次提交的内容已经变更，请重新发送");
      return;
    }
    if (body.resume) {
      const prior = chatRun(body.resume);
      if (!prior || prior.owner !== user.id) throw bad(404, "生成记录不存在");
      ownedChat(user.id, prior.chat);
      requireIdle(prior.chat);
      if (
        !publicRun(prior).canContinue ||
        row("SELECT max(id) AS last FROM messages WHERE chat=?", prior.chat)
          .last !== prior.reply
      )
        throw bad(409, "请从对话最新一轮继续");
      continued = { ...prior, ...JSON.parse(prior.checkpoint) };
    }
    const options = continued
      ? {
          ...JSON.parse(continued.options),
          chat: continued.chat,
          effort: body.effort ?? continued.effort,
        }
      : { ...body };
    delete options.requestId;
    context = prepareTurn(user, options, continued);
    if (context.experiment) options.experiment = context.experiment;
    else delete options.experiment;
    const {
      id,
      chat,
      project,
      origin,
      q,
      image,
      ids,
      saveFiles,
      effort,
      scope,
      useMemory,
    } = context;
    if (chat) requireIdle(id);
    else
      run(
        "INSERT INTO chats(id,user,title,created,project) VALUES(?,?,?,?,?)",
        id,
        user.id,
        origin ? "复习 · " + origin.topic : q.length > 38 ? Array.from(q).slice(0, 36).join("").replace(/[，、。 ]+$/,"") + "…" : q,
        Date.now(),
        project?.id ?? null,
      );
    run(
      "UPDATE chats SET effort=?,tool_scope=? WHERE id=?",
      effort,
      scope === null ? null : JSON.stringify(scope),
      id,
    );
    const question =
      continued?.question ??
      Number(
        run(
          "INSERT INTO messages(chat,role,body,image) VALUES(?,?,?,?)",
          id,
          "user",
          q,
          image,
        ).lastInsertRowid,
      );
    bindFiles(question, ids, "attachment");
    bindQuestions(question, context.questionSelections);
    if (saveFiles)
      for (const file of ids)
        run(
          "INSERT OR IGNORE INTO project_materials VALUES(?,?)",
          project.id,
          file,
        );
    const reply = Number(
      run(
        "INSERT INTO messages(chat,role,body,can_learn) VALUES(?,?,?,?)",
        id,
        "assistant",
        "",
        Number(!!(user.auto && useMemory)),
      ).lastInsertRowid,
    );
    def = newRun({
      owner: user.id,
      chat: id,
      question,
      reply,
      key: body.requestId,
      signature,
      effort,
      options,
    });
  });
  if (context) launchRun(def, (work) => answer(context, def, work, continued));
  return def;
}
function ownedRun(user, id) {
  const entry = chatRun(id);
  if (!entry || entry.owner !== user) throw bad(404, "生成记录不存在");
  ownedChat(user, entry.chat);
  return entry;
}
function attachStream(res) {
  res.type("application/x-ndjson");
  res.set("X-Accel-Buffering", "no");
  res.flushHeaders();
}
function streamObserver(res) {
  const controller = new AbortController();
  res.once("close", () => controller.abort());
  return controller.signal;
}
function writeFrame(res, event) {
  if (!res.destroyed && !res.writableEnded)
    res.write(JSON.stringify(event) + "\n");
}
app.post("/api/chat/runs", (req, res) => {
  const entry = acceptRun(req.user, req.body ?? {});
  res.status(202).json({
    run: publicRun(entry),
    messages: conversation(entry.chat),
    state: dashboard(req.user.id),
  });
});
app.get("/api/chat/runs/:id/events", async (req, res) => {
  const entry = ownedRun(req.user.id, req.params.id);
  const cursor = Number(req.query.after ?? 0);
  if (!Number.isSafeInteger(cursor) || cursor < 0)
    throw bad(400, "无效的进度位置");
  attachStream(res);
  await watchRun({ id: entry.id, cursor }, streamObserver(res), (event) =>
    writeFrame(res, event),
  );
  res.end();
});
app.post("/api/chat/runs/:id/cancel", (req, res) => {
  const entry = ownedRun(req.user.id, req.params.id);
  stopRun(entry.id);
  res.status(202).json({ run: publicRun(chatRun(entry.id)) });
});
app.post("/api/chat", async (req, res) => {
  const entry = acceptRun(req.user, { ...req.body, requestId: randomUUID() });
  const live = req.get("accept") === "application/x-ndjson";
  if (live) attachStream(res);
  const observer = streamObserver(res);
  await watchRun({ id: entry.id, cursor: 0 }, observer, (event) => {
    if (live && !["heartbeat", "finished"].includes(event.type))
      writeFrame(res, event);
  });
  if (observer.aborted) return;
  const settled = chatRun(entry.id);
  if (!["done", "partial"].includes(settled.status))
    throw bad(502, settled.reason);
  const messages = conversation(entry.chat);
  const output = {
    id: entry.chat,
    messages,
    active: messages.at(-1).artifacts.at(-1)?.id || null,
    ...(settled.usage && { usage: JSON.parse(settled.usage) }),
    state: dashboard(req.user.id),
  };
  if (live) {
    writeFrame(res, { type: "done", result: output });
    res.end();
  } else res.json(output);
});
function prepareTurn(user, body, continued) {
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
  const readingFigure=experiment?.figure && display==="canvas" && mode==="explain" &&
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

function storeArtifact(message, a, { parentId, selection }) {
  const id = randomUUID();
  run(
    `INSERT INTO artifacts(id,message,server,tool,title,topic,html,defaults,summary,preference_keys,measurements,parameter_keys,quantities,scene,parent_artifact,measurement_keys,evidence_selection,optional_parameters)
       VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    id,
    message,
    a.server,
    a.tool,
    a.title,
    a.topic,
    a.server==="visual" && a.scene ? conceptSource(a.html) : a.html,
    JSON.stringify(a.defaults),
    a.summary,
    JSON.stringify(a.preferenceKeys),
    JSON.stringify(a.measurements ?? {}),
    JSON.stringify(a.parameterKeys ?? a.preferenceKeys),
    JSON.stringify(a.quantities ?? {}),
    a.scene ? JSON.stringify(a.scene) : null,
    parentId ?? null,
    JSON.stringify(a.measurementKeys ?? Object.keys(a.measurements ?? {})),
    selection ? JSON.stringify(selection) : null,
    JSON.stringify(a.optionalParameters ?? {}),
  );
  return id;
}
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
async function timedPreparation(emit, stage, work) {
  const start = performance.now();
  try { return await work(); }
  finally { emit({ type: "turn-timing", stage, duration: Math.round(performance.now() - start) }); }
}

function canBuildConcept(context, continued) {
  return !continued && context.mode === "explain" && context.labDisplay !== "text" && independentExplanation(context.q)
    && context.scope === null && !context.origin && !context.experiment
    && !context.image && !context.files.length
    && !/可评分|自测题|等我作答|只要结论|不要讲解/.test(context.q) && !shortAnswerRequested(context.q);
}

async function answer(context, entry, runtime, continued) {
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
    (graphLesson(context.q) ?? sectionLesson(context.q) ?? reciprocalLesson(context.q) ?? translationLesson(context.q) ?? sineLesson(context.q));
  const unitCircle=standalone && solverReady && !exact && !context.history.length &&
    !context.user.instructions && context.enabled.some(t=>t.id==="math") && /单位圆/.test(context.q) &&
    !/证明|推导|比较|tan|正切|反三角|相位|方程/.test(context.q) && localMathLesson(context.q);
  if(unitCircle?.render)context={...context,labDisplay:"canvas",resolvedCircle:unitCircle};
  const physics=physical && standalone && !exact && (inclineLesson(context.q) ?? orbitLesson(context.q) ?? electrostaticLesson(context.q) ?? apparentLesson(context.q) ?? oscillatorLesson(context.q) ?? prismLesson(context.q) ?? throwLesson(context.q) ?? circuitLesson(context.q) ?? impactLesson(context.q));
  if (exact || physics)context={...context,labDisplay:"canvas",resolvedMath:exact,resolvedPhysics:physics};
  const knownLab = canVisualize && !unitCircle?.render && !exact && !physics ? conceptLab(context.q,previous) : null;
  const instrument=physics?.args?.type || physical && !knownLab && !exact && instrumentIntent(context.q,priorBench);
  if(instrument)context={...context,labDisplay:"canvas",instrument,priorBench};
  const calculus = canVisualize && !exact && !instrument && solverReady && !context.user.instructions && !context.memory.length && !context.history.length
    && context.enabled.some(server => server.id === "math") && !wantsRelatedPapers(context.q) ? directCalculus(context.q) : null;
  const wantsDiagram = canVisualize && !exact && !instrument && !calculus && supportsEffort && diagramCandidate(context.q, context.labDisplay);
  const discoverEarly = !knownLab && !wantsDiagram && !continued && provider !== "offline" && context.mode === "explain" &&
    context.labDisplay === "canvas" && context.enabled.length > 0;
  const discovery = discoverEarly ? timedPreparation(emit, "mcp_discovery", () => connectTools(context.enabled, signal)) : null;
  // Observe the promise even if source preparation stops this turn before it can be used.
  discovery?.catch(() => {});
  try { return await writeAnswer(context, entry, runtime, continued, discovery, knownLab, calculus); }
  finally { await discovery?.then(clients => clients.close(), () => {}); }
}

// These solvers provide a complete, bound first explanation. Emit it as soon
// as the scene is ready. The selected model adds context in a single pass.
const preparedGuides=new Set([
  "accumulation","balance","bounces","capillary","condensation","diffusion","dissection",
  "doppler","drive","eclipses","expansion","fluids","flux","freeSurface",
  "hydrogen","journey","lamps","linkage","liquid","machines","neutralization",
  "opticalBench","pivot","pricing","projection","referenceFrames","river","rollingRace",
  "sampling","seasons","slice","sorting","sound","stoma","strings",
  "tides","unet","windowLab",
]);

async function writeAnswer(context, entry, { signal, emit, checkpoint }, continued, discovery, knownLab, calculus) {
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
    const exactGuide = (solidGuide || focusedCalculus && result.scene?.type === "calculus" || result.server==="physics" && Object.hasOwn(instruments,result.scene?.type)) ? canvasGuideFromTargets(result.lessonTargets, artifact)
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
  const planningDiagram = !context.instrument && !lab && !calculus && !discovery && canBuildConcept(context, continued) && !evidence.selected.length && !lookup &&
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
    ]),outlineProgress(design,emit),()=>emit({type:"tool-progress",id:design.id,
      progress:{message:network?"正在复核模块编号与连线":spatial?"正在复核物件位置和阶段变化":"正在核对比较对象与维度"}}))).catch(() => { signal.throwIfAborted(); return {}; });
    if(planned.repairUsage)lessons.push(Promise.resolve(planned.repairUsage));
    lab = planned.lab;
    suggestedBench=planned.bench;
    const summary = suggestedBench ? "已匹配物理装置，接下来核算实验参数" :
      lab?.kind==="workshop"?lab.input.actors.length+" 个物件 · "+lab.steps.length+" 个演示阶段"+(lab.input.frames[0].joints?.length?" · "+lab.input.frames[0].joints.length+" 处铰接约束":"")
      : lab?.kind==="network" ? lab.input.nodes.length+" 个模块 · "+lab.input.edges.length+" 条连接，已检查连通性"
      : lab ? lab.title+" · "+lab.steps.length+" 个观察步骤" : "未得到可验证的图解，改用文字讲解。";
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
  if (verifyMatrix) {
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
    const result = buildConceptArtifact(lab);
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
    } else text=lesson.answer;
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
    const clients = await (discovery ?? timedPreparation(emit, "mcp_discovery", () =>
      connectTools(hasPriorWork ? [] : servers, signal)));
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
      const freshScene = !directLesson && !directPlane && !circle && !directPhysics && focusedCalculus &&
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
      const next = localSolver ? async observations=>({
        calls:[],finish:"stop",
        text:observations.find(o=>o.has_view)?.summary || "离线实验未能核对这组条件，问题已保留。连接模型后可以继续讲解。"
      }) : createTurn({
        sessionId: id,
        ...(experiment?.figure && !clients.menu.length && !needsAllTools && !files.length && !image && !hasPriorWork &&
          {lessonGuide:"你是绘语的学习助手。根据随问题附带的画布快照回答这个具体疑问。按要求换例子或核对已选模块，结合当前读数解释最直接的原因，再给一个可复验的操作。权重和输出已由程序按当前参数算好，只有明确要求推导时才展开算式。不要重讲整节课，不要编造图外数值。数学式用 $...$。"}),
        standaloneText: servers.length < enabled.length && !clients.menu.length,
        resuming: hasPriorWork,
        image,
        images: evidence.images,
        sources: evidence.scoped ? evidence.refs : null,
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
        instructions: [
          user.instructions,
          experiment?.figure ? "用户带入了某一步图解。请以 experiment_parameters.figure 中的具体模块、词元、教学向量和已核对的读数说明原因。行号、头号从 1 开始。仅用提供的数据，不得说这是大模型的真实权重。" : "",
          translationRequest(q) ?
            "这是翻译请求。直接按用户指定的目标语言给出译文。要求一句时只输出那一句，不能把中文原句改写成中文。" : "",
          !independentExplanation(q) && !translationRequest(q) ? "尊重用户对提示、出题或暂不揭晓的要求，别提前给出解答。只询问缺失条件时直接给出简短的缺项。" : "",
          calculusPlan,
          context.instrument ? "本题适用的实验候选为 "+(context.instrument==="duality"?"double_slit，设置 duality=1，用同一光学台验证双缝和光电效应":context.instrument)+"。按完整问题核对适用条件；多种独立装置或不适用时按题设决定。": "",
          planningDiagram && !benchPlan ? "本次未构建出适合题意的短图。直接给出完整讲解。不要承诺画布或询问学习者是否需要已要求的图。" : "",
          context.labDisplay === "text" ? "本轮只作文字讲解。需要核算时使用 compute。"
            : context.labDisplay === "canvas" ? "学习者要自己操作。题意明确时，用已启用的学科工具生成 canvas；关键条件模糊时先确认。能由运动方向、相切或相似等已知约束推出的量属于建模结果。把等比演示单位写入 scaleNote，不把推得的方向、位置或演示比例列为 uncertainties。" : "",
          context.labDisplay === "canvas" && clients.menu.some((tool) => tool.server === "math" || tool.server === "physics") ?
            "比较题目所问与工具实际返回的对象、条件、单位和关键读数。选错类型时改用匹配的工具，或说明还需核对什么。图形必须来自本轮 has_view=true 的工具结果；未取得时不要承诺已绘图或指向右侧。" : "",
          photo && context.labDisplay === "canvas" ?
            "把本轮原图读到的题干和各小问写入工具的 source.originalText。建模前对照原图逐字符复读各小问中的点、棱与平面，A 和 A₁ 等不同点不可混淆。保留图上的坐标、方向、正负号。物理速度图按曲线标的物块读取各自初末速度，把第一次交点的横、纵坐标分别记为共速时刻和共速速度，禁止把终点当交点。保留图上符号单位，原图确实看不清时才列入 uncertainties。" : "",
          sceneContext.length ? "若本轮明确要求继续改已有实验，使用 revise 仅改变化的条件。新输入题目或上传题图请用 build。最近版本：" + JSON.stringify(sceneContext) : "",
          context.mode === "hint" ? "分层提示：只给下一步提示并等待作答。" : "",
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
                  上次作答: origin.submitted,
                  ...(useMemory &&
                    user.auto && {
                      优先复习步骤: correctionFocus(user.id, origin.id),
                    }),
                  ...(useMemory &&
                    user.auto &&
                    origin.mistake_note && {
                      学习者错因笔记: origin.mistake_note,
                    }),
                }),
              ].join("\n")
            : context.mode === "practice"
              ? q +
                "\n请生成可评分的自测题，等我作答。如果引用资料，将实际使用的【S编号】放在 exercise.prompt 里。"
              : q,
        history: evidence.restricted
          ? []
          : history.map((h) => ({
              ...h,
              body: h.body.replace(/【[SR]\d+】/g, ""),
              image: evidence.scoped ? null : h.image,
            })),
        memory,
        project: project?.name || null,
        tools: [
          ...clients.menu.filter(tool => !focusPhysics || tool.server!=="math").map(chatTool),
          ...(evidence.selected.length && !(photo && evidence.selected.length === 1 && !confirmed.length) ? libraryTools : []),
          ...(lookup ? [literatureTool] : []),
        ],
      });
      const turn = photoSpringReview && !photoSpring ? {
        text: "原图有几处数据仍需确认：" + photoSpringReview.labels.join("、")
          + "。请补一张清晰的局部图，或把这些数值写出来，我再继续建模和推导。",
        results: [], trace: [],
      } : await runTurn({
        next,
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
        firstCall,
        focusedCalculus,
        verifiedExplanation: !!lessonMode,
        requestCanvas: context.labDisplay === "canvas" && clients.menu.length > 0,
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
        async execute(call, progress) {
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
          if (mathPlan?.sectionNames && call===firstCall && result.html && result.scene?.type==="solid_section" &&
              Object.entries(mathPlan.args.parameters).every(([key,v])=>result.defaults[key]===v))
            result.html=solidHTML(result.scene,mathPlan.sectionNames);
          if (result.html || result.scene) {
            const ref = storeArtifact(entry.reply, result, request);
            if (result.scene) result.sceneRef = ref;
            if (result.html) result.artifactId = ref;
          }
          if (directLesson && call === firstCall) result.explanation = verifiedCalculusLesson(result, directLesson);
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
      });
      const planningUsage = usage;
      ({ text, closingText, results, usage, finish } = turn);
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
    const auto =
      finish !== "length" &&
      useMemory &&
      row("SELECT auto FROM users WHERE id=?", user.id)?.auto;
    const focus = studyTopic(q, reportedTopic);
    const guidance = explicitGuidance(q);
    if (auto && guidance)
      remember(
        user.id,
        guidance.key,
        guidance.value,
        "来自你明确提出的长期要求",
        null,
        null,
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
    if (focus && auto)
      remember(
        user.id,
        "recent:question:" + (project?.id || "personal") + ":" + focus,
        "最近问过「" + focus + "」",
        q.slice(0, 120),
        focus,
        project?.id ?? null,
        { chat: id, message: entry.question },
      );
    if (style && auto) {
      remember(
        user.id,
        "style",
        style,
        "来自这次对话中的明确偏好",
        null,
        null,
        { chat: id, message: entry.question },
      );
      text += "\n已记住讲解偏好：" + style + "。";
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
        provider === "offline"
          ? []
          : memory
              .filter((m) =>
                row(
                  "SELECT 1 FROM memories WHERE user=? AND key=? AND NOT EXISTS(SELECT 1 FROM forgotten_memories WHERE user=? AND key=? AND through_message>=?)",
                  user.id,
                  m.key,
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
      if (a.topic && auto)
        remember(
          user.id,
          "recent:" +
            (project?.id || "personal") +
            ":" +
            a.server +
            "/" +
            a.tool,
          a.topic,
          "实际调用 · " + a.title,
          a.topic,
          project?.id ?? null,
          { chat: id, message: msg },
        );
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
app.use("/api", (req, res) => res.status(404).json({ error: "接口不存在" }));
app.use("/assets", express.static(path.join(staticFiles, "assets"), { immutable: true, maxAge: "1y" }));
app.use(express.static(staticFiles));
app.get("/", (_, res) => res.sendFile(path.join(staticFiles, "index.html")));
app.use((e, req, res, next) => {
  if (res.destroyed) return;
  if (res.headersSent) {
    res.end(JSON.stringify({ type: "error", message: e.message }) + "\n");
    return;
  }
  res.status(e.status || 400).json({
    error:
      e.type === "entity.too.large"
        ? "每个文件最多 20 MB"
        : e.status >= 500
          ? "工作流或工具未能完成请求：" + e.message
          : e.message,
  });
});
app.listen(
  Number(process.env.PORT || 4419),
  process.env.HOST || "127.0.0.1",
  () => console.log("绘语学习空间已启动"),
);
