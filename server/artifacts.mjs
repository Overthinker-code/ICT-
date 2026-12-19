import { randomUUID } from "node:crypto";
import { gzip } from "node:zlib";
import { domainTypes, renderDomain } from "../math-mcp/domains/index.mjs";
import { solidHTML } from "../math-mcp/solid-canvas.mjs";
import { renderSpatial } from "../math-mcp/spatial.mjs";
import { evaluate as evaluatePhysics } from "../physics-mcp/service.mjs";
import { isLight, lightMetadata } from "../physics-mcp/studio/light.mjs";
import { lessonTargets } from "../shared/canvas-lesson.mjs";
import { instruments } from "../shared/instrument-scenes.mjs";
import { canvasGuideFromTargets } from "./canvas-lesson.mjs";
import { conceptSource, refreshConceptView } from "./concept-lab.mjs";
import { mountFigureLibrary } from "./figure-library.mjs";
import { bad, ownedChat, str } from "./http-input.mjs";
import { canVerify, currentObservation, experimentValues, withSampleControls } from "./lab-replay.mjs";
import { sceneDetails } from "./scene-history.mjs";
import { atomic, remember, row, rows, run } from "./store.mjs";

export function artifact(uid, id) {
  const a = row(
    "SELECT a.*,m.can_learn,c.project,c.id AS chat FROM artifacts a JOIN messages m ON m.id=a.message JOIN chats c ON c.id=m.chat WHERE a.id=? AND c.user=?",
    id,
    uid,
  );
  if (!a) throw bad(404, "实验不存在");
  ownedChat(uid, a.chat);
  if (a.server === "math") return withSampleControls(a);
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
export function readingView(r) {
  return { id: r.id, captured: r.captured, ...JSON.parse(r.snapshot) };
}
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
// Rebuild from the recorded inputs and time when the MCP host still serves
// an older figure. The stored experiment (including its provenance) stays intact.
const refreshedPhysics = new Set([
  "collision_1d", "spring_friction_track", "coupled_spring_collision", "spring_capture_track", "projectile",
  "spring_vertical_track", "water_jet", "water_jet_scaled", "incline_forces",
]);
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
  const legacyView = Object.hasOwn(instruments,scene.type) || refreshedPhysics.has(scene.type) ||
    (scene.type === "circuit_network" && !html.includes('data-circuit-network="2"')) ||
    (scene.type === "circuit" && !html.includes('data-instrument-version="2"')) ||
    (scene.type==="mechanics_track" && scene.rig?.bodies?.length===1 && scene.rig.scale==="slope");
  if (!legacyView && html.includes("data-paper-canvas") && (!html.includes('<canvas id="track"') || html.includes('data-track-version="4"'))) return html;
  if (artifact.server !== "physics" || (!legacyView && !/<(?:canvas id="track"|svg id="(?:chart|bench|diagram)")/.test(html))) return html;
  const { t } = JSON.parse(artifact.measurements);
  try {
    const updated = evaluatePhysics({ scene, time: Number.isFinite(t) && t >= 0 ? t : undefined, output: "canvas" });
    return updated.html ?? html;
  } catch { return html; } // Old scenes can predate the current solver's schema.
}

export function storeArtifact(message, a, { parentId, selection }) {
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

export function artifactRoutes(app) {
  app.post("/api/artifacts/:id/readings", (req, res) => {
    const item = artifact(req.user.id, req.params.id);
    const id = str(req.body.id, 80);
    if (!/^[a-zA-Z0-9_-]{16,80}$/.test(id)) throw bad(400, "记录编号无效");
    const observation = currentObservation(item, req.body);
    delete observation.coaching;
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
  mountFigureLibrary(app,{rows,row,run,atomic,bad});
  app.put("/api/artifacts/:id/bookmark",(req,res)=>{
    const a=artifact(req.user.id,req.params.id);
    if(typeof req.body?.saved!=="boolean" || !a.html)throw bad(400,"无法更新图解收藏");
    const saved=req.body.saved ? a.bookmarked_at || Date.now() : 0;
    if(saved)run("UPDATE artifacts SET bookmarked_at=?,library_removed_at=0,library_purged=0 WHERE id=?",saved,a.id);
    else run("UPDATE artifacts SET bookmarked_at=0 WHERE id=?",a.id);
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
      canVerify: canVerify(a),
      saved: a.library_removed_at||a.library_purged?0:a.bookmarked_at,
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
}
