import { strict as assert } from "node:assert";
import { once } from "node:events";
import test from "node:test";
import { readFileSync } from "node:fs";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { conicHit } from "../conic-hit.mjs";
import { evaluateMath as run, mathApp } from "./service.mjs";
import { vec, angleAtEdge, rectangularPyramid, boxSection } from "./geometry.mjs";
import { solidNet, netPose } from "./net.mjs";
import { solveSpatial } from "./spatial.mjs";
import { bindSpatialConstraints, spatialAngleExtremum, spatialProofs, verifiedDihedralExplanation } from "./spatial-proofs.mjs";
import { frustumAngle, verifiedFrustumExplanation } from "./frustum-angle.mjs";
import { proofFromSource } from "./proof-readouts.mjs";

const base = { AC: 2, PA: 2, AB: Math.sqrt(3), BC: 1 };
const given = {
  type: "pyramid_dihedral",
  parameters: base,
  inputs: { sinSquared: [6, 7] },
};
const close = (a, b, eps = 1e-9) =>
  assert.ok(Math.abs(a - b) <= eps * Math.max(1, Math.abs(b)), a + " ≠ " + b);

test("棱台精确推导区分正弦和平方，拖动及缩放符合解析式", () => {
  const text="在三棱台 ABC−A₁B₁C₁ 中，平面 AA₁C₁C⊥平面 ABC，AA₁=A₁C₁=C₁C=2，AC=4，BA=BC。"
    +"（1）证明 A₁B⊥AC₁；（2）当直线 BB₁ 与平面 BA₁C₁ 所成的角最大时，求三棱台体积。";
  for (const scale of [1,2]) {
    const source=scale===1?text:text.replace("C₁C=2","C₁C=4").replace("AC=4","AC=8");
    const proof=frustumAngle(source,"逐问讲解");
    const result=run({type:"spatial_construction",inputs:proof.inputs,parameters:proof.parameters,output:"canvas",question:source});
    assert.ok(result.explanation.includes(String.raw`\sin^2\theta_{\max}=\frac{1}{9},\quad \sin\theta_{\max}=\frac{1}{3}`));
    assert.ok(!result.explanation.includes(String.raw`\sin\theta_{\max}=\frac{1}{9}`));
    close(result.measurements.angle,Math.asin(1/3)*180/Math.PI);
    close(result.measurements.volume,7*Math.SQRT2/2*scale**3);
    const moved=run({scene:result.scene,changes:{height:proof.parameters.height*1.2}});
    assert.ok(moved.measurements.angle<result.measurements.angle);
    assert.equal(verifiedFrustumExplanation(proof,moved.measurements),undefined);
  }
  assert.equal(frustumAngle(text.replace("平面 BA₁C₁ 所成","平面 BAC₁ 所成"),""),undefined);
  assert.equal(frustumAngle(text,"如果改成四棱台呢"),undefined);
});

test("外接球与外点椭圆弦的讲解由同一画布读数验证", () => {
  const pyramid="四棱锥 P-ABCD 中，PA⊥平面 ABCD，BC∥AD，AB⊥AD。（1）证明平面 PAB⊥平面 PAD。"
    +"（2）PA=AB=√2，AD=√3+1，BC=2，P、B、C、D 在同一球面上，球心 O。（i）证明 O 在平面 ABCD 上；（ii）求 AC 与 PO 所成角的余弦。";
  const ellipse="椭圆 C 的离心率为√2/2，长轴长为4。求椭圆方程；过点(0,-2)的直线与 C 交于 A、B，O是坐标原点，若三角形 OAB 面积为√2，求 |AB|。";
  for (const [query,key,value,exact] of [
    [pyramid,"lineCosine",Math.SQRT2/3,String.raw`\frac{\sqrt{2}}{3}`],
    [ellipse,"chordLength",Math.sqrt(5),String.raw`\sqrt{5}`],
  ]) {
    const plan=proofFromSource(query,query);
    const result=run({type:plan.type,parameters:plan.parameters,inputs:plan.inputs,output:"canvas",question:query});
    close(result.measurements[key],value);
    assert.ok(result.explanation.includes(exact));
  }
  assert.equal(proofFromSource(ellipse.replace("面积为√2","面积为1"),""),undefined);
});
test("线线垂直的证明读数使用四个端点，棱台体积跟随两相似底面",()=>{
  const inputs={title:"三棱台",points:{A:[-2,0,0],B:[0,"h",0],C:[2,0,0],A1:[-1,0,Math.sqrt(3)],C1:[1,0,Math.sqrt(3)],
    H:[0,0,Math.sqrt(3)],T:[0,"h",Math.sqrt(3)],B1:{along:["H","T"],at:.5}},controls:{h:{label:"底面高",min:1,max:9}},
    measures:[{kind:"angle",key:"angle",label:"A1B 与 AC1 夹角",points:["A","B","C"]},
      {kind:"frustumVolume",key:"volume",label:"体积",points:["A","B","C","A1","B1","C1"]}]};
  const h=Math.sqrt(6);
  const corrected=spatialProofs(inputs,{h},"证明：A₁B⊥AC₁");
  assert.equal(corrected.inputs.measures[0].kind,"lineLineAngle");
  const [angle,volume]=solveSpatial(corrected.inputs,{h}).values;
  close(angle.value,90);close(volume.value,7*Math.sqrt(2)/2);
  close(solveSpatial(corrected.inputs,{h:h*1.3}).values[1].value,volume.value*1.3);
  const wrong={...inputs,points:{...inputs.points,B:[1,"h",0],T:[1,"h",Math.sqrt(3)]}};
  assert.match(spatialProofs(wrong,{h},"证明：A₁B⊥AC₁").error,/重新核对/);
});
test("空间构造在改高时重算中点、线面角和垂距", () => {
  const inputs={title:"直三棱柱的截线",controls:{h:{label:"棱柱高度",min:1,max:6}},
    points:{A:[2,0,0],B:[0,2,0],C:[0,0,0],C1:[0,0,"h"],
      D:{along:["A","B"],at:.5},E:{along:["A","C1"],at:"sqrt(4)/4"}},drag:{C1:"h"},
    edges:[["D","E"]],faces:[["A","C","C1"],["B","C","C1"]],
    measures:[{kind:"linePlaneAngle",key:"angle",label:"线面角",points:["D","E","A","C","C1"]},
      {kind:"pointPlaneDistance",key:"distance",label:"垂距",points:["D","B","C","C1"]}]};
  const scene=run({type:"spatial_construction",inputs,parameters:{h:2},output:"canvas"});
  assert.equal(scene.status,"ok");assert.match(scene.html,/可旋转、可拖点的空间几何图/);
  close(scene.measurements.angle,45);close(scene.measurements.distance,1);
  const moved=run({scene:scene.scene,changes:{h:4}});
  close(moved.points.E[2],2);close(moved.measurements.angle,Math.atan(.5)*180/Math.PI);
  close(moved.measurements.distance,1);
  close(run({scene:moved.scene,reset:true}).measurements.angle,45);
  const invalid = run({...scene.scene, inputs:{...inputs,points:{...inputs.points,C1:[0,0,"open(1)"]}}});
  assert.match(invalid.summary,/未声明的变量或不支持的符号/);
});

test("共棱二面角的正弦可直接从原题标记恢复并随参数变化", () => {
  const inputs={title:"共棱二面角",controls:{h:{label:"高",min:1,max:4}},
    points:{A:[0,0,0],B:[2,0,0],C:[0,2,0],D:[0,1,"h/2"]},
    measures:[{key:"angle",kind:"dihedral",label:"二面角",points:["A","B","C","D"]}]};
  const checked=spatialProofs(inputs,{h:2},"求二面角 C-AB-D 的正弦值");
  assert.equal(checked.inputs.measures[1].kind,"dihedralSin");
  close(solveSpatial(checked.inputs,{h:2}).values[1].value,Math.SQRT1_2);
  close(solveSpatial(checked.inputs,{h:4}).values[1].value,2/Math.sqrt(5));
});

test("原题给定的向量和相似关系直接绑定移动点", () => {
  const tetra={points:{A:[1,1,Math.sqrt(2)],B:[2,0,0],C:[0,2,0],D:[0,0,0],E:[1,1,0],F:[3,1,Math.sqrt(2)]}};
  const bound=bindSpatialConstraints(tetra,{},"点 F 满足向量 EF=向量 DA",true);
  assert.deepEqual(solveSpatial(bound.inputs,bound.parameters).points.F,[2,2,Math.sqrt(2)]);
  const key=bound.inputs.drag.F;
  assert.deepEqual(solveSpatial(bound.inputs,{[key]:.5}).points.F,[1.5,1.5,Math.sqrt(2)/2]);
  const inexact={points:{...tetra.points,A:[1,1,Math.sqrt(3)],E:[1,1.1,0]},
    measures:[{kind:"dihedralSin",key:"sine",label:"二面角正弦",points:["A","B","D","F"]}]};
  const repaired=bindSpatialConstraints(inexact,{},"DA=DB=DC，∠ADB=∠ADC=60°，E 为 BC 的中点，向量 EF=向量 DA。",true);
  const spatial=solveSpatial(repaired.inputs,repaired.parameters);
  close(spatial.values[0].value,1/Math.sqrt(3));
  assert.deepEqual(spatial.points.E,[1,1,0]);
  const frustum={controls:{h:{label:"底面高",min:1,max:8}},drag:{B:"h"},
    points:{A:[-2,0,0],B:[0,"h",0],C:[2,0,0],A1:[-1,0,Math.sqrt(3)],B1:[0,3,Math.sqrt(3)],C1:[1,0,Math.sqrt(3)]},
    measures:[{key:"target",kind:"linePlaneAngle",label:"所求线面角",points:["B","B1","B","A1","C1"]}]};
  const adjusted=bindSpatialConstraints(frustum,{h:4},"在三棱台 ABC−A₁B₁C₁ 中",true);
  assert.deepEqual(solveSpatial(adjusted.inputs,adjusted.parameters).points.B1,[0,2,Math.sqrt(3)]);
  assert.deepEqual(solveSpatial(adjusted.inputs,{h:6}).points.B1,[0,3,Math.sqrt(3)]);
  const peak=spatialAngleExtremum(adjusted.inputs,adjusted.parameters,"所成的角最大时","初始展示题目所问的极值状态");
  close(peak.h,Math.sqrt(6),1e-7);
  close(solveSpatial(adjusted.inputs,peak).values[0].value,Math.asin(1/3)*180/Math.PI);
  close(spatialAngleExtremum(adjusted.inputs,adjusted.parameters,"所成的角最大时","自由拖动").h,4);
});
const source = {
  reference:
    "https://www.jszs.com/uploads/file/202409/25/1727253896333232.pdf#page=4",
  pages: [3, 4],
  page: 4,
  question: "17",
  figure: "四棱锥",
  crop: [50, 50, 260, 360],
};

test("任意参数曲线、拖点和测量由同一构造求值，改参和复位保持题设", () => {
  const query = { type: "constructed_plot", parameters: { a: 2, u: 1 }, output: "canvas",
    inputs: { title: "指数曲线与正弦曲线", controls: { a: { min: .2, max: 4 }, u: { min: -2, max: 2 } },
      curves: [{ y: "a*exp(-t^2)" }, { y: "sin(t)" }],
      points: [{ label: "P", x: "u", y: "a*exp(-u^2)", dragX: "u" }, { label: "O", x: 0, y: 0 }],
      segments: [{ from: "P", to: "O" }],
      readings: [{ key: "height", label: "P 的纵坐标", expression: "a*exp(-u^2)" }] } };
  const original = run(query);
  assert.equal(original.status, "ok");
  close(original.measurements.height, 2 / Math.E);
  assert.match(original.html, /construct(?:ionDomain|ed_plot)/);
  const revised = run({ scene: original.scene, changes: { a: 3, u: .5 } });
  close(revised.measurements.height, 3 * Math.exp(-.25));
  close(run({ scene: revised.scene, reset: true }).measurements.height, 2 / Math.E);
  for (const expression of ["3u", "u[1]", "a + unknown", "sin(u"])
    assert.equal(run({ ...query, inputs: { ...query.inputs, curves: [{ y: expression }] } }).status, "needs_clarification");
});

test("新课标Ⅰ卷 17：外接球过四点，移动棱锥顶点后仍满足定距", () => {
  const original = run({ type: "right_pyramid_sphere", output: "canvas",
    parameters: { AB: Math.SQRT2, AD: 1 + Math.sqrt(3), BC: 2, PA: Math.SQRT2 } });
  assert.equal(original.status, "ok");
  original.sphere.center.forEach((coordinate, index) => close(coordinate, [0, 1, 0][index]));
  close(original.measurements.sphereRadius, Math.sqrt(3));
  close(original.measurements.lineCosine, Math.sqrt(2) / 3);
  assert.match(original.html, /量异面角/);
  for (const [height, centerHeight] of [[1, -.5], [2, .5], [3, 7 / 6]]) {
    const revised = run({ scene: original.scene, changes: { PA: height } });
    assert.equal(revised.status, "ok");
    close(revised.measurements.sphereHeight, centerHeight);
    for (const name of ["P", "B", "C", "D"]) {
      close(vec.norm(vec.sub(revised.points[name], revised.sphere.center)), revised.sphere.radius);
    }
  }
});

test("北京 2024 第 8 题用四侧棱反求垂足和高度，保持每条侧棱的原长", () => {
  const lateralEdges = [4, 4, Math.sqrt(8), Math.sqrt(8)];
  const result = run({type:"rectangular_pyramid", parameters:{width:4,depth:4}, inputs:{lateralEdges}, output:"canvas"});
  assert.equal(result.status, "ok");
  close(result.measurements.height, Math.sqrt(3));
  assert.equal(result.projection[2], 0);
  assert.match(result.html, /展开进度/);
  const named = ["A","B","C","D"].map(name => vec.norm(vec.sub(result.points[name], result.points.P)));
  named.sort((a,b)=>a-b).forEach((length, i)=>close(length, [...lateralEdges].sort((a,b)=>a-b)[i]));
  assert.match(run({
    type:"rectangular_pyramid", parameters:{width:4,depth:4}, inputs:{lateralEdges:{PA:4,PB:Math.sqrt(8),PC:4,PD:Math.sqrt(8)}},
  }).summary, /核对题图/);
});

test("棱锥与长方体的展开沿真折痕转动，棱长和面内距保持，展开后共面", () => {
  const samples = [
    rectangularPyramid({width:4,depth:4},{lateralEdges:[4,4,Math.sqrt(8),Math.sqrt(8)]}),
    boxSection({width:2,depth:3,height:4,nx:1,ny:1,nz:1,offset:2}),
  ];
  for (const {points, faces} of samples) {
    const net = solidNet(points,faces);
    assert.ok(net);
    assert.equal(solidNet(points,faces.slice(1)), null);
    for (const progress of [0, .3, .75, 1]) {
      const pose=netPose(net,points,faces,progress);
      for (const {parent, edge, names, vertices} of pose) {
        for (let i=0;i<names.length;i++) for (let j=i+1;j<names.length;j++)
          close(vec.norm(vec.sub(vertices[i],vertices[j])),vec.norm(vec.sub(points[names[i]],points[names[j]])));
        if (edge) {
          const other=pose.find((face)=>face.index===parent);
          for(const label of edge) close(vec.norm(vec.sub(vertices[names.indexOf(label)], other.vertices[other.names.indexOf(label)])),0);
        }
        if (progress===1) for (const v of vertices) close(vec.dot(vec.sub(v,pose[0].vertices[0]),net.normal),0);
      }
    }
  }
});

test("天津 2025 第 17 题，保留原正方体，核算三棱锥 D–FBE 的垂足和体积", () => {
  const points={A:[0,0,0],B:[4,0,0],C:[4,4,0],D:[0,4,0],A1:[0,0,4],B1:[4,0,4],C1:[4,4,4],D1:[0,4,4],E:[0,2,4],F:[4,2,4],G:[4,4,3]};
  const faces=[["A","B","C","D"],["A1","B1","C1","D1"],["A","B","B1","A1"],
    ["B","C","C1","B1"],["C","D","D1","C1"],["D","A","A1","D1"]];
  const result=run({type:"solid_projection",inputs:{points,faces,point:"D",plane:["F","B","E"]},output:"canvas"});
  assert.equal(result.status,"ok");
  close(result.measurements.distance,8/Math.sqrt(5));
  close(result.measurements.baseArea,4*Math.sqrt(5));
  close(result.measurements.volume,32/3);
  close(vec.dot(vec.sub(result.projection,points.D),vec.sub(points.F,points.B)),0);
  assert.ok(solidNet(points,faces));
});

test("2024 新课标Ⅰ第17题两组独立的条件，定向射线与精确长度", () => {
  const a = run({ type: "pyramid_parallel", parameters: base });
  assert.equal(a.status, "ok");
  assert.equal(a.measurements.parallel, 1);
  close(vec.dot(a.points.D, vec.sub(a.points.P, a.points.B)), 0);
  // The lengths in question 1 leave D free, so AD⊥DC must not be inferred here.
  assert.ok(
    Math.abs(vec.dot(a.points.D, vec.sub(a.points.D, a.points.C))) > 0.1,
  );
  const b = run({ ...given, source });
  assert.equal(b.status, "ok");
  assert.equal(b.html, undefined);
  assert.equal(b.exact.AD, "√3");
  assert.deepEqual(b.common, ["C", "P"]);
  assert.deepEqual(b.witness, ["A", "D"]);
  close(b.measurements.AD, Math.sqrt(3));
  close(b.measurements.sine, Math.sqrt(42) / 7);
  close(vec.dot(b.points.D, vec.sub(b.points.D, b.points.C)), 0);
  close(b.points.D[0], 1.5);
  close(b.points.D[1], Math.sqrt(3) / 2);
  close(b.measurements.dihedral, (Math.acos(1 / Math.sqrt(7)) * 180) / Math.PI);
  assert.equal(b.scene.source.page, 4);
});
test("变式长度来自约束，改正后复位；根号、证据和异常", () => {
  const original = run({ ...given, source });
  const alternative = run({ scene: original.scene, changes: { PA: 3 } });
  close(alternative.measurements.sine, Math.sqrt(6 / 7));
  close(alternative.measurements.AD, Math.sqrt(216 / 67));
  const v = run({ scene: alternative.scene, changes: { sinTarget: 0.5 } });
  close(v.measurements.sine, 0.5);
  assert.equal(v.exact, undefined);
  assert.notEqual(v.scene.version, original.scene.version);
  const reset = run({ scene: v.scene, reset: true, output: "canvas" });
  assert.equal(reset.scene.version, original.scene.version);
  assert.equal(reset.exact.AD, "√3");
  assert.match(reset.html, /选择共棱/);
  assert.ok(Buffer.byteLength(reset.html) < 3 * 1024 ** 2);
  const changed = { ...original.scene, parameters: { ...base, AC: 3 } };
  assert.equal(
    run({ scene: changed, changes: { PA: 3 } }).status,
    "needs_clarification",
  );
  const unclear = run({
    type: "pyramid_dihedral",
    parameters: {},
    source: { uncertainties: ["AB 标注的根号是否被遮挡？"] },
    output: "canvas",
  });
  assert.equal(unclear.status, "needs_clarification");
  assert.match(unclear.summary, /根号/);
  assert.equal(unclear.html, undefined);
  assert.equal(
    run({ ...given, parameters: { ...base, AB: 3 } }).status,
    "needs_clarification",
  );
  assert.equal(
    run({ ...given, parameters: { ...base, AD: 1 } }).status,
    "needs_clarification",
  );
  assert.equal(
    run({ ...given, inputs: { sinSquared: [1, 1] } }).status,
    "needs_clarification",
  );
  // Solver must use the actual parameters, not a matching question name.
  const altered = run({
    ...given,
    parameters: { ...base, PA: 3 },
    source: { question: "完全不同的题号" },
  });
  close(altered.measurements.AD, alternative.measurements.AD);
});
test("椭圆穿过 P 的割线、竖直分支、切线和无交点", () => {
  const args = {
    type: "ellipse_chord",
    parameters: {
      a: Math.sqrt(12),
      b: 3,
      p: 3,
      q: 1.5,
      anchorX: 0,
      anchorY: 3,
      angle: 90,
    },
    inputs: { targetArea: 9 },
  };
  const r = run(args);
  assert.equal(r.status, "ok");
  assert.equal(r.slopes.length, 2);
  close(r.slopes[0], 0.5);
  close(r.slopes[1], 1.5);
  assert.equal(r.vertical, false);
  close(r.measurements.triangleArea, 4.5);
  close(r.measurements.eccentricity, 0.5);
  for (const slope of r.slopes)
    close(
      run({
        scene: r.scene,
        changes: { angle: (Math.atan(slope) * 180) / Math.PI },
      }).measurements.triangleArea,
      9,
    );
  const circle = {
    type: "ellipse_chord",
    parameters: { a: 2, b: 2, p: 2, q: 0, angle: 90 },
  };
  const tangent = run(circle);
  assert.equal(tangent.measurements.intersectionCount, 1);
  const none = run({
    scene: tangent.scene,
    changes: { p: 3 },
    output: "canvas",
  });
  assert.equal(none.measurements.intersectionCount, 0);
  assert.ok(!Object.hasOwn(none.measurements, "midX"));
  assert.ok(none.measurementKeys.includes("midX"));
  const near = conicHit(
    [
      [-1, 0, 0],
      [0, 1, 0],
      [0, 0, 1],
    ],
    0,
    1 + 1e-6,
    1,
    0,
    0,
  );
  assert.ok(Number.isNaN(near[0]));
});
test("一般共棱区分钝二面角和锐夹角，摄像机坐标不属于计算输入", () => {
  const inputs = {
    points: {
      M: [0, 0, 0],
      N: [0, 0, 2],
      U: [1, 0, 0],
      V: [-0.5, Math.sqrt(3) / 2, 0],
    },
    faces: [
      ["M", "N", "U"],
      ["M", "V", "N"],
    ],
    common: ["M", "N"],
    witness: ["U", "V"],
  };
  const ans = run({ type: "solid_dihedral", inputs, output: "canvas" });
  assert.equal(ans.status, "ok");
  close(ans.measurements.dihedral, 120);
  close(ans.measurements.cosine, -0.5);
  assert.throws(() =>
    angleAtEdge(
      { ...inputs.points, U: [0, 0, 3] },
      inputs.common,
      inputs.witness,
    ),
  );
  assert.equal(
    run({ type: "solid_dihedral", inputs: { ...inputs, common: ["M", "Q"] } })
      .status,
    "needs_clarification",
  );
});
test("截平面过顶点/边/体心/相离，平面坐标缩放保持", () => {
  const type = "solid_section",
    p = { width: 1, height: 1, depth: 1, nx: 1, ny: 1, nz: 1, offset: 1.5 };
  const go = (changes) => run({ type, parameters: { ...p, ...changes } });
  const one = go({});
  assert.equal(one.status, "ok");
  assert.equal(one.measurements.vertices, 6);
  close(one.measurements.sectionArea, (3 * Math.sqrt(3)) / 4);
  assert.equal(go({ offset: 0 }).measurements.vertices, 1);
  assert.equal(go({ offset: 4 }).measurements.vertices, 0);
  close(go({ nx: 0, ny: 0, nz: 1, offset: 1 }).measurements.sectionArea, 1);
  assert.equal(go({ nz: 0, offset: 0 }).measurements.vertices, 2);
  close(
    go({ nx: 2, ny: 2, nz: 2, offset: 3 }).measurements.sectionArea,
    one.measurements.sectionArea,
  );
  assert.equal(go({ nx: 0, ny: 0, nz: 0 }).status, "needs_clarification");
});
test("真实 Streamable HTTP 发现与调用、各目录示例和计算/修订", async () => {
  const server = mathApp().listen(0, "127.0.0.1");
  await once(server, "listening");
  const client = new Client({ name: "math-verification", version: "1" });
  try {
    await client.connect(
      new StreamableHTTPClientTransport(
        new URL("http://127.0.0.1:" + server.address().port + "/mcp"),
      ),
    );
    const tools = await client.listTools();
    assert.deepEqual(
      tools.tools.map((t) => t.name),
      ["math_build", "math_revise"],
    );
    const registry = JSON.parse(
      readFileSync(new URL("./local-registry.json", import.meta.url)),
    )[0];
    for (const s of registry.samples) {
      const response = await client.callTool({
        name: s.tool,
        arguments: s.arguments,
      });
      const got = response.structuredContent;
      assert.equal(
        got?.status,
        "ok",
        s.label + ": " + (got?.summary || JSON.stringify(response.content)),
      );
      assert.match(got.html, /<canvas|<svg/);
      assert.ok(Buffer.byteLength(got.html) < 3 * 1024 ** 2);
      assert.ok(Object.keys(got.measurements).length, s.label);
      const compute = await client.callTool({
        name: "math_revise",
        arguments: { scene: got.scene, reset: true, output: "compute" },
      });
      assert.equal(compute.structuredContent.scene.version, got.scene.version);
      assert.equal(compute.structuredContent.html, undefined);
    }
  } finally {
    await client.close();
    await new Promise((r) => server.close(r));
  }
});
test("北京卷双曲线唯一交点，二次重根必须和一次退化分开", () => {
  const args = {
    type: "hyperbola_line",
    parameters: {
      a: 2,
      b: 1,
      px: 3,
      py: 0,
      angle: (Math.atan(0.5) * 180) / Math.PI,
    },
  };
  const r = run({ ...args, output: "canvas" });
  assert.equal(r.status, "ok");
  assert.deepEqual(
    r.singleSlopes.map((s) => s.slope),
    [-0.5, 0.5],
  );
  assert.equal(r.vertical, false);
  assert.equal(r.selected.mode, "linear");
  close(r.measurements.hitX, 13 / 6);
  close(r.measurements.hitY, -5 / 12);
  const q = run({
    scene: r.scene,
    changes: { angle: (Math.atan(1 / Math.sqrt(3)) * 180) / Math.PI },
  });
  assert.equal(q.measurements.intersectionCount, 2);
  const vertex = run({
    ...args,
    parameters: { ...args.parameters, px: 2, angle: 90 },
  });
  assert.equal(vertex.vertical, true);
  assert.equal(vertex.selected.mode, "tangent");
  assert.equal(vertex.measurements.intersectionCount, 1);
  const center = run({ ...args, parameters: { ...args.parameters, px: 0 } });
  assert.equal(center.selected.mode, "asymptote");
  assert.equal(center.singleSlopes.length, 0);
  const reversed = run({
    ...args,
    parameters: { a: 1, b: 2, px: 0, py: 3, verticalAxis: 1, angle: 0 },
  });
  assert.deepEqual(
    reversed.singleSlopes.map((s) => s.slope),
    [-2, 2],
  );
  const pointInside = run({
    ...args,
    parameters: { ...args.parameters, px: 1, angle: 0 },
  });
  assert.equal(
    pointInside.singleSlopes.filter((s) => s.mode === "tangent").length,
    2,
  );
  const invalid = run({
    ...args,
    parameters: { ...args.parameters, verticalAxis: 0.5 },
  });
  assert.equal(invalid.status, "needs_clarification");
  const wrong = run({
    type: "ellipse_chord",
    parameters: { a: 2, b: 1, p: 3, q: 0 },
    question: "双曲线 x²/4−y²=1，求只有一个交点的直线",
    output: "canvas",
  });
  assert.equal(wrong.status, "needs_clarification");
  assert.match(wrong.summary, /hyperbola_line/);
  assert.equal(wrong.html, undefined);
  const distance = run({
    type: "triangle_construction",
    question: "圆心到直线的距离是多少？",
    output: "canvas",
  });
  assert.equal(distance.status, "needs_clarification");
  assert.match(distance.summary, /circle_line_distance/);
});

test("按确认的题图字段生成可评分变式，拒绝有歧义的题和纯题号", async () => {
  const { makeMathVariant } = await import("./verified-exercises.mjs");
  const input = {
    body: "四棱锥 P-ABCD，PA⊥底面ABCD，PA=AC=2，BC=1，AB=√3。（1）AD⊥PB，证明 AD∥平面 PBC。（2）AD⊥DC，二面角 A-CP-D 的正弦值为 √42/7。",
    target: "求 AD 的长",
    uncertainty: "",
  };
  const v = makeMathVariant(input, "variant");
  assert.ok(v);
  assert.match(v.prompt, /AB=√3/);
  assert.ok(!v.prompt.includes("AD⊥PB"));
  const factor = +v.prompt.match(/(\d+) 倍/)[1];
  const h = 2 * factor;
  // The independent perpendicular cross section has tan(theta)^2=6.
  close(v.answer, Math.sqrt((24 * h * h) / (7 * h * h + 4)));
  assert.equal(v.prompt, makeMathVariant(input, "variant").prompt);
  assert.equal(
    makeMathVariant(
      { ...input, uncertainty: "D 是否在 AC 另一侧？" },
      "variant",
    ),
    null,
  );
  assert.equal(
    makeMathVariant({ body: "2024 新课标Ⅰ第17题", target: "求 AD" }, "x"),
    null,
  );
  assert.equal(
    makeMathVariant(
      { ...input, target: "证明第一问的平行并求第二问的 AD" },
      "x",
    ),
    null,
  );
});

test("按题设重建共棱的点序，并将动点放在满足二面角条件的位置", () => {
  const inputs = {
    title: "可拖动的二面角", controls: {t:{label:"沿棱位置",min:0,max:1}}, drag:{P:"t"},
    points:{A2:[0,0,1], C2:[2,2,3], D2:[0,2,2], B:[2,0,0], B1:[2,0,4], B2:[2,0,2], P:{along:["B","B1"],at:"t"}},
    measures:[
      {key:"opening",kind:"dihedral",label:"二面角",points:["P","A2","C2","D2"]},
      {key:"distance",kind:"distance",label:"线段长度",points:["B2","P"]},
    ],
  };
  const checked = spatialProofs(inputs, {t:.5}, "当二面角 P–A₂C₂–D₂ 为 150° 时，求 B₂P。");
  assert.deepEqual(checked.inputs.measures[0].points, ["A2","C2","P","D2"]);
  const initial = solveSpatial(checked.inputs, checked.parameters);
  close(initial.values[0].value, 150);
  close(initial.values[1].value, 1);
  const center = solveSpatial(checked.inputs, {t:.5});
  close(center.values[0].value, 180);
  close(center.values[1].value, 0);
  const statement = "（1）证明 B₂C₂∥A₂D₂。（2）当二面角 P–A₂C₂–D₂ 为 150° 时，求 B₂P。";
  const proofInput = {...inputs,points:{...inputs.points,C2:[2,2,3]}};
  const constructed = spatialProofs(proofInput, {t:.5}, statement);
  const verified = solveSpatial(constructed.inputs, constructed.parameters);
  const readings = Object.fromEntries(verified.values.map(({key,value}) => [key,value]));
  const explanation = verifiedDihedralExplanation({ ...constructed, type:"spatial_construction" }, statement, {
    points: verified.points, measurements: readings,
  });
  assert.ok(explanation.includes("0.25") && explanation.includes("0.75"));
  assert.ok(explanation.includes("B_{2}P=1"));
  assert.match(explanation, /#canvas-v\d+/);
});
