// Conceptual single-leaf CO₂ budget. Sources: OpenStax Biology 2e §§4.3, 8.1;
// https://life.scnu.edu.cn/biology/jingpin/zwslx/fenye/xiti/3.htm
// A bare zero or 0 % on the light slider denotes darkness. Numbers with
// physical units, decimal fractions, durations and measured rates stay intact.
const darkSetting=/(?:相对)?(?:光照强度|光照|光强|光线|灯光|光源|亮度|光)\s*(?:(?:调|降|改|设|减|降低|变|拉|拨|切)(?:成|到|为|至)?|置|归|是|为|=)\s*(?:零|0)\s*%?(?![\d.%a-zμµ]|\s*(?:[a-zμµ]|勒|小时|分钟|秒|毫|微|克|度|瓦|单位|分贝|倍|流明))/g;
export function leafLesson(query) {
  if(query.length>512)return null;
  const q=query.normalize("NFKC").toLowerCase().replace(/\s+/g," ")
    .replace(darkSetting,"无光")
    .replace(/净\s*(co2|o2|氧气|二氧化碳)\s*(?=吸收|释放|交换)/g,"$1净");
  const plant=/植物|绿叶|叶片|叶肉|树叶|绿植|小树|叶子|盆栽|plants?|leaves|leaf/.test(q);
  const photo=/光合|photosynth/.test(q);
  const respiration=/呼吸|respir/.test(q);
  // A balance can be described without naming the compensation point. Keep
  // zero gas exchange distinct from zero incident light or a zero reading
  // with units in a quantitative exercise.
  const switchOn=/开灯|开(?:启|亮)(?:光源|台灯|灯)|打开(?:光源|灯|台灯)|开关灯|亮灯|灯亮|调亮|可调光/.test(q);
  const switchOff=/关灯|关(?:掉|闭|上)(?:光源|灯|台灯)|熄灯|灯灭|遮光|断光/.test(q);
  const balanceSignal=/净(?:光合|吸收|释放|交换|速率|消耗|放氧|排放|变化)|气体交换|收支/.test(q);
  const netZero=/(?:净(?:光合|吸收|释放|交换|速率|消耗|放氧|排放|变化)|气体交换|收支)[^，,。;；?？!！光照灯]{0,14}?(?:(?<![.\d])[零0](?![.\d%]|\s*(?:勒克斯|小时|分钟|毫|微|克|lux))|不进不出)/;
  const directions=q.replace(/不(?:再|会|向外|往外|向内|往里|从外界|向外界)+/g,"不");
  const noExchange=/不(?:吸收|吸入|进).{0,6}?不(?:释放|排出|呼出|出)|不(?:释放|排出|呼出|出).{0,6}?不(?:吸收|吸入|进)|没有(?:净)?气体交换|净交换消失/.test(directions);
  const equalSignal=/相等|一样(?:大|多|快|强)|持平|平衡|抵消|相抵/.test(q);
  const exchange=/净光合|气体交换|氧气|二氧化碳|放氧|吸氧|吐氧|排氧|吸碳|固碳|co2|o2|oxygen|carbon dioxide/.test(q);
  const compensation=/光(?:照|强)?补偿点|light compensation point/.test(q) ||
    (plant || photo) && (netZero.test(q) || noExchange && exchange ||
      /补偿点/.test(q) && /光|亮度|明暗/.test(q) ||
      equalSignal && (photo && respiration || exchange && /吸收|释放|收支|吸氧|放氧/.test(q)));
  const light=switchOn || switchOff || /光照|强光|弱光|微光|有光|无光|暗处|黑暗|白天|夜|晚上|中午|日间|日照|阳光|光强|day|night|light|dark/.test(q);
  if (!(compensation || photo && (respiration || exchange || light) ||
      plant && (respiration || exchange || balanceSignal) && (light || exchange))) return null;

  // Gas flux through a permeable pore is in scope. Changes in aperture,
  // water status or guard-cell physiology need a different model.
  const pore=/气孔/.test(q);
  if (pore && (!exchange || /保卫细胞|守卫细胞|开闭|开合|闭合|关闭|张开|开放|开度|大小|孔径|结构|数量|调控|失水|缺水|水分|干旱|气孔.{0,5}(?:开|关|闭|变化|变大|变小)/.test(q)))return null;
  const unhandled=/二氧化碳补偿点|co2补偿点|光呼吸|光抑制|光饱和|光反应|暗反应|途径|光合色素|叶绿素|电子传递|光系统|光解|卡尔文|有氧呼吸.{0,4}阶段|糖酵解|淀粉|碳同化|同位素|来源|来自|根部|根系|仙人掌|景天|多肉|藻|细菌|真菌|无氧|缺氧|发酵|好氧|氧化磷酸化|人工照明|光质|照明时间|补光灯|灯泡|光谱|浓度|温度|蒸腾|红光|蓝光|波长|干重|增重|整株|反应式|方程式|实验步骤|探究实验|密闭|装置|卧室|睡觉|健康|安全|人体|动物|代码|翻译|写诗|故事|纯文字|只要文字|不要画|不画|atp|nadph|cam\b|cactus|algae|photorespiration|concentration|temperature|equation|translate/;
  const numeric=q.replace(netZero,match=>match.replace(/(?<![.\d])0$/,"零")).replace(/\bco2\b|\bo2\b/g,"");
  if (q.length>230 || unhandled.test(q) || /[\d%=°]|[零一二两三四五六七八九十百]+(?:克|小时|勒克斯|倍|分钟|单位)/.test(numeric)) return null;

  const bright=["bright","白天也需要呼吸","叶绿体利用光能固定 CO₂，制造有机物并释放 O₂。细胞同时分解有机物获得能量，线粒体参与有氧呼吸。当光合作用更强，CO₂ 净流入叶片，O₂ 净流向外界。"];
  const dark=["dark","没有光时","叶绿体停止光合作用。线粒体仍参与有氧呼吸，细胞消耗 O₂、释放二氧化碳（CO₂）。此时 O₂ 净流入叶片，CO₂ 净流向外界。把光照调到微弱水平，两种作用可以同时进行，呼吸却仍占上风。"];
  const balance=["balance","为什么光补偿点的净交换为零","光合作用固定的 CO₂ 恰好抵消呼吸释放的 CO₂。外界测得的净交换为零，叶内两种作用都在进行。"];
  const curve=["curve","读懂零线两侧","横轴是相对光照，纵轴是 CO₂ 净吸收速率。曲线在零线下方表示净释放，在上方表示净吸收。拖动读数点，找出方向改变的位置。"];
  const weakStep=["dim","弱光下哪种作用更强","光合作用已经开始，但固定的 CO₂ 少于有氧呼吸释放的量，此时叶片向外净释放 CO₂。逐渐调亮光源，观察气体交换箭头何时换向。"];
  const move=/从.{0,10}?(?:挪|拿|转|移|放|搬|换)(?:回|到|进|入|至|去|出|在|向)([^，。!?？,]{1,12})/.exec(q);
  const weak=/弱光|微光|光照微弱|光线很弱|dim light|low light/.test(move?.[1]??q);
  const darkCue=/晚上|夜间|夜里|无光|黑暗|暗处|暗室|遮光|黑屋|暗中|night|dark/;
  const darkFirst=move ? darkCue.test(move[1]) : !switchOn &&
    (switchOff || darkCue.test(q) && !/白天|昼夜|只|才|day|only/.test(q));
  const steps=compensation ? [balance,dark,bright,curve] : darkFirst ? [dark,bright,balance,curve] : [bright,dark,balance,curve];
  if(weak && !compensation) steps.unshift(weakStep);
  const oxygen=/氧气|吸氧|放氧|吐氧|排氧|(?:^|[^c])o2|oxygen/.test(q);
  const answer=compensation ? "光补偿点是叶片吸收与释放 CO₂ 的速率恰好相等时的光照强度。"
    : weak ? "弱光下，光合作用和呼吸作用可以同时进行。若叶片向外净释放 CO₂，说明呼吸比光合作用更强。"
    : darkFirst ? "进入黑暗后，叶片转为净释放二氧化碳（CO₂）。叶绿体停止光合作用，线粒体仍参与有氧呼吸，消耗 O₂、释放 CO₂。"
    : move ? "恢复充足光照后，叶绿体固定二氧化碳（CO₂）的速率超过呼吸释放的速率，叶片从净释放转为净吸收。线粒体仍在参与有氧呼吸。"
    : "普通绿叶白天和夜间都在进行细胞呼吸。光照充足时，光合作用产生的 O₂ 多于呼吸消耗的量，叶片才会向外净放氧。";
  const flux=exchange && !compensation && (oxygen || pore || /流向|方向|往哪|进出|箭头/.test(q));
  const pathway=pore?"图中假设气孔可通气，箭头表示叶片与外界之间的净流向。":"";
  const contrast=flux
    ? "光照高于补偿点时，叶片净吸收 CO₂、净释放 O₂。把光调低到补偿点，两种气体的净交换都为零。再调暗，两支箭头同时反向，CO₂ 向外，O₂ 向内。"
    : "";
  return {
    kind:"leaf", title:"绿叶的光合作用与呼吸",
    opening:(switchOn && /开灯|灯亮|光源|开关灯|亮灯|打开|台灯/.test(q)?"开灯后，叶片仍要通过呼吸作用为细胞活动提供能量。":"")+answer+
      (compensation?"此时叶绿体还在固定 CO₂，细胞呼吸也在释放 CO₂，两者恰好抵消。":"")+
      (compensation && oxygen?"图中假设两种气体的交换量等比变化，此时光合作用释放的氧气正好供呼吸消耗。":"")+
      pathway+contrast+
      "以一片绿叶为例，**CO₂ 净吸收速率 = 总光合速率 − 呼吸速率**。图中用相对值示意，假定有氧呼吸速率恒定，忽略光呼吸，读数仅用于比较。",
    defaults:{ light:compensation?20:weak?8:darkFirst?0:80, graph:0 }, input:{},
    quantities:{
      gross:{label:"总光合速率",unit:""},
      respiration:{label:"呼吸速率",unit:""},
      net:{label:"CO₂ 净吸收",unit:""},
    },
    steps,
  };
}
