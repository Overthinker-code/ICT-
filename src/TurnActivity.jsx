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
  Pause,
  Search,
  Wrench,
} from "lucide-react";

import Answer from "./AnswerView.jsx";
const empty = [];
const phaseLabels = {
  planning: "正在组织可视化讲解",
  guiding: "正在为图中步骤写讲解",
  interpreting: "正在结合问题核对和补充解释",
  preparing: "正在准备资料",
  sourceReview: "正在读原图并核对速度曲线",
  building: "正在按题设搭建实验",
  repairing: "正在核对并修正实验参数",
  explaining: "画布已就绪，正在整理推导",
  recovering: "正在用已有资料补写讲解",
  waiting: "等待模型响应",
  synthesizing: "正在整理已读资料",
  reasoning: "正在分析问题",
  writing: "正在写讲解",
  working: "正在处理工具结果",
};
const statusLabels = {
  running: "进行中",
  done: "完成",
  cached: "已复用",
  failed: "未完成",
  skipped: "已跳过",
  interrupted: "已停止",
};
const effortLabels = { none: "关闭", low: "低", high: "高", max: "最高" };

function elapsed(milliseconds) {
  if (milliseconds === undefined) return "";
  if (milliseconds < 1000) return milliseconds + " ms";
  const seconds = Math.floor(milliseconds / 1000);
  if (seconds < 60) return seconds + " 秒";
  return Math.floor(seconds / 60) + " 分 " + (seconds % 60) + " 秒";
}

function Clock({ since, lastData }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  const age = now - (lastData || since);
  return (
    <time aria-hidden="true">
      {now - since >= 1000 ? elapsed(now - since) : null}
      {lastData !== undefined && age >= 27000 && " · 等待新数据"}
    </time>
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
  if (tool.server === "visual") return "正在"+label;
  if (label.startsWith("正在")) return label;
  return /^(?:检索|搜索|查询|读取|查阅|生成|绘制|计算|创建|核对|整理|打开|分析)/.test(
    label,
  )
    ? "正在" + label
    : "正在使用 · " + label;
}

function kindIcon(tool) {
  if (tool.server === "whatif.literature" || tool.name === "search_passages")
    return Search;
  if (tool.server === "whatif.library") return FileText;
  return tool.details?.artifact || tool.view ? Box : Wrench;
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

function ToolEvidence({ result, openSource }) {
  if (!result) return null;
  return (
    <>
      {result.summary && <p>{result.summary}</p>}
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
          {result.papers.map((paper) => (
            <a
              key={paper.key || paper.doi || paper.url}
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

function ToolRow({ tool, disclosure, openSource, openArtifact, featured }) {
  const [open, toggle] = useDisclosure(disclosure);
  const status = tool.status || "done",
    running = status === "running";
  const Icon = kindIcon(tool),
    label = actionLabel(tool);
  const result = tool.details,
    message = tool.progress?.message;
  const details = !!(
    tool.input ||
    result?.summary ||
    result?.sources?.length ||
    result?.papers?.length ||
    result?.artifact ||
    message
  );
  const hasArtifact = result?.artifact && result.artifact !== featured;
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
          {tool.input &&
            tool.input !== label &&
            !label.includes(tool.input) &&
            !open && <span className="turn-tool-preview"> {tool.input}</span>}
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
          {tool.input && <p>{tool.input}</p>}
          {running && message && <p>{message}</p>}
          <ToolEvidence result={result} openSource={openSource} />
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

function resultSummary(tools) {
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
  if (artifacts.size)
    labels.push(
      artifacts.size === 1
        ? "互动实验已就绪"
        : artifacts.size + " 个实验已就绪",
    );
  if (!labels.length) {
    const done = tools.filter((t) => !t.status || t.status === "done");
    if (done.length === 1) labels.push("已完成 · " + actionLabel(done[0]));
    else if (done.length) labels.push("已完成 " + done.length + " 项操作");
  }
  for (const [status, word] of [
    ["cached", "复用"],
    ["failed", "失败"],
    ["skipped", "跳过"],
    ["interrupted", "停止"],
  ]) {
    const count = tools.filter((t) => t.status === status).length;
    if (count) labels.push(count + " 项" + word);
  }
  return labels.join(" · ") || "工具记录";
}

const ToolGroup = memo(function ToolGroup({
  disclosure,
  tools,
  currentArtifact,
  openSource,
  openArtifact,
  active,
}) {
  const [open, toggle] = useDisclosure(disclosure);
  const inFlight = active ? tools.filter((t) => t.status === "running") : empty;
  const running = inFlight.at(-1);
  const latestArtifact = tools.findLast((t) => t.details?.artifact)?.details;
  const artifact = latestArtifact?.artifact;
  const duration = activeDuration(tools);
  const failure = tools.some((t) => t.status === "failed");
  const stopped = tools.some(
    (t) => t.status === "interrupted" || t.status === "skipped",
  );
  const cached = tools.every((t) => t.status === "cached");
  const Icon = running
    ? kindIcon(running)
    : failure
      ? CircleAlert
      : stopped
        ? Pause
        : cached
          ? CopyCheck
          : ListChecks;
  const summary = running ? liveLabel(running) :
    latestArtifact?.artifactTitle && !failure && !stopped
      ? "已绘制 · "+latestArtifact.artifactTitle : resultSummary(tools);
  const single = tools.length === 1 ? tools[0] : null;
  const progress = progressOf(running);
  const context =
    running?.progress?.message ||
    (!open && running?.input && !summary.includes(running.input)
      ? running.input
      : "");
  return (
    <section
      className="turn-tools"
      data-open={open}
      data-active={!!running}
      data-attention={failure}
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
          <span className="turn-group-label" title={summary}>
            {summary}
          </span>
          {inFlight.length > 1 && <small>{inFlight.length} 项进行中</small>}
          {progress && (
            <small className="turn-progress-current">
              {progress.value}/{progress.total}
            </small>
          )}
          {running?.started ? (
            <Clock since={running.started} />
          ) : (
            duration >= 1000 && (
              <time title="工具执行用时">{elapsed(duration)}</time>
            )
          )}
          <ChevronRight size={13} className="turn-chevron" aria-hidden="true" />
        </button>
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
      {running && (
        <div className="turn-live-detail">
          {(running.progress?.preview || running.progress?.chapters?.length>0) ? (
            <div className="figure-build" role="status">
              {running.progress.preview && <p>{running.progress.preview}</p>}
              <ol>{running.progress.chapters.map(label=><li key={label}>{label}</li>)}</ol>
            </div>
          ) : context && (
            <span key={running.id + context} title={context}>
              {context}
            </span>
          )}
          {progress && (
            <progress
              aria-label={summary}
              value={progress.value}
              max={progress.total}
            />
          )}
        </div>
      )}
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
                {single.server === "whatif.library"
                  ? "课题资料"
                  : single.server === "whatif.literature"
                    ? "公开文献"
                    : single.server==="visual" ? "教学图解" : "工具中心"}{" "}
                · {statusLabels[single.status] || "已完成"}
              </small>
              {single.input && <p>{single.input}</p>}
              <ToolEvidence result={single.details} openSource={openSource} />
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
                {...{ openSource, openArtifact }}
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

export function RunTimeline({
  run,
  turn,
  showSource,
  citations,
  openSource,
  openArtifact,
  currentArtifact,
  onContinue,
  recover,
  reconnecting,
}) {
  const active = run.status === "running" && !turn?.outcome;
  const phase = turn?.phase || "preparing";
  const parts = turn?.parts || empty;
  const liveRefs = useMemo(() => {
    const refs = new Map(
      (turn?.sources || empty).map((source) => [source.key, source]),
    );
    for (const source of citations || empty) refs.set(source.key, source);
    return [...refs.values()];
  }, [turn?.sources, citations]);
  const wording = reconnecting
    ? "正在恢复生成进度"
    : phase === "reasoning" && turn?.figurePhase
      ? phaseLabels[turn.figurePhase]
    : phase === "reasoning" && turn?.coverage
      ? "正在分析已读资料"
      : phaseLabels[phase] || phaseLabels.working;
  const runningTool =
    active &&
    parts
      .flatMap((part) => part.tools || empty)
      .findLast((tool) => tool.status === "running");
  const stopped = turn?.outcome || run.status;
  const reason = turn?.reason || run.reason;
  return (
    <div className="run-timeline">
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
            currentArtifact={currentArtifact}
            {...{ openSource, openArtifact }}
          />
        ) : (
          <Prose
            key={part.id}
            part={part}
            showSource={showSource}
            streaming={active && !part.complete && phase === "writing" && parts.at(-1) === part}
            citations={liveRefs}
            openSource={openSource}
          />
        ),
      )}
      {active && (
        <div
          className={
            "turn-status" + (runningTool && !reconnecting ? " sr-only" : "")
          }
          role="status"
        >
          <span className="turn-pulse" aria-hidden="true" />
          <span>
            {runningTool && !reconnecting ? liveLabel(runningTool) : wording}
          </span>
          {run.effort && run.effort !== "none" && !runningTool && turn?.figurePhase!=="guiding" && (
            <small>{effortLabels[run.effort]}强度</small>
          )}
          <Clock
            since={turn?.since || run.created}
            lastData={
              !reconnecting &&
              ["building", "repairing", "explaining", "recovering", "waiting", "reasoning", "synthesizing"].includes(phase)
                ? turn?.progress || turn?.since || run.created
                : undefined
            }
          />
        </div>
      )}
      {!active && reason && (
        <div className="turn-outcome" data-outcome={stopped}>
          {stopped === "stopped" ? (
            <Pause size={15} />
          ) : (
            <CircleAlert size={15} />
          )}
          <span>{reason}</span>
          {recover && run.canContinue && (
            <div className="turn-outcome-actions">
              <button type="button" onClick={() => onContinue(run, run.effort)}>
                用已有资料继续
              </button>
              {run.effort === "max" && (
                <button type="button" onClick={() => onContinue(run, "high")}>
                  用高强度整理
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
