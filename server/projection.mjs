import { chineseNumber } from "./experiment-input.mjs";

const quantity = (label,unit="") => ({label,unit});
const lengthUnit = "(毫米|厘米|千米|公分|米|mm|cm|km|m)(?![a-z])";
const value = "(?:为|是|取|设置为|设为|设成|改为|改成|改到|调到|换成|等于|有|=|约|高|长|：|:)?([+-]?(?:\\d+(?:\\.\\d+)?|\\.\\d+))";
const units = {毫米:.001,厘米:.01,公分:.01,千米:1000,米:1,mm:.001,cm:.01,km:1000,m:1};
const defaultValues = {
  shadow:{lampHeight:5,personHeight:1.6,distance:3},
  pinhole:{objectDistance:20,screenDistance:16,objectHeight:6},
};
const keys = {
  shadow:{
    lampHeight:"(?:路灯|灯柱|灯杆|灯头?|点光源)(?:的)?(?:高(?:度)?|离地(?:面)?)",
    personHeight:"(?:身高|(?:人|学生|小明|小红)(?:的)?高(?:度)?|人高)",
    distance:"(?:(?:人|小明|小红)(?:到|距(?:离)?|离)(?:路?灯(?:杆|柱|下)?|灯脚|灯底)(?:的)?(?:水平)?(?:距离)?|(?:距|离)(?:路灯|灯杆|灯柱|灯脚|灯底)(?:的)?(?:水平距离)?|(?:灯|灯柱|灯脚)(?:距人|到人)|人灯距离|水平距离)",
  },
  pinhole:{
    objectDistance:"(?:物距|(?:蜡烛|物体|烛焰)(?:距(?:离)?|到|离)(?:小孔|针孔)(?:的)?(?:距离)?)",
    screenDistance:"(?:屏距|像距|(?:光屏|屏幕|光幕|屏)(?:距(?:离)?|离|到)(?:小孔|针孔)(?:的)?(?:距离)?|(?:小孔|针孔)(?:距(?:离)?|离|到)(?:光屏|屏幕|光幕|屏)(?:的)?(?:距离)?)",
    objectHeight:"(?:物高|(?:烛身|蜡烛|物体|烛焰)(?:的)?高(?:度)?)",
  },
};
const outOfScope=/只(?:用|要|需)文字|不用图|不要图|不要画|纯文字|不需要画|半影|太阳|(?:两|多|双|2)(?:盏|个)?(?:路灯|灯|光源)|双光源|墙面|斜坡|衍射|光强|亮度|模糊|光圈|孔径|散射|焦距|透镜|反射镜|移动速度|行走速度|几秒|求速度|多少秒|证明题|造句|写诗|翻译/;
const limits={lampHeight:[.1,30],personHeight:[.1,4],distance:[-30,30],objectDistance:[.1,200],screenDistance:[.1,200],objectHeight:[.1,70]};

function readLengths(q,mode,prior){
  const params={...defaultValues[mode],...prior};
  let remaining=q;
  for(const [key,label] of Object.entries(keys[mode])){
    const re=new RegExp(label+value+lengthUnit,"gi");
    const matches=[...q.matchAll(re)];
    if(matches.length>1)return null;
    if(!matches.length)continue;
    const [raw,n,u]=matches[0],number=Number(n)*units[u.toLowerCase()]*(mode==="pinhole"?100:1);
    if(number<limits[key][0]||number>limits[key][1])return null;
    params[key]=Number(number.toPrecision(12));remaining=remaining.replace(raw,"");
  }
  if(/半|[\d=]/.test(remaining)||/[一二两三四五六七八九十百零点半]{1,7}(?:毫米|厘米|公分|千米|米)/.test(remaining))return null;
  return params;
}

export function projectionLesson(query,previous){
  if(typeof query!=="string"||query.length>340||outOfScope.test(query))return null;
  const q=query.normalize("NFKC").replace(/\s+/g,"").replaceAll("−","-")
    .replace(/([零〇一二两三四五六七八九十百千]+(?:点[零〇一二三四五六七八九]+)?)(?=毫米|厘米|公分|千米|米)/g,
      (full,n)=>{const number=chineseNumber(n);return Number.isFinite(number)?String(number):full;});
  const shadow=/路灯|灯柱|灯下|点光源/.test(q)&&/影(?:子|长|尖)|人影|身影|投影/.test(q);
  const pinhole=/小孔成像|针孔成像|(?:小孔|针孔).{0,10}(?:像|投到屏|光屏)|(?:蜡烛|物体).{0,12}(?:小孔|针孔)/.test(q);
  if(shadow&&pinhole)return null;
  const saved=previous?.kind==="projection"&&Object.hasOwn(defaultValues,previous.input?.mode)&&previous.defaults?previous:null;
  const follow=saved&&/^(?:那|若|再|若将|试着|现在|请|把|如果|改|调|换|继续|设)/.test(q);
  const mode=pinhole?"pinhole":shadow?"shadow":follow?saved.input.mode:null;
  if(!mode || !shadow&&!pinhole&&(!/\d/.test(q)||!Object.values(keys[mode]).some(tag=>new RegExp(tag).test(q))))return null;
  const base=follow&&saved.input.mode===mode?Object.fromEntries(Object.keys(defaultValues[mode]).map(k=>[k,saved.defaults[k]])):null;
  const p=readLengths(q,mode,base);if(!p)return null;
  const street=mode==="shadow";
  return {kind:"projection",input:{mode},title:street?"路灯下的影子":"小孔上的倒像",
    defaults:{...p,stage:0},
    quantities:street?{shadowLength:quantity("地面影长","m"),tip:quantity("影尖位置","m")}:
      {imageHeight:quantity("像高","cm"),magnification:quantity("放大率绝对值"),signedScale:quantity("有向放大率")},
    opening:street?
      "把路灯看成一个点光源，地面水平，人竖直站立。从灯经过头顶向前延长，到地面的交点就是影尖。拖动人前后走，或上下拖灯头，观察这个交点。":
      "蜡烛的顶端和底端各发出许多条光线。每个端点通过小孔的那条光线继续直行，在光屏上落到轴的另一侧；两条光线在孔处交叉，像就倒过来了。",
    steps:street?[
      ["rays","找出擦过头顶的光线","灯头、头顶与影尖在同一条直线上。灯在人的哪一侧，影子就向另一侧延伸。"],
      ["triangles","比较两个直角三角形","灯高为 $H$、人高为 $h$，人与灯脚相距 $d$，影长为 $s$。当 $H>h$ 时，$H/(d+s)=h/s$。"],
      ["measure","改变站位再量影长","于是 $s=hd/(H-h)$。试着走向灯脚，再走到它的另一侧。灯低于或等于头顶时，水平地面上的影尖没有有限位置。"],
    ]:[
      ["rays","从两端各追一条光线","烛焰顶端经过小孔的光线斜向下，烛底经过小孔的光线斜向上。颜色帮助追踪同一个物点与像点。"],
      ["triangles","比较孔前和孔后的三角形","小孔两侧的三角形相似。若物距为 $u$、屏距为 $v$，有向放大率是 $-v/u$；负号表示倒立。"],
      ["measure","拖动光屏，测量像高","把光屏拉远，像高与屏距成正比。理想点孔给出像高 $h'=hv/u$，画布按长度比例绘图。"],
    ]};
}
