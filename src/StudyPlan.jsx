import React from "react";
import {
  ArrowUpRight,
  Clock3,
  BookOpen,
  Check,
  ChevronRight,
  ChevronDown,
  ChevronUp,
} from "lucide-react";
import Answer from "./AnswerView.jsx";

export function StudyPlan({
  items = [],
  begin,
  later,
  source,
  notify,
  compact = false,
}) {
  const [expanded, setExpanded] = React.useState(false);
  const [pending,setPending]=React.useState(null);
  async function postpone(item) {
    if(pending)return;
    setPending(item.id);
    try{
      if(await later(item))notify?.("「"+item.topic+"」已移到明天提醒");
    }finally{setPending(null);}
  }
  if (!items.length) return null;
  return (
    <section
      className={"study-plan" + (compact ? " compact-plan" : "")}
      aria-label="今日学习建议"
    >
      <header>
        <BookOpen size={16} />
        今日学习建议
        {!compact && items.length > 1 && <button className="plan-expand" aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}>
          {expanded ? "收起" : "查看全部 " + items.length + " 项"}
          {expanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
        </button>}
      </header>
      {items.slice(0, !compact && expanded ? items.length : 1).map((item) => (
        <article key={item.id}>
          <div>
            {compact ? <><small>{item.topic}</small><h3>{item.title}</h3></> :
              <div className="plan-item-title"><h3>{item.topic}</h3><small>{item.title}</small></div>}
            <p>{item.reason}</p>
            <details>
              <summary>为什么推荐</summary>
              <Answer text={item.evidence} />
              {item.suggestion && <p>{item.suggestion}</p>}
              {item.note && <p>你的错因笔记 · {item.note}</p>}
              <button onClick={() => source(item)}>
                回到原题 <ChevronRight size={13} />
              </button>
            </details>
          </div>
          <div className="study-actions">
            <small>
              <Clock3 size={12} />约 {item.minutes} 分钟
            </small>
            <button className="primary" disabled={pending===item.id} onClick={() => begin(item)}>
              {item.unfinished ? "继续作答" : compact ? "开始" : item.action==="transfer" ? "换个情境验证" : "练一道变式"} <ArrowUpRight size={13} />
            </button>
            <button disabled={!!pending} onClick={() => postpone(item)}>{pending===item.id?"正在调整…":"明天再提醒"}</button>
          </div>
        </article>
      ))}
    </section>
  );
}

export function EvidenceList({ items = [] }) {
  if (!items.length) return null;
  return (
    <details className="study-evidence">
      <summary>
        <Check size={15} /> 最近练过的知识点
      </summary>
      {items.map((item) => (
        <div key={item.topic}>
          <strong>{item.topic}</strong>
          <small>{item.tried} 次作答 · 答对 {item.passed} 次 · 独立答对 {item.independent} 次</small>
        </div>
      ))}
    </details>
  );
}
