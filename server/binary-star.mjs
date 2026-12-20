import { binaryFrame } from "../labs/binary-star.mjs";
import { independentExplanation, presentationMode, shortAnswerRequested } from "./subject-tools.mjs";

const fmt=x=>String(+x.toFixed(4));
const unit=(label,unit)=>({label,unit});
const ranges={inclination:[0,90],massA:[.5,4],massB:[.5,4],separation:[.1,5],resolution:[2000,100000]};
function parse(text,previous){
  const q=text.normalize("NFKC").replace(/\s+/g,"");
  const follow=previous?.kind==="binaryStar" && /改成|改为|调到|调成|换成|继续|如果把/.test(q);
  if(!/双星|两[颗个]恒星|两[颗个]星.{0,16}(?:质心|绕转|谱线|红移|蓝移|光谱|公转)|binary(star|system)/i.test(q)&&!follow)return;
  if(!/公转|轨道|角速度|线速度|谱线|光谱|视向|双星系统|质心|周期|orbit|倾角|分辨本领|星间距|光谱测速|分辨率/i.test(q)||
    /椭圆|偏心率|三星|黑洞|中子星|引力波|洛希|食双星|光变|碰撞|并合|相对论|代码|三体|吸积|演化|行星|双星座|质量比.{0,5}[:∶]|别画|不画|不要假设|不要示例|图中|原图/.test(q))return;
  const values=follow?{...previous.defaults}:{massA:2,massB:1,separation:1,inclination:60,phase:32,resolution:18000};
  if (/天文单位每|轨道半径|各自半径|半长轴|距地球|距我们|距离地球/.test(q)) return;
  const assigned=new Set();
  let bad=false;
  const put=(key,n)=>{
    const [lo,hi]=ranges[key];
    if(assigned.has(key)||n<lo||n>hi)bad=true;
    assigned.add(key);values[key]=n;
  };
  let rest=q.replace(/(\d+(?:\.\d+)?)(?:和|与|及|、|,)(\d+(?:\.\d+)?)(倍?太阳质量|M☉)/gi,"$1$3、$2$3");
  let count=0;
  rest=rest.replace(/([AB])?(?:星)?(?:质量)?(?:是|为|等于|改成|改为|=)?(\d+(?:\.\d+)?)(?:倍?太阳质量|M☉)/gi,(_,star,n)=>{
    put("mass"+(star?.toUpperCase()||(++count===1?"A":"B")),+n);return "";
  });
  rest=rest.replace(/(\d+(?:\.\d+)?)(?:au|天文单位)/gi,(_,n)=>{put("separation",+n);return "";})
    .replace(/倾角(?:是|为|改成|改为|调到|调成|=)?(\d+(?:\.\d+)?)(?:度|°)/g,(_,n)=>{put("inclination",+n);return "";})
    .replace(/(?:分辨本领R?|分辨率R?|R=)(?:为|=|调到|改为)?(\d+)/gi,(_,n)=>{put("resolution",+n);return "";});
  if(!follow&&count===1&&/各|均为|都是/.test(q)&&!assigned.has("massB"))put("massB",values.massA);
  if((follow&&!assigned.size)||bad||/\d/.test(rest)||/[-−]\d|[一二三四五六七八九十半]倍?太阳质量/.test(q)||
     !follow&&assigned.has("massA")!==assigned.has("massB"))return;
  return values;
}

export function binaryStarLesson(q,previous){
  if(typeof q!=="string"||!independentExplanation(q)||presentationMode(q)==="text"||shortAnswerRequested(q))return null;
  const defaults=parse(q,previous);
  if(!defaults)return null;
  const {massA,massB,separation,inclination,resolution}=defaults;
  const m=binaryFrame(defaults);
  const ratio=fmt(massA/massB);
  const opening="双星绕共同质心转动，两星与质心始终共线，各自转过的角度相同。离质心越远，同一时间走过的弧就越长，线速度越大。";
  const orbit="采用孤立圆轨道模型，未指定量取示例值。A、B 质量分别为 "+massA+" 和 "+massB+" 倍太阳质量，间距 "+separation+" AU。由 $m_A r_A=m_B r_B$ 和 $r_A+r_B=a$，两星轨道半径分别为 "+fmt(m.radiusA)+" 和 "+fmt(m.radiusB)+" AU。用年、天文单位和太阳质量计算，$P^2=a^3/(m_A+m_B)$，周期约 "+fmt(m.period)+" 天。";
  const velocity="按 $v=2πr/P$，两星速率分别为 "+fmt(m.speedA)+" 和 "+fmt(m.speedB)+" km/s。视向速度半振幅 $K=v\\sin i$。"+
    (inclination?"取倾角 "+inclination+"°，从两条曲线可反推质量比 $m_A/m_B=K_B/K_A≈"+ratio+"$。":"正面看两条曲线都为零，改成侧面看才能从振幅比反推质量比。")+
    "只测两条视向速度曲线和周期，通常只能确定总质量乘 $\\sin^3 i$，还需独立测量倾角才能得到真实质量。";
  const spectrum="以静止波长 656.28 nm 的氢谱线为例，扣除系统整体运动后，低速近似 $Δλ/λ≈v_r/c$。倾斜轨道上拖动曲线，远离的一颗红移，靠近的一颗蓝移。R = "+resolution+" 时一个分辨单元约 "+fmt(m.threshold)+" nm。线距达到这个值只是初步判据，实际还受线宽与噪声影响。";
  return {kind:"binaryStar",title:"双星轨道与光谱测速",input:{},defaults,opening,
    quantities:{period:unit("公转周期","天"),elapsed:unit("相位对应时间","天"),projectedMass:unit("总质量 × sin³ i","M☉"),
      velocityA:unit("A 视向速度","km/s"),velocityB:unit("B 视向速度","km/s"),splitting:unit("谱线间距","nm"),threshold:unit("分辨单元","nm")},
    steps:[["orbit","为什么周期相同",orbit],["velocity","从速度曲线反推质量比",velocity],["spectrum","望远镜能分开两条谱线吗",spectrum]]};
}
