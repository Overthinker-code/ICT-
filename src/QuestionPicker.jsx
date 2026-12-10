import React, { useEffect, useRef, useState } from "react";
import { ScanLine, Plus, X } from "lucide-react";
import { api } from "./api.js";
import "./question-picker.css";

const whole = [
  [0, 0],
  [1, 0],
  [1, 1],
  [0, 1],
];
const empty = {
  question: "",
  figure: "",
  body: "",
  conditions: "",
  target: "",
  uncertainty: "",
};
const fields = [
  ["question", "题号 / 小问"],
  ["figure", "图号"],
  ["body", "题干原文"],
  ["conditions", "已知条件"],
  ["target", "待求量"],
  ["uncertainty", "待核对"],
];
const clamp = (n) => Math.max(0, Math.min(1, n));
const bounds = (a, b) => [
  [Math.min(a[0], b[0]), Math.min(a[1], b[1])],
  [Math.max(a[0], b[0]), Math.min(a[1], b[1])],
  [Math.max(a[0], b[0]), Math.max(a[1], b[1])],
  [Math.min(a[0], b[0]), Math.max(a[1], b[1])],
];
const cornersOf = (r) => ({
  page: r.page,
  corners: r.corners.map((p) => [...p]),
});

export default function QuestionPicker({
  doc,
  page,
  setPage,
  initial,
  use,
  close,
}) {
  const initialRegions = initial?.regions?.map(cornersOf);
  const [regions, setRegions] = useState(() =>
    initialRegions?.length ? initialRegions : [{ page, corners: whole }],
  );
  const [active, setActive] = useState(0),
    [data, setData] = useState(() => ({ ...empty, ...initial }));
  const [saved, setSaved] = useState([]),
    [working, setWorking] = useState(""),
    [note, setNote] = useState("");
  const canvas = useRef(null),
    drag = useRef(null),
    alive = useRef(true),
    controller = useRef(null);
  const region = regions[active]?.page === page ? regions[active] : null;
  const base = "materials/" + doc.id + "/questions";
  useEffect(() => {
    alive.current = true;
    api(base)
      .then((ls) => {
        if (alive.current) setSaved(ls);
      })
      .catch((e) => {
        if (alive.current) setNote(e.message);
      });
    return () => {
      alive.current = false;
      controller.current?.abort();
    };
  }, [base]);
  function choose(index) {
    setActive(index);
    setPage(regions[index].page);
  }
  function editCorners(index, corners) {
    setRegions((rs) => rs.map((r, i) => (i === index ? { ...r, corners } : r)));
  }
  function add(corners = whole) {
    if (regions.length >= 4) {
      setNote("每道题最多可选 4 处。");
      return -1;
    }
    const i = regions.length;
    setRegions((rs) => [...rs, { page, corners }]);
    setActive(i);
    return i;
  }
  function point(e) {
    const b = canvas.current.getBoundingClientRect();
    return [
      clamp((e.clientX - b.left) / b.width),
      clamp((e.clientY - b.top) / b.height),
    ];
  }
  function down(e) {
    if (working || e.button !== 0) return;
    const p = point(e),
      corner = e.target.closest("[data-corner]")?.dataset.corner;
    const i = region ? active : add();
    if (i < 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = {
      i,
      corner: corner === undefined ? null : Number(corner),
      start: p,
      original: region?.corners ?? whole,
    };
  }
  function move(e) {
    const g = drag.current;
    if (!g) return;
    const p = point(e);
    if (g.corner === null) {
      if (
        Math.abs(g.start[0] - p[0]) < 0.012 ||
        Math.abs(g.start[1] - p[1]) < 0.012
      )
        return;
      editCorners(g.i, bounds(g.start, p));
    } else {
      editCorners(
        g.i,
        g.original.map((old, i) => (i === g.corner ? p : old)),
      );
    }
  }
  function end() {
    drag.current = null;
  }
  function nudge(e, index) {
    const step = e.shiftKey ? 0.03 : 0.003,
      delta = {
        ArrowUp: [0, -step],
        ArrowDown: [0, step],
        ArrowRight: [step, 0],
        ArrowLeft: [-step, 0],
      }[e.key];
    if (!delta || !region || working) return;
    e.preventDefault();
    editCorners(
      active,
      region.corners.map((p, i) =>
        i === index ? [clamp(p[0] + delta[0]), clamp(p[1] + delta[1])] : p,
      ),
    );
  }
  function remove(index) {
    const rs = regions.filter((_, i) => i !== index);
    setRegions(rs);
    const next = Math.min(active, rs.length - 1);
    setActive(next);
    if (rs[next]) setPage(rs[next].page);
  }
  async function read(method) {
    setWorking("read");
    setNote("");
    controller.current = new AbortController();
    try {
      const response = await fetch("/api/" + base + "/read", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.current.signal,
        body: JSON.stringify({ regions, method, question: data.question }),
      });
      const result = await response.json();
      if (!response.ok) throw Error(result.error || "题图读取失败。");
      if (!alive.current) return;
      setData((f) => ({
        ...empty,
        ...result.fields,
        question: f.question || result.fields.question,
      }));
      setNote(
        [
          result.mode === "vision"
            ? "看图模型已给出转录，请对照图中符号与条件。"
            : "已提取文字，请对照公式、箭头和上下标。",
          result.info,
        ]
          .filter(Boolean)
          .join(" "),
      );
    } catch (e) {
      if (alive.current && e.name !== "AbortError") setNote(e.message);
    } finally {
      if (alive.current) setWorking("");
    }
  }
  async function confirm(intent) {
    setWorking("save");
    setNote("");
    try {
      const selection = await api(base, "POST", { ...data, regions });
      if (!alive.current) return;
      if (intent) use(doc, selection, intent);
      else {
        setSaved((ls) => [
          selection,
          ...ls.filter((s) => s.id !== selection.id),
        ]);
        setNote("已保存这道题。");
      }
    } catch (e) {
      if (alive.current) setNote(e.message);
    } finally {
      if (alive.current) setWorking("");
    }
  }
  const disabled = !!working;
  const hasText = !!(
    data.body.trim() ||
    data.conditions.trim() ||
    data.uncertainty.trim()
  );
  return (
    <section className="question-picker" aria-label="从原页选题">
      <header>
        <span>
          <ScanLine size={15} /> 从原页选题
        </span>
        <button className="quiet-button" type="button" onClick={close}>
          返回原文
        </button>
      </header>
      <p className="picker-help">
        框住题干和附图。拖动四角可校正斜拍题图，跨页内容可继续添加。
      </p>
      <div
        className="region-image"
        ref={canvas}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={end}
        onPointerCancel={end}
        onLostPointerCapture={end}
      >
        <img
          src={"/api/materials/" + doc.id + "/page/" + page}
          alt={"待选题原页，第 " + page + " 页"}
          draggable="false"
        />
        {region && (
          <>
            <svg
              viewBox="0 0 1000 1000"
              preserveAspectRatio="none"
              aria-hidden="true"
            >
              <polygon
                points={region.corners
                  .map(([x, y]) => x * 1000 + "," + y * 1000)
                  .join(" ")}
              />
            </svg>
            {region.corners.map(([x, y], i) => (
              <button
                key={i}
                type="button"
                className="clip-corner"
                data-corner={i}
                aria-label={["左上角", "右上角", "右下角", "左下角"][i]}
                style={{ left: x * 100 + "%", top: y * 100 + "%" }}
                onKeyDown={(e) => nudge(e, i)}
                disabled={disabled}
              />
            ))}
          </>
        )}
      </div>
      <div className="region-tabs" aria-label="已选区域">
        {regions.map((r, i) => (
          <span key={i}>
            <button
              type="button"
              aria-pressed={i === active && page === r.page}
              onClick={() => choose(i)}
              disabled={disabled}
            >
              选区 {i + 1} · 第 {r.page} 页
            </button>
            {regions.length > 1 && (
              <button
                type="button"
                aria-label={"移除选区 " + (i + 1)}
                onClick={() => remove(i)}
                disabled={disabled}
              >
                <X size={12} />
              </button>
            )}
          </span>
        ))}
        <button
          type="button"
          onClick={() => add()}
          disabled={disabled || regions.length >= 4}
        >
          <Plus size={13} /> 添加本页选区
        </button>
      </div>
      <div className="picker-recognition">
        <button
          type="button"
          disabled={disabled}
          onClick={() => read("vision")}
        >
          {working === "read" ? "正在识读…" : "识读题干与附图"}
        </button>
        <button
          type="button"
          className="quiet-button"
          disabled={disabled}
          onClick={() => read("ocr")}
        >
          仅提取文字
        </button>
        {!!saved.length && (
          <select
            aria-label="打开已保存的选题"
            value=""
            disabled={disabled}
            onChange={(e) => {
              const s = saved.find((x) => x.id === e.target.value);
              if (!s) return;
              setData({ ...empty, ...s });
              setRegions(s.regions.map(cornersOf));
              setActive(0);
              setPage(s.regions[0].page);
              setNote("");
            }}
          >
            <option value="">已保存的选题</option>
            {saved.map((s) => (
              <option value={s.id} key={s.id}>
                {s.question || "未编号"} · 第 {s.regions[0].page} 页 ·{" "}
                {(s.body || s.conditions || s.uncertainty).slice(0, 14)}
              </option>
            ))}
          </select>
        )}
      </div>
      {note && (
        <p role="status" className="picker-note">
          {note}
        </p>
      )}
      <div className="question-fields">
        {fields.map(([name, label]) => (
          <label key={name} className={"qfield-" + name}>
            {label}
            {["question", "figure"].includes(name) ? (
              <input
                aria-label={label}
                value={data[name]}
                maxLength={name === "question" ? 120 : 160}
                disabled={disabled}
                onChange={(e) =>
                  setData((f) => ({ ...f, [name]: e.target.value }))
                }
              />
            ) : (
              <textarea
                aria-label={label}
                rows={name === "body" ? 3 : 2}
                value={data[name]}
                disabled={disabled}
                maxLength={
                  {
                    body: 6000,
                    conditions: 2300,
                    target: 1200,
                    uncertainty: 1200,
                  }[name]
                }
                onChange={(e) =>
                  setData((f) => ({ ...f, [name]: e.target.value }))
                }
              />
            )}
          </label>
        ))}
      </div>
      <div className="picker-actions" aria-label="确认题目后的操作">
        <button
          type="button"
          disabled={disabled || !hasText}
          onClick={() => confirm(null)}
        >
          保存选题
        </button>
        {use && (
          <>
            <button
              type="button"
              disabled={disabled || !hasText}
              onClick={() => confirm("explain")}
            >
              讲解这道题
            </button>
            <button
              type="button"
              disabled={disabled || !hasText}
              onClick={() => confirm("canvas")}
            >
              生成互动画布
            </button>
            <button
              type="button"
              disabled={disabled || !hasText}
              onClick={() => confirm("practice")}
            >
              出一道变式
            </button>
          </>
        )}
      </div>
    </section>
  );
}
