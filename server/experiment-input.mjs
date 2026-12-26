// A lesson may use an example only if the question supplied no measurements.
// Leave unsupported constraints to the full solver instead of replacing them.
const digits="零一二三四五六七八九";
export function chineseNumber(text) {
  const [part, decimal] = text.replaceAll("两","二").replaceAll("〇","零").split("点");
  let count=0, next=0, prior=10000;
  for(const c of part) {
    const power=({十:10,百:100,千:1000})[c];
    if(power) {
      if(power>=prior || (!next && (count||power!==10))) return NaN;
      count+=(next||1)*power;
      prior=power;
      next=0;
    } else {
      if(next || digits.indexOf(c)<0) return NaN;
      next=digits.indexOf(c);
    }
  }
  return count+next+Number("0." + (decimal??"").split("").map(c=>digits.indexOf(c)).join(""));
}
const parsedText = q => q.normalize("NFKC").replaceAll("−","-")
  .replace(/([零〇一二两三四五六七八九十百千]+(?:点[零〇一二三四五六七八九]+)?)(?=\s*(?:千赫兹|赫兹|厘米|毫米|分米|米|cm|mm|m\b|k?Hz))/gi,
    word=>String(chineseNumber(word)));
const number="([+-]?(?:\\d+(?:\\.\\d+)?|\\.\\d+))";
function pair(text,units,example,equal=false) {
  if (/NaN|\d\s*[/分之×*]|\d分之|一半|半米|半厘米|米半|几分之|分之/.test(text)) return null;
  const suffix="("+Object.keys(units).join("|")+")(?![A-Za-z])";
  const both=new RegExp(number+"\\s*(?:和|与|及|、|,|and)\\s*"+number+"\\s*"+suffix,"gi");
  const expanded=text.replace(both,"$1$3 和 $2$3");
  const pattern=new RegExp(number+"\\s*"+suffix,"gi");
  const values=Array.from(expanded.matchAll(pattern),([,v,u])=>Number((Number(v)*units[u.toLowerCase()]).toPrecision(12)));
  if(/\d/.test(expanded.replace(pattern,""))) return null;
  if(equal && values.length===1 && /相同|一样|都是|均为/.test(text)) values.push(values[0]);
  return values.length===2?values:values.length?null:example;
}
export function pendulumInput(question) {
  let text=parsedText(question);
  if(/大角度|阻尼|相撞|非线性|受迫振动|复摆|弹簧|失重|月球.{0,12}地球|地球.{0,12}月球/.test(text))return null;
  const gravityText=text.match(/(?:\bg\b|重力加速度)\s*(?:取|为|是|约为|=|:)?\s*(\d+(?:\.\d+)?)(?:\s*(?:m\s*\/\s*s\s*\^?2|米每二次方秒|米每秒平方))?/i);
  if (gravityText) text=text.replace(gravityText[0],"");
  if (/重力加速度|火星|木星|星球|不同地点|不计重力|电梯|改变重力/.test(text)) return null;
  const gravity=gravityText?Number(gravityText[1]):/月球|月面/.test(text)?1.62:9.81;
  if(gravity<1 || gravity>40)return null;
  const lengths=pair(text.replace(/2\s*个(?:小球|单摆|摆球)/g,"两个"),{
    厘米:.01,分米:.1,毫米:.001,米:1,cm:.01,dm:.1,mm:.001,m:1,
  },[1,4]);
  if(!lengths||lengths.some(n=>n<.2||n>4))return null;
  return {left:lengths[0],right:lengths[1],gravity};
}
export function beatInput(question) {
  const text=parsedText(question).replace(/拍频(?:到底)?(?:是|为)\s*[\d.]+\s*(?:Hz|赫兹)?\s*还是\s*[\d.]+\s*(?:Hz|赫兹)?/i,"拍频");
  // An observed beat rate is not another sound source. Only accept it
  // when both measured frequencies are known and confirm the observation.
  const observation=text.match(/(?:每秒(?:钟)?|一秒(?:钟)?内?)[^\d，。!?]{0,10}?(\d+(?:\.\d+)?)\s*次(?=\s*(?:强弱|强音|起伏|拍|响|增强|变化|[，。,.?!]|$))/);
  const source=observation?text.replace(observation[0],""):text;
  const frequencies=pair(source,{khz:1000,hz:1,千赫兹:1000,千赫:1000,赫兹:1,赫:1},observation?null:[440,444],true);
  if(!frequencies?.every(n=>Number.isInteger(n)&&n>=1&&n<=2000))return null;
  if(observation&&Math.abs(frequencies[0]-frequencies[1])!==Number(observation[1]))return null;
  return frequencies;
}
export function brakingInput(question) {
  let text=parsedText(question).replaceAll(" ","").replaceAll("最初1秒","").replaceAll("前1秒","");
  const acceleration=text.match(/([+-]?\d+(?:\.\d+)?)(?:m\/s\^?2|米每二次方秒|米每秒平方)/i);
  if (acceleration) text=text.replace(acceleration[0],"");
  const speed=text.match(/([+-]?\d+(?:\.\d+)?)(m\/s|米每秒|km\/h|千米每小时)/i);
  if (speed) text=text.replace(speed[0],"");
  if(/\d|数值|匀加速|加速度方向|斜坡|仅靠摩擦/.test(text))return null;
  const initialSpeed=speed ? Number(speed[1])/(/k|千/i.test(speed[2])?3.6:1):8;
  const deceleration=acceleration?Math.abs(Number(acceleration[1])):4;
  if(initialSpeed<1||initialSpeed>45||deceleration<.1||deceleration>12)return null;
  return {initialSpeed:Number(initialSpeed.toPrecision(7)),deceleration};
}
