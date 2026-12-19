import { element } from "./lab-dom.mjs";

const svg = (parent, name, attrs = {}) => {
  const node = document.createElementNS("http://www.w3.org/2000/svg", name);
  for (const k in attrs) node.setAttribute(k, String(attrs[k]));
  parent.append(node);
  return node;
};
const append = (parent, tag, cls, text) => {
  const child = element(tag, text, cls);
  parent.append(child);
  return child;
};

// Adjacent layers are sorted by the mean position of their prerequisites.
// Keep this order fixed when changing the serial prefix so the learner can
// watch a task become ready without having to find it again.
function layout(model) {
  const {
    cycle,
    layers,
    source: { nodes, edges },
  } = model;
  if (cycle)
    return {
      columns: cycle.slice(0, -1).map((v) => [v]),
      links: cycle.slice(1).map((v, i) => [cycle[i], v]),
    };
  const position = new Map();
  const columns = layers.map((layer) => {
    const mean = (v) => {
      const incoming = edges.filter((e) => e[1] === v).map(([u]) => position.get(u));
      return incoming.reduce((x, y) => x + y, 0) / (incoming.length || 1);
    };
    const order = [...layer].sort((a, b) => mean(a) - mean(b));
    order.forEach((v, i) => position.set(v, (i + 0.5) / order.length));
    return order;
  });
  if (edges.length <= 16) return { columns, links: edges };
  // Hide only transitive shortcuts in a dense drawing. The full original
  // relation stays available in the edge list and the constraint checks.
  const reach = new Map(nodes.map((v) => [v, new Set()]));
  for (const layer of [...layers].reverse())
    for (const u of layer)
      for (const [a, b] of edges)
        if (a === u) {
          reach.get(u).add(b);
          for (const w of reach.get(b)) reach.get(u).add(w);
        }
  const links = edges.filter(([u, v]) => !edges.some(([a, b]) => u === a && b !== v && reach.get(b).has(v)));
  return { columns, links };
}
function draw(svgRoot, boxes, columns, links, model, frame) {
  const r = svgRoot.getBoundingClientRect();
  if (!r.width || !r.height) return;
  svgRoot.replaceChildren();
  const points = new Map();
  for (const [v, el] of boxes) {
    const a = el.getBoundingClientRect();
    points.set(v, {
      l: a.left - r.left,
      r: a.right - r.left,
      y: (a.top + a.bottom) / 2 - r.top,
      b: a.bottom - r.top,
      x: (a.left + a.right) / 2 - r.left,
      j: columns.findIndex((layer) => layer.includes(v)),
    });
  }
  const done = new Set(frame.prefix),
    active = new Set(frame.branches.map((b) => b.node));
  function offset(u, v, enter) {
    const peers = links
      .filter(([x, y]) => (enter ? y === v : x === u))
      .map(([x, y]) => points.get(enter ? x : y));
    if (peers.length < 2) return 0;
    peers.sort((a, b) => a.y - b.y || a.x - b.x);
    return (
      (peers.indexOf(points.get(enter ? u : v)) - (peers.length - 1) / 2) *
      Math.min(13, 26 / (peers.length - 1))
    );
  }
  let lane = 0;
  for (const [u, v] of links) {
    const a = points.get(u),
      b = points.get(v),
      over = b.j - a.j;
    const bad = model.cycle || model.candidate?.violations.some(([x, y]) => x === u && y === v);
    const color = bad ? "#b34229" : !done.has(u) ? "#95a9b4" : active.has(v) ? "#2778a2" : "#1d8b77";
    let x = a.r + 1,
      y = a.y + offset(u, v, false),
      end = b.l - 2,
      h = b.y + offset(u, v, true),
      path,
      head;
    if (over === 1) {
      const mid = (x + end) / 2;
      path = "M " + x + " " + y + " C " + mid + " " + y + " " + mid + " " + h + " " + (end - 5) + " " + h;
      head = end + "," + h + " " + (end - 7) + "," + (h - 3.7) + " " + (end - 7) + "," + (h + 3.7);
    } else if (over > 1) {
      const stride = r.width / columns.length;
      const left = (a.j + 1) * stride - 5,
        right = b.j * stride + 5;
      const floor = r.height - 8 - (lane++ % 5) * 6;
      path =
        "M " +
        x +
        " " +
        y +
        " Q " +
        left +
        " " +
        y +
        " " +
        left +
        " " +
        (y + 10) +
        " V " +
        (floor - 6) +
        " Q " +
        left +
        " " +
        floor +
        " " +
        (left + 6) +
        " " +
        floor +
        " H " +
        (right - 6) +
        " Q " +
        right +
        " " +
        floor +
        " " +
        right +
        " " +
        (floor - 6) +
        " V " +
        (h + 9) +
        " Q " +
        right +
        " " +
        h +
        " " +
        (end - 5) +
        " " +
        h;
      head = end + "," + h + " " + (end - 7) + "," + (h - 3.7) + " " + (end - 7) + "," + (h + 3.7);
    } else {
      const floor = r.height - 7;
      x = a.x;
      y = a.b + 2;
      end = b.x;
      h = b.b + 2;
      path =
        u === v
          ? "M " +
            (a.r + 1) +
            " " +
            a.y +
            " C " +
            (a.r + 32) +
            " " +
            a.y +
            " " +
            end +
            " " +
            (h + 61) +
            " " +
            end +
            " " +
            (h + 5)
          : "M " +
            x +
            " " +
            y +
            " V " +
            (floor - 12) +
            " Q " +
            x +
            " " +
            floor +
            " " +
            (x - 12) +
            " " +
            floor +
            " H " +
            (end + 12) +
            " Q " +
            end +
            " " +
            floor +
            " " +
            end +
            " " +
            (floor - 12) +
            " V " +
            (h + 5);
      head = end + "," + h + " " + (end - 3.7) + "," + (h + 7) + " " + (end + 3.7) + "," + (h + 7);
    }
    const g = svg(svgRoot, "g", { "data-from": u, "data-to": v, style: "color:" + color });
    svg(g, "path", { d: path, fill: "none", stroke: "#fff", "stroke-width": 4.6 });
    svg(g, "path", { d: path, fill: "none", stroke: "currentColor", "stroke-width": bad ? 2.4 : 1.9 });
    svg(g, "polygon", { points: head, fill: "currentColor" });
  }
}

export function dependencyPlot(host, model, frame, select) {
  const { columns, links } = layout(model);
  const cells = new Map(),
    levels = new Map();
  columns.forEach((layer, i) => layer.forEach((v) => levels.set(v, i)));
  const scroller = append(host, "div", "tp-scroll");
  const grid = append(scroller, "div", "tp-grid");
  const wide = Math.max(...model.source.nodes.map((x) => [...x].length));
  const size = wide <= 2 ? 42 : wide <= 4 ? 70 : 106;
  const long = links.filter(([u, v]) => levels.get(v) > levels.get(u) + 1).length;
  grid.style.setProperty("--tp-cols", columns.length);
  grid.style.setProperty("--tp-min", size + 40 + "px");
  grid.style.setProperty("--tp-size", size + "px");
  grid.style.setProperty("--tp-font", wide <= 2 ? "16px" : wide <= 4 ? "14px" : "12px");
  grid.style.setProperty(
    "--tp-lanes",
    model.cycle ? "42px" : long ? 14 + Math.min(5, long) * 6 + "px" : "0px",
  );
  const lines = svg(grid, "svg", { "aria-hidden": "true" });
  for (const [i, layer] of columns.entries()) {
    const column = append(grid, "div", "tp-column");
    const name = model.cycle ? "环上 " + (i + 1) : "第 " + (i + 1) + " " + model.source.unit;
    append(column, "div", "tp-layer", name);
    const row = append(
      column,
      "div",
      columns.length === 1 && layer.length > 1 ? "tp-space tp-independent" : "tp-space",
    );
    for (const v of layer) {
      const missing = model.source.edges
        .filter(([a, b]) => b === v && !frame.prefix.includes(a))
        .map(([a]) => a);
      const completed = frame.prefix.indexOf(v);
      const item = append(row, "button", "tp-node", v);
      item.type = "button";
      item.dataset.node = v;
      item.dataset.state = model.cycle
        ? "cycle"
        : completed >= 0
          ? "done"
          : missing.length
            ? "waiting"
            : "ready";
      item.title =
        v +
        " · " +
        (model.cycle
          ? "环上节点"
          : completed >= 0
            ? "已完成第 " + (completed + 1) + " 项"
            : missing.length
              ? "还需要 " + missing.join("、")
              : "可选为下一项");
      item.setAttribute("aria-label", item.title);
      item.onclick = () => select(v, missing);
      cells.set(v, item);
    }
  }
  const key = append(host, "div", "tp-key");
  if (model.cycle) append(key, "span", "tp-alert", "只突出显示构成环的节点与有向边");
  else {
    for (const [state, label] of [
      ["done", "已完成"],
      ["ready", "可选"],
      ["waiting", "待解锁"],
    ]) {
      const legend = append(key, "span", "", label);
      legend.dataset.state = state;
    }
    if (links.length < model.source.edges.length)
      append(key, "span", "", "省略 " + (model.source.edges.length - links.length) + " 条传递边");
  }
  if (model.source.edges.length) {
    const edges = append(host, "details", "tp-edges");
    append(edges, "summary", "", "全部约束 · " + model.source.edges.length + " 条");
    append(edges, "div", "", model.source.edges.map(([a, b]) => a + " → " + b).join("　"));
  }
  const hint = append(key, "span", "", "滑动查看全图");
  const redraw = () => {
    draw(lines, cells, columns, links, model, frame);
    hint.hidden =
      scroller.scrollWidth <= scroller.clientWidth + 1 && scroller.scrollHeight <= scroller.clientHeight + 1;
  };
  redraw();
  const observer = new ResizeObserver(redraw);
  observer.observe(grid);
  observer.observe(scroller);
  return () => observer.disconnect();
}
