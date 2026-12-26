import React, {
  useEffect,
  useState,
  useRef,
  useLayoutEffect,
  useCallback,
} from "react";
import { labKey, readLab, readLabProgress, saveLab } from "./lab-session.js";
import { createRoot } from "react-dom/client";
import {
  Library,
  Paperclip,
  UserRound,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  Folder,
  ArrowUp,
  ArrowDown,
  LoaderCircle,
  Square,
  RotateCcw,
  ChevronRight,
  MessageSquare,
  Pencil,
  Box,
  ArrowUpRight,
  Copy,
  Pin,
  X,
} from "lucide-react";
import { api, runEvents } from "./api.js";
import { brand } from "./brand.js";
import ComposerActions from "./ComposerActions.jsx";
import { Observation, readingText } from "./Observation.jsx";
import { displayReading } from "./reading-view.js";
import StepExercise from "./StepExercise.jsx";
import CanvasPane from "./CanvasPane.jsx";
import { LessonLinks } from "./CanvasLesson.jsx";
import { useNarrationFollow } from "./useNarrationFollow.js";
import { Dialog } from "./Dialogs.jsx";
import { useDraft, forgetDraft } from "./drafts.js";
import { practiceSuggestion, protectReviewRetry, withoutSuggestion } from "./review-prompt.mjs";
import WorkspaceNav from "./WorkspaceNav.jsx";
import { SettingsPage, ToolCenter, Profile } from "./DeferredPage.jsx";
import { diagramPrompts } from "./DiagramCatalog.jsx";
import {
  useQueue,
  FileQueue,
  SourceViewer,
  LibraryPanel,
} from "./Materials.jsx";
import { StudyPlan } from "./StudyPlan.jsx";

import Answer, { prepareAnswer } from "./AnswerView.jsx";
import "./style.css";
import "./workspace.css";
import "./run.css";
import "./study.css";
import "./navigation.css";
import { copyAnswerText, wantsMarkdownSource } from "./markdown.js";
import TurnActivity, { RunTimeline } from "./TurnActivity.jsx";
import { applyTurnEvent, emptyTurn } from "../shared/turn-state.mjs";
import ExplorePrompts from "./ExplorePrompts.jsx";
import JumpTo from "./JumpTo.jsx";
import { Search, GalleryVerticalEnd } from "lucide-react";
import "./learning-space.css";
import "./personal-space.css";
import { StudyActivity, StudyLinks, WelcomeTitle, sidebarShortcut, settingsShortcut } from "./StudySidebar.jsx";
import "./study-shell.css";

const sections = {
  settings: "设置",
  home: "学习空间",
  tools: "工具中心",
  profile: "个人主页",
};
function Mark({ large = false }) {
  return (
    <span className={large ? "glyph hero-mark" : "glyph"} aria-hidden="true">
      <img width="100%" height="100%" src="/huiyu.svg" alt="" />
    </span>
  );
}
function Exercise(props) {
  return props.item.work ? (
    <StepExercise {...props} />
  ) : (
    <SingleExercise {...props} />
  );
}
function SingleExercise({
  item,
  onSubmit,
  correctManually,
  citations,
  openSource,
}) {
  const [value, setValue] = useState(""),
    [result, setResult] = useState(null),
    [busy, setBusy] = useState(false),
    [hint, setHint] = useState(item.hint || ""),
    [hintLevel, setHintLevel] = useState(item.hintLevel || 0),
    [focus, setFocus] = useState(item.hintFocus || ""),
    [hintError, setHintError] = useState("");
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
      <Answer
        text={item.prompt}
        citations={citations}
        openSource={openSource}
      />
      {done ? (
        <div className="grade-result">
          <strong>
            {(result?.status || item.status) === "check"
              ? "待核对"
              : (result ? result.correct : item.correct)
                ? "回答正确"
                : "这道题已经收进错题记录"}
          </strong>
          <small>{result?.reason || item.reason}</small>
          <details>
            <summary>我的作答与参考答案</summary>
            <p>我的作答 · {item.submitted ?? value}</p>
            <Answer
              text={
                "参考答案 · " + String(result?.gold ?? item.reference ?? "")
              }
            />
          </details>
          {(result?.status || item.status) === "check" && (
            <div>
              {[
                ["wrong", "核对后列为需订正"],
                ["correct", "核对后确认答对"],
              ].map(([status, label]) => (
                <button
                  type="button"
                  key={status}
                  className="chip"
                  onClick={async () => {
                    if (await correctManually(item.id, status))
                      setResult({
                        status,
                        correct: status === "correct",
                        gold: result?.gold ?? item.reference,
                        reason:
                          status === "correct"
                            ? "本人对照参考答案确认"
                            : "本人核对后选择订正",
                      });
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
          )}
        </div>
      ) : (
        <>
          {hint && <p className="study-hint">{hint}</p>}
          {hintError && <small role="alert">{hintError}</small>}
          <div>
            {" "}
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
            <select
              aria-label="我卡在哪里"
              value={focus}
              onChange={(e) => {
                setFocus(e.target.value);
                setHintLevel(0);
                setHint("");
              }}
            >
              <option value="">按题意提示</option>
              <option value="conditions">整理条件</option>
              <option value="model">选择关系式</option>
              <option value="calculation">检查计算</option>
              <option value="units">换算单位</option>
            </select>
            {hintLevel < 2 && (
              <button
                type="button"
                className="chip"
                onClick={async () => {
                  try {
                    const r = await api(
                      "exercises/" + item.id + "/hint",
                      "POST",
                      { level: hintLevel + 1, focus: focus || null },
                    );
                    setHint(r.hint);
                    setHintLevel(r.level);
                  } catch (e) {
                    setHintError(e.message);
                  }
                }}
              >
                {hintLevel ? "再给一步提示" : "给我一点提示"}
              </button>
            )}
          </div>
        </>
      )}
    </form>
  );
}
function Recall({ refs, memories, manage }) {
  const records = (refs || []).flatMap((ref) => {
    const current = memories.find((m) => m.key === (ref.key || ref));
    return current
      ? [
          {
            current,
            used: ref.value ?? current.value,
            newer: ref.updated && ref.updated !== current.updated,
          },
        ]
      : [];
  });
  if (!records.length) return null;
  return (
    <details className="tool-trace">
      <summary>本次参考的学习记忆</summary>
      {records.map(({ current, used, newer }) => (
        <small key={current.key}>
          <button className="recall-source" onClick={()=>manage(current.key)}>
            {used}{newer ? " · 此后已更新" : ""} ↗
          </button>
        </small>
      ))}
    </details>
  );
}
function routeChat(chat, pending) {
  const url = new URL(location.href);
  url.searchParams.delete("example");
  if (chat) url.searchParams.set("chat", chat);
  else url.searchParams.delete("chat");
  if (pending) url.searchParams.set("pending", pending);
  else url.searchParams.delete("pending");
  window.history.replaceState(null, "", url);
}
function pendingKey(account, id) {
  return "whatif.submission:" + account + ":" + id;
}
function conversationExperiments(messages, live, last) {
  const items = new Map();
  let question = "";
  for (const message of messages) {
    if (message.role === "user") question = message.body;
    for (const item of message.artifacts ?? []) {
      items.set(item.id, { id: item.id, title: item.title, question });
    }
  }
  for (const part of live?.parts ?? []) {
    for (const tool of part.tools ?? []) {
      const { artifact, artifactTitle } = tool.details ?? {};
      if (tool.view && artifact && !items.has(artifact))
        items.set(artifact, { id: artifact, title: artifactTitle || "互动画布", question });
    }
  }
  const ordered = Array.from(items.values()).reverse();
  if (!items.has(last)) return ordered;
  return [items.get(last), ...ordered.filter(item => item.id !== last)];
}
function pendingRead(account, id) {
  if (!id) return null;
  try {
    return JSON.parse(sessionStorage.getItem(pendingKey(account, id)));
  } catch {
    return null;
  }
}
function pendingWrite(account, id, item) {
  try {
    if (item)
      sessionStorage.setItem(pendingKey(account, id), JSON.stringify(item));
    else sessionStorage.removeItem(pendingKey(account, id));
  } catch {}
}

function App() {
  const [state, setState] = useState(null),
    [fatal, setFatal] = useState(""),
    [view, setView] = useState("home"),
    [toolTab,setToolTab] = useState({tab:"all",visit:0}),
    [jump,setJump] = useState(false),
    [project, setProject] = useState(null),
    [chat, setChat] = useState(null),
    [messages, setMessages] = useState([]),
    [open, setOpen] = useState(null),
    [lastExperiment, setLastExperiment] = useState(null),
    [requestedStep, setRequestedStep] = useState(null),
    [followingCanvas, setFollowingCanvas] = useState(null),
    [lessonFocus, setLessonFocus] = useState(null),
    [readingLesson, setReadingLesson] = useState(null),
    [query, setQuery] = useState(""),
    [diagramDraft, setDiagramDraft] = useState(null),
    [loading, setLoading] = useState(false),
    [effort, setEffort] = useState("none"),
    [studyMode, setStudyMode] = useState("explain"),
    [selection, setSelection] = useState(null),
    [reviewOrigin, setReviewOrigin] = useState(null),
    [useMemory, setUseMemory] = useState(true),
    [dialog, setDialog] = useState(null),
    [collapsed, setCollapsed] = useState(false),
    [mobile, setMobile] = useState(false),
    [toast, setToast] = useState("");
  const [live, setLive] = useState(null),
    [activeRun, setActiveRun] = useState(null),
    [nextQuestion, setNextQuestion] = useState(null),
    [submitting, setSubmitting] = useState(false),
    [stopping, setStopping] = useState(false),
    [reconnecting, setReconnecting] = useState(false),
    [submissionError, setSubmissionError] = useState(null),
    [scrolledBack, setScrolledBack] = useState(false);
  const busy = loading || submitting || !!activeRun;
  const submission = useRef(null);
  const [returnToReview, setReturnToReview] = useState(false);
  const threadViewport = useRef(null);
  const draftNow = useRef(null);
  const currentLearning = useRef(null);
  currentLearning.current = { state, useMemory };
  const epoch = useRef(0),
    identity = useRef(0),
    instructionDraft = useRef(null),
    focusMemory = useRef(null),
    input = useRef(null),
    timer = useRef(null);
  const focusExercise = useRef(null);
  const followTail = useRef(true);
  // WebKit may scroll when the old lesson collapses before the next reply
  // mounts. A layout change is not a request to stay on the old question.
  const followSubmission = useRef(false);
  function readEarlier() {
    followSubmission.current=false;
    const viewport=threadViewport.current;
    if(viewport && viewport.scrollHeight-viewport.scrollTop-viewport.clientHeight>=90)
      followTail.current=false;
  }
  const panelChoice = useRef(0);
  const narrationOwner = useRef(null);
  function followCanvas(id) {
    narrationOwner.current = id;
    setFollowingCanvas(id);
    setRequestedStep(step => step?.automatic ? null : step);
  }
  const claimPanel = useCallback(() => { panelChoice.current++; }, []);
  const openSource = useCallback((item) => {
    claimPanel();
    setOpen(null);
    setSource({ ...item, dock: true });
  }, [claimPanel]);
  const openArtifact = useCallback((id, automatic = false) => {
    if (!automatic) claimPanel();
    setSource(null);
    setRequestedStep(null);
    setReadingLesson(null);
    const keepPosition = !automatic && readLabProgress(labKey(state?.accountKey, chat, id));
    narrationOwner.current = keepPosition ? null : id;
    setFollowingCanvas(narrationOwner.current);
    setOpen(id);
  }, [claimPanel, state?.accountKey, chat]);
  function openLesson(id, index) {
    openArtifact(id);
    followCanvas(null);
    setRequestedStep({ id, index });
  }
  function reopenReading(reading) {
    openArtifact(reading.id);
    followCanvas(null);
    setRequestedStep({id:reading.id,reading});
  }
  useEffect(() => {
    if (open && open !== "sample") {
      setLastExperiment(open);
      saveLab(labKey(state?.accountKey, chat), open);
    }
  }, [open, chat, state?.accountKey]);
  const experiments = React.useMemo(() => conversationExperiments(messages, live, lastExperiment),
    [messages, live, lastExperiment]);
  function closeExperiment() {
    claimPanel();
    if (open !== "sample") saveLab(labKey(state.accountKey, chat), null);
    setOpen(null);
  }
  const liveGuide = live?.canvasGuides?.[open];
  const openMessage = messages.find(m => m.artifacts?.some(a => a.id === open));
  const companionLesson = liveGuide?.steps ?? openMessage?.artifacts.find(a => a.id === open)?.lesson;
  const narrationMessage = openMessage ?? messages.find(m => m.run?.id && m.run.id === activeRun?.id);
  const textLesson = readingLesson?.chat === chat && !open ? readingLesson : null;
  function readLessonStep(index) {
    if (!narrationMessage?.id || !companionLesson?.[index]) return;
    claimPanel();
    followCanvas(null);
    setReadingLesson({ chat, message: narrationMessage.id, steps: companionLesson,
      focus: { index, status: "current", locate: true, ticket: Date.now() } });
    if (open !== "sample") saveLab(labKey(state.accountKey, chat), null);
    setOpen(null);
  }
  useNarrationFollow(threadViewport, open ? narrationMessage?.id : textLesson?.message,
    open ? companionLesson : textLesson?.steps,
    view === "home" && !!open && followingCanvas === open,
    open && lessonFocus?.id === open ? lessonFocus : textLesson?.focus,
    (index, automatic) => {
      if (automatic) {
        if (narrationOwner.current === open) setRequestedStep({ id: open, index, automatic: true });
      } else if (open) openLesson(open, index);
    });
  const relatedCanvases = liveGuide ? Object.keys(live.canvasGuides) : openMessage?.artifacts.map(a => a.id) ?? [];
  const newerCanvas = relatedCanvases.indexOf(open) < relatedCanvases.length - 1 ? relatedCanvases.at(-1) : null;
  function scrollToLatest() {
    const viewport = threadViewport.current;
    if (viewport) viewport.scrollTop = viewport.scrollHeight;
  }
  function followLatest() {
    followSubmission.current = false;
    followTail.current = true;
    setScrolledBack(false);
    scrollToLatest();
  }
  useLayoutEffect(() => {
    if ((!followTail.current && !followSubmission.current) || focusExercise.current) return;
    const viewport = threadViewport.current;
    const reply = viewport?.querySelector(".bubble.assistant:last-of-type");
    // A complete set of annotations can arrive in one frame. Keep its first
    // paragraph visible instead of letting auto-scroll choose a random module.
    const readingGuide = followSubmission.current && liveGuide?.steps?.length &&
      live?.parts.some(part=>part.tools?.some(tool=>tool.server==="visual" && tool.details?.artifact===open));
    if (open && companionLesson?.length && reply && (readingGuide ||
        !activeRun && !submitting && openMessage === messages.at(-1) && followSubmission.current)) {
      const top=reply.getBoundingClientRect().top - viewport.getBoundingClientRect().top;
      viewport.scrollTop = Math.min(viewport.scrollHeight - viewport.clientHeight, viewport.scrollTop + top - 16);
      setScrolledBack(viewport.scrollHeight-viewport.scrollTop-viewport.clientHeight>=90);
    } else scrollToLatest();
    if (followSubmission.current && !activeRun && !submitting) {
      followSubmission.current = false;
      const away = !!viewport && viewport.scrollHeight-viewport.scrollTop-viewport.clientHeight>=90;
      followTail.current = !away;
      setScrolledBack(away);
    }
  }, [live, messages, view, activeRun, submitting, open, liveGuide]);
  useLayoutEffect(() => {
    const field = input.current;
    if (!field || CSS.supports("field-sizing", "content")) return;
    if (field.form.dataset.compact !== "true") return;
    field.style.height = "auto";
    field.style.height = field.scrollHeight + "px";
    return () => {
      field.style.height = "";
    };
  }, [query, view, chat, submitting]);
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
    [labDisplay, setLabDisplay] = useState("auto"),
    [experiment, setExperiment] = useState(null),
    [profileTab, setProfileTab] = useState(3),
    [sample, setSample] = useState(null),
    [drag, setDrag] = useState(false);
  const [projectTasks, setProjectTasks] = useState(null);
  useEffect(() => {
    let active = true;
    setProjectTasks(null);
    if (project && state?.accountKey)
      api("study/today?project=" + encodeURIComponent(project))
        .then((items) => {
          if (active) setProjectTasks({ project, items });
        })
        .catch((error) => {
          if (active) notify(error.message);
        });
    return () => {
      active = false;
    };
  }, [project, state?.accountKey, state?.today]);
  const draftKey = state?.accountKey
    ? state.accountKey + "/" + (chat || (diagramDraft ? "diagram:" + diagramDraft.id : "new:" + (project || "home")))
    : null;
  draftNow.current = { text: query, items: queue.items, experiment };
  const standaloneQuery = withoutSuggestion(query, reviewOrigin?.practicePrompt);
  useLayoutEffect(() => {
    if (reviewOrigin?.practicePrompt && !practiceSuggestion(reviewOrigin, state, useMemory)) {
      setQuery(standaloneQuery);
      setReviewOrigin({ ...reviewOrigin, practicePrompt:"" });
    }
  }, [state, useMemory, reviewOrigin, standaloneQuery]);
  useLayoutEffect(() => {
    if (!state || !submissionError) return;
    const item = protectReviewRetry(submissionError.item, state, useMemory);
    if (item === submissionError.item) return;
    pendingWrite(state.accountKey, item.request.requestId, item);
    setSubmissionError({ item, message:"已移除个性化提示。请先查询上次发送是否成功。" });
  }, [state, useMemory, submissionError]);
  const draftPolicy = JSON.stringify({
    exclude,
    saving,
    useMemory,
    effort,
    toolScope,
    labDisplay,
    experiment,
    studyMode,
  });
  useDraft(
    draftKey,
    // The original example is a seed. Let a learner's saved edits take precedence.
    !chat && diagramDraft?.sample === query && !queue.items.length && !experiment ? "" : standaloneQuery,
    queue,
    setQuery,
    notify,
    draftPolicy,
    (policy) => {
      const p = JSON.parse(policy);
      setExclude(p.exclude ?? []);
      setSaving(p.saving ?? "");
      setUseMemory(p.useMemory !== false);
      setStudyMode(p.studyMode ?? "explain");
      setToolScope(p.toolScope ?? null);
      setLabDisplay(p.labDisplay ?? "auto");
      setExperiment(p.experiment ?? null);
      setEffort(
        state?.supportsEffort ? (p.effort ?? state.preferences.effort) : "none",
      );
    },
    !!experiment,
  );
  // A queued question is an instruction for this run only. Restoring a draft
  // from IndexedDB, another tab or another conversation must never send it.
  const canQueue=!!(activeRun && activeRun.chat===chat && draftKey && query.trim() &&
    !queue.items.length && !reviewOrigin && !stopping && !submitting && !loading &&
    !submissionError && !reconnecting && view==="home");
  useEffect(()=>{
    if(!nextQuestion)return;
    const same=nextQuestion.draft===draftKey && nextQuestion.epoch===epoch.current &&
      nextQuestion.policy===draftPolicy && nextQuestion.text===query && !queue.items.length &&
      !reviewOrigin && !stopping && !loading && !submissionError && view==="home";
    if(same && activeRun?.id===nextQuestion.run)return;
    setNextQuestion(null);
    if(!same || activeRun || submitting)return;
    const result=messages.find(m=>m.run?.id===nextQuestion.run)?.run;
    if(result?.status==="done")send();
    else notify("上一轮未完成，追问已留在输入框");
  },[nextQuestion,activeRun,view,draftKey,draftPolicy,query,queue.items.length,reviewOrigin,stopping,loading,submitting,submissionError,messages]);
  const [trashVisit, setTrashVisit] = useState(null);
  const previousView = useRef("home");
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
    document.documentElement.dataset.readingSize =
      state?.preferences.readingSize ?? "standard";
    document.documentElement.dataset.reduceMotion = state?.preferences
      .reduceMotion
      ? "true"
      : "false";
  }, [state?.preferences.reduceMotion, state?.preferences.readingSize]);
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
        setStudyMode(s.preferences.studyMode ?? "explain");
        const url = new URL(location.href);
        const selected = s.chats.find(
          (c) => c.id === url.searchParams.get("chat") && !c.deleted,
        );
        const pending = pendingRead(
          s.accountKey,
          url.searchParams.get("pending"),
        );
        if (pending) {
          if (selected) {
            setChat(selected.id);
            setProject(selected.project);
          }
          void postSubmission(pending, s.accountKey, [], s);
        } else if (selected) void history(selected, null, s.supportsEffort, null, s.accountKey);
        else {
          // An example is an editable prompt, never a stored answer or an
          // automatic charge. Ignore anything outside the built-in catalog.
          const prompt=diagramPrompts.find(t=>t.id===url.searchParams.get("example"));
          if(prompt){
            setDiagramDraft({id:prompt.id,sample:prompt.sample});
            setQuery(prompt.sample);
            setStudyMode("explain");
            setLabDisplay("canvas");
          }
          routeChat(null);
        }
      })
      .catch((e) => setFatal(e.message));
    return () => clearTimeout(timer.current);
  }, []);
  useEffect(() => {
    const target =
      focusExercise.current && document.getElementById(focusExercise.current);
    if (target) {
      target.scrollIntoView({ block: "center" });
      target.focus({ preventScroll: true });
      focusExercise.current = null;
    }
  }, [messages]);
  useEffect(() => {
    if (!activeRun) return;
    const controller = new AbortController();
    const { signal } = controller;
    const who = identity.current,
      page = epoch.current,
      autoOpenChoice = panelChoice.current;
    const currentRun = () =>
      !signal.aborted && who === identity.current && page === epoch.current;
    let cursor = 0,
      shownCanvas = null,
      terminal = false,
      queued = [],
      paint = 0;
    function flush() {
      paint = 0;
      const events = queued;
      queued = [];
      if (currentRun())
        setLive((old) =>
          events.reduce(applyTurnEvent, old || emptyTurn(activeRun.created)),
        );
    }

    async function watch() {
      while (currentRun()) {
        try {
          if (!terminal)
            await runEvents(activeRun.id, cursor, signal, (event) => {
              if (!currentRun()) return;
              cursor = event.seq;
              queued.push(event);
              if (event.type === "tool-end" && event.view && event.details?.artifact && event.details.artifact !== shownCanvas) {
                shownCanvas = event.details.artifact;
                if (panelChoice.current === autoOpenChoice) openArtifact(shownCanvas, true);
              }
              if (event.type === "finished") terminal = true;
              if (!paint) paint = requestAnimationFrame(flush);
              setReconnecting(false);
            });
          const [next, overview] = await Promise.all([
            api("chats/" + activeRun.chat),
            api("boot"),
          ]);
          if (!currentRun()) return;
          const produced = next.find((m) => m.run?.id === activeRun.id)?.artifacts?.at(-1);
          if (produced && produced.id !== shownCanvas && panelChoice.current === autoOpenChoice)
            openArtifact(produced.id, true);
          setMessages(next);
          setState(overview);
          setActiveRun(null);
          setLive(null);
          setStopping(false);
          setReconnecting(false);
          return;
        } catch (error) {
          if (!currentRun()) return;
          // A terminal replay may be absent if history loaded just after the last event.
          if (!terminal) {
            try {
              const next = await api("chats/" + activeRun.chat);
              const snapshot = next.find(
                (m) => m.run?.id === activeRun.id,
              )?.run;
              if (snapshot && snapshot.status !== "running") {
                terminal = true;
                if (currentRun()) setLive(snapshot.timeline ?? null);
                continue;
              }
            } catch (refreshError) {
              if (currentRun() && [401, 404].includes(refreshError.status)) {
                setActiveRun(null);
                setLive(null);
                setMessages((old) =>
                  old.filter((m) => m.run?.id !== activeRun.id),
                );
                setStopping(false);
                setReconnecting(false);
                notify(refreshError.message);
                return;
              }
            }
          }
          if (currentRun()) {
            setReconnecting(true);
            await new Promise((resolve) => setTimeout(resolve, 850));
          }
        }
      }
    }
    void watch();
    return () => {
      controller.abort();
      if (paint) cancelAnimationFrame(paint);
    };
  }, [activeRun?.id]);
  function reset(v = "home", p = null) {
    setLastExperiment(null);
    setDiagramDraft(null);
    setReturnToReview(false);
    epoch.current++;
    setNextQuestion(null);
    setStudyMode(state?.preferences.studyMode ?? "explain");
    setSelection(null);
    focusExercise.current = null;
    setReviewOrigin(null);
    setLive(null);
    setActiveRun(null);
    setStopping(false);
    setReconnecting(false);
    setSubmitting(false);
    submission.current = null;
    setSubmissionError(null);
    setLoading(false);
    followTail.current = true;
    setScrolledBack(false);
    routeChat(null);
    setView(v);
    setProject(p);
    setChat(null);
    setMessages([]);
    setEffort(state?.supportsEffort ? state.preferences.effort : "none");
    queue.clear();
    setSaving("");
    setExclude([]);
    setToolScope(null);
    setLabDisplay("auto");
    setExperiment(null);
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
  function hasDraft() {
    const draft=draftNow.current;
    return !!(draft?.text || draft?.items.length || draft?.experiment);
  }
  function openDraft(target=null) {
    // An internal page change leaves the draft key intact. Resetting that
    // same key would also delete the stored text and its queued files.
    if(!chat && !diagramDraft && !reviewOrigin && project===target && hasDraft()) {
      navigate("home");
    } else reset("home",target);
    requestAnimationFrame(()=>input.current?.focus({preventScroll:true}));
  }
  function openExample(t){
    if(!chat && diagramDraft?.id===t.id){
      navigate("home");
      if(!query.trim())setQuery(t.sample);
    }else{
      reset();
      setDiagramDraft({id:t.id,sample:t.sample});
      setQuery(t.sample);
      setStudyMode("explain");
      setLabDisplay("canvas");
    }
    requestAnimationFrame(()=>input.current?.focus());
  }
  function browse(tab) {
    navigate("tools",3,tab);
  }
  function openBucket(bucket) {
    navigate("home");
    setCollapsed(false);
    setMobile(window.innerWidth <= 740);
    setTrashVisit({ bucket });
  }
  const sidebarToggle = useRef(null), sidebarReveal = useRef(null);
  function showSidebar(show) {
    const small = window.innerWidth <= 740;
    setCollapsed(!show && !small);
    setMobile(show && small);
    requestAnimationFrame(() => (show ? sidebarToggle : sidebarReveal).current?.focus({ preventScroll:true }));
  }
  useEffect(() => {
    function shortcut(e) {
      if (!state || e.defaultPrevented || e.isComposing || e.keyCode === 229 || document.querySelector("dialog[open]")) return;
      if ((e.metaKey||e.ctrlKey) && e.key.toLowerCase()==="k" && !e.altKey && !e.shiftKey) {
        e.preventDefault();
        setJump(true);
      } else if ((e.metaKey || e.ctrlKey) && e.shiftKey && !e.altKey && e.key.toLowerCase() === "o") {
        e.preventDefault();
        if (!e.repeat) openDraft();
      } else if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && e.key === "\\") {
        e.preventDefault();
        if (!e.repeat) showSidebar(window.innerWidth <= 740 ? !mobile : collapsed);
      } else if ((e.metaKey || e.ctrlKey) && e.key === ",") {
        e.preventDefault();
        navigate("settings");
      } else if (mobile && e.key === "Escape") {
        showSidebar(false);
      } else if (
        view === "settings" &&
        e.key === "Escape" &&
        !e.defaultPrevented
      ) {
        navigate(previousView.current,profileTab);
      }
    }
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  }, [view,profileTab,state,chat,project,diagramDraft,reviewOrigin,mobile,collapsed]);
  function navigate(v,personalTab=3,tab="all",record=null) {
    if(v==="profile")focusMemory.current=record;
    if(v!=="home")setNextQuestion(null);
    if(v==="tools")setToolTab(prev=>({tab,visit:prev.visit+1}));
    if(v==="profile")setProfileTab(personalTab);
    if (v === "settings" && view !== "settings") previousView.current = view;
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
  async function history(
    c,
    exerciseId = null,
    supports = state?.supportsEffort,
    messageId = null,
    account = state?.accountKey,
    requestedArtifact = null,
    replay = null,
  ) {
    const resumeDraft=c.id===chat && hasDraft();
    if(resumeDraft) {
      if(view!=="home")navigate("home");
      setMobile(false);
      if(!exerciseId && !messageId && !requestedArtifact)return;
    } else {
      reset("home", c.project);
      setChat(c.id);
      routeChat(c.id);
      setToolScope(c.tool_scope ? JSON.parse(c.tool_scope) : null);
      setEffort(supports ? c.effort || "none" : "none");
    }
    focusExercise.current = exerciseId
      ? "exercise-" + exerciseId
      : messageId
        ? "message-" + messageId
        : null;
    const seq = epoch.current;
    setLoading(true);
    try {
      const rows = await api("chats/" + c.id);
      if (epoch.current === seq) {
        setMessages(rows);
        const savedPane = readLab(labKey(account, c.id));
        if (requestedArtifact && rows.some(message => message.artifacts?.some(artifact => artifact.id===requestedArtifact))) {
          followCanvas(null);
          setOpen(requestedArtifact);
          if(replay)setRequestedStep({id:requestedArtifact,reading:replay});
        } else if (!focusExercise.current && rows.some(message => message.artifacts?.some(artifact => artifact.id === savedPane)))
          setOpen(savedPane);
        const active = rows.findLast((m) => m.run?.status === "running")?.run;
        if (active && !(resumeDraft && active.id===activeRun?.id)) {
          setActiveRun(active);
          setLive(emptyTurn(active.created));
        }
      }
    } catch (e) {
      if (epoch.current === seq) notify(e.message);
    } finally {
      if (epoch.current === seq) setLoading(false);
    }
  }
  function restoreSubmission(item) {
    if (!item.draft) return;
    if (
      draftNow.current.text ||
      draftNow.current.items.length ||
      draftNow.current.experiment
    ) {
      notify("输入框已有下一问，原问题仍可单独重试");
      return;
    }
    setQuery(item.draft.text);
    queue.restore(item.draft.items);
    setSaving(item.draft.saving);
    setExclude(item.draft.exclude);
    setUseMemory(item.request.useMemory);
    setStudyMode(item.request.studyMode ?? "explain");
    setReviewOrigin(item.draft.reviewOrigin);
    setExperiment(item.draft.experiment ?? null);
    pendingWrite(state.accountKey, item.request.requestId, null);
    setSubmissionError(null);
    routeChat(chat);
    requestAnimationFrame(() => input.current?.focus({ preventScroll: true }));
  }

  async function postSubmission(item, account, previous = [], initialState = state) {
    if (submission.current) return;
    const seq = epoch.current,
      who = identity.current;
    item = protectReviewRetry(item, initialState, useMemory);
    // Bind new chats (including pending drafts from older clients) before
    // saving for retry. Existing chats and continuations have an owner.
    if (!item.lookupOnly && !item.request.chat && !item.request.resume && item.request.accountKey === undefined)
      item = { ...item, request: { ...item.request, accountKey: account } };
    const { request } = item,
      tag = request.requestId;
    const inView = () => epoch.current === seq && identity.current === who;
    submission.current = tag;
    setSubmitting(true);
    setSubmissionError(null);
    const submitted = item.draft && !request.resume;
    followSubmission.current = !!submitted;
    setReadingLesson(null);
    setLessonFocus(null);
    setRequestedStep(null);
    if (submitted && !item.lookupOnly)
      setMessages([
        ...previous,
        {
          id: "pending-" + tag,
          role: "user",
          body: request.query,
          files: item.draft.items.map((f) => f.doc),
          experiment: item.draft.experiment,
        },
      ]);
    pendingWrite(account, tag, item);
    routeChat(request.chat, tag);
    function submitOrCheck() {
      // Preferences can change while the connection is down. A lookup sends
      // the request ID alone and cannot start another generation.
      const current = currentLearning.current;
      item = protectReviewRetry(item, current.state ?? initialState, current.useMemory);
      if (item.lookupOnly) {
        pendingWrite(account, tag, item);
        return api("chat/runs/by-request/" + encodeURIComponent(tag));
      }
      return api("chat/runs", "POST", item.request);
    }
    try {
      await scopeSave.current;
      if (who !== identity.current) return;
      let result;
      try {
        result = await submitOrCheck();
      } catch (error) {
        if (who !== identity.current || item.lookupOnly || (error.status >= 400 && error.status < 500)) throw error;
        // The server may have committed the first request before the connection broke.
        result = await submitOrCheck();
      }
      if (item.lookupOnly && result === null)
        throw Object.assign(new Error("未查到可用的发送记录。已移除个性化提示，请核对草稿后手动发送。"), { notSubmitted:true });
      pendingWrite(account, tag, null);
      if (!inView()) {
        if (identity.current === who)
          void api("boot")
            .then((overview) => {
              if (identity.current === who) setState(overview);
            })
            .catch(() => {});
        return;
      }
      setState(result.state);
      setChat(result.run.chat);
      routeChat(result.run.chat);
      if (!request.chat && item.draftKey) void forgetDraft(item.draftKey);
      setMessages(result.messages);
      if (result.run.status === "running") {
        setLive(emptyTurn(result.run.created));
        setActiveRun(result.run);
      } else {
        const produced = result.messages.find((m) => m.run?.id === result.run.id)?.artifacts?.at(-1);
        if (produced) openArtifact(produced.id);
      }
      void refreshLibrary();
    } catch (error) {
      if (!inView()) return;
      const rejected = item.lookupOnly ? error.notSubmitted === true : error.status >= 400 && error.status < 500;
      const message = rejected
        ? error.message
        : item.lookupOnly
          ? "暂时无法确认发送状态，已暂停重发。请稍后再查询。"
          : "暂时无法确认是否发送成功，可以安全重试";
      setMessages(previous);
      setSubmissionError({ item, message, notSubmitted:error.notSubmitted });
      if (rejected) {
        pendingWrite(account, tag, null);
        routeChat(request.chat);
        if (
          submitted &&
          !draftNow.current.text &&
          !draftNow.current.items.length &&
          !draftNow.current.experiment
        ) {
          setQuery(item.draft.text);
          queue.restore(item.draft.items);
          setSaving(item.draft.saving);
          setExclude(item.draft.exclude);
          setUseMemory(item.request.useMemory);
          setStudyMode(item.request.studyMode ?? "explain");
          setReviewOrigin(item.draft.reviewOrigin);
          setExperiment(item.draft.experiment ?? null);
          setSubmissionError(null);
          notify(message);
        }
      }
    } finally {
      if (submission.current === tag) submission.current = null;
      if (inView()) setSubmitting(false);
    }
  }

  function send(e) {
    e?.preventDefault();
    if(activeRun){
      if(canQueue&&!nextQuestion)
        setNextQuestion({draft:draftKey,run:activeRun.id,epoch:epoch.current,policy:draftPolicy,text:query});
      else if(!nextQuestion&&query.trim())notify("当前暂时不能排队，追问已保留");
      return;
    }
    const photoOnly = queue.items.length === 1 && queue.items[0].doc?.mime?.startsWith("image/");
    const text = query.trim() || (photoOnly && labDisplay !== "text" && studyMode === "explain"
      ? "请识别这道题，讲解并生成可交互的实验画布。"
      : queue.items.length ? "请根据附件讲解。" : "");
    if (!text || busy || submission.current || queue.items.some((f) => !f.doc))
      return;
    const policy = saving || state.preferences.saving;
    if (project && queue.items.length && policy === "ask") {
      notify("请选择附件归入方式");
      return;
    }
    const draft = {
      text,
      items: queue.items.map((file) => ({
        ...file,
        file: { name: file.file.name, size: file.file.size },
      })),
      saving,
      exclude,
      reviewOrigin,
      experiment,
    };
    const request = {
      requestId: crypto.randomUUID(),
      query: text,
      chat,
      project,
      effort,
      useMemory,
      reviewOf: reviewOrigin?.id,
      reviewKind: reviewOrigin?.kind ?? "variant",
      studyMode,
      files: draft.items.map((f) => f.doc.id),
      questionIds: draft.items.flatMap(f=>f.selection && !exclude.includes(f.doc.id)?[f.selection.id]:[]),
      saving: policy,
      exclude,
      tools: toolScope,
      labDisplay,
      ...(experiment && {
        experiment: {
          id: experiment.id,
          values: experiment.values,
          measurements: experiment.measurements,
          ...(experiment.view && {view:experiment.view}),
          ...(experiment.camera && {camera:experiment.camera}),
          ...(experiment.trial && !experiment.readingIds && {trial:experiment.trial}),
          ...(experiment.step!=null && {step:experiment.step}),
          ...(experiment.readingIds && { readingIds: experiment.readingIds }),
        },
      }),
    };
    followTail.current = true;
    setScrolledBack(false);
    setQuery("");
    queue.clear();
    setSaving("");
    setExclude([]);
    setUseMemory(true);
    setReviewOrigin(null);
    setExperiment(null);
    void postSubmission(
      { request, draft, draftKey },
      state.accountKey,
      messages,
    );
    requestAnimationFrame(() => input.current?.focus({ preventScroll: true }));
  }

  function continueRun(run, nextEffort) {
    if (busy || submission.current) return;
    void postSubmission(
      {
        request: {
          requestId: crypto.randomUUID(),
          resume: run.id,
          chat: run.chat,
          effort: nextEffort,
        },
      },
      state.accountKey,
      messages,
    );
  }

  async function stopGeneration() {
    if (!activeRun || stopping) return;
    setNextQuestion(null);
    setStopping(true);
    const seq = epoch.current;
    try {
      await api("chat/runs/" + activeRun.id + "/cancel", "POST");
    } catch (error) {
      if (epoch.current === seq) {
        setStopping(false);
        notify(error.message);
      }
    }
  }
  async function mutate(url, method, data, after, onError) {
    const who = identity.current;
    try {
      const s = await api(url, method, data);
      if (who !== identity.current) return false;
      setState(s);
      after?.(s);
      return true;
    } catch (e) {
      if(who===identity.current)(onError??notify)(e.message);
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
      instructionDraft.current = focusMemory.current = null;
      reset("profile");
    }
    if (kind === "move" && dialog.id === chat) setProject(target);
    setState(result);
  }
  async function logout() {
    try {
      const s = await api("logout", "POST");
      identity.current++;
      instructionDraft.current = focusMemory.current = null;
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
  function review(a, kind = "variant") {
    const practicePrompt = practiceSuggestion(a, state, useMemory);
    reset("home", a.recycled ? null : a.project || null);
    setReviewOrigin({
      id:a.id, chat:a.chat, project:a.project, topic:a.topic, source:a.source,
      note:!!a.note, kind, practicePrompt,
    });
    if (!useMemory) setUseMemory(false);
    setStudyMode("practice");
    setQuery(
      (kind === "transfer"
        ? "换个情境，验证我对「" + a.topic + "」的理解。"
        : "围绕「" + a.topic + "」出一道条件不同的变式，等我作答。") +
        (practicePrompt ? " " + practicePrompt : ""),
    );
    requestAnimationFrame(() => input.current?.focus());
  }
  function openOriginal(a) {
    const c = state.chats.find((c) => c.id === a.chat);
    if (c) history(c, a.id);
  }
  const studyActions = {
    startPractice: () => {
      reset("home");
      setStudyMode("practice");
      requestAnimationFrame(() => input.current?.focus());
    },
    begin: (item) =>
      item.unfinished
        ? openOriginal(item.unfinished)
        : review(item, item.action),
    later: (item) => mutate("mistakes/" + item.id + "/later", "POST", {
      tz:Intl.DateTimeFormat().resolvedOptions().timeZone,
    }),
    source: openOriginal,
  };
  function studyQuestion(doc,selection,intent) {
    if (!queue.selectQuestion(doc,selection)) return;
    const pages=[...new Set(selection.regions.map(r=>r.page))].join("、");
    const reference="《"+doc.name+"》第 "+pages+" 页"+(selection.question?"，"+selection.question:"的选区");
    const action= intent==="practice" ? "根据已选的原题出一道可评分的同类变式，改变条件，并等我作答。"
      : intent==="canvas" ? "按已选题干和附图调用学科工具，生成可调参数的交互实验。" : "讲解我选的这道题。";
    const prompt=[action,reference, selection.uncertainty&&"请先帮我澄清："+selection.uncertainty].filter(Boolean).join("\n");
    setQuery(value=>value.trim()?value+"\n"+prompt:prompt);
    setSource(null);setLibrary(false);setView("home");setExclude(xs=>xs.filter(id=>id!==doc.id));
    setStudyMode(intent==="practice"?"practice":"explain");
    setLabDisplay(intent==="canvas"?"canvas":"text");
    requestAnimationFrame(()=>input.current?.focus());
  }
  function correctReading(doc, fact) {
    const prompt="请依据《"+doc.name+"》原图重新核对。刚才读到的“"+fact+"”应更正为";
    openSource(doc);
    setExclude(excluded=>excluded.filter(id=>id!==doc.id));
    setNextQuestion(null);
    setQuery(value=>value.trim()?value+"\n"+prompt:prompt);
    requestAnimationFrame(()=>{
      const editor=input.current;
      editor?.focus();
      editor?.setSelectionRange(editor.value.length,editor.value.length);
    });
  }
  function askSource(doc, page, text) {
    const prompt =
      "请解释《" + doc.name + "》第 " + page + " 页的这段话：“" + text + "”";
    setSource(null);
    setLibrary(false);
    setView("home");
    setExclude((excluded) => excluded.filter((id) => id !== doc.id));
    setQuery((value) => (value ? value + "\n" + prompt : prompt));
    requestAnimationFrame(() => input.current?.focus());
  }
  const followSelection = () => {
    const sel = window.getSelection();
    const text = sel?.toString().trim();
    setSelection(
      text && sel.anchorNode?.parentElement?.closest(".turn-prose,.answer")
        ? text.slice(0, 500)
        : null,
    );
  };
  const submissionNotice = submissionError && (
    <div className="turn-outcome submit-notice" role="alert">
      <span>{submissionError.message}</span>
      <div className="turn-outcome-actions">
        <button
          type="button"
          onClick={() =>
            postSubmission(submissionError.item, state.accountKey, messages)
          }
        >
          {submissionError.item.lookupOnly ? "查询发送状态" : "重试本次发送"}
        </button>
        {submissionError.item.draft && (!submissionError.item.lookupOnly || submissionError.notSubmitted) && (
          <button
            type="button"
            onClick={() => restoreSubmission(submissionError.item)}
          >
            恢复原草稿
          </button>
        )}
      </div>
    </div>
  );
  const composer = (
    <form
      className={"composer" + (drag ? " dragging" : "")}
      data-compact={!!(chat || submitting)}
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
        queue.add(e.dataTransfer.files);
      }}
      onPaste={(e) => {
        if (e.clipboardData.files.length) {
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
      {/* New uploads have their own preview and reference controls below.
          The library only holds saved or previously sent material. */}
      {(current || (queue.items.length>0 && sources.size>0)) && (
        <div className="composer-context">
          <button type="button" onClick={() => setLibrary(true)}>
            <Library size={13} />
            {current ? current.name + " · 资料" : "历史资料"} {sources.size}
          </button>
        </div>
      )}
      <FileQueue
        queue={queue}
        preview={setSource}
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
            onClick={() => {
              setQuery(standaloneQuery);
              setReviewOrigin(null);
            }}
          >
            ×
          </button>
        </div>
      )}
      {experiment && (
        <div className="experiment-context">
          <Box size={14} aria-hidden="true" />
          {experiment.readings?.length ? (
            <Observation experiment={experiment} />
          ) : (
            <span
              title={Object.entries(experiment.values)
                .map(([key, value]) => key + " = " + value)
                .join(" · ")}
            >
              {experiment.title} ·{" "}
              {experiment.figureLabel || readingText(experiment, experiment.quantities) || "当前参数"}
            </span>
          )}
          <button
            type="button"
            aria-label="移除实验参数"
            onClick={() => setExperiment(null)}
          >
            <X size={13} />
          </button>
          {experiment.figureLabel && !query && !queue.items.length && studyMode==="explain" &&
            <div className="figure-followups" role="group" aria-label="围绕当前图解提问">
              {[
                ["换个例子","这一步我还没懂。能用一个不同的日常例子讲清它的作用，再对应回我选中的图解吗？"],
                ["核对这一步","帮我核对选中的这一步和之前的讲解。结合当前图里的数据或连线，指出哪些能验证、哪里可能有误，给出依据。"]
              ].map(([label,prompt])=><button type="button" key={label} title={prompt}
                onClick={()=>{
                  setQuery(prompt);
                  input.current?.focus({preventScroll:true});
                }}>{label}</button>)}
            </div>}
        </div>
      )}
      {!useMemory && <small className="memory-off">本轮停用自动记忆</small>}
      {nextQuestion && <div className="question-waiting">
        <span role="status">本轮完成后自动发送 · 修改内容可取消排队</span>
        <button type="button" onClick={()=>{
          setNextQuestion(null);
          input.current?.focus({preventScroll:true});
        }}>取消排队</button>
      </div>}
      <textarea
        ref={input}
        onFocus={() => { void prepareAnswer().catch(() => {}); }}
        placeholder={
          current ? "在这个课题中提问…" : "输入问题，或拖入题图和文件。点 + 可以拍照"
        }
        rows={1}
        aria-label="学习问题"
        maxLength={3000}
        value={query}
        onChange={(e) => {setNextQuestion(null);setQuery(e.target.value);}}
        onCompositionStart={()=>setNextQuestion(null)}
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
          experiments={experiments}
          openExperiment={open}
          selectExperiment={id => id ? openArtifact(id) : closeExperiment()}
          supports={state.supportsEffort}
          model={
            state.model === "deepseek-v4.1-flash-1017"
              ? "DeepSeek Flash"
              : state.model
          }
          effort={effort}
          onEffort={setEffort}
          tools={state.tools}
          useMemory={useMemory}
          onMemory={setUseMemory}
          onFiles={queue.add}
          toolScope={toolScope}
          labDisplay={labDisplay}
          onLabDisplay={setLabDisplay}
          onTools={toggleTool}
          studyMode={studyMode}
          onStudyMode={setStudyMode}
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
          {canQueue && !nextQuestion && (
            <button type="submit" className="queue-question" title="本轮完成后发送，离开对话取消排队" aria-label="本轮完成后发送追问">
              <ArrowUp size={15} aria-hidden="true"/>排队发送
            </button>
          )}
          {activeRun || submitting ? (
            <button
              type="button"
              className="send"
              aria-label={
                stopping ? "正在停止" : submitting ? "正在发送" : "停止生成"
              }
              disabled={stopping || submitting}
              onClick={stopGeneration}
            >
              {stopping || submitting ? (
                <LoaderCircle size={17} className="turn-spin" />
              ) : (
                <Square size={14} fill="currentColor" />
              )}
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
          onClick={() => openDraft()}
        >
          <Mark />
        </button>
        <StudyLinks compact {...{state,view,profileTab,navigate,openDraft}} draft={!chat && !project}/>
        <button
          className="rail-config"
          aria-label="设置"
          onClick={() => navigate("settings")}
        >
          <Settings size={17} />
        </button>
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
      <aside className="sidebar" id="learning-sidebar" aria-label="学习侧栏">
        <div className="brandrow">
          <button
            className="brand"
            aria-label={brand + " 首页"}
            onClick={() => navigate("home")}
          >
            <Mark />
            {brand}
          </button>
          <button
            ref={sidebarToggle}
            className="icon collapse"
            aria-label="收起侧栏"
            title={"收起侧栏 · " + sidebarShortcut}
            aria-keyshortcuts={"Meta+\\ Control+\\"}
            onClick={() => showSidebar(false)}
          >
            <PanelLeftClose />
          </button>
        </div>
        <StudyActivity key={state.accountKey} state={state} navigate={navigate}/>
        <StudyLinks {...{state,view,profileTab,navigate,openDraft}} draft={!chat && !project}/>
        <WorkspaceNav
          key={"history-" + state.accountKey}
          {...{
            state,
            project,
            chat,
            reset,
            openDraft,
            history,
            mutate,
            notify,
            view,
            trashVisit,
          }}
          dialog={setDialog}
        />
        <div className="sidefoot">
          <button
            className="side-account"
            aria-label="个人主页"
            aria-current={view === "profile" && profileTab === 3 ? "page" : undefined}
            onClick={() => navigate("profile")}
          >
            <span className="avatar">
              {state.user.name?.slice(0, 1) || <UserRound size={17} />}
            </span>
            <span>
              {state.user.name || "访客空间"}
              <small>
                {state.user.name ? "个人学习空间" : "个人主页 · 登录 / 注册"}
              </small>
            </span>
          </button>
          <button
            className="icon side-settings"
            aria-label="设置"
            aria-current={view === "settings" ? "page" : undefined}
            title={"设置 · " + settingsShortcut}
            aria-keyshortcuts="Meta+, Control+,"
            onClick={() => navigate("settings")}
          >
            <Settings size={16} />
          </button>
        </div>
      </aside>
      <main className="main">
        <header className="top">
          <div>
            <button
              ref={sidebarReveal}
              aria-label="打开侧栏"
              aria-controls="learning-sidebar"
              aria-expanded={mobile || !collapsed && window.innerWidth > 740}
              aria-keyshortcuts={"Meta+\\ Control+\\"}
              title={"打开侧栏 · " + sidebarShortcut}
              className="icon reveal"
              onClick={() => showSidebar(true)}
            >
              <PanelLeftOpen />
            </button>
            <span>{view === "home" && current ? current.name : sections[view]}</span>
            {view === "home" && (
              <>
                <ChevronRight size={12} />
                <b title={thread?.title}>{thread?.title || (chat || busy ? "新对话" : "提问")}</b>
              </>
            )}
          </div>
          <nav className="quick-nav" aria-label="常用入口">
            <button type="button" onClick={()=>setJump(true)} aria-label="快速查找" aria-keyshortcuts="Meta+k Control+k">
              <Search size={15}/>快速查找<kbd>{/Mac/.test(navigator.platform)?"⌘ K":"Ctrl K"}</kbd>
            </button>
            {view==="home"&&<button type="button" onClick={()=>browse("library")}><GalleryVerticalEnd size={15}/>我的图解</button>}
          </nav>
        </header>
        {jump&&<JumpTo key={state.accountKey} state={state} openChat={history} project={openDraft}
          example={openExample} navigate={navigate} browse={browse} close={()=>setJump(false)}/>}
        <div className="workspace">
          <div className="content">
            {view === "home" &&
              (chat || messages.length || busy ? (
                <section className="chatview">
                  {(returnToReview || current) && <div className="chat-tools">
                    {returnToReview && (
                      <button
                        className="chip"
                        onClick={() => {
                          navigate("profile",1);
                        }}
                      >
                        返回错题本
                      </button>
                    )}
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
                  </div>}
                  <div
                    className="thread"
                    data-narration={!!(open && companionLesson?.length)}
                    onMouseUp={followSelection}
                    onKeyUp={followSelection}
                    onTouchEnd={followSelection}
                    ref={threadViewport}
                    onWheel={readEarlier}
                    onPointerDown={readEarlier}
                    onTouchMove={readEarlier}
                    onKeyDown={readEarlier}
                    onScroll={(e) => {
                      if (followSubmission.current) return;
                      const el = e.currentTarget;
                      followTail.current =
                        el.scrollHeight - el.scrollTop - el.clientHeight < 90;
                      setScrolledBack(!followTail.current);
                    }}
                  >
                    {messages.map((m, i) => {
                      const showSource =
                        m.role === "assistant" &&
                        wantsMarkdownSource(messages[i - 1]?.body);
                      const turn =
                        m.run?.id === activeRun?.id ? live : m.run?.timeline;
                      const guides = new Map(m.artifacts?.filter(a => a.lesson?.length).map(a => [a.id, a.lesson]));
                      for (const [artifact, guide] of Object.entries(turn?.canvasGuides ?? {}))
                        if (guide.steps?.length) guides.set(artifact, guide.steps);
                      const shownGuide = guides.has(open) ? open : [...guides.keys()].at(-1);
                      return (
                        <div
                          key={m.id || "pending" + i}
                          id={"message-" + m.id}
                          tabIndex={-1}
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
                                <button key={f.id} onClick={() => { claimPanel(); setSource(f); }}>
                                  <Paperclip size={13} />
                                  {f.name}
                                </button>
                              ))}
                            </div>
                          )}
                          {m.experiment?.readings?.length ? (
                            <Observation
                              experiment={m.experiment}
                              open={openArtifact}
                              restore={reading=>reopenReading({...reading,id:m.experiment.id})}
                            />
                          ) : (
                            m.experiment && (
                              <button
                                className="sent-experiment"
                                title={Object.entries(m.experiment.values)
                                  .map(([key, value]) => key + " = " + value)
                                  .join(" · ")}
                                onClick={() => reopenReading(m.experiment)}
                              >
                                <Box size={13} aria-hidden="true" />{" "}
                                {m.experiment.title} · {m.experiment.figure?.focus ||
                                  (m.experiment.view ? "回到 "+displayReading(m.experiment.view.time)+" s" : "恢复参数")}
                              </button>
                            )
                          )}
                          {m.image && (
                            <img
                              className="question-image"
                              alt="学习者上传的题图"
                              src={m.image}
                            />
                          )}
                          <React.Suspense fallback={null}>
                            {m.run ? (
                              <RunTimeline
                                run={m.run}
                                showSource={showSource}
                                turn={turn}
                                citations={m.citations}
                                openSource={openSource}
                                openArtifact={openArtifact}
                                currentArtifact={open}
                                onCorrect={correctReading}
                                onContinue={continueRun}
                                recover={!busy && m === messages.at(-1)}
                                reconnecting={
                                  reconnecting && m.run.id === activeRun?.id
                                }
                              />
                            ) : m.role === "assistant" ? (
                              <Answer
                                text={m.body}
                                showSource={showSource}
                                citations={m.citations}
                                openSource={setSource}
                              />
                            ) : (
                              <Answer text={m.body} showSource />
                            )}
                          </React.Suspense>
                          {m.role === "assistant" && m.body && (
                            <button
                              className="copy-answer"
                              aria-label="复制回答"
                              onClick={async () => {
                                try {
                                  await navigator.clipboard.writeText(copyAnswerText(m.body,showSource));
                                  notify("已复制回答");
                                } catch {
                                  notify("当前浏览器未允许复制");
                                }
                              }}
                            >
                              <Copy size={13} />
                            </button>
                          )}
                          <Recall refs={m.recall} memories={state.memories} manage={key=>navigate("profile",0,"all",key)} />
                          {!m.run && m.trace?.length > 0 && (
                            <TurnActivity
                              tools={m.trace}
                              id={m.id}
                              {...{ openSource, openArtifact }}
                            />
                          )}
                          {m.artifacts
                            ?.filter(
                              (a) =>
                                !turn?.parts.some((part) =>
                                  part.tools?.some(
                                    (tool) => tool.details?.artifact === a.id,
                                  ),
                                ) &&
                                (m.run ||
                                  !m.trace?.some(
                                    (tool) => tool.details?.artifact === a.id,
                                  )),
                            )
                            .map((a) => (
                              <button
                                key={a.id}
                                className="artifact"
                                onClick={() => openArtifact(a.id)}
                              >
                                <Box size={15} />
                                {a.title}
                                <ArrowUpRight size={14} />
                              </button>
                            ))}
                          {shownGuide && (shownGuide !== open || ["binary","recursion","signal","heapSort","mergeSort","sorting","journey","workshop"].includes(m.artifacts?.find(a => a.id === shownGuide)?.tool)) &&
                            <LessonLinks key={shownGuide} lesson={guides.get(shownGuide)}
                            select={index => openLesson(shownGuide, index)} />}
                          {m.exercises?.map((a) => (
                            <Exercise
                              key={a.id}
                              item={a}
                              citations={m.citations}
                              openSource={openSource}
                              correctManually={(id, status) =>
                                mutate(
                                  "exercises/" + id + "/correction",
                                  "POST",
                                  { status },
                                )
                              }
                              onSubmit={async (id, answer, revision) => {
                                try {
                                  const r = await api(
                                    "exercises/" + id,
                                    "POST",
                                    {
                                      answer,
                                      revision,
                                    },
                                  );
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
                      );
                    })}
                    {submitting && !activeRun && (
                      <div className="turn-status" role="status">
                        <span className="turn-pulse" aria-hidden="true" />
                        正在发送
                      </div>
                    )}
                  </div>
                  {scrolledBack && (
                    <div className="jump-anchor">
                      <button
                        type="button"
                        className="jump-latest"
                        onClick={followLatest}
                      >
                        {activeRun && <span className="turn-pulse" aria-hidden="true" />}
                        <ArrowDown size={14} /> {activeRun ? "查看生成进度" : "回到最新"}
                      </button>
                    </div>
                  )}
                  {selection && (
                    <div className="selection-action">
                      <button
                        onClick={() => {
                          setQuery(
                            (v) =>
                              (v ? v + "\n" : "") +
                              "请解释这一步：" +
                              selection,
                          );
                          setSelection(null);
                          input.current?.focus();
                        }}
                      >
                        追问选中的这一步
                      </button>
                      <button
                        aria-label="取消选句"
                        onClick={() => setSelection(null)}
                      >
                        ×
                      </button>
                    </div>
                  )}
                  {submissionNotice}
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
                      <WelcomeTitle state={state} history={history} writing={!!query || !!queue.items.length}/>
                    )}
                    {submissionNotice}
                    {composer}
                    {!current && (!state.today?.length || !!diagramDraft) && !reviewOrigin && !queue.items.length &&
                      <ExplorePrompts browse={()=>browse("diagrams")} hidden={!!query}
                        tools={state.tools} inputRef={input} choose={openExample}
                        seedId={diagramDraft?.sample===query ? diagramDraft.id : null}
                        replaceSeed={()=>{
                          if(diagramDraft?.sample!==query||queue.items.length)return;
                          reset();
                          requestAnimationFrame(()=>input.current?.focus({preventScroll:true}));
                        }} />}
                    <StudyPlan
                      compact
                      items={
                        current
                          ? projectTasks?.project === project
                            ? projectTasks.items
                            : []
                          : state.today
                      }
                      {...studyActions}
                    />
                    {current && (
                      <div className="project-resources">
                        <button
                          className="chip"
                          onClick={() => setLibrary(true)}
                        >
                          <Library size={14} />
                          课题资料 · {docs.length}
                        </button>
                        {docs.length > 0 && (
                          <button
                            className="chip"
                            onClick={() => {
                              if(docs.every(doc=>exclude.includes(doc.id))) {
                                setLibrary(true);
                                return notify("请勾选自测要参考的课题资料");
                              }
                              const instruction="请根据课题资料出一道自测题，标明原文来源，等我作答。";
                              const prompt=query.includes(instruction) ? query
                                : query.trim() ? query+"\n"+instruction : instruction;
                              if(prompt.length>input.current.maxLength)
                                return notify("输入内容过长，请先精简提问再添加自测要求");
                              setStudyMode("practice");
                              setQuery(prompt);
                              input.current?.focus();
                            }}
                          >
                            用资料自测
                          </button>
                        )}
                        {state.chats
                          .filter(
                            (c) =>
                              c.project === project &&
                              !c.archived &&
                              !c.deleted,
                          )
                          .sort((a, b) => b.activity - a.activity)
                          .slice(0, 1)
                          .map((c) => (
                            <button
                              key={c.id}
                              className="chip"
                              onClick={() => history(c)}
                            >
                              继续上次学习
                            </button>
                          ))}
                      </div>
                    )}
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
                key={state.accountKey}
                {...{ state, mutate, notify }}
                update={setState}
                manageProject={(id) => {
                  reset("home", id);
                  setLibrary(true);
                }}
                trash={() => openBucket("trash")}
                archive={() => openBucket("archive")}
                back={() => navigate(previousView.current,profileTab)}
                runtime={() => setDialog({ type: "runtime" })}
                profile={(i) => navigate("profile",i)}
              />
            )}
            {view === "tools" && (
              <ToolCenter
                key={state.accountKey+":"+toolTab.visit}
                initialTab={toolTab.tab}
                tools={state.tools}
                resumeFigure={item=>{
                  const entry=state.chats.find(c=>c.id===item.chat);
                  if (!entry) return notify("原对话已不可用，请刷新图解列表。");
                  void history(entry,null,state.supportsEffort,item.message,state.accountKey,item.id,item.reading);
                }}
                {...{ mutate, notify }}
                sample={(s) => {
                  setSample(s);
                  setOpen("sample");
                }}
                usePrompt={(t) => {
                  if (t.native) return openExample(t);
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
                key={state.accountKey}
                state={state}
                initialTab={profileTab}
                onTabChange={setProfileTab}
                openSettings={(tab)=>{setProfileTab(tab);navigate("settings")}}
                instructionDraft={instructionDraft}
                focusMemory={focusMemory.current}
                openLibrary={()=>browse("library")}
                openGoal={(sample,project)=>{
                  const folder=state.projects.find(p=>p.id===project && !p.deleted && !p.archived);
                  reset("home",folder?.id??null);
                  setDiagramDraft({id:"goal-"+(folder?.id??"home"),sample});
                  setQuery(sample);
                  setStudyMode("explain");
                  setLabDisplay("auto");
                  requestAnimationFrame(()=>input.current?.focus());
                }}
                openStudyPrompt={(id,sample)=>{
                  reset();
                  setDiagramDraft({id,sample});
                  setQuery(sample);
                  setStudyMode("explain");
                  setLabDisplay("canvas");
                  requestAnimationFrame(()=>input.current?.focus());
                }}
                openFigure={item=>{
                  const c=state.chats.find(chat=>chat.id===item.chat);
                  if(!c)return notify("未找到原对话，请刷新后再试。");
                  void history(c,null,state.supportsEffort,item.message,state.accountKey,item.id,item.reading);
                }}
                mutate={mutate}
                resume={(...args) => {
                  void history(...args);
                  if (args[1]) setReturnToReview(true);
                }}
                auth={() => setDialog({ type: "auth" })}
                logout={logout}
                importMistake={async (data) => {
                  const result = await api("mistakes", "POST", data);
                  setState(result.state);
                  return result;
                }}
                review={review}
                studyActions={studyActions}
                notify={notify}
                repeat={async (item) => {
                  try {
                    const e = await api(
                      "mistakes/" + item.id + "/repeat",
                      "POST",
                      {},
                    );
                    openOriginal(e);
                    setReturnToReview(true);
                  } catch (err) {
                    notify(err.message);
                  }
                }}
              />
            )}
          </div>
          {view === "home" && source?.dock && (
            <SourceViewer
              key={source.id + ":" + source.page}
              source={source}
              accountKey={state.accountKey}
              askSource={askSource}
              studyQuestion={studyQuestion}
              dock
              close={() => setSource(null)}
            />
          )}
          {open && (
            <CanvasPane
              key={open}
              id={open}
              sample={open === "sample" ? sample : null}
              auto={state.user.auto}
              sessionKey={open === "sample" ? null : labKey(state.accountKey, chat, open)}
              selected={experiment?.id === open}
              openPrevious={openArtifact}
              lessonSteps={companionLesson}
              preparingLesson={liveGuide?.pending === true}
              onEngage={claimPanel}
              following={followingCanvas === open}
              onFocusStep={setLessonFocus}
              onReadStep={narrationMessage && companionLesson?.length ? readLessonStep : null}
              onFollow={enabled => {
                if (enabled || narrationOwner.current === open) followCanvas(enabled ? open : null);
              }}
              openNewer={newerCanvas ? () => openArtifact(newerCanvas) : null}
              requestedStep={requestedStep?.id === open ? requestedStep : null}
              onUse={
                chat && open !== "sample"
                  ? (value) => {
                      setExperiment(value);
                      input.current?.focus({ preventScroll: true });
                    }
                  : null
              }
              close={closeExperiment}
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
      {source && !source.dock && (
        <SourceViewer
          key={source.id + ":" + (source.page ?? "last")}
          source={source}
          accountKey={state.accountKey}
          askSource={askSource}
              studyQuestion={studyQuestion}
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
