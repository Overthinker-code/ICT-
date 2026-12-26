import { binaryFrame } from "../labs/binary-star.mjs";
import { chineseNumber } from "./experiment-input.mjs";
import { independentExplanation, presentationMode, shortAnswerRequested } from "./subject-tools.mjs";

const fmt=x=>String(+x.toFixed(4));
const unit=(label,unit)=>({label,unit});
const ranges={inclination:[0,90],massA:[.5,4],massB:[.5,4],separation:[.1,5],resolution:[2000,100000]};
const term="(\\d+(?:\\.\\d+)?|[零〇一二两三四五六七八九十百]+)";
const proportion = new RegExp("(?:质量(?:之)?比|m_?a[:∶/]m_?b)(?:约为|等于|为|是|改成|改为|调到|调成|=|:)?"+term+"[:∶比/]"+term, "i");
const part="(?:\\d+(?:\\.\\d+)?|[零〇一二两三四五六七八九十百千]+(?:点[零〇一二两三四五六七八九]+)?)";
const fraction=new RegExp("("+part+")分之("+part+")|("+part+")[/⁄]("+part+")|("+part+")%|([1-9一二两三四五六七八九])成(?![\\d零一二三四五六七八九半])|一半","g");
const numeric=v=>typeof v==="number"||/^\d/.test(v)?Number(v):chineseNumber(/^[百千]$/.test(v)?"一"+v:v);

// Shares of the total and a quotient of two masses are different inputs.
// Only infer the complement of a single share when its owner is explicit.
function massShares(text) {
  const matches=[...text.matchAll(fraction)];
  if(!matches.length||matches.length>2)return;
  const prefix=text.slice(0,matches[0].index);
  if(!/(?:总质量|质量(?:占比|份额|分数|占比率)|质量.{0,4}占|占.{0,5}质量)(?:的|分别|为|是|各|占|比|=|:|约|改为|调到)*$/.test(prefix))return;
  const shares=matches.map(([,d,n,a,b,p,tenths])=>{
    if(d)return numeric(n)/numeric(d);
    if(a)return numeric(a)/numeric(b);
    if(p)return numeric(p)/100;
    return tenths?numeric(tenths)/10:.5;
  });
  if(shares.some(x=>!(x>0&&x<1)))return;
  const order=prefix.match(/([AB])星?(?:、|与|和|,|及|:|∶)([AB])星?[^AB]*$/i);
  const owner=part=>part.match(/([AB])星?(?:的)?(?:质量)?(?:分别)?(?:占|为|是|质量占比)/i)?.[1]?.toUpperCase();
  const first=order?.[1]?.toUpperCase()??owner(prefix);
  if(order&&order[1].toUpperCase()===order[2].toUpperCase())return;
  if(shares.length===1){
    if(!first&&!/(?:一颗|一星|甲星|第一颗|其中一个|各占)/.test(prefix))return;
    if(/各占/.test(prefix)&&shares[0]!==.5)return;
    shares.push(1-shares[0]);
  }else{
    const middle=text.slice(matches[0].index+matches[0][0].length,matches[1].index);
    if(!/^(?:和|与|及|、|,|;|。|另|其余|分别|而|[AB甲乙])/.test(middle)||
        /距离|周期|倾角|速率|速度|半径|亮度|时间|星间距/.test(middle))return;
    const second=owner(middle);
    if(second&&second===(first??"A"))return;
  }
  if(Math.abs(shares[0]+shares[1]-1)>1e-12)return;
  if(first==="B"||!first&&/乙星[^甲乙]*$/.test(prefix))shares.reverse();
  const masses=scaledMasses(...shares);
  if(!masses)return;
  return {masses,rest:text.replace(fraction,"")};
}

// Choose an exact point on the two 0.1-M☉ sliders. Prefer ordinary integer
// examples. A ratio outside the representable set must not be rounded.
function scaledMasses(left,right) {
  const [a,b]=[left,right].map(numeric);
  if(!(a>0&&b>0&&Number.isFinite(a+b)))return;
  if([a,b].every(v=>v>=.5&&v<=4&&Number.isInteger(v*10)))return [a,b];
  for(let i=1;i<=4;i++){
    const j=Math.round(i*b/a);
    if(j>=1&&j<=4&&Math.abs(j*a-i*b)<=Number.EPSILON*4*i*b)return [i,j];
  }
  for(let i=40;i>=5;i--){
    const j=Math.round(i*b/a);
    if(j>=5&&j<=40&&Math.abs(j*a-i*b)<=Number.EPSILON*4*i*b)return [i/10,j/10];
  }
}
function parse(text,previous){
  const q=text.normalize("NFKC").replace(/\s+/g,"");
  const follow=previous?.kind==="binaryStar" && /改成|改为|调到|调成|换成|继续|如果把/.test(q);
  if(!/双星|(?:一对|两[颗个])恒星|两[颗个]星.{0,16}(?:质心|绕转|谱线|红移|蓝移|光谱|公转)|binary(star|system)/i.test(q)&&!follow)return;
  if(!/公转|轨道|角速度|线速度|速率比|谱线|光谱|视向|双星系统|质心|周期|orbit|倾角|分辨本领|星间距|光谱测速|分辨率/i.test(q)&&!follow||
    /椭圆|偏心率|三星|黑洞|中子星|引力波|洛希|食双星|光变|碰撞|并合|相对论|代码|三体|吸积|演化|行星|双星座|别画|不画|不要假设|不要示例|图中|原图/.test(q))return;
  const values=follow?{...previous.defaults}:{massA:2,massB:1,separation:1,inclination:60,phase:32,resolution:18000};
  if (/天文单位每|(?:轨道半径|各自半径)(?!的?之?比)|半长轴|距地球|距我们|距离地球/.test(q)) return;
  const assigned=new Set();
  let bad=false;
  const put=(key,n)=>{
    const [lo,hi]=ranges[key];
    if(assigned.has(key)||n<lo||n>hi)bad=true;
    assigned.add(key);values[key]=n;
  };
  let rest=q.replace(/(\d+(?:\.\d+)?)(?:和|与|及|、|,)(\d+(?:\.\d+)?)(倍?太阳质量|M☉)/gi,"$1$3、$2$3");
  const ratio=rest.match(proportion);
  const hasShares=!ratio&&/分之|%|一半|[\d一二两三四五六七八九十百](?:[/⁄]|成)/.test(rest);
  if(hasShares){
    const parsed=massShares(rest);
    if(!parsed||/求.{0,8}(?:周期|各自质量|各自速度)|保持.{0,5}质量|[负−-](?:\d|[一二三四五六七八九十])/.test(q))return;
    put("massA",parsed.masses[0]);put("massB",parsed.masses[1]);
    rest=parsed.rest;
  }
  if(ratio){
    if (/总质量|质量和|求.{0,8}(?:周期|各自质量|各自速度)|保持.{0,5}质量/.test(q))return;
    const masses=scaledMasses(ratio[1],ratio[2]);
    if(!masses)return;
    if(/B星?(?:、|与|和|:|∶|比)A星?的?质量/i.test(q))masses.reverse();
    put("massA",masses[0]);put("massB",masses[1]);
    rest=rest.replace(ratio[0],"");
  }
  if(/分之|一半|%|⁄|[一二两三四五六七八九]成|质量(?:之)?比(?:是|为|改为|=|:)?[零〇一二两三四五六七八九十百]|质量.{0,6}倍/.test(rest.replace(/\d+(?:\.\d+)?倍太阳质量/g,"")))return;
  let count=0;
  rest=rest.replace(/([AB])?(?:星)?(?:质量)?(?:是|为|等于|改成|改为|=)?(\d+(?:\.\d+)?)(?:倍?太阳质量|M☉)/gi,(_,star,n)=>{
    put("mass"+(star?.toUpperCase()||(++count===1?"A":"B")),+n);return "";
  });
  rest=rest.replace(/(\d+(?:\.\d+)?)(?:au|天文单位)/gi,(_,n)=>{put("separation",+n);return "";})
    .replace(/倾角(?:是|为|改成|改为|调到|调成|=)?(\d+(?:\.\d+)?)(?:度|°)/g,(_,n)=>{put("inclination",+n);return "";})
    .replace(/(?:分辨本领R?|分辨率R?|R=)(?:为|=|调到|改为)?(\d+)/gi,(_,n)=>{put("resolution",+n);return "";});
  if(!follow&&count===1&&/各|均为|都是/.test(q)&&!assigned.has("massB"))put("massB",values.massA);
  const equal=/(?<![不非])等质量|质量(?:都|完全|恰好|大小)?(?:相等|一样|相同)(?!吗|么)/.test(q);
  if(equal){
    if(!assigned.has("massA")&&!assigned.has("massB")){
      if(follow)return;
      values.massA=values.massB=1;
    }else if(values.massA!==values.massB)return;
  }
  if((follow&&!assigned.size)||bad||/\d/.test(rest)||/[-−]\d|[一二三四五六七八九十半]倍?太阳质量/.test(q)||
     !follow&&assigned.has("massA")!==assigned.has("massB"))return;
  return {values,illustrative:!!ratio||hasShares,hasShares,example:!follow&&!assigned.has("massA")};
}

export function binaryStarLesson(q,previous){
  if(typeof q!=="string"||!independentExplanation(q)||presentationMode(q)==="text"||shortAnswerRequested(q))return null;
  const parsed=parse(q,previous);
  if(!parsed)return null;
  const {values:defaults,illustrative,hasShares}=parsed;
  const {massA,massB,separation,inclination,resolution}=defaults;
  const m=binaryFrame(defaults);
  const ratio=fmt(massA/massB);
  const shares=hasShares?"按题设，A、B 分别占总质量的 "+fmt(100*massA/(massA+massB))+"% 和 "+fmt(100*massB/(massA+massB))+"%。":parsed.example?"在这组示例中，":"";
  const [fast,slow]=massA<massB?["A","B"]:["B","A"];
  const factor=Math.max(m.speedA,m.speedB)/Math.min(m.speedA,m.speedB);
  const comparison=massA===massB?"两颗星的质量相同，线速度大小相等。":
    fast+" 星较轻，离质心更远，线速度更大，"+(Math.abs(factor-Math.round(factor))<1e-9?"是 ":"约为 ")+slow+" 星的 "+fmt(factor)+" 倍。";
  const speedRatio=fmt(massB/massA);
  const relation=Math.abs(Number(speedRatio)-massB/massA)<1e-12?"=":"\\approx ";
  const opening=shares+comparison+"双星绕共同质心转动，两星与质心始终共线，各自转过的角度相同。离质心越远，同一时间走过的弧就越长。"+
    (illustrative?"按题给质量比，$v_A/v_B=r_A/r_B=m_B/m_A"+relation+speedRatio+"$。改变星间距，两星的速率都会改变，速率比保持不变。仅凭质量比不能确定绝对速率，下面取一组符合比例的质量演示。":"");
  const orbit="采用孤立圆轨道模型，未指定量取示例值。A、B 质量分别为 "+massA+" 和 "+massB+" 倍太阳质量，间距 "+separation+" AU。由 $m_A r_A=m_B r_B$ 和 $r_A+r_B=a$，两星轨道半径分别为 "+fmt(m.radiusA)+" 和 "+fmt(m.radiusB)+" AU。用年、天文单位和太阳质量计算，$P^2=a^3/(m_A+m_B)$，周期约 "+fmt(m.period)+" 天。";
  const velocity="按 $v=2πr/P$，两星速率分别为 "+fmt(m.speedA)+" 和 "+fmt(m.speedB)+" km/s。视向速度半振幅 $K=v\\sin i$。"+
    (inclination?"取倾角 "+inclination+"°，从两条曲线可反推质量比 $m_A/m_B=K_B/K_A≈"+ratio+"$。":"正面看两条曲线都为零，改成侧面看才能从振幅比反推质量比。")+
    "只测两条视向速度曲线和周期，通常只能确定总质量乘 $\\sin^3 i$，还需独立测量倾角才能得到真实质量。";
  const spectrum="以静止波长 656.28 nm 的氢谱线为例，扣除系统整体运动后，低速近似 $Δλ/λ≈v_r/c$。倾斜轨道上拖动曲线，远离的一颗红移，靠近的一颗蓝移。R = "+resolution+" 时一个分辨单元约 "+fmt(m.threshold)+" nm。线距达到这个值只是初步判据，实际还受线宽与噪声影响。";
  return {kind:"binaryStar",title:"双星轨道与光谱测速",input:{},defaults,opening,
    quantities:{period:unit("公转周期","天"),elapsed:unit("相位对应时间","天"),projectedMass:unit("总质量 × sin³ i","M☉"),
      velocityA:unit("A 视向速度","km/s"),velocityB:unit("B 视向速度","km/s"),splitting:unit("谱线间距","nm"),threshold:unit("分辨单元","nm"),speedRatio:unit("轨道速率比 A/B","")},
    steps:[["orbit","为什么周期相同",orbit],["velocity","从速度曲线反推质量比",velocity],["spectrum","望远镜能分开两条谱线吗",spectrum]]};
}
