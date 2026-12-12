// Conceptual single-leaf CO₂ budget. Sources: OpenStax Biology 2e §§4.3, 8.1;
// https://life.scnu.edu.cn/biology/jingpin/zwslx/fenye/xiti/3.htm
export function leafLesson(query) {
  const q=query.normalize("NFKC").toLowerCase().replace(/\s+/g," ");
  const plant=/植物|绿叶|叶片|叶肉|树叶|绿植|小树|叶子|盆栽|plants?|leaves|leaf/.test(q);
  const photo=/光合|photosynth/.test(q);
  const respiration=/呼吸|respir/.test(q);
  const compensation=/光补偿点|光照补偿点|light compensation point/.test(q);
  const exchange=/净光合|气体交换|氧气|二氧化碳|放氧|吸氧|吐氧|排氧|吸碳|固碳|co2|o2|oxygen|carbon dioxide/.test(q);
  const light=/光照|强光|弱光|微光|有光|无光|暗处|黑暗|白天|夜|晚上|中午|日间|日照|阳光|光强|day|night|light|dark/.test(q);
  if (!(compensation || photo && (respiration || exchange || light) ||
      plant && (respiration || exchange) && (light || exchange))) return null;

  // A change in temperature, substrate or physiology needs a different model.
  const unhandled=/光呼吸|光抑制|光饱和|光反应|暗反应|途径|光合色素|叶绿素|电子传递|光系统|光解|卡尔文|有氧呼吸.{0,4}阶段|糖酵解|淀粉|碳同化|同位素|来源|来自|根部|根系|仙人掌|景天|多肉|藻|细菌|真菌|无氧|缺氧|发酵|好氧|氧化磷酸化|人工照明|开灯|补光|照灯|浓度|温度|气孔|蒸腾|红光|蓝光|波长|干重|增重|整株|反应式|方程式|实验步骤|探究实验|密闭|装置|卧室|睡觉|健康|安全|人体|动物|代码|翻译|写诗|故事|纯文字|只要文字|不要画|不画|atp|nadph|cam\b|cactus|algae|photorespiration|concentration|temperature|equation|translate/;
  const numeric=q.replace(/\bco2\b|\bo2\b/g,"");
  if (q.length>230 || unhandled.test(q) || /[\d%=°]|[零一二两三四五六七八九十百]+(?:克|小时|勒克斯|倍|分钟|单位)/.test(numeric)) return null;

  const bright=["bright","白天也需要呼吸","叶绿体利用光能固定 CO₂，制造有机物并释放 O₂。细胞同时分解有机物获得能量，线粒体参与有氧呼吸。当光合作用更强，叶片就向外净释放 O₂。"];
  const dark=["dark","夜间没有光时","光合作用停止后，细胞仍需能量。有氧呼吸仍在消耗 O₂、释放 CO₂。把光照调到微弱水平，两种作用可以同时进行，呼吸却仍占上风。"];
  const balance=["balance","为什么光补偿点的净交换为零","光合作用固定的 CO₂ 恰好抵消呼吸释放的 CO₂。外界测得的净交换为零，叶内两种作用都在进行。"];
  const curve=["curve","读懂零线两侧","横轴是相对光照，纵轴是 CO₂ 净吸收速率。曲线在零线下方表示净释放，在上方表示净吸收。拖动读数点，找出方向改变的位置。"];
  const weak=/弱光|微光|光照微弱|光线很弱|dim light|low light/.test(q);
  const weakStep=["dim","弱光下哪种作用更强","光合作用已经开始，但固定的 CO₂ 少于有氧呼吸释放的量，此时叶片向外净释放 CO₂。逐渐调亮光源，观察气体交换箭头何时换向。"];
  const darkFirst=/晚上|夜间|夜里|无光|黑暗|暗处|night|dark/.test(q) && !/白天|昼夜|只|才|day|only/.test(q);
  const steps=compensation ? [balance,dark,bright,curve] : darkFirst ? [dark,bright,balance,curve] : [bright,dark,balance,curve];
  if(weak && !compensation) steps.unshift(weakStep);
  const answer=compensation ? "光补偿点是叶片吸收与释放 CO₂ 的速率恰好相等时的光照强度。"
    : weak ? "弱光下，光合作用和呼吸作用可以同时进行。叶片向外净释放 CO₂，说明呼吸比光合作用更强。"
    : "普通绿叶白天和夜间都在进行细胞呼吸。光照充足时，光合作用产生的 O₂ 多于呼吸消耗的量，叶片才会向外净放氧。";
  return {
    kind:"leaf", title:"绿叶的光合作用与呼吸",
    opening:answer+" 以一片绿叶为例，**CO₂ 净吸收速率 = 总光合速率 − 呼吸速率**。图中用相对值示意，假定有氧呼吸速率恒定，忽略光呼吸，读数仅用于比较。",
    defaults:{ light:compensation?20:weak?8:darkFirst?0:80, graph:0 }, input:{},
    quantities:{
      gross:{label:"总光合速率",unit:""},
      respiration:{label:"呼吸速率",unit:""},
      net:{label:"CO₂ 净吸收",unit:""},
    },
    steps,
  };
}
