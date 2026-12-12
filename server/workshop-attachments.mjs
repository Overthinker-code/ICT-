import { anchor, railCoordinates } from "../labs/joints.mjs";

const ends = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];
const distance = (s, t) => Math.hypot(s[0] - t[0], s[1] - t[1]);
function longAxis([, , w, h]) {
  if (w >= 2 * h) return ends.slice(0, 2);
  if (h >= 2 * w) return ends.slice(2);
  return [];
}
function staticPose(frames, i) {
  const p = frames[0].poses[i];
  return frames.every((f) => p.slice(0, 5).every((x, k) => x === f.poses[i][k]));
}

// An explicitly drawn right-hand rail cannot contain a left-hand branch.
// Change the sign only when the *whole* rail lies on one side of the input,
// the other root lies on it, and the authored initial carriage corroborates it.
function recoverBranch(a, actors, poses, index, changes) {
  const [name, u, v, target, sign] = a.bar;
  const driver = index(name),
    part = index(target),
    slider = actors[part];
  if (!slider?.slide || !actors[driver] || actors[driver].pin || actors[driver].slide || actors[driver].bar)
    return;
  const rail = poses[index(slider.slide)];
  if (!rail || Math.abs(sign) !== 1) return;
  const [along, b] = railCoordinates(rail, anchor(poses[driver], u, v));
  const [s, offset] = railCoordinates(rail, poses[part]);
  const half = rail[2] / 2,
    length = a.at[2];
  if (Math.abs(b) >= length || Math.abs(offset) > 0.01 || Math.abs(s) > half || along * sign <= half) return;
  const other = along - sign * Math.sqrt(length * length - b * b);
  if (Math.abs(other) > half || Math.abs(other - s) > Math.max(...poses[part].slice(2, 4)) * 0.55) return;
  a.bar[4] = -sign;
  changes.push({ label: a.label, field: "branch", from: sign, to: -sign });
}

// The direction of force transmission need not match the kinematic input.
// A bar declared from a grounded lever's free end to a named centre pin on
// a wheel describes the same pair of anchors in reverse order. Accept only
// that equivalence, and only if the branch agrees with the drawn lever.
function reversePinnedBar(a, actors, frames, index, changes) {
  const [from, u, v, to, sign] = a.bar;
  const lever = actors[index(from)],
    marker = actors[index(to)];
  if (
    lever?.shape !== "rod" ||
    !lever.pin ||
    !marker?.pin ||
    !["block", "ball"].includes(marker.shape) ||
    !/(销|铰点|标记点|轴点)/.test(to)
  )
    return;
  const [wheel, i, j, m, n] = marker.pin,
    [base, bu, bv, p, q] = lever.pin;
  if (m || n || !(i || j) || u !== -p || v !== -q || !actors[index(base)] || !staticPose(frames, index(base)))
    return;
  const driver = actors[index(wheel)],
    poses = frames[0].poses;
  if (
    driver?.shape !== "wheel" ||
    driver.pin ||
    driver.slide ||
    driver.bar ||
    !frames.some((f) => f.poses[index(wheel)][4] !== poses[index(wheel)][4])
  )
    return;
  const [x, y] = anchor(poses[index(base)], bu, bv);
  const [ax, ay] = anchor(poses[index(wheel)], i, j);
  const pose = poses[index(from)];
  const [px, py] = anchor(pose, p, q),
    [tx, ty] = anchor(pose, u, v);
  if (((ax - x) * (ty - py) - (ay - y) * (tx - px)) * sign <= 1e-8) return;
  const bar = [wheel, i, j, from, sign];
  changes.push({ label: a.label, field: "bar", from: a.bar.slice(), to: bar.slice() });
  a.bar = bar;
}

// Restore only a unique, explicitly linked attachment. A rod drawn between
// arbitrary centres is NOT evidence of a weld. Require a stationary follower,
// a named motion, a free end, and a matching endpoint in the supplied layout.
export function recoverAttachments(plan, question, frames, index, changes) {
  const { actors, links, steps } = plan,
    poses = frames[0].poses;
  if (!/反向装配|内侧|分支|负根|正根|翻转/.test(question))
    for (const a of actors)
      if (a.bar) {
        if (!/左侧|右侧|上方|下方|左边|右边/.test(question)) recoverBranch(a, actors, poses, index, changes);
        reversePinnedBar(a, actors, frames, index, changes);
      }
  if (!Array.isArray(links) || !links.length) return;
  const descriptions = [question, plan.opening, ...steps.map((s) => s.text)].join("。");
  // A missing pivot is recoverable only if one endpoint already lies in
  // exactly one linked fixed support. Do not invent a support or pick a
  // nearby object by proximity alone.
  if (/一端固定|绕.{0,6}(固定|轴|支点)|固定.{0,4}(支点|铰点|轴)/.test(question)) {
    for (const rod of actors.filter((a) => a.bar)) {
      const id = index(rod.bar[3]),
        arm = actors[id];
      if (arm?.shape !== "rod" || arm.pin || arm.bar || arm.slide) continue;
      const matches = [];
      for (const link of links) {
        if (link?.kind !== "rod" || link.via?.length) continue;
        const pair = [index(link.from), index(link.to)];
        if (!pair.includes(id)) continue;
        const support = pair.find((k) => k !== id),
          base = actors[support];
        if (
          !base ||
          base.pin ||
          base.bar ||
          base.slide ||
          !staticPose(frames, support) ||
          !/轴$|轴座|轴承|支座|铰点|支点|固定点/.test(base.label)
        )
          continue;
        const b = poses[support];
        if (Math.max(b[2], b[3]) > 0.35 * Math.max(poses[id][2], poses[id][3])) continue;
        for (const at of longAxis(poses[id])) {
          const [u, v] = railCoordinates(b, anchor(poses[id], ...at));
          if (2 * Math.abs(u) <= b[2] && 2 * Math.abs(v) <= b[3]) matches.push([base.label, 0, 0, ...at]);
        }
      }
      if (matches.length === 1) {
        arm.pin = matches[0];
        changes.push({ label: arm.label, field: "pin", from: null, to: arm.pin.slice() });
      }
    }
  }
  const sources = actors.map((_, i) => links.filter((l) => l && index(l.to) === i));
  const attached = new Set();
  for (let round = 0; round < actors.length; round++) {
    const before = changes.length;
    for (const [part, child] of actors.entries()) {
      const [link] = sources[part];
      if (
        child.pin ||
        child.bar ||
        child.slide ||
        sources[part].length !== 1 ||
        link.kind !== "rod" ||
        link.via?.length ||
        !staticPose(frames, part) ||
        !["rod", "arc", "block"].includes(child.shape)
      )
        continue;
      const base = index(link.from),
        parent = actors[base];
      if (!parent || base === part || (!parent.slide && !(parent.shape === "rod" && parent.pin))) continue;
      const hook = /钩$/.test(child.label) && actors.filter((a) => /钩/.test(a.label)).length === 1;
      const claims = descriptions
        .split(/[。；，,！？]/)
        .filter((t) => t.includes(child.label) || (hook && t.includes("钩子")));
      if (
        !claims.some((t) =>
          /同步|随|升|降|伸出|缩回|上移|下移|平移|带动|提起|悬挂|下垂|竖直|往复|移动/.test(t),
        ) ||
        claims.some((t) => /静止|不动|脱离|离开|断开|伸缩|弹性|间隙|碰撞|分离|转动|摆动/.test(t))
      )
        continue;
      let a = poses[base],
        b = poses[part],
        first,
        second;
      if (parent.slide) {
        const rail = poses[index(parent.slide)];
        if (!rail || child.shape !== "rod") continue;
        // A coaxial extension on a translating head. Both axes must
        // actually align with the named rail, not merely be close in x.
        if (Math.abs(railCoordinates(rail, b)[1]) > 0.01 || Math.abs(railCoordinates(rail, a)[1]) > 0.01)
          continue;
        first = ends.filter((t) => Math.abs(railCoordinates(rail, anchor(a, ...t))[1]) < 0.01);
        second = longAxis(b).filter((t) => Math.abs(railCoordinates(rail, anchor(b, ...t))[1]) < 0.01);
      } else {
        const [root, u, v, p, q] = parent.pin;
        if (!longAxis(a).some((t) => t[0] === p && t[1] === q)) continue;
        // A hinged arm has a single free end. Resolve its own pin before
        // checking proximity. A newly attached child keeps its original
        // drawn geometry here so follow-on checks are order independent.
        if (!attached.has(base)) {
          const support = index(root);
          if (!poses[support] || actors[support].pin || actors[support].slide || actors[support].bar) continue;
          const [x, y] = anchor(poses[support], u, v),
            [sx, sy] = anchor(a, p, q);
          a = [a[0] + x - sx, a[1] + y - sy, ...a.slice(2)];
        }
        first = [[-p || 0, -q || 0]];
        if (child.shape === "arc" && /钩/.test(child.label) && !b[4] && q === -1) second = [[0, -1]];
        else if (child.shape === "rod" && /竖直|下垂|悬挂/.test(descriptions) && !b[4] && b[3] > 2 * b[2])
          second = [[0, -1]];
        else continue;
      }
      const pairs = first
        .flatMap((on) => second.map((at) => ({ on, at, d: distance(anchor(a, ...on), anchor(b, ...at)) })))
        .sort((l, r) => l.d - r.d);
      const match = pairs[0];
      if (
        !match ||
        match.d > Math.min(3.1, Math.max(b[2], b[3]) * 0.3) ||
        (pairs[1] && pairs[1].d - match.d < 1.5)
      )
        continue;
      child.pin = [parent.label, ...match.on, ...match.at];
      changes.push({ label: child.label, field: "pin", from: null, to: child.pin.slice() });
      attached.add(part);
    }
    if (changes.length === before) break;
  }
}

// Recover a missing translation constraint only when motion itself proves
// the guide, independent of names such as "elevator" or "counterweight".
// Existing joints, angled tracks and ambiguous assignments are left alone.
export function recoverStraightGuides(actors, frames, question) {
  if (
    !question ||
    !/(?:导轨|滑轨|滑槽|轨道|guides?|rails?)/i.test(question) ||
    /\d|[°=%]|同长|给定|一半|[一两二三四五六七八九十百]+(?:度|米|厘米|毫米|格|倍)|原图|如图|按图|图中|尺寸|倾斜|斜轨|斜坡|固定不动/.test(
      question.normalize("NFKC"),
    )
  )
    return actors;
  const candidates = [];
  for (const [base, guide] of actors.entries()) {
    if (
      !/导轨|滑轨|滑槽|guide|rail/i.test(guide.label) ||
      !["surface", "rod", "wall", "pipe"].includes(guide.shape) ||
      guide.pin ||
      guide.slide ||
      guide.bar ||
      !staticPose(frames, base) ||
      actors.some((a) => a.pin?.[0] === guide.label || a.slide === guide.label || a.bar?.[0] === guide.label)
    )
      continue;
    const [x, y, w, h, turn] = frames[0].poses[base];
    if (turn % 90 !== 0 || Math.max(w, h) < 3 * Math.min(w, h)) continue;
    const vertical = Math.abs(turn % 180) === 90;
    // A quarter-turn AND a tall rectangle can redundantly encode the same
    // vertical guide. The exact travel must independently support that axis.
    const swap = h > w;
    if (swap && !vertical) continue;
    const half = Math.max(w, h) / 2;
    for (const [part, a] of actors.entries()) {
      if (!["block", "car", "piston", "box"].includes(a.shape) || a.pin || a.slide || a.bar) continue;
      const poses = frames.map((f) => f.poses[part]);
      if (!poses.every((p) => p[2] === poses[0][2] && p[3] === poses[0][3] && p[4] === poses[0][4])) continue;
      if (
        !poses.every((p) =>
          vertical ? p[0] === x && Math.abs(p[1] - y) <= half : p[1] === y && Math.abs(p[0] - x) <= half,
        )
      )
        continue;
      if (!poses.some((p) => Math.hypot(p[0] - poses[0][0], p[1] - poses[0][1]) > 0.5)) continue;
      candidates.push({ base, part, swap });
    }
  }
  if (!candidates.length) return actors;
  const result = actors.slice();
  for (const { base, part, swap } of candidates) {
    if (candidates.filter((c) => c.base === base || c.part === part).length !== 1) continue;
    const label = actors[base].label;
    result[part] = { ...actors[part], slide: label };
    if (swap)
      for (const f of frames) {
        const [x, y, w, h, a, k] = f.poses[base];
        f.poses[base] = [x, y, h, w, a, k];
      }
  }
  return result;
}
