import React, { useEffect, useState, useRef } from "react";
import { createRoot } from "react-dom/client";
import {
  Library,
  Wrench,
  Paperclip,
  PanelsTopLeft,
  Blocks,
  UserRound,
  PanelLeftClose,
  PanelLeftOpen,
  SquarePen,
  Plus,
  Folder,
  ArrowUp,
  RotateCcw,
  ChevronRight,
  MessageSquare,
  Pencil,
  Box,
  ArrowUpRight,
  Copy,
  Pin,
} from "lucide-react";
import { api, streamChat } from "./api.js";
import { brand } from "./brand.js";
import ComposerActions from "./ComposerActions.jsx";
import CanvasPane from "./CanvasPane.jsx";
import { Dialog } from "./Dialogs.jsx";
import { useDraft, forgetDraft } from "./drafts.js";
import WorkspaceNav from "./WorkspaceNav.jsx";
import { SettingsPage, ToolCenter } from "./WorkspacePages.jsx";
import {
  useQueue,
  FileQueue,
  SourceViewer,
  LibraryPanel,
} from "./Materials.jsx";
import { Profile } from "./Personal.jsx";
const Answer = React.lazy(() => import("./Answer.jsx"));
import "./style.css";
import "./workspace.css";
import TurnActivity, { applyTurnEvent } from "./TurnActivity.jsx";

const sections = {
  settings: "设置",
  home: "学习空间",
  tools: "工具中心",
  profile: "个人主页",
};
function Mark({ large = false }) {
  return (
    <span className={large ? "glyph hero-mark" : "glyph"} aria-hidden="true">
      <svg viewBox="0 0 56 56" fill="none">
        <g stroke="currentColor" strokeWidth="2.1" strokeLinejoin="round">
          <path d="M6 33 23 12 38 17 21 38z" />
          <path d="m13 37 17-21 15 5-17 21z" />
          <path d="m20 41 17-21 15 5-17 21z" />
        </g>
      </svg>
    </span>
  );
}
function Exercise({ item, onSubmit }) {
  const [value, setValue] = useState(""),
    [result, setResult] = useState(null),
    [busy, setBusy] = useState(false);
  const done = item.submitted != null || result;
  return (
    <form
      className="quiz"
      id={"exercise-" + item.id}
      tabIndex={-1}
      onSubmit={async (e) => {
        e.preventDefault();
        if (!value.trim() || busy) return;
        setBusy(true);
        try {
          setResult(await onSubmit(item.id, value));
        } finally {
          setBusy(false);
        }
      }}
    >
      <b>随堂练习</b>
      <React.Suspense fallback={<p>{item.prompt}</p>}>
        <Answer text={item.prompt} />
      </React.Suspense>
      {done ? (
        <small>
          {(result ? result.correct : item.correct)
            ? "回答正确"
            : "这道题已经收进错题记录"}
          {result && !result.correct ? " · 参考答案 " + result.gold : ""}
        </small>
      ) : (
        <div>
          <input
            required
            maxLength={200}
            aria-label="练习答案"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            placeholder="输入答案"
          />
          <button disabled={busy} className="chip">
            提交
          </button>
        </div>
      )}
    </form>
  );
}
function Recall({ refs, memories }) {
  const records = (refs || []).flatMap((ref) => {
    const current = memories.find((m) => m.key === (ref.key || ref));
    return current
      ? [{ current, newer: ref.updated && ref.updated !== current.updated }]
      : [];
  });
  if (!records.length) return null;
  return (
    <details className="tool-trace">
      <summary>本次参考的学习记忆</summary>
      {records.map(({ current, newer }) => (
        <small key={current.key}>
          {newer
            ? "这条记忆已更新，当前为「" + current.value + "」"
            : current.value}{" "}
          · {current.source}
        </small>
      ))}
    </details>
  );
}
function App() {
  const [state, setState] = useState(null),
    [fatal, setFatal] = useState(""),
    [view, setView] = useState("home"),
    [project, setProject] = useState(null),
    [chat, setChat] = useState(null),
    [messages, setMessages] = useState([]),
    [open, setOpen] = useState(null),
    [query, setQuery] = useState(""),
    [busy, setBusy] = useState(false),
    [effort, setEffort] = useState("none"),
    [reviewOrigin, setReviewOrigin] = useState(null),
    [useMemory, setUseMemory] = useState(true),
    [dialog, setDialog] = useState(null),
    [collapsed, setCollapsed] = useState(false),
    [mobile, setMobile] = useState(false),
    [toast, setToast] = useState("");
  const [live, setLive] = useState(null);
  const controller = useRef(null);
  const epoch = useRef(0),
    identity = useRef(0),
    tail = useRef(null),
    input = useRef(null),
    timer = useRef(null);
  const focusExercise = useRef(null);
  const followTail = useRef(true);
  useEffect(() => {
    if (live && followTail.current)
      tail.current?.scrollIntoView({ block: "nearest" });
  }, [live]);
  const notify = (m) => {
    setToast(m);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setToast(""), 4200);
  };
  const queue = useQueue(notify);
  const [docs, setDocs] = useState([]),
    [library, setLibrary] = useState(false),
    [source, setSource] = useState(null),
    [exclude, setExclude] = useState([]),
    [saving, setSaving] = useState(""),
    [toolScope, setToolScope] = useState(null),
    [profileTab, setProfileTab] = useState(0),
    [sample, setSample] = useState(null),
    [drag, setDrag] = useState(false);
  const draftKey = state?.accountKey
    ? state.accountKey + "/" + (chat || "new:" + (project || "home"))
    : null;
  const draftPolicy = JSON.stringify({
    exclude,
    saving,
    useMemory,
    effort,
    toolScope,
  });
  useDraft(draftKey, query, queue, setQuery, notify, draftPolicy, (policy) => {
    const p = JSON.parse(policy);
    setExclude(p.exclude ?? []);
    setSaving(p.saving ?? "");
    setUseMemory(p.useMemory !== false);
    setToolScope(p.toolScope ?? null);
    setEffort(state?.supportsEffort ? p.effort || "none" : "none");
  });
  const [trashVisit, setTrashVisit] = useState(0);
  const dragDepth = useRef(0);
  const currentProject = useRef(project);
  currentProject.current = project;
  async function refreshLibrary() {
    if (!project) {
      setDocs([]);
      return;
    }
    try {
      const docs = await api("projects/" + project + "/materials");
      if (currentProject.current === project) setDocs(docs);
    } catch (e) {
      if (currentProject.current === project) notify(e.message);
    }
  }
  useEffect(() => {
    setDocs([]);
    void refreshLibrary();
  }, [project]);
  useEffect(() => {
    document.documentElement.dataset.reduceMotion = state?.preferences
      .reduceMotion
      ? "true"
      : "false";
  }, [state?.preferences.reduceMotion]);
  const scopeSave = useRef(Promise.resolve());
  function toggleTool(id) {
    const ids =
      toolScope ?? state.tools.filter((t) => t.installed).map((t) => t.id);
    const next = ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id];
    setToolScope(next);
    if (chat) {
      const who = identity.current;
      scopeSave.current = scopeSave.current.then(async () => {
        if (who !== identity.current) return;
        try {
          const r = await api("chats/" + chat, "PATCH", { tools: next });
          if (who === identity.current) setState(r);
        } catch (e) {
          if (who === identity.current) notify(e.message);
        }
      });
    }
  }
  useEffect(() => {
    document.title = brand + " · 学习空间";
    api("boot")
      .then((s) => {
        setState(s);
        setEffort(s.supportsEffort ? s.preferences.effort : "none");
      })
      .catch((e) => setFatal(e.message));
    return () => clearTimeout(timer.current);
  }, []);
  useEffect(() => {
    const target =
      focusExercise.current &&
      document.getElementById("exercise-" + focusExercise.current);
    if (target) {
      target.scrollIntoView({ block: "center" });
      target.focus({ preventScroll: true });
      focusExercise.current = null;
    } else if (!focusExercise.current)
      tail.current?.scrollIntoView({ block: "nearest" });
  }, [messages, busy]);
  function reset(v = "home", p = null) {
    epoch.current++;
    focusExercise.current = null;
    setReviewOrigin(null);
    setLive(null);
    controller.current = null;
    setBusy(false);
    setView(v);
    setProject(p);
    setChat(null);
    setMessages([]);
    setEffort(state?.supportsEffort ? state.preferences.effort : "none");
    queue.clear();
    setSaving("");
    setExclude([]);
    setToolScope(null);
    setSource(null);
    setLibrary(false);
    setSample(null);
    setDrag(false);
    dragDepth.current = 0;
    setUseMemory(true);
    setQuery("");
    setOpen(null);
    setMobile(false);
  }
  function navigate(v) {
    setView(v);
    setMobile(false);
    setOpen(null);
    setSample(null);
    if (v === "profile" || v === "tools") {
      const seq = identity.current;
      api("boot")
        .then((s) => seq === identity.current && setState(s))
        .catch((e) => notify(e.message));
    }
  }
  async function history(c, exerciseId = null) {
    reset("home", c.project);
    focusExercise.current = exerciseId;
    const seq = epoch.current;
    setChat(c.id);
    setToolScope(c.tool_scope ? JSON.parse(c.tool_scope) : null);
    setEffort(state.supportsEffort ? c.effort || "none" : "none");
    setBusy(true);
    try {
      const rows = await api("chats/" + c.id);
      if (epoch.current === seq) setMessages(rows);
    } catch (e) {
      if (epoch.current === seq) notify(e.message);
    } finally {
      if (epoch.current === seq) setBusy(false);
    }
  }
  async function send(e) {
    e?.preventDefault();
    const text = query.trim() || (queue.items.length ? "请根据附件讲解。" : "");
    if (!text || busy || queue.items.some((f) => !f.doc)) return;
    const policy = saving || state.preferences.saving;
    if (project && queue.items.length && policy === "ask") {
      notify("请选择附件归入方式");
      return;
    }

    const seq = epoch.current,
      who = identity.current,
      previous = messages;
    const ctrl = new AbortController();
    const buffered = [];
    let paint = 0;
    function flushEvents() {
      paint = 0;
      const events = buffered.splice(0);
      if (epoch.current === seq)
        setLive((v) => events.reduce(applyTurnEvent, v));
    }
    controller.current = ctrl;
    setLive({ label: "正在连接", text: "", tools: [] });
    setBusy(true);
    setMessages([
      ...messages,
      { role: "user", body: text, files: queue.items.map((i) => i.doc) },
    ]);
    try {
      await scopeSave.current;
      const r = await streamChat(
        {
          query: text,
          chat,
          project,
          effort,
          useMemory,
          reviewOf: reviewOrigin?.id,
          files: queue.items.map((f) => f.doc.id),
          saving: policy,
          exclude,
          tools: toolScope,
        },
        (e) => {
          if (epoch.current !== seq) return;
          buffered.push(e);
          if (!paint) paint = requestAnimationFrame(flushEvents);
        },
        ctrl.signal,
      );
      if (identity.current !== who) return;
      if (epoch.current !== seq) {
        const latest = await api("boot");
        if (identity.current === who) setState(latest);
        return;
      }
      setState(r.state);
      void forgetDraft(draftKey);
      setQuery("");
      setChat(r.id);
      queue.clear();
      setSaving("");
      setExclude([]);
      void refreshLibrary();
      setReviewOrigin(null);
      setUseMemory(true);
      setMessages(r.messages);
      if (r.active) setOpen(r.active);
    } catch (e) {
      if (epoch.current === seq) {
        setMessages(previous);
        setQuery(text);
        notify(
          ctrl.signal.aborted ? "已停止生成，问题已放回输入框" : e.message,
        );
      }
    } finally {
      if (paint) cancelAnimationFrame(paint);
      if (epoch.current === seq) {
        setBusy(false);
        setLive(null);
        controller.current = null;
      }
    }
  }
  async function mutate(url, method, data) {
    const who = identity.current;
    try {
      const s = await api(url, method, data);
      if (who !== identity.current) return false;
      setState(s);
      return true;
    } catch (e) {
      notify(e.message);
      return false;
    }
  }
  function resolve(kind, result, target) {
    setDialog(null);
    if (kind === "create") {
      setState(result.state);
      reset("home", result.id);
      return;
    }
    if (kind === "auth") {
      identity.current++;
      reset("profile");
    }
    if (kind === "move" && dialog.id === chat) setProject(target);
    setState(result);
  }
  async function logout() {
    try {
      const s = await api("logout", "POST");
      identity.current++;
      reset();
      setState(s);
    } catch (e) {
      notify(e.message);
    }
  }
  if (!state)
    return (
      <main className="loading">
        <Mark large />
        {fatal ? (
          <button onClick={() => location.reload()}>{fatal} · 重试</button>
        ) : (
          "正在打开学习空间…"
        )}
      </main>
    );
  const current = state.projects.find((p) => p.id === project),
    thread = state.chats.find((c) => c.id === chat);
  const sources = new Map(
    messages.flatMap((m) =>
      (m.files || []).map((f) => [f.id, { ...f, chatOnly: true }]),
    ),
  );
  for (const doc of docs) sources.set(doc.id, doc);
  const composer = (
    <form
      className={"composer" + (drag ? " dragging" : "")}
      onSubmit={send}
      onDragEnter={(e) => {
        if (e.dataTransfer.types.includes("Files")) {
          e.preventDefault();
          dragDepth.current++;
          setDrag(true);
        }
      }}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes("Files")) {
          e.preventDefault();
          e.dataTransfer.dropEffect = "copy";
        }
      }}
      onDragLeave={(e) => {
        if (dragDepth.current > 0 && --dragDepth.current === 0) setDrag(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        dragDepth.current = 0;
        setDrag(false);
        if (!busy) queue.add(e.dataTransfer.files);
      }}
      onPaste={(e) => {
        if (e.clipboardData.files.length && !busy) {
          e.preventDefault();
          queue.add(e.clipboardData.files);
        }
      }}
    >
      {drag && (
        <div className="drop-layer">
          <Paperclip size={22} />
          松开以添加附件
        </div>
      )}
      <div className="composer-context">
        {(current || sources.size > 0) && (
          <button type="button" onClick={() => setLibrary(true)}>
            <Library size={13} />
            {current ? current.name + " · 资料" : "本轮来源"} {sources.size}
          </button>
        )}
        {state.tools.some((t) => t.installed) && (
          <details>
            <summary>
              <Wrench size={12} />
              工具{" "}
              {
                state.tools.filter(
                  (t) =>
                    t.installed &&
                    (toolScope === null || toolScope.includes(t.id)),
                ).length
              }
            </summary>
            <div>
              {state.tools
                .filter((t) => t.installed)
                .map((t) => (
                  <label key={t.id}>
                    <input
                      type="checkbox"
                      checked={toolScope === null || toolScope.includes(t.id)}
                      onChange={() => toggleTool(t.id)}
                    />
                    {t.title}
                  </label>
                ))}
            </div>
          </details>
        )}
      </div>
      <FileQueue
        queue={queue}
        preview={setSource}
        busy={busy}
        exclude={exclude}
        toggle={(id) =>
          setExclude((v) =>
            v.includes(id) ? v.filter((x) => x !== id) : [...v, id],
          )
        }
      />
      {queue.items.length > 0 && project && (
        <label className="save-policy">
          附件归属
          <select
            aria-label="本轮附件归属"
            value={saving || state.preferences.saving}
            onChange={(e) => setSaving(e.target.value)}
          >
            <option value="ask">请选择</option>
            <option value="auto">存入课题</option>
            <option value="chat">仅本对话</option>
          </select>
        </label>
      )}
      {reviewOrigin && (
        <div className="review-context">
          <RotateCcw size={14} />
          错题变式 · {reviewOrigin.topic}
          {reviewOrigin.note && state.user.auto && useMemory
            ? " · 参考错因笔记"
            : ""}
          <button
            type="button"
            aria-label="取消关联原题"
            onClick={() => setReviewOrigin(null)}
          >
            ×
          </button>
        </div>
      )}
      {!useMemory && <small className="memory-off">本轮停用自动记忆</small>}
      <textarea
        ref={input}
        placeholder={
          current ? "在这个课题中提问…" : "提出问题，或描述你想探索的现象…"
        }
        readOnly={busy}
        aria-label="学习问题"
        maxLength={3000}
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        onKeyDown={(e) => {
          if (
            e.key === "Enter" &&
            !e.shiftKey &&
            (state.preferences.shortcut === "enter" ||
              e.metaKey ||
              e.ctrlKey) &&
            !e.nativeEvent.isComposing &&
            e.keyCode !== 229
          ) {
            e.preventDefault();
            send();
          }
        }}
      />
      <div className="composerbar">
        <ComposerActions
          supports={state.supportsEffort}
          model={
            state.model === "deepseek-v4.1-flash-1017"
              ? "DeepSeek Flash"
              : state.model
          }
          runtime={state.runtime}
          effort={effort}
          onEffort={setEffort}
          tools={state.tools}
          mutate={mutate}
          busy={busy}
          useMemory={useMemory}
          onMemory={setUseMemory}
          onFiles={queue.add}
          toolScope={toolScope}
          onTools={toggleTool}
          notify={notify}
          onPractice={() => {
            setQuery(
              (v) =>
                (v ? v + "\n" : "") +
                "请出一道可评分的自测题，等我作答后再解释。",
            );
            input.current?.focus();
          }}
        />
        <div className="sendright">
          {busy && controller.current ? (
            <button
              type="button"
              className="send"
              aria-label="停止生成"
              key="stop"
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                controller.current?.abort();
              }}
            >
              ■
            </button>
          ) : (
            <button
              key="send"
              type="submit"
              className="send"
              disabled={
                busy ||
                queue.items.some((i) => !i.doc) ||
                (!query.trim() && !queue.items.length)
              }
              aria-label="发送问题"
            >
              <ArrowUp size={19} />
            </button>
          )}
        </div>
      </div>
    </form>
  );
  function historyItem(c) {
    return (
      <div
        className={"thread-row" + (c.id === chat ? " selected" : "")}
        key={c.id}
      >
        <button
          className="thread-link"
          title={c.title}
          onClick={() => history(c)}
        >
          {c.pinned ? <Pin size={13} /> : <MessageSquare size={13} />}
          <span>{c.title}</span>
        </button>
        <button
          className="row-edit"
          aria-label={"重命名 " + c.title}
          onClick={() =>
            setDialog({ type: "chatname", id: c.id, name: c.title })
          }
        >
          <Pencil size={13} />
        </button>
      </div>
    );
  }
  return (
    <div
      className={
        "shell" +
        (collapsed ? " narrow" : "") +
        (mobile ? " mobile-open" : "") +
        (open ? " has-canvas" : "")
      }
    >
      <nav className="rail" aria-label="主要导航">
        <button
          className="rail-brand"
          title={brand}
          aria-label={brand + " 首页"}
          onClick={() => reset()}
        >
          <Mark />
        </button>
        <div className="railitems">
          {[
            ["home", PanelsTopLeft],
            ["tools", Blocks],
            ["profile", UserRound],
          ].map(([v, I]) => (
            <button
              key={v}
              className={view === v ? "on" : ""}
              aria-label={sections[v]}
              title={sections[v]}
              onClick={() => navigate(v)}
            >
              <I size={19} />
            </button>
          ))}
        </div>
        <button
          className="railuser"
          aria-label="账户"
          onClick={() =>
            state.user.name ? navigate("profile") : setDialog({ type: "auth" })
          }
        >
          {state.user.name?.slice(0, 1) || <UserRound size={15} />}
        </button>
      </nav>
      {mobile && (
        <button
          className="scrim"
          aria-label="收起菜单"
          onClick={() => setMobile(false)}
        />
      )}
      <aside className="sidebar">
        <div className="brandrow">
          <div className="brand">
            {brand}
            <i>.</i>
          </div>
          <button
            className="icon collapse"
            aria-label="收起侧栏"
            onClick={() => {
              setCollapsed(true);
              setMobile(false);
            }}
          >
            <PanelLeftClose />
          </button>
        </div>
        <button className="newchat" onClick={() => reset()}>
          <SquarePen size={16} />
          新对话
          <Plus size={14} />
        </button>
        <WorkspaceNav
          {...{
            state,
            project,
            chat,
            reset,
            history,
            mutate,
            notify,
            view,
            trashVisit,
          }}
          update={setState}
          dialog={setDialog}
          openMath={async () => {
            try {
              const response = await fetch("/math/");
              if (!response.ok) throw Error("数学演示室暂时无法打开");
              const html = await response.text();
              setSample({ title: "数学演示室", server: "math", tool: "math_scene", html,
                defaults: { labels: true }, preferenceKeys: ["labels"] });
              setMobile(false);
              setOpen("sample");
            } catch (error) { notify(error.message); }
          }}
          settings={() => navigate("settings")}
        />
        <div className="sidefoot">
          <span className="avatar">
            <UserRound size={15} />
          </span>
          <button
            onClick={() =>
              state.user.name
                ? navigate("profile")
                : setDialog({ type: "auth" })
            }
          >
            {state.user.name || "访客空间"}
            <small>{state.user.name ? "打开个人主页" : "登录 / 注册"}</small>
          </button>
        </div>
      </aside>
      <main className="main">
        <header className="top">
          <div>
            <button
              aria-label="打开侧栏"
              className="icon reveal"
              onClick={() => {
                setCollapsed(false);
                setMobile(window.innerWidth <= 740);
              }}
            >
              <PanelLeftOpen />
            </button>
            <span>{sections[view]}</span>
            {view === "home" && (
              <>
                <ChevronRight size={12} />
                <b>{current?.name || "对话"}</b>
              </>
            )}
          </div>
          <button
            className="status"
            onClick={() => setDialog({ type: "runtime" })}
          >
            <i />
            {state.runtime}
          </button>
        </header>
        <div className="workspace">
          <div className="content">
            {view === "home" &&
              (chat || messages.length || busy ? (
                <section className="chatview">
                  <div className="chat-tools">
                    <strong>{thread?.title || "新对话"}</strong>
                    {current && (
                      <button
                        className="chip"
                        aria-label="打开课题资料库"
                        onClick={() => setLibrary(true)}
                      >
                        <Library size={14} />
                        课题资料
                      </button>
                    )}
                  </div>
                  <div
                    className="thread"
                    onScroll={(e) => {
                      const el = e.currentTarget;
                      followTail.current =
                        el.scrollHeight - el.scrollTop - el.clientHeight < 110;
                    }}
                  >
                    {messages.map((m, i) => (
                      <div
                        key={m.id || "pending" + i}
                        className={"bubble " + m.role}
                      >
                        {m.role === "assistant" && (
                          <div className="assistantname">
                            <Mark />
                            {brand}
                          </div>
                        )}
                        {m.files?.length > 0 && (
                          <div className="sent-files">
                            {m.files.map((f) => (
                              <button key={f.id} onClick={() => setSource(f)}>
                                <Paperclip size={13} />
                                {f.name}
                              </button>
                            ))}
                          </div>
                        )}
                        {m.image && (
                          <img
                            className="question-image"
                            alt="学习者上传的题图"
                            src={m.image}
                          />
                        )}
                        <React.Suspense fallback={<p>{m.body}</p>}>
                          {m.role === "assistant" ? (
                            <Answer
                              text={m.body}
                              citations={m.citations}
                              openSource={setSource}
                            />
                          ) : (
                            <p>{m.body}</p>
                          )}
                        </React.Suspense>
                        {m.role === "assistant" && (
                          <button
                            className="copy-answer"
                            aria-label="复制回答"
                            onClick={async () => {
                              try {
                                await navigator.clipboard.writeText(m.body);
                                notify("已复制回答");
                              } catch {
                                notify("当前浏览器未允许复制");
                              }
                            }}
                          >
                            <Copy size={13} />
                          </button>
                        )}
                        <Recall refs={m.recall} memories={state.memories} />
                        {m.trace?.length > 0 && (
                          <TurnActivity activity={{ tools: m.trace }} />
                        )}
                        {m.artifacts?.map((a) => (
                          <button
                            key={a.id}
                            className="artifact"
                            onClick={() => setOpen(a.id)}
                          >
                            <Box size={15} />
                            {a.title}
                            <ArrowUpRight size={14} />
                          </button>
                        ))}
                        {m.exercises?.map((a) => (
                          <Exercise
                            key={a.id}
                            item={a}
                            onSubmit={async (id, answer) => {
                              try {
                                const r = await api("exercises/" + id, "POST", {
                                  answer,
                                });
                                setState(r.state);
                                return r;
                              } catch (e) {
                                notify(e.message);
                                return null;
                              }
                            }}
                          />
                        ))}
                      </div>
                    ))}
                    {busy && (
                      <div className="live-reply">
                        <TurnActivity activity={live} live />
                        {live?.text && (
                          <React.Suspense
                            fallback={
                              <div className="stream-text">{live.text}</div>
                            }
                          >
                            <Answer text={live.text} streaming />
                          </React.Suspense>
                        )}
                      </div>
                    )}
                    <div ref={tail} />
                  </div>
                  {composer}
                </section>
              ) : (
                <section
                  className={"welcome" + (current ? " project-home" : "")}
                >
                  <div className="hero">
                    {current ? (
                      <>
                        <div className="project-label">
                          <Folder size={16} />
                          课题
                          <button
                            title="重命名课题"
                            aria-label="重命名课题"
                            className="icon"
                            onClick={() =>
                              setDialog({
                                type: "rename",
                                id: project,
                                name: current.name,
                              })
                            }
                          >
                            <Pencil />
                          </button>
                        </div>
                        <h1>{current.name}</h1>
                      </>
                    ) : (
                      <>
                        <Mark large />
                        <h1>有什么想弄懂的？</h1>
                      </>
                    )}
                    {composer}
                    {current && (
                      <div className="project-threads">
                        <h2>课题对话</h2>
                        {state.chats
                          .filter(
                            (c) =>
                              !c.deleted &&
                              !c.archived &&
                              c.project === project,
                          )
                          .map(historyItem)}
                        {!state.chats.some(
                          (c) =>
                            !c.deleted && !c.archived && c.project === project,
                        ) && (
                          <small>在上方提问，或将已有对话移入这个课题。</small>
                        )}
                      </div>
                    )}
                  </div>
                </section>
              ))}
            {view === "settings" && (
              <SettingsPage
                {...{ state, mutate, notify }}
                update={setState}
                manageProject={(id) => {
                  reset("home", id);
                  setLibrary(true);
                }}
                trash={() => {
                  reset();
                  setCollapsed(false);
                  setMobile(window.innerWidth <= 740);
                  setTrashVisit((n) => n + 1);
                }}
                profile={(i) => {
                  setProfileTab(i);
                  navigate("profile");
                }}
              />
            )}
            {view === "tools" && (
              <ToolCenter
                tools={state.tools}
                {...{ mutate, notify }}
                sample={(s) => {
                  setSample(s);
                  setOpen("sample");
                }}
                usePrompt={(t) => {
                  setSample(null);
                  setOpen(null);
                  setView("home");
                  setToolScope((prev) =>
                    prev === null ? null : [...new Set([...prev, t.id])],
                  );
                  setQuery((v) =>
                    v.trim()
                      ? v +
                        "\n请用「" +
                        t.title +
                        "」展示这道题，并保留题设条件。"
                      : chat
                        ? "请用「" + t.title + "」解释刚才的问题。"
                        : t.sample,
                  );
                  requestAnimationFrame(() => input.current?.focus());
                }}
              />
            )}
            {view === "profile" && (
              <Profile
                key={state.user.name || "guest"}
                state={state}
                initialTab={profileTab}
                mutate={mutate}
                resume={history}
                auth={() => setDialog({ type: "auth" })}
                logout={logout}
                review={(a) => {
                  reset("home", a.recycled ? null : a.project || null);
                  setReviewOrigin(a);
                  setQuery(
                    "我上次在「" +
                      a.topic +
                      "」答错了这道题：" +
                      a.prompt +
                      "。请出一道条件不同的变式，等我作答后再讲解。",
                  );
                  setTimeout(() => input.current?.focus(), 0);
                }}
              />
            )}
          </div>
          {open && (
            <CanvasPane
              key={open}
              id={open}
              sample={open === "sample" ? sample : null}
              auto={state.user.auto}
              close={() => setOpen(null)}
            />
          )}
        </div>
      </main>
      {library && (
        <LibraryPanel
          {...{ project, exclude, setExclude, notify }}
          docs={[...sources.values()]}
          refresh={refreshLibrary}
          close={() => setLibrary(false)}
          preview={setSource}
        />
      )}
      {source && (
        <SourceViewer
          key={source.id}
          source={source}
          close={() => setSource(null)}
        />
      )}
      {dialog && (
        <Dialog
          key={dialog.type}
          dialog={dialog}
          state={state}
          close={() => setDialog(null)}
          onResult={resolve}
        />
      )}
      {toast && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}
    </div>
  );
}
createRoot(document.getElementById("root")).render(<App />);
