import { strict as assert } from "node:assert";
import test from "node:test";
import { evaluateSpatial, solveSpatial } from "./spatial.mjs";
import { spatialAngleGuide, spatialCamera, spatialTrack, spatialVisibility } from "./spatial-view.mjs";
const near=(a,b,tol=1e-8)=>assert.ok(Math.abs(a-b)<=tol*Math.max(Math.abs(b),1),a+" ≠ "+b);

test("穿过面轮廓与穿过面本身分段判遮挡，同面边不被自己遮挡",()=>{
  const base={A:[0,0,0],B:[100,0,0],C:[100,100,0],D:[0,100,0]};
  const face=["A","B","C","D"];
  function clip(P,Q) {
    const view=spatialVisibility({...base,P,Q},[face],[["P","Q"],["A","B"]]);
    assert.equal(view.pieces.filter(p=>p.a!=="P").length,4);
    assert.ok(view.pieces.filter(p=>p.a!=="P").every(p=>!p.hidden));
    return view.pieces.filter(p=>p.a==="P").map(p=>[p.path[0][0],p.path[1][0],p.hidden]);
  }
  assert.deepEqual(clip([-50,50,-1],[150,50,-1]),[[-50,0,false],[0,100,true],[100,150,false]]);
  assert.deepEqual(clip([20,40,-3],[80,40,3]),[[20,50,true],[50,80,false]]);
  assert.deepEqual(clip([20,40,1],[80,40,3]),[[20,80,false]]);
  assert.deepEqual(clip([-50,50,0],[150,50,0]),[[-50,150,false]]);
  const v=spatialVisibility(base,[face],[]);
  assert.equal(v.occluded([10,20,-.01]),true);
  assert.equal(v.occluded([10,20,0]),false);
  assert.equal(v.occluded([110,20,-10]),false);
});
test("凹面缺口、侧视投影与前后两层遮挡能按区间合并",()=>{
  const points={A:[0,0,2],B:[100,0,2],C:[100,100,2],D:[60,100,2],E:[60,30,2],
    F:[30,30,2],G:[30,100,2],H:[0,100,2],L:[-10,80,0],R:[110,80,0]};
  const visible=spatialVisibility(points,[["A","B","C","D","E","F","G","H"]],[["L","R"]]);
  assert.deepEqual(visible.pieces.filter(p=>p.explicit).map(p=>p.hidden),[false,true,false,true,false]);
  assert.equal(visible.occluded([40,80,0]),false);
  assert.equal(visible.occluded([40,20,0]),true);
  const flat=spatialVisibility({...points,X:[0,0,-2]},[["A","B","X"]],[["L","R"]]);
  assert.equal(flat.pieces.filter(p=>p.explicit).length,1);
});
test("沿真实投影曲线反解拖动，快速跨大角、反向、端点与不动点",()=>{
  const path=a=>[87*Math.cos(a*Math.PI/180),21*Math.sin(a*Math.PI/180)+33*Math.cos(a*Math.PI/180)];
  const track=spatialTrack(0,180,37,path),origin=path(37);
  for(const a of [0,37,126,160.24,180,172.3,5.6]){
    const [x,y]=path(a);near(track.seek(x-origin[0],y-origin[1]),a,.001);
  }
  const straight=spatialTrack(-2,5,1,x=>[31*x+17,15*x-8]);
  near(straight.seek(310,150),5);near(straight.seek(-310,-150),-2);
  near(straight.seek(15,-31),1);
  assert.equal(spatialTrack(0,1,.5,()=>[1,1]),null);
  const interrupted=spatialTrack(0,1,.1,t=>{if(t===.5)throw Error("退化");return [t*300,2]});
  assert.ok(interrupted.seek(300,0)<.5);
});
test("变长方体切出倾斜多边形，面积周长与单位随约束点联动",()=>{
  const points={A:[0,0,0],B:[6,0,0],C:[6,4,0],D:[0,4,0],E:[0,0,5],F:[6,0,5],
    G:[6,4,5],H:[0,4,5],M:{along:["C","G"],at:"t"},N:{along:["D","H"],at:"t"}};
  const names=["A","B","M","N"];
  const spec={unit:"cm",points,controls:{t:{min:0,max:1,label:"棱上位置"}},faces:[names],
    measures:[{kind:"area",key:"S",points:names,label:"面积"},{kind:"perimeter",key:"p",points:names,label:"周长"},
      {kind:"volume",key:"V",points:["M","A","B","D"],label:"锥体积"}]};
  for(const t of [0,.1,.5,.9,1]){
    const model=solveSpatial(spec,{t}),data=evaluateSpatial({t},spec),r=Math.hypot(4,5*t);
    assert.deepEqual(model.drag,{M:"t",N:"t"});
    near(data.measurements.S,6*r);near(data.measurements.p,12+2*r);near(data.measurements.V,20*t);
    assert.deepEqual(model.values.map(m=>m.unit),["cm²","cm","cm³"]);
    assert.ok(Number.isFinite(spatialCamera(model).yaw));
  }
  assert.deepEqual(solveSpatial({...spec,drag:{}},{t:.2}).drag,{});
  const invalid=order=>({...spec,measures:[{kind:"area",key:"S",points:order,label:"面积"}]});
  assert.throws(()=>solveSpatial(invalid(["A","M","B","N"]),{t:.5}),/自交/);
  assert.throws(()=>solveSpatial(invalid(["A","B","M","D"]),{t:.5}),/不共面/);
});
test("面积支持凹多边形、共线分点与微小比例，不使用投影面积",()=>{
  const order=["A","M","B","C","D","E","F"];
  for(const k of [1e-6,1,1000]){
    const points=Object.fromEntries([[0,0],[1,0],[4,0],[4,1],[2,1],[2,3],[0,3]].map(([u,v],i)=>[order[i],[k*u,k*v,k*v]]));
    const model=solveSpatial({points,faces:[order],measures:[{key:"S",kind:"area",points:order,label:"面积"}]},{});
    near(model.values[0].value/k**2,8*Math.sqrt(2));
  }
});
test("二面角圆弧作于垂直于共棱的截面，线面角跟踪真实投影",()=>{
  const points={A:[0,0,0],B:[4,0,0],C:[0,3,0],P:{rotate:"C",axis:["A","B"],degrees:"t"}};
  const spec={points,controls:{t:{min:0,max:180,label:"翻折角"}},measures:[
    {key:"alpha",kind:"dihedral",points:["A","B","C","P"],label:"二面角"},
    {key:"beta",kind:"linePlaneAngle",points:["A","P","A","B","C"],label:"线面角"}]};
  for(const t of [0,25,45,90,112,157,180]){
    const m=solveSpatial(spec,{t});
    const [dihedral,angle]=m.values.map(item=>spatialAngleGuide(m.points,item));
    near(dihedral.angle,t);near(angle.angle,Math.min(t,180-t));
    near(dihedral.angle,m.values[0].value);near(angle.angle,m.values[1].value);
    for(const [x,y,z] of dihedral.arc){
      near(x,2);near(Math.hypot(y,z),.38*3);
    }
  }
});
