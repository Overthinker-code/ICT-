import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  Archive,
  ArrowUpRight,
  PanelsTopLeft,
  FolderPlus,
  SlidersHorizontal,
  Pencil,
  FolderInput,
  PlusCircle,
  Undo2,
  ChevronDown,
  ChevronRight,
  Folder,
  MessageSquare,
  MoreHorizontal,
  Pin,
  Plus,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { Sheet } from "./Materials.jsx";
import { api } from "./api.js";
import "./starter.css";

// Use the same artifact link as the library. A chat can contain several
// experiments, and the last pane the student closed may be a different one.
function RecentDiagram({state,history,hidden}) {
  const [figure,setFigure]=useState(null);
  useEffect(()=>{
    let active=true;
    api("figures").then(({items})=>{
      if(active)setFigure(items[0]??null);
    }).catch(()=>{if(active)setFigure(null);});
    return ()=>{active=false;};
  },[state.chats]);
  if(hidden||!figure)return null;
  const entry=state.chats.find(c=>c.id===figure.chat);
  const project=state.projects.find(p=>p.id===entry?.project);
  if(!entry||entry.deleted||entry.archived||project?.deleted||project?.archived)return null;
  return <button type="button" className="resume-diagram" title={figure.title}
    onClick={()=>history(entry,null,state.supportsEffort,figure.message,state.accountKey,figure.id)}>
    <PanelsTopLeft size={17}/>
    <span><small>继续上次图解</small><b>{figure.title}</b></span>
    <ArrowUpRight size={14}/>
  </button>;
}

function NavRow({
  item,
  kind,
  active,
  expanded,
  select,
  toggle,
  onAction,
  editing,
  setEditing,
}) {
  const [value, setValue] = useState(""),
    [menu, setMenu] = useState(null),
    anchor = useRef(null),
    label = useRef(null),
    popup = useRef(null),
    singleClick = useRef(null);
  useEffect(() => () => clearTimeout(singleClick.current), []);
  const name = item.name || item.title,
    project = kind === "projects";
  function startEdit() {
    setMenu(null);
    setValue(name);
    setEditing(item.id);
  }
  function finishEdit() {
    setEditing(current => current === item.id ? null : current);
    requestAnimationFrame(() => {
      if (document.activeElement === document.body) label.current?.focus({ preventScroll:true });
    });
  }
  function show(x, y) {
    clearTimeout(singleClick.current);
    setMenu({ left: x, top: y });
  }
  useLayoutEffect(() => {
    if (!menu || !popup.current) return;
    const el = popup.current,
      r = el.getBoundingClientRect();
    el.style.left =
      Math.max(6, Math.min(menu.left, innerWidth - r.width - 6)) + "px";
    el.style.top =
      Math.max(6, Math.min(menu.top, innerHeight - r.height - 6)) + "px";
    el.querySelector("button")?.focus({ preventScroll:true });
  }, [menu]);
  useEffect(() => {
    if (!menu) return;
    function outside(e) {
      if (
        !popup.current?.contains(e.target) &&
        !anchor.current?.contains(e.target)
      )
        setMenu(null);
    }
    function key(e) {
      if (e.key === "Escape") {
        e.preventDefault();
        setMenu(null);
        anchor.current?.focus();
      }
    }
    const dismiss = () => setMenu(null);
    window.addEventListener("resize", dismiss);
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", key);
    return () => {
      window.removeEventListener("resize", dismiss);
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", key);
    };
  }, [menu]);
  const actions = item.deleted
    ? [
        ["restore", "恢复"],
        ["purge", "永久删除"],
      ]
    : [
        ...(project
          ? [["new", "新建对话"]]
          : [
              ["move", "移至课题"],
              ["pin", item.pinned ? "取消置顶" : "置顶对话"],
            ]),
        ["rename", "重命名"],
        ["archive", item.archived ? "取消归档" : "归档"],
        ["trash", "移入回收站"],
      ];
  return (
    <div
      className={"nav-row" + (active ? " active" : "")}
      onContextMenu={(e) => {
        e.preventDefault();
        show(e.clientX, e.clientY);
      }}
    >
      {project && !item.deleted && (
        <button
          className="tree-toggle"
          aria-label={(expanded ? "收起 " : "展开 ") + name}
          aria-expanded={!!expanded}
          onClick={toggle}
        >
          {expanded ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
        </button>
      )}
      {editing === item.id ? (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (
              value.trim() &&
              (value.trim() === name || await onAction("rename", item, kind, value.trim()))
            )
              finishEdit();
          }}
        >
          <input
            aria-label="编辑名称"
            maxLength={project ? 50 : 80}
            autoFocus
            onFocus={(e) => e.target.select()}
            value={value}
            onChange={(e) => setValue(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape" && !e.nativeEvent.isComposing) {
                e.preventDefault();
                finishEdit();
              }
            }}
          />
        </form>
      ) : (
        <button
          ref={label}
          className="nav-name"
          data-item={item.id}
          aria-current={active ? "page" : undefined}
          aria-keyshortcuts={item.deleted ? "Shift+F10" : "F2 Shift+F10"}
          title={name}
          onClick={(e) => {
            if (e.detail === 0 || e.nativeEvent.pointerType === "touch") {
              select();
              return;
            }
            if (e.detail !== 1) return;
            clearTimeout(singleClick.current);
            singleClick.current = setTimeout(select, 220);
          }}
          onDoubleClick={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            show(e.clientX || r.left, e.clientY || r.bottom);
          }}
          onKeyDown={(e) => {
            if (e.key === "F2" && !item.deleted) {
              e.preventDefault();
              startEdit();
            } else if (
              e.key === "ContextMenu" ||
              (e.shiftKey && e.key === "F10")
            ) {
              e.preventDefault();
              const r = e.currentTarget.getBoundingClientRect();
              show(r.left, r.bottom);
            }
          }}
        >
          {project ? (
            <Folder size={15} />
          ) : item.pinned ? (
            <Pin size={14} />
          ) : (
            <MessageSquare size={14} />
          )}
          <span>{name}</span>
        </button>
      )}
      <button
        ref={anchor}
        className="nav-more"
        aria-label={name + " 的操作"}
        aria-haspopup="menu"
        aria-expanded={!!menu}
        onClick={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          if (menu) setMenu(null);
          else show(r.right, r.top);
        }}
      >
        <MoreHorizontal size={15} />
      </button>
      {menu &&
        createPortal(
          <div
            className="nav-menu"
            role="menu"
            aria-label={name + " 的操作菜单"}
            ref={popup}
            style={menu}
            onKeyDown={(e) => {
              if (e.key === "Tab") {
                setMenu(null);
                anchor.current?.focus();
                return;
              }
              if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(e.key)) return;
              e.preventDefault();
              const b = [...popup.current.querySelectorAll("button")];
              const offset = e.key === "ArrowDown" ? 1 : -1;
              const next = (b.indexOf(document.activeElement) + b.length + offset) % b.length;
              b[e.key === "Home" ? 0 : e.key === "End" ? b.length - 1 : next]?.focus();
            }}
          >
            {actions.map(([key, label]) => {
              const Icon = {
                move: FolderInput,
                pin: Pin,
                rename: Pencil,
                archive: Archive,
                trash: Trash2,
                purge: Trash2,
                restore: Undo2,
                new: PlusCircle,
              }[key];
              return (
                <button
                  role="menuitem"
                  key={key}
                  className={["trash", "purge"].includes(key) ? "danger" : ""}
                  onClick={e => {
                    setMenu(null);
                    if (key === "rename") startEdit();
                    else onAction(key, item, kind, undefined, e.detail === 0);
                  }}
                >
                  <Icon size={14} />
                  {label}
                </button>
              );
            })}
          </div>,
          document.body,
        )}
    </div>
  );
}

// Keep one reversible sidebar edit. Preserve native undo in every text field.
function UndoNotice({ notice, change, mutate, returnFocus }) {
  const [busy, setBusy] = useState(false);
  const [focused, setFocused] = useState(false);
  const [hovered, setHovered] = useState(false);
  const button = useRef(null);
  useLayoutEffect(() => {
    if (notice.keyboard) button.current?.focus();
  }, [notice]);
  function dismiss() {
    change(current => current === notice ? null : current);
  }
  useEffect(() => {
    if (focused || hovered || busy) return;
    const timer = setTimeout(dismiss, 12000);
    return () => clearTimeout(timer);
  }, [notice, focused, hovered, busy]);
  useEffect(() => {
    const sidebar = button.current?.closest("aside");
    function undoShortcut(e) {
      if (e.defaultPrevented || e.isComposing || e.repeat || e.altKey || e.shiftKey ||
          !(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== "z" ||
          e.target.closest("input,textarea,select,[contenteditable],dialog")) return;
      e.preventDefault();
      button.current?.click();
    }
    sidebar?.addEventListener("keydown",undoShortcut);
    return () => sidebar?.removeEventListener("keydown",undoShortcut);
  }, []);
  return <div className="sidebar-undo" onPointerEnter={() => setHovered(true)} onPointerLeave={() => setHovered(false)}
    onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
    onKeyDown={e => {
      if (!busy && e.key === "Escape") { e.preventDefault(); dismiss(); returnFocus(); }
    }}>
    <span role="status" id="workspace-action-status">{busy ? "正在撤销…" : notice.message}</span>
    <button type="button" ref={button} aria-describedby="workspace-action-status" aria-keyshortcuts="Meta+z Control+z" disabled={busy}
      onClick={async e => {
        const keyboard = e.detail === 0;
        setBusy(true);
        if (await mutate(notice.url, notice.method, notice.data)) {
          dismiss();
          if (keyboard) returnFocus();
        }
        setBusy(false);
      }}>
      <Undo2 size={14}/>撤销
    </button>
    <button type="button" aria-label="关闭撤销提示" onClick={e => {
      dismiss();
      if (e.detail === 0) returnFocus();
    }} disabled={busy}><X size={13}/></button>
  </div>;
}

export default function WorkspaceNav({
  state,
  project,
  chat,
  reset,
  openDraft,
  history,
  dialog,
  mutate,
  notify,
  view,
  trashVisit,
}) {
  const searchInput=useRef(null), list=useRef(null);
  const [bucket, setBucket] = useState("active"),
    [search, setSearch] = useState(""),
    [expanded, setExpanded] = useState({}),
    [editing, setEditing] = useState(null),
    [undo, setUndo] = useState(null),
    [confirm, setConfirm] = useState(null),
    [mode, setMode] = useState(""),
    [saving, setSaving] = useState(false);
  useEffect(() => {
    if (trashVisit) {
      setSearch("");
      setBucket(trashVisit.bucket ?? "trash");
    }
  }, [trashVisit]);
  // A newer edit, deletion or account switch must invalidate the old action.
  const current = undo && state[undo.kind].find(item => item.id === undo.id);
  const canUndo = current && current[undo.field] === undo.expected && current.deleted === undo.deleted;
  useEffect(() => {
    if (undo && !canUndo) setUndo(null);
  }, [undo,canUndo]);
  const projects = new Map(state.projects.map((p) => [p.id, p]));
  function remember(result, { kind, item, field, ...action }) {
    const saved = result[kind].find(entry => entry.id === item.id);
    if (!saved || saved[field] === item[field]) return;
    setUndo({ kind, id:item.id, field, expected:saved[field], deleted:saved.deleted, ...action });
  }
  function life(kind, item, action, choice, keyboard) {
    const url = kind + "/" + item.id + "/lifecycle";
    return mutate(url, "POST", { action, mode:choice, confirm:action === "purge" }, result => {
      if (action === "trash" && choice !== "keep") {
        remember(result, { kind, item, field:"deleted", message:"已移入回收站", url, method:"POST", data:{ action:"restore" }, keyboard });
      } else {
        // "keep" detaches all children. Restoring the project alone cannot reverse it.
        setUndo(null);
        notify(action === "restore" ? "已恢复" : action === "purge" ? "已永久删除" : "课题已移入回收站，对话已保留");
      }
      if ((item.id === chat || item.id === project) && action !== "restore")
        reset();
      setConfirm(null);
    });
  }
  async function act(action, item, kind, value, keyboard) {
    const url = kind + "/" + item.id;
    function patch(field, next, message) {
      const previous = typeof next === "boolean" ? !!item[field] : item[field];
      return mutate(url, "PATCH", { [field]:next }, result =>
        remember(result, { kind, item, field, message, url, method:"PATCH", data:{ [field]:previous }, keyboard }));
    }
    if (action === "new") {
      openDraft(item.id);
      return;
    }
    if (action === "rename")
      return patch(kind === "projects" ? "name" : "title", value, "已重命名");
    if (action === "move") {
      dialog({ type: "move", id: item.id, project: item.project });
      return;
    }
    if (action === "pin") return patch("pinned", !item.pinned, item.pinned ? "已取消置顶" : "已置顶对话");
    if (action === "archive") {
      if (
        (await patch("archived", !item.archived, item.archived ? "已取消归档" : "已归档")) &&
        (item.id === chat || item.id === project)
      )
        reset();
      return;
    }
    if (action === "restore") return life(kind, item, action);
    setMode("");
    setConfirm({ kind, item, action });
  }
  function row(item, kind) {
    const isProj = kind === "projects";
    return (
      <NavRow
        key={item.id}
        {...{ item, kind, editing, setEditing }}
        active={
          view === "home" && (isProj ? item.id === project : item.id === chat)
        }
        expanded={expanded[item.id]}
        toggle={() => setExpanded((v) => ({ ...v, [item.id]: !v[item.id] }))}
        select={() => {
          if (item.deleted) return;
          if (isProj) {
            openDraft(item.id);
            setExpanded((v) => ({ ...v, [item.id]: true }));
          } else history(item);
        }}
        onAction={act}
      />
    );
  }
  const term=search.trim().normalize("NFKC").toLowerCase();
  const matches = (s) => s.normalize("NFKC").toLowerCase().includes(term);
  const ps = state.projects.filter(
    (p) =>
      (bucket === "trash"
        ? !!p.deleted
        : !p.deleted && !!p.archived === (bucket === "archive")) &&
      matches(p.name),
  );
  const cs = state.chats.filter((c) => {
    const p = projects.get(c.project);
    return (
      (bucket === "trash"
        ? !!c.deleted && !p?.deleted
        : !c.deleted &&
          !p?.deleted &&
          (!!c.archived || !!p?.archived) === (bucket === "archive")) &&
      matches(c.title)
    );
  });
  const browsing=bucket==="active"&&!term;
  const standalone=cs.filter(c=>!browsing||(!c.project&&!c.pinned));
  const hasHistory=state.projects.length>0||state.chats.length>0;
  return (
    <>
      {(hasHistory||!browsing) && <div className="nav-filter-bar">
        <div className="history-search">
          <Search size={14} />
          <input
            ref={searchInput}
            placeholder="搜索课题和对话"
            aria-label="搜索课题和对话"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={e=>{
              if(e.nativeEvent.isComposing)return;
              if(e.key==="Escape" && search) {
                e.preventDefault();
                setSearch("");
              } else if(e.key==="ArrowDown") {
                e.preventDefault();
                list.current?.querySelector(".nav-name")?.focus();
              }
            }}
          />
          {search && <button type="button" aria-label="清空搜索" onClick={()=>{
            searchInput.current?.focus();
            setSearch("");
          }}><X size={13}/></button>}
        </div>
        <label
          title="筛选课题和对话"
          className={"nav-filter" + (bucket !== "active" ? " selected" : "")}
        >
          <SlidersHorizontal size={15} />
          <select
            aria-label="筛选课题和对话"
            value={bucket}
            onChange={(e) => {
              setSearch("");
              setBucket(e.target.value);
            }}
          >
            <option value="active">活跃列表</option>
            <option value="archive">已归档</option>
            <option value="trash">回收站</option>
          </select>
        </label>
      </div>}
      <div ref={list} className={"history"+(!hasHistory&&browsing?" history-empty":"")}
        onKeyDown={e=>{
          if(e.defaultPrevented || !e.target.matches(".nav-name") || !["ArrowUp","ArrowDown","Home","End"].includes(e.key))return;
          e.preventDefault();
          const names=[...list.current.querySelectorAll(".nav-name")];
          const step=names.indexOf(e.target)+(e.key==="ArrowDown"?1:-1);
          const index=e.key==="Home"?0:e.key==="End"?names.length-1:step;
          (index<0?searchInput.current:names[index])?.focus();
        }}>
        {view==="home" && !project && !chat && state.chats.length>0 &&
          <RecentDiagram key={state.accountKey} state={state} history={history} hidden={!browsing}/>}
        {bucket !== "active" && (
          <div className="sidelabel">
            {bucket === "trash" ? "回收站" : "已归档"}
            <button onClick={() => setBucket("active")}>返回</button>
          </div>
        )}
        {browsing && cs.some((c) => c.pinned) && (
          <>
            <div className="sidelabel">置顶</div>
            {cs.filter((c) => c.pinned).map((c) => row(c, "chats"))}
          </>
        )}
        {ps.length>0 && <div className="sidelabel">
          课题
          {bucket === "active" && (
            <button
              className="icon add"
              aria-label="新建课题"
              onClick={() => dialog({ type: "create" })}
            >
              <Plus size={14} />
            </button>
          )}
        </div>}
        {ps.map((p) => (
          <React.Fragment key={p.id}>
            {row(p, "projects")}
            {browsing && expanded[p.id] && (
              <div className="tree-chats">
                {cs
                  .filter((c) => c.project === p.id)
                  .map((c) => row(c, "chats"))}
              </div>
            )}
          </React.Fragment>
        ))}
        {!ps.length && browsing && (
          <button
            className="first-project"
            title="把同一主题的对话和资料放在一起"
            onClick={() => dialog({ type: "create" })}
          >
            <FolderPlus size={15} />
            新建课题
          </button>
        )}
        {standalone.length>0 && <div className="sidelabel">对话</div>}
        {standalone.map(c=>row(c,"chats"))}
        {!cs.length&&!ps.length&&!browsing && (
          <small role="status">{search ? "没有匹配的课题或对话" : bucket==="archive" ? "还没有归档内容" : "回收站为空"}</small>
        )}
      </div>
      {canUndo && <UndoNotice notice={undo} change={setUndo} mutate={mutate}
        returnFocus={() => requestAnimationFrame(() => {
          // A new keystroke may already have opened another menu or editor.
          if (document.activeElement !== document.body || document.querySelector(".nav-menu,dialog[open]")) return;
          const item = Array.from(list.current?.querySelectorAll(".nav-name") ?? []).find(el => el.dataset.item === undo.id);
          (item ?? searchInput.current)?.focus();
        })}/>}
      {confirm && (
        <Sheet
          title={confirm.action === "purge" ? "永久删除" : "移入回收站"}
          close={() => !saving && setConfirm(null)}
        >
          <p>
            「{confirm.item.name || confirm.item.title}」包含{" "}
            {confirm.item.chatCount ?? 1} 个对话，关联 {confirm.item.mistakes}{" "}
            道错题。
          </p>
          {confirm.action === "trash" && confirm.kind === "projects" ? (
            <fieldset>
              {[
                ["keep", "保留对话", "对话将独立保留，原有引用和错题仍可打开。恢复课题时不会自动移回。"],
                ["group", "整组移入回收站", "恢复课题时，一起恢复其中的对话。"],
              ].map(([v, l, h]) => (
                <label key={v}>
                  <input
                    type="radio"
                    name="delete-mode"
                    checked={mode === v}
                    onChange={() => setMode(v)}
                  />
                  <span>
                    {l}
                    <small>{h}</small>
                  </span>
                </label>
              ))}
            </fieldset>
          ) : (
            <p>
              {confirm.action === "purge"
                ? "永久删除后无法恢复，只被这里使用的资料也会清理。"
                : "错题本将保留题面与笔记。你可以随时恢复这段对话。"}
            </p>
          )}
          <footer>
            <button onClick={() => setConfirm(null)} disabled={saving}>
              取消
            </button>
            <button
              className="danger"
              disabled={
                saving ||
                (confirm.action === "trash" &&
                  confirm.kind === "projects" &&
                  !mode)
              }
              onClick={async e => {
                setSaving(true);
                await life(confirm.kind, confirm.item, confirm.action, mode, e.detail === 0);
                setSaving(false);
              }}
            >
              {confirm.action === "purge" ? "确认永久删除" : "确认移入回收站"}
            </button>
          </footer>
        </Sheet>
      )}
    </>
  );
}
