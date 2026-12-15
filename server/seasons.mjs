import { dateName, duration, earthTilt, latitudeName, ordinal, seasonReading, terms } from "../labs/seasons.mjs";

const seasonTopic=/四季|春夏秋冬|季节(?:的)?(?:南北)?(?:变化|交替|更替|形成|相反)|(?:北|南)半球.{0,18}(?:夏|冬|季节|昼夜|日照|白天|冷热)|(?:夏|冬).{0,12}(?:南半球|北半球)|离太阳.{0,9}(?:夏天|冬天)|(?:夏天|冬天).{0,12}(?:离太阳|太阳近)|地球公转|地轴.{0,6}(?:垂直|不歪|不倾斜|变直|直立|摆正|扶正)|黄赤交角|why.{0,25}seasons|earth.sseasons/i;
const lightTopic=/昼夜(?:的)?(?:长短|时长|等长|平分)|昼长|夜长|日照时长|白昼长短|白天.{0,5}(?:越来越长|越来越短|变长|变短|更长|更短)|(?:夏|冬|季节|纬度).{0,12}(?:天黑|白昼|白天|黑夜)|太阳(?:的)?直射点|太阳高度|daylength|daylighthours|solarnoon/i;
const polarTopic=/极昼|极夜|午夜太阳|(?:晚上|夜里|午夜|半夜).{0,8}(?:太阳|阳光|不落|不黑)|(?:太阳|阳光).{0,6}(?:不落|不下山)|polarday|polarnight|midnightsun/i;
const outOfScope=/月球|月亮|火星|木星|金星|土星|天王星|其它行星|其他行星|月相|日食|月食|风带|季风|海陆风|陆风|海风|台风|天空颜色|彩虹|晚霞|散射|地球自转速度|恒星日|闰年|黄道星座|节日|饺子|习俗|农历|古诗|成语|歌词|散文|翻译|写作|酒店|奶茶|乐章|小提琴|维瓦尔第|小说|出一道|编一道|出题|测试题|只要|只用文字|不要画|不要图|不需要图|定量推导|证明|公转速度|公转周期|轨道偏心率|离心率|岁差|近日点距离|星座|多长时间|今晚|今天|明天|今年|此刻|现在太阳|几点|北京时间|时区|经度|东经|西经|方位角|气温.{0,4}(?:预测|温差|曲线)|影长|日出时间|日落时间|日出日落时刻|太阳能板|气候类型|温度是多少|起源|形成原因.{0,4}倾角|recipe|poem|hotel|lyrics|tonight|today|mars|moon/i;
const places=[["北京",39.9],["武汉",30.6],["上海",31.2],["广州",23.1],["哈尔滨",45.8],["漠河",53],["新加坡",1.3],["伦敦",51.5],["悉尼",-33.9],["墨尔本",-37.8]];
const fmt=n=>Number(n.toFixed(2));
const labelDate=day=>terms.find(t=>t.day===day)?.name??dateName(day);
const dateFor=(key)=>terms.find(t=>t.key===key).day;

function parseConditions(q,previous) {
  const prior=previous?.kind==="seasons"?previous.defaults:null;
  const follow=prior && /改|换|调|再看|那|呢|沿用|同一|保持|继续|接着|刚才|上图|上张|如果|变成|推到/.test(q);
  const polar=polarTopic.test(q);
  const landmarks=terms.filter(t=>q.includes(t.name)).sort((a,b)=>q.indexOf(a.name)-q.indexOf(b.name));
  const locs=places.filter(([name])=>q.includes(name));
  if(locs.length>1)return null;
  const contextual=follow && /纬|极地|极圈|南极|北极|地轴|半球|赤道|回归线|春分|夏至|秋分|冬至|\d+月\d+[日号]/.test(q);
  const located=/纬度|北纬|南纬|赤道|回归线|北极|南极|[°度][NS]/i.test(q) || locs.length || landmarks.length;
  const anchored=located && /昼|夜|白天|日照|直射|阳光|受光|极地|季节|黑夜|天黑|天亮|太阳不/.test(q);
  const annual=landmarks.length>=2 || /南北.{0,5}季节.{0,6}(?:不同|不一样|正好相反)|地球.{0,6}(?:扶正|不倾斜)/.test(q);
  if (!contextual && !annual && !seasonTopic.test(q) && !lightTopic.test(q) && !anchored &&
      !(polar && (located || /极昼|极夜|午夜太阳|夏天|夏季|冬季|polarday|polarnight|midnightsun/i.test(q))))return null;
  const levels=[], dates=[], tilts=[];
  let rest=q.replace(/(?:小学|初中|高中)?(?:1[0-2]|[1-9])年级|(?:高|初)[123](?!\d)|24(?:小时|h)/gi,"");
  rest=rest.replace(/(\d{1,2})月(\d{1,2})[日号]/g,(_,m,d)=>{ dates.push(ordinal(+m,+d));return ""; });
  rest=rest.replace(/(北纬|南纬)(\d{1,2})[°度](\d{1,2})[′'分]/g,(_,dir,d,m)=>{
    levels.push(+m>=60?NaN:(dir==="南纬"?-1:1)*(+d+m/60));return "";
  });
  rest=rest.replace(/(北纬|南纬|纬度)(?:为|是|设为|调到|改为|=|:)?([+−-]?\d+(?:\.\d+)?)(?:°|度)?|(\d+(?:\.\d+)?)(?:°|度)?([NS])(?![a-z])/gi,
    (_,dir,v,w,hemisphere)=>{
      const x=Number((v??w).replace("−","-"));
      levels.push(x<0 && dir!=="纬度"?NaN:dir==="南纬"||hemisphere?.toUpperCase()==="S"?-x:x);
      return "";
    });
  rest=rest.replace(/(?:黄赤交角|地轴(?:的)?(?:倾角|倾斜角度|倾斜角|倾斜)?)(?:为|是|设为|设成|改成|调到|调为|改为|变成|变为|调成|=|:)?(\d+(?:\.\d+)?)(?:°|度)/g,
    (_,v)=>{tilts.push(+v);return "";});
  if (/\d|[一二三四五六七八九十]+月|(?:南纬|北纬)[一二三四五六七八九十]|黄赤交角.{0,4}[一二三四五六七八九十]+度/.test(rest) || levels.some(x=>!(Math.abs(x)<=90)) ||
    levels.some(x=>Math.abs(x)!==Math.abs(levels[0])) || dates.length>1 || dates.includes(null) || tilts.length>1 || tilts[0]>60 ||
    dates.length && landmarks.length && (landmarks.length>1 || dates[0]!==landmarks[0].day))return null;
  const zero=/地(?:球|轴).{0,10}(?:不再倾斜|不倾斜|不歪|变直|直立|摆正|扶正|(?<!不)垂直于?(?:黄道|公转|轨道))|(?:黄赤交角|地轴(?:的)?倾角)(?:为|设为|调为|调到|变为|改为|是|变成)?零(?!点)|没有黄赤交角/.test(q);
  if (zero && tilts[0]>0)return null;
  const tilt=tilts[0]??(zero?0:follow?prior.tilt:earthTilt);
  const landmark=/北极圈|南极圈|北回归线|南回归线|北极(?:点)?|南极(?:点)?|赤道/.exec(q)?.[0];
  const south=/南半球|南极|南回归线/.test(q) && !/北半球|南北半球|北极/.test(q);
  const at=landmark==="赤道"?0:landmark?(landmark.includes("圈")?90-tilt:landmark.includes("回归")?tilt:90)*(landmark.startsWith("南")?-1:1):null;
  const revisit=follow && /换到南半球|换成南半球|换到北半球|换成北半球|另一半球|另一个半球|对面半球/.test(q);
  const latitude=levels[0]??locs[0]?.[1]??at??(revisit?(/南半球/.test(q)?-Math.abs(prior.latitude):/北半球/.test(q)?Math.abs(prior.latitude):-prior.latitude):
    (follow?prior.latitude:(south?-1:1)*(polar?75:40)));
  if (![tilt,latitude].every(Number.isFinite) || Math.abs(latitude)>90 || tilt<0 || tilt>60)return null;
  const winter=/冬季|冬天|极夜|polarnight/i.test(q) && !/夏天|夏季|极昼/.test(q);
  const summer=/夏季|夏天|极昼/.test(q);
  const day=dates[0]??landmarks[0]?.day??(follow && !winter && !summer?prior.day:
    /秋天|秋季/.test(q)?dateFor(latitude<0?"march":"september"):/春天|春季/.test(q)?dateFor(latitude<0?"september":"march"):
    dateFor(winter!==(latitude<0)?"december":"june"));
  if(!Number.isInteger(day)||day<1||day>365)return null;
  return {defaults:{day,latitude,tilt},polar,follow,place:levels.length?undefined:locs[0]?.[0],landmarks};
}

function observation({day,latitude,tilt},name) {
  const {daylight,noon}=seasonReading({day,latitude,tilt});
  const where=(name?name+"（约"+latitudeName(latitude)+"）":latitudeName(latitude));
  const when=labelDate(day);
  if(daylight===null)return when+"的"+where+"，太阳中心整天都在地平线上，不能按通常的日出日落划分昼夜。";
  const durationText=daylight===24?"全天有光，出现极昼":daylight===0?"没有白昼，出现极夜":"白昼约 "+duration(daylight);
  return when+"的"+where+"，"+durationText+"，"+(noon<0?"正午太阳中心仍在地平线下 "+fmt(-noon)+"°":"正午太阳高度约 "+fmt(noon)+"°")+"。";
}

export function seasonsLesson(query,previous) {
  if(typeof query!=="string" || query.length>220)return null;
  const q=query.normalize("NFKC").trim();
  if(/影子.{0,4}(?:高度|长度|长短|多长)|正午日影|晷影|影子朝向|[春夏秋冬][分至].{0,3}(?:吃|祭祀)|节气诗|节气的由来/.test(q))return null;
  if(/四季(?:如春|常青|豆|花|酒店|歌|物语|风景|图片)|日照市|日照金山|日照香炉|地球公转.{0,5}(?:一周|一圈).{0,8}(?:多久|多少天)|一天.{0,7}太阳高度|太阳高度.{0,8}(?:一天|一日|日变化|每小时)|正午以外|凌晨|太阳为什么不落山的国家|季节变化.{0,8}(?:植物|动物|皮肤|过敏)|写诗|写一|作文|神话|童话|短文|旅行|旅游|经纬度/.test(q))return null;
  if(outOfScope.test(q) || /地轴.{0,3}(?:为什么|为何|怎么会).{0,2}(?:倾斜|歪)|(?:为什么|为何)地轴.{0,3}(?:倾斜|歪).{0,2}[?？]?$|哪天|几月几|什么时候是|光合作用|叶绿素|植物开花|热力环流|四季.{0,6}如何穿搭|如何穿衣|极光|阴历|地球为何公转|地球为什么公转/.test(q))return null;
  const conditions=parseConditions(q.replace(/\s+/g,"").replace(/(?:黄赤交角|地轴倾角)(?:为|设为|变成|调到|调为|改为)0(?![.\d度°])/g,s=>s+"°"),previous);
  if(!conditions)return null;
  const {defaults,polar,place,follow,landmarks}=conditions;
  const {latitude,day,tilt}=defaults;
  const {declination,noon,midnight}=seasonReading(defaults);
  const solar=/太阳高度|太阳直射|正午太阳|solar noon/i.test(q);
  const daylight=/白天|白昼|黑夜|天黑|昼长|夜长|昼夜|日照|day length/i.test(q);
  const logic=tilt===0?"地轴若垂直于公转轨道面，太阳便始终直射赤道。同一地点的几何昼长和正午太阳高度全年不再变化。":
    polar?"高纬地区的纬线圈有时整圈都在受光面，有时整圈都在背光面。地球自转一周也没有通常的日落或日出，这就是极昼和极夜。":
    solar?"当地正午，太阳越接近头顶，太阳高度就越大。所在地和太阳直射点的纬度相差多少，太阳就偏离头顶多少度。":
    daylight?"地球自转一周，所在纬线圈落在受光面里的那段越长，白昼就越长。地轴倾斜，地球公转时这段弧的比例随季节变化。":
    "地轴倾斜着，地球绕太阳公转时，地轴在空间中的指向几乎不变。南北半球轮流朝向太阳，白昼长短和阳光入射角随之改变，所以四季南北相反。";
  const comparison=/距离|远近|离太阳|靠近太阳|近日点|远日点/.test(q)?"同一时刻，南北半球随地球一起靠近或远离太阳，却季节相反。日地距离解释不了这种差别。":"";
  const edge=midnight<0 && midnight>=-.83?"这里午夜的太阳中心仅低于地平线 "+fmt(-midnight)+"°。按几何模型还没达到极昼，实际受太阳视半径和大气折射影响，仍可能看见太阳上沿。":"";
  const opening=logic+comparison+(follow?"沿用上张图的初始条件并替换你指定的量。":"")+
    (tilt!==earthTilt?"这里将黄赤交角设为 "+tilt+"°。":"")+(latitude<0?"图中节气沿用北半球名称。":"")+observation(defaults,place)+edge;
  const change=landmarks.find(t=>t.day!==day)??terms.find(t=>t.key===(declination>=0?"december":"june"));
  const a=seasonReading(defaults),b=seasonReading({...defaults,day:change.day});
  const moreTerms=landmarks.length>2?landmarks.filter(t=>t.day!==day && t.key!==change.key):
    tilt>0 && !solar && !polar && !landmarks.length && declination!==0?[terms[0]]:[];
  const difference=landmarks.length===2 && /相差|差多少|差几/.test(q) && a.daylight!==null && b.daylight!==null
    ?(solar?"两天的正午太阳高度相差约 "+fmt(Math.abs(a.noon-b.noon))+"°。":"两天的昼长相差约 "+duration(Math.abs(a.daylight-b.daylight))+"。"):"";
  const steps=[
    ["initial","看地球哪一侧受光","左图从北侧俯看公转，右图沿正午经线剖开地球。浅色一半是白天，橙点是所选纬度的正午位置。拖动小地球换日期，拖动橙点换纬度。"+
      (solar?"北纬取正、南纬取负。正午太阳高度 $h=90^\\circ-|\\varphi-\\delta|$，代入图中读数约为 $"+fmt(noon)+"^\\circ$。其中 $\\varphi$ 是当地纬度，$\\delta$ 是直射纬度。":"")],
    [change.key,"换到"+change.name+"再看",observation({...defaults,day:change.day})+difference+(tilt?"看直射点移到了哪一侧。太阳升得越高，同样一束光照到的地面面积越小，单位面积收到的能量越多。":"地轴没有倾斜，日期变化不会改变直射纬度。")],
    ...moreTerms.map(({key,day,name})=>[key,"对照"+name,observation({...defaults,day})+
      (/分/.test(name)?"太阳直射赤道。除两极外，各条纬线都有一半在受光面。":"看太阳的直射纬度，并与另一个至日比较。")]),
    ...(latitude!==0?[["opposite","换到另一半球",observation({...defaults,latitude:-latitude})+"比较同一天、南北等纬度的两条色带。除了太阳沿地平线的极点特例，一地的昼长等于另一地的夜长。"]]:
      [["equator","沿赤道看一年","赤道始终有一半在受光面。这里全年昼夜等长，"+(tilt?"正午太阳高度却会随直射点的位置改变。":"地轴不倾斜时正午太阳始终在头顶。")]]),
    ...(polar||Math.abs(latitude)>60?[["polar","看整圈受光的条件","以地球实际倾角约 23.44° 作对照。夏至的北纬 75°，午夜太阳仍高于地平线。换到冬至，连正午也看不到太阳。"]]:[]),
    [tilt===0?"juneTilt":"untilted",tilt===0?"恢复真实倾角":"把地轴扶正",
      (tilt===0?"换回 23.44°，再拨动公转位置，观察昼长如何变化。":"试着把倾角归零，再拖动小地球。直射点留在赤道，四季的主要成因消失。")+
      "图中日期为普通年的近似示意，按太阳中心计算，忽略大气折射、太阳视半径和地形，不能用来预报日出时刻。"],
  ];
  return {kind:"seasons",title:"四季与日照 · 地球公转",defaults,input:{sky:solar},
    quantities:{daylight:{label:"白昼时长",unit:"小时"},noon:{label:"正午太阳高度",unit:"°"},declination:{label:"直射纬度",unit:"°"}},
    opening,steps};
}
