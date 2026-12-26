import React, { useEffect, useState } from "react";
import {
  ArrowUpRight,
  Brain,
  Check,
  ChevronRight,
  CircleDot,
  Clock3,
  MoveHorizontal,
  NotebookPen,
  RotateCcw,
  SlidersHorizontal,
  Target,
} from "lucide-react";
import FigureShelf from "./FigureShelf.jsx";
import { EvidenceList } from "./StudyPlan.jsx";
import LearningPath from "./LearningPath.jsx";
import { api } from "./api.js";
import { readingText as format } from "../labs/reading-text.mjs";

// Every dimension in the experiment and the outgoing question uses the
// same parameter. Dragging P changes only the inspection point.
function QuickLab({ open }) {
  const [physics, setPhysics] = useState(false);
  const [angle, setAngle] = useState(35),
    [radius, setRadius] = useState(5);
  const [position, setPosition] = useState(-Math.PI / 2);
  const rad = (angle * Math.PI) / 180,
    range = 40 * Math.sin(2 * rad),
    peak = 20 * Math.sin(rad) ** 2;
  const distance = Math.sqrt(radius * radius - 9);
  const next = () =>
    physics
      ? open(
          "flight-" + angle,
          "斜抛一个小球，初速 20 m/s，仰角 " +
            angle +
            "°，落点与抛出点等高，忽略空气阻力，g 取 10。画轨迹，标出最高点和落点。",
        )
      : open(
          "focus-" + radius,
          "已知椭圆 x²/" + radius ** 2 + "+y²/9=1，画出焦点，拖动椭圆上的 P 验证到两焦点的距离之和。",
        );
  const x = 26 + range * 7.8,
    y = 175 - peak * 7.8,
    mid = (26 + x) / 2;
  const px = 19 * radius * Math.cos(position),
    py = 57 * Math.sin(position);
  const labelX = px + (px < 0 ? -13 : 13),
    labelY = py + (py > 0 ? 14 : -7);
  const focus = 19 * distance,
    first = Math.hypot(px + focus, py) / 19;
  const arrowX = 26 + 63 * Math.cos(rad),
    arrowY = 175 - 63 * Math.sin(rad);
  function move(e) {
    const svg = e.currentTarget,
      transform = svg.getScreenCTM();
    if (!transform) return;
    const p = svg.createSVGPoint();
    p.x = e.clientX;
    p.y = e.clientY;
    const local = p.matrixTransform(transform.inverse());
    if (physics) {
      const a = (Math.atan2(175 - local.y, local.x - 26) * 180) / Math.PI;
      if (a >= 0) setAngle(Math.min(75, Math.max(15, Math.round(a))));
    } else setPosition(Math.atan2((local.y - 97) / 57, (local.x - 182) / (19 * radius)));
  }
  const adjust = (step) =>
    physics
      ? setAngle((a) => Math.max(15, Math.min(75, a + step)))
      : setPosition((p) => p + (step * Math.PI) / 24);
  return (
    <section className="starter-plot practice-preview" aria-label="实验预览">
      <div className="starter-topic">
        <div className="starter-switch" role="group" aria-label="预览学科">
          {["数学", "物理"].map((s, i) => (
            <button key={s} aria-pressed={physics === !!i} onClick={() => setPhysics(!!i)}>
              {s}
            </button>
          ))}
        </div>
        <h2>{physics ? "怎样让球飞得更远？" : "两段距离的和会变吗？"}</h2>
        <p>
          {physics
            ? "初速固定为 20 m/s。拖动箭头改变仰角，比较射程和最高点。"
            : "拖动 P，观察它到两个焦点的距离。再拉长长半轴，看看距离之和怎样变。"}
        </p>
        <button className="primary" onClick={next}>
          带入对话 <ArrowUpRight size={16} />
        </button>
      </div>
      <div className="starter-graphic">
        <svg
          viewBox="0 0 364 198"
          role="img"
          tabIndex="0"
          aria-label={
            physics
              ? "抛体轨迹，射程 " + format(range) + " 米，方向键调节仰角"
              : "椭圆，焦距 " + format(2 * distance) + "，方向键移动点 P"
          }
          onPointerDown={(e) => {
            if (!e.isPrimary || e.button !== 0) return;
            e.currentTarget.setPointerCapture(e.pointerId);
            move(e);
          }}
          onPointerMove={(e) => {
            if (e.currentTarget.hasPointerCapture(e.pointerId)) move(e);
          }}
          onKeyDown={(e) => {
            if (["ArrowLeft", "ArrowRight", "ArrowDown", "ArrowUp"].includes(e.key)) {
              e.preventDefault();
              adjust(e.key === "ArrowLeft" || e.key === "ArrowDown" ? -1 : 1);
            }
          }}
        >
          <defs>
            <pattern id="preview-dots" x="2" y="2" width="14" height="14" patternUnits="userSpaceOnUse">
              <circle cx="2" cy="2" r=".9" fill="#c7ddd9" />
            </pattern>
            <linearGradient id="preview-fill" x2="0" y2="1">
              <stop stopColor="#b9e4d8" stopOpacity=".88" />
              <stop offset="1" stopColor="#c4e6dd" stopOpacity=".25" />
            </linearGradient>
          </defs>
          <rect width="364" height="198" fill="url(#preview-dots)" />
          {physics ? (
            <g>
              <path d="M8 175H356M26 175V12" stroke="#81aaa5" strokeWidth="1.2" />
              <path
                d={"M26 175Q" + mid + " " + (2 * y - 175) + " " + x + " 175"}
                fill="url(#preview-fill)"
                stroke="#097869"
                strokeWidth="2.6"
              />
              <path d={"M" + mid + " " + y + "V175"} stroke="#648f8d" strokeDasharray="4 5" />
              <path d={"M26 175L" + arrowX + " " + arrowY} stroke="#835333" strokeWidth="2.2" />
              <path
                d="M0 0l-10 -5v10z"
                transform={"translate(" + arrowX + " " + arrowY + ") rotate(" + -angle + ")"}
                fill="#9f5724"
              />
              <circle cx={arrowX} cy={arrowY} r="13" fill="#c97736" fillOpacity=".14" />
              <circle cx={mid} cy={y} r="4.5" fill="#0b7062" />
              <circle cx={x} cy="175" r="5" fill="#a86227" />
              <text x={mid + 8} y={y - 8}>
                高 {format(peak)} m
              </text>
              <text x={mid} y="193" textAnchor="middle">
                射程 {format(range)} m
              </text>
            </g>
          ) : (
            <g transform="translate(182 97)">
              <path d="M-171 0H171M0-88V73" stroke="#98b7b2" />
              <ellipse rx={19 * radius} ry="57" fill="url(#preview-fill)" stroke="#0f7167" strokeWidth="2.25" />
              <path
                d={"M" + -focus + " 0L" + px + " " + py + "L" + focus + " 0"}
                stroke="#46789a"
                strokeWidth="1.85"
                fill="none"
              />
              {[-1, 1].map((i) => (
                <g key={i} transform={"translate(" + i * focus + " 0)"}>
                  <circle r="4.5" fill="#b75d29" />
                  <text x={-i * 9} y={py > 0 ? -10 : 19} textAnchor="middle">
                    {i < 0 ? "F₁" : "F₂"}
                  </text>
                </g>
              ))}
              <circle cx={px} cy={py} r="13" fill="#1e9181" fillOpacity=".13" />
              <circle cx={px} cy={py} r="5.8" fill="#0a7669" stroke="white" strokeWidth="2" />
              <text x={labelX} y={labelY} textAnchor="middle">
                P
              </text>
              <text y="92" textAnchor="middle">
                PF₁ + PF₂ = {format(first)} + {format(2 * radius - first)} = {radius * 2}
              </text>
            </g>
          )}
        </svg>
        <label>
          <MoveHorizontal size={15} />
          {physics ? "抛射角" : "长半轴"}
          <input
            type="range"
            aria-label={physics ? "预览抛射角" : "预览长半轴"}
            min={physics ? 15 : 4}
            max={physics ? 75 : 8}
            step="1"
            value={physics ? angle : radius}
            onChange={(e) => (physics ? setAngle : setRadius)(Number(e.target.value))}
          />
          <output>{physics ? angle + "°" : radius}</output>
        </label>
      </div>
    </section>
  );
}

function Week({ days, goal, mutate }) {
  const [change, edit] = useState(false),
    [busy, setBusy] = useState(false);
  const [picked, setPicked] = useState(6);
  const n = days.filter((day) => day.questions + day.attempts > 0).length;
  const day = days[picked];
  const total = days.reduce((sum, d) => sum + d.questions + d.attempts, 0);
  const max = Math.max(1, ...days.map((d) => d.questions + d.attempts));
  return (
    <section className="week-strip activity-window">
      <header>
        <h2>近七天</h2>
        <button aria-expanded={change} onClick={() => edit(!change)}>
          {goal ? "目标 " + goal + " 天" : "设置目标"} <SlidersHorizontal size={13} />
        </button>
      </header>
      <p>
        <b>{n}</b> 天学习记录 ·{" "}
        {goal
          ? n >= goal
            ? "已达成目标"
            : "离目标还差 " + (goal - n) + " 天"
          : total
            ? "提问与作答共 " + total + " 次"
            : "今天从一个问题开始"}
      </p>
      {change && (
        <div className="week-choose">
          <label>
            七天内希望学习几天
            <select
              aria-label="每周学习天数"
              value={goal}
              disabled={busy}
              onChange={async (e) => {
                const v = Number(e.target.value);
                setBusy(true);
                try {
                  if (await mutate("preferences", "PUT", { weeklyDays: v })) edit(false);
                } finally {
                  setBusy(false);
                }
              }}
            >
              {Array.from({ length: 8 }, (_, v) => (
                <option key={v} value={v}>
                  {v ? v + " 天" : "不设目标"}
                </option>
              ))}
            </select>
          </label>
          <small>提问或提交一次作答，当天就计入。</small>
        </div>
      )}
      <div className="week-days" role="group" aria-label="查看每日学习记录">
        {days.map(({ start, questions, attempts }, i) => {
          const date = new Date(start),
            stamp = date.getMonth() + 1 + " 月 " + date.getDate() + " 日";
          const active = questions + attempts > 0;
          return (
            <button
              key={start}
              aria-label={stamp + "，" + questions + " 次提问，" + attempts + " 次作答"}
              className={active ? "studied" : ""}
              aria-pressed={i === picked}
              onClick={() => setPicked(i)}
            >
              <small>{i === 6 ? "今" : "日一二三四五六"[date.getDay()]}</small>
              {total > 0 && (
                <i aria-hidden="true">
                  <i style={{ height: (100 * (questions + attempts)) / max + "%" }} />
                </i>
              )}
              <span>{active ? <Check size={14} /> : date.getDate()}</span>
            </button>
          );
        })}
      </div>
      {day && (
        <small role="status">
          {picked === 6
            ? "今天"
            : new Date(day.start).toLocaleDateString("zh-CN", { month: "long", day: "numeric" })}
          　{day.questions} 次提问 · {day.attempts} 次作答
        </small>
      )}
    </section>
  );
}

function GoalLine({ goal, state, resume, openGoal, manageGoals }) {
  const [draft, setDraft] = useState("");
  const [editing, setEditing] = useState(false);
  const target = draft.trim();
  const source =
    goal && state.chats.find((chat) => chat.id === goal.origin_chat && !chat.deleted && !chat.archived);
  const subject = goal?.project && state.projects.find((p) => p.id === goal.project);
  if (!goal || editing)
    return (
      openGoal && (
        <form
          className="desk-goal draft-goal"
          onSubmit={(e) => {
            e.preventDefault();
            if (target.length >= 2)
              openGoal(
                "我的学习目标是" + target + "。请先用一道简短的问题检查我的基础，再根据我的回答安排下一步。",
                goal?.project ?? null,
              );
          }}
        >
          <header>
            <label htmlFor="target-draft">
              <Target size={17} />
              {editing ? (subject ? "新目标 · " + subject.name : "换个学习目标") : "今天想学什么？"}
            </label>
            {editing && (
              <button type="button" onClick={() => setEditing(false)}>
                取消
              </button>
            )}
          </header>
          <div>
            <input
              id="target-draft"
              maxLength={80}
              required
              minLength={2}
              placeholder="例如，理解电势差"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
            />
            <button className="primary" disabled={target.length < 2}>
              开始提问 <ArrowUpRight size={15} />
            </button>
          </div>
          <small>
            {state.user.auto
              ? "先填入提问框。发送后，开启记忆的对话会记录这个目标。"
              : "自动记忆已暂停，目标仅用于这次对话。"}
          </small>
        </form>
      )
    );
  return (
    <section className="desk-goal">
      <header>
        <small>
          <CircleDot size={15} />
          {goal.pinned ? "置顶目标" : "当前目标"}
          {subject ? " · " + subject.name : ""}
        </small>
        <button onClick={manageGoals}>
          管理目标 <ChevronRight size={13} />
        </button>
      </header>
      <h2>{goal.value}</h2>
      <div>
        {openGoal && (
          <button
            className="primary"
            onClick={() =>
              openGoal(
                "围绕我的目标「" + goal.value + "」，先用一道小题检查我的理解，等我回答后再帮我查漏补缺。",
                goal.project,
              )
            }
          >
            按目标练习 <ArrowUpRight size={15} />
          </button>
        )}
        {source && (
          <button onClick={() => resume(source, null, undefined, goal.origin_message)}>回到目标对话</button>
        )}
        {openGoal && <button onClick={() => setEditing(true)}>新目标</button>}
      </div>
    </section>
  );
}

// Keep the calendar independent of the library. A failed library request must
// not hide valid study days, or replace them with zeroes.
function ActivityWeek({ goal, mutate }) {
  const [result, setResult] = useState(null);
  const [version, retry] = useState(0);
  useEffect(() => {
    let current = true;
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const sum = (counts) => counts.reduce((total, n) => total + n, 0);
    api("study/activity" + (zone ? "?tz=" + encodeURIComponent(zone) : ""))
      .then((data) => {
        if (!current) return;
        if (data.days?.length !== 7 || data.days.some((d) => d.questions?.length !== 24 || d.attempts?.length !== 24))
          throw Error("学习记录暂时不完整");
        setResult({ days: data.days.map(({ date, questions, attempts }) => ({
          start: new Date(date + "T12:00:00").getTime(),
          questions: sum(questions),
          attempts: sum(attempts),
        })) });
      })
      .catch((err) => {
        if (current) setResult({ error: err.message });
      });
    const tomorrow = new Date();
    tomorrow.setHours(24, 0, 0, 0);
    const timer = setTimeout(() => retry((n) => n + 1), tomorrow.getTime() - Date.now() + 100);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [version]);
  if (!result) return <p role="status">正在读取学习记录…</p>;
  if (result.error)
    return (
      <p role="alert">
        {result.error}{" "}
        <button
          onClick={() => {
            setResult(null);
            retry((n) => n + 1);
          }}
        >
          重试
        </button>
      </p>
    );
  return <Week key={result.days[6].start} days={result.days} goal={goal} mutate={mutate} />;
}

function PracticeTrail({ state, resume }) {
  const [all, setAll] = useState(false);
  const projects = new Set(state.projects.filter((p) => !p.deleted && !p.archived).map((p) => p.id));
  const chats = new Map(state.chats.filter((c) => !c.deleted && !c.archived && (!c.project || projects.has(c.project))).map((c) => [c.id, c]));
  const rows = state.attempts.filter((a) => chats.has(a.chat));
  if (!rows.length) return null;
  return (
    <section className="practice-trail">
      <header>
        <h2>复习轨迹</h2>
        {rows.length > 3 && (
          <button aria-expanded={all} onClick={() => setAll(!all)}>
            {all ? "收起" : "展开更多"}
          </button>
        )}
      </header>
      {rows.slice(0, all ? undefined : 3).map((a) => {
        const status = a.correct === 1 ? "已答对" : a.correct === 0 ? "需订正" : "待核对";
        const kind = { variant: "同类变式", transfer: "迁移验证", repeat: "原题重做" }[a.practice_kind];
        return (
          <button key={a.id} title={a.prompt} onClick={() => resume(chats.get(a.chat), a.id)}>
            <time>
              {new Date(a.graded_at ?? a.created).toLocaleDateString("zh-CN", {
                month: "numeric",
                day: "numeric",
              })}
            </time>
            <span>
              {a.topic}
              {kind ? " · " + kind : ""}
            </span>
            <small data-mark={a.correct}>{status}</small>
            <ChevronRight size={15} />
          </button>
        );
      })}
    </section>
  );
}

export default function StudyHome({
  state,
  mutate,
  actions,
  goal,
  latest,
  resume,
  openStudyPrompt,
  openGoal,
  openFigure,
  openLibrary,
  notify,
  select,
  openReview,
  manageGoals,
}) {
  const count = state.reviewCounts;
  const projects = new Set(state.projects.filter((p) => !p.archived && !p.deleted).map((p) => p.id));
  const active = state.memories.filter(
    (m) => !m.paused && (!m.project || projects.has(m.project)) && (!m.expires_at || m.expires_at > Date.now()),
  ).length;
  const populated = latest || count.total > 0;
  const hasPractice = state.today.length > 0 || count.pending > 0;
  const preview = <LearningPath key={state.accountKey} {...{ state, goal, actions, openFigure, notify }} openPlan={() => select(4)} />;
  return (
    <div className="study-home">
      <div className="home-next">
        {hasPractice && preview}
        <GoalLine {...{ goal, state, resume, openGoal, manageGoals }} />
        {latest && (
          <button className="home-resume" onClick={() => resume(latest)}>
            <Clock3 size={17} />
            <span>
              <small>继续上次的对话</small>
              <strong>{latest.title}</strong>
            </span>
            <ArrowUpRight size={17} />
          </button>
        )}
        {!hasPractice && preview}
        {populated && <FigureShelf {...{ openFigure, openLibrary, notify }} />}
        {populated ? (
          <details className="more-starters">
            <summary>试一个交互实验</summary>
            <QuickLab open={openStudyPrompt} />
          </details>
        ) : (
          <QuickLab open={openStudyPrompt} />
        )}
      </div>
      <aside className="study-desk">
        <ActivityWeek goal={state.preferences.weeklyDays} mutate={mutate} />
        <section className="home-review">
          <header>
            <h2>错题复习</h2>
            <button onClick={() => select(1)}>
              打开错题本 <ChevronRight size={13} />
            </button>
          </header>
          {count.total ? (
            <>
              <p>
                待复习 <b>{count.pending}</b> 题
              </p>
              <div
                className="review-meter"
                role="meter"
                aria-label="已答对变式"
                aria-valuenow={count.total - count.pending}
                aria-valuemin="0"
                aria-valuemax={count.total}
              >
                <i style={{ width: 100 - (100 * count.pending) / count.total + "%" }} />
              </div>
              <small>
                共收录 {count.total} 题，{count.total - count.pending} 题已答对变式
              </small>
            </>
          ) : (
            <p>收录自己的错题，或先做一道自测。答错的题会留在这里。</p>
          )}
          {count.pending > 0 ? (
            <button className="home-practice" onClick={openReview}>
              <RotateCcw size={15} />
              回想待复习题
            </button>
          ) : (
            <button className="home-practice" onClick={actions.startPractice}>
              <NotebookPen size={15} />
              选择自测主题
            </button>
          )}
        </section>
        <PracticeTrail state={state} resume={resume} />
        <EvidenceList items={state.learningEvidence} />
        <section className="home-tuning">
          <h2>讲解偏好</h2>
          <button onClick={() => select(0)}>
            <Brain size={16} />
            学习记忆 <small>{!state.user.auto ? "已暂停" : active ? active + " 条可用" : "设置偏好"}</small>
            <ChevronRight size={14} />
          </button>
          <button onClick={() => select(2)}>
            <SlidersHorizontal size={16} />
            学习指令 <small>{state.user.instructions ? "已设置" : "自定义"}</small>
            <ChevronRight size={14} />
          </button>
        </section>
      </aside>
    </div>
  );
}
