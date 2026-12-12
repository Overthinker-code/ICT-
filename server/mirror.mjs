import { chineseNumber } from "./experiment-input.mjs";

const lengths = { m:1, 米:1, cm:.01, 厘米:.01, mm:.001, 毫米:.001, dm:.1, 分米:.1 };
const unitNames = { 米:"m", 厘米:"cm", 毫米:"mm", 分米:"dm" };
const token = /(\d+(?:\.\d+)?|\.\d+)\s*(厘米|毫米|分米|米|cm|mm|dm|m)(?![a-z/每])/gi;
const round = n => Number(n.toPrecision(10));
const closer = /(?:朝|向|往)(?:着)?(?:平面镜|镜[子面]?|前)|靠近|走近|接近|前进|前移|移近|缩短|减小|toward|closer/;
const farther = /远离|后退|退后|后移|后撤|背离|往后|向后|走远|移远|增大|增加|away|farther/;
const endpoint = /(?:到|至|(?:改|变|调|设|减|增)(?:成|为)|\bto|→)\s*$/;
const movement = /移动|走|退|靠近|前进|后移|远离|移近|移远|前移|平移|move|walk/;

export function mirrorLesson(query, previous) {
  if (typeof query!=="string") return null;
  const q=query.normalize("NFKC").toLowerCase().replaceAll("−","-")
    .replace(/(\d+|[一二两三四五六七八九十百]+)米(半|[零一二三四五六七八九]{1,2})(?=[，。！？、,?!；;处远\s]|$)/g,(_,a,b)=>{
      const main=Number.isFinite(Number(a))?Number(a):chineseNumber(a);
      return String(main+(b==="半" ? .5 : chineseNumber("零点"+b)))+"米";
    })
    .replace(/([零〇一二两三四五六七八九十百千]+(?:点[零〇一二三四五六七八九]+)?)(?=\s*(?:厘米|毫米|分米|米|cm|mm|dm|m\b))/g,
      word=>String(chineseNumber(word))).replace(/(?<![米\d])半米/g,"0.5米");
  // A continuation word alone gives no optical context. Only accept a complete
  // distance edit, never a new subject that happens to include a length.
  const edit=q.replace(token,"#").replace(/\s|[，。！？、,?!；;]/g,"");
  if(/#(?:的)?(?:高|长|宽)|#的平面镜/.test(edit))return null;
  const rayReview=previous?.kind==="mirror" && previous.input &&
    /^(?:继续|再|刚才|接着)(?:给我|帮我|讲讲|讲解|画出|画|看看|看|解释|展示|这个|刚才|原来|平面镜|的|一下)*(?:反射)?光路(?:图|吧|呢)?$/.test(edit);
  const follow=rayReview || previous?.kind==="mirror" && previous.input &&
    /^(?:请|再|继续|现在|接着|那|如果|我|把|让|它|物体|小熊|人|往|向|将|从刚才的位置)*(?:(?:物距|距离)(?:改成|改为|设为|调到|变为|缩短|增加)|靠近|走近|前进|前移|后移|退后|后退|远离|向前走|向后走|往后走|往前走|移近|移远|靠近镜面|远离镜面)#(?:呢|吧|后|求|问|画图|画出来|看看|物距|像距|间距|距离|物像|的|变为|是多少|多远|怎么变|如何变化|多少)*$/.test(edit);
  if (!follow && !/平面镜|镜子(?:前|后|里|中)|镜面成像|镜中像|离镜子|plane mirror/.test(q)) return null;
  if (q.length>260 || /镜头|凸|凹|透镜|焦距|折射|放大率|成像范围|身高|最小|物高|镜高|高度|镜长|长度|长为|高为|高达|[宽长高]\s*\d|夹角|倾斜|旋转|转动|倾角|两面|双镜|两块|多面|对放|相向|斜向|斜着|平行|翻转|左右颠倒|左右相反|上下颠倒|反射角|入射角|折断|速度|每秒|秒|半径|米半|分之|[°％%/]|-\s*\d|只用文字|不要画|不用图|text only|without a diagram|translate|convex|concave|angle|rotate|speed|height/.test(q)) return null;
  // The mirror is fixed. Do not silently treat moving the mirror as moving the object.
  if (/(?:^|[，,。；;]|不动|固定)\s*(?:平面镜|镜面|镜子)\s*(?:也|再|却|将|在)?(?:靠近|走近|前进|退后|后退|前移|后移|远离|移近|移远|移动)|原地不动|镜(?:子|面)?后方|退回|返回原|回到原|两个(?:人|物体)|两人|先.{0,20}(?:再|然后)|又走|又退/.test(q))return null;
  if (/(?:把|让|使|推|移动|转动|拉动)\s*(?:这[面块])?(?:平面镜|镜[子面]?)|(?:平面镜|镜子|镜面)(?:向|朝|往|被|离开|本身|在向|在朝|在往)|(?:将|把|使)(?:平面镜|镜[面子]?)(?:移动|靠近)|^平面镜移动|[，,。]镜子移动|mirror (?:moves|is moved)/.test(q)) return null;
  const parsed=[...q.matchAll(token)];
  const extra=q.replace(token,"");
  if (parsed.length>2 || /[\d=]|nan|几米|若干|不知.{0,4}物距|未知|千米|公里|半厘米|分之/.test(extra)) return null;
  const unit=follow?previous.input.unit:parsed[0]?.[2]??"cm";
  if (!Object.hasOwn(lengths,unit)) return null;
  const numbers=parsed.map(([,value,u])=>round(Number(value)*lengths[u]/lengths[unit]));
  if (numbers.some(v=>!Number.isFinite(v)||v<0||v>1e6||v!==0&&v<.0001)) return null;
  const before=i=>q.slice(i===0?0:parsed[i-1].index+parsed[i-1][0].length,parsed[i].index);
  const motionAt=i=>before(i)+(q.slice(parsed[i].index+parsed[i][0].length).match(/^\s*(?:towards?|closer|away|farther)\b/)?.[0]??"");
  const delta=(from,amount,phrase)=>{
    if(endpoint.test(phrase))return amount;
    if (closer.test(phrase)===farther.test(phrase))return NaN;
    return round(from+(closer.test(phrase)?-amount:amount));
  };
  let start=numbers[0], end;
  const demo=!numbers.length && !follow;
  if (demo) start=60;
  if (parsed.length && /(?:物像|物与像|物体和像|和像|与像|人与像|人和像|与[它他她]的像|离[它他她]的像).{0,8}$/.test(before(0))) return null;
  if (follow && numbers.length<=1) {
    start=previous.input.specified?previous.input.end:previous.input.start;
    if (numbers.length) end=delta(start,numbers[0],motionAt(0));
  } else if (numbers.length===2) {
    if (movement.test(before(0)) && !/(?:离|距|在|从|镜前|镜子前|物距|距离|为|是)\s*$/.test(before(0)))return null;
    end=delta(start,numbers[1],motionAt(1));
  } else if (numbers.length && (closer.test(before(0))||farther.test(before(0))||movement.test(before(0))) && !/(?:离|距|在|从|镜前|镜子前|物距|距离|为|是)\s*$/.test(before(0))) return null;
  if (!(start>0) || (end!==undefined && (!Number.isFinite(end)||end<0)))return null;
  const assigned=end!==undefined;
  if (!assigned) end=round(start*(farther.test(q)?1.5:.5));
  const label=unitNames[unit]??unit;
  const value=n=>round(n)+" "+label;
  const distance=round(Math.abs(start-end)), change=end===start?"不变":(end<start?"缩短":"增加")+"了 "+value(2*distance);
  const mode=end<start?"靠近":"远离";
  const opening=assigned
    ? "物体和虚像的距离从 **"+value(2*start)+"** 变为 **"+value(2*end)+"**，间距"+change+"。"
    : "平面镜里的像和物体关于镜面对称。物距和像距相等，所以物像间距是物距的两倍。"+(demo?"图中以物距 "+value(start)+" 为例。":"此时物距为 "+value(start)+"，物像间距为 "+value(2*start)+"。");
  return {
    kind:"mirror",title:"平面镜成像与物像间距",
    defaults:{distance:start,rays:rayReview?1:0},
    input:{start,end,unit:label,max:round(Math.max(start,end)*1.35),specified:assigned},
    quantities:{object:{label:"物距",unit:label},image:{label:"像距",unit:label},gap:{label:"物像间距",unit:label}},
    opening:opening+(/变大|变小|大小|一样大|等大/.test(q)?"镜中的像与物体等大。人靠近镜面时，像看起来更大，是因为它在眼前张开的视角变大了。":""),
    steps:[
      ["start","沿镜面法线量距离","镜面固定，物体到镜面的垂直距离为 "+value(start)+"。虚像在镜后同样远的位置，合起来是 "+value(2*start)+"。"],
      ["move",assigned?"对照移动后的位置":"试着移动物体",
        (assigned?"":"以一次拖动为例，")+(distance?"物体"+mode+"镜面 "+value(distance)+"，虚像也从另一侧"+mode+"镜面同样远。":"物体保持原位，虚像也不动。")+
        (end===0?"在理想点物体接触镜面的极限下，物像重合。":"此时物距和像距各为 "+value(end)+"，物像间距为 "+value(2*end)+"。")],
      ["rays","虚像为什么在镜后","实线表示光从物体射向镜面、再反射回镜前的路径。沿反射光线反向延长，虚线相交于镜后的像点。镜后没有实际光线会聚，所以是虚像。"],
    ],
  };
}
