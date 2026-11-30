// Adapted from zai-org/ZCode, ComposerModelMenu and composer-thought-slider (Apache-2.0).
// The model is fixed for this workspace. Only the three supported study modes are exposed.
import React from "react";
import { Check } from "lucide-react";
export const effortLevels = [
  { id: "none", title: "快速", detail: "直接作答，适合查概念和简短追问。" },
  {
    id: "low",
    title: "增强",
    detail: "增加推导步骤，适合常规计算和题目讲解。",
  },
  { id: "high", title: "深入", detail: "留出更多推理空间，适合多条件综合题。" },
];
export function EffortPicker({ value, onChange, model, runtime }) {
  const index = effortLevels.findIndex((level) => level.id === value),
    current = effortLevels[index];
  return (
    <section className="model-picker" aria-label="模型与推理强度">
      <div className="picker-model">
        <div>
          <strong>{model}</strong>
          <small>{runtime} · 华为云 MaaS</small>
        </div>
        <Check size={15} />
      </div>
      <div className="picker-heading">
        <span>推理强度</span>
        <strong>{current.title}</strong>
      </div>
      <div
        className="effort-range"
        style={{
          "--progress": (index / (effortLevels.length - 1)) * 100 + "%",
        }}
      >
        <div className="range-rail">
          <div className="range-fill" />
          {effortLevels.map((l, i) => (
            <i key={l.id} style={{ left: i * 50 + "%" }} />
          ))}
          <b className="range-thumb" />
        </div>
        <input
          aria-label="调整推理强度"
          aria-valuetext={current.title}
          type="range"
          min="0"
          max={effortLevels.length - 1}
          step="1"
          value={index}
          onChange={(e) => onChange(effortLevels[Number(e.target.value)].id)}
        />
      </div>
      <div className="range-labels">
        {effortLevels.map((l) => (
          <button
            type="button"
            aria-pressed={l.id === value}
            onClick={() => onChange(l.id)}
            key={l.id}
          >
            {l.title}
          </button>
        ))}
      </div>
      <p>{current.detail}</p>
    </section>
  );
}
