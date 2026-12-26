import { exploration } from "./exploration.mjs";
import {LabCheck} from "./LabCheck.jsx";
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  Palette,
  PanelRightClose,
  RotateCcw,
  Maximize2,
  Minimize2,
  Box,
  CornerDownLeft,
  Bookmark,
  LocateFixed,
  SlidersHorizontal,
  BookOpenText,
  ChevronDown,
  Camera,
  FileImage,
  CircleCheck,
  CircleAlert,
} from "lucide-react";
import { Measurements } from "./Observation.jsx";
import { displayReading, readingLines, snapshotReading } from "./reading-view.js";
import { lightObservation } from "../shared/instrument-scenes.mjs";
import { api } from "./api.js";
import { readLab, saveLab, readLabProgress, saveLabProgress, selectedReadings, usesTimeline, canRestoreReading, workshopCaption } from "./lab-session.js";
import CanvasLesson, { useCanvasPopup } from "./CanvasLesson.jsx";
import "./canvas-workbench.css";
import "./scene-shell.css";
import frameCSS from "./scene-frame.css?inline";
import { looks, sceneLook, listenForLook } from "./scene-look.mjs";
import { labViewSnapshot, validParameter } from "../shared/lab-parameters.mjs";
import { cueEvidence, cueReceipt, sameFocus, selectedStep, validCue } from "../labs/cue-targets.mjs";

const policy =
  "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; media-src blob: data:; connect-src 'none'; form-action 'none'; base-uri 'none'";
const widthKey = "whatif:canvas-width";
const lookKey = "huiyu:canvas-look";
const themeKey = "whatif:canvas-theme";
function savedPreference(key) {
  try { return localStorage.getItem(key); } catch { return null; }
}
function savePreference(key, value) {
  try { localStorage.setItem(key, value); } catch {}
}
// Carry the choice and initial controls to a follow-up, never the sandbox's
// prose or score. The server independently reconstructs the observation.
function trialSnapshot(data, trial) {
  if(data.server!=="visual"||!trial?.before||typeof trial.before!=="object")return null;
  const keys=data.parameterKeys??[];
  if(!keys.length||!keys.every(k=>Number.isFinite(trial.before[k])))return null;
  const before=Object.fromEntries(keys.map(k=>[k,trial.before[k]]));
  const {kind,choice}=trial;
  if(kind==="target")return {kind,before};
  return kind==="prediction"&&Number.isInteger(choice)&&choice>=0&&choice<32?{kind,before,choice}:null;
}
function CanvasDivider({ wide, onResize }) {
  const handle = useRef(null);
  const drag = useRef(null);
  const [width, setWidth] = useState(() => {
    const value = Number(savedPreference(widthKey));
    return value >= .25 && value <= .72 ? value : .52;
  });
  function preview(value) {
    handle.current?.parentElement.style.setProperty("--canvas-width", value * 100 + "%");
  }
  useLayoutEffect(() => {
    const workspace = handle.current.parentElement;
    preview(wide ? .67 : width);
    return () => workspace.style.removeProperty("--canvas-width");
  }, [wide, width]);
  useEffect(() => () => cancelAnimationFrame(drag.current?.frame), []);
  const clamp = value => Math.max(.25, Math.min(.72, value));
  function commit(value) {
    const next = clamp(value);
    preview(next);
    onResize();
    setWidth(next);
    savePreference(widthKey, String(next));
  }
  function begin(event) {
    if (event.button !== 0) return;
    const bounds = handle.current.parentElement.getBoundingClientRect();
    handle.current.setPointerCapture(event.pointerId);
    drag.current = { id:event.pointerId, right:bounds.right, width:bounds.width, value:wide ? .67 : width, frame:0 };
  }
  function move(event) {
    const operation = drag.current;
    if (!operation || operation.id !== event.pointerId) return;
    operation.value = clamp((operation.right-event.clientX)/operation.width);
    if (!operation.frame) operation.frame = requestAnimationFrame(() => {
      operation.frame = 0;
      preview(operation.value);
    });
  }
  function end(event) {
    const operation = drag.current;
    if (!operation || operation.id !== event.pointerId) return;
    cancelAnimationFrame(operation.frame);
    drag.current = null;
    commit(operation.value);
  }
  function keydown(event) {
    const value = wide ? .67 : width;
    if (event.key === "ArrowLeft") commit(value+.035);
    else if (event.key === "ArrowRight") commit(value-.035);
    else if (event.key === "Home") commit(.25);
    else if (event.key === "End") commit(.72);
    else return;
    event.preventDefault();
  }
  return <div className="canvas-divider" ref={handle} role="separator" tabIndex={0}
    aria-label="调整讲解与画布宽度" aria-orientation="vertical" aria-valuemin={25} aria-valuemax={72}
    aria-valuenow={Math.round((wide ? .67 : width)*100)} onPointerDown={begin} onPointerMove={move}
    onPointerUp={end} onPointerCancel={end} onLostPointerCapture={end} onKeyDown={keydown}
    onDoubleClick={() => commit(.52)} />;
}
function BookmarkFigure({id, initial, notify}) {
  const [saved, setSaved]=useState(!!initial), [busy,setBusy]=useState(false);
  const label=saved?"取消收藏图解":"收藏图解";
  return <button className="icon bookmark-figure" title={label} aria-label={label} aria-pressed={saved}
    disabled={busy} onClick={async()=>{
      if(busy)return;
      setBusy(true);
      try{
        const result=await api("artifacts/"+id+"/bookmark","PUT",{saved:!saved});
        setSaved(!!result.saved);
        notify(result.saved?"已收藏到工具中心的「我的图解」":"已取消收藏");
      }catch(error){notify(error.message);}finally{setBusy(false);}
    }}><Bookmark fill={saved?"currentColor":"none"}/></button>;
}
function canMeasure(data, values, measurements) {
  return (data.parameterKeys ?? data.preferenceKeys ?? []).some((key) => Object.hasOwn(values, key))
    || Object.values(measurements).some(Number.isFinite);
}
function scopeFor(data) {
  if (data?.cueScope) return data.cueScope;
  if (data?.server === "visual") return { kind:"widget" };
  if (data?.server === "math" && data.html?.includes('<canvas id="plot"')) return { kind:"plot" };
}
function restoreCue(data, steps, position, ticket) {
  const index = position?.step;
  const actions = steps?.[index]?.actions, scope = scopeFor(data);
  if (!Number.isInteger(index) || !validCue(actions, scope)) return null;
  const cue = { index, targets:actions, ticket, applied:null, locate:false };
  // Reapply highlights only if this cannot move the learner's controls.
  if (scope?.kind === "spatial" && sameFocus(actions, position.camera?.lessonFocus)) return cue;
  if (scope?.kind === "action" && data.server === "math") return cue;
  // A saved chapter alone is not evidence that this frame reached that view.
  if (scope?.kind === "plot" || scope?.kind === "trajectory" || scope?.kind === "widget")
    return { ...cue, local:true, restoring:true };
  return null;
}
function ExperimentSummary({ text, quantities }) {
  return String(text).split(/\n+/).map((line,index) => {
    const timed = line.match(/^t\s*=\s*([-+.\deE]+)\s*s[，,]\s*(.+)$/);
    const seconds = timed && Number(timed[1]);
    if (!Number.isFinite(seconds)) return <p key={index}>{line}</p>;
    return <details key={index}>
      <summary>t={displayReading(seconds)} s 的读数</summary>
      <ul>{timed[2].split("，").map((value,i) => <li key={i}>{snapshotReading(value, quantities)}</li>)}</ul>
    </details>;
  });
}
function RevisionSummary({ data, openPrevious }) {
  const { previous } = data;
  if (!previous) return null;
  const value = v => v === null ? "未设置" : typeof v === "boolean" ? (v ? "是" : "否") : String(displayReading(v));
  const changes = (previous.changes ?? []).map(({ key, label, before, after, operation }) =>
    <small key={key}>
      {label ?? data.quantities?.[key]?.label ?? key}　
      {operation === "add" ? "新增 " + value(after) : operation === "remove" ? "移除 " + value(before) : value(before) + " → " + value(after)}
      {!label && data.quantities?.[key]?.unit}
    </small>);
  return <>
    {previous.restored && <strong>已恢复初始题设</strong>}
    {previous.sourceChanged && <small>题设来源信息有更新</small>}
    {changes.slice(0, 5)}
    {changes.length > 5 && <details>
      <summary>另有 {changes.length - 5} 项修改</summary>
      {changes.slice(5)}
    </details>}
    {!!previous.omitted && <small>还有 {previous.omitted} 项修改未展开</small>}
    {previous.visible && <button className="chip" type="button" onClick={() => openPrevious?.(previous.id)}>查看上一版实验</button>}
  </>;
}
function ExperimentTitle({ data, openPrevious, notice }) {
  const popup = useCanvasPopup();
  const source = data?.source, selection = data?.sourceDocument?.selection;
  const label = data?.previous ? "题设与本次修改" : data?.server === "visual" ? "查看图解要点" : "查看题设与读数";
  return <div ref={popup.root} className="experiment-name">
    <h2>
      <button type="button" aria-expanded={popup.open} aria-controls={popup.id} aria-label={data && data.title + " · " + label}
        title={data && data.title + " · " + label} onClick={popup.toggle} disabled={!data}>
        <span>{data?.title || "互动画布"}</span>
        {data && <ChevronDown size={14}/>}
      </button>
    </h2>
    {notice && <small className="canvas-notice" role="status" title={notice}>
      {/^已|^新测量/.test(notice) ? <CircleCheck size={15}/> : <CircleAlert size={15}/>}
      <span>{notice}</span>
    </small>}
    {popup.open && data && <section id={popup.id} aria-label={label} className="canvas-popover experiment-summary" tabIndex={0}>
      <strong>{data.title}</strong>
      {notice && <small>{notice}</small>}
      {source?.question && <p>{source.question}{source.figure && " · " + source.figure}</p>}
      {selection?.conditions && <p>已确认条件　{selection.conditions}</p>}
      {selection?.target && <p>待求　{selection.target}</p>}
      <RevisionSummary data={data} openPrevious={openPrevious}/>
      {data.summary && data.summary !== data.title && <ExperimentSummary text={data.summary} quantities={data.quantities}/>}
    </section>}
  </div>;
}

// The sandbox owns scrolling. Only report whether controls are below the
// initial viewport, never copy an exercise's DOM into the workbench.
function watchViewport() {
  let wasAway, hadMore, scheduled;
  function controlsBelow() {
    return Array.from(document.querySelectorAll('input:not([type=hidden]),select,button,summary,[role=slider]'))
      .filter(node => node.offsetHeight && node.getBoundingClientRect().bottom + scrollY > innerHeight + 4);
  }
  function measure() {
    scheduled=0;
    const more=controlsBelow().length>0;
    if(hadMore!==more) parent.postMessage({type:"learning:more-controls",more},"*");
    hadMore=more;
  }
  function schedule() { if (!scheduled) scheduled=requestAnimationFrame(measure); }
  addEventListener("load",()=>{
    if(document.body && typeof ResizeObserver!=="undefined") new ResizeObserver(schedule).observe(document.body);
    schedule();
  });
  addEventListener("resize",schedule);
  addEventListener("scroll",()=>{
    const away=scrollY>3;
    if(wasAway!==away)parent.postMessage({type:"learning:scrolled",away},"*");
    wasAway=away;
  },{passive:true});
  addEventListener("message",event=>{
    if (event.source!==parent) return;
    if (event.data?.type==="learning:locate-scene") requestAnimationFrame(()=>scrollTo(0,0));
    if (event.data?.type!=="learning:locate-controls") return;
    const nodes=controlsBelow();
    if (!nodes.length) return schedule();
    const first=nodes[0].getBoundingClientRect().top+scrollY;
    const last=nodes.at(-1).getBoundingClientRect().bottom+scrollY;
    // Reveal the whole controls group where possible and keep the plot above.
    scrollTo(0, Math.max(0, Math.min(first-48,last-innerHeight+14)));
  });
}
export default function CanvasPane({
  id,
  sample,
  auto,
  sessionKey,
  close,
  onUse,
  selected,
  openPrevious,
  lessonSteps,
  preparingLesson,
  onEngage,
  openNewer,
  requestedStep,
  following,
  onFollow,
  onFocusStep,
  onReadStep,
}) {
  const [data, setData] = useState(null),
    [error, setError] = useState(""),
    [wide, setWide] = useState(false),
    [version, setVersion] = useState(0),
    [notice, setNotice] = useState(""),
    [edited, setEdited] = useState(false);
  const [frameFailed, setFrameFailed] = useState(false);
  const [compareSource, setCompareSource] = useState(false);
  const [region, setRegion] = useState(0);
  const [cue, setCue] = useState(null);
  const [practicing, setPracticing] = useState(false);
  const [playback, setPlayback] = useState("manual");
  const [loaded, setLoaded] = useState(0);
  const [look, setLook] = useState(() => sceneLook(savedPreference(lookKey)));
  useEffect(() => {
    if (loaded) frame.current?.contentWindow?.postMessage({ type: "learning:look", value: look }, "*");
  }, [look, loaded]);
  const [trajectory, setTrajectory] = useState(null);
  const [trackFocus, setTrackFocus] = useState(null);
  const trackView = useRef(null);
  const cameraView = useRef(null);
  const nextTicket = useRef(0);
  const sendingCue = useRef(null);
  const clock = useRef(null);
  const remaining = useRef(null);
  const steps = lessonSteps ?? data?.lesson;
  const scope = useMemo(() => scopeFor(data), [data]);
  const manualTimeline = usesTimeline(data);
  const [tray,setTray]=useState("closed");
  const [away,setAway]=useState(false);
  const [moreControls,setMoreControls]=useState(false);
  const [adjusted,setAdjusted]=useState(false);
  const held=useRef(false);
  const [explored,setExplored]=useState(null);
  const gesture=useRef(null), settle=useRef(null);
  const gestureUntil=useRef(0);
  const [currentReading, setCurrentReading] = useState("");
  const trial=useRef(null);
  const [feedback,setFeedback]=useState(null);
  function clearTrial(){
    trial.current=null;
    setFeedback(null);
  }
  function syncCurrentReading(measured,quantities){
    if (manualTimeline) return;
    // A narrow step bar often fits only one value. Prefer the one that
    // differs from the starting reading, ahead of any physical constants.
    const initial=data.initialMeasurements ?? data.measurements ?? {};
    const rank=([key,value])=>!Number.isFinite(initial[key]) ? 1 : value===initial[key] ? 2 : 0;
    const labeled=Object.fromEntries(Object.entries(measured)
      .filter(([key,value])=>quantities?.[key]?.label && Number.isFinite(value))
      .sort((a,b)=>rank(a)-rank(b)));
    const next=readingLines({ measurements:labeled },quantities).slice(0,4).join(" · ");
    setCurrentReading(next);
  }
  const restoreEpoch=useRef(0);
  useEffect(()=>{
    if(!notice)return;
    const timer=setTimeout(()=>setNotice(""),3000);
    return ()=>clearTimeout(timer);
  },[notice]);
  function locateScene(){
    frame.current?.contentWindow?.postMessage({type:"learning:locate-scene"},"*");
  }
  function showTray(next) {
    setTray(next);
    if(next==="compare") locateScene();
  }
  const unavailableSteps = new Set(trajectory ? (steps ?? []).flatMap((step, index) =>
    Array.isArray(step.actions) && step.actions.some(action => action?.kind === "event" &&
      trajectory.events.filter(label => label === action.label).length <= action.occurrence) ? [index] : []) : []);
  const focusedIndex = trackFocus && steps?.findIndex(step => sameFocus([trackFocus], step.actions));
  // A streamed replacement can reuse an index for a different object.
  const retargeted = !!cue?.targets && !sameFocus(cue.targets, steps?.[cue.index]?.actions);
  const activeIndex = retargeted ? -1 : cue?.index ?? focusedIndex ?? -1;
  const activeStep = steps?.[activeIndex];
  const nextIndex = steps?.findIndex((_, index) => index > activeIndex && !unavailableSteps.has(index)) ?? -1;
  const unavailable = (frameFailed && !!activeStep) || unavailableSteps.has(activeIndex) || cue?.applied === false;
  const actions = JSON.stringify(activeStep?.actions ?? []);
  const stepLength = activeStep?.text?.length;
  const checkpoint = activeStep?.checkpoint;
  const stepCount = steps?.length ?? 0;
  const focusStatus = unavailable ? "unavailable" : !activeStep || (cue && cue.applied !== true) ? "pending" : "current";
  const confirmedIndex = focusStatus === "current" ? activeIndex : -1;
  const focusReason = unavailable ? trajectory?.reason || cue?.reason || "当前参数下无法定位此步骤。可以恢复题设后重试。" : "";
  useEffect(() => {
    onFocusStep?.({
      id, index: activeIndex, status: focusStatus, reason: focusReason,
      ticket: cue?.ticket, locate: confirmedIndex >= 0 && !!cue && !cue.automatic && cue.locate !== false,
    });
  }, [id, activeIndex, focusStatus, focusReason, cue?.ticket, cue?.automatic, cue?.locate, onFocusStep]);
  function clearClock() {
    clearTimeout(clock.current?.id);
    clock.current = null;
  }
  useEffect(() => {
    if (!retargeted) return;
    sendingCue.current = null;
    clearClock();
    setPlayback("manual");
    setCue(null);
  }, [retargeted]);
  function jump(index, play = false, automatic = false) {
    if (!Number.isInteger(index) || !steps?.[index]) return;
    const missing = unavailableSteps.has(index);
    const invalid = !validCue(steps[index].actions, scope);
    clearClock();
    remaining.current = null;
    if (missing || invalid || frameFailed) {
      setPlayback("manual");
      setCue({ index, automatic, ticket:++nextTicket.current, applied:false,
        ...(invalid && { reason:"本步指向的对象不在当前画布中。" }) });
      return;
    }
    held.current=false;
    clearTrial();
    setAdjusted(false);
    setCurrentReading("");
    if(!automatic && index>=0)locateScene();
    setPlayback(play ? "playing" : "manual");
    setCue({ index, targets:steps[index].actions, automatic, play, ticket: ++nextTicket.current, applied:null });
  }
  function pause(stopFrame = true) {
    if (clock.current) remaining.current = Math.max(0, clock.current.until - performance.now());
    clearClock();
    if (stopFrame) frame.current?.contentWindow?.postMessage({ type:"learning:pause-demo" }, "*");
    setPlayback(mode => mode === "playing" ? "paused" : mode);
  }
  function manualControl() {
    onEngage?.();
    onFollow?.(false);
    // Preserve the lesson's height while a finger is down. Leaving follow mode
    // must neither shift the plot under the pointer nor replay the previous cue.
    sendingCue.current = null;
    setCue(current => current?.applied === null ? null : current && !current.local
      ? { ...current, local:true, automatic:false, play:false, locate:false }
      : current);
  }
  function manualJump(index) {
    manualControl();
    jump(index);
  }
  function changeMode(follow) {
    if (follow === following && playback === "manual") return;
    pause();
    setPlayback("manual");
    if (follow) {
      onEngage?.();
      onFollow?.(true);
    } else {
      manualControl();
    }
  }
  function locateControls() {
    if (away) return locateScene();
    pause(false);
    manualControl();
    frame.current?.contentWindow?.postMessage({type:"learning:locate-controls"},"*");
  }
  function play() {
    // Convert any active automatic cue into a manual playback starting point.
    onEngage?.();
    onFollow?.(false);
    if ((cue?.automatic || cue?.local) && activeStep && !unavailable) {
      jump(activeIndex, true);
      return;
    }
    if (!activeStep || playback === "complete" || unavailable) {
      const first = steps.findIndex((_, index) => !unavailableSteps.has(index));
      if (first !== -1) jump(first, true);
    } else if (playback === "checkpoint") {
      if (nextIndex !== -1) jump(nextIndex, true);
      else setPlayback("complete");
    } else if (!cue) jump(activeIndex, true);
    else setPlayback("playing");
  }
  useEffect(() => {
    if (!requestedStep || requestedStep.reading || !data || (requestedStep.automatic && (!following || manualTimeline))) return;
    jump(requestedStep.index, false, requestedStep.automatic);
  }, [requestedStep, data?.id, manualTimeline]);
  useEffect(() => {
    if (loaded) frame.current?.contentWindow?.postMessage({ type: "learning:follow", enabled: following && !manualTimeline }, "*");
  }, [loaded, following, manualTimeline]);
  useEffect(() => {
    if (!loaded || frameFailed || retargeted || !cue || cue.local || cue.applied !== null || (cue.automatic && (!following || manualTimeline)) ||
        !stepCount || !frame.current || unavailableSteps.has(activeIndex)) return;
    const content = frame.current.contentWindow;
    const { ticket } = cue;
    const targets = JSON.parse(actions);
    const receive = cueReceipt(ticket, targets, scope, activeIndex);
    sendingCue.current = ticket;
    const applyResult = applied => {
      if (sendingCue.current !== ticket || nextTicket.current !== ticket) return;
      sendingCue.current = null;
      clearTimeout(timeout);
      setCue(current => current?.ticket === ticket && !current.local ? { ...current, applied,
        ...(!applied && { reason:"未能确认画布已定位到本步，请重新选择。" }) } : current);
      if (!applied && !cue.automatic) pause();
    };
    const timeout = setTimeout(() => applyResult(false), 1600);
    const listener = event => {
      if (event.source !== content || content !== frame.current?.contentWindow || sendingCue.current !== ticket) return;
      const verdict = receive(event.data);
      if (verdict !== null) applyResult(verdict && valid.current);
    };
    window.addEventListener("message", listener);
    content.postMessage({ type: "learning:cue", ticket, automatic: cue.automatic, playing: cue.play, actions: targets }, "*");
    return () => {
      if (sendingCue.current === ticket) sendingCue.current = null;
      clearTimeout(timeout);
      window.removeEventListener("message", listener);
    };
  }, [cue?.ticket, cue?.applied, loaded, frameFailed, retargeted, actions, stepCount, unavailableSteps.has(activeIndex), following, manualTimeline, scope]);
  useEffect(() => {
    if (!loaded || !cue?.restoring) return;
    const timeout = setTimeout(() => setCue(current =>
      current?.ticket === cue.ticket && current.restoring ? null : current), 1600);
    return () => clearTimeout(timeout);
  }, [loaded, cue?.ticket, cue?.restoring]);
  useEffect(() => {
    if (playback !== "playing" || !stepLength || cue?.applied !== true || frameFailed || unavailable) return;
    const duration = remaining.current ?? Math.min(14000, Math.max(4200, stepLength * 125));
    const id = setTimeout(() => {
      clock.current = null;
      remaining.current = null;
      if (checkpoint) setPlayback("checkpoint");
      else if (nextIndex !== -1) jump(nextIndex, true);
      else setPlayback("complete");
    }, duration);
    clock.current = { id, until: performance.now() + duration };
    return clearClock;
  }, [playback, cue, stepLength, checkpoint, frameFailed, nextIndex, unavailable]);
  useEffect(() => {
    function hidden() { if (document.hidden) pause(); }
    document.addEventListener("visibilitychange", hidden);
    return () => document.removeEventListener("visibilitychange", hidden);
  }, []);
  const frameDoc = useMemo(() => !data?.html ? "" :
    '<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="' +
    policy + '"><meta name="viewport" content="width=device-width,initial-scale=1">' +
    "<style>" + frameCSS + "</style><script>(" + listenForLook.toString() + ")('" +
    sceneLook(savedPreference(lookKey)) + "');</script>" +
    "<script>const reportFrameFailure=()=>parent.postMessage({type:'learning:render-error'},'*');" +
    "addEventListener('error',reportFrameFailure);addEventListener('unhandledrejection',reportFrameFailure);" +
    "let followNarration=false;addEventListener('message',event=>{if(event.source!==parent)return;const d=event.data;if(d?.type==='learning:follow')followNarration=d.enabled===true;if(d?.type==='learning:cue'&&d.automatic&&!followNarration){event.stopImmediatePropagation();parent.postMessage({type:'learning:cue-result',ticket:d.ticket,applied:false},'*')}},{capture:true});" +
    "addEventListener('message',e=>{if(e.source===parent&&e.data?.type==='learning:cue')parent.postMessage({type:'learning:cue-start',ticket:e.data.ticket},'*')},{capture:true});" +
    "(" + watchViewport.toString() + ")();" +
    "let touching=false;addEventListener('pointerdown',event=>{if(event.isTrusted&&event.target.closest?.('canvas,svg,input[type=range]')){touching=true;parent.postMessage({type:'learning:manipulate',held:true},'*')}},{capture:true,passive:true});" +
    "for(const type of ['pointerup','pointercancel','lostpointercapture','blur'])addEventListener(type,e=>{if(touching&&(type!=='blur'||e.target===window)){touching=false;parent.postMessage({type:'learning:manipulate',held:false},'*')}},{capture:true,passive:true});" +
    "let lastInteraction=-Infinity;for(const kind of ['pointerdown','keydown','wheel','input'])addEventListener(kind,event=>{if(!event.isTrusted)return;followNarration=false;if(Date.now()-lastInteraction<120)return;lastInteraction=Date.now();parent.postMessage({type:'learning:user-control'},'*')},{capture:true,passive:true});" +
    "addEventListener('load',()=>setTimeout(()=>{if(!document.body?.innerText.trim()&&!document.body?.querySelector('canvas,svg,img,video,button,input,table'))reportFrameFailure()},5000));</script>" +
    data.html, [data?.html]);
  const [saved, setSaved] = useState([]),
    [picked, setPicked] = useState([]),
    [recording, setRecording] = useState(false),
    [available, setAvailable] = useState(false);
  const retry = useRef(null);
  const frame = useRef(null),
    values = useRef({}),
    measurements = useRef({}),
    valid = useRef(true),
    pending = useRef(null);
  useEffect(() => {
    let active = true;
    (sample ? Promise.resolve(sample) : api("artifacts/" + id))
      .then((a) => {
        if (active) {
          clearTrial();
          setError("");
          setCompareSource(false);
          setRegion(0);
          setFrameFailed(false);
          setEdited(false);
          setNotice("");
          const selection = selectedReadings(a.readings??[], readLab(sessionKey && sessionKey+":readings"));
          setPicked(selection);
          const previousTray=readLab(sessionKey && sessionKey+":tray");
          setTray(["closed","list","compare"].includes(previousTray)?previousTray:selection.length===2?"compare":"closed");
          const savedSession = readLabProgress(sessionKey, a.version ?? null);
          const adjusted = Object.fromEntries(Object.entries(savedSession?.values ?? {}).filter(([key, value]) =>
            (a.parameterKeys ?? a.preferenceKeys ?? []).includes(key) && validParameter(a.defaults, a.optionalParameters ?? {}, key, value)));
          trackView.current = savedSession?.view ?? null;
          cameraView.current = savedSession?.camera ?? null;
          sendingCue.current = null;
          setCue(restoreCue(a, lessonSteps ?? a.lesson, savedSession, ++nextTicket.current));
          setAdjusted(savedSession?.adjusted===true);
          held.current=savedSession?.adjusted===true;
          if (savedSession?.view?.time > 0 || savedSession?.camera || Object.keys(adjusted).some(key => adjusted[key] !== a.defaults[key]))
            setNotice("已恢复上次实验");
          values.current = { ...a.defaults, ...adjusted };
          measurements.current = Object.keys(adjusted).some(key => adjusted[key] !== a.defaults[key])
            ? {} : (a.initialMeasurements ?? a.measurements ?? {});
          valid.current = true;
          setAvailable(!trackView.current && canMeasure(a, values.current, measurements.current));
          setSaved(a.readings ?? []);
          setData(a);
        }
      })
      .catch((e) => active && setError(e.message));
    return () => {
      active = false;
    };
  }, [id, sample]);
  useEffect(() => {
    if (!data) return;
    let timer,
      stateTimer,
      pendingState,
      active = true;
    let pendingEpoch;
    function savePosition() {
      if (!pendingState) return;
      if(pendingEpoch===restoreEpoch.current)saveLabProgress(sessionKey,data.version,{...readLabProgress(sessionKey,data.version),...pendingState});
      if(active && held.current && pendingEpoch===restoreEpoch.current)syncCurrentReading(measurements.current, data.quantities);
      pendingState=null;
      clearTimeout(stateTimer);
      stateTimer=undefined;
    }
    function save() {
      const v = pending.current;
      if (!v) return;
      pending.current = null;
      api("artifacts/" + id + "/config", "POST", { values: v })
        .then(() => {
          if (active) setNotice("设置已记住");
        })
        .catch(() => {
          if (active) setNotice("设置暂未保存");
        });
    }
    function receive(e) {
      // A restored frame can be replaced while old messages are in flight.
      if (!frame.current || e.source !== frame.current.contentWindow) return;
      if (e.data?.type==="learning:trial-clear" && data.server==="visual"){
        if(trial.current)setEdited(true);
        clearTrial();
        return;
      }
      if (e.data?.type==="learning:coach" && data.server==="visual"){
        const {feedback:note,values:v}=e.data;
        if(!valid.current||(!held.current&&!trial.current)||!v||!note||note.kind!==trial.current?.kind||
          !(data.parameterKeys??[]).every(k=>v[k]===values.current[k])||
          ![note.finding,note.next].every(s=>typeof s==="string"&&s.length<450))return;
        const text=v=>typeof v==="string"?v.slice(0,250):"";
        setFeedback({finding:note.finding,next:note.next,goal:text(note.goal),selected:text(note.selected),
          summary:text(note.summary),verdict:text(note.verdict)});
        return;
      }
      if (e.data?.type==="learning:manipulate") {
        gestureUntil.current=e.data.held ? Infinity : performance.now()+120;
        if(e.data.held){held.current=true;pause(false);manualControl();}
        return;
      }
      if (e.data?.type==="learning:scrolled") {setAway(e.data.away===true); return;}
      if (e.data?.type==="learning:more-controls") {setMoreControls(e.data.more===true); return;}
      if (e.data?.type === "learning:practice" &&
          data.server === "visual" && ["sequence","cellMap","ecology"].includes(data.tool)) {
        setPracticing(e.data.active === true);
        if (e.data.active) { pause(false); manualControl(); }
        return;
      }
      if (e.data?.type === "learning:select-step") {
        const { locate, plotKey } = e.data;
        if (!valid.current || sendingCue.current !== null) return;
        const light=data.server==="physics" && data.quantities?.duality && !!plotKey;
        const geometry=data.server==="math" && scope?.kind==="action";
        const widget=data.server==="visual";
        const index=selectedStep(steps, scope, e.data);
        if(index<0) {
          // A custom arrangement or an omitted chapter has no matching
          // paragraph. Leave legacy index-only reports untouched.
          if(widget && manualTimeline && (e.data.clear===true || typeof plotKey==="string")) {
            clearClock();
            setPlayback("manual");
            setCue(null);
          }
          return;
        }
        // The sandbox reports its chapter both after a learner gesture and
        // when applying our own cue. Don't echo a cue back as a manual jump.
        if (widget && !manualTimeline && !held.current && locate===false) {
          setCue(current => current?.restoring && current.index === index
            ? { ...current, restoring:false, applied:true } : current);
          return;
        }
        if (geometry || widget || light) {
          if (!manualTimeline) manualControl();
          clearClock();
          // An internal chapter change can be a consequence of a trial
          // (e.g. switching to the measured area of a new cross-section).
          held.current=!!trial.current;
          setAdjusted(!!trial.current);
          setPlayback("manual");
          setCue({ index, targets:steps[index].actions, ticket: ++nextTicket.current, local:true,
            applied:true, locate:locate!==false && performance.now()>gestureUntil.current });
        }
        return;
      }
      if (e.data?.type === "learning:appearance") {
        if (["paper", "ink"].includes(e.data.theme)) savePreference(themeKey, e.data.theme);
        return;
      }
      if (e.data?.type === "learning:user-control") {
        if(data.canVerify && !sample && valid.current) {
          gesture.current ??= snapshot();
          clearTimeout(settle.current);
          settle.current=setTimeout(()=>{gesture.current=null},1500);
        }
        held.current=true;
        // Stop narration only. The embedded player owns its pointer and keyboard
        // events. Echoing a pause here can cancel play just after the click.
        pause(false);
        manualControl();
        return;
      }
      if (e.data?.type === "learning:render-error") {
        clearTrial();
        pause();
        valid.current = false;
        setTrackFocus(null);
        setFrameFailed(true);
        setAvailable(false);
        measurements.current = {};
        return;
      }
      if (e.data?.type !== "learning:config") return;
      const lastTrial=trial.current;
      trial.current=trialSnapshot(data,e.data.trial);
      if(trial.current||lastTrial)setEdited(true);
      if(data.server==="visual")setFeedback(null);
      if (e.data.valid === false) {
        clearTrial();
        valid.current = false;
        setTrackFocus(null);
        setCue(current => current && { ...current, applied:false, restoring:false, reason:"请先检查画布中的参数。" });
        measurements.current = {};
        setAvailable(false);
        setEdited(true);
        return;
      }
      const incoming = e.data.values ?? {};
      const missing = Object.keys(data.optionalParameters ?? {}).filter((key) =>
        Object.hasOwn(values.current, key) && (incoming[key] === null ||
          (e.data.replaceValues === true && !Object.hasOwn(incoming, key))));
      const entries = [
        ...new Set([
          ...(data.parameterKeys ?? data.preferenceKeys),
          ...data.preferenceKeys,
        ]),
      ]
        .map((key) => [key, incoming[key]])
        .filter(
          ([k, v]) =>
            validParameter(data.defaults, data.optionalParameters || {}, k, v),
        );
      const reported = e.data.measurements ?? {};
      const readings = (data.measurementKeys ?? Object.keys(data.measurements || {}))
        .map((key) => [key, reported[key]])
        .filter(([, value]) => Number.isFinite(value));
      const changed = entries.filter(([k, v]) => values.current[k] !== v);
      if (!valid.current && !e.data.valid && !e.data.measurements) return;
      valid.current = true;
      if (e.data.measurements || missing.length || changed.some(([k]) => data.parameterKeys?.includes(k)))
        measurements.current = Object.fromEntries(readings);
      values.current = { ...values.current, ...Object.fromEntries(changed) };
      for (const key of missing) delete values.current[key];
      if (changed.length || missing.length || readings.length) setEdited(true);
      setAvailable(canMeasure(data, values.current, measurements.current));
      if(gesture.current && changed.length) {
        clearTimeout(settle.current);
        const savedEpoch=restoreEpoch.current;
        settle.current=setTimeout(()=>{
          const start=gesture.current;
          gesture.current=null;
          if(start && active && savedEpoch===restoreEpoch.current && valid.current){
            const finish=snapshot();
            setExplored(last=>exploration(start,finish,data.quantities,last));
          }
        },400);
      } else if(!gesture.current && changed.length) setExplored(null);
      const view = e.data.trackState;
      const camera = e.data.camera;
      if (camera || view) {
        setCue(current => {
          if (!current || (!current.restoring && current.applied !== true) || scope?.kind === "widget") return current;
          const match = cueEvidence(steps?.[current.index]?.actions, scope, e.data);
          if (current.restoring) return match ? { ...current, restoring:false, applied:true } : current;
          // Trajectory changes below distinguish seeking away from an event
          // from changing a parameter that makes the event impossible.
          return match === false && scope?.kind !== "trajectory" ? null : current;
        });
      }
      if (camera && ["plot", "spatial"].includes(camera.kind)) cameraView.current = camera;
      if (view && Number.isFinite(view.time) && view.time >= 0) trackView.current = view;
      if (changed.length || missing.length || view || camera || (held.current&&readings.length)) {
        if(held.current && !manualTimeline && (changed.length||missing.length||view||trial.current))
          setAdjusted(data.server!=="visual"||!!trial.current||Object.keys(data.defaults).some(k=>data.defaults[k]!==values.current[k]));
        pendingEpoch=restoreEpoch.current;
        pendingState={values:values.current,view:trackView.current,camera:cameraView.current};
        stateTimer ??= setTimeout(savePosition,180);
      }
      if (view && Number.isFinite(view.time) && view.time >= 0) {
        const report = e.data.trajectory;
        if (Array.isArray(report?.events)) {
          const events = report.events.filter(label => typeof label === "string").slice(0, 40);
          const reason = typeof report.reason === "string" ? report.reason.slice(0, 350) : "";
          setTrajectory(old => old?.reason === reason && JSON.stringify(old.events) === JSON.stringify(events)
            ? old : { events, reason });
          setTrackFocus(view.focus?.kind === "event" && cueEvidence([view.focus], { kind:"trajectory" }, e.data)
            ? view.focus : null);
          setCue(current => {
            if (!current || current.index < 0 || current.applied !== true) return current;
            const target = steps?.[current.index]?.actions?.find(action => action.kind === "event");
            if (!target || (view.focus?.label === target.label && view.focus?.occurrence === target.occurrence)) return current;
            if (reason && events.filter(label => label === target.label).length <= target.occurrence) return current;
            return null;
          });
        }
      }
      const preferences = changed.filter(([k]) => data.preferenceKeys.includes(k));
      if (!preferences.length || sample || !auto || !data.canRemember) return;
      pending.current = { ...pending.current, ...Object.fromEntries(preferences) };
      setNotice("正在记住设置…");
      clearTimeout(timer);
      timer = setTimeout(save, 450);
    }
    window.addEventListener("message", receive);
    window.addEventListener("pagehide", savePosition);
    return () => {
      active = false;
      clearTimeout(settle.current);
      gesture.current=null;
      clearTimeout(timer);
      savePosition();
      window.removeEventListener("message", receive);
      window.removeEventListener("pagehide", savePosition);
      save();
    };
  }, [id, sample, auto, data, onEngage, sessionKey, steps, scope]);
  useEffect(() => {
    if (!data || !sessionKey || (cue && confirmedIndex < 0) || (!activeStep && !adjusted)) return;
    saveLabProgress(sessionKey, data.version, {
      ...readLabProgress(sessionKey, data.version), step:confirmedIndex, adjusted,
    });
  }, [data, sessionKey, confirmedIndex, !!activeStep, adjusted]);
  useEffect(() => {
    if (data?.id === id && sessionKey) {
      saveLab(sessionKey + ":readings", picked);
      saveLab(sessionKey + ":tray", tray);
    }
  }, [data, id, sessionKey, picked, tray]);
  function snapshot() {
    const valuesToUse = Object.fromEntries(
      (data.parameterKeys ?? data.preferenceKeys)
        .filter((k) => Object.hasOwn(values.current, k))
        .map((k) => [k, values.current[k]]),
    );
    const active=data.server==="physics" && data.quantities?.duality ? lightObservation(valuesToUse) : valuesToUse;
    return { values: active, measurements: { ...measurements.current },
      ...labViewSnapshot({view:trackView.current,camera:cameraView.current,step:confirmedIndex}) };
  }
  const restoredRequest=useRef(null);
  useEffect(()=>{
    if (!requestedStep?.reading || !loaded || data?.id!==id || !frame.current ||
        restoredRequest.current===requestedStep) return;
    restoredRequest.current=requestedStep;
    restoreReading(requestedStep.reading,true);
  },[requestedStep,loaded,data?.id,id]);
  function restoreReading(reading,fromChat=false) {
    if (!loaded || !frame.current) return;
    if(!canRestoreReading(data,reading)){
      setNotice("这条记录仅支持查看读数");
      return;
    }
    pause(false);
    manualControl();
    const restored = Object.fromEntries(Object.entries(reading.values??{}).filter(([key,value]) =>
      (data.parameterKeys??data.preferenceKeys).includes(key) && validParameter(data.defaults,data.optionalParameters??{},key,value)));
    const position=labViewSnapshot(reading);
    setCue(restoreCue(data, steps, position, ++nextTicket.current));
    const parameters={...data.defaults,...restored};
    if((fromChat || data.server==="physics") && !position.view && Number.isFinite(reading.measurements?.t))
      position.view={time:reading.measurements.t};
    // A previous animation can still report stale readings after a pause.
    // Recreate just the sandbox, starting it at the chosen snapshot.
    clearTrial();
    restoreEpoch.current++;
    setExplored(null);
    held.current=true;
    setAdjusted(true);
    syncCurrentReading(reading.measurements??{}, data.quantities);
    values.current=parameters;
    trackView.current=position.view??null;
    cameraView.current=position.camera??null;
    measurements.current={...reading.measurements};
    valid.current=true;
    setTrackFocus(null);
    setTrajectory(null);
    setFrameFailed(false);
    setPlayback("manual");
    setEdited(true);
    setLoaded(0);
    setAway(false);
    setAvailable(canMeasure(data,parameters,measurements.current));
    saveLabProgress(sessionKey,data.version,{
      values:parameters, view:trackView.current, camera:cameraView.current, step:-1, adjusted:true,
    });
    setVersion(value=>value+1);
    setNotice(fromChat?"已恢复提问时的实验参数":"已恢复这次测量的参数");
  }
  async function record() {
    if (recording || !loaded || !available || frameFailed) return;
    const reading = snapshot(),
      signature = JSON.stringify(reading);
    if (adjusted) syncCurrentReading(reading.measurements,data.quantities);
    const id =
      retry.current?.signature === signature
        ? retry.current.id
        : crypto.randomUUID();
    retry.current = { id, signature };
    setRecording(true);
    try {
      const r = await api("artifacts/" + data.id + "/readings", "POST", {
        id,
        ...reading,
      });
      setSaved((old) => (old.some((x) => x.id === r.id) ? old : [...old, r]));
      setPicked((old) =>
        old.length < 2 && !old.includes(r.id) ? [...old, r.id] : old,
      );
      retry.current = null;
      showTray(picked.length===1?"compare":"list");
      setNotice(picked.length===2?"新测量已保存，可替换 B 进行对比":"已保存这次测量");
    } catch (e) {
      setNotice(e.message);
    } finally {
      setRecording(false);
    }
  }
  const pickedReadings = picked.map(key => saved.find(reading => reading.id === key)).filter(Boolean);
  const citeLabel = picked.length ? "引用 " + (picked.length === 2 ? "A、B" : "A") + " 追问"
    : selected && !edited ? "参数已带入" : "把参数带入下一问";
  const workshop = data?.server==="visual" && data.tool==="workshop";
  const diagram = workshop || data?.server === "visual" && ["sequence","cellMap","transformer","network"].includes(data.tool);
  const structure = data?.server==="visual" && ["network","transformer"].includes(data.tool);
  function cite() {
    const readings = diagram ? [] : pickedReadings;
    const current=snapshot();
    const {panel,mode,row,head,token}=current.values;
    let figureLabel=activeStep?.title||"当前图解";
    if(workshop)figureLabel=workshopCaption(data.html,current.values,figureLabel);
    if (data.tool==="transformer") {
      if(panel===1)figureLabel=["编码自注意力","因果自注意力","交叉注意力"][mode]+" · 头 "+(head+1)+" · 第 "+(row+1)+" 行";
      else if(panel===2)figureLabel="逐词生成 · 第 "+(token+1)+" 步";
    }
    onUse({
      id,
      title: data.title,
      ...((structure||workshop) && {figureLabel}),
      quantities: data.quantities,
      ...(readings.length
        ? { values: {}, measurements: {}, readingIds: picked, readings }
        : {...current,...(trial.current&&{trial:trial.current})}),
    });
    setEdited(false);
  }
  return (
    <>
    <CanvasDivider wide={wide} onResize={() => setWide(false)} />
    <aside data-look={look} className={"canvas canvas-workbench" + (wide ? " wide" : "")} aria-label="互动面板" onPointerDownCapture={onEngage}>
      <header>
        <Box size={17} aria-hidden="true" />
        <ExperimentTitle {...{data,openPrevious,notice}}/>
        {data && <label className="look-switch" title={"画布风格 · " + looks[look]}>
          <Palette size={15} aria-hidden="true"/><span>{looks[look]}</span><ChevronDown size={12} aria-hidden="true"/>
          <select aria-label="画布风格" value={look} onChange={event => {
            const value = sceneLook(event.target.value);
            savePreference(lookKey, value);
            setLook(value);
          }}>
            {Object.entries(looks).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </select>
        </label>}
        {openNewer && <button type="button" className="canvas-newer" onClick={openNewer} aria-label="查看新版本">新版</button>}
        {onReadStep && !!steps?.length && <button type="button" className="icon canvas-read-lesson"
          title="查看对应讲解" aria-label="查看对应讲解" onClick={() => onReadStep(Math.max(activeIndex,0))}><BookOpenText/></button>}
        {data?.sourceDocument &&
          <button type="button" className="icon source-compare" aria-pressed={compareSource} title="原图对照" aria-label="原图对照"
            onClick={() => setCompareSource(!compareSource)}><FileImage/><span>原图</span></button>}
        {(away || moreControls) && <button type="button" className="icon canvas-jump"
          title={away?"回到图形":"定位下方控件"} aria-label={away?"回到图形":"定位下方控件"} onClick={locateControls}>
          {away?<LocateFixed/>:<SlidersHorizontal/>}<span>{away?"图形":"控件"}</span></button>}
        {!sample && data?.id && <BookmarkFigure key={data.id} id={data.id} initial={data.saved} notify={setNotice} />}
        {data && <button
          title="重新载入"
          aria-label="重新载入"
          className="icon"
          onClick={() => {
            pause();
            clearTrial();
            setLoaded(0);
            setFrameFailed(false);
            measurements.current = edited
              ? {}
              : (data.initialMeasurements ?? data.measurements ?? {});
            valid.current = true;
            setAvailable(canMeasure(data, values.current, measurements.current));
            setAway(false);
            setTrackFocus(null);
            setTrajectory(null);
            sendingCue.current = null;
            setCue(restoreCue(data, steps, { step:confirmedIndex, camera:cameraView.current }, ++nextTicket.current));
            setVersion(v => v + 1);
          }}
        >
          <RotateCcw />
        </button>}
        <button
          className="icon canvas-wide"
          onClick={() => setWide(!wide)}
          title={wide ? "还原画布" : "展开画布"}
          aria-label={wide ? "还原画布" : "展开画布"}
        >
          {wide ? <Minimize2 /> : <Maximize2 />}
        </button>
        <button className="icon" aria-label="关闭画布" title="关闭画布" onClick={close}>
          <PanelRightClose />
        </button>
      </header>
      {data ? (
        <>
          {!manualTimeline && <CanvasLesson adjusted={adjusted} currentReading={currentReading} feedback={adjusted&&!following?feedback:null} steps={steps} active={confirmedIndex} jump={manualJump} following={following} changeMode={changeMode} unavailable={unavailable}
            canFollow={!!onReadStep}
            unavailableSteps={unavailableSteps} reason={focusReason || trajectory?.reason} practicing={practicing}
            preparing={preparingLesson} playback={playback} play={play} pause={pause} />}
          {!steps?.length && trajectory?.reason && <p role="status" className="lab-notice">{trajectory.reason}</p>}
          {data.canVerify&&!sample&&data.id===id&&<LabCheck key={id} data={data} explored={explored}
            snapshot={snapshot} restore={restoreReading} ready={!!loaded&&!frameFailed}/>}
          <div className={"experiment-stage" + (compareSource ? " comparing" : "")}>
          {compareSource && data.sourceDocument && (
            <figure>
              <figcaption>{data.sourceDocument.name} · 第 {data.sourceDocument.selection?.pages?.[region] ?? data.sourceDocument.page} 页
                {data.sourceDocument.selection?.pages?.length > 1 && (
                  <select aria-label="切换原图选区" value={region} onChange={(e) => setRegion(Number(e.target.value))}>
                    {data.sourceDocument.selection.pages.map((page, i) =>
                      <option key={i} value={i}>选区 {i + 1} · 第 {page} 页</option>)}
                  </select>
                )}
              </figcaption>
              <img alt={data.source?.figure || "题目原图"} src={"/api/materials/" + encodeURIComponent(data.sourceDocument.id) +
                (data.sourceDocument.selection?.pages?.length ?
                  "/questions/" + encodeURIComponent(data.sourceDocument.selection.id) + "/regions/" + region :
                  "/page/" + data.sourceDocument.page)} />
            </figure>
          )}
          <iframe
            key={version}
            ref={frame}
            title={data.title}
            sandbox="allow-scripts"
            referrerPolicy="no-referrer"
            srcDoc={frameDoc}
            onLoad={() => {
              gestureUntil.current=0;
              setPracticing(false);
              frame.current?.contentWindow?.postMessage(
                { type: "learning:init", values: values.current, view: trackView.current, camera: cameraView.current,
                  ...(activeStep&&{step:activeIndex}),
                  theme: savedPreference(themeKey) ?? "paper", reduceMotion: document.documentElement.dataset.reduceMotion === "true" }, "*",
              );
              setLoaded(count => count + 1);
            }}
          />
          </div>
          {frameFailed && (
            <p role="alert" className="lab-notice">
              实验显示遇到问题，可以重新载入。已保存的测量仍可引用。
            </p>
          )}
          {onUse && !sample && (structure||workshop) && (
            <div className="figure-question">
              {selected && !edited ? <span>已附在输入框，直接提问即可</span> : data.tool==="transformer"
                ? <a href="https://arxiv.org/pdf/1706.03762#page=3" target="_blank" rel="noopener noreferrer">Transformer 原论文 · 图 1 ↗</a>
                : workshop ? <span>可引用当前进度和选中对象</span>
                : <span>可引用当前模块与图中读数</span>}
              <button type="button" className="chip" disabled={frameFailed || !loaded} onClick={cite}>
                <CornerDownLeft size={14}/>{selected ? "更新引用" : "追问这一步"}
              </button>
            </div>
          )}
          {onUse && !sample && !diagram && (
            <div className="lab-readings">
              <Measurements data={data} saved={saved} readings={pickedReadings} panel={tray}
                changePanel={showTray} changeSelection={setPicked}
                restore={loaded&&!frameFailed?restoreReading:null}/>
              <div className="reading-actions">
                <button
                  type="button"
                  className="chip"
                  title="记录这次测量"
                  aria-label={recording ? "保存中…" : "记录这次测量"}
                  disabled={frameFailed || !loaded || !available || recording}
                  onClick={record}
                >
                  <Camera size={14}/><span className="full-reading">{recording ? "保存中…" : "记录这次测量"}</span>
                </button>
                {(picked.length > 0 || (loaded && available && !frameFailed)) && (
                  <button type="button" className="chip" aria-label={citeLabel} title={citeLabel} onClick={cite}>
                    <CornerDownLeft size={14} />
                    <span className="full-reading">{citeLabel}</span>
                    <span className="compact-reading">{!picked.length && selected && !edited ? "已带入" : "追问"}</span>
                  </button>
                )}
              </div>
            </div>
          )}
        </>
      ) : (
        <p className="quiet">{error || "正在打开画布…"}</p>
      )}
    </aside>
    </>
  );
}
