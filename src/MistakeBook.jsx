import { StepHistory } from "./StepExercise.jsx";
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
} from "lucide-react";
import { Sheet, upload, accept } from "./Materials.jsx";
import { api } from "./api.js";
import Answer from "./AnswerView.jsx";
import "./recall.css";

function ImportMistake({ projects, save, close, done }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [file, setFile] = useState(null);
  const uploaded = React.useRef(null);
  const request = React.useRef(null);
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
            <textarea name="prompt" required rows={3} maxLength={700} />
          </label>
          <label>
            我的作答
            <input name="submitted" required maxLength={200} />
          </label>
          <label>
            核对后的参考答案
            <input name="reference" required maxLength={200} />
          </label>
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
          <label>
            原题附件（可选）
            <input
              type="file"
              accept={accept}
              onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            />
          </label>
          {error && <p role="alert">{error}</p>}
          <button className="primary">{busy ? "正在收录…" : "确认收录"}</button>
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
    setSummary(false);
    setRound(list);
    setRevealed(false);
    setIndex(next);
  }
  // Keep the current list stable even when a learner revises their choice.
  function startRound(list, title) {
    if (list.length) move(0, { ids: new Set(list.map(row => row.id)), title });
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
      <div className="recall-session">
        <small className="recall-hint">自评不影响判分和复习安排，关闭后清空。</small>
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
              <div className="study-answer-pair">
                <div><small>我的作答</small><Answer text={item.submitted} /></div>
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
            <button type="button" className="recall-reveal" onClick={() => setRevealed(true)}>
              <Eye size={16} /> 核对答案
            </button>
          )}
          <div className="recall-count">
            <span role="status">本页已自评 {marks.size} / {items.length} 题 · 再练 {retry.length} 题</span>
            {revealed && !item.recycled && <button className="recall-secondary" onClick={() => repeat(item)}
              title="进入正式练习，离开本次回想">重做原题 <ArrowUpRight size={12} /></button>}
          </div>
          <footer className="recall-nav">
            {round ? <button className="recall-secondary" onClick={() => move(items.indexOf(item), null)}>回到全部</button>
              : retry.length > 0 && <button className="recall-secondary" onClick={() => startRound(retry, "再练")}>只看再练题</button>}
            <button disabled={!index} onClick={() => move(index - 1)}>上一题</button>
            {index + 1 < questions.length
              ? <button className="recall-primary" onClick={() => move(index + 1)}>下一题</button>
              : <button className="recall-primary" onClick={() => setSummary(true)}>查看自评</button>}
          </footer>
        </>}
      </div>
    </Sheet>
  );
}

function MistakeCard({ item, onReview, onOriginal, onSaved, repeat, attemptIndex }) {
  const [note, setNote] = useState(item.note),
    [status, setStatus] = useState(""),
    [saving, setSaving] = useState(false);
  const [attempts, setAttempts] = useState(null);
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
    <article className="mistake-card">
      <header>
        <div>
          <b>{item.topic}</b>
          {item.project_name && <small><FolderOpen size={13}/> {item.project_name}</small>}
        </div>
        <span className={"review-state" + (item.last_correct ? " passed" : "")}>
          {item.verified_at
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
        <p>我的作答 · {item.submitted}</p>
        <Answer text={"参考答案 · " + String(item.reference)} />
        {item.note && <p>错因笔记 · {item.note}</p>}
      </div>
      <div className="mistake-links">
        {item.unfinished && (
          <button
            className="retry-mistake"
            onClick={() => onOriginal(item.unfinished)}
          >
            继续未完成的变式
          </button>
        )}
        <button className="retry-mistake" onClick={() => onReview(item)}>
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
        {item.last_correct === 1 && (
          <button onClick={() => onReview(item, "transfer")}>
            换个情境验证
          </button>
        )}
        {item.repeats > 0 && <small>重做原题 {item.repeats} 次</small>}
        {item.tries > 0 && <small>已完成 {item.tries} 次变式</small>}
        <div className="mistake-inspect">
          <button aria-expanded={panel==="history"} aria-controls={detailId} onClick={()=>setPanel(panel==="history"?null:"history")}>
            <History size={14}/>学习记录
          </button>
          <button aria-expanded={panel==="note"} aria-controls={detailId} onClick={()=>setPanel(panel==="note"?null:"note")}>
            <NotebookPen size={14}/>查看作答与错因笔记{item.note?" · 已记录":""}
          </button>
        </div>
      </div>
      {item.last_correct === 1 && (
        <small className="schedule-date">
          下次验证 ·{" "}
          {new Date(
            item.review_due ?? item.touched + 86400000,
          ).toLocaleDateString("zh-CN")}
        </small>
      )}
      <div id={detailId} hidden={!panel} className="mistake-explained">
      {panel==="history" && <section className="mistake-history" aria-label="学习记录">
        {failure ? <p role="alert">{failure} <button onClick={()=>reload(n=>n+1)}>重试</button></p> :
          !attempts ? <small role="status">正在读取作答…</small> :
          !attempts.length && <small>暂无作答记录。</small>}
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
            </small>
            <Answer text={a.prompt} />
            <div className="attempt-response"><small>我的作答</small><Answer text={String(a.submitted)} /></div>
            {a.kind !== "manual" && a.reason && <small>{a.reason}</small>}
            {a.id !== item.id && attemptIndex?.has(a.id) && <button onClick={()=>onOriginal(attemptIndex.get(a.id))}>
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
            setSaving(true);
            try {
              const r = await api("mistakes/" + item.id + "/note", "PUT", {
                text: note,
              });
              setNote(r.note);
              onSaved(item.id, r.note);
              setStatus("已保存错因笔记");
            } catch (err) {
              setStatus(err.message);
            } finally {
              setSaving(false);
            }
          }}
        >
          <label htmlFor={"note-" + item.id}>错因笔记</label>
          <textarea
            id={"note-" + item.id}
            maxLength={500}
            value={note}
            disabled={saving}
            onChange={(e) => {
              setNote(e.target.value);
              setStatus("");
            }}
            placeholder="哪一步想错了？下次怎样检查？"
          />
          <div className="note-footer">
            <small role="status">{status}</small>
            <button disabled={saving || note.trim() === item.note}>
              保存笔记
            </button>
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
    restored = React.useRef(false);
  const stateKey = "whatif:review:" + accountKey;
  const [stored] = useState(() => {
    try {
      return openRecall ? {filter:"pending"} : JSON.parse(sessionStorage.getItem(stateKey)) || {};
    } catch {
      return {};
    }
  });
  const [filter, setFilter] = useState(
      counts.total ? stored.filter || (counts.pending ? "pending" : "done") : "pending",
    ),
    [query, setQuery] = useState(counts.total ? stored.query ?? "" : ""),
    [page, setPage] = useState(stored.page || 1),
    [packet, setPacket] = useState(null),
    [error, setError] = useState(""),
    [reload, setReload] = useState(0);
  const [adding, setAdding] = useState(false);
  const [recall, setRecall] = useState(openRecall);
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
            if (current) setPacket({ request, data });
          })
          .catch((e) => {
            if (current) setError(e.message);
          }),
      query ? 140 : 0,
    );
    return () => {
      current = false;
      clearTimeout(handle);
    };
  }, [request, reload]);
  const data = packet?.request === request ? packet.data : null;
  useEffect(() => {
    if (!data || restored.current || !bookRef.current) return;
    restored.current = true;
    const pane = bookRef.current.closest(".content");
    if (!pane) return;
    try {
      const top = Number(sessionStorage.getItem(stateKey + ":scroll"));
      if (!openRecall && top > 0) pane.scrollTop = top;
    } catch {}
    const save = () => {
      try {
        sessionStorage.setItem(stateKey + ":scroll", String(pane.scrollTop));
      } catch {}
    };
    pane.addEventListener("scroll", save, { passive: true });
    return () => {
      pane.removeEventListener("scroll", save);
      restored.current = false;
    };
  }, [!!data, stateKey]);
  function saved(id, note) {
    setPacket(
      (prev) =>
        prev && {
          ...prev,
          data: {
            ...prev.data,
            items: prev.data.items.map((x) =>
              x.id === id ? { ...x, note } : x,
            ),
          },
        },
    );
  }
  return (
    <section ref={bookRef} className="mistake-book" aria-label="个人错题本">
      <div className="book-title">
        <BookOpen size={20} />
        <h2>我的错题本</h2>
        {data?.items.length > 0 && (
          <button className="chip recall-start" onClick={() => setRecall(true)}>逐题回想</button>
        )}
        {counts.total>0 && <button className="chip" onClick={startPractice}>选择自测主题</button>}
        <button className="chip" onClick={() => setAdding(true)}>
          收录错题
        </button>
        {counts.total>0 && <button
          className="chip"
          onClick={() => window.print()}
          disabled={!data?.items.length}
        >
          打印本页复习单
        </button>}
      </div>
      {recall && data?.items.length > 0 && (
        <RecallSheet key={JSON.stringify(data.items.map(row => row.id))} items={data.items}
          repeat={repeat} close={() => setRecall(false)} />
      )}
      {adding && (
        <ImportMistake
          projects={projects}
          save={importMistake}
          close={() => setAdding(false)}
          done={() => {
            setAdding(false);
            setQuery("");
            setPage(1);
            setFilter("pending");
            setReload((n) => n + 1);
          }}
        />
      )}
      {counts.total>0 && <div className="book-controls">
        <div className="memory-filters">
          {[
            ["pending", "待复习", counts.pending],
            ["done", "变式已答对", counts.total - counts.pending],
            ["all", "全部", counts.total],
          ].map(([v, n, k]) => (
            <button
              key={v}
              aria-pressed={filter === v}
              onClick={() => {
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
              setQuery(e.target.value);
              setPage(1);
            }}
            onKeyDown={e => {
              if (e.key === "Escape") { setQuery(""); setPage(1); }
            }}
          />
          {query && <button aria-label="清空错题搜索" onClick={() => { setQuery(""); setPage(1); }}><X size={15} /></button>}
        </div>
      </div>}
      {error ? (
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
                onClick={() => setPage(data.page - 1)}
              >
                <ChevronLeft size={15} />
              </button>
              {data.page} / {data.pages}
              <button
                aria-label="下一页"
                disabled={data.page >= data.pages}
                onClick={() => setPage(data.page + 1)}
              >
                <ChevronRight size={15} />
              </button>
            </nav>
          )}
        </>
      ) : (
        <div className="empty">
          <BookOpen />
          <h3>
            {query
              ? "没有匹配的错题"
              : !counts.total
                ? "还没有错题"
                : filter === "pending"
                  ? "目前没有待复习的题"
                  : "还没有答对的变式"}
          </h3>
          <p>
            {query
              ? "可以换一个知识点或关键词。"
              : !counts.total
                ? "提交随堂练习后，答错的原题会出现在这里。"
                : "完成一道关联变式后，这里会显示最新结果。"}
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
