// Focus + context view: a magnified interval is always anchored to both of
// its marks on the full scale. The quantities themselves are never moved.
export function mountMeasureRuler({ canvas, toolbar, readout, formula, stroke, text, color, schedule, format }) {
  let items,
    positions,
    index,
    initial,
    buttons = [];
  function select(i) {
    if (!items) return;
    const next = Math.min(items.length - 2, Math.max(0, i));
    if (next === index) return;
    index = next;
    schedule();
  }
  function choose(event) {
    if (!positions) return;
    const x = event.clientX - canvas.getBoundingClientRect().left;
    let nearest = 0;
    for (let i = 1; i < positions.length - 1; i++) if (x >= positions[i]) nearest = i;
    select(nearest);
  }
  function mount(values) {
    items = values;
    index = 0;
    items.slice(1).forEach((end, i) => {
      const a = items[i].x,
        b = end.x;
      if (b - a < items[index + 1].x - items[index].x) index = i;
    });
    initial = index;
    canvas.setAttribute("aria-label", "数轴局部放大，按左右方向键查看相邻刻度的距离");
    canvas.classList.add("measure-scale");
    canvas.addEventListener("pointermove", choose);
    canvas.addEventListener("pointerdown", choose);
    canvas.addEventListener(
      "keydown",
      (event) => {
        if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
        event.preventDefault();
        event.stopImmediatePropagation();
        select(
          event.key === "Home"
            ? 0
            : event.key === "End"
              ? items.length - 2
              : index + (event.key === "ArrowRight" ? 1 : -1),
        );
      },
      true,
    );
    const region = document.createElement("div");
    region.className = "intervals";
    region.setAttribute("aria-label", "放大区间");
    items.slice(1).forEach((v, i) => {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = items[i].label + " – " + v.label;
      button.onclick = () => select(i);
      region.append(button);
      buttons.push(button);
    });
    if (buttons.length > 1) toolbar.prepend(region);
  }
  function paint({ ctx, w, hh }, values) {
    if (!items) mount(values);
    const a = items[index],
      b = items[index + 1];
    const pad = Math.min(54, Math.max(25, w * 0.081)),
      side = w - pad;
    const low = items[0].x,
      high = items.at(-1).x;
    const X = (x) => pad + ((x - low) / (high - low)) * (side - pad);
    const y = Math.round(hh * 0.29),
      closeUp = hh * 0.7,
      ledge = Math.round(hh * 0.55);
    const left = X(a.x),
      right = X(b.x);
    positions = items.map((v) => X(v.x));
    const fill = ctx.createLinearGradient(0, y, 0, ledge);
    fill.addColorStop(0, color("mint") + "30");
    fill.addColorStop(1, color("mint") + "09");
    ctx.beginPath();
    ctx.moveTo(left, y + 7);
    ctx.lineTo(right, y + 7);
    ctx.lineTo(side, ledge);
    ctx.lineTo(pad, ledge);
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
    for (const [from, to] of [
      [left, pad],
      [right, side],
    ])
      stroke(
        ctx,
        [
          [from, y + 8],
          [to, ledge],
        ],
        "mint",
        1,
        [4, 5],
      );
    stroke(
      ctx,
      [
        [pad * 0.42, y],
        [w - pad * 0.42, y],
      ],
      "dim",
      1.3,
    );
    const arrow = w - pad * 0.42;
    stroke(
      ctx,
      [
        [arrow - 6, y - 3],
        [arrow, y],
        [arrow - 6, y + 3],
      ],
      "dim",
      1.3,
    );
    stroke(
      ctx,
      [
        [left, y],
        [right, y],
      ],
      "mint",
      3.5,
    );
    const font = w < 400 ? "600 12px system-ui" : "620 15px system-ui";
    ctx.font = font;
    const widths = items.map((pt) => ctx.measureText(pt.label).width + 10);
    const total = widths.reduce((u, v) => u + v, 0);
    const rows = Math.min(3, Math.ceil(total / (w - 16)));
    // Forward and backward passes preserve the same left-to-right order as
    // the numbers, even if their projected separation is below one pixel.
    for (let r = 0; r < rows; r++) {
      const line = items.map((v, i) => i).filter((i) => i % rows === r);
      const offset = [];
      let cursor = 6;
      for (const i of line) {
        offset[i] = Math.max(cursor, positions[i] - widths[i] / 2);
        cursor = offset[i] + widths[i];
      }
      cursor = w - 6;
      for (const i of [...line].reverse()) {
        offset[i] = Math.min(offset[i], cursor - widths[i]);
        cursor = offset[i];
      }
      for (const i of line) {
        const x = positions[i],
          tx = offset[i] + widths[i] / 2;
        const active = i === index || i === index + 1;
        const labelY = Math.max(14, y - 23 - r * 19);
        const tone = active ? "mint" : "dim";
        stroke(
          ctx,
          [
            [tx, labelY + 6],
            [x, y - 7],
          ],
          tone,
          1,
        );
        ctx.beginPath();
        ctx.arc(x, y, active ? 5.5 : 4, 0, 2 * Math.PI);
        ctx.fillStyle = color(tone);
        ctx.fill();
        ctx.strokeStyle = color("paper");
        ctx.lineWidth = 1.8;
        ctx.stroke();
        text(ctx, tx, labelY, items[i].label, tone, "center", font);
      }
    }
    const unit = (side - pad) / 10;
    const gap = b.x - a.x;
    const step = gap / 10;
    stroke(
      ctx,
      [
        [pad, closeUp],
        [side, closeUp],
      ],
      "mint",
      2,
    );
    for (let j = 0; j <= 10; j++) {
      const x = pad + j * unit;
      const major = j % 5 === 0;
      const tick = major ? 10 : 5;
      stroke(
        ctx,
        [
          [x, closeUp - tick],
          [x, closeUp + tick],
        ],
        "mint",
        major ? 1.8 : 1,
      );
      if (major) {
        const value = j === 0 ? a.label : j === 10 ? b.label : format(a.x + step * j);
        text(ctx, x, closeUp + 30, value, major && j !== 5 ? "ink" : "dim", "center", font);
      }
    }
    text(ctx, w * 0.5, ledge + 3, "放大区间　·　每小格 " + format(step), "mint", "center", "550 12px system-ui");
    buttons.forEach((button, i) => button.setAttribute("aria-pressed", String(i === index)));
    const eq = b.label + " − " + a.label + " = " + format(gap);
    if (readout.textContent !== eq) readout.textContent = eq;
    formula.textContent = "移动指针，比较相邻两个数的距离。";
  }
  return { paint, reset: () => select(initial) };
}
