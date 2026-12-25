// Shared by the percentage-based lab and the explicit n·x=d calculator.
// The standalone math canvas embeds this function with the same geometry kernel.
export function sectionTools(vec, boxSection) {
  const { add, sub, mul, dot, norm } = vec;
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

  function supports(size, n) {
    const spans = size.map((length, i) => length * n[i]);
    const values = spans.reduce((list, x) => list.concat(list.map(t => t + x)), [0]).sort((a, b) => a - b);
    const min = values[0], max = values.at(-1), range = max - min;
    const levels = values.filter((v, i) => !i || v - values[i-1] > 32 * Number.EPSILON * range);
    const fraction = d => (d - min) / range;
    // Return the exact support plane even after a percent -> fraction round trip.
    const at = t => levels.find(d => Math.abs(fraction(d) - t) <= 16 * Number.EPSILON * Math.abs(t)) ?? min + range * t;
    return { min, max, range, levels, fraction, at };
  }

  // The end points and any interior crossing have the two fixed coordinates
  // of their host edge. A corner can have three hosts.
  const onEdge = (point, a, b) => point.every((x, i) => a[i] !== b[i] || x === a[i]);

  function view({ size, box, section, n, offset, screen, eye, frame, gesture, upper = false, vertices = true }) {
    const { l, r, t, b } = frame, width = r - l, height = b - t;
    const bounds = supports(size, n), fraction = bounds.fraction(offset);
    const length = norm(n), normal = n.map(x => x / length), center = mul(size, .5);
    const corners = Object.values(box.points);
    const sceneCenter = screen(center);
    const project = d => sub(screen(add(center, d)), sceneCenter);
    const basis = [0, 1, 2].map(i => project([0, 1, 2].map(j => Number(i === j))));
    const pixels = Math.hypot(...basis.map(d => d[0]));
    const axis = mul(project(normal), 1 / pixels);
    const direction = norm(axis) > .09 ? axis : [0, -1];
    const travel = pixels * bounds.range / length * norm(axis);
    const gain = travel > 28 && norm(axis) > .09 ? travel : height * .8;
    const slide = mul(direction, gain / norm(direction));
    const pad = Math.min(...size) * .115;
    const [width3, depth, h] = size.map(x => x + 2 * pad);
    const sheet = boxSection({ width:width3, depth, height:h, nx:n[0], ny:n[1], nz:n[2],
      offset: offset + pad * (n[0] + n[1] + n[2]) }).section.map(point => screen(point.map(x => x - pad)));
    const xy = section.map(screen);
    const visible = (a, b = a) => a.some((v, k) => v === b[k] &&
      ((v === 0 && eye[k] < -1e-8) || (v === size[k] && eye[k] > 1e-8)));
    const hosts = box.edges.map(([a, b]) => [box.points[a], box.points[b]]).map(([a, b]) => {
      const path = [screen(a), screen(b)], direction = sub(path[1], path[0]);
      return { a, b, direction, path, span: norm(direction), start: dot(n, a), end: dot(n, b) };
    }).filter(e => e.start !== e.end && e.span >= 6);
    const marks = section.map((p, index) => ({
      index, at:xy[index], visible:visible(p), hosts:hosts.filter(e => onEdge(p, e.a, e.b)),
    }));
    const rail = { x:l + 10, y:b + 18, span:Math.max(1, width - 20) };
    const railX = d => rail.x + rail.span * (bounds.fraction(d) + .15) / 1.3;
    const ticks = bounds.levels.concat(bounds.at(.5));
    const pivot = gesture?.kind === "normal" ? gesture.pivot : null;
    const anchor = pivot ?? (section.length ? mul(section.reduce(add, [0, 0, 0]), 1 / section.length) : center);
    const root = screen(anchor);
    const radius = clamp(Math.min(width, height) * .21, 32, 82);
    const orbit = section.length || pivot ? [-1, 1].map(sign => {
      const tip = add(root, mul(axis, radius * sign));
      const space = Math.min(tip[0] - l, r - tip[0], tip[1] - t, b - tip[1]);
      const clearance = Math.min(...xy.map(p => norm(sub(p, tip))), ...corners.map(p => norm(sub(screen(p), tip))));
      const fixed = pivot && gesture.orbit.sign === sign;
      return { root, tip, sign, score:Math.min(15, space, clearance) + (sign > 0 ? 7 : 0) + (fixed ? 1e6 : 0) };
    }).sort((a, b) => b.score - a.score)[0] : null;
    const inSheet = p => {
      if (sheet.length < 3) return false;
      const cross = sheet.map((a, i) => {
        const v = sub(sheet[(i+1) % sheet.length], a), w = sub(p, a);
        return v[0] * w[1] - v[1] * w[0];
      });
      return cross.every(x => x >= -1e-5) || cross.every(x => x <= 1e-5);
    };
    function hit(x, y) {
      const pointer = [x, y];
      if (x < l || x > r) return null;
      if (Math.abs(y - rail.y) <= 13) return { kind:"rail" };
      if (y < t || y > b) return null;
      const d = orbit ? norm(sub(pointer, orbit.tip)) : Infinity;
      if (vertices) {
        const mark = marks.filter(m => m.hosts.length).map(m => ({...m, distance:norm(sub(pointer, m.at))}))
          .sort((a,b) => a.distance - b.distance || Number(b.visible) - Number(a.visible))[0];
        if (mark?.distance < Math.min(14, d)) return { kind:"vertex", mark };
      }
      if (d < 15) return { kind:"normal" };
      if (inSheet(pointer) || (section.length && norm(sub(pointer, root)) < 10)) return { kind:"plane" };
      return null;
    }
    function start(x, y) {
      const pick = hit(x, y);
      if (!pick) return null;
      const gesture = { ...pick, pivot:anchor, orbit };
      // Freeze the original camera and the picked point throughout the drag.
      // Changing the normal turns about an actual point on the starting plane.
      gesture.move = (dx, dy) => {
        const delta = [dx, dy];
        let d = offset;
        if (pick.kind === "normal") {
          const uv = add(axis, mul(delta, orbit.sign / radius));
          const disc = mul(uv, 1 / Math.max(1, norm(uv)));
          const z = Math.sign(dot(eye, normal) || 1) * Math.sqrt(Math.max(0, 1 - dot(disc, disc)));
          const vector = basis.map((v, i) => dot(v, disc) / pixels + z * eye[i]);
          if (upper && vector[2] < 0) vector[2] = 0;
          if (norm(vector) < 1e-8) return null;
          const next = mul(vector, length / norm(vector)).map(x => Math.abs(x) < 1e-13 * length ? 0 : x);
          const at = dot(next, anchor);
          return { n:next, offset:at, fraction:supports(size, next).fraction(at) };
        }
        if (pick.kind === "vertex") {
          const target = add(pick.mark.at, delta);
          let best;
          for (const edge of pick.mark.hosts) {
            const q = clamp(dot(sub(target, edge.path[0]), edge.direction) / edge.span ** 2, 0, 1);
            const error = norm(sub(add(edge.path[0], mul(edge.direction, q)), target));
            if (!best || error < best.error) best = { edge, q, error };
          }
          const { edge, q } = best;
          gesture.guide = edge.path;
          d = q * edge.span < 2 ? edge.start : (1 - q) * edge.span < 2 ? edge.end :
            edge.start + (edge.end - edge.start) * q;
        } else {
          const railDrag = pick.kind === "rail";
          const step = railDrag ? rail.span / 1.3 : norm(slide);
          const f = railDrag ? (x + dx - rail.x) / step - .15 : fraction + dot(delta, slide) / gain ** 2;
          const closest = ticks.reduce((a, b) => Math.abs(bounds.fraction(a) - f) < Math.abs(bounds.fraction(b) - f) ? a : b);
          d = Math.abs(bounds.fraction(closest) - f) * step < 3 ? closest : bounds.at(clamp(f, -.15, 1.15));
        }
        return { n, offset:d, fraction:bounds.fraction(d) };
      };
      return gesture;
    }
    return { xy, marks, sheet, bounds, offset, visible, orbit, radius, rail, railX, hit, start, frame,
      contours:section.map((a, i) => visible(a, section[(i+1) % section.length])) };
  }
  function draw(ctx, ui, options) {
    const { section, fill, ink, muted, paper, blue, active, gesture, hover, showRail = true } = options;
    const { xy, sheet, contours, bounds, orbit, rail, railX, offset } = ui;
    const stroke = (path, color, width, dash = [], shade) => {
      if (!path.length) return;
      ctx.beginPath();
      ctx.moveTo(...path[0]);
      for (const p of path.slice(1)) ctx.lineTo(...p);
      if (shade) { ctx.closePath(); ctx.fillStyle = shade; ctx.fill(); }
      if (color) {
        ctx.setLineDash(dash);ctx.strokeStyle = color;ctx.lineWidth = width;ctx.stroke();
      }
    };
    const circle = (p, radius, color, border, width = 1.5) => {
      ctx.beginPath();ctx.arc(...p, radius, 0, 2 * Math.PI);
      ctx.fillStyle = color;ctx.fill();
      if (border) { ctx.setLineDash([]);ctx.strokeStyle = border;ctx.lineWidth = width;ctx.stroke(); }
    };
    ctx.save();
    ctx.lineJoin = ctx.lineCap = "round";
    if (sheet.length >= 3) stroke(sheet, section + "77", 1, [4,4], fill + "17");
    if (xy.length >= 3) {
      const wash = ctx.createLinearGradient(0, Math.min(...xy.map(p=>p[1])), 0, Math.max(...xy.map(p=>p[1])));
      wash.addColorStop(0, fill + (active ? "6d" : "48"));
      wash.addColorStop(1, fill + (active ? "a6" : "7a"));
      stroke(xy, null, 0, [], wash);
    }
    for (const front of [false, true]) {
      if(!front && options.showHidden===false)continue;
      for (let i = 0; i < (xy.length === 2 ? 1 : xy.length); i++) {
        if (contours[i] !== front || xy.length < 2) continue;
        const edge = [xy[i], xy[(i+1) % xy.length]];
        if (front) stroke(edge, paper+"ba", 4.4);
        stroke(edge, front ? section : section + "cc", front ? 2.65 : 1.7, front ? [] : [5, 3.5]);
      }
    }
    if (gesture?.guide) stroke(gesture.guide, section+"91", 5);
    else if (!gesture && hover?.mark) for (const edge of hover.mark.hosts) stroke(edge.path, section+"55", 5);
    const obstacles = [];
    for (const m of ui.marks) {
      if(!active && xy.length>=3 && !(options.showHandles && m.hosts.length))continue;
      const hot = !gesture && hover?.mark?.index === m.index;
      const radius = !active || !m.hosts.length ? 3.2 : hot ? 6.3 : 4.7;
      if (hot) circle(m.at, 10, section+"26");
      circle(m.at, radius, m.visible ? section : paper, m.visible ? paper : section, 1.6);
    }
    if (orbit) {
      const { root, tip, sign } = orbit;
      const diff = sub(tip, root), span = norm(diff);
      const direction = span > .1 ? mul(diff, 1 / span) : [1, 0];
      const guide = gesture?.kind === "normal" || (!gesture && hover?.kind === "normal");
      if (guide) circle(root, ui.radius, blue+"09", blue+"44", 1);
      if (span > 15) {
        stroke([root,tip],paper+"e8",4.5);
        stroke([root,tip],blue,2.1);
        circle(root,2.7,blue,paper,1);
      }
      circle(tip, guide ? 10 : 8, blue, paper, 1.8);
      if (span > 15) {
        const u = direction, v = [-u[1], u[0]];
        stroke([add(tip,add(mul(v,3),mul(u,-1.8))),add(tip,mul(u,2)),add(tip,add(mul(v,-3),mul(u,-1.8)))],paper,1.65);
      } else circle(tip, 2.7, paper);
      const tag = sign < 0 ? "−n" : "n";
      const label = add(tip, mul(direction, sign < 0 ? 20 : 16));
      const {l,r,t,b}=ui.frame;
      label[0]=clamp(label[0],l+10,r-10);
      label[1]=clamp(label[1],t+9,b-9);
      ctx.font="italic 600 15px Georgia,serif";
      ctx.textAlign="center";ctx.textBaseline="middle";
      ctx.lineWidth=4;ctx.strokeStyle=paper;ctx.setLineDash([]);ctx.strokeText(tag,...label);
      ctx.fillStyle=blue;ctx.fillText(tag,...label);
      obstacles.push({x:tip[0],y:tip[1],w:10,h:10},{x:label[0],y:label[1],w:9,h:8});
    }
    if (showRail) {
      const y = rail.y;
      stroke([[rail.x,y],[rail.x+rail.span,y]],muted+"6a",1.8);
      stroke([[railX(bounds.min),y],[railX(bounds.max),y]],section+"ab",2.5);
      for (const d of bounds.levels) {
        const x = railX(d);
        stroke([[x,y-4],[x,y+4]],ink+"bd",1.3);
      }
      const x = clamp(railX(offset),rail.x,rail.x+rail.span);
      circle([x,y],6.1,section,paper,1.6);
      circle([x,y],2.1,paper);
    }
    ctx.restore();
    return obstacles;
  }
  return { supports, onEdge, view, draw };
}
