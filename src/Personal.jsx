import {ExperimentHistory} from "./LabCheck.jsx";
import React, { useEffect, useRef, useState } from "react";
import {
  BookOpenText,
  CalendarDays,
  Brain,
  Check,
  FileText,
  FileUp,
  FileDown,
  GraduationCap,
  LayoutDashboard,
  LogIn,
  LogOut,
  Plus,
  Settings,
  SlidersHorizontal,
  Undo2,
  UserRound,
  X,
} from "lucide-react";
import MistakeBook from "./MistakeBook.jsx";
import MemorySpace from "./MemorySpace.jsx";
import LearningPath from "./LearningPath.jsx";
import StudyHome from "./StudyHome.jsx";
import Answer from "./AnswerView.jsx";
import "./study-experience.css";
import "./profile-dashboard.css";

const tabs = [
  [3, "学习概览", LayoutDashboard],
  [4, "学习计划", CalendarDays],
  [1, "个人错题本", BookOpenText],
  [0, "学习记忆", Brain],
  [2, "学习指令", SlidersHorizontal],
];
const examples = [
  ["数学推导", "解释数学题时，先说清定义域和所求量，再给出推导，并用图或一个边界值核对结论。"],
  ["物理建模", "讲物理时请标出研究对象、运动阶段与单位，区分题给量、演示参数和测量结果。"],
  ["先给提示", "解题时先给我一个提示，等我作答后再讲下一步。"],
  ["先预测再验证", "做实验时先让我预测改变参数的结果，再用实际读数和我的预测对照。"],
  ["讲清易错点", "遇到错误时，指出我从哪一步开始出错，再给一个反例。"],
];
const limit = 2000;
const appendLine = (text, line) => (text.trim() ? text.trimEnd() + "\n" + line : line);

function AccountHeader({ user, projects, auth, logout, openSettings, personalize }) {
  return (
    <header className="accountrow account-banner">
      <span className="avatar big" aria-hidden="true">
        {user.name ? Array.from(user.name)[0] : <UserRound size={25} strokeWidth={1.75} />}
      </span>
      <div className="account-name">
        <h1 title={user.name || "访客空间"}>{user.name || "访客空间"}</h1>
        <small>
          {user.name ? "个人学习账号" : "注册后可保留当前的对话与学习记录"}
          {projects > 0 && " · " + projects + " 个课题"}
        </small>
      </div>
      <div className="account-actions">
        <button
          className="account-background"
          onClick={personalize}
          title="编辑学习背景"
          aria-label="编辑学习背景"
        >
          <GraduationCap size={16} />
          学习背景
        </button>
        {openSettings && (
          <button className="account-config" aria-label="打开设置" title="设置" onClick={openSettings}>
            <Settings size={17} />
          </button>
        )}
        <button onClick={user.name ? logout : auth} className={user.name ? "account-out" : "account-in"}>
          {user.name ? <LogOut size={15} /> : <LogIn size={15} />}
          {user.name ? "退出账号" : "登录 / 注册"}
        </button>
      </div>
    </header>
  );
}

function ProfileNavigation({ tab, select, memories, pending, unsaved }) {
  function move(e) {
    const index = tabs.findIndex(([i]) => i === tab);
    const n = tabs.length;
    const next = { ArrowLeft: (index + n - 1) % n, ArrowRight: (index + 1) % n, Home: 0, End: n - 1 }[e.key];
    if (typeof next !== "number") return;
    e.preventDefault();
    e.currentTarget.children[next].focus();
    select(tabs[next][0]);
  }
  return (
    <div className="tabs study-tabs profile-nav" aria-label="学习记录和偏好" role="group" onKeyDown={move}>
      {tabs.map(([i, t, Icon]) => (
        <button
          key={i}
          aria-label={t}
          aria-pressed={tab === i}
          className={tab === i ? "selected" : ""}
          onClick={() => select(i)}
        >
          <Icon size={16} strokeWidth={1.7} />
          <b>{t}</b>
          {i === 0 && memories > 0 && <span title="已记录">{memories}</span>}
          {i === 1 && pending > 0 && <span title="待复习">{pending}</span>}
          {i === 2 && unsaved && <i aria-label="未保存的草稿" title="未保存的草稿" />}
        </button>
      ))}
    </div>
  );
}

// A background statement is ordinary, editable instruction text. Nothing
// derived from the login name or from the learner's answers is added silently.
function BackgroundForm({ insert, close, remaining, writing }) {
  const [stage, setStage] = useState(""),
    [topic, setTopic] = useState(""),
    [name, setName] = useState("");
  const sentence = [
    name.trim() && "请叫我" + name.trim() + "。",
    stage && "我目前处在" + stage + "阶段。",
    topic.trim() && "我最近在学" + topic.trim() + "。",
  ]
    .filter(Boolean)
    .join("");
  return (
    <form
      className="rule-background"
      onSubmit={(e) => {
        e.preventDefault();
        if (sentence && sentence.length <= remaining) insert(sentence);
      }}
    >
      <header>
        <h3>补充学习背景</h3>
        <button type="button" aria-label="关闭学习背景" onClick={close}>
          <X size={16} />
        </button>
      </header>
      <div>
        <label>
          希望怎么称呼你
          <input
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={20}
            placeholder="选填，例如小林"
          />
        </label>
        <label>
          学习阶段
          <select value={stage} onChange={(e) => setStage(e.target.value)}>
            <option value="">暂不设置</option>
            {["小学", "初中", "高中", "大学", "研究生", "在职学习", "自主学习"].map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
        </label>
        <label>
          最近在学
          <input
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            maxLength={60}
            placeholder="例如微积分、Python"
          />
        </label>
      </div>
      <footer>
        <small>
          {sentence.length > remaining
            ? "已超出指令长度，请缩短文字。"
            : "写入学习指令草稿，保存后生效。不会修改登录名。"}
        </small>
        <button className="primary" disabled={writing || !sentence || sentence.length > remaining}>
          写入草稿
        </button>
      </footer>
    </form>
  );
}

function InstructionSheet({
  background,
  setBackground,
  text,
  change,
  writing,
  setWriting,
  feedback,
  setFeedback,
  dirty,
  save,
  reset,
}) {
  const file = useRef(null),
    editor = useRef(null);
  const [preview, show] = useState(false);
  const [stagedFile, setStagedFile] = useState(null);
  const free = limit - appendLine(text, "").length;
  function insert(line) {
    const value = appendLine(text, line);
    if (value.length > limit) return;
    change(value);
    setBackground(false);
    show(false);
    setFeedback("已添加到草稿，保存后生效");
    requestAnimationFrame(() => {
      const el = editor.current;
      el?.focus();
      el?.setSelectionRange(value.length, value.length);
    });
  }
  function importText(value) {
    change(value);
    show(false);
    setStagedFile(null);
    setFeedback("已导入草稿，保存后生效");
  }
  async function readFile(e) {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    setWriting(true);
    try {
      if (f.size > 10000 || !/[.](md|markdown|txt)$/i.test(f.name))
        throw Error("请选择不超过 2000 字的 Markdown 或文本文件");
      const body = (await f.text()).replace(/\r\n?/g, "\n");
      if (!body.trim()) throw Error("文件里没有可导入的文字");
      if (body.length > limit) throw Error("指令最多 2000 字");
      if (text.trim() && text !== body) setStagedFile({ body, name: f.name });
      else importText(body);
    } catch (err) {
      setFeedback(err.message);
    } finally {
      setWriting(false);
    }
  }
  function download() {
    const url = URL.createObjectURL(new Blob([text], { type: "text/markdown;charset=utf-8" }));
    const a = document.createElement("a");
    a.download = "绘语-学习指令.md";
    a.href = url;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return (
    <section className="instruction-sheet profile-instructions">
      <div className="rule-editor">
        <header>
          <h2>我的学习指令</h2>
          <button aria-expanded={background} onClick={() => setBackground(!background)}>
            <GraduationCap size={16} />
            学习背景
          </button>
        </header>
        <p>告诉绘语你在学什么、希望怎么讲。保存后从下一次提问起生效，暂停自动学习记忆也不影响这些要求。</p>
        {background && (
          <BackgroundForm
            insert={insert}
            close={() => setBackground(false)}
            remaining={free}
            writing={writing}
          />
        )}
        <section className="rule-paper">
          <div className="editor-nav">
            <label htmlFor={preview ? undefined : "learn-rules"}>长期讲解要求</label>
            {dirty && <small>未保存</small>}
            <button aria-pressed={preview} disabled={!preview && !text.trim()} onClick={() => show(!preview)}>
              <FileText size={14} />
              {preview ? "继续编辑" : "预览排版"}
            </button>
          </div>
          {preview ? (
            <section className="rule-preview" aria-label="学习指令预览">
              <Answer text={text} />
            </section>
          ) : (
            <textarea
              id="learn-rules"
              ref={editor}
              rows={9}
              maxLength={limit}
              value={text}
              disabled={writing}
              onKeyDown={(e) => {
                if (
                  (e.metaKey || e.ctrlKey) &&
                  e.key === "Enter" &&
                  !e.nativeEvent.isComposing &&
                  !stagedFile
                ) {
                  e.preventDefault();
                  void save();
                }
              }}
              onChange={(e) => {
                change(e.target.value);
                setFeedback("");
              }}
              placeholder="我在学高中物理。遇到受力题，先让我画受力图，再给下一步提示。"
            />
          )}
          <div className="instruction-foot">
            <input
              hidden
              ref={file}
              type="file"
              accept=".md,.markdown,.txt,text/plain,text/markdown"
              onChange={readFile}
            />
            <button disabled={writing || !!stagedFile} onClick={() => file.current.click()}>
              <FileUp size={14} />
              导入 Markdown
            </button>
            <button disabled={!text.trim() || writing} onClick={download}>
              <FileDown size={14} />
              导出
            </button>
            <small>
              {text.length} / {limit}
            </small>
          </div>
        </section>
        {stagedFile && (
          <div className="rule-file" role="group" aria-label="选择导入方式">
            <p>已读取「{stagedFile.name}」，要怎样放入草稿？</p>
            <div>
              <button
                disabled={free < stagedFile.body.length}
                onClick={() => {
                  insert(stagedFile.body);
                  setStagedFile(null);
                }}
              >
                追加到末尾
              </button>
              <button onClick={() => importText(stagedFile.body)}>替换草稿</button>
              <button onClick={() => setStagedFile(null)}>取消</button>
            </div>
          </div>
        )}
        <footer className="rule-save">
          <small role="status">
            {feedback || (dirty ? "按 ⌘ / Ctrl + Enter 保存" : "支持 Markdown 和纯文本")}
          </small>
          {dirty && (
            <button
              disabled={writing}
              onClick={() => {
                show(false);
                setStagedFile(null);
                reset();
              }}
            >
              <Undo2 size={14} />
              撤销修改
            </button>
          )}
          <button className="primary" disabled={!dirty || writing || !!stagedFile} onClick={save}>
            {writing ? "处理中…" : "保存指令"}
          </button>
        </footer>
      </div>
      <aside className="instruction-examples">
        <h3>常用指令</h3>
        <small>选择一条加入草稿，可继续改写。</small>
        <div className="rule-presets" aria-label="添加常用指令">
          {examples.map(([label, line]) => {
            const added = text.includes(line);
            return (
              <button
                key={label}
                aria-label={label}
                disabled={writing || added || free < line.length}
                title={added ? "已添加" : free < line.length ? "剩余字数不足" : undefined}
                onClick={() => insert(line)}
              >
                <b>
                  {label}
                  {added ? <Check size={15} /> : <Plus size={15} />}
                </b>
                <small>{line}</small>
              </button>
            );
          })}
        </div>
      </aside>
    </section>
  );
}

export function Profile(props) {
  // Registering a guest retains the account id. Reset local editing state at
  // that boundary as well as on a different login.
  return (
    <AccountProfile key={props.state.accountKey + (props.state.user.name ? ":user" : ":guest")} {...props} />
  );
}

function AccountProfile({
  studyActions,
  repeat,
  notify,
  importMistake,
  state,
  mutate,
  auth,
  logout,
  review,
  resume,
  initialTab = 3,
  onTabChange,
  openStudyPrompt,
  openFigure,
  openGoal,
  openSettings,
  openLibrary,
  focusMemory,
  instructionDraft,
}) {
  const [tab, setTab] = useState(initialTab),
    [recall, setRecall] = useState(false);
  const [filter, setFilter] = useState("全部"),
    [background, setBackground] = useState(false);
  const [writing, setWriting] = useState(false),
    [feedback, setFeedback] = useState("");
  const saved = state.user.instructions || "";
  // The app owns a single volatile draft. No learner text goes to localStorage,
  // and a change of login or of the saved instruction invalidates this copy.
  const [draft, setDraft] = useState(() => {
    const cached = instructionDraft?.current;
    return cached && cached.account === state.accountKey && cached.base === saved ? cached.text : null;
  });
  const text = draft ?? saved,
    dirty = text !== saved;
  function change(value) {
    setDraft(value);
    if (instructionDraft)
      instructionDraft.current =
        value !== null && value !== saved ? { account: state.accountKey, base: saved, text: value } : null;
  }
  const pane = useRef(null);
  function select(index, openRecall = false, category = "全部") {
    setTab(index);
    if (index !== tab) onTabChange?.(index);
    setRecall(openRecall);
    setFilter(category);
    if (index !== 2) setBackground(false);
    const container = pane.current?.closest(".content");
    if (container && index !== tab) container.scrollTop = 0;
  }
  useEffect(() => {
    // External navigation can change the page. A local change already carries
    // its own recall/category selection, so do not reset that selection twice.
    if (initialTab !== tab) select(initialTab);
  }, [initialTab]);
  const activeProjects = state.projects.filter((p) => !p.archived && !p.deleted);
  const active = new Set(activeProjects.map((p) => p.id));
  const goals = state.memories.filter(
    (m) =>
      state.user.auto &&
      !m.paused &&
      (!m.expires_at || m.expires_at > Date.now()) &&
      (!m.project || active.has(m.project)) &&
      m.key.startsWith("goal:"),
  );
  const goal = goals.find((m) => m.pinned) ?? goals[0];
  const latest = state.chats
    .filter((c) => !c.deleted && !c.archived && c.activity && (!c.project || active.has(c.project)))
    .reduce((last, c) => (!last || c.activity > last.activity ? c : last), null);
  async function save() {
    if (!dirty || writing) return;
    setWriting(true);
    try {
      if (await mutate("instructions", "PUT", { text })) {
        if (instructionDraft?.current?.account === state.accountKey && instructionDraft.current.text === text)
          instructionDraft.current = null;
        setDraft(null);
        setFeedback("已保存学习指令");
      } else setFeedback("保存没有完成，草稿仍在。请重试。");
    } catch {
      setFeedback("保存没有完成，草稿仍在。请重试。");
    } finally {
      setWriting(false);
    }
  }
  return (
    <section
      className="page study-profile profile-dashboard"
      data-profile={tab}
      aria-label="个人主页"
      ref={pane}
    >
      <AccountHeader
        user={state.user}
        projects={active.size}
        {...{ auth, logout }}
        openSettings={openSettings && (() => openSettings(tab))}
        personalize={() => {
          select(2);
          setBackground(true);
        }}
      />
      <ProfileNavigation
        {...{ tab, select }}
        memories={state.memories.length}
        pending={state.reviewCounts.pending}
        unsaved={dirty}
      />
      {tab === 3 ? (
        <StudyHome
          key={state.accountKey}
          state={state}
          mutate={mutate}
          actions={studyActions}
          select={select}
          openReview={() => select(1, true)}
          manageGoals={() => select(0, false, "学习目标")}
          {...{ goal, latest, resume, openStudyPrompt, openGoal, openFigure, openLibrary, notify }}
        />
      ) : tab === 4 ? (
        <section className="study-plan-page" aria-label="学习计划和进展">
          <LearningPath
            key={state.accountKey}
            {...{ state, goal, actions: studyActions, openFigure, notify }}
            openMemory={() => select(0)}
            openBook={() => select(1)}
          />
        </section>
      ) : tab === 0 ? (
        <MemorySpace
          {...{ state, mutate, notify, resume, openGoal, studyActions, focusMemory }}
          initialFilter={filter}
        />
      ) : tab === 2 ? (
        <InstructionSheet
          {...{ background, setBackground, text, writing, setWriting, feedback, setFeedback, dirty, save }}
          change={change}
          reset={() => {
            change(null);
            setFeedback("已撤销本次编辑");
          }}
        />
      ) : (
        <>
          <ExperimentHistory key={state.accountKey} openFigure={openFigure}/>
          <MistakeBook
            accountKey={state.accountKey}
            enabled={state.user.auto}
            openRecall={recall}
            attemptIndex={new Map(state.attempts.map((a) => [a.id, a]))}
            counts={state.reviewCounts}
            {...{ review, repeat, notify, importMistake }}
            startPractice={studyActions.startPractice}
            projects={state.projects}
            original={(item) => {
              const chat = state.chats.find((c) => c.id === item.chat && !c.deleted);
              if (chat) resume(chat, item.id);
              else notify("原对话已不可用");
            }}
          />
        </>
      )}
    </section>
  );
}
