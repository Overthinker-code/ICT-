import { db, rows, row, run, atomic } from "./store.mjs";
import { validParameter } from "../shared/lab-parameters.mjs";
import { predictChange } from "./counterfactual.mjs";
import { assessment, gradePrediction } from "./lab-assessment.mjs";
import { labState, contrasts, currentObservation } from "./lab-replay.mjs";
const bad = (status, message) => Object.assign(new Error(message), { status });
const accessible = `JOIN messages m ON a.message=m.id JOIN chats c ON c.id=m.chat
  JOIN users u ON u.id=c.user LEFT JOIN projects p ON c.project=p.id
  WHERE c.user=? AND u.auto=1 AND m.can_learn=1 AND c.deleted=0 AND c.archived=0
  AND a.library_purged=0 AND (c.project IS NULL OR (p.user=c.user AND p.archived=0 AND p.deleted=0))`;
const select =
  `SELECT e.id,e.artifact,e.payload,a.message,a.title,a.topic,c.id chat,c.project
 FROM lab_events e JOIN artifacts a ON a.id=e.artifact ` + accessible;
const unpack = ({ payload, ...source }) => ({ ...source, ...JSON.parse(payload) });
export function experiments(owner, history = false) {
  return rows(
    select +
      (history
        ? ""
        : " AND e.rowid=(SELECT max(k.rowid) FROM lab_events k WHERE k.artifact=e.artifact AND json_extract(k.payload,'$.kind')=json_extract(e.payload,'$.kind'))") +
      " ORDER BY e.rowid DESC",
    owner,
  ).map(unpack);
}
function latest(owner, id, kind) {
  const last = row(
    select + " AND a.id=? AND json_extract(e.payload,'$.kind')=? ORDER BY e.rowid DESC LIMIT 1",
    owner,
    id,
    kind,
  );
  return last && unpack(last);
}

// Only an explicit question about a submitted prediction can use this evidence.
// Never attach a historical verdict to an unrelated drag or to a different tab.
export function reviewPrediction(owner, item, observation, query) {
  if (
    !observation.verification?.checked ||
    !/刚才的?(判断|预测|依据|作答)|我的(预测|判断|依据)|我(选错|错在哪|哪里错)|复盘.*(实验|预测)/.test(query)
  )
    return;
  const { kind, scene } = labState(item, observation.values);
  const event = latest(owner, item.id, kind);
  if (!event || event.sceneVersion !== scene?.version) return;
  return {
    goal: event.prompt,
    selected: event.choice,
    verdict: event.status === "correct" ? "correct" : event.status === "wrong" ? "incorrect" : "pending",
    finding:
      "上次复核的问题是「" +
      event.prompt +
      "」你选了「" +
      event.choice +
      "」，依据是「" +
      event.basis +
      "」。" +
      event.reason +
      "。",
    next:
      event.explanation +
      (event.comparisons.length > 1
        ? " 试着在实验复盘里依次点「" +
          event.comparisons
            .slice(0, 2)
            .map((c) => c.label)
            .join("」和「") +
          "」，比较读数。"
        : ""),
    historical: true,
  };
}
export function mountEvidence(app, { artifact }) {
  db.exec(`CREATE TABLE IF NOT EXISTS lab_events(id TEXT PRIMARY KEY,artifact TEXT NOT NULL REFERENCES artifacts(id) ON DELETE CASCADE,payload TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS lab_by_artifact ON lab_events(artifact);`);
  app.get("/api/lab-history", (req, res) => res.json(experiments(req.user.id, true)));
  app.delete("/api/lab-history/:artifact", (req, res) => {
    artifact(req.user.id, req.params.artifact);
    run("DELETE FROM lab_events WHERE artifact=?", req.params.artifact);
    res.sendStatus(204);
  });
  app.post("/api/artifacts/:id/check", (req, res) => {
    const owner = req.user.id,
      item = artifact(owner, req.params.id);
    if (!req.body?.values || typeof req.body.values !== "object" || Array.isArray(req.body.values))
      throw bad(400, "没有可复核的画布状态。");
    const declared = JSON.parse(item.parameter_keys ?? item.preference_keys ?? "[]");
    const defaults = JSON.parse(item.defaults);
    const optional = JSON.parse(item.optional_parameters || "{}");
    if (
      declared.some(
        (key) =>
          Object.hasOwn(req.body.values, key) &&
          !validParameter(defaults, optional, key, req.body.values[key]),
      )
    )
      throw bad(422, "参数类型或范围与实验不符，请恢复题设。");
    const reading = currentObservation(item, req.body);
    delete reading.coaching;
    if (
      Object.entries(req.body.values).some(
        ([k, v]) => Object.hasOwn(reading.values, k) && reading.values[k] !== v,
      )
    )
      throw bad(422, "参数与实验范围不符，请恢复题设。");
    const verification = reading.verification;
    const { kind, p, input, scene } = labState(item, reading.values);
    const save = !!row("SELECT 1 FROM artifacts a " + accessible + " AND a.id=?", owner, item.id);
    const prior = save && latest(owner, item.id, kind);
    const version = scene?.version ?? null;
    const now = Date.now();
    const eligible = verification?.checked && !verification.noTrial;
    const last = prior?.sceneVersion === version ? prior : null;
    const question =
      eligible &&
      (assessment(kind, input, last, now, { p, reading }) ??
        predictChange(item, kind, p, input, reading, last, now));
    const { attempt } = req.body;
    if (!attempt)
      return res.json({ version, verification, reading, save, question: question?.public || null });
    // A response lost in transit may be retried after the next question has
    // fewer options. Resolve the original event before validating new indices.
    if (typeof attempt.id !== "string" || !/^[a-f\d-]{36}$/i.test(attempt.id))
      throw bad(400, "记录编号无效。");
    const retry = row(select + " AND e.id=? AND a.id=?", owner, attempt.id, item.id);
    if (retry) return res.json({ event: { ...JSON.parse(retry.payload), id: retry.id }, save: true });
    const q = question?.public;
    if (
      !q ||
      attempt.version !== version ||
      attempt.previous !== q.previous ||
      attempt.index !== q.index ||
      attempt.fingerprint !== q.fingerprint ||
      attempt.skill !== q.skill
    )
      throw bad(409, "实验或复习进度已变化，请重新复核。");
    if (
      !Number.isInteger(attempt.choice) ||
      !q.choices[attempt.choice] ||
      !Number.isInteger(attempt.reason) ||
      !q.reasons[attempt.reason] ||
      typeof attempt.hinted !== "boolean"
    )
      throw bad(400, "请同时选择预测和依据。");
    const grade = gradePrediction(question, attempt, now);
    const event = {
      kind,
      sceneVersion: version,
      index: q.index,
      at: now,
      skill: q.skill,
      ...grade,
      reading,
      prompt: q.prompt,
      choice: q.choices[attempt.choice],
      basis: q.reasons[attempt.reason],
      answer: q.choices[question.answer],
      explanation: question.explanation,
      ...(q.controlled && { controlled: true }),
      comparisons:
        question.comparisons ??
        contrasts(kind, p, input).flatMap(([label, values]) => {
          try {
            const other = currentObservation(item, { values: { ...reading.values, ...values } });
            if (
              !other.verification?.checked ||
              !Object.entries(values).every(([k, v]) => other.values[k] === v)
            )
              return [];
            return [{ label, values: other.values, measurements: other.measurements }];
          } catch {
            return [];
          }
        }),
    };
    const persist = save && attempt.save === true;
    if (persist)
      atomic(() => {
        if (row("SELECT 1 FROM lab_events WHERE id=?", attempt.id)) throw bad(409, "请刷新后再试。");
        run("INSERT INTO lab_events VALUES(?,?,?)", attempt.id, item.id, JSON.stringify(event));
      });
    res.json({ event: { ...event, id: attempt.id }, save: persist });
  });
}
