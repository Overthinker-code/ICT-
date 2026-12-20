import assert from "node:assert/strict";
import test from "node:test";
import {telescopeLesson} from "./telescope.mjs";
import {telescopeModel,telescopeLimits} from "../labs/telescope.mjs";

test("两镜共焦和任意镜距的出射斜率分别由薄透镜变换核对",()=>{
  const {defaults}=telescopeLesson("如何用双透镜搭一台开普勒望远镜？让光线穿过物镜与目镜，改变两镜间距观察出射光。");
  const limits=telescopeLimits(defaults);
  for(const eyepiece of limits.eyepiece){
    for(const spacing of [...limits.spacing,defaults.objective+eyepiece]){
      const model=telescopeModel({...defaults,eyepiece,spacing});
      for(const h of [-30,-5,0,12,30]){
        const y=h-spacing*h/defaults.objective;
        const slope=-h/defaults.objective-y/eyepiece;
        assert.ok(Math.abs(slope-model.ray(h).slope)<1e-12);
      }
      assert.equal(model.mode,spacing>600+eyepiece?"会聚":spacing<600+eyepiece?"发散":"平行");
    }
  }
});
test("开普勒望远镜适配多种单位，倍率和理想分辨极限由不同的参数决定",()=>{
  const a=telescopeLesson("开普勒望远镜的物镜焦距 600 mm、目镜焦距 50 mm、口径 60 mm。改变镜距，观察出射光，换短焦目镜能分辨更小的月坑吗？");
  const b=telescopeLesson("使用两片凸透镜制作望远镜，物镜和目镜焦距分别为60厘米和5厘米。口径6厘米，550nm");
  assert.deepEqual(a.defaults,b.defaults);
  const m=telescopeModel(a.defaults).readings;
  assert.equal(m.power,-12);
  assert.ok(Math.abs(m.lunar-4.29887)<.001);
  const next=telescopeLesson("把目镜焦距改为3cm",a);
  const changed=telescopeModel(next.defaults).readings;
  assert.equal(changed.power,-20);
  assert.equal(changed.lunar,m.lunar);
  const smaller=telescopeModel({...a.defaults,aperture:30}).readings;
  assert.equal(smaller.limit,2*m.limit);
});
test("不把其他镜型、数据不完整的计算、纯文本问题送进演示",()=>{
  for(const q of ["伽利略望远镜和开普勒望远镜有什么区别","显微镜与望远镜的目镜一样吗","开普勒望远镜的物镜焦距30cm，求放大率","开普勒望远镜的物镜焦距1m，目镜焦距5cm，镜距40cm","用文字解释开普勒望远镜，不要画图","开普勒第二定律","两个凸透镜成像","望远镜的物镜求角分辨率，波长3微米"])
    assert.equal(telescopeLesson(q),null);
});
test("并列数值共用单位，单独调整口径时保留原有离焦量",()=>{
  const a=telescopeLesson("开普勒望远镜的物镜和目镜焦距分别为600和50毫米，镜距640毫米。");
  assert.equal(telescopeModel(a.defaults).mode,"发散");
  const b=telescopeLesson("把物镜口径调到3厘米",a);
  assert.deepEqual(b.defaults,{...a.defaults,aperture:30});
  assert.equal(telescopeLesson("恢复共焦",b).defaults.spacing,650);
});
