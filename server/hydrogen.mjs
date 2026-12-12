import { transition, validLevel, maxLevel, rydbergEnergy, spectralNumber, hc } from "../labs/hydrogen.mjs";

const boundary=/电离|游离|逸出|光电效应|光电子|电子伏特表|氢分子|氢离子|类氢|重氢|氘|氚|氦|锂|钠|汞|钾|氖|碳原子|氧原子|氮原子|铜原子|铷|氢弹|核能|聚变|核反应|反物质|量子数[ml]|核自旋|自旋|轨道半径|电子云|波函数|概率密度|薛定谔|塞曼|兰姆|精细结构|精确值|选择定则|禁戒|角动量|能级寿命|线宽|频移|红移|蓝移|多普勒|跃迁概率|辐射强度|激光|光放大|受激辐射|连续谱|散射|光合作用|量子纠缠|双光子|两个光子|多光子|碰撞|电子伏[特]?的?入射|加速电压|多次跃迁|级联|几种|多少种|几条|多少条|最多|所有可能|全部可能|各种可能|每种可能|所有谱线|几次跃迁|逐级|连续跃迁|分两步|分别跃迁|多少个光子|第几条|处于哪|是哪两个|哪个能级|能不能吸收|写代码|翻译|只用文字|不要图|不画图|只要答案|出题|编一道|考试题|证明|散文|歌词|氢能源|氢燃料|燃烧|ioniz|helium|sodium|selection rules|fine structure|isotopes/i;
const seriesNames=[
  /莱曼|赖曼|Lyman/i,/巴[尔耳]末|Balmer|H[αβγδεζ]/i,/帕[邢申]|Paschen/i,
  /布拉[开克]|Brackett/i,/普丰德|Pfund/i,/汉弗莱|Humphreys/i,
];
const digits="一二三四五六七八九";
const decimal=(value,places=4)=>Number(value.toFixed(places));
const requestEmission=/发射|发出|发光|放出|释放|辐射|降到|降至|退激|落到|跃迁回|emission|emit/i;
const requestAbsorption=/吸收|激发到|升到|升至|吸光|absorb|absorption/i;

function readLevels(raw,prior) {
  // Normalise only explicit level notation; leave unrelated numbers untouched
  // so a constraint we cannot represent is never silently dropped.
  if(/[+−-]\s*\d|\.\d/.test(raw))return null;
  let q=raw.replace(/(?:小学|初中|高中)?(?:1[0-2]|[1-9])年级|(?:初|高)[123](?!\d)/g,"")
    .replace(/\\(?:long)?(?:to|rightarrow)|→|⇒|⟶|->/g,"到").replace(/\\[()[\]]|\$|\s+/g,"")
    .replace(/(初态|初始|末态|终态|起点|终点|目标)(?:能级)?(?:换成|变成|调到|改为|改成|设为|为|是|=|:)(\d+)/g,"$1n=$2")
    .replace(/第?([一二三四五六七八九])(?=能级|级|层|激发态)/g,(_,s)=>String(digits.indexOf(s)+1))
    .replace(/第?(\d+)激发态/g,(_,n)=>"n="+(+n+1))
    .replace(/第?(\d+)(?:能级|级能级)/g,(_,n)=>"n="+n)
    .replace(/基态/g,"n=1");
  if(/[零一二两三四五六七八九十百]+(?:级|层|态|能级|激发态)|[十百]\d+|\d[spdf]\b|@/i.test(q))return null;
  const presented=[];
  q=q.replace(/(?:主量子数|能级|[nN])(?:是|为|=|:)?(\d+)/g,(_,n)=>{presented.push(+n);return "@";});
  // A pair written as “3→2”, “n=4 降到 2” or “1 到 n=3”.
  if(presented.length<2){
    q=q.replace(/(@|\d+)(?:态|级|层|的电子)?(?:直接)?(?:跃迁|跳|跃|降|升|回|落|变|激发|变化)?(?:到|至|为)(@|\d+)(?:级)?/,(_,a,b)=>{
      const old=presented.slice();
      presented.splice(0,presented.length,...[a,b].map(n=>n==="@"?old.shift():+n),...old);
      return "@到@";
    });
  }
  if(/\d/.test(q)||presented.length>2||presented.some(x=>!validLevel(x)))return null;
  if(presented.length===2){
    if(presented[0]===presented[1])return null;
    if(!/@.{0,24}(?:到|至|为|成|回|初态|末|终|和|与|之间|from|to).{0,14}@/i.test(q))return null;
    const unordered=/@(?:和|与)@|@、@之间/.test(q);
    if(unordered)presented.sort((a,b)=>requestAbsorption.test(q)?a-b:b-a);
    if(/末态.{0,5}@.{0,10}初态.{0,5}@/.test(q))presented.reverse();
    return presented;
  }
  if(presented.length===1){
    if(!prior)return null;
    if(/初态|初始|起点|起始|出发/.test(q))return [presented[0],prior.nTo];
    if(/末态|目标|终点|终态|跃迁到/.test(q))return [prior.nFrom,presented[0]];
    return null;
  }
  const families=seriesNames.map((pattern,i)=>pattern.test(q)?i+1:0).filter(Boolean);
  if(families.length>1)return null;
  const marks=q.match(/H[αβγδεζ]/gi);
  if(marks?.length>1)return null;
  const absorption=requestAbsorption.test(raw)&&!requestEmission.test(raw);
  if(prior && !families.length){
    const {nFrom,nTo}=prior;
    if(/反过来|反向|逆向|反转|倒过来|交换|对调/.test(q))return [nTo,nFrom];
    if(!requestAbsorption.test(raw)&&!requestEmission.test(raw))return [nFrom,nTo];
    return absorption?[Math.min(nFrom,nTo),Math.max(nFrom,nTo)]:[Math.max(nFrom,nTo),Math.min(nFrom,nTo)];
  }
  const lower=families[0]??(/紫外/.test(q)?1:/红外/.test(q)?3:2);
  const upper=marks?3+"αβγδεζ".indexOf(marks[0][1]):lower+1;
  return absorption?[lower,upper]:[upper,lower];
}

function description(levels) {
  const r=transition(levels);
  return "从 $n="+levels.nFrom+"$ 到 $n="+levels.nTo+"$，"+r.direction+"的光子能量约为 "+spectralNumber(r.photon)+" eV，真空波长约 "+spectralNumber(r.wavelength)+" nm，属于"+r.color+"。";
}
export function hydrogenLesson(question,previous) {
  if(typeof question!=="string"||question.length>220)return null;
  const q=question.normalize("NFKC").trim();
  if(boundary.test(q))return null;
  if(/最[大小高低长短]|数量|数目|全波段|日耳曼|莱曼(?:兄弟|公司|足球|球员)|是谁|发现者|哪一年|研究历史|发明|绿光|绿色|黄光|蓝光|量子计算|价电子|多电子|电磁场|普朗克常量.{0,6}求|比值|之比|几倍|升温|能量守恒定律的证明|hydrogenic/i.test(q))return null;
  const topic=/氢(?:原子|的?(?:发射|吸收)?(?:光谱|谱线|谱|能级))|hydrogen (?:atom|spectr|transition)/i.test(q) || seriesNames.some(p=>p.test(q));
  const generic=/(?:^|为什么|为啥|讲讲|解释|一下|看|知道|了解|，)原子(?:为什么|怎么|是怎么|的电子|为啥)?(?:会)?(?:发光|发射光子|吸收光子|能级跃迁)|^(?:为什么)?电子跃迁.{0,10}(?:光子|光谱|发光|能量差)/.test(q);
  const context=previous?.kind==="hydrogen" && /改|换|调|反过来|反向|倒过来|逆向|交换|对调|原来|刚才|再看|那.{0,7}呢|继续/.test(q) &&
    /跃迁|初态|末态|反过来|反向|逆向|倒过来|交换|对调|吸收|发射|光子|谱线|能级|n\s*=/i.test(q);
  if(!topic&&!generic&&!context)return null;
  if(!context&&!generic&&!/跃迁|过渡|能级|发光|发射|吸收|光子|谱线|光谱|波长|放光|氢谱|曼系|末系|邢系|开系|德系|莱系|H[αβγδεζ]|→|->|(?:降到|升到|到\s*n)|transition|emission|spectr|wavelength|series/i.test(q))return null;
  const prior=context?previous.defaults:null;
  const pair=readLevels(q,prior);
  if(!pair)return null;
  const [nFrom,nTo]=pair;
  if(!validLevel(nFrom)||!validLevel(nTo)||nFrom===nTo)return null;
  const defaults={nFrom,nTo,progress:100};
  const r=transition(defaults);
  if(seriesNames.some((pattern,i)=>pattern.test(q)&&r.lower!==i+1))return null;
  const mark=q.match(/H[αβγδεζ]/i);
  if(mark && "αβγδεζ".indexOf(mark[0][1])+3!==r.upper)return null;
  const goingDown=nFrom>nTo;
  const reverse={nFrom:nTo,nTo:nFrom,progress:100};
  const otherUpper=r.upper<maxLevel?r.upper+1:r.upper-1;
  const different=otherUpper>r.lower?
    {nFrom:goingDown?otherUpper:r.lower,nTo:goingDown?r.lower:otherUpper,progress:100}:
    {nFrom:goingDown?r.upper:r.lower-1,nTo:goingDown?r.lower-1:r.upper,progress:100};
  const larger=transition(different).photon>r.photon;
  const mechanism=goingDown?"氢原子中的电子从高能级跃迁到低能级，原子减少的能量由光子带走。":"在单光子吸收过程中，电子从低能级跃迁到高能级，光子提供的能量要与能级差匹配。";
  const discrete=/离散|不连续|光谱|谱线|为什么.{0,10}(?:颜色|波长)/.test(q)?
    "对于束缚电子，只有某些特定的能量能让它的量子态满足边界条件。能级差只能取特定值，所以原子会留下分立的谱线。":"";
  const correction=goingDown && requestAbsorption.test(q) && !requestEmission.test(q)?"这一步会放出光子。":
    !goingDown && requestEmission.test(q) && !requestAbsorption.test(q)?"末态能量更高，这一步需要吸收光子。":"";
  const opening=(context?"以刚才的能级为起点。":"")+discrete+correction+mechanism+description(defaults);
  const lower=r.lower;
  const line=r.wavelength>=380 && r.wavelength<=780?
    "谱带上"+(goingDown?"的亮线":"的暗线")+"标出这个波长。"+(lower===2&&r.upper===3?"常见资料里的 Hα 约 656.3 nm 是空气中的波长，真空波长略长。":""):
    "这个波长超出可见光范围，图中的虚线只标位置。";
  return {kind:"hydrogen",title:"氢原子 · 能级与光谱",defaults,input:{different},opening,
    quantities:{photon:{label:"光子能量",unit:"eV"},wavelength:{label:"真空波长",unit:"nm"},frequency:{label:"光子频率",unit:"THz"}},
    steps:[
      ["initial","找出初态和末态","横线代表原子允许的能量。图中展开了靠得很近的能级，间距不按比例，箭头只标出状态变化。取电离极限为零，氢原子能级近似为 $E_n=-\\frac{"+decimal(rydbergEnergy)+"}{n^2}\\,\\mathrm{eV}$。初态约 "+decimal(r.from)+" eV，末态约 "+decimal(r.to)+" eV。"],
      ["line","把能量差换成波长","光子能量取能量差的绝对值，$E_\\gamma=|E_{"+nTo+"}-E_{"+nFrom+"}|\\approx "+spectralNumber(r.photon)+"\\,\\mathrm{eV}$。由 $E_\\gamma=h\\nu=hc/\\lambda$，取 $hc\\approx "+decimal(hc,3)+"\\,\\mathrm{eV\\cdot nm}$，得真空波长 $\\lambda\\approx "+spectralNumber(r.wavelength)+"\\,\\mathrm{nm}$，频率约 "+spectralNumber(r.frequency)+" THz。"+line],
      ["reverse","反向跃迁，谱线位置不变",description(reverse)+"能量流向反过来，差值的大小不变。发射时出现亮线，连续光穿过能吸收该波长的气体时会出现暗线。"],
      ["different",larger?"拉大能量差":"缩小能量差",description(different)+(larger?"能量差增大，频率变高，波长变短。":"能量差减小，频率变低，波长变长。")+"拖动初态或末态可以继续比较。图中只讨论单次跃迁，忽略精细结构，不判断具体子能级间的跃迁是否允许。"],
    ]};
}
