import { independentExplanation, presentationIntent, presentationMode, shortAnswerRequested } from "./subject-tools.mjs";
import { windowReadings } from "../labs/window.mjs";

const fmt=n=>String(Number(n.toFixed(3)));
const named=/斯[涅奈捏]尔(?:之|的)?(?:天)?窗|斯涅耳(?:之|的)?窗|snell(?:['’]?s)?window/i;
const underwater=/水面(?:之|以)?下|水(?:下|中|底|里)|潜(?:水|到|在|入)|湖(?:底|水中|里)|海(?:底|中|里)|池底|泳池里|池子底/;
const circle=/窗口|天窗|圆[形圈盘窗]|小圆|圆的|圆[？?。！!，,]|圆$|一圈|圆锥|圆弧|圆片|圆环|圆斑|圆面|视野|视场|张角|范围|一小片|一小块|狭窄|压缩|缩小|多大一片|边缘|全反射/;
const reject=/空气(?:的)?折射率|玻璃|潜水镜|泳镜|油膜|透明板|水面起伏|波浪|曲面|涟漪|水波|倾斜水面|棱镜|透镜|水族箱|水缸|鱼缸|光纤|双缝|色散|光强|亮度|反射率|透过率|反射系数|偏振|衰减|折射率随|筷子|吸管|硬币|视深|折断|虚像|海市蜃楼|水下摄影|拍摄|照片|相机|鱼眼镜头|代码|程序|编程|绘画|写一|作文|故事|教案|翻译|英文|英语|求|计算|算出|算一|多少|几度|几倍|几米|推导|求证|证明|实测|误差|如图|图中|题图|这题|高考|条件不足|未知|已知|只看|只写|只说|只讲|不用演示|不要演示|别演示|不出图|无需画|不要画/;

function valid(s){
  return [["index",1.1,1.8],["angle",0,82],["depth",.25,8],["bearing",0,360]]
    .every(([key,lo,hi])=>Number.isFinite(s[key])&&s[key]>=lo&&s[key]<=hi);
}

export function windowLabLesson(question,previous){
  if(typeof question!=="string"||question.length>180)return null;
  const q=presentationIntent(question.normalize("NFKC")).replace(/\s+/g,"");
  if(!independentExplanation(q)||shortAnswerRequested(q)||presentationMode(q)==="text"||reject.test(q))return null;
  if(/太阳为什么|月亮为什么|太阳.{0,5}圆|月亮.{0,5}圆|发蓝|天为什么蓝|天空为什么蓝|散射|彩虹|电磁|声波|压力|压强|潜水艇|舷窗|透过窗|镜头|观景窗|玻璃窗|屏幕|水族馆|油中|油里|牛奶|酒精|表观深度|蜡烛|浮力|热量/.test(q))return null;
  const scene=named.test(q)||underwater.test(q) && /天(?:空|际|上)|看天|仰视|向上看|往上看|抬头|仰望|水面外|水面上方/.test(q) && circle.test(q);
  const sceneEdit=/(?:折射率|深度|水深)(?:再|稍微)?(?:调|改|换|变|增|减|提|降|加|翻|更|[大小]一|=\d|为\d)|潜深|潜得|潜到|下潜|游得更[浅深]|圆窗|窗缘|窗外的水面|水下偏角|视线偏角|全反射区/.test(q);
  const follow=previous?.kind==="windowLab"&&sceneEdit&&!/新问题|换一|另一个|不沿用|重新开始|另一道/.test(q)
    && /^(?:如果|假设|把|那|再|接着|上次|刚才|改|换|调|潜|我潜|继续|现在|圆窗|窗缘|窗外|折射率|游得|水深)|其余不变/.test(q)
    && !/激光|平面镜|光从|入射角|折射角|全反射棱镜|空气中|声速|压力|压强|密度|浮力|声波|速度|水压|颜色|变蓝|变红/.test(q);
  if(!scene&&!follow)return null;
  if(!follow&&/沿用|上一问|上一题|刚才|其他不变|其余不变/.test(q))return null;
  const base=follow?previous.defaults:{depth:2,index:1.333,angle:33,bearing:0};
  if(!base||!valid(base))return null;
  const s={depth:base.depth,index:base.index,angle:base.angle,bearing:base.bearing};
  let residual=q;
  // Only unambiguous edits to this active scene consume explicit numbers.
  // Word problems and air-side angles go back to the normal solver.
  if(follow){
    residual=residual.replace(/(?:水深|下潜深度|眼睛深度|深度|潜)(?:调到|改为|调成|改成|换成|变为|到|为|=)(\d+(?:\.\d+)?)(厘米|米|cm|m)(?![a-z/])/,
      (_,d,u)=>{s.depth=Number(d)/(u==="厘米"||u==="cm"?100:1);return "#";});
    residual=residual.replace(/折射率(?:调到|改为|调成|改成|换成|变为|为|=)(\d+(?:\.\d+)?)(?:\/(\d+(?:\.\d+)?))?/,
      (_,n,d)=>{s.index=Number(n)/Number(d??1);return "#";});
    residual=residual.replace(/(?:水下偏角|视线偏角)(?:改为|调到|调成|改成|换成|变为|为|=)(\d+(?:\.\d+)?)(?:°|度)/,
      (_,a)=>{s.angle=Number(a);return "#";});
    const deeper=/再深|[潜游].{0,2}更深|潜得深|(?:深度|潜深|水深)(?:翻倍|加倍|变大|增加)/.test(q);
    const shallower=/[潜游].{0,2}更浅|潜得浅|(?:深度|潜深|水深)(?:减半|减小|变小)/.test(q);
    const larger=/折射率.{0,2}(?:增加|增大|变大|调大|更大|大一|提高)/.test(q);
    const smaller=/折射率.{0,2}(?:降低|减小|变小|调小|更小|小一)/.test(q);
    if(larger&&smaller||(larger||smaller)&&s.index!==base.index)return null;
    if(larger||smaller)s.index=+((s.index+(larger ? .1 : -.1)).toFixed(6));
    if(deeper&&shallower || (deeper||shallower)&&s.depth!==base.depth)return null;
    if(deeper||shallower)s.depth*=deeper?2:.5;
    if((s.index!==base.index&&/折射率(?:保持)?不变/.test(q)) ||
       (s.depth!==base.depth&&/(?:水深|深度)(?:保持)?不变/.test(q)))return null;
  }
  if(!valid(s)||/[\d=+°/]|[一二三四五六七八九十两百半]+(?:米|厘米|度|倍)|分之|给定|半径为|半径是|对比.{0,3}(?:油|酒精)|透过.{0,5}镜/.test(residual))return null;
  const m=windowReadings(s);
  const depthEdited=follow&&s.depth!==base.depth;
  const indexEdited=follow&&s.index!==base.index;
  const start=(depthEdited?"眼睛深度从 "+fmt(base.depth)+" m 改到 "+fmt(s.depth)+" m，变化的是水面对应的圆的半径。":"")+
    (indexEdited?"演示中折射率从 "+fmt(base.index)+" 改为 "+fmt(s.index)+"，圆窗张角随之从 "+fmt(windowReadings(base).aperture)+"° 变为 "+fmt(m.aperture)+"°。":"")+
    (follow&&s.angle!==base.angle?"水下偏角调到 "+fmt(s.angle)+"°，现在看到的是"+(m.reflected?"水下景物的倒影。":m.skyAngle===90?"圆窗边缘。":"天空。"):"");
  const change=s.depth>4 ? .5 : 2;
  const opening=start+"水面平静时，整片天空的光进入水里后都挤进了头顶的一个圆锥。往四周看，天空边缘与正上方的夹角都相同，于是看起来像一扇圆窗。"+
    "窗外的水面像镜子，映出水里的景物。";
  return {kind:"windowLab",title:"水下仰望的圆窗",defaults:s,input:{},
    quantities:{critical:{label:"临界角",unit:"°"},aperture:{label:"圆窗张角",unit:"°"},radius:{label:"水面半径",unit:"m"},
      skyAngle:{label:"空气侧偏角",unit:"°"},reflected:{label:"全反射（1 是）"}},
    opening,
    steps:[
      ["window","把视线从正上方慢慢移开","沿金色光线看，从天空来的光进入水中后向法线偏折。所有角度都从竖直方向量起。空气折射率近似为 1，液体取 $n="+fmt(s.index)+"$。若空气侧角为 $i$，水下偏角为 $\\theta$，则 $\\sin i=n\\sin\\theta$。"],
      ["edge","找到天空的边缘","越靠近地平线，空气侧角越接近 $90^\\circ$。水下偏角的上限是 $\\theta_c=\\arcsin(1/n)\\approx "+fmt(m.critical)+"^\\circ$。从窗的一边经正上方量到另一边，整个圆窗的张角约 **"+fmt(m.aperture)+"°**。"],
      ["reflection","越过窗缘，看见水里的倒影","再往外拖，$n\\sin\\theta>1$，空气中找不到这样一条折射入眼的光线。此时到达眼睛的光从水下射向水面，入射角超过临界角，发生全反射。"],
      ["depth","改变深度，比较两张图","眼睛在水面下 $h$ 处，水面上对应圆的半径是 $r=h\\tan\\theta_c$。深度从 "+fmt(s.depth)+" m 调到 "+fmt(s.depth*change)+" m，半径从 "+fmt(m.radius)+" m 变为 "+fmt(m.radius*change)+" m。只改变深度，眼前的圆窗张角不变。调大折射率，张角才会变小。"]
    ]};
}
