import React, { useEffect, useRef, useState } from "react";
import {
  ArrowUpRight,
  Check,
  ChevronDown,
  ChevronRight,
  Compass,
  Goal,
  History,
  Lightbulb,
  ListChecks,
  MessageCircleQuestion,
  Pause,
  Pencil,
  Pin,
  PinOff,
  Play,
  Plus,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Trash2,
  X,
} from "lucide-react";
import { Sheet } from "./Materials.jsx";
import { api } from "./api.js";
import { preferenceConflicts } from "../shared/study-memory.mjs";
import "./memory-space.css";

const options = [
  ["图文对照", "讲数学时，把公式里的量和图上的点、线或面积一一对应。"],
  ["先画受力图", "讲物理题先说明研究对象和正方向，再画受力图、列方程。"],
  ["先让我试", "每次只提示最关键的一步，等我自己试过再继续。"],
];
const types = {
  preference: ["学习偏好", Lightbulb, "用来调整讲解方式，直到你修改或停用。"],
  goal: ["学习目标", Goal, "安排练习时参考你的目标。可以从这里开始一次自测。"],
  topic: ["学习足迹", Compass, "只在提到相关知识点或回顾学习经历时参考。看过图解不代表已掌握。"],
  review: ["学习足迹", ListChecks, "根据练习结果记录，在相关提问和复习时参考。"],
  display: ["画布设置", SlidersHorizontal, "在对应的实验中恢复显示偏好，不作为文字提示发送给讲解模型。"],
};
const kindOf = (m) =>
  m.kind && Object.hasOwn(types, m.kind)
    ? m.kind
    : ({ goal: "goal", recent: "topic", config: "display", review: "review" }[m.key.split(":")[0]] ??
      "preference");
const kindName = (m) => types[kindOf(m)][0];
const expired = (m) => m.expires_at && m.expires_at <= Date.now();
const editable = (m) => /^(style(:|$)|note(:|$)|goal:|guidance:)/.test(m.key);
const date = (t) =>
  new Date(t).toLocaleDateString("zh-CN", {
    month: "short",
    day: "numeric",
    ...(new Date(t).getFullYear() !== new Date().getFullYear() && { year: "numeric" }),
  });
const endpoint = (m) => "memory/" + encodeURIComponent(m.key);
const active = (p) => !p.deleted && !p.archived;
const configLabels = {
  asymptotes: "渐近线",
  hiddenEdges: "隐藏棱线",
  focus: "焦点",
  locus: "轨迹",
  speed: "播放速度",
  grid: "网格",
  size: "尺寸",
  scale: "比例",
  fontSize: "字号",
  showGrid: "网格",
  showLabels: "标注",
  theme: "主题",
  showTrail: "轨迹",
  showVectors: "矢量",
  showForces: "受力",
  showVelocity: "速度",
  trail: "轨迹",
  labels: "标注",
  color: "颜色",
  angle: "角度",
  axes: "坐标轴",
};
function display(m) {
  if (kindOf(m) === "topic") return m.topic || m.value;
  if (kindOf(m) === "review" && m.topic) return m.topic + " · " + m.value;
  if (kindOf(m) !== "display") return m.value;
  try {
    return Object.entries(JSON.parse(m.value))
      .map(([k, v]) => (configLabels[k] || k) + " " + (typeof v === "boolean" ? (v ? "开启" : "关闭") : v))
      .join(" · ");
  } catch {
    return "原有画布设置";
  }
}
function Badge({ item }) {
  const kind = kindOf(item),
    Icon = types[kind][1];
  return (
    <span className={"mem-type mem-" + kind}>
      <Icon size={18} strokeWidth={1.8} />
    </span>
  );
}

function Editor({ item, seed, goal, scope, projects, save, close, busy, error, preferences, refresh }) {
  const [kind, type] = useState(item ? kindOf(item) : goal ? "goal" : "preference");
  const [text, write] = useState(item?.value ?? seed ?? ""),
    [pin, setPin] = useState(!!item?.pinned);
  const [project, choose] = useState(item?.project ?? scope ?? ""),
    [ttl, setTTL] = useState(item ? "keep" : "0");
  const field = useRef(null);
  const preference = kind === "preference",
    value = text.trim();
  const [comparison, setComparison] = useState(false);
  const candidate = { key: item?.key || "note:draft", value, project: project || null, pinned: pin, updated: Date.now() };
  const conflict = preference && value && !item?.paused && !expired(item || {}) &&
    preferenceConflicts([...preferences.filter((m) => m.key !== item?.key && (!m.project || m.project === project)), candidate])
      .find(({ preferred, other }) => preferred === candidate || other === candidate);
  const changes = {
    ...(value !== item?.value && { text: value }),
    ...(project !== (item?.project ?? "") && { project: project || null }),
    ...(pin !== !!item?.pinned && { pinned: pin }),
    ...(ttl !== "keep" && { ttlDays: Number(ttl) }),
  };
  return (
    <Sheet title={item ? "编辑" + kindName(item) : "添加记忆"} close={close}>
      <form
        className="mem-form"
        onSubmit={(e) => {
          e.preventDefault();
          if (value && !busy && !comparison) save(item ? changes : { kind: preference ? "note" : "goal", ...changes });
        }}
      >
        {!item && (
          <div className="mem-segment">
            {["preference", "goal"].map((k) => (
              <button type="button" key={k} aria-pressed={kind === k} onClick={() => type(k)}>
                {types[k][0]}
              </button>
            ))}
          </div>
        )}
        <label>
          {preference ? "你希望绘语怎么讲？" : "你希望学会什么？"}
          <textarea
            ref={field}
            aria-label={item ? "修正记忆内容" : types[kind][0] + "内容"}
            value={text}
            autoFocus
            rows={4}
            maxLength={200}
            onChange={(e) => write(e.target.value)}
            placeholder={
              preference
                ? "比如，先让我预测实验结果，再解释原因"
                : "比如，能用导数解释函数的单调性，并独立完成一道变式"
            }
          />
        </label>
        <div className="mem-samples">
          {preference &&
            !item &&
            options.map(([label, v]) => (
              <button
                key={label}
                type="button"
                title={v}
                disabled={!!value && !options.some(([, s]) => s === text)}
                onClick={() => {
                  write(v);
                  field.current?.focus();
                }}
              >
                {label}
              </button>
            ))}
          <small>{text.length} / 200</small>
        </div>
        <div className="mem-fields">
          <label>
            适用范围
            <select value={project} onChange={(e) => choose(e.target.value)}>
              <option value="">个人 · 所有对话</option>
              {projects
                .filter((p) => active(p) || p.id === item?.project)
                .map((p) => (
                  <option key={p.id} value={p.id}>
                    仅限 {p.name}
                  </option>
                ))}
            </select>
          </label>
          <label>
            有效期限
            <select aria-label="调整记忆有效期" value={ttl} onChange={(e) => setTTL(e.target.value)}>
              {item && (
                <option value="keep">
                  {item.expires_at
                    ? expired(item)
                      ? "已到期"
                      : "原期限至 " + date(item.expires_at)
                    : "保持长期"}
                </option>
              )}
              <option value="0">长期</option>
              <option value="7">从今天起 7 天</option>
              <option value="30">从今天起 30 天</option>
            </select>
          </label>
        </div>
        <label className="mem-check">
          <input type="checkbox" checked={pin} onChange={(e) => setPin(e.target.checked)} />
          置顶并优先参考
        </label>
        {conflict && (
          <div className="mem-decision" role="status">
            <b>{conflict.name}有不同要求</b>
            <p>{display(conflict.other === candidate ? conflict.preferred : conflict.other)}</p>
            <small>{conflict.reason}。保存后将优先参考{conflict.preferred === candidate ? "本次填写" : "原有偏好"}，两条都会保留。</small>
          </div>
        )}
        <small>只写学习需要的信息，请勿填写证件号、密码等隐私信息。</small>
        {error && <p role="alert">{error}</p>}
        {item && error.includes("已经更新") && (
          <button type="button" className="mem-link" disabled={busy} onClick={() => refresh(item, (current) => {
            setPin(!!current.pinned);
            choose(current.project || "");
            setTTL("keep");
            setComparison(true);
          })}>比较最新内容</button>
        )}
        {comparison && (
          <div className="mem-decision">
            <b>最新版本 · 第 {item.revision} 版</b>
            <p>{item.value}</p>
            <small>上方保留了你的文字，范围、置顶和期限已同步为最新设置。</small>
            <div className="mem-actions">
              <button type="button" onClick={() => setComparison(false)}>继续编辑草稿</button>
              <button type="button" onClick={() => { write(item.value); setComparison(false); }}>采用最新文字</button>
            </div>
          </div>
        )}
        <footer>
          <button type="button" disabled={busy} onClick={close}>
            取消
          </button>
          <button className="primary" disabled={busy || comparison || !value || !Object.keys(changes).length}>
            {busy ? "正在保存…" : item ? "保存修改" : "保存"}
          </button>
        </footer>
      </form>
    </Sheet>
  );
}

function Preview({ projects, scope, items, show, close, accountKey }) {
  const [query, setQuery] = useState(""),
    [project, choose] = useState(scope ?? "");
  const [result, setResult] = useState(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const [muted, setMuted] = useState([]);
  async function check(e, excluded = []) {
    e.preventDefault();
    if (!query.trim() || busy) return;
    setBusy(true);
    setError("");
    setResult(null);
    try {
      const preview = await api("memory/preview", "POST", { query, project: project || null, muted: excluded, accountKey });
      setMuted(excluded);
      setResult(preview);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Sheet title="试问一句" close={close}>
      <form className="mem-form" onSubmit={check}>
        <p>仅预览会用到的记忆。问题不会发给模型，也不会创建对话或记忆。</p>
        <label>
          准备问什么？
          <textarea
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setResult(null);
            }}
            autoFocus
            disabled={busy}
            placeholder="例如，双缝的间距变大，条纹会怎么变？"
            maxLength={1000}
            rows={3}
          />
        </label>
        <footer>
          {projects.some(active) && (
            <select
              aria-label="预览提问范围"
              value={project}
              disabled={busy}
              onChange={(e) => {
                choose(e.target.value);
                setResult(null);
              }}
            >
              <option value="">普通对话</option>
              {projects.filter(active).map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          )}
          <button className="primary" disabled={busy || !query.trim()}>
            {busy ? "正在检查…" : "查看会用到的记忆"}
          </button>
        </footer>
        {error && <p role="alert">{error}</p>}
        {result && (
          <div className="mem-matches" aria-live="polite">
            {result.enabled && <p>试着临时排除一条，比较同一问题会参考哪些内容。此处不会修改设置。</p>}
            {muted.length > 0 && <button type="button" disabled={busy} className="mem-compare" onClick={check}>
              <RotateCcw size={14}/> 恢复预览 · 已临时排除 {muted.length} 条
            </button>}
            {!result.enabled ? (
              "自动学习记忆已关闭。"
            ) : !result.items.length ? (
              "没有匹配的学习记忆。"
            ) : (
              <>
                <b>预计参考 {result.items.length} 条</b>
                {result.items.map((r) => {
                  const item = items.find((m) => m.key === r.key && m.revision === r.revision);
                  return item ? (
                    <div className="mem-preview-line" key={item.key}>
                    <button type="button" onClick={() => show(item.key)}>
                      <Badge item={item} />
                      <span>
                        {display(item)}
                        <small>{r.why}</small>
                      </span>
                      <ChevronRight size={15} />
                    </button>
                    <button type="button" disabled={busy || muted.length >= 8}
                      onClick={e => check(e, [...muted, item.key])}>临时排除</button>
                    </div>
                  ) : (
                    <p key={r.key}>这条记忆有更新，请刷新后重试。</p>
                  );
                })}
                {result.conflicts?.map((pair) => {
                  const chosen = items.find((m) => m.key === pair.preferred && m.revision === pair.preferredRevision);
                  const skipped = items.find((m) => m.key === pair.other && m.revision === pair.otherRevision);
                  if (!chosen || !skipped) return null;
                  return (
                    <div className="mem-decision" key={pair.other}>
                      <b>{pair.name} · {pair.reason}</b>
                      <p>本次采用「{display(chosen)}」</p>
                      <button type="button" onClick={() => show(skipped.key)}>
                        <span>本次未采用「{display(skipped)}」</span><ChevronRight size={15} />
                      </button>
                    </div>
                  );
                })}
              </>
            )}
            <small>画布设置、当前对话和学习指令单独生效。实际提问时可以在输入框的「＋」中单独停用记忆。</small>
          </div>
        )}
      </form>
    </Sheet>
  );
}

function Insight({ item: m, project, state, busy, resume, openGoal, edit, patch, remove, restore, shadowed }) {
  const [data, setData] = useState(null),
    [error, setError] = useState("");
  const [reload, refresh] = useState(0);
  useEffect(() => {
    let closed = false;
    setError("");
    setData(null);
    api(endpoint(m) + "/history")
      .then((r) => {
        if (closed) return;
        if (r.accountKey !== state.accountKey) throw Error("账号已经切换，请重新打开学习记忆。");
        setData(r);
      })
      .catch((e) => {
        if (!closed) setError(e.message);
      });
    return () => {
      closed = true;
    };
  }, [m.key, m.revision, reload]);
  const kind = kindOf(m),
    isExpired = expired(m);
  const chat = (id) => state.chats.find((c) => c.id === id && !c.deleted);
  const jump = (id, message) => resume(chat(id), null, undefined, message);
  const status = isExpired
    ? "已到期"
    : m.paused
      ? "已暂停"
      : !state.user.auto
        ? "已全局停用"
        : project?.archived
          ? "课题已归档"
          : shadowed ? "同类偏好优先" : "使用中";
  return (
    <article className="mem-details" aria-label="记忆详情">
      <header>
        <Badge item={m} />
        <b>{kindName(m)}</b>
        <span data-using={status === "使用中"}>{status}</span>
      </header>
      <h3>{display(m)}</h3>
      <p>
        {isExpired
          ? "编辑有效期限后可以继续使用。"
          : m.paused
            ? "这条记录暂时不会用于讲解。"
            : !state.user.auto
              ? "启用自动学习记忆后才会参考这条记录。"
              : shadowed
                ? shadowed.reason + "，当前参考「" + display(shadowed.preferred) + "」。"
                : types[kind][2]}
      </p>
      <div className="mem-actions">
        {editable(m) && (
          <button disabled={busy} onClick={() => edit(m)}>
            <Pencil size={14} />
            编辑
          </button>
        )}
        <button
          disabled={busy}
          aria-label={m.pinned ? "取消置顶" : "置顶"}
          aria-pressed={!!m.pinned}
          onClick={() => patch(m, { pinned: !m.pinned })}
        >
          {m.pinned ? <PinOff size={14} /> : <Pin size={14} />}
          {m.pinned ? "取消置顶" : "置顶"}
        </button>
        <button
          disabled={busy}
          aria-label={m.paused ? "恢复使用这条记忆" : "暂停使用这条记忆"}
          onClick={() => patch(m, { paused: !m.paused })}
        >
          {m.paused ? <Play size={14} /> : <Pause size={14} />}
          {m.paused ? "恢复" : "暂停"}
        </button>
        <button disabled={busy} aria-label="删除这条记忆" title="删除这条记忆" onClick={() => remove(m)}>
          <Trash2 size={15} />
        </button>
      </div>
      {kind === "goal" && openGoal && status === "使用中" && (
        <button
          className="mem-link"
          onClick={() =>
            openGoal(
              "围绕我的目标「" + m.value + "」，先用一道小题检查我的理解，等我回答后再帮我查漏补缺。",
              m.project,
            )
          }
        >
          按目标练习 <ArrowUpRight size={14} />
        </button>
      )}
      <dl>
        <dt>适用范围</dt>
        <dd>
          {project
            ? "仅限「" + project.name + "」"
            : kind === "display"
              ? "个人 · 普通对话"
              : "个人 · 所有对话"}
        </dd>
        <dt>有效期限</dt>
        <dd>{m.expires_at ? date(m.expires_at) + (isExpired ? " 已到期" : " 到期") : "长期"}</dd>
        <dt>最近更新</dt>
        <dd>{date(m.updated)}</dd>
        <dt>来源</dt>
        <dd>
          {kind === "topic" && /^实际调用/.test(m.source) ? "互动图解" : m.source || "来自学习记录"}
          {chat(m.origin_chat) && (
            <button className="mem-link" onClick={() => jump(m.origin_chat, m.origin_message)}>
              查看来源对话 <ArrowUpRight size={13} />
            </button>
          )}
        </dd>
      </dl>
      {error && (
        <p role="alert">
          {error} <button onClick={() => refresh((x) => x + 1)}>重试</button>
        </p>
      )}
      {data && kind !== "display" && (
        <div className="mem-activity">
          <h4>
            <History size={15} />
            最近参考过它的回答
          </h4>
          {data.uses.length ? (
            data.uses.map((u) => (
              <button
                className="mem-used"
                key={u.message}
                disabled={!chat(u.chat)}
                title={u.question || u.title}
                onClick={() => jump(u.chat, u.message)}
              >
                <span>{u.question || u.title || "查看回答"}</span>
                {u.created && <small>{date(u.created)}</small>}
                <ArrowUpRight size={14} />
              </button>
            ))
          ) : (
            <small>还没有引用记录。</small>
          )}
        </div>
      )}
      {data?.versions.length > 0 && editable(m) && (
        <details className="mem-versions">
          <summary>历史内容 · {data.versions.length}</summary>
          {data.versions.map((v) => (
            <div key={v.revision}>
              <p>{v.value}</p>
              <small>
                {date(v.updated)} · 第 {v.revision} 版
              </small>
              <button className="mem-link" disabled={busy} onClick={() => restore(m, v)}>
                <RotateCcw size={13} />
                恢复此版
              </button>
            </div>
          ))}
        </details>
      )}
    </article>
  );
}

function Switch({ title, checked, toggle, disabled, children }) {
  return (
    <div className="mem-switch">
      <div>
        <b>{title}</b>
        <small>{children}</small>
      </div>
      <button
        className={"toggle" + (checked ? " checked" : "")}
        role="switch"
        aria-label={title}
        disabled={disabled}
        aria-checked={!!checked}
        onClick={toggle}
      >
        <i />
      </button>
    </div>
  );
}
function PreferenceReview({ pairs, project, show, patch, busy }) {
  if (!pairs.length) return null;
  return (
    <details className="mem-conflicts">
      <summary>
        <SlidersHorizontal size={16} />
        <b>{pairs.length === 1 ? pairs[0].name + "有不同要求" : pairs.length + " 组偏好有不同要求"}</b>
        <span>核对优先顺序</span><ChevronDown size={15} />
      </summary>
      {pairs.map(({ preferred, other, reason, name }) => (
        <div key={other.key}>
          <p>{project(other.project)?.name || "个人"} · {name} · {reason}。暂停一条后，可以在“已暂停”中恢复。</p>
          {[preferred, other].map((m, i) => (
            <div key={m.key} className="mem-choice">
              <small>{i ? "暂不参考" : "优先参考"}</small>
              <button onClick={() => show(m.key)}>{display(m)}<ChevronRight size={14} /></button>
              <button disabled={busy} onClick={() => patch(m, { paused: true })}>
                <Pause size={13} />暂停
              </button>
            </div>
          ))}
        </div>
      ))}
    </details>
  );
}

function Suggestions({ list, studyActions, change, busy }) {
  if (!list?.length) return null;
  return (
    <details className="mem-advice">
      <summary>
        <Lightbulb size={16} />
        <b>{list.length === 1 ? "练习建议 · " + list[0].topic : list.length + " 条练习建议"}</b>
        <span>查看依据</span><ChevronDown size={15} />
      </summary>
      {list.map((s) => (
      <div key={s.key}>
      {list.length > 1 && <b>{s.topic}</b>}
      <p>最近两道不同的题都在「{s.skill}」这一步遇到了困难，下次要先练这一步吗？</p>
      {s.examples.map((e) => (
        <button className="mem-link" key={e.id} onClick={() => studyActions.source(e)}>
          查看作答 · {(e.step ?? e.prompt).slice(0, 24)} <ArrowUpRight size={13} />
        </button>
      ))}
      <p>{s.value}</p>
      <div className="mem-actions">
        <button disabled={busy} onClick={() => change("study/guidance/" + s.key, "POST", { action: "accept" }, "已添加到学习偏好")}>
          采用这条偏好
        </button>
        <button disabled={busy} onClick={() => change("study/guidance/" + s.key, "POST", { action: "dismiss" }, "已忽略这条建议")}>
          忽略建议
        </button>
      </div>
      </div>
      ))}
    </details>
  );
}

export default function MemorySpace({
  state,
  mutate,
  notify,
  resume,
  initialFilter,
  openGoal,
  studyActions,
  focusMemory,
}) {
  const { user, projects, memories } = state;
  const [filter, category] = useState(initialFilter || "全部"),
    [scope, choose] = useState("all"),
    [search, find] = useState("");
  const [key, select] = useState(focusMemory),
    [dialog, open] = useState(null);
  const [batch, setBatch] = useState(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const project = (id) => projects.find((p) => p.id === id);
  const preferences = user.auto ? memories.filter((m) => kindOf(m) === "preference" && !m.paused && !expired(m)
    && (!m.project || projects.some((p) => p.id === m.project && active(p)))) : [];
  const conflicts = preferenceConflicts(preferences, { separateProjects: true });
  const list = useRef(null);
  const contains = (m, c) =>
    c === "全部" || (c === "已暂停" ? m.paused : c === "已到期" ? expired(m) : kindName(m) === c);
  const pool = memories.filter(
    (m) =>
      (scope === "all" || (scope === "personal" ? !m.project : m.project === scope)) &&
      [display(m), m.source, kindName(m), project(m.project)?.name]
        .join(" ")
        .toLowerCase()
        .includes(search.trim().toLowerCase()),
  );
  const filters = ["全部", "学习偏好", "学习目标", "学习足迹", "画布设置", "已暂停", "已到期"].filter(
    (c) => ["全部", "学习偏好", "学习目标", filter].includes(c) || memories.some((m) => contains(m, c)),
  );
  const visible = pool.filter((m) => contains(m, filter)).sort((a, b) => b.pinned - a.pinned);
  const current = visible.find((m) => m.key === key) ?? visible[0];
  const selected = visible.filter((m) => batch?.includes(m.key));
  useEffect(() => {
    if (!key || !list.current || batch) return;
    const row = list.current.querySelector('[aria-pressed="true"]');
    if (row)
      list.current.scrollTop = Math.max(
        0,
        row.offsetTop - list.current.clientHeight / 2 + row.clientHeight / 2,
      );
  }, [key, batch]);
  const reset = () => {
    category("全部");
    choose("all");
    find("");
    setBatch(null);
  };
  const show = (k) => {
    reset();
    select(k);
    open(null);
  };
  const showModal = (d) => {
    setError("");
    open(d);
  };
  const close = () => {
    if (!busy) open(null);
  };
  async function change(path, method, data, message, onSuccess) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const payload = path.startsWith("memory") ? { ...data, accountKey: state.accountKey } : data;
      if (await mutate(path, method, payload, onSuccess, dialog ? setError : notify)) {
        open(null);
        setBatch(null);
        if (message) notify(message);
      }
    } finally {
      setBusy(false);
    }
  }
  async function compare(item, loaded) {
    if (busy) return;
    setBusy(true);
    try {
      await mutate("boot", "GET", undefined, (latest) => {
        if (latest.accountKey !== state.accountKey) return;
        const current = latest.memories.find((m) => m.key === item.key);
        if (!current) return setError("这条记忆已不可用，请先复制草稿中的文字。");
        setError("");
        open({ type: "edit", item: current });
        loaded(current);
      }, setError);
    } finally {
      setBusy(false);
    }
  }
  const patch = (m, fields) =>
    change(endpoint(m), "PATCH", { revision: m.revision, ...fields },
      fields.paused === true ? "已暂停，可在“已暂停”中恢复" : fields.paused === false ? "已恢复使用" : "已更新记忆",
      () => select(m.key));
  const bulk = (action, entries) =>
    change(
      "memory/manage",
      "POST",
      {
        keys: entries.map((m) => m.key),
        revisions: entries.map((m) => m.revision),
        action,
        confirm: action === "delete",
      },
      "已" + { pause: "暂停", resume: "恢复", delete: "删除" }[action] + " " + entries.length + " 条记忆",
    );
  const remove = (entries) => showModal({ type: "remove", entries });
  const newScope = projects.some((p) => p.id === scope && active(p)) ? scope : "";
  const add = (seed) => showModal({ type: "edit", seed });
  const toggle = (m) =>
    setBatch((ids) => (ids.includes(m.key) ? ids.filter((k) => k !== m.key) : [...ids, m.key]));
  const empty = !memories.length;
  return (
    <section className="mem-space" aria-label="学习记忆管理">
      <div className="mem-top">
        <div>
          <h2>学习记忆</h2>
          <p>决定绘语记住什么，查看它在回答中用过哪些信息。</p>
        </div>
        <div className="mem-actions">
          <button onClick={() => showModal({ type: "preview" })}>
            <MessageCircleQuestion size={16} />
            试问一句
          </button>
          <button className="primary" onClick={() => add("")}>
            <Plus size={17} />
            添加记忆
          </button>
        </div>
      </div>
      {user.auto && (conflicts.length > 0 || state.guidanceSuggestions?.length > 0) && (
        <div className="mem-attention">
          <PreferenceReview pairs={conflicts} {...{ project, show, patch, busy }} />
          <Suggestions list={state.guidanceSuggestions} {...{ studyActions, change, busy }} />
        </div>
      )}
      <div className="mem-switches">
        <Switch
          title="自动学习记忆"
          checked={user.auto}
          disabled={busy}
          toggle={() => change("settings", "PUT", { auto: !user.auto })}
        >
          {user.auto ? "自动记录明确偏好、练习和画布设置。" : "保留已有记忆，暂停自动记录与引用。"}
        </Switch>
        <Switch
          title="记录学习足迹"
          checked={user.auto && user.trackTopics}
          disabled={busy || !user.auto}
          toggle={() => change("settings", "PUT", { trackTopics: !user.trackTopics })}
        >
          {user.auto && user.trackTopics
            ? "记录提问和实验涉及的知识点。"
            : "不再新增足迹，已保存的记录仍保留。"}
        </Switch>
      </div>
      {empty ? (
        <div className="mem-start">
          <h3>先选一种你喜欢的讲法</h3>
          <p>点开后可以改成自己的话，再选择适用课题。</p>
          <div>
            {options.map(([label, text], i) => {
              const Icon = [Compass, SlidersHorizontal, Lightbulb][i];
              return (
                <button key={label} onClick={() => add(text)}>
                  <Icon />
                  <b>
                    {label}
                    <Plus size={16} />
                  </b>
                  <small>{text}</small>
                </button>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="mem-work">
          <section className="mem-catalog" aria-label="我的记忆">
            <div className="mem-tools">
              <label>
                <Search size={16} />
                <input
                  aria-label="搜索学习记忆"
                  placeholder="搜索内容、课题或来源"
                  value={search}
                  onChange={(e) => {
                    find(e.target.value);
                    setBatch(batch ? [] : null);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Escape") find("");
                  }}
                />
                {search && (
                  <button aria-label="清空记忆搜索" onClick={() => find("")}>
                    <X size={14} />
                  </button>
                )}
              </label>
              {projects.some((p) => !p.deleted) && (
                <select
                  aria-label="按适用范围筛选"
                  value={scope}
                  onChange={(e) => {
                    choose(e.target.value);
                    setBatch(null);
                  }}
                >
                  <option value="all">全部范围</option>
                  <option value="personal">仅个人</option>
                  {projects
                    .filter((p) => !p.deleted)
                    .map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                        {p.archived ? "（归档）" : ""}
                      </option>
                    ))}
                </select>
              )}
              <button disabled={busy} onClick={() => setBatch(batch ? null : [])}>
                {batch ? "完成" : "多选"}
              </button>
            </div>
            <div className="mem-selectors" role="group" aria-label="按记忆类别筛选">
              {filters.map((c) => (
                <button
                  key={c}
                  aria-label={c}
                  aria-pressed={filter === c}
                  onClick={() => {
                    category(c);
                    setBatch(null);
                    select(null);
                    if (list.current) list.current.scrollTop = 0;
                  }}
                >
                  {c}
                  <span>{pool.filter((m) => contains(m, c)).length}</span>
                </button>
              ))}
            </div>
            {!visible.length ? (
              <div className="mem-zero">
                <p>当前范围内没有匹配的记忆。</p>
                <button className="mem-link" onClick={reset}>
                  清除筛选
                </button>
              </div>
            ) : (
              <div className="mem-rows" ref={list}>
                {visible.map((m) => (
                  <button
                    className="mem-row"
                    aria-pressed={batch ? batch.includes(m.key) : current?.key === m.key}
                    key={m.key}
                    disabled={!!batch && selected.length >= 100 && !batch.includes(m.key)}
                    onClick={() => (batch ? toggle(m) : select(m.key))}
                  >
                    {batch ? (
                      <span className="mem-box">{batch.includes(m.key) && <Check size={14} />}</span>
                    ) : (
                      <Badge item={m} />
                    )}
                    <span>
                      <b>
                        {!!m.pinned && <Pin size={12} />}
                        {display(m)}
                      </b>
                      <small>
                        {kindName(m)} · {project(m.project)?.name || "个人"}
                        {!!m.paused && " · 已暂停"}
                        {!!expired(m) && " · 已到期"}
                        {conflicts.some(({ other }) => other.key === m.key) && " · 同类偏好优先"}
                      </small>
                    </span>
                    <small>{date(m.updated)}</small>
                    {!batch && <ChevronRight size={15} />}
                  </button>
                ))}
              </div>
            )}
          </section>
          {batch ? (
            <article className="mem-details">
              <header>
                <ListChecks size={18} />
                <b>已选择 {selected.length} 条</b>
              </header>
              <p>一次最多管理 100 条。暂停后可随时恢复使用。</p>
              <button
                className="mem-link"
                onClick={() => setBatch(selected.length ? [] : visible.slice(0, 100).map((m) => m.key))}
              >
                {selected.length ? "取消选择" : visible.length > 100 ? "选择前 100 条" : "全选当前列表"}
              </button>
              <div className="mem-actions">
                <button
                  disabled={busy || !selected.some((m) => !m.paused)}
                  onClick={() => bulk("pause", selected)}
                >
                  暂停所选
                </button>
                <button
                  disabled={busy || !selected.some((m) => m.paused)}
                  onClick={() => bulk("resume", selected)}
                >
                  恢复所选
                </button>
                <button disabled={busy || !selected.length} onClick={() => remove(selected)}>
                  删除所选
                </button>
              </div>
            </article>
          ) : (
            current && (
              <Insight
                key={current.key}
                item={current}
                project={project(current.project)}
                shadowed={conflicts.find(({ other }) => other.key === current.key)}
                {...{ state, busy, resume, openGoal, patch }}
                edit={(item) => showModal({ type: "edit", item })}
                remove={(item) => remove([item])}
                restore={(item, version) => showModal({ type: "restore", item, version })}
              />
            )
          )}
        </div>
      )}
      {dialog?.type === "edit" && (
        <Editor
          {...{ ...dialog, busy, close, projects, error, preferences }}
          refresh={compare}
          scope={newScope}
          goal={filter === "学习目标" && !dialog.seed}
          save={(changes) =>
            dialog.item
              ? patch(dialog.item, changes)
              : change("memory", "POST", changes, "记忆已保存", (r) => show(r.changedMemory))
          }
        />
      )}
      {dialog?.type === "preview" && (
        <Preview {...{ projects, show, close }} items={memories} scope={newScope} accountKey={state.accountKey} />
      )}
      {dialog?.type === "remove" && (
        <Sheet title="删除学习记忆" close={close}>
          <div className="mem-form">
            <p>
              将永久删除所选的 {dialog.entries.length}{" "}
              条记忆及历史版本。原对话和练习会保留，已经生成的回答不会改写。
            </p>
            <div className="mem-removing">
              {dialog.entries.map((m) => (
                <p key={m.key}>{display(m)}</p>
              ))}
            </div>
            {error && <p role="alert">{error}</p>}
            <footer>
              <button disabled={busy} onClick={close}>
                取消
              </button>
              <button
                disabled={busy}
                className="danger"
                onClick={() => {
                  const [item] = dialog.entries;
                  if (dialog.entries.length === 1)
                    change(endpoint(item), "DELETE", { revision: item.revision }, "已删除这条记忆");
                  else bulk("delete", dialog.entries);
                }}
              >
                确认删除
              </button>
            </footer>
          </div>
        </Sheet>
      )}
      {dialog?.type === "restore" && (
        <Sheet title="恢复历史内容" close={close}>
          <div className="mem-form">
            <p>只恢复下方文字，适用范围、期限和暂停状态保持不变。</p>
            <blockquote>{dialog.version.value}</blockquote>
            {error && <p role="alert">{error}</p>}
            <footer>
              <button disabled={busy} onClick={close}>
                取消
              </button>
              <button
                disabled={busy}
                className="primary"
                onClick={() => patch(dialog.item, { restoreRevision: dialog.version.revision })}
              >
                确认恢复
              </button>
            </footer>
          </div>
        </Sheet>
      )}
    </section>
  );
}
