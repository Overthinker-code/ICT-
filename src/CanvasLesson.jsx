import React from "react";
import { ArrowUpRight, ChevronLeft, ChevronRight, Crosshair, Hand, Link2, Pause, Play, RotateCcw } from "lucide-react";
import Answer from "./AnswerView.jsx";
import { plainLessonTitle } from "../shared/canvas-lesson.mjs";
import "./canvas-lesson.css";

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

export default function CanvasLesson({ adjusted, currentReading, steps, active, jump, unavailable, unavailableSteps, reason, preparing, playback, play, pause, following, toggleFollow, practicing, isTrack, compact }) {
  if (!steps?.length) return preparing ? <div className="canvas-lesson lesson-preparing" role="status">
    <span className="lesson-pulse" aria-hidden="true" />逐问讲解准备中，画布可以先操作
  </div> : null;
  const lesson = active >= 0 ? steps[active] : null;
  const playing = playback === "playing";
  const checkpoint = playback === "checkpoint";
  const completed = playback === "complete";
  const previous = steps.findLastIndex((_, index) => index < active && !unavailableSteps.has(index));
  const next = steps.findIndex((_, index) => index > active && !unavailableSteps.has(index));
  return <section className="canvas-lesson" aria-label="画布讲解" data-playback={playback}>
    <div className="lesson-toolbar">
      <button type="button" className="lesson-explore follow-narration" aria-pressed={following}
        onClick={toggleFollow}><Link2 size={14}/>{following ? "跟随正文中" : "跟随正文"}</button>
      {lesson && <>
        <button type="button" className="lesson-explore" onClick={() => jump(-1)}>自由观察</button>
        <div className="lesson-nav">
          <button type="button" aria-label="上一步" disabled={previous === -1} onClick={() => jump(previous)}><ChevronLeft size={17} /></button>
          <span aria-label={`第 ${active + 1} 步，共 ${steps.length} 步`}>{active + 1}/{steps.length}</span>
          <button type="button" aria-label="下一步" disabled={next === -1} onClick={() => jump(next)}><ChevronRight size={17} /></button>
        </div>
      </>}
      <button type="button" className="lesson-start" onClick={playing ? pause : play}>
        {playing ? <Pause size={13} /> : completed ? <RotateCcw size={13} /> : <Play size={13} />}
        {playing ? "暂停讲解" : completed ? "重播讲解" : checkpoint || playback === "paused" ? "继续讲解" : lesson ? "播放讲解" : "开始看图"}
      </button>
    </div>
    <div className="lesson-rail" aria-label="选择讲解步骤">
      {steps.map((step,index) => <button key={index} type="button" aria-current={index === active ? "step" : undefined}
        aria-label={`${index + 1} ${plainLessonTitle(step.title)}`} title={plainLessonTitle(step.title)} disabled={unavailableSteps.has(index)}
        className={index < active || completed ? "done" : ""} onClick={() => jump(index)} />)}
    </div>
    {practicing && <div className="lesson-active">先试一试。选择上方讲解步骤可以回看答案。</div>}
    {(lesson || isTrack) && !practicing && <div className="lesson-active">
      <label>
        <span className="lesson-index">{lesson ? active + 1 : <Hand size={14}/>}</span>
        <select aria-label="讲解步骤" value={active} onChange={(event) => jump(Number(event.target.value))}>
          {!lesson && <option value={-1}>自由操作</option>}
          {steps.map((step, index) => <option key={index} value={index} disabled={unavailableSteps.has(index)}>
            {plainLessonTitle(step.title)}{unavailableSteps.has(index) ? "（当前未发生）" : ""}
          </option>)}
        </select>
        {adjusted && lesson && <span className="lesson-adjusted" title="讲解按题设进行，调参后的结果请看画布实时读数">已调参</span>}
      </label>
      {!unavailable && (!compact || playing) && <div className="lesson-copy" aria-live="polite">
        <div aria-hidden={adjusted && !!currentReading || undefined}>
          <Answer text={lesson?.text ?? "拖动物块或下方曲线回看运动，选中讲解步骤可以回到对应时刻。"} />
        </div>
        {adjusted && currentReading && <div className="live-lesson-reading" title={currentReading}>{currentReading}</div>}
      </div>}
      {!unavailable && checkpoint && <div className="lesson-checkpoint" role="status"><Hand size={13} />动手试一试，准备好后继续讲解</div>}
      {unavailable && !reason && <small role="status">当前画布无法定位这一步。可恢复题设参数后重试。</small>}
    </div>}
    {reason && <p className="lesson-trajectory" role="status">{reason}</p>}
  </section>;
}
