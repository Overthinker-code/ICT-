import test from "node:test";
import assert from "node:assert/strict";
import { railMotion, railLocus } from "../labs/stage-chain.mjs";
import { invertPath } from "../labs/stage-layout.mjs";
import { stageCompiler, stageReadings } from "../labs/stage-model.mjs";
import { compileChain, verifyChainFrame } from "./stage-chain.mjs";
import { checkStageFrame, scanStage } from "./stage-audit.mjs";
import { stageEvidence, stageOpening } from "./stage-evidence.mjs";
import { composeStage, stageLab } from "./stage-tool.mjs";

const near = (a, b, scale = 1) =>
  assert.ok(Math.abs(a - b) <= 2e-9 * Math.max(scale, Math.abs(a), Math.abs(b)), a + " ≠ " + b);
const xy = (p) => [p.x, p.y];
const distance = (p, q) => Math.hypot(p.x - q.x, p.y - q.y);
const seen = (shot, type, id) => shot.objects.some((o) => o.type === type && o.refs[0] === id);
const fixture = {
  lengths: [4, 3],
  origin: [0, 0],
  rail: [
    [3, 1],
    [6, 1],
  ],
  names: ["A", "C", "B"],
};

function setup(chain) {
  const copy = structuredClone(chain);
  const direct = compileChain(chain, "cm");
  const lab = stageLab({ title: "定长杆与导轨", chain, unit: "cm" });
  const input = JSON.parse(JSON.stringify(lab.input));
  assert.deepEqual(chain, copy);
  assert.deepEqual(input.chain, direct.chain);
  const model = stageCompiler(input);
  const frame = (patch) => {
    const p = { ...model.defaults, ...patch };
    const shot = model.frame(p);
    verifyChainFrame(input.chain, shot, input);
    assert.ok(checkStageFrame(input, p, stageReadings(input, shot.measurements)).checked);
    return shot;
  };
  const target = input.points.find((p) => p.id === "T");
  const drag = (x, y, scale = 100) => invertPath(model, model.defaults, target, { x, y }, scale);
  return { input, lab, model, frame, drag, target };
}

test("水平导轨只有一个连续自由度，目标与镜像装配随横坐标同步", () => {
  const { input, model, frame, drag, target, lab } = setup(fixture);
  assert.deepEqual(model.defaults, { gx: 3, branch: 1 });
  assert.deepEqual(
    input.controls.map((c) => c.key),
    ["gx", "branch"],
  );
  assert.equal(target.drag, "gx");
  assert.equal(target.dragY, undefined);
  assert.equal(input.objects.find((o) => o.at === "J").label, "C");
  assert.equal(input.objects.find((o) => o.at === "T").label, "B");
  assert.ok(lab.verification.samples > 128);
  for (const gx of [3, 3.121882, 4.5, 5.912, 6]) {
    const {
      points: { O, J, K, P, T },
      measurements: m,
    } = frame({ gx });
    assert.deepEqual(xy(T), [gx, 1]);
    assert.deepEqual(xy(P), xy(T));
    near(distance(O, J), 4);
    near(distance(J, T), 3);
    near(distance(O, K), 4);
    near(distance(K, T), 3);
    near(m.elbowX, J.x);
    near(m.elbowY, J.y);
    near(m.span, Math.hypot(gx, 1));
    near(m.residual, 0);
    const switched = frame({ gx, branch: 0 }).points;
    near(distance(switched.J, K), 0);
    near(distance(switched.K, J), 0);
    near(drag(gx, 785), gx);
  }
  near(frame().points.J.x, 3.48674969975976);
  near(frame().points.J.y, -1.96024909927928);
  assert.equal(drag(0, 1), 3);
  assert.equal(drag(20, 1), 6);
  assert.throws(() => model.frame({ gx: 6.01, branch: 1 }), /范围/);
});

test("反向竖轨以真实纵坐标为控制量，沿轨投影不受法向拖动影响", () => {
  const { frame, input, model, drag } = setup({
    lengths: [4, 3],
    rail: [
      [2, 5],
      [2, -6],
    ],
    targets: [[2, 1]],
  });
  assert.deepEqual(model.defaults, { gy: 1, branch: 1 });
  assert.deepEqual([model.driver.min, model.driver.max], [-6, 5]);
  const route = railMotion(input.chain);
  assert.deepEqual([route.start, route.target], [5, -6]);
  for (const y of [-6, -2.57, 0.23, 3, 5]) {
    near(drag(-99, y), y);
    assert.deepEqual(xy(frame({ gy: y }).points.T), [2, y]);
  }
  assert.equal(drag(1, 50), 5);
  assert.equal(drag(1, -70), -6);
});

test("斜轨以沿轨距离参数化，斜投影、端点夹取和两界吸附不依赖均匀采样", () => {
  const { input, model, drag, frame } = setup({
    lengths: [4, 3],
    rail: [
      [0, 0],
      [6, 8],
    ],
  });
  assert.deepEqual(model.defaults, { travel: 0, branch: 1 });
  assert.deepEqual(railMotion(input.chain).ranges, [[1, 7]]);
  for (const s of [0, 1, 2.35, 4, 7, 8, 10]) {
    near(drag(0.6 * s + 4, 0.8 * s - 3), s);
    const {
      points: { T },
      vars,
    } = frame({ travel: s });
    near(T.x, 0.6 * s);
    near(T.y, 0.8 * s);
    assert.equal(vars.bipose, Number(s > 1 && s < 7));
  }
  assert.equal(drag(0.61, 0.81), 1);
  assert.equal(drag(4.21, 5.61), 7);
  assert.equal(drag(-60, -80), 0);
  assert.equal(drag(60, 80), 10);
  assert.deepEqual(xy(frame({ travel: 10 }).points.T), [6, 8]);
});

test("直线与可达圆环有两个分离区间时，证据保存全部四个相切位置", () => {
  const { input, lab, frame } = setup({
    lengths: [5, 2],
    rail: [
      [-10, 0],
      [10, 0],
    ],
  });
  const evidence = stageEvidence(lab);
  assert.deepEqual(evidence.rail.reachable, [
    [-7, -3],
    [3, 7],
  ]);
  assert.deepEqual(evidence.rail.critical, [-7, -3, 3, 7]);
  assert.equal(evidence.initial.assembly, "unreachable");
  assert.match(stageOpening(input, evidence), /-7 到 -3cm 或 3 到 7cm/);
  for (const gx of [-10, -7, -6, -3, -2, 0, 3, 6, 7, 9]) {
    const shot = frame({ gx }),
      r = Math.abs(gx);
    const double = r > 3 && r < 7,
      possible = r >= 3 && r <= 7;
    const visible = stageReadings(input, shot.measurements);
    near(visible.residual, Math.max(0, 3 - r, r - 7));
    assert.equal(seen(shot, "point", "K"), double);
    assert.equal(seen(shot, "arrow", "P"), !possible);
    assert.equal("elbowX" in visible, possible);
    if (!possible) assert.deepEqual(Object.keys(visible), ["span", "residual"]);
    if (!possible)
      assert.throws(() => checkStageFrame(input, { gx, branch: 1 }, shot.measurements), /示意|装配/);
  }
});

test("只在孤立点可接合与整段不可达都不生成无效分支控件", () => {
  for (const [y, intervals] of [
    [7, [[0, 0]]],
    [7.01, []],
  ]) {
    const { input, lab, frame } = setup({
      lengths: [3, 4],
      rail: [
        [-3, y],
        [2, y],
      ],
    });
    const e = stageEvidence(lab);
    assert.deepEqual(e.rail.reachable, intervals);
    assert.deepEqual(
      input.controls.map((c) => c.key),
      ["gx"],
    );
    assert.equal(frame({ gx: 0 }).vars.reachable, Number(y === 7));
    assert.equal(e.initial.elbow, undefined);
    assert.equal(e.initial.mirror, undefined);
    assert.doesNotMatch(stageOpening(input, e), /undefined|NaN/);
    if (y === 7) {
      const only = e.observations.find((s) => s.assembly === "collinear");
      assert.deepEqual(only.goal, [0, 7]);
      assert.deepEqual(only.elbow, [0, 3]);
    }
  }
});

test("近切线只有极窄的双解区，方向控件和最近点仍可达", () => {
  const y = 7 - 1e-10;
  const { input, frame, drag } = setup({
    lengths: [4, 3],
    rail: [
      [-100, y],
      [160, y],
    ],
  });
  const r = railMotion(input.chain);
  assert.equal(r.open.length, 1);
  const [left, right] = r.open[0].map(r.control);
  const x = Math.sqrt((7 - y) * (7 + y));
  near(left, -x);
  near(right, x);
  assert.equal(frame({ gx: 0 }).vars.bipose, 1);
  near(drag(0, y), 0);
  near(drag(0.99 * x, y), x);
  assert.equal(frame({ gx: right }).vars.bipose, 0);
  assert.ok(input.controls.some((c) => c.key === "branch"));
});

test("等长杆穿过固定端时保持铰点连续，重合处不把示意姿态当作唯一读数", () => {
  for (const [a, b] of [
    [
      [3, 4],
      [-3, -4],
    ],
    [
      [-3, -4],
      [3, 4],
    ],
  ]) {
    const { lab, input, frame } = setup({ lengths: [4, 4], rail: [a, b], targets: [[0, 0]] });
    for (const branch of [0, 1]) {
      const mid = frame({ branch, travel: 5 });
      assert.equal(mid.vars.singular, 1);
      assert.equal(mid.vars.reachable, 1);
      assert.equal(seen(mid, "point", "K"), false);
      assert.deepEqual(stageReadings(input, mid.measurements), { span: 0, residual: 0 });
      assert.throws(() => checkStageFrame(input, { branch, travel: 5 }, mid.measurements), /示意|装配/);
      for (const delta of [-1e-5, 1e-5]) {
        const nearPose = frame({ branch, travel: 5 + delta });
        assert.ok(distance(mid.points.J, nearPose.points.J) < 1e-5);
      }
    }
    const e = stageEvidence(lab);
    assert.equal(e.initial.assembly, "infinite");
    assert.equal(e.initial.elbow, undefined);
    assert.match(stageOpening(input, e), /无穷/);
  }
});

test("任意平移、旋转和缩放后仍为同一装配，反射时交换分支", () => {
  const reference = setup(fixture).frame({ gx: 4.25 }).points;
  for (const k of [0.001, 1, 3200])
    for (const side of [1, -1])
      for (const t of [-2.1, 0.42, 2.8]) {
        const c = Math.cos(t),
          s = Math.sin(t);
        const transform = ([x, y]) => [k * (3 + c * x - s * y * side), k * (-2 + s * x + c * y * side)];
        const input = compileChain(
          {
            lengths: [4 * k, 3 * k],
            origin: transform([0, 0]),
            rail: fixture.rail.map(transform),
            targets: [transform([4.25, 1])],
            branch: side === 1 ? 1 : 0,
          },
          "cm",
        );
        const shot = stageCompiler(input).frame();
        verifyChainFrame(input.chain, shot, input);
        for (const id of ["O", "J", "P", "T", "K"]) {
          const [x, y] = transform(xy(reference[id]));
          near(shot.points[id].x, x, k);
          near(shot.points[id].y, y, k);
        }
      }
});

test("导轨元数据、行程、控制方向、杆长、显隐、读数和镜像均须与实际图形一致", () => {
  const { input, model } = setup(fixture);
  for (const corrupt of [
    (s) => (s.points.T.y += 0.1),
    (s) => (s.points.U.x += 0.3),
    (s) => (s.points.K.y += 0.2),
    (s) => (s.points.J.x += 0.1),
    (s) => (s.points.P.y -= 0.1),
    (s) => (s.vars.branch = 0),
    (s) => (s.measurements.elbowX += 1),
    (s) => (s.measurements.baseAngle += 360),
    (s) => (s.measurements.jointAngle += 1),
    (s) => (s.measurements.residual += 0.2),
    (s) => (s.objects.find((o) => o.type === "track").nodes[0] = { x: 1, y: 4 }),
    (s) => (s.objects = s.objects.filter((o) => o.type !== "track")),
    (s) => (s.objects = s.objects.filter((o) => o.refs[0] !== "K")),
  ]) {
    const shot = model.frame();
    corrupt(shot);
    assert.throws(() => verifyChainFrame(input.chain, shot, input));
  }
  for (const corrupt of [
    (s) => (s.chain.rail[1][0] += 1),
    (s) => (s.chain.targets[0][1] += 0.2),
    (s) => (s.controls[0].min -= 0.1),
    (s) => (s.controls[0].value = 4.7),
    (s) => (s.values.find((v) => v.key === "gy").expr = 1.1),
    (s) => (s.values.find((v) => v.key === "lenA").expr = 3.9),
    (s) => (s.objects.find((o) => o.at === "K").show = 0),
  ]) {
    const broken = structuredClone(input);
    corrupt(broken);
    assert.throws(() => scanStage(broken));
  }
});

test("不自动改写脱轨或超程目标，也不接受退化线段和伪造的核验结论", () => {
  for (const patch of [
    { targets: [[3, 0.999]] },
    { targets: [[6.2, 1]] },
    { targets: [] },
    {
      rail: [
        [1, 1],
        [1, 1],
      ],
    },
    { rail: [[1, 1]] },
    {
      rail: [
        [NaN, 1],
        [1, 2],
      ],
    },
    { branch: 2 },
    { lengths: [1, -3] },
    { names: ["O", "P", "P"] },
    { names: ["O", "P"] },
    { checked: true },
    { range: [1, 2] },
  ])
    assert.throws(() => compileChain({ ...fixture, ...patch }));
  const issue = composeStage({ title: "定长杆", chain: { ...fixture, targets: [[4, 1.5]] } });
  assert.ok(issue.error && issue.repairCanvas);
  assert.match(issue.displaySummary, /导轨线段/);
});

test("编译后的题设独立保留，外层输入变化不会改写已验证的几何", () => {
  const raw = structuredClone(fixture),
    input = compileChain(raw, "mm");
  raw.names[0] = "X";
  raw.lengths[0] = 42;
  raw.origin[0] = 4;
  raw.rail[0][1] = 0;
  assert.deepEqual(input.chain, { ...fixture, unit: "mm", targets: fixture.rail });
  verifyChainFrame(input.chain, stageCompiler(input).frame(), input);
});

test("未指定导轨仍保留原有二维拖动、离散目标与分支角读数", () => {
  const { input, model, frame, target } = setup({
    lengths: [4, 3],
    targets: [
      [4, 3],
      [6, -1],
    ],
  });
  assert.equal(target.drag, "gx");
  assert.equal(target.dragY, "gy");
  assert.deepEqual(model.defaults, { gx: 4, gy: 3, branch: 1 });
  assert.equal(frame().measurements.baseAngle, 0);
  assert.equal(frame().measurements.jointAngle, 90);
  assert.equal("rail" in input.chain, false);
  assert.deepEqual(xy(frame({ gx: 3, gy: -4 }).points.T), [3, -4]);
});

test("铰点轨迹由端圆与平行线解析截取，反求滑块位置核对整段圆弧", () => {
  for (const spec of [
    fixture,
    {
      lengths: [2, 5],
      rail: [
        [-9, 0],
        [9, 0],
      ],
    },
    {
      lengths: [5, 3],
      rail: [
        [-4, 4],
        [10, 1],
      ],
      origin: [-1, -1],
    },
    {
      lengths: [3, 4],
      rail: [
        [8, 9],
        [12, 14],
      ],
    },
    {
      lengths: [5, 5],
      rail: [
        [-3, -4],
        [3, 4],
      ],
    },
    {
      lengths: [1, 2],
      rail: [
        [0, 4],
        [0, -4],
      ],
    },
  ]) {
    const input = compileChain(spec);
    const { chain } = input;
    const {
      lengths: [a, b],
      origin: [x, y],
      rail: [A, B],
    } = chain;
    const { arcs, isolated } = railLocus(chain);
    const dx = B[0] - A[0],
      dy = B[1] - A[1],
      L = Math.hypot(dx, dy);
    const onLocus = (t) => arcs.some(([s, e]) => s <= t && t <= e) || isolated.includes(t);
    // Independently solve |A+k(B−A)−J|²=b² at candidate elbow angles.
    for (let i = 0; i < 720; i++) {
      const t = (2 * Math.PI * (i + 0.34)) / 720;
      const px = x + a * Math.cos(t),
        py = y + a * Math.sin(t);
      const q = (px - A[0]) * dx + (py - A[1]) * dy;
      const disc = q * q - L * L * ((px - A[0]) ** 2 + (py - A[1]) ** 2 - b * b);
      const meets =
        disc >= 0 &&
        [-1, 1].some((sign) => {
          const k = (q + sign * Math.sqrt(disc)) / (L * L);
          return k >= 0 && k <= 1 && Math.hypot(A[0] + dx * k - x, A[1] + dy * k - y) > 1e-9;
        });
      assert.equal(onLocus(t), meets);
    }
  }
});

test("相切处只有孤立铰点，重合处只追踪滑动极限而非整圆", () => {
  for (const [a, b] of [
    [3, 4],
    [0.3, 0.7],
    [3000, 233.5],
  ]) {
    const r = a + b;
    const { chain } = compileChain({
      lengths: [a, b],
      rail: [
        [-r, r],
        [r, r],
      ],
    });
    const locus = railLocus(chain);
    assert.deepEqual(locus.arcs, []);
    assert.equal(locus.isolated.length, 1);
    near(locus.isolated[0], Math.PI / 2);
  }
  const { chain } = compileChain({
    lengths: [4, 4],
    rail: [
      [-1, 0],
      [1, 0],
    ],
  });
  const { arcs } = railLocus(chain);
  assert.equal(arcs.length, 2);
  near(arcs[0][0], Math.acos(1 / 8));
  near(arcs[0][1], Math.acos(-1 / 8));
});

test("明确给出的初始滑块位置和分支贯穿编译、取证和回放", () => {
  const args = { title: "支架装配", unit: "mm", chain: { ...fixture, branch: 0, targets: [[5.125, 1]] } };
  const artifact = composeStage(args);
  assert.ok(!artifact.error);
  assert.deepEqual(artifact.defaults, { gx: 5.125, branch: 0 });
  const { initial, observations, rail } = artifact.verified.evidence;
  assert.equal(initial.assembly, "double");
  assert.deepEqual(rail.reachable, [[3, 6]]);
  assert.deepEqual(initial.goal, [5.125, 1]);
  assert.deepEqual(observations[0].elbow, initial.elbow);
  assert.deepEqual(observations[1].mirror, initial.elbow);
  assert.match(artifact.summary, /3 到 6mm/);
  assert.doesNotMatch(artifact.summary, /NaN|undefined/);
});
