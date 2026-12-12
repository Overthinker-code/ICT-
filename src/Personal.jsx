import MistakeBook from "./MistakeBook.jsx";
import React, { useState, useRef } from "react";
import {
  Trash2,
  UserRound,
  Pause,
  Play,
  Search,
  Pencil,
  FileText,
  ArrowUpRight,
  Plus,
  X,
} from "lucide-react";
function memoryText(m) {
  if (!m.key.startsWith("config:")) return m.value;
  try {
    return Object.entries(JSON.parse(m.value))
      .map(([k, v]) => k + " = " + v)
      .join(" · ");
  } catch {
    return m.value;
  }
}
import { Sheet } from "./Materials.jsx";
import "./study-experience.css";
import { StudyPlan, EvidenceList } from "./StudyPlan.jsx";
import Answer from "./AnswerView.jsx";
export function Profile({
  studyActions,
  repeat,
  notify,
  importMistake,
  state,
  mutate,
  auth,
  logout,
  review,
  resume,
  initialTab = 0,
}) {
  const [tab, setTab] = useState(initialTab),
    [note, setNote] = useState(""),
    [instruction, setInstruction] = useState(state.user.instructions || ""),
    [feedback, setFeedback] = useState(""),
    [filter, setFilter] = useState("全部");
  const md = useRef(null);
  const [editing, setEditing] = useState(null);
  function category(m) {
    if (m.key.startsWith("config:")) return "画布设置";
    if (
      m.key.startsWith("recent:") ||
      m.key.startsWith("review:") ||
      m.key.startsWith("goal:")
    )
      return "学习进展";
    return "学习偏好";
  }

  const goal = state.memories.find(
    (m) =>
      !m.paused &&
      (!m.expires_at || m.expires_at > Date.now()) &&
      state.user.auto &&
      m.key.startsWith("goal:"),
  );
  const latest = [...state.chats]
    .sort((a, b) => b.activity - a.activity)
    .find(
      (c) =>
        !c.deleted &&
        !state.projects.some(
          (p) => p.id === c.project && (p.deleted || p.archived),
        ) &&
        !c.archived &&
        (!goal?.project || c.project === goal.project),
    );
  const [search, setSearch] = useState("");
  const [remove, setRemove] = useState(null);
  const [scope, setScope] = useState("");
  const [saving, setSaving] = useState(false);
  const activeProjects = state.projects.filter(p => !p.archived && !p.deleted);
  const scopeNames = new Map(state.projects.map(p => [p.id,p.name]));
  const scopeName = m => scopeNames.get(m.project) || "个人";
  const expired = m => m.expires_at && m.expires_at <= Date.now();
  const filters = ["全部", "学习偏好", "学习进展", "画布设置", "已暂停"];
  if (state.memories.some(expired) || filter === "已到期") filters.push("已到期");
  const matching = state.memories.filter(m => [memoryText(m), m.topic, m.source, scopeName(m)]
    .join(" ").toLowerCase().includes(search.trim().toLowerCase()));
  const inCategory = (m, mode) => mode === "全部" || (mode === "已暂停"
    ? m.paused : mode === "已到期" ? expired(m) : category(m) === mode);
  const visible = matching.filter(m => inCategory(m, filter));
  return (
    <section className="page study-profile">
      <h1>个人主页</h1>
      <div className="accountrow">
        <span className="avatar big">
          <UserRound />
        </span>
        <div>
          <h3>{state.user.name || "访客空间"}</h3>
          <small>
            {state.user.name
              ? "个人学习账号"
              : "创建账号可保留此空间里的学习记录"}
            {activeProjects.length > 0 && " · " + activeProjects.length + " 个课题"}
          </small>
        </div>
        <button onClick={state.user.name ? logout : auth}>
          {state.user.name ? "退出账号" : "登录 / 注册"}
        </button>
      </div>
      {(goal || latest) && (
        <div className="study-focus">
          <div>
            <small>{goal ? "当前学习目标" : "最近的对话"}</small>
            <strong>{goal?.value || latest?.title}</strong>
          </div>
          {latest && <button onClick={() => resume(latest)}>继续学习 <ArrowUpRight size={15} /></button>}
        </div>
      )}
      <div className="tabs study-tabs" aria-label="学习记录和偏好">
        {["学习记忆", "个人错题本", "学习指令"].map((t, i) => (
          <button
            key={t}
            aria-label={t}
            aria-pressed={tab === i}
            className={tab === i ? "selected" : ""}
            onClick={() => setTab(i)}
          >
            {t}
            {i === 0 && state.memories.length > 0 && <span>{state.memories.length}</span>}
            {i === 1 && state.reviewCounts.pending > 0 && <span title="待复习">{state.reviewCounts.pending}</span>}
          </button>
        ))}
      </div>
      {tab === 0 ? (
        <>
          <StudyPlan items={state.today} {...studyActions} />
          {!state.today.length &&
            !state.reviewCounts.total &&
            !state.learningEvidence.length && (
              <div className="first-practice">
                <div>
                  <b>从一道自测题开始</b>
                  <p>
                    提交作答后，可以在这里查看练过的知识点
                    {state.user.auto ? "和下一次复习建议" : ""}。
                  </p>
                </div>
                <button className="chip" onClick={studyActions.startPractice}>
                  选择自测主题
                </button>
              </div>
            )}
          <EvidenceList items={state.learningEvidence} />
          {state.guidanceSuggestions?.map((s) => (
            <details className="study-suggestion" key={s.key}>
              <summary>调整「{s.topic}」的讲解方式</summary>
              <p>
                最近两道不同的题，都在未使用提示时没有通过「{s.skill}
                」的核对。下次要先练这一步吗？
              </p>
              {s.examples.map((e) => (
                <button
                  className="chip"
                  key={e.id}
                  onClick={() => studyActions.source(e)}
                >
                  查看作答 · {(e.step ?? e.prompt).slice(0, 24)}
                </button>
              ))}
              <p>{s.value}</p>
              <button
                className="primary"
                onClick={() =>
                  mutate("study/guidance/" + s.key, "POST", { action: "accept" })
                }
              >
                采用这条偏好
              </button>
              <button
                onClick={() =>
                  mutate("study/guidance/" + s.key, "POST", { action: "dismiss" })
                }
              >
                忽略建议
              </button>
            </details>
          ))}
          <div className="setting">
            <div>
              <b>自动学习记忆</b>
              <small>
                从明确表达的偏好、工具设置和练习结果中更新。关闭后，回答也会停用已有记忆。
              </small>
            </div>
            <button
              className={"toggle " + (state.user.auto ? "checked" : "")}
              role="switch"
              aria-label="自动学习记忆"
              aria-checked={state.user.auto}
              onClick={() =>
                mutate("settings", "PUT", { auto: !state.user.auto })
              }
            >
              <i />
            </button>
          </div>
          <form
            className="notebox"
            onSubmit={async (e) => {
              e.preventDefault();
              if (saving || !note.trim()) return;
              setSaving(true);
              try {
                if (await mutate("memory", "POST", { text: note, project: scope || null })) {
                  setNote("");
                  setSearch("");
                  setFilter("全部");
                  notify(scope ? "已保存到所选课题" : "已保存到个人偏好");
                }
              } finally { setSaving(false); }
            }}
          >
            <div className="preference-label">
              <label htmlFor="preference">添加一条学习偏好</label>
              {activeProjects.length > 0 && <select aria-label="新偏好适用范围"
                value={scope} disabled={saving} onChange={e => setScope(e.target.value)}>
                <option value="">全部课题与聊天</option>
                {activeProjects.map(p => <option key={p.id} value={p.id}>仅限 {p.name}</option>)}
              </select>}
            </div>
            <div>
              <input
                id="preference"
                maxLength={200}
                disabled={saving}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="例如，先让我预测结果，再解释原因"
              />
              <button className="primary" disabled={saving || !note.trim()}>
                保存
              </button>
            </div>
          </form>
          <div className="book-search">
            <Search size={15} />
            <input
              aria-label="搜索学习记忆"
              placeholder="搜索偏好、课题、学习目标或来源"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={e => { if (e.key === "Escape") setSearch(""); }}
            />
            {search && <button aria-label="清空记忆搜索" onClick={() => setSearch("")}><X size={15}/></button>}
          </div>
          <div className="memory-filters">
            {filters.map((k) => (
              <button
                aria-label={k}
                aria-pressed={filter === k}
                key={k}
                onClick={() => setFilter(k)}
              >
                {k} <span>{matching.filter(m => inCategory(m,k)).length}</span>
              </button>
            ))}
          </div>
          {!visible.length && <div className="memory-empty" role="status">
            {search || filter !== "全部" ? <>
              没有符合条件的记录。
              <button className="chip" onClick={() => { setSearch(""); setFilter("全部"); }}>清除筛选</button>
            </> : "暂无学习记忆。添加偏好后，可以在这里查看来源、修改或暂停使用。"}
          </div>}
          {visible.map((m) => (
            <div
              key={m.key}
              className={
                "record memory-record" + (m.paused ? " paused-record" : "")
              }
            >
              <div>
                <small>
                  {category(m)} ·{" "}
                  {m.key.startsWith("review:")
                    ? "来自作答"
                    : m.key.startsWith("recent:")
                      ? "来自学习活动"
                      : m.source.length > 32
                        ? "查看来源"
                        : m.source}
                  {m.paused ? " · 已暂停使用" : ""}
                  {expired(m) ? " · 已到期" : ""}
                </small>
                {editing?.key === m.key ? (
                  <form
                    className="memory-edit"
                    onSubmit={async (e) => {
                      e.preventDefault();
                      if (
                        await mutate(
                          "memory/" + encodeURIComponent(m.key),
                          "PATCH",
                          { text: editing.value },
                        )
                      )
                        setEditing(null);
                    }}
                  >
                    <input
                      aria-label="修正记忆内容"
                      maxLength={200}
                      value={editing.value}
                      onChange={(e) =>
                        setEditing({ ...editing, value: e.target.value })
                      }
                    />
                    <button disabled={!editing.value.trim()}>保存修改</button>
                    <button type="button" onClick={() => setEditing(null)}>
                      取消
                    </button>
                  </form>
                ) : (
                  <b>{memoryText(m)}</b>
                )}
                <details className="memory-detail">
                  <summary>
                    依据与范围 ·{" "}
                    {scopeName(m)}
                  </summary>
                  <Answer text={m.source} />
                  <small>
                    第 {m.revision ?? 1} 版 ·{" "}
                    {new Date(m.updated).toLocaleDateString("zh-CN")}
                    {m.expires_at
                      ? " · 有效至 " +
                        new Date(m.expires_at).toLocaleDateString("zh-CN")
                      : ""}
                  </small>
                  {state.chats.some(
                    (c) => c.id === m.origin_chat && !c.deleted,
                  ) && (
                    <button
                      className="chip"
                      onClick={() =>
                        resume(
                          state.chats.find((c) => c.id === m.origin_chat),
                          null,
                          undefined,
                          m.origin_message,
                        )
                      }
                    >
                      查看来源对话
                    </button>
                  )}
                  {/^(note:|guidance:|goal:|style$)/.test(m.key) && (
                    <div>
                      <label>
                        适用范围
                        <select
                          value={m.project ?? ""}
                          onChange={(e) =>
                            mutate(
                              "memory/" + encodeURIComponent(m.key),
                              "PATCH",
                              { project: e.target.value || null },
                            )
                          }
                        >
                          <option value="">个人</option>
                          {state.projects
                            .filter((p) => !p.deleted)
                            .map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.name}
                              </option>
                            ))}
                        </select>
                      </label>
                      <label>
                        有效期限
                        <select
                          aria-label="调整记忆有效期"
                          value=""
                          onChange={(e) =>
                            mutate(
                              "memory/" + encodeURIComponent(m.key),
                              "PATCH",
                              { ttlDays: Number(e.target.value) },
                            )
                          }
                        >
                          <option disabled value="">
                            调整期限
                          </option>
                          <option value="0">长期</option>
                          <option value="7">7 天</option>
                          <option value="30">30 天</option>
                        </select>
                      </label>
                    </div>
                  )}
                </details>
              </div>
              {/^(note(:|$)|style$|goal:|guidance:)/.test(m.key) &&
                editing?.key !== m.key && (
                  <button
                    aria-label="纠正这条记忆"
                    className="icon"
                    onClick={() => setEditing({ key: m.key, value: m.value })}
                  >
                    <Pencil size={14} />
                  </button>
                )}
              <button
                className="icon"
                aria-label={m.paused ? "恢复使用这条记忆" : "暂停使用这条记忆"}
                title={m.paused ? "恢复使用" : "暂停使用"}
                onClick={() =>
                  mutate("memory/" + encodeURIComponent(m.key), "PATCH", {
                    paused: !m.paused,
                  })
                }
              >
                {m.paused ? <Play size={14} /> : <Pause size={14} />}
              </button>
              <button
                aria-label="删除这条记忆"
                className="icon"
                onClick={() => setRemove(m)}
              >
                <Trash2 size={15} />
              </button>
            </div>
          ))}
          {remove && <Sheet title="删除学习记忆" close={() => setRemove(null)}>
            <p>删除后，这条记忆及其历史版本都将清除。若只需暂时停用，可以取消后选择暂停。</p>
            <p className="memory-deletion">{memoryText(remove)}</p>
            <footer>
              <button onClick={() => setRemove(null)}>取消</button>
              <button className="danger" onClick={async () => {
                if (await mutate("memory/" + encodeURIComponent(remove.key), "DELETE")) {
                  if (editing?.key === remove.key) setEditing(null);
                  setRemove(null);
                }
              }}>确认删除</button>
            </footer>
          </Sheet>}
        </>
      ) : tab === 2 ? (
        <section className="instruction-sheet">
          <FileText size={21} />
          <h2>我的学习指令</h2>
          <p>
            告诉助手你的学习目标、已有基础，以及希望它怎样给提示。保存后，从下一次提问起生效。
          </p>
          <label htmlFor="learn-rules">长期讲解要求</label>
          <div className="rule-presets" aria-label="添加常用指令">
            {[
              ["先给提示", "解题时先给我一个提示，等我作答后再讲下一步。"],
              ["先预测再验证", "做实验时先让我预测改变参数的结果，再用实际读数和我的预测对照。"],
              ["讲清易错点", "遇到错误时，指出我从哪一步开始出错，再给一个反例。"],
            ].map(([label, rule]) => {
              const next = instruction ? instruction.trimEnd() + "\n" + rule : rule;
              return <button key={label} title={rule} disabled={instruction.includes(rule) || next.length > 2000}
                onClick={() => { setInstruction(next); setFeedback("已添加到草稿，保存后生效"); }}>
                <Plus size={13} />{label}
              </button>;
            })}
          </div>
          <textarea
            id="learn-rules"
            maxLength={2000}
            rows={7}
            value={instruction}
            onChange={(e) => {
              setInstruction(e.target.value);
              setFeedback("");
            }}
            placeholder="例如：我在学高中物理。遇到受力题，先让我画受力图，再给下一步提示。"
          />
          <div className="instruction-foot">
            <input
              hidden
              ref={md}
              type="file"
              accept=".md,.txt,text/plain,text/markdown"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (!f) return;
                try {
                  if (f.size > 10000 || !/[.](md|txt)$/i.test(f.name))
                    throw Error("请选择不超过 2000 字的 Markdown 或文本文件");
                  const text = await f.text();
                  if (text.length > 2000) throw Error("指令最多 2000 字");
                  setInstruction(text);
                  setFeedback("已导入草稿，保存后生效");
                } catch (err) {
                  setFeedback(err.message);
                }
              }}
            />
            <button onClick={() => md.current.click()}>导入 Markdown</button>
            <small>{instruction.length} / 2000</small>
            <button
              className="primary"
              disabled={instruction === (state.user.instructions || "")}
              onClick={async () => {
                if (
                  await mutate("instructions", "PUT", { text: instruction })
                ) {
                  setInstruction(instruction.trim());
                  setFeedback("已保存学习指令");
                }
              }}
            >
              保存指令
            </button>
          </div>
          <small role="status">{feedback}</small>
        </section>
      ) : (
        <MistakeBook
          accountKey={state.accountKey}
          counts={state.reviewCounts}
          review={review}
          repeat={repeat}
          notify={notify}
          importMistake={importMistake}
          startPractice={studyActions.startPractice}
          projects={state.projects}
          original={(item) => {
            const chat = state.chats.find((c) => c.id === item.chat);
            if (chat) resume(chat, item.id);
          }}
        />
      )}
    </section>
  );
}
