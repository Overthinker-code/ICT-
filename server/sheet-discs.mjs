// Estimate paper brightness without making every pencil stroke on a
// slightly grey or blurred sheet part of the background.
function paperLevel(data) {
  const counts = new Uint32Array(256), stride = Math.max(1, Math.floor(data.length / 32768));
  let total = 0;
  for (let i = 0; i < data.length; i += stride) {
    counts[data[i]]++;
    total++;
  }
  let top = 0;
  for (let value = 255; value >= 0; value--) {
    top += counts[value];
    if (top >= total * 0.15) return value;
  }
}

// An open arc can pass a radial fit. Its white centre, unlike that of a
// closed ring, is connected to the outside. Reuse the component queue.
function enclosed(data, w, box, threshold, queue) {
  const { left, right, top, bottom } = box;
  const width = right - left + 1, height = bottom - top + 1;
  const visited = new Uint8Array(width * height);
  let tail = 0;
  function push(x,y) {
    const i = x + y * width;
    if (visited[i] || data[left + x + (top + y) * w] < threshold) return;
    visited[i] = 1;
    queue[tail++] = i;
  }
  push(width >> 1, height >> 1);
  for (let head = 0; head < tail; head++) {
    const x = queue[head] % width, y = (queue[head] / width) | 0;
    if (!x || !y || x === width - 1 || y === height - 1) return false;
    push(x-1,y);
    push(x+1,y);
    push(x,y-1);
    push(x,y+1);
  }
  return tail > 0;
}

// Only count detached, nearly circular components with a clean interior.
// Contacts with a graph, a mechanism or another disc break the silhouette.
function disc(data, w, h, box, threshold, queue) {
  const { left, right, top, bottom, ink } = box;
  const width = right - left + 1, height = bottom - top + 1;
  const size = (width + height) / 2;
  if (size < Math.max(12, Math.max(w,h) / 100) || size > Math.min(w,h) / 3 ||
      Math.abs(width - height) > Math.max(2, size * 0.10)) return;
  const x = (left + right) / 2, y = (top + bottom) / 2, r = size / 2;
  const limit = Math.ceil(1.13 * r);
  if (x < limit || y < limit || x + limit >= w || y + limit >= h) return;
  const area = ink / (Math.PI * r * r);
  if (area < 0.04 || area > 1.10) return;
  const sectors = new Float32Array(24);
  let core = 0, dark = 0, sum = 0;
  for (let j = Math.ceil(y - limit); j <= y + limit; j++) {
    for (let i = Math.ceil(x - limit); i <= x + limit; i++) {
      const d = Math.hypot(j - y, i - x) / r;
      const pixel = data[j*w+i];
      if (d < 0.53) {
        core++;
        sum += pixel;
        if (pixel < threshold) dark++;
      }
      if (pixel >= threshold || d < 0.73 || d > 1.13) continue;
      if (d > 1.09) return;
      const k = Math.floor((Math.atan2(j - y, i - x) / Math.PI + 1) * 12) % 24;
      sectors[k] = Math.max(sectors[k], d);
    }
  }
  if (sectors.some(v => v < 0.8)) return;
  const black = dark === core && sum / core < threshold * 0.58 && area >= 0.87;
  const white = !dark && sum / core > threshold + 14 && area < 0.64 && enclosed(data, w, box, threshold, queue);
  if (black || white) return { x, y, size, black };
}

function components(data, w, h, threshold) {
  const seen = new Uint8Array(data.length);
  const queue = new Int32Array(data.length);
  const candidates = [], uncertain = [];
  const offsets = [-w, 0, w];
  function append(at, tail) {
    if (!seen[at] && data[at] < threshold) {
      seen[at] = 1;
      queue[tail++] = at;
    }
    return tail;
  }
  for (let seed = 0; seed < data.length; seed++) {
    if (seen[seed] || data[seed] >= threshold) continue;
    let left = w, top = h, right = 0, bottom = 0, ink = append(seed, 0);
    for (let i = 0; i < ink; i++) {
      const at = queue[i], x = at % w, y = (at/w) | 0;
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
      for (const j of offsets) {
        const p = at + j;
        if (p < 0 || p >= data.length) continue;
        if (x) ink = append(p - 1, ink);
        if (j) ink = append(p, ink);
        if (x + 1 < w) ink = append(p + 1, ink);
      }
    }
    if (ink < 12 || right - left < 4 || bottom - top < 4) continue;
    const box = { left, right, top, bottom, ink };
    const point = disc(data, w, h, box, threshold, queue);
    if (point) candidates.push(point);
    else uncertain.push(box);
    // Dense text and halftone pages provide poor evidence for independent
    // markers. Bound the cost of the pairwise grouping pass on those pages.
    if (candidates.length > 100 || uncertain.length > 1200) return;
  }
  return { candidates, uncertain };
}

const similar = (a,b) => Math.max(a,b) <= 1.21 * Math.min(a,b);
function adjacent(p, q, data, w, threshold, level) {
  if (!similar(p.size, q.size)) return false;
  const dx = q.x - p.x, dy = q.y - p.y, distance = Math.hypot(dx, dy);
  if (distance > 2.75 * (p.size + q.size) / 2) return false;
  // Do not join two groups across a container wall or an axis drawn
  // between markers. Sample the gap, leaving out the anti-aliased rim.
  for (let d = p.size/2 + 1; d < distance - q.size/2 - 1; d += 0.75) {
    const x = Math.round(p.x + dx * d / distance), y = Math.round(p.y + dy * d / distance);
    // Check the middle of the gap for faint graph lines as well. Near
    // the rim a blurred outline can legitimately darken the paper.
    const middle = Math.abs(d / distance - 0.5) < 0.125;
    if (data[y*w+x] < (middle ? level * 0.91 : threshold)) return false;
  }
  return true;
}

// A partial mark or two touching marks can leave a dark fragment about
// the size of its neighbours. Avoid presenting just the rest as a count.
function damaged(group, size, uncertain) {
  return uncertain.some(({ left, right, top, bottom }) => {
    const a = (right-left+1)/size, b = (bottom-top+1)/size;
    const lo = Math.min(a,b), hi = Math.max(a,b);
    if (hi < 0.72 || hi > 2.1 || lo < 0.35 || lo > 1.4) return false;
    const x = (left + right)/2, y = (top + bottom)/2;
    return group.some(p => Math.hypot(p.x - x, p.y - y) < 2.25 * size);
  });
}

export function detectDiscs(data, w, h) {
  const bytePixels = data instanceof Uint8Array || data instanceof Uint8ClampedArray;
  if (!bytePixels || !Number.isInteger(w) || !Number.isInteger(h) ||
      w < 32 || h < 32 || data.length !== w*h || data.length > 3e6) return "";
  const level = paperLevel(data);
  if (level < 170) return "";
  const threshold = Math.round(level * 0.81);
  const result = components(data, w, h, threshold);
  if (!result) return "";
  const pending = new Set(result.candidates);
  const groups = [];
  for (const seed of pending) {
    pending.delete(seed);
    const group = [seed];
    for (const p of group) for (const q of pending) {
      if (!adjacent(p, q, data, w, threshold, level)) continue;
      group.push(q);
      pending.delete(q);
    }
    if (group.length < 2 || group.length > 40) continue;
    const sizes = group.map(p => p.size);
    if (!similar(Math.max(...sizes), Math.min(...sizes))) continue;
    const black = group.filter(p => p.black).length;
    const mean = key => group.reduce((sum, p) => sum + p[key], 0) / group.length;
    const size = mean("size");
    if (damaged(group, size, result.uncertain)) continue;
    groups.push({ x: mean("x"), y: mean("y"), size, black, white: group.length - black });
  }
  // A single black dot and an open circle are common mathematical symbols.
  // Small or monochrome groups need a second, same-scale group as support.
  const supported = groups.filter(p => {
    if (p.black > 0 && p.white > 0 && p.black + p.white >= 3) return true;
    return groups.some(q => {
      const dark = p.black + q.black, light = p.white + q.white;
      return q !== p && similar(p.size, q.size) && dark > 0 && light > 0 && dark + light >= 5;
    });
  });
  if (!supported.length || supported.length > 6) return "";
  const counts = supported.sort((a,b) => a.x-b.x || a.y-b.y).map(p =>
    "距左 " + Math.round(p.x/w*100) + "%、距顶 " + Math.round(p.y/h*100) + "% 附近，实心黑圆 " +
    p.black + " 个，空心白圆 " + p.white + " 个");
  return "请核对原图中大小相近的独立圆形标记。" + counts.join("。") +
    "。以上仅按灰度和完整轮廓估计。请复查各组的颜色与数量，排除文字、坐标轴和装置符号。若有遮挡看不清，请在 uncertain 中注明。";
}
