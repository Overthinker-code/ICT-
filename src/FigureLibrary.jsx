import React, { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  ArrowUpRight,
  Bookmark,
  Box,
  ChartNoAxesCombined,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Droplets,
  FlaskConical,
  Folder,
  GalleryVerticalEnd,
  Grid2X2,
  List,
  ListChecks,
  LoaderCircle,
  MessageSquare,
  Network,
  Orbit,
  PencilLine,
  Rainbow,
  RotateCcw,
  SearchX,
  Sigma,
  Waves,
  Trash2,
  Undo2,
  X,
} from "lucide-react";
import { api } from "./api.js";
import { DiagramArt, figureExample } from "./DiagramCatalog.jsx";
import "./figure-library.css";

const day = new Intl.DateTimeFormat("zh-CN", { month: "short", day: "numeric" });
const clock = new Intl.DateTimeFormat("zh-CN", { hour: "2-digit", minute: "2-digit" });
const dayTime = new Intl.DateTimeFormat("zh-CN", {
  year: "numeric",
  month: "short",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});
const tabs = [
  ["recent", "最近生成", Clock3],
  ["saved", "已收藏", Bookmark],
  ["trash", "回收站", Trash2],
];
const change = "huiyu-figure-shelf-updated";
function dateLabel(value, short = false) {
  if (!value || !Number.isFinite(Number(value))) return "时间未知";
  const d = new Date(value),
    now = new Date();
  if (!Number.isFinite(d.getTime())) return "时间未知";
  if (d.toDateString() === now.toDateString()) return (short ? "" : "今天 ") + clock.format(d);
  now.setDate(now.getDate() - 1);
  if (d.toDateString() === now.toDateString()) return short ? "昨天" : "昨天 " + clock.format(d);
  return d.getFullYear() === new Date().getFullYear()
    ? day.format(d) + (short ? "" : " " + clock.format(d))
    : short
      ? d.getFullYear() + "年" + day.format(d)
      : dayTime.format(d);
}
function description(item) {
  const question = (item.question || "").replace(/\s+/g, " ").trim();
  return question || item.chatTitle || item.originalTitle || "打开原讲解";
}
// A learner can revisit scenes with no matching example in the public
// catalog. These are subject icons, never snapshots of the learner's data.
const historyPlates = {
  stoma: [
    "生物",
    () => (
      <g fill="#9ad7b1" stroke="#21785f">
        <path d="M36 6C4 2 4 46 36 42Q13 24 36 6ZM36 6C68 2 68 46 36 42Q59 24 36 6Z" />
        <path d="M36 6Q13 24 36 42Q59 24 36 6Z" strokeWidth="3" fill="#fff" />
        {[18, 54].map((x) => (
          <g key={x} fill="#126351" stroke="none">
            {[-1, 1].map((y) => (
              <circle key={y} cx={x < 36 ? x + 4 : x - 4} cy={24 + y * 10} r={2.3} />
            ))}
            <circle cx={x} cy={24} r={2.6} />
          </g>
        ))}
      </g>
    ),
  ],
  balance: [
    "物理",
    () => (
      <g stroke="#287978">
        <path d="M11 26H39V41H11" fill="#b7ddd7" />
        <rect x="7" y="20" width="57" height="6" rx="2" fill="#f9dfb1" stroke="#b97232" />
        <path d="M14 20v3m8-3v3m8-3v3m8-3v3m8-3v3m8-3v3" stroke="#b97232" />
        <rect x="32" y="8" width="14" height="12" rx="3" fill="#77beb4" />
      </g>
    ),
  ],
  unet: [
    "信息技术",
    () => (
      <g stroke="#4778a6">
        <path d="M11 25L29 36H43L61 25M17 13H55M25 22H47" strokeDasharray="3 3" fill="none" />
        {[0, 1, 2, 2, 1, 0].map((v, i) => (
          <rect
            key={i}
            x={7 + i * 10}
            y={6 + v * 12}
            width="8"
            height={19 - 4 * v}
            rx="2"
            fill={i < 3 ? "#afd8ef" : "#a2d9c6"}
          />
        ))}
      </g>
    ),
  ],
  attention: [
    "信息技术",
    () => (
      <g stroke="none" fill="#275884">
        {[0.73, 0.04, 0.15, 0.08, 0.78, 0.1, 0.04, 0.08, 0.18, 0.07, 0.08, 0.67, 0.4, 0.09, 0.29, 0.22].map(
          (v, i) => (
            <rect
              key={i}
              x={17 + 10 * (i % 4)}
              y={5 + 10 * Math.floor(i / 4)}
              width="8"
              height="8"
              rx="1.5"
              opacity={v}
            />
          ),
        )}
      </g>
    ),
  ],
  acidity: [
    "化学",
    () => (
      <g fill="#405876">
        <path d="M36 4C31 10 30 12 30 14a6 6 0 1 0 12 0C42 12 41 10 36 4Z" fill="#159884" />
        {["#c8554b", "#e18d58", "#e0b450", "#329c73", "#479fb0", "#587dbb", "#7965a8"].map((v, i) => (
          <rect key={i} x={5 + 9 * i} y={25} width="8" height="10" rx="1.5" fill={v} />
        ))}
        <path d="M32 43h8l-4-5Z" />
      </g>
    ),
  ],
};
const historyIcons = {
  neutralization: ["化学", FlaskConical],
  accumulation: ["数学", ChartNoAxesCombined],
  pricing: ["数学", ChartNoAxesCombined],
  curve: ["数学", ChartNoAxesCombined],
  rainbow: ["物理", Rainbow],
  river: ["物理", Waves],
  tides: ["地理", Waves],
  condensation: ["物理", Droplets],
  capillary: ["物理", Droplets],
  network: ["结构图", Network],
  sequence: ["流程图", Network],
  journey: ["流程图", Network],
};
function styleFor(item) {
  const example = figureExample({ ...item, title: item.originalTitle || item.title });
  if (example) return { subject: example.subject, icon: <DiagramArt id={example.id} /> };
  const kind = item.sceneType || item.tool;
  if (Object.hasOwn(historyPlates, kind)) {
    const [subject, Plate] = historyPlates[kind];
    return {
      subject,
      icon: (
        <svg className="diagram-art" viewBox="0 0 72 48" strokeWidth="1.65" strokeLinecap="round">
          <Plate />
        </svg>
      ),
    };
  }
  if (Object.hasOwn(historyIcons, kind)) {
    const [subject, Icon] = historyIcons[kind];
    return { subject, icon: <Icon size={22} strokeWidth={1.6} /> };
  }
  const [Icon, subject] =
    item.server === "math" ? [Sigma, "数学"] : item.server === "physics" ? [Orbit, "物理"] : [Box, "交互图解"];
  return { subject, icon: <Icon size={22} strokeWidth={1.6} /> };
}
function labelFor(item) {
  return item.title + (item.siblings > 1 ? " · 第 " + item.ordinal + " 份" : "");
}

function Confirmation({ modal, close, save, busy, failure }) {
  const node = useRef(null),
    editor = useRef(null),
    heading = useId(),
    detail = useId();
  const { items, action } = modal;
  const rename = action === "rename",
    item = items[0];
  const [name, setName] = useState(item.title);
  useLayoutEffect(() => {
    const dialog = node.current;
    dialog.showModal();
    if (editor.current) {
      editor.current.focus();
      editor.current.select();
    } else dialog.querySelector("[data-cancel]")?.focus();
    return () => dialog.close();
  }, []);
  return createPortal(
    <dialog
      ref={node}
      className="fig-dialog"
      aria-labelledby={heading}
      aria-describedby={detail}
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) close();
      }}
      onClick={(event) => {
        if (event.target === node.current && !busy) close();
      }}
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (!busy && (!rename || name.trim()))
            save(action, items, name.trim() === item.originalTitle ? null : name.trim());
        }}
      >
        <div className="fig-dialog-heading">
          <h2 id={heading}>
            {rename
              ? "重命名图解"
              : items.length === 1
                ? "从图解库彻底删除？"
                : "彻底删除这 " + items.length + " 条记录？"}
          </h2>
          <button type="button" aria-label="关闭" disabled={busy} onClick={close}>
            <X size={17} />
          </button>
        </div>
        {rename ? (
          <div className="fig-rename">
            <p id={detail}>新名称只显示在「我的图解」，原对话的标题和内容保持不变。</p>
            <label>
              图解名称
              <input
                ref={editor}
                maxLength={80}
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </label>
            {item.originalTitle && item.originalTitle !== name && (
              <button
                type="button"
                className="fig-link"
                onClick={() => {
                  setName(item.originalTitle);
                  editor.current.focus();
                }}
              >
                使用原名
              </button>
            )}
            <div className="fig-origin">
              <strong>{item.chatTitle || "原对话"}</strong>
              <span>{description(item)}</span>
              <small>
                {dateLabel(item.created)} {item.project && " · " + item.project}
              </small>
            </div>
          </div>
        ) : (
          <>
            <p id={detail}>
              图解库里的记录、收藏和自定义名称会被清除，无法从回收站恢复。原对话、画布和测量记录仍保留，之后可以在原对话中重新收藏。
            </p>
            <ul>
              {items.map((i) => (
                <li key={i.id}>
                  <strong>{labelFor(i)}</strong>
                  <span>
                    {dateLabel(i.created)} · {description(i)}
                  </span>
                </li>
              ))}
            </ul>
          </>
        )}
        {failure && (
          <p role="alert" className="fig-failure">
            {failure}
          </p>
        )}
        <footer>
          <button type="button" data-cancel disabled={busy} onClick={close}>
            取消
          </button>
          <button
            type="submit"
            disabled={busy || (rename && (!name.trim() || name.trim() === item.title))}
            className={rename ? "fig-primary" : "fig-danger"}
          >
            {busy ? "正在处理…" : rename ? "保存" : "确认彻底删除"}
          </button>
        </footer>
      </form>
    </dialog>,
    document.body,
  );
}

function UndoNotice({ undo, restore, dismiss, busy }) {
  const [hold, setHold] = useState(false);
  useEffect(() => {
    if (hold || busy) return;
    const t = setTimeout(dismiss, 12000);
    return () => clearTimeout(t);
  }, [hold, busy, dismiss]);
  return createPortal(
    <div
      className="fig-notice"
      onMouseEnter={() => setHold(true)}
      onMouseLeave={() => setHold(false)}
      onFocus={() => setHold(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setHold(false);
      }}
    >
      <span role="status">
        <Check size={16} />
        已将 {undo.length} 个图解移入回收站
      </span>
      <button type="button" disabled={busy} onClick={restore}>
        <Undo2 size={15} />
        撤销
      </button>
      <button type="button" aria-label="关闭撤销提示" onClick={dismiss}>
        <X size={15} />
      </button>
    </div>,
    document.body,
  );
}

function Empty({ query, bucket, clear, discover, recent, compact, counts, viewTrash }) {
  const deleted = bucket === "trash",
    saved = bucket === "saved";
  const canRestore = !deleted && counts?.trash > 0 && (!saved || counts.recent === 0);
  const Icon = query ? SearchX : deleted ? Trash2 : saved ? Bookmark : GalleryVerticalEnd;
  const title = query
    ? "没有找到匹配的图解"
    : deleted
      ? "回收站是空的"
      : saved
        ? "收藏列表暂时为空"
        : "暂无图解";
  const note = query
    ? "可以搜索名称、原问题、对话或课题。"
    : deleted
      ? "移到这里的图解可以恢复，原对话始终保留。"
      : canRestore
        ? "可从回收站恢复图解，原对话和测量记录仍保留。"
        : saved
          ? "点一下图解旁的书签，方便下次复习。"
          : "对话中生成的图解会保存在这里。";
  return (
    <div className="fig-empty">
      {!compact && <Icon size={30} strokeWidth={1.5} />}
      <strong>{title}</strong>
      {!compact && <p>{note}</p>}
      <button type="button" onClick={query ? clear : canRestore ? viewTrash : saved || deleted ? recent : discover}>
        {query
          ? "清空搜索"
          : canRestore
            ? "查看回收站"
            : saved || deleted
              ? "查看最近生成"
              : compact
                ? "打开图解库"
                : "去选一个问题"}
        <ArrowUpRight size={14} />
      </button>
    </div>
  );
}

function Entry({ item, compact, bucket, busy, manage, checked, toggle, resume, save, open }) {
  const { subject, icon } = styleFor(item);
  const original = useId(),
    metadata = useId();
  const deleted = bucket === "trash";
  const timestamp = deleted ? item.removed : bucket === "saved" ? item.saved : item.created;
  const name = labelFor(item);
  const question = description(item);
  const title = String(item.title || "未命名图解");
  const source = item.project || item.chatTitle;
  const SourceIcon = item.project ? Folder : MessageSquare;
  const rename = () => open("rename", [item]);
  const act = (action) => save(action, [item]);
  return (
    <article
      data-subject={subject}
      className="fig-entry"
      data-checked={checked ? "yes" : undefined}
      onContextMenu={(e) => {
        if (!deleted && !manage && !busy) {
          e.preventDefault();
          rename();
        }
      }}
      onKeyDown={(e) => {
        if (
          !deleted &&
          !manage &&
          !busy &&
          (e.key === "F2" || e.key === "ContextMenu" || (e.shiftKey && e.key === "F10"))
        ) {
          e.preventDefault();
          rename();
        }
      }}
    >
      {manage && (
        <input
          type="checkbox"
          checked={checked}
          aria-label={"选择 · " + name}
          aria-describedby={original}
          onChange={toggle}
          disabled={busy}
        />
      )}
      <button
        type="button"
        className="fig-resume"
        title={question}
        aria-label={(manage ? "选择记录 · " : deleted ? "打开原讲解 · " : "打开图解 · ") + name}
        aria-describedby={original + " " + metadata}
        aria-pressed={manage ? !!checked : undefined}
        aria-keyshortcuts={deleted || manage ? undefined : "F2 Shift+F10"}
        disabled={manage && busy}
        onClick={() => (manage ? toggle() : resume(item))}
      >
        <span className="diagram-plate" aria-hidden="true">
          {icon}
        </span>
        <span className="fig-main">
          <span className="fig-row-title">
            <strong>{title}</strong>
            {item.siblings > 1 && (
              <span className="fig-order" title={"同名图解共 " + item.siblings + " 份，按生成顺序编号"}>
                第 {item.ordinal} 份
              </span>
            )}
          </span>
          <span className="fig-description" id={original}>
            {question}
          </span>
          {!compact && source && source !== question && source !== title && (
            <span className="fig-source">
              <SourceIcon size={12} />
              <span>{source}</span>
            </span>
          )}
        </span>
        <span className="fig-metadata" id={metadata}>
          <time title={Number.isFinite(timestamp) && timestamp ? dayTime.format(timestamp) : undefined}>
            {compact ? "" : deleted ? "移入于 " : bucket === "saved" ? "收藏于 " : ""}
            {dateLabel(timestamp, compact)}
          </time>
          {!compact && (
            <span>
              {subject}
              {item.readings > 0 ? " · " + item.readings + " 次测量" : ""}
            </span>
          )}
        </span>
      </button>
      {!manage && (
        <div className="fig-actions">
          {deleted ? (
            <button
              type="button"
              className="fig-restore"
              aria-label={"恢复图解 · " + name}
              title="恢复图解"
              disabled={busy}
              onClick={() => act("restore")}
            >
              <RotateCcw size={16} />
              {!compact && <span>恢复</span>}
            </button>
          ) : (
            <>
              <button
                type="button"
                className="fig-bookmark"
                title={item.saved ? "取消收藏" : "收藏图解"}
                aria-label={(item.saved ? "取消收藏 · " : "收藏 · ") + name}
                aria-pressed={!!item.saved}
                disabled={busy}
                onClick={() => act("bookmark")}
              >
                <Bookmark size={16} fill={item.saved ? "currentColor" : "none"} />
              </button>
              <button
                type="button"
                title="重命名图解 · F2"
                aria-label={"重命名图解 · " + name}
                aria-haspopup="dialog"
                disabled={busy}
                onClick={rename}
              >
                <PencilLine size={15} />
              </button>
            </>
          )}
          <button
            type="button"
            className="fig-trash"
            disabled={busy}
            title={deleted ? "彻底删除" : "移到图解回收站"}
            aria-label={(deleted ? "彻底删除 · " : "删除图解 · ") + name}
            aria-haspopup={deleted ? "dialog" : undefined}
            onClick={() => (deleted ? open("purge", [item]) : act("trash"))}
          >
            <Trash2 size={16} />
          </button>
        </div>
      )}
    </article>
  );
}

export default function FigureLibrary({
  query = "",
  resume,
  notify,
  discover,
  clear,
  compact = false,
  openLibrary,
}) {
  const [bucket, setBucket] = useState("recent");
  const [grid, setGrid] = useState(false);
  const [page, setPage] = useState(0);
  const [version, refresh] = useState(0);
  const [data, setData] = useState(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [failure, setFailure] = useState("");
  const [modal, setModal] = useState(null);
  const [undo, setUndo] = useState(null);
  const [selected, setSelected] = useState(null);
  const start = useRef(null),
    manageButton = useRef(null),
    mounted = useRef(false),
    locked = useRef(false),
    generation = useRef(0);
  const channel = useRef(null);
  const filter = JSON.stringify([query, bucket]);
  const key = JSON.stringify([query, bucket, page]);
  const items = data?.key === key ? data.items : null;
  const counts = data?.counts;
  const trash = bucket === "trash";
  const manage = !!selected;
  const chosen = items?.filter((item) => selected?.has(item.id)) ?? [];
  const reload = () => refresh((v) => v + 1);
  useEffect(() => {
    mounted.current = true;
    // Never broadcast titles, ids or account details to other tabs. Each
    // mounted shelf requests the list visible to its current session.
    try {
      if (typeof BroadcastChannel === "function") {
        channel.current = new BroadcastChannel(change);
        channel.current.onmessage = reload;
      }
    } catch {
      /* Focus refresh still works when storage partitioning blocks this channel. */
    }
    window.addEventListener(change, reload);
    window.addEventListener("focus", reload);
    return () => {
      mounted.current = false;
      channel.current?.close();
      channel.current = null;
      window.removeEventListener(change, reload);
      window.removeEventListener("focus", reload);
    };
  }, []);
  useEffect(() => {
    setPage(0);
    setSelected(null);
    setModal(null);
  }, [filter]);
  useEffect(() => {
    const request = ++generation.current;
    let active = true;
    setError("");
    const timer = setTimeout(
      () => {
        const params = new URLSearchParams({
          q: query,
          saved: bucket === "saved" ? "1" : "0",
          trash: trash ? "1" : "0",
          offset: String(page * 24),
          limit: compact ? "3" : "24",
        });
        api("figures?" + params)
          .then((result) => {
            if (!active || request !== generation.current) return;
            if (page && !result.items.length) {
              setPage((p) => Math.max(0, p - 1));
              return;
            }
            setData({ ...result, key });
          })
          .catch((e) => {
            if (active && request === generation.current) setError(e.message);
          });
      },
      query ? 145 : 0,
    );
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [key, bucket, compact, trash, query, page, version]);

  function open(action, items) {
    setFailure("");
    setModal({ action, items });
  }
  function focusAfter(index) {
    requestAnimationFrame(() => {
      const root = start.current;
      if (!root || document.querySelector("dialog[open]")) return;
      const buttons = root.querySelectorAll(".fig-resume");
      (
        buttons[Math.min(index, buttons.length - 1)] ||
        root.querySelector(".fig-heading button,.fig-tabs button[aria-pressed=true]")
      )?.focus({ preventScroll: true });
    });
  }
  async function save(action, list, title) {
    if (locked.current || !list.length) return;
    const ids = list.map((item) => item.id),
      first = list[0],
      removed = list.map((item) => item.removed);
    const index = Math.max(0, items?.findIndex((item) => item.id === first.id) ?? 0);
    locked.current = true;
    setPending(true);
    setFailure("");
    try {
      let result;
      if (action === "bookmark") {
        result = await api("artifacts/" + encodeURIComponent(first.id) + "/bookmark", "PUT", {
          saved: !first.saved,
        });
      } else if (action === "rename") {
        result = await api("figures/" + encodeURIComponent(first.id), "PATCH", {
          title,
          expectedTitle: first.alias ?? null,
        });
      } else {
        result = await api("figures/manage", "POST", {
          ids,
          action,
          ...(action !== "trash" && { removed }),
          ...(action === "purge" && { confirm: true }),
        });
      }
      if (!mounted.current) return;
      generation.current++;
      const removes =
        action === "trash" ||
        action === "purge" ||
        (action === "restore" && trash) ||
        (action === "bookmark" && bucket === "saved" && !result.saved);
      setData((prev) => {
        if (!prev || prev.key !== key) return prev;
        const next = prev.items
          .filter((item) => !removes || !ids.includes(item.id))
          .map((item) => {
            if (item.id !== first.id) return item;
            if (action === "bookmark") return { ...item, saved: result.saved };
            if (action === "rename") return { ...item, title: result.title, alias: result.alias };
            return item;
          });
        return { ...prev, items: next };
      });
      if (action === "trash") setUndo(list.map((i) => ({ ...i, removed: result.removed })));
      if (action === "restore" || action === "purge") setUndo(null);
      if (action === "rename") notify?.("已更新图解名称");
      if (action === "restore") notify?.("图解已恢复");
      if (action === "purge") notify?.("已从图解库彻底移除，原对话仍保留");
      setModal(null);
      setSelected(null);
      window.dispatchEvent(new Event(change));
      channel.current?.postMessage(null);
      if (removes) focusAfter(index);
    } catch (e) {
      if (!mounted.current) return;
      if (modal) setFailure(e.message);
      else notify?.(e.message);
      if (e.status === 404 || e.status === 409) {
        setUndo(null);
        reload();
      }
    } finally {
      locked.current = false;
      if (mounted.current) setPending(false);
    }
  }
  function move(next) {
    setPage(next);
    setSelected(null);
    start.current?.scrollIntoView({ block: "start" });
  }
  const view = compact ? "compact" : grid ? "grid" : "list";
  return (
    <section
      className={compact ? "figure-home-shelf fig-shelf" : "figure-library fig-shelf"}
      data-view={view}
      aria-label="我的图解"
      aria-busy={pending}
      ref={start}
      onClick={(event) => {
        // WebKit may leave focus on the document after a pointer click.
        // Keep subsequent Escape local to this library, without scrolling.
        if (modal || document.activeElement !== document.body) return;
        const control = event.target.closest("button, input[type=checkbox]");
        if (control && (manage || control === manageButton.current)) control.focus({ preventScroll: true });
      }}
      onKeyDown={(event) => {
        if (manage && event.key === "Escape" && !modal) {
          setSelected(null);
          manageButton.current?.focus({ preventScroll: true });
        }
      }}
    >
      {compact ? (
        <header className="fig-heading">
          <h2>{trash ? "图解回收站" : bucket === "saved" ? "收藏的图解" : "我的图解"}</h2>
          <button
            type="button"
            aria-pressed={bucket === "saved"}
            title={bucket === "recent" ? "只看收藏" : "返回最近生成"}
            onClick={() => setBucket(bucket === "recent" ? "saved" : "recent")}
          >
            {bucket === "recent" ? (
              <>
                <Bookmark size={14} />
                收藏
              </>
            ) : (
              <>
                <Clock3 size={14} />
                最近
              </>
            )}
          </button>
          <button type="button" aria-label="管理我的图解" onClick={openLibrary}>
            管理
            <ChevronRight size={14} />
          </button>
        </header>
      ) : (
        <div className="fig-bar">
          <div className="fig-tabs" role="group" aria-label="筛选我的图解">
            {tabs.map(([id, title, Icon]) => (
              <button key={id} type="button" aria-pressed={bucket === id} onClick={() => setBucket(id)}>
                <Icon size={15} />
                {title}
                {counts?.[id] > 0 && <span aria-hidden="true">{counts[id]}</span>}
              </button>
            ))}
          </div>
          {!!items?.length && (
            <div className="fig-tools">
              <button
                type="button"
                ref={manageButton}
                aria-pressed={manage}
                onClick={() => setSelected(manage ? null : new Set())}
              >
                <ListChecks size={16} />
                {manage ? "完成" : "管理"}
              </button>
              <div role="group" className="fig-views" aria-label="图解显示方式">
                <button
                  type="button"
                  aria-label="列表视图"
                  title="列表视图"
                  aria-pressed={!grid}
                  onClick={() => setGrid(false)}
                >
                  <List size={16} />
                </button>
                <button
                  type="button"
                  aria-label="网格视图"
                  title="网格视图"
                  aria-pressed={grid}
                  onClick={() => setGrid(true)}
                >
                  <Grid2X2 size={15} />
                </button>
              </div>
            </div>
          )}
        </div>
      )}
      {trash && !compact && (
        <p className="fig-policy">移入回收站只影响图解库。原对话、画布和测量记录都会保留。</p>
      )}
      {manage && !!items?.length && (
        <div className="fig-batch">
          <label>
            <input
              type="checkbox"
              disabled={pending}
              checked={chosen.length === items.length}
              ref={(node) => {
                if (node) node.indeterminate = chosen.length > 0 && chosen.length < items.length;
              }}
              onChange={(event) => setSelected(new Set(event.target.checked ? items.map((i) => i.id) : []))}
            />
            全选本页
          </label>
          <span role="status">已选 {chosen.length} 项</span>
          {trash && (
            <button type="button" disabled={pending || !chosen.length} onClick={() => save("restore", chosen)}>
              <RotateCcw size={14} />
              恢复
            </button>
          )}
          <button
            type="button"
            className="fig-trash"
            disabled={pending || !chosen.length}
            onClick={() => (trash ? open("purge", chosen) : save("trash", chosen))}
          >
            <Trash2 size={14} />
            {trash ? "彻底删除" : "移入回收站"}
          </button>
        </div>
      )}
      {error ? (
        <p className="fig-feedback" role="alert">
          {error}
          <button type="button" onClick={reload}>
            重试
          </button>
        </p>
      ) : !items ? (
        <p role="status" className="fig-feedback">
          <LoaderCircle size={15} className="study-spin" />
          正在读取图解…
        </p>
      ) : !items.length ? (
        <Empty
          {...{ query, bucket, clear, compact, discover, counts }}
          recent={() => setBucket("recent")}
          viewTrash={() => setBucket("trash")}
        />
      ) : (
        <>
          <div className="fig-entries">
            {items.map((item) => (
              <Entry
                key={item.id}
                {...{ item, compact, bucket, manage, resume, save, open }}
                busy={pending}
                checked={selected?.has(item.id)}
                toggle={() =>
                  setSelected((old) => {
                    const next = new Set(old);
                    if (next.has(item.id)) next.delete(item.id);
                    else next.add(item.id);
                    return next;
                  })
                }
              />
            ))}
          </div>
          {compact && data.more && (
            <button className="fig-all" type="button" onClick={openLibrary}>
              查看全部图解
              <ChevronRight size={14} />
            </button>
          )}
          {!compact && (page > 0 || data.more) && (
            <nav className="fig-pages" aria-label="图解翻页">
              <button type="button" disabled={!page} onClick={() => move(page - 1)}>
                <ChevronLeft size={15} />
                上一页
              </button>
              <span>第 {page + 1} 页</span>
              <button type="button" disabled={!data.more} onClick={() => move(page + 1)}>
                下一页
                <ChevronRight size={15} />
              </button>
            </nav>
          )}
        </>
      )}
      {modal && <Confirmation {...{ modal, save, failure }} close={() => setModal(null)} busy={pending} />}
      {undo && (
        <UndoNotice
          key={undo[0].removed}
          undo={undo}
          busy={pending}
          restore={() => save("restore", undo)}
          dismiss={() => setUndo(null)}
        />
      )}
    </section>
  );
}
