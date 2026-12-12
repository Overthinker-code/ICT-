import React from "react";
import { ArrowLeftRight, ChevronDown, List, RotateCcw, X } from "lucide-react";
import { comparisonRows, displayReading, readingCell, readingText } from "./reading-view.js";
import { canRestoreReading } from "./lab-session.js";
import "./canvas-readings.css";

export { readingText };

function delta(row) {
  if (row.before == null || row.after == null) return "—";
  if (row.states) return row.before === row.after ? "不变" : "已变更";
  return (row.delta > 0 ? "+" : "") + displayReading(row.delta);
}

export function ReadingComparison({ readings, quantities, restore, numbers }) {
  if (readings.length !== 2) return null;
  const { main, other } = comparisonRows(readings, quantities);
  if (!main.length && !other.length) return <p className="reading-comparison">所选记录没有可比较的数值。</p>;
  const table = (entries, label, first = true) => (
    <table aria-label={label}>
      <thead>
        <tr>
          <th scope="col">读数</th>
          {readings.map((reading, i) => {
            const group = i ? "B" : "A";
            const name = numbers ? group + " · " + numbers[i] : group;
            return (
              <th key={group} scope="col">
                {first && restore ? (
                  <button
                    type="button"
                    onClick={() => restore(reading)}
                    title={"恢复 " + group + " 的实验状态"}
                    aria-label={"恢复第 " + numbers[i] + " 次测量的参数"}
                  >
                    {name}
                    <RotateCcw size={12} />
                  </button>
                ) : (
                  name
                )}
              </th>
            );
          })}
          <th scope="col">B − A</th>
        </tr>
      </thead>
      <tbody>
        {entries.map((row) => (
          <tr key={row.key} data-measure={row.key}>
            <th scope="row">
              {row.label || row.key}
              {row.unit && <small>{row.unit}</small>}
            </th>
            <td>{readingCell(row, row.before, row.precise)}</td>
            <td>{readingCell(row, row.after, row.precise)}</td>
            <td className="reading-delta">{delta(row)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
  return (
    <section className="reading-comparison" aria-label="两组测量对比" tabIndex={0}>
      {main.length ? table(main, "关键读数差值") : table(other, "读数差值")}
      {!!main.length && !!other.length && (
        <details>
          <summary>展开其余读数 · {other.length} 项</summary>
          {table(other, "其余读数差值", false)}
        </details>
      )}
    </section>
  );
}

export function Measurements({ data, saved, readings, changeSelection, panel, changePanel, restore }) {
  if (!saved.length) return null;
  const ids = readings.map((r) => r.id),
    numbers = readings.map((r) => saved.indexOf(r) + 1);
  const pair = ids.length === 2;
  const comparing = pair && panel === "compare";
  const listing = panel === "list" || (panel === "compare" && !pair);
  function choose(id) {
    const next = ids.includes(id) ? ids.filter((key) => key !== id) : [...ids, id];
    if (next.length > 2) return;
    changeSelection(next);
    if (next.length === 2) changePanel("compare");
  }
  return (
    <div className="study-measurements">
      <div className="reading-nav">
        <button
          type="button"
          aria-expanded={listing}
          aria-label={"测量记录 · " + saved.length}
          title="查看测量记录"
          onClick={() => changePanel(listing ? "closed" : "list")}
        >
          <List size={14} className="compact-reading"/>
          <span className="full-reading">测量记录 ·</span> {saved.length}
          <ChevronDown size={13} />
        </button>
        {pair && (
          <button
            type="button"
            aria-expanded={comparing}
            aria-label="对比 A、B"
            title="对比 A、B"
            onClick={() => changePanel(comparing ? "closed" : "compare")}
          >
            <span className="full-reading">对比 A、B</span><span className="compact-reading">A/B</span> <ChevronDown size={13} />
          </button>
        )}
        {pair && (
          <button
            type="button"
            className="reading-swap"
            aria-label="交换 A 和 B"
            title="交换 A 和 B"
            onClick={() => changeSelection([ids[1], ids[0]])}
          >
            <ArrowLeftRight size={14} />
          </button>
        )}
        {!!ids.length && (
          <button
            type="button"
            className="reading-clear"
            title="取消选择"
            aria-label="取消选择"
            onClick={() => {
              changeSelection([]);
              changePanel("list");
            }}
          >
            <span className="full-reading">取消选择</span><X size={15} className="compact-reading"/>
          </button>
        )}
      </div>
      {listing && (
        <div className="reading-list" aria-label="选择一到两次测量">
          {saved
            .slice()
            .reverse()
            .map((reading, j) => {
              const info = readingText(reading, data.quantities);
              const index = ids.indexOf(reading.id),
                number = saved.length - j;
              return (
                <div className="reading-row" key={reading.id}>
                  <label>
                    <input
                      type="checkbox"
                      checked={index !== -1}
                      disabled={index === -1 && pair}
                      onChange={() => choose(reading.id)}
                      aria-label={"选择第 " + number + " 次测量"}
                    />
                    <b>{index < 0 ? "#" + number : (index ? "B" : "A") + " · " + number}</b>
                  </label>
                  <details>
                    <summary title={info}>{info || "查看记录"}</summary>
                    <span>{info}</span>
                  </details>
                  {pair && index === -1 && (
                    <button
                      type="button"
                      className="replace-reading"
                      title="保留 A，把本条作为 B"
                      onClick={() => {
                        changeSelection([ids[0], reading.id]);
                        changePanel("compare");
                      }}
                    >
                      替换 B
                    </button>
                  )}
                  {restore && canRestoreReading(data, reading) && (
                    <button
                      type="button"
                      className="restore-reading"
                      aria-label={"恢复第 " + number + " 次测量的参数"}
                      onClick={() => restore(reading)}
                    >
                      恢复
                    </button>
                  )}
                </div>
              );
            })}
        </div>
      )}
      {comparing && (
        <ReadingComparison
          key={ids.join("/")}
          readings={readings}
          quantities={data.quantities}
          numbers={numbers}
          restore={restore && readings.every((r) => canRestoreReading(data, r)) ? restore : null}
        />
      )}
    </div>
  );
}

export function Observation({ experiment, open, restore }) {
  if (!experiment?.readings?.length) return null;
  const pair = experiment.readings.length === 2;
  return (
    <details className="reading-summary sent-readings">
      <summary>
        {experiment.title} · {experiment.readings.length} 次测量
      </summary>
      {pair ? (
        <ReadingComparison readings={experiment.readings} quantities={experiment.quantities} />
      ) : (
        <p>{readingText(experiment.readings[0], experiment.quantities)}</p>
      )}
      <footer>
        {open && (
          <button type="button" className="chip" onClick={() => open(experiment.id)}>
            打开实验
          </button>
        )}
        {restore &&
          experiment.readings.map((r, i) => (
            <button type="button" className="chip" key={r.id} onClick={() => restore(r)}>
              <RotateCcw size={13} />
              {pair ? (i ? "恢复 B" : "恢复 A") : "恢复这次测量"}
            </button>
          ))}
      </footer>
    </details>
  );
}
