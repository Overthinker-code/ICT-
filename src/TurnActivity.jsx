import React, { memo, useEffect, useMemo, useState } from "react";
import {
  ArrowUpRight,
  Box,
  Check,
  ChevronRight,
  CopyCheck,
  ListChecks,
  CircleAlert,
  FileText,
  Layers3,
  LoaderCircle,
  Orbit,
  PanelsTopLeft,
  Pause,
  RefreshCw,
  ScanLine,
  Search,
  Sigma,
  Wrench,
} from "lucide-react";

import RunReceipt from "./RunReceipt.jsx";
import Answer from "./AnswerView.jsx";
import { turnActivity } from "../shared/turn-state.mjs";
const empty = [];
const phaseLabels = {
  planning: "正在构思图解",
  guiding: "正在写分步讲解",
  interpreting: "正在补充讲解",
  supplement: "正在补充讲解",
  supplementRetry: "补充讲解暂时中断，正在重连",
  preparing: "正在准备",
  sourceReview: "正在核对原图读数",
  building: "正在按题设建模",
  repairing: "正在修正实验参数",
  explaining: "正在整理推导",
  recovering: "正在接着写讲解",
  waiting: "正在等待回复",
  synthesizing: "正在整理已读资料",
  reasoning: "正在分析问题",
  writing: "正在写讲解",
  working: "正在处理工具结果",
  linking: "正在关联讲解和画布",
  finishing: "正在收尾",
};
const statusLabels = {
  running: "进行中",
  done: "完成",
  cached: "已复用",
  failed: "未完成",
  skipped: "已跳过",
  interrupted: "已停止",
};
function elapsed(milliseconds) {
  if (!Number.isFinite(milliseconds) || milliseconds < 0) return "";
  if (milliseconds < 1000) return Math.round(milliseconds) + " ms";
  const seconds = Math.floor(milliseconds / 1000);
  if (seconds < 60) return seconds + " 秒";
  return Math.floor(seconds / 60) + " 分 " + (seconds % 60) + " 秒";
}

// One clock for the whole turn. The model and individual tools have their
// own timers, which may restart several times before the answer is complete.
function Clock({ since, lastData, modelUpdate, reconnecting }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  const duration = now - since;
  const silence = now - (lastData ?? since);
  if (!Number.isFinite(duration) || duration < 1000) return null;
  return (
    <span className="turn-clock" role="timer" aria-live="off">
      <time title="本轮累计用时">已用 {elapsed(duration)}</time>
      {!reconnecting && silence >= 12000 ?
        <span className="turn-idle">{duration - silence < 1000 ? "尚未收到新进度" : "上次更新在 "+elapsed(silence)+"前"}</span>
        : !reconnecting && duration>=8000 && !!modelUpdate && now-modelUpdate<8000 &&
          <span key={modelUpdate} className="turn-update">模型仍在响应</span>}
    </span>
  );
}

function readDisclosure(id) {
  try {
    return sessionStorage.getItem(id) === "1";
  } catch {
    return false;
  }
}
function saveDisclosure(id, value) {
  try {
    sessionStorage.setItem(id, value ? "1" : "0");
  } catch {}
}

function useDisclosure(key) {
  const [open, setOpen] = useState(() => readDisclosure(key));
  function toggle() {
    const next = !open;
    saveDisclosure(key, next);
    setOpen(next);
  }
  return [open, toggle];
}

function actionLabel(tool) {
  const label = tool.label || tool.name || "调用工具";
  if (tool.server?.startsWith("whatif.")) return label;
  return label.split(/[。；\n]/, 1)[0] || label;
}

function liveLabel(tool) {
  const label = actionLabel(tool);
  if (label.startsWith("正在")) return label;
  if (["visual","physics","math"].includes(tool.server) || tool.server?.startsWith("whatif."))
    return "正在" + label;
  return /^(?:检索|搜索|查询|读取|查阅|生成|绘制|计算|创建|核对|整理|打开|分析)/.test(label)
    ? "正在" + label : "正在使用 · " + label;
}

function kindIcon(tool) {
  if (tool.server === "whatif.literature" || tool.name === "search_passages")
    return Search;
  if (tool.server === "whatif.library") return FileText;
  if (tool.server === "math") return Sigma;
  if (tool.server === "physics") return Orbit;
  if (tool.server === "visual") return PanelsTopLeft;
  return tool.details?.artifact || tool.view ? Box : Wrench;
}

const serverLabels = {
  "whatif.library":"课题资料", "whatif.literature":"公开文献", "whatif.practice":"练习核验",
  math:"数学实验", physics:"物理实验", visual:"教学图解",
};

function distinctInput(tool) {
  const input=tool.input?.trim?.();
  return input && !actionLabel(tool).includes(input) ? input : "";
}

function toolTimes(tool) {
  const end =
    tool.at ??
    (Number.isFinite(tool.started) && Number.isFinite(tool.duration)
      ? tool.started + tool.duration
      : undefined);
  const start =
    tool.started ??
    (Number.isFinite(end) && Number.isFinite(tool.duration)
      ? end - tool.duration
      : undefined);
  return [start, end];
}

// Count overlapping activity once and exclude time waiting for the next model step.
function activeDuration(tools) {
  if (tools.length === 1 && Number.isFinite(tools[0].duration))
    return tools[0].duration;
  const spans = tools
    .map(toolTimes)
    .filter(
      ([start, end]) =>
        Number.isFinite(start) && Number.isFinite(end) && end >= start,
    )
    .sort((a, b) => a[0] - b[0]);
  if (!spans.length) return undefined;
  let total = 0,
    last = 0;
  for (const [start, end] of spans) {
    total += Math.max(0, end - Math.max(start, last));
    last = Math.max(last, end);
  }
  return total;
}

function ToolEvidence({ result, openSource, repeated }) {
  if (!result) return null;
  return (
    <>
      {result.summary && result.summary!==repeated && <p>{result.summary}</p>}
      {!result.summary &&
        (result.papers?.length === 0 || result.sources?.length === 0) && (
          <p>没有找到匹配的资料。</p>
        )}
      {!!result.sources?.length && (
        <div className="turn-evidence">
          {result.sources.map((source, i) => (
            <button
              type="button"
              key={source.key || i}
              title={source.excerpt}
              onClick={() => openSource(source)}
            >
              <FileText size={13} />
              {source.name} · 第 {source.page} 页
            </button>
          ))}
        </div>
      )}
      {!!result.papers?.length && (
        <div className="turn-evidence turn-papers">
          {result.papers.map((paper,i) => (
            <a
              key={paper.key || paper.doi || paper.url || i}
              href={paper.url}
              target="_blank"
              rel="noreferrer"
              title={paper.venue}
            >
              {paper.title}
              {paper.year && " · " + paper.year}
              <ArrowUpRight size={13} />
            </a>
          ))}
        </div>
      )}
    </>
  );
}

function progressOf(tool) {
  const { value, total } = tool?.progress || {};
  return Number.isFinite(total) && total > 0 && Number.isFinite(value)
    ? { value: Math.max(0, Math.min(value, total)), total }
    : null;
}

function ToolRow({ tool, disclosure, openSource, openArtifact, featured, currentArtifact }) {
  const [open, toggle] = useDisclosure(disclosure);
  const status = tool.status || "done",
    running = status === "running";
  const Icon = kindIcon(tool),
    label = actionLabel(tool);
  const result = tool.details, input = distinctInput(tool);
  const hasArtifact = result?.artifact && result.artifact !== featured && result.artifact !== currentArtifact;
  const details = !!(
    input || hasArtifact || (result?.summary && result.summary !== label) ||
    result?.sources || result?.papers
  );
  const Header = details ? "button" : "div";
  const reported =
    tool.duration ??
    (Number.isFinite(tool.started) && Number.isFinite(tool.at)
      ? tool.at - tool.started
      : undefined);
  return (
    <li className="turn-tool" data-status={status}>
      <Header
        className="turn-tool-line"
        {...(details
          ? {
              type: "button",
              "aria-expanded": open,
              "aria-controls": disclosure,
              onClick: toggle,
            }
          : {})}
      >
        <Icon size={14} aria-hidden="true" />
        <span className="turn-tool-name">
          {label}
          {input && !open && <span className="turn-tool-preview"> {input}</span>}
        </span>
        <small>
          {running ? (
            <LoaderCircle size={12} className="turn-spin" />
          ) : status === "done" ? (
            <Check size={12} />
          ) : null}
          <span className={status === "done" ? "sr-only" : undefined}>
            {statusLabels[status] || "已记录"}
          </span>
          {!running && reported > 0 && <time>{elapsed(reported)}</time>}
          {details && <ChevronRight size={12} className="turn-row-chevron" />}
        </small>
      </Header>
      {details && (
        <div id={disclosure} className="turn-tool-body" hidden={!open}>
          {input && <p>{input}</p>}
          <ToolEvidence result={result} openSource={openSource} repeated={label} />
          {hasArtifact && (
            <button
              type="button"
              className="turn-artifact"
              onClick={() => openArtifact(result.artifact)}
            >
              <Box size={13} />
              打开实验
            </button>
          )}
        </div>
      )}
    </li>
  );
}

function resultSummary(tools, figureLabel) {
  const pages = new Set(),
    papers = new Set(),
    artifacts = new Set();
  for (const tool of tools) {
    for (const s of tool.details?.sources || empty)
      pages.add(JSON.stringify([s.id || s.name, s.page]));
    for (const p of tool.details?.papers || empty)
      papers.add(p.doi || p.url || p.key || p.title);
    if (tool.details?.artifact) artifacts.add(tool.details.artifact);
  }
  const labels = [];
  if (pages.size) labels.push("已查阅 " + pages.size + " 页资料");
  if (papers.size) labels.push("找到 " + papers.size + " 篇文献");
  if (artifacts.size) labels.push(artifacts.size===1 ? figureLabel : artifacts.size+" 个图解已生成");
  if (!labels.length) {
    const done = tools.filter((t) => !t.status || t.status === "done");
    if (done.length && tools.length===1) labels.push("已完成 · " + actionLabel(done[0]));
    else if (done.length) labels.push(done.length+" 项完成");
    else if (tools.length===1) return actionLabel(tools[0])+" · "+(statusLabels[tools[0].status]||"已记录");
  }
  for (const [status, word] of [
    ["cached", "复用"],
    ["failed", "未完成"],
    ["skipped", "跳过"],
    ["interrupted", "停止"],
  ]) {
    const count = tools.filter((t) => t.status === status).length;
    if (count) labels.push(count + " 项" + word);
  }
  return labels.join(" · ") || "工具记录";
}

function ToolProgress({ tool, label, open }) {
  const { preview, message, chapters }=tool.progress ?? {};
  const names=Array.isArray(chapters)?[...new Set(chapters.filter(Boolean))]:empty;
  const progress=progressOf(tool);
  const context=preview || message || (!open && distinctInput(tool));
  const detail=context && !label.includes(context) ? context : "";
  if (!detail && !names.length && !progress) return null;
  return (
    <div className="turn-live-detail">
      {detail && <p key={detail} className={preview ? "turn-preview" : undefined}>{detail}</p>}
      {!!names.length && (
        <ol className="figure-build" aria-label="图解草稿">
          {names.map(name=><li key={name}>{name}</li>)}
        </ol>
      )}
      {progress && (
        <div className="turn-progress-current">
          <progress aria-label={label} value={progress.value} max={progress.total}/>
          <span>{progress.value} / {progress.total}</span>
        </div>
      )}
    </div>
  );
}

const ToolGroup = memo(function ToolGroup({
  disclosure,
  tools,
  currentArtifact,
  openSource,
  openArtifact,
  active,
  liveSince,
  lastData,
  reconnecting,
  guides,
  modelUpdate,
}) {
  const [open, toggle] = useDisclosure(disclosure);
  const inFlight = active ? tools.filter((t) => t.status === "running") : empty;
  const running = inFlight.at(-1);
  const latestArtifact = tools.findLast((t) => t.details?.artifact)?.details;
  const artifact = latestArtifact?.artifact;
  const duration = !running && activeDuration(tools);
  const failure = tools.some((t) => t.status === "failed");
  const stopped = tools.some(
    (t) => t.status === "interrupted" || t.status === "skipped",
  );
  const cached = tools.every((t) => t.status === "cached");
  const showing = artifact && artifact === currentArtifact;
  const ready = active && showing && !running;
  const Icon = ready ? Check : running
    ? kindIcon(running)
    : failure
      ? CircleAlert
      : stopped
        ? Pause
        : cached
          ? CopyCheck
          : artifact ? Check : ListChecks;
  const figureLabel = ready ? "画布已就绪，可以先操作" :
    latestArtifact?.artifactTitle ? "已绘制 · "+latestArtifact.artifactTitle : "图解已生成";
  const summary = running ? reconnecting ? actionLabel(running) : liveLabel(running) : resultSummary(tools,figureLabel);
  const single = tools.length === 1 ? tools[0] : null;
  const steps=guides?.[artifact]?.steps ?? empty;
  const ownClock=!!running && !reconnecting && Number.isFinite(liveSince);
  const input=single && distinctInput(single);
  return (
    <section
      className="turn-tools"
      data-open={open}
      data-active={!!running && !reconnecting}
      data-ready={!!ready}
      data-attention={failure && !ready && !running}
    >
      <div className="turn-group-heading">
        <button
          type="button"
          className="turn-group-toggle"
          aria-expanded={open}
          aria-controls={disclosure}
          onClick={toggle}
        >
          <span className="turn-tool-glyph">
            <Icon size={15} aria-hidden="true" />
          </span>
          <span className="turn-group-label" role={running || ready ? "status" : undefined}
            title={ready ? latestArtifact.artifactTitle : summary}>
            {summary}
          </span>
          {inFlight.length > 1 && <small>{inFlight.length} 项进行中</small>}
          {ready && steps.length>0 && <small>{steps.length} 个观察点</small>}
          <ChevronRight size={13} className="turn-chevron" aria-hidden="true" />
        </button>
        {ownClock && <Clock since={liveSince} lastData={lastData} modelUpdate={modelUpdate}/>}
        {!active && duration>=1000 && <time title="工具执行用时">工具用时 {elapsed(duration)}</time>}
        {artifact && artifact !== currentArtifact && (
          <button
            type="button"
            className="turn-quick-open"
            title={latestArtifact?.artifactTitle}
            onClick={() => openArtifact(artifact)}
          >
            <Box size={13} />
            打开实验
            <ArrowUpRight size={12} />
          </button>
        )}
      </div>
      {running && <ToolProgress tool={running} label={summary} open={open}/>}
      <div
        className="turn-group-fold"
        id={disclosure}
        inert={!open}
        aria-hidden={!open}
      >
        {single ? (
          <div className="turn-single-detail">
            <div>
              <small>
                {Object.hasOwn(serverLabels,single.server)?serverLabels[single.server]:"工具中心"}{" "}
                · {statusLabels[single.status] || "已完成"}
                {duration>0 && (active || duration<1000) && " · 工具用时 "+elapsed(duration)}
              </small>
              {input && input !== single.progress?.message && <p>{input}</p>}
              <ToolEvidence result={single.details} openSource={openSource} repeated={actionLabel(single)} />
            </div>
          </div>
        ) : (
          <ul>
            {tools.map((tool, i) => (
              <ToolRow
                key={tool.id || i}
                disclosure={disclosure + "-call-" + (tool.id || i)}
                tool={tool}
                featured={artifact}
                {...{ openSource, openArtifact, currentArtifact }}
              />
            ))}
          </ul>
        )}
      </div>
    </section>
  );
});

const Prose = memo(function Prose({
  part,
  streaming,
  citations,
  openSource,
  showSource,
}) {
  return (
    <div className="turn-prose" data-turn-part={part.id} data-writing={streaming}>
      <Answer
        text={part.text}
        showSource={showSource}
        streaming={streaming}
        citations={citations}
        openSource={openSource}
      />
    </div>
  );
});

function activityLabel({phase,step,guide,figure,hasText},coverage) {
  if (step) return "正在讲解图中第 "+step+" 步";
  if (phase==="reasoning" && coverage) return "正在分析已读资料";
  if (phase==="synthesizing" && !coverage) return "正在整理讲解";
  if (phase==="working" && figure && guide?.pending) return phaseLabels.linking;
  if (phase==="interpreting" && !hasText) return "正在整理讲解";
  if (phase==="reasoning" && figure) return hasText?"正在补充讲解":"正在整理图解";
  return phaseLabels[phase] || phaseLabels.working;
}

function FlowMark() {
  return <svg className="turn-flow" width="19" height="19" viewBox="0 0 20 20"
    fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden="true">
    <path d="M3 13L6 7"/><path d="M7.5 15L12.5 5"/><path d="M14 13L17 7"/>
  </svg>;
}

function SourceGrid({grid}) {
  const {front,right,top}=grid;
  if (![front,right].every(a=>Array.isArray(a)&&a.length>0&&a.length<=6&&a.every(n=>Number.isInteger(n)&&n>=0&&n<=12)) ||
      !Array.isArray(top)||top.length!==right.length||!top.every(row=>Array.isArray(row)&&row.length===front.length))return null;
  const view=values=>Array.from({length:Math.max(...values)},(_,i)=>values.map(n=>n>=Math.max(...values)-i));
  const panels=[["正视图",view(front)],["右视图",view(right)],["俯视图",[...top].reverse()]];
  const rows=Math.max(...panels.map(([,cells])=>cells.length));
  return (
    <div className="source-grid" aria-hidden="true">
      {panels.map(([name,cells])=>(
        <div key={name}>
          <svg viewBox={`0 0 ${Math.max(4,front.length,right.length)*10+2} ${rows*10+2}`} height={Math.min(88, rows*15+5)}>
            {cells.map((row,i)=>row.map((cell,j)=>cell?
              <rect key={i+"-"+j} x={1+(Math.max(4,front.length,right.length)-row.length)*5+j*10}
                y={1+(rows-cells.length+i)*10} width="10" height="10" />:null))}
          </svg>
          <span>{name}</span>
        </div>
      ))}
    </div>
  );
}

function SourceReading({source,openSource,onCorrect}){
  const {observations}=source;
  return (
    <section className="source-reading" aria-label="读图依据">
      <details>
        <summary>
          <ScanLine size={16} aria-hidden="true" />
          <strong>读图依据</strong><span>{source.grid?"已逐格核对":observations.length+" 条"}</span>
          <ChevronRight size={14} aria-hidden="true"/>
        </summary>
        {source.grid && <SourceGrid grid={source.grid} />}
        <ol>
          {observations.map((fact,i)=>(
            <li key={i}>
              <span>{fact}</span>
              {onCorrect && <button type="button" onClick={()=>onCorrect(source,fact)}
                aria-label={"更正第 "+(i+1)+" 条读数"}>更正</button>}
            </li>
          ))}
        </ol>
      </details>
      <button type="button" className="compare-source" onClick={()=>openSource(source)}>核对原图<ArrowUpRight size={13} aria-hidden="true"/></button>
    </section>
  );
}

export function RunTimeline({
  run,
  turn,
  showSource,
  citations,
  openSource,
  openArtifact,
  currentArtifact,
  onCorrect,
  onContinue,
  recover,
  reconnecting,
}) {
  const active = run.status === "running" && !turn?.outcome;
  const parts = turn?.parts || empty;
  const liveRefs = useMemo(() => {
    const refs = new Map(
      (turn?.sources || empty).map((source) => [source.key, source]),
    );
    for (const source of citations || empty) refs.set(source.key, source);
    return [...refs.values()];
  }, [turn?.sources, citations]);
  const work = active ? turnActivity(turn) : null;
  const runningTool = work?.running;
  const lastData = turn?.lastEventAt ?? (turn?.progress || turn?.since);
  const wording = !active ? "" : reconnecting ? "正在恢复连接" :
    runningTool ? liveLabel(runningTool) : activityLabel(work,turn?.coverage);
  const stopped = turn?.outcome || run.status;
  const reason = turn?.reason || run.reason || ({
    stopped:"已停止生成", interrupted:"生成已中断", failed:"这次生成未完成", partial:"讲解尚未写完",
  })[stopped];
  return (
    <div className="run-timeline">
      {turn?.sources?.filter(source=>source.observations?.length).map(source=>
        <SourceReading key={source.key} source={source} openSource={openSource} onCorrect={onCorrect} />)}
      {turn?.coverage && (
        <div className="turn-coverage">
          <Layers3 size={14} aria-hidden="true" />
          预读摘录 · {turn.coverage.covered}/{turn.coverage.total} 页
        </div>
      )}
      {parts.map((part) =>
        part.kind === "tools" ? (
          <ToolGroup
            key={part.id}
            disclosure={run.id + "-" + part.id}
            tools={part.tools}
            active={active}
            liveSince={runningTool && part.tools.includes(runningTool) ? run.created : undefined}
            lastData={runningTool ? lastData : undefined}
            reconnecting={reconnecting}
            guides={turn?.canvasGuides}
            modelUpdate={runningTool && turn?.progress}
            currentArtifact={currentArtifact}
            {...{ openSource, openArtifact }}
          />
        ) : !part.text ? null : (
          <Prose
            key={part.id}
            part={part}
            showSource={showSource}
            streaming={active && !reconnecting && !part.complete && turn?.phase === "writing" && parts.at(-1) === part}
            citations={liveRefs}
            openSource={openSource}
          />
        ),
      )}
      {active && (!runningTool || reconnecting) && (
        <div className="turn-status" data-phase={reconnecting?"reconnecting":work.phase}>
          {reconnecting ? <RefreshCw size={15} className="turn-spin" aria-hidden="true"/> : <FlowMark/>}
          <span className="turn-wording" role="status"><span key={wording}>{wording}</span></span>
          <Clock since={run.created} lastData={lastData} reconnecting={reconnecting}
            modelUpdate={turn?.phase!=="writing" && turn?.progress}/>
        </div>
      )}
      {!active && turn?.receipt && <RunReceipt receipt={turn.receipt} usage={run.usage} />}
      {!active && reason && (
        <div className="turn-outcome" data-outcome={stopped} role="status">
          {stopped === "stopped" ? (
            <Pause size={15} />
          ) : (
            <CircleAlert size={15} />
          )}
          <span>{reason}</span>
          {recover && run.canContinue && (
            <div className="turn-outcome-actions">
              <button type="button" onClick={() => onContinue(run, run.effort)}>
                {turn?.sources?.length || parts.some(part=>part.text || part.tools?.some(t=>t.details?.artifact)) ? "继续讲解" : "再试一次"}
              </button>
              {run.effort === "max" && (
                <button type="button" onClick={() => onContinue(run, "high")}>
                  切到高强度继续
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
export default function TurnActivity({ tools, id, openSource, openArtifact }) {
  if (!tools?.length) return null;
  return (
    <ToolGroup
      disclosure={"history-" + id}
      {...{ tools, openSource, openArtifact }}
    />
  );
}
