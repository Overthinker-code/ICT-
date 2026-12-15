import React, { useEffect, useRef, useState } from "react";
import {
  ArrowUpRight,
  BookOpen,
  ChartNoAxesColumn,
  ChevronDown,
  Clock3,
  FlaskConical,
  Pin,
  PinOff,
  RotateCcw,
  SlidersHorizontal,
} from "lucide-react";
import { api } from "./api.js";
import Answer from "./AnswerView.jsx";
import { StudyPlan } from "./StudyPlan.jsx";
import "./learning-path.css";

function ScheduleForm({ plan, goal, busy, save, close }) {
  const [minutes, setMinutes] = useState(String(plan.minutes));
  const [focus, setFocus] = useState(plan.goal);
  const [date, setDate] = useState(plan.targetDate);
  const locked = plan.items.reduce((total, t) => total + (t.locked ? t.minutes : 0), 0);
  const exceeds = locked > Number(minutes);
  return (
    <form
      className="path-form"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!exceeds && (await save({ minutes: Number(minutes), goal: focus, targetDate: date }))) close();
      }}
    >
      <label>
        每天可用时间（分钟）
        <input
          required
          type="number"
          min={1}
          max={180}
          step={1}
          value={minutes}
          onChange={(e) => setMinutes(e.target.value)}
        />
      </label>
      <label>
        目标日期（选填）
        <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
      </label>
      <label className="path-focus">
        优先复习（选填）
        <input
          placeholder="例如，双缝干涉"
          maxLength={80}
          value={focus}
          onChange={(e) => setFocus(e.target.value)}
        />
      </label>
      {goal?.value && goal.value.length <= 80 && goal.value !== focus && (
        <button type="button" className="path-focus" onClick={() => setFocus(goal.value)}>
          使用当前目标 · {goal.value}
        </button>
      )}
      <p className="path-focus" role={exceeds ? "alert" : undefined}>
        {exceeds
          ? "固定任务共需 " + locked + " 分钟，请增加时间或先取消固定。"
          : "固定任务优先保留。目标日期临近时，相关练习和到期验证会提前安排。"}
      </p>
      <div className="path-buttons path-focus">
        <button type="button" disabled={busy} onClick={close}>
          取消
        </button>
        <button className="primary" disabled={busy || exceeds}>
          保存并重排
        </button>
      </div>
    </form>
  );
}

function SkillNotes({ skills }) {
  const [limit, setLimit] = useState(5);
  if (!skills.length) return null;
  return (
    <details className="path-fold">
      <summary>
        <ChartNoAxesColumn size={16} />
        技能诊断 · {skills.length} 项<ChevronDown size={15} />
      </summary>
      <p>
        按最近一次记录排序。待确认的预测不计对错，独立完成要求未用提示且未返工。延迟迁移还需间隔一段时间后，在新情境下独立答对。
      </p>
      {skills.slice(0, limit).map((skill) => (
        <details key={skill.id} className="path-skill">
          <summary>
            <strong>{skill.name}</strong>
            <span data-state={skill.status}>{skill.status}</span>
            <ChevronDown size={14} />
          </summary>
          <p>{skill.reason}</p>
          <p>
            已核对 {skill.tried} 次 · 答错 {skill.wrong} 次 · 独立答对 {skill.independent} 次 · 延迟迁移通过{" "}
            {skill.verified} 次
          </p>
          {skill.prerequisites.length > 0 && <p>相关基础 · {skill.prerequisites.join("、")}</p>}
          {skill.at > 0 && (
            <small>
              最近记录 ·{" "}
              {new Date(skill.at).toLocaleString("zh-CN", { dateStyle: "medium", timeStyle: "short" })}
            </small>
          )}
        </details>
      ))}
      {skills.length > limit && <button onClick={() => setLimit(limit + 10)}>更多技能</button>}
    </details>
  );
}

function ExerciseDetails({ item, source }) {
  const [open, setOpen] = useState(false);
  return (
    <details onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>查看原题与错因</summary>
      {open && <Answer text={item.evidence} />}
      {item.note && <p>错因笔记 · {item.note}</p>}
      <button onClick={() => source(item)}>
        回到原题 <ArrowUpRight size={13} />
      </button>
    </details>
  );
}

function TaskList({ items, actions, save, busy, openFigure, postpone, initial = 2 }) {
  const [limit, setLimit] = useState(initial);
  return (
    <>
      {items.slice(0, limit).map((item) => {
        const experiment = item.source === "experiment";
        const pinLabel = item.locked ? "取消固定" : "固定到今天";
        const title = experiment
          ? "回到实验"
          : item.unfinished
            ? "继续作答"
            : item.action === "transfer"
              ? "换情境验证"
              : "练一道变式";
        const begin = experiment
          ? () => openFigure({ id: item.artifact, chat: item.chat, reading: item.reading })
          : () => actions.begin(item);
        return (
          <article key={item.id} className="path-task">
            <div>
              <small>
                {experiment ? <FlaskConical size={14} /> : <BookOpen size={14} />}
                {item.title} · 约 {item.minutes} 分钟
              </small>
              <h3>{item.topic}</h3>
              <p>{item.reason}</p>
              {!experiment && <ExerciseDetails item={item} source={actions.source} />}
            </div>
            <div className="path-actions">
              <button className="primary" disabled={busy} onClick={begin}>
                {title}
                <ArrowUpRight size={14} />
              </button>
              <button
                disabled={busy}
                aria-pressed={item.locked}
                aria-label={pinLabel + " · " + item.topic}
                onClick={() => save({ lock: { id: item.id, locked: !item.locked } })}
              >
                {item.locked ? <PinOff size={13} /> : <Pin size={13} />}
                {pinLabel}
              </button>
              {!experiment && !item.locked && (
                <button disabled={busy} onClick={() => postpone(item)}>
                  明天再提醒
                </button>
              )}
            </div>
          </article>
        );
      })}
      {items.length > initial && (
        <button className="path-more" onClick={() => setLimit(limit >= items.length ? initial : limit + 5)}>
          {limit >= items.length ? "收起任务" : "还有 " + (items.length - limit) + " 项 · 展开更多"}
        </button>
      )}
    </>
  );
}

export function Schedule({ plan, goal, actions, save, busy, openFigure, postpone }) {
  const [editing, setEditing] = useState(false);
  const { items, backlog, skills, minutes, used, daysLeft } = plan;
  const taskActions = { actions, save, busy, openFigure, postpone };
  return (
    <section className="learning-path" aria-label="今日学习安排" aria-busy={busy}>
      <header>
        <h2>今日学习安排</h2>
        <button disabled={busy} aria-expanded={editing} onClick={() => setEditing(!editing)}>
          <SlidersHorizontal size={15} />
          调整计划
        </button>
      </header>
      {editing && (
        <ScheduleForm key={plan.revision} {...{ plan, goal, busy, save }} close={() => setEditing(false)} />
      )}
      {(plan.goal || plan.targetDate) && (
        <div className="path-meta">
          {plan.goal && <strong>优先复习 · {plan.goal}</strong>}
          {plan.targetDate && (
            <span>
              {plan.targetDate} ·{" "}
              {daysLeft < 0 ? "目标日期已过" : daysLeft ? "还剩 " + daysLeft + " 天" : "今天到期"}
            </span>
          )}
        </div>
      )}
      <div className="path-meta">
        <span>
          <Clock3 size={15} />
          已安排 {used} / {minutes} 分钟
        </span>
        <span>
          {items.length} 项任务{plan.remaining > 0 && " · 余 " + plan.remaining + " 分钟"}
        </span>
      </div>
      <div className="path-time" aria-hidden="true">
        {items.map((t) => (
          <i
            key={t.id}
            style={{ width: (t.minutes / minutes) * 100 + "%" }}
            title={t.topic + " · " + t.minutes + " 分钟"}
          />
        ))}
      </div>
      {(plan.changes.length > 0 || plan.canUndo) && (
        <div className="path-changes">
          {plan.changes.length > 0 && (
            <details>
              <summary>本次调整 · {plan.changes.length} 处</summary>
              {plan.changes.map((text, i) => (
                <p key={i}>{text}</p>
              ))}
            </details>
          )}
          {plan.canUndo && (
            <button disabled={busy} onClick={() => save({ undo: true })}>
              <RotateCcw size={13} />
              撤销调整
            </button>
          )}
        </div>
      )}
      <TaskList items={items} {...taskActions} />
      {!items.length && (
        <p className="path-empty">
          {backlog.length
            ? "今天的时间不足以安排一项练习。可以增加时间，或直接从备选任务开始。"
            : "暂时没有到期任务。完成练习或提交实验预测后，可在这里查看诊断和复习建议。"}
        </p>
      )}
      {backlog.length > 0 && (
        <details className="path-fold">
          <summary>
            <Clock3 size={15} />
            备选任务 · {backlog.length} 项<ChevronDown size={15} />
          </summary>
          <p>同类任务优先安排一项，时间不足的练习也会留在这里。可直接练习，或固定到今天。</p>
          <TaskList items={backlog} {...taskActions} initial={3} />
        </details>
      )}
      <SkillNotes skills={skills} />
    </section>
  );
}

export default function LearningPath({ state, goal, actions, openFigure, notify }) {
  const [plan, setPlan] = useState(null);
  const [error, setError] = useState("");
  const [refresh, setRefresh] = useState(0);
  const [busy, setBusy] = useState(false);
  const sequence = useRef(0);
  const enabled = !!state.user.auto;
  const reload = () => setRefresh((v) => v + 1);
  useEffect(() => {
    const token = ++sequence.current;
    if (!enabled) {
      setPlan(null);
      return;
    }
    api("adaptive")
      .then((result) => {
        if (sequence.current === token) {
          setPlan(result);
          setError("");
        }
      })
      .catch((err) => {
        if (sequence.current === token) {
          setPlan(null);
          setError(err.message);
        }
      });
    return () => {
      sequence.current++;
    };
  }, [enabled, refresh, state.today]);

  async function save(update) {
    if (busy) return false;
    setBusy(true);
    const token = ++sequence.current;
    try {
      const result = await api("adaptive", "PUT", {
        ...update,
        revision: plan.revision,
        requestId: crypto.randomUUID(),
      });
      if (sequence.current !== token) {
        reload();
        return false;
      }
      setPlan(result);
      const message =
        result.revision === plan.revision
          ? "计划没有变化"
          : update.undo
            ? "已撤销上次调整"
            : result.changes[0] || "已重新安排学习计划";
      notify?.(message);
      return true;
    } catch (err) {
      notify?.(err.message);
      reload();
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function postpone(item) {
    setBusy(true);
    try {
      if (await actions.later(item)) {
        notify?.("「" + item.topic + "」已移到明天提醒");
        reload();
      }
    } catch (err) {
      notify?.(err.message);
    } finally {
      setBusy(false);
    }
  }

  if (!enabled || plan?.enabled === false) return null;
  if (!plan)
    return (
      <>
        {error ? (
          <p className="path-error" role="alert">
            学习安排暂时不可用 · {error}
            <button onClick={reload}>重试</button>
          </p>
        ) : (
          <small role="status">正在整理学习安排…</small>
        )}
        {error && <StudyPlan items={state.today} notify={notify} {...actions} />}
      </>
    );
  return <Schedule {...{ plan, goal, actions, save, busy, openFigure, postpone }} />;
}
