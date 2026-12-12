import { independentExplanation,presentationMode,shortAnswerRequested } from "./subject-tools.mjs";

// Surface view, kidney-shaped guard cells. The ventral thickening is a
// structural landmark, not a sufficient explanation by itself.
// https://pmc.ncbi.nlm.nih.gov/articles/PMC5640513/
// https://pmc.ncbi.nlm.nih.gov/articles/PMC11232514/
export function stomaLesson(question,previous){
  if(typeof question!=="string"||question.length>185||!independentExplanation(question)||
    shortAnswerRequested(question)||presentationMode(question)==="text")return null;
  const q=question.normalize("NFKC").toLowerCase().replace(/\s/g,"");
  const parent=previous?.kind==="stoma";
  const guard=/保卫细胞|守卫细胞|守卫胞/.test(q);
  const pore=/气孔/.test(q)&&/叶片|叶子|叶面|叶表|绿叶|树叶|表皮|植物|保卫细胞|双子叶|蒸腾|细胞壁|开闭|开合|膨压|气孔.{0,10}(?:打开|张开|关闭|微张|失水|吸水)/.test(q);
  const follow=parent&&/那|再|如果|换成|改成|反过来|继续/.test(q)&&/吸水|失水|膨压|气孔/.test(q);
  if(!guard&&!pore&&!follow)return null;
  if(/实验|实操|如何操作|怎么操作|验证方法|操作过程|观察记录|实践报告|探究计划|具体材料|制片|几倍|多宽|几种|几种方法|检测|称量/.test(q))return null;
  if(!/开|闭|关|合|吸水|失水|水分|膨压|膨胀|萎缩|形状|弯曲|弯成|加厚|厚薄|厚壁|画|示意|结构|演示|拖动|可视化/.test(q))return null;
  if(/[\d%=°×μµ]|多少|多大|多长|几秒|几个|计数|倍数|时间曲线|半小时|比例|百分|定量|计算|求解|数据|取值|估算|实测|测量|测定|真实照片|显微|照片|拍摄|实验步骤|实验设计|实验报告|探究实验|实验方案|做实验|设计.{0,8}实验|实验材料|操作步骤|操作流程|分离|取材|撕取|染色|切片|培养|装片|解剖|溶液|试剂|浸泡|调控|装置|浓度|温度|湿度|速率|多少个|密度|面积|直径|微米|毫米|厘米|分钟|小时|曲线|离子|通道|激素|分子|基因|蛋白|信号|细胞器功能|叶绿体.{0,10}作用|渗透压|水势|光合|呼吸|光照|白天|晚上|夜间|中午|昼夜|气候|气象|根毛|细菌|真菌|单子叶|禾本科|小麦|玉米|水稻|旱生|水生|浮叶|仙人掌|哑铃|苔藓|蕨类|气缸|阀门|发动机|机械|肺泡|昆虫|动物|建筑|焊|金属|瓷器|混凝土|陶瓷|假如是|系统图|流程图|原图|如图|图中|游戏|翻译|代码|编程|歌词|拟人|故事|诗歌|只要文字|不要图|勿画|别画/.test(q))return null;
  const lost=/失水|缺水|脱水|关闭/.test(q)&&!/吸水|吸收|打开|开合|开闭/.test(q);
  const structure=["structure","找到两端和孔隙",
    "图中是常见双子叶植物叶表面的俯视示意。两枚肾形保卫细胞在两端相接，中间围出气孔。靠近孔隙的内壁较厚，深绿色小体是叶绿体。"];
  const absorb=["absorb","吸水后，孔隙张开",
    "保卫细胞吸水，液泡变大，细胞内的膨压升高。细胞壁各处伸展能力不同，两端又受到约束，两个细胞的中部就向外弯，孔隙变宽。"];
  const release=["release","失水后，孔隙变窄",
    "保卫细胞失水，膨压下降，弯曲程度减小。两侧内壁逐渐靠拢，气孔可以关闭，从而减少水蒸气散失。"];
  const opening=lost?"失水让保卫细胞的膨压下降，两侧内壁靠拢，气孔逐渐关闭。":
    "气孔是两枚保卫细胞之间的孔隙。吸水时，两枚细胞向外弯，孔隙张开。失水时，它们逐渐靠拢，孔隙变窄。";
  return {kind:"stoma",title:"双子叶植物 · 气孔的开合",input:{},defaults:{progress:lost?100:35},
    quantities:{},opening:opening+"这幅图只表示形状变化，不能用来读出实际孔径或含水量。",
    steps:lost?[structure,release,absorb]:[structure,absorb,release]};
}
