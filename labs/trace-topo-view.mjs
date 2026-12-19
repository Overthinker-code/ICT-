import { element } from "./lab-dom.mjs";
import { dependencyPlot } from "./trace-topo-plot.mjs";
import { candidateDetail } from "./trace-topo-model.mjs";

const styles = `
.stage[data-panel=topo]{grid-template-columns:minmax(0,1fr);background:#f5faf9;padding:12px;container-type:inline-size}
.tp-panel{display:grid;gap:10px;color:#193e49;font-variant-numeric:tabular-nums;min-width:0}
.tp-pair{display:grid;gap:10px;grid-template-columns:minmax(0,1.33fr) minmax(0,1fr)}
.tp-pair.tp-wide{grid-template-columns:minmax(0,1fr)}
.tp-board,.tp-choices,.tp-check{border-radius:12px;border:1px solid #dae7e4;background:white;min-width:0;padding:12px}
.tp-board{display:flex;flex-direction:column;gap:8px}
.tp-heading,.tp-nav,.tp-key,.tp-choices,.tp-row,.tp-check{display:flex;align-items:center;gap:7px;flex-wrap:wrap}
.tp-heading{justify-content:space-between}
.tp-heading strong{font-size:15px;letter-spacing:.4px}
.tp-count{color:#146f60;font-weight:650;font-size:14px;padding:3px 8px;border-radius:7px;background:#e3f4ed;overflow-wrap:anywhere}
.tp-list .tp-count{color:#285a8f;background:#eaf2fd}
.tp-scroll,.tp-pages,.tp-steps,.tp-edges>div{overflow:auto;scrollbar-width:thin;min-width:0}
.tp-scroll{max-height:246px;flex:1 0 auto}
.tp-grid{display:grid;position:relative;grid-template-columns:repeat(var(--tp-cols),minmax(var(--tp-min),1fr));min-width:calc(var(--tp-cols)*var(--tp-min));min-height:170px;padding-bottom:var(--tp-lanes)}
.tp-grid>svg{position:absolute;inset:0;width:100%;height:100%;pointer-events:none}
.tp-column{display:grid;grid-template-rows:auto 1fr;min-width:0}
.tp-column:nth-of-type(odd){background:#f6f9fa;border-radius:8px}
.tp-layer{padding-top:8px;text-align:center;color:#5d7482;font-size:12px}
.tp-space{display:flex;flex-direction:column;gap:12px;justify-content:space-evenly;align-items:center;padding:10px 0}
.tp-independent{display:grid;grid-template-columns:repeat(auto-fit,minmax(var(--tp-size),1fr));justify-items:center;padding-inline:8px}
.tp-panel [data-state=done]{--tp-bg:#147866;--tp-ink:white;--tp-line:#147866}
.tp-panel [data-state=ready]{--tp-bg:#e7f1ff;--tp-ink:#225793;--tp-line:#3776bd}
.tp-panel [data-state=waiting]{--tp-bg:#f5f7f8;--tp-ink:#556d7a;--tp-line:#b7c8ce}
.tp-panel [data-state=cycle]{--tp-bg:#fff1e8;--tp-ink:#9e4325;--tp-line:#bc6140}
.tp-panel .tp-node{font-size:var(--tp-font,16px);font-weight:670;border:1.8px solid var(--tp-line);color:var(--tp-ink);background:var(--tp-bg);width:var(--tp-size);min-height:42px;border-radius:13px;line-height:1.3;padding:4px;overflow-wrap:anywhere;position:relative}
.tp-panel .tp-node:hover{box-shadow:0 0 0 3px #9cb9cb40}
.tp-panel .tp-node[data-hint]{background:#fff0dc;border-color:#b76828;color:#85431a}
.tp-key{gap:7px 14px;justify-content:center;font-size:12px;color:#526c75}
.tp-key [data-state]:before{display:inline-block;content:'';width:10px;height:10px;margin-right:5px;border-radius:3px;background:var(--tp-bg);border:1px solid var(--tp-line);vertical-align:-1px}
.tp-edges{font-size:12px;color:#55717a}
.tp-edges summary{text-align:center;cursor:pointer}
.tp-edges>div{margin-top:6px;max-height:80px;overflow-wrap:anywhere}
.tp-pages{display:grid;gap:5px;align-content:start;flex:1}
.tp-panel .tp-row{display:grid;grid-template-columns:24px minmax(0,1fr);min-width:100%;width:max-content;gap:10px;padding:5px 9px;text-align:left;border:1px solid transparent;background:#f6f9fa;color:#4b6470;border-radius:8px}
.tp-panel .tp-wide .tp-row{width:100%;grid-template-columns:auto minmax(0,1fr)}
.tp-wide .tp-run{flex-wrap:wrap;justify-content:start;row-gap:4px}
.tp-wide .tp-run b{max-width:100%;overflow-wrap:anywhere;white-space:normal}
.tp-panel .tp-row[data-other]{color:#71818a;background:#fbfcfc}
.tp-panel .tp-row[aria-pressed=true]{background:#eef5ff;border-color:#8eb3df;color:#204f86}
.tp-panel .tp-row:hover{border-color:#4381c3}
.tp-row small{font-size:12px;color:#6a808b;font-weight:500}
.tp-run{display:flex;align-items:center;white-space:nowrap;font-size:14px;font-weight:600;gap:5px;justify-content:space-around}
.tp-run i{font-size:12px;font-style:normal;opacity:.65;font-weight:450}
.tp-run b{font-weight:650;line-height:24px;padding-inline:3px;border-radius:5px}
.tp-run b[data-state]{background:var(--tp-bg);color:var(--tp-ink)}
.tp-nav{justify-content:center;flex-wrap:nowrap}
.tp-panel .tp-nav button,.tp-nav input{padding:3px 8px;min-width:0;font-size:12px;color:#355963;border:1px solid #d5e2e6;background:#fff;border-radius:7px;min-height:30px}
.tp-panel .tp-nav button:disabled{opacity:.5}
.tp-nav input{width:5em;flex:1;text-align:center}
.tp-index{font-size:12px;text-align:center;color:#55717a;overflow-wrap:anywhere}
.tp-choices{gap:9px 12px;padding:9px 12px;font-size:13px}
.tp-choices strong{color:#126753;font-weight:650}
.tp-steps{display:flex;align-items:center;flex-wrap:wrap;gap:8px;max-width:100%;max-height:83px;padding-block:2px}
.tp-panel .tp-branch{flex-shrink:0;display:flex;align-items:center;gap:9px;line-height:22px;padding:5px 11px;border-radius:9px;background:#eff6ff;color:#23548b;border:1px solid #c5d9ef;font-weight:650}
.tp-panel .tp-branch:hover{background:#e2efff;border-color:#628fc6}
.tp-branch small{font-size:12px;font-weight:520}
.tp-tail{color:#506975;font-size:12px;margin-left:auto}
.tp-alert,.tp-check{color:#913d20}
.tp-check{font-size:13px;overflow-wrap:anywhere;max-height:95px;overflow:auto;background:#fff8ee;border-color:#f2dbbc}
.tp-check[data-valid=true]{color:#116756;background:#ecf8f1;border-color:#d4e9df}
.tp-loop{color:#8d422b;font-size:14px;line-height:1.6;overflow-wrap:anywhere}
.tp-panel button:focus-visible,.tp-panel input:focus-visible{outline:2px solid #217969;outline-offset:-2px}
@container(max-width:565px){
 .tp-pair{grid-template-columns:minmax(0,1fr)}
 .tp-board{padding:9px;gap:6px}
 .tp-grid{min-height:142px}
 .tp-panel .tp-row{padding:3px 8px}
 .tp-choices{padding:7px 9px}
 .tp-list .tp-count{font-size:13px}
}
`;
function add(parent, tag, name, text) {
  const node = element(tag, text, name);
  parent.append(node);
  return node;
}
function action(parent, cls, text, key, run) {
  const node = add(parent, "button", cls, text);
  node.type = "button";
  node.dataset.focus = key;
  node.onclick = run;
  return node;
}
function board(parent, title, count, extra = "") {
  const block = add(parent, "div", "tp-board " + extra),
    header = add(block, "div", "tp-heading");
  add(header, "strong", "", title);
  add(header, "span", "tp-count", count);
  return block;
}

function serial(panel, model, f, go, status, wide) {
  const count = model.orders;
  const side = board(panel, "逐项完成", count + " 种顺序", "tp-list");
  const pageSize = wide && count > 3 ? 1 : 5;
  const first = Math.floor((f.rank - 1) / pageSize) * pageSize + 1;
  const pages = add(side, "div", "tp-pages");
  for (let rank = first; rank <= Math.min(count, first + pageSize - 1); rank++) {
    const order = model.frame({ rank, cursor: f.cursor }).order;
    const row = action(pages, "tp-row", undefined, "order" + rank, () => go({ rank }));
    row.dataset.rank = rank;
    row.toggleAttribute(
      "data-other",
      f.prefix.some((v, i) => v !== order[i]),
    );
    row.setAttribute("aria-pressed", String(f.rank === rank));
    row.setAttribute("aria-label", "第 " + rank + " 种顺序，" + order.join("、"));
    add(row, "small", "", String(rank).padStart(2, "0"));
    const run = add(row, "span", "tp-run");
    for (const [j, v] of order.entries()) {
      if (j) add(run, "i", "", "→");
      const b = add(run, "b", "", v);
      if (f.rank === rank && j <= f.prefix.length) b.dataset.state = j === f.prefix.length ? "ready" : "done";
    }
  }
  if (count > pageSize) {
    const nav = add(side, "div", "tp-nav");
    action(nav, "", pageSize === 1 ? "上一种" : "上页", "prevPage", () =>
      go({ rank: first - pageSize }),
    ).disabled = first === 1;
    const input = add(nav, "input", "");
    input.setAttribute("aria-label", "顺序编号");
    input.inputMode = "numeric";
    input.maxLength = 16;
    input.value = String(f.rank);
    const jump = () => {
      const rank = Number(input.value);
      if (!/^\d+$/.test(input.value) || rank < 1 || rank > count || !Number.isSafeInteger(rank)) {
        status.textContent = "请输入从 1 到 " + count + " 的整数编号。";
        input.focus();
        return;
      }
      go({ rank });
    };
    input.onkeydown = (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        jump();
      }
    };
    action(nav, "", "定位", "jump", jump);
    action(nav, "", pageSize === 1 ? "下一种" : "下页", "nextPage", () =>
      go({ rank: first + pageSize }),
    ).disabled = first + pageSize > count;
    add(side, "div", "tp-index", "当前第 " + f.rank + " 种 · 按输入节点次序编号");
  }
}

export function topoScene(lab, model) {
  const { stage, state, scene, set, animate, button, status } = lab;
  stage.dataset.panel = "topo";
  stage.parentElement.querySelector(".metrics").hidden = true;
  add(stage, "style", "", styles);
  const panel = add(stage, "div", "tp-panel");
  let dispose;
  const stop = model.cycle
    ? () => {}
    : animate("逐项播放", "cursor", model.total, 1, { min: 1, once: true, discrete: true });
  function go(p) {
    stop();
    set(p);
  }
  const prev = model.cycle ? null : button("上一步", () => go({ cursor: state.cursor - 1 }));
  const next = model.cycle ? null : button("下一步", () => go({ cursor: state.cursor + 1 }));
  const begin = model.cycle ? null : button("回到开始", () => go({ cursor: 1 }));
  const finish = model.cycle ? null : button("看完整顺序", () => go({ cursor: model.total }));
  const { landmarks } = scene.input;
  return {
    stop,
    cues: Object.fromEntries(landmarks.map((p, i) => ["stop" + i, () => ({ ...p })])),
    chapter() {
      const k = landmarks.findIndex((p) => p.cursor === state.cursor && p.rank === state.rank);
      return k < 0 ? undefined : k;
    },
    reset() {
      go(scene.defaults);
    },
    render() {
      const f = model.frame(state),
        { source, cycle, candidate } = model;
      const focus = panel.contains(document.activeElement) ? document.activeElement?.dataset : null;
      const scroll = [".tp-scroll", ".tp-pages", ".tp-steps"].map((k) => {
        const node = panel.querySelector(k);
        return [k, node?.scrollLeft ?? 0, node?.scrollTop ?? 0];
      });
      const details = panel.querySelector(".tp-edges")?.open;
      dispose?.();
      panel.replaceChildren();
      const wide = source.nodes.length > 6 || source.nodes.join("").length > 8 || model.layers.length > 4;
      const pair = add(panel, "div", wide ? "tp-pair tp-wide" : "tp-pair");
      const graph = board(
        pair,
        cycle ? "依赖环" : "并行分层",
        cycle ? "无法排完" : "最少 " + model.layers.length + " " + source.unit,
      );
      function select(v, missing = []) {
        const done = f.prefix.indexOf(v);
        if (cycle) status.textContent = v + " 位于依赖环上。必须先打破环，才能安排全部任务。";
        else if (done >= 0) go({ cursor: done + 2 });
        else if (missing.length) {
          stop();
          for (const node of panel.querySelectorAll(".tp-node"))
            node.toggleAttribute("data-hint", node.dataset.node === v);
          status.textContent = v + " 还不能开始，需要先完成 " + missing.join("、") + "。";
        } else {
          const b = f.branches.find((x) => x.node === v);
          go({ cursor: f.cursor + 1, rank: f.rank >= b.from && f.rank <= b.to ? f.rank : b.from });
        }
      }
      dispose = dependencyPlot(graph, model, f, select);
      if (cycle) {
        const side = board(pair, "逐项完成", "0 种顺序");
        add(side, "strong", "tp-loop", cycle.join(" → "));
        add(side, "div", "tp-loop", "沿箭头回到了起点。无论先选环上的哪一项，都会缺少一个先修项。");
        status.textContent = "无法安排全部任务。请先核对环上的依赖方向。";
      } else {
        serial(pair, model, f, go, status, wide);
        const choices = add(panel, "div", "tp-choices");
        add(choices, "strong", "", "已完成 " + f.prefix.length + " / " + source.nodes.length);
        if (f.branches.length) {
          add(choices, "span", "", "下一项");
          const strip = add(choices, "div", "tp-steps");
          for (const b of f.branches) {
            const node = action(strip, "tp-branch", b.node, "branch" + source.nodes.indexOf(b.node), () =>
              select(b.node),
            );
            add(node, "small", "", b.count + " 种");
            node.setAttribute("aria-label", "选择 " + b.node + "，可续 " + b.count + " 种");
          }
          add(choices, "span", "tp-tail", "可续 " + f.read.remaining + " 种");
          status.textContent = f.prefix.length
            ? (f.prefix.length > 6 ? "刚完成 " + f.prefix.at(-1) : "已选 " + f.prefix.join(" → ")) +
              "。点蓝色节点选择下一项，点灰色节点查看还缺哪些先修项。"
            : "箭头由先修项指向后续项。同一层可并行，逐项完成时每次点选一个蓝色节点。";
        } else {
          add(choices, "span", "", "第 " + f.rank + " 种顺序已完成");
          status.textContent =
            "顺序为 " + f.order.join(" → ") + "。所有 " + source.edges.length + " 条先后约束均满足。";
        }
        begin.disabled = prev.disabled = f.cursor === 1;
        finish.disabled = next.disabled = f.cursor === model.total;
      }
      if (candidate) {
        const check = add(panel, "div", "tp-check");
        check.dataset.valid = String(candidate.valid);
        add(check, "b", "", candidate.order.join(" → ") || "空序列");
        add(check, "span", "", candidateDetail(candidate));
      }
      if (details) panel.querySelector(".tp-edges").open = true;
      for (const [selector, x, y] of scroll) panel.querySelector(selector)?.scrollTo(x, y);
      const target = [...panel.querySelectorAll(".tp-node")].find(
        (node) => node.dataset.node === (f.order[f.cursor - 1] ?? f.order.at(-1)),
      );
      if (target) {
        const scroller = target.closest(".tp-scroll");
        const r = scroller.getBoundingClientRect(),
          a = target.getBoundingClientRect();
        if (a.left < r.left || a.right > r.right)
          scroller.scrollLeft += (a.left + a.right - r.left - r.right) / 2;
        if (a.top < r.top || a.bottom > r.bottom)
          scroller.scrollTop += (a.top + a.bottom - r.top - r.bottom) / 2;
      }
      if (focus)
        for (const node of panel.querySelectorAll("button"))
          if (
            focus.node ? focus.node === node.dataset.node : focus.focus && focus.focus === node.dataset.focus
          )
            node.focus({ preventScroll: true });
      return f.read;
    },
  };
}
