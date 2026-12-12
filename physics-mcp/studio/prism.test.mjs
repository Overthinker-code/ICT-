import assert from "node:assert/strict";
import test from "node:test";
import { Script } from "node:vm";
import { prismModel,prismRay,renderPrism } from "./prism.mjs";

const p={angle:48,apex:60,index:1.52,dispersion:.02,wavelength:550,white:1};
const close=(actual,want,tolerance=1e-9)=>assert.ok(Math.abs(actual-want)<tolerance,actual+" != "+want);
const sin=degrees=>Math.sin(degrees*Math.PI/180);

test("棱镜所有边界设置的两次折射服从斯涅尔定律，光线确实穿过棱镜的正确面",()=>{
  for(const apex of [45,55,60,75])for(const angle of [0,15,32.8,60,80])
    for(const index of [1.45,1.52,1.8])for(const dispersion of [0,.02,.08])for(const wavelength of [400,550,700]){
      const m=prismRay({apex,angle,index,dispersion,wavelength});
      close(m.indexAtWave*sin(m.first),sin(angle));
      close(m.first+m.second,apex);
      assert.ok(m.second>=0&&m.first>=0);
      const [x,y]=m.entry,[u,v]=m.boundary;
      assert.ok(y>0&&y<1&&v>0&&v<1&&x<0&&u>0);
      close(x,-m.base*y);close(u,m.base*v);
      close(Math.atan2(v-y,u-x)*180/Math.PI,apex/2-m.first);
      if(m.exit!==null){
        close(m.indexAtWave*sin(m.second),sin(m.exit));
        close(m.deviation,angle+m.exit-apex);
        assert.equal(m.bounce,null);
      }else{
        assert.ok(m.second>m.critical&&m.deviation===null);
        const [s,t]=m.bounce;
        assert.equal(t,1);assert.ok(Math.abs(s)<=m.base);
        close(Math.atan2(t-v,s-u)*180/Math.PI,m.direction);
        close(m.direction+apex/2,180-m.second);
      }
    }
});
test("第一面入射角减小到临界位置时光线擦面射出，只有部分波段还能透射",()=>{
  const angle=prismRay(p).threshold,c={...p,angle};
  assert.equal(prismRay(c).exit,90);
  assert.equal(prismRay(c,400).exit,null);
  assert.ok(prismRay(c,700).exit>0);
  assert.equal(prismRay({...c,angle:angle-.01}).exit,null);
  assert.ok(prismRay({...c,angle:angle+.01}).exit<90);
  assert.equal(prismModel.solve(c).at(0).spread,null);
});
test("色散参数与所选波长的定义一致，单色模式不虚构白光角宽",()=>{
  close(prismRay(p,400).indexAtWave-prismRay(p,700).indexAtWave,p.dispersion);
  close(prismRay(p,550).indexAtWave,p.index);
  close(prismModel.solve({...p,dispersion:0}).at(0).spread,0);
  assert.equal(prismModel.solve({...p,white:0}).at(0).spread,null);
  assert.ok(prismModel.solve(p).at(0).spread>0);
  new Script(renderPrism({parameters:p}).match(/<script>([\s\S]*)<\/script>/)[1]);
});
