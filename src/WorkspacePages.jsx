import React, { useEffect, useState, useRef } from "react";
import {
  Blocks,
  Compass,
  Orbit,
  Play,
  ChevronRight,
  Database,
  Search,
  ArrowLeft,
  SlidersHorizontal,
  Brain,
  Layers,
  Folder,
  Check,
  X,
  ArrowUpRight,
  ChevronDown,
  ChevronUp,
  LoaderCircle,
  RefreshCw,
  SearchX,
  Archive,
  Trash2,
  ArrowRight,
} from "lucide-react";
import { api } from "./api.js";
import "./study-experience.css";
import { Sheet, sizeLabel, watchMaterials } from "./Materials.jsx";
import { effortLevels } from "./EffortPicker.jsx";
import { DiagramCatalog } from "./DiagramCatalog.jsx";
import FigureLibrary from "./FigureLibrary.jsx";
import "./catalog-desktop.css";
import "./profile-settings.css";

const preferenceGroups = [
  [
    "general",
    "通用",
    SlidersHorizontal,
    {
      readingSize: "外观 显示 正文字号 字体 排版 文字大小 阅读 预览",
      reduceMotion: "减少动态效果 减弱动画 无障碍",
      shortcut: "发送快捷键 键盘 回车 Enter Shift Ctrl Command ⌘ 换行 快速查找",
    },
  ],
  [
    "model",
    "学习与模型",
    Layers,
    {
      studyMode: "新对话默认学习方式 讲解 提示 分步提示 自测",
      effort: "新对话默认推理强度 关闭 低 高 最高",
      weeklyDays: "每周学习天数 目标 近七天 进度",
      runtime: "模型连接详情 服务状态 DeepSeek API",
    },
  ],
  [
    "personal",
    "个性化",
    Brain,
    {
      auto: "自动学习记忆 隐私 偏好 开关",
      trackTopics: "记录学习足迹 记录近期话题 最近主题 记忆 隐私",
      memories: "学习记忆 记忆管理 学习偏好",
      instructions: "学习指令 学习背景 长期要求 自定义 提示词",
      mistakes: "个人错题本 错因笔记 练习 复习",
    },
  ],
  [
    "storage",
    "资料与空间",
    Folder,
    {
      usage: "存储 用量 空间限额 账号限额 文件大小 容量 上传 附件 磁盘 MB",
      saving: "附件归入方式 课题 对话 保存 文件 自动存入 每次询问",
      projects: "管理课题资料 文件",
      drafts: "草稿 未归入对话或课题的文件 清理 上传",
      archive: "查看已归档 归档对话 归档课题",
      trash: "打开回收站 删除 恢复",
    },
  ],
];

export function SettingsPage({
  state,
  mutate,
  profile,
  update,
  notify,
  manageProject,
  trash,
  archive,
  back,
  runtime,
}) {
  const [p, setP] = useState(state.preferences),
    pending = useRef(Promise.resolve()),
    revisions = useRef(new Map()),
    lastWrite = useRef(0),
    [quota, setQuota] = useState(p.quota),
    [inventory, setInventory] = useState(null),
    [remove, setRemove] = useState(null),
    [removing, setRemoving] = useState(false),
    [savingMemory, setSavingMemory] = useState(false);
  const [section, setSection] = useState("general"),
    [search, setSearch] = useState(""),
    [saved, setSaved] = useState("");
  const searchField = useRef(null);
  const term = search.trim().normalize("NFKC").toLowerCase();
  const results = new Set();
  const groups = preferenceGroups.filter(([id, title, , entries]) => {
    if (!term && section !== id) return false;
    let count = 0;
    for (const [key, label] of Object.entries(entries)) {
      if (key === "trackTopics" && state.user.trackTopics === undefined) continue;
      const words = (title + " " + label).toLowerCase();
      if (!term || term.split(/\s+/).every((q) => words.includes(q))) {
        results.add(key);
        count++;
      }
    }
    return count > 0;
  });
  function move(id) {
    setSection(id);
    setSearch("");
    const pane = searchField.current?.closest(".content");
    if (pane) pane.scrollTop = 0;
  }
  function clearSearch() {
    setSearch("");
    searchField.current?.focus();
  }
  // Serialize writes, including memory switches. Otherwise an older, slower
  // dashboard response could overwrite the latest saved preference.
  function save(k, v, memory = false) {
    const revision = ++lastWrite.current;
    revisions.current.set(k, revision);
    setSaved("正在保存…");
    if (memory) setSavingMemory(true);
    else setP((old) => ({ ...old, [k]: v }));
    const work = pending.current.then(async () => {
      let ok = false;
      try {
        ok = await mutate(memory ? "settings" : "preferences", "PUT", { [k]: v });
        if (!ok && !memory && revisions.current.get(k) === revision) {
          const latest = await api("boot");
          if (latest.accountKey === state.accountKey && revisions.current.get(k) === revision) {
            setP((old) => ({ ...old, [k]: latest.preferences[k] }));
            update(latest);
          }
        }
      } catch {
        if (!memory && revisions.current.get(k) === revision)
          setP((old) => ({ ...old, [k]: state.preferences[k] }));
      } finally {
        if (memory) setSavingMemory(false);
        if (lastWrite.current === revision) setSaved(ok ? "已保存" : "保存失败");
      }
      return ok;
    });
    pending.current = work;
    return work;
  }
  const [revision, refresh] = useState(0);
  const requested = results.has("drafts") || results.has("usage") || results.has("projects");
  useEffect(() => {
    if (!requested) {
      setInventory(null);
      return;
    }
    let active = true, timer;
    // Keep this response local. A late storage request must not replace newer
    // preferences, the current chat list or another account's dashboard.
    const stop = watchMaterials(() => {
      clearTimeout(timer);
      timer = setTimeout(() => refresh(n => n + 1), 120);
    });
    api("storage/drafts?summary=1")
      .then((value) => {
        if (!active) return;
        if (Array.isArray(value)) return setInventory({ drafts: value });
        if (value.accountKey !== state.accountKey) throw Error("账号已切换，请刷新后重试。");
        setInventory(value);
      })
      .catch((e) => {
        if (active) setInventory({ error: e.message });
      });
    return () => {
      active = false;
      clearTimeout(timer);
      stop();
    };
  }, [state.accountKey, requested, revision]);
  const drafts = inventory?.drafts;
  const projectsWithFiles = inventory?.projects ?? state.projects.filter(t => !t.deleted && t.bytes > 0);
  const { bytes: used, files } = inventory?.storage ?? state.storage;
  const pct = Math.min(100, (used * 100) / (p.quota * 1048576));
  const over = used > Number(quota) * 1048576;
  function choice(label, key, options, hint) {
    return (
      <label className="pref-line">
        <span>
          {label}
          {hint && <small>{hint}</small>}
        </span>
        <select
          aria-label={label}
          value={p[key]}
          onChange={(e) => save(key, key === "weeklyDays" ? Number(e.target.value) : e.target.value)}
        >
          {options.map(([v, n]) => (
            <option key={v} value={v}>
              {n}
            </option>
          ))}
        </select>
      </label>
    );
  }
  function toggle(label, key, hint, disabled = false) {
    const memory = key === "auto" || key === "trackTopics";
    const checked = memory ? state.user[key] && !disabled : p[key];
    return (
      <label className="pref-line setting-switch">
        <span>
          {label}
          <small>{hint}</small>
        </span>
        <input
          type="checkbox"
          role="switch"
          aria-label={label}
          checked={!!checked}
          disabled={disabled || (memory && savingMemory)}
          onChange={(e) => save(key, e.target.checked, memory)}
        />
      </label>
    );
  }
  function link(key, label, action, detail, Icon) {
    return (
      results.has(key) && (
        <button className="pref-line open-setting" aria-label={label} onClick={action}>
          <span className={Icon ? "settings-location" : undefined}>
            {Icon && <Icon size={16} />}
            {label}
            {detail && <small>{detail}</small>}
          </span>
          <ChevronRight size={16} />
        </button>
      )
    );
  }
  const panels = {
    general: (
      <>
        {results.has("readingSize") && (
          <>
            {choice(
              "正文字号",
              "readingSize",
              [
                ["standard", "标准"],
                ["large", "大"],
              ],
              "调整讲解、错题和资料中的文字大小。",
            )}
            <div className="setting-preview" data-size={p.readingSize}>
              <small>阅读预览</small>
              <p>在椭圆上任意选一点，它到两个焦点的距离之和始终不变。</p>
            </div>
          </>
        )}
        {results.has("reduceMotion") && toggle("减少动态效果", "reduceMotion", "减弱界面动画，方便专注阅读。")}
        {results.has("shortcut") && (
          <>
            {choice(
              "发送快捷键",
              "shortcut",
              [
                ["enter", "Enter 发送"],
                ["mod-enter", "⌘ / Ctrl + Enter 发送"],
              ],
              p.shortcut === "enter" ? "按 Shift + Enter 换行。" : "按 Enter 换行。",
            )}
            <div className="setting-keys" aria-label="常用快捷键">
              <span>
                快速查找 <kbd>⌘ / Ctrl</kbd>
                <kbd>K</kbd>
              </span>
              <span>
                打开设置 <kbd>⌘ / Ctrl</kbd>
                <kbd>,</kbd>
              </span>
              <span>
                返回 <kbd>Esc</kbd>
              </span>
            </div>
          </>
        )}
      </>
    ),
    model: (
      <>
        {results.has("studyMode") &&
          choice(
            "新对话默认学习方式",
            "studyMode",
            [
              ["explain", "讲解"],
              ["hint", "分步提示"],
              ["practice", "自测"],
            ],
            {
              explain: "从概念和解题步骤开始。",
              hint: "先给出提示，留出自己思考的空间。",
              practice: "围绕当前问题出一道练习。",
            }[p.studyMode],
          )}
        {results.has("effort") &&
          (state.supportsEffort ? (
            choice(
              "新对话默认推理强度",
              "effort",
              effortLevels.map((l) => [l.id, l.title]),
              effortLevels.find((l) => l.id === p.effort)?.detail,
            )
          ) : (
            <div className="pref-line">
              <span>
                新对话默认推理强度<small>当前模型不支持调节推理强度。</small>
              </span>
            </div>
          ))}
        {results.has("weeklyDays") &&
          choice(
            "每周学习天数",
            "weeklyDays",
            Array.from({ length: 8 }, (_, i) => [i, i ? i + " 天" : "不设目标"]),
            "近七天内有提问或作答就计入当天。在学习概览中查看进度。",
          )}
        {link("runtime", "模型连接详情", runtime, "查看当前模型与运行状态。")}
      </>
    ),
    personal: (
      <>
        {results.has("auto") &&
          toggle(
            "自动学习记忆",
            "auto",
            state.user.auto
              ? "根据明确提出的要求、画布设置和练习更新记忆。"
              : "已暂停。保留已有记忆，回答时不再使用。",
          )}
        {results.has("trackTopics") &&
          toggle(
            "记录学习足迹",
            "trackTopics",
            state.user.auto
              ? "记录提问和实验涉及的知识点。关闭后保留已有记录。"
              : "开启自动学习记忆后可以单独设置。",
            !state.user.auto,
          )}
        {link("memories", "学习记忆", () => profile(0), "查看、纠正或暂停一条记忆。")}
        {link(
          "instructions",
          "学习指令",
          () => profile(2),
          state.user.instructions
            ? "已设置。暂停自动记忆后仍会使用这些要求。"
            : "告诉绘语你的学习背景和讲解偏好。",
        )}
        {link(
          "mistakes",
          "个人错题本",
          () => profile(1),
          state.reviewCounts?.pending
            ? state.reviewCounts.pending + " 道待复习"
            : "记录错因，回想原题，练习变式。",
        )}
      </>
    ),
    storage: (
      <>
        {requested && !inventory && <small role="status">正在核对资料用量…</small>}
        {requested && inventory?.error && (
          <p role="alert">
            {inventory.error} <button onClick={() => refresh(n => n + 1)}>重试</button>
          </p>
        )}
        {results.has("usage") && drafts && (
          <>
            <div className="storage-summary">
              <div>
                <span>
                  <Database size={15} />
                  资料用量
                </span>
                <b>
                  {used ? sizeLabel(used) : "0 KB"} <small>/ {p.quota} MB</small>
                </b>
              </div>
              <div
                className="storage-meter"
                role="meter"
                aria-label="账号资料存储用量"
                aria-valuemin="0"
                aria-valuemax="100"
                aria-valuenow={Number(pct.toFixed(2))}
              >
                <i style={{ width: pct + "%" }} />
              </div>
              <small>
                {files} 份文件，含回收站。每轮最多 5 份，每份最多 20 MB，每个课题限 200 MB。
              </small>
            </div>
            <form
              className="pref-line"
              onSubmit={async (e) => {
                e.preventDefault();
                if (await save("quota", Number(quota))) notify("空间限额已保存");
              }}
            >
              <label htmlFor="quota">账号限额（MB）</label>
              <span>
                <input
                  id="quota"
                  type="number"
                  min="1"
                  max="1024"
                  required
                  value={quota}
                  onChange={(e) => setQuota(e.target.value)}
                />
                <button disabled={Number(quota) === p.quota}>保存</button>
              </span>
            </form>
            {over && quota !== "" && (
              <small role="status" className="config-warning">
                当前用量超出此限额。已有文件会保留，上传新文件前需清理空间或调高限额。
              </small>
            )}
          </>
        )}
        {results.has("saving") &&
          choice("附件归入方式", "saving", [
            ["auto", "自动存入当前课题"],
            ["ask", "每次询问"],
            ["chat", "仅本对话"],
          ])}
        {results.has("projects") && drafts && (
          <details>
            <summary>管理课题资料</summary>
            {!projectsWithFiles.length && <p>暂无占用空间的课题资料。</p>}
            {projectsWithFiles.map((project) => (
              <button key={project.id} className="pref-line" onClick={() => manageProject(project.id)}>
                <span>{project.name}</span>
                <span>{sizeLabel(project.bytes)} / 200 MB ›</span>
              </button>
            ))}
          </details>
        )}
        {results.has("drafts") && drafts && (drafts.length > 0 || term) && (
          <details>
            <summary>未归入对话或课题的文件 · {drafts.length}</summary>
            {!drafts.length && <p>没有待清理的文件。</p>}
            {drafts.map((d) => (
              <div className="pref-line" key={d.id}>
                <span>
                  {d.name} · {sizeLabel(d.size)}
                </span>
                <button onClick={() => setRemove(d)}>清理</button>
              </div>
            ))}
          </details>
        )}
        {link("archive", "查看已归档", archive, null, Archive)}
        {link("trash", "打开回收站", trash, null, Trash2)}
      </>
    ),
  };
  return (
    <section className="page work-page settings-page profile-settings">
      <div className="settings-title">
        <button type="button" className="icon" aria-label="返回上一页" onClick={back}>
          <ArrowLeft size={18} />
        </button>
        <h1>设置</h1>
        <small role="status" aria-live="polite" data-failed={saved === "保存失败"}>
          {saved === "已保存" && <Check size={15} />}
          {saved === "正在保存…" && <LoaderCircle size={14} className="study-spin" />}
          {saved}
        </small>
      </div>
      <div className="settings-layout">
        <nav className="settings-nav" aria-label="设置分类">
          <div className="config-search">
            <Search size={15} />
            <input
              ref={searchField}
              aria-label="搜索设置"
              placeholder="搜索设置"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape" && search && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  clearSearch();
                }
              }}
            />
            {search && (
              <button type="button" aria-label="清空设置搜索" onClick={clearSearch}>
                <X size={14} />
              </button>
            )}
          </div>
          <div>
            {preferenceGroups.map(([id, title, Icon]) => (
              <button
                key={id}
                aria-current={!term && id === section ? "page" : undefined}
                onClick={() => move(id)}
              >
                <Icon size={16} />
                {title}
              </button>
            ))}
          </div>
        </nav>
        <div className="settings-body">
          {term &&
            (!groups.length ? (
              <div className="settings-empty" role="status">
                <SearchX size={24} />
                没有匹配的设置<button onClick={clearSearch}>清空搜索</button>
              </div>
            ) : (
              <p className="config-count" role="status">
                找到 {results.size} 项设置
              </p>
            ))}
          {groups.map(([id, title]) => (
            <section key={id} className="pref-section" aria-label={title}>
              <h2>{id === "personal" ? "个性化学习" : title}</h2>
              {panels[id]}
            </section>
          ))}
        </div>
      </div>
      {remove && (
        <Sheet
          title="清理文件"
          close={() => {
            if (!removing) setRemove(null);
          }}
        >
          <p>永久清理「{remove.name}」？清理后无法找回。</p>
          <footer>
            <button disabled={removing} onClick={() => setRemove(null)}>
              取消
            </button>
            <button
              className="danger"
              disabled={removing}
              onClick={async () => {
                setRemoving(true);
                try {
                  const next = await api("storage/drafts/" + remove.id, "DELETE", { confirm: true });
                  if (next.accountKey === state.accountKey) {
                    update(next);
                    refresh(n => n + 1);
                  }
                  setRemove(null);
                } catch (e) {
                  notify(e.message);
                } finally {
                  setRemoving(false);
                }
              }}
            >
              确认永久清理
            </button>
          </footer>
        </Sheet>
      )}
    </section>
  );
}
function matchTool(item, search) {
  const examples = Array.isArray(item.samples) ? item.samples : [];
  const description = [item.title, item.subject, item.description, ...item.purposes, "MCP 实验"]
    .join(" ")
    .normalize("NFKC")
    .toLowerCase();
  const matches = (text) => search.every((term) => text.includes(term));
  // Keep the registry index across filtering: the MCP endpoint uses the original order.
  const found = examples
    .map((name, index) => ({ name, index }))
    .filter(
      ({ name }) =>
        typeof name === "string" && matches(description + " " + name.normalize("NFKC").toLowerCase()),
    );
  return found.length || matches(description) ? { item, found } : null;
}

function ToolGroup({ item, search, found, showAll, selected, launch, loading }) {
  const [expanded, setExpanded] = useState(false);
  const Symbol = item.subject === "物理" ? Orbit : item.subject === "数学" ? Compass : Blocks;
  const visible = showAll || expanded || search.length ? found : found.slice(0, 4);
  return (
    <article className="tool-group" data-subject={item.subject}>
      <button className="catalog-tool" onClick={() => selected(item.id)}>
        <span className="tool-symbol">
          <Symbol size={23} />
        </span>
        <span>
          <b>{item.title}</b>
          <small>{item.description || item.purposes.join(" · ")}</small>
        </span>
        <em>
          {item.installed ? (
            <>
              <Check size={13} />
              已添加
            </>
          ) : (
            "可添加"
          )}
        </em>
        <ChevronRight size={16} />
      </button>
      {found.length > 0 && (
        <>
          <div className="experiment-grid" aria-label={item.title + "示例"}>
            {visible.map(({ name, index }) => {
              const opening = loading === item.id + ":" + index;
              return (
                <button
                  key={index}
                  onClick={() => launch(item, index)}
                  aria-busy={opening}
                  disabled={loading !== null}
                >
                  <Play size={13} />
                  <span>{name}</span>
                  {opening ? <LoaderCircle className="study-spin" size={15} /> : <ArrowUpRight size={15} />}
                </button>
              );
            })}
          </div>
          {found.length > 4 && !search.length && !showAll && (
            <button className="tool-more" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
              {expanded ? "收起" : "查看全部 " + found.length + " 个实验"}
              {expanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
            </button>
          )}
        </>
      )}
    </article>
  );
}

const toolTabs = [
  ["all", "全部工具"],
  ["library", "我的图解"],
  ["diagrams", "原生图解"],
  ["mcp", "MCP 实验"],
  ["mine", "我的工具"],
];

export function ToolCenter({ tools, mutate, sample, usePrompt, notify, resumeFigure, initialTab = "all" }) {
  const firstTab = toolTabs.some(([key]) => key === initialTab) ? initialTab : "all";
  const [searchText, setSearchText] = useState(""),
    [libraryText, setLibraryText] = useState(""),
    [tab, setTab] = useState(firstTab),
    [id, setId] = useState(null),
    [pendingPrompt, setPendingPrompt] = useState(null),
    [status, setStatus] = useState(null),
    [loading, setLoading] = useState(null),
    [changing, setChanging] = useState(false),
    [tick, setTick] = useState(0);
  const library = tab === "library";
  const q = library ? libraryText : searchText;
  const setQ = library ? setLibraryText : setSearchText;
  const tool = tools.find((t) => t.id === id);
  const input = useRef(null);
  const heading = useRef(null);
  const mounted = useRef(false);
  useEffect(() => setTab(firstTab), [firstTab]);
  useEffect(() => {
    let active = true;
    setStatus(null);
    if (id)
      api("tools/" + id + "/status")
        .then((s) => active && setStatus(s))
        .catch(() => active && setStatus({ connected: false, functions: [] }));
    return () => {
      active = false;
    };
  }, [id, tick]);
  useEffect(() => {
    mounted.current = true;
    function focusSearch(e) {
      if (
        e.key !== "/" ||
        e.defaultPrevented ||
        e.metaKey ||
        e.ctrlKey ||
        e.altKey ||
        e.isComposing ||
        e.target.closest?.("input,textarea,select,[contenteditable]") ||
        document.querySelector("dialog[open]")
      )
        return;
      e.preventDefault();
      input.current?.select();
    }
    window.addEventListener("keydown", focusSearch);
    return () => {
      mounted.current = false;
      window.removeEventListener("keydown", focusSearch);
    };
  }, []);
  function changeTab(key) {
    setTab(key);
    heading.current?.scrollIntoView({ block: "nearest" });
  }
  function details(key, prompt = null) {
    if (loading !== null || changing) return;
    setPendingPrompt(prompt);
    setStatus(null);
    setId(key);
  }
  function choose(item, service) {
    if (!service) return usePrompt(item);
    if (!tools.some((t) => t.id === service)) {
      notify("当前工作台没有可用的" + (service === "physics" ? "物理" : "数学") + "实验工具。");
      return;
    }
    details(service, item);
  }
  async function changeTool(prompt) {
    if (changing || loading !== null) return;
    setChanging(true);
    try {
      const enabled = prompt ? true : !tool.installed;
      if (enabled !== tool.installed && !(await mutate("tools/" + tool.id, "PUT", { enabled }))) return;
      if (mounted.current && prompt) {
        setId(null);
        usePrompt(prompt);
      }
    } finally {
      setChanging(false);
    }
  }
  async function openSample(target, index) {
    if (loading !== null || changing) return;
    setLoading(target.id + ":" + index);
    try {
      const result = await api(
        "tools/" + target.id + "/sample",
        "POST",
        target.samples?.length ? { example: index } : undefined,
      );
      if (!mounted.current) return;
      setId(null);
      sample(result);
    } catch (error) {
      if (mounted.current) notify(error.message);
    } finally {
      setLoading(null);
    }
  }
  const search = q.normalize("NFKC").toLowerCase().trim().split(/\s+/).filter(Boolean);
  const list = ["diagrams", "library"].includes(tab)
    ? []
    : tools
        .filter((t) => tab !== "mine" || t.installed)
        .map((item) => matchTool(item, search))
        .filter(Boolean);
  const count = list.reduce((sum, group) => sum + group.found.length, 0);
  return (
    <section className="page work-page study-catalog" data-tab={tab}>
      <div className="catalog-title" ref={heading}>
        <h1>工具中心</h1>
        <div className="catalog-search">
          <Search size={16} />
          <input
            ref={input}
            aria-label="搜索工具和实验"
            aria-keyshortcuts="/"
            placeholder={library ? "搜索原问题、课题或图解" : "搜索图解、实验或学科"}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape" && !e.nativeEvent.isComposing) setQ("");
            }}
          />
          {q ? (
            <button
              aria-label="清空工具搜索"
              onClick={() => {
                setQ("");
                input.current?.focus();
              }}
            >
              <X size={15} />
            </button>
          ) : (
            <kbd aria-hidden="true">/</kbd>
          )}
        </div>
      </div>
      <div className="catalog-bar">
        <div className="tabs" role="group" aria-label="工具分类">
          {toolTabs.map(([key, label]) => (
            <button
              className={tab === key ? "selected" : ""}
              aria-pressed={tab === key}
              key={key}
              onClick={() => changeTab(key)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      <div className="study-catalog-list">
        {library && (
          <FigureLibrary
            query={q.trim()}
            resume={resumeFigure}
            notify={notify}
            clear={() => setQ("")}
            discover={() => {
              setSearchText("");
              changeTab("diagrams");
            }}
          />
        )}
        {(tab === "all" || tab === "diagrams") && (
          <DiagramCatalog
            key={tab}
            search={search}
            tools={tools}
            showAll={tab === "diagrams"}
            expand={() => changeTab("diagrams")}
            choose={choose}
            loading={loading !== null}
          />
        )}
        {list.length > 0 && (
          <section className="tool-directory" aria-label="MCP 实验">
            <div className="catalog-heading">
              <h2>
                {tab === "mine" ? "已添加的工具" : "MCP 实验"}{" "}
                <span>{tab === "mine" ? list.length : count || null}</span>
              </h2>
              {!!count && <span className="catalog-hint">直接打开示例，动手调参</span>}
              {tab === "all" && (
                <button onClick={() => changeTab("mcp")}>
                  全部实验
                  <ChevronRight size={15} />
                </button>
              )}
            </div>
            <div className="tool-columns">
              {list.map(({ item, found }) => (
                <ToolGroup
                  key={item.id}
                  item={item}
                  search={search}
                  found={found}
                  showAll={tab === "mcp"}
                  selected={details}
                  launch={openSample}
                  loading={loading}
                />
              ))}
            </div>
          </section>
        )}
      </div>
      <div className="catalog-empty" role="status">
        {search.length ? <SearchX size={28} /> : <Blocks size={28} />}
        <p>{search.length ? "没有匹配的工具或实验" : tab === "mine" ? "还没有添加工具" : "工具目录暂无服务"}</p>
        {(search.length > 0 || tab !== "all") && (
          <button
            className="chip"
            onClick={() => {
              setQ("");
              changeTab("all");
            }}
          >
            查看全部工具
          </button>
        )}
      </div>
      {tool && (
        <Sheet title={tool.title} close={() => setId(null)}>
          <p className="tool-intro">
            {pendingPrompt
              ? "「" + pendingPrompt.title + "」需要这个工具。添加后会把问题填入新对话。"
              : tool.description}
          </p>
          <div className="tool-facts" data-connection={status?.connected ? "on" : status ? "off" : "wait"}>
            <span role="status">{status ? (status.connected ? "已连接" : "未连接") : "正在检查连接…"}</span>
            <span>
              {tool.subject} · {tool.purposes.join(" · ")}
            </span>
            <button onClick={() => setTick((t) => t + 1)} disabled={!status}>
              <RefreshCw size={13} />
              刷新
            </button>
          </div>
          {tool.sample && !pendingPrompt && (
            <section className="tool-examples" aria-label="可操作示例">
              <h3>打开实验</h3>
              {(tool.samples?.length ? tool.samples : ["试玩示例"]).map((label, index) => (
                <button
                  type="button"
                  key={index}
                  disabled={loading !== null || changing || !status?.connected}
                  aria-label={label}
                  onClick={() => openSample(tool, index)}
                >
                  <Play size={13} />
                  <span>{loading === tool.id + ":" + index ? "正在打开…" : label}</span>
                  <ArrowUpRight size={14} />
                </button>
              ))}
            </section>
          )}
          <footer>
            {pendingPrompt ? (
              <button type="button" onClick={() => setId(null)}>
                取消
              </button>
            ) : (
              <button type="button" disabled={changing || loading !== null} onClick={() => changeTool(null)}>
                {tool.installed ? "从我的工具移除" : "加入我的工具"}
              </button>
            )}
            {(tool.sample || pendingPrompt) && (
              <button
                className="tool-prompt"
                type="button"
                disabled={changing || loading !== null || (!!pendingPrompt && !status?.connected)}
                onClick={() => changeTool(pendingPrompt ?? tool)}
              >
                {changing ? <LoaderCircle size={15} className="study-spin" /> : <ArrowRight size={15} />}
                {pendingPrompt ? "添加并填入提问" : "带入提问"}
              </button>
            )}
          </footer>
        </Sheet>
      )}
    </section>
  );
}
