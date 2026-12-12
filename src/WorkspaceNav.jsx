import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  Archive,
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
} from "lucide-react";
import { Sheet } from "./Materials.jsx";
import { api } from "./api.js";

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
  }, [menu]);
  useEffect(() => {
    if (!menu) return;
    popup.current?.querySelector("button")?.focus();
    function outside(e) {
      if (
        !popup.current?.contains(e.target) &&
        !anchor.current?.contains(e.target)
      )
        setMenu(null);
    }
    function key(e) {
      if (e.key === "Escape") {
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
              (await onAction("rename", item, kind, value.trim()))
            )
              setEditing(null);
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
              if (e.key === "Escape") setEditing(null);
            }}
          />
        </form>
      ) : (
        <button
          className="nav-name"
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
              if (!["ArrowDown", "ArrowUp"].includes(e.key)) return;
              e.preventDefault();
              const b = [...popup.current.querySelectorAll("button")];
              b[
                (b.indexOf(document.activeElement) +
                  b.length +
                  (e.key === "ArrowDown" ? 1 : -1)) %
                  b.length
              ]?.focus();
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
                  onClick={() => {
                    setMenu(null);
                    if (key === "rename") startEdit();
                    else onAction(key, item, kind);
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
export default function WorkspaceNav({
  state,
  project,
  chat,
  reset,
  history,
  dialog,
  mutate,
  notify,
  update,
  view,
  trashVisit,
}) {
  const [bucket, setBucket] = useState("active"),
    [search, setSearch] = useState(""),
    [expanded, setExpanded] = useState({}),
    [editing, setEditing] = useState(null),
    [confirm, setConfirm] = useState(null),
    [mode, setMode] = useState(""),
    [saving, setSaving] = useState(false);
  useEffect(() => {
    if (trashVisit) {
      setSearch("");
      setBucket(trashVisit.bucket ?? "trash");
    }
  }, [trashVisit]);
  const projects = new Map(state.projects.map((p) => [p.id, p]));
  async function life(kind, item, action, choice) {
    try {
      const result = await api(kind + "/" + item.id + "/lifecycle", "POST", {
        action,
        mode: choice,
        confirm: action === "purge",
      });
      update(result);
      if ((item.id === chat || item.id === project) && action !== "restore")
        reset();
      setConfirm(null);
      return true;
    } catch (e) {
      notify(e.message);
      return false;
    }
  }
  async function act(action, item, kind, value) {
    const url = kind + "/" + item.id;
    if (action === "new") {
      reset("home", item.id);
      return;
    }
    if (action === "rename")
      return mutate(
        url,
        "PATCH",
        kind === "projects" ? { name: value } : { title: value },
      );
    if (action === "move") {
      dialog({ type: "move", id: item.id, project: item.project });
      return;
    }
    if (action === "pin") return mutate(url, "PATCH", { pinned: !item.pinned });
    if (action === "archive") {
      if (
        (await mutate(url, "PATCH", { archived: !item.archived })) &&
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
            reset("home", item.id);
            setExpanded((v) => ({ ...v, [item.id]: true }));
          } else history(item);
        }}
        onAction={act}
      />
    );
  }
  const matches = (s) => s.toLowerCase().includes(search.trim().toLowerCase());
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
  return (
    <>
      <div className="nav-filter-bar">
        <label className="history-search">
          <Search size={14} />
          <input
            placeholder="搜索课题和对话"
            aria-label="搜索课题和对话"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </label>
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
      </div>
      <div className="history">
        {bucket !== "active" && (
          <div className="sidelabel">
            {bucket === "trash" ? "回收站" : "已归档"}
            <button onClick={() => setBucket("active")}>返回</button>
          </div>
        )}
        {bucket === "active" && !search && cs.some((c) => c.pinned) && (
          <>
            <div className="sidelabel">置顶</div>
            {cs.filter((c) => c.pinned).map((c) => row(c, "chats"))}
          </>
        )}
        <div className="sidelabel">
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
        </div>
        {ps.map((p) => (
          <React.Fragment key={p.id}>
            {row(p, "projects")}
            {bucket === "active" && !search && expanded[p.id] && (
              <div className="tree-chats">
                {cs
                  .filter((c) => c.project === p.id)
                  .map((c) => row(c, "chats"))}
              </div>
            )}
          </React.Fragment>
        ))}
        {!ps.length && bucket === "active" && !search && (
          <button
            className="first-project"
            onClick={() => dialog({ type: "create" })}
          >
            <Folder size={14} />
            创建第一个课题
          </button>
        )}
        <div className="sidelabel">对话</div>
        {cs
          .filter(
            (c) => bucket !== "active" || search || (!c.project && !c.pinned),
          )
          .map((c) => row(c, "chats"))}
        {!cs.length && (
          <small>
            {search ? "没有匹配的对话" : bucket === "active" ? "暂无对话" : "这里暂无对话"}
          </small>
        )}
      </div>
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
                ["keep", "保留对话", "移回独立对话，原有引用和错题仍可打开。"],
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
              onClick={async () => {
                setSaving(true);
                await life(confirm.kind, confirm.item, confirm.action, mode);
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
