import React, { useEffect, useState, useRef } from "react";
import { Blocks, ChevronRight, Database, Search } from "lucide-react";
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
}) {
  const [p, setP] = useState(state.preferences),
    pending = useRef(Promise.resolve()),
    [quota, setQuota] = useState(p.quota),
    [drafts, setDrafts] = useState([]),
    [remove, setRemove] = useState(null);
  function save(k, v) {
    setP((old) => ({ ...old, [k]: v }));
    const work = pending.current.then(async () => {
      const ok = await mutate("preferences", "PUT", { [k]: v });
      if (!ok) {
        const latest = await api("boot");
        setP(latest.preferences);
        update(latest);
      }
      return ok;
    });
    pending.current = work.catch(() => {});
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
    <section className="page work-page">
      <h1>设置</h1>
      <section className="pref-section">
        <h2>对话</h2>
        {choice("附件归入方式", "saving", [
          ["auto", "自动存入当前课题"],
          ["ask", "每次询问"],
          ["chat", "仅本对话"],
        ])}
        {state.supportsEffort &&
          choice(
            "新对话默认推理强度",
            "effort",
            effortLevels.map((l) => [l.id, l.title]),
          )}
        {choice("发送快捷键", "shortcut", [
          ["enter", "Enter 发送"],
          ["mod-enter", "⌘ / Ctrl + Enter 发送"],
        ])}
        <label className="pref-line">
          减少动态效果
          <input
            type="checkbox"
            checked={p.reduceMotion}
            onChange={(e) => save("reduceMotion", e.target.checked)}
          />
        </label>
      </section>
      <section className="pref-section">
        <h2>
          <Database size={16} />
          资料空间
        </h2>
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
          {state.storage.bytes ? sizeLabel(state.storage.bytes) : "0 KB"} /{" "}
          {p.quota} MB，含回收站
        </small>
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
            <button>保存</button>
          </span>
        </form>
        <small>每轮 5 个文件，每个最多 20 MB。每个课题可用 200 MB。</small>
        <details>
          <summary>管理课题资料与回收站</summary>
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
          <button className="pref-line" onClick={trash}>
            打开回收站 <ChevronRight size={15} />
          </button>
        </details>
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
      <section className="pref-section">
        <h2>个性化学习</h2>
        {["学习记忆", "个人错题本", "学习指令"].map((l, i) => (
          <button className="pref-line" key={l} onClick={() => profile(i)}>
            {l}
            <ChevronRight size={15} />
          </button>
        ))}
      </section>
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
    [loading, setLoading] = useState(false),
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
              <Blocks size={23} />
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
          {status?.functions?.length > 0 && (
            <small>可调用功能 · {status.functions.join("、")}</small>
          )}
          <footer>
            <button
              onClick={() =>
                mutate("tools/" + tool.id, "PUT", { enabled: !tool.installed })
              }
            >
              {tool.installed ? "从我的工具移除" : "加入我的工具"}
            </button>
            {tool.sample && (
              <>
                {(tool.samples?.length ? tool.samples : ["试玩示例"]).map((label, index) => (
                  <button
                    key={label}
                    disabled={loading || !status?.connected}
                    onClick={async () => {
                    setLoading(true);
                    try {
                      const result = await api(
                        "tools/" + tool.id + "/sample",
                        "POST",
                        tool.samples?.length ? { example: index } : undefined,
                      );
                      setId(null);
                      sample(result);
                    } catch (e) {
                      notify(e.message);
                    } finally {
                      setLoading(false);
                    }
                  }}
                >
                    {loading ? "正在调用…" : label}
                  </button>
                ))}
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
              </>
            )}
          </footer>
        </Sheet>
      )}
    </section>
  );
}
