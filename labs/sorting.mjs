import { sortMotion } from "./sort-motion.mjs";
// Positions carry original indices, so equal values remain distinct throughout
// every comparison, shift and swap. Both the lesson and the view use this trace.
export const sortNames = { insertion: "插入排序", bubble: "冒泡排序", selection: "选择排序" };

export function sortingTrace({ algorithm, values, descending = false, showPasses = false }) {
  if (
    !Object.hasOwn(sortNames, algorithm) ||
    !Array.isArray(values) ||
    values.length < 2 ||
    values.length > 10 ||
    !values.every(Number.isFinite)
  )
    throw new RangeError("需要 2 到 10 个有限数值");
  const labels = values.map((v, i) => {
    const matches = values.filter((x) => x === v);
    const tag =
      matches.length === 1 ? "" : String.fromCharCode(65 + values.slice(0, i).filter((x) => x === v).length);
    return v + tag;
  });
  const n = values.length,
    order = values.map((_, i) => i),
    frames = [];
  let held = null,
    comparisons = 0,
    shifts = 0,
    swaps = 0,
    pass = 0,
    fixed = algorithm === "insertion" ? 1 : 0;
  const record = (phase, title, note, active = []) => {
    frames.push({
      phase,
      title,
      note,
      active,
      pass,
      held,
      order: [...order],
      fixed,
      comparisons,
      shifts,
      swaps,
    });
  };
  const after = (a, b) => (descending ? values[a] < values[b] : values[a] > values[b]);
  function compare(a, b, note) {
    comparisons++;
    const sign = values[a] === values[b] ? " = " : values[a] < values[b] ? " < " : " > ";
    record("compare", labels[a] + sign + labels[b], note, [a, b]);
  }
  function swap(i, j, note) {
    const a = order[i],
      b = order[j];
    [order[i], order[j]] = [b, a];
    swaps++;
    record("swap", "交换 " + labels[a] + " 和 " + labels[b], note, [a, b]);
  }
  const best = descending ? "最大" : "最小",
    last = descending ? "最小" : "最大";
  const strategy = {
    insertion: "把第一项看成有序段。每次取出右边一项，从有序段末尾往前找位置。",
    bubble: "从头开始比较相邻两项。顺序相反就交换，每趟把余下的" + last + "值送到末尾。",
    selection: "从未排好的部分寻找" + best + "值，再把它放到这部分的第一位。",
  }[algorithm];
  record(
    "start",
    { insertion: "先划出有序段", bubble: "从第一对相邻项开始", selection: "寻找这一趟的" + best + "值" }[
      algorithm
    ],
    strategy,
  );
  if (algorithm === "insertion") {
    for (let i = 1; i < n; i++) {
      pass = i;
      const key = order[i];
      held = key;
      order[i] = null;
      record("pick", "暂存 " + labels[key], "取出第 " + (i + 1) + " 项，虚框是留下的空位。", [key]);
      let j = i;
      while (j > 0) {
        const left = order[j - 1],
          move = after(left, key);
        compare(
          left,
          key,
          move
            ? "前一项应排在暂存项之后，下一步让它后移。"
            : values[left] === values[key]
              ? "值相同，不越过先来的那一项。把暂存项放在它后面。"
              : "前一项顺序正确，停止向前查找。",
        );
        if (!move) break;
        order[j] = left;
        order[--j] = null;
        shifts++;
        record(
          "shift",
          labels[left] + " 后移一格",
          "空位向前移了一格。" + (j ? "继续和前一项比较。" : "已经到第一位，可以放回暂存项。"),
          [left, key],
        );
      }
      held = null;
      order[j] = key;
      fixed = i + 1;
      record("insert", "放入 " + labels[key], "放到第 " + (j + 1) + " 个位置，前 " + fixed + " 项已有序。", [
        key,
      ]);
    }
  } else if (algorithm === "bubble") {
    for (let end = n - 1; end > 0; end--) {
      pass = n - end;
      let changed = false;
      for (let i = 0; i < end; i++) {
        const a = order[i],
          b = order[i + 1],
          move = after(a, b);
        compare(
          a,
          b,
          move
            ? "这对相邻项次序颠倒，下一步交换。"
            : values[a] === values[b]
              ? "数值相同，保留原来的先后顺序。"
              : "这对相邻项已经有序，保留原位。",
        );
        if (move) {
          swap(i, i + 1, "两项对调。" + (i + 1 === end ? "这一趟到达末尾。" : "继续比较下一对。"));
          changed = true;
        }
      }
      fixed = changed ? n - end : n;
      record(
        "pass",
        changed ? labels[order[end]] + " 已就位" : "整趟没有交换",
        changed
          ? "最后 " + fixed + " 项已就位。" + (end > 1 ? "下一趟跳过它们。" : "剩下的一项也就位了。")
          : "相邻项全都符合要求，可以提前结束。",
      );
      if (!changed) break;
    }
  } else {
    for (let i = 0; i < n - 1; i++) {
      pass = i + 1;
      let candidate = i;
      record("pick", "先选 " + labels[order[i]], "把未排序部分的第一项当作候选，与后面的数逐一比较。", [
        order[i],
      ]);
      for (let j = i + 1; j < n; j++) {
        const a = order[candidate],
          b = order[j],
          better = after(a, b);
        compare(
          a,
          b,
          better
            ? "更新候选值为 " + labels[b] + "。"
            : (values[a] === values[b] ? "数值相同，" : "") + "继续保留候选值 " + labels[a] + "。",
        );
        if (better) candidate = j;
      }
      if (candidate !== i) swap(i, candidate, "把这一趟的" + best + "项放到第 " + (i + 1) + " 位。");
      fixed = i + 1;
      record("pass", labels[order[i]] + " 已就位", "前 " + fixed + " 项已在最终位置。");
    }
  }
  fixed = n;
  const result = order.map((i) => values[i]);
  const changedTies = order.some(
    (id, i) => i > 0 && values[id] === values[order[i - 1]] && id < order[i - 1],
  );
  const stable = algorithm !== "selection";
  const stability = stable
    ? "相等时" + (algorithm === "insertion" ? "不右移" : "不交换") + "，相同数值保留原来的先后顺序。"
    : "选择排序可能跨过相等项，" +
      (changedTies ? "这次确实改变了它们的先后顺序。" : "即使这次没有改变也不能保证稳定。");
  const operation = algorithm === "insertion" ? "右移 " + shifts + " 次" : "交换 " + swaps + " 次";
  record("done", "排序完成", "共比较 " + comparisons + " 次，" + operation + "。" + stability);
  const first = frames.findIndex((frame) => frame.phase === "compare");
  const tie = frames.findIndex(
    (f, i) => i > first && f.phase === "compare" && values[f.active[0]] === values[f.active[1]],
  );
  const detail =
    tie >= 0 ? tie : frames.findIndex((f, i) => i > first && ["insert", "swap", "pass"].includes(f.phase));
  const chapters = { start: 0, first };
  if (showPasses) {
    frames.forEach(({phase, pass}, i) => {
      if (phase === "insert" || phase === "pass") chapters["pass" + pass] = i;
    });
  } else {
    chapters.detail = detail;
  }
  chapters.done = frames.length - 1;
  return {
    frames,
    labels,
    result,
    changedTies,
    stability,
    chapters,
  };
}

export function sorting(lab) {
  const { stage, scene, status } = lab;
  const { values, algorithm } = scene.input;
  const { frames, labels, chapters } = sortingTrace(scene.input);
  const total = frames.length - 1,
    n = values.length;
  stage.dataset.panel = "sorting";
  const make = (tag, owner, cls, text) => {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined) node.textContent = text;
    owner.append(node);
    return node;
  };
  make(
    "style",
    stage,
    "",
    `
    .stage[data-panel=sorting]{padding:16px;min-width:0;display:block;background:linear-gradient(165deg,#f3f9f7,#fff);font-variant-numeric:tabular-nums;overflow-wrap:anywhere}
    .sort-head,.sort-keys,.sort-label{display:flex;align-items:center;justify-content:space-between;gap:6px;flex-wrap:wrap}
    .sort-head b{font:600 clamp(18px,4vw,23px)/1.4 system-ui,sans-serif;letter-spacing:.01em;color:#123f38}
    .sort-head small,.sort-keys,.sort-label,.sort-help{font-size:12px;color:#4d6964}
    .sort-board{position:relative;margin:4px 0 8px;height:180px;isolation:isolate}
    .sort-board svg{position:absolute;inset:0;height:100%;width:100%;overflow:visible;pointer-events:none}
    .sort-board path{stroke:#7dafa5;stroke-opacity:.42;stroke-width:1.35;fill:none}
    .sort-board path.traced{stroke:#1366b2;stroke-opacity:1;stroke-width:2.5}
    .sort-board button,.sort-hole{position:absolute;display:grid;place-content:center;min-height:0;padding:0;height:43px;max-width:84px;width:calc(100% / var(--count) - 5px);top:133px;transform:translateX(-50%);line-height:1;cursor:pointer;font-weight:600;border:1px solid #ccddda;color:#163b35;background:#fff;border-radius:10px;font-size:clamp(13px,3.9vw,19px)}
    .sort-board button:active:not(:disabled){transform:translateX(-50%)}
    .sort-board .at-start{height:29px;top:0;color:#54726b;background:#fff;border:1px solid #e1eae8;border-radius:8px;font-size:13px}
    .sort-board .fixed{background:#dff1ea;border-color:#b3dacf;color:#085e50}
    .sort-board .hot{color:#825213;background:#fff1d8;border-color:#deb474;z-index:2}
    .sort-board .held{top:60px;box-shadow:0 3px 8px #81571820}
    .sort-board .held:after{content:"暂存";position:absolute;top:calc(100% + 6px);width:100%;font-size:11px;font-weight:500}
    .sort-board.vertical{height:calc(var(--count)*38px)}
    .sort-board.vertical :is(button,.sort-hole){width:29%;height:32px;transform:translate(-50%,-50%);white-space:nowrap}
    .sort-board.vertical .held:after{display:none}
    .sort-board.vertical .sort-hole{font-size:11px;color:#785322;line-height:1}
    .sort-hole{background:#f9fbfa;border:1px dashed #92a9a4;cursor:default}
    .sort-board button[aria-pressed=true]{outline:2px solid #3a80c6;outline-offset:1px;background:#e6f2fc;color:#114d80;border-color:#fff;z-index:3}
    .sort-board button:hover{border-color:#5f9188}
    .sort-board button:focus-visible{outline:2px solid #3a80c6;outline-offset:2px}
    .sort-keys{gap:12px;justify-content:flex-start}
    .sort-keys span:before{content:"";display:inline-block;width:8px;height:8px;border-radius:3px;background:#69a794;margin-right:4px}
    .sort-keys span+span:before{background:#d9a048}
    .sort-help{margin-top:8px;line-height:1.6}
    .sort-label{margin-top:14px}
    [data-kind=sorting] .status{min-height:3.25em;color:#294c46}
    [data-kind=sorting] .stage{container-type:inline-size}
    @container (max-width:450px){.sort-board button,.sort-hole{border-radius:6px;width:calc(100% / var(--count) - 3px)}}
    @media(prefers-reduced-motion:no-preference){.sort-board .token{transition:left .3s ease,top .3s ease,background .25s}.sort-board path{transition:d .3s ease}}
    @media(max-width:390px){.stage[data-panel=sorting]{padding:10px}.sort-head b{font-size:16px}.sort-keys{gap:8px}}
  `,
  );
  const header = make("div", stage, "sort-head"),
    title = make("b", header),
    counter = make("small", header);
  const caption = make("div", stage, "sort-label");
  const source = make("span", caption, null, "原序列");
  const progress = make("span", caption);
  const board = make("div", stage, "sort-board");
  board.style.setProperty("--count", n);
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("aria-hidden", "true");
  board.append(svg);
  const hole = make("i", board, "sort-hole");
  hole.setAttribute("aria-hidden", "true");
  let tracked = -1;
  function trace(id) {
    stop();
    tracked = tracked === id ? -1 : id;
    lab.set({});
  }
  const left = (i) => (i + 0.5) / n;
  const elements = labels.map((text, id) => {
    const start = make("button", board, "at-start", text);
    start.style.left = left(id) * 100 + "%";
    start.setAttribute("aria-label", "跟踪原序列第 " + (id + 1) + " 项 " + text);
    const token = make("button", board, "token", text);
    start.onclick = token.onclick = () => trace(id);
    const path = document.createElementNS(ns, "path");
    svg.append(path);
    return { start, token, path, text };
  });
  const legend = make("div", stage, "sort-keys");
  make("span", legend, null, algorithm === "insertion" ? "有序段" : "已就位");
  make("span", legend, null, "本步操作");
  const motion = sortMotion({stage, board, legend, frames, values, labels, elements, make, trace,
    jump:step=>{stop();lab.set({step});}});
  const help = make("div", stage, "sort-help");
  const previous = lab.button("上一步", () => move(-1));
  const next = lab.button("下一步", () => move(1));
  const stop = lab.animate("播放", "step", total, 0.85, { once: true, discrete: true });
  lab.control("step", "操作步骤", 0, total, 1);
  const step = (state) => Math.max(0, Math.min(total, Math.round(state.step) || 0));
  function move(delta) {
    stop();
    lab.set({ step: Math.max(0, Math.min(total, step(lab.state) + delta)) });
  }
  return {
    stop,
    reset() {
      tracked = -1;
      lab.set(scene.defaults);
    },
    cues: Object.fromEntries(Object.entries(chapters).map(([key, value]) => [key, () => ({ step: value })])),
    chapter: (state) => Object.values(chapters).findLastIndex((start) => step(state) >= start),
    render(state) {
      const cursor = step(state),
        f = frames[cursor];
      previous.disabled = cursor === 0;
      next.disabled = cursor === total;
      title.textContent = f.title;
      counter.textContent = cursor === 0 ? "准备" : cursor === total ? "已完成" : "第 " + f.pass + " 趟";
      progress.textContent = cursor ? "第 " + cursor + " / " + total + " 步" : "共 " + total + " 步";
      const width = board.clientWidth;
      const vertical = width / n < Math.max(...labels.map((text) => text.length)) * 7.5 + 9;
      board.classList.toggle("vertical", vertical);
      source.textContent = vertical ? "原序列 → 当前顺序（从上往下）" : "原序列";
      const tx = vertical ? width * 0.15 : 0,
        ty = vertical ? board.clientHeight : 0;
      const gap = f.order.indexOf(null);
      hole.hidden = gap < 0;
      hole.textContent = vertical ? "空位" : "";
      if (gap >= 0) {
        hole.style.left = vertical ? "85%" : left(gap) * 100 + "%";
        hole.style.top = vertical ? left(gap) * 100 + "%" : "";
      }
      elements.forEach(({ token, start, path, text }, id) => {
        const held = f.held === id;
        const i = held ? gap : f.order.indexOf(id);
        const fixed = !held && (algorithm === "bubble" ? i >= n - f.fixed : i < f.fixed);
        const active = f.active.includes(id);
        token.classList.toggle("fixed", fixed);
        token.classList.toggle("hot", active);
        token.classList.toggle("held", held);
        start.style.left = vertical ? "15%" : left(id) * 100 + "%";
        start.style.top = vertical ? left(id) * 100 + "%" : "";
        token.style.left = vertical ? (held ? "50%" : "85%") : left(i) * 100 + "%";
        token.style.top = vertical ? left(i) * 100 + "%" : "";
        const label = held ? "暂存区" : "第 " + (i + 1) + " 位";
        token.setAttribute("aria-label", text + "，" + label + "，来自第 " + (id + 1) + " 位");
        const font = vertical
          ? Math.max(11, Math.min(15, ((width * 0.29 - 7) * 1.45) / text.length))
          : Math.max(11, Math.min(20, ((width / n - 7) * 1.55) / text.length));
        token.style.fontSize = font + "px";
        start.style.fontSize = Math.min(13, font) + "px";
        token.setAttribute("aria-pressed", String(tracked === id));
        start.setAttribute("aria-pressed", String(tracked === id));
        path.classList.toggle("traced", tracked === id);
        if (vertical) {
          const x = held ? width * 0.5 : width - tx,
            from = left(id) * ty,
            to = left(i) * ty,
            mid = (x + tx) / 2;
          path.setAttribute(
            "d",
            "M" + tx + " " + from + " C" + mid + " " + from + " " + mid + " " + to + " " + x + " " + to,
          );
        } else {
          const x1 = left(id) * width,
            x2 = left(i) * width,
            y = held ? 60 : 133;
          const middle = (29 + y) / 2;
          path.setAttribute(
            "d",
            "M" + x1 + " 29 C" + x1 + " " + middle + " " + x2 + " " + middle + " " + x2 + " " + y,
          );
        }
      });
      motion(cursor,tracked,vertical);
      if (tracked >= 0) {
        svg.append(elements[tracked].path);
        help.textContent =
          "跟踪 " +
          labels[tracked] +
          " · 原第 " +
          (tracked + 1) +
          " 位 → " +
          (tracked === f.held ? "暂存区" : "当前第 " + (f.order.indexOf(tracked) + 1) + " 位") +
          "。再次点选取消。";
      } else
        help.textContent =
          "点选一个数，跟踪它的位置。" +
          (labels.some((v, i) => v !== String(values[i])) ? "字母区分相同数值的原始次序。" : "");
      status.textContent = f.note;
      return {
        comparisons: f.comparisons,
        ...(algorithm === "insertion" ? { shifts: f.shifts } : { swaps: f.swaps }),
      };
    },
  };
}
