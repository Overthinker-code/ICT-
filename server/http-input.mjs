import { row } from "./store.mjs";

export const bad = (status, msg) => Object.assign(new Error(msg), { status });
export function str(v, max) {
  if (typeof v !== "string" || !v.trim() || v.length > max)
    throw bad(400, "请检查输入内容");
  return v.trim();
}

export function ownedProject(uid, id) {
  if (id == null) return null;
  const result = row(
    "SELECT id,name FROM projects WHERE user=? AND id=? AND deleted=0",
    uid,
    id,
  );
  if (!result) throw bad(404, "课题不存在");
  return result;
}
export function ownedChat(uid, id) {
  const c = row(
    "SELECT * FROM chats WHERE user=? AND id=? AND deleted=0 AND NOT EXISTS(SELECT 1 FROM projects WHERE projects.id=chats.project AND projects.deleted>0)",
    uid,
    id,
  );
  if (!c) throw bad(404, "对话不存在");
  return c;
}

export function requireIdle(chat) {
  if (row("SELECT 1 FROM chat_runs WHERE chat=? AND status='running'", chat))
    throw bad(409, "这段对话还有一个问题正在处理");
}
