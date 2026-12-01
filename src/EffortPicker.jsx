// Adapted from zai-org/ZCode, ComposerModelMenu and composer-thought-slider (Apache-2.0).
// Use the native effort values passed through the AgentArts runtime.
import React, { useState } from "react";
import "./effort-slider.css";
import { Check } from "lucide-react";
export const effortLevels = [
  { id: "none", title: "关闭", detail: "直接作答，适合查概念和简短追问。" },
  {
    id: "low",
    title: "低",
    detail: "增加推导步骤，适合常规计算和题目讲解。",
  },
  { id: "high", title: "高", detail: "留出更多推理空间，适合多条件综合题。" },
  { id: "max", title: "最高", detail: "给复杂问题更多推理时间。" },
];
const EFFORT_BUBBLES = [
  { top: 4, size: 2, duration: 2.6, delay: -0.4 },
  { top: 14, size: 3, duration: 3.2, delay: -2.1 },
  { top: 8, size: 4, duration: 2.8, delay: -1.1 },
  { top: 18, size: 2, duration: 3.6, delay: -0.8 },
  { top: 3, size: 3, duration: 3, delay: -2.5 },
  { top: 12, size: 2, duration: 3.4, delay: -1.7 },
  { top: 6, size: 3, duration: 3.1, delay: -0.9 },
  { top: 17, size: 4, duration: 2.9, delay: -2.3 },
  { top: 10, size: 2, duration: 3.5, delay: -0.2 },
  { top: 2, size: 2, duration: 2.7, delay: -1.8 },
  { top: 15, size: 3, duration: 3.3, delay: -1.2 },
  { top: 7, size: 4, duration: 3.6, delay: -3.1 },
];
export function EffortPicker({ value, onChange, model, runtime }) {
  const index = effortLevels.findIndex((level) => level.id === value),
    current = effortLevels[index];
  const [hover, setHover] = useState(null);
  const fraction = index / (effortLevels.length - 1);
  return (
    <section className="model-picker" aria-label="模型与推理强度">
      <div className="picker-provider">
        <span>华为云 MaaS</span>
        <small>{runtime}</small>
      </div>
      <div className="picker-model">
        <strong>{model}</strong>
        <Check size={15} />
      </div>
      <div className="picker-heading">
        <span>推理强度</span>
        <strong>{current.title}</strong>
      </div>
      <div className="composer-thought-slider">
        <div aria-hidden="true" className="thought-visual">
          <div className="thought-track">
            <div
              className="composer-thought-slider-fill"
              data-max={index === effortLevels.length - 1}
              style={{
                width:
                  index > 0 ? `calc(14px + (100% - 28px) * ${fraction})` : "0",
              }}
            >
              {index === effortLevels.length - 1 && (
                <span className="composer-thought-bubbles">
                  {EFFORT_BUBBLES.map((b, i) => (
                    <span
                      key={i}
                      className="composer-thought-bubble"
                      style={{
                        top: b.top,
                        animationDuration: b.duration + "s",
                        animationDelay: b.delay + "s",
                      }}
                    >
                      <i style={{ width: b.size, height: b.size }} />
                    </span>
                  ))}
                </span>
              )}
            </div>
          </div>
          <div className="thought-stops">
            {effortLevels.map((l, i) => (
              <i
                key={l.id}
                className="composer-thought-slider-stop"
                data-filled={index > 0 && i <= index}
                data-hovered={hover === i}
              />
            ))}
          </div>
          <span
            className="composer-thought-slider-thumb"
            style={{ left: `calc((100% - 28px) * ${fraction})` }}
          />
        </div>
        <input
          className="composer-thought-range"
          aria-label="调整推理强度"
          aria-valuetext={current.title}
          type="range"
          min="0"
          max={effortLevels.length - 1}
          step="1"
          value={index}
          onPointerLeave={() => setHover(null)}
          onPointerMove={(e) => {
            const rect = e.currentTarget.getBoundingClientRect(),
              step = (rect.width - 28) / (effortLevels.length - 1),
              x = e.clientX - rect.left - 14,
              i = Math.round(x / step);
            setHover(
              e.pointerType !== "touch" && Math.abs(x - step * i) <= 10
                ? i
                : null,
            );
          }}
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
