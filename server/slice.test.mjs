import assert from "node:assert/strict";
import test from "node:test";
import { diagonalSlice, sliceModel, sliceReadings } from "../labs/slice.mjs";
import { sliceLesson } from "./slice.mjs";
import { sectionLesson } from "./section-lesson.mjs";
import { conceptLab, buildConceptArtifact, conceptLesson } from "./concept-lab.mjs";
import katex from "katex";

const q1="用平面切一个正方体，拖动平面，怎样从三角形到六边形？";
const q2="一个长方体被倾斜平面截过，怎样看截面形状与面积？";
const exact="一个边长为 3 的正方体 ABCD-A₁B₁C₁D₁，E、F、G 分别是 AB、BC、BB₁ 的中点。画出平面 EFG 的截面，求截面面积。想转动观察。";
const near=(a,b,rel=1e-7)=>assert.ok(Math.abs(a-b)<=rel*Math.max(1,Math.abs(a),Math.abs(b)),a+" ≠ "+b);
const angle=([x,y,z])=>({azimuth:180/Math.PI*Math.atan2(y,x),tilt:180/Math.PI*Math.atan2(Math.hypot(x,y),z)});
test("默认开放问法归入截平面观察器，指定棱与中点仍使用原计算器",()=>{
  const cube=sliceLesson(q1),box=sliceLesson(q2);
  assert.equal(cube.input.shape,"cube");assert.equal(box.input.shape,"box");
  assert.equal(sliceReadings(cube.defaults).vertices,3);assert.equal(sliceReadings({...cube.defaults,position:50}).vertices,6);
  assert.deepEqual(cube.steps.map(s=>s[0]),["plane","polygon","area"]);
  assert.deepEqual([box.defaults.length,box.defaults.width,box.defaults.height],[4,3,2]);
  assert.ok(box.opening.includes("用来演示"));assert.equal(sectionLesson(q1),null);assert.equal(sectionLesson(q2),null);
  assert.equal(sliceLesson(exact),null);assert.equal(sectionLesson(exact).args.type,"solid_section");
  for(const s of [cube,box])for(const step of s.steps)for(const m of step[2].matchAll(/\$([^$]+)\$/g))katex.renderToString(m[1]);
});
test("按题面保留尺寸与单位、方向与位置及单项追问",()=>{
  const card=sliceLesson("长4米、宽200厘米、高10分米的长方体，演示倾斜平面的截面面积。方位角为45度，倾角30°，位置25%。");
  assert.deepEqual(card.defaults,{length:4,width:2,height:1,azimuth:45,tilt:30,position:25,stage:0});
  assert.equal(card.input.unit,"m");
  const revise=sliceLesson("把倾角改成六十度，移至中心",card);
  assert.equal(revise.defaults.tilt,60);assert.equal(revise.defaults.position,50);assert.equal(revise.defaults.azimuth,45);
  const triple=sliceLesson("看 6×4×3 厘米长方体的截面形状");assert.deepEqual([triple.defaults.length,triple.defaults.width,triple.defaults.height],[6,4,3]);
  for(const item of ["过棱AB中点截正方体，演示截面","给我证正方体截面的最大面积","只要答案。求正方体截面面积。","求截面体积并演示","长方体上平面方程 x+y+z=3 的截面，画图。","截矩形盒：一条棱中点及两个指定点，画面积。","一只正方体，截面与底面成120度，演示。","画棱长0厘米正方体的可变截面。","移动正方体的截平面，截面积为6，求方位角。"])
    assert.equal(sliceLesson(item),null,item);
});
test("任意尺寸的水平截面、支撑面、支撑棱、触点与外侧交集",()=>{
  const box={length:4,width:3,height:2,azimuth:10,tilt:0,position:35};
  for(const position of [0,20,75,100]){
    const result=sliceModel({...box,position});assert.equal(result.name,"矩形");near(result.readings.area,12);near(result.readings.perimeter,14);
  }
  assert.equal(sliceModel({...box,position:0}).coplanarEdges,4);
  assert.equal(sliceModel({...box,...angle([1,1,0]),position:0}).coplanarEdges,1);
  assert.equal(sliceModel({...box,...diagonalSlice(4,3,2),position:0}).incidentVertices,1);
  for(const position of [-10,110])assert.deepEqual(sliceReadings({...box,position}),{area:0,vertices:0,perimeter:null});
  const line=sliceReadings({...box,...angle([1,1,0]),position:0});assert.deepEqual(line,{area:0,vertices:2,perimeter:null});
  const point=sliceReadings({...box,...diagonalSlice(4,3,2),position:0});assert.deepEqual(point,{area:0,vertices:1,perimeter:null});
});
test("正方体对角族的解析面积、排除角点双计数，非对称法向可经过 3/4/5/6 边",()=>{
  const s={side:2,...diagonalSlice(2,2,2)};
  near(sliceReadings({...s,position:100/6}).area,Math.sqrt(3)/2);
  const center=sliceModel({...s,position:50});assert.equal(center.name,"正六边形");near(center.readings.area,3*Math.sqrt(3));near(center.readings.perimeter,6*Math.sqrt(2));
  assert.equal(sliceReadings({...s,position:100/3}).vertices,3);
  assert.equal(sliceReadings({...s,position:100/3+.0005}).vertices,6);
  for(const [position,vertices] of [[12,3],[25,4],[39,5],[50,6]])assert.equal(sliceReadings({...s,...angle([1,2,2.5]),position}).vertices,vertices);
});

// Integrating slabs gives a second area oracle: V times the density of the
// weighted sum of independent uniform coordinates. It uses no edge intersections.
function slabArea(size,n,position){
  const widths=size.map((v,i)=>Math.abs(n[i]*v)).filter(v=>v>1e-12),k=widths.length;
  const offset=widths.reduce((a,b)=>a+b,0)*position/100;
  if(position<0||position>100)return 0;
  if(k===1)return size.reduce((a,b)=>a*b,1)/widths[0];
  let numerator=0;
  for(let mask=0;mask<2**k;mask++){
    let sign=1,cut=0;
    widths.forEach((x,i)=>{if(mask&(1<<i)){cut+=x;sign=-sign;}});
    numerator+=sign*Math.max(0,offset-cut)**(k-1);
  }
  return size.reduce((a,b)=>a*b,1)*numerator/(widths.reduce((a,b)=>a*b,1)*(k===3?2:1));
}
test("80 组方向和位置与独立薄片体积导数相符，正视图鞋带公式、面积及边长一致",()=>{
  for(const size of [[4,3,2],[1.5,2.8,.8]])for(const n of [[1,1,1],[-2,1,3],[-1,-3,1],[.3,-1,0],[0,0,1]])
    for(const position of [3,16,28,39,51,72,86,99]){
      const result=sliceModel({length:size[0],width:size[1],height:size[2],...angle(n),position});
      const norm=Math.hypot(...n);near(result.readings.area,slabArea(size,n.map(x=>x/norm),position));
      const uv=result.flat;let twice=0,perimeter=0;
      for(const [i,a] of uv.entries()){const b=uv[(i+1)%uv.length];twice+=a[0]*b[1]-a[1]*b[0];perimeter+=Math.hypot(b[0]-a[0],b[1]-a[1]);}
      near(Math.abs(twice)/2,result.readings.area);near(perimeter,result.readings.perimeter);
      for(const [i,p] of result.points.entries()){
        near(p.reduce((acc,c,j)=>acc+c*n[j]/norm,0),result.offset);
        assert.ok(p.every((v,j)=>v>=-1e-7&&v<=size[j]+1e-7));
        const neighbour=result.points[(i+1)%uv.length];
        near(Math.hypot(...neighbour.map((v,j)=>v-p[j])),Math.hypot(uv[(i+1)%uv.length][0]-uv[i][0],uv[(i+1)%uv.length][1]-uv[i][1]));
      }
    }
});

test("公开对话入口选中可重放场景，三段讲解都能绑定各自的画布操作",()=>{
  for(const q of [q1,q2]){
    const lesson=conceptLab(q);assert.equal(lesson.kind,"slice");
    const artifact=buildConceptArtifact(lesson),guide=conceptLesson(lesson,"sample");
    assert.equal(artifact.scene.type,"slice");assert.equal(artifact.tool,"slice");
    assert.deepEqual(guide.steps.map(step=>step.actions[0].key),["plane","polygon","area"]);
    assert.deepEqual(artifact.measurementKeys,["vertices","area","perimeter"]);
    assert.match(artifact.html,/id="lab-data"/);
  }
});

test("垂直体对角线的中心截面只在无冲突的正方体条件下生成",()=>{
  for(const q of ["过正方体中心且垂直于体对角线的截面是什么，拖动截面看看",
    "画出棱长为4厘米的立方体中过中心且与体对角线垂直的截面"]){
    const scene=conceptLab(q);
    assert.equal(scene.kind,"slice");
    const m=sliceReadings(scene.defaults);
    assert.equal(m.vertices,6);
    near(m.area,3*Math.sqrt(3)*scene.defaults.side**2/4);
    assert.match(scene.opening,/正六边形/);
  }
  for(const q of ["画过长方体中心且垂直于体对角线的截面","画过正方体中心且不垂直于体对角线的截面",
    "画过正方体中心且垂直于体对角线的截面，倾角30度","画正方体内平行于体对角线的截面"])
    assert.equal(sliceLesson(q),null);
});
