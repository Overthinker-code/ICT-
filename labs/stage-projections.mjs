import { element } from "./lab-dom.mjs";
import { stageCompiler } from "./stage-model.mjs";
import {
  cellLimits,
  changeStack,
  compactArrangements,
  encodeProjection,
  projectionComparison,
  projectionEncoding,
  projectionGrid,
} from "./stage-projections-model.mjs";
import { hitProjection, paintProjections } from "./stage-projections-painter.mjs";

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const wrap = (v) => (v > 180 || v < -180 ? ((((v + 180) % 360) + 360) % 360) - 180 : v);
function describe(p, { x, y, min, max, height, rowRequired, colRequired }) {
  const name = "从前数第 " + (y + 1) + " 排、第 " + (x + 1) + " 列";
  if (p.top?.[y][x] === 0) return name + "在俯视图中为空，不能放积木。";
  if (!max) return name + "的限高为 0。这里加一块就会改变轮廓。";
  const initial = p.plans[p.initial].heights[y][x];
  const at = name + (height === initial ? "有 " : "从初始 " + initial + " 层变为 ") + height + " 层。";
  if (min === max) {
    const face =
      rowRequired && colRequired
        ? "两向轮廓"
        : rowRequired
          ? "右视图的最高点"
          : colRequired
            ? "正视图的最高点"
            : "俯视占位";
    return at + "保持其他格不变时，" + face + "要求这里保留 " + height + " 层。";
  }
  return (
    at +
    "可调到 " +
    min +
    " 至 " +
    max +
    " 层。" +
    (p.top ? "正、右视图和俯视占位不变。" : "正视图和右视图不变，俯视占位可以改变。")
  );
}

// A saved explanation refers to the starting arrangement. Keep the
// comparison visible even when a learner expands the proof or rotates a view.
function comparisonPanel(p, restore, proof) {
  const panel = element("section", undefined, "projection-compare");
  panel.setAttribute("aria-label", "与初始搭法对照");
  panel.style.cssText =
    "display:flex;align-items:center;flex-wrap:wrap;gap:5px 10px;padding:6px 10px;background:#f1f7f6;border-radius:9px;color:#3c585d;font-size:12px;line-height:1.6;font-variant-numeric:tabular-nums";
  const message = element("div");
  message.setAttribute("role", "status");
  message.setAttribute("aria-atomic", "true");
  message.style.cssText = "display:flex;align-items:center;gap:3px 10px;flex-wrap:wrap";
  const title = element("strong"), delta = element("span");
  title.style.cssText = "font-size:14px;color:#0d5d55";
  const up = element("span"), down = element("span"), footprint = element("span");
  up.style.color = "#086f59";
  down.style.color = "#755095";
  const reset = element("button", "回到初始搭法");
  reset.type = "button";
  reset.title = "仅还原堆高，保留视角和选中的格子";
  reset.style.cssText = "margin-left:auto;font-size:12px;min-height:28px;border-radius:7px;padding:4px 9px";
  reset.onclick = restore;
  message.append(title, delta, up, down, footprint);
  panel.append(message, reset);
  const totals = p.waysByCount;
  const distribution = element("div", undefined, "projection-distribution");
  distribution.style.cssText = "display:flex;flex-wrap:wrap;gap:5px;align-items:center";
  if (totals && !p.unique) proof.prepend(distribution);
  const chips = [];
  if (totals?.length <= 8) {
    for (const [i, n] of totals.entries()) {
      const chip = element("span", p.minimum + i + " 块 · " + n + " 种");
      chip.style.cssText = "font-size:12px;border-radius:6px;padding:4px 8px;font-variant-numeric:tabular-nums";
      distribution.append(chip);
      chips.push(chip);
    }
  }
  let prior;
  function update(grid) {
    if (p.unique) return;
    if (!grid) {
      prior = undefined;
      panel.hidden = true;
      distribution.hidden = true;
      return;
    }
    const key = grid.flat().join(",");
    if (key === prior) return;
    prior = key;
    panel.hidden = false;
    const c = projectionComparison(p, grid);
    title.textContent = (c.changed ? "当前 " : "初始搭法 ") + c.count + " 块";
    delta.textContent = !c.changed ? "切换搭法，比较俯视图中各格的堆高。" :
      c.delta === 0 ? "总数与初始相同，位置有变化" :
      "比初始 " + c.initialCount + " 块" + (c.delta > 0 ? "多 " : "少 ") + Math.abs(c.delta) + " 块";
    up.hidden = !c.taller;
    down.hidden = !c.shorter;
    up.textContent = c.taller ? "▲ 增高 " + c.taller + " 格" : "";
    down.textContent = c.shorter ? "▼ 降低 " + c.shorter + " 格" : "";
    footprint.hidden = !c.footprintChanges;
    footprint.textContent = c.footprintChanges ? "俯视占位变化 " + c.footprintChanges + " 格" : "";
    if (totals) {
      distribution.hidden = false;
      const index = c.count - p.minimum;
      if (chips.length) {
        for (const [i, chip] of chips.entries()) {
          chip.setAttribute("aria-current", String(i === index));
          chip.style.background = i === index ? "#0c7066" : "#e5efef";
          chip.style.color = i === index ? "#fff" : "#36535a";
        }
      } else {
        distribution.textContent = "使用 " + c.count + " 块的搭法共有 " + totals[index] + " 种。";
      }
    }
    reset.disabled = !c.changed;
  }
  return { panel, update };
}

function countExplanation(p, showPair) {
  const section = element("section");
  section.id = "projection-counts";
  section.setAttribute("aria-label", "核对积木数量");
  Object.assign(section.style, {
    display: "grid",
    gap: "8px",
    padding: "12px 14px",
    borderRadius: "9px",
    background: "#f5f9fa",
    fontSize: "13px",
    color: "#274953",
    overflowWrap: "anywhere",
  });
  const floor = p.top ? 1 : 0;
  section.append(element("strong", "最少 " + p.minimum + " 块"));
  section.append(
    element(
      "div",
      p.top
        ? "俯视图中有 " + p.footprint + " 格要放积木，每格先放一块。"
        : "未给俯视占位，可以从空网格开始。",
    ),
  );
  if (p.groups.length) {
    section.append(
      element("div", "同一高度的正视列和右视排可以共用一个最高点。交格必须能放积木，每排每列最多配对一次。"),
    );
    const table = element("table");
    Object.assign(table.style, {
      width: "100%",
      borderCollapse: "collapse",
      textAlign: "center",
      fontSize: "12px",
    });
    const row = (values, title = false) => {
      const line = element("tr");
      for (const v of values) {
        const cell = element(title ? "th" : "td", String(v));
        Object.assign(cell.style, { padding: "4px 1px", borderBottom: "1px solid #d7e5e6" });
        line.append(cell);
      }
      table.append(line);
    };
    row(["层高", "正视列", "右视排", "最多共用", "至少添几块"], true);
    for (const g of p.groups)
      row([
        g.height,
        g.columns,
        g.rows,
        g.shared,
        g.witnesses + " × " + (g.height - floor) + " = " + g.added,
      ]);
    section.append(table);
    for (const g of p.groups)
      if (g.shared < Math.min(g.rows, g.columns)) {
        const positions = [
          ...g.cover.rows.map((r) => "第 " + r + " 排"),
          ...g.cover.columns.map((c) => "第 " + c + " 列"),
        ];
        section.append(
          element(
            "div",
            g.height +
              " 层的同高交点" +
              (positions.length
                ? "都落在" + positions.join("或") + "。每排、每列只能配对一次，最多共用 " + g.shared + " 格。"
                : "都被俯视图排除，不能共用。"),
          ),
        );
      }
    if (p.groups.some((g) => g.shared)) {
      const links = element("div");
      Object.assign(links.style, { display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap" });
      links.append(element("span", "点选共用格，切回最少搭法"));
      for (const g of p.groups)
        for (const { row, column } of g.pairs) {
          const b = element("button", row + " 排 " + column + " 列 · " + g.height + " 层");
          b.type = "button";
          Object.assign(b.style, {
            minHeight: "28px",
            padding: "3px 8px",
            fontSize: "12px",
            borderRadius: "7px",
          });
          b.onclick = () => showPair((row - 1) * p.front.length + column - 1);
          links.append(b);
        }
      section.append(links);
    }
    const terms = [p.footprint, ...p.groups.map((g) => g.added)].filter(Boolean);
    section.append(
      element(
        "div",
        "需要的最高点数等于列数加排数再减去共用数。" +
          (floor ? "每个最高点补到指定层数。" : "每个最高点从底层搭起。") +
          (terms.length > 1 ? terms.join(" + ") + " = " : "合计 ") +
          p.minimum +
          " 块。",
      ),
    );
  }
  section.append(element("strong", "最多 " + p.maximum + " 块"));
  section.append(element("div", "每个允许占用的格子取所在排、列限高中的较小值，全部加起来就达到上限。"));
  if (p.maximum > p.minimum + 1)
    section.append(
      element("div", "从最少的搭法出发，在限高内逐块添加，两向最高点不变。所以中间每个整数块数也都能达到。"),
    );
  section.append(element("strong", "固定左右和前后，共 " + p.ways + " 种搭法"));
  section.append(
    element(
      "div",
      "逐排保留满足右视高度的组合，记下已达正视高度的列。最后只计所有列都达标的高度表。" +
        "其中用最少积木的有 " +
        p.minimumWays +
        " 种。",
    ),
  );
  return section;
}

export function projectionsScene(lab) {
  const {
    scene: { input },
    stage,
    state,
    set,
    button,
    status,
  } = lab;
  const p = input.projections,
    model = stageCompiler(input),
    codec = projectionEncoding(p);
  const cols = p.front.length,
    rows = p.right.length;
  let grid,
    shot,
    view,
    drag,
    xray = false,
    cellKey;
  const metrics = stage.parentElement.querySelector(".metrics");
  const stop = lab.animate("自动旋转", "yaw", 180, 28, { min: -180 });
  const apply = (values) => {
    stop();
    set(values);
  };
  const select = (index) => {
    if (index >= 0 && index < cols * rows) apply({ cell: index });
  };
  function edit(delta) {
    if (!shot) return;
    const next = changeStack(p, grid, shot.vars.cell, delta);
    if (next) apply(encodeProjection(codec, next));
  }
  const minus = button("减一块", () => edit(-1));
  const plus = button("加一块", () => edit(1));
  minus.hidden = plus.hidden = p.unique;
  const restore = p.unique ? null : button("复位视角", () => apply({ yaw: 32 }));
  const through = button(
    "看内部",
    () => {
      xray = !xray;
      apply({});
    },
    false,
    stage,
  );
  through.hidden = codec.high.flat().filter((h) => h > 0).length <= 1;
  through.title = "淡化其他格，查看被挡住的积木";
  Object.assign(through.style, {
    position: "absolute",
    top: "7px",
    zIndex: "1",
    minHeight: "27px",
    padding: "3px 10px",
    fontSize: "12px",
    borderRadius: "7px",
  });
  lab.control("yaw", "立体视角", -180, 180, 1, "°");
  const nav = element("div"),
    strip = element("div", undefined, "stage-stops");
  const proof = countExplanation(p, (cell) => apply({ ...input.stops[0].set, cell }));
  const baseline = p.plans[p.initial].heights;
  const comparison = comparisonPanel(p, () => apply(encodeProjection(codec, baseline)), proof);
  const arrangements = compactArrangements(p);
  const boards = [];
  if (arrangements?.length > 1) {
    const panel = element("div");
    const heading = element("strong", "逐个看这 " + arrangements.length + " 种搭法");
    panel.append(heading, element("div", "数字是每格的层数，下方是前排。点选一张高度表，比较上面的立体图。"));
    const deck = element("div");
    deck.style.cssText = "display:flex;gap:7px;flex-wrap:wrap;margin:8px 0 12px";
    for (const [index, item] of arrangements.entries()) {
      const el = button("", () => apply(encodeProjection(codec, item.heights)), false, deck);
      el.setAttribute("aria-label", "搭法 " + (index + 1) + "，共 " + item.count + " 块");
      el.title = projectionComparison(p, item.heights).changed ? "查看这个高度表" : "初始搭法";
      el.style.cssText =
        "display:grid;justify-items:center;gap:5px;padding:7px 9px;border-radius:9px;font-size:12px;line-height:1.2";
      const tiles = element("span");
      tiles.style.cssText = "display:grid;grid-template-columns:repeat(" + cols + ",17px);gap:2px";
      for (const row of item.heights.slice().reverse())
        for (const h of row) {
          const tile = element("span", h ? String(h) : "");
          tile.style.cssText =
            "display:grid;place-content:center;height:17px;border-radius:3px;font-size:11px;font-variant-numeric:tabular-nums;color:#153d44;background:" +
            (h ? "hsl(170 44% " + (95 - (h / Math.max(...p.front)) * 28) + "%)" : "#eff2f3");
          tiles.append(tile);
        }
      el.append(tiles, element("span", item.count + " 块"));
      boards.push({ el, heights: item.heights });
    }
    panel.append(deck);
    proof.prepend(panel);
  }
  Object.assign(nav.style, {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: "6px",
    flexWrap: "wrap",
  });
  // A block wrapper lets WebKit reflow a multiline live region on a
  // narrower grid instead of caching its previous single-line track.
  const messageBox = element("div");
  nav.append(strip);
  status.before(nav, proof, messageBox);
  if (!p.unique) nav.after(comparison.panel);
  messageBox.append(status);
  const toggle = button(
    "",
    () => {
      stop();
      showProof(proof.hidden);
    },
    false,
    nav,
  );
  toggle.setAttribute("aria-controls", proof.id);
  Object.assign(toggle.style, {
    fontSize: "12px",
    minHeight: "28px",
    padding: "4px 9px",
    borderRadius: "7px",
  });
  function showProof(open) {
    proof.hidden = !open;
    toggle.setAttribute("aria-expanded", String(open));
    toggle.textContent = open ? "收起依据" : p.ways.length > 9 ? "核对数量" : "共 " + p.ways + " 种 · 看依据";
  }
  showProof(false);
  const cues = {};
  const choices = input.stops.map((s, i) => {
    cues["stop" + i] = () => ({ ...s.set });
    const b = button(s.title, () => apply(s.set), false, strip);
    b.title = s.note;
    return b;
  });
  const cells = [];
  const draw = lab.canvasView(stage, (ctx, w, h) => {
    if (!shot || w < 200 || h < 130) return;
    view = paintProjections(ctx, w, h, p, grid, shot, xray);
    through.style.left = view.layout.solid.w - 86 + "px";
    for (const [index, node] of cells.entries()) {
      const { x, y, w, h } = view.tiles[index];
      Object.assign(node.style, { left: x + "px", top: y + "px", width: w + "px", height: h + "px" });
    }
  });
  const canvas = stage.querySelector("canvas");
  canvas.tabIndex = 0;
  canvas.setAttribute(
    "aria-label",
    "立体搭法与三向正投影。横拖或按左右箭头旋转。点击立体图或投影选格。" +
      (p.unique ? "" : "竖拖可增减所选位置的积木。"),
  );
  canvas.style.cursor = "grab";
  function tileKeys(e, i) {
    const x = i % cols,
      y = Math.floor(i / cols);
    const offsets = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] };
    if (Object.hasOwn(offsets, e.key)) {
      e.preventDefault();
      const [dx, dy] = offsets[e.key];
      const k = clamp(y + dy, 0, rows - 1) * cols + clamp(x + dx, 0, cols - 1);
      select(k);
      cells[k].focus({ preventScroll: true });
    } else if (["+", "=", "-"].includes(e.key)) {
      e.preventDefault();
      edit(e.key === "-" ? -1 : 1);
    }
  }
  // Real buttons over the plan mirror its exact cells for touch and
  // keyboard use. Arrow keys move in screen coordinates (up means back).
  for (let i = 0; i < cols * rows; i++) {
    const b = button("", () => select(i), false, stage);
    Object.assign(b.style, {
      position: "absolute",
      minHeight: "0",
      minWidth: "0",
      border: "0",
      borderRadius: "2px",
      padding: "0",
      margin: "0",
      background: "transparent",
      boxShadow: "none",
      cursor: "pointer",
      outlineOffset: "-2px",
    });
    b.dataset.stack = String(i);
    b.onkeydown = (e) => tileKeys(e, i);
    cells.push(b);
  }
  const pos = (e) => {
    const b = canvas.getBoundingClientRect();
    return { x: e.clientX - b.left, y: e.clientY - b.top };
  };
  const onSolid = (at) => at.x <= view.layout.solid.w && at.y <= view.layout.solid.h;
  canvas.onpointerdown = (e) => {
    if (!view || drag || e.button !== 0) return;
    stop();
    e.preventDefault();
    const at = pos(e);
    const index = hitProjection(view, at, grid, shot.vars.cell);
    if (!onSolid(at)) {
      select(index);
      return;
    }
    drag = {
      pointer: e.pointerId,
      index,
      at,
      yaw: state.yaw,
      grid,
      limit: index >= 0 ? cellLimits(p, grid, index) : null,
      step: Math.max(13, view.layerPixels),
      last: 0,
    };
    canvas.setPointerCapture(e.pointerId);
    canvas.style.cursor = "grabbing";
  };
  canvas.onpointermove = (e) => {
    if (!view) return;
    const at = pos(e);
    if (!drag) {
      canvas.style.cursor = onSolid(at)
        ? "grab"
        : hitProjection(view, at, grid, shot.vars.cell) >= 0
          ? "pointer"
          : "default";
      return;
    }
    if (drag.pointer !== e.pointerId) return;
    const dx = at.x - drag.at.x,
      dy = drag.at.y - at.y;
    if (!drag.mode) {
      if (Math.hypot(dx, dy) < 4) return;
      drag.mode = !p.unique && drag.limit && Math.abs(dy) > Math.abs(dx) * 1.25 ? "stack" : "rotate";
      if (drag.mode === "stack") canvas.style.cursor = "ns-resize";
    }
    const send = e.timeStamp - drag.last > 100;
    if (drag.mode === "stack") {
      // Use the original board for the whole gesture. A reversal restores
      // the same heights without accumulating rounding or changing neighbours.
      const { min, max, height } = drag.limit;
      const next = clamp(height + Math.round(dy / drag.step), min, max);
      if (drag.height === next) return;
      drag.height = next;
      const board = changeStack(p, drag.grid, drag.index, next - height);
      set({ ...encodeProjection(codec, board), cell: drag.index }, send);
    } else {
      set({ yaw: wrap(Math.round(drag.yaw - (dx * 180) / view.layout.solid.w)) }, send);
    }
    if (send) drag.last = e.timeStamp;
  };
  const release = (e) => {
    if (!drag || drag.pointer !== e.pointerId) return;
    if (e.type === "pointerup") canvas.onpointermove(e);
    const { mode, index } = drag;
    drag = null;
    canvas.style.cursor = "grab";
    if (mode) set({});
    else if (e.type === "pointerup") select(index);
  };
  canvas.onpointerup = canvas.onpointercancel = canvas.onlostpointercapture = release;
  canvas.onkeydown = (e) => {
    if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
      e.preventDefault();
      apply({ yaw: wrap(state.yaw + (e.key === "ArrowRight" ? 5 : -5)) });
    }
  };
  let activePlan;
  return {
    stop,
    cues,
    chapter() {
      // Only a complete match with a preset can justify its explanation.
      // During a drag defer the switch until the final height is known.
      return drag || p.unique ? undefined : activePlan ?? null;
    },
    chapterKey(index) {
      return "stop" + index;
    },
    reset() {
      drag = null;
      xray = false;
      showProof(false);
      canvas.style.cursor = "grab";
      apply(lab.scene.defaults);
    },
    render(values) {
      try {
        shot = model.frame(values);
      } catch {
        shot = view = drag = null;
        activePlan = undefined;
        comparison.update(null);
        for (const b of choices) b.setAttribute("aria-pressed","false");
        for (const {el} of boards) {
          el.setAttribute("aria-pressed","false");
          el.style.boxShadow = "inset 0 0 0 1px #d1e0de";
        }
        cellKey = undefined;
        canvas.getContext("2d").clearRect(0, 0, canvas.width, canvas.height);
        for (const b of cells) b.hidden = true;
        minus.disabled = plus.disabled = through.disabled = true;
        status.textContent = "当前积木或视角参数超出有效范围，请重置实验。";
        return {};
      }
      through.disabled = false;
      grid = projectionGrid(p, shot);
      comparison.update(grid);
      for (const { el, heights } of boards) {
        const active = heights.every((row, y) => row.every((v, x) => grid[y][x] === v));
        el.setAttribute("aria-pressed", String(active));
        el.style.boxShadow = active ? "inset 0 0 0 2px #068070" : "inset 0 0 0 1px #d1e0de";
      }
      const active = shot.vars.cell,
        pick = cellLimits(p, grid, active);
      const minHeight = canvas.clientWidth < 565 ? Math.max(424, 310 + 14 * Math.max(...p.front)) : 356;
      canvas.dataset.minHeight = String(minHeight);
      if (metrics)
        metrics.style.gridTemplateColumns =
          canvas.clientWidth < 292 ? "repeat(2,minmax(0,1fr))" : "repeat(4,minmax(0,1fr))";
      if (restore) restore.hidden = canvas.clientWidth < 454;
      through.textContent = xray ? "看整体" : "看内部";
      through.setAttribute("aria-pressed", String(xray));
      draw(values);
      const message = describe(p, pick);
      if (status.textContent !== message) status.textContent = message;
      minus.disabled = pick.height <= pick.min;
      plus.disabled = pick.height >= pick.max;
      activePlan = undefined;
      for (const [i, b] of choices.entries()) {
        const selected = p.unique
          ? state.yaw === input.stops[i].set.yaw
          : grid.every((row, y) => row.every((h, x) => p.plans[i].heights[y][x] === h));
        b.setAttribute("aria-pressed", String(selected));
        if (selected && !p.unique) activePlan = i;
      }
      const nextKey = active + "/" + grid.flat().join(",");
      if (nextKey !== cellKey) {
        cellKey = nextKey;
        for (const [i, b] of cells.entries()) {
          const { x, y, height, min, max } = cellLimits(p, grid, i);
          b.hidden = false;
          b.tabIndex = i === active ? 0 : -1;
          b.setAttribute("aria-pressed", String(i === active));
          const was = baseline[y][x];
          const caption = "第 " + (y + 1) + " 排第 " + (x + 1) + " 列，" + height + " 层" +
            (was !== height ? "，初始为 " + was + " 层" : "");
          b.setAttribute("aria-label", caption + (min < max ? "，可用加减键调整" : "，当前固定"));
          b.title = caption;
        }
      }
      return shot.measurements;
    },
  };
}
