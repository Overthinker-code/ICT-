import {independentExplanation,presentationMode,shortAnswerRequested} from "./subject-tools.mjs";

// Qualitative sign predictions only. Numeric textbook questions, particles
// with a specified mass/charge and bounded fields go to the physics planner.
export function orbitLesson(question){
  if(!question||question.length>180||presentationMode(question)==="text"||
    !independentExplanation(question)||shortAnswerRequested(question))return;
  const q=question.normalize("NFKC").replace(/\s/g,"");
  if(!/磁场/.test(q)||!/电荷|负电|正电|带电|粒子/.test(q)||
    !/轨迹|弯|转向|偏|方向|往哪|运动|演示|图解|画|切换/.test(q)||
    /[\d=θ°]|电子|质子|离子|中子|比荷|两种粒子|多个粒子|螺旋|入射角|重力|计算|求出|多大|多少|证明|斜射|回旋加速器|高考|原题|电场|变化的|非匀强|磁场随|有界|边界|离开磁场|磁场区域|相对论|翻译|只要|不要画|别画|只用文字|从右|向左|向上运动|向下运动|速度向上|速度向下|由上|由下|平行于磁场/.test(q))return;
  const inside=/纸面?向[里内]|入纸面|指向纸[内里]|纸面[里内]/.test(q);
  const outside=/纸面?向外|出纸面|指向纸外|纸面外/.test(q);
  if(!/水平|向右|从左|由左/.test(q)||inside===outside)return;
  const positive=/正电(?!子)|带正/.test(q.replace(/正负电荷/g,""));
  const negative=/负电|带负/.test(q.replace(/正负电荷/g,""));
  if(positive===negative)return;
  const charge=negative?-1:1,field=inside?-2:2;
  const p={mass:1,charge,field,speed:2,turnAngle:90};
  const direction=charge*field>0?"下":"上";
  const body=[
    "粒子起初向**"+direction+"方**弯曲。把入射方向定为向右，纸面向外为正。"+(inside?"叉号表示磁场朝纸里。":"圆点表示磁场朝纸外。")+
      "由 $\\vec F=q\\vec v\\times\\vec B$ 得到入射时 $F_y=-qvB$。"+(negative?"负电荷受力与右手定则给出的叉乘方向相反。":"正电荷受力与叉乘方向相同。"),
    "拖着粒子走过四分之一圈。磁力一直指向圆心，与速度垂直，不做功。速率不变，轨道半径 $r=mv/|qB|$。"+
      "为演示方向，采用示例值 $m=1\\,\\mathrm{kg}$、$q="+charge+"\\,\\mathrm{C}$、$B="+field+"\\,\\mathrm{T}$、$v=2\\,\\mathrm{m/s}$，忽略其他力。"+
      "按这组设置，半径为 1 m，转过 90° 需要 $\\pi/4$ s。只反转电荷或磁场，轨迹会向另一侧弯。两个都反转，方向恢复。"
  ].join("\n\n");
  return {args:{type:"magnetic",parameters:p,output:"canvas"},linkedPlot:true,body};
}
