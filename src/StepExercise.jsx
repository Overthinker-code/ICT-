import React, { useRef, useState } from "react";
import Answer from "./AnswerView.jsx";
import { api } from "./api.js";

const stateName = {
  new: "待作答",
  correct: "核对正确",
  wrong: "需订正",
  carried: "按前值计算成立",
  stale: "待复核",
  check: "待人工核对",
};
export function StepHistory({ parts }) {
  return (
    <ol className="steps-history">
      {parts.map((p) => (
        <li key={p.id}>
          <b>
            {p.skill} · {stateName[p.status]}
          </b>
          <Answer text={p.prompt} />
          <small>
            作答 {p.answer} {p.reference != null && " · 参考 " + p.reference}
            {p.usedHint ? " · 用过提示" : ""}
          </small>
          {p.history.length > 1 && (
            <details>
              <summary>{p.history.length} 次核对</summary>
              {p.history.map((h) => (
                <div key={h.revision}>
                  {h.answer} · {stateName[h.status]}
                </div>
              ))}
            </details>
          )}
        </li>
      ))}
    </ol>
  );
}
export default function StepExercise({
  item,
  onSubmit,
  citations,
  openSource,
  correctManually,
}) {
  const [work, setWork] = useState(item.work),
    [drafts, setDrafts] = useState({}),
    [busy, setBusy] = useState(""),
    [error, setError] = useState(""),
    [result, setResult] = useState(null);
  const requests = useRef(new Map());
  const done = item.submitted != null || !!result,
    base = "exercises/" + item.id;
  const dirty = (p) => Object.hasOwn(drafts, p.id) && drafts[p.id] !== p.answer;
  const ready = work.parts.every(
    (p) => !dirty(p) && !["new", "stale"].includes(p.status),
  );
  async function update(p) {
    const answer = (drafts[p.id] ?? p.answer).trim();
    const sig = JSON.stringify([p.id, answer, work.revision]);
    if (!requests.current.has(sig))
      requests.current.set(sig, crypto.randomUUID());
    setBusy(p.id);
    setError("");
    try {
      const next = await api(base + "/steps/" + p.id, "POST", {
        revision: work.revision,
        answer,
        requestId: requests.current.get(sig),
      });
      setWork(next);
      setDrafts((old) => {
        const fresh = { ...old };
        delete fresh[p.id];
        return fresh;
      });
    } catch (e) {
      setError(e.message);
      if (e.status === 409) {
        try {
          setWork(await api(base + "/steps"));
        } catch {}
      }
    } finally {
      setBusy("");
    }
  }
  async function hint(p) {
    setBusy(p.id);
    setError("");
    try {
      await api(base + "/hint", "POST", {
        part: p.id,
        level: (p.usedHint ?? 0) + 1,
      });
      setWork(await api(base + "/steps"));
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy("");
    }
  }
  return (
    <section
      className="quiz step-quiz"
      id={"exercise-" + item.id}
      tabIndex={-1}
    >
      <b>分步自测</b>
      <Answer
        text={item.prompt}
        citations={citations}
        openSource={openSource}
      />
      {done ? (
        <>
          <strong>{result?.reason ?? item.reason}</strong>
          <StepHistory parts={work.parts} />
          {(result?.status ?? item.status) === "check" && (
            <div>
              {[
                ["correct", "核对后确认答对"],
                ["wrong", "核对后列为需订正"],
              ].map(([status, label]) => (
                <button
                  key={status}
                  className="chip"
                  onClick={async () => {
                    if (await correctManually(item.id, status))
                      setResult({ status, reason: "已记录本人核对结果" });
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
          )}
        </>
      ) : (
        <>
          <ol className="step-parts">
            {work.parts.map((p, i) => {
              const parent = work.parts.find((x) => x.id === p.dependsOn),
                blocked =
                  parent &&
                  (["new", "stale"].includes(parent.status) || dirty(parent));
              return (
                <li key={p.id} data-status={p.status}>
                  <div className="step-heading">
                    <span>第 {i + 1} 步</span>
                    <small>{stateName[p.status]}</small>
                  </div>
                  <Answer
                    text={p.prompt}
                    citations={citations}
                    openSource={openSource}
                  />
                  {p.hint && <p className="study-hint">{p.hint}</p>}
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (!busy && !blocked) void update(p);
                    }}
                  >
                    <input
                      aria-label={"第 " + (i + 1) + " 步答案"}
                      maxLength={200}
                      required
                      value={drafts[p.id] ?? p.answer}
                      disabled={!!busy || !!blocked}
                      onChange={(e) =>
                        setDrafts({ ...drafts, [p.id]: e.target.value })
                      }
                    />
                    <button
                      className="chip"
                      disabled={
                        !!busy ||
                        !!blocked ||
                        !(drafts[p.id] ?? p.answer).trim() ||
                        (!dirty(p) && !["new", "stale"].includes(p.status))
                      }
                    >
                      核对这一步
                    </button>
                    {(p.usedHint ?? 0) < 2 && (
                      <button
                        type="button"
                        className="chip"
                        disabled={!!busy || !!blocked}
                        onClick={() => hint(p)}
                      >
                        {p.usedHint ? "再给一步提示" : "看提示"}
                      </button>
                    )}
                  </form>
                  {(blocked || p.reason) && (
                    <small role="status">
                      {blocked ? "先核对前一步，再使用它的结果。" : p.reason}
                    </small>
                  )}
                </li>
              );
            })}
          </ol>
          <button
            className="primary"
            disabled={!ready || !!busy}
            onClick={async () => {
              setBusy("final");
              setError("");
              try {
                const r = await onSubmit(item.id, null, work.revision);
                if (r) {
                  setResult(r);
                  setWork(r.work ?? (await api(base + "/steps")));
                } else setWork(await api(base + "/steps"));
              } catch (e) {
                setError(e.message);
              } finally {
                setBusy("");
              }
            }}
          >
            提交整题
          </button>
        </>
      )}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
