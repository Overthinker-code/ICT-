import { detectDiscs } from "./sheet-discs.mjs";
import sharp from "sharp";
import { solveProjections } from "./stage-projections-solver.mjs";

// Measure closed cells in the same pixels the reader receives. A text glyph
// is not a cell: keep only large, nearly square interiors with four straight
// boundaries. A cropped cell cannot close against the edge of the bitmap.
function cells(data, w, h) {
  const total = w * h;
  const queue = new Int32Array(total);
  const seen = new Uint8Array(total);
  const add = (i, tail) => {
    if (!seen[i] && data[i] >= 154) {
      seen[i] = 1;
      queue[tail++] = i;
    }
    return tail;
  };
  const boxes = [];
  const minSide = Math.max(12, Math.round(Math.max(w, h) / 96));
  for (let seed = 0; seed < total; seed++) {
    if (seen[seed] || data[seed] < 154) continue;
    let tail = add(seed, 0),
      left = w,
      right = 0,
      top = h,
      bottom = 0;
    for (let i = 0; i < tail; i++) {
      const at = queue[i],
        x = at % w,
        y = (at / w) | 0;
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
      if (x) tail = add(at - 1, tail);
      if (x < w - 1) tail = add(at + 1, tail);
      if (y) tail = add(at - w, tail);
      if (y < h - 1) tail = add(at + w, tail);
    }
    if (!left || !top || right === w - 1 || bottom === h - 1) continue;
    const dx = right - left + 1,
      dy = bottom - top + 1;
    if (Math.min(dx, dy) < minSide || Math.abs(dx - dy) > Math.max(2, dx * 0.09) || tail < 0.968 * dx * dy)
      continue;
    function wall(start, step, n) {
      let hits = 0;
      for (let i = 0; i < n; i++) if (data[start + step * i] < 154) hits++;
      return hits >= n * 0.94;
    }
    if (
      !wall((top - 1) * w + left, 1, dx) ||
      !wall((bottom + 1) * w + left, 1, dx) ||
      !wall(top * w + left - 1, w, dy) ||
      !wall(top * w + right + 1, w, dy)
    )
      continue;
    boxes.push({ x: (left + right) / 2, y: (top + bottom) / 2, size: (dx + dy) / 2 });
    if (boxes.length > 192) return [];
  }
  return boxes;
}

function adjoining(p, q) {
  const dx = Math.abs(p.x - q.x),
    dy = Math.abs(p.y - q.y);
  const d = (p.size + q.size) / 2;
  return (
    Math.abs(p.size - q.size) <= Math.max(2, 0.09 * d) &&
    Math.min(dx, dy) <= Math.max(2, d * 0.04) &&
    Math.max(dx, dy) >= d &&
    Math.max(dx, dy) <= d + Math.max(5, d * 0.18)
  );
}
function groups(boxes) {
  const pending = new Set(boxes),
    out = [];
  for (const first of pending) {
    pending.delete(first);
    const part = [first];
    for (const at of part)
      for (const q of pending)
        if (adjoining(at, q)) {
          pending.delete(q);
          part.push(q);
        }
    if (part.length >= 2) out.push(part);
  }
  return out;
}

function lattice(part) {
  const size = part.reduce((s, p) => s + p.size, 0) / part.length;
  function axis(key) {
    const positions = [];
    for (const v of part.map((p) => p[key]).sort((a, b) => a - b)) {
      if (!positions.length || v - positions.at(-1) > size * 0.25) positions.push(v);
      else if (v - positions.at(-1) > Math.max(2, size * 0.05)) return;
    }
    for (let i = 1; i < positions.length; i++) {
      const d = positions[i] - positions[i - 1];
      if (d < size - 1 || d > size + Math.max(5, 0.18 * size)) return;
    }
    return positions;
  }
  const xs = axis("x"),
    ys = axis("y");
  if (!xs || !ys || xs.length > 6 || ys.length > 12) return;
  const table = ys.map(() => xs.map(() => 0));
  for (const { x, y } of part) {
    const i = xs.findIndex((n) => Math.abs(n - x) < size * 0.23),
      j = ys.findIndex((n) => Math.abs(n - y) < size * 0.23);
    if (i < 0 || j < 0 || table[j][i]) return;
    table[j][i] = 1;
  }
  return { x: (xs[0] + xs.at(-1)) / 2, y: (ys[0] + ys.at(-1)) / 2, size, table };
}

export async function detectPanels(image) {
  return (await readGeometry(image))?.panels ?? null;
}
export async function readGeometry(image) {
  if (typeof image !== "string" || image.length > 1100000 || !/^data:image\/(?:jpeg|png);base64,/.test(image))
    return null;
  try {
    const {
      data,
      info: { width, height },
    } = await sharp(Buffer.from(image.slice(image.indexOf(",") + 1), "base64"), { limitInputPixels: 3e6 })
      .flatten({ background: "white" })
      .greyscale()
      .raw()
      .toBuffer({ resolveWithObject: true });
    const panels = measurePanels(data, width, height);
    return { panels, discGuide: panels ? "" : detectDiscs(data, width, height) };
  } catch {
    return null;
  }
}

function measurePanels(data, width, height) {
  const parts = groups(cells(data, width, height));
  if (parts.length !== 3) return null;
  const all = parts.map(lattice);
  if (
    all.some((p) => !p) ||
    all.some((p) => Math.abs(p.size - all[0].size) > Math.max(2, 0.12 * all[0].size))
  )
    return null;
  return all
    .sort((a, b) => a.x - b.x || a.y - b.y)
    .map((p, i) => ({
      id: i + 1,
      x: Math.round((100 * p.x) / width),
      y: Math.round((100 * p.y) / height),
      cells: p.table,
    }));
}

export function panelGuide(panels) {
  if (!panels) return "";
  const positions = panels.map((p) => p.id + " 号（距左 " + p.x + "%，距顶 " + p.y + "%）").join("，");
  return (
    "检测到三组格子，中心在 " +
    positions +
    "。仅当原图确为无悬空小方块堆的正视图、右视图、俯视图时，另输出 views:{front:正视编号,right:右视编号,top:俯视编号,topFront:俯视图中“前”字的位置（上或下）,rightFront:右视图中“前”字的位置（左或右）}。此时 observations 只写方向与堆叠条件，格子数据由图像测量填入，不重复估算。无法确定顺序请放入 uncertain，其他题照常填写。"
  );
}

function skyline(rows) {
  const heights = new Array(rows[0].length).fill(0);
  for (const row of rows) {
    for (const [i, cell] of row.entries()) {
      if (!cell && heights[i]) return null; // an unsupported gap below a block
      heights[i] += cell;
    }
  }
  return heights;
}

// The visual model reads captions and axis orientation. It cannot write any
// numeric cell values or supply a solution as part of the measurement.
export function readProjections(panels, views) {
  if (
    !Array.isArray(panels) ||
    panels.length !== 3 ||
    !views ||
    !["上", "下"].includes(views.topFront) ||
    !["左", "右"].includes(views.rightFront) ||
    [views.front, views.right, views.top].some((n) => !Number.isInteger(n) || n < 1 || n > 3) ||
    new Set([views.front, views.right, views.top]).size !== 3
  )
    return null;
  const front = skyline(panels[views.front - 1].cells);
  const side = skyline(panels[views.right - 1].cells);
  if (!front || !side) return null;
  const right = views.rightFront === "右" ? [...side].reverse() : side;
  const table = panels[views.top - 1].cells;
  const top = views.topFront === "上" ? table : [...table].reverse();
  const projections = { front, right, top };
  try {
    solveProjections(projections);
  } catch {
    return null;
  }
  return {
    projections,
    observations: [
      "正视图从左至右各列高度为 " + front.join("、") + "。",
      "右视图从前排到后排，各排高度为 " + right.join("、") + "。",
      "俯视图从前排到后排的占位（1 有、0 空）为 " +
        top.map((row) => "[" + row.join("，") + "]").join("，") +
        "。",
    ],
  };
}
