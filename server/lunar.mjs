import { lunarReading } from "../labs/lunar.mjs";

export function lunarLesson(query) {
  const q=query.normalize("NFKC").trim();
  const transit=/上弦|下弦/.test(q) && /中天|最高/.test(q);
  if (transit && /北京|上海|当地时间|时间表|哪天|明天|后天|具体|准确|精确|月份|经度|纬度|时区|日出|月出|月落/.test(q)) return null;
  if (/几点/.test(q) && !transit) return null;
  if (q.length>240 || /同步|自转|背面|同一面|同一侧|潮汐锁定|月[食蚀]|日[食蚀]|偏心率|轨道倾角|相位角|光度|食分|亮度|红月|超级月|地照|经纬度|南半球|南北半球|具体日期|今晚|明晚|今天|今年|昨天|明天|现在|农历|推导|计算|翻译|写一|不要画|只用文字|eclipse|rotat|tidal lock|same (?:side|face)|tonight/i.test(q)) return null;
  if (/天气|云层|云挡|云遮|作诗|写诗|古诗|歌词|成语|诗句|文学|象征|比喻|重力|引力|直径|质量|发射|飞船|月壤|温度/.test(q))return null;
  const named=/月相|上弦月|下弦月|盈凸月|亏凸月|[娥蛾]眉月|上弦.{0,5}下弦|新月.{0,5}满月|满月.{0,5}新月|moon phases?|phases? of (?:the )?moon/i.test(q);
  const casual=/月亮|月球|月牙|moon/i.test(q) && /形状|样子|圆缺|阴晴|盈亏|变圆|圆盘|弯|时(?:候)?(?:是)?圆|月牙|上弦|下弦|半圆|满月|新月|遮住|挡住|地球的?影子|每[天晚].{0,8}(?:不同|不一样)|自己发光|crescent|shape|phases?/i.test(q);
  if (!named && !casual) return null;
  const angle=q.match(/(?:从朔(?:起|开始)|从新月(?:起|开始)|月相周期进度|月相进度)(?:转过|转了|经过|为|是|设为|调到|设置为|[:=])?\s*(\d+(?:\.\d+)?)\s*(?:°|度)/);
  if (/\d/.test(angle?q.replace(angle[0],""):q) || angle && Number(angle[1])>360) return null;
  const samples=[
    [0,/新月|朔月|初一/],[45,/[娥蛾]眉月|月牙/],[90,/上弦/],[135,/盈凸/],
    [180,/满月|十五/],[225,/亏凸/],[270,/下弦/],[315,/残月/],
  ].filter(([,pattern])=>pattern.test(q));
  const quarters=/上弦/.test(q) && /下弦/.test(q);
  const start=angle?Number(angle[1]):quarters?90:samples[0]?.[0]??45;
  const initial=lunarReading(start);
  const shadow=/地球|遮|挡|影子/.test(q);
  const clock=transit ? "从地球看，弦月与太阳的角距约为 90°。按每天转过 360° 的简化模型，过中天的时间相差约 6 小时。"+
    (/上弦/.test(q)?"上弦月在太阳以东，约当地太阳时 18 时过中天。":"")+
    (/下弦/.test(q)?"下弦月在太阳以西，约当地太阳时 6 时过中天。":"")+
    "这些是估算值，实际时刻随日期和地点变化。" : "";
  const opening=clock+(shadow?"平时月亮的圆缺和地球的影子无关。":"月相是从地球上看到的月亮明亮部分的形状。")+
    "月亮靠反射阳光发亮。通常太阳照亮半个月球，月球绕地球运动，我们看到的亮面就时多时少。"+
    (/多久|周期|几天|多少天/.test(q)?"从一次新月到下一次新月，平均约为 29.5 天。":"")+
    (quarters?"上弦和下弦都能看见半个亮圆盘。上弦以后亮面变大，下弦以后亮面变小。":"")+
    (angle?"在图示模型中，从朔起 "+start+"° 时，月面约有 "+initial.visibleLight+"% 显亮。":"");
  return {
    kind:"lunar",title:"月相 · 阳光照到哪一面",defaults:{elongation:start},input:{},
    quantities:{lit:{label:"月球表面受光比例",unit:"%"},visibleLight:{label:"所见月面亮区占比",unit:"%"}},
    opening,steps:[
      ["start","比较两幅图","拖动轨道上的小月球。阳光从右边照来，绿色半圆弧标出朝向地球的一侧。这一侧被照亮的部分越多，从地球看到的亮区就越大。"],
      ["new","新月，亮面背向我们","月球在地球和太阳之间的方向。亮的一面几乎全背向我们，所以通常看不见新月。"],
      ["first","上弦，亮区逐渐变大","从地球看，月球方向和太阳方向约成直角。能看到的圆盘有一半亮，图中北朝上，右半边亮。"],
      ["full","满月，亮面朝向我们","太阳和月球在地球的相反方向。月球的轨道略有倾斜，满月时它通常从地球影子的上方或下方经过。真的进入地球的影子才会发生月食。"],
      ["last","下弦，亮区逐渐变小","把下弦和上弦来回切换。亮区都占圆盘的一半，亮的一侧却相反。继续绕行，又会回到新月。一个月相周期约为 29.5 天。"],
    ],
  };
}
