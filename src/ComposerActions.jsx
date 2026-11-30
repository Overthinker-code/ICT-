import { EffortPicker, effortLevels } from "./EffortPicker.jsx";
import React, { useRef, useState, useEffect, useLayoutEffect } from "react";
import {
  Plus,
  ImagePlus,
  SlidersHorizontal,
  NotebookPen,
  Gauge,
  ChevronDown,
  Check,
  EyeOff,
} from "lucide-react";

export default function ComposerActions({
  supports,
  model,
  runtime,
  effort,
  onEffort,
  tools,
  mutate,
  onImage,
  onPractice,
  useMemory,
  onMemory,
  busy,
  notify,
}) {
  const [menu, setMenu] = useState(null);
  const [placement, setPlacement] = useState({ below: false, height: 280 });
  const holder = useRef(null),
    file = useRef(null),
    trigger = useRef(null);
  useEffect(() => {
    if (!menu) return;
    function outside(e) {
      if (!holder.current.contains(e.target)) setMenu(null);
    }
    function esc(e) {
      if (e.key === "Escape") {
        setMenu(null);
        trigger.current?.focus();
      }
    }
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", esc);
    };
  }, [menu]);
  useLayoutEffect(() => {
    if (!menu) return;
    const owner = holder.current,
      boundary = owner.closest(".content");
    function measure() {
      const anchor = owner.getBoundingClientRect(),
        bounds = boundary?.getBoundingClientRect();
      const above = anchor.top - Math.max(0, bounds?.top ?? 0) - 9;
      const below =
        Math.min(window.innerHeight, bounds?.bottom ?? window.innerHeight) -
        anchor.bottom -
        9;
      const down = below >= 235 || below > above;
      const height = Math.max(0, Math.min(280, down ? below : above));
      setPlacement((prev) =>
        prev.below === down && prev.height === height
          ? prev
          : { below: down, height },
      );
    }
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(owner);
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, true);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", measure, true);
    };
  }, [menu]);
  async function attach(e) {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    let url;
    try {
      if (
        !["image/jpeg", "image/png", "image/webp"].includes(f.type) ||
        f.size > 12 * 1024 * 1024
      )
        throw Error("支持 12 MB 以内的 JPG、PNG 或 WebP 题图");
      url = URL.createObjectURL(f);
      const img = new Image();
      img.src = url;
      await img.decode();
      const scale = Math.min(1, 1400 / Math.max(img.width, img.height)),
        cv = document.createElement("canvas");
      cv.width = Math.max(1, Math.round(img.width * scale));
      cv.height = Math.max(1, Math.round(img.height * scale));
      const ctx = cv.getContext("2d");
      ctx.fillStyle = "white";
      ctx.fillRect(0, 0, cv.width, cv.height);
      ctx.drawImage(img, 0, 0, cv.width, cv.height);
      const data = cv.toDataURL("image/jpeg", 0.77);
      if (data.length > 700000) throw Error("题图过大，请裁剪到题目区域");
      onImage(data);
    } catch (err) {
      notify(err.message);
    } finally {
      if (url) URL.revokeObjectURL(url);
    }
  }
  function toggle(k, e) {
    trigger.current = e.currentTarget;
    setMenu(menu === k ? null : k);
  }
  return (
    <div className="composer-actions" ref={holder}>
      <input
        ref={file}
        type="file"
        hidden
        accept="image/png,image/jpeg,image/webp"
        onChange={attach}
      />
      <button
        type="button"
        aria-label="添加学习内容"
        aria-expanded={menu === "add" || menu === "tools"}
        className="action-plus"
        disabled={busy}
        onClick={(e) => toggle("add", e)}
      >
        <Plus size={18} />
      </button>
      {supports && (
        <>
          <button
            className="model-trigger"
            type="button"
            aria-label="模型设置"
            aria-expanded={menu === "effort"}
            disabled={busy}
            onClick={(e) => toggle("effort", e)}
          >
            {model}
            <ChevronDown size={12} />
          </button>
          <button
            className="effort"
            type="button"
            aria-label="推理强度"
            aria-expanded={menu === "effort"}
            disabled={busy}
            onClick={(e) => toggle("effort", e)}
          >
            <Gauge size={15} />
            {effortLevels.find((l) => l.id === effort)?.title}
          </button>
        </>
      )}
      {menu && (
        <div
          className={
            "action-pop" +
            (menu === "effort" ? " model-pop" : "") +
            (placement.below ? " opens-below" : "")
          }
          style={{ maxHeight: placement.height }}
          aria-label={menu === "effort" ? "选择推理强度" : "学习选项"}
        >
          {menu === "effort" ? (
            <EffortPicker
              value={effort}
              onChange={onEffort}
              model={model}
              runtime={runtime}
            />
          ) : menu === "tools" ? (
            <>
              <button type="button" onClick={() => setMenu("add")}>
                ‹ 返回学习选项
              </button>
              {tools.length ? (
                tools.map((t) => (
                  <button
                    type="button"
                    key={t.id}
                    onClick={() =>
                      mutate("tools/" + t.id, "PUT", { enabled: !t.installed })
                    }
                  >
                    <span>{t.title}</span>
                    {t.installed ? <Check size={16} /> : <Plus size={16} />}
                  </button>
                ))
              ) : (
                <small>工具目录暂无服务</small>
              )}
            </>
          ) : (
            <>
              {supports && (
                <button
                  type="button"
                  onClick={() => {
                    setMenu(null);
                    file.current.click();
                  }}
                >
                  <ImagePlus size={16} />
                  添加题图
                </button>
              )}
              <button type="button" onClick={() => setMenu("tools")}>
                <SlidersHorizontal size={16} />
                对话可用工具
                <ChevronDown size={13} />
              </button>
              <button
                type="button"
                onClick={() => {
                  onPractice();
                  setMenu(null);
                }}
              >
                <NotebookPen size={16} />
                出一道自测题
              </button>
              <button
                type="button"
                onClick={() => {
                  onMemory(!useMemory);
                  setMenu(null);
                }}
              >
                <EyeOff size={16} />
                本轮停用自动记忆{!useMemory && <Check size={15} />}
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
