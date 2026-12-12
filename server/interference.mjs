import { waveProbe } from "../labs/models.mjs";
import { chineseNumber } from "./experiment-input.mjs";

const units={cm:"cm",厘米:"cm",mm:"mm",毫米:"mm",米:"m",m:"m"};
const length={m:1,cm:.01,mm:.001};
const number=n=>Number(n.toPrecision(6));
const amplitudes=/振幅\s*(?:分别|各自)?\s*(?:改成|改为|调到|换成|设为|是|为|等于|=|:)?\s*(\d+(?:\.\d+)?)\s*(厘米|毫米|米|cm|mm|m)?\s*(?:和|与|及|、|,)\s*(\d+(?:\.\d+)?)\s*(厘米|毫米|米|cm|mm|m)(?![a-z/每])/i;
const commonAmplitude=/振幅\s*(?:都|均|同时|一起)\s*(?:改成|改为|调到|换成|设为|是|为|等于|=|:)?\s*(\d+(?:\.\d+)?)\s*(厘米|毫米|米|cm|mm|m)(?![a-z/每])/i;
const pathPart=/(?:路程差|波程差|路径差|程差|路程相差)\s*(?:改成|改为|调到|换成|设为|为|是|等于|=|:)?\s*(半|一|两|二|\d+(?:\.\d+)?)\s*(?:个|倍的?)?\s*(?:波长|λ)/;
const phasePart=/(?:初始?相(?:位)?差|相位差)\s*(?:改成|改为|调到|换成|为|等于|设为|设成|是|=)?\s*(\d+(?:\.\d+)?|[一二两三四五六七八九十百零]+)\s*(?:°|度)/;
const ratioPart=/振幅比\s*(?:改成|改为|调到|换成|设为|为|是|=)?\s*(\d+(?:\.\d+)?)\s*[:∶]\s*(\d+(?:\.\d+)?)/;
const parse=n=>n==="半"?.5:/^\d/.test(n)?Number(n):chineseNumber(n);

export function interferenceLesson(question,previous) {
  const q=question.normalize("NFKC").replace(/调成|改到|换为|调整为|改成了/g,"改为")
    .replace(/(初始?相(?:位)?差|相位差)\s*从\s*0\s*(?:度|°)?\s*(?:逐渐|慢慢)?(?:变成|调到|变到|改为|到|至)\s*180\s*(?:度|°)/,"$1为0°，再比较两源相差半个周期的情况");
  // Phase also occurs in circuits and function graphs. It only identifies this
  // experiment in a wave question or a continuation of the same wave setup.
  if (/交流电|电流|电压|阻抗|功率|电路|电容|电感|电磁波|函数|三角式|正弦图|余弦图|摆动|单摆|弹簧|代码|翻译|纯文字|不画图|不要图|别画/i.test(q))return null;
  const continuation=/沿用|刚才|上面|上一|上次|前一|之前|原来|接着|继续|同一|还是|保留|不变|保持|改成|改为|调到|换成|变为|更新图|再把|^那/.test(q);
  const follow=previous?.kind==="interference" && continuation && !/换一|另一|下[一个]题|新题|不沿用|重新开始/.test(q)
    && /波源|干涉|相位差|初相差|同相|反相|振幅|等幅|程差|路径差|等距|中垂线/.test(q);
  if(!follow && (!/干涉|相长.{0,8}相消|相位差|初相差|程差|路径差|合振幅|同频.{0,20}叠加/.test(q) ||
      !/水波|波源|两列.{0,5}波|声波|水面|机械波/.test(q)))return null;
  if(!follow && /沿用|刚才|上一题|其余不变|其他不变/.test(q))return null;
  if (/频率不同|不同频率|光程|双缝|薄膜|驻波|反射|光波|波长为|频率为|π|多普勒|折射|反相发|三列|三个|四分之|最大合振幅|最小合振幅|求最大|求最小/.test(q))return null;
  const common=q.match(commonAmplitude);
  const angle=q.match(phasePart),ratio=q.match(ratioPart),pair=common?[...common,common[1],common[2]]:q.match(amplitudes),gap=q.match(pathPart);
  const remaining=[angle,ratio,pair,gap].reduce((s,part)=>part?s.replace(part[0],""):s,q);
  if (/\d|[=＝]|半波长|程差为|相差.{0,6}度|振幅比为|频率不一/.test(remaining) || (ratio && pair))return null;
  const unequal=/振幅(?:改为|改成|变为)?(?:不同|不一样|不相等|不等)|不等(?:振)?幅/.test(q);
  const matching=/(?<!不)等(?:振)?幅|振幅(?:改为|改成|变为|调到|换成)?(?:相等|相同|一样)/.test(q);
  const same=/同相|初相相等|(?:初始?)?相位(?:相同|相等)/.test(q);
  const oppositeSource=/反相|反向振动|相位相反/.test(q);
  if ((same && oppositeSource) || (matching && unequal) || /不等距|不同相|不反相|不在中垂线|不是同相|不是反相|不等于|振幅减半|振幅加倍/.test(q))return null;
  const prior=follow?previous.defaults:null;
  if (prior && /振幅(?:保持)?不变/.test(q) && (common||pair||ratio||matching||unequal))return null;
  if (prior && /相(?:位)?差(?:保持)?不变/.test(q) && (angle||same||oppositeSource))return null;
  if (prior && /(?:程差|路径差)(?:保持)?不变/.test(q) && (gap || /中垂线|等距/.test(q)))return null;
  let ampLeft=prior?.ampLeft??1,ampRight=prior?.ampRight??(unequal?.6:1);
  let unit=prior?previous.input?.amplitudeUnit??"A":"A";
  if(pair) {
    unit=units[(pair[2]||pair[4]).toLowerCase()];
    ampLeft=+pair[1];ampRight=number(+pair[3]*length[units[pair[4].toLowerCase()]]/length[unit]);
    if([ampLeft,ampRight].some(n=>n<.01||n>500||Math.abs(n*100-Math.round(n*100))>1e-8))return null;
  } else if (ratio) {
    const scale=Math.max(+ratio[1],+ratio[2]);
    unit="A";ampLeft=+ratio[1]/scale;ampRight=+ratio[2]/scale;
    if(!(Math.min(ampLeft,ampRight)>0))return null;
  }
  const normalized=prior && matching && !pair && !ratio && Math.abs(ampLeft-ampRight)>=1e-8;
  if(normalized) {
    if(!/(?:改为|改成|调到|换成|变为|设为)(?:等幅|相等|相同|一样)/.test(q))return null;
    unit="A";ampLeft=ampRight=1;
  }
  const equal=Math.abs(ampLeft-ampRight)<1e-8;
  if((matching && !equal) || (unequal && equal))return null;
  const phase=angle?parse(angle[1]):oppositeSource?180:same?0:prior?.phase??0;
  const path=gap?parse(gap[1]):/中垂线|等距/.test(q)?0:prior?previous.input?.initialPath??0:0;
  if((same && phase%360!==0) || (oppositeSource && phase!==180) ||
      (path && /等距|中垂线|到达相位差|到达.{1,5}时.{0,4}相位差/.test(q)))return null;
  // On the source axis the signed path r_right - r_left equals -2x.
  // Use the positive convention if the question gives only the magnitude.
  if (!(phase>=0 && phase<=360 && path>=0 && path<=2.5) ||
      (path && phase%180!==0 && !Number.isInteger(2*path)) || (path && /左.{0,8}长|右.{0,8}短/.test(q)))return null;
  const defaults={ phase, spacing:3, probeX:path?-path/2:0, probeY:path?0:1.25, time:0, field:0, ampLeft,ampRight,frequency:.55 };
  const result=waveProbe(defaults);
  const residual=number(Math.abs(ampLeft-ampRight)),factor=number(result.amplitude);
  const setup=normalized?"改成等幅后，题目未指定共同振幅，图中用 A 作为单位。"
    :unit!=="A"?"两列波的振幅分别是 "+ampLeft+" "+unit+" 和 "+ampRight+" "+unit+"。"
    :ratio?"振幅比为 "+ratio[1]+"∶"+ratio[2]+"，把较大的振幅记为 A。"
    :equal?"两列波的振幅都记为 A。":"两列波的振幅为 "+number(ampLeft)+" A 和 "+number(ampRight)+" A。";
  const opposite=Math.abs(result.localPhase-180)<1e-8;
  const assumedPhase=!angle && !same && !oppositeSource && (!prior || previous.input?.assumedPhase===true);
  const specify=assumedPhase ?
    "同频只说明相位差不随时间漂移，不能单凭同频确定合振幅。图中先取两源同相。" : "";
  const energy=/能量/.test(q)?"相消处的位移可以为零，波场中的能量会重新分布。":"";
  const where=path?"P 到右源的距离比到左源长 "+path+" 个波长。":"P 到两个波源等距。";
  const local=number(result.localPhase);
  const amplitude=opposite ? equal?"两列波等幅反相，恰好抵消。":"两列波反相，但振幅不同，不能完全抵消。合振幅是 $|"+ampRight+"-"+ampLeft+"|="+residual+"$ "+unit+"。"
    :"P 处的合振幅为 "+factor+" "+unit+"。";
  return { kind:"interference",title:"双源干涉与相位差",defaults,
    input:{amplitudeUnit:unit,initialPath:path,assumedPhase},
    quantities:{path:{label:"路程差",unit:"λ"},localPhase:{label:"到达相位差",unit:"°"},amplitude:{label:"合振幅",unit}},
    opening:(!pair && !ratio && !angle && !gap && !prior && !/同相|反相|振幅|反向振动/.test(q)?"两列波相遇时，位移逐点相加。等幅波的波峰与波峰相遇时加强，波峰与波谷相遇时抵消。":specify+amplitude+setup)+energy+"图中两源同频，忽略传播衰减。可拖动探针 P，观察合振幅怎样变化。",
    steps:[
      ["reinforce",path?"路程差怎样改变相位":"先看正中间的探针",where+"初相差为 "+phase+"°，减去路程差对应的 "+number(path*360)+"°，按一圈 360° 折回后，到达相位差为 "+local+"°。"],
      ["cancel",opposite?"对照两列波同相的情形":"让两个同频波源反相",opposite?"把 P 移到等距点，初相差调到 0°。两个波峰相遇，合振幅达到 "+number(ampLeft+ampRight)+" "+unit+"。":"初相差调到 180°，中线上两列波反相。"+(equal?"两列波恰好抵消。":"仍有 "+residual+" "+unit+"。")],
      ["map","寻找加强区和减弱区","亮带是加强区，暗带是减弱区。"+(equal?"等振幅时，合振幅为 $2A|\\cos(\\Delta\\varphi/2)|$。":"要让合振幅为零，还需要把两源的振幅调成相同。")],
      ["trace","逐时刻相加","蓝线和橙线是两列波在 P 处的位移。把同一时刻的两个读数相加，就得到绿线。对照两个波峰的间隔，再把振幅调成相同，看它们在什么条件下会完全抵消。"],
    ]};
}
