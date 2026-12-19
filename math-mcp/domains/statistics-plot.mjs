// Self-contained so the math service can put exactly this renderer in
// a saved page. The classroom widget supplies the same math and events.
export function statisticsChart(tools, source, initial, unit = "", scale = "relative") {
  const number = tools.number;
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const legal = (x) => clamp(x, -1e6, 1e6);
  const base = tools.extent([...source, initial]);
  let drag, view;
  function range(value) {
    if (drag) return drag.axis;
    const axis = value < base.lo || value > base.hi ? tools.extent([...source, initial, value]) : base;
    const step = Math.min(axis.step, tools.extent([value]).step);
    return { ...axis, step };
  }
  function snap(value, step) {
    const digits = clamp(Math.round(-Math.log10(step)), 0, 14);
    return legal(Number((Math.round(value / step) * step).toFixed(digits)));
  }

  // A distant extreme can compress dozens of distinct observations into a
  // few pixels. Keep the main axes linear and add a separate, labelled strip
  // for the most crowded group. The detail never changes the statistics.
  function detail(frame, w) {
    if (drag) return drag.detail;
    const { lo, hi } = range(frame.changed[frame.index]);
    const groups = [];
    for (const value of new Set(frame.stats.sorted)) {
      const last = groups.at(-1);
      if (!last || value - last.max > (hi - lo) * 0.12) groups.push({ min: value, max: value, n: 1 });
      else {
        last.max = value;
        last.n++;
      }
    }
    const dense = groups.filter(
      (g) => g.n >= 3 && ((g.max - g.min) * w) / (hi - lo) < Math.min(g.n * 12, w * 0.21),
    );
    const group = dense.sort((a, b) => b.n - a.n || a.min - b.min)[0];
    if (!group) return;
    const pad = (group.max - group.min) * 0.06;
    return { lo: group.min - pad, hi: group.max + pad };
  }
  function minHeight(frame, w) {
    return detail(frame, w) ? 462 : 374;
  }

  function paint(ctx, w, fullHeight, frame, dark = false) {
    const lens = detail(frame, w);
    const h = lens && fullHeight >= 430 ? fullHeight - 88 : fullHeight;
    if (!ctx || w < 180 || h < 150) return;
    const { stats: s, changed, index, selectedBin } = frame;
    const { histogram: g } = s;
    const compact = w < 520,
      small = w < 360,
      margin = compact ? 12 : 17;
    const left = compact ? 39 : 51,
      right = w - (compact ? 17 : 28);
    const axis = range(changed[index]),
      { lo, hi } = axis;
    const length = right - left,
      X = (v) => left + (length * (v - lo)) / (hi - lo);
    const histBottom = Math.round(h * 0.34);
    const boxY = histBottom + 61,
      section = histBottom + 111;
    const rawY = section + 43,
      dotY = h - 35;
    const tint = dark
      ? {
          paper: "#152129",
          wash: "#1b2e38",
          ink: "#edf5f8",
          muted: "#afc5ce",
          line: "#38505b",
          axis: "#76939e",
          teal: "#8fdfce",
          fill: "#376f70",
          pale: "#245059",
          blue: "#8fc1ff",
          orange: "#ffbf70",
          focus: "#704926",
          rose: "#ff9ea9",
          bare: "#152129",
          orig: "#86a5af",
        }
      : {
          paper: "#ffffff",
          wash: "#f5f9fa",
          ink: "#193b43",
          muted: "#537078",
          line: "#d9e6e8",
          axis: "#98b5bc",
          teal: "#087b71",
          fill: "#a6d9d0",
          pale: "#dff1ef",
          blue: "#285da3",
          orange: "#b35a16",
          focus: "#ffdfa5",
          rose: "#bb3d55",
          bare: "#ffffff",
          orig: "#8ba7af",
        };
    const {
      paper,
      wash,
      ink,
      muted,
      line: guide,
      axis: trace,
      teal,
      fill,
      pale,
      blue,
      orange,
      focus,
      rose,
      bare,
      orig,
    } = tint;
    const hits = [];
    function line(x, y, X, Y, c, t = 1, dash = []) {
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(X, Y);
      ctx.lineWidth = t;
      ctx.strokeStyle = c;
      if (dash.length) ctx.setLineDash(dash);
      ctx.stroke();
      if (dash.length) ctx.setLineDash([]);
    }
    function rect(x, y, width, height, color, r = 0) {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.roundRect(x, y, width, height, r);
      ctx.fill();
    }
    function dot(x, y, r, color, edge = bare, weight = 1.3) {
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      if (color) {
        ctx.fillStyle = color;
        ctx.fill();
      }
      if (edge) {
        ctx.strokeStyle = edge;
        ctx.lineWidth = weight;
        ctx.stroke();
      }
    }
    function font(size = 12, weight = 550) {
      ctx.font = weight + " " + size + 'px "Avenir Next","PingFang SC",system-ui,sans-serif';
    }
    function text(label, x, y, c = ink, size = 12, weight = 550, align = "center", max = 1000) {
      if (max < 1) return;
      font(size, weight);
      ctx.fillStyle = c;
      ctx.textAlign = align;
      ctx.textBaseline = "middle";
      ctx.fillText(String(label), x, y, max);
    }
    function headline(title, y, long, short = long, c = muted) {
      const size = compact ? 12 : 13;
      text(title, margin, y, ink, size + 1, 680, "left");
      const start = margin + ctx.measureText(title).width + 8;
      const length = w - margin - start;
      font(size, 530);
      text(ctx.measureText(long).width < length ? long : short, w - margin, y, c, size, 530, "right", length);
    }
    function target(x, y, indices, role, r = 12) {
      hits.push({ x, y, indices, role, r });
    }
    const fmt = (v) => number(v) + unit;
    ctx.save();
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    rect(0, 0, w, fullHeight, paper);
    rect(0, histBottom + 7, w, section - histBottom - 7, wash);
    line(0, histBottom + 7, w, histBottom + 7, guide);
    line(0, section, w, section, guide);

    // Draw all three panels against one linear scale, including the bars'
    // actual bin boundaries. Every bin has the same width, and the last
    // bin is closed on both ends.
    const tickWidth = Math.max(51, Math.min(123, Math.max(number(lo).length, number(hi).length) * 7.5 + 15));
    const desired = (hi - lo) / clamp(Math.floor(length / tickWidth), 2, 9);
    const magnitude = 10 ** Math.floor(Math.log10(desired));
    const step = ([1, 2, 2.5, 5, 10].find((k) => k * magnitude >= desired) || 10) * magnitude;
    const ticks = [];
    let last = -Infinity;
    for (let i = 0; i <= 12; i++) {
      const value = Number(((Math.ceil(lo / step - 1e-10) + i) * step).toPrecision(15));
      const x = X(value);
      if (x > right + 0.1) break;
      if (x < left - 0.1) continue;
      const label = number(value);
      font(11, 520);
      const width = ctx.measureText(label).width;
      const xx = clamp(x, width / 2 + 2, w - width / 2 - 2);
      if (xx - width / 2 < last + 8) continue;
      last = xx + width / 2;
      ticks.push({ x, xx, label });
      line(x, rawY - 10, x, dotY + 8, guide, 0.9, [2, 4]);
      line(x, boxY - 18, x, boxY + 19, guide, 0.8, [2, 4]);
      line(x, dotY + 8, x, dotY + 12, trace);
      text(label, xx, h - 12, muted, 11, 520);
    }
    const n = s.sampleSize;
    const { kind, heights, upper: limit } = tools.histogramScale(s, scale);
    const histBase = histBottom - 4,
      histH = histBase - 47;
    const itemCount = frame.selectedCount;
    const interval =
      s.minimum === s.maximum
        ? "同值 " + number(s.minimum)
        : "[" +
          number(g.edges[selectedBin]) +
          ", " +
          number(g.edges[selectedBin + 1]) +
          (selectedBin === g.count - 1 ? "]" : ")");
    const percent = Number(((100 * itemCount) / n).toFixed(2)) + "%";
    const measure = kind === "density" ? "频率密度" : kind === "count" ? "频数" : "频率";
    const title = scale === "density" && kind === "count" ? "同值计数" : measure + "直方图";
    headline(
      title,
      18,
      interval + "   " + itemCount + " / " + n + " 项 · " + percent,
      "第 " + (selectedBin + 1) + " 组   " + itemCount + " / " + n + " · " + percent,
    );
    if (w >= 560 && kind !== "count")
      text("柱上数字为个数", margin + title.length * 14 + 13, 18, muted, 11.5, 480, "left");
    for (const fraction of [0, 0.5, 1]) {
      const y = histBase - histH * fraction;
      line(left, y, right, y, guide);
      const amount = limit * fraction;
      if (kind === "count" && !Number.isInteger(amount)) continue;
      text(
        kind === "relative" ? number(100 * amount) + "%" : number(amount),
        left - 6,
        y,
        muted,
        10.5,
        520,
        "right",
        left - 8,
      );
    }
    const bars = [];
    const equal = s.minimum === s.maximum;
    for (const [i, count] of g.counts.entries()) {
      const active = i === selectedBin;
      const width = equal ? Math.min(length * 0.34, 88) : X(g.edges[i + 1]) - X(g.edges[i]);
      const x = equal ? X(s.minimum) - width / 2 : X(g.edges[i]);
      const size = histH * (heights[i] / limit),
        y = histBase - size;
      const cx = x + width / 2;
      if (count) {
        rect(x, y, width, size, active ? focus : fill);
        ctx.strokeStyle = active ? orange : teal;
        ctx.lineWidth = active ? 1.7 : 1;
        ctx.strokeRect(x, y, width, size);
        bars.push({ x, y, width, height: size, indices: g.members[i] });
      }
      if (width >= Math.max(13, String(count).length * 7 + 3))
        text(
          count,
          cx,
          y - 8,
          active ? orange : count ? teal : muted,
          11.5,
          active ? 740 : 610,
          "center",
          Math.max(5, width - 2),
        );
    }
    line(left, histBase, right, histBase, trace, 1.15);

    // A fence is a theoretical cut-off, not a whisker end. The drawn
    // whiskers terminate at actual observations, even when IQR is zero.
    const a = X(s.q1),
      b = X(s.q3),
      mid = X(s.median),
      low = X(s.lowerWhisker),
      high = X(s.upperWhisker);
    const fence = "围栏 [" + number(s.lowerFence) + ", " + number(s.upperFence) + "]";
    headline(
      "箱线图",
      histBottom + 26,
      fence + "   ·   异常 " + s.outlierCount + " 项",
      "四分位距 " + number(s.iqr) + " · 异常 " + s.outlierCount + " 项",
    );
    for (const t of [s.lowerFence, s.upperFence]) {
      const x = X(t);
      if (x >= left && x <= right && s.iqr > 0) line(x, boxY - 18, x, boxY + 19, rose, 1.3, [3, 3]);
    }
    line(low, boxY, high, boxY, teal, 1.8);
    for (const x of [low, high]) line(x, boxY - 10, x, boxY + 10, teal, 2);
    if (b > a) {
      rect(a, boxY - 13, b - a, 26, pale);
      ctx.strokeStyle = teal;
      ctx.lineWidth = 1.6;
      ctx.strokeRect(a, boxY - 13, b - a, 26);
    }
    line(mid, boxY - 15, mid, boxY + 15, blue, 2.6);
    const labels = [];
    function boxLabel(x, label, c) {
      font(11.5, 640);
      const width = ctx.measureText(label).width;
      const px = clamp(x, width / 2 + 6, w - width / 2 - 6);
      if (labels.some((l) => Math.abs(l.x - px) < (l.w + width) / 2 + 8)) return;
      labels.push({ x: px, w: width });
      text(label, px, boxY + 31, c, 11.5, 640);
    }
    boxLabel(mid, "中位 " + number(s.median), blue);
    boxLabel(a, "Q1 " + number(s.q1), teal);
    boxLabel(b, "Q3 " + number(s.q3), teal);
    boxLabel(low, number(s.lowerWhisker), muted);
    boxLabel(high, number(s.upperWhisker), muted);
    target(low, boxY, [s.lowerIndex], "whisker");
    target(high, boxY, [s.upperIndex], "whisker");
    function group(ids, values) {
      const byValue = new Map();
      for (const i of ids) {
        const v = values[i];
        if (!byValue.has(v)) byValue.set(v, { x: X(v), value: v, indices: [] });
        byValue.get(v).indices.push(i);
      }
      return Array.from(byValue.values());
    }
    const outsiders = group(s.outlierIndices, changed);
    for (const p of outsiders) {
      const selected = p.indices.includes(index);
      dot(p.x, boxY, selected ? 5.6 : 4.4, selected ? focus : paper, rose, 2);
      if (selected) dot(p.x, boxY, 2.1, orange, null);
      target(p.x, boxY, p.indices, "outlier", 14);
    }
    const original = source[index],
      value = changed[index];
    const changedText = original === value ? fmt(value) : fmt(original) + " → " + fmt(value);
    const position = "第 " + (index + 1) + " 项   ";
    headline(
      "样本点",
      section + 20,
      position + changedText + "   ·   横拖调整",
      position + changedText,
      orange,
    );
    text("原", left - 14, rawY, muted, 11.5);
    text("现", left - 14, dotY, ink, 11.5, 650);
    line(left, rawY, right, rawY, trace, 0.8);
    line(left, dotY + 8, right, dotY + 8, trace);
    const all = source.map((_, i) => i);
    const raw = group(all, source).sort(
      (a, b) => Number(a.indices.includes(index)) - Number(b.indices.includes(index)),
    );
    for (const p of raw) {
      const selected = p.indices.includes(index);
      dot(
        p.x,
        rawY,
        selected ? 5.1 : 3.6,
        selected ? paper : orig,
        selected ? orange : paper,
        selected ? 1.9 : 0.8,
      );
      target(p.x, rawY, p.indices, "original", 11);
    }
    if (original !== value) line(X(original), rawY + 5, X(value), dotY - 8, orange, 1.15, [3, 4]);
    const mean = X(s.mean);
    line(mean, rawY + 8, mean, dotY + 7, teal, 1.5, [3, 3]);
    line(mid, rawY + 8, mid, dotY + 7, blue, 1.4, [2, 4]);
    ctx.fillStyle = teal;
    ctx.beginPath();
    ctx.moveTo(mean - 4.7, rawY + 7);
    ctx.lineTo(mean + 4.7, rawY + 7);
    ctx.lineTo(mean, rawY + 13);
    ctx.fill();
    const middle = new Set(s.middleIndices),
      outside = new Set(s.outlierIndices);
    const rows = group(s.order, changed);
    for (const [i, p] of rows.entries())
      p.isolated = Math.min(p.x - (rows[i - 1]?.x ?? -Infinity), (rows[i + 1]?.x ?? Infinity) - p.x) > 23;
    const active = rows.find((p) => p.indices.includes(index));
    const ordered = [active, ...rows.filter((p) => p !== active)];
    const room = Math.max(1, dotY - rawY - 22);
    const lanes = [];
    for (const p of ordered) {
      p.dense = p.indices.length > 1;
      let lane = lanes.findIndex((parts) =>
        parts.every((q) => Math.abs(q.x - p.x) > (q.dense || p.dense ? 23 : 17)),
      );
      if (lane === -1) {
        lane = lanes.length;
        lanes.push([]);
      }
      lanes[lane].push(p);
      p.lane = lane;
    }
    const dy = Math.min(21, room / Math.max(1, lanes.length - 1));
    for (const p of ordered.slice().reverse()) {
      const hot = p === active,
        center = p.indices.some((i) => middle.has(i)),
        out = outside.has(p.indices[0]);
      const y = dotY - p.lane * dy,
        count = p.indices.length;
      const counted = count > 1 && (hot || p.isolated || dy >= 12);
      const r = counted
        ? count > 99
          ? 11
          : count > 9
            ? 9.5
            : 8.5
        : hot
          ? 7
          : p.isolated
            ? 5.7
            : clamp(dy * 0.4, 1.35, 5.7);
      if (center) dot(p.x, y, r + 2.6, paper, blue, 1.6);
      dot(
        p.x,
        y,
        r,
        hot ? focus : out ? rose : teal,
        hot ? (out ? rose : orange) : bare,
        hot ? 2 : r > 3 ? 1.2 : 0.45,
      );
      if (counted) text(count, p.x, y + 0.25, hot ? ink : bare, 10.5, 740, "center", 2 * r - 1);
      target(p.x, y, p.indices, "current", Math.max(11, r + 5));
    }
    if (lens && h < fullHeight) {
      rect(0, h, w, 88, wash);
      line(0, h, w, h, guide);
      const local = rows.filter(({ value }) => value >= lens.lo && value <= lens.hi);
      const size = local.reduce((n, p) => n + p.indices.length, 0);
      headline(
        "点列局部放大",
        h + 17,
        "仅放大 " + size + " 项 · 统计仍取全部样本",
        "局部 " + size + " 项 · 共 " + n + " 项",
      );
      const y = h + 47;
      const D = (v) => left + (length * (v - lens.lo)) / (lens.hi - lens.lo);
      line(left, y, right, y, trace);
      const gap = length / Math.max(1, local.length);
      let rightEdge = -Infinity;
      for (const p of [...local.filter((q) => q !== active), ...(local.includes(active) ? [active] : [])]) {
        const px = D(p.value),
          hot = p === active;
        const r = hot ? 6 : clamp(gap / 3, 2.1, 5);
        if (p.indices.some((i) => middle.has(i))) dot(px, y, r + 2.5, paper, blue, 1.6);
        dot(
          px,
          y,
          r,
          hot ? focus : outside.has(p.indices[0]) ? rose : teal,
          hot ? orange : paper,
          hot ? 1.9 : 0.9,
        );
        target(px, y, p.indices, "detail", 12);
      }
      for (const p of local) {
        const label = number(p.value),
          px = D(p.value);
        font(11, 550);
        const tw = ctx.measureText(label).width;
        const at = clamp(px, tw / 2 + 3, w - tw / 2 - 3);
        if (at - tw / 2 < rightEdge + 8) continue;
        text(label, at, h + 69, p === active ? orange : muted, 11, 550);
        rightEdge = at + tw / 2;
      }
    }
    ctx.restore();
    view = { axis, left, right, hits, bars, frame, ticks, histBottom, boxY, rawY, dotY, detail: lens };
    return view;
  }

  function bind(canvas, edit) {
    canvas.tabIndex = 0;
    canvas.style.touchAction = "pan-y";
    canvas.setAttribute(
      "aria-label",
      "上下方向键按原编号选样本，左右键改值。横拖点列调整一项，点同值标记可逐项切换。",
    );
    const locate = (e) => {
      const b = canvas.getBoundingClientRect();
      return { x: e.clientX - b.left, y: e.clientY - b.top };
    };
    function nearest({ x, y }) {
      let hit,
        best = Infinity;
      for (const p of view.hits) {
        const distance = Math.hypot(p.x - x, p.y - y);
        if (distance <= p.r && distance <= best) {
          best = distance;
          hit = p;
        }
      }
      if (hit) return hit;
      return view.bars.find((b) => x >= b.x && x <= b.x + b.width && y >= b.y - 3 && y <= b.y + b.height);
    }
    const choose = (p, cycle) => {
      const { index, changed } = view.frame;
      const old = p.indices.indexOf(index);
      const next = old < 0 ? p.indices[0] : cycle ? p.indices[(old + 1) % p.indices.length] : index;
      return { index: next, value: p.role === "original" ? source[next] : changed[next] };
    };
    function move(e) {
      if (!view) return;
      const at = locate(e);
      if (!drag) {
        const hit = nearest(at);
        canvas.style.cursor = hit ? (hit.role ? "ew-resize" : "pointer") : "default";
        return;
      }
      if (e.pointerId !== drag.pointer || !drag.hit.role) return;
      const dx = at.x - drag.x;
      if (!drag.moved && Math.abs(dx) < 2) return;
      drag.moved = true;
      const { lo, hi } = drag.hit.role === "detail" ? drag.detail : drag.axis;
      const { step } = drag.axis;
      const next = snap(clamp(drag.start.value + (dx * (hi - lo)) / drag.width, lo, hi), step);
      if (next === drag.last) return;
      drag.last = next;
      edit({ index: drag.start.index, value: next }, false);
    }
    canvas.addEventListener("pointerdown", (e) => {
      if (!view || drag || e.button !== 0) return;
      const at = locate(e),
        hit = nearest(at);
      if (!hit) return;
      e.preventDefault();
      canvas.setPointerCapture(e.pointerId);
      drag = {
        pointer: e.pointerId,
        hit,
        x: at.x,
        axis: view.axis,
        detail: view.detail,
        width: view.right - view.left,
        start: choose(hit, false),
      };
      canvas.style.cursor = hit.role ? "ew-resize" : "pointer";
    });
    canvas.addEventListener("pointermove", move);
    const release = (e) => {
      if (!drag || e.pointerId !== drag.pointer) return;
      if (e.type === "pointerup") move(e);
      const last = drag;
      drag = undefined;
      if (last.moved) edit({ index: last.start.index, value: last.last }, true);
      else if (e.type === "pointerup") edit(choose(last.hit, true), true);
    };
    for (const k of ["pointerup", "pointercancel", "lostpointercapture"]) canvas.addEventListener(k, release);
    canvas.addEventListener(
      "keydown",
      (e) => {
        if (!view || e.altKey || e.ctrlKey || e.metaKey) return;
        const {
          frame: { index, changed, stats },
          axis,
        } = view;
        let i = index,
          v = changed[index];
        if (e.key === "ArrowLeft" || e.key === "ArrowRight")
          v = snap(v + (e.key === "ArrowLeft" ? -1 : 1) * (e.shiftKey ? 10 : 1) * axis.step, axis.step);
        else if (e.key === "ArrowUp" || e.key === "ArrowDown") {
          i = clamp(index + (e.key === "ArrowUp" ? -1 : 1), 0, source.length - 1);
          v = changed[i];
        } else if (e.key === "Home" || e.key === "End") {
          i = stats.order.at(e.key === "Home" ? 0 : -1);
          v = changed[i];
        } else if (e.key.toLowerCase() === "r") v = source[i];
        else return;
        e.preventDefault();
        e.stopImmediatePropagation();
        edit({ index: i, value: v }, true);
      },
      true,
    );
  }
  return {
    number,
    range,
    snap,
    paint,
    bind,
    minHeight,
    reset() {
      drag = view = undefined;
    },
  };
}
