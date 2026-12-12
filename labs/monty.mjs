import { montyRound, montySimulation } from "./models.mjs";

// A round must replay from its saved seed. Advancing a seed by one made the
// first LCG sample almost identical across hundreds of consecutive rounds.
export function nextMontySeed(seed) {
  let x = (seed + 0x9e3779b9) >>> 0;
  x = Math.imul(x ^ (x >>> 16), 0x85ebca6b);
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35);
  return (x ^ (x >>> 16)) >>> 0;
}

export function replayMonty(doors, chosen, seed, opened = doors - 2) {
  let x = seed >>> 0;
  // Preserve the old sequence inside a round so archived experiments replay.
  const rng = () => (x = (Math.imul(x, 1664525) + 1013904223) >>> 0) / 4294967296;
  return montyRound(doors, chosen, rng, opened);
}

// The two strategies see the same host reveal, even in a partial opening.
// Their wins need not add up to N. They can both lose, never both win.
export function compareMonty(doors, chosen, trials, sampleSeed, opened = doors - 2) {
  const { stay, switched } = montySimulation(doors, chosen, trials, sampleSeed, opened);
  return {
    stayWins: stay,
    switchWins: switched,
    stayRate: (100 * stay) / trials,
    switchRate: (100 * switched) / trials,
  };
}

function mark(kind) {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", "0 0 58 44");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("stroke-width", "2.4");
  const path = (d, fill = "none") => {
    const p = document.createElementNS(ns, "path");
    p.setAttribute("d", d);
    p.setAttribute("fill", fill);
    svg.append(p);
  };
  if (kind === "car") {
    path("M6 32V23Q6 19 12 18L18 9Q20 7 23 7H35Q38 7 40 9L46 18Q52 19 52 23V32Z", "#f8db8e");
    path("M14 18H44L38 10H20Z", "#fff");
    path("M11 32V36H18V32M40 32V36H47V32M13 24H19M39 24H45M25 28H33");
  } else {
    path(
      "M17 29C5 31 4 18 12 17Q12 9 21 10C25 2 38 5 38 11Q47 12 45 20C45 29 37 32 29 30Q24 34 17 29Z",
      "#fff",
    );
    path("M14 30V37M20 32V37M33 32V37M39 30V37");
    path("M38 15Q29 11 31 17L37 20Q40 32 47 27L48 19Q55 16 52 13L46 14Q41 12 38 15Z", "#d8e7e4");
    path("M43 20h.4");
  }
  return svg;
}

export function monty(lab) {
  const { stage, status, scene } = lab;
  const { doors, opened = doors - 2 } = scene.input,
    alternatives = doors - opened - 1;
  const legacy = scene.defaults.chosen === 0;
  const chosenIndex = (state) => Math.trunc(state.chosen) - (legacy ? 0 : 1);
  const valid = (i) => i >= 0 && i < doors;
  const el = (tag, owner, cls, text) => {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined) node.textContent = text;
    owner.append(node);
    return node;
  };
  const percent = (n) => Number(n.toFixed(2)) + "%";
  stage.dataset.panel = "monty";
  el(
    "style",
    stage,
    null,
    `
    .stage[data-panel=monty] { display:grid;gap:10px;min-width:0;align-content:start;
      padding:15px 17px;background:linear-gradient(160deg,#f3faf6 0,#fff 52%);font-variant-numeric:tabular-nums}
    .monty-head,.monty-choice,.monty-compare,.monty-runs{display:flex;align-items:center;gap:7px;flex-wrap:wrap}
    .monty-head,.monty-compare{justify-content:space-between}
    .monty-head b{font-size:17px;font-weight:640;color:#153d35}
    .monty-head small,.monty-foot{color:#526964;font-size:12px}
    .monty-hall{display:grid;grid-template-columns:repeat(var(--columns),minmax(0,1fr));column-gap:8px;row-gap:10px;justify-items:center;margin:3px auto 0;width:100%;max-width:calc(160px * var(--columns))}
    .monty-hall .door{display:grid;justify-items:center;gap:6px;position:relative;background:none;min-height:0;width:100%;color:#48645d;padding:0;border:0;border-radius:5px;font-size:12px;perspective:500px;min-width:0}
    .monty-hall .door:disabled{opacity:1}
    .monty-doorway{position:relative;display:grid;justify-items:center;align-content:center;gap:4px;width:min(100%,88px);aspect-ratio:.8;border:3px solid #c2d8d2;border-radius:9px 9px 4px 4px;box-shadow:0 3px 0 #d0dfdb,0 5px 9px #1538340b;background:linear-gradient(#deeae6,#f5f9f7);isolation:isolate;perspective:380px}
    .monty-doorway svg{width:75%;max-height:54px;display:block}
    .monty-hall[data-many] .monty-doorway{max-width:64px}
    .monty-doorway .hinge{display:grid;position:absolute;inset:0;border:1px solid #bdd6ce;place-items:center;overflow:hidden;background:linear-gradient(140deg,#fafffd,#e4f0ec);font-size:clamp(18px,4vw,25px);font-weight:650;color:#175145;border-radius:6px 6px 2px 2px;transform-origin:left center;z-index:1;box-shadow:inset 0 0 0 6px #ffffff4f}
    .monty-doorway .hinge:before{content:"";position:absolute;inset:9px;border:1px solid #3374612e;border-radius:3px}
    .monty-doorway .hinge:after{content:"";position:absolute;right:8%;bottom:37%;background:#ae853e;border-radius:50%;width:6px;height:6px;box-shadow:0 1px 2px #12343139}
    .monty-hall .chosen .monty-doorway,.monty-hall .door:enabled:hover .monty-doorway{border-color:#17816e}
    .monty-hall .chosen .hinge{background:linear-gradient(128deg,#218a78,#076455);color:white;border:0}
    .monty-hall .chosen .hinge:before{border-color:#e2f9f33d}
    .monty-hall .chosen .hinge:after{background:#ffe2a0}
    .monty-hall .open .hinge{transform:rotateY(-87deg);opacity:0}
    .monty-hall .car .monty-doorway{background:linear-gradient(#fff3cc,#fffbf0);color:#995c17;border-color:#d9a95c}
    .monty-hall .door.chosen,.monty-hall .door:enabled:hover{color:#086956;font-weight:650}
    .monty-hall .door>span:last-child{min-height:17px}
    .monty-choice{justify-content:center;gap:9px}
    .monty-choice button{min-width:76px}
    .monty-sample{border-top:1px solid #e2eae7;padding-top:12px;display:grid;gap:9px}
    .monty-sample button{font-size:12px;min-height:29px;padding:5px 9px}
    .monty-compare b{color:#153f37;font-weight:620}
    .monty-line{display:grid;grid-template-columns:3em minmax(32px,1fr) auto 5em;gap:9px;align-items:center;font-size:13px}
    .monty-line>span{font-size:12px;color:#526660;white-space:nowrap}
    .monty-meter{position:relative;height:9px;background:#eaf1ef;border-radius:5px}
    .monty-meter b{display:block;background:#4977af;border-radius:inherit;height:100%}
    .monty-line.switch .monty-meter b{background:#137d6a}
    .monty-meter i{position:absolute;top:-3px;bottom:-3px;border-left:2px solid #193b34;box-shadow:0 0 0 1px #fff8}
    .monty-line strong{font-weight:630;text-align:right;color:#21453c}
    .monty-runs {justify-content:flex-end}
    .monty-foot{line-height:1.5}
    [data-kind=monty] .metrics{display:none}
    [data-kind=monty] .status{min-height:3.1em;text-align:center;font-size:13px;font-weight:500}
    @media(max-width:440px){
      .stage[data-panel=monty]{padding:12px 10px;gap:9px}
      .monty-line{gap:6px;font-size:12px;grid-template-columns:2.5em minmax(20px,1fr) auto 4.5em}
      .monty-line>span{font-size:11px}
      .monty-compare b{font-size:13px}
      .monty-runs{gap:4px}
      .monty-doorway .hinge:before{inset:5px}
      .monty-doorway .hinge:after{width:4px;height:4px}
      .monty-hall{column-gap:5px}
      .monty-hall[data-many]{grid-template-columns:repeat(4,minmax(0,1fr))}
      .monty-choice button{min-width:60px;padding-inline:9px}
    }
    @media(prefers-reduced-motion:no-preference){
      .monty-doorway .hinge{transition:transform .38s cubic-bezier(.22,.65,.48,1),opacity .29s ease .09s}
      .monty-meter b{transition:width .27s ease}
      .monty-doorway{transition:border-color .18s ease}
    }`,
  );
  const head = el("div", stage, "monty-head");
  const title = el("b", head),
    step = el("small", head);
  const hall = el("div", stage, "monty-hall");
  hall.setAttribute("role", "group");
  hall.setAttribute("aria-label", "选择一扇门");
  hall.toggleAttribute("data-many", doors > 5);
  hall.style.setProperty("--columns", doors <= 5 ? doors : Math.ceil(doors / Math.ceil(doors / 5)));
  const options = el("div", stage, "monty-choice");
  stage.append(status);
  let round;
  const resetReveal = () => ({ stage: 1, outcome: -1, swapped: 0 });
  const reveal = lab.button("主持人开门", () => lab.set(resetReveal()), true, options);
  function finish(swap) {
    const chosen = chosenIndex(lab.state);
    if (!valid(chosen) || lab.state.stage !== 1) return;
    const selected = swap ? round.alternate : chosen;
    lab.set({ stage: 2, outcome: Number(selected === round.prize), swapped: Number(swap) });
  }
  const stay = lab.button("坚持", () => finish(false), false, options);
  const change = lab.button(alternatives > 1 ? "随机换门" : "换门", () => finish(true), true, options);
  const replay = lab.button("回到揭门后", () => lab.set(resetReveal()), false, options);
  const again = lab.button(
    "下一局",
    () => lab.set({ chosen: -1, seed: nextMontySeed(lab.state.seed), stage: 0, outcome: -1, swapped: 0 }),
    true,
    options,
  );
  const tiles = Array.from({ length: doors }, (_, i) => {
    const button = lab.button(
      "",
      () => {
        if (lab.state.stage === 0 || !valid(chosenIndex(lab.state)))
          lab.set({ chosen: i + (legacy ? 0 : 1), stage: 0, outcome: -1, swapped: 0 });
        else if (lab.state.stage === 1) finish(i !== chosenIndex(lab.state));
      },
      false,
      hall,
    );
    const box = el("span", button, "monty-doorway");
    const hinge = el("span", box, "hinge", String(i + 1));
    hinge.setAttribute("aria-hidden", "true");
    const label = el("span", button);
    return { button, box, label };
  });
  const sample = el("section", stage, "monty-sample");
  const actions = el("div", sample, "monty-compare");
  const heading = el("b", actions);
  const refresh = lab.button(
    "重新抽样",
    () => lab.set({ sampleSeed: nextMontySeed(lab.state.sampleSeed) }),
    false,
    actions,
  );
  refresh.title = "保留体验局与总局数，重新生成一组共同样本";
  function meter(name, theory, style) {
    const row = el("div", sample, "monty-line " + style);
    el("label", row, "", name);
    const track = el("div", row, "monty-meter");
    const fill = el("b", track);
    const marker = el("i", track);
    marker.style.left = theory * 100 + "%";
    marker.title = "理论胜率 " + percent(theory * 100);
    const count = el("span", row);
    const rate = el("strong", row);
    return (wins, trials) => {
      const ratio = (100 * wins) / trials;
      fill.style.width = ratio + "%";
      count.textContent = wins + " / " + trials;
      rate.textContent = percent(ratio);
      row.setAttribute(
        "aria-label",
        name +
          "，" +
          trials +
          " 局中赢 " +
          wins +
          " 局。实测 " +
          percent(ratio) +
          "，理论 " +
          percent(theory * 100),
      );
    };
  }
  const stayTheory = 1 / doors,
    switchTheory = (doors - 1) / doors / alternatives;
  const left = meter("坚持", stayTheory, "stay"),
    right = meter("换门", switchTheory, "switch");
  const foot = el("small", sample, "monty-foot");
  const presets = el("div", sample, "monty-runs");
  const sizes = [10, 100, 1000, 10000].map((n) => [
    n,
    lab.button(n + " 局", () => lab.set({ trials: n }), false, presets),
  ]);
  lab.control("trials", "重复局数", 1, 10000, 1, " 局");
  let prior = "",
    results;
  return {
    cues: {
      host: () => (lab.state.stage === 0 && valid(chosenIndex(lab.state)) ? resetReveal() : {}),
      compare: () => ({}),
    },
    render(state) {
      const chosen = chosenIndex(state),
        picked = valid(chosen),
        first = picked ? chosen : 0;
      const phase = picked && (state.stage === 1 || state.stage === 2) ? state.stage : 0;
      const trials = Math.min(10000, Math.max(1, Math.round(state.trials)));
      round = replayMonty(doors, first, state.seed, opened);
      const swapped = state.swapped ?? state.outcome !== Number(round.prize === chosen);
      const selected = phase === 2 && swapped ? round.alternate : chosen;
      const win = selected === round.prize;
      title.textContent = ["先选一扇门", "坚持，还是换门？", win ? "你选中了车" : "这次是羊"][phase];
      step.textContent =
        phase === 0
          ? "1 辆车 · " + (doors - 1) + " 只羊"
          : phase === 1
            ? "主持人排除 " + opened + " 扇门"
            : "车在 " + (round.prize + 1) + " 号门后";
      reveal.hidden = phase !== 0;
      reveal.disabled = !picked;
      stay.hidden = change.hidden = phase !== 1;
      replay.hidden = again.hidden = phase !== 2;
      tiles.forEach(({ button, box, label }, i) => {
        const excluded = phase > 0 && round.opened.includes(i);
        const openedDoor = excluded || phase === 2;
        const prize = phase === 2 && round.prize === i;
        const active = i === selected;
        button.className = [
          "door",
          active ? "chosen" : "",
          openedDoor ? "open" : "",
          prize ? "car" : "",
        ].join(" ");
        button.disabled = openedDoor || (phase === 1 && alternatives > 1 && i !== chosen);
        button.setAttribute("aria-pressed", String(active));
        const content = openedDoor ? (prize ? "car" : "sheep") : "";
        if (content !== box.dataset.content) {
          box.querySelector("svg")?.remove();
          if (content) box.append(mark(content));
          box.dataset.content = content;
        }
        let tag = "";
        if (phase === 0 && active) tag = "已选";
        if (phase === 1) tag = excluded ? "羊" : active ? "原选" : "可换";
        if (phase === 2) tag = active ? "最终" : i === chosen ? "原选" : prize ? "车" : "";
        label.textContent = phase === 0 && !active ? "" : i + 1 + " 号" + (tag ? " · " + tag : "");
        button.setAttribute(
          "aria-label",
          i +
            1 +
            " 号门" +
            (tag ? " · " + tag : "") +
            (phase === 2 && tag !== "车" ? (prize ? " · 车" : " · 羊") : ""),
        );
      });
      const otherWin = round.prize === (swapped ? chosen : round.alternate);
      status.textContent = [
        picked
          ? "首选 " + (chosen + 1) + " 号。主持人知道车的位置，只会打开你没选且没有车的门。"
          : "车等可能藏在任意一扇门后。选好再让主持人揭门。",
        alternatives === 1
          ? "主持人打开的门后都是羊。点原选门坚持，或点另一扇关着的门换门。"
          : "还有 " + alternatives + " 扇备选门。换门时从中等概率抽取一扇，两种策略可能都输。",
        (swapped ? "你换到了 " : "你坚持了 ") +
          (selected + 1) +
          " 号门。若在同一局" +
          (swapped ? "坚持原选" : "改换到 " + (round.alternate + 1) + " 号门") +
          "，" +
          (otherWin ? "会赢。" : win ? "会输。" : "也会输。"),
      ][phase];
      const key = [first, trials, state.sampleSeed].join("/");
      if (prior !== key) {
        prior = key;
        results = compareMonty(doors, first, trials, state.sampleSeed, opened);
        heading.textContent = "同组对照 · " + trials + " 局";
        left(results.stayWins, trials);
        right(results.switchWins, trials);
        const missed = trials - results.stayWins - results.switchWins;
        foot.textContent =
          "竖线标出理论胜率，坚持 " +
          percent(stayTheory * 100) +
          "，换门 " +
          percent(switchTheory * 100) +
          "。" +
          "模拟都先选 " +
          (first + 1) +
          " 号，共用每局的车位和开门结果，不含上方体验局。" +
          (alternatives > 1 ? "两种策略都没赢 " + missed + " 局。" : "");
        sizes.forEach(([n, button]) => button.setAttribute("aria-pressed", String(trials === n)));
      }
      return results;
    },
  };
}
