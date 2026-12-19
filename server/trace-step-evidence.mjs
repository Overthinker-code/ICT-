import { binaryDetail, intervalText, readyIntervals, scheduleDetail, sliceText } from "../labs/trace-steps-model.mjs";
import { tableDetail } from "../labs/trace-dp.mjs";

// The shared cursor is replay state. The specialized steps view hides the
// generic metrics strip and only mounts a range input for long timelines.
// Keep the authoring controls intact for validation of saved experiments.
function interaction(model, cursor) {
  const { source: s, total, runs } = model;
  const buttons = total > 1
    ? [runs ? "依次播放" : "逐步播放", "回到开始", "上一步", "下一步", "看结果"]
    : [];
  buttons.push("重置实验");
  const slider = total > 9 ? (runs ? "全部进度" : "回放位置") : null;
  const common = { frames: total, cursor, buttons, slider };
  if (s.kind === "knapsack") {
    return {
      ...common,
      select: "点选表中的物品和容量格，逆序与正序同时定位。黄色为来源，红色为差异。",
      ...(model.final.first && { jump: "首次分歧" }),
      visible: "两种顺序处理完每件物品后的整行。下方显示当前容量的两条更新算式，装不下时说明沿用上一行。",
    };
  }
  if (s.kind === "border") {
    return {
      ...common,
      select: "点选任意方格。蓝格与白格各自从 1 编号，尚未数到的格子显示圆点。",
      visible: "虚线标出横竖重合。图下显示整图蓝白总数和算式，状态句报告按行数到所选格的累计数。painted 和 cross 是颜色、虚线的内部编码，界面没有 0/1 数值栏。",
    };
  }
  if (s.kind === "binary") {
    return {
      ...common,
      ...(runs && { targets: runs.map(({source, start}) => ({button:"目标 "+source.target, start})) }),
      select: (runs ? "点目标按钮从完整区间重查，回到开始和看结果只作用于当前目标。" : "") +
        "点下方比较表的行可定位该步。",
      visible: "格内为值、下方为下标。lo、hi 是边界，mid 为本轮中点，比较表显示下一区间。结束时只读返回位置，末后格无元素。",
    };
  }
  return {
    ...common,
    select: "点甘特图色块定位到该段结束，点任务行查看等待时间算式。",
    visible: "图上有时刻、已完成数、就绪队列。任务表显示到达、所需、已运行、剩余、完成、等待。总运行和空闲可按时间段求和。",
  };
}

function visibleValues(model, cursor) {
  const { read } = model.frame({cursor});
  const { kind } = model.source;
  // Flags and queue lengths are derivable from the diagram but not numeric
  // readouts. The full internal frame remains available to checkStepsFrame.
  const hidden = new Set({
    border: ["painted", "cross"], binary: ["query", "width", "done"],
    roundrobin: ["busy", "idle", "ready"], knapsack: [],
  }[kind]);
  return Object.fromEntries(Object.entries(read)
    .filter(([key]) => !hidden.has(key))
    .map(([key,value]) => [key, {...model.quantities[key], value}]));
}

const nextSpan = (s, f) => intervalText(s, {lo:f.nextLo, hi:f.nextHi});
function searchStep(model, f) {
  const run = model.runs?.[f.query-1] ?? model;
  const s = run.source;
  const target = model.runs ? "目标 "+s.target+"，" : "";
  if (f.done) return target+binaryDetail(s, f, run.final);
  return target + intervalText(s, f) + " 取中点 ⌊("+f.lo+" + "+f.hi+") / 2⌋ = "+f.mid+"，值为 "+f.value+"。"+
    binaryDetail(s, f, run.final) + (f.move==="hit" ? "" : "下一区间 "+nextSpan(s,f)+"。");
}

function binaryEvidence(model, cursor) {
  const { source: s, final, total } = model;
  const observations = Array.from({length:total}, (_,i) => {
    const {read,...f} = model.frame({cursor:i+1});
    return {
      ...f, ...(s.targets && {target:read.target}), interval:intervalText(s,f),
      ...(!f.done && f.move!=="hit" && {nextInterval:nextSpan(s,f)}),
    };
  });
  const answer = (model.runs ?? [{source:s,start:1,total,final}]).map(run => {
    const rows = observations.slice(run.start-1,run.start-1+run.total);
    const mid = rows.filter(f=>!f.done).map(f=>f.mid);
    const sequence = rows.filter((f,i)=>!i || f.interval!==rows[i-1].interval).map(f=>f.interval);
    const lead = mid.length ? "依次检查下标 "+mid.join("、")+"，区间 "+sequence.join(" → ")+"。" : "空数组不读取中点。";
    return "目标 "+run.source.target+"，"+lead+binaryDetail(run.source,rows.at(-1),run.final);
  }).join("\n");
  const desc = s.order==="desc";
  const method = s.op==="lower"
    ? "找首个 "+(desc?"≤":"≥")+" 目标的下标，等于目标时继续收紧右界。"
    : s.op==="upper"
      ? "找首个 "+(desc?"<":">")+" 目标的下标，等于目标时排除中点和左侧，右移左界。"
      : "命中即停，未命中时位置为 null。";
  const law = (model.runs ? "切换目标时从完整区间重新开始，每个目标单独计数。" : "") +
    (desc?"数组按降序排列。":"数组按升序排列。")+method+
    (s.interval==="closed"?"闭区间，lo > hi 时为空。":"左闭右开，hi 不包含在区间内，lo = hi 时为空。")+
    "中点向下取整。边界查找允许返回数组末尾之后的位置，不能将该位置当下标读取。";
  return {source:s,initial:observations[cursor-1],observations,final,answer,law};
}

function bagStep(model, frame) {
  const {source:s,final} = model;
  const r = frame.read;
  const [name,,v] = s.items[r.row-1];
  const start = name+" 后，容量 "+r.capacity+s.unit+"。";
  const previous = final.once[r.row-1][r.capacity];
  const previousAlt = final.forward[r.row-1][r.capacity];
  if (r.origin===undefined) {
    return start+"装不下这件物品，两法分别沿用上一行，逆序 "+r.once+"，正序 "+r.forward+"。";
  }
  const values = "逆序读上一行 dp["+r.origin+"]，max("+previous+", "+r.prior+" + "+v+") = "+r.once+
    "。正序读本行 dp["+r.origin+"]，max("+previousAlt+", "+r.current+" + "+v+") = "+r.forward+"。";
  if (r.once===r.forward) return start+values;
  // A lasting error and a newly duplicated item need different explanations.
  // In a tie the older value can still be retained, so do not claim that a
  // repeat of this item was necessary just because its source was updated.
  if (previousAlt===r.forward)
    return start+values+"正序仍可保留原有的 "+previousAlt+"，差异从上一行延续。";
  if (r.current>final.forward[r.row-1][r.origin])
    return start+values+"来源格已在本轮增大，又加 "+name+" 会重复选取同一件物品。";
  return start+values+"正序的来源格已从上一行带入偏大的值。";
}

function bagEvidence(model,cursor) {
  const {source:s,final} = model;
  const rows = [];
  const examples = new Set();
  let count=0;
  for(const [i,[name]] of s.items.entries()) {
    const capacities=[];
    for(let c=0;c<=s.capacity;c++) {
      if (final.once[i+1][c]===final.forward[i+1][c])continue;
      capacities.push(c);
    }
    count+=capacities.length;
    rows.push({name,capacities});
    if (capacities.length) examples.add(i*(s.capacity+1)+capacities[0]+1);
  }
  // Rows give a complete difference index. A small set of actual cells
  // carries the worked equations, without copying both matrices into prose.
  if (final.best!==final.unbounded)examples.add(model.total);
  const equations = [...examples].map(c=>({cursor:c,detail:bagStep(model,model.frame({cursor:c}))}));
  const differences={count,rows,equations};
  const first=final.first;
  const firstText = first ? "第一次分歧在 "+first.name+"、容量 "+first.capacity+s.unit+
    "。两表共有 "+count+" 个位置不同。" : "本例两种顺序的各行恰好相同。";
  const summary = rows.map(({name,capacities},index)=> {
    if (!capacities.length)return name+" 行全部相同";
    if (capacities.length>4)return name+" 行有 "+capacities.length+" 格不同";
    return name+" 行差异（容量，逆序，正序）"+capacities.map(j=>{
      const i=index+1;
      return "("+j+", "+final.once[i][j]+", "+final.forward[i][j]+")";
    }).join("、");
  }).join("。")+"。";
  const answer = firstText+(first?summary:"")+"最大价值 "+final.best+
    "，一种最优方案为"+(final.chosen.join("、")||"不选物品")+"。正序末格为 "+final.unbounded+"。";
  const law = "容量表示上限。final.once 与 final.forward 分别为逆序和正序处理完每件后的整行，第 0 行全零。"+
    "每轮逆序保证 dp[j−w] 仍取上一轮值。differences.rows 按物品给出全部差异容量，首次发生后差异可能延续，也可能消失。";
  return {source:s,initial:model.frame({cursor}),final,answer,law,differences};
}

function borderEvidence(model,cursor) {
  const {source:s,final}=model;
  const [rows,cols]=s.shape,t=s.thickness;
  const h=Math.max(0,rows-2*t),w=Math.max(0,cols-2*t);
  // A band can occupy a whole dimension. Count distinct horizontal and
  // vertical cells first so even a one-row grid is never doubled vertically.
  const horizontal=(rows-h)*cols, vertical=(cols-w)*rows;
  const answer="横边带 "+(rows-h)+" × "+cols+" = "+horizontal+" 格，竖边带 "+(cols-w)+" × "+rows+" = "+vertical+
    " 格，重合 "+final.overlap+" 格。蓝色 "+horizontal+" + "+vertical+" − "+final.overlap+" = "+final.blue+
    " 格，白色 "+w+" × "+h+" = "+final.white+" 格，合计 "+cols+" × "+rows+" = "+final.total+" 格。";
  const law="从左上起按行数，先横着走完一行。颜色分别编号，重合格只计一次。图下蓝白总数不随选择改变，状态句报告数到当前格时的累计数。";
  const examples = new Set([1,cols,(rows-1)*cols+1,rows*cols]);
  if (w)examples.add(t+1);
  if (h)examples.add(t*cols+1);
  if (w && h)examples.add(t*cols+t+1);
  const observations = [...examples].sort((a,b)=>a-b).map(c=>{
    const f=model.frame({cursor:c}), r=f.read;
    return {cursor:c,row:r.row,column:r.column,mark:(r.painted?"蓝色 "+r.blue:"白色 "+r.white)+(r.cross?"，虚线重合":""),
      blue:r.blue,white:r.white};
  });
  return {source:s,initial:model.frame({cursor}),observations,final,answer,law};
}

function arrivalText(s, slice) {
  return slice.arrivals.map(name=>name+" 在 "+s.jobs.find(([id])=>name===id)[2]+s.unit).join("、");
}
function queueStep(model,f) {
  const s=model.source, e=f.slice;
  if (!e || !e.job) return scheduleDetail(s,f);
  const incoming=e.arrivals.length ? arrivalText(s,e)+" 到达并按次序入队。" : "";
  const finish=e.finished ? (e.duration<s.quantum?"提前完成，不转交剩余时间片。":"完成。")
    : incoming ? "未完成，在新到任务之后回队。" : "未完成，回到队尾。";
  const queue=e.after.length ? "此时队列 "+e.after.join(" → ")+"。" : "";
  return sliceText(e)+s.unit+"，"+incoming+e.job+finish+queue;
}

function handoffs(model) {
  const {source:s,slices}=model;
  const transitions=[];
  for(const [i,e] of slices.entries()) {
    if (!e.job || !e.finished || e.duration>=s.quantum)continue;
    const next=slices[i+1];
    if (!next?.job)continue;
    const start=sliceText(e)+s.unit+" 提前完成，"+next.job+" 从 "+next.start+s.unit+
      " 起获得新的 "+s.quantum+s.unit+" 时间片，实际运行到 "+next.end+s.unit+"。";
    const entry={cursor:i+2,actual:start};
    // A local conditional only. The prefix up to dispatch is unchanged.
    // Preserve all arrivals through the nominal end, even those that would
    // have arrived after the actual short slice. Do not invent a new burst.
    const end=(Math.round(e.start*1000)+Math.round(s.quantum*1000))/1000;
    const arrivals=s.jobs.filter(([, ,a])=>a>e.start && a<=end).sort((a,b)=>a[2]-b[2]);
    if (arrivals.some(([, ,a])=>a>e.end)) {
      entry.ifStillRunning={
        condition:e.job+" 若用满本片到 "+end+s.unit+" 仍未结束，仅作该时刻的假设对照，非画布实际时间线。",
        end,arrivals:arrivals.map(([name,,at])=>[name,at]),
        queue:[...e.before.slice(1),...arrivals.map(([name])=>name),e.job],
      };
    }
    transitions.push(entry);
  }
  return transitions;
}

function scheduleEvidence(model,cursor) {
  const {source:s,final,slices,total}=model;
  const all=Array.from({length:total},(_,i)=>{
    const {cursor,time,queue,slice}=model.frame({cursor:i+1});
    return {cursor,time,queue,slice};
  });
  const waiting=final.rows.map(row=>{
    const spans=readyIntervals(slices,row);
    if(spans.reduce((n,t)=>n+Math.round(t.duration*1000),0)!==Math.round(row.wait*1000))
      throw new Error("就绪区间与周转时间复算不一致。");
    return {job:row.name,intervals:spans.map(t=>[t.from,t.to]),wait:row.wait};
  });
  const waits=final.rows.map(r=>r.name+" 等待 "+r.finish+" − "+r.arrival+" − "+r.burst+" = "+r.wait+s.unit).join("，");
  const totalWait=final.rows.reduce((sum,r)=>sum+Math.round(r.wait*1000),0)/1000;
  const average=totalWait+" ÷ "+final.rows.length;
  const display = Number(final.meanWait.toPrecision(12));
  const averageText = "平均等待 "+average+
    (display===final.meanWait?" = ":" ≈ ")+display+s.unit+"。";
  const transitions=handoffs(model);
  const intervals=slices.length<=16 ? slices.map(sliceText).join("，")+"。" : "";
  const answer=intervals+waits+"。"+averageText;
  const arrivals=slices.flatMap((e,i)=>e.arrivals.length ? [{cursor:i+2,detail:queueStep(model,model.frame({cursor:i+2}))}] : []);
  const observations=total<=24 ? all : all.map(({cursor,time,slice})=>({cursor,time,job:slice?.job??null}));
  const initial={...all[cursor-1],rows:model.frame({cursor}).rows};
  const law="单核、无阻塞、无切换耗时。新到任务按到达时刻排在队尾，同刻按输入次序，片尾到达排在旧任务回队之前。"+
    "每次出队重新分配完整时间片。等待为周转减运行，响应为首次开始减到达。按 waiting 中的左闭右开区间列出各任务实际等待段，不计入自身运行时间。假设队列不能当作实际结果。";
  return {source:s,initial,observations,final,answer,law,arrivals,waiting,transitions,averageText};
}

export function stepGuidance(model,frame) {
  switch(model.source.kind) {
    case "binary": return searchStep(model,frame);
    case "roundrobin": return queueStep(model,frame);
    case "knapsack": return bagStep(model,frame);
    case "border": return tableDetail(model.source,frame,model.final);
  }
}

function opening(model,evidence,cursor) {
  const f=model.frame({cursor});
  const lead=stepGuidance(model,f);
  if(model.source.kind==="knapsack") {
    const count=evidence.differences.count;
    if (!count) return lead+"本例整张表的两种填法恰好相同。";
    const first=model.final.first;
    return lead+"两表共有 "+count+" 个差异格，"+(first.cursor===cursor?"这里是首次分歧。":
      "首次出现在 "+first.name+"、容量 "+first.capacity+model.source.unit+"。");
  }
  if(model.source.kind==="border")return lead+"蓝格、白格各自编号，虚线标出的重合格只计一次。";
  if(model.source.kind==="binary") {
    const first=model.runs?.[0], second=model.runs?.[1];
    return lead+(second?"可点「目标 "+(f.query===1?second:first).source.target+"」从完整区间重新查找。":"");
  }
  if(cursor===model.total)
    return "全部任务在 "+model.final.time+model.source.unit+" 完成。"+evidence.averageText+(evidence.transitions[0]?.actual??"");
  return lead;
}

export function stepPresentation(model,cursor) {
  const ui=interaction(model,cursor);
  const evidence=({knapsack:bagEvidence, border:borderEvidence, roundrobin:scheduleEvidence, binary:binaryEvidence})[model.source.kind](model,cursor);
  evidence.interaction=ui;
  const controls=ui.slider ? [{...model.controls[0],label:ui.slider}] : [];
  return {evidence,opening:opening(model,evidence,cursor),controls,values:visibleValues(model,cursor)};
}

// A long schedule exposes only a few navigable stops. Matching the nth
// paragraph to the nth stop skips real slices and can jump to a later run
// of the same job. Attach links only to independently timed dispatches.
export function scheduleNarration(view) {
  const { evidence, stage, type } = view?.verified ?? {};
  if (view?.server !== "visual" || type !== "traceScene" ||
      evidence?.source?.kind !== "roundrobin" || !view.canvasCues?.length) return;
  const frames = evidence.observations;
  if (!Array.isArray(frames) || stage?.landmarks?.length !== view.canvasCues.length) return;
  const plain = text => text.normalize("NFKC").replace(/\\(?:left|right)|[\s$*]/g, "");
  const cues = new Map(), labels = new Set(), links = new Set();
  for (const [i, { marker, label }] of view.canvasCues.entries()) {
    links.add(marker.trim());
    labels.add(plain(label));
    const cursor = stage.landmarks[i], at = frames[cursor - 1], prev = frames[cursor - 2];
    if (!prev || at?.cursor !== cursor || prev.cursor !== cursor - 1 || at.time <= prev.time) continue;
    // Compact evidence for long runs stores the job without the slice object.
    const job = at.slice?.job ?? at.job;
    if (job) cues.set(prev.time + "/" + at.time, { marker, job: plain(job) });
  }
  const names = evidence.source.jobs.map(([name]) => plain(name)).sort((a, b) => b.length - a.length);
  // Normalization can merge distinct identifiers. Never guess between them.
  if (new Set(names).size !== names.length || names.some(name => !/^[\p{L}\p{N}_.-]{1,48}$/u.test(name))) return;
  const alternatives = names.map(name => name.replaceAll(".", "\\.")).join("|");
  const jobs = new RegExp("(?<![\\w.])(?:" + alternatives + ")(?![\\w.])", "gu");
  const units = { 秒: "s", 毫秒: "ms", 分钟: "min", 微秒: "μs", us: "μs" };
  const unit = plain(evidence.source.unit);
  return {
    note: " 每个要讲的运行片段另起一行，写明任务名及运行区间 [起点,终点)，等待区间另述。画布按实际运行区间自动联动，勿自行添加看图链接或另列时间标签。",
    bind(text) {
      if (!text) return text;
      let fenced = false;
      const used = new Set();
      return text.split("\n").flatMap(line => {
        if (/^\s*(?:~{3}|`{3})/.test(line)) { fenced = !fenced; return [line]; }
        if (fenced || /^\s*\|/.test(line)) return [line];
        const prefix = /^\s*(?:(?:\d+[.)]|[-+*]|#{1,6})\s+)?/.exec(line)[0];
        let body = line.slice(prefix.length);
        const link = /^\*{0,2}(\[看图\]\(#canvas(?:-[a-z0-9-]{1,75})?\))/.exec(body)?.[1];
        if (link && (links.has(link) || link === "[看图](#canvas)")) {
          body = body.replace(link, "").trimStart();
          if (!plain(body) || labels.has(plain(body))) return [];
        }
        const prose = plain(body);
        const range = /[[(](\d+(?:\.\d+)?),(\d+(?:\.\d+)?)[)\]]|(?<![\d.])(\d+(?:\.\d+)?)[–—~至-](\d+(?:\.\d+)?)(?![\d.])/.exec(prose);
        const cue = range && cues.get(Number(range[1] ?? range[3]) + "/" + Number(range[2] ?? range[4]));
        if (!cue || used.has(cue.marker)) return [prefix + body];
        const before = prose.slice(0, range.index);
        const after = prose.slice(range.index + range[0].length);
        const stated = /^(毫秒|微秒|秒|分钟|ms|μs|us|min|s)(?![a-z])/i.exec(after)?.[1];
        if (stated && unit && (units[stated] ?? stated) !== (units[unit] ?? unit)) return [prefix + body];
        const context = before + " " + after.slice(stated?.length ?? 0).split(/[。;,]/)[0];
        const mentioned = new Set(context.match(jobs));
        if (!/运行|执行|出队|占用|调度|跑完|用满/.test(context) ||
            /等待|假设|如果|假如|并未|没有|不是/.test(context) ||
            mentioned.size !== 1 || !mentioned.has(cue.job)) return [prefix + body];
        used.add(cue.marker);
        return [prefix + cue.marker + body];
      }).join("\n").trim();
    },
  };
}
