import React, { useState } from "react";
import { CalendarDays, ChartNoAxesCombined, ChevronDown } from "lucide-react";
import "./study-outlook.css";

export const week = [1, 2, 3, 4, 5, 6, 0];
const names = "日一二三四五六";

export function Weekdays({ selected, change }) {
  return (
    <div role="group" className="path-focus path-days" aria-label="安排学习的星期">
      <span>每周学习日</span>
      {week.map((n) => (
        <button
          key={n}
          type="button"
          aria-pressed={selected.includes(n)}
          disabled={selected.length === 1 && selected.includes(n)}
          onClick={() => change(week.filter((d) => selected.includes(d) !== (n === d)))}
        >
          周{names[n]}
        </button>
      ))}
    </div>
  );
}

function Day({ slot, today, budget }) {
  const date = new Date(slot.at);
  const label = today ? "今天" : date.getMonth() + 1 + "/" + date.getDate();
  const text = slot.tasks.length ? slot.minutes + " 分" : slot.rest ? "休息" : "空闲";
  const style = { "--load": (slot.minutes / budget) * 100 + "%" };
  return (
    <div title={slot.tasks.join("、")} className="path-day" data-today={today}>
      <small>{label}</small>
      <i style={style} />
      <span>{text}</span>
    </div>
  );
}

export function Outlook({ plan, adjust }) {
  const [offset, setOffset] = useState(0);
  const { schedule, minutes, unscheduled } = plan;
  if (!schedule) return null;
  const days = schedule.slice(offset, offset + 7);
  return (
    <details className="path-fold">
      <summary>
        <CalendarDays size={16} />
        两周安排
        <ChevronDown size={15} />
      </summary>
      <div className="path-meta">
        <div className="path-range">
          {[0, 7].map((start) => (
            <button key={start} aria-pressed={offset === start} onClick={() => setOffset(start)}>
              {start ? "接下来 7 天" : "从今天起 7 天"}
            </button>
          ))}
        </div>
        <button onClick={adjust}>调整学习日</button>
      </div>
      <div className="path-calendar">
        {days.map((slot, i) => (
          <Day key={slot.at} slot={slot} today={i + offset === 0} budget={minutes} />
        ))}
      </div>
      {days
        .filter((slot) => slot.tasks.length)
        .map((slot) => (
          <div key={slot.at} className="path-entry">
            <small>
              {new Date(slot.at).toLocaleDateString("zh-CN", {
                month: "numeric",
                day: "numeric",
                weekday: "short",
              })}
            </small>
            <span>{slot.tasks.join("、")}</span>
          </div>
        ))}
      {!days.some((d) => d.tasks.length) && <p>这七天暂无需要安排的任务。</p>}
      {Number.isInteger(plan.daysLeft) && plan.daysLeft >= 0 && plan.daysLeft < schedule.length && (
        <p>
          截至 {plan.targetDate}，预计安排{" "}
          {schedule.slice(0, plan.daysLeft + 1).reduce((sum, d) => sum + d.tasks.length, 0)} 项，含当天。
        </p>
      )}
      {unscheduled > 0 && (
        <p>另有 {unscheduled} 项在两周后到期，或当前时间不足。可增加学习日或每天的时间。</p>
      )}
      <p>按备选任务和复习到期时间预排，每项只列一次。新的作答或实验记录会更新后续安排。</p>
    </details>
  );
}

function ActivityTrace({ days }) {
  const [selected, select] = useState(null);
  const max = Math.max(1, ...days.map((d) => d.checked));
  const active = days.find((d) => d.at === selected) ?? days.findLast((d) => d.checked || d.pending);
  if (!active) return null;
  const label = (d) =>
    new Date(d.at).toLocaleDateString("zh-CN", { month: "short", day: "numeric" }) +
    " · 核对 " +
    d.checked +
    " 次 · 独立答对 " +
    d.independent +
    " 次" +
    (d.pending ? " · 待确认 " + d.pending + " 次" : "");
  return (
    <div className="growth-trace">
      <div className="growth-legend">
        <strong>近 14 天</strong>
        <span>已核对</span>
        <span>其中独立答对</span>
      </div>
      <div role="group" aria-label="最近十四天作答情况">
        {days.map((d) => (
          <button
            key={d.at}
            aria-label={label(d)}
            title={label(d)}
            onClick={() => select(d.at)}
            aria-pressed={active.at === d.at}
          >
            <i style={{ height: d.checked ? (d.checked / max) * 100 + "%" : "2px" }}>
              <b style={{ height: (d.independent / (d.checked || 1)) * 100 + "%" }} />
            </i>
            <small>{new Date(d.at).getDate()}</small>
          </button>
        ))}
      </div>
      <p role="status">{label(active)}</p>
    </div>
  );
}

export function Growth({ report }) {
  if (!report) return null;
  const { today, current, previous } = report;
  if (!current.checked && !previous.checked && !current.pending && !previous.pending) return null;
  return (
    <section className="path-progress" aria-label="近七天作答数据">
      <h3>近 7 天</h3>
      <dl>
        {[
          ["已核对", current.checked],
          ["独立答对", current.independent],
          ["独立订正", current.corrected ?? 0],
        ].map(([name, n]) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd>{n}</dd>
          </div>
        ))}
      </dl>
      {report.daily && <ActivityTrace days={report.daily} />}
      <details className="path-fold">
        <summary>
          <ChartNoAxesCombined size={16} />
          成长报告 · 今日核对 {today.checked} 次<ChevronDown size={15} />
        </summary>
        <table className="path-growth">
          <thead>
            <tr>
              <th>练习与实验</th>
              <th>近 7 天</th>
              <th>此前 7 天</th>
            </tr>
          </thead>
          <tbody>
            {[
              ["days", "有核对记录的天数"],
              ["checked", "已核对"],
              ["correct", "答对"],
              ["independent", "独立答对"],
              ["assisted", "提示或订正后答对"],
              ["selfChecked", "本人核对"],
              ["corrected", "独立订正的题目或实验"],
              ["verified", "延迟迁移通过"],
            ].map(([key, label]) => (
              <tr key={key}>
                <th scope="row">{label}</th>
                <td>{current[key] ?? 0}</td>
                <td>{previous[key] ?? 0}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p>
          不含手动收录和原题重做。未用提示、未返工且由系统核对正确，才计入独立答对。独立订正按同一原题或同一实验去重。
          {current.pending ? "近 7 天另有 " + current.pending + " 次待确认。" : ""}
          {current.assisted > 0 ? "下次可尝试不看提示，独立完成一道变式。" : ""}
        </p>
      </details>
    </section>
  );
}
