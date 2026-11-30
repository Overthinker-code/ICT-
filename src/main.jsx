import React, { useEffect, useState, useRef } from "react";
import { createRoot } from "react-dom/client";
import {
  PanelsTopLeft,
  Blocks,
  UserRound,
  PanelLeftClose,
  PanelLeftOpen,
  SquarePen,
  Plus,
  Folder,
  ArrowUp,
  ChevronRight,
  MessageSquare,
  FolderInput,
  Pencil,
  Box,
  ArrowUpRight,
  CornerDownLeft,
  SlidersHorizontal,
} from "lucide-react";
import { api } from "./api.js";
import { brand } from "./brand.js";
import CanvasPane from "./CanvasPane.jsx";
import { Dialog } from "./Dialogs.jsx";
import { Profile, Tools } from "./Personal.jsx";
const Answer = React.lazy(() => import("./Answer.jsx"));
import "./style.css";

const sections = { home: "学习空间", tools: "工具中心", profile: "个人主页" };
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
      <p>{item.prompt}</p>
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
    [dialog, setDialog] = useState(null),
    [collapsed, setCollapsed] = useState(false),
    [mobile, setMobile] = useState(false),
    [toast, setToast] = useState("");
  const epoch = useRef(0),
    identity = useRef(0),
    tail = useRef(null),
    input = useRef(null),
    timer = useRef(null);
  const notify = (m) => {
    setToast(m);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setToast(""), 4200);
  };
  useEffect(() => {
    document.title = brand + " · 学习空间";
    api("boot")
      .then(setState)
      .catch((e) => setFatal(e.message));
    return () => clearTimeout(timer.current);
  }, []);
  useEffect(() => {
    tail.current?.scrollIntoView({ block: "nearest" });
  }, [messages, busy]);
  function reset(v = "home", p = null) {
    epoch.current++;
    setBusy(false);
    setView(v);
    setProject(p);
    setChat(null);
    setMessages([]);
    setQuery("");
    setOpen(null);
    setMobile(false);
  }
  function navigate(v) {
    reset(v);
    if (v === "profile" || v === "tools") {
      const seq = identity.current;
      api("boot")
        .then((s) => seq === identity.current && setState(s))
        .catch((e) => notify(e.message));
    }
  }
  async function history(c) {
    reset("home", c.project);
    const seq = epoch.current;
    setChat(c.id);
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
    const text = query.trim();
    if (!text || busy) return;
    const seq = epoch.current,
      who = identity.current,
      previous = messages;
    setBusy(true);
    setQuery("");
    setMessages([...messages, { role: "user", body: text }]);
    try {
      const r = await api("chat", "POST", { query: text, chat, project });
      if (identity.current !== who) return;
      if (epoch.current !== seq) {
        const latest = await api("boot");
        if (identity.current === who) setState(latest);
        return;
      }
      setState(r.state);
      setChat(r.id);
      setMessages(r.messages);
      if (r.active) setOpen(r.active);
    } catch (e) {
      if (epoch.current === seq) {
        setMessages(previous);
        setQuery(text);
        notify(e.message);
      }
    } finally {
      if (epoch.current === seq) setBusy(false);
    }
  }
  async function mutate(url, method, data) {
    try {
      const s = await api(url, method, data);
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
    if (kind === "move") setProject(target);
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
  const composer = (
    <form className="composer" onSubmit={send}>
      <textarea
        ref={input}
        placeholder={
          current ? "在这个课题中提问…" : "提出问题，或描述你想探索的现象…"
        }
        aria-label="学习问题"
        maxLength={3000}
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        onKeyDown={(e) => {
          if (
            e.key === "Enter" &&
            !e.shiftKey &&
            !e.nativeEvent.isComposing &&
            e.keyCode !== 229
          ) {
            e.preventDefault();
            send();
          }
        }}
      />
      <div className="composerbar">
        <button
          type="button"
          className="chip"
          onClick={() => navigate("tools")}
        >
          <SlidersHorizontal size={14} />
          工具
          {state.tools.some((t) => t.installed) && (
            <small>{state.tools.filter((t) => t.installed).length}</small>
          )}
        </button>
        <div className="sendright">
          <span>
            <CornerDownLeft size={12} /> 发送
          </span>
          <button
            type="submit"
            className="send"
            disabled={busy || !query.trim()}
            aria-label="发送问题"
          >
            <ArrowUp size={19} />
          </button>
        </div>
      </div>
    </form>
  );
  function historyItem(c) {
    return (
      <button
        key={c.id}
        className={chat === c.id ? "chosen" : ""}
        onClick={() => history(c)}
      >
        <MessageSquare size={13} />
        {c.title}
      </button>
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
        <div className="history">
          <div className="sidelabel">
            课题
            <button
              className="icon add"
              title="新建课题"
              aria-label="新建课题"
              onClick={() => setDialog({ type: "create" })}
            >
              <Plus size={14} />
            </button>
          </div>
          {state.projects.map((p) => (
            <button
              key={p.id}
              onClick={() => reset("home", p.id)}
              className={view === "home" && project === p.id ? "chosen" : ""}
            >
              <Folder size={14} />
              {p.name}
            </button>
          ))}
          {!state.projects.length && (
            <button
              className="first-project"
              onClick={() => setDialog({ type: "create" })}
            >
              <Folder size={14} />
              创建第一个课题
            </button>
          )}
          <div className="sidelabel recent-label">普通对话</div>
          {state.chats.filter((c) => !c.project).map(historyItem)}
          {!state.chats.some((c) => !c.project) && (
            <small>新对话会出现在这里</small>
          )}
        </div>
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
                <b>{current?.name || "普通对话"}</b>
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
                    {chat && (
                      <button
                        disabled={busy}
                        title="整理对话"
                        aria-label="整理对话"
                        className="chip"
                        onClick={() =>
                          setDialog({ type: "move", id: chat, project })
                        }
                      >
                        <FolderInput size={15} />
                        归类
                      </button>
                    )}
                  </div>
                  <div className="thread">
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
                        <React.Suspense fallback={<p>{m.body}</p>}>
                          {m.role === "assistant" ? (
                            <Answer text={m.body} />
                          ) : (
                            <p>{m.body}</p>
                          )}
                        </React.Suspense>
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
                    {busy && <small role="status">正在处理…</small>}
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
                          .filter((c) => c.project === project)
                          .map(historyItem)}
                        {!state.chats.some((c) => c.project === project) && (
                          <small>在上方提问，或将已有对话移入这个课题。</small>
                        )}
                      </div>
                    )}
                  </div>
                </section>
              ))}
            {view === "tools" && <Tools tools={state.tools} mutate={mutate} />}
            {view === "profile" && (
              <Profile
                state={state}
                mutate={mutate}
                auth={() => setDialog({ type: "auth" })}
                logout={logout}
                review={(a) => {
                  reset();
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
              auto={state.user.auto}
              close={() => setOpen(null)}
            />
          )}
        </div>
      </main>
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
