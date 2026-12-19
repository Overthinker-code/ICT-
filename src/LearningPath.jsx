import React, { useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  ChartNoAxesColumn,
  ChevronDown,
  Clock3,
  FlaskConical,
  History,
  ListChecks,
  Pin,
  PinOff,
  RotateCcw,
  SlidersHorizontal,
  Target,
} from "lucide-react";
import { api } from "./api.js";
import Answer from "./AnswerView.jsx";
import { StudyPlan } from "./StudyPlan.jsx";
import "./learning-path.css";
import { Growth, Outlook, Weekdays, week } from "./StudyOutlook.jsx";

function ScheduleForm({ plan, goal, busy, save, close }) {
  const [base, setBase] = useState(plan.revision);
  const changed = base !== plan.revision;
  const [minutes, setMinutes] = useState(String(plan.minutes));
  const [focus, setFocus] = useState(plan.goal);
  const [weekdays, setWeekdays] = useState(plan.weekdays ?? week);
  const [date, setDate] = useState(plan.targetDate);
  const locked = plan.items.reduce((total, t) => total + (t.locked ? t.minutes : 0), 0);
  const exceeds = locked > Number(minutes);
  return (
    <form
      className="path-form"
      onSubmit={async (e) => {
        e.preventDefault();
        if (
          !changed &&
          !exceeds &&
          (await save({ minutes: Number(minutes), goal: focus, targetDate: date, weekdays }))
        )
          close();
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
      <Weekdays selected={weekdays} change={setWeekdays} />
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
      {changed && (
        <div className="path-focus path-draft" role="alert">
          <p>计划已在另一处更新。上方保留了你的草稿。</p>
          <p>
            最新计划 · 每日 {plan.minutes} 分钟 · 每周 {plan.weekdays.length} 天
            {plan.goal && " · " + plan.goal}
            {plan.targetDate && " · " + plan.targetDate}
          </p>
          <button type="button" onClick={() => setBase(plan.revision)}>
            继续编辑草稿
          </button>
          <button
            type="button"
            onClick={() => {
              setMinutes(String(plan.minutes));
              setFocus(plan.goal);
              setWeekdays(plan.weekdays);
              setDate(plan.targetDate);
              setBase(plan.revision);
            }}
          >
            采用最新计划
          </button>
        </div>
      )}
      <div className="path-buttons path-focus">
        <button type="button" disabled={busy} onClick={close}>
          取消
        </button>
        <button className="primary" disabled={busy || exceeds || changed}>
          保存并重排
        </button>
      </div>
    </form>
  );
}

function SkillNotes({ skills, actions, openFigure, available }) {
  const [focus, setFocus] = useState("");
  const active = new Set(skills.map((s) => s.name));
  const ordered = [...skills].sort((a, b) => (b.open || 0) - (a.open || 0));
  const selected = active.has(focus) ? skills.filter((s) => s.name === focus) : ordered;
  const [limit, setLimit] = useState(5);
  if (!skills.length) return null;
  return (
    <details className="path-fold path-skills" open>
      <summary>
        <ChartNoAxesColumn size={16} />
        技能诊断 · {skills.length} 项<ChevronDown size={15} />
      </summary>
      <p>优先显示仍有错题的知识点。展开可查看最近三次记录和练习建议。</p>
      {active.has(focus) && <button onClick={() => setFocus("")}>返回全部技能</button>}
      {selected.slice(0, limit).map((skill) => (
        <details key={skill.id} className="path-skill" open={focus === skill.name || undefined}>
          <summary>
            <strong>{skill.name}</strong>
            <span data-state={skill.open ? "需要订正" : skill.status}>
              {skill.open ? skill.open + " 项待订正" : skill.status}
            </span>
            <ChevronDown size={14} />
          </summary>
          <p>
            {skill.reason} {skill.next}
          </p>
          <p>
            已核对 {skill.tried} 次 · 答错 {skill.wrong} 次 · 独立答对 {skill.independent} 次 · 延迟迁移通过{" "}
            {skill.verified} 次
          </p>
          {available?.has(skill.name) && (
            <button
              className="path-practice"
              onClick={() => beginTask(available.get(skill.name), actions, openFigure)}
            >
              {taskLabel(available.get(skill.name))} <ArrowUpRight size={14} />
            </button>
          )}
          {skill.prerequisites.length > 0 && <p>相关基础 · {skill.prerequisites.join("、")}</p>}
          <div className="path-relations">
            {skills
              .filter((s) => skill.prerequisites.includes(s.name) || s.prerequisites.includes(skill.name))
              .map((s) => (
                <button key={s.id} onClick={() => setFocus(s.name)}>
                  {skill.prerequisites.includes(s.name) ? "回看基础" : "继续探索"} · {s.name}
                </button>
              ))}
          </div>
          {skill.history?.map((h, i) => (
            <div className="path-trace" key={i}>
              <button
                onClick={() =>
                  h.artifact
                    ? openFigure({ id: h.artifact, chat: h.chat, reading: h.reading })
                    : actions.source({ id: h.exercise, chat: h.chat })
                }
              >
                {new Date(h.at).toLocaleDateString("zh-CN")} · {h.status} ·{" "}
                {h.artifact ? "回到实验" : "查看作答"} <ArrowUpRight size={12} />
              </button>
              {h.reason && h.reason !== h.status && <p>{h.reason}</p>}
            </div>
          ))}
          {!skill.history?.length && skill.at > 0 && (
            <small>
              最近记录 ·{" "}
              {new Date(skill.at).toLocaleString("zh-CN", { dateStyle: "medium", timeStyle: "short" })}
            </small>
          )}
        </details>
      ))}
      {selected.length > limit && <button onClick={() => setLimit(limit + 10)}>更多技能</button>}
    </details>
  );
}

function ExerciseDetails({ item, source }) {
  const [open, setOpen] = useState(false);
  return (
    <details onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>查看原题与错因</summary>
      {open && (
        <div className="path-source">
          <Answer text={item.evidence} />
          {item.note && <p>错因笔记 · {item.note}</p>}
          {!!item.trace?.length && (
            <div className="path-attempts">
              {item.trace.map((event) => (
                <button key={event.id} onClick={() => source(event)} title={event.reason}>
                  <time dateTime={new Date(event.at).toISOString()}>
                    {new Date(event.at).toLocaleDateString("zh-CN", { month: "numeric", day: "numeric" })}
                  </time>
                  <span>
                    {{ variant: "同类变式", transfer: "迁移练习", original: "首次作答" }[event.kind] ||
                      "作答"}
                    {" · "}
                    {event.status}
                  </span>
                  <ArrowUpRight size={13} />
                </button>
              ))}
            </div>
          )}
          {item.nextInterval && (
            <p>
              复习到期后，在新情境下独立答对且未使用提示或修改步骤，下次间隔可延长至 {item.nextInterval} 天。
            </p>
          )}
          <button onClick={() => source(item)}>
            回到原题 <ArrowUpRight size={13} />
          </button>
        </div>
      )}
    </details>
  );
}

function taskLabel(item) {
  if (item.source === "experiment") return "回到实验";
  if (item.action === "confirm") return "核对作答";
  if (item.unfinished) return "继续作答";
  return item.action === "transfer" ? "换情境验证" : "练一道变式";
}

function beginTask(item, actions, openFigure) {
  if (item.source === "experiment")
    return openFigure({ id: item.artifact, chat: item.chat, reading: item.reading });
  return actions.begin(item);
}

function TaskList({ items, actions, save, busy, openFigure, postpone, initial = 4, preview = false }) {
  const [limit, setLimit] = useState(initial);
  return (
    <>
      {items.slice(0, limit).map((item) => {
        const experiment = item.source === "experiment";
        const pinLabel = item.locked ? "取消固定" : "固定到今天";
        const title = taskLabel(item);
        return (
          <article key={item.id} className="path-task" data-action={item.action}>
            <div>
              <small>
                {experiment ? (
                  <FlaskConical size={14} />
                ) : item.due ? (
                  <History size={14} />
                ) : (
                  <BookOpen size={14} />
                )}
                {item.repeated > 1 ? "分步巩固" : item.due && !item.unfinished ? "间隔复习" : item.title} · 约{" "}
                {item.minutes} 分钟
              </small>
              <h3>
                {item.topic}
                {item.focus && item.focus !== item.topic && <span> · {item.focus}</span>}
              </h3>
              <p>{item.reason}</p>
              {item.suggestion && <p className="path-suggestion">{item.suggestion}</p>}
              {!preview && !experiment && item.action !== "confirm" && (
                <ExerciseDetails item={item} source={actions.source} />
              )}
            </div>
            <div className="path-actions">
              <button
                className="primary"
                disabled={busy}
                onClick={() => beginTask(item, actions, openFigure)}
              >
                {title}
                <ArrowUpRight size={14} />
              </button>
              {!preview && (
                <button
                  disabled={busy}
                  aria-pressed={item.locked}
                  aria-label={pinLabel + " · " + item.topic}
                  onClick={() => save({ lock: { id: item.id, locked: !item.locked } })}
                >
                  {item.locked ? <PinOff size={13} /> : <Pin size={13} />}
                  {pinLabel}
                </button>
              )}
              {!preview && !experiment && !item.locked && item.action !== "confirm" && (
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

function NextReview({ next }) {
  if (!next?.length) return null;
  return (
    <section className="path-upcoming" aria-label="即将复习">
      <header>
        <History size={16} />
        <h3>接下来</h3>
      </header>
      {next.map((item) => (
        <div key={item.id}>
          <span>{item.topic}</span>
          <time dateTime={new Date(item.at).toISOString()}>
            {new Date(item.at).toLocaleString("zh-CN", {
              month: "numeric",
              day: "numeric",
              hour: "2-digit",
              minute: "2-digit",
            })}{" "}
            {item.deferred ? "提醒" : "到期"}
          </time>
        </div>
      ))}
    </section>
  );
}

function PlanPreview({ plan, openPlan, actions, openFigure }) {
  const first = plan.items[0];
  const daily = plan.report?.today;
  return (
    <section className="learning-path path-preview" aria-label="今日学习建议">
      <header>
        <h2>
          <ListChecks size={18} />
          今日学习安排
        </h2>
        <button onClick={openPlan}>
          查看计划 <ArrowRight size={15} />
        </button>
      </header>
      {first ? (
        <TaskList items={[first]} {...{ actions, openFigure }} preview />
      ) : (
        <p>
          {plan.rest
            ? "今天是休息日。"
            : plan.backlog.length
              ? "今天的时间不足以安排练习，调整计划或直接练一道备选题。"
              : plan.next?.length
                ? "现在没有到期任务。下次到期时，复习任务会自动出现。"
                : "暂时没有到期任务。完成一次自测后，可在计划里查看复习建议。"}
        </p>
      )}
      {!first && <NextReview next={plan.next?.slice(0, 1)} />}
      {(first || daily?.checked > 0) && (
        <footer>
          {first && (
            <span>
              已安排 {plan.items.length} 项 · 约 {plan.used} 分钟
            </span>
          )}
          {!!daily?.checked && (
            <span>
              今日核对 {daily.checked} 次 · 独立答对 {daily.independent} 次
            </span>
          )}
        </footer>
      )}
    </section>
  );
}

export function Schedule({ plan, goal, actions, save, busy, openFigure, postpone, scopePicker, openBook }) {
  const [editing, setEditing] = useState(false);
  const { items, backlog, skills, minutes, used, daysLeft } = plan;
  const taskActions = { actions, save, busy, openFigure, postpone };
  const header = useRef(null);
  const available = new Map();
  for (const item of [...items, ...backlog]) {
    const previous = available.get(item.skill);
    if (!previous || (previous.action === "transfer" && item.action === "variant"))
      available.set(item.skill, item);
  }
  const latest = plan.report?.current;
  function adjust() {
    setEditing(true);
    header.current?.scrollIntoView({ block: "nearest" });
  }
  return (
    <section className="learning-path path-full" aria-label="今日学习安排" aria-busy={busy}>
      <header ref={header}>
        <h2>今日学习安排</h2>
        <div>
          {scopePicker}
          <button
            className="path-adjust"
            disabled={busy}
            aria-expanded={editing}
            onClick={() => setEditing(!editing)}
          >
            <SlidersHorizontal size={15} />
            调整计划
          </button>
        </div>
      </header>
      {editing && <ScheduleForm {...{ plan, goal, busy, save }} close={() => setEditing(false)} />}
      <div className="path-columns">
        <div className="path-main">
          {(plan.goal || plan.targetDate) && (
            <div className="path-meta path-goal">
              {plan.goal && (
                <strong>
                  <Target size={16} />
                  优先复习 · {plan.goal}
                </strong>
              )}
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
            <div className="path-empty">
              <ListChecks size={26} strokeWidth={1.6} />
              <h3>
                {plan.rest ? "今天是休息日" : backlog.length ? "可以先选一道备选题" : "暂时没有到期任务"}
              </h3>
              <p>
                {plan.rest
                  ? backlog.length
                    ? "有空也可以从备选任务中选一项练习。"
                    : "可以在两周安排中查看接下来的学习日。"
                  : backlog.length
                    ? "今天的时间不足以安排一项练习。可以增加时间，或直接从备选任务开始。"
                    : plan.next?.length
                      ? "下次到期时，复习任务会自动出现。"
                      : "先做一道自测，或回到实验提交预测。绘语会根据实际作答安排练习。"}
              </p>
              {actions.startPractice && !backlog.length && (
                <div>
                  <button className="primary" onClick={actions.startPractice}>
                    选择自测主题 <ArrowUpRight size={14} />
                  </button>
                  {openBook && <button onClick={openBook}>打开错题本</button>}
                </div>
              )}
            </div>
          )}
          {backlog.length > 0 && (
            <details className="path-fold" open={!items.length || undefined}>
              <summary>
                <Clock3 size={15} />
                备选任务 · {backlog.length} 项<ChevronDown size={15} />
              </summary>
              <p>同类任务优先安排一项，时间不足的练习也会留在这里。可直接练习，或固定到今天。</p>
              <TaskList items={backlog} {...taskActions} initial={3} />
            </details>
          )}
          <NextReview next={plan.next} />
          <Outlook plan={plan} adjust={adjust} />
        </div>
        <aside className="path-insights" aria-label="学习进展">
          <Growth report={plan.report} />
          {!latest?.checked && !latest?.pending && !plan.report?.previous.checked && !skills.length && (
            <section className="path-evidence-intro">
              <h3>学习进展</h3>
              <ol>
                <li>
                  <b>提交作答</b>核对练习或实验判断，查看需要订正的步骤。
                </li>
                <li>
                  <b>用变式检验</b>换一组条件，尝试独立解题。
                </li>
                <li>
                  <b>间隔复习</b>变式答对后，隔天再换情境验证。独立通过后延长间隔。
                </li>
              </ol>
            </section>
          )}
          <SkillNotes {...{ skills, actions, openFigure, available }} />
        </aside>
      </div>
    </section>
  );
}

export default function LearningPath(props) {
  const [scope, setScope] = useState("");
  const projects = props.state.projects?.filter((p) => !p.deleted && !p.archived) ?? [];
  const project = projects.some((p) => p.id === scope) ? scope : "";
  if (!props.state.user.auto) {
    if (!props.openMemory) return null;
    return (
      <section className="learning-path path-paused" aria-label="暂停学习计划">
        <ListChecks size={26} strokeWidth={1.6} />
        <h2>学习计划已暂停</h2>
        <p>自动学习记忆已关闭，现有记录会保留。你仍可以自行练习和查看错题。</p>
        <div>
          <button className="primary" onClick={props.openMemory}>
            管理学习记忆
          </button>
          <button onClick={props.openBook}>打开错题本</button>
        </div>
      </section>
    );
  }
  const picker = !!projects.length && (
    <label className="path-scope">
      <select aria-label="计划与诊断范围" value={project} onChange={(e) => setScope(e.target.value)}>
        <option value="">全部学习记录</option>
        {projects.map((p) => (
          <option key={p.id} value={p.id}>
            {p.name}
          </option>
        ))}
      </select>
    </label>
  );
  return (
    <ScopedPlan
      {...props}
      goal={!project || !props.goal?.project || project === props.goal.project ? props.goal : null}
      key={project}
      project={project}
      scopePicker={picker}
    />
  );
}

function ScopedPlan({ state, project, goal, actions, openFigure, notify, scopePicker, openPlan, openBook }) {
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const query = new URLSearchParams();
  if (project) query.set("project", project);
  if (zone) query.set("tz", zone);
  const endpoint = "adaptive" + (query.size ? "?" + query : "");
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
    api(endpoint)
      .then((result) => {
        if (sequence.current === token) {
          if (result.accountKey !== state.accountKey) throw Error("账号已经切换，请重新打开学习计划。");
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
  }, [enabled, refresh, state.today, state.accountKey, endpoint]);

  useEffect(() => {
    if (!plan || busy) return;
    // A study session can stay open past midnight or the next due time.
    const next = Math.min(plan.tomorrow ?? Infinity, plan.next?.[0]?.at ?? Infinity);
    if (!Number.isFinite(next)) return;
    const timer = setTimeout(reload, Math.max(1000, next - Date.now() + 250));
    return () => clearTimeout(timer);
  }, [plan, busy]);

  async function save(update) {
    if (busy || !plan) return false;
    setBusy(true);
    const token = ++sequence.current;
    try {
      const result = await api(endpoint, "PUT", {
        ...update,
        revision: plan.revision,
        accountKey: state.accountKey,
        requestId: crypto.randomUUID(),
      });
      if (result.accountKey !== state.accountKey) throw Error("账号已经切换，请重新打开学习计划。");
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
      notify?.(err.message.includes("计划已在其他页面更新") ? "正在同步另一处的计划调整" : err.message);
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

  if (!enabled) return null;
  if (plan?.enabled === false)
    return (
      <p className="path-error" role="status">
        学习计划已暂停。重新启用学习记忆后，可刷新此页。<button onClick={reload}>刷新</button>
      </p>
    );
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
        {error && !error.includes("账号已经切换") && (
          <>
            {scopePicker}
            <StudyPlan
              items={state.today.filter((t) => !project || t.project === project)}
              notify={notify}
              {...actions}
            />
          </>
        )}
      </>
    );
  return openPlan ? (
    <PlanPreview {...{ plan, openPlan, actions, openFigure }} />
  ) : (
    <Schedule {...{ plan, goal, actions, save, busy, openFigure, postpone, scopePicker, openBook }} />
  );
}
