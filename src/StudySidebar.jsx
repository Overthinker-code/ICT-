import React, { useEffect, useState } from "react";
import { Activity, ArrowUpRight, Blocks, BookOpenCheck, Brain, CalendarDays, ChevronRight,
  Clock3, PanelsTopLeft, RefreshCw, SquarePen, UserRound } from "lucide-react";
import { api } from "./api.js";

const apple = /Mac|iPhone|iPad/.test(globalThis.navigator?.platform);
export const sidebarShortcut = apple ? "⌘ \\" : "Ctrl \\";
export const settingsShortcut = apple ? "⌘ ," : "Ctrl ,";
const newShortcut = apple ? "⇧ ⌘ O" : "Ctrl Shift O";

export function StudyLinks({ state, view, draft, profileTab, navigate, openDraft, compact }) {
  const links = [
    compact ? ["学习空间", PanelsTopLeft, "home"] : ["新对话", SquarePen, "home"],
    ["工具中心", Blocks, "tools"],
    ["学习计划", CalendarDays, "profile", 4, state.today?.length, "条今日建议"],
    ["错题本", BookOpenCheck, "profile", 1, state.reviewCounts?.pending, "道待复习"],
    ["学习记忆", Brain, "profile", 0],
    ...(compact ? [["个人主页", UserRound, "profile", 3]] : []),
  ];
  return <div role="group" aria-label="学习入口" className={compact ? "railitems" : "study-links"}>
    {links.map(([label, Icon, page, tab, count, unit]) => {
      const start = !compact && page === "home";
      const active = view === page && (start ? draft : page !== "profile" || tab === profileTab);
      const detail = count ? count + " " + unit : start ? newShortcut : "";
      return <button type="button" key={label} aria-label={label} aria-current={active ? "page" : undefined}
        title={detail ? label + " · " + detail : label}
        aria-keyshortcuts={start ? "Meta+Shift+o Control+Shift+o" : undefined}
        className={(start ? "newchat" : page === "tools" ? "side-tool" : "study-link") + (active ? " on" : "")}
        onClick={() => start ? openDraft() : navigate(page, tab)}>
        <Icon size={compact ? 18 : 17} strokeWidth={1.75} aria-hidden="true"/>
        {!compact && <><span>{label}</span>
          {start && <kbd>{newShortcut}</kbd>}
          {!!count && <small title={detail}>{count}</small>}
        </>}
      </button>;
    })}
  </div>;
}

async function loadActivity() {
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const data = await api("study/activity" + (zone ? "?tz=" + encodeURIComponent(zone) : ""));
  if (data?.days?.length !== 7 || !data.days.every(day =>
    typeof day?.date === "string" && day.questions?.length === 24 && day.attempts?.length === 24))
    throw new Error("学习足迹数据不完整");
  return data;
}

function hourLabel(day, hour) {
  const [, month, date] = day.date.split("-");
  return Number(month) + "月" + Number(date) + "日 " + hour + "时";
}

function ActivityGrid({ data, open }) {
  const [cell, select] = useState(null);
  const cells = data.days.flatMap(day => day.questions.map((q, hour) => q + day.attempts[hour]));
  const days = data.days.filter(day => day.questions.some(Boolean) || day.attempts.some(Boolean)).length;
  const last = cells.findLastIndex(Boolean);
  const day = cell === null ? null : data.days[Math.floor(cell / 24)];
  const hour = cell % 24;
  const questions = day ? day.questions[hour] : data.questions;
  const attempts = day ? day.attempts[hour] : data.attempts;
  const caption = day ? hourLabel(day, hour) : "近 7 天，学习 " + days + " 天";
  function move(e) {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === "Escape") {
      if (cell !== null) e.preventDefault();
      select(null);
      return;
    }
    const delta = { ArrowLeft:-1, ArrowRight:1, ArrowUp:-24, ArrowDown:24 }[e.key];
    if (!delta && e.key !== "Home" && e.key !== "End") return;
    e.preventDefault();
    select(e.key === "Home" ? 0 : e.key === "End" ? 167 : cell === null ? last : Math.max(0, Math.min(167, cell + delta)));
  }
  return <button type="button" className={"activity-card" + (days ? "" : " is-empty")} onClick={open}
    aria-label={"学习足迹，" + caption + "，提问 " + questions + " 次，作答 " + attempts + " 次。打开学习概览"}
    aria-description={days ? "从上到下为过去七天，最后一行是今天。用方向键查看时段，按 Esc 返回七天合计。" : undefined}
    onKeyDown={days ? move : undefined} onBlur={() => select(null)}>
    <span className="activity-heading"><Activity size={15}/>学习足迹<small>近 7 天</small><ChevronRight size={13}/></span>
    {days ? <>
      <span className="activity-count" aria-live="polite">
        {day ? <b>{caption}</b> : <span>学习 <strong>{days}</strong> 天</span>}
        <span>提问 {questions}</span><span>作答 {attempts}</span>
      </span>
      <span className="activity-heatmap" aria-hidden="true"
        onPointerLeave={() => select(null)}
        onPointerMove={e => {
          if (e.pointerType !== "touch" && e.target.dataset.slot !== undefined) select(Number(e.target.dataset.slot));
        }}>
        {cells.map((n, i) => <i key={i} data-slot={i} data-count={Math.min(4,n)} className={i === cell ? "inspected" : ""}/>)}
      </span>
      <span className="activity-axis" aria-hidden="true"><span>00</span><span>06</span><span>12</span><span>18</span><span>23</span></span>
    </> : <>
      <span className="empty-footprint">提问或作答后，查看学习时段</span>
      <span className="empty-days" aria-hidden="true">{data.days.map(day => <i key={day.date}/>)}</span>
    </>}
  </button>;
}

export function StudyActivity({ state, navigate }) {
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState(false);
  const [revision, refresh] = useState(0);
  useEffect(() => {
    let live = true, timer;
    const check = () => {
      const now = new Date();
      if (now >= next && document.visibilityState === "visible") refresh(n => n + 1);
    };
    const next = new Date();
    next.setHours(24,0,0,100);
    timer = setTimeout(check, Math.max(0, next-Date.now()));
    document.addEventListener("visibilitychange",check);
    loadActivity().then(result => {
      if (live) { setData(result); setFailed(false); }
    }).catch(() => {
      if (live) { setData(null); setFailed(true); }
    });
    return () => {
      live = false;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange",check);
    };
  }, [state.accountKey, state.chats, state.attempts, revision]);
  if (failed) return <button type="button" className="activity-card activity-retry" onClick={() => {
    setFailed(false); refresh(n => n + 1);
  }}>
    <span className="activity-heading"><Activity size={15}/>学习足迹<small>近 7 天</small></span>
    <span className="retry-footprint">暂时无法加载 <b><RefreshCw size={13}/>重试</b></span>
  </button>;
  if (!data) return <div className={"activity-card activity-loading" + (!state.chats.length ? " is-empty" : "")}
    role="status" aria-busy="true" aria-label="正在加载学习足迹"><i/><i/></div>;
  return <ActivityGrid data={data} open={() => navigate("profile",3)}/>;
}

export function WelcomeTitle({ state, history, writing }) {
  const hidden = new Set(state.projects.filter(p => p.archived || p.deleted).map(p => p.id));
  const latest = state.chats.reduce((last, c) =>
    !c.deleted && !c.archived && !hidden.has(c.project) && c.activity > (last?.activity ?? 0) ? c : last, null);
  return <div className="welcome-title">
    <h1>有什么想弄懂的？</h1>
    {latest && <button type="button" className="continue-chat" disabled={!!writing} onClick={() => history(latest)}
      title={"继续上次对话 · " + latest.title}>
      <Clock3 size={15}/><span>继续上次</span><b>{latest.title}</b><ArrowUpRight size={14}/>
    </button>}
  </div>;
}
