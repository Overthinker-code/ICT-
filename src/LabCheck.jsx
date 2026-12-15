import React, { useState, useEffect, useRef } from "react";
import { ScanLine, RotateCcw, ChevronDown, Trash2, X } from "lucide-react";
import { api } from "./api.js";
import "./lab-check.css";

function Choices({ label, options, selected, choose, ready }) {
  return (
    <div className="lab-options" role="group" aria-label={label}>
      <small>{label}</small>
      {options.map((option, i) => (
        <button key={i} type="button" disabled={!ready} aria-pressed={selected === i} onClick={() => choose(i)}>
          {option}
        </button>
      ))}
    </div>
  );
}
function Answer({ event, restore, ready }) {
  return (
    <>
      <strong>
        {event.reason} · 正解为{event.answer}
      </strong>
      <p>{event.explanation}</p>
      <small>
        你的判断 · {event.choice}　依据 · {event.basis}
      </small>
      {event.kind === "double_slit" && (
        <small>以下对照固定中央探针和入射条件。数值为理论相对光强，光点是抽样结果。</small>
      )}
      <div className="lab-options">
        <small>回放对照</small>
        {event.comparisons.map((c) => (
          <button key={c.label} disabled={!ready} onClick={() => restore(c)}>
            {c.label}
            {c.measurements.intensity != null ? " · " + c.measurements.intensity.toFixed(2) : ""}
          </button>
        ))}
        <button disabled={!ready} onClick={() => restore(event.reading)}>
          <RotateCcw size={13} />
          作答时
        </button>
      </div>
    </>
  );
}
export function LabCheck({ data, snapshot, restore, ready, explored }) {
  const [session, setSession] = useState(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const [choice, choose] = useState(null),
    [reason, setReason] = useState(null),
    [hinted, hint] = useState(false);
  const ticket = useRef(0),
    panel = useRef(null);
  const [presented, setPresented] = useState(null);
  // The question displaces a separate iframe surface. Let the browser commit
  // its new hit region before accepting choices over the old frame bounds.
  useEffect(() => {
    if (!session?.question || session.event) return;
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => setPresented(session.requestId));
    });
    return () => cancelAnimationFrame(frame);
  }, [session]);
  const request = "artifacts/" + data.id + "/check";
  function close() {
    ticket.current++;
    setSession(null);
    setError("");
    setBusy(false);
  }
  async function check(submit) {
    if (busy) return;
    const seq = ++ticket.current;
    setBusy(true);
    setError("");
    if (!submit) {
      choose(null);
      setReason(null);
      hint(false);
      setSession(null);
    }
    try {
      const q = session?.question;
      const body = submit
        ? {
            ...session.reading,
            attempt: {
              choice,
              reason,
              hinted,
              index: q.index,
              skill: q.skill,
              fingerprint: q.fingerprint,
              version: session.version,
              save: session.save,
              previous: q.previous,
              id: session.requestId,
            },
          }
        : snapshot();
      const result = await api(request, "POST", body);
      if (ticket.current !== seq) return;
      setSession(submit ? { ...session, ...result } : { ...result, requestId: crypto.randomUUID() });
      if (panel.current) panel.current.scrollTop = 0;
    } catch (e) {
      if (ticket.current === seq) setError(e.message);
    } finally {
      if (ticket.current === seq) setBusy(false);
    }
  }
  const q = session?.question,
    v = session?.verification,
    event = session?.event;
  const expanded = !!(session || busy || error);
  const guided =
    ["rollingRace", "slice", "neutralization"].includes(data.tool) ||
    data.quantities?.duality ||
    data.quantities?.sectionArea ||
    data.quantities?.integral;
  return (
    <section
      className="lab-check"
      aria-label="实验复核"
      onKeyDown={(e) => {
        if (e.key === "Escape" && expanded) {
          e.stopPropagation();
          close();
        }
      }}
    >
      <div className="lab-bar">
        <button
          disabled={!expanded && !ready}
          aria-expanded={expanded}
          onClick={expanded ? close : () => check(false)}
        >
          <ScanLine size={15} />
          {busy ? "复核中…" : expanded ? "收起复核" : "复核当前实验"}
          <ChevronDown size={13} />
        </button>
        <small aria-live="polite">
          {expanded ? (
            "本次复核使用点击时的参数"
          ) : explored ? (
            <span className="lab-observation">
              {explored.finding}　{explored.cue}
            </span>
          ) : guided ? (
            "核对读数，试着预测下一步"
          ) : (
            "查看核对依据和适用范围"
          )}
        </small>
        {expanded && (
          <button disabled={busy || !ready} onClick={() => check(false)}>
            按新参数复核
          </button>
        )}
      </div>
      {(session || error) && (
        <div ref={panel} className="lab-sheet" aria-live="polite">
          {error && <p role="alert">{error}</p>}
          {v ? (
            <details open={!q}>
              <summary>
                {v.scope} · 已核对 {v.rules.length} 项
              </summary>
              <p>{v.rules.join(" · ")}</p>
            </details>
          ) : (
            !busy && !error && <p>这组条件暂时无法独立复核，不计入学习记录。</p>
          )}
          {event ? (
            <>
              <Answer {...{ event, ready, restore }} />
              {session.save && (
                <button className="lab-clear" disabled={!ready || busy} onClick={() => check(false)}>
                  再试一个条件
                </button>
              )}
              <small>
                {session.save
                  ? event.status !== "correct"
                    ? "已加入实验复盘，建议现在对照再试。"
                    : event.verified
                      ? "7 天后再练。"
                      : event.controlled
                        ? "明天再换一个条件练习。"
                        : "明天可试迁移题。"
                  : "这次仅展示反馈，不保存。"}
              </small>
            </>
          ) : (
            q && (
              <>
                <strong>
                  {q.delayed ? "隔日迁移" : q.controlled ? "改变一个量" : q.index ? "换个条件" : "先预测"} ·{" "}
                  {q.prompt}
                </strong>
                <Choices ready={presented === session.requestId} label="预测" options={q.choices} selected={choice} choose={choose} />
                <Choices ready={presented === session.requestId} label="依据" options={q.reasons} selected={reason} choose={setReason} />
                {hinted && <p>{q.hint}</p>}
                <div className="lab-options">
                  <small>{session.save ? "提交才记入复盘，拖动不评分" : "本次不保存"}</small>
                  {!hinted && <button onClick={() => hint(true)}>给点提示</button>}
                  <button
                    className="lab-submit"
                    disabled={busy || choice === null || reason === null}
                    onClick={() => check(true)}
                  >
                    核对判断
                  </button>
                </div>
              </>
            )
          )}
        </div>
      )}
    </section>
  );
}

export function ExperimentHistory({ openFigure }) {
  const [items, update] = useState([]),
    [error, fail] = useState(""),
    [deleting, ask] = useState(null);
  useEffect(() => {
    let active = true;
    api("lab-history").then(
      (list) => {
        if (active) update(list);
      },
      (e) => {
        if (active) fail(e.message);
      },
    );
    return () => {
      active = false;
    };
  }, []);
  async function remove(id) {
    try {
      await api("lab-history/" + id, "DELETE");
      update((list) => list.filter((x) => x.artifact !== id));
      ask(null);
    } catch (e) {
      fail(e.message);
    }
  }
  if (!items.length && !error) return null;
  const groups = new Map();
  for (const item of items) {
    if (!groups.has(item.skill)) groups.set(item.skill, []);
    groups.get(item.skill).push(item);
  }
  return (
    <section className="lab-history" aria-label="实验复盘">
      <h3>实验复盘</h3>
      {error && <p role="alert">{error}</p>}
      {Array.from(groups, ([skill, list]) => (
        <details key={skill}>
          <summary>
            {skill}{" "}
            <small>
              {list.length} 次 · 最近一次{list[0].reason}
            </small>
          </summary>
          {list.map((e) => (
            <article key={e.id}>
              <small>
                {new Date(e.at).toLocaleString("zh-CN")} · {e.title}
              </small>
              <strong>{e.prompt}</strong>
              <p>
                你的判断　{e.choice} · {e.basis}
              </p>
              <Answer
                event={e}
                ready
                restore={(reading) =>
                  openFigure({ id: e.artifact, chat: e.chat, message: e.message, reading })
                }
              />
              {deleting === e.id ? (
                <div className="lab-options">
                  <small>清除此图的全部复盘，保留图解和对话。</small>
                  <button onClick={() => ask(null)}>
                    <X size={13} />
                    取消
                  </button>
                  <button onClick={() => remove(e.artifact)}>确认清除</button>
                </div>
              ) : (
                <button className="lab-clear" onClick={() => ask(e.id)}>
                  <Trash2 size={13} />
                  清除此图复盘
                </button>
              )}
            </article>
          ))}
        </details>
      ))}
    </section>
  );
}
