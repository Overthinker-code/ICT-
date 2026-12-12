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
} from "lucide-react";
import { Sheet, upload, accept } from "./Materials.jsx";
import { api } from "./api.js";
import Answer from "./AnswerView.jsx";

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
  const item = items[index];
  function move(next) {
    setRevealed(false);
    setIndex(next);
  }
  return (
    <Sheet title="逐题回想" close={close}>
      <div className="recall-progress">
        <span>{item.topic}</span>
        <small aria-live="polite">本页第 {index + 1} / {items.length} 题</small>
      </div>
      <progress className="recall-bar" max={items.length} value={index + 1} aria-label="复习进度" />
      <div className="recall-prompt" key={item.id}>
        <Answer text={item.prompt} />
      </div>
      {revealed ? (
        <section className="recall-solution" aria-label="答案与笔记">
          <div className="study-answer-pair">
            <div><small>我的作答</small><Answer text={item.submitted} /></div>
            <div><small>参考答案</small><Answer text={String(item.reference)} /></div>
          </div>
          {item.note && <p>错因笔记 · {item.note}</p>}
          {!item.recycled && <button className="chip" onClick={() => repeat(item)}>重做原题</button>}
        </section>
      ) : (
        <button type="button" className="recall-reveal" onClick={() => setRevealed(true)}>
          <Eye size={16} /> 核对答案
        </button>
      )}
      <footer>
        <button disabled={!index} onClick={() => move(index - 1)}>上一题</button>
        {index + 1 < items.length
          ? <button onClick={() => move(index + 1)}>下一题</button>
          : <button onClick={close}>返回错题本</button>}
      </footer>
    </Sheet>
  );
}

function MistakeCard({ item, onReview, onOriginal, onSaved, repeat, notify }) {
  const [note, setNote] = useState(item.note),
    [status, setStatus] = useState(""),
    [saving, setSaving] = useState(false);
  const [attempts, setAttempts] = useState(null);
  return (
    <article className="mistake-card">
      <header>
        <div>
          <small>
            {item.project_name || "对话"} · {item.topic}
          </small>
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
      </div>
      {item.last_correct === 1 && (
        <small className="schedule-date">
          下次验证 ·{" "}
          {new Date(
            item.review_due ?? item.touched + 86400000,
          ).toLocaleDateString("zh-CN")}
        </small>
      )}
      <details
        onToggle={async (e) => {
          if (e.currentTarget.open && !attempts) {
            try {
              setAttempts(await api("mistakes/" + item.id + "/history"));
            } catch (err) {
              notify(err.message);
            }
          }
        }}
      >
        <summary>学习记录</summary>
        {attempts?.map((a, i) => (
          <div className="attempt-row" key={i}>
            <small>
              {new Date(a.at).toLocaleDateString("zh-CN")} ·{" "}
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
            <small>我的作答 · {a.submitted}</small>
            {a.steps?.length > 0 && <StepHistory parts={a.steps} />}
          </div>
        ))}
      </details>
      <details>
        <summary>查看作答与错因笔记{item.note ? " · 已记录" : ""}</summary>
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
      </details>
    </article>
  );
}

export default function MistakeBook({
  accountKey,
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
      return JSON.parse(sessionStorage.getItem(stateKey)) || {};
    } catch {
      return {};
    }
  });
  const [filter, setFilter] = useState(
      stored.filter || (counts.pending || !counts.total ? "pending" : "done"),
    ),
    [query, setQuery] = useState(stored.query ?? ""),
    [page, setPage] = useState(stored.page || 1),
    [packet, setPacket] = useState(null),
    [error, setError] = useState(""),
    [reload, setReload] = useState(0);
  const [adding, setAdding] = useState(false);
  const [recall, setRecall] = useState(false);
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
      if (top > 0) pane.scrollTop = top;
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
        <button className="chip" onClick={() => setAdding(true)}>
          收录错题
        </button>
        <button
          className="chip"
          onClick={() => window.print()}
          disabled={!data?.items.length}
        >
          打印本页复习单
        </button>
      </div>
      {recall && data?.items.length > 0 && (
        <RecallSheet items={data.items} repeat={repeat} close={() => setRecall(false)} />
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
      <div className="book-controls">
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
      </div>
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
          {data.items.map((a) => (
            <MistakeCard
              key={a.id}
              item={a}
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
