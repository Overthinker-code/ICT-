import React, { useEffect, useId, useRef, useState } from "react";
import { ArrowUpRight, BookOpenText, ChevronDown, ChevronLeft, ChevronRight, CircleAlert, Crosshair, Hand, Link2, Pause, Play, RotateCcw } from "lucide-react";
import Answer from "./AnswerView.jsx";
import { plainLessonTitle } from "../shared/canvas-lesson.mjs";
import "./canvas-lesson.css";
import "./canvas-coach.css";

export function LessonLinks({ lesson, select }) {
  if (!lesson?.length) return null;
  return <nav className="lesson-links" aria-label="逐问讲解">
    <h3><Crosshair size={15} />逐问看图</h3>
    <ol>
      {lesson.map((step, index) =>
        <li key={index}><button type="button" onClick={() => select(index)}>
          <span className="lesson-index">{index + 1}</span>
          <span>{plainLessonTitle(step.title)}</span><ArrowUpRight size={14} aria-hidden="true" />
        </button></li>
      )}
    </ol>
  </nav>;
}

// Keep overlays in this pane so a second canvas or the main conversation
// never shares open state. The sandbox has its own pointer event boundary.
export function useCanvasPopup() {
  const root = useRef(null);
  const id = useId();
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const dismiss = () => setOpen(false);
    const outside = event => { if (!root.current?.contains(event.target)) dismiss(); };
    function escape(event) {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      event.preventDefault();
      dismiss();
      root.current?.querySelector("[aria-expanded]")?.focus({ preventScroll:true });
    }
    document.addEventListener("pointerdown", outside, true);
    document.addEventListener("focusin", outside, true);
    document.addEventListener("keydown", escape);
    window.addEventListener("blur", dismiss);
    return () => {
      document.removeEventListener("pointerdown", outside, true);
      document.removeEventListener("focusin", outside, true);
      document.removeEventListener("keydown", escape);
      window.removeEventListener("blur", dismiss);
    };
  }, [open]);
  return { root, open, id, toggle:() => setOpen(value => !value) };
}

function TrialExplanation({ note }) {
  const label={
    correct:"预测与读数一致",incorrect:"预测和读数不同",trying:"离目标还有多远",reached:"当前读数已达标",
  }[note.verdict] || "这次调参改变了什么";
  return <div className="trial-explanation" data-verdict={note.verdict}>
    <strong>{label}</strong>
    {note.goal&&<p className="trial-goal">{note.goal}</p>}
    <p>{note.selected&&<>你选了「{note.selected}」。</>}{note.finding}</p>
    <p className="trial-next"><b>{note.verdict==="trying"?"提示":"再试一步"}</b> {note.next}</p>
  </div>;
}

export default function CanvasLesson({ adjusted, currentReading, feedback, steps, active, jump, unavailable, unavailableSteps, reason,
  preparing, playback, play, pause, following, changeMode, practicing, canFollow }) {
  const popup = useCanvasPopup();
  if (!steps?.length) return preparing ? <div className="canvas-lesson lesson-preparing" role="status">
    <span className="lesson-pulse" aria-hidden="true" />逐问讲解准备中，画布可以先操作
  </div> : null;
  const lesson = steps[active];
  const playing = playback === "playing";
  const checkpoint = playback === "checkpoint";
  const completed = playback === "complete";
  const continuing = checkpoint || playback === "paused";
  const playerLabel = playing ? "暂停讲解" : completed ? "重播讲解" : continuing ? "继续讲解" : lesson ? "播放讲解" : "开始看图";
  const previous = steps.findLastIndex((_, index) => index < active && !unavailableSteps.has(index));
  const next = steps.findIndex((_, index) => index > active && !unavailableSteps.has(index));
  const title = lesson && plainLessonTitle(lesson.title);
  const problem = reason || (unavailable ? "当前参数下无法定位这一步。可恢复题设后重试。" : "");
  const message = problem || (practicing ? "先试一试，再回看讲解" : checkpoint ? "试一试，再继续讲解" : "");
  const note=!message&&feedback;
  const tip = message || note?.summary || (adjusted ? currentReading.split(" · ")[0] || "已调参" : "") || title || "选择讲解步骤";
  const statusLabel = problem ? "查看当前轨迹" : note ? "查看试调讲解" : adjusted ? "查看当前读数" : "查看本步要点";
  const caption=note?.verdict==="incorrect"?"复核":note?.verdict==="trying"?"提示":"看变化";
  return <section className="canvas-lesson lesson-dock" aria-label="画布讲解" data-playback={playback}>
    <div className="lesson-toolbar">
      {canFollow && <div role="group" className="lesson-modes" aria-label="画布操作方式">
        <button type="button" aria-label="跟随正文" title="跟随正文滚动，自动切换画面" aria-pressed={following}
          className="follow-narration" onClick={()=>changeMode(true)}>
          <Link2 size={14}/><span>跟随<span>正文</span></span>
        </button>
        <button type="button" aria-label="自由操作" title="自由操作，停留在当前画面" aria-pressed={!following && !playing}
          onClick={()=>changeMode(false)}><Hand size={14}/><span>自由<span>操作</span></span>
        </button>
      </div>}
      <div className="lesson-nav">
        <button type="button" aria-label="上一步" title="上一步" disabled={previous === -1} onClick={() => jump(previous)}><ChevronLeft size={16} /></button>
        <label className="lesson-choice" title={message || note?.summary || (adjusted && currentReading) || title || "选择讲解步骤"}>
          <span className="step-count">{lesson ? active + 1 : "–"}/{steps.length}</span>
          <span className={message?"lesson-signal":adjusted?"live-lesson-reading":"lesson-name"}>{tip}</span>
          <ChevronDown size={13}/>
          <select aria-label="讲解步骤" value={lesson ? active : -1} onChange={event => jump(Number(event.target.value))}>
            {!lesson && <option value={-1} disabled>选择讲解步骤</option>}
            {steps.map((step, index) => <option key={index} value={index} disabled={unavailableSteps.has(index)}>
              {index + 1} · {plainLessonTitle(step.title)}{unavailableSteps.has(index) ? "（当前未发生）" : ""}
            </option>)}
          </select>
        </label>
        <button type="button" aria-label="下一步" title="下一步" disabled={next === -1} onClick={() => jump(next)}><ChevronRight size={16} /></button>
      </div>
      <div className="lesson-note" ref={popup.root} data-response={note?note.verdict||"live":undefined}>
        <button type="button" aria-label={statusLabel} title={message || note?.finding || statusLabel} aria-controls={popup.id} aria-expanded={popup.open} onClick={popup.toggle}>
          {message ? <CircleAlert size={16}/> : <BookOpenText size={16}/>}
          {note&&<span>{caption}</span>}
        </button>
        {popup.open && <div className="canvas-popover lesson-copy" id={popup.id} tabIndex={0}>
          {note?<TrialExplanation note={note}/>:<strong>{title || "自由操作"}</strong>}
          {message && <p className="lesson-trajectory">{message}</p>}
          {!note && adjusted && !practicing && <p>{currentReading || "已调参，读数以画布为准。"}</p>}
          {lesson && note && <details className="trial-original"><summary>对照原题 · {title}</summary><Answer text={lesson.text}/></details>}
          {lesson && !note && !practicing && !unavailable && <>
            {adjusted && <small>以下讲解对应原题参数</small>}
            <Answer text={lesson.text}/>
          </>}
          {!note && !lesson && !message && <p>选择上方步骤可定位到对应画面。手动调节后，画布会停留在你的设置。</p>}
        </div>}
      </div>
      <button type="button" className="lesson-start" aria-label={playerLabel} title={playerLabel} onClick={playing ? pause : play}>
        {playing ? <Pause size={13}/> : completed ? <RotateCcw size={13}/> : <Play size={13}/>}
        <span>{playerLabel.slice(0,2)}<span>{playerLabel.slice(2)}</span></span>
      </button>
    </div>
    <div className="lesson-rail" aria-label="选择讲解步骤">
      {steps.map((step,index) => <button key={index} type="button" aria-current={index === active ? "step" : undefined}
        aria-label={(index+1)+" "+plainLessonTitle(step.title)} title={plainLessonTitle(step.title)} disabled={unavailableSteps.has(index)}
        className={index < active || completed ? "done" : ""} onClick={() => jump(index)} />)}
    </div>
  </section>;
}
