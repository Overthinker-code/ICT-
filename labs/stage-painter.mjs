import { drawAxes } from "./stage-axes.mjs";
import { paintTransition } from "./stage-transition-view.mjs";
import { readingText } from "./reading-text.mjs";
import { curveBands } from "./stage-curve.mjs";
import { alignedLabels, stageFinish } from "./stage-finish.mjs";
import { paintLevels } from "./stage-levels-painter.mjs";
import { paintIntersections } from "./stage-intersections.mjs";
import { paintSurface } from "./stage-surface.mjs";
import { paintField } from "./stage-field.mjs";
import { pitchCurve } from "./stage-profile.mjs";
import { arrange, rect } from "./stage-layout.mjs";
import { railMotion } from "./stage-chain.mjs";

const tones = {
  jade: ["#0c7770", "#c5ebe3"],
  blue: ["#375da0", "#d9e7fc"],
  amber: ["#b15a15", "#ffe5bc"],
  rose: ["#ab4867", "#f7d9e3"],
  ink: ["#344d53", "#d5e2e3"],
  mist: ["#637e84", "#dce9eb"],
};
export const stageTone = tone => (tones[tone] ?? tones.jade)[0];
const ink = "#243f44";
const defaults = {
  guide: "mist",
  ray: "amber",
  rope: "ink",
  track: "mist",
  source: "amber",
  pin: "ink",
  tank: "blue",
  dimension: "ink",
  arrow: "amber",
  area: "jade",
};
const font = ' "Avenir Next", "PingFang SC", system-ui,sans-serif';
const round = readingText;
const midpoint = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const shift = (p, x, y) => ({ x: p.x + x, y: p.y + y });
function niceScale(scale) {
  const units = 74 / scale,
    base = 10 ** Math.floor(Math.log10(units));
  return base * (units < 2 * base ? 1 : units < 5 * base ? 2 : 5);
}
const ranks = {
  area: -5,
  guide: -4,
  trail: -3,
  curve: -2,
  track: -2,
  band: -1,
  point: 6,
  pin: 4,
  ball: 3,
  dimension: 5,
  arrow: 4,
  ray: 4,
};

// Line is a geometric constraint, while its painted material can be more
// specific. Keep the solver's segment and the original object index intact.
// Only a complete object name is evidence. A force or a dimension that
// mentions the same object must not inherit its material.
const strokes = new Map([
  ["spring", "spring"], ["coil", "spring"], ["弹簧", "spring"],
  ["rod", "rod"], ["linkage", "rod"], ["连杆", "rod"], ["刚杆", "rod"],
  ["rope", "rope"], ["绳", "rope"], ["绳索", "rope"],
  ["track", "track"], ["rail", "track"], ["导轨", "track"],
]);
const partName = /^(?:[上下左右前后内外]|水平|竖直|斜|左上|右上|左下|右下|第[一二三四五六七八九\d]+根|[A-Z])?(?:轻质|轻|细|理想|刚性)?(弹簧|刚杆|连杆|绳索|绳|导轨)(?:\s*[A-Za-z]?\d*|[一二三四五六七八九])$/;
const englishPart = /^(?:(?:upper|lower|top|bottom|left|right|inner|outer|light|rigid)\s+)?(spring|rod|rope|track|rail)(?:\s*[a-z]?\d*)$/i;
const annotation = /原长|长度|形变|伸长|压缩量|延长|作用线|中线|轴线|参考|辅助|示意线|方向|分量|受力|弹力|拉力|压力|势能|力矩|速度|刻度|尺寸|劲度|系数|力$|\b(?:length|force|extension|axis|guide|energy|velocity|dimension)\b/i;
export function stageStroke(item, source = item) {
  if (item.type !== "line" || source.type !== "line" || source.tangentTo || item.tangentTo) return item;
  const label = String(source.label ?? "").trim();
  if (annotation.test(label)) return item;
  const names = [source.role, source.material].filter(v => v != null && v !== "");
  let type;
  if (names.length) {
    const hints = names.map(v => strokes.get(String(v).trim().toLowerCase()));
    if (!hints[0] || hints.some(t => t !== hints[0])) return item;
    type = hints[0];
  } else {
    const match = partName.exec(label) ?? englishPart.exec(label);
    if (match) type = strokes.get(match[1].toLowerCase());
  }
  return type ? { ...item, type } : item;
}

export function paintStage(ctx, view, shot, { input, paths, cache, measure, selected, highlighted, dragging, locus, midpoint: showMidpoint }) {
  if(input.transition)return paintTransition(ctx,view,shot,input.transition,highlighted);
  if(input.levels)return paintLevels(ctx,view,shot,{input,dragging});
  if(input.intersections)return paintIntersections(ctx,view,shot,{input,measure,cache,dragging});
  if (input.field) return paintField(ctx, view, shot, { input, measure, cache, dragging });
  const { screen, scale, width: w, height: h } = view;
  const rail = input.chain?.rail && railMotion(input.chain);
  const sliderColor = rail && !shot.vars.reachable ? "#ab4867" : "#0c7770";
  const footings = new Map();
  const annotations = [],
    objects = [{ x: w - (input.balance ? 96 : input.slider ? 246 : 166), y: 0, w: input.balance ? 96 : input.slider ? 246 : 166, h: 43, weight: 70 }],
    holes = [];
  function line(nodes, c, width = 1, dash = [], closed = false) {
    if (!nodes.length) return;
    ctx.beginPath();
    ctx.moveTo(nodes[0].x, nodes[0].y);
    for (const { x, y } of nodes.slice(1)) ctx.lineTo(x, y);
    if (closed) ctx.closePath();
    ctx.setLineDash(dash);
    ctx.strokeStyle = c;
    ctx.lineWidth = width;
    ctx.stroke();
    ctx.setLineDash([]);
  }
  const segment = (a, b, c, t, d) => line([a, b], c, t, d);
  function dot(p, r, fill, color, width = 1.4) {
    ctx.beginPath();
    ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
    if (fill) {
      ctx.fillStyle = fill;
      ctx.fill();
    }
    if (color) {
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.stroke();
    }
  }
  function poly(ps, fill, c, width = 1) {
    line(ps, c, width, [], true);
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.stroke();
  }
  function box(b, r, fill, color, weight = 1) {
    ctx.beginPath();
    ctx.roundRect(b.x, b.y, b.w, b.h, r);
    ctx.fillStyle = fill;
    ctx.fill();
    if (color) {
      ctx.strokeStyle = color;
      ctx.lineWidth = weight;
      ctx.stroke();
    }
  }
  const finish = ctx.canvas?.ownerDocument?.documentElement.dataset.look === "mist"
    ? stageFinish(ctx, { dot, segment, line }) : null;
  function arrow(a, b, color, size = 9, solid = true) {
    const dx = b.x - a.x,
      dy = b.y - a.y,
      d = Math.hypot(dx, dy);
    if (d < 1.5) return;
    const ux = dx / d,
      uy = dy / d,
      L = Math.min(d * 0.45, size);
    const P = shift(b, -L * ux, -L * uy);
    const wings = [shift(P, -L * uy * 0.47, L * ux * 0.47), b, shift(P, L * uy * 0.47, -L * ux * 0.47)];
    if (solid) poly(wings, color, color, 1);
    else line(wings, color, 1.4);
  }
  function label(id, s, a, c = ink, radius = 0, priority = 1, outward) {
    if (!s) return;
    ctx.font = "600 " + (w < 470 ? 12 : 13) + "px" + font;
    annotations.push({
      id,
      s,
      anchor: a,
      outward,
      c,
      radius,
      priority,
      w: Math.min(w - 12, ctx.measureText(s).width + 14),
      h: 23,
    });
  }
  function avoidLine(a, b, d) {
    const n = Math.min(28, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 13));
    for (let i = 0; i <= n; i++)
      objects.push(rect(n ? shift(a, ((b.x - a.x) * i) / n, ((b.y - a.y) * i) / n) : a, d, d));
  }
  function dimension(a, b, c, caption, id, offset) {
    const d = Math.hypot(b.x - a.x, b.y - a.y);
    if (d < 1) return;
    const x = (b.y - a.y) / d,
      y = (a.x - b.x) / d;
    const A = shift(a, x * offset, y * offset),
      B = shift(b, x * offset, y * offset);
    if (offset)
      for (const p of [a, b])
        segment(shift(p, x * 5, y * 5), shift(p, x * (offset + 5), y * (offset + 5)), c + "8a", 1);
    segment(A, B, c, 1.2, offset ? [] : [4, 3]);
    arrow(A, B, c, 7, false);
    arrow(B, A, c, 7, false);
    label(id, caption, midpoint(A, B), c, 1, 4);
    avoidLine(A, B, 5);
  }
  function drawRail(a, b, along) {
    // The centreline is the exact locus of the slider pin. The tinted
    // pieces are intersections with the annulus, including isolated points.
    if (finish) finish.bead(a, b, "#496679", "#dce9ef", 14, along);
    else {
      segment(a, b, "#7f989d", 11);
      segment(a, b, "#e8f1f2", 9);
    }
    segment(a, b, "#cc7b87", 3.2);
    for (const [from, to] of rail.ranges)
      segment(along(from / rail.length), along(to / rail.length), "#258b7d", 3.3);
    for (const t of rail.critical) {
      const f = t / rail.length;
      segment(along(f, -8), along(f, 8), "#a96120", 1.6);
      dot(along(f), 3, "#ffe6bd", "#9b531b");
    }
    for (const end of [0, 1]) {
      segment(along(end, -9), along(end, 9), "#546f75", 4);
      segment(along(end, -8), along(end, 8), "#9fb7bb", 1.3);
    }
    const [x, y] = input.chain.rail[0];
    const caption = rail.axis == null ? "行程 " + round(rail.length, 5) :
      rail.axis === 0 ? "y = " + round(y, 5) : "x = " + round(x, 5);
    label(-52, caption + (input.unit ? " " + input.unit : ""), midpoint(a,b), "#48686e", 8);
    avoidLine(a, b, 16);
  }
  function drawSlider(p) {
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(Math.atan2(-rail.v, rail.u));
    const coat = finish?.linear({x:0,y:-10}, {x:0,y:10}, [
      [0,"#e1eef4"], [.27,"#fff"], [.68,"#f0fcff"], [1,"#acc5d2"],
    ]);
    box({ x:-19, y:-10, w:38, h:20 }, 4, coat ?? "#f9ffff", sliderColor, 1.8);
    for (const side of [-1, 1]) {
      const x = side * 13;
      segment({x:x-3,y:0}, {x:x+3,y:0}, sliderColor, 1.6);
      line([{x:x-side,y:-3}, {x:x+2*side,y:0}, {x:x-side,y:3}], sliderColor, 1.6);
    }
    ctx.restore();
  }
  // A conditional line on an existing directed edge is hidden under the
  // thicker arrow. Carry its colour through to the stroke and arrowhead.
  // Compare ordered endpoint identities, never incidental pixel overlap.
  function edgeHighlights(visible) {
    const lines = visible.filter(o => o.type === "line" && o.tone && !o.label &&
      input.objects?.[o.index]?.show != null && !input.objects[o.index].dashed);
    if (!lines.length) return;
    const active = new Map();
    for (const o of visible) {
      if (o.type !== "arrow" || input.objects?.[o.index]?.dashed || input.vectorDisplay?.length) continue;
      const matches = lines.filter(line => line.refs[0] === o.refs[0] && line.refs[1] === o.refs[1]);
      if (matches.length) active.set(o.index, [...new Set(matches.map(line => tones[line.tone][0]))]);
    }
    return active;
  }
  function drawLink(o, a, b, c, tint) {
    const u = b.x - a.x,
      v = b.y - a.y,
      len = Math.hypot(u, v),
      center = midpoint(a, b);
    if (len < 1) return;
    if (highlighted === o.index) segment(a, b, c + "26", 11);
    const n = { x: -v / len, y: u / len },
      along = (f, m = 0) => shift(a, u * f + n.x * m, v * f + n.y * m);
    if (o.type === "dimension") {
      if (input.span) {
        const value = round(shot.measurements.gap, 5) + (input.unit ? " " + input.unit : "");
        dimension(a.x < b.x ? a : b, a.x < b.x ? b : a, c, "缺口 " + value, o.index, 32);
        return;
      }
      dimension(a, b, c, o.label || round(len / scale) + (input.unit ? " " + input.unit : ""), o.index, 20);
      return;
    }
    if (input.span && o.type === "line" && !shot.measurements.reachable) {
      segment(a, b, "#7b9097", 1, [3, 6]);
      return;
    }
    if (rail && o.type === "track") return drawRail(a, b, along);
    if ((rail || (finish && input.chain)) && o.type === "guide" && o.refs.includes("K")) {
      segment(a, b, "#4c74adbe", 2, [6, 5]);
      if (finish && !rail && o.refs[1] === "K") {
        dot(b, 5, "#fff", "#4c74ad", 2);
        objects.push(rect(b, 12, 12));
      }
      avoidLine(a, b, 4);
      return;
    }
    if (o.type === "mirror") {
      segment(a, b, ink, 4.2);
      segment(a, b, "#87b8ca", 1.65);
    } else if (o.type === "guide") segment(a, b, c + "ad", 1.25, [5, 4]);
    else if (o.type === "track") {
      segment(a, b, c, 2.4);
      const count = Math.max(1, Math.floor(len / 9));
      for (let i = 1; i < count; i++) segment(along(i / count), along(i / count - 4 / len, 6), c + "89");
    } else if (o.type === "rack") {
      const count = o.teeth ?? 16;
      const pitch = (2 * Math.PI * o.r * scale) / count;
      const tooth = o.r * scale * Math.min(0.19, 1.65 / count);
      const base = tooth * 2.4;
      // The rolling protocol orders the rack along the positive pitch tangent.
      // Its screen-space left normal points away from the wheel: the backing
      // lies at +base, the tips point toward the wheel at negative offsets.
      const shape = [along(0, base), along(0, tooth)];
      // Both wheel and rack use the same physical pitch. In an enlarged
      // view, bound work to the teeth that can intersect the viewport.
      const pixel = ((w / 2 - a.x) * u + (h / 2 - a.y) * v) / len;
      const radius = Math.hypot(w, h) / 2;
      const first = Math.max(0, Math.floor((pixel - radius) / pitch) - 1);
      const end = Math.min(Math.floor(len / pitch + 1e-7), Math.ceil((pixel + radius) / pitch) + 1);
      if (pitch >= 2)
        for (let k = first; k < end; k++) {
          for (const [q, height] of [
            [0.2, -1],
            [0.35, 0.9],
            [0.65, 0.9],
            [0.8, -1],
          ])
            shape.push(along(((k + q) * pitch) / len, -tooth * height));
        }
      shape.push(along(1, tooth), along(1, base));
      const coat = finish?.linear(along(.5,-tooth), along(.5,base), [
        [0,"#fff"], [.58,tint], [.67,"#fff"], [1,c+"9d"],
      ]);
      poly(shape, coat ?? tint, c, 1.45);
      segment(a, b, c + "80", 1, [4, 4]);
      avoidLine(along(0, tooth), along(1, tooth), Math.max(6, base));
    } else if (o.type === "rod") {
      // At the inner limit both rods lie on the very same line. Vary their
      // widths so both outlines remain visible without offsetting the pins.
      const nested = rail ? shot.vars.reach === rail.inner : input.span && shot.vars.reach === input.span.lower;
      const width = nested ? (o.refs[0] === (rail ? "O" : "A") ? 16 : 7) : 11;
      if (finish) finish.bead(a, b, c, tint, nested ? width : 14, along);
      else {
        segment(a, b, c, width);
        segment(a, b, tint, width - 4);
        segment(along(0.03, 1.3), along(0.97, 1.3), "#ffffffb8", 1.6);
      }
      holes.push([a, c], [b, c]);
    } else if (o.type === "rope") segment(a, b, c, 2.7);
    else if (o.type === "spring") {
      const k = 18,
        amp = Math.min(finish ? 10 : 8, len * 0.17);
      if (finish) {
        finish.coil(a, b, c, tint, along, len, amp);
        if (o.label && Math.abs(a.x - b.x) < .5) footings.set(o.index, a.y > b.y ? a : b);
      } else line(
        [
          a,
          along(0.14),
          ...Array.from({ length: k - 1 }, (_, i) => along(0.14 + (0.72 * (i + 1)) / k, i % 2 ? -amp : amp)),
          along(0.86),
          b,
        ],
        c,
        2.1,
      );
    } else if (o.type === "arrow" || o.type === "ray") {
      if (o.type === "ray") {
        if (finish) finish.ray(a, b, c, along);
        else segment(a, b, c + "21", 7);
      }
      const colours = activeEdges?.get(o.index);
      if (colours) {
        c = colours[0];
        segment(a, b, c + "26", 11);
        segment(a, b, c, 4.5);
        // A shared edge can carry several active paths. Keep the first
        // colour continuous and show the others as interleaved dashes.
        if (colours.length > 1) {
          ctx.save();
          for (let k = 1; k < colours.length; k++) {
            ctx.lineDashOffset = -12 * k;
            segment(a, b, colours[k], 4.5, [10, 12 * colours.length - 10]);
          }
          ctx.restore();
        }
      } else segment(a, b, c, o.type === "arrow" ? 2.8 : 1.9, input.objects?.[o.index]?.dashed === true ? [7,5] : []);
      // On directed graphs the vertex hides an arrow drawn at its tip.
      // Keep direction and weight on the edge, clear of adjacent vertices.
      if (edgeNodes && o.type === "arrow" && o.refs.every(id => edgeNodes.has(id)) && len > 62)
        arrow(a, along(0.72), c, colours ? 15 : 12);
      else arrow(a, rail ? along(Math.max(0, 1 - 18 / len)) : o.type === "arrow" ? b : along(0.61), c);
    } else if (o.type === "band") segment(a, b, c + "45", 12);
    else segment(a, b, c, 2, input.objects?.[o.index]?.dashed === true ? [7,5] : []);
    if (view.chart && o.type === "line" && len > 55 && o.label?.replace(/\s/g,"") === o.refs.join("→"))
      arrow(a, along(.66), c, 8);
    const spring = o.type === "spring", rod = o.type === "rod";
    const clearance = finish ? (rod ? 17 : spring ? 22 : 6) : (rod ? 11 : 6);
    if (o.type !== "guide" && o.type !== "band") avoidLine(a, b, clearance);
    if (edgeNodes && o.type === "arrow" && o.refs.every(id => edgeNodes.has(id)) && len > 62)
      label(o.index, o.label, along(0.43), c, 7, 2, n);
    else if (o.type === "arrow" && !rail)
      label(o.index, o.label, b, c, 5, 2, { x:u / len, y:v / len });
    else label(o.index, o.label, center, c, spring || (finish && rod) ? 9 : 4);
  }
  function rotating(o, p, r, c, tint) {
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(-(o.angle ?? 0));
    const z = { x: 0, y: 0 };
    const metal = finish?.roller(r, c, tint, o.angle ?? 0);
    if (o.type === "gear") {
      const count = o.teeth ?? 16;
      const dr = Math.min(0.19, 1.65 / count);
      const outline = [];
      for (let k = 0; k < count; k++)
        for (const [q, f] of [
          [-0.5, 1 - dr],
          [-0.3, 1 - dr],
          [-0.15, 1 + 0.9 * dr],
          [0.15, 1 + 0.9 * dr],
          [0.3, 1 - dr],
        ]) {
          const a = (2 * Math.PI * (k + q)) / count;
          outline.push({ x: r * f * Math.cos(a), y: r * f * Math.sin(a) });
        }
      poly(outline, metal ?? tint, c, 1.55);
      ctx.setLineDash([4, 4]);
      dot(z, r, null, c + "96", 0.9);
      ctx.setLineDash([]);
      if (r > 20) dot(z, r * 0.73, "#ffffffa9", c + "64");
    } else {
      dot(z, r, metal ?? tint + "88", c, 2.5);
      for (let i = 0; i < 6; i++) {
        const a = (i * Math.PI) / 3;
        segment(z, { x: Math.cos(a) * r * 0.91, y: Math.sin(a) * r * 0.91 }, c + "90", 1.5);
      }
    }
    segment(z, { x: r * 0.86, y: 0 }, c, 2.5);
    finish?.hub(z, r, c, tint);
    dot({ x: r * 0.86, y: 0 }, Math.min(r * 0.13, 4.6), c, "white", 1.5);
    ctx.restore();
    if (input.rigging?.kind === "pulley" && input.rigging.wheel === o.index) {
      // The upper semicircle joins the two vertical rope ends tangentially.
      // Draw in screen space after restoring the rotating wheel transform.
      ctx.save();
      ctx.beginPath();
      ctx.arc(p.x, p.y, r, Math.PI, 2 * Math.PI);
      ctx.lineWidth = 2.7;
      ctx.strokeStyle = tones.ink[0];
      ctx.stroke();
      ctx.restore();
    }
    holes.push([p, c]);
  }
  function drawSolid(o, p, c, tint) {
    const W = o.w * scale,
      H = o.h * scale;
    const b = rect({ x: 0, y: 0 }, W, H);
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(-(o.angle ?? 0));
    const rad = Math.min(W / 9, H / 9, 6);
    if (o.type === "tank") {
      box(b, 0, "#ffffffcc");
      const liquid = Math.min(1, Math.max(0, o.fill ?? 0)) * H;
      if (liquid) {
        const y = H / 2 - liquid;
        const layer = ctx.createLinearGradient(0, y, 0, H / 2);
        const alpha = value => Math.round(value).toString(16).padStart(2,"0");
        const shade = Math.min(1,Math.max(0,o.shade ?? 0));
        layer.addColorStop(0,c+(o.shade==null?"44":alpha(20+143*shade)));
        layer.addColorStop(1,c+(o.shade==null?"91":alpha(52+178*shade)));
        ctx.fillStyle = layer;
        ctx.fillRect(-W / 2, y, W, liquid);
        if(finish && W>24 && liquid>3) {
          const gloss=ctx.createLinearGradient(-W/2,0,W/2,0);
          for(const [offset,opacity] of [[0,"03"],[.09,"59"],[.23,"0c"],[.76,"03"],[.93,"2d"],[1,"00"]])
            gloss.addColorStop(offset,"#ffffff"+opacity);
          ctx.fillStyle=gloss;
          ctx.fillRect(-W/2,y,W,liquid);
        }
        segment({ x: -W / 2, y }, { x: W / 2, y }, c, 2);
      }
      line(
        [
          { x: b.x, y: b.y },
          { x: b.x, y: H / 2 },
          { x: W / 2, y: H / 2 },
          { x: W / 2, y: b.y },
        ],
        ink,
        3,
      );
      for (let i = 1; i < 10; i++) {
        const y = H * (i / 10 - 0.5);
        segment({ x: b.x + 2, y }, { x: b.x + Math.min(W / 3, i === 5 ? 13 : 7), y }, ink + "88", 1);
      }
    } else if (o.type === "lens") {
      ctx.beginPath();
      ctx.ellipse(0, 0, W / 2, H / 2, 0, 0, 2 * Math.PI);
      ctx.fillStyle = finish?.linear({x:-W/2,y:0}, {x:W/2,y:0}, [
        [0,c+"72"], [.19,"#fffffff4"], [.6,tint+"65"], [1,c+"8e"],
      ]) ?? tint + "ad";
      ctx.fill();
      ctx.strokeStyle = c;
      ctx.lineWidth = 1.7;
      ctx.stroke();
    } else if(o.fill != null || o.texture) {
      paintSurface(ctx,b,rad,c,o.texture,o.fill);
    } else {
      const coat = ctx.createLinearGradient(0, -H / 2, 0, H / 2);
      coat.addColorStop(0, "#ffffff");
      coat.addColorStop(0.19, tint);
      coat.addColorStop(1, c + "86");
      box(b, rad, coat, c, 2.1);
    }
    ctx.restore();
    const a = Math.abs(Math.cos(o.angle ?? 0)),
      d = Math.abs(Math.sin(o.angle ?? 0));
    objects.push({ ...rect(p, a * W + d * H, a * H + d * W), weight: o.type === "tank" ? 0.2 : 1 });
    return Math.min(W, H) / 2;
  }
  function drawTransmission(drive) {
    const { unit, target } = drive;
    const { points, vars, measurements: m } = shot;
    const source=drive.source.compare?{...drive.source,crossed:!!vars.weave}:drive.source;
    const map = id => screen(points[id]);
    const at = id => shot.objects.find(o => o.refs[0] === id);
    const value = n => round(n, 5) + (unit ? " " + unit : "");
    function caption(text) {
      // Centre-distance text must not cover the belt crossing or either
      // pulley. The camera always keeps this footer clear at 1×.
      ctx.save();
      ctx.font = "600 12px" + font;
      ctx.textAlign = "right";
      ctx.textBaseline = "middle";
      const width = Math.min(w - 24, ctx.measureText(text).width + 20);
      const b = { x: w - width - 12, y: h - 37, w: width, h: 25 };
      box(b, 6, "#ffffffef", "#cededf");
      ctx.fillStyle = "#395962";
      ctx.fillText(text, w - 22, b.y + 13, width - 20);
      objects.push({ ...b, weight: 30 });
      ctx.restore();
    }
    function wheel(id, sign) {
      const o = at(id), p = map(id), r = o.r * scale;
      const [color, tint] = tones[o.tone];
      rotating(o, p, r, color, tint);
      objects.push(rect(p, 2 * r + 6, 2 * r + 6));
      label(o.index, o.label, p, color, r + 3, 4);
      // The curved arrow shows rotation from the start to the requested
      // angle, including at a full turn when the spokes coincide again.
      if (r < 16) return;
      const arc = Array.from({ length: 24 }, (_, i) => {
        const a = o.angle + sign * (.58 + i * .069);
        return shift(p, .64 * r * Math.cos(a), -.64 * r * Math.sin(a));
      });
      line(arc, "#ffffffcc", 4.8);
      line(arc, color, 2);
      arrow(arc[15], arc.at(-1), color, 8);
    }
    const forward = Math.sign(target);
    if (source.kind === "belt") {
      const [A, B, P, Q, S, T, M] = ["A", "B", "P", "Q", "S", "T", "M"].map(map);
      const [r, R] = source.radii.map(x => x * scale);
      const width = Math.min(8, Math.max(4, .1 * Math.min(r, R)));
      const azimuth = (p, c) => Math.atan2(p.y - c.y, p.x - c.x);
      segment(A, B, "#6d91965e", 1.2, [6, 5]);
      wheel("A", forward);
      wheel("B", source.crossed ? -forward : forward);
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(P.x, P.y);
      ctx.lineTo(Q.x, Q.y);
      ctx.arc(B.x, B.y, R, azimuth(Q, B), azimuth(S, B), !source.crossed);
      ctx.lineTo(T.x, T.y);
      ctx.arc(A.x, A.y, r, azimuth(T, A), azimuth(P, A), true);
      ctx.closePath();
      const stroke = (color, weight) => {
        ctx.strokeStyle = color;
        ctx.lineWidth = weight;
        ctx.stroke();
      };
      const loop = (m.exampleLength ?? m.length) * scale;
      // Maintain a resolvable spacing at 2× playback. Tick travel is tied
      // to the pitch circle, so its limiting speed follows the smaller wheel.
      const repeat = loop / Math.max(3, Math.floor(loop / Math.max(48, 1.45 * Math.min(r, R))));
      const belt = offset => {
        stroke("#324e58", width);
        stroke("#8298a0", width * .51);
        ctx.setLineDash([1.8, repeat - 1.8]);
        ctx.lineDashOffset = offset - m.travel * scale;
        stroke("#ecf4f5", width * .54);
        ctx.setLineDash([]);
      };
      belt(0);
      if (source.crossed) {
        // A short overpass at the intersection separates the straight
        // strands. Keep the ticks on the same material coordinates.
        const f = r / (r + R), d = Math.hypot(Q.x - P.x, Q.y - P.y);
        const t = Math.min(f * .55, (1 - f) * .55, 11 / d);
        const point = s => shift(P, s * (Q.x - P.x), s * (Q.y - P.y));
        const a = point(f - t), b = point(f + t);
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        stroke("#fbfdfd", width + 5);
        belt((f - t) * d);
      }
      ctx.restore();
      avoidLine(P, Q, width + 4);
      avoidLine(S, T, width + 4);
      // On a crossed belt use the longer half of each free strand.
      for (const [a, b] of [[P, Q], [T, S]]) {
        const d = Math.hypot(b.x - a.x, b.y - a.y);
        if (d < 68) continue;
        const t = source.crossed ? r > R ? .33 : .67 : .5;
        const s = forward * (a === P ? 1 : -1);
        const x = (b.x - a.x) / d, y = (b.y - a.y) / d;
        const center = shift(a, x * d * t, y * d * t);
        const p = shift(center, -s * x * 13, -s * y * 13);
        const q = shift(center, s * x * 6, s * y * 6);
        arrow(p, q, "#344e58", 8.5);
      }
      dot(M, 5.7, "#c3435c", "#fff", 2);
      objects.push(rect(M, 14, 14));
      caption((source.crossed ? "交叉带 · 反向" : "开口带 · 同向") +
        (source.exampleDistance ? " · 示例轴距 " : " · 轴距 ") + value(source.distance));
      return;
    }
    const shaft = at("Shaft"), nut = at("N");
    const [C, N, Z, D, U, W] = ["Shaft", "N", "Z", "D", "U", "W"].map(map);
    const height = shaft.h * scale, width = shaft.w * scale, top = C.y - height / 2;
    const left = C.x - width / 2, right = C.x + width / 2;
    const blue = "#375d88", gold = "#99501c", jade = "#11776c";
    wheel("A", forward);
    const housing = rect(C, width, height);
    box(housing, 3, "#dce9f5", blue, 1.4);
    objects.push(rect(C, width, 2.13 * height));
    ctx.save();
    ctx.beginPath();
    ctx.rect(left, top, width, height);
    ctx.clip();
    // Front half of each helix in an orthographic side view. Rotation
    // comes from the shaft, independent of the nut's translated position.
    const pitch = source.pitch * scale, lead = pitch * source.starts;
    const phase = -vars.winding * vars.axial / (2 * Math.PI);
    const x0 = screen({ x: 0, y: 0 }).x + lead * (phase - Math.floor(phase));
    const ridge = i => {
      const x = x0 + i * pitch;
      return Array.from({ length: 25 }, (_, k) => ({
        x: x + vars.winding * lead * k / 48,
        y: C.y - .5 * height * Math.cos(Math.PI * k / 24),
      }));
    };
    const first = Math.floor((left - x0 - lead / 2) / pitch);
    const last = Math.ceil((right - x0 + lead / 2) / pitch);
    for (let i = first; i <= last; i++) {
      const primary = i % source.starts === 0;
      if ((primary ? lead : pitch) < 2.8) continue;
      line(ridge(i), primary ? blue : "#7e9aba", primary ? 2.2 : 1.2);
    }
    segment(shift(C, -width / 2, 0), shift(C, width / 2, 0), "#fff9", 1, [7, 4]);
    ctx.restore();
    const nw = nut.w * scale, nh = nut.h * scale;
    for (const s of [-1, 1]) {
      const x = C.x + s * width * .438;
      box(rect({ x, y: C.y }, .32 * height, 1.36 * height), 2, "#c8d7df", "#607783", 1.2);
      segment({ x, y: top }, { x, y: top + height }, "#8095a0", 1.2);
      const y = N.y + s * (nh / 2 + 2);
      segment({ x: left, y }, { x: right, y }, "#6e8690", 2);
    }
    box(rect(N, nw, nh), 4, "#f8d7a4", gold, 1.8);
    for (const s of [-1, 1]) {
      const y = N.y + s * nh * .37;
      box(rect({ x: N.x, y }, nw * 1.12, nh * .22), 3, "#f4bf74", gold);
      for (const side of [-1, 1]) dot({ x: N.x + side * nw * .35, y }, 2, "#fff5dc", gold, 1);
    }
    if (height >= 48) label(nut.index, nut.label, N, gold, nh / 2, 2);
    // Axial gauge. Adjacent marks are one pitch apart. Their full span
    // is one lead, irrespective of the number of starts.
    segment(U, W, blue, 1.5);
    for (let j = 0; j <= source.starts; j++) {
      if (pitch < 2.8 && j && j < source.starts) continue;
      const p = shift(U, j * pitch, 0), size = j && j < source.starts ? 3.5 : 6;
      segment(shift(p, 0, -size), shift(p, 0, size), blue, 1.5);
    }
    avoidLine(U, W, 11);
    const gauge = "导程 " + value(m.lead) + (m.starts > 1 ? " = " + m.starts + " × " + value(m.pitch) : "");
    // These two rulers have a preferred side independent of motion. Do
    // not inherit cramped label directions from the pre-resize canvas.
    cache?.delete(-61);
    cache?.delete(height >= 48 ? -62 : nut.index);
    label(-61, gauge, midpoint(U, W), blue, 4, 5);
    if (pitch < 2.8)
      caption(lead < 2.8 ? "螺纹过密，已略去" : "仅示一条螺旋线");
    for (const p of [Z, D]) segment({ x: p.x, y: C.y + nh / 2 + 3 }, p, jade + "88", 1.2, [3, 3]);
    segment(Z, D, jade, 2.2);
    arrow(Z, D, jade, 9);
    dot(Z, 3, "#fff", jade, 1.5);
    avoidLine(Z, D, 9);
    const shiftText = "位移 " + (m.shift > 0 ? "+" : "") + value(m.shift);
    label(height >= 48 ? -62 : nut.index, (height >= 48 ? "" : nut.label + " · ") + shiftText,
      midpoint(Z, D), jade, 5, 5);
  }
  ctx.save();
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  ctx.fillStyle = finish?.linear({x:0,y:0}, {x:w*.48,y:h}, [
    [0,"#eff6fb"], [.5,"#fcfeff"], [1,"#eaf3f8"],
  ]) ?? "#fbfdfd";
  ctx.fillRect(0, 0, w, h);
  if (view.chart) {
    drawAxes(ctx, view, objects, { segment, arrow });
    for (const p of input.points) {
      if (!p.drag || (dragging && dragging !== p.id)) continue;
      const target = screen(shot.points[p.id]);
      line([{ x:view.chart.l, y:target.y },target,{ x:target.x, y:view.chart.b }], "#3d83b192", 1.2, [4,4]);
    }
  } else {
    const unit = niceScale(scale),
      grid = (scale * unit) / 2;
    const origin = screen({ x: 0, y: 0 });
    ctx.fillStyle = finish ? "#4c708e35" : "#c7d9d7";
    for (let x = ((origin.x % grid) + grid) % grid; x < w; x += grid)
      for (let y = ((origin.y % grid) + grid) % grid; y < h; y += grid) {
        ctx.fillRect(x - 0.7, y - 0.7, 1.4, 1.4);
      }
    if (input.unit) {
      const left = 16,
        right = 16 + grid * 2,
        y = h - 15;
      ctx.font = "500 11px" + font;
      ctx.fillStyle = "#476568";
      ctx.textAlign = "left";
      const length = round(unit) + " " + input.unit;
      const bw = Math.max(grid * 2, ctx.measureText(length).width) + 16;
      box({ x: 7, y: h - 43, w: bw, h: 39 }, 5, "#fbfdfde6");
      objects.push({ x: 7, y: h - 43, w: bw, h: 39, weight: 8 });
      ctx.fillStyle = "#476568";
      ctx.textBaseline = "alphabetic";
      ctx.fillText(length, left, y - 6);
      line(
        [
          { x: left, y: y - 2 },
          { x: left, y },
          { x: right, y },
          { x: right, y: y - 2 },
        ],
        "#60787b",
        1.25,
      );
    }
  }
  if (input.profile && input.profile.source.kind !== "lift") {
    const {
      source: { kind, knots },
    } = input.profile;
    const x0 = kind === "force" ? knots[0][0] : 0,
      x1 = shot.points.P.x;
    const ground = screen({ x: x1, y: 0 });
    const start = screen({ x: x0, y: 0 });
    const from = shift(start, 0, 24),
      to = shift(ground, 0, 24);
    if (kind === "force") {
      for (const [x] of knots) {
        const p = screen({ x, y: 0 });
        segment(shift(p, 0, 2), shift(p, 0, 12), "#295b72", 1.7);
      }
    }
    if (Math.abs(ground.x - start.x) > 24) {
      segment(from, to, "#367c99", 1.6);
      arrow(from, to, "#367c99");
      label(
        -48,
        (kind === "force" ? "移动 " : "净位移 ") + round(x1 - x0) + " m",
        shift(midpoint(from, to), 0, 13),
        "#305e74",
        2,
        3,
      );
      avoidLine(from, to, 5);
    }
    segment(start, from, "#6994a8", 1.5, [3, 2]);
    dot(from, 3.4, "#326c89");
    objects.push(rect(from, 9, 9));
  }
  if (input.profile?.source.kind === "lift") {
    const profile = input.profile;
    const rim = pitchCurve(profile, shot.vars.progress).map(screen);
    poly(rim, "#c9ebe3", "#0a7e72", 2);
    const O = screen(shot.points.O);
    ctx.save();
    ctx.setLineDash([4, 4]);
    dot(O, profile.base * scale, null, "#17695d85", 1.4);
    ctx.restore();
    const guide = screen({ x: 0, y: profile.base + profile.peak * 1.27 });
    for (const side of [-1, 1])
      box({ x: guide.x + side * 12 - 4, y: guide.y - 13, w: 8, h: 26 }, 2, "#c2d1d6", "#587784");
    objects.push(rect(guide, 35, 28));
    label(-40, "理想凸轮", shift(O, 0, profile.base * scale * 0.76), "#11695d", 5);
  }
  if (input.chain) {
    if (rail) objects.push({ x: w - 218, y: 0, w: 218, h: 43, weight: 70 });
    if (!rail || input.controls.length > 1) objects.push({ x: 0, y: 0, w: 165, h: 46, weight: 70 });
    const [a, b] = input.chain.lengths;
    const o = screen(shot.points.O),
      inner = Math.abs(a - b) * scale,
      outer = (a + b) * scale;
    ctx.save();
    ctx.setLineDash([4, 5]);
    dot(o, outer, "#0d938409", "#97c6be", 1.1);
    if (inner > 1) dot(o, inner, rail ? "#ffb26317" : "#fdf8f3d8", "#ddab87", 1.1);
    ctx.restore();
    if (rail && locus) {
      const radius = a * scale;
      const at = t => shift(o, radius * Math.cos(t), -radius * Math.sin(t));
      const c = "#486daf";
      let longest;
      for (const [start, end] of locus.arcs) {
        ctx.beginPath();
        ctx.arc(o.x, o.y, radius, -end, -start);
        ctx.lineWidth = 2.8;
        ctx.strokeStyle = c + "b5";
        ctx.stroke();
        if (!longest || end - start > longest[1] - longest[0]) longest = [start, end];
        const count = Math.max(1, Math.min(48, Math.ceil(radius * (end - start) / 11)));
        for (let i = 0; i <= count; i++) objects.push(rect(at(start + (end - start) * i / count), 6, 6));
      }
      for (const t of locus.isolated) dot(at(t), 4.5, "#fff", c, 2);
      const mark = longest ? (longest[0] + longest[1]) / 2 : locus.isolated[0];
      if (mark != null)
        label(-53, (input.chain.names?.[1] ?? "铰点") + (longest ? " 轨迹" : " 可达位置"), at(mark), c, 4);
    }
    const P = screen(shot.points.P),
      B = screen(shot.points.J);
    const missing = rail ? !shot.vars.reachable : shot.measurements.residual > 1e-8;
    if (finish && !missing) {
      // The two assembly branches span opposite sides of the same chord.
      // Highlight the active triangle without closing a missing constraint.
      const shade = finish.linear(o, P, [[0,"#3274c217"],[1,"#138f811b"]]);
      poly([o, B, P], shade, "transparent");
    }
    const angle = Math.atan2(B.y - o.y, B.x - o.x);
    if (Math.abs(angle) > 0.08) {
      segment(o, shift(o, Math.min(a * scale * 0.85, 57), 0), "#7d8c9280", 1, [3, 3]);
      ctx.beginPath();
      ctx.arc(o.x, o.y, Math.min(a * scale * 0.5, 30), 0, angle, angle < 0);
      ctx.strokeStyle = "#365ca394";
      ctx.lineWidth = 1.6;
      ctx.stroke();
    }
    if (missing) dot(P, 8, null, "#ca576888", 1.45);
    const h1 = rail ? "可达半径" : missing ? "超出可达范围" : "可达区域";
    const s =
      h1 + "   " + round(Math.abs(a - b)) + " – " + round(a + b) + (input.unit ? " " + input.unit : "");
    ctx.font = "500 12px" + font;
    const bw = ctx.measureText(s).width + 22;
    box({ x: w - bw - 12, y: h - 34, w: bw, h: 24 }, 8, "#ffffffed", "#dfe9e8");
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    ctx.fillStyle = missing ? "#a34a5b" : "#18635e";
    ctx.fillText(s, w - 23, h - 21);
    objects.push({ x: w - bw - 13, y: h - 37, w: bw + 4, h: 30, weight: 30 });
  }
  if (input.span) {
    if (input.controls.length > 1) objects.push({ x: 0, y: 0, w: 130, h: 45, weight: 70 });
    // A common reach gauge makes the two failure modes visible even for
    // a requested range which lies entirely outside the feasible interval.
    const { lower, upper, range } = input.span;
    const m = shot.measurements;
    const min = Math.min(range[0], lower), max = Math.max(range[1], upper);
    const length = Math.min(w * .42, 188), y = h - 15;
    const onScale = x => ({ x: w - 22 - length * (max - x) / (max - min), y });
    const b = { x: w - length - 33, y: h - 48, w: length + 22, h: 42 };
    box(b, 6, "#ffffffef", "#d6e5e3");
    objects.push({ ...b, weight: 20 });
    segment(onScale(min), onScale(max), "#e0b7bc", 3.5);
    segment(onScale(lower), onScale(upper), "#469785", 4);
    for (const d of [lower, upper]) segment(shift(onScale(d), 0, -4), shift(onScale(d), 0, 4), ink, 1);
    dot(onScale(m.base), 4.6, m.reachable ? "#087565" : "#ae3a51", "white", 1.5);
    ctx.save();
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = "600 12px" + font;
    ctx.fillStyle = "#245b55";
    const s = "可接合  " + round(lower, 5) + " – " + round(upper, 5) + (input.unit ? " " + input.unit : "");
    ctx.fillText(s, b.x + b.w / 2, b.y + 14, length + 8);
    ctx.restore();
  }
  // Uniform angular steps keep the last sample near a vertical tangent
  // as accurate as the middle of the curve, including at a horizontal bar.
  function sliderArc(rx,ry,c,dash) {
    const points=Array.from({length:97},(_,k)=>{
      const theta=k*Math.PI/192;
      return screen({x:rx*Math.cos(theta),y:ry*Math.sin(theta)});
    });
    line(points,c,1.8,dash);
  }
  if (showMidpoint && input.slider){
    const r=input.slider.source.length/2;
    sliderArc(r,r,"#32699bbc",[7,4]);
    if(!shot.measurements.gap)segment(screen(shot.points.O),screen({x:shot.points.B.x/2,y:shot.points.A.y/2}),"#32699b8c",1.6,[2,3]);
  }
  if (input.transmission) drawTransmission(input.transmission);
  const visible = input.transmission ? [] : shot.objects.map(o => stageStroke(o, input.objects?.[o.index]));
  // Paint below the axes, reference lines and other curves. Reuse the
  // samples used for the stroke so there is no second grid or pixel seam.
  for (const o of visible) {
    if (o.baseY == null) continue;
    const [color] = tones[o.tone ?? "jade"];
    const negative = (o.tone === "amber" ? tones.blue : tones.amber)[0];
    const left = screen({ x: o.nodes[0].x, y: o.baseY });
    const right = screen({ x: o.nodes.at(-1).x, y: o.baseY });
    for (const band of curveBands(o.nodes, o.baseY)) {
      const nodes = band.nodes.map(screen);
      ctx.beginPath();
      ctx.moveTo(nodes[0].x, left.y);
      for (const p of nodes) ctx.lineTo(p.x, p.y);
      ctx.lineTo(nodes.at(-1).x, left.y);
      ctx.closePath();
      ctx.fillStyle = (band.side > 0 ? color : negative) + "32";
      ctx.fill();
    }
    segment(left, right, "#496671ad", 1.35);
    avoidLine(left, right, 5);
    for (const [base, edge] of [[left, o.nodes[0]], [right, o.nodes.at(-1)]]) {
      const end = screen(edge);
      if (Math.abs(base.y - end.y) > 6) segment(base, end, color + "91", 1, [3, 3]);
    }
  }
  // Canvas clipping is independent of the area solver. Use the same moving
  // objects for both boundaries so the highlight follows camera and handles.
  const shadedPairs = new Set();
  for (const r of input.readings ?? []) {
    if (!r.overlap) continue;
    // Showing both area and coverage must not darken the same intersection.
    const key = [...r.overlap].sort().join("/");
    if (shadedPairs.has(key)) continue;
    shadedPairs.add(key);
    const pair=r.overlap.map(name=>visible.find(o=>input.objects[o.index].shape===name));
    if (pair.some(o=>!o || (o.type !== "circle" && o.nodes.length < 3))) continue;
    ctx.save();
    for(const shape of pair) {
      const [p,...rest]=shape.nodes.map(screen);
      ctx.beginPath();
      if(shape.type==="circle") ctx.arc(p.x,p.y,shape.r*scale,0,2*Math.PI);
      else {
        ctx.moveTo(p.x,p.y);
        for(const q of rest)ctx.lineTo(q.x,q.y);
        ctx.closePath();
      }
      ctx.clip();
    }
    ctx.fillStyle="#0c998f55";
    ctx.fillRect(0,0,view.width,view.height);
    ctx.restore();
  }
  // The automatic clipping window is appended after authored objects to
  // preserve their indices. Paint it underneath the measured boundary.
  const rank = o => o.type === "area" && input.objects?.[o.index]?.type === "clip" ? -4.5 : ranks[o.type] ?? 0;
  // Short co-origin vectors use one shared display scale. Zooming or
  // panning can leave less room, so constrain the group as a whole.
  const gains = input.vectorDisplay?.length ? new Map() : null;
  if (gains) {
    const arrows = new Map(visible.filter(o => o.type === "arrow").map(o => [o.index, o]));
    for (const { indices, gain } of input.vectorDisplay) {
      let fit = gain;
      for (const index of indices) {
        const arrow = arrows.get(index);
        if (!arrow) continue;
        const [a,b] = arrow.nodes.map(screen);
        for (const [start,end,limit] of [[a.x,b.x,w],[a.y,b.y,h]]) {
          if (end > start) fit = Math.min(fit, (limit-12-start)/(end-start));
          if (end < start) fit = Math.min(fit, (start-12)/(start-end));
        }
      }
      if (fit > 1 && Number.isFinite(fit)) for (const index of indices) gains.set(index, fit);
    }
  }
  const activeEdges = edgeHighlights(visible);
  const edgeNodes = !input.vectorDisplay?.length &&
    visible.every(o => ["point", "line", "arrow"].includes(o.type)) &&
    input.objects?.some(o => o.type === "line" && o.show != null) &&
    new Set(visible.filter(o => o.type === "point").map(o => o.refs[0]));
  for (const o of visible.sort((a, b) => rank(a) - rank(b))) {
    const nodes = o.nodes.map(screen),
      p = nodes[0];
    if (input.balance?.previous && o.type === "guide" && o.tone === "rose") continue;
    const [c, tint] = tones[o.tone ?? defaults[o.type] ?? "jade"];
    if (o.type === "curve") {
      ctx.save();
      ctx.lineJoin = ctx.lineCap = "round";
      line(nodes, c, 2.2, input.objects?.[o.index]?.dashed === true ? [7,5] : []);
      ctx.restore();
      // Distribute obstacles by screen length, independently of the sampling
      // density near bends. Keep label cost bounded on long paths.
      const lengths = [0];
      for (let i = 1; i < nodes.length; i++) {
        const a = nodes[i - 1], b = nodes[i];
        lengths.push(lengths[i - 1] + Math.hypot(b.x - a.x, b.y - a.y));
      }
      const total = lengths.at(-1), count = Math.min(99, 3 * Math.ceil(total / 33));
      // Keep the centre free for vertex handles and axis crossings.
      const captionAt = count / 3 * (o.index % 2 ? 1 : 2);
      for (let i = 0, j = 1; i <= count; i++) {
        const d = count ? total * (i / count) : 0;
        while (j < lengths.length - 1 && lengths[j] < d) j++;
        const u = (d - lengths[j - 1]) / (lengths[j] - lengths[j - 1] || 1);
        const a = nodes[j - 1], b = nodes[j];
        const anchor = shift(a, u * (b.x - a.x), u * (b.y - a.y));
        objects.push(rect(anchor, 6, 6));
        if (i === captionAt) label(o.index, o.label, anchor, c, 5);
      }
      continue;
    }
    if (o.type === "trail") {
      if(input.slider && o.refs[0]==="P"){
        sliderArc(input.slider.source.length-input.slider.offset,input.slider.offset,c+"c4",[4,4]);
        continue;
      }
      const path = paths[o.refs[0]] ?? [];
      for (const part of path) line(part.map(screen), c + "b0", 1.7, [4, 4]);
      if (path.length) label(o.index, o.label, screen(path.at(-1).at(-1)), c, 4);
      continue;
    }
    if (o.type === "area") {
      // A transparent region retains its measured boundary and hit target.
      const alpha = o.fill == null ? "25" :
        Math.round(255 * Math.min(1, Math.max(0, o.fill))).toString(16).padStart(2, "0");
      if (["contour","clip"].includes(input.objects?.[o.index]?.type)) {
        ctx.save();
        ctx.lineJoin = "round";
        poly(nodes, c + alpha, c, 1.8);
        // Show where adjacent chords meet. Fade out markers before they
        // merge into a thick band on dense outlines or zoomed-out views.
        const gaps = nodes.map((a,i) => {
          const b = nodes[(i+1)%nodes.length];
          return Math.hypot(b.x-a.x,b.y-a.y);
        });
        for (const [i,p] of nodes.entries()) {
          const gap = Math.min(gaps.at(i-1),gaps[i]);
          if (gap <= 16) continue;
          ctx.globalAlpha = Math.min(1, (gap-16)/20);
          dot(p, 2.8, "#fff", c, 1.6);
        }
        ctx.restore();
      } else poly(nodes, c + alpha, c + "b5", 1.4);
      const q = nodes.reduce((sum, n) => shift(sum, n.x / nodes.length, n.y / nodes.length), { x: 0, y: 0 });
      label(o.index, o.label, q, c, 0);
      continue;
    }
    if (nodes.length === 2) {
      const gain = o.type === "arrow" && gains?.get(o.index), q = nodes[1];
      drawLink(o, p, gain ? shift(p, (q.x-p.x)*gain, (q.y-p.y)*gain) : q, c, tint);
      continue;
    }
    let r = o.r * scale || 6;
    if (o.type === "gear" || o.type === "wheel") rotating(o, p, r, c, tint);
    else if (o.type === "circle") dot(p, r, c + "0e", c, 1.8);
    else if (o.type === "ball") {
      if (!o.r) r = 12;
      const grad = ctx.createRadialGradient(p.x - r * 0.28, p.y - r * 0.34, r * 0.05, p.x, p.y, r);
      grad.addColorStop(0, "#fff");
      grad.addColorStop(0.24, tint);
      if (finish) {
        grad.addColorStop(.78, c);
        grad.addColorStop(.94, ink);
        grad.addColorStop(1, tint);
      } else grad.addColorStop(1, c);
      dot(p, r, grad, c, 1.25);
    } else if (o.type === "source") {
      if (finish) dot(p, 25, finish.radial(p, 25, [[0,c+"8a"],[1,c+"00"]]));
      else dot(p, 14, c + "29");
      dot(p, 8, tint, c, 2);
      dot(p, 4, c);
      r = 13;
    } else if (o.type === "pin") {
      if (finish) {
        poly([shift(p, 0, -6), shift(p, 14, 15), shift(p, -14, 15)], tint, c, 1.7);
        box({x:p.x-17, y:p.y+13, w:34, h:4}, 1.5, ink);
      } else {
        poly([shift(p, 0, -3), shift(p, 10, 13), shift(p, -10, 13)], tint, c, 1.7);
        segment(shift(p, -13, 13), shift(p, 13, 13), ink, 1.7);
      }
      holes.push([p, c]);
      r = finish ? 17 : 11;
    } else if (rail && o.refs[0] === "T") {
      drawSlider(p);
      r = 18;
    } else if (rail && o.refs[0] === "K") dot(p, 5, "#fff", "#4c74ad", 2);
    else if (o.type === "point") dot(p, 4.6, c, "#fff", 1.8);
    else r = drawSolid(o, p, c, tint);
    if (!o.w && o.type !== "circle") objects.push(rect(p, r * 2, r * 2));
    if (view.chart?.showCoordinates && o.type === "point" && !input.objects?.[o.index]?.readout) {
      const {x,y}=o.nodes[0];
      label(o.index, (o.label ? o.label+"  " : "")+"("+round(x)+", "+round(y)+")", p, c, r, 3);
      continue;
    }
    const example = rail && o.refs[0] === "J" && (!shot.vars.reachable || shot.vars.singular);
    label(o.index, example ? o.label + "（示意）" : o.label, p, rail && o.refs[0] === "T" ? sliderColor : c, r, 2);
  }
  if (input.optics) {
    const path = input.optics.path.map((id) => screen(shot.points[id]));
    const towards = (a, b) => Math.atan2(b.y - a.y, b.x - a.x);
    const short = (a) => Math.atan2(Math.sin(a), Math.cos(a));
    function sector(p, from, to, r, c) {
      const angle = short(to - from);
      if (Math.abs(angle) < 0.012 || r < 5) return;
      ctx.beginPath();
      ctx.arc(p.x, p.y, r, from, from + angle, angle < 0);
      ctx.strokeStyle = c;
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.lineTo(p.x, p.y);
      ctx.closePath();
      ctx.fillStyle = c + "1a";
      ctx.fill();
    }
    for (const [i, { edge, hit }] of input.optics.surfaces.entries()) {
      const [a, b] = edge.map((id) => screen(shot.points[id]));
      const p = screen(shot.points[hit]),
        t = Math.atan2(b.y - a.y, b.x - a.x);
      const u = 32 * Math.sin(t),
        v = -32 * Math.cos(t);
      segment(shift(p, u, v), shift(p, -u, -v), "#5a777bba", 1.1, [4, 3]);
      const source = path[i],
        out = path[i + 2];
      const incoming = towards(p, source),
        outgoing = towards(p, out);
      const normal = t + (Math.sin(incoming - t) > 0 ? Math.PI / 2 : -Math.PI / 2);
      const size = Math.min(
        21,
        Math.hypot(p.x - source.x, p.y - source.y) * 0.32,
        Math.hypot(p.x - out.x, p.y - out.y) * 0.32,
      );
      sector(p, incoming, normal, size, "#ae5916");
      sector(p, normal, outgoing, size, "#1c7890");
      if (size > 6) objects.push(rect(p, 2 * size, 2 * size));
      dot(p, 3.5, "#174d65", "white");
    }
    // Directions are free vectors: compare the two boundary rays after
    // translating them to one origin without moving either mirror.
    if (w >= 500 && h >= 236) {
      const pts = input.optics.surfaces
        .flatMap((s) => s.edge.map((id) => screen(shot.points[id])))
        .concat(path);
      const gapLeft = Math.min(...pts.map((p) => p.x)),
        gapRight = w - Math.max(...pts.map((p) => p.x));
      if (Math.max(gapLeft, gapRight) > 157) {
        const x = gapRight > gapLeft ? w - 150 : 14,
          y = h / 2 - 78;
        const b = { x, y, w: 136, h: 156, weight: 60 };
        objects.push(b);
        box(b, 13, "#ffffffec", "#d3e7e3");
        const p = { x: x + 68, y: y + 76 };
        const start = towards(path[0], path[1]),
          finish = towards(path.at(-2), path.at(-1));
        sector(p, start, finish, 25, "#087368");
        for (const [t, col, size] of [
          [start, "#ae5916", 47],
          [finish, "#375da0", 38],
        ]) {
          const to = shift(p, size * Math.cos(t), size * Math.sin(t));
          segment(p, to, col, 2.15);
          arrow(p, to, col);
        }
        dot(p, 3, ink);
        ctx.save();
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillStyle = "#4f676a";
        ctx.font = "600 12px" + font;
        ctx.fillText("入射与出射方向", p.x, y + 16);
        ctx.font = "600 17px" + font;
        ctx.fillStyle = "#087368";
        ctx.fillText(round(shot.measurements.beamChange, 5) + "°", p.x, y + 137);
        ctx.restore();
      }
    }
  }
  if (input.balance?.previous) {
    const prior = shot.objects.find((o) => o.type === "guide" && o.tone === "rose");
    if (prior) {
      const [a, b] = prior.nodes.map(screen);
      segment(a, b, "#ae3757", 2.2, [5, 4]);
      dot(a, 3.5, "#ae3757", "white", 1);
      label(
        prior.index,
        "原条件 " + round(shot.measurements.prior) + input.balance.previous.unit,
        a,
        "#a33858",
        6,
        3,
      );
    }
  }
  if (input.span && shot.vars.open) {
    const [a, b, j, h] = ["A", "B", "J", "H"].map(id => screen(shot.points[id]));
    const dx = h.x > (a.x + b.x) / 2 ? -1 : 1, dy = Math.sign(j.y - h.y);
    if (Math.abs(j.y - h.y) > 20) {
      line([shift(h, dx * 9, 0), shift(h, dx * 9, dy * 9), shift(h, 0, dy * 9)], "#aa5f1d", 1.5);
      objects.push(rect(h, 24, 24));
    }
    const left = h.x - a.x, right = b.x - h.x;
    const height = Math.abs(j.y - h.y);
    // At the maximum area the two supports subtend a right angle at C.
    if (Math.abs(left * right - height ** 2) < 1e-10 * height ** 2 && height > 40) {
      const x = 14 / Math.hypot(left, height), y = 14 / Math.hypot(right, height);
      line([shift(j, -left * x, -dy * height * x),
        shift(j, right * y - left * x, -dy * height * (x + y)),
        shift(j, right * y, -dy * height * y)], "#237567", 1.4);
    }
    if (height > 115 && Math.min(left, right) > 76) {
      ctx.save();
      ctx.font = "600 12px" + font;
      const text = "高 " + round(shot.measurements.height, 4) + (input.unit ? " " + input.unit : "");
      const p = midpoint(h, j), width = ctx.measureText(text).width + 12;
      if (width + 12 < Math.min(left, right)) {
        const mark = rect(p, width, 22);
        box(mark, 5, "#fffaf0", "#d8a2647a");
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillStyle = "#924b10";
        ctx.fillText(text, p.x, p.y + 1);
        objects.push(mark);
      }
      ctx.restore();
    }
  }
  for (const [p, c] of holes) {
    if (finish) finish.bearing(p, c);
    else {
      dot(p, 5.7, "white", c, 1.8);
      dot(p, 2.2, ink);
    }
  }
  for (const { id, drag } of input.points)
    if (drag) {
      const p = screen(shot.points[id]);
      if (rail) {
        if (dragging === id) dot(p, 23, sliderColor + "0e", sliderColor + "8f", 1.4);
        dot(p, 6.3, "white", sliderColor, 2.3);
        dot(p, 2.35, sliderColor);
      } else {
        dot(p, dragging === id ? 17 : 13, "#0b7d740e", dragging === id ? "#0c7770" : "#0c777088", 1.6);
        dot(p, 5.5, "white", "#00776a", 2.2);
      }
      objects.push(rect(p, 24, 24));
    }
  if (selected) dot(screen(shot.points[selected]), 19, "#e5af3822", "#bb7113", 1.5);
  if (measure.length) {
    for (const item of measure) dot(screen(item), 5, "#bb6118", "white", 2);
    if (measure.length === 2) {
      const [a, b] = measure;
      dimension(
        screen(a),
        screen(b),
        "#9f4a0b",
        round(Math.hypot(b.x - a.x, b.y - a.y), 5) + " " + input.unit,
        -1,
        0,
      );
    }
  }
  if(showMidpoint && input.slider && !shot.measurements.gap) {
    const p=screen({x:shot.points.B.x/2,y:shot.points.A.y/2});
    dot(p,5,"#32699b","white",1.8);
    label("middle","中点 M",p,"#32699b",7,4);
  }
  const row = alignedLabels(annotations, footings, objects, view);
  const pending = row.length ? annotations.filter(t => !footings.has(t.id)) : annotations;
  for (const { box } of row) objects.push({ ...box, weight:70 });
  const labels = row.concat(arrange(
    pending.sort((a, b) => b.priority - a.priority),
    objects,
    view,
    cache,
  ));
  for (const item of labels) {
    const { anchor: p, box: b, lead, c, s, len, radius } = item;
    if (len > radius + 12) {
      const f = radius / len;
      segment(shift(p, (lead.x - p.x) * f, (lead.y - p.y) * f), lead, c + "9c", 1.05);
    }
    const focused = highlighted !== undefined && item.id === highlighted;
    if (focused) box(b, 5, c, c);
    else if (finish) {
      box({ ...b, y:b.y+1.3 }, 5, "#0c344018");
      box(b, 5, "#fffffff7", c + "35");
      finish.label(b, c);
    } else box(b, 5, "#fffffff0", c + "2b");
    ctx.font = "600 " + (w < 470 ? 12 : 13) + "px" + font;
    ctx.fillStyle = focused ? "#fff" : c;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(s, b.x + b.w / 2 + (finish ? 1 : 0), b.y + b.h / 2 + 1, b.w - 9);
  }
  ctx.restore();
  return labels;
}
