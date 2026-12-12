import { models } from "../physics-mcp/models.mjs";

// Only two known resistors connected directly across a specified voltage.
// Leave meters, switching, extra elements and non-ideal sources to the model.
export function circuitLesson(question) {
  if(typeof question!=="string" || question.length>200)return null;
  let q=question.normalize("NFKC").replace(/\s+/g,"").toLowerCase()
    .replace(/\\(?:mathrm|text)\{([^{}]+)\}/g,"$1").replace(/\\,|\$/g,"").replace(/欧姆定律/g,"").replace(/\\omega|欧姆|欧/g,"ω");
  if(!/并联/.test(q)||!/(?:支路|电流|等效电阻|总电阻|画.{0,6}电路|画图|图示|可视化|画布)/.test(q))return null;
  q=q.replace(/(?:电源)?(?:内阻(?:可以)?(?:忽略不计|忽略|不计|为零|为0ω?|=0ω?)|(?:忽略|不计)(?:电源的?)?内阻)/g,"");
  if(/内阻|串联|电压表|电流表|电表|电容|开关|电动机|灯|另一|两组|三个|多组|电池组|交流|短路|断路|功率|电能|热量|发热|效率|改变|滑动|变阻|假设|接错|纠错|导线电阻|不是|不并联|没有|为什么|是否|判断|提示|先别|只要|仅用|不(?:用图|要图|画)|不要|代码|平方|千欧|兆欧|单位换算|比较|解释原因|重新|改为|上题|原题|[-−]\d/.test(q))return null;
  if (/未并联|烧断|烧毁|损坏|取走|拿走|取下|脱落|断开|去掉|电荷|电量|分钟|小时|只给|只需|只求|仅求|仅给|换成|接入|去除|原先|[*/÷×]|(?:\d|\.)\.(?!\d)|电压降|质量|反接|替换|还有一|再串|再接|多大比例|电阻率/.test(q))return null;
  const volts=q.match(/(?:电源(?:电压|电动势)?|电压|电动势|u|e)(?:为|是|=|:)?(\d+(?:\.\d+)?|\.\d+)(?:v|伏特?)(?![a-z])/)
    ??q.match(/(\d+(?:\.\d+)?|\.\d+)(?:v|伏特?)(?:的)?(?:理想)?电源/);
  if(!volts)return null;
  q=q.replace(volts[0],"#");
  q=q.replace(/(\d+(?:\.\d+)?|\.\d+)(和|与|、|及)(\d+(?:\.\d+)?|\.\d+)(k?ω)/g,"$1$4$2$3$4");
  const resistor=/(?:r_?[12](?:=|为|:))?(\d+(?:\.\d+)?|\.\d+)(k?)ω/g;
  const r=[...q.matchAll(resistor)];
  if(r.length!==2 || /[0-9ω=]|[一二两三四五六七八九十]伏/.test(q.replace(resistor,"#")))return null;
  if(/r_?2/.test(r[0][0]) || /r_?1/.test(r[1][0]))return null;
  const ohm=match=>Number((Number(match[1])*(match[2]?1000:1)).toPrecision(12));
  const voltage=Number(volts[1]),r1=ohm(r[0]),r2=ohm(r[1]);
  if(!(voltage>0))return null;
  const parameters={voltage,r1,r2};
  for(const [key,value] of Object.entries(parameters)){
    const {min,max}=models.circuit.fields[key];
    if(!Number.isFinite(value)||value<min||value>max)return null;
  }
  const {i1,i2,total}=models.circuit.solve(parameters).at(0);
  const display=n=>String(Number(n.toPrecision(6)));
  const branch=(index,r,i)=>"$$I_"+index+"=\\frac{U}{R_"+index+"}=\\frac{"+voltage+"}{"+r+"}\\approx "+display(i)+"\\,\\mathrm{A}.$$";
  const body=[
    "两条支路的电流分别为 **"+display(i1)+" A** 和 **"+display(i2)+" A**，总电流为 **"+display(total)+" A**。",
    "**支路两端的电压相同**",
    "两个电阻接在同一对节点之间，所以每条支路两端的电压都是 "+voltage+" V。按题中顺序，取 $R_1="+r1+"\\,\\Omega$、$R_2="+r2+"\\,\\Omega$。",
    "**分别用欧姆定律计算**",
    branch(1,r1,i1),branch(2,r2,i2),
    "**在汇合点核对总电流**",
    "流进节点的电流等于流出的电流之和，因此 $I=I_1+I_2\\approx "+display(total)+"\\,\\mathrm{A}$。再用并联等效电阻核对，",
    "$$R_{\\text{并}}=\\frac{R_1R_2}{R_1+R_2}\\approx "+display(r1*r2/(r1+r2))+"\\,\\Omega.$$",
    "将电压除以这个等效电阻，得到相同的总电流。试着只改变第一条支路的电阻，保持电源电压不变，观察另一条支路的电流。",
  ];
  return {args:{type:"circuit",parameters,output:"canvas"},body:body.join("\n\n")};
}
