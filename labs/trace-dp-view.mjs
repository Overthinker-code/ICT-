import { block, element } from "./trace-dom.mjs";

const at = (r, c) => "第 " + r + " 行第 " + c + " 列";
const tag = (el, key, active) => {
  if (active) el.dataset[key] = active === true ? "" : active;
  else delete el.dataset[key];
};
const coord = (r, c) => r + "," + c;
function button(container, label, action, title = label) {
  const b = element(container, "button", "dp-btn", label);
  b.type = "button";
  b.title = title;
  b.setAttribute("aria-label", title);
  b.onclick = action;
  return b;
}

// Rows and columns remain mounted while the cursor moves. This keeps keyboard
// focus, horizontal scrolling and the user's pointer stable during replay.
function board(parent, first, paths, choose, escape) {
  const { rows, cols } = first;
  const scroll = block(parent, "dp-scroll");
  const table = block(scroll, "dp-table");
  table.setAttribute("role", "group");
  table.setAttribute("aria-label", paths ? "从左上到右下的路径计数表" : "最长公共子序列前缀表");
  const zero = paths ? 1 : 0;
  table.style.setProperty("--dp-across", cols + 1 - zero);
  table.style.setProperty("--dp-down", rows + 1 - zero);
  const long = !paths && first.a.concat(first.b).some((v) => String(v).length > 1);
  tag(table, "tokens", long);
  table.style.setProperty("--dp-min", (paths ? (first.open > 999 ? 44 : 37) : long ? 56 : 33) + "px");
  const cells = new Map(), labels = [];
  const heading = (axis, i, token) => {
    const text = paths ? i : i === 0 ? "∅" : token;
    const el = block(table, "dp-heading", text);
    el.title = axis + " " + i + " · " + text;
    if (axis === "行") el.classList.add("dp-row-axis");
    labels.push({ el, axis, i });
  };
  block(table, "dp-corner", paths ? "" : "A/B");
  for (let c = zero; c <= cols; c++) heading("列", c, first.b?.[c - 1]);
  for (let r = zero; r <= rows; r++) {
    heading("行", r, first.a?.[r - 1]);
    for (let c = zero; c <= cols; c++) {
      const slot = block(table, "dp-slot");
      if (paths) {
        if (c < cols) slot.classList.add("dp-right");
        if (r < rows) slot.classList.add("dp-down");
      }
      const node = element(slot, !r || !c ? "span" : "button", "dp-cell");
      cells.set(coord(r, c), { node, slot, r, c });
      if (!r || !c) {
        node.classList.add("dp-empty");
        node.textContent = "0";
        continue;
      }
      node.type = "button";
      node.dataset.position = coord(r, c);
      node.onclick = () => choose(r, c);
      node.onkeydown = (event) => {
        if (event.key === "Escape") return escape();
        if (event.ctrlKey || event.altKey || event.metaKey) return;
        const dest = {
          ArrowUp: [r - 1, c], ArrowDown: [r + 1, c],
          ArrowLeft: [r, c - 1], ArrowRight: [r, c + 1],
          Home: [r, 1], End: [r, cols],
        }[event.key];
        if (!dest) return;
        event.preventDefault();
        if (dest[0] && dest[1]) cells.get(coord(...dest))?.node.focus();
      };
    }
  }
  let lastPosition;
  return (f, complete, edit) => {
    const route = complete ? f.route : [];
    const path = new Map(route.map(([r, c], i) => [coord(r, c), i]));
    const barrier = (r, c) => paths && !!(f.walls[r - 1] & (1 << (c - 1)));
    const selected = complete && !paths ? f.matches : [];
    const hits = new Set(selected.map(([r, c]) => coord(r, c)));
    const from = new Set(f.predecessors.map(([r, c]) => coord(r, c)));
    for (const { el, axis, i } of labels) {
      const index = axis === "行" ? 0 : 1;
      tag(el, "current", i === (index ? f.column : f.row));
      tag(el, "match", selected.some((p) => p[index] === i));
    }
    for (const [key, { node, slot, r, c }] of cells) {
      const active = r === f.row && c === f.column;
      const step = path.get(key);
      const next = route[step + 1], prev = route[step - 1];
      const closed = barrier(r, c);
      const show = complete || !r || !c || r < f.row || (r === f.row && c <= f.column);
      tag(slot, "blockRight", paths && (closed || barrier(r, c + 1)));
      tag(slot, "blockDown", paths && (closed || barrier(r + 1, c)));
      tag(node, "arrow", !paths && prev && (prev[0] === r ? "←" : prev[1] === c ? "↑" : "↖"));
      tag(slot, "toRight", paths && next?.[1] > c);
      tag(slot, "toDown", paths && next?.[0] > r);
      tag(node, "route", path.has(key));
      tag(node, "match", hits.has(key));
      tag(node, "from", from.has(key));
      tag(node, "current", active);
      if (!r || !c) continue;
      tag(node, "closed", closed);
      tag(node, "pending", !show && !closed);
      const face = closed ? "×" : show ? String(f.table[r][c]) : "·";
      if (node.textContent !== face) node.textContent = face;
      tag(node, "digits", face.length >= 3 && face.length);
      const detail = closed ? "已封，0 条" : show ? (face + (paths ? " 条" : "")) : "尚未计算";
      const info = [
        at(r, c), detail, from.has(key) && "前驱", hits.has(key) && "匹配",
        edit && (closed ? "点击开放" : "点击封闭"),
      ].filter(Boolean).join("，");
      node.tabIndex = active ? 0 : -1;
      node.title = info;
      node.setAttribute("aria-label", info);
      node.setAttribute("aria-pressed", String(edit ? closed : active));
    }
    const cursor = coord(f.row, f.column);
    if (lastPosition !== cursor && scroll.scrollWidth > scroll.clientWidth) {
      const bounds = scroll.getBoundingClientRect();
      const target = cells.get(cursor).node.getBoundingClientRect();
      const margin = long ? 72 : 38;
      if (target.left < bounds.left + margin) scroll.scrollLeft += target.left - bounds.left - margin;
      else if (target.right > bounds.right - 6) scroll.scrollLeft += target.right - bounds.right + 6;
    }
    lastPosition = cursor;
  };
}

function explain(panel, paths) {
  const position = block(panel, "dp-kicker");
  const equation = block(panel, "dp-formula");
  const text = block(panel, "dp-why");
  return (f) => {
    const { row: r, column: c, table, read } = f;
    const up = table[r - 1][c], left = table[r][c - 1], diagonal = table[r - 1][c - 1];
    position.textContent = at(r, c);
    if (paths) {
      if (f.closed) {
        equation.textContent = "封点 = 0";
        text.textContent = "这里不能经过，也不会给右边或下方传递路径。";
      } else if (r === 1 && c === 1) {
        equation.textContent = "起点 = 1";
        text.textContent = "留在起点也是一种走法。向右或向下，每走一步就把计数传给相邻点。";
      } else {
        equation.textContent = up + " + " + left + " = " + read.ways;
        text.textContent = "上方 " + up + " 条，左方 " + left + " 条。" +
          (r === 1 || c === 1 ? "点阵外没有来路，计为 0。" : "末步不同，可直接相加。");
      }
    } else {
      const a = f.a[r - 1], b = f.b[c - 1];
      equation.textContent = f.equal
        ? diagonal + " + 1 = " + read.length
        : "max(" + up + ", " + left + ") = " + read.length;
      text.textContent = f.equal
        ? "两边末项都是「" + a + "」，接到左上角的最长解之后。"
        : "「" + a + "」和「" + b + "」不同。" + (up === left
          ? "上、左并列，合并两边的解并按内容去重。"
          : "取" + (up > left ? "上方" : "左方") + "的较大值，跳过" + (up > left ? "行" : "列") + "末项。");
    }
  };
}

function outcome(panel, paths, source, showAll, pick) {
  const heading = block(panel, "dp-kicker");
  const result = block(panel, "dp-result");
  const text = block(panel, "dp-why");
  const options = block(panel, "dp-solutions");
  const pager = block(panel, "dp-pager");
  const unit = paths ? "条路径" : "个答案";
  const back = button(pager, "‹", () => pick(-1), "上一" + unit);
  const label = block(pager, "dp-label");
  const next = button(pager, "›", () => pick(1), "下一" + unit);
  back.classList.add("dp-turn");
  next.classList.add("dp-turn");
  const complete = button(panel, paths ? "直接看终点" : "直接看答案", showAll);
  const pretty = (seq) => seq.length ? seq.join(typeof source.a === "string" ? "" : " · ") : "∅";
  let choices;
  return (f, full, cursor, total) => {
    complete.hidden = full;
    pager.hidden = !full || f.count < 2 || (!paths && f.count <= 4);
    options.hidden = !full || paths || f.count > 4;
    if (!full) {
      heading.textContent = "逐格推演";
      result.textContent = "还剩 " + (total - cursor) + " 格";
      text.textContent = paths ? "从上到下逐行填写，最后一格就是终点的路径数。" : "每格比较两个前缀，空前缀这一行和这一列都是 0。";
      return;
    }
    heading.textContent = paths ? "右下角 · 路径总数" : "完整序列 · 最长长度";
    if (paths) {
      result.textContent = f.count ? f.count + " 条" : "终点不可达";
      const remaining = f.count ? "每条路线走 " + (f.rows + f.cols - 2) + " 步。" : "";
      text.textContent = f.blocked.length
        ? "封闭 " + f.blocked.length + " 点，比无障碍时的 " + f.open + " 条少 " + (f.open - f.count) + " 条。" + remaining
        : remaining + (f.count > 1 ? "沿连线查看一条示例路线。" : "");
    } else {
      result.textContent = "长度 " + f.table[f.rows][f.cols] + (f.count > 1 ? "，共 " + f.count + " 种" : "，唯一解");
      text.textContent = !f.solution.length
        ? "没有共同元素，只有空序列。"
        : f.count > 4
          ? "当前答案为 " + pretty(f.solution)
          : f.count > 1 ? "切换答案，查看两串中保留的位置。" : "相同内容的不同匹配位置只计一次。";
      if (f.count <= 4 && !choices) {
        choices = f.solutions.map((seq, i) => f.count === 1
          ? element(options, "strong", "dp-only", pretty(seq))
          : button(options, pretty(seq), () => pick(0, i + 1), "答案 " + (i + 1) + "，" + pretty(seq)));
      }
      if (f.count > 1) choices?.forEach((b, i) => b.setAttribute("aria-pressed", String(f.sample === i + 1)));
    }
    label.textContent = (paths ? "路线 " : "答案 ") + f.sample + " / " + f.count;
  };
}

export function dpScene(lab, model) {
  const { stage, scene, state, set, status } = lab;
  const { source, total } = model, paths = source.kind === "paths", first = model.frame(state);
  stage.dataset.panel = "trace";
  stage.dataset.dp = source.kind;
  tag(stage, "dense", first.cols >= 8 || first.rows >= 8);
  const head = block(stage, "dp-head");
  const title = block(head, "dp-title");
  element(title, "strong", "", paths ? "点阵最短路" : "最长公共子序列");
  const count = element(title, "span", "dp-step");
  const switches = block(head, "tr-options");
  const modes = model.lenses.items.map((label, i) => button(switches, label, () => mode(i)));
  const progress = block(stage, "dp-progress");
  const bar = block(progress, "dp-progress-value");
  const layout = block(stage, "dp-layout");
  const sheet = block(layout, "dp-sheet");
  const info = block(sheet, "dp-caption");
  element(info, "strong", "", paths
    ? first.rows + " 行 × " + first.cols + " 列"
    : "行序列 A　列序列 B");
  element(info, "span", "", paths ? "向右 →　向下 ↓" : "∅ 为空前缀");
  const paint = board(sheet, first, paths, select, () => edit(false));
  const footer = block(sheet, "dp-actions");
  if (!paths) {
    element(footer, "span", "dp-key dp-key-parent", "前驱");
    element(footer, "span", "dp-key dp-key-pair", "配对元素");
    element(footer, "span", "dp-key dp-key-route", "回溯方向");
  }
  const editor = paths && button(footer, "编辑障碍", () => edit(!editing));
  const undo = paths && button(footer, "撤销", undoWall, "撤销障碍修改");
  const clear = paths && button(footer, "清空", () => modify(first.walls.map(() => 0)), "清空障碍");
  const guide = block(layout, "dp-guide");
  const showCell = explain(block(guide, "dp-detail"), paths);
  const showResult = outcome(block(guide, "dp-total"), paths, source, () => mode(1), pick);
  const play = total > 1
    ? lab.animate("播放", "cursor", total, Math.min(4, 1.6 + total / 50), { min: 1, once: true, discrete: true })
    : () => {};
  const back = total > 1 && lab.button("上一步", () => seek(state.cursor - 1));
  const ahead = total > 1 && lab.button("下一步", () => seek(state.cursor + 1));
  if (total > 1) lab.control("cursor", "观察位置", 1, total, 1);
  let editing = false, applyingWalls = false, frame = first;
  let validState = { ...state };
  const history = [];
  function mode(view) {
    play();
    editing = false;
    set({ cursor: view ? total : 1, view });
  }
  function seek(cursor) {
    play();
    editing = false;
    set({ cursor: Math.max(1, Math.min(total, cursor)), view: 0 });
  }
  function select(r, c) {
    play();
    const cursor = (r - 1) * first.cols + c;
    if (!editing) return set({ cursor });
    const walls = frame.walls.slice();
    walls[r - 1] ^= 1 << (c - 1);
    modify(walls, cursor);
  }
  function edit(enabled) {
    if (!paths) return;
    play();
    editing = enabled;
    set({});
  }
  function modify(walls, cursor = state.cursor) {
    play();
    history.push({ walls: frame.walls, cursor: state.cursor, sample: state.sample, view: state.view });
    if (history.length > 100) history.shift();
    replaceWalls(walls, { cursor, sample: 1, view: 1 });
  }
  function replaceWalls(walls, patch) {
    walls.forEach((mask, i) => { patch["wall" + (i + 1)] = mask; });
    applyingWalls = true;
    try { set(patch); } finally { applyingWalls = false; }
  }
  function undoWall() {
    play();
    const last = history.pop();
    if (last) {
      const { walls, ...patch } = last;
      replaceWalls(walls, patch);
    }
  }
  function pick(delta, n) {
    play();
    const sample = n ?? ((frame.sample - 1 + delta + frame.count) % frame.count) + 1;
    set({ sample });
  }
  const cues = Object.fromEntries(scene.input.landmarks.map((cursor, i) => [
    "stop" + i, () => {
      editing = false;
      return { cursor, view: Number(cursor === total) };
    },
  ]));
  return {
    cues,
    stop: play,
    reset() {
      play();
      history.length = 0;
      editing = false;
      set(scene.defaults);
    },
    chapter() {
      const i = scene.input.landmarks.indexOf(state.cursor);
      return i < 0 ? undefined : i;
    },
    render() {
      let current;
      try {
        current = model.frame(state);
      } catch (error) {
        if (!(error instanceof RangeError)) throw error;
        set(validState, false);
        status.textContent = "无法还原这组参数，保留上次有效的表格。";
        return frame.read;
      }
      if (paths && !applyingWalls && current.walls.some((w, i) => w !== frame.walls[i])) {
        history.length = 0;
        editing = false;
      }
      frame = current;
      validState = { ...state };
      const { cursor, view } = state;
      const full = !!view || cursor === total;
      const modified = paths && frame.walls.some((v, i) => v !== first.walls[i]);
      count.textContent = "第 " + cursor + " / " + total + " 步";
      bar.style.width = (100 * cursor) / total + "%";
      modes.forEach((b, i) => b.setAttribute("aria-pressed", String(i === view)));
      if (back) back.disabled = cursor === 1;
      if (ahead) ahead.disabled = cursor === total;
      tag(stage, "editing", editing);
      tag(stage, "complete", full);
      if (paths) {
        play.setEnabled?.(!editing);
        editor.textContent = editing ? "完成编辑" : "编辑障碍";
        editor.title = editor.textContent;
        editor.setAttribute("aria-label", editor.textContent);
        editor.setAttribute("aria-pressed", String(editing));
        undo.disabled = !history.length;
        clear.disabled = !frame.blocked.length;
      }
      paint(frame, full, editing);
      showCell(frame);
      showResult(frame, full, cursor, total);
      status.textContent = editing
        ? "点一下封闭，再点一下开放。已封 " + frame.blocked.length + " 点，右下角按当前障碍重新计数。"
        : modified ? "障碍已修改，读数按当前点阵复算。重置实验可恢复原题。"
          : paths ? "从左上到右下。点选位置查看计数，橙色标出前驱。编辑障碍后可比较路径总数。"
            : "点选任一格查看前驱。向左上方回溯时保留相同元素，向上或向左则跳过一个元素。";
      return frame.read;
    },
  };
}
