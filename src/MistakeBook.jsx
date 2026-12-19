import { diagnosis } from "./mistake-diagnosis.mjs";
import { causeTags } from "../shared/study-focus.mjs";
import { StepHistory } from "./StepExercise.jsx";
import { ExperimentHistory, useExperimentHistory } from "./LabCheck.jsx";
import React, { useState, useEffect } from "react";
import {
  BookOpen,
  ChevronLeft,
  ChevronRight,
  RotateCcw,
  Search,
  X,
  Eye,
  Check,
  ArrowUpRight,
  History,
  NotebookPen,
  FolderOpen,
  Paperclip,
  Printer,
  Plus,
  Layers,
  Target,
  Clock3,
  Undo2,
} from "lucide-react";
import { Sheet, upload, accept, sizeLabel } from "./Materials.jsx";
import { api } from "./api.js";
import Answer from "./AnswerView.jsx";
import "./recall.css";
import "./review-book.css";

function ImportMistake({ projects, save, close, done }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [file, setFile] = useState(null);
  const [dragging, setDragging] = useState(false);
  const uploaded = React.useRef(null);
  const request = React.useRef(null);
  function attach(files) {
    if (busy || !files.length) return;
    if (files.length !== 1) return setError("每道错题只能附一个文件");
    const next = files[0];
    if (!next.size || next.size > 20 * 1048576) return setError("请选择 20 MB 以内的非空文件");
    if (!/\.(pdf|txt|md|markdown|png|jpe?g|webp|avif|heic|heif)$/i.test(next.name))
      return setError("请选择图片、PDF、Markdown 或文本文件");
    setFile(next);
    setError("");
  }
  async function submit(e) {
    e.preventDefault();
    if (busy) return;
    const values = Object.fromEntries(new FormData(e.currentTarget));
    setError("");
    setBusy(true);
    try {
      if (file && uploaded.current?.file !== file)
        uploaded.current = { file, doc: await upload(file) };
      const body = {
        ...values,
        project: values.project || null,
        file: file ? uploaded.current.doc.id : null,
      };
      const signature = JSON.stringify(body);
      if (request.current?.signature !== signature)
        request.current = { signature, id: crypto.randomUUID() };
      await save({ ...body, requestId: request.current.id });
      done();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Sheet
      title="收录一道错题"
      close={() => {
        if (!busy) close();
      }}
    >
      <form className="import-mistake" onSubmit={submit}>
        <fieldset disabled={busy}>
          <p>填写题干和核对过的答案，方便以后重做。附件会保存在这道题的原对话里。</p>
          <label>
            知识点
            <input
              name="topic"
              maxLength={36}
              required
              placeholder="例如，平抛运动"
            />
          </label>
          <label>
            题目
            <textarea name="prompt" required rows={3} maxLength={700} placeholder="写出题设条件和问题，公式可用 LaTeX。" />
          </label>
          <div className="book-pair">
          <label>
            我的作答
            <input name="submitted" required maxLength={200} />
          </label>
          <label>
            核对后的参考答案
            <input name="reference" required maxLength={200} />
          </label>
          </div>
          <label>
            所属课题
            <select name="project">
              <option value="">个人</option>
              {projects
                .filter((p) => !p.archived && !p.deleted)
                .map((p) => (
                  <option value={p.id} key={p.id}>
                    {p.name}
                  </option>
                ))}
            </select>
          </label>
          <div className="book-drop" data-dragging={dragging}
            onDragOver={e=>{e.preventDefault(); e.stopPropagation(); if(!busy)setDragging(true);}}
            onDragLeave={e=>{if(!e.currentTarget.contains(e.relatedTarget))setDragging(false);}}
            onDrop={e=>{e.preventDefault(); e.stopPropagation(); setDragging(false); attach(e.dataTransfer.files);}}>
            <label>
              <Paperclip size={16}/>
              <span>{file ? file.name+" · "+sizeLabel(file.size) : "上传或拖入原题附件（可选）"}</span>
              <input type="file" aria-label="原题附件（可选）" accept={accept}
                onChange={e=>{attach(e.target.files); e.target.value="";}}/>
            </label>
            {file && <button type="button" aria-label="移除原题附件" onClick={()=>{setFile(null);setError("");}}><X size={17}/></button>}
          </div>
          {error && <p role="alert">{error}</p>}
          <footer><button type="button" onClick={close}>取消</button><button className="primary">{busy ? "正在收录…" : "确认收录"}</button></footer>
        </fieldset>
      </form>
    </Sheet>
  );
}

function RecallSheet({ items, close, repeat }) {
  const [index, setIndex] = useState(0);
  const [revealed, setRevealed] = useState(false);
  // These are private self-assessments for this dialog, never exercise attempts.
  const [marks, setMarks] = useState(() => new Map());
  const [drafts, setDrafts] = useState(() => new Map());
  const [round, setRound] = useState(null);
  const [summary, setSummary] = useState(false);
  const anchor = React.useRef(null);
  const answers = React.useRef(null);
  const retry = items.filter(item => marks.get(item.id) === "retry");
  const unset = items.filter(item => !marks.has(item.id));
  const questions = round ? items.filter(item => round.ids.has(item.id)) : items;
  const item = questions[index];

  React.useLayoutEffect(() => {
    const dialog = anchor.current?.closest("dialog");
    if (dialog) dialog.scrollTop = 0;
    anchor.current?.focus({ preventScroll: true });
  }, [item.id, summary, round]);
  React.useLayoutEffect(() => {
    const solution = answers.current;
    if (!revealed || !solution) return;
    solution.focus({ preventScroll: true });
    const dialog = solution.closest("dialog");
    if (!dialog) return;
    const box = solution.getBoundingClientRect();
    const view = dialog.getBoundingClientRect();
    if (box.bottom > view.bottom && box.top > view.top + view.height / 2) {
      dialog.scrollTop += box.top - view.top - dialog.querySelector("header").offsetHeight - 12;
    }
  }, [revealed]);
  function move(next, list = round) {
    if (summary || list !== round) setDrafts(new Map());
    setSummary(false);
    setRound(list);
    setRevealed(false);
    setIndex(next);
  }
  // Keep the current list stable even when a learner revises their choice.
  function startRound(list, title) {
    if (!list.length) return;
    move(0, { ids: new Set(list.map(row => row.id)), title });
  }
  function mark(choice) {
    setMarks(current => {
      const next = new Map(current);
      if (next.get(item.id) === choice) next.delete(item.id);
      else next.set(item.id, choice);
      return next;
    });
  }
  return (
    <Sheet title="逐题回想" close={close}>
      <div className="recall-session" onKeyDown={e=>{
        if (summary || e.defaultPrevented || e.metaKey || e.altKey || e.ctrlKey || e.shiftKey || e.nativeEvent.isComposing ||
            e.target.closest("input,textarea,select,[contenteditable=true],a")) return;
        const next = e.key === "ArrowRight" ? index+1 : e.key === "ArrowLeft" ? index-1 : null;
        if(next === null || next<0 || next>=questions.length)return;
        e.preventDefault();
        move(next);
      }}>
        <small className="recall-hint">先独立回想，再核对答案。草稿与自评仅在这里可见，关闭即清空。</small>
        {summary ? (
          <section className="recall-result" ref={anchor} tabIndex={-1} aria-label="本次自评">
            <h3>本次自评</h3>
            <dl>
              <div><dt>再练一次</dt><dd>{retry.length}</dd></div>
              <div><dt>想起来了</dt><dd>{marks.size - retry.length}</dd></div>
              <div><dt>未标记</dt><dd>{unset.length}</dd></div>
            </dl>
            <div className="recall-result-actions">
              {retry.length > 0 && <button type="button" className="recall-primary"
                onClick={() => startRound(retry, "再练")}>只重看再练题 · {retry.length}</button>}
              {unset.length > 0 && <button type="button"
                onClick={() => startRound(unset, "未标记")}>继续未标记题 · {unset.length}</button>}
            </div>
            <footer className="recall-nav">
              <button className="recall-secondary" onClick={() => move(0, null)}>从头回看本页</button>
              <button onClick={close}>返回错题本</button>
            </footer>
          </section>
        ) : <>
          <div className="recall-progress" ref={anchor} tabIndex={-1}>
            <span>{item.topic}</span>
            <small aria-live="polite">{round ? round.title + " · " : "本页"}第 {index + 1} / {questions.length} 题</small>
          </div>
          <div className="recall-track" aria-hidden="true">
            {questions.map((row, i) => <span key={row.id} data-mark={marks.get(row.id)}
              aria-current={index === i ? "step" : undefined} />)}
          </div>
          <div className="recall-prompt" key={item.id}>
            <Answer text={item.prompt} />
          </div>
          {revealed ? (
            <section className="recall-solution" aria-label="答案与笔记" tabIndex={-1} ref={answers}>
              {drafts.get(item.id)?.trim() && <div className="recall-draft">
                <small>这次的思路</small>
                <p>{drafts.get(item.id)}</p>
              </div>}
              <div className="study-answer-pair">
                <div><small>上次作答</small><Answer text={item.submitted} /></div>
                <div><small>参考答案</small><Answer text={String(item.reference)} /></div>
              </div>
              {item.note && <p>错因笔记 · {item.note}</p>}
              <div className="recall-actions" role="group" aria-label="给这道题做自评">
                <button type="button" aria-pressed={marks.get(item.id) === "retry"} onClick={() => mark("retry")}>
                  <RotateCcw size={15} />再练一次
                </button>
                <button type="button" aria-pressed={marks.get(item.id) === "remembered"} onClick={() => mark("remembered")}>
                  <Check size={16} />想起来了
                </button>
              </div>
            </section>
          ) : (
            <div className="recall-write">
              <textarea key={item.id} aria-label="回想草稿" placeholder="写下答案或解题的第一步，也可以直接心算…"
                value={drafts.get(item.id) ?? ""} rows={3} maxLength={1600}
                autoComplete="off" spellCheck={false}
                onChange={e => {
                  const next = e.target.value;
                  setDrafts(current => new Map(current).set(item.id, next));
                }}
                onKeyDown={e => {
                  if ((e.metaKey || e.ctrlKey) && e.key === "Enter" && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    setRevealed(true);
                  }
                }} />
              <button type="button" className="recall-reveal" onClick={() => setRevealed(true)}
                aria-keyshortcuts="Control+Enter Meta+Enter" title="核对答案（⌘ 或 Ctrl + Enter）">
                <Eye size={16} /> 核对答案
              </button>
            </div>
          )}
          <div className="recall-count">
            <span role="status">本页已自评 {marks.size} / {items.length} 题 · 再练 {retry.length} 题</span>
            {revealed && !item.recycled && <button className="recall-secondary" onClick={() => repeat(item)}
              title="进入正式练习，离开本次回想">重做原题 <ArrowUpRight size={12} /></button>}
          </div>
          <footer className="recall-nav">
            {round ? <button className="recall-secondary" onClick={() => move(items.indexOf(item), null)}>回到全部</button>
              : retry.length > 0 && <button className="recall-secondary" onClick={() => startRound(retry, "再练")}>只看再练题</button>}
            <button aria-keyshortcuts="ArrowLeft" title="上一题（←）" disabled={!index} onClick={() => move(index - 1)}>上一题</button>
            {index + 1 < questions.length
              ? <button aria-keyshortcuts="ArrowRight" title="下一题（→）" className="recall-primary" onClick={() => move(index + 1)}>下一题</button>
              : <button className="recall-primary" onClick={() => setSummary(true)}>查看自评</button>}
          </footer>
        </>}
      </div>
    </Sheet>
  );
}

const causes = [
  ...causeTags.map(([label]) => [label, label + "："]),
  ["下次检查", "下次检查："]
];
function MistakeCard({ item, onReview, onOriginal, onSaved, repeat, attemptIndex, drafts, enabled }) {
  const [base, setBase] = useState(() => drafts.current.get(item.id)?.base ?? item.note ?? "");
  const [note, setNote] = useState(() => drafts.current.get(item.id)?.text ?? item.note ?? ""),
    [status, setStatus] = useState(""),
    [saving, setSaving] = useState(false);
  const editor = React.useRef(null);
  const dirty = note !== base;
  const [conflict, setConflict] = useState(null);
  // A filter change or due-time refresh may load a newer note. A draft
  // keeps the original comparison value until the student reconciles it.
  useEffect(() => {
    const latest = item.note ?? "";
    if (base === latest) return;
    if (dirty && note !== latest) {
      setConflict(latest);
      return;
    }
    setNote(latest);
    setBase(latest);
    drafts.current.delete(item.id);
  }, [base, dirty, drafts, item.id, item.note, note]);
  const reviewDate = item.review_eligible ? item.review_due ?? item.touched + 86400000 : null;
  const due = !!item.review_ready && enabled;
  const deferred = item.deferred_until > Math.max(Date.now(), reviewDate || 0);
  const target = enabled ? item.coaching : null;
  function edit(text) {
    if (text === base) drafts.current.delete(item.id);
    else drafts.current.set(item.id, { text, base });
    setNote(text);
    setStatus("");
  }
  function addCause(prefix) {
    const updated = (note.trim() ? note.trimEnd()+"\n" : "") + prefix;
    if(updated.length>500)return;
    edit(updated);
    requestAnimationFrame(()=>{
      editor.current?.focus();
      editor.current?.setSelectionRange(updated.length,updated.length);
    });
  }
  const [attempts, setAttempts] = useState(null);
  const diagnosisResult = enabled && item.canCoach ? diagnosis(attempts, item.note) : null;
  const [panel, setPanel] = useState(null);
  const [failure, setFailure] = useState("");
  const [retry, reload] = useState(0);
  const detailId = React.useId();
  useEffect(() => {
    if (panel !== "history" || attempts) return;
    let current = true;
    setFailure("");
    api("mistakes/" + item.id + "/history")
      .then(data => { if (current) setAttempts(data); })
      .catch(e => { if (current) setFailure(e.message); });
    return () => { current = false; };
  }, [item.id, panel, attempts, retry]);
  return (
    <article className="mistake-card" data-panel={panel} aria-label={item.topic}>
      <header>
        <div>
          <b>{item.topic}</b>
          <time dateTime={new Date(item.created).toISOString()} title="首次作答或手动收录">
            {new Date(item.created).toLocaleDateString("zh-CN", {month:"short", day:"numeric",
              ...(new Date().getFullYear()!==new Date(item.created).getFullYear()?{year:"numeric"}:{})})}
          </time>
          {item.repeats > 0 && <small>重做 {item.repeats} 次</small>}
          {item.tries > 0 && <small>变式 {item.tries} 次</small>}
          {item.project_name && <small><FolderOpen size={13}/> {item.project_name}</small>}
        </div>
        <span className={"review-state" + (item.last_correct && !due ? " passed" : "")}>
          {due
            ? "复习到期"
            : item.verified_at
            ? "已通过延迟验证"
            : item.last_correct
              ? "变式已答对"
              : item.tries
                ? "变式需再练"
                : item.repeat_correct === 1 ? "原题已订正" : "待复习"}
        </span>
      </header>
      <React.Suspense fallback={<p>{item.prompt}</p>}>
        <Answer text={item.prompt} />
      </React.Suspense>
      <div className="print-only">
        <Answer text={"我的作答 · " + String(item.submitted)} />
        <Answer text={"参考答案 · " + String(item.reference)} />
        {item.note && <p>错因笔记 · {item.note}</p>}
      </div>
      {target && (
        <div className="book-focus">
          <Target size={15} />
          <b>{target.source === "note" ? "我的标记 · " + target.label : "下次练习 · " + target.skill}</b>
          <span>{target.suggestion}</span>
        </div>
      )}
      {reviewDate && enabled && !item.recycled && (
        <div className="book-focus" data-due={due}>
          <Clock3 size={15} />
          <b>{due ? "已到复习时间" : deferred ? "提醒已推迟" : "下次验证"}</b>
          <time dateTime={new Date(deferred ? item.deferred_until : reviewDate).toISOString()}>
            {new Date(deferred ? item.deferred_until : reviewDate).toLocaleString("zh-CN", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" })}
          </time>
          <span>{due ? "换个情境，试着独立答题。" : reviewDate > Date.now() ? "提前练习不计入延迟验证。" : ""}</span>
        </div>
      )}
      <div className="mistake-links">
        {item.unfinished && (
          <button
            className="retry-mistake"
            onClick={() => onOriginal(item.unfinished)}
          >
            继续上次练习
          </button>
        )}
        {due && <button className="retry-mistake" onClick={() => onReview(item, "transfer")}>
          换个情境验证 <ArrowUpRight size={14} />
        </button>}
        <button className={due || item.unfinished ? "" : "retry-mistake"} onClick={() => onReview(item)}>
          <RotateCcw size={14} />
          练一道变式
        </button>
        {item.recycled ? (
          <small>来源已回收</small>
        ) : (
          <button onClick={() => onOriginal(item)}>回到原题</button>
        )}
        {!item.recycled && (
          <button onClick={() => repeat(item)}>重做原题</button>
        )}
        {item.last_correct === 1 && !due && (
          <button onClick={() => onReview(item, "transfer")}>
            换个情境验证
          </button>
        )}
        <div className="mistake-inspect">
          <button aria-expanded={panel==="history"} aria-controls={detailId} onClick={()=>setPanel(panel==="history"?null:"history")}>
            <History size={14}/>学习记录
          </button>
          <button aria-expanded={panel==="note"} aria-controls={detailId} aria-label="查看作答与错因笔记" onClick={()=>setPanel(panel==="note"?null:"note")}>
            <NotebookPen size={14}/>答案与笔记{dirty ? " · 未保存" : item.note ? " · 已记录" : ""}
          </button>
        </div>
      </div>
      <div id={detailId} hidden={!panel} className="mistake-explained">
      {panel==="history" && <section className="mistake-history" aria-label="学习记录">
        {failure ? <p role="alert">{failure} <button onClick={()=>reload(n=>n+1)}>重试</button></p> :
          !attempts ? <small role="status">正在读取作答…</small> :
          !attempts.length && <small>暂无作答记录。</small>}
        {diagnosisResult && <div className="mistake-next">
          <strong>{diagnosisResult.base}</strong>
          <p>{diagnosisResult.reason} {diagnosisResult.extra}</p>
          <p>{diagnosisResult.suggestion}</p>
          <button type="button" disabled={saving || note.includes(diagnosisResult.suggestion) ||
            note.length + diagnosisResult.suggestion.length + 6 > 500}
            onClick={() => {
              setPanel("note");
              addCause("下次检查：" + diagnosisResult.suggestion);
            }}>加入错因笔记草稿 <NotebookPen size={13}/></button>
        </div>}
        {attempts?.map((a, i) => (
          <div className="attempt-row" data-status={a.status} key={a.id+"-"+i}>
            <small>
              {new Date(a.at).toLocaleString("zh-CN",{year:"numeric",month:"numeric",day:"numeric",hour:"2-digit",minute:"2-digit"})} ·{" "}
              {
                {
                  original: "首次作答",
                  manual: "手动收录",
                  repeat: "原题重做",
                  variant: "同类变式",
                  transfer: "迁移验证",
                }[a.kind]
              }{" "}
              ·{" "}
              {a.status === "correct"
                ? "答对"
                : a.status === "check"
                  ? "待核对"
                  : "需订正"}
              {a.hinted ? " · 用过提示" : ""}
              {a.grader_version === 2 ? " · 本人核对" : ""}
              {a.verified_at === a.at ? " · 延迟验证通过" : ""}
            </small>
            <Answer text={a.prompt} />
            <div className="attempt-response"><small>我的作答</small><Answer text={String(a.submitted)} /></div>
            {a.kind !== "manual" && a.reason && <small>{a.reason}</small>}
            {a.id !== item.id && (a.chat || attemptIndex?.has(a.id)) && <button onClick={()=>onOriginal(attemptIndex?.get(a.id) || a)}>
              回到这次作答 <ArrowUpRight size={13}/>
            </button>}
            {a.steps?.length > 0 && <StepHistory parts={a.steps} />}
          </div>
        ))}
      </section>}
      {panel==="note" && <section aria-label="作答与错因笔记">
        <div className="study-answer-pair">
          <div>
            <small>我的作答</small>
            <Answer text={item.submitted} />
          </div>
          <div>
            <small>参考答案</small>
            <Answer text={String(item.reference)} />
          </div>
        </div>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (saving || !dirty || conflict !== null) return;
            setSaving(true);
            try {
              const r = await api("mistakes/" + item.id + "/note", "PUT", {
                text: note,
                base,
              });
              setNote(r.note);
              setBase(r.note);
              drafts.current.delete(item.id);
              onSaved(item.id, r.note);
              setStatus("已保存错因笔记");
            } catch (err) {
              setStatus(err.message);
              if (err.status === 409) {
                try {
                  const latest = await api("mistakes/" + item.id + "/note");
                  setConflict(latest.note);
                } catch (readError) {
                  setStatus(readError.message);
                }
              }
            } finally {
              setSaving(false);
            }
          }}
        >
          <div className="book-note-tools">
            <label htmlFor={"note-" + item.id}>错因笔记</label>
            <div role="group" aria-label="添加错因提示">
              {causes.map(([label,prefix])=><button key={label} type="button"
                disabled={saving || note.includes(prefix) || note.trimEnd().length+prefix.length+(note.trim()?1:0)>500}
                onClick={()=>addCause(prefix)}><Plus size={12}/>{label}</button>)}
            </div>
          </div>
          <textarea
            id={"note-" + item.id}
            ref={editor}
            maxLength={500}
            value={note}
            disabled={saving}
            onChange={e=>edit(e.target.value)}
            onKeyDown={e=>{
              if((e.metaKey||e.ctrlKey)&&e.key==="Enter"&&!e.nativeEvent.isComposing){
                e.preventDefault();e.currentTarget.form.requestSubmit();
              }
            }}
            placeholder="哪一步想错了？下次怎样检查？"
          />
          {conflict !== null && (
            <div className="book-note-conflict" role="alert">
              <b>另一处已保存的内容</b>
              <p>{conflict || "这条笔记已清空。"}</p>
              <button type="button" onClick={() => {
                onSaved(item.id, conflict, false);
                setBase(conflict);
                drafts.current.set(item.id, { text: note, base: conflict });
                setConflict(null);
                setStatus("已同步最新版本。请核对草稿后再保存。");
              }}>继续编辑草稿</button>
              <button type="button" onClick={() => {
                onSaved(item.id, conflict);
                drafts.current.delete(item.id);
                setNote(conflict);
                setBase(conflict);
                setConflict(null);
                setStatus("已载入最新笔记");
              }}>采用最新笔记</button>
            </div>
          )}
          <div className="note-footer">
            <small role="status">{status || (dirty ? "仅在当前错题本页面保留草稿" : "")}</small>
            <small>{note.length} / 500</small>
            {dirty&&<button type="button" disabled={saving} onClick={()=>edit(item.note??"")}><Undo2 size={13}/>撤销</button>}
            <button title="⌘ / Ctrl + Enter" disabled={saving || !dirty || conflict !== null}>{saving?"保存中…":"保存笔记"}</button>
          </div>
        </form>
      </section>}
      </div>
    </article>
  );
}

export default function MistakeBook(props) {
  // Remount the request, filters and dialog together when an account changes.
  return <AccountMistakes key={props.accountKey} {...props} />;
}

function AccountMistakes({
  accountKey,
  openFigure,
  enabled,
  openRecall = false,
  attemptIndex,
  counts,
  review,
  original,
  repeat,
  notify,
  importMistake,
  startPractice,
  projects,
}) {
  const bookRef = React.useRef(null),
    drafts = React.useRef(new Map()),
    userMoved = React.useRef(false);
  const stateKey = "whatif:review:" + accountKey;
  const [stored] = useState(() => {
    try {
      if(openRecall) return {filter:"pending"};
      const saved = JSON.parse(sessionStorage.getItem(stateKey));
      if(!saved || !["pending","done","all","due"].includes(saved.filter))return {};
      return {...saved,
        query:typeof saved.query==="string" ? saved.query.slice(0,100) : "",
        page:Number.isInteger(saved.page)&&saved.page>0&&saved.page<100000000 ? saved.page : 1};
    } catch {
      return {};
    }
  });
  const [filter, setFilter] = useState(
      counts.total && stored.filter && (enabled || stored.filter !== "due")
        ? stored.filter : !counts.total || counts.pending ? "pending" : "done",
    ),
    [query, setQuery] = useState(counts.total ? stored.query ?? "" : ""),
    [page, setPage] = useState(stored.page || 1),
    [packet, setPacket] = useState(null),
    [error, setError] = useState(""),
    [reload, setReload] = useState(0);
  const [adding, setAdding] = useState(false);
  const [recall, setRecall] = useState(openRecall);
  const [section, setSection] = useState("practice");
  const history = useExperimentHistory(enabled && !!openFigure);
  const labCount = history.items.length;
  const practice = counts.total > 0;
  const experiments = labCount > 0 && (!practice || section === "labs");
  // A pending or failed request is not evidence that the entire book is empty.
  const showPractice = !experiments && (practice || (!history.loading && !history.error));
  const subtitle = experiments
    ? "已记录 " + labCount + " 次实验复盘，可以回到作答时的画面。"
    : practice
      ? counts.pending ? "还有 " + counts.pending + " 道题的变式待练" : "已答对全部错题的变式"
      : history.loading || history.error
        ? "在这里回顾练习和实验判断。"
        : "把遇到的难题留在这里，方便下次练习。";
  useEffect(() => {
    try {
      sessionStorage.setItem(stateKey, JSON.stringify({ filter, query, page }));
    } catch {}
  }, [stateKey, filter, query, page]);
  const request = new URLSearchParams({
    filter,
    q: query.trim(),
    page: String(page),
  }).toString();
  useEffect(() => {
    let current = true;
    setError("");
    const handle = setTimeout(
      () =>
        api("mistakes?" + request)
          .then((data) => {
            if (data.accountKey !== accountKey) throw Error("账号已经切换，请重新打开错题本。");
            if (current) setPacket({ request, data });
          })
          .catch((e) => {
            if (current) {
              setPacket(null);
              setError(e.message);
            }
          }),
      query ? 140 : 0,
    );
    return () => {
      current = false;
      clearTimeout(handle);
    };
  }, [request, reload, accountKey]);
  const data = packet?.request === request ? packet.data : null;
  const dueCount = enabled ? packet?.data.dueCount || 0 : 0;
  useEffect(() => {
    if (!enabled || !data?.nextDue || recall || adding) return;
    // A 30-day interval can exceed a browser's maximum timeout.
    const delay = Math.min(2147483647, Math.max(1000, data.nextDue - Date.now() + 250));
    const timer = setTimeout(() => setReload((n) => n + 1), delay);
    return () => clearTimeout(timer);
  }, [enabled, data, recall, adding]);
  // Restore the scroll position only on entry. Searching, filtering and
  // pagination can temporarily clear the list while another request is in flight.
  const entered = React.useRef(false);
  React.useLayoutEffect(() => {
    if (!data || entered.current) return;
    entered.current=true;
    const pane = bookRef.current?.closest(".content");
    if(!pane || openRecall || userMoved.current || !counts.total)return;
    try {
      const top = Number(sessionStorage.getItem(stateKey + ":scroll"));
      if(top>0)pane.scrollTop=top;
    }catch{}
  }, [!!data, stateKey]);
  useEffect(() => {
    const pane = bookRef.current?.closest(".content");
    if (!pane) return;
    const save = () => {
      if(!entered.current)return;
      try {
        sessionStorage.setItem(stateKey + ":scroll", String(pane.scrollTop));
      } catch {}
    };
    pane.addEventListener("scroll", save, { passive: true });
    return () => pane.removeEventListener("scroll", save);
  }, [stateKey]);
  function changePage(n) {
    userMoved.current=true;
    setPage(n);
    const target=bookRef.current;
    target?.querySelector(".book-title h2")?.focus({preventScroll:true});
    target?.scrollIntoView({block:"start"});
  }
  function saved(id, note, refresh = true) {
    setPacket(
      (prev) =>
        prev && {
          ...prev,
          data: {
            ...prev.data,
            items: prev.data.items.map((x) =>
              x.id === id ? { ...x, note, practicePrompt: undefined, coaching: null } : x,
            ),
          },
        },
    );
    if (refresh) setReload((n) => n + 1);
  }
  return (
    <section ref={bookRef} className="mistake-book review-book" aria-label="个人错题本">
      <div className="book-title">
        <div>
          <h2 tabIndex={-1}>我的错题本</h2>
          <small>{subtitle}{!experiments && dueCount > 0 && " · " + dueCount + " 道复习到期"}</small>
        </div>
        <div className="book-actions">
          {practice && !experiments && <button className="chip print-book" title="打印本页复习单" aria-label="打印本页复习单"
            onClick={()=>window.print()} disabled={!data?.items.length}><Printer size={16}/></button>}
          <button className="chip" onClick={() => setAdding(true)}><Plus size={15}/>收录错题</button>
          {(practice || experiments || history.error) && (
            <button className="chip book-practice" aria-label="选择自测主题" onClick={startPractice}>
              <span>选择</span>自测<span>主题</span>
            </button>
          )}
          {practice && !experiments && (
            <button className="chip recall-start" disabled={!data?.items.length} onClick={()=>setRecall(true)}>
              <Layers size={15}/>逐题回想
            </button>
          )}
        </div>
      </div>
      {practice && labCount > 0 && (
        <div className="book-sections" role="group" aria-label="切换复习内容">
          <button aria-pressed={!experiments} onClick={() => setSection("practice")}>
            练习错题 <span>{counts.total} 道</span>
          </button>
          <button aria-pressed={experiments} onClick={() => setSection("labs")}>
            实验复盘 <span>{labCount} 次</span>
          </button>
        </div>
      )}
      {history.error && (
        <p className="book-lab-error" role="alert">
          实验复盘暂时无法读取。{history.error}
          <button className="chip" onClick={history.retry}>重新读取复盘</button>
        </p>
      )}
      {!practice && history.loading && <p className="quiet" role="status">正在读取复盘记录…</p>}
      {experiments && <ExperimentHistory {...{history, openFigure, notify}} />}
      {recall && data?.items.length > 0 && (
        <RecallSheet key={JSON.stringify(data.items.map(row => row.id))} items={data.items}
          repeat={repeat} close={() => setRecall(false)} />
      )}
      {adding && (
        <ImportMistake
          projects={projects}
          save={(entry) => importMistake({ ...entry, accountKey })}
          close={() => setAdding(false)}
          done={() => {
            setAdding(false);
            setSection("practice");
            setPacket(null);
            setQuery("");
            setPage(1);
            setFilter("pending");
            setReload((n) => n + 1);
          }}
        />
      )}
      {practice && !experiments && <div className="book-controls">
        <div className="memory-filters" role="group" aria-label="按复习进度筛选">
          {[
            ["pending", "待复习", counts.pending],
            ...((dueCount || filter === "due") ? [["due", "复习到期", dueCount]] : []),
            ["done", "变式已答对", counts.total - counts.pending],
            ["all", "全部", counts.total],
          ].map(([v, n, k]) => (
            <button
              key={v}
              aria-pressed={filter === v}
              onClick={() => {
                userMoved.current=true;
                setFilter(v);
                setPage(1);
              }}
            >
              {n} <span>{k}</span>
            </button>
          ))}
        </div>
        <div className="book-search">
          <Search size={15} />
          <input
            aria-label="搜索错题"
            placeholder="搜题目、知识点或错因"
            maxLength={100}
            value={query}
            onChange={(e) => {
              userMoved.current=true;
              setQuery(e.target.value);
              setPage(1);
            }}
            onKeyDown={e => {
              if (e.key === "Escape" && query) { e.preventDefault(); setQuery(""); setPage(1); }
            }}
          />
          {query && <button aria-label="清空错题搜索" onClick={() => { setQuery(""); setPage(1); }}><X size={15} /></button>}
        </div>
      </div>}
      {practice && !experiments && <div className="mistake-cause-filter" role="group" aria-label="按自己的错因标签检索">
        <small>错因标签</small>
        {causes.slice(0,4).map(([label, prefix]) => (
          <button key={prefix} aria-pressed={query === prefix}
            onClick={() => { setQuery(query === prefix ? "" : prefix); setPage(1); }}>{label}</button>
        ))}
      </div>}
      {!showPractice ? null : error ? (
        <p role="alert">
          {error} <button onClick={() => setReload((v) => v + 1)}>重试</button>
        </p>
      ) : !data ? (
        <p className="quiet" role="status">
          正在读取错题…
        </p>
      ) : data.items.length ? (
        <>
          {query.trim() && <p className="book-count" role="status">找到 {data.count} 道相关错题</p>}
          {data.items.map((a) => (
            <MistakeCard
              key={a.id}
              item={a}
              enabled={enabled}
              drafts={drafts}
              attemptIndex={attemptIndex}
              onReview={review}
              repeat={repeat}
              notify={notify}
              onOriginal={original}
              onSaved={saved}
            />
          ))}
          {data.pages > 1 && (
            <nav className="book-pages" aria-label="错题分页">
              <button
                aria-label="上一页"
                disabled={data.page <= 1}
                onClick={() => changePage(data.page - 1)}
              >
                <ChevronLeft size={15} />
              </button>
              {data.page} / {data.pages}
              <button
                aria-label="下一页"
                disabled={data.page >= data.pages}
                onClick={() => changePage(data.page + 1)}
              >
                <ChevronRight size={15} />
              </button>
            </nav>
          )}
        </>
      ) : (
        <div className="empty">
          <span className="empty-book-icon"><BookOpen size={28} strokeWidth={1.5}/></span>
          <h3>
            {query
              ? "没有匹配的错题"
              : !counts.total
                ? "还没有收录错题"
                  : filter === "due"
                    ? "目前没有到期的复习"
                  : filter === "pending"
                  ? "目前没有待复习的题"
                  : "还没有答对的变式"}
          </h3>
          <p>
            {query
              ? "可以换一个知识点或关键词。"
              : !counts.total
                ? "随堂练习和自测里答错的题会自动收录。也可以手动添加纸上的错题，记下当时的想法。" +
                  (enabled ? "完成实验复核后，还能在这里回放判断过程。" : "")
                : filter==="due" ? "到期且未推迟的复习会显示在这里。"
                : filter==="pending" ? "可以查看全部错题，换个情境检验自己的理解。" : "完成一道关联变式后，这里会显示最新结果。"}
          </p>
          {query || counts.total ? (
            <button className="chip" onClick={() => { setQuery(""); setFilter("all"); setPage(1); }}>
              查看全部错题
            </button>
          ) : (
            <button className="chip" onClick={startPractice}>选择自测主题</button>
          )}
        </div>
      )}
    </section>
  );
}
