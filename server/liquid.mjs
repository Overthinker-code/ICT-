import {columnReadings} from "../labs/liquid.mjs";

const metric=(label,unit)=>({label,unit});
const shown=x=>Number(x.toFixed(3));
const blocked=/右(?:边|管|侧)?(?:倒|加|注|灌|装油|接气|密封|压入)|左(?:边|管|侧)?(?:接大气|敞开)|两种油|水银|活塞|真空|毛细|虹吸|压缩率|连通阀|液面以下|盐水|汽油蒸气|气体定律|油的密度是多少|求油|求密度|求压强|求液体密度|反推|两种液体混合|高度相同的油|倾斜|振荡|流速|细管半径|截面积比|高考|证明|原题|选择题|不要画|仅文字|先别|铁球|画质|制备/;
export function liquidLesson(question,previous){
  const q=question.normalize("NFKC").replace(/\s+/g,"").replaceAll("−","-");
  if(!q||q.length>196||blocked.test(q))return;
  const apparatus=/[uU](?:字)?[形型]?管|压差计|液柱压强计|压强计|测压管|连通器/.test(q);
  const oil=/油|不相溶/.test(q);
  const gas=/压强计|测压管|压差计|气压|气囊|气球|气体|气袋|加压|减压|压差/.test(q);
  const prior=previous?.kind==="liquid"&&/改成|调到|升到|换成|保持|那如果|继续|换为|降低到|再把/.test(q)&&/油层|油柱|油的?密度|气囊|左管|加压|左端|表压/.test(q)?previous:null;
  if(!prior&&(!apparatus||(!oil&&!gas)))return;
  if(oil&&/气囊|加压|气球|密封气体/.test(q))return;
  const mode=oil?"oil":gas?"gas":prior.input.mode;
  if(!prior&&mode==="oil"&&/右(?:边|管|侧)?.{0,3}(?:油柱|油层|倒入油|装的?是油)|油倒(?:入|进)?右/.test(q))return;
  if(/油比水重|水下|初始液面|先有|容积|深度|大气压强为|右.{0,3}加压|水的比重|不同截面|等截面以外|左边是水[，,。]/.test(q))return;
  if(mode==="oil"&&!/水|油层|油柱/.test(q)&&!prior)return;
  const base={areaRatio:1,gravity:9.8,...(mode==="oil"?{probeLevel:9}:{probe:57})};
  const s=prior?.input.mode===mode?{...prior.defaults}:{...base,...(mode==="oil"?{oilDepth:12,oilDensity:800}:{applied:850})};
  const seen=new Set();
  let invalid=false;
  function put(key,value,min,max){
    if(seen.has(key)||value<min||value>max||!Number.isFinite(value))invalid=true;
    seen.add(key);s[key]=value;return "";
  }
  let rest=q.replace(/(?:重力加速度|g)(?:取|为|=|:)?(10|9(?:\.\d+)?)(?:m\/s\^?2|N\/kg|米每二次方秒)?/gi,(_,v)=>put("gravity",+v,9,10));
  if(mode==="oil"){
    if(/初始水|管长|管宽|直径|管径|油面高于|水的?密度|水柱高|水深|水面相差|液面相差|界面高|[两三四五六七八九十]种油/.test(q))return;
    rest=rest.replace(/(\d+(?:\.\d+)?)(kg\/m\^?3|千克\/立方米|g\/cm\^?3|克\/立方厘米)/ig,(_,v,u)=>put("oilDensity",Number((v*(/^(g|克)/i.test(u)?1000:1)).toFixed(6)),400,990))
      .replace(/(\d+(?:\.\d+)?)(毫米|厘米|米|mm|cm|m)(?![a-z/])/ig,(_,v,u)=>put("oilDepth",Number((v*({mm:.1,毫米:.1,cm:1,厘米:1,m:100,米:100}[u.toLowerCase()])).toFixed(6)),0,24));
    if(!Number.isInteger(s.oilDensity)||Math.abs(s.oilDepth*10-Math.round(s.oilDepth*10))>1e-7)return;
  }else{
    if(/压强差是多少|密度|气压为|绝对压强|加水|加入水|水面差为/.test(q))return;
    rest=rest.replace(/([+-]?\d+(?:\.\d+)?)(kpa|pa|千帕|帕)/ig,(_,v,u)=>{
      if(!/左端|左边|左侧|大气压|表压|加压|减压/.test(q))invalid=true;
      const sign=/减压|低于|小于/.test(q)&&+v>0?-1:1;
      return put("applied",sign*Number(v)*(/^(k|千)/i.test(u)?1000:1),-1800,1800);
    });
    if(!Number.isInteger(s.applied))return;
    if(!seen.has("applied")&&/抽气|低于|负压|减压/.test(q))s.applied=-Math.abs(s.applied);
  }
  if(invalid||/[\d=+<>-]|[一二两三四五六七八九十半](?:厘米|毫米|米|千帕|帕|倍)|一半|[×÷]|比例为/.test(rest))return;
  const {delta,freeGap,left,right,head}=columnReadings(s);
  const intro=mode==="oil"?
    s.oilDepth===0?"还没注油，两侧水面齐平。向上拖动左管的水面，观察油水界面和自由液面。":
    "左管油柱压低了油水界面，右管的水面升高。要区分两段高度差。右边水面比左边的油水界面高 **"+shown(delta)+" cm**，左边油面则比右边水面高 **"+shown(freeGap)+" cm**。":
    "左端气压"+(head>0?"比大气压高，左管液面下降，右管升高":head<0?"比大气压低，右管液面下降，左管升高":"等于大气压，两边齐平")+"。从右侧水面高度减去左侧，得到 **"+shown(delta)+" cm**。";
  const headText=mode==="oil"?
    "两端都开口。图中左管油层厚度 $h="+s.oilDepth+"\\,\\mathrm{cm}$，油的密度 $\\rho_o="+s.oilDensity+"\\,\\mathrm{kg/m^3}$。在界面高度，两侧表压相同，所以 $\\rho_o gh=\\rho_w g\\Delta h$。":
    "左端气囊施加的表压为 $p="+s.applied+"\\,\\mathrm{Pa}$，右端通大气。取两侧水面高度差 $\\Delta h=h_R-h_L$，有 $p=\\rho_wg\\Delta h$。换算时要把厘米化成米。";
  return {kind:"liquid",title:mode==="oil"?"U 形管 · 油面与水面":"U 形压强计 · 水柱与压差",input:{mode},defaults:s,
    quantities:{delta:metric("右水面 − 左水面","cm"),...(mode==="oil"?{freeGap:metric("油面 − 右水面","cm")}:{}),
      head:metric(mode==="oil"?"油水界面表压":"左端表压","Pa"),pLeft:metric("左探针","Pa"),pRight:metric("右探针","Pa"),
      ...(mode==="oil"?{pressureGap:metric("探针压强差","Pa")}:{})},
    opening:intro+" 未指定的量用可调示例。",
    steps:[
      ["levels",mode==="oil"?"先分清油面和水面":"先看哪侧液面下降",headText+" 取水的密度 $1000\\,\\mathrm{kg/m^3}$，$g="+s.gravity+"\\,\\mathrm{m/s^2}$，忽略毛细作用。"],
      ["balance","把两支探针移到同一高度","拖绿色探针。只要两点在相通、静止的同种水中且等高，表压就相同。把探针一起下移，两边表压增加相同的量。初始两侧水深均取 21 cm，等截面时两侧各变化 "+shown(Math.abs(delta)/2)+" cm。当前截面积比下，左侧 "+shown(left)+" cm，右侧 "+shown(right)+" cm。"],
      ...(mode==="oil"?[["layers","跨过界面，等高还等压吗","点「测油层」，两支探针仍在同一水平线上，左探针已经进入油层。"+(s.oilDepth===0?"先注入少量油。":"")+"从界面向上移动相同距离，油的密度更低，左侧压强减小得更慢。把探针移回界面，压强差又变成零。"]]:[]),
      ["change",mode==="oil"?"保持厚度，换一种油":"反过来施加压差", (mode==="oil"?"固定油层厚度，油越密，两边水面差越大，但最上面两液面的高度差越小。":"将左端表压变号，观察液面高低互换。")+"再改变两管截面积比。水的总体积守恒，所以较粗一侧移动较少，最终水位差仍由压差决定。画面表示逐次平衡，未模拟瞬态振荡。"]
    ]};
}
