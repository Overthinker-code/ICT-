import React from "react";
import {
  ArrowUpRight,
  Clock3,
  BookOpen,
  Check,
  ChevronRight,
} from "lucide-react";
import Answer from "./Answer.jsx";

export function StudyPlan({
  items = [],
  begin,
  later,
  source,
  compact = false,
}) {
  if (!items.length) return null;
  return (
    <section
      className={"study-plan" + (compact ? " compact-plan" : "")}
      aria-label="今日学习建议"
    >
      <header>
        <BookOpen size={16} />
        今日学习建议
      </header>
      {items.slice(0, compact ? 1 : 3).map((item) => (
        <article key={item.id}>
          <div>
            <small>{item.topic}</small>
            <h3>{item.title}</h3>
            <p>{item.reason}</p>
            <details>
              <summary>为什么推荐</summary>
              <Answer text={item.evidence} />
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
            <button className="primary" onClick={() => begin(item)}>
              开始 <ArrowUpRight size={13} />
            </button>
            <button onClick={() => later(item)}>明天再提醒</button>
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
          <small>
            {item.tried} 次作答 · {item.passed} 次答对 · {item.independent}{" "}
            次独立通过系统判题
          </small>
        </div>
      ))}
    </details>
  );
}
