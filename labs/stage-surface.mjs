// A single, self-contained teaching texture. Composite the flat illustration
// first so the opacity applies to the *entire image*, not to its overlapping
// layers. The cached surface is shared across frames and released with the lab.
let plate;
function landscape() {
  if (plate) return plate;
  plate = document.createElement("canvas");
  plate.width = 1024;
  plate.height = 768;
  const c = plate.getContext("2d");
  const band = (y, h, a, b) => {
    const g = c.createLinearGradient(0, y, 0, y + h);
    g.addColorStop(0, a);
    g.addColorStop(1, b);
    c.fillStyle = g;
    c.fillRect(0, y, 1024, h);
  };
  band(0, 465, "#86c6d6", "#ffe9bd");
  c.fillStyle = "#fff7d8";
  c.beginPath();
  c.arc(706, 245, 90, 0, Math.PI * 2);
  c.fill();
  function ridge(coords, color) {
    c.fillStyle = color;
    c.beginPath();
    c.moveTo(0, 488);
    for (const [x, y] of coords) c.lineTo(x, y);
    c.lineTo(1024, 488);
    c.closePath();
    c.fill();
  }
  ridge(
    [
      [0, 236],
      [132, 335],
      [304, 158],
      [384, 262],
      [439, 227],
      [560, 325],
      [670, 388],
      [843, 279],
      [926, 310],
      [1024, 183],
    ],
    "#88b6b6",
  );
  ridge(
    [
      [0, 317],
      [120, 351],
      [252, 276],
      [329, 306],
      [461, 378],
      [513, 362],
      [659, 427],
      [873, 321],
      [1024, 392],
    ],
    "#498689",
  );
  ridge(
    [
      [0, 291],
      [182, 355],
      [241, 399],
      [343, 398],
      [475, 459],
      [738, 448],
      [859, 407],
      [980, 374],
      [1024, 358],
    ],
    "#285964",
  );
  band(462, 306, "#78b9b4", "#165465");
  c.fillStyle = "#feecc3";
  for (let i = 0; i < 15; i++) {
    const width = 24 + (1 - i / 15) * 100;
    c.fillRect(708 - width / 2 + Math.sin(i * 3.1 + 0.24) * 30, 468 + 4 * i + i * i * 0.87, width, 3);
  }
  c.fillStyle = "#fff6df";
  c.beginPath();
  c.moveTo(354, 376);
  c.lineTo(354, 550);
  c.lineTo(248, 550);
  c.fill();
  c.fillStyle = "#d88851";
  c.beginPath();
  c.moveTo(363, 405);
  c.lineTo(363, 550);
  c.lineTo(429, 550);
  c.fill();
  c.fillStyle = "#133e4c";
  c.beginPath();
  c.moveTo(231, 560);
  c.lineTo(456, 560);
  c.lineTo(423, 584);
  c.lineTo(265, 584);
  c.fill();
  return plate;
}
export function paintSurface(ctx, b, rad, color, texture, opacity = 1) {
  const alpha = Math.max(0, Math.min(1, opacity));
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(b.x, b.y, b.w, b.h, rad);
  ctx.clip();
  if (texture === "landscape") {
    // Checkerboard distinguishes transparent pixels from white pixels.
    const u = Math.max(7, b.w / 24, b.h / 24);
    ctx.fillStyle = "#f7faf9";
    ctx.fillRect(b.x, b.y, b.w, b.h);
    ctx.fillStyle = "#dce6e5";
    for (let row = 0; row * u < b.h; row++)
      for (let col = row % 2; col * u < b.w; col += 2) ctx.fillRect(b.x + col * u, b.y + row * u, u, u);
    ctx.globalAlpha *= alpha;
    ctx.drawImage(landscape(), b.x, b.y, b.w, b.h);
  } else {
    ctx.globalAlpha *= alpha;
    ctx.fillStyle = color;
    ctx.fillRect(b.x, b.y, b.w, b.h);
  }
  ctx.restore();
  ctx.beginPath();
  ctx.roundRect(b.x, b.y, b.w, b.h, rad);
  ctx.lineWidth = 1.3;
  ctx.strokeStyle = "#3a575966";
  ctx.stroke();
}
