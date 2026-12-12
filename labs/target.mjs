// Pick a reachable inverse problem from this setup. Never assign points for
// a preselected button: re-evaluate the physical values on every input.
const n=x=>Number(x.toFixed(3));
export function targetFor(scene,s){
  switch(scene.kind){
    case "liquid":{
      const oil=scene.input.mode==="oil";
      const start=oil?s.oilDepth*s.oilDensity/1000:s.applied/(10*s.gravity);
      const to=oil?(start>6?4:8):start>0?-5:5;
      return {
        title:"让"+(to>0?"右侧":"左侧")+"水面比另一侧高 "+Math.abs(to)+" cm。",
        hint:oil?"调油层厚度或密度。改变管径只能改变各侧的移动量。":"改变气囊表压。负压会把左侧水位抬高。",
        value:(_,m)=>m.delta,
        goal:to,tolerance:.05,unit:"cm",label:"右水面 − 左水面"
      };
    }
    case "freeSurface":{
      const margin=s.tankHeight*Math.min(s.liquidFill,100-s.liquidFill)/100;
      const rise=Math.max(.5,Math.floor(Math.min(1.3*margin,2*s.tankWidth)*2)/2);
      const to=s.tankAccel>0?-rise:rise;
      return {
        title:"让"+(to>0?"左":"右")+"壁水深比另一侧多 "+rise+" cm，同时不溢水。",
        value:(_,m)=>m.leftDepth-m.rightDepth,
        hint:"拖橙点选加速度。水没有露底时，两壁水深差的大小是 |a|L/g。",
        condition:(s,m)=>!s.slosh&&m.overflow===0,
        unmet:"请回到静态，并让液面低于槽沿。",
        goal:to,tolerance:.08,unit:"cm",label:"左深 − 右深"
      };
    }
    case "opticalBench":{
      if("gap" in s)return null;
      const to=s.blocked<50?25:75;
      return {
        title:"让圆形透镜只透过 "+to+"% 的入射光。",
        value:(_,m)=>m.transmission,
        hint:"拖动直边挡板，透光比例取决于剩余的圆面积。",
        goal:to,tolerance:1,unit:"%",label:"通光比例"
      };
    }
    case "capillary":{
      return {
        title:"用两根不同粗细的管子，让实验管液面高出水槽 20 mm。",
        hint:"内径越小升降幅度越大，接触角跨过 90° 时升降方向改变。",
        value:(_,m)=>m.rise,
        condition:s=>Math.abs(s.bore-s.reference)>.001,unmet:"两根管的内径需不同。",
        goal:20,tolerance:.4,unit:"mm",label:"实验管平均高度"
      };
    }
    default:return null;
  }
}
export function checkTarget(task,s,m){
  const now=task.value(s,m);
  const remaining=task.goal-now;
  const qualified=!task.condition||task.condition(s,m);
  const reached=qualified&&Math.abs(remaining)<=task.tolerance+1e-10;
  const note=!qualified?task.unmet:reached?"已达到目标。":
    "还要"+(remaining>0?"增加 ":"减少 ")+n(Math.abs(remaining))+" "+task.unit+"。";
  return {reached,text:task.label+" "+n(now)+" "+task.unit+"。"+note};
}
