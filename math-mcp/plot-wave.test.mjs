import assert from "node:assert/strict";
import test from "node:test";
import { constructionDomain } from "./domains/construction.mjs";
import { domainUtilities } from "./domains/shared.mjs";
import { evaluateDomain, renderDomain } from "./domains/index.mjs";

const h = domainUtilities();
const close = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) <= eps, a + " ≠ " + b);
const harmonic = {
  window: [0, 1, -2.2, 2.2],
  controls: { f: { min: 420, max: 460, step: .5, label: "频率（Hz）" } },
  curves: [
    { label: "合振动", y: "sin(2*pi*440*t)+sin(2*pi*f*t)" },
    { label: "上界", y: "2*abs(cos(pi*(440-f)*x))" },
    { label: "下界", y: "-2*abs(cos(pi*(440-f)*x))" },
  ],
  readings: [{ key: "delta", label: "频差（Hz）", expression: "abs(f-440)" }],
};
const solve = (inputs, p = {}, view = {}) => constructionDomain(h, inputs, []).solve(p, inputs, view);
const graph = (y, options) => solve({ curves: [{ y }], window: [0, 1, -7, 7] }, {}, options);
function checkLocal(state, fn) {
  const { start, end } = state.diagram.detail;
  const [left, right] = state.secondary.bounds;
  close(start, left); close(end, right);
  const points = state.secondary.series[0].points;
  close(points[0][0], left); close(points.at(-1)[0], right);
  for (const [i, [x, y]] of points.entries()) {
    if (i) assert.ok(x > points[i - 1][0]);
    close(y, fn(x), 1e-7);
  }
  return points;
}

test("一秒 440 个周期不能因网格同频消失，解析幅值与局部实际波形同步更新", () => {
  const seen = structuredClone(harmonic);
  const model = constructionDomain(h, harmonic, []);
  for (const pixels of [330, 640, 850]) for (const f of [434, 440, 444, 447.5]) {
    const state = model.solve({ f }, harmonic, { pixels });
    const { diagram, readings } = state;
    const { points, band } = diagram.series[0];
    assert.ok(points.some(([,y]) => y > 1.5));
    close(readings[0].value, Math.abs(f - 440));
    for (const [i,[x, y]] of band.upper.entries()) {
      close(y, 2 * Math.abs(Math.cos(Math.PI * (440 - f) * x)));
      close(band.lower[i][1], -y);
    }
    const path = checkLocal(state, x => Math.sin(2 * Math.PI * 440 * x) + Math.sin(2 * Math.PI * f * x));
    const rising = path.slice(1).filter(([,y],i) => y >= 0 && path[i][1] < 0);
    assert.ok(rising.length >= 7 && rising.length <= 10);
    if (f === 440) {
      assert.match(state.summary, /同频.*恒定/);
      assert.equal(diagram.detail.step, undefined);
    }
    if (f === 444) {
      close(diagram.detail.step, .25);
      assert.match(state.summary, /4 Hz.*0\.25 s/);
      for (let i = 0; i <= 8; i++)
        assert.ok(band.upper.some(([x,y]) => Math.abs(x-i/8)<1e-10 && Math.abs(y-(i%2?0:2))<1e-8));
    }
  }
  assert.deepEqual(harmonic, seen);
  const result = evaluateDomain("constructed_plot", { f: 444 }, harmonic);
  assert.deepEqual(result.measurements, { delta: 4 });
  assert.deepEqual(result.defaults, { f: 444 });
  assert.match(renderDomain("constructed_plot", result.defaults, harmonic), /function waveDetail/);
});

test("带符号、反频率、相移和不等振幅的余弦与正弦由相量和求界", () => {
  const state = graph(".3+3*cos(-2*pi*811*x+.8)-2*sin(2*pi*816*x-.2)");
  const raw = x => .3 + 3 * Math.cos(-2*Math.PI*811*x+.8) - 2 * Math.sin(2*Math.PI*816*x-.2);
  const { upper, lower } = state.diagram.series[0].band;
  for (const [i,[x,high]] of upper.entries()) {
    const a = 2 * Math.PI * 811 * x - .8;
    const b = 2 * Math.PI * 816 * x - .2 + Math.PI / 2;
    const amplitude = Math.hypot(3*Math.cos(a)+2*Math.cos(b), 3*Math.sin(a)+2*Math.sin(b));
    close(high, .3+amplitude);
    close(lower[i][1], .3-amplitude);
    assert.ok(raw(x) <= high+1e-9 && raw(x) >= lower[i][1]-1e-9);
  }
  checkLocal(state, raw);
  assert.doesNotMatch(state.summary, /Hz/);
});

test("幅度调制、纯载波与很高频率均可查看首尾及任意内部小窗，宽频带标明上界", () => {
  const am = graph("(1+.4*cos(8*pi*t))*sin(2*pi*1200*t)");
  for (const [x, y] of am.diagram.series[0].band.upper) close(y, 1+.4*Math.cos(8*Math.PI*x));
  const damping = graph("exp(-3*t)*cos(1800*pi*t)");
  for (const [x, y] of damping.diagram.series[0].band.upper) close(y, Math.exp(-3*x));
  const wide = graph("sin(1600*pi*t)+sin(5200*pi*t)");
  assert.match(wide.formula, /上界/);
  assert.equal(wide.diagram.detail.step, undefined);
  for (const f of [440, 8000, 44100, 1000000]) for (const waveCenter of [-1, .31415, 2]) {
    const s = graph("cos(2*pi*" + f + "*t)", { waveCenter, pixels: 390 });
    const { start, end } = s.diagram.detail;
    assert.ok(start >= 0 && end <= 1);
    if (waveCenter < 0) close(start, 0);
    if (waveCenter > 1) close(end, 1);
    const periods = (end - start) * f;
    assert.ok(periods >= 5 && periods <= 11);
    const path = checkLocal(s, x => Math.cos(2*Math.PI*f*x));
    assert.ok(path.some(([,y])=>y>.98) && path.some(([,y])=>y<-.98));
    assert.ok(path.length / periods > 28);
  }
});

test("普通低频、几何轨迹和无法解析的相位不推定包络或拍频，逐点定位与采样上限保留", () => {
  for (const y of ["sin(6*pi*t)", "sin(880*pi*t*t)", "cos(1000*exp(-t))", "cos(sin(t))"]) {
    const result = graph(y);
    assert.equal(result.secondary, undefined);
    assert.ok(!result.diagram.series.some(s => s.band));
  }
  const circle = solve({ window: [-2,2,-2,2], curves: [{ x: "cos(880*pi*t)", y: "sin(880*pi*t)" }] });
  assert.equal(circle.diagram.equal, true);
  assert.equal(circle.secondary, undefined);
  const p = .51989;
  const result = solve({
    window: [0, 1, -2, 2],
    controls: { a: { min: 0, max: 1 } },
    points: [{ label: "P", x: "a", y: "sin(880*pi*a)", dragX: "a" }],
    curves: Array.from({length:12},()=>({y:"sin(880*pi*t)"})),
  }, {a:p}, {waveCenter:p});
  const actual = Math.sin(880*Math.PI*p);
  close(result.diagram.markers[0].y, actual);
  for (const diagram of [result.diagram, result.secondary]) {
    assert.ok(diagram.series.every(s => s.points.some(([x,y]) => x === p && y === actual)));
    assert.ok(diagram.series.reduce((n,l)=>n+l.points.length,0) <= 12*443+6144);
  }
});
