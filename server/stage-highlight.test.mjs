import { test } from "node:test";
import assert from "node:assert/strict";
import { paintStage } from "../labs/stage-painter.mjs";
import { camera } from "../labs/stage-layout.mjs";
import { stageCompiler } from "../labs/stage-model.mjs";
import { stageLab } from "./stage-tool.mjs";

test("方向边与多个条件强调线共用端点，保留激活色、并列色和箭头方向", () => {
  const { input } = stageLab({
    title: "条件路径",
    driver: "d",
    controls: [{ key: "d", label: "负荷", min: 0, max: 4, value: 0, step: 1 }],
    points: [{ id: "V", x: 0, y: 0 }, { id: "W", x: 3, y: 2 }],
    objects: [
      { type: "arrow", from: "V", to: "W", tone: "ink" },
      { type: "line", from: "V", to: "W", tone: "jade", show: "d" },
      { type: "line", from: "V", to: "W", tone: "blue", show: "max(0,d-1)" },
      { type: "line", from: "W", to: "V", tone: "amber", show: "d" },
      { type: "line", from: "V", to: "W", tone: "rose", show: "d", label: "另有物理含义" },
    ],
    readings: [{key:"load", label:"即时负荷", expr:"d"}],
  });
  const model = stageCompiler(input);
  const view = camera(input.bounds, 700, 320);
  for (const look of ["classic", "mist"]) {
    for (const d of [0,1,2,1,0]) {
      const strokes = [];
      const ctx = new Proxy({
        canvas: { ownerDocument: { documentElement: { dataset: { look } } } },
        createLinearGradient: () => ({ addColorStop() {} }),
        measureText: s => ({ width: s.length * 10 }),
        stroke() { if (this.lineWidth === 4.5) strokes.push(this.strokeStyle); },
      }, { get: (o,k) => o[k] ?? (()=>{}) });
      paintStage(ctx, view, model.frame({d}), {input, measure:[], cache:new Map()});
      assert.equal(strokes.length,d);
      assert.equal(new Set(strokes).size,d);
    }
  }
});
