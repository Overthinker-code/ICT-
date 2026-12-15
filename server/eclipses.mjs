import { eclipseReading, lunarContactNode, lunarInclination } from "../labs/eclipses.mjs";

const moonEvent=/月(?:全|偏|半影)?[食蚀]|(?:lunar|moon)eclipse/i;
const sunEvent=/日(?:全|偏|环)?[食蚀]|(?:solar|sun)eclipse/i;
const skip=/直播|今晚|今天|昨天|明天|今年|明年|上次|下一次|下次|哪天|哪年|日期|几点|多久|哪里能|地点|地点|城市|安全|护目|裸眼|眼镜|拍摄|相机|能看吗|观测方法|红色|变红|血月|月亮红|亮度|翻译|写一|作诗|诗句|神话|童话|古代|引力|潮汐|偏心率|轨道半径|近地点|远地点|金环|日环[食蚀]|食分|本影长度|半径|只用文字|不要图|不用图|不要画|第几次|几个小时|持续|周期多长|预报|沙罗|沙罗周期|日食谱|饮食|每日食|食用|食物|食量|食欲|食堂|食材|食疗|战队|游戏|星座|小说|歌词|仪式|\b(?:red|tonight|when is|next)\b/i;

export function eclipsesLesson(query,previous) {
  if(typeof query!=="string" || query.length>230 || skip.test(query))return null;
  const q=query.normalize("NFKC").replace(/\s+/g,"");
  if(/几次|多少次|多少年|观测点|紫外线|眼睛|双筒|望远镜|暗红|铜红|月色|颜色|月食色|光谱|日斑|日冕|初亏|复圆|食甚|日偏食.{0,8}日全食|日全食.{0,8}日偏食|同时发生|天文摄影|最近一次|怎么观察|月食带|安全观看|如何看|天狗|为什么.{0,8}倾斜|毫[米秒]/.test(q))return null;
  // A question about the full Moon missing Earth's shadow is about orbital alignment.
  // Ordinary phases and crescents mistaken for shadows still use the lunar lesson.
  const shadowCrossing = /满月|月圆|月亮(?:变)?圆了/.test(q) &&
    /地球的?(?:影子|阴影|本影)|地影|地球(?:会)?挡住阳光/.test(q) &&
    /每(?:个)?月|每次|总是|每逢|钻进|穿过|进入|避开|错过|躲开|交点|轨道/.test(q) &&
    !/圆缺|月牙|弯月|盈亏/.test(q);
  const hasSun=sunEvent.test(q),hasMoon=moonEvent.test(q) || shadowCrossing;
  if (/南半球|北半球|全球次数|发生频率|谁更常见|哪个更常见|为什么.{0,5}食比.{0,5}(?:少|多)|现在|最近|哪一天|几月几号/.test(q))return null;
  const prior=previous?.kind==="eclipses"?previous.defaults:null;
  const follow=prior && /改|换|调|如果|呢|沿用|保持|继续|同样|接着|刚才|上图|变成|设为|设成/.test(q) &&
    /交点|倾角|夹角|新月|满月|月球位置|月球轨道|月相角/.test(q);
  if(!hasSun && !hasMoon && !follow && !/日月[食蚀]|月[、和与]日[食蚀]|eclipses?$/i.test(q))return null;
  if (/上弦|下弦/.test(q) && !/月相|为什么|不能|能否/.test(q))return null;
  const values={};
  let invalid=false;
  const rest=q.replace(/(?:小学|初中|高中)?(?:[1-9]|1[012])年级|(?:高|初)[123](?!\d)/g,"").replace(
    /(轨道倾角|轨道夹角|黄白交角|白道倾角|夹角|倾角|交点线方向|交点方向|升交点方向|月相角|月球位置)(?:调到|改为|换成|改成|设为|变为|变成|设置为|是|为|设成|=|:)?(\d+(?:\.\d+)?)(?:度|°)/g,(_,label,raw)=>{
      const key=label.includes("交点")?"node":/月相|位置/.test(label)?"elongation":"inclination";
      if(Object.hasOwn(values,key)||+raw>(key==="inclination"?15:360))invalid=true;
      values[key]=+raw;
      return "";
    });
  if(invalid || /\d|(?:倾角|夹角|交角).{0,4}[一二三四五六七八九十]+度/.test(rest))return null;
  if(/同一平面|共面|没有倾角|倾角为零|不倾斜|夹角为零/.test(q) && /假如|假设|如果|设为|变成|调成|若|会怎样/.test(q)) {
    if(values.inclination>0)return null;
    values.inclination=0;
  }
  const miss=/每(?:个)?月|每次|每个满月|每逢|每当|每到|总有|总是|不一定|一定会|每一|每轮|不总|为什么没有|每个朔|每个望|every/i.test(q);
  const comparison=hasMoon && hasSun || /日月[食蚀]/.test(q);
  const event=hasMoon && !hasSun || /满月|望月/.test(q) && !/新月/.test(q)?"lunar":"solar";
  const elongation=values.elongation??(/上弦/.test(q)?90:/下弦/.test(q)?270:/满月/.test(q) && !/新月/.test(q)?180:/新月/.test(q) && !/满月/.test(q)?0:
    follow && !hasSun && !hasMoon?prior.elongation:event==="lunar"?180:0);
  const inclination=values.inclination??(follow?prior.inclination:lunarInclination);
  const partial=/月偏[食蚀]|半影月[食蚀]/.test(q);
  const otherPhase=!comparison && (hasMoon&&elongation===0 || hasSun&&elongation===180);
  const node=values.node??(partial?lunarContactNode(inclination,/月偏/.test(q)?"umbra":"penumbra"):follow?prior.node:miss||otherPhase?90:0);
  if(node===null)return null;
  if(!(inclination>=0&&inclination<=15&&elongation>=0&&elongation<=360&&node>=0&&node<=360))return null;
  const defaults={elongation,inclination,node};
  const reading=eclipseReading(defaults);
  const axis=reading.solar?"月影轴与地心":"地影轴与月心";
  const start=reading.event?"此刻模拟出**"+reading.event+"**。":"此刻没有发生食。";
  const monthly="月球轨道面与地球公转轨道面平均相差约 5.1°。新月或满月时，月球往往从日地连线上方或下方经过。只有靠近两个轨道面的交线，影子才可能落到另一个天体上。";
  const solar="日食出现在新月附近。月球在太阳和地球之间，只有月影扫过的地区能看到日食。";
  const lunar="月食出现在满月附近。地球位于太阳和月球之间，月球经过地球的影子。";
  const phase=/月相|月牙|弦月|圆缺/.test(q)||otherPhase?"平常的月相来自我们看见月球向阳面的比例改变，月食才涉及地球挡住阳光。":"";
  const logic=comparison?"日食看月影有没有落到地球上，月食看月球有没有进入地影。":event==="solar"?solar:lunar;
  const opening=phase+logic+(miss?monthly:"")+(follow?"沿用上张图的初始设置。":"")+
    (inclination===0?"若轨道共面，每次新月与满月都会对齐。":"")+start;
  const steps=[
    ["initial","先摆出三个天体","左图俯视，太阳在右。下方侧视图里，绿线表示月球轨道，虚线表示地球轨道面。拖动月球，看它何时穿过虚线。"+
      (reading.longitudeGap>10?"月球此时偏离日地连线较远，右图显示平常看到的月相。":"右图沿光线看投影，"+axis+"相距约 "+Math.round(reading.offset)+" 千米。")],
    ...(phase?[["quarter","先看正常月相","上弦月时，月球在日地连线一侧。我们只能看见一半亮圆盘，另一半暗着，并没有进入地球的影子。"]]:[]),
    [event==="solar"?"solar":"lunar",event==="solar"?"新月与日食":"满月与月食",event==="solar"?solar+"右图的暗斑只覆盖地球的一部分。":lunar+"月球完全进入地球本影时，就出现月全食。"],
    [event==="solar"?"lunar":"solar",event==="solar"?"换到满月":"换到新月",event==="solar"?lunar:solar],
    ...(partial?[
      ["partial","只有一部分进入本影","观察月面和深色圆的交界。一部分月面进入地球本影，另一部分还在半影中，出现月偏食。"],
      ["penumbral","只经过半影","再稍微转动交点线，月球只掠过浅灰色的半影，会略微变暗，这叫半影月食。"],
    ]:[]),
    [event==="solar"?"missSolar":"missLunar","转动交点线",monthly+"拖动蓝点让交点线转动。真实的朔望之间，交点线相对太阳的方向也会变化。"],
    ["flat","假设两轨道共面","把倾角归零，每次朔望都会对齐。图中使用平均距离和球形天体，不模拟实际天象的日期、食带或日全食与日环食之分。"],
  ];
  return {kind:"eclipses",title:"日食与月食 · 追踪影子",defaults,input:{},
    quantities:{latitude:{label:"月球黄纬",unit:"°"},separation:{label:"偏离影轴",unit:"km"},illuminated:{label:"几何亮面占比",unit:"%"}},
    opening,steps};
}
