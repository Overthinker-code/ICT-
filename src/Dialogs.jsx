import React, { useEffect, useRef, useState } from "react";
import { X, Eye, EyeOff, LoaderCircle } from "lucide-react";
import { api } from "./api.js";
import { brand } from "./brand.js";
import "./catalog-desktop.css";

export function Dialog({ dialog, close, state, onResult }) {
  const [name, setName] = useState(dialog.name || ""),
    [secret, setSecret] = useState(""),
    [target, setTarget] = useState(dialog.project || ""),
    [err, setErr] = useState(""),
    [busy, setBusy] = useState(false),
    [register, setRegister] = useState(false),
    [revealed, setRevealed] = useState(false);
  const holder = useRef(null);
  useEffect(() => {
    const last = document.activeElement;
    const el = holder.current;
    el.showModal();
    const first=el.querySelector("input,select");
    first?.focus();
    if (dialog.name) first?.select?.();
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
    if (kind!=="move" && !name.trim()) {
      setErr("名称不能为空");
      holder.current?.querySelector("input")?.focus();
      return;
    }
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
      className="modal study-dialog" data-kind={kind}
      ref={holder}
      onCancel={(e) => {
        e.preventDefault();
        if(!busy) close();
      }}
      aria-label={title}
    >
      <button aria-label="关闭窗口" className="modalx icon" disabled={busy} onClick={close}>
        <X size={17} />
      </button>
      <h2>{kind === "auth" && <img className="auth-mark" src="/huiyu.svg" alt="" width="28" height="28" />}{title}</h2>
      {kind === "runtime" ? (
        <div className="runtime-summary">
          <dl>
            <div><dt>运行方式</dt><dd>{state.provider==="agentarts-sdk" ? "AgentArts SDK" :
              state.hostedInference ? "工作台编排 · AgentArts 托管推理" : state.provider==="maas"?"工作台直连 MaaS":state.runtime==="AgentArts"?"AgentArts 工作流":"离线工作台"}</dd></div>
            {state.model && <div><dt>模型服务</dt><dd>华为云 MaaS</dd></div>}
            {state.model && <div><dt>模型标识</dt><dd>{state.model}</dd></div>}
            {state.tools.some(t => t.hosted && t.installed) && (
              <div><dt>学科工具</dt><dd>AgentArts 托管 MCP</dd></div>
            )}
            <div><dt>已添加工具</dt><dd>{state.tools.filter(t=>t.installed).length} 个</dd></div>
          </dl>
          <p>{state.model||state.runtime==="AgentArts"
            ?"每轮只选用与问题相关的服务。展开回答末尾的「本次生成」，可以查看实际调用和耗时。"
            :"可以整理课题、保存对话和管理记忆。服务端配置模型后即可提问。"}</p>
        </div>
      ) : (
        <form onSubmit={submit} onChange={()=>{if(err)setErr("");}}>
          {kind === "move" ? (
            <label>
              保存到
              <select
                aria-label="保存到"
                value={target}
                onChange={(e) => setTarget(e.target.value)}
              >
                <option value="">移出课题，保留在对话中</option>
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
                placeholder={kind === "auth" ? "输入用户名" : kind==="chatname"?"输入对话名称":"例如，运动与力"}
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </label>
          )}
          {kind === "auth" && (
            <div className="dialog-secret">
              <label htmlFor="study-account-password">密码</label>
              <div>
                <input
                  id="study-account-password"
                  required
                  minLength={8}
                  maxLength={128}
                  type={revealed?"text":"password"}
                  autoComplete={register ? "new-password" : "current-password"}
                  placeholder={register?"至少 8 个字符":"输入密码"}
                  value={secret}
                  onChange={e=>setSecret(e.target.value)}
                />
                <button type="button" aria-label={revealed?"隐藏密码":"显示密码"} onClick={()=>setRevealed(value=>!value)}>
                  {revealed?<EyeOff size={16}/>:<Eye size={16}/>}
                </button>
              </div>
            </div>
          )}
          {err && <p role="alert">{err}</p>}
          <div className="dialog-footer">
            {kind!=="auth" && <button type="button" disabled={busy} onClick={close}>取消</button>}
            <button className="primary" disabled={busy}>
              {busy && <LoaderCircle size={14} className="study-spin"/>}
              {kind==="auth" ? register?"创建账号":"登录" : kind==="create"?"创建课题":"保存"}
            </button>
          </div>
        </form>
      )}
      {kind === "auth" && (
        <button
          className="textbtn" disabled={busy}
          onClick={() => {
            setRegister(!register);
            setRevealed(false);
            setSecret("");
            holder.current?.querySelector("input")?.focus();
            setErr("");
          }}
        >
          {register ? "已有账号，去登录" : "新用户？创建账号"}
        </button>
      )}
    </dialog>
  );
}
