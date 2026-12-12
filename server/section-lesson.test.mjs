import test from "node:test";
import assert from "node:assert/strict";
import { sectionLesson } from "./section-lesson.mjs";
import { evaluateMath } from "../math-mcp/service.mjs";
import { boxSection } from "../math-mcp/geometry.mjs";
import katex from "katex";

const prompt="一个边长为 3 的正方体 ABCD-A₁B₁C₁D₁，E、F、G 分别是 AB、BC、BB₁ 的中点。画出平面 EFG 的截面，求截面面积。想转动观察。";
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-8*Math.max(1,Math.abs(b)),a+" ≠ "+b);

test("verify the chosen corner as well as area: congruent cuts do not solve the same problem",()=>{
  const plan=sectionLesson(prompt);
  assert.equal(plan.args.type,"solid_section");
  assert.deepEqual(plan.args.inputs,{});
  assert.deepEqual(plan.args.parameters,{width:3,depth:3,height:3,nx:1,ny:-1,nz:-1,offset:1.5});
  const result=evaluateMath({...plan.args,question:prompt});
  assert.equal(result.status,"ok");
  assert.deepEqual(result.section,[[3,0,1.5],[1.5,0,0],[3,1.5,0]]);
  near(result.measurements.sectionArea,9*Math.sqrt(3)/8);
  assert.ok(plan.body.includes("G\\to E\\to F"));
  assert.ok(plan.body.includes("\\frac{9\\sqrt{3}}{8}"));
  assert.match(plan.body,/等边三角形/);
  assert.match(result.html,/id="solid"/);
  assert.match(result.html,/交点与顺序/);
});

test("handle top-face lettering, reversed edges, extra intersections, edge-on and coplanar cuts",()=>{
  const examples=[
    ["长方体 ABCD-A_1B_1C_1D_1，AB=6，AD=4，AA_1=2。过 BA、CB、B_1B 的中点作截面。","三角形",3,3.5],
    ["单位正方体 ABCD-EFGH，AB、BC、GH 的中点分别是 P、Q、R。求平面 PQR 的截面面积。","正六边形",6,3*Math.sqrt(3)/4],
    ["棱长2厘米的正方体 ABCD-A′B′C′D′，取 AB、BC、DD′ 的中点 M、N、P，求截面面积。","五边形",5,7*Math.sqrt(11)/6],
    ["正方体棱长为2，E是AB的中点，F为BC的中点，G是CD的中点，求截面。","正方形",4,4],
    ["长方体长、宽、高分别为6、4、2，M、N、P、Q 分别是 AA1、BB1、CC1、DD1 的中点。过它们的截面面积？","矩形",4,24],
    ["正方体 ABCD-A1B1C1D1，棱长为 2。E 是 AB 的中点，F、G 分别为 BC、BB1 两条棱的中点。求截面面积。","等边三角形",3,Math.sqrt(3)/2],
    ["长方体ABCD-A1B1C1D1，长6宽4高2，过AB、BC、C1D1的中点作截面，求面积。","六边形",6,21],
    ["长方体 ABCD-A₁B₁C₁D₁，AA₁、AD 和 AB 分别为 2、4、6，经过 AB、BC、C₁D₁ 三条棱的中点作截面求面积。","六边形",6,21],
  ];
  for (const [q,shape,count,area] of examples) {
    const plan=sectionLesson(q);
    assert.ok(plan,q);
    const result=evaluateMath({...plan.args,question:q});
    assert.equal(result.status,"ok",q);
    assert.ok(plan.body.includes(shape),q);
    assert.equal(result.measurements.vertices,count);
    near(result.measurements.sectionArea,area);
    for (const [,,fragment] of plan.body.matchAll(/(\${1,2})([^$]+)\1/g)) katex.renderToString(fragment,{throwOnError:true,strict:"error"});
  }
});

test("all three-edge combinations on a cube and a box contain the stated midpoints",()=>{
  const edges="AB BC CD DA A1B1 B1C1 C1D1 D1A1 AA1 BB1 CC1 DD1".split(" ");
  const tally={};
  for (const [kind,a,b,h] of [["正方体棱长3",3,3,3],["长方体长6宽4高2",6,4,2]]) {
    const centers=[[a/2,0,0],[a,b/2,0],[a/2,b,0],[0,b/2,0],
      [a/2,0,h],[a,b/2,h],[a/2,b,h],[0,b/2,h],[0,0,h/2],[a,0,h/2],[a,b,h/2],[0,b,h/2]];
    for(let i=0;i<12;i++)for(let j=i+1;j<12;j++)for(let k=j+1;k<12;k++){
      const ids=[i,j,k],q=kind+"，过"+ids.map(idx=>edges[idx]).join("、")+"的中点截出截面。";
      const plan=sectionLesson(q);
      assert.ok(plan,q);
      const {nx,ny,nz,offset}=plan.args.parameters;
      const {section,measurements}=boxSection(plan.args.parameters);
      for(const idx of ids){
        const [x,y,z]=centers[idx];
        near(nx*x+ny*y+nz*z,offset);
      }
      const n=section.length;
      tally[n]=(tally[n]??0)+1;
      // Project the ordered polygon onto each coordinate plane and take
      // the length of the vector of signed shoelace areas.
      const projected=[0,1,2].map(u=>section.reduce((sum,p,j)=>{
        const next=section[(j+1)%n],v=(u+1)%3;
        return sum+(p[u]*next[v]-p[v]*next[u])/2;
      },0));
      near(Math.hypot(...projected),measurements.sectionArea);
    }
  }
  assert.deepEqual(tally,{3:16,4:216,5:48,6:160});
});

test("malformed, unsupported, or contradictory construction constraints fall back",()=>{
  for(const q of [
    prompt.replace("边长为 3 的",""),prompt.replace("3","0"),prompt.replace("3","-3"),
    prompt.replace("AB、BC","AC、BC"),prompt.replace("AB、BC","AB、BA"),
    prompt.replace("E、F、G","E、E、G"),prompt.replace("平面 EFG","平面 EFH"),
    prompt.replace("正方体","长方体"),prompt.replace("AB、BC","AB1、BC"),
    prompt.replace("中点","三等分点"),prompt+"还要求切去部分的体积。",prompt+"只用文字。",
    "长方体 AB=4cm,BC=2m,AA1=3cm，过 AB、BC、AA1 的中点作截面。",
    "单位正方体，点 E、F、G、H 分别为 AB、BC、CD、AA1 的中点，求截面。",
  ])assert.equal(sectionLesson(q),null,q);
});

test("a plane containing an entire edge counts its endpoints, not its midpoint",()=>{
  for(const [q,names,area] of [
    ["长方体长8宽6高4，过AB、CD、B1C1的中点作截面",["B_1","C_1","E","F"],24*Math.sqrt(2)],
    ["长方体长8宽6高4，过AB、BC、CD的中点作截面",["A","B","C","D"],48],
    ["单位正方体过AA1、DD1、AD的中点作截面",["A","A_1","D","D_1"],1],
    ["边长 2 的正方体，过 AB、BC、DA 和 CD 四条棱的中点求截面",["A","B","C","D"],4],
  ]) {
    const plan=sectionLesson(q);
    assert.deepEqual(plan.sectionNames.slice().sort(),names);
    const result=evaluateMath({...plan.args,question:q});
    near(result.measurements.sectionArea,area);
    assert.equal(result.section.length,4);
  }
});

test("preserve consistent units, and do not silently drop secondary questions",()=>{
  const q="棱长 3 cm 的正方体，过 AB、BC、BB1 的中点求截面面积";
  const plan=sectionLesson(q+"，单位平方厘米");
  assert.ok(plan.body.includes("\\mathrm{cm}^{2}"));
  for (const extra of ["，单位平方米","，再算外接圆半径","，有几条棱被切？"])
    assert.equal(sectionLesson(q+extra),null);
});
