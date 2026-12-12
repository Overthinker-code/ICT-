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
import { Sheet, sizeLabel } from "./Materials.jsx";
import { effortLevels } from "./EffortPicker.jsx";
import { DiagramCatalog } from "./DiagramCatalog.jsx";
import FigureLibrary from "./FigureLibrary.jsx";
import "./catalog-desktop.css";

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
  const term = search.trim().normalize("NFKC").toLowerCase();
  const matches = sections.filter(([, name, , keys]) =>
    term.split(/\s+/).every(part=>(name + keys).toLowerCase().includes(part)),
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
    return pending.current;
  }
  useEffect(() => {
    let active=true;
    api("storage/drafts")
      .then(items=>active&&setDrafts(items))
      .catch((e) => {if(active) notify(e.message);});
    return ()=>{active=false;};
  }, [state.storage.files]);
  const projectsWithFiles=state.projects.filter(t=>!t.deleted && t.bytes>0);
  function choice(label, key, options, hint) {
    return (
      <label className="pref-line">
        <span>{label}{hint && <small>{hint}</small>}</span>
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
        <small role="status" aria-live="polite" data-failed={saved==="保存失败"}>
          {saved==="已保存" && <Check size={15}/>}
          {saved==="正在保存…" && <LoaderCircle size={14} className="study-spin"/>}
          {saved}
        </small>
      </div>
      <div className="settings-layout">
        <nav className="settings-nav" aria-label="设置分类">
          <div className="config-search">
            <Search size={14} />
            <input
              aria-label="搜索设置"
              placeholder="搜索设置"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={e=>{if(e.key==="Escape" && search){e.preventDefault();setSearch("");}}}
            />
            {search && <button type="button" aria-label="清空设置搜索" onClick={()=>setSearch("")}><X size={14}/></button>}
          </div>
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
          {term && !matches.length && <div className="settings-empty" role="status">
            <SearchX size={24}/>没有匹配的设置<button onClick={()=>setSearch("")}>清空搜索</button>
          </div>}
          {visible("general") && (
            <section className="pref-section">
              <h2>通用</h2>
              {choice("发送快捷键", "shortcut", [
                ["enter", "Enter 发送"],
                ["mod-enter", "⌘ / Ctrl + Enter 发送"],
              ],p.shortcut==="enter"?"按 Shift + Enter 换行。":"按 Enter 换行。")}
              {choice("正文字号", "readingSize", [
                ["standard", "标准"],
                ["large", "大"],
              ],"调整对话中讲解文字的大小。")}
              <label className="pref-line">
                <span>减少动态效果<small>减弱界面动画，方便专注阅读。</small></span>
                <input
                  type="checkbox"
                  role="switch"
                  aria-label="减少动态效果"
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
              ],{explain:"从概念与步骤开始讲解。",hint:"逐步给出提示，留出自己思考的空间。",practice:"围绕当前问题进行自测。"}[p.studyMode])}
              {state.supportsEffort &&
                choice(
                  "新对话默认推理强度",
                  "effort",
                  effortLevels.map((l) => [l.id, l.title]),
                  effortLevels.find(l=>l.id===p.effort)?.detail,
                )}
              <button className="pref-line" aria-label="模型连接详情" onClick={runtime}>
                <span>模型连接详情<small>{state.runtime}</small></span>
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
              <div className="storage-summary">
              <div className="storage-meter" role="meter" aria-label="账号资料存储用量" aria-valuemin="0" aria-valuemax="100"
                aria-valuenow={Math.min(100, Number((state.storage.bytes*100/(p.quota*1048576)).toFixed(2)))}>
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
              </div>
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
                  <button disabled={Number(quota)===p.quota}>保存</button>
                </span>
              </form>
              <small>
                每轮 5 个文件，每个最多 20 MB。每个课题可用 200 MB。
              </small>
              <details>
                <summary>管理课题资料</summary>
                {!projectsWithFiles.length && <p>暂无占用空间的课题资料。</p>}
                {projectsWithFiles.map((p) => (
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
                <span className="settings-location"><Archive size={16}/>查看已归档</span>
                <ChevronRight size={15} />
              </button>
              <button className="pref-line" onClick={trash}>
                <span className="settings-location"><Trash2 size={16}/>打开回收站</span>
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
                <span>自动学习记忆<small>根据对话中的学习偏好更新记忆，可随时查看和管理。</small></span>
                <input
                  type="checkbox"
                  role="switch"
                  aria-label="自动学习记忆"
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
function matchTool(item, search) {
  const examples = Array.isArray(item.samples) ? item.samples : [];
  const description = [item.title, item.subject, item.description, ...item.purposes, "MCP 实验"].join(" ").normalize("NFKC").toLowerCase();
  const matches = text => search.every(term => text.includes(term));
  // Keep the registry index across filtering: the MCP endpoint uses the original order.
  const found = examples.map((name, index) => ({ name, index }))
    .filter(({ name }) => typeof name === "string" && matches(description + " " + name.normalize("NFKC").toLowerCase()));
  return found.length || matches(description) ? { item, found } : null;
}

function ToolGroup({ item, search, found, showAll, selected, launch, loading }) {
  const [expanded, setExpanded] = useState(false);
  const Symbol = item.subject === "物理" ? Orbit : item.subject === "数学" ? Compass : Blocks;
  const visible = showAll || expanded || search.length ? found : found.slice(0, 4);
  return (
    <article className="tool-group" data-subject={item.subject}>
      <button className="catalog-tool" onClick={() => selected(item.id)}>
        <span className="tool-symbol"><Symbol size={23} /></span>
        <span>
          <b>{item.title}</b>
          <small>{item.description || item.purposes.join(" · ")}</small>
        </span>
        <em>{item.installed ? <><Check size={13}/>已添加</> : "可添加"}</em>
        <ChevronRight size={16} />
      </button>
      {found.length > 0 && <>
        <div className="experiment-grid" aria-label={item.title + "示例"}>
          {visible.map(({ name, index }) => {
            const opening = loading === item.id + ":" + index;
            return <button key={index} onClick={() => launch(item, index)}
              aria-busy={opening} disabled={loading !== null}>
              <Play size={13} />
              <span>{name}</span>
              {opening ? <LoaderCircle className="study-spin" size={15} /> : <ArrowUpRight size={15} />}
            </button>;
          })}
        </div>
        {found.length > 4 && !search.length && !showAll && (
          <button className="tool-more" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
            {expanded ? "收起" : "查看全部 " + found.length + " 个实验"}
            {expanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
          </button>
        )}
      </>}
    </article>
  );
}

const toolTabs=[["all","全部工具"],["library","我的图解"],["diagrams","原生图解"],["mcp","MCP 实验"],["mine","我的工具"]];

export function ToolCenter({ tools, mutate, sample, usePrompt, notify, resumeFigure, initialTab="all" }) {
  const firstTab=toolTabs.some(([key])=>key===initialTab) ? initialTab : "all";
  const [searchText, setSearchText] = useState(""),
    [libraryText, setLibraryText] = useState(""),
    [tab, setTab] = useState(firstTab),
    [id, setId] = useState(null),
    [pendingPrompt, setPendingPrompt] = useState(null),
    [status, setStatus] = useState(null),
    [loading, setLoading] = useState(null),
    [changing, setChanging] = useState(false),
    [tick, setTick] = useState(0);
  const library=tab==="library";
  const q=library?libraryText:searchText;
  const setQ=library?setLibraryText:setSearchText;
  const tool = tools.find(t => t.id === id);
  const input = useRef(null);
  const heading = useRef(null);
  const mounted = useRef(false);
  useEffect(()=>setTab(firstTab),[firstTab]);
  useEffect(() => {
    let active = true;
    setStatus(null);
    if (id)
      api("tools/" + id + "/status")
        .then(s => active && setStatus(s))
        .catch(() => active && setStatus({ connected: false, functions: [] }));
    return () => { active = false; };
  }, [id, tick]);
  useEffect(() => {
    mounted.current = true;
    function focusSearch(e) {
      if(e.key!=="/" || e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || e.isComposing ||
          e.target.closest?.("input,textarea,select,[contenteditable]") || document.querySelector("dialog[open]"))return;
      e.preventDefault();
      input.current?.select();
    }
    window.addEventListener("keydown",focusSearch);
    return () => { mounted.current = false; window.removeEventListener("keydown",focusSearch); };
  }, []);
  function changeTab(key) {
    setTab(key);
    heading.current?.scrollIntoView({block:"nearest"});
  }
  function details(key, prompt=null) {
    if(loading!==null || changing)return;
    setPendingPrompt(prompt);
    setStatus(null);
    setId(key);
  }
  function choose(item, service) {
    if(!service) return usePrompt(item);
    if(!tools.some(t=>t.id===service)) {
      notify("当前工作台没有可用的"+(service==="physics"?"物理":"数学")+"实验工具。");
      return;
    }
    details(service, item);
  }
  async function changeTool(prompt) {
    if(changing || loading!==null) return;
    setChanging(true);
    try {
      const enabled=prompt?true:!tool.installed;
      if (enabled!==tool.installed && !(await mutate("tools/"+tool.id,"PUT",{enabled})))return;
      if (mounted.current && prompt) {
        setId(null);
        usePrompt(prompt);
      }
    } finally { setChanging(false); }
  }
  async function openSample(target, index) {
    if (loading !== null || changing) return;
    setLoading(target.id + ":" + index);
    try {
      const result = await api("tools/" + target.id + "/sample", "POST", target.samples?.length ? { example: index } : undefined);
      if (!mounted.current) return;
      setId(null);
      sample(result);
    } catch (error) {
      if (mounted.current) notify(error.message);
    } finally { setLoading(null); }
  }
  const search = q.normalize("NFKC").toLowerCase().trim().split(/\s+/).filter(Boolean);
  const list = ["diagrams","library"].includes(tab) ? [] : tools.filter(t => tab !== "mine" || t.installed)
    .map(item => matchTool(item,search)).filter(Boolean);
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
            placeholder={library?"搜索原问题、课题或图解":"搜索图解、实验或学科"}
            value={q}
            onChange={e => setQ(e.target.value)}
            onKeyDown={e => { if(e.key==="Escape"&&!e.nativeEvent.isComposing) setQ(""); }}
          />
          {q ? <button aria-label="清空工具搜索" onClick={()=>{setQ("");input.current?.focus();}}><X size={15}/></button> :
            <kbd aria-hidden="true">/</kbd>}
        </div>
      </div>
      <div className="catalog-bar">
        <div className="tabs" role="group" aria-label="工具分类">
          {toolTabs.map(([key,label]) => (
            <button className={tab===key?"selected":""} aria-pressed={tab===key} key={key}
              onClick={()=>changeTab(key)}>{label}</button>
          ))}
        </div>
      </div>
      <div className="study-catalog-list">
        {library && <FigureLibrary query={q.trim()} resume={resumeFigure} notify={notify}
          clear={()=>setQ("")} discover={()=>{setSearchText("");changeTab("diagrams");}}/>}
        {(tab === "all" || tab === "diagrams") && <DiagramCatalog key={tab} search={search} tools={tools}
          showAll={tab === "diagrams"} expand={() => changeTab("diagrams")} choose={choose} loading={loading !== null} />}
        {list.length>0 && <section className="tool-directory" aria-label="MCP 实验">
          <div className="catalog-heading">
            <h2>{tab==="mine"?"已添加的工具":"MCP 实验"} <span>{tab==="mine"?list.length:count||null}</span></h2>
            {!!count && <span className="catalog-hint">直接打开示例，动手调参</span>}
            {tab==="all" && <button onClick={()=>changeTab("mcp")}>全部实验<ChevronRight size={15}/></button>}
          </div>
          <div className="tool-columns">
            {list.map(({item,found})=><ToolGroup key={item.id} item={item} search={search} found={found}
              showAll={tab==="mcp"} selected={details} launch={openSample} loading={loading}/>)}
          </div>
        </section>}
      </div>
      <div className="catalog-empty" role="status">
        {search.length?<SearchX size={28}/>:<Blocks size={28}/>}
        <p>{search.length ? "没有匹配的工具或实验" : tab === "mine" ? "还没有添加工具" : "工具目录暂无服务"}</p>
        {(search.length > 0 || tab !== "all") && <button className="chip" onClick={() => { setQ(""); changeTab("all"); }}>查看全部工具</button>}
      </div>
      {tool && (
        <Sheet title={tool.title} close={() => setId(null)}>
          <p className="tool-intro">{pendingPrompt?"「"+pendingPrompt.title+"」需要这个工具。添加后会把问题填入新对话。":tool.description}</p>
          <div className="tool-facts" data-connection={status?.connected?"on":status?"off":"wait"}>
            <span role="status">{status ? status.connected ? "已连接" : "未连接" : "正在检查连接…"}</span>
            <span>{tool.subject} · {tool.purposes.join(" · ")}</span>
            <button onClick={()=>setTick(t=>t+1)} disabled={!status}><RefreshCw size={13}/>刷新</button>
          </div>
          {tool.sample && !pendingPrompt && (
            <section className="tool-examples" aria-label="可操作示例">
              <h3>打开实验</h3>
              {(tool.samples?.length ? tool.samples : ["试玩示例"]).map((label, index) => (
                <button type="button" key={index} disabled={loading !== null || changing || !status?.connected}
                  aria-label={label} onClick={() => openSample(tool, index)}>
                  <Play size={13}/><span>{loading === tool.id + ":" + index ? "正在打开…" : label}</span><ArrowUpRight size={14}/>
                </button>
              ))}
            </section>
          )}
          <footer>
            {pendingPrompt?<button type="button" onClick={()=>setId(null)}>取消</button>:
              <button type="button" disabled={changing||loading!==null} onClick={()=>changeTool(null)}>
                {tool.installed ? "从我的工具移除" : "加入我的工具"}
              </button>}
            {(tool.sample||pendingPrompt) && <button className="tool-prompt" type="button"
              disabled={changing||loading!==null||!!pendingPrompt&&!status?.connected}
              onClick={()=>changeTool(pendingPrompt??tool)}>
              {changing?<LoaderCircle size={15} className="study-spin"/>:<ArrowRight size={15}/>}
              {pendingPrompt?"添加并填入提问":"带入提问"}
            </button>}
          </footer>
        </Sheet>
      )}
    </section>
  );
}
