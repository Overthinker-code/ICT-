import React, { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { api } from "./api.js";
import { brand } from "./brand.js";
export function Dialog({ dialog, close, state, onResult }) {
  const [name, setName] = useState(dialog.name || ""),
    [secret, setSecret] = useState(""),
    [target, setTarget] = useState(dialog.project || ""),
    [err, setErr] = useState(""),
    [busy, setBusy] = useState(false),
    [register, setRegister] = useState(false);
  const holder = useRef(null);
  useEffect(() => {
    const last = document.activeElement;
    const el = holder.current;
    el.showModal();
    el.querySelector("input,select")?.focus();
    return () => {
      el.close();
      last?.focus();
    };
  }, []);
  const kind = dialog.type,
    title = {
      create: "新建课题",
      rename: "重命名课题",
      chatname: "重命名对话",
      move: "整理对话",
      runtime: state.runtime,
      auth: register ? "创建学习账号" : "登录 " + brand,
    }[kind];
  async function submit(e) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setErr("");
    try {
      let result;
      if (kind === "auth")
        result = await api("auth", "POST", {
          mode: register ? "register" : "login",
          name,
          password: secret,
        });
      if (kind === "create") result = await api("projects", "POST", { name });
      if (kind === "chatname")
        result = await api("chats/" + dialog.id, "PATCH", { title: name });
      if (kind === "rename")
        result = await api("projects/" + dialog.id, "PATCH", { name });
      if (kind === "move")
        result = await api("chats/" + dialog.id, "PATCH", {
          project: target || null,
        });
      onResult(kind, result, target || null);
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <dialog
      className="modal"
      ref={holder}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      aria-label={title}
    >
      <button aria-label="关闭窗口" className="modalx icon" onClick={close}>
        <X />
      </button>
      <h2>{kind === "auth" && <img className="auth-mark" src="/huiyu.svg" alt="" width="28" height="28" />}{title}</h2>
      {kind === "runtime" ? (
        <p>
          {state.provider === "agentarts-sdk"
            ? "提问由 " +
              state.runtime +
              " 运行时处理，通过华为云 MaaS 调用 " +
              state.model +
              "。模型会根据问题和已启用工具决定是否打开画布。"
            : state.provider === "maas"
              ? "当前工作台在本机运行，使用华为云 MaaS 上的 " +
                state.model +
                " 生成回答，并按需调用已启用的 MCP 工具。"
              : state.runtime === "AgentArts"
                ? "已配置 AgentArts 工作流。模型根据这次提问和已启用的工具决定是否打开互动画布。"
                : "当前可以整理课题、保存对话和管理记忆。服务端配置 MaaS 或 AgentArts 工作流后，就可以用模型回答问题。"}
        </p>
      ) : (
        <form onSubmit={submit}>
          {kind === "move" ? (
            <label>
              保存到
              <select
                aria-label="保存到"
                value={target}
                onChange={(e) => setTarget(e.target.value)}
              >
                <option value="">对话</option>
                {state.projects
                  .filter((p) => !p.archived && !p.deleted)
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
              </select>
            </label>
          ) : (
            <label>
              {kind === "auth"
                ? "用户名"
                : kind === "chatname"
                  ? "对话名称"
                  : "课题名称"}
              <input
                required
                maxLength={kind === "auth" ? 40 : kind === "chatname" ? 80 : 50}
                autoComplete={kind === "auth" ? "username" : "off"}
                placeholder={kind === "auth" ? "输入用户名" : "例如，运动与力"}
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </label>
          )}
          {kind === "auth" && (
            <label>
              密码
              <input
                required
                minLength={8}
                maxLength={128}
                type="password"
                autoComplete={register ? "new-password" : "current-password"}
                placeholder="至少 8 个字符"
                value={secret}
                onChange={(e) => setSecret(e.target.value)}
              />
            </label>
          )}
          {err && <p role="alert">{err}</p>}
          <button className="primary" disabled={busy}>
            {kind === "auth"
              ? register
                ? "创建账号"
                : "登录"
              : kind === "create"
                ? "创建课题"
                : "保存"}
          </button>
        </form>
      )}
      {kind === "auth" && (
        <button
          className="textbtn"
          onClick={() => {
            setRegister(!register);
            setErr("");
          }}
        >
          {register ? "已有账号，去登录" : "新用户？创建账号"}
        </button>
      )}
    </dialog>
  );
}
