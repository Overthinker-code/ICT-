import React, { useEffect, useRef, useState } from "react";
import {
  FileText,
  Library,
  RotateCw,
  X,
  ChevronLeft,
  ChevronRight,
  Upload,
  PanelRightClose,
} from "lucide-react";
import Answer from "./AnswerView.jsx";
import QuestionPicker from "./QuestionPicker.jsx";
import { api } from "./api.js";

export const accept = ".pdf,.txt,.md,.markdown,image/png,image/jpeg,image/webp,image/avif,image/heic,image/heif";
export function sizeLabel(n) {
  return n < 1048576
    ? Math.max(1, Math.round(n / 1024)) + " KB"
    : (n / 1048576).toFixed(1) + " MB";
}
// A pending upload can finish after the person has opened storage settings.
// Changes carry no file or account data.
const changes = new EventTarget();
export function watchMaterials(refresh) {
  changes.addEventListener("change", refresh);
  return () => changes.removeEventListener("change", refresh);
}
function changed() {
  changes.dispatchEvent(new Event("change"));
}
export async function upload(file, { batch = false } = {}) {
  if (!file.size || file.size > 20 * 1048576)
    throw Error("请选择 20 MB 以内的非空文件");
  const res = await fetch(
    "/api/materials?name=" + encodeURIComponent(file.name || "截图.png"),
    {
      method: "POST",
      headers: { "Content-Type": "application/octet-stream" },
      body: file,
    },
  );
  const result = await res.json();
  if (!res.ok) throw Error(result.error || "上传失败");
  if (!batch) changed();
  return result;
}
export function useQueue(notify) {
  const [items, setItems] = useState([]),
    current = useRef([]),
    epoch = useRef(0);
  function change(fn) {
    current.current = fn(current.current);
    setItems(current.current);
  }
  async function process(item) {
    const gen = epoch.current;
    change((list) =>
      list.map((x) =>
        x.key === item.key ? { ...x, status: "loading", error: "" } : x,
      ),
    );
    try {
      const doc = await upload(item.file);
      if (epoch.current !== gen) return;
      change((list) =>
        list.some((x) => x.key !== item.key && x.doc?.id === doc.id)
          ? list.filter((x) => x.key !== item.key)
          : list.map((x) =>
              x.key === item.key ? { ...x, doc, status: "ready" } : x,
            ),
      );
    } catch (e) {
      if (epoch.current === gen)
        change((list) =>
          list.map((x) =>
            x.key === item.key
              ? {
                  ...x,
                  error: e.message,
                  retryable: e instanceof TypeError || e.name === "AbortError",
                  status: "error",
                }
              : x,
          ),
        );
    }
  }
  function add(files) {
    const room = 5 - current.current.length,
      incoming = Array.from(files);
    if (incoming.length > room) notify("每轮最多 5 个附件");
    const batch = incoming
      .slice(0, room)
      .map((file) => ({ file, key: crypto.randomUUID(), status: "loading" }));
    change((list) => [...list, ...batch]);
    for (const item of batch) void process(item);
  }
  function clear() {
    epoch.current++;
    change(() => []);
  }
  function restore(list) {
    epoch.current++;
    change(() => list);
    for (const item of list)
      if (
        item.status === "loading" ||
        (item.status === "error" && item.retryable)
      )
        void process(item);
  }
  return {
    items,
    add,
    restore,
    selectQuestion(doc,selection) {
      if (!current.current.some(x=>x.doc?.id===doc.id) && current.current.length>=5) {notify("每轮最多 5 个附件，请先移除一份。");return false;}
      const item={key:crypto.randomUUID(),doc,status:"ready",file:{name:doc.name,size:doc.size},selection};
      change(list=>list.some(x=>x.doc?.id===doc.id)?list.map(x=>x.doc?.id===doc.id?{...x,selection}:x):[...list,item]);
      return true;
    },
    retry: process,
    remove: (key) => change((list) => list.filter((x) => x.key !== key)),
    clear,
  };
}
export function FileQueue({ queue, preview, busy, exclude, toggle }) {
  if (!queue.items.length) return null;
  return (
    <div className="file-queue">
      {queue.items.map((item) => (
        <div className="file-chip" key={item.key}>
          {item.doc?.mime.startsWith("image/") ? (
            <img src={"/api/materials/" + item.doc.id + "/page/1"} alt="" />
          ) : (
            <FileText size={18} />
          )}
          <button
            type="button"
            disabled={!item.doc}
            onClick={() => preview({...item.doc,selection:item.selection})}
          >
            <b>{item.file.name}</b>
            <small>
              {item.error ||
                (item.status === "loading"
                  ? "正在处理…"
                  : item.selection ? (item.selection.question || "已选题") + " · 第 "+item.selection.regions[0].page+" 页" : sizeLabel(item.file.size))}
            </small>
          </button>
          {item.doc && (item.doc.mime.startsWith("image/") || item.doc.mime==="application/pdf") && (
            <button type="button" className="pick-question" aria-label={"选题 "+item.file.name} onClick={()=>preview({...item.doc,selection:item.selection,pickQuestion:true})}>选题</button>
          )}
          {item.doc && (
            <input
              type="checkbox"
              aria-label={"本轮参考 " + item.file.name}
              title="本轮参考"
              checked={!exclude.includes(item.doc.id)}
              disabled={busy}
              onChange={() => toggle(item.doc.id)}
            />
          )}
          {item.error && (
            <button
              type="button"
              aria-label={"重试 " + item.file.name}
              onClick={() => queue.retry(item)}
            >
              <RotateCw size={13} />
            </button>
          )}
          <button
            type="button"
            disabled={busy}
            aria-label={"移除 " + item.file.name}
            onClick={() => queue.remove(item.key)}
          >
            <X size={13} />
          </button>
        </div>
      ))}
    </div>
  );
}
export function Sheet({ title, close, children, wide = false }) {
  const el = useRef(null);
  useEffect(() => {
    const node = el.current;
    node.showModal();
    return () => node.close();
  }, []);
  return (
    <dialog
      className={"sheet" + (wide ? " wide-sheet" : "")}
      ref={el}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
    >
      <header>
        <h2>{title}</h2>
        <button className="icon" aria-label="关闭窗口" onClick={close}>
          <X size={18} />
        </button>
      </header>
      {children}
    </dialog>
  );
}
export function SourceViewer({
  source,
  close,
  dock = false,
  accountKey,
  askSource,
  studyQuestion,
}) {
  const pageKey = "whatif:page:" + accountKey + ":" + source.id;
  const [picking, setPicking] = useState(!!(source.pickQuestion || source.selection));
  const [raw, setRaw] = useState(false),
    [transcript, setTranscript] = useState(false),
    [selected, setSelected] = useState("");
  const [page, setPage] = useState(() => {
      if (source.page) return source.page;
      if (source.selection) return source.selection.regions[0].page;
      try {
        return Math.max(1, Number(sessionStorage.getItem(pageKey)) || 1);
      } catch {
        return 1;
      }
    }),
    [doc, setDoc] = useState(null),
    [txt, setTxt] = useState(""),
    [message, setMessage] = useState(""),
    [working, setWorking] = useState(false);
  const url = "/api/materials/" + source.id + "/page/" + page;
  useEffect(() => {
    let active = true;
    api("materials/" + source.id)
      .then((x) => active && setDoc(x))
      .catch((e) => active && setMessage(e.message));
    return () => {
      active = false;
    };
  }, [source.id]);
  useEffect(() => {
    let active = true;
    setTxt("");
    setSelected("");
    if (doc && (doc.mime.startsWith("text/") || transcript))
      fetch(url + (transcript && !doc.mime.startsWith("text/") ? "/text" : ""))
        .then((r) => {
          if (!r.ok) throw Error("原文读取失败");
          return r.text();
        })
        .then((x) => active && setTxt(x))
        .catch((e) => active && setMessage(e.message));
    return () => {
      active = false;
    };
  }, [doc, url, transcript]);
  useEffect(() => {
    if (!doc) return;
    if (!Number.isSafeInteger(page) || page > doc.pages) {
      setPage(1);
      return;
    }
    try {
      sessionStorage.setItem(pageKey, String(page));
    } catch {}
  }, [doc, page, pageKey]);
  const isMarkdown = /[.](md|markdown)$/i.test(doc?.name || "");
  const info = doc?.index.find((x) => x.page === page);
  async function ocr() {
    setWorking(true);
    setMessage("");
    try {
      const r = await api("materials/" + source.id + "/ocr", "POST", { page });
      setDoc(await api("materials/" + source.id));
      setMessage(
        "已识别本页。公式与上下标请对照原图。\n" + r.body.slice(0, 900),
      );
    } catch (e) {
      setMessage(e.message);
    } finally {
      setWorking(false);
    }
  }
  function readSelection(e) {
    const sel = window.getSelection();
    setSelected(
      sel && e.currentTarget.contains(sel.anchorNode)
        ? sel.toString().trim().slice(0, 500)
        : "",
    );
  }
  const body = (
    <>
      {doc && (
        <div className="viewer-nav">
          <button
            className="icon"
            disabled={working || page === 1}
            aria-label="上一页"
            onClick={() => {
              setMessage("");
              setPage(page - 1);
            }}
          >
            <ChevronLeft size={15} />
          </button>
          <a
            href={"/api/materials/" + source.id + "/original"}
            download={source.name}
          >
            下载原件
          </a>
          <label>
            第{" "}
            <input
              aria-label="原文页码"
              type="number"
              min="1"
              max={doc.pages}
              disabled={working}
              value={page}
              onChange={(e) => {
                const n = Number(e.target.value);
                if (Number.isInteger(n) && n >= 1 && n <= doc.pages) {
                  setMessage("");
                  setPage(n);
                }
              }}
            />{" "}
            / {doc.pages} 页
          </label>
          <button
            className="icon"
            disabled={working || page === doc.pages}
            aria-label="下一页"
            onClick={() => {
              setMessage("");
              setPage(page + 1);
            }}
          >
            <ChevronRight size={15} />
          </button>
          {!picking && (doc.mime === "application/pdf" || doc.mime.startsWith("image/")) && (!info?.chars || info.ocr > 0) && (
            <button disabled={working} onClick={ocr}>
              {working ? "正在识别…" : "识别本页文字"}
            </button>
          )}
        </div>
      )}
      {doc && !doc.mime.startsWith("text/") && !picking && <button className="chip" type="button" onClick={()=>setPicking(true)}>圈选题目与附图</button>}
      {picking && doc && <QuestionPicker doc={doc} page={page} setPage={setPage} initial={source.selection} use={studyQuestion} close={()=>setPicking(false)}/>}
      {!picking && source.excerpt && source.page === page && (
        <blockquote>{source.excerpt}</blockquote>
      )}
      {message && (
        <p className="notice" role="status">
          {message}
        </p>
      )}
      {!picking && info?.ocr > 0 && <small>OCR 转写 · 请对照原图核对公式</small>}
      {!picking && doc && !doc.mime.startsWith("text/") && info?.chars > 0 && (
        <button className="chip" onClick={() => setTranscript(!transcript)}>
          {transcript ? "查看原图" : "选读本页文字"}
        </button>
      )}
      {!picking && selected && askSource && (
        <button className="chip" onClick={() => askSource(doc, page, selected)}>
          用选中内容追问
        </button>
      )}
      <div
        hidden={picking}
        className="source-view"
        onPointerUp={readSelection}
        onKeyUp={readSelection}
        onTouchEnd={readSelection}
      >
        {doc ? (
          doc.mime.startsWith("text/") || transcript ? (
            <>
              {isMarkdown && (
                <button className="chip" onClick={() => setRaw(!raw)}>
                  {raw ? "阅读排版" : "查看原文"}
                </button>
              )}
              {isMarkdown && !raw ? <Answer text={txt} /> : <pre>{txt}</pre>}
            </>
          ) : (
            <img
              key={url}
              src={url}
              alt={doc.name + " 第 " + page + " 页原图"}
              onError={() => setMessage("原图读取失败，请重新打开")}
            />
          )
        ) : (
          <p>正在打开原文…</p>
        )}
      </div>
    </>
  );
  return dock ? (
    <aside className="canvas source-dock" aria-label="原文预览">
      <header>
        <FileText size={16} aria-hidden="true" />
        <span title={source.name}>{source.name}</span>
        <div className="flexspacer" />
        <button
          type="button"
          className="icon"
          aria-label="关闭原文"
          onClick={close}
        >
          <PanelRightClose />
        </button>
      </header>
      <div className="source-dock-body">{body}</div>
    </aside>
  ) : (
    <Sheet title={source.name} close={close} wide>
      {body}
    </Sheet>
  );
}
export function LibraryPanel({
  project,
  docs,
  refresh,
  exclude,
  setExclude,
  close,
  preview,
  notify,
}) {
  const picker = useRef(null),
    [busy, setBusy] = useState(false),
    [remove, setRemove] = useState(null),
    [search, setSearch] = useState("");
  async function add(files) {
    setBusy(true);
    try {
      for (const file of files) {
        const d = await upload(file, { batch: true });
        await api("projects/" + project + "/materials/" + d.id, "PUT");
      }
    } catch (e) {
      notify(e.message);
    } finally {
      changed();
      await refresh();
      setBusy(false);
    }
  }
  return (
    <Sheet title={project ? "课题资料库" : "本轮来源"} close={close}>
      <div className="library-bar">
        <input
          placeholder="查找课题资料"
          aria-label="查找课题资料"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        {project && (
          <button disabled={busy} onClick={() => picker.current.click()}>
            <Upload size={14} />
            {busy ? "正在导入" : "导入资料"}
          </button>
        )}
        <input
          type="file"
          ref={picker}
          hidden
          multiple
          accept={accept}
          onChange={(e) => {
            void add([...e.target.files]);
            e.target.value = "";
          }}
        />
      </div>
      <small className="quiet">
        勾选本轮可参考的资料，点击文件名核对原页。
      </small>
      {docs
        .filter((x) => x.name.toLowerCase().includes(search.toLowerCase()))
        .map((d) => (
          <div className="source-row" key={d.id}>
            <input
              type="checkbox"
              aria-label={"参考 " + d.name}
              checked={!exclude.includes(d.id)}
              onChange={() =>
                setExclude((prev) =>
                  prev.includes(d.id)
                    ? prev.filter((x) => x !== d.id)
                    : [...prev, d.id],
                )
              }
            />
            <FileText size={16} />
            <button className="source-name" onClick={() => preview(d)}>
              {d.name}
              <small>
                {d.chatOnly ? "本对话 · " : ""}
                {d.pages} 页 · {sizeLabel(d.size)}
              </small>
            </button>
            {!d.chatOnly && (
              <button
                className="icon"
                aria-label={"移出课题 " + d.name}
                onClick={() => setRemove(d)}
              >
                <X size={15} />
              </button>
            )}
          </div>
        ))}
      {!docs.length && (
        <div className="blank-library">
          <Library size={30} />
          <p>拖入对话的讲义会保存在这里，也可以直接导入。</p>
        </div>
      )}
      {remove && (
        <div className="confirm-line">
          从课题移出「{remove.name}」？历史引用仍可打开。
          <button
            onClick={async () => {
              try {
                await api(
                  "projects/" + project + "/materials/" + remove.id,
                  "DELETE",
                );
                setRemove(null);
                changed();
                await refresh();
              } catch (e) {
                notify(e.message);
              }
            }}
          >
            确认移出
          </button>
          <button onClick={() => setRemove(null)}>取消</button>
        </div>
      )}
    </Sheet>
  );
}
