// A single fixed sheave with two vertical ends. A/B are the loads, not
// pulleys. yA + yB and radius * angle + yLeft must each stay constant.
// Since the coordinates and angle interpolate linearly, checking every key
// pose proves the invariant between key poses as well.
const invalid = (reason) => ({
  error:
    reason +
    " 单一定滑轮请用 wheel 的 rope:[左侧物件名,右侧物件名]，轮固定在上方，两物件竖直平移，只在 move 里改变左侧物件的 y。不要画额外钢丝绳或 wire。",
});
const literal =
  /\d|[°=≤≥%]|[一二三四五六七八九十百千万两半](?:米|厘米|毫米|度|倍|分之)|按图|如图|截图|照片|原图|参考图|给定|标注|比例尺|不可改|计算|题设|实测|长度不变吗|为什么不等|不等距/;
const outside =
  /复合滑轮|动滑轮|滑轮组|松弛|可伸长|可伸缩|弹性绳|伸长的绳|(?<!不|无)打滑|绕组|绕线轴|伸缩绳|滑轮本身移动/;
const eps = 1e-5;
const loads = new Set(["block", "box", "ball", "vessel", "person", "piston", "car"]);
export function pairRope(actors, frames, links, question = "") {
  const ids = actors.flatMap((a, i) => (a.rope ? [i] : []));
  const wantsPair = /定滑轮|配重|对重|曳引轮|阿特伍德|Atwood/i.test(question);
  if (!ids.length)
    return wantsPair &&
      !outside.test(question) &&
      /(?:升降|电梯|曳引|轿厢).{0,26}对重|阿特伍德|Atwood|绳.{0,4}两端/.test(question)
      ? invalid("未表示两端的绳长约束。")
      : { links };
  if (outside.test(question) || ids.length !== 1)
    return { error: "目前只能用 rope 表达单个定滑轮和一根绷紧的定长绳。" };
  // Unchanged keyframes can share a pose array. Solve each independently.
  for (const frame of frames) frame.poses = frame.poses.map((p) => p.slice());
  const wheel = ids[0],
    a = actors[wheel],
    first = frames[0].poses;
  const [left, right] = a.rope.map((label) => actors.findIndex((x) => x.label === label));
  if (left < 0 || right < 0 || new Set([wheel, left, right]).size !== 3 || a.shape !== "wheel")
    return invalid("轮和两个悬挂件必须是三个不同物件。");
  const [x, y, w, h, angle] = first[wheel],
    r = w / 2;
  if (
    a.slide ||
    a.bar ||
    a.pin ||
    w < 2 ||
    Math.abs(w - h) > eps ||
    !frames.every((f) => same(f.poses[wheel], first[wheel], [0, 1, 2, 3]))
  )
    return invalid("需要固定的圆形轮。");
  if (actors.some((b, i) => i !== wheel && /^(?:钢丝|曳引|牵引|连接)?绳(?:索|子)?$/.test(b.label)))
    return invalid("绳会自动绘制，不要重复。");
  const adjust = !literal.test(question.normalize("NFKC")),
    changes = [];
  const involved = new Set([wheel, left, right]);
  for (const [id, s] of [
    [left, -1],
    [right, 1],
  ]) {
    const b = actors[id],
      p = first[id],
      cx = x + s * r;
    if (
      b.pin ||
      b.bar ||
      !loads.has(b.shape) ||
      p[4] !== 0 ||
      frames.some((f) => !same(f.poses[id], p, [0, 2, 3, 4]))
    )
      return invalid("两个悬挂件需保持竖直，不能转动或横移。");
    if ((p[0] - x) * s <= 0 || (Math.abs(p[0] - cx) > eps && !adjust))
      return invalid("左右绳端应位于轮缘的竖直切线上。");
    if (b.slide) {
      const g = actors.findIndex((t) => t.label === b.slide);
      if (
        g < 0 ||
        involved.has(g) ||
        Math.abs(Math.cos((first[g][4] * Math.PI) / 180)) > eps ||
        actors.some((t, i) => i !== id && t.slide === b.slide)
      )
        return invalid("每一个悬挂件只允许一根独立竖直导轨。");
      if (Math.abs(first[g][0] - cx) > eps && !adjust) return invalid("导轨与绳端不在同一竖直线上。");
      if (Math.abs(first[g][0] - cx) > eps) {
        changes.push({ label: b.slide, field: "rail" });
        for (const f of frames) f.poses[g][0] = cx;
      }
    }
    if (Math.abs(p[0] - cx) > eps) {
      changes.push({ label: b.label, field: "tangent" });
      for (const f of frames) f.poses[id][0] = cx;
    }
  }
  if (first[left][2] / 2 + first[right][2] / 2 >= w - 0.4)
    return invalid("两载荷挤在一起，需增大轮径或减小载荷宽度。");
  const pair = { wheel, left, right },
    reference = first[left][1] + first[right][1];
  const hasLeft = frames.some((f) => f.poses[left][1] !== first[left][1]);
  const driver = hasLeft ? left : right,
    other = hasLeft ? right : left;
  const fixed = new Set();
  for (const { poses: p } of frames) {
    const target = reference - p[driver][1];
    if (Math.abs(p[other][1] - target) > eps) {
      if (!adjust) return invalid("两个悬挂件位移大小不相等。");
      fixed.add(other);
      p[other][1] = target;
    }
    const theta = angle + (((first[left][1] - p[left][1]) / r) * 180) / Math.PI;
    if (Math.abs(theta - p[wheel][4]) > eps) {
      if (!adjust) return invalid("轮角与绳的位移不一致。");
      fixed.add(wheel);
      p[wheel][4] = theta;
    }
    if ([left, right].some((i) => p[i][1] - p[i][3] / 2 <= y + 0.5 || p[i][1] + p[i][3] / 2 > 60))
      return invalid("载荷行程越过轮轴或画面，请减小行程。");
  }
  for (const i of fixed) changes.push({ label: actors[i].label, field: "rope" });
  if (!frames.some((f) => f.poses[left][1] !== first[left][1])) return invalid("请改变一侧悬挂件的高度。");
  const kept = links.filter(
    (l) => !(["wire", "rod"].includes(l.kind) && involved.has(l.from - 1) && involved.has(l.to - 1)),
  );
  return { pair, changes, links: kept };
}
function same(a, b, keys) {
  return keys.every((i) => Math.abs(a[i] - b[i]) <= eps);
}

export function verifyRope(frames, pair, actors) {
  if (!pair) return;
  const { left, right, wheel } = pair,
    initial = frames[0].poses;
  const ids=[left,right,wheel];
  if(new Set(ids).size!==3||ids.some(id=>!Number.isInteger(id)||!initial[id])||
      actors && (actors[wheel]?.shape!=="wheel"||![left,right].every(id=>loads.has(actors[id]?.shape)))||
      Math.abs(initial[wheel][2]-initial[wheel][3])>eps||
      (initial[left][2]+initial[right][2])/2>=initial[wheel][2])
    return invalid("固定轮或两端载荷的几何条件无效。");
  if(frames[0].joints?.some(j=>j.part===wheel||[left,right].includes(j.part)&&
      (j.kind!=="slide"||j.rod!==undefined||Math.abs(Math.cos(initial[j.base][4]*Math.PI/180))>eps)))
    return invalid("载荷和轮的运动不能再由其他装配决定。");
  for (const [i, { poses: p }] of frames.entries()) {
    const [x, y, w, , angle] = p[wheel];
    const dy = p[left][1] - initial[left][1];
    // With fixed x the closest approach to the sheave occurs at the
    // highest endpoint of a linear stroke, never between two states.
    const intersects=id=>{
      const [cx,cy,width,height]=p[id],radius=w/2;
      if(actors?.[id]?.shape==="ball"&&width===height)
        return Math.hypot(cx-x,cy-y)<radius+width/2-eps;
      return Math.hypot(Math.max(0,Math.abs(cx-x)-width/2),Math.max(0,cy-y-height/2))<radius-eps;
    };
    if (
      !same(initial[wheel],p[wheel],[0,1,2,3]) ||
      [left,right].some(id=>!same(initial[id],p[id],[0,2,3,4])||
        Math.abs(p[id][4])>eps||p[id][1]-p[id][3]/2<=y+eps||intersects(id)) ||
      Math.abs(dy + p[right][1] - initial[right][1]) > eps ||
      Math.abs(dy + ((((angle - initial[wheel][4]) * Math.PI) / 180) * w) / 2) > eps ||
      Math.abs(p[left][0] - (x - w / 2)) > eps ||
      Math.abs(p[right][0] - (x + w / 2)) > eps
    )
      return {...invalid("第 " + (i + 1) + " 步违反定长绳约束。"),ids,step:i+1,progress:i*100/(frames.length-1)};
  }
  if(!frames.some(f=>Math.abs(f.poses[left][1]-initial[left][1])>eps))
    return invalid("两个绳端没有位移。");
}
export function pairReading(actors, poses, origin, { left, right }) {
  const a = actors[left].label,
    b = actors[right].label,
    dy = poses[left][1] - origin[left][1];
  if (Math.abs(dy) < 1e-5) return a + "和" + b + "都在起始高度。";
  return (
    "与起点相比，" +
    a +
    (dy < 0 ? "升高" : "下降") +
    "，" +
    b +
    (dy < 0 ? "下降" : "升高") +
    "，两侧位移大小相同。"
  );
}
