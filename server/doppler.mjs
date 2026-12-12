import {dopplerAt} from "../labs/doppler.mjs";

const show=n=>String(Number(n.toPrecision(5)));
const example={sourceSpeed:30,soundSpeed:340,frequency:680,distance:16,time:-1.2};
const exclusions=/光波|星系|量子|频移雷达|光学|光谱|红移|蓝移|相对论|雷达|超声|激波|音爆|超音速|超声速|跨声速|马赫|风速|有风|逆风|顺风|强风|水下|在水中|海水|介质流动|多径|回声|反射|干涉|散射|反弹|障碍|回波|测距|碰撞|质量|能量|功率|响度|音量|声强|声压|分贝|血流|医疗|测量|反求|反推|采样率|傅里叶|代码|编程|乐谱|翻译|写一篇|不要画|不要图|不用图|不用画|纯文字|只用文字|不要演示|只给答案|别画|不想看图/;
const movingObserver=/(?:我|你|人|观察者|观测者|听者|接收者|探测器|麦克风|听众|乘客)(?:也|以|正|在|向|的|朝|将|沿|和|与|匀速|迎面|随){0,5}(?:运动|跑|走|移|靠近|远离|骑|开车|坐|车上|速度|速率|追|驶|开着|\d)|我在车里|坐在|乘坐|跟着车|两辆|两列|另一辆|另一列|另一台|第二辆|两车|彼此|相向|相对运动|同时运动|加速|减速|变速|弯道|转弯|转圈|圆周|往返|掉头|两声源|双声源|静止声源|声源不动|声源静止/;

function readParameters(q,prior) {
  const defaults={...(prior?.defaults??example)};
  const seen=new Set();
  let bad=false;
  const put=(key,n)=>{
    if(!Number.isFinite(n)||seen.has(key))bad=true;
    seen.add(key); defaults[key]=n;return "";
  };
  const along=/沿线|同一直线|正前方|正后方|迎面|正对着(?:我|人|听者|观察者)驶来|轨道上|公路中间/.test(q);
  const side=/路旁|路边|一旁|旁边|道旁|路侧|站台|路的一侧|侧面/.test(q);
  if(along&&side)return null;
  const other=q
    .replace(/(?:经过|正对|最近点|驶过)([前后])(\d+(?:\.\d+)?)(?:秒|s)/gi,
      (_,side,t)=>put("time",(side==="前"?-1:1)*Number(t)))
    .replace(/(?:接收时刻|观察时刻|时刻|t)(?:是|为|=|改成|改为|调到|调至)?([+-]?\d+(?:\.\d+)?)(?:秒|s)/gi,
      (_,value)=>put("time",+value))
    .replace(/(?:声速|音速|声音的?传播速度|声波的?速度|波速|c)(?:取|是|为|=|约为|按|改成|改为|调到|调至)?(\d+(?:\.\d+)?)(?:m\/s|米\/秒|米每秒|米每秒钟)?/gi,
      (_,value)=>put("soundSpeed",+value))
    .replace(/(?:声源的?频率|频率|原频|警笛|f(?:_?0)?)(?:取|是|为|=|约为|按|改成|改为|调到|调至)?(?=\d)/gi,"")
    .replace(/(\d+(?:\.\d+)?)(kHz|千赫兹?|Hz|赫兹?)/gi,(_,value,unit)=>put("frequency",+value*(/k|千/i.test(unit)?1000:1)))
    .replace(/(?:车速|波源速度|声源速度|速度|v)(?:取|是|为|=|约为|按|改成|改为|调到|调至)?(?=\d)/gi,"")
    .replace(/(\d+(?:\.\d+)?)(km\/h|公里每小时|千米每小时|公里\/小时|m\/s|米每秒|米\/秒)/gi,
      (_,value,unit)=>put("sourceSpeed",+value/(/km|公里|千米/i.test(unit)?3.6:1)))
    .replace(/(?:观察者|听者|人|我)?(?:距|离)(?:离)?(?:公路|轨道|道路|车道|行驶路线|路线|直线|路中线|路中心|马路|车行线|路面|铁轨)(?:的?垂直距离|的?距离|的?垂距)?(?:是|为|=|约|改为|调到)?(\d+(?:\.\d+)?)(?:米|m)/gi,
      (_,value)=>put("distance",+value))
    .replace(/(?:最近距离|最小距离|垂直距离|离轨距离|垂距|横向距离|d)(?:是|为|=|约|改成|改为|调到|调至)?(\d+(?:\.\d+)?)(?:米|m)/gi,
      (_,value)=>put("distance",+value));
  if(bad || /[\d%+-]|[零一二三四五六七八九十百千万两半]+(?:米|秒|公里|千米|赫兹|倍|度)|每秒[零一二三四五六七八九十百千万两半]|一半|翻倍|加倍|几倍|改为原|改成原/.test(other))return null;
  if(seen.has("distance") && (along && defaults.distance || side && !defaults.distance))return null;
  if(along)defaults.distance=0;
  if(side&&!defaults.distance)defaults.distance=example.distance;
  const {sourceSpeed:v,soundSpeed:c,frequency:f,distance:d}=defaults;
  if(!(c>=300 && c<=390 && v>=0 && v<=c-.01 && d>=0 && d<=40 && f>=20 && f<=4000))return null;
  const atPass=/正对时|正对我时|恰好正对|刚好正对|最近时|最近点时|正经过|经过时|经过的瞬间/.test(q);
  if(!seen.has("time")) {
    if(atPass)defaults.time=0;
    else if(/远离|开走|离去|驶离/.test(q)&&!/靠近|接近|驶来|迎面/.test(q))defaults.time=1.2;
    else if(/靠近|接近|驶来|迎面/.test(q))defaults.time=-1.2;
  } else if(atPass && defaults.time!==0) return null;
  if(!(Math.abs(defaults.time)<=2))return null;
  const exact=/多少|求解|求.{0,16}(?:频率|波长|时刻|时间|间距)|计?算.{0,10}(?:频率|波长|时刻|时间|间距)|几赫兹/.test(q);
  if(!prior && exact){
    if(!seen.has("sourceSpeed") || (!seen.has("frequency")&&!/频率比|相对频率/.test(q)))return null;
    if(d>0 && (!seen.has("distance") || !seen.has("time")&&!atPass))return null;
    if(!d && !atPass && !/驶来|迎面|远离|靠近|接近|驶离|开走/.test(q) && !seen.has("time"))return null;
  }
  return {defaults,seen};
}

export function dopplerLesson(question,previous) {
  if(typeof question!=="string" || question.length>230)return null;
  const q=question.normalize("NFKC").replace(/\s/g,"").replaceAll("−","-")
    .replace(/每秒(\d+(?:\.\d+)?)米/g,"$1m/s").replace(/每小时(\d+(?:\.\d+)?)(?:千米|公里)/g,"$1km/h");
  const prior=previous?.kind==="doppler" && /换成|改成|改为|调到|调至|换为|沿线|对照|回到路旁|远离呢|靠近呢|现在的车速/.test(q)
    && /轨道|沿线|路边|路旁|声源|波源|车速|声速|频率|垂距|观察时刻|远离呢|靠近呢/.test(q) ? previous:null;
  const target=/多普[勒拉]|doppler/i.test(q) || (
    /救护车|警笛|警车|消防车|鸣笛|汽笛|火车|汽车|声源|波源|喇叭|列车|高铁/.test(q) &&
    /声音|声调|音调|音高|频率|波峰|波长|波面|听到|变尖|变低|变高|低沉/.test(q) &&
    /经过|路边|路旁|远离|靠近|移动|运动|变化|驶过|开过|驶来|迎面|接近|开走|离开|变低|变高|行驶/.test(q)
  );
  if((!target&&!prior) || exclusions.test(q) || movingObserver.test(q))return null;
  if(/声源停下|(?:声源|警笛)(?:发出|自身|的)*频率(?:随时间|逐渐|发生|在)?(?:改变|变化|升高|降低)|振动频率变化|同时发声|先后发声|多种频率|多普勒式|测血|水波|水声|海面|宇宙|天体|引力|电磁|无线电|多普勒光|偏移了|频率增加了|只给结论|只要结果|不要可视化|只写公式|无需画图/.test(q))return null;
  if(/听到的?频率(?:是|为|=)\d|接收频率(?:是|为|=)\d|求.{0,6}(?:车速|声速|发射频率|声源频率|原频率)|每秒\d|以上条件|如下图|如图|速度比|频率差为|频率相差/.test(q))return null;
  const parsed=readParameters(q,prior);
  if(!parsed)return null;
  const {defaults,seen}=parsed;
  const {sourceSpeed:v,soundSpeed:c,frequency:f,distance:d,time:t}=defaults;
  const r=dopplerAt(defaults),yes=r.ratio!=null;
  const side=d>0;
  const inFront=f*c/(c-v),behind=f*c/(c+v);
  const direction=r.ratio===1?"与原声相同":r.ratio>1?"比原声高":"比原声低";
  const intro=v===0?"声源静止时，听者接收到的频率与发声频率相同。":
    side?"你听到的是多普勒效应。车驶近时连续两个波峰到达的间隔缩短，驶离时变长。路旁听者感到音调很快变低，但这个变化是连续的。":
    "沿运动直线观察，靠近时接收频率高，远离时接收频率低。连续发声的理想点声源穿过听者位置时，左右两侧的极限不同。";
  const values=(prior?"沿用上次未改变的条件。":seen.size<4?"未指定的量取演示值。":"")+
    (v?"声源以 "+show(v)+" m/s 匀速向右，":"声源速度为零，")+"原频率 "+show(f)+" Hz，声速 "+show(c)+" m/s，听者距轨道 "+show(d)+" m。";
  const now=yes?"在 $t="+show(t)+"$ s 听到约 **"+show(r.received)+" Hz**，"+direction+"。":
    "在 $t=0$ 声源与听者重合，这一瞬间的频率没有定义。";
  const passage=side?
    "把车正对听者的时刻记作 $t=0$。这时发出的声音还需 $d/c$ 秒才到达，即约 "+show(r.closest*1000)+" ms。"+
     (v?"所以车刚经过最近点时，听到的仍然是偏高的音调。":"声源不动时没有频移。"):
    "沿线对照取 $d=0$。"+(v?"车到达听者位置之前和之后，接收频率分别是 "+show(inFront)+" Hz 和 "+show(behind)+" Hz。":
      "静止的声源没有多普勒频移。");
  return {
    kind:"doppler",title:"多普勒效应与声音的传播",
    defaults,input:{},
    quantities:{received:{label:"接收频率",unit:"Hz"},ratio:{label:"接收频率 / 原频率",unit:"倍"},
      delayMs:{label:"传播延迟",unit:"ms"},emittedAt:{label:"发声时刻",unit:"s"}},
    opening:intro+values+now+"模型假设空气静止、听者不动、声源始终以同一频率发声且速度小于声速，忽略反射。",
    steps:[
      ["approach","比较车前和车后的波面","每过一个周期，声音走 $c/f_0$，声源向前走 $v/f_0$。沿轨道，前方波长 $(c-v)/f_0$ 约为 "+show(r.frontSpacing)+" m，后方波长 $(c+v)/f_0$ 约为 "+show(r.backSpacing)+" m。圆弧只抽取部分波峰，标注的是实际波长。"],
      ["closest","车经过最近点",passage],
      ["arrival","听到的是哪一刻的声音","橙线从发声位置指向听者。若声音在 $u$ 时刻发出，传播距离为 $R=\\sqrt{(vu)^2+d^2}$，所以到达时刻 $t=u+R/c$。"+(side&&v?"对照“正对”与此刻，听到原音时，车已前行 "+show(v*r.closest)+" m。":"试着将离轨距离调大，观察声音从最近点传到听者需要多久。")],
      ["recede","音调和波长的关系","用 $\\theta$ 表示运动方向与发声位置指向听者的方向之间的夹角，接收频率为 $f_r=f_0 c/(c-v\\cos\\theta)$。"+(side?"站在路边时，发声方向逐渐偏转，音调随之平滑变化。":"在车前方取 $\\cos\\theta=1$，后方取 $-1$。")+"试着拖动车速，再比较下图的频率比。"],
    ],
  };
}
