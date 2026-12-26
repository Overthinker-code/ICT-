import React, { useState, useEffect, useRef } from "react";
import { ScanLine, RotateCcw, ChevronDown, Trash2, X, FlaskConical } from "lucide-react";
import { api } from "./api.js";
import { readingText } from "../labs/reading-text.mjs";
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
            {Number.isFinite(c.measurements?.intensity) && " · " + readingText(c.measurements.intensity)}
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

// The book owns the load so it can distinguish an empty practice list from
// a genuinely empty book. AccountMistakes remounts at an account boundary.
export function useExperimentHistory(enabled) {
  const [batch, setBatch] = useState(null);
  const [version, setVersion] = useState(0);
  const [selection, select] = useState(null);
  useEffect(() => {
    if (!enabled) {
      setBatch(null);
      select(null);
      return;
    }
    let active = true;
    api("lab-history").then(
      (items) => { if (active) setBatch({ items }); },
      (e) => { if (active) setBatch({ error: e.message }); },
    );
    return () => { active = false; };
  }, [enabled, version]);
  return {
    loading: enabled && !batch,
    error: enabled && batch?.error,
    items: enabled ? batch?.items ?? [] : [],
    selection,
    select,
    retry() {
      setBatch(null);
      setVersion((n) => n + 1);
    },
    cleared(artifact) {
      setBatch((old) => old?.items
        ? { items: old.items.filter((event) => event.artifact !== artifact) }
        : old);
    },
  };
}

function LabTime({ at }) {
  const date = new Date(at);
  if (at == null || !Number.isFinite(date.valueOf())) return null;
  return (
    <time dateTime={date.toISOString()}>
      {date.toLocaleString("zh-CN", {
        ...(date.getFullYear() !== new Date().getFullYear() && { year: "numeric" }),
        month: "short", day: "numeric", hour: "2-digit", minute: "2-digit",
      })}
    </time>
  );
}

function ExperimentReview({ event, openFigure }) {
  const restore = (reading) =>
    openFigure({ id: event.artifact, chat: event.chat, message: event.message, reading });
  return (
    <article className="book-lab-review" aria-label={event.skill + " · 实验判断"}>
      <header>
        <h3 title={event.title}><FlaskConical size={17} aria-hidden="true" />{event.skill}</h3>
        <LabTime at={event.at} />
        <span className="book-lab-result" data-status={event.status}>{event.reason}</span>
      </header>
      <p className="book-lab-question">{event.prompt}</p>
      <div className="book-lab-reasoning">
        <div>
          <small>你的判断</small>
          <strong>{event.choice}</strong>
          <p>{event.basis}</p>
        </div>
        <div>
          <small>参考判断</small>
          <strong>{event.answer}</strong>
          <p>{event.explanation}</p>
        </div>
      </div>
      <div className="lab-options book-lab-actions" role="group" aria-label="回放对照">
        <span>回放对照</span>
        <button className="book-lab-restore" title="回到作答时的画面" onClick={() => restore(event.reading)}>
          <RotateCcw size={14} aria-hidden="true" />作答时
        </button>
        {event.comparisons?.map((c, i) => (
          <button key={i} onClick={() => restore(c)}>
            {c.label}
            {Number.isFinite(c.measurements?.intensity) && " · " + readingText(c.measurements.intensity)}
          </button>
        ))}
      </div>
      {event.kind === "double_slit" && (
        <p className="book-lab-caption">
          对照时固定中央探针和入射条件。数值为理论相对光强，光点为抽样结果。
        </p>
      )}
    </article>
  );
}

export function ExperimentHistory({ history, openFigure, notify }) {
  const [deleting, ask] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, fail] = useState("");
  const panel = useRef(null);
  const { items, selection, select } = history;
  const current = items.find((event) => event.id === selection) ?? items[0];
  const groups = new Map();
  for (const item of items) {
    if (!groups.has(item.skill)) groups.set(item.skill, []);
    groups.get(item.skill).push(item);
  }
  function show(id) {
    select(id);
    ask(null);
    fail("");
    requestAnimationFrame(() => {
      panel.current?.focus({ preventScroll: true });
      panel.current?.scrollIntoView({ block: "nearest" });
    });
  }
  async function remove(id) {
    if (busy) return;
    setBusy(true);
    fail("");
    try {
      await api("lab-history/" + id, "DELETE");
      history.cleared(id);
      ask(null);
      if (panel.current) notify?.("已清除此图的复盘，图解和对话仍保留。");
    } catch (e) {
      fail(e.message);
    } finally {
      setBusy(false);
    }
  }
  if (!current) return null;
  return (
    <section className="lab-history" aria-label="实验复盘">
      <div ref={panel} tabIndex={-1} className="book-lab-selected">
        <ExperimentReview event={current} openFigure={openFigure} />
      </div>
      {Array.from(groups, ([skill, list]) => (
        <details key={skill} className="book-lab-group">
          <summary>
            <span>{skill}</span>{" "}
            <small>{list.length} 次 · 最近一次{list[0].reason}</small>
            <span className="book-lab-more">
              <span>查看记录</span><span>收起记录</span><ChevronDown size={14} aria-hidden="true" />
            </span>
          </summary>
          {list.map((event) => (
            <div className="book-lab-entry" key={event.id}>
              <button className="book-lab-pick" aria-pressed={event.id === current.id}
                onClick={() => show(event.id)}>
                <LabTime at={event.at} />
                <span>{event.title}</span>
                <small>{event.reason}</small>
                <b>{event.id === current.id ? "正在查看" : "查看这次"}</b>
              </button>
              {deleting === event.id ? (
                <div className="lab-options">
                  <small>清除此图的全部复盘，保留图解和对话。</small>
                  {error && <span role="alert">{error}</span>}
                  <button disabled={busy} onClick={() => { ask(null); fail(""); }}>
                    <X size={13} />取消
                  </button>
                  <button disabled={busy} onClick={() => remove(event.artifact)}>确认清除</button>
                </div>
              ) : (
                <button disabled={busy} className="lab-clear" onClick={() => { ask(event.id); fail(""); }}>
                  <Trash2 size={13} />清除此图复盘
                </button>
              )}
            </div>
          ))}
        </details>
      ))}
    </section>
  );
}
