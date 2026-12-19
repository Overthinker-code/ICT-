import {surfaceTrial} from "../labs/free-surface.mjs";

const metric=(label,unit)=>({label,unit});
const round=x=>Number(x.toFixed(3));
const excluded=/转弯|圆周|旋转|角加速度|竖直加速|竖直向|向上加速|向下加速|斜坡|斜面|行驶速度|变加速|加速度随|随时间变化|正弦|向心|圆柱|圆锥|封闭|密闭|两种|油水|隔板|求加速度|倒入|活塞|压强|浮力|漂浮|求速度|周期是多少|高考|原题|选择题|只要|不画|只用文字|翻译/;
// Normalise lengths, never bare counts, answer options or masses.
function dimensions(q) {
  const digit = c=>"零一二三四五六七八九".indexOf(c.replace("两","二"));
  return q.replace(/([一二两三四五六七八九]?十[一二三四五六七八九]?|[一二两三四五六七八九])(?:点([零一二三四五六七八九]+))?(?=(?:厘米|毫米|米)(?!每|\/))/g,(_,a,b)=>{
    const [t,u]=a.split("十");
    const x=u==null?digit(a):(t?digit(t):1)*10+(u?digit(u):0);
    return String(x)+(b?"."+[...b].map(digit).join(""):"");
  }).replace(/(\d+(?:\.\d+)?)(厘米|毫米|米|mm|cm|m)(长|宽|高)(?=的|开口|矩形|水槽|槽|水箱|容器)/gi,"$3$1$2")
    .replace(/米每秒平方|米每二次方秒|米\/秒\^?2|m·s-2/gi,"m/s2");
}
export function freeSurfaceLesson(question,previous){
  const q=dimensions(question.normalize("NFKC").replace(/\s+/g,"").replaceAll("−","-"));
  if(!q||q.length>190||excluded.test(q))return;
  const prior=previous?.kind==="freeSurface"&&/换成|调到|改成|改为|继续|保持|那如果/.test(q)&&/液面|水深|水量|加速度|容器|刹车/.test(q)?previous:null;
  // “水平加速” describes direction. It supplies neither a tank nor a
  // liquid. Keep dry-frame questions available to the motion solver.
  const fluid=/水(?!平|准|印|泥|质监测)|液体|液面|液缸/.test(q);
  if(!prior&&(!fluid||!/车|杯|槽|缸|水箱|容器|水桶|水盒|盒子|箱子/.test(q)||!/加速|减速|刹车|制动|启动|起步|急停|急刹/.test(q)))return;
  const s={...(prior?.defaults??{tankWidth:24,tankHeight:18,liquidFill:50,tankAccel:4,gravity:9.8}),slosh:0,progress:0};
  let invalid=false;
  const keys=new Set();
  function apply(key,value,min,max){
    if(keys.has(key)||!(value>=min&&value<=max))invalid=true;
    keys.add(key);s[key]=value;return "";
  }
  let depth,claim;
  const length=(v,u)=>Number((v*({mm:.1,毫米:.1,cm:1,厘米:1,m:100,米:100}[u.toLowerCase()])).toFixed(6));
  let rest=q.replace(/(左|右)(?:端|侧|边)(?:液面|水面)?(?:会|应当|应该|是不是|是否)?(?:更)?高(\d+(?:\.\d+)?)(厘米|毫米|米|mm|cm|m)(?=吗|么|对吗|对不对|正确吗|\?)/gi,(_,side,v,u)=>{
    if(claim)invalid=true;
    claim={side,gap:length(v,u)};return "";
  }).replace(/(?:重力加速度|g)(?:取|为|=|:)?(10(?:\.0+)?|9(?:\.\d+)?)(?:m\/s\^?2|N\/kg)?/gi,(_,v)=>apply("gravity",+v,9,10))
    .replace(/(?:a(?:=|为|取|:))?([+-]?\d+(?:\.\d+)?)m\/s\^?2/gi,(_,v)=>apply("tankAccel",+v,-30,30))
    .replace(/(?:加速(?:度)?|减速|a=)(?:取|为|=|:)?([+-]?\d+(?:\.\d+)?)(?=[，,。；;!?]|$)/gi,(_,v)=>apply("tankAccel",+v,-30,30))
    .replace(/(初始水深|水深|液深|水位高|宽度|内宽|宽|底长|长度|长|内高|高度|高|L=)(?:为|是|=|:)?(\d+(?:\.\d+)?)(厘米|毫米|米|mm|cm|m)(?![a-z/])/gi,(_,k,v,u)=>{
      const h=length(v,u);
      if(/水|液/.test(k)){
        if(depth!=null)invalid=true;
        depth=h;return "";
      }
      return /高/.test(k)?apply("tankHeight",h,6,240):apply("tankWidth",h,6,300);
    }).replace(/(\d+(?:\.\d+)?)%/g,(_,v)=>apply("liquidFill",+v,10,90));
  if(/半杯|半箱|一半|半满|半缸|半槽|半桶/.test(q))apply("liquidFill",50,10,90);
  if(depth!=null){
    if(!keys.has("tankHeight")&&!prior)return;
    apply("liquidFill",100*depth/s.tankHeight,10,90);
  }
  if(invalid||/[\d=+<>%]|[一二两三四五六七八九十](?:厘米|毫米|米|成|倍|分之)|满杯|装满|半米|升水/.test(rest))return;
  const left=/(?:向|往|朝)左以[^,，。]{0,20}加速|(?:向|往|朝)左(?:水平|匀|突然)?加速|加速度(?:方向)?向左|往左加速|向右[^，。]{0,8}(?:刹车|减速|制动)/.test(q);
  const forward=/向前|往前|前进|身后|车头|前冲/.test(q);
  const right=/(?:向|往|朝)右以[^,，。]{0,20}加速|(?:向|往)左[^,，。]{0,8}(?:刹车|减速|制动)|(?:向|往|朝)右(?:水平|匀|突然)?加速|加速度(?:方向)?向右|往右加速/.test(q)||
    (forward&&/启动|起步|向前加速|往前冲/.test(q)&&!left);
  if((left&&right)||(keys.has("tankAccel")&&s.tankAccel<0&&right))return;
  if(!right&&(left||(!/向左/.test(q)&&/刹车|急刹|制动|减速/.test(q))))s.tankAccel=-Math.abs(s.tankAccel);
  if(right)s.tankAccel=Math.abs(s.tankAccel);
  // If the unconstrained height difference is the only requested
  // quantity, choose an illustrative tank with water at both walls.
  const given=keys.has("tankWidth")&&keys.has("tankAccel");
  if(claim&&!given)return;
  const inferred=given&&!prior&&!keys.has("tankHeight")&&!keys.has("liquidFill");
  if(inferred){
    const rise=s.tankWidth*Math.abs(s.tankAccel)/s.gravity;
    if(rise>=240)return;
    s.tankHeight=Math.min(240,Math.max(18,Math.ceil(s.tankWidth*.45),Math.ceil(rise*1.25)));
  }
  const {readings:r,depth:h,dry,wet,high}=surfaceTrial(s);
  const side=s.tankAccel>0?"左":"右";
  const magnitude=Number((r.depthGap/100).toPrecision(6));
  const verdict=claim&&given?(side===claim.side&&r.depthGap>0&&Math.abs(claim.gap-r.depthGap)<1e-6?"判断正确。":"这个判断不成立。"):"";
  const conclusion=given&&s.tankAccel===0?verdict+"两壁水深差为 0 m。":given?verdict+(inferred?"假设未溢出且两端都有水，":"")+
    (dry?"低端已露底，按实际湿底宽度计算。":"")+
    "**"+side+"端较高，两壁水深差为 "+magnitude+" m（"+round(r.depthGap)+" cm）。**"+
    (dry?"":"由 $|a|L/g$ 得 "+Math.abs(s.tankAccel)+" × "+Number((s.tankWidth/100).toPrecision(7))+" ÷ "+s.gravity+" ≈ "+magnitude+" m。"):"";
  const result=r.overflow>0?
    "按当前题设，液面到达槽沿，"+(dry?"湿底宽度 "+round(wet)+" cm。剩余截面积为三角形面积 $"+round(wet)+"\\times "+round(high)+"/2$":"截面为梯形，取两端水深的平均值乘以底宽")+"，与原水量相比约溢出 **"+round(r.overflow)+"%**。":
    "按初始设置，水面"+(Math.abs(Math.abs(s.tankAccel)-r.spillAt)<1e-9?"刚好到槽沿":"未到达槽沿")+"，没有稳态溢出。";
  const opening=given?"在车内看，稳定液面垂直于等效重力。":s.tankAccel===0?"没有水平加速度，水面保持水平。":
    (s.tankAccel>0?"向右加速，水面左高右低。向右行驶时刹车，加速度朝左，右侧反而升高。":"向左加速，水面右高左低。向右行驶时刹车也会出现这个方向的倾斜。")+
    "在车内看，水除了受重力，还像被整体推向加速度的反方向。";
  return {kind:"freeSurface",title:"加速小车里的水面",input:{},defaults:s,
    quantities:{leftDepth:metric("左壁水深","cm"),rightDepth:metric("右壁水深","cm"),depthGap:metric("两壁水深差","cm"),
      spillAt:metric("稳态溢出临界","m/s²"),overflow:metric("稳态溢出比例","%"),period:metric("小幅晃动基频周期","s"),elapsed:metric("晃动时间","s")},
    opening:conclusion+(forward?"约定车头朝右。":"")+opening+" 用开口矩形水槽，未指定的量用可调示例。先看稳定后的水面，再看刚起步时的晃动。",
    steps:[
      ["slope","看水面向哪一边倾","拖动橙点改变水平加速度，向右为正。水静下来后，液面垂直于等效重力，斜率是 $-a/g$。图中沿加速方向的内宽为 "+round(s.tankWidth)+" cm，槽高 "+round(s.tankHeight)+" cm，初始水深 "+round(h)+" cm。取 $g="+s.gravity+"\\,\\mathrm{m/s^2}$，$a="+s.tankAccel+"\\,\\mathrm{m/s^2}$。"+(dry?"一侧已露底，只对有水的部分计算高度差。":"水还接触两侧时，高度差为 $|a|L/g$。")+"左、右水深分别为 "+round(r.leftDepth)+" 和 "+round(r.rightDepth)+" cm。"],
      ["reverse","把加速方向反过来","按「反向」，观察等效重力的水平分量。加速度反向，斜率也反号。只要匀速直行，水静下来后就会恢复水平，车速的大小不决定倾斜方向。"],
      ["edge","什么时候水会溢出","每次调节都从原水量重新试验。缓慢增大加速度，直到较高一侧刚碰到杯沿。槽宽为 $L$，槽高为 $H$，初始深度为 $h$。"+(h>=s.tankHeight/2?"水至少半满，两侧深度的平均值仍是 $h$，临界值为 $2g(H-h)/L$。":"水少于一半，先露底，再形成三角形。用面积守恒求得临界值 $gH^2/(2hL)$。")+"这组条件下临界值为 "+round(r.spillAt)+" m/s²。"+result+(r.spillAt>30?"超出了滑轨量程，可加水或加宽水槽再试。":"超过临界后，留在槽中的水量会减少。")],
      ["slosh","慢放起步时的晃动","切到「小幅晃动」，用较小的加速度突然起步。水面从水平开始，越过绿色平衡线，再来回摆动。用矩形槽前八个奇数模态近似，基频满足 $\\omega^2=gk\\tanh(kh)$，$k=\\pi/L$，长度换算为米。阻尼比取 0.09 作演示。剧烈急刹可能提前溅水，稳态临界值不能预测飞溅。"]
    ]};
}
