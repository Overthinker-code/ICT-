import { test } from "node:test";
import assert from "node:assert/strict";
import {
  labKey,
  readLabProgress,
  saveLabProgress,
  selectedReadings,
  usesTimeline,
  workshopCaption,
  canRestoreReading,
} from "./lab-session.js";
import { comparisonRows, displayReading, readingCell, readingText, snapshotReading } from "./reading-view.js";

function storage() {
  const values = new Map();
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: (key) => values.delete(key),
  };
}

test("experiment progress never crosses an account, chat or artifact version", () => {
  const before = ["localStorage", "sessionStorage"].map((k) =>
    Object.getOwnPropertyDescriptor(globalThis, k),
  );
  const stores = [storage(), storage()];
  const keys = ["localStorage", "sessionStorage"];
  try {
    keys.forEach((key, i) =>
      Object.defineProperty(globalThis, key, { configurable: true, value: stores[i] }),
    );
    const scene = labKey("guest", "qa", "plot");
    saveLabProgress(scene, "v1", { step: 2, values: { n: 12 } });
    assert.equal(readLabProgress(scene, "v1").step, 2);
    assert.equal(readLabProgress(scene, "v2"), null);
    assert.equal(readLabProgress(labKey("another", "qa", "plot")), null);
    assert.equal(readLabProgress(labKey("guest", "qb", "plot")), null);
    assert.notEqual(labKey("a:b", "c", "d"), labKey("a", "b:c", "d"));
    stores[0].setItem(scene, JSON.stringify({ step: 9, version: "v2" }));
    assert.equal(readLabProgress(scene, "v1").step, 2);
    assert.equal(readLabProgress(scene, "v2").step, 9);
    stores[0].setItem(scene, "broken");
    assert.equal(readLabProgress(scene, "v1").step, 2);
    stores[0].setItem = () => {
      throw Error("quota");
    };
    saveLabProgress(scene, "v1", { step: -1, values: { n: 15 } });
    assert.equal(readLabProgress(scene, "v1").step, -1);
  } finally {
    keys.forEach((key, i) => {
      if (before[i]) Object.defineProperty(globalThis, key, before[i]);
      else delete globalThis[key];
    });
  }
});

test("only current reading IDs can occupy A and B and their order changes the delta sign", () => {
  const a = { id: "one", values: { distance: 3, rays: 0 }, measurements: { object: 3, image: 3, gap: 6 } };
  const b = { id: "two", values: { distance: 2, rays: 1 }, measurements: { object: 2, image: 2, gap: 4 } };
  const fields = {
    distance: { label: "物距", unit: "m" },
    object: { label: "物距", unit: "m" },
    image: { label: "像距", unit: "m" },
    gap: { label: "间距", unit: "m" },
    rays: { label: "光路" },
  };
  assert.deepEqual(selectedReadings([a, b], ["missing", "two", "two", "one"]), ["two", "one"]);
  const rows = comparisonRows([a, b], fields).main;
  assert.equal(rows.filter((r) => r.label === "物距").length, 1);
  assert.equal(rows.find((r) => r.key === "gap").delta, -2);
  assert.equal(comparisonRows([b, a], fields).main.find((r) => r.key === "gap").delta, 2);
  assert.equal(rows.find((r) => r.key === "rays").states[1], "显示");
  assert.equal(readingText(a, fields), "物距 3 m · 光路 隐藏 · 像距 3 m · 间距 6 m");
  assert.equal(
    comparisonRows([{ ...a, measurements: { ...a.measurements, object: 4 } }, b], fields).main.filter(
      (r) => r.label === "物距",
    ).length,
    2,
  );
});

test("missing trajectory events stay absent and tiny changes retain their precision", () => {
  const fields = { firstHeight: { unit: "m" }, secondHeight: { unit: "m" }, angle: { unit: "°" } };
  const a = { measurements: { firstHeight: 3, secondHeight: 1, angle: 12.000012 } };
  const b = { measurements: { firstHeight: 3.2, angle: 12.000014 } };
  const { main, other } = comparisonRows([a, b], fields);
  assert.equal(main[0].key, "heightGap");
  assert.equal(main[0].before, -2);
  assert.equal(main[0].after, null);
  assert.equal(main[0].delta, null);
  assert.equal(other[0].precise, true);
  const angle = other[0];
  assert.equal(readingCell(angle, angle.before, angle.precise), "≈12");
  assert.equal(readingCell(angle, angle.after, angle.precise), "≈12");
  assert.equal(displayReading(angle.delta), "2E-6");
  assert.equal(angle.delta, b.measurements.angle - a.measurements.angle);
});

test("record labels round only measured numbers and preserve strings, states and replay data", () => {
  const sample = {
    values: { mode: 1, input: "1.23450" },
    measurements: { height: 1.005, velocity: -1.234549, power: 0.000123456, t: -0 },
  };
  const raw = structuredClone(sample);
  const fields = {
    mode: { label: "模式", states: ["关", "开"] },
    input: { label: "输入" },
    height: { label: "高度", unit: "m" },
    velocity: { label: "速度", unit: "m/s" },
    power: { label: "功率", unit: "W" },
    t: { label: "时刻", unit: "s" },
  };
  assert.equal(
    readingText(sample, fields),
    "模式 开 · 输入 1.23450 · 高度 1.01 m · 速度 -1.23 m/s · 功率 1.23E-4 W · 时刻 0 s",
  );
  assert.deepEqual(sample, raw);
});

test("archived reading labels must match the quantity and unit before rounding", () => {
  const fields = { p: { label: "总动量", unit: "kg·m/s" }, n: { label: "折射率" } };
  assert.equal(snapshotReading("总动量 -1.2378 kg·m/s", fields), "总动量 -1.24 kg·m/s");
  assert.equal(snapshotReading("折射率 1.6667", fields), "折射率 1.67");
  for (const text of ["总动量 1.2378 kg", "折射率 n = 1.6667", "t=2026.11.28", "折射率 1/1.6667"])
    assert.equal(snapshotReading(text, fields), text);
});

test("workshop owns its controls and citation follows the selected actor or active frame", () => {
  const model = {
    input: {
      actors: [{ label: "闸门" }, { label: "船" }],
      frames: [
        { label: "关闭", focus: 0 },
        { label: "上升", focus: 1 },
      ],
    },
  };
  const html = '<script type="application/json" id="lab-data">' + JSON.stringify(model) + "</script>";
  assert.equal(usesTimeline({ server: "visual", tool: "workshop" }), true);
  assert.equal(usesTimeline({ server: "visual", html: "<main data-interactive-timeline>" }), true);
  assert.equal(usesTimeline({ server: "math", tool: "math_build" }), false);
  assert.equal(workshopCaption(html, { progress: 52, selected: 0 }), "上升 · 船 · 52%");
  assert.equal(workshopCaption(html, { progress: 51.23, selected: 1 }), "上升 · 闸门 · 51.2%");
  assert.equal(
    canRestoreReading({ html: "learning:init", parameterKeys: ["n"] }, { values: { n: 3 } }),
    true,
  );
  assert.equal(canRestoreReading({ html: "", parameterKeys: ["n"] }, { values: { n: 3 } }), false);
});
