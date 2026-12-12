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
import { comparisonRows, readingText } from "./reading-view.js";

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
