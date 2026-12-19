import { element } from "./lab-dom.mjs";
import {
  intervalText,
  predicateText,
  binaryDetail,
  scheduleDetail,
  readyIntervals,
  sliceText,
} from "./trace-steps-model.mjs";
import { stepStyles } from "./trace-steps-style.mjs";
import { tableDetail } from "./trace-dp.mjs";

function add(host, cls, text, tag = "div") {
  const n = element(tag, text, cls);
  host.append(n);
  return n;
}
function action(host, cls, label, text, key, run) {
  const btn = add(host, cls, text, "button");
  btn.type = "button";
  btn.dataset.focus = key;
  btn.setAttribute("aria-label", label);
  btn.onclick = run;
  return btn;
}
const pressed = (node, picked) => node.setAttribute("aria-pressed", String(picked));
const show = (x) => (x == null ? "—" : String(x));
const head = (panel, title, legend, counter) => {
  const bar = add(panel, "st-head"),
    name = add(bar, "");
  add(name, "", title, "strong");
  add(name, "st-sub", legend);
  add(bar, "st-pill", counter);
};
const cells = (row, values, bold = -1) =>
  values.forEach((x, i) => add(row, "", show(x), i === bold ? "b" : "span"));
function searchBoard(panel, model, f, go) {
  if (model.runs) {
    const group = add(panel, "st-targets");
    group.setAttribute("role", "group");
    group.setAttribute("aria-label", "选择查找目标");
    add(group, "", "切换目标", "span");
    for (const [i, run] of model.runs.entries()) {
      const label = "目标 " + run.source.target;
      const button = action(group, "st-target", label + "，从完整区间开始",
        label, "target" + i, () => go(run.start));
      pressed(button, i + 1 === f.query);
    }
    const run = model.runs[f.query - 1];
    const local = { ...run, frame: ({ cursor }) => model.frame({ cursor: run.start + cursor - 1 }) };
    return searchBoard(panel, local, { ...f, cursor: f.step }, cursor => go(run.start + cursor - 1));
  }
  const { source: s, final, total } = model;
  const closed = s.interval === "closed",
    n = s.items.length,
    limit = n + s.base;
  const bound = s.op !== "equal";
  const mode = closed ? "闭区间" : "左闭右开";
  const counter = f.done
    ? "已结束 · " + final.comparisons + " 次比较"
    : "第 " + f.cursor + " / " + final.comparisons + " 次比较";
  head(
    panel,
    "二分查找 · " + predicateText(s),
    (s.order === "desc" ? "降序" : "升序") + "　·　下标从 " + s.base + " 起　·　" + mode + "　·　中点向下取整",
    counter,
  );
  const board = add(panel, "st-board");
  const line = add(board, "st-key");
  add(line, "", "当前区间　" + intervalText(s, f), "b");
  add(
    line,
    "st-sub",
    !f.done ? "区间内 " + f.read.width + " 项" : f.read.width ? "已命中目标" : "区间为空，不再读取中点",
  );
  const scroll = add(board, "st-scroll");
  const ruler = add(scroll, "st-ruler");
  const indices = Array.from({ length: n }, (_, i) => s.base + i);
  if (f.hi < s.base) indices.unshift(s.base - 1);
  if (!closed || f.lo === limit) indices.push(limit);
  const compact = scroll.clientWidth < 460;
  const longest = s.items.reduce((max, x) => Math.max(max, String(x).length), 1);
  ruler.style.minWidth =
    indices.length * Math.max(compact ? 41 : 58, Math.min(172, longest * 10 + 17)) + "px";
  ruler.style.maxWidth = Math.max(240, indices.length * 136) + "px";
  ruler.style.margin = "auto";
  for (const i of indices) {
    const sentinel = i === limit || i < s.base,
      selected = f.done && final.position === i,
      excluded = i < f.lo || i >= f.hi + Number(closed);
    const card = add(ruler, "st-cell");
    card.dataset.index = String(i);
    const pins = add(card, "st-bound");
    if (i === f.lo) add(pins, "st-left", "lo", "span");
    if (i === f.hi) add(pins, "st-right", "hi", "span");
    let styles = "st-card";
    if (sentinel) styles += " st-gap";
    if (selected) styles += " st-answer";
    else if (f.mid === i) styles += " st-mid";
    else if (excluded && !sentinel) styles += bound && i >= f.lo ? " st-good" : " st-gone";
    const box = add(card, styles);
    add(box, "", sentinel ? (i === limit ? "末后" : "之前") : s.items[i - s.base], "b");
    add(box, "", String(i), "small");
    const mark = add(
      card,
      "st-midtext" + (selected ? " st-result" : ""),
      selected ? "返回" : f.mid === i ? "↑ mid" : "",
    );
    if (selected || f.mid === i) mark.dataset.active = "";
  }
  const note = add(board, "st-note");
  add(note, "", "上方是边界，格内是值，下方小字是下标。", "span");
  const convention =
    f.done && f.read.width === 0
      ? closed
        ? "lo > hi，搜索结束。"
        : "lo = hi，搜索结束。"
      : closed
        ? "右端点包含在区间内。"
        : "右端点不在区间内。";
  add(note, "", convention, "span");
  const work = add(panel, "st-work");
  if (f.done) {
    const result =
      final.position === null
        ? "未命中"
        : final.index === null
          ? "返回 " + final.position + "，没有符合条件的元素"
          : "返回下标 " + final.index + "　·　a[" + final.index + "] = " + final.item;
    add(work, "", result, "strong");
    if (final.index !== null && bound) {
      const prev =
        final.index > s.base
          ? "前一个值 " + s.items[final.index - s.base - 1] + " 不满足条件，"
          : "它就是数组的第一项，";
      add(work, "st-sub", prev + "所以这是第一个满足条件的位置。");
    } else add(work, "st-sub", binaryDetail(s, f, final));
  } else {
    add(
      work,
      "st-formula",
      "mid = ⌊(" + f.lo + " + " + f.hi + ") / 2⌋ = " + f.mid + "　·　a[" + f.mid + "] = " + f.value,
      "strong",
    );
    add(work, "st-sub", binaryDetail(s, f, final).split("。").slice(1).join("。"));
  }
  const history = add(panel, "st-sheet st-search");
  cells(add(history, "st-headings"), ["轮次", "查找区间", "mid", "比较", "更新", "下一区间"]);
  for (let cursor = 1; cursor <= total; cursor++) {
    const row = model.frame({ cursor }),
      future = cursor > f.cursor;
    const button = action(
      history,
      "st-line" + (future ? " st-later" : ""),
      row.done ? "定位结束状态" : "回看第 " + cursor + " 次比较",
      undefined,
      "history" + cursor,
      () => go(cursor),
    );
    pressed(button, f.cursor === cursor);
    const update =
      row.move === "hit" ? "相等即停" : row.move === "lo" ? "lo ← " + row.nextLo : "hi ← " + row.nextHi;
    const symbol = opSymbol(row.value, s.target);
    const values = future
      ? [row.done ? "结束" : cursor, "—", "—", "—", "—", "—"]
      : row.done
        ? [
            "结束",
            intervalText(s, row),
            "—",
            "—",
            final.position === null ? "未命中" : "返回 " + final.position,
            "—",
          ]
        : [
            cursor,
            intervalText(s, row),
            row.mid,
            row.value + " " + symbol + " " + s.target,
            update,
            row.move === "hit" ? "—" : intervalText(s, { lo: row.nextLo, hi: row.nextHi }),
          ];
    cells(button, values, 4);
  }
  if (!n) return "原数组没有元素，比较次数为 0。";
  if (f.done && final.position === limit) return "末后位置可以作为插入位置，但这里没有可读取的数组元素。";
  if (bound && !s.items.includes(s.target)) return "边界查找不要求目标值恰好出现在数组中。";
  return s.op === "lower"
    ? "相等只能证明当前位置符合条件。继续向左检查，才能确定它是不是第一个。"
    : s.op === "upper"
      ? "只有严格" + (s.order === "desc" ? "小于" : "大于") + "目标的值才符合条件。遇到相等的值，左边界也要右移。"
      : "相等即停只保证命中，不保证命中第一次出现的位置。";
}
function opSymbol(a, b) {
  return a === b ? "=" : a > b ? ">" : "<";
}

const colors = [
  "#0e786b",
  "#345e9f",
  "#a4551a",
  "#784f97",
  "#9c4267",
  "#31748b",
  "#6f6a1e",
  "#8c493a",
  "#4e6687",
  "#376348",
];
const idle = "#73838a";
const pct = (v) => 100 * v + "%";
function jobColor(el, color) {
  el.style.setProperty("--job", color);
  return el;
}
function timing(panel, model, f, go, pick, active) {
  const { source: s, final, slices } = model;
  const { unit } = s;
  const colorsByJob = new Map(s.jobs.map(([name], i) => [name, colors[i]]));
  const color = (name) => colorsByJob.get(name) ?? idle;
  const total = final.time;
  const board = add(panel, "st-board");
  const key = add(board, "st-key");
  add(key, "", "运行时间线" + (unit ? "　/　" + unit : ""), "b");
  add(key, "st-sub", "实色运行　斜纹等待" + (f.time < total ? "　浅色后续" : ""));
  const scroll = add(board, "st-scroll");
  const scale = add(scroll, "st-scale");
  const narrow = scroll.clientWidth < 450;
  const minWidth = Math.min(3800, (narrow ? 48 : 76) + slices.length * (narrow ? 38 : 55));
  scale.style.minWidth = minWidth + "px";
  const track = (title, cls = "", name = null) => {
    const row = add(scale, "st-track " + cls);
    if (name === null) add(row, "st-name", title);
    else {
      const btn = action(row, "st-name", "查看 " + name + " 的等待明细", name, "track" + name, () =>
        pick(name),
      );
      jobColor(btn, color(name));
      pressed(btn, name === active);
    }
    return add(row, "st-strip");
  };
  const axis = track("时刻", "st-axis");
  const width = Math.max(1, axis.clientWidth);
  const px = (t) => (t * width) / total;
  const stamp = (t, anchor = false) => {
    const label = add(axis, "st-tick" + (anchor ? " st-anchor" : ""), String(t), "span");
    label.style.left = pct(t / total);
    if (t === 0) label.style.transform = "none";
    if (t === total) label.style.transform = "translateX(-100%)";
  };
  const boundaries = [0, ...slices.map((e) => e.end)];
  // Prioritize endpoints and the current boundary over optional ticks.
  const used = [];
  for (const t of new Set([0, total, f.time, ...boundaries])) {
    const size = String(t).length * 7.5 + 6;
    const a = px(t) - (t === 0 ? 0 : t === total ? size : size / 2),
      b = a + size;
    if (t !== 0 && t !== total && (a < 0 || b > width || used.some(([l, r]) => l < b + 3 && r > a - 3)))
      continue;
    used.push([a, b]);
    stamp(t, f.time === t);
  }
  const cpu = track("CPU", "st-cpu");
  const place = (node, start, end) => {
    node.style.left = pct(start / total);
    node.style.width = pct((end - start) / total);
  };
  let short = false;
  for (const [i, e] of slices.entries()) {
    const name = e.job ?? "空闲",
      future = i + 2 > f.cursor;
    const room = px(e.end) - px(e.start);
    const fits = room >= Math.max(20, Array.from(name).length * 13 + 10);
    if (!fits || room < 27) short = true;
    const title = sliceText(e) + unit;
    const btn = action(
      cpu,
      "st-slice" + (future ? " st-future" : ""),
      "回放 " + title,
      fits ? name : "",
      "slice" + i,
      () => go(i + 2),
    );
    btn.title = title;
    jobColor(btn, color(e.job));
    place(btn, e.start, e.end);
    pressed(btn, i + 2 === f.cursor);
  }
  for (const row of final.rows) {
    const trackRow = track(row.name, "", row.name);
    // Paint only the actual ready intervals. In particular, a translucent
    // future execution block must not also show the stripes for waiting.
    for (const { from, to } of readyIntervals(slices, row)) {
      if (from < f.time) place(add(trackRow, "st-wait"), from, Math.min(to, f.time));
      if (to > f.time) place(add(trackRow, "st-wait st-future"), Math.max(f.time, from), to);
    }
    for (const e of slices)
      if (e.job === row.name) {
        const block = add(trackRow, "st-running" + (e.end > f.time ? " st-future" : ""));
        block.title = sliceText(e) + unit;
        jobColor(block, color(e.job));
        place(block, e.start, e.end);
      }
  }
  const cursor = add(scale, "st-now");
  cursor.style.left = axis.offsetLeft + Math.min(px(f.time), width - 1.5) + "px";
  cursor.dataset.active = "";
  if (short) {
    const details = add(board, "st-more", undefined, "details");
    add(details, "", "查看各段准确起止时刻", "summary");
    const ledger = add(details, "st-ledger");
    slices.forEach((e, i) => {
      const btn = action(ledger, "", "定位 " + sliceText(e), sliceText(e), "duration" + i, () => go(i + 2));
      pressed(btn, i + 2 === f.cursor);
    });
  }
  const queue = add(board, "st-queue");
  add(queue, "", "就绪队列", "span");
  if (!f.queue.length)
    add(queue, "st-sub", f.read.completed === s.jobs.length ? "全部完成" : "暂无任务", "span");
  f.queue.forEach((name, i) => {
    if (i) add(queue, "st-sub", "→", "span");
    jobColor(add(queue, "", name, "b"), color(name));
  });
  if (f.queue.length) add(queue, "st-sub", "队首先运行", "span");
}
function scheduleBoard(panel, model, f, go, pick, active) {
  const { source: s, final } = model;
  const unit = s.unit ? " " + s.unit : "";
  head(
    panel,
    "时间片轮转 · 每次 " + s.quantum + unit,
    "单核　·　不计切换耗时　·　点选色块回放",
    "t = " + f.time + unit + "　·　已完成 " + f.read.completed + " / " + s.jobs.length,
  );
  timing(panel, model, f, go, pick, active);
  const table = add(panel, "st-sheet st-schedule");
  cells(add(table, "st-headings"), ["任务", "到达", "所需", "已运行", "剩余", "完成", "等待"]);
  f.rows.forEach((row, i) => {
    const btn = action(table, "st-line", "查看任务 " + row.name + " 的计算", undefined, "row" + i, () =>
      pick(row.name),
    );
    jobColor(btn, colors[i]);
    pressed(btn, active === row.name);
    cells(btn, [row.name, row.arrival, row.burst, row.executed, row.remaining, row.finish, row.wait], 6);
  });
  const row = f.rows.find((r) => r.name === active);
  const box = add(panel, "st-work");
  if (row.wait === null) {
    add(box, "", row.name + " 还没有到达", "strong");
    add(box, "st-sub", "在 " + row.arrival + unit + " 到达之前，等待时间尚未开始计算。");
  } else {
    const complete = row.finish !== null;
    const edge = complete ? "完成" : "当前";
    add(
      box,
      "",
      row.name +
        (complete ? " 等待" : " 已等待") +
        "　" +
        (row.finish ?? f.time) +
        " − " +
        row.arrival +
        " − " +
        row.executed +
        " = " +
        row.wait +
        unit,
      "strong",
    );
    add(
      box,
      "st-sub",
      edge +
        "时刻 − 到达时刻 − 已运行时长" +
        (complete ? "　·　周转 " + row.turnaround + unit + "　·　首次响应 " + row.response + unit : ""),
    );
    const spans = readyIntervals(model.slices, row, f.time);
    if (spans.length) {
      const group = add(box, "st-ready");
      add(group, "", "等待区间" + unit, "span");
      for (const { from, to, duration, dispatch } of spans) {
        const label = from + " – " + to + "    (" + duration + ")";
        if (dispatch === null) add(group, "st-current-wait", label + " · 等待中", "span");
        else {
          const hint = "定位到 " + row.name + " 在 " + to + unit + " 开始运行前，已等待 " + duration + unit + "（本段）";
          const button = action(group, "", hint, label, "ready" + dispatch, () => go(dispatch));
          button.title = hint;
          pressed(button, f.cursor === dispatch);
        }
      }
    }
  }
  if (f.time === final.time) {
    const avg = Number(final.meanWait.toPrecision(4));
    const total = final.rows.reduce((sum, row) => sum + Math.round(row.wait * 1000), 0) / 1000;
    return (
      "平均等待时间　" +
      total +
      " ÷ " +
      final.rows.length +
      (avg === final.meanWait ? " = " : " ≈ ") +
      avg +
      unit +
      "。点选任务行核对各自的等待时间。"
    );
  }
  return scheduleDetail(s, f);
}

function bagBoard(panel, model, f, go) {
  const {source:s,final}=model, {first,once,forward}=final;
  const r=f.read, [item,weight,value]=s.items[r.row-1], cols=s.capacity+1;
  head(panel,"0/1 背包 · 容量更新顺序","每件至多选一次　·　容量从 0 到 "+s.capacity+s.unit,
    "最优价值 "+final.best);
  const legend=add(panel,"st-targets");
  if(first)action(legend,"st-target","定位首次分歧","首次分歧 · "+first.name+" / "+first.capacity+s.unit,
    "first-difference",()=>go(first.cursor));
  add(legend,"","一种最优选择　"+(final.chosen.join(" + ")||"不选")+"　·　正序末格 "+final.unbounded,"span");
  const grid=add(add(panel,"st-scroll st-bag-wrap"),"st-bag");
  grid.style.gridTemplateColumns="minmax(105px,auto) repeat("+cols+", minmax(45px,1fr))";
  add(grid,"bag-head","容量"+(s.unit?" / "+s.unit:""));
  for(let j=0;j<cols;j++)add(grid,"bag-head",j);
  add(grid,"bag-name","初始");
  for(let j=0;j<cols;j++)add(grid,"bag-cell bag-empty"+(r.row===1&&j===r.origin?" bag-from":""),0);
  for(const [i,[name,w,v]] of s.items.entries()){
    const row=i+1;
    for(const mode of ["once","forward"]){
      const descending=mode==="once", label=descending?"逆序":"正序";
      const line=add(grid,"bag-name "+(descending?"bag-correct":"bag-alt"));
      add(line,"",name+" · "+label,"b");
      add(line,"","重 "+w+s.unit+"　值 "+v,"small");
      for(let j=0;j<cols;j++){
        const cursor=i*cols+j+1, active=cursor===f.cursor;
        const from=j===r.origin && row===(descending?r.row-1:r.row);
        const mismatch=!descending && once[row][j]!==forward[row][j];
        const amount=final[mode][row][j];
        const cell=action(grid,"bag-cell"+(from?" bag-from":"")+(mismatch?" bag-diff":""),
          name+" "+label+" 容量 "+j+" 价值 "+amount,String(amount),mode+cursor,()=>go(cursor));
        pressed(cell,active);
        if(active&&descending)cell.dataset.active="";
      }
    }
  }
  const work=add(panel,"st-work");
  add(work,"",(first?.cursor===f.cursor?"首次分歧　":"")+item+" · 容量 "+r.capacity+s.unit+
    "　逆序 "+r.once+"　正序 "+r.forward,"strong");
  if(r.origin!==undefined){
    const old=once[r.row-1][r.capacity], alt=forward[r.row-1][r.capacity];
    add(work,"st-sub","逆序从上一行取 dp["+r.origin+"]　max("+old+", "+r.prior+" + "+value+") = "+r.once);
    add(work,"st-sub","正序从本行取 dp["+r.origin+"]　max("+alt+", "+r.current+" + "+value+") = "+r.forward);
  } else add(work,"st-sub","当前容量小于重量 "+weight+s.unit+"，两种顺序均沿用各自上一行。");
  if(first?.cursor===f.cursor)return "正序将本轮刚写入的 dp["+first.origin+"] 再次用于 "+item+
    "，同一件物品被重复选择。逆序读到的仍是上一行。";
  return "点选任一格核对来源。黄色标出读取的位置，红色标出正序与逆序不同的值。";
}

function borderBoard(panel,model,f,go){
  const {source:s,final}=model,[rows,cols]=s.shape,t=s.thickness;
  const h=Math.max(0,rows-2*t),w=Math.max(0,cols-2*t);
  head(panel,"方格边框 · "+cols+" 列 × "+rows+" 行","蓝色外圈与内部白格分别编号　·　角格虚线标出横竖重合",
    "数到 "+f.cursor+" / "+final.total);
  const wrap=add(panel,"st-scroll"),grid=add(wrap,"st-border");
  grid.style.gridTemplateColumns="repeat("+cols+",minmax(26px,1fr))";
  grid.style.maxWidth=cols*45+"px";
  for(let cursor=1;cursor<=model.total;cursor++){
    const cell=model.frame({cursor}).read, covered=cursor<=f.cursor;
    const label=(cell.painted?"外圈":"内部")+" "+(cell.painted?cell.blue:cell.white);
    const btn=action(grid,"border-cell"+(cell.painted?" blue":"")+(cell.cross?" overlap":""),
      "第 "+cell.row+" 行第 "+cell.column+" 列，"+label,covered?(cell.painted?cell.blue:cell.white):"·",
      "grid"+cursor,()=>go(cursor));
    pressed(btn,cursor===f.cursor);
    if(cursor===f.cursor)btn.dataset.active="";
  }
  const work=add(panel,"st-work");
  add(work,"","蓝色 "+final.blue+" 格　白色 "+final.white+" 格　共 "+final.total+" 格","strong");
  add(work,"st-sub","横边 "+(rows-h)+" × "+cols+"，两侧其余 "+(cols-w)+" × "+h+
    "。若整条横边和竖边都相加，重合的 "+final.overlap+" 格要各减一次。");
  add(work,"st-sub","留白 "+w+" × "+h+" = "+final.white+"，外圈 "+final.total+" − "+final.white+" = "+final.blue+"。");
  return tableDetail(s,f,final);
}

export function stepsScene(lab, model) {
  const { scene, stage, state, set, button, animate, status, control } = lab;
  const { source: s, total } = model;
  const binary = s.kind === "binary";
  stage.dataset.panel = "algorithm";
  stage.parentElement.querySelector(".metrics").hidden = true;
  stage.append(element("style", stepStyles));
  const panel = add(stage, "st-panel");
  const stop =
    total > 1 ? animate(model.runs ? "依次播放" : "逐步播放", "cursor", total, 1.02, { min: 1, once: true, discrete: true }) : () => {};
  const go = (cursor) => {
    stop();
    set({ cursor: Math.min(total, Math.max(1, cursor)) });
  };
  const run = () => model.runs?.findLast(r => r.start <= state.cursor);
  const start = () => run()?.start ?? 1;
  const end = () => start() + (run()?.total ?? total) - 1;
  const first = total > 1 ? button("回到开始", () => go(start())) : null;
  const prev = total > 1 ? button("上一步", () => go(state.cursor - 1)) : null;
  const next = total > 1 ? button("下一步", () => go(state.cursor + 1)) : null;
  const last = total > 1 ? button("看结果", () => go(end())) : null;
  if (total > 9) control("cursor", model.runs ? "全部进度" : "回放位置", 1, total, 1);
  const initial = s.jobs?.[0]?.[0];
  let active = initial;
  const pick = (name) => {
    stop();
    active = name;
    set({});
  };
  return {
    cues: Object.fromEntries(scene.input.landmarks.map((cursor, i) => ["stop" + i, () => ({ cursor })])),
    stop,
    chapter() {
      const i = scene.input.landmarks.indexOf(state.cursor);
      return i < 0 ? undefined : i;
    },
    reset() {
      stop();
      active = initial;
      set(scene.defaults);
    },
    render() {
      const frame = model.frame(state);
      const focused = panel.contains(document.activeElement) ? document.activeElement?.dataset.focus : null;
      const wasOpen = panel.querySelector(".st-more")?.open;
      panel.replaceChildren();
      status.textContent = s.kind==="knapsack" ? bagBoard(panel, model, frame, go) :
        s.kind==="border" ? borderBoard(panel, model, frame, go) : binary
        ? searchBoard(panel, model, frame, go)
        : scheduleBoard(panel, model, frame, go, pick, active);
      const scroll = panel.querySelector(".st-scroll"),
        pin = panel.querySelector("[data-active]");
      if (scroll && pin && scroll.scrollWidth > scroll.clientWidth) {
        const p = pin.getBoundingClientRect(),
          r = scroll.getBoundingClientRect();
        scroll.scrollLeft = p.left + p.width / 2 - r.left - r.width / 2;
      }
      const details = panel.querySelector(".st-more");
      if (wasOpen && details) details.open = true;
      if (focused)
        Array.from(panel.querySelectorAll("[data-focus]"))
          .find((n) => n.dataset.focus === focused)
          ?.focus({ preventScroll: true });
      if (total > 1) {
        first.disabled = prev.disabled = state.cursor === start();
        next.disabled = last.disabled = state.cursor === end();
      }
      return frame.read;
    },
  };
}
