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
} from "lucide-react";
import { api } from "./api.js";
import { Sheet, sizeLabel } from "./Materials.jsx";
import { effortLevels } from "./EffortPicker.jsx";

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
    [drafts, setDrafts] = useState([]),
    [remove, setRemove] = useState(null);
  const [section, setSection] = useState("general"),
    [search, setSearch] = useState(""),
    [saved, setSaved] = useState("");
  const sections = [
    [
      "general",
      "通用",
      SlidersHorizontal,
      "外观 显示 正文字号 字体 发送快捷键 减少动态效果 Enter",
    ],
    [
      "model",
      "学习与模型",
      Layers,
      "推理强度 最高 模型 连接详情 默认学习方式 自测 分步提示 讲解 DeepSeek",
    ],
    ["personal", "个性化", Brain, "学习指令 记忆 偏好 个人错题本 自动学习"],
    [
      "storage",
      "资料与空间",
      Folder,
      "存储 附件归入方式 已归档 回收站 文件 空间限额 管理课题资料",
    ],
  ];
  const term = search.trim().toLowerCase();
  const matches = sections.filter(([, name, , keys]) =>
    (name + keys).toLowerCase().includes(term),
  );
  const visible = (id) =>
    term ? matches.some(([key]) => key === id) : section === id;
  function save(k, v) {
    const revision = ++lastWrite.current;
    revisions.current.set(k, revision);
    setSaved("正在保存…");
    setP((old) => ({ ...old, [k]: v }));
    const work = pending.current.then(async () => {
      const ok = await mutate("preferences", "PUT", { [k]: v });
      if (!ok && revisions.current.get(k) === revision) {
        const latest = await api("boot");
        if (revisions.current.get(k) === revision)
          setP((old) => ({ ...old, [k]: latest.preferences[k] }));
        update(latest);
      }
      if (lastWrite.current === revision) setSaved(ok ? "已保存" : "保存失败");
      return ok;
    });
    pending.current = work.catch(() => {
      if (lastWrite.current === revision) setSaved("保存失败");
    });
    return work;
  }
  useEffect(() => {
    api("storage/drafts")
      .then(setDrafts)
      .catch((e) => notify(e.message));
  }, [state.storage.files]);
  function choice(label, key, options) {
    return (
      <label className="pref-line">
        <span>{label}</span>
        <select
          aria-label={label}
          value={p[key]}
          onChange={(e) => save(key, e.target.value)}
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
  return (
    <section className="page work-page settings-page">
      <div className="settings-title">
        <button
          type="button"
          className="icon"
          aria-label="返回上一页"
          onClick={back}
        >
          <ArrowLeft size={18} />
        </button>
        <h1>设置</h1>
        <small aria-live="polite">{saved}</small>
      </div>
      <div className="settings-layout">
        <nav className="settings-nav" aria-label="设置分类">
          <label className="config-search">
            <Search size={14} />
            <input
              aria-label="搜索设置"
              placeholder="搜索设置"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </label>
          <div>
            {sections.map(([id, title, Icon]) => (
              <button
                type="button"
                key={id}
                aria-current={!term && id === section ? "page" : undefined}
                onClick={() => {
                  setSearch("");
                  setSection(id);
                }}
              >
                <Icon size={15} />
                {title}
              </button>
            ))}
          </div>
        </nav>
        <div className="settings-body">
          {term && !matches.length && <p className="quiet">没有匹配的设置。</p>}
          {visible("general") && (
            <section className="pref-section">
              <h2>通用</h2>
              {choice("发送快捷键", "shortcut", [
                ["enter", "Enter 发送"],
                ["mod-enter", "⌘ / Ctrl + Enter 发送"],
              ])}
              {choice("正文字号", "readingSize", [
                ["standard", "标准"],
                ["large", "大"],
              ])}
              <label className="pref-line">
                <span>减少动态效果</span>
                <input
                  type="checkbox"
                  role="switch"
                  checked={p.reduceMotion}
                  onChange={(e) => save("reduceMotion", e.target.checked)}
                />
              </label>
            </section>
          )}
          {visible("model") && (
            <section className="pref-section">
              <h2>学习与模型</h2>
              {choice("新对话默认学习方式", "studyMode", [
                ["explain", "讲解"],
                ["hint", "分步提示"],
                ["practice", "自测"],
              ])}
              {state.supportsEffort &&
                choice(
                  "新对话默认推理强度",
                  "effort",
                  effortLevels.map((l) => [l.id, l.title]),
                )}
              <button className="pref-line" onClick={runtime}>
                <span>模型连接详情</span>
                <ChevronRight size={15} />
              </button>
            </section>
          )}
          {visible("storage") && (
            <section className="pref-section">
              <h2>
                <Database size={16} />
                资料空间
              </h2>
              {choice("附件归入方式", "saving", [
                ["auto", "自动存入当前课题"],
                ["ask", "每次询问"],
                ["chat", "仅本对话"],
              ])}
              <div className="storage-meter">
                <i
                  style={{
                    width:
                      Math.min(
                        100,
                        (state.storage.bytes / (p.quota * 1048576)) * 100,
                      ) + "%",
                  }}
                />
              </div>
              <small>
                {state.storage.files} 份文件 · 已用{" "}
                {state.storage.bytes ? sizeLabel(state.storage.bytes) : "0 KB"}{" "}
                / {p.quota} MB，含回收站
              </small>
              <form
                className="pref-line"
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (await save("quota", Number(quota)))
                    notify("空间限额已保存");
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
                  <button>保存</button>
                </span>
              </form>
              <small>
                每轮 5 个文件，每个最多 20 MB。每个课题可用 200 MB。
              </small>
              <details>
                <summary>管理课题资料</summary>
                {state.projects
                  .filter((p) => !p.deleted && p.bytes > 0)
                  .map((p) => (
                    <button
                      className="pref-line"
                      key={p.id}
                      onClick={() => manageProject(p.id)}
                    >
                      <span>{p.name}</span>
                      <span>{sizeLabel(p.bytes)} / 200 MB ›</span>
                    </button>
                  ))}
              </details>
              <button className="pref-line" onClick={archive}>
                查看已归档
                <ChevronRight size={15} />
              </button>
              <button className="pref-line" onClick={trash}>
                打开回收站
                <ChevronRight size={15} />
              </button>
              {drafts.length > 0 && (
                <details>
                  <summary>未归入对话或课题的文件 · {drafts.length}</summary>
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
            </section>
          )}
          {visible("personal") && (
            <section className="pref-section">
              <h2>个性化学习</h2>
              <label className="pref-line">
                <span>自动学习记忆</span>
                <input
                  type="checkbox"
                  role="switch"
                  checked={state.user.auto}
                  onChange={async (e) => {
                    const ok = await mutate("settings", "PUT", {
                      auto: e.target.checked,
                    });
                    setSaved(ok ? "已保存" : "保存失败");
                  }}
                />
              </label>
              {["学习记忆", "个人错题本", "学习指令"].map((l, i) => (
                <button
                  className="pref-line"
                  key={l}
                  onClick={() => profile(i)}
                >
                  {l}
                  <ChevronRight size={15} />
                </button>
              ))}
            </section>
          )}
        </div>
      </div>
      {remove && (
        <Sheet title="清理文件" close={() => setRemove(null)}>
          <p>永久清理「{remove.name}」？</p>
          <footer>
            <button onClick={() => setRemove(null)}>取消</button>
            <button
              className="danger"
              onClick={async () => {
                try {
                  update(
                    await api("storage/drafts/" + remove.id, "DELETE", {
                      confirm: true,
                    }),
                  );
                  setRemove(null);
                } catch (e) {
                  notify(e.message);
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
export function ToolCenter({ tools, mutate, sample, usePrompt, notify }) {
  const [q, setQ] = useState(""),
    [mine, setMine] = useState(false),
    [id, setId] = useState(null),
    [status, setStatus] = useState(null),
    [loading, setLoading] = useState(null),
    [tick, setTick] = useState(0);
  const tool = tools.find((t) => t.id === id);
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
  async function openSample(index) {
    if (loading !== null) return;
    setLoading(index);
    try {
      const result = await api("tools/" + tool.id + "/sample", "POST", tool.samples?.length ? { example: index } : undefined);
      setId(null);
      sample(result);
    } catch (error) {
      notify(error.message);
    } finally { setLoading(null); }
  }
  const list = tools.filter(
    (t) =>
      (!mine || t.installed) &&
      [t.title, t.subject, t.description, ...t.purposes]
        .join(" ")
        .toLowerCase()
        .includes(q.trim().toLowerCase()),
  );
  return (
    <section className="page work-page">
      <h1>工具中心</h1>
      <div className="catalog-bar">
        <div className="tabs">
          {["全部工具", "我的工具"].map((s, i) => (
            <button
              className={mine === !!i ? "selected" : ""}
              key={s}
              onClick={() => setMine(!!i)}
            >
              {s}
            </button>
          ))}
        </div>
        <label>
          <Search size={15} />
          <input
            placeholder="搜名称、用途或学科"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </label>
      </div>
      <div className="tool-grid">
        {list.map((t) => (
          <button
            className="catalog-tool"
            key={t.id}
            onClick={() => setId(t.id)}
          >
            <span className="tool-symbol">
              {t.subject === "物理" ? <Orbit size={23}/> : t.subject === "数学" ? <Compass size={23}/> : <Blocks size={23}/>}
            </span>
            <span>
              <b>{t.title}</b>
              <small>{t.description || t.purposes.join(" · ")}</small>
              <em>
                {t.subject} · {t.installed ? "已添加" : "可添加"}
              </em>
            </span>
            <ChevronRight size={16} />
          </button>
        ))}
      </div>
      {!list.length && (
        <p className="quiet">
          {q ? "没有匹配的工具" : mine ? "还没有添加工具" : "工具目录暂无服务"}
        </p>
      )}
      {tool && (
        <Sheet title={tool.title} close={() => setId(null)}>
          <p>{tool.description}</p>
          <div className="tool-facts">
            <span>
              {tool.subject} · {tool.purposes.join(" · ")}
            </span>
            <span>
              {status
                ? status.connected
                  ? "● 已连接"
                  : "○ 未连接"
                : "正在检查连接…"}
            </span>
            <button onClick={() => setTick((t) => t + 1)}>刷新</button>
          </div>
          {tool.sample && (
            <section className="tool-examples" aria-label="可操作示例">
              <h3>打开实验</h3>
              {(tool.samples?.length ? tool.samples : ["试玩示例"]).map((label, index) => (
                <button type="button" key={index} disabled={loading !== null || !status?.connected}
                  aria-label={label} onClick={() => openSample(index)}>
                  <Play size={13}/><span>{loading === index ? "正在打开…" : label}</span><ChevronRight size={14}/>
                </button>
              ))}
            </section>
          )}
          <footer>
            <button type="button" onClick={() => mutate("tools/" + tool.id, "PUT", { enabled: !tool.installed })}>
              {tool.installed ? "从我的工具移除" : "加入我的工具"}
            </button>
            {tool.sample && (
                <button
                  onClick={async () => {
                    if (
                      !tool.installed &&
                      !(await mutate("tools/" + tool.id, "PUT", {
                        enabled: true,
                      }))
                    )
                      return;
                    setId(null);
                    usePrompt(tool);
                  }}
                >
                  带入当前题
                </button>
            )}
          </footer>
        </Sheet>
      )}
    </section>
  );
}
