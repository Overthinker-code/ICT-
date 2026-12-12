import React from "react";
import { compareReadings } from "../shared/lab-comparison.mjs";

const decimal = new Intl.NumberFormat("zh-CN", { useGrouping: false, maximumFractionDigits: 4 });
const scientific = new Intl.NumberFormat("zh-CN", { notation: "scientific", maximumSignificantDigits: 4 });
function displayReading(value) {
  if (!Number.isFinite(value)) return value;
  const magnitude = Math.abs(value);
  const formatter = magnitude > 0 && (magnitude < 0.0001 || magnitude >= 1e8) ? scientific : decimal;
  return formatter.format(value === 0 ? 0 : value);
}

export function readingText(reading, fields = {}) {
  return Object.entries({ ...reading.values, ...reading.measurements })
    .filter(([key]) => key !== "seed" && key !== "sampleSeed")
    .map(([key, value]) => {
      if(fields.duality){
        if(key==="panel")return ["双缝干涉","单光子累积","光电效应"][value];
        if(key==="collected")return value?"可到达收集极":"收集极无电流";
        if(key==="marked")return value?"路径有标记":"路径无标记";
      }
      const field = fields[key];
      return (
        (field?.label || key) +
        " " +
        (key==="head" && Number.isInteger(value)?value+1:displayReading(value)) +
        (field?.unit ? " " + field.unit : "")
      );
    })
    .join(" · ");
}
export function ReadingComparison({ readings, quantities }) {
  if (readings.length !== 2) return null;
  const rows = compareReadings(...readings, quantities);
  if (!rows.length) return <p className="reading-comparison">所选记录没有可比较的数值。</p>;
  const primary = new Set(["heightGap", "rampFriction", "firstHeight", "secondHeight"]);
  if (!rows.some(row=>primary.has(row.key)))
    for(const row of rows) if (row.delta !== null && row.delta!==0) primary.add(row.key);
  const featured = rows.filter(row => primary.has(row.key));
  const detail = featured.length ? rows.filter(row => !primary.has(row.key)) : rows;
  const cell = value => Number.isFinite(value) ? displayReading(value) : "—";
  const table = (entries, label) => <table aria-label={label}>
    <thead><tr><th scope="col">读数</th><th scope="col">A</th><th scope="col">B</th><th scope="col">B − A</th></tr></thead>
    <tbody>{entries.map(row => <tr key={row.key} data-measure={row.key}>
      <th scope="row">{row.label}{row.unit && <small>{row.unit}</small>}</th>
      <td>{cell(row.key==="head"?row.before+1:row.before)}</td><td>{cell(row.key==="head"?row.after+1:row.after)}</td>
      <td className="reading-delta">{row.delta > 0 ? "+" : ""}{cell(row.delta)}</td>
    </tr>)}</tbody>
  </table>;
  return <section className="reading-comparison" aria-label="两组测量对比">
    {featured.length > 0 && table(featured, "关键读数差值")}
    {detail.length > 0 && <details open={!featured.length || undefined}>
      <summary>{featured.length ? "展开其余读数" : "读数差值"} · {detail.length} 项</summary>
      {table(detail, "其余读数差值")}
    </details>}
  </section>;
}

export function Observation({ experiment, open }) {
  if (!experiment?.readings?.length) return null;
  return (
    <details className="reading-summary">
      <summary>
        {experiment.title} · {experiment.readings.length} 次测量
      </summary>
      {experiment.readings.map((r, i) => (
        <p key={r.id}>
          <b>{i === 0 ? "A" : "B"}</b>
          {readingText(r, experiment.quantities)}
        </p>
      ))}
      {open && (
        <button
          type="button"
          className="chip"
          onClick={() => open(experiment.id)}
        >
          打开实验
        </button>
      )}
    </details>
  );
}
