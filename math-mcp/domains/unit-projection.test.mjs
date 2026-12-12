import assert from "node:assert/strict";
import test from "node:test";
import { domainUtilities } from "./shared.mjs";
import { planeDomains } from "./plane.mjs";
const circle=planeDomains(domainUtilities()).unit_circle;
const close=(val,expected)=>assert.ok(Math.abs(val-expected)<1e-10);
for (const angle of [0,30,45,90,120,180,215,270,330,-45,-90,-180,-270,-359.99,360,405,720,-720]){
  test("两轴上的有向投影与相应曲线同色同值："+angle+"°",()=>{
    const state=circle.solve({angle},{}),reads=Object.fromEntries(state.readings.map(r=>[r.key,r.value]));
    for(const [name,foot] of [["cosine",[reads.cosine,0]],["sine",[0,reads.sine]]]){
      const series=state.diagram.series.find(s=>s.role===name+"-component");
      const perp=state.diagram.series.find(s=>s.role===name+"-perpendicular");
      const marker=state.diagram.markers.find(m=>m.role===name+"-foot");
      const wave=state.secondary.series.find(s=>s.role===name);
      const value=state.secondary.markers.find(m=>m.role===name+"-value");
      assert.deepEqual(series.points,[[0,0],foot]);assert.equal(series.arrow,true);
      assert.deepEqual(perp.points,[[reads.cosine,reads.sine],foot]);assert.equal(perp.dash,true);
      assert.deepEqual([marker.x,marker.y],foot);
      assert.ok([perp.color,marker.color,wave.color,value.color].every(c=>c===series.color));
      assert.equal(value.x,angle);close(value.y,reads[name]);
    }
    close(reads.cosine**2+reads.sine**2,1);
  });
}
test("曲线视窗跨边界连续，拖动读数线能固定坐标变换",()=>{
  for(const a of [-360,-130,-120,0,120,130,180,310,360]){
    const [lo,hi]=circle.solve({angle:a},{}).secondary.bounds;
    const [next]=circle.solve({angle:a+.001},{}).secondary.bounds;
    assert.ok(Math.abs(next-lo)<.002);assert.equal(hi-lo,360);assert.ok(a>=lo&&a<=hi);
    assert.deepEqual(circle.solve({angle:a+75},{},{waveStart:lo}).secondary.bounds.slice(0,2),[lo,hi]);
  }
});
