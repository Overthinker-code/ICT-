import { diffusionFactor, particles } from "../labs/diffusion.mjs";

// One dilute tracer in still water. This is a concentration demonstration,
// not a model of stirring, bulk flow, membranes or a calibrated time series.
export function diffusionLesson(question, previous) {
  if(typeof question!=="string")return null;
  const q=question.normalize("NFKC").replace(/\s/g,"");
  const old=previous?.kind==="diffusion"?previous.defaults:null;
  const follow=old && (
    /(?:墨滴|水温|扩散|这杯水|上一杯水|那颗粒子)/.test(q) && /继续|接着|刚才|上面|上次|再看|改成|换成|调到|调高|调低|升到|降到|升温|降温|温度变化|还会|停止/.test(q)
    || /^(?:那|再|我想|如果|把|请|现在|温度)*(?:改成|换成|调到|升到|降到)\d+(?:°[cC]|摄氏度|度)(?:呢|看看|怎么样|会怎样)?[?!。]*$/.test(q)
  );
  const dye=/墨水|墨汁|墨滴|色素|染料|红墨|蓝墨/.test(q);
  if(/不用画|不要演示|别演示|纯文字|只给文字|仅文字|油墨|玻璃板|纸张|热量|沸点|冰点|温度计|热胀冷缩|水蒸气|加热棒|电热|比热|热传导|热平衡|大气|气压|气温|热辐射|涂料|扩散模型/.test(q))return null;
  if(!follow && !(dye && /水|杯|液体/.test(q) && /扩散|散开|散布|均匀|搅拌|粒子|分子|温度|晕开|变色|热水|冷水|布朗/.test(q)))return null;
  if(q.length>180 || /生物|细胞|培养|渗透|反应|沉降|沉淀|漂浮|分层|挥发|空气|气体|气味|固体|纸上|宣纸|水彩|画画|绘画|颜料画|水墨画|打印|代码|程序|求解|方程|推导|测量|实验步骤|实验方案|具体操作|对照组|设计实验|多长时间|需要多久|几秒|几分|几小时|求扩散|实际速率|精准|精确|不要画|别画|只用文字|不用图|只要答案|仅用文字|文字解释即可|不要图|不要可视化/.test(q))return null;
  if(/搅拌|对流/.test(q.replace(/(?:不|无|未|没有|不用|忽略|不考虑|不需要)(?:用力|主动|额外|人为|进行)?(?:搅拌|对流)/g,"")))return null;
  const typed=/([+-]?\d+)(?:°[cC]|摄氏度|度)/g;
  const given=[...q.matchAll(typed)].map(m=>Number(m[1]));
  if (given.length>2 || given.some(t=>t<10 || t>80) || (given.length===2 && given[0]===given[1]))return null;
  if (/\d|[零一二三四五六七八九十百]+(?:度|摄氏度|倍|毫升|秒|分钟)|[=%]|翻倍|减半/.test(q.replace(typed,"")))return null;
  if(!follow && !given.length && /多少倍|多大|多少秒|给定|题设/.test(q))return null;
  const base=follow?old.temperature:25;
  const lower=/冷水|低温|调低|降温/.test(q);
  const higher=/热水|高温|调高|升温/.test(q);
  const temperature=given[0] ?? (lower&&!higher?10:higher&&!lower?60:base);
  const pair=given.length===2?given:follow && base!==temperature?[base,temperature]:[temperature,temperature>40?20:60];
  const [cool,warm]=[...pair].sort((a,b)=>a-b);
  const diffusivity=follow?old.diffusivity:1;
  const factor=t=>Number(diffusionFactor(t,diffusivity).toFixed(3));
  const questionHeat=given.length>0 || lower || higher || /水温|温度/.test(q);
  const comparison="模型中，同样的粒子在 "+warm+" °C 水中的扩散系数约是 "+cool+" °C 时的 "+
    Number((diffusionFactor(warm)/diffusionFactor(cool)).toFixed(2))+" 倍。";
  const opening=questionHeat?comparison+"水温升高，分子热运动加剧，水的黏度也降低。":
    /停止|不动|静止了/.test(q)?"颜色均匀后，粒子仍在运动。相邻区域间双向交换的粒子数平均相当，宏观上就看不到持续的净迁移。":
    "水看起来静止，水分子却一直在做无规则热运动。它们不断碰撞墨水中的微粒，使微粒随机移动。起初墨滴附近粒子多，平均向外越过边界的粒子多于从外面回来的，颜色就逐渐散开。";
  return {
    kind:"diffusion",title:"墨水扩散与粒子运动",
    defaults:{progress:0,temperature,diffusivity,trace:1},
    input:{cool,warm},
    quantities:{center:{label:"中央区",unit:"个"},outer:{label:"其余六区",unit:"个"},relativeD:{label:"相对扩散系数",unit:"倍"}},
    opening:opening+"图中模拟 "+particles+" 个示踪粒子在静水中的二维运动。忽略对流和沉降，演示进度不对应实际秒数。",
    steps:[
      ["walk","追踪一颗粒子","点选蓝色粒子，橙线标出它最近走过的路径。它会折返，也会偶然回到起点附近，单颗粒子没有固定的前进方向。"],
      ["spread","看整杯水的分布","下方七根柱依次对应七个等宽区域。回到初态，粒子集中在中央区。播放后，中央区的数量整体下降，各区逐渐接近。均匀分布时，每区平均有 "+(particles/7)+" 个粒子，实际读数会在附近波动。"],
      ["cool","在 "+cool+" °C 看分布","固定演示进度和粒子的随机序列。以 25 °C、倍率 1 为参照，这一组的相对扩散系数约为 "+factor(cool)+"。记下中央区还剩多少粒子。"],
      ["warm","换成 "+warm+" °C 比较","在相同进度下，相对扩散系数约为 "+factor(warm)+"。对同样大小的球形微粒，稀溶液中可近似取 $D\\propto T/\\eta$，其中 $T$ 是绝对温度，$\\eta$ 是水的动力黏度。调节参数会按新条件重算整段模拟。"],
    ],
  };
}
