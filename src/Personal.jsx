import React, { useState } from "react";
import {
  Blocks,
  Check,
  Plus,
  Trash2,
  UserRound,
  BookOpen,
  RotateCcw,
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
export function Profile({ state, mutate, auth, logout, review }) {
  const [tab, setTab] = useState(0),
    [note, setNote] = useState(
      state.memories.find((m) => m.key === "note")?.value || "",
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
      <div className="tabs">
        {["学习记忆", "错题与建议"].map((t, i) => (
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
              if (note.trim()) await mutate("memory", "POST", { text: note });
            }}
          >
            <label htmlFor="preference">你希望怎样讲解？</label>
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
          {state.memories.map((m) => (
            <div key={m.key} className="record">
              <div>
                <small>{m.source}</small>
                <b>{memoryText(m)}</b>
                <small>{new Date(m.updated).toLocaleDateString("zh-CN")}</small>
              </div>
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
