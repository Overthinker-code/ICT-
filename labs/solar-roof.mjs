import { dragOnCanvas } from "./experiments.mjs";

const deg = Math.PI / 180,
  clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const fmt = (n) => n.toFixed(1);
const clock = (t) =>
  [Math.floor(Math.round(t * 60) / 60), Math.round(t * 60) % 60]
    .map((v) => String(v).padStart(2, "0"))
    .join(":");
export const solarLimits = {
  latitude: [10, 55],
  height: [0, 30],
  gap: [1, 40],
  capacity: [0, 100],
  hour: [0, 24],
};
export const seasons = [-23.44, 0, 23.44];

// Project the sun vector onto the south–zenith plane. An east-west wall
// casts no shadow onto this roof when the sun is north of the site.
function instant(s, hour) {
  const phi = s.latitude * deg,
    delta = seasons[s.season] * deg,
    H = (hour - 12) * 15 * deg;
  const z =
    Math.sin(phi) * Math.sin(delta) +
    Math.cos(phi) * Math.cos(delta) * Math.cos(H);
  const south =
    Math.sin(phi) * Math.cos(delta) * Math.cos(H) -
    Math.cos(phi) * Math.sin(delta);
  const shadow = z > 0 ? (s.height * Math.max(0, south)) / z : 0;
  const shade = z > 0 ? clamp((shadow - s.gap) / 10, 0, 1) : 0;
  const clear = 200 * 0.2 * 0.8 * Math.max(0, z);
  const demand = hour >= 8 && hour < 18 ? 6 : hour >= 18 && hour < 22 ? 4 : 1;
  return {
    hour,
    z,
    south,
    shadow,
    shade,
    clear,
    power: clear * (1 - shade),
    demand,
  };
}
export function solarRoofModel(s) {
  if (
    !Number.isInteger(s.season) ||
    seasons[s.season] == null ||
    Object.entries(solarLimits).some(
      ([k, [a, b]]) => !Number.isFinite(s[k]) || s[k] < a || s[k] > b,
    )
  )
    throw RangeError("光伏剖面参数超出范围");
  const now = instant(s, s.hour),
    series = [];
  let store = 0,
    production = 0,
    spill = 0,
    purchased = 0,
    loss = 0,
    evening = 0,
    consumption = 0;
  // Midpoint quadrature in five-minute bins. Store and discharge at the
  // same bus, ideal efficiency, no recharging from grid, initially empty.
  for (let i = 0; i < 288; i++) {
    const a = instant(s, (i + 0.5) / 12);
    const next = clamp(store + (a.power - a.demand) / 12, 0, s.capacity);
    const net = (a.power - a.demand) / 12 - (next - store);
    const grid = net < -1e-12 ? -net : 0;
    production += a.power / 12;
    consumption += a.demand / 12;
    loss += (a.clear - a.power) / 12;
    purchased += grid;
    spill += net > 1e-12 ? net : 0;
    if (a.hour >= 18 && a.hour < 22) evening += grid;
    series.push({ ...a, store, next, grid });
    store = next;
  }
  const bin = series[Math.min(287, Math.floor(s.hour * 12))];
  const saved =
    bin.store +
    (bin.next - bin.store) *
      clamp(s.hour * 12 - Math.floor(bin.hour * 12), 0, 1);
  return {
    now,
    series,
    consumption,
    end: store,
    readings: {
      power: now.power,
      production,
      purchased,
      spill,
      loss,
      evening,
      saved,
    },
  };
}

// Search a discrete design grid. At fixed geometry extra capacity cannot
// increase purchases, so the feasibility boundary is monotone.
export function eveningDesign(s) {
  const covers = (gap,capacity) => solarRoofModel({...s,gap,capacity}).readings.evening < 1e-8;
  function first(lo,hi,test) {
    if (!test(hi)) return null;
    while (lo < hi) {
      const mid=Math.floor((lo+hi)/2);
      if(test(mid)) hi=mid;
      else lo=mid+1;
    }
    return lo;
  }
  const max=solarLimits.capacity[1];
  const gap=first(s.gap,solarLimits.gap[1],g=>covers(g,max));
  if(gap===null) return null;
  const capacity=first(s.capacity,max,c=>covers(gap,c));
  const only=solarRoofModel({...s,capacity}).readings.evening;
  return {gap,capacity,only};
}

function draw(c, w, h, s) {
  if (w < 220 || h < 300) return;
  const { now: n, series, readings: r } = solarRoofModel(s);
  const day = n.z > 0,
    panel = h * 0.61,
    roof = panel - 60,
    unit = Math.min(
      (w - 74) / (s.gap + 23),
      (roof - 51) / Math.max(10, s.height),
    );
  const left = (w - unit * (s.gap + 10)) / 2,
    right = left + unit * s.gap,
    end = right + unit * 10,
    top = roof - s.height * unit;
  const ink = "#173b52",
    light = "#d6e8f5",
    teal = "#00a796",
    gold = "#ffbb46";
  const line = (x, y, X, Y, color, width = 1) => {
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(X, Y);
    c.strokeStyle = color;
    c.lineWidth = width;
    c.stroke();
  };
  const box = (x, y, a, b, k) => {
    c.fillStyle = k;
    c.fillRect(x, y, a, b);
  };
  const text = (str, x, y, k = ink, align = "left", size = 12, max = w) => {
    c.fillStyle = k;
    c.textAlign = align;
    c.textBaseline = "middle";
    c.font = "600 " + size + "px system-ui,sans-serif";
    c.fillText(str, x, y, max);
  };
  const sky = c.createLinearGradient(0, 0, 0, panel);
  sky.addColorStop(0, day ? "#b6def4" : "#10243c");
  sky.addColorStop(1, day ? "#fff6db" : "#435d76");
  box(0, 0, w, panel, sky);
  text(
    clock(s.hour) + "   南北剖面",
    14,
    19,
    day ? ink : light,
    "left",
    14,
    w * 0.39,
  );
  text(
    !day
      ? "夜间  ·  无直射光"
      : "遮挡 " + Math.round(n.shade * 100) + "%   ·   " + fmt(n.power) + " kW",
    w - 14,
    19,
    day ? ink : light,
    "right",
    14,
    w * 0.51,
  );
  for (let i = 0; i < w; i += 26)
    box(i, roof + 23 + 13 * Math.sin(i * 1.7), 24, 50, "#80a7b35a");
  if (day) {
    const k = n.south / n.z;
    const edge = left + n.shadow * unit;
    if (k > 0 && s.height > 0) {
      c.beginPath();
      c.moveTo(left, top);
      c.lineTo(edge, roof);
      c.lineTo(left, roof);
      c.fillStyle = "#253d6744";
      c.fill();
      line(left, top, edge, roof, "#b87b2b", 1.6);
    }
    c.save();
    c.beginPath();
    c.rect(0, 38, w, roof - 38);
    c.clip();
    for (let x = right + 3; x < end; x += Math.max(10, unit * 1.6)) {
      if (x < edge) continue;
      const a = Math.atan2(1, k);
      line(x - (roof - 32) * k, 32, x, roof, "#ffad24", 1.8);
      for (const off of [-0.5, 0.5])
        line(
          x,
          roof,
          x - 8 * Math.cos(a + off),
          roof - 8 * Math.sin(a + off),
          "#ffad24",
          2,
        );
    }
    c.restore();
  }
  function building(a, b, y, name) {
    const wall=c.createLinearGradient(a,y,b,panel);
    wall.addColorStop(0,day?"#46738a":"#213d56");
    wall.addColorStop(1,day?"#1d4259":"#0d233a");
    box(a, y, b - a, panel - y, wall);
    box(a, y, b - a, 4, "#65889a");
    for (let x = a + 7; x < b - 12; x += 16)
      for (let j = y + 9; j < panel - 35; j += 15)
        box(
          x,
          j,
          10,
          8,
          day ? "#95cdd7" : Math.sin(x + j) > 0 ? "#ffdc8e" : "#53778b",
        );
    text(name, (a + b) / 2, panel - 16, "white", "center", 12, b - a - 6);
  }
  building(0, left, top, "南楼  +" + s.height + " m");
  building(right, w, roof, "北楼 · 光伏屋顶");
  for (let j = 0; j < 20; j++)
    box(
      right + j * 0.5 * unit,
      roof - 7,
      0.5 * unit - 0.5,
      7,
      day ? "#1a84c5" : "#183a59",
    );
  box(right, roof - 7, 10 * unit * n.shade, 7, "#0a1d46cc");
  line(
    right + 10 * unit * n.shade,
    roof - 8,
    end,
    roof - 8,
    day ? gold : "#47667b",
    2,
  );
  line(left, roof + 14, right, roof + 14, day ? ink : light);
  text(
    s.gap + " m",
    (left + right) / 2,
    roof + 29,
    day ? ink : light,
    "center",
    12,
    Math.max(1, right - left),
  );
  box(0, panel, w, h - panel, "#f6fafb");
  const X = (t) => 24 + ((w - 48) * t) / 24,
    y0 = h - 26,
    y1 = panel + 42;
  const peak = Math.ceil(Math.max(8, ...series.map((a) => a.clear)) / 4) * 4;
  const Y = (p) => y0 - ((y0 - y1) * p) / peak;
  const legend = [
    ["无遮挡", "#8aa2b5"],
    ["实发", teal],
    ["负荷", "#d37d26"],
    ["电池 " + fmt(r.saved) + " kWh", "#7657b8"],
  ];
  legend.forEach(([title, color], i) => {
    const x = 12 + i * w * 0.212;
    box(x, panel + 17, 10, 3, color);
    text(
      title,
      x + 14,
      panel + 19,
      color,
      "left",
      12,
      i === 3 ? w * 0.35 - 22 : w * 0.21 - 18,
    );
  });
  for (const p of [0, peak / 2, peak]) {
    text(String(p), 18, Y(p), "#547187", "right", 10);
    line(X(0), Y(p), X(24), Y(p), "#d5e3e9");
  }
  for (let t = 0; t <= 24; t += 4) {
    line(X(t), y1, X(t), y0, "#d5e3e9");
    text(t + "时", X(t), h - 12, "#547187", "center", 11);
  }
  box(X(18),y1,X(22)-X(18),y0-y1,"#df9b2822");
  text("晚自习",X(20),y1+10,"#8a550f","center",11,X(22)-X(18)-2);
  for (const a of series)
    box(
      X(a.hour - 1 / 24),
      Y(a.power),
      (w - 48) / 288 + 0.3,
      y0 - Y(a.power),
      "#80d9c667",
    );
  for (const [i, key] of ["clear", "power", "demand", "store"].entries()) {
    if (key === "store" && !s.capacity) continue;
    c.beginPath();
    for (const a of series)
      c.lineTo(
        X(a.hour),
        Y(key === "store" ? (a.store / s.capacity) * peak : a[key]),
      );
    c.strokeStyle = legend[i][1];
    c.lineWidth = 2;
    c.stroke();
  }
  line(X(s.hour), y1 - 6, X(s.hour), y0, ink, 1.5);
  c.fillStyle = ink;
  c.beginPath();
  c.arc(X(s.hour), Y(n.power), 4, 0, 2 * Math.PI);
  c.fill();
}
export function solarRoof(lab) {
  const paint = lab.canvasView(lab.stage, draw),
    canvas = lab.stage.querySelector("canvas");
  canvas.style.height = "clamp(405px,65vw,495px)";
  canvas.tabIndex = 0;
  canvas.setAttribute(
    "aria-label",
    "校园光伏剖面与全天发电曲线，左右方向键调整时间",
  );
  for (const [k, name, u] of [
    ["hour", "真太阳时", " h"],
    ["height", "楼高差", " m"],
    ["gap", "楼间距", " m"],
    ["capacity", "储能容量", " kWh"],
    ["latitude", "北纬", "°"],
  ])
    lab.control(k, name, ...solarLimits[k], k === "hour" ? 0.25 : 1, u);
  const stop = lab.animate("一天", "hour", 24, () => 0.9);
  const set = (v) => {
    stop();
    lab.set(v);
  };
  ["冬至", "春秋分", "夏至"].forEach((name, season) =>
    lab.button(name, () => set({ season })),
  );
  lab.button("无储能", () => set({ capacity: 0 }));
  const start=lab.scene.defaults;
  const design=eveningDesign(start);
  if(design && design.capacity>start.capacity)
    lab.button("只增容",()=>set({...start,capacity:design.capacity}));
  if(design && design.gap>start.gap)
    lab.button("调整选址",()=>set({...start,capacity:design.capacity,gap:design.gap}));
  lab.button("无遮挡", () => set({ height: 0 }));
  dragOnCanvas(lab.stage, (x, y, w, h) =>
    y < h * 0.61
      ? null
      : (u) =>
          set({
            hour: clamp(Math.round(((u - 24) / (w - 48)) * 96) / 4, 0, 24),
          }),
  );
  canvas.addEventListener("keydown", (e) => {
    if (["ArrowRight", "ArrowLeft"].includes(e.key)) {
      e.preventDefault();
      set({
        hour: clamp(
          lab.state.hour + (e.key === "ArrowRight" ? 0.25 : -0.25),
          0,
          24,
        ),
      });
    }
  });
  return {
    stop,
    cues: {
      shade: () => ({ hour: 10.5 }),
      energy: () => ({ hour: 12 }),
      night: () => ({ hour: 20 }),
    },
    render(s) {
      const { readings, now } = solarRoofModel(s);
      paint(s);
      lab.status.textContent =
        ["冬至", "春秋分", "夏至"][s.season] +
        " · " +
        (now.z > 0 ? "北向影长 " + fmt(now.shadow) + " m" : "日落后或日出前") +
        " · 晚自习"+(readings.evening<1e-8?"无需购电":"仍需购电 "+fmt(readings.evening)+" kWh")+
        "。拖动时间线看功率（kW）"+(s.capacity?"与电池充电比例（紫线）":"")+"。";
      return readings;
    },
  };
}
