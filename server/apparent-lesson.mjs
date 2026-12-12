import { independentExplanation, presentationMode, shortAnswerRequested } from "./subject-tools.mjs";
import { apparentPoint,apparentModel } from "../physics-mcp/studio/apparent.mjs";

const fmt=n=>String(Number(n.toPrecision(5)));
export function apparentLesson(question){
  if(typeof question!=="string" || question.length>220 || !independentExplanation(question) ||
     shortAnswerRequested(question)||presentationMode(question)==="text")return null;
  let q=question.normalize("NFKC").replace(/\s+|\$/g,"").replace(/\\(?:d?frac)\{(\d+)\}\{(\d+)\}/g,"$1/$2")
    .replace(/\\(?:text|mathrm)\{([^{}]+)\}/g,"$1").replace(/\^?\{?\\circ\}?/g,"°");
  const stick=/筷|吸管|直棒|木棒|玻璃棒|铅笔|竹竿|直杆/.test(q);
  const water=/水里|水中|水面|水下|水池|水底|水槽|水杯|水缸|水深|杯水|池水|池底|湖底|湖水|河底|河水|井水|井底|游泳池|浸入水|插入水|杯中|液面|液体/.test(q);
  const depthQ=/视深|显深|表观深度|看到的深度|看起来.{0,8}(?:浅|深)|显得.{0,4}浅|变浅|看上去.{0,10}浅|实际.{0,6}浅|位置.{0,6}偏|看鱼|鱼.{0,10}浅|虚像/.test(q);
  if(!(/视深/.test(q)||water&&(depthQ||stick&&/弯|折|断|光路|现象|偏|错位/.test(q))))return null;
  if(/不画|不出图|不演示|不搭建|文字即可|电场|电流|电压|磁场|电磁|光弹性|玻璃砖|板厚|多装置|分光|空气折射率|水面上方|没有给|没有提供|不能确定|条件够|够不够|是否足够/.test(q))return null;
  if(/只(?:问|用|要|需|看|作|写|说|给)|纯文|别画|不用(?:图|演示|实验)|不(?:要|需要)演示|演讲稿|教案|代码|编程|设计实验|实测|误差分析|证明|比喻|故事|成语|写一|英文|英语|题图|如图|条件不足|不知道|未知|缺少|原来|上一|刚才|上面那|保持不变|改成|改为|换成|激光|光速|波长|偏振|色散|折射率随|多层|两层|两种|两个容器|镜子|平面镜|透镜|棱镜|玻璃板|玻璃底|液面上方|水中看|水下看|从水里看|全反射|反射角|临界角|入射角|仰角|与水面|垂直于水面插|斜插角|移动距离|底部厚度|水平方向|速度|小孔|成像范围|角度差|计算误差|求证|严格推导|从水下|反向追踪|眼睛.{0,6}高度|恰好看见|看不见|看不到|捞鱼|折射率之比/.test(q))return null;
  if(stick&&/浮力|密度|沉底|压力|重力|受力|支点|力矩|杠杆|力学|排水量|粗细|真实长度|实际长度|几根/.test(q))return null;
  const p={depth:30,index:4/3,angle:stick?15:0,tilt:35,stick:Number(stick)};
  const read=(pattern,convert)=>{
    const m=pattern.exec(q);
    if(!m)return false;
    q=q.replace(m[0],"#");convert(m);return true;
  };
  const hasIndex=read(/(?:折射率|[nN])(?:近似|取值|取|为|是|等于|=|:)?(\d+(?:\.\d+)?)(?:\/(\d+(?:\.\d+)?))?/,m=>{p.index=+m[1]/+(m[2]??1);});
  let depthUnit;
  const hasDepth=read(/(?:实际水深|实际深度|实深|水深|水下|液面下|在水面下|水池深|池深|湖深|浸入深度|浸入水中深度|深度为|深为|深)(?:是|约|为|取|=|:)?(\d+(?:\.\d+)?)(mm|cm|m|毫米|厘米|米)(?![a-zA-Z/])/,m=>{depthUnit=m[2];p.depth=+m[1]*({mm:.1,毫米:.1,cm:1,厘米:1,m:100,米:100})[m[2]];});
  const tilt=read(/(?:筷子倾角|筷子与竖直方向(?:的夹角|成)|棒与竖直方向成)(?:为|取|=|:)?(\d+(?:\.\d+)?)(?:°|度)/,m=>{p.tilt=+m[1];});
  const angle=read(/(?:空气侧观察角|空气中的折射角|观察角|视线与法线(?:的夹角|成)|从法线偏离)(?:为|取|=|:)?(\d+(?:\.\d+)?)(?:°|度)/,m=>{p.angle=+m[1];});
  const vertical=/垂直(?:看|俯视|向下|观察|往|于水面看)|正上方|竖直向下|沿法线|近法线|正视|近轴/.test(q);
  const oblique=/斜看|斜视|斜着看|从侧面看|斜着观察/.test(q);
  if(tilt&&!stick||vertical&&angle&&p.angle!==0||vertical&&oblique||oblique&&angle&&p.angle===0)return null;
  if(vertical)p.angle=0;else if(oblique&&!angle)p.angle=45;
  if(stick&&/竖直插|垂直插|竖直放/.test(q)){if(tilt&&p.tilt!==0)return null;p.tilt=0;}
  if(/[\d=\-+°/]|[一二两三四五六七八九十百半]+(?:米|厘米|毫米|度|倍)|视#|显#|求实际|实际水深是多|实际多深|反推|倒推|求折射率|求水深/.test(q))return null;
  const numeric=/计算|多少|多深|数值|几米|几厘米|几倍|求视|求.{0,5}深度|算出/.test(q);
  if(numeric&&(!hasDepth||!hasIndex||oblique&&!angle||stick&&!vertical&&!angle))return null;
  if(/非水|油中|油里|酒精|糖水|盐水|海水|液体/.test(q)&&!hasIndex)return null;
  if(/视深.{0,4}(?:为|是|=|:)?#/.test(q)&&!hasDepth)return null;
  for(const [key,f] of Object.entries(apparentModel.fields))if(!Number.isFinite(p[key])||p[key]<f.min||p[key]>f.max)return null;
  const m=apparentPoint(p);
  const example=!hasDepth||!hasIndex||!angle&&oblique||stick&&!tilt;
  const opening=p.index===1?"两侧折射率相同，光线不偏折，视深和实深相同。":stick?
    "筷子仍然是直的。露出水面的部分把光直接反射进眼睛，水下部分的光经过折射，看到的位置发生偏移。"+
      (p.tilt===0&&!p.angle?"竖直放置又正对着看时，筷子两段可能仍在同一条视线上。":"两段看起来就在水面处错开了。"):
    "从空气中看水下物点，它通常比实际位置浅。靠近法线时，可以把实深除以水的折射率来估算视深。";
  const observation=(!angle&&!vertical&&!oblique&&!stick?"先按垂直观察计算。":"")+"空气侧的观察角为 "+fmt(p.angle)+"°，水下入射角约为 "+fmt(m.incidence)+"°。";
  const converted=depthUnit==="m"||depthUnit==="米"?"（"+fmt(m.apparent/100)+" m）":
    depthUnit==="毫米"||depthUnit==="mm"?"（"+fmt(m.apparent*10)+" mm）":"";
  const body=[
    opening+(example?"图中用示例补足未指定的条件。":"")+"实际深度为 "+fmt(p.depth)+" cm，折射率取 "+fmt(p.index)+"。"+(stick?"棕色标出真实的筷子，P 是水下端点。":"P 表示水下的真实物点。"),
    "**光从 P 走向眼睛**　沿两条实线从下往上看。角度从液面法线量起，入射角 $i$ 和空气侧折射角 $\\theta$ 满足 $n\\sin i=\\sin\\theta$。"+observation,
    "**反向延长两条邻近光线**　单凭一条出射光线，只能判断像在哪个方向。两条邻近出射光线反向延长，交点靠近虚像 P′。让两条光线的夹角趋近于零，图示剖面内的局部视深约为 **"+fmt(m.apparent)+" cm**"+converted+"。"+
      (angle&&p.angle>0?"这时用的是窄光束极限 $d'=d\\cos^3\\theta/(n\\cos^3 i)$。":""),
    "**垂直看，再斜着看**　接近法线时，$\\sin i\\approx\\tan i$，$\\sin\\theta\\approx\\tan\\theta$，得到 $d'\\approx d/n$，这里约为 **"+fmt(m.paraxial)+" cm**。拖动眼睛向右移，比较局部视深与近似值。斜视时，不同位置的光束不一定对应同一个像点。"
  ].join("\n\n");
  return {args:{type:"apparent_depth",parameters:p,output:"canvas"},linkedPlot:true,body};
}
