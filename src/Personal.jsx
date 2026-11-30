import React, { useState, useRef } from "react";
import {
  Blocks,
  Check,
  Plus,
  Trash2,
  UserRound,
  BookOpen,
  RotateCcw,
  Pencil,
  FileText,
  BookMarked,
  Layers,
} from "lucide-react";
export function Tools({ tools, mutate }) {
  const [installed, setInstalled] = useState(false);
  const list = tools.filter((t) => !installed || t.installed);
  return (
    <section className="page">
      <h1>工具中心</h1>
      <p className="subtitle">添加工具后，模型可以在对话中调用它。</p>
      <div className="tabs">
        {["全部工具", "已添加"].map((t, i) => (
          <button
            key={t}
            className={installed === !!i ? "selected" : ""}
            onClick={() => setInstalled(!!i)}
          >
            {t}
          </button>
        ))}
      </div>
      {list.map((t) => (
        <div className="record" key={t.id}>
          <span className="avatar">
            <Blocks size={18} />
          </span>
          <div className="grow">
            <b>{t.title}</b>
            <small>{t.description || t.id}</small>
          </div>
          <button
            onClick={() =>
              mutate("tools/" + t.id, "PUT", { enabled: !t.installed })
            }
          >
            {t.installed ? <Check size={14} /> : <Plus size={14} />}{" "}
            {t.installed ? "移除" : "添加"}
          </button>
        </div>
      ))}
      {!list.length && (
        <div className="empty">
          <Blocks />
          <h3>{installed ? "还没有添加工具" : "暂无已发布工具"}</h3>
          <p>
            {installed
              ? "在「全部工具」里选择需要的工具。"
              : "团队发布 MCP 服务后，就可以在这里选择并启用。"}
          </p>
        </div>
      )}
    </section>
  );
}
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
export function Profile({ state, mutate, auth, logout, review, resume }) {
  const [tab, setTab] = useState(0),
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

  const goal = state.memories.find((m) => m.key.startsWith("goal:"));
  const latest = state.chats.find(
    (c) => !c.archived && (!goal?.project || c.project === goal.project),
  );
  const errors = state.attempts.filter((a) => !a.correct);
  return (
    <section className="page">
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
          {latest && <button onClick={() => resume(latest)}>继续学习 →</button>}
        </div>
      )}
      <div className="profile-metrics">
        {[
          [Layers, "课题", state.projects.length],
          [BookMarked, "学习记忆", state.memories.length],
          [RotateCcw, "待复习", errors.length],
        ].map(([Icon, label, n]) => (
          <div key={label}>
            <Icon size={15} />
            <span>{label}</span>
            <strong>{n}</strong>
          </div>
        ))}
      </div>
      <div className="tabs">
        {["学习记忆", "错题与建议", "学习指令"].map((t, i) => (
          <button
            key={t}
            className={tab === i ? "selected" : ""}
            onClick={() => setTab(i)}
          >
            {t}
          </button>
        ))}
      </div>
      {tab === 0 ? (
        <>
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
              if (
                note.trim() &&
                (await mutate("memory", "POST", { text: note }))
              )
                setNote("");
            }}
          >
            <label htmlFor="preference">添加一条学习偏好</label>
            <div>
              <input
                id="preference"
                maxLength={200}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="例如，先让我预测结果，再解释原因"
              />
              <button className="primary" disabled={!note.trim()}>
                保存
              </button>
            </div>
          </form>
          <div className="memory-filters">
            {["全部", "学习偏好", "学习进展", "画布设置"].map((k) => (
              <button
                aria-pressed={filter === k}
                key={k}
                onClick={() => setFilter(k)}
              >
                {k}
              </button>
            ))}
          </div>
          {!state.memories.some(
            (m) => filter === "全部" || category(m) === filter,
          ) && (
            <p className="quiet">
              这里还没有{filter === "全部" ? "学习记忆" : filter}记录。
            </p>
          )}
          {state.memories
            .filter((m) => filter === "全部" || category(m) === filter)
            .map((m) => (
              <div key={m.key} className="record">
                <div>
                  <small>
                    {category(m)} · {m.source}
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
                  <small>
                    {new Date(m.updated).toLocaleDateString("zh-CN")}
                  </small>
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
                  aria-label="删除这条记忆"
                  className="icon"
                  onClick={async () => {
                    if (
                      (await mutate(
                        "memory/" + encodeURIComponent(m.key),
                        "DELETE",
                      )) &&
                      m.key === "note"
                    )
                      setNote("");
                  }}
                >
                  <Trash2 size={15} />
                </button>
              </div>
            ))}
        </>
      ) : tab === 2 ? (
        <section className="instruction-sheet">
          <FileText size={21} />
          <h2>我的学习指令</h2>
          <p>
            告诉助手你的学习目标、已有基础，以及希望它怎样给提示。保存后，从下一次提问起生效。
          </p>
          <label htmlFor="learn-rules">长期讲解要求</label>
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
        <>
          {errors.length > 0 ? (
            <>
              <p className="subtitle">
                可以从最近一次答错的「{errors[0].topic}」开始复习。
              </p>
              {errors.map((e) => (
                <div key={e.id} className="record">
                  <div>
                    <small>{e.topic}</small>
                    <b>{e.prompt}</b>
                  </div>
                  <button onClick={() => review(e)}>
                    <RotateCcw size={14} /> 练一道变式
                  </button>
                </div>
              ))}
            </>
          ) : (
            <div className="empty">
              <BookOpen />
              <h3>还没有错题</h3>
              <p>提交随堂练习后，答错的题会保存在这里。</p>
            </div>
          )}
        </>
      )}
    </section>
  );
}
