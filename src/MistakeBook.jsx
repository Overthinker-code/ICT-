import React, { useState, useEffect } from "react";
import {
  BookOpen,
  ChevronLeft,
  ChevronRight,
  RotateCcw,
  Search,
} from "lucide-react";
import { api } from "./api.js";
const Answer = React.lazy(() => import("./Answer.jsx"));

function MistakeCard({ item, onReview, onOriginal, onSaved }) {
  const [note, setNote] = useState(item.note),
    [status, setStatus] = useState(""),
    [saving, setSaving] = useState(false);
  return (
    <article className="mistake-card">
      <header>
        <div>
          <small>
            {item.project_name || "对话"} · {item.topic}
          </small>
        </div>
        <span className={"review-state" + (item.last_correct ? " passed" : "")}>
          {item.last_correct
            ? "变式已答对"
            : item.tries
              ? "变式需再练"
              : "待复习"}
        </span>
      </header>
      <React.Suspense fallback={<p>{item.prompt}</p>}>
        <Answer text={item.prompt} />
      </React.Suspense>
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
        {item.tries > 0 && <small>已完成 {item.tries} 次变式</small>}
      </div>
      <details>
        <summary>查看作答与错因笔记{item.note ? " · 已记录" : ""}</summary>
        <div className="answer-pair">
          <div>
            <small>我的作答</small>
            <span>{item.submitted}</span>
          </div>
          <div>
            <small>参考答案</small>
            <strong>{String(item.reference)}</strong>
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

export default function MistakeBook({ counts, review, original }) {
  const [filter, setFilter] = useState(
      counts.pending || !counts.total ? "pending" : "done",
    ),
    [query, setQuery] = useState(""),
    [page, setPage] = useState(1),
    [packet, setPacket] = useState(null),
    [error, setError] = useState(""),
    [reload, setReload] = useState(0);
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
    <section className="mistake-book" aria-label="个人错题本">
      <div className="book-title">
        <BookOpen size={20} />
        <h2>我的错题本</h2>
      </div>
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
        <label className="book-search">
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
          />
        </label>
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
        </div>
      )}
    </section>
  );
}
