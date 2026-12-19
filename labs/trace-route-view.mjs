import { element } from "./lab-dom.mjs";
import { routePath, routeValue, routeWeight } from "./trace-route-model.mjs";
import { paintRoute } from "./trace-route-plot.mjs";

const css = `
.stage[data-panel=route]{background:#fafcfb;grid-template-columns:minmax(0,1fr);font-variant-numeric:tabular-nums;gap:10px}
.rg-bar,.rg-line,.rg-edit,.rg-tape{display:flex;align-items:center;gap:7px;flex-wrap:wrap}
.rg-bar{justify-content:space-between;color:#4b626f;font-size:13px}
.rg-bar strong{font-size:17px;letter-spacing:.3px;color:#1c4052;overflow-wrap:anywhere}
.rg-count{color:#305fa6;font-weight:650}
.rg-box{display:grid;grid-template-columns:minmax(0,1fr) minmax(190px,29%);border:1px solid #dbe5e4;border-radius:10px;overflow:hidden;background:#fff}
.rg-plot{position:relative;align-self:stretch;background:#fbfdfd;min-height:268px}
.rg-plot canvas{height:100%;position:absolute;inset:0}
.rg-plot .rg-hit{position:absolute;background:transparent;min-height:0;padding:0;border:1px solid transparent;z-index:1}
.rg-plot .rg-hit:hover,.rg-plot .rg-hit:focus-visible{box-shadow:0 0 0 3px #c3742f38;border-color:#b45d26}
.rg-side{display:flex;flex-direction:column;justify-content:space-between;padding:9px 10px;gap:5px;border-left:1px solid #dbe5e4}
.rg-values{width:100%;border-spacing:0 3px;text-align:center;table-layout:fixed}
.rg-values td,.rg-values th{padding:5px 2px;overflow-wrap:anywhere;line-height:1.3}
.rg-values th{color:#586d77;font-size:12px;font-weight:600}
.rg-values td{font-size:14px}
.rg-values td:nth-child(2){font-weight:700;color:#223e47}
.rg-values td:first-child{border-radius:6px 0 0 6px}
.rg-values td:last-child{border-radius:0 6px 6px 0}
.rg-values tr.rg-done td{background:#e5f4ef;color:#0b685c}
.rg-values tr.rg-now td{background:#e5edf9;color:#305fa6}
.rg-fine{font-size:12px;color:#586d77}
.rg-paths{background:#fff;border:1px solid #dbe5e4;border-radius:9px;padding:8px 12px;display:grid;gap:4px}
.rg-line{color:#0b796a;overflow-wrap:anywhere}
.rg-line.rg-alt{color:#75539d}
.rg-line b{font-size:15px}
.rg-line::before{content:'';width:22px;border-top:3px solid}
.rg-line.rg-alt::before{border-top:2px dashed}
.rg-number{margin-left:auto;font-size:15px}
.rg-line button,.rg-tape button{font-size:13px;min-height:30px;overflow-wrap:anywhere;padding:4px 9px}
.rg-tape button[aria-pressed=true]{background:#305fa6;border-color:#305fa6}
.rg-tape button.rg-prior{background:#e4f4ed;border-color:#c4e2dc;color:#0c6e62}
.rg-edit select,.rg-edit input{border:1px solid #c6d5d3;background:white;border-radius:7px;padding:5px 8px;height:34px;font:inherit;color:inherit;min-width:0;max-width:100%}
.rg-edit select{max-width:min(100%,240px)}
.rg-edit input{width:108px}
.rg-edit button{min-height:34px}
.rg-list{display:flex;gap:5px;flex-wrap:wrap}
.rg-list button{font-size:12px;min-height:27px;padding:3px 6px;overflow-wrap:anywhere}
.rg-list summary{width:100%;cursor:pointer;color:#315fa7}
.rg-error{color:#9b3321}
.rg-events{display:grid;gap:3px;font-size:13px;color:#3a5260}
.rg-events span{font-weight:700;color:#315fa7}
.rg-events span.rg-alt{color:#75539d}
@media(max-width:610px){
.stage[data-panel=route]{padding:9px}.rg-box{grid-template-columns:minmax(0,1fr)}.rg-side{border:0;border-top:1px solid #dbe5e4}
.rg-plot{min-height:230px}.rg-edit{gap:5px}.rg-edit select{max-width:37%;flex-grow:1}.rg-edit input{width:25%;flex-grow:1}
.rg-values td,.rg-values th{padding:3px}.rg-line,.rg-edit{font-size:13px}
}
`;
const add = (host, cls, text, tag = "div") => {
  const node = element(tag, text, cls);
  host.append(node);
  return node;
};
export function routeScene(lab, model) {
  const { scene, stage, state, set, button, animate, status, canvasView } = lab;
  const { source: s, total } = model;
  stage.dataset.panel = "route";
  stage.parentElement.querySelector(".metrics").hidden = true;
  stage.append(element("style", css));
  const bar = add(stage, "rg-bar");
  add(bar, "", s.source + " → " + s.target + " · " + (s.directed ? "有向图" : "无向图"), "strong");
  const count = add(bar, "rg-count");
  const tape = add(stage, "rg-tape");
  const box = add(stage, "rg-box");
  const plot = add(box, "rg-plot"),
    side = add(box, "rg-side");
  plot.setAttribute("aria-label", "边上的数字为权重，点按选择。蓝色表示本轮取出的点，绿色为当前前驱链。");
  const table = add(side, "rg-values", undefined, "table");
  const heading = table.createTHead().insertRow();
  for (const title of ["顶点", "距离", "前驱"]) heading.append(element("th", title));
  const body = table.createTBody();
  add(side, "rg-fine", "同距按表中顺序取出");
  const paths = add(stage, "rg-paths");
  const events = add(stage, "rg-events");
  const catalogue = add(stage, "rg-list", undefined, "details");
  add(catalogue, "", "查看完整边表并选边修改", "summary");
  const full = add(catalogue, "rg-list");
  const edit = add(stage, "rg-edit");
  const choose = add(edit, "", undefined, "select");
  choose.setAttribute("aria-label", "选择边");
  const input = add(edit, "", undefined, "input");
  input.type = "number";
  input.min = "0";
  input.max = "1000000";
  input.step = "any";
  input.inputMode = "decimal";
  input.setAttribute("aria-label", "边权");
  const warn = add(stage, "rg-error");
  warn.setAttribute("role", "alert");
  warn.hidden = true;
  let frame,
    editing = -1,
    option = 0,
    lastKey = "";
  const edgeText = (i, g) => {
    const [u, v, w] = g.edges[i];
    return u + (s.directed ? " → " : " — ") + v + " · " + w;
  };
  const restore = () => {
    warn.hidden = true;
    choose.value = String(editing);
    input.value = editing < 0 ? "" : String(frame.source.edges[editing][2]);
    input.disabled = editing < 0;
    apply.disabled = editing < 0;
  };
  const pick = (i, focus = false) => {
    stop();
    editing = i;
    restore();
    paint();
    if (focus) {
      input.focus({ preventScroll: true });
      input.select();
    }
  };
  choose.add(new Option("点图中数字改权", -1));
  s.edges.forEach((e, i) => choose.add(new Option(edgeText(i, s), i)));
  choose.onchange = () => pick(Number(choose.value));
  const commit = () => {
    if (editing < 0) return;
    if (!routeWeight(input.valueAsNumber)) {
      warn.textContent = "请填 0 至 100 万的数，最多四位小数。原边权未变。";
      warn.hidden = false;
      return;
    }
    const next = input.valueAsNumber;
    stop();
    option = 0;
    warn.hidden = true;
    set({ ["weight" + (editing + 1)]: next });
    restore();
  };
  const apply = button("修改并重算", commit, false, edit);
  input.onkeydown = (e) => {
    if (e.key === "Enter") commit();
    if (e.key === "Escape") restore();
  };
  const stop = animate("逐轮播放", "cursor", total, 0.78, { min: 1, once: true, discrete: true });
  const go = (cursor) => {
    stop();
    set({ cursor });
  };
  const prev = button("上一步", () => go(state.cursor - 1)),
    next = button("下一步", () => go(state.cursor + 1));
  const end = button("看结果", () => go(total));
  const marks = Array.from({ length: total }, (_, i) => button("", () => go(i + 1), false, tape));
  const rows = s.edges.map((_, i) => button("", () => pick(i, true), false, full));
  const hits = s.edges.map((_, i) => {
    const hit = button("", () => pick(i, true), false, plot);
    hit.className = "rg-hit";
    return hit;
  });
  const compare = () => (frame.fixed ? frame.final.alternatives[option] : undefined);
  const paint = canvasView(plot, (ctx, w, h) => {
    const { labels, aliases } = paintRoute(ctx, w, h, frame, editing, compare());
    const visible = new Set(labels.map((l) => l.id));
    catalogue.hidden = visible.size === s.edges.length && s.edges.length <= 8;
    rows.forEach((row, i) => {
      row.textContent = edgeText(i, frame.source);
      row.setAttribute("aria-pressed", String(i === editing));
    });
    hits.forEach((hit, i) => (hit.hidden = !visible.has(i)));
    for (const { id, x, y, width, height } of labels) {
      const hit = hits[id];
      const title = "改权 " + edgeText(id, frame.source);
      hit.setAttribute("aria-label", title);
      hit.title = title;
      Object.assign(hit.style, {
        left: x - (width + 3) / 2 + "px",
        top: y - (height + 3) / 2 + "px",
        width: width + 3 + "px",
        height: height + 3 + "px",
      });
    }
    body.replaceChildren();
    s.nodes.forEach((name, i) => {
      const row = body.insertRow();
      row.className = frame.current === name ? "rg-now" : frame.order.includes(name) ? "rg-done" : "";
      const show = name === aliases[i] ? name : aliases[i] + " · " + name;
      for (const text of [show, routeValue(frame.distances[i]), frame.parents[i] ?? "—"])
        row.insertCell().textContent = text;
    });
  });
  function showPaths() {
    paths.replaceChildren();
    const { route, history, final, fixed, read, cursor } = frame;
    const primary = add(paths, "rg-line");
    add(
      primary,
      "",
      fixed ? "程序选中" : route.length ? "暂定路线" : cursor === total ? "终点不可达" : "尚未到达",
      "span",
    );
    if (route.length) add(primary, "", routePath(route), "b");
    add(primary, "rg-number", "距离 " + routeValue(read.distance), "b");
    const alternate = compare();
    if (alternate) {
      const secondary = add(paths, "rg-line rg-alt");
      add(secondary, "", "等长未选", "span");
      add(secondary, "", routePath(alternate), "b");
      if (final.alternatives.length > 1)
        button(
          "换一条",
          () => {
            option = (option + 1) % final.alternatives.length;
            showPaths();
            paint();
          },
          false,
          secondary,
        );
      add(secondary, "rg-number", "距离 " + routeValue(read.distance), "b");
    }
    const timeline = [...(s.target !== s.source ? ["∞"] : []), ...history.map((h) => h.value)];
    add(
      paths,
      "rg-fine",
      s.target +
        " 暂定距离　" +
        timeline.join(" → ") +
        (fixed ? "　·　" + final.count + " 条最短简单路径" : ""),
    );
    if (fixed && final.zeroCycle) add(paths, "rg-fine", "存在零权环。若允许重复顶点，等长走法有无穷多条。");
  }
  return {
    cues: Object.fromEntries(scene.input.landmarks.map((cursor, i) => ["stop" + i, () => ({ cursor })])),
    stop,
    chapter() {
      const i = scene.input.landmarks.indexOf(state.cursor);
      return i < 0 ? undefined : i;
    },
    reset() {
      stop();
      editing = -1;
      option = 0;
      lastKey = "";
      set(scene.defaults);
    },
    render() {
      const current = model.frame(state);
      const key = current.source.edges.map((e) => e[2]).join(",");
      const changed = key !== lastKey;
      frame = current;
      if (changed) {
        option = 0;
        lastKey = key;
        frame.source.edges.forEach((_, i) => (choose.options[i + 1].text = edgeText(i, frame.source)));
        restore();
      }
      const { cursor, current: v, order, events: changes, final, tie } = frame;
      prev.disabled = cursor === 1;
      next.disabled = end.disabled = cursor === total;
      count.textContent =
        (v ? "取出 " + v + "　·　" : "初始化　·　") + "已确定 " + order.length + " / " + s.nodes.length;
      marks.forEach((m, i) => {
        m.textContent = i >= cursor ? "第 " + i + " 轮" : i ? i + " · " + final.order[i - 1] : "初始";
        m.className = i + 1 < cursor ? "rg-prior" : "";
        m.setAttribute("aria-pressed", String(i === cursor - 1));
      });
      paint();
      showPaths();
      events.replaceChildren();
      if (tie.length > 1) add(events, "", "同距并列 " + tie.join("、") + "，按表序先取出 " + v + "。");
      for (const e of changes) {
        const row = add(events, "");
        add(row, e.result === "equal" ? "rg-alt" : "", e.from + " → " + e.to + "　", "span");
        const d = frame.distances[s.nodes.indexOf(e.from)];
        const note =
          e.result === "better"
            ? " < " + routeValue(e.before) + "，前驱改为 " + e.via
            : e.result === "equal"
              ? "，等长，" + (e.via === null ? "起点不设前驱" : "仍保留前驱 " + e.via)
              : " > " + e.before + "，不更新";
        row.append(document.createTextNode(d + " + " + e.weight + " = " + e.candidate + note + "。"));
      }
      if (!changes.length)
        add(events, "", v ? v + " 没有出边，本轮没有距离更新。" : "起点距离为 0，其他顶点暂记为 ∞。");
      status.textContent =
        cursor === total && !frame.fixed
          ? "可达顶点均已取出，无法从 " + s.source + " 到达 " + s.target + "。"
          : "每轮取出暂定距离最小的未确定顶点。只有距离严格变小时才改前驱，等长时保留原记录。";
      return frame.read;
    },
  };
}
