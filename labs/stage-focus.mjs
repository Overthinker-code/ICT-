// Link explicit readouts first. A shared display name is evidence only
// if the relationship is one-to-one in both directions.
export function readingLinks(input) {
  const links = [];
  for (const r of input.readings) {
    let items = input.objects.filter((o) => o.readout === r.key);
    if (!items.length && r.label && input.readings.filter((a) => a.label === r.label).length === 1)
      items = input.objects.filter((o) => !o.readout && o.label === r.label);
    if (items.length !== 1 || !items[0].label || items[0].show != null) continue;
    links.push({ key: r.key, index: input.objects.indexOf(items[0]), tone: items[0].tone });
  }
  return links;
}

// Pure view state. Highlighting a measurement must never seek the
// timeline, fire an experimental observation or change numerical inputs.
export function linkReadings(input, canvas, metrics, color, invalidate) {
  const blocks = new Map();
  let pinned,
    hovered,
    keyboard,
    active,
    boxes = [];
  function refresh() {
    const next = hovered ?? keyboard ?? pinned;
    if (active === next) return;
    if (blocks.has(active)) blocks.get(active).removeAttribute("data-linked");
    active = next;
    if (blocks.has(active)) blocks.get(active).setAttribute("data-linked", "");
    invalidate();
  }
  function pin(index) {
    pinned = index;
    for (const [i, el] of blocks) el.setAttribute("aria-pressed", String(i === pinned));
    refresh();
  }
  for (const { key, index, tone } of readingLinks(input)) {
    const block = metrics.get(key);
    if (!block) continue;
    blocks.set(index, block);
    block.tabIndex = 0;
    block.setAttribute("role", "button");
    block.setAttribute("aria-pressed", "false");
    block.title = "在图中定位，点击固定或取消";
    block.style.setProperty("--reading-tone", color(tone));
    block.onpointerenter = () => {
      hovered = index;
      refresh();
    };
    block.onpointerleave = () => {
      hovered = undefined;
      refresh();
    };
    block.onfocus = () => {
      if (block.matches(":focus-visible")) {
        keyboard = index;
        refresh();
      }
    };
    block.onblur = () => {
      keyboard = undefined;
      refresh();
    };
    block.onclick = () => pin(pinned === index ? undefined : index);
    block.onkeydown = (e) => {
      if (e.key === "Escape") {
        keyboard = hovered = undefined;
        pin();
      }
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        if (!e.repeat) block.click();
      }
    };
  }
  if (!blocks.size) return;
  canvas.addEventListener("pointermove", (e) => {
    if (e.buttons || e.pointerType === "touch") return;
    const { offsetX: x, offsetY: y } = e;
    hovered = boxes.find(({ box: b }) => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h)?.id;
    refresh();
  });
  canvas.addEventListener("pointerleave", () => {
    hovered = undefined;
    refresh();
  });
  return {
    get index() {
      return active;
    },
    update(labels) {
      boxes = labels.filter(({ id }) => blocks.has(id));
    },
    reset() {
      keyboard = hovered = undefined;
      pin();
    },
  };
}
