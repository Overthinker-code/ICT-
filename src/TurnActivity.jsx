import React from "react";
import {
  Check,
  CircleAlert,
  FileSearch,
  Layers3,
  Minus,
  Search,
  Wrench,
} from "lucide-react";

const toolStatus = {
  running: "进行中",
  done: "完成",
  cached: "复用结果",
  failed: "未完成",
  skipped: "已收束",
};

export function applyTurnEvent(current, event) {
  if (!current) return current;
  const { type } = event;
  if (type === "retry-synthesis")
    return {
      ...current,
      recover: true,
      label: "最高强度等待超时，正在用高强度整理已有资料",
    };
  if (type === "coverage") return { ...current, coverage: event };
  if (type === "model-step")
    return {
      ...current,
      final: event.final,
      label: event.final ? "根据已有资料整理回答" : "正在准备回答",
      notes: current.text
        ? [...(current.notes || []), current.text]
        : current.notes,
      text: "",
    };
  if (type === "text")
    return { ...current, label: "正在回答", text: current.text + event.text };
  if (type === "reasoning")
    return current.recover || current.final
      ? current
      : {
          ...current,
          label: current.tools.length ? "正在分析已读资料" : "正在分析",
        };
  if (type === "tool-start" || type === "tool-end") {
    const status = event.status || "running";
    const row = { ...event, status };
    const tools = current.tools.some((t) => t.id === row.id)
      ? current.tools.map((t) => (t.id === row.id ? row : t))
      : [...current.tools, row];
    return {
      ...current,
      tools,
      label: status === "running" ? event.label : "已取得工具结果",
    };
  }
  return current;
}

function ToolRow({ item }) {
  const status = item.status || "done";
  const Icon =
    status === "failed"
      ? CircleAlert
      : status === "skipped"
        ? Minus
        : item.server === "whatif.literature"
          ? Search
          : item.server === "whatif.library"
            ? FileSearch
            : Wrench;
  return (
    <li className="activity-row" data-status={status}>
      <Icon size={14} aria-hidden="true" />
      <span>{item.label || item.name}</span>
      <small>
        {status === "running" && <i aria-hidden="true" />}
        {toolStatus[status]}
      </small>
    </li>
  );
}

export default function TurnActivity({ activity, live = false }) {
  const tools = activity?.tools || [];
  const completed = tools.filter((t) =>
    ["done", "cached"].includes(t.status || "done"),
  ).length;
  if (!live && !tools.length) return null;
  return (
    <div className="turn-activity">
      {live && (
        <div className="turn-progress" role="status">
          <i />
          {activity?.label || "正在读取"}
        </div>
      )}
      {activity?.coverage && (
        <p className="coverage-line">
          <Layers3 size={14} />
          预读摘录覆盖 {activity.coverage.covered} / {activity.coverage.total}{" "}
          页
        </p>
      )}
      {tools.length > 0 && (
        <details className="activity-details" open={live || undefined}>
          <summary>
            <Check size={14} />
            {live ? "工具进度" : "工具记录"} · {completed} 项完成
          </summary>
          <ul>
            {tools.map((t, i) => (
              <ToolRow key={t.id || i} item={t} />
            ))}
          </ul>
        </details>
      )}
      {activity?.notes?.length > 0 && (
        <details className="activity-details">
          <summary>展开过程消息</summary>
          {activity.notes.map((note, i) => (
            <p className="activity-note" key={i}>
              {note}
            </p>
          ))}
        </details>
      )}
    </div>
  );
}
