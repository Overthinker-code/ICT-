// Pick a reachable inverse problem from this setup. Never assign points for
// a preselected button: re-evaluate the physical values on every input.
import {capillaryReadings} from "./capillary.mjs";
import {balanceReading} from "./balance.mjs";
import {sliceReadings} from "./slice.mjs";
import {populationModel} from "./sampling.mjs";
import {rollingRaceReadings} from "./rolling-race.mjs";
const n=x=>Number(x.toPrecision(5));
const tolerance=x=>Number(x.toPrecision(2));
const relativeHeight=s=>(1-Math.cos(s.releaseAngle*Math.PI/180))/(1-s.pegRatio/100);
export function targetFor(scene,s){
  switch(scene.kind){
    case "balance":{
      const r=balanceReading(s);
      if(!r||s.deskWidth<1)return null;
      const goal=n(s.deskWidth*(Math.abs(r.margin-s.deskWidth*.1)<.05 ? .2 : .1));
      return {
        title:"只平移尺子，使合重心在较近桌沿以内 "+goal+" cm。",
        value:(_,m)=>m.margin,goal,tolerance:.02,unit:"cm",label:"支撑余量",
        condition:v=>Object.keys(s).every(k=>k==="offset"||s[k]===v[k]),
        unmet:"其他条件已变化，请回到起点再平移。",
        hint:"看合重心到桌沿的距离，移向中间会增大余量。",
        guide:(v,m)=>m.margin<goal?"把合重心往桌面中间移，直到余量增大。":"把合重心向较近的桌沿移，注意保留正的余量。"
      };
    }
    case "slice":{
      const unit=scene.input.unit?scene.input.unit+"²":"平方单位";
      const start=sliceReadings(s).area;
      const peak=sliceReadings({...s,position:50}).area;
      // Parallel planes can cut a whole plateau of identical rectangles.
      // Don't offer an area challenge if no distinct interior target exists.
      for(const position of [25,16,36,8]){
        const goal=sliceReadings({...s,position}).area;
        if(!(goal>0&&goal<.97*peak&&Math.abs(goal-start)>.03*goal))continue;
        return {
          title:"只平移截面，让面积达到 "+n(goal)+" "+unit+"。",
          hint:"往盒心移，截面面积不会变小。往角落移，面积不会变大。",
          guide:(v,m)=>m.area<goal?"把截面向盒心移。试着找出关于盒心对称的两个解。":"把截面从盒心向外移，观察顶点怎样沿棱移动。",
          value:(_,m)=>m.area,goal,tolerance:tolerance(goal*.01),unit,label:"截面积",
          condition:v=>Object.keys(s).every(k=>["position","stage"].includes(k)||s[k]===v[k]),
          unmet:"方向或尺寸变了，点「回到起点」后只移动截面。"
        };
      }
      return null;
    }
    case "sampling":{
      const {variance}=populationModel(s.population,scene.input.probability);
      const goal=Math.sqrt(variance/(s.sampleSize<=25?4*s.sampleSize:16));
      return {title:"保持总体不变，调每组样本量，让均值的理论标准差约为 "+n(goal)+"。",
        value:(_,m)=>m.standardError,goal,tolerance:tolerance(goal*.002),unit:"",label:"理论标准差",
        guide:(v,m)=>(m.standardError>goal?"增大":"减小")+"每组样本量 n。标准差和 √n 成反比，与重复组数无关。",
        hint:"每组样本量增至 4 倍，均值的标准差减半。单加重复组数无效。",
        condition:v=>v.population===s.population,unmet:"换回原来的抽样总体，再调每组样本量。"};
    }
    case "pivot":{
      const goal=relativeHeight(s)>2.5?1.5:3;
      return {
        title:"让释放高度达到短半径的 "+goal+" 倍，观察绳子会不会松。",
        value:relativeHeight,goal,tolerance:.03,unit:"倍",label:"释放高度 / 短半径",
        hint:"释放角越大，初始高度越高。把钉子下移，短半径会变小。"
      };
    }
    case "rollingRace":{
      const r=rollingRaceReadings(s,scene.input);
      if(r.blocked||!r.arrivalGap)return null;
      const longer=s.slopeLength<=25;
      const length=Math.round((longer?s.slopeLength*4:s.slopeLength/4)*10)/10;
      const goal=r.arrivalGap*Math.sqrt(length/s.slopeLength);
      return {
        title:"只改坡长，让最早和最晚触线相差 "+n(goal)+" s。",
        value:(_,m)=>m.arrivalGap,goal,tolerance:tolerance(goal*.01),unit:"s",label:"触线时间差",
        condition:v=>v.slopeAngle===s.slopeAngle&&v.wheelRadius===s.wheelRadius&&v.accelG===s.accelG,
        unmet:"请点「回到起点」，保持坡角、半径和重力加速度不变。",
        hint:"从静止开始匀加速，坡长增至 4 倍，所需时间和时间差都变为 2 倍。"
      };
    }
    case "liquid":{
      const oil=scene.input.mode==="oil";
      const start=oil?s.oilDepth*s.oilDensity/1000:s.applied/(10*s.gravity);
      const to=oil?(start>6?4:8):start>0?-5:5;
      return {
        title:"让"+(to>0?"右侧":"左侧")+"水面比另一侧高 "+Math.abs(to)+" cm。",
        hint:oil?"调油层厚度或密度。改变管径只能改变各侧的移动量。":"改变气囊表压。负压会把左侧水位抬高。",
        guide:(v,m)=>oil?(m.delta<to?"增加油层厚度或密度。":"减小油层厚度或密度。")+"管径改变的是两边各自的移动量。":
          "把左端表压调"+(to>m.delta?"高":"低")+"。正表压会让右侧更高，负表压则相反。",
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
      if("gap" in s){
        const goal=-1.5*s.focal2;
        const to=Math.abs(s.gap-s.focal-.6*s.focal2)<.03*s.focal2?-2*s.focal2:goal;
        return {title:"只改镜距，让出射光反向延长线交在第二片左侧 "+n(-to)+" cm。",
          hint:"从镜距等于第一片焦距开始，逐渐加大镜距，在两焦距之和以前找负像距。",
          value:(_,m)=>m.imageDistance,goal:to,tolerance:tolerance(Math.abs(to)*.01),unit:"cm",label:"第二片像距",
          guide:(v,m)=>v.gap>=v.focal+v.focal2?"先把镜距减到两焦距之和以下，观察反向延长线。":
            (m.imageDistance>to?"增大":"减小")+"镜距，在第一片焦距与两焦距之和之间找负像距。",
          condition:v=>v.focal===s.focal&&v.focal2===s.focal2,unmet:"焦距已变，点「回到起点」后只改镜距。",
          missing:"出射光平行，没有有限像距。先减小镜距。"};
      }
      const to=s.blocked<50?25:75;
      return {
        title:"让圆形透镜只透过 "+to+"% 的入射光。",
        value:(_,m)=>m.transmission,
        hint:"拖动直边挡板，透光比例取决于剩余的圆面积。",
        guide:(v,m)=>(m.transmission>to?"多遮一点":"少遮一点")+"。注意看圆孔剩余的面积比例。",
        goal:to,tolerance:1,unit:"%",label:"通光比例"
      };
    }
    case "capillary":{
      const to=Math.abs(capillaryReadings(s).rise-20)<.5?30:20;
      return {
        title:"用两根不同粗细的管子，让实验管液面高出水槽 "+to+" mm。",
        hint:"内径越小升降幅度越大，接触角跨过 90° 时升降方向改变。",
        guide:(v,m)=>v.contact>=90?"先把接触角调到 90° 以下，让液面高于槽面。":
          (m.rise>to?"增大内径或增大接触角":"减小内径或减小接触角")+"，留意 A 管的平均高度。",
        value:(_,m)=>m.rise,
        condition:s=>Math.abs(s.bore-s.reference)>.001,unmet:"两根管的内径需不同。",
        goal:to,tolerance:.4,unit:"mm",label:"实验管平均高度"
      };
    }
    default:return null;
  }
}
export function checkTarget(task,s,m){
  const now=task.value(s,m);
  if(!Number.isFinite(now))return {reached:false,text:task.missing||"当前条件无法读数，先回到起点。",hint:task.hint};
  const remaining=task.goal-now;
  const qualified=!task.condition||task.condition(s,m);
  const reached=qualified&&Math.abs(remaining)<=task.tolerance+1e-10;
  const note=!qualified?task.unmet:reached?"已达到目标。":
    "还要"+(remaining>0?"增加 ":"减少 ")+n(Math.abs(remaining))+(task.unit?" "+task.unit:"")+"。";
  const hint=qualified&&task.guide?task.guide(s,m):task.hint;
  return {reached,hint,text:task.label+" "+n(now)+(task.unit?" "+task.unit:"")+"。"+note};
}
