import { createPortal } from "react-dom";
import CameraCapture from "./CameraCapture.jsx";
import { accept } from "./Materials.jsx";
import { EffortPicker, effortLevels } from "./EffortPicker.jsx";
import React, { useRef, useState, useEffect, useLayoutEffect } from "react";
import {
  Plus,
  ImagePlus,
  Camera,
  SlidersHorizontal,
  NotebookPen,
  ChevronDown,
  Check,
  EyeOff,
  GraduationCap,
  ChevronRight,
  PanelsTopLeft,
} from "lucide-react";

const studyModes = [
  { value:"explain", title:"讲解", hint:"理解概念和解题思路" },
  { value:"hint", title:"分步提示", hint:"每次给一个提示，留时间自己想" },
  { value:"practice", title:"自测", hint:"先作答，再看反馈" },
];
export default function ComposerActions({
  supports,
  model,
  effort,
  onEffort,
  tools,
  onFiles,
  toolScope,
  onTools,
  labDisplay,
  onLabDisplay,
  studyMode,
  onStudyMode,
  onPractice,
  useMemory,
  onMemory,
  experiments = [],
  openExperiment,
  selectExperiment,
  busy,
}) {
  const [menu, setMenu] = useState(null);
  const [takingPhoto,setTakingPhoto]=useState(false);
  const [placement, setPlacement] = useState({ below: false, height: 280 });
  const holder = useRef(null),
    file = useRef(null),
    camera = useRef(null),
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
  function toggle(k, e) {
    trigger.current = e.currentTarget;
    setMenu(menu === k ? null : k);
  }
  const installed = tools.filter(tool => tool.installed);
  const enabled = installed.filter(tool => toolScope === null || toolScope.includes(tool.id)).length;
  return (
    <div className="composer-actions" ref={holder}>
      <input
        ref={file}
        type="file"
        hidden
        accept={accept}
        multiple
        onChange={(e) => {
          onFiles([...e.target.files]);
          e.target.value = "";
        }}
      />
      {takingPhoto && createPortal(<CameraCapture close={()=>setTakingPhoto(false)} onImage={image=>onFiles([image])}
        systemPicker={()=>{setTakingPhoto(false);camera.current?.click();}}/>,document.body)}
      <input ref={camera} type="file" accept="image/*" capture="environment" hidden aria-label="拍摄题图" onChange={e=>{
        if(e.target.files.length) onFiles([...e.target.files]);
        e.target.value="";
      }}/>
      <button
        type="button"
        aria-label="添加学习内容"
        aria-expanded={menu !== null && menu !== "effort" && menu !== "experiments"}
        className="action-plus"
        disabled={busy}
        onClick={(e) => toggle("add", e)}
      >
        <Plus size={18} />
      </button>
      {experiments.length > 0 && (
        <div className="experiment-access">
          <button type="button" aria-pressed={!!openExperiment}
            aria-label={openExperiment ? "收起实验" : "打开实验"}
            title={(openExperiment ? "收起实验" : "打开实验") + " · " + experiments[0].title}
            onClick={() => {
              setMenu(null);
              selectExperiment(openExperiment ? null : experiments[0].id);
            }}>
            <PanelsTopLeft size={15} />
            <span>{openExperiment ? "收起实验" : "打开实验"}</span>
          </button>
          {experiments.length > 1 && <button type="button" aria-label="切换实验"
            aria-expanded={menu === "experiments"} title="这段对话的所有实验"
            onClick={e => toggle("experiments", e)}>
            <ChevronDown size={14} />
          </button>}
        </div>
      )}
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
            <span className="model-sep">/</span>
            {effortLevels.find((l) => l.id === effort)?.title}{" "}
            <ChevronDown size={12} />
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
          aria-label={menu === "effort" ? "选择推理强度" : menu === "experiments" ? "对话中的实验" : "学习选项"}
        >
          {menu === "experiments" ? (
            <div className="experiment-list">
              {experiments.map(item => (
                <button type="button" key={item.id} aria-pressed={openExperiment === item.id}
                  onClick={() => { setMenu(null); selectExperiment(item.id); trigger.current?.focus(); }}>
                  <span>{item.title}{item.question && <small>{item.question}</small>}</span>
                  {openExperiment === item.id && <Check size={15} />}
                </button>
              ))}
            </div>
          ) : menu === "effort" ? (
            <EffortPicker value={effort} onChange={onEffort} model={model} />
          ) : menu === "study" ? (
            <>
              <button type="button" onClick={() => setMenu("add")}>‹ 返回学习选项</button>
              <div className="composer-menu-options" role="group" aria-label="学习方式">
                {studyModes.map(mode => (
                  <button type="button" key={mode.value} aria-pressed={studyMode === mode.value}
                    onClick={() => { onStudyMode(mode.value); setMenu(null); trigger.current?.focus(); }}>
                    <span>{mode.title}<small>{mode.hint}</small></span>
                    {studyMode === mode.value && <Check size={15} />}
                  </button>
                ))}
              </div>
            </>
          ) : menu === "tools" ? (
            <>
              <button type="button" onClick={() => setMenu("add")}>
                ‹ 返回学习选项
              </button>
              <label className="tool-presentation">
                实验画布
                <select value={labDisplay} onChange={(e) => onLabDisplay(e.target.value)}>
                  <option value="auto">模型决定</option><option value="text">只讲解</option><option value="canvas">画给我看</option>
                </select>
              </label>
              {installed.length ? (
                installed
                  .map((t) => (
                    <button
                      type="button"
                      key={t.id}
                      aria-pressed={toolScope === null || toolScope.includes(t.id)}
                      onClick={() => onTools(t.id)}
                    >
                      <span>{t.title}</span>
                      {toolScope === null || toolScope.includes(t.id) ? (
                        <Check size={16} />
                      ) : (
                        <Plus size={16} />
                      )}
                    </button>
                  ))
              ) : (
                <small>在工具中心添加后即可在此启用</small>
              )}
            </>
          ) : (
            <>
              {
                <button
                  type="button"
                  onClick={() => {
                    setMenu(null);
                    file.current.click();
                  }}
                >
                  <ImagePlus size={16} />
                  添加题图或文件
                </button>
              }
              <button type="button" onClick={()=>{setMenu(null);if(navigator.mediaDevices?.getUserMedia)setTakingPhoto(true);else camera.current.click();}}>
                <Camera size={16}/> 拍照选题
              </button>
              <div className="composer-menu-options">
                <button type="button" onClick={() => setMenu("study")}>
                  <GraduationCap size={16} />
                  <span>学习方式</span><small>{studyModes.find(mode => mode.value === studyMode)?.title}</small><ChevronRight size={13} />
                </button>
                <button type="button" onClick={() => setMenu("tools")}>
                  <SlidersHorizontal size={16} />
                  <span>对话可用工具</span><small>{enabled} 个</small><ChevronRight size={13} />
                </button>
              </div>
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
