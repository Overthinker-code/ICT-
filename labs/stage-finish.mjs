// All lengths are in CSS pixels. Surface shading stays in the painter so
// changing the look cannot change a point, a reading or a contact radius.
export function stageFinish(ctx, { dot, segment, line }) {
  function paint(gradient, stops) {
    for (const [t, color] of stops) gradient.addColorStop(t, color);
    return gradient;
  }
  function linear(a, b, stops) {
    return paint(ctx.createLinearGradient(a.x, a.y, b.x, b.y), stops);
  }
  function radial(p, r, stops) {
    return paint(ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r), stops);
  }
  function bead(a, b, c, tint, width, along) {
    const r = width / 2;
    // Lighting varies continuously as a joint rotates through vertical.
    const incidence = (b.x - a.x + 0.42 * (a.y - b.y)) / Math.hypot(b.x - a.x, b.y - a.y);
    const hi = 0.5 - incidence * 0.25;
    const coat = linear(along(0.5, -r), along(0.5, r), [
      [0, c],
      [hi * 0.65, tint],
      [hi, "#fff"],
      [hi + 0.1, tint],
      [1, c],
    ]);
    segment({ x: a.x, y: a.y + 2 }, { x: b.x, y: b.y + 2 }, "#16365420", width + 1);
    segment(a, b, c, width);
    segment(a, b, coat, width - 2.4);
    if (width >= 10 && Math.hypot(b.x - a.x, b.y - a.y) > 50)
      segment(along(0.14), along(0.86), c + "4c", width * 0.18);
  }
  function bearing(p, c) {
    dot({ x: p.x, y: p.y + 1.5 }, 8.6, "#0b304424");
    dot(
      p,
      8,
      linear({ x: p.x, y: p.y - 8 }, { x: p.x, y: p.y + 8 }, [
        [0, "#fff"],
        [0.45, "#eff6fa"],
        [1, "#8aa6b4"],
      ]),
      c,
      1.6,
    );
    dot(p, 4.7, c, "#fff", 1);
    dot(p, 2.1, "#fff");
  }
  function roller(r, c, tint, angle) {
    // Rotate the light vector back into the wheel's coordinates. Otherwise
    // the bright spot turns with the spokes, like a second position marker.
    const t = angle - 2.16;
    const at = (f) => ({ x: r * f * Math.cos(t), y: r * f * Math.sin(t) });
    return linear(at(1), at(-1), [
      [0, "#fff"],
      [0.29, tint],
      [0.68, "#f5fbff"],
      [1, c + "90"],
    ]);
  }
  function hub(p, r, c, tint) {
    if (r < 25) return;
    dot(p, r * 0.715, null, c + "42", Math.min(4, r * 0.05));
    dot(p, r * 0.68, null, "#ffffffea", 1.4);
    const size = Math.max(11, r * 0.235);
    dot(
      p,
      size,
      radial(p, size, [
        [0, "#fff"],
        [0.72, tint],
        [1, c + "82"],
      ]),
      c,
      1.2,
    );
  }
  function coil(a, b, c, tint, along, len, amp) {
    // Keep the same number of turns during compression and draw the back
    // and front of one continuous wire separately, with exact end contacts.
    // Preserve the near and far arcs as the pitch opens up. A shallow
    // projection flattens a stretched coil into a series of scallops.
    const depth = Math.min(amp, len * 0.045);
    const turns = 9;
    const loop = (f) => {
      const angle = f * turns * Math.PI * 2;
      return along(0.14 + 0.72 * f + (depth * Math.cos(angle)) / len, amp * Math.sin(angle));
    };
    segment(a, loop(0), c, 2);
    segment(loop(1), b, c, 2);
    for (const face of [-1, 1]) {
      const stroke = face > 0 ? c : c + "91";
      for (let i = 0; i <= turns; i++) {
        const from = Math.max(0, i + (face > 0 ? -0.25 : 0.25));
        const to = Math.min(turns, i + (face > 0 ? 0.25 : 0.75));
        if (from >= to) continue;
        const pts = Array.from({ length: 9 }, (_, j) => loop((from + ((to - from) * j) / 8) / turns));
        line(pts, stroke, face > 0 ? 3 : 1.8);
        if (face > 0) line(pts, tint + "a6", 0.9);
      }
    }
  }
  function ray(a, b, c, along) {
    const glow = linear(along(0.5, -6), along(0.5, 6), [
      [0, c + "00"],
      [0.5, c + "4c"],
      [1, c + "00"],
    ]);
    segment(a, b, glow, 12);
  }
  function label(b, c) {
    const x = b.x + 2,
      y = b.y + 5;
    segment({ x, y }, { x, y: b.y + b.h - 5 }, c, 2.3);
  }
  return { linear, radial, bead, bearing, roller, hub, coil, ray, label };
}

// Interpolate the screen transform, never the simulation. The same inverse
// is used for hit-testing between frames, including during a focus change.
export function cameraBlend(start, end, progress) {
  if (progress >= 1) return end;
  if (progress <= 0) return start;
  const t = progress * progress * (3 - 2 * progress);
  const mix = (a, b) => a + t * (b - a);
  const scale = mix(start.scale, end.scale);
  const origin = { x: 0, y: 0 };
  const a = start.screen(origin),
    b = end.screen(origin);
  const ox = mix(a.x, b.x),
    oy = mix(a.y, b.y);
  return {
    ...end,
    scale,
    screen: ({ x, y }) => ({ x: ox + x * scale, y: oy - y * scale }),
    world: ({ x, y }) => ({ x: (x - ox) / scale, y: (oy - y) / scale }),
  };
}

// On a shared footing, vertically compressed springs leave no dependable
// space for text between coils. Keep captions ordered beneath the baseline.
// If there is no free strip, fall back to the normal obstacle-aware layout.
export function alignedLabels(labels, anchors, obstacles, { width, height }) {
  if (anchors.size < 2) return [];
  const row = labels
    .filter((label) => anchors.has(label.id))
    .map((label) => ({ ...label, anchor: anchors.get(label.id) }))
    .sort((a, b) => a.anchor.x - b.anchor.x);
  if (row.length < 2) return [];
  const y = row[0].anchor.y + 20;
  if (y + 30 > height || row.some((i) => Math.abs(i.anchor.y + 20 - y) > 0.5)) return [];
  const gap = 9;
  const size = row.reduce((sum, item) => sum + item.w + gap, -gap);
  const center = (row[0].anchor.x + row.at(-1).anchor.x) / 2;
  const left = Math.max(8, ...obstacles.filter((b) => b.x <= 9 && b.y + b.h > y).map((b) => b.x + b.w + 5));
  if (width - 8 - left < size) return [];
  let x = Math.min(width - 8 - size, Math.max(left, center - size / 2));
  for (const item of row) {
    const { anchor: a, w, h } = item;
    if (a.x < 0 || a.x > width || y < 12) return [];
    if (obstacles.some((b) => b.y + b.h > y && b.y < y + h && x + w > b.x && x < b.x + b.w)) return [];
    item.box = { x, y, w, h };
    item.lead = { x: Math.min(x + w - 9, Math.max(x + 9, a.x)), y };
    item.len = Math.hypot(item.lead.x - a.x, y - a.y);
    item.radius = 3;
    x += w + gap;
  }
  return row;
}
