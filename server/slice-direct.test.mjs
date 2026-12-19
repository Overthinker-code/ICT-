import test from "node:test";
import { strict as assert } from "node:assert";
import { verifyExperiment } from "./experiment-verification.mjs";
import { boxSection } from "../math-mcp/geometry.mjs";
import { sliceModel } from "../labs/slice.mjs";
import { sliceLesson } from "./slice.mjs";
import { buildConceptArtifact, conceptSource, readConceptScene, refreshConceptView } from "./concept-artifact.mjs";

const verify = (parameters, measurements, section, kind="solid_section") =>
  verifyExperiment({kind,parameters,measurements,section});
const pass = check => {
  assert.equal(check.ok,true,JSON.stringify(check.issues));
  assert.equal(check.checked,true);
};
test("投影复核保持极小非零法向和负比例，拒绝零法向和错报微小面积",()=>{
  for(const k of [1,-1,1e-18,-2e-120,1e-280]) {
    const d = 5e-7;
    const parameters={width:1000,depth:1000,height:1000,nx:k,ny:k,nz:k,offset:d*k};
    const {measurements,section}=boxSection(parameters);
    assert.equal(measurements.vertices,3);
    assert.ok(Math.abs(measurements.sectionArea/(Math.sqrt(3)*d**2/2)-1)<1e-12);
    pass(verify(parameters,measurements,section));
    assert.equal(verify(parameters,{vertices:3,sectionArea:0},section).ok,false);
    assert.equal(verify(parameters,{vertices:3,sectionArea:measurements.sectionArea*.99},section).ok,false);
    assert.equal(verify(parameters,measurements,section.map(([x,y,z])=>[x,y,z+1e-7])).ok,false);
    assert.equal(verify({...parameters,nx:0,ny:0,nz:0},measurements,section).ok,false);
  }
});
test("薄盒各主轴的投影边界和实际面积吻合，微小法向分量不会误加共面棱",()=>{
  const size=[1e-6,10,1000];
  for(let i=0;i<3;i++){
    const [nx,ny,nz]=size.map((_,j)=>Number(i===j));
    for(const d of [0,.73,1]){
      const parameters={width:size[0],depth:size[1],height:size[2],nx,ny,nz,offset:size[i]*d};
      const {measurements,section}=boxSection(parameters);
      pass(verify(parameters,measurements,section));
      assert.equal(measurements.vertices,4);
      const expected=size[(i+1)%3]*size[(i+2)%3];
      assert.ok(Math.abs(measurements.sectionArea/expected-1)<1e-10);
    }
  }
  for(const n of [1e-12,1e-18]){
    const params={width:1,depth:3,height:5,nx:0,ny:n,nz:1,offset:2*n};
    const {measurements,section}=boxSection(params);
    assert.equal(measurements.vertices,4);
    assert.ok(Math.abs(measurements.sectionArea-2)<1e-12);
    pass(verify(params,measurements,section));
  }
});
test("跨过临界位置时，三维交点、正视图、周长和独立裁剪同步",()=>{
  for(const [length,width,height] of [[4,3,2],[1e-6,10,1000],[.01,.01,.01]]){
    for(const [azimuth,tilt] of [[0,0],[-90,90],[45,45],[-37.2,54.1],[109.5,83.7],[178,16]]){
      const state={length,width,height,azimuth,tilt};
      const {levels}=sliceModel({...state,position:50});
      for(const position of new Set([...levels,-1,1e-7,28,50,99.9999999,107])) {
        const parameters={...state,position};
        const {readings,points,flat}=sliceModel(parameters);
        assert.ok(points.length<=6);
        pass(verify(parameters,readings,points,"slice"));
        if(points.length<3) {
          assert.equal(readings.perimeter,null);assert.equal(readings.area,0);continue;
        }
        const boundary=flat.reduce((s,[x,y],i)=>{
          const [u,v]=flat[(i+1)%flat.length];return s+Math.hypot(u-x,v-y);
        },0);
        assert.ok(Math.abs(boundary-readings.perimeter)<1e-12*Math.max(length,width,height));
      }
    }
  }
});
test("重开既有截面存档时保留百分比与角度，以旧读数键重新生成画布",()=>{
  const scene=sliceLesson("看一个 6×4×3 厘米长方体的截面形状");
  const original=buildConceptArtifact(scene);
  const archive=conceptSource(original.html);
  const reopened=readConceptScene(refreshConceptView(archive));
  assert.deepEqual(reopened.defaults,scene.defaults);
  assert.deepEqual(reopened.input,scene.input);
  assert.deepEqual(Object.keys(reopened.quantities),["vertices","area","perimeter"]);
});
