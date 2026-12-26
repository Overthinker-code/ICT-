import test from "node:test";
import assert from "node:assert/strict";
import { composeStage } from "./stage-tool.mjs";
import { checkNarration } from "./narration-check.mjs";

function plate(extra = {}) {
  const r = composeStage({
    title: "矩形薄板",
    unit: "cm",
    driver: "w",
    controls: [{ key: "w", label: "板宽", min: 1, max: 20, value: 6, unit: "cm" }],
    points: [
      { id: "O", x: 0, y: 0 },
      { id: "A", x: "w", y: 0 },
      { id: "B", x: "w", y: 4 },
      { id: "D", x: 0, y: 4 },
    ],
    objects: [
      { type: "area", points: ["O", "A", "B", "D"] },
      { type: "guide", from: "O", to: "B" },
    ],
    readings: [{ key: "surface", label: "板面积", expr: "w*4", unit: "cm²" }],
    ...extra,
  });
  assert.ok(r.verified, r.summary);
  return r.verified;
}

test("replays fresh states and binds exact labels, LaTeX, SI units and signed values", () => {
  const v = plate();
  const before = JSON.stringify(v);
  const ok = checkNarration("初始时，板面积为24平方厘米。板宽=0.1m时，板面积=0.004m²。", v);
  assert.equal(ok.checked, 2);
  assert.deepEqual(ok.conflicts, []);
  const result = checkNarration(
    "当板宽为 $0.1\\,\\mathrm{m}$ 时，板面积 $\\approx -3\\times10^{-3}\\,\\mathrm{m}^{2}$。",
    v,
  );
  assert.equal(result.checked, 1);
  const [error] = result.conflicts;
  assert.equal(error.expected, 0.004);
  assert.equal(error.set.w, 10);
  assert.equal(error.source, "画布读数");
  assert.match(result.feedback, /独立复算/);
  assert.equal(JSON.stringify(v), before);
});

test("compares from rendered endpoints and keeps approximation tolerance", () => {
  const v = plate();
  assert.equal(checkNarration("初始时，|OB|约为7.21cm。", v).checked, 1);
  assert.equal(checkNarration("初始时，|OB|约为7.21cm。", v).feedback, "");
  const { conflicts } = checkNarration("当w=3cm时，BO长=8cm。", v);
  assert.equal(conflicts[0].source, "图形测量");
  assert.equal(conflicts[0].expected, 5);
});

test("arc geometry distinguishes half chord, perpendicular distance and full chord", () => {
  const v = plate({
    points: [
      { id: "P", x: 1, y: 3 },
      { id: "Q", x: "1+w", y: 3 },
    ],
    objects: [
      { type: "circle", at: "P", r: 6 },
      { type: "circle", at: "Q", r: 6 },
    ],
    readings: [{ key: "gap", label: "间隔", expr: "w", unit: "cm" }],
  });
  const result = checkNarration("板宽=8cm时，弦心距=4.47cm，半弦长=4.47cm，公共弦长=8.94cm。", v);
  assert.equal(result.checked, 3);
  assert.equal(result.conflicts.length, 1);
  assert.equal(result.conflicts[0].field, "弦心距");
  assert.equal(result.conflicts[0].expected, 4);
  assert.equal(checkNarration("板宽=12cm时，弦心距=2cm。", v).checked, 0);
  v.stage.objects[1].r = 5;
  assert.equal(checkNarration("板宽=8cm时，弦心距=2cm。", v).checked, 0);
});

test("do not infer a state from the expected measurement, an incomplete selector or a control range", () => {
  const v = plate();
  for (const text of [
    "板面积=64cm²。",
    "假设板宽=6cm，板面积=64cm²。",
    "初始时，板面积不是32cm²。",
    "从板宽=3cm到板宽=8cm，板面积=32cm²。",
    "板宽=3cm，板宽=8cm，板面积=32cm²。",
    "板宽=8cm，另一块板面积=0cm²。",
    "操作后，板面积=22cm²。",
    "板宽=3.2，板面积=8cm²。",
    "初始时，板面积=100。",
    "板宽≈10cm时，板面积=12cm²。",
    "初始时，板面积=20cm²+4cm²。",
    "板宽=30cm时，板面积=12cm²。",
    "板宽=3cm时，板面积=120cm²，与真实值不符。",
  ])
    assert.equal(checkNarration(text, v).checked, 0, text);
  v.controls.push({ key: "tilt", label: "倾角", min: 0, max: 90, value: 0, unit: "°" });
  assert.equal(checkNarration("板宽=3cm时，板面积=8cm²。", v).checked, 0);
});

test("only unambiguous symbols and aliases can match; explicit dimension conflicts are separate", () => {
  const v = plate();
  v.readingAliases = { A0: "surface" };
  assert.equal(checkNarration("初态，A0=0.01m²。", v).conflicts[0].expected, 0.0024);
  assert.equal(checkNarration("初始时，板面积=24cm。", v).conflicts[0].issue, "量纲不一致");
  assert.equal(checkNarration("初始时，板面积=24亩。", v).checked, 0);
  v.stage.readings.push({ key: "other", label: "板面积", expr: "w", unit: "cm²" });
  assert.equal(checkNarration("初始时，板面积=12cm²。", v).checked, 0);
  assert.equal(checkNarration("初始时，other=12cm²。", v).conflicts[0].expected, 6);
});

test("bounded numeric chains support closed arithmetic; skip free variables and unknown or unresolved canvases", () => {
  const v = plate();
  const r = checkNarration("x=\\sqrt{9+16}=15。$\\frac{6}{3}=2$。", v);
  assert.equal(r.checked, 2);
  assert.equal(r.conflicts.length, 1);
  assert.equal(r.conflicts[0].source, "算术复算");
  assert.equal(r.conflicts[0].expected, 5);
  for (const text of [
    "x+y=1",
    "3+3x=8",
    "sqrt(-1)=2",
    "1/0=4",
    "globalThis.alert(2)=4",
    "2cm+1m=102cm",
    "a−1=4",
  ])
    assert.equal(checkNarration(text, v).checked, 0, text);
  const wrong = "初始时，板面积=9cm²。";
  for (const invalid of [
    null,
    { ...v, verification: { checked: false } },
    { ...v, evidence: { unresolved: "检验冲突" } },
  ])
    assert.equal(checkNarration(wrong, invalid).checked, 0);
  assert.equal(checkNarration(wrong.repeat(6000), v).conflicts.length, 3);
});

test("split a coordinate pair only when the pair is bound to visible points and an explicit unit", () => {
  const v = plate();
  const r = checkNarration("板宽=12cm时，B=(12,3)cm。", v);
  assert.equal(r.checked, 2);
  assert.equal(r.conflicts.length, 1);
  assert.equal(r.conflicts[0].expected, 4);
  assert.equal(checkNarration("板宽=12cm时，B=(12,3)。", v).checked, 0);
  assert.equal(checkNarration("初始，Z=(12,3)cm。", v).checked, 0);
  assert.equal(checkNarration("初始，板面积=32cm²？", v).checked, 0);
  assert.equal(checkNarration("初始，板宽=6cm，改到10cm后，板面积=40cm²。", v).checked, 0);
});

test("combining a label with its symbol must resolve to exactly the same observable", () => {
  const v = plate();
  v.readingAliases = { S: "surface" };
  assert.equal(checkNarration("当板宽 w=5cm 时，板面积 S=30cm²。", v).conflicts[0].expected, 20);
  assert.equal(checkNarration("当板宽 w=5cm 时，板面积 Q=30cm²。", v).checked, 0);
  assert.equal(checkNarration("当板宽 w=5cm 时，其他板面积 S=30cm²。", v).checked, 0);
});

test("witnesses survive rewording and unit conversion, not deletion or a different state", () => {
  const v = plate();
  const bad = checkNarration("当板宽为29mm时，板面积=22平方厘米。", v);
  const fixed = checkNarration("当w=2.9cm时，surface=1160mm²。", v);
  assert.equal(bad.conflicts.length, 1);
  assert.equal(fixed.feedback, "");
  assert.equal(fixed.witnesses.length, 1);
  assert.deepEqual(fixed.witnesses[0], {
    field: "板面积",
    source: "画布读数",
    set: { w: 2.9 },
    expected: 1160,
    unit: "mm^2",
  });
  assert.deepEqual(fixed.witnesses[0].set, bad.conflicts[0].set);
  const changed = checkNarration("板宽为6cm时，板面积=24平方厘米。", v);
  assert.notDeepEqual(changed.witnesses[0].set, bad.conflicts[0].set);
  assert.deepEqual(checkNarration("可以通过拖动验证。", v).witnesses, []);
});

test("generated signed two-control claims: state order, aliases, scale, sign, drift, partial assignments", () => {
  const v = plate({
    unit: "m",
    driver: "a",
    controls: [
      { key: "a", label: "起点位置", unit: "m", min: -8, max: 8, value: -2, step: 0.01 },
      { key: "b", label: "终点位置", unit: "m", min: -8, max: 8, value: 3, step: 0.01 },
    ],
    points: [
      { id: "U", x: "a", y: -1, drag: "a" },
      { id: "V", x: "b", y: 1, drag: "b" },
    ],
    objects: [
      { type: "guide", from: "U", to: "V" },
      { type: "point", at: "U", label: "U" },
      { type: "point", at: "V", label: "V" },
    ],
    readings: [{ key: "dx", label: "水平位移", expr: "b-a", unit: "m" }],
  });
  for (let i = 0; i < 72; i++) {
    // Oracle in integer cm, generated frames in m; include the zero crossing.
    const x = ((i * 173) % 1601) - 800,
      y = ((i * 311) % 1601) - 800;
    const state =
      i % 2 ? "起点位置=" + x + "厘米，终点位置=" + 10 * y + "mm" : "b=" + y / 100 + "m，a=" + x + "cm";
    const claim = (n) => state + "时，" + (i % 3 ? "dx" : "水平位移") + "=" + n + "cm。";
    const ok = checkNarration(claim(y - x), v);
    const wrong = checkNarration(claim(i % 2 && y !== x ? x - y : y - x + 10), v);
    assert.equal(ok.checked, 1, claim(y - x));
    assert.equal(ok.feedback, "");
    assert.equal(wrong.conflicts.length, 1);
    assert.deepEqual(wrong.witnesses, ok.witnesses);
    assert.deepEqual(ok.witnesses[0].set, { a: x / 100, b: y / 100 });
    assert.equal(ok.witnesses[0].expected, y - x);
    assert.deepEqual(checkNarration("a=" + x + "cm，dx=" + (x - y) + "cm。", v).witnesses, []);
  }
});

test("a scientific-notation claim cannot hide an order-of-magnitude error below a fixed epsilon", () => {
  const v = plate();
  v.stage.readings = [{ key: "q", label: "电荷量", expr: "w*1e-15", unit: "C" }];
  assert.equal(checkNarration("初态，电荷量=6×10^{-15} C。", v).feedback, "");
  assert.equal(checkNarration("初态，电荷量=6×10^{-14} C。", v).conflicts[0].expected, 6e-15);
  assert.equal(checkNarration("初态，电荷量=0.006pC。", v).checked, 1);
  assert.equal(checkNarration("初态，电荷量=0.006pC。", v).feedback, "");
  assert.equal(checkNarration("3**2+1=10。", v).feedback, "");
});

test("自然口语、Markdown 列表与不带逗号的同行限定只作用于同一设置", () => {
  const v = plate();
  for (const sentence of [
    "把板宽调到六厘米，板面积大概是二十四平方厘米。",
    "令板宽取三点五厘米时板面积就是十四平方厘米。",
    "1. 当**板宽**为 $3.5\\,\\mathrm{cm}$ 时，板面积约等于 $14\\,\\mathrm{cm}^2$。",
    "初始状态：板面积为二十四平方厘米。",
    "把板宽调到三厘米，板面积就是\\frac{24}{2}\\,\\mathrm{cm}^{2}。",
    "当 $w=3\\,\\text{cm}$ 时，板面积为 $\\boxed{12\\,\\mathrm{cm}^2}$。",
  ]) {
    const r = checkNarration(sentence, v);
    assert.equal(r.checked, 1, sentence);
    assert.equal(r.feedback, "", sentence);
  }
  const bad = checkNarration("把板宽拉到六厘米，这时板面积大约是负二十四平方厘米。", v);
  assert.equal(bad.conflicts[0].expected, 24);
});

test("disambiguates angle symbols and compositional SI speed/acceleration notation", () => {
  const v = plate();
  v.controls[0].unit = "°";
  v.controls[0].label = "转角";
  v.controls[0].key = "theta";
  v.stage.points[1].x = v.stage.points[2].x = "theta";
  v.driver = "theta";
  v.stage.readings = [
    { key: "v", label: "速度", expr: "theta", unit: "m/s" },
    { key: "a", label: "加速度", expr: "theta/2", unit: "m/s²" },
  ];
  for (const sentence of [
    "当 $\\theta=10^{\\circ}$ 时，速度=36公里每小时，加速度为 $5\\,\\mathrm{m}\\cdot\\mathrm{s}^{-2}$。",
    "当 θ=10° 时，速度为10米每秒，加速度约为500cm/s²。",
    "令转角=10度时速度=10 m/s，加速度=5米每秒平方。",
  ]) {
    const r = checkNarration(sentence, v);
    assert.equal(r.checked, 2, sentence);
    assert.equal(r.feedback, "", sentence);
  }
  const r = checkNarration("当 θ=10° 时，速度=10km/h，加速度=5米每秒。", v);
  assert.equal(r.conflicts.length, 2);
  assert.equal(r.conflicts[0].expected, 36);
  assert.equal(r.conflicts[1].issue, "量纲不一致");
});

test("reports physical line numbers and never asks for code-block edits or unchecked scene claims", () => {
  const v = plate();
  const statement = "初始时，板面积=30cm²。";
  const text = ["开始。", "~~~", "初始时，板面积=0cm²。", "~~~", "", statement, "2+3=7。"].join("\n");
  const r = checkNarration(text, v);
  assert.deepEqual(
    r.conflicts.map((c) => c.line),
    [5, 6],
  );
  assert.deepEqual(
    checkNarration(text, { ...v, evidence: { unchecked: true } }).conflicts.map((c) => c.line),
    [6],
  );
  assert.equal(checkNarration(text.slice(0, 5) + " ".repeat(17000) + statement, v).checked, 0);
});

test("spoken readings stay bound through canvas cues, introductory text, quoted labels and explicit aliases", () => {
  const v = plate();
  v.stage.readings[0].label = "板面积 S";
  const cue = "[看图](#canvas-321def-1234-v2) ";
  for (const s of [
    cue + "板宽 4cm 时，板面积读数为16cm²。",
    "对照画面：当“板宽”=4cm时，读数“板面积”=16cm²。",
    cue + "当板宽控件=4cm时，读数：板面积=16cm²。",
    cue + "板宽 4cm：S=16cm²。",
  ]) {
    assert.equal(checkNarration(s, v).checked, 1, s);
    assert.equal(checkNarration(s, v).feedback, "", s);
    assert.equal(checkNarration(s.replace("16", "20"), v).conflicts[0].expected, 16);
  }
  v.stage.readings.push({ key: "other", label: "截面积 S", unit: "cm²", expr: "w" });
  assert.equal(checkNarration("板宽 4cm：S=16cm²。", v).checked, 0);
});

test("closed numeric TeX and dimensional conversions, excluding ungrouped divisors and unknown symbols", () => {
  const v = plate();
  const right = "$$p=\\frac{1}{2}\\sin\\frac{\\pi}{6}\\approx25.00\\%$$";
  const wrong = right.replace("25.00", "25.18");
  const r = checkNarration(
    [right, wrong, "$2\\sqrt{3^2+4^2}=10$", "12cm=0.12m。", "1.2m=12cm。"].join("\n"),
    v,
  );
  assert.equal(r.checked, 5);
  assert.deepEqual(
    r.conflicts.map((c) => [c.line, c.expected, c.unit]),
    [
      [1, 25, "%"],
      [4, 120, "cm"],
    ],
  );
  for (const s of [
    "6/2(1+2)=3",
    "1/2π=3",
    "x=\\sin(30)=0.5",
    "\\pi\\cos(60)=0.5",
    "\\frac{u}{v}=12%",
    "n=\\sin(2\\pi/x)=1",
  ])
    assert.equal(checkNarration(s, v).checked, 0, s);
});

test("percentages are read as reported, not silently treated as unitless probabilities", () => {
  const v = plate();
  v.stage.readings = [{ key: "ratio", label: "比例", unit: "%", expr: "w*10" }];
  assert.equal(checkNarration("板宽=2cm 时，比例是百分之二十。", v).checked, 1);
  assert.equal(checkNarration("初始时，比例为百分之七十。", v).conflicts[0].expected, 60);
  assert.equal(checkNarration("板宽=2cm 时，比例为0.2。", v).checked, 0);
});

test("dimensioned numeric chains and indexed discrete measurements keep printed precision", () => {
  const x = plate();
  const arithmetic = checkNarration(String.raw`$$d=\frac{12}{5}=2.9\ \text{米}.$$`, x);
  assert.equal(arithmetic.conflicts[0]?.expected, 2.4);
  const source = composeStage({
    title: "比例变化",
    driver: "k",
    controls: [{ key: "k", label: "序号", discrete: true, min: 1, max: 30, value: 3, step: 1 }],
    points: [{ id: "M", x: "k", y: 0 }],
    objects: [{ type: "point", at: "M" }],
    readings: [{ label: "利用率", key: "pct", unit: "%", expr: "100*k/30" }],
  }).verified;
  const indexed = (n) => checkNarration("- $k=20$：$b_{20}\\approx" + n + "\\%$", source);
  assert.equal(indexed("66.667").checked, 1);
  assert.equal(indexed("66.667").conflicts.length, 0);
  assert.equal(indexed("66.665").conflicts.length, 1);
  for (const skip of ["k=4：b_2=65%", "k=20：b_20=65", "i=4：b_4=65%", "k=33：b_33=18%"])
    assert.equal(checkNarration(skip, source).checked, 0);
});

test("two labelled assignments on either side of an inequality retain their own values", () => {
  const v = plate();
  const [field] = v.stage.readings;
  const claim = "初始时，" + field.label + "=24cm²<上限=25cm²。";
  assert.equal(checkNarration(claim, v).conflicts.length, 0);
  assert.ok(checkNarration(claim, v).checked > 0);
  assert.ok(checkNarration(claim.replace("24cm", "20cm"), v).conflicts.length > 0);
});

test("explicit degree and percent operations use the declared scale; ambiguous inputs remain unverified", () => {
  const calc = (s) => checkNarration(s, undefined, { arithmeticOnly: true });
  for (const s of ["y=sin(30°)=0.5", "cos90°=0", "p=0.4×100%=40%", "sin45°≈0.7071"]) {
    assert.equal(calc(s).checked, 1, s);
    assert.deepEqual(calc(s).conflicts, [], s);
  }
  for (const s of ["tan90°=3", "tan(-90°)=1", "sin30=0.2", "sin(10°+20)=0", "sin(35)°=1"]) {
    assert.equal(calc(s).checked, 0, s);
  }
  const area = calc("A=\\frac12\\cdot20\\cdot4\\cdot\\sin30^\\circ=25.00\\,\\text{cm}^2");
  assert.equal(area.conflicts[0]?.expected, 20);
  assert.equal(calc("7/2=3").conflicts[0]?.expected, 3.5);
  assert.equal(calc("sin(30°)=0").conflicts[0]?.expected, 0.5);
  assert.deepEqual(calc("d≈1.004/2≈0.50m").conflicts, []);
  assert.deepEqual(calc("d≈1.0300/2.03≈0.51m").conflicts, []);
  assert.equal(calc("d≈1.03/2.04≈0.32m").conflicts.length, 1);
});

test("angle equations are independently rebound only in the same unambiguous sentence", () => {
  const calc = (s) => checkNarration(s, null, { arithmeticOnly: true });
  const wrong = calc("\\cos\\beta=0.5,\\quad\\beta=30^\\circ");
  assert.deepEqual(wrong.conflicts[0].set, { beta: 30 });
  assert.equal(wrong.conflicts[0].expected, 0.8660254);
  for (const s of ["sinα=0.5,α=30°", "cos(beta)=0.5,beta=60°"]) {
    assert.equal(calc(s).checked, 1, s);
    assert.equal(calc(s).conflicts.length, 0, s);
  }
  for (const s of ["sinα=0.5,α=30°,α=60°", "sinα=0.5,β=60°", "sinα=0.5。α=60°", "sinα=0.5,α=30"]) {
    assert.equal(calc(s).checked, 0, s);
  }
});

test("unit equalities respect dimensions, exact integer signs and condition boundaries", () => {
  const calc = (s) => checkNarration(s, undefined, { arithmeticOnly: true });
  for (const s of ["180°/s≈3.14159rad/s", "2kWh=7200kJ", "0.25小时=15分钟", "3cm²=300平方毫米"]) {
    assert.equal(calc(s).checked, 1, s);
    assert.equal(calc(s).conflicts.length, 0, s);
  }
  assert.equal(calc("18W=18kWh").conflicts[0]?.issue, "量纲不一致");
  assert.equal(calc("3m=2m").conflicts[0]?.expected, 3);
  assert.deepEqual(calc("高度在时间=2s时为3m").conflicts, []);
});

test("a known configuration can bind an output without playback time only via a closed dependency graph", () => {
  const v = plate({
    driver: "t",
    controls: [
      { key: "k", label: "系数", min: 0, max: 2, value: 1, step: 0.1 },
      { key: "t", label: "时刻", min: 0, max: 5, value: 0, step: 0.1, unit: "s" },
    ],
    values: [
      { key: "w", expr: "k+2" },
      { key: "rate", expr: "w/2" },
      { key: "pos", expr: "rate*t" },
    ],
    points: [
      { id: "O", x: 0, y: 0 },
      { id: "P", x: "pos", y: 0 },
    ],
    objects: [
      { type: "line", from: "O", to: "P" },
      { type: "point", at: "P" },
    ],
    readings: [
      { key: "speed", label: "速率", expr: "rate", unit: "m/s" },
      { key: "displacement", label: "位移", expr: "pos", unit: "m" },
    ],
  });
  const result = checkNarration("系数=0.8 时，速率=2m/s，位移=3m。", v);
  assert.equal(result.checked, 1);
  assert.equal(result.conflicts[0]?.expected, 1.4);
  assert.deepEqual(result.conflicts[0]?.set, { k: 0.8 });
  assert.equal(checkNarration("时刻=2s，速率=1m/s。", v).checked, 0);
});

test("a declared scalar cannot be assumed to be a measurement unit in a product", () => {
  const read = (text) => checkNarration(text, null, { arithmeticOnly: true });
  assert.equal(read("水深 h=0.4 m。\n检查边界：5h=2m。").checked, 0);
  assert.equal(read("质量 m=2 kg。\n2m=4 kg。").checked, 0);
  assert.equal(read("5h=2m。").conflicts.length, 1);
  assert.equal(read("5h=300 min。").checked, 1);
});

test("带显式单位的行内数值等式可独立核验，避免把反例、问题当断言或丢掉后置单位", () => {
  const arithmetic = (text) => checkNarration(text, null, { arithmeticOnly: true });
  const formula = String.raw`\(t=\pi/3\approx0.333\ \mathrm s\)`;
  const bad = arithmetic("请观察在" + formula + "这一帧的方向。");
  assert.equal(bad.conflicts.length, 1);
  assert.equal(arithmetic("当 " + formula + " 时读数是 2，这不是最终状态。").conflicts.length, 1);
  assert.equal(arithmetic("当 " + formula + " 时读数是 2：这是错误的。").conflicts.length, 0);
  assert.ok(Math.abs(bad.conflicts[0].expected - Math.PI / 3) < 1e-6);
  assert.equal(arithmetic("校核 $d=5/2=4.5\\,\\mathrm{cm}$之前的位移。").conflicts.length, 1);
  for (const line of [
    "在" + formula + "这一帧吗？",
    "误以为" + formula + "时应停下。",
    "当" + formula.replace("0.333", "1.047") + "时读取。",
    "当 $t=2/3=0.667$秒时。",
  ])
    assert.equal(arithmetic(line).conflicts.length, 0);
});
