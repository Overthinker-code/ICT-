import { lensState } from "../labs/lens.mjs";
import { chineseNumber } from "./experiment-input.mjs";

const units={cm:1,厘米:1,mm:.1,毫米:.1,dm:10,分米:10,m:100,米:100};
const length=/(\d+(?:\.\d+)?|\.\d+)(厘米|毫米|分米|米|cm|mm|dm|m)(?![a-z/每])/g;
const clean=n=>Number(n.toPrecision(9));

function parseDistances(q) {
  const values=[...q.matchAll(length)];
  const rest=q.replace(length,"");
  if (/[\d%°/+\-−]|厘米|毫米|分米|米半|十几|几倍|半个|一半|倍数|倍大|分之|[三四五六七八九十百]倍/.test(rest)) return;
  let focal, objectDistance, end, previous=0;
  for (const match of values) {
    const before=q.slice(previous,match.index);
    previous=match.index+match[0].length;
    const value=clean(Number(match[1])*units[match[2]]);
    if (!(value>=.1&&value<=10000)) return;
    if (/(?:焦距|焦长|f)(?:为|是|等于|=|:|约为)?$/.test(before) && focal===undefined) focal=value;
    else if (/(?:物距|u|物体距|物体离|镜前|距(?:离)?(?:它|镜面|透镜|凸透镜|光心)|离(?:它|透镜|凸透镜|光心))(?:为|是|等于|=|:|约为|从|由)?$/.test(before) &&
        !/(?:像|光屏|屏幕)[^,。;]{0,4}(?:离|距)/.test(before) && objectDistance===undefined) objectDistance=value;
    else if (objectDistance!==undefined && /^(?:处|的位置)?[,]?(?:再|然后)?(?:将物体|把物体|物距)?(?:变|改|移|移动|减小|增大|缩短|调)?(?:到|为|至|→)$/.test(before) && end===undefined) end=value;
    else return;
  }
  if (objectDistance!==undefined && focal===undefined) return;
  if (objectDistance!==undefined && [objectDistance,end].some(d=>d!==undefined&&(d<.2*focal || d>6*focal))) return;
  return {focal,objectDistance,end};
}

function resultText(u,f) {
  const state=lensState(f,u);
  if(state.kind==="focus")return "物距等于焦距，来自同一物点的出射光平行，有限距离的光屏接不到清晰的像。";
  return "物距为 "+u+" cm 时，像在透镜"+(state.imageDistance<0?"左":"右")+"侧 "+clean(Math.abs(state.imageDistance))+
    " cm 处，成"+state.label+"。";
}

function calculation(u,f) {
  const {imageDistance:v,magnification:m,kind}=lensState(f,u);
  if(kind==="focus")return "薄透镜公式给出 $1/v=1/f-1/u=0$，出射光平行，所以没有有限像距，放大率也没有有限值。";
  const equalOrApprox=(a,b)=>a===b?"=":"\\approx ";
  const value=clean(v),scale=clean(m);
  return "由 $1/f=1/u+1/v$ 得 $v=fu/(u-f)$。代入厘米数，"+
    "$v=\\frac{"+f+"\\times "+u+"}{"+u+"-"+f+"}"+equalOrApprox(value,f*u/(u-f))+value+"$ cm。"+
    "放大率 $m=-v/u"+equalOrApprox(scale,-f/(u-f))+scale+"$。"+
    (v<0?"像距为负，像在物体这一侧。放大率为正，像正立。":"像距为正，像在透镜另一侧。放大率为负，像倒立。");
}

// An isolated converging thin lens, with a real object on its left.
export function lensLesson(question) {
  const q=question.normalize("NFKC").toLowerCase().replace(/\s/g,"")
    .replace(/(?:东西|物体|蜡烛|烛焰|物块)(?:摆|放)(?:在|到)?(?:镜前|透镜前)?(?=[\d.零一二两三四五六七八九十百])/g,"物距")
    .replace(/像在(?:哪|什么位置)|像(?:有多|是大是)小/g,"像距")
    .replace(/(?:蜡烛|物体|烛焰|物块|小灯泡)(?:由|从)(?=\d)/g,"物距从")
    .replace(/(?:推|拉|挪|靠近)到(?=\d)/g,"移到")
    .replace(/像(?:会|将)?(?:怎样|怎么|如何)(?:变化|变)/g,"成像变化")
    .replace(/(?<![.\d])2倍焦距/g,"两倍焦距").replace(/(?<![.\d])1倍焦距/g,"一倍焦距")
    .replace(/(?:物距|u)(?:=|为|是|等于)(?:2f|焦距的[两二]倍)(?![\d.a-z])/g,"物体在两倍焦距处")
    .replace(/(?:物距|u)=f(?![a-z\d])/g,"物距等于焦距")
    .replace(/([零〇一二两三四五六七八九十百千]+(?:点[零〇一二三四五六七八九]+)?)(?=厘米|毫米|分米|米|cm|mm|dm|m\b)/g,
      text=>String(chineseNumber(text)));
  if (!/凸透镜/.test(q) || !/成像|光路|物距|像距|倒立|放大|缩小|虚像|实像|等大|焦点/.test(q) || q.length>170) return null;
  if (/凹|平面镜|多片|两[个块片]|第二[块片个]|组合|厚透镜|望远镜|显微镜|折射率|曲率|液体|水中|遮|挡|色散|倾斜|转动|移动凸透镜|透镜移动|透镜向|物高|像高|身高|物像距|物屏距|间距|求焦距|焦距多少|测焦距|距离和|像距为|物体在右|透镜右侧|题图|如图|实验步骤|实验方案|选项|只要答案|只用文字|不要图|不要画|别画|不画|无需图|求证|推导公式|平行光入射/.test(q)) return null;
  if (/不(?:要|用|需要|想).{0,4}(?:图|画布|可视化)|(?:纯|只要|仅用)文字|[二两三四五六七八九十]倍(?!焦距)|移动.{0,5}(?:速度|每秒)|(?:镜|光屏)之间/.test(q))return null;
  const parsed=parseDistances(q);
  if(!parsed)return null;
  const f=parsed.focal??10;
  const equal=/等大|一样大|一样高|大小相同|大小相等|[两二]倍焦距处/.test(q);
  const focus=/在(?:凸透镜的?|透镜的?|左)?(?:焦点|一倍焦距)(?:处|上|时|,|。|\?|$)|物距(?:等于|就是|为|是)(?:一倍)?焦距/.test(q);
  if (equal && (focus || /(?:虚像|正立).{0,6}(?:倒立|实像)/.test(q))) return null;
  const ratio=equal ? 2 : focus ? 1 : /虚像|焦[点距]以?内|放大镜/.test(q) ? .5 :
    /缩小|[两二]倍焦距以外/.test(q) ? 3 : /放大|[两二]倍焦距之间/.test(q) ? 1.5 : 2;
  const u=parsed.objectDistance??clean(f*ratio);
  const end=parsed.end;
  if (parsed.objectDistance!==undefined && end===undefined && (/如何移动|移动多少|还需|移到|改成/.test(q) || equal && u!==clean(2*f) || focus && u!==f))return null;
  const example=parsed.focal===undefined?"图中以焦距 "+f+" cm 为例。":"";
  const correction=equal && /虚像|正立/.test(q)?"单个凸透镜对实物不能形成正立等大的虚像。":"";
  const answer=equal && parsed.objectDistance===undefined ?
    "物体应放在透镜前的 **两倍焦距处**"+(parsed.focal!==undefined?"，即 **"+u+" cm**":"")+"。像在透镜另一侧的两倍焦距处，是倒立、等大的实像。" :
    (parsed.objectDistance===undefined&&!focus?"以图中物体为例，":"")+resultText(u,f);
  const useGiven=parsed.objectDistance!==undefined || focus || /虚像|焦[点距]以?内|放大镜|缩小|放大/.test(q);
  const given=useGiven && !equal ? calculation(u,f) : "";
  const motion="物距从 $2f$ 以外减小到 $f$ 与 $2f$ 之间，实像由缩小变成放大，离透镜越来越远。";
  return {
    kind:"lens",title:"凸透镜成像与物距",defaults:{focal:f,objectDistance:u},input:{end},
    quantities:{imageDistance:{label:"像距 v（右正左负）",unit:"cm"},magnification:{label:"放大率 m（倒立为负）",unit:""}},
    opening:correction+answer+example+"图中物体在左侧，光从左往右传播。"+(given?"\n\n"+given:""),
    steps:[
      ["given","从物体顶端画两条光线","一条平行于主光轴，折射后通过右焦点。另一条通过光心，传播方向不变。"+(u>f?"两条出射光相交处就是实像顶端。":u<f?"出射光的反向延长线交于虚像顶端。":"两条出射光彼此平行。")],
      ...(end===undefined?[]:[["moved","移到题设的另一个位置",resultText(end,f)+calculation(end,f)]]),
      ...(useGiven && !equal ? [
        ...((end??u)===f?[]:[["focus","对照焦点处的光路","把物体移到 $u=f$ 处，两条出射光彼此平行，没有有限像距。"]]),
        (end??u)<=f?["near","移到焦点外再比较","现在物体在一倍与两倍焦距之间。出射光在透镜右侧实际相交，可以用光屏接到倒立、放大的实像。"]:
          ["inside","移到焦点内再比较","现在物体在焦点以内。出射光并不相交，沿虚线反向延长才会相交，形成正立放大的虚像。"]
      ] : [
      ["equal","为什么两倍焦距处等大","薄透镜公式是 $\\frac1f=\\frac1u+\\frac1v$，放大率 $m=-v/u$。倒立等大时 $m=-1$，所以 $v=u$，代入得到 $u=v=2f$。"+(end===undefined?motion:"")],
      ["focus","物体恰好到达焦点","此时 $u=f$，出射光彼此平行，没有有限像距。继续向透镜移动，留意光线的反向延长线。"],
      ["inside","焦点内形成正立虚像","物距小于焦距时，出射光发散。反向延长线在物体一侧相交，得到正立、放大的虚像，光屏接不到它。物体越靠近透镜，虚像也越近，放大倍数越小。"],
      ]),
    ],
  };
}
