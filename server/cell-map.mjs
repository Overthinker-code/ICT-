// Typical leaf and animal cells; this diagram does not generalise to every specialised cell.
// https://openstax.org/books/biology-2e/pages/4-3-eukaryotic-cells
const parts = [
  ["membrane","细胞膜","界定细胞的边界，控制物质进出。植物细胞也有细胞膜，紧贴在细胞壁的内侧。","控制物质进出的薄层"],
  ["nucleus","细胞核","大部分遗传信息保存在这里。图中较深的小圆点表示核仁。图示为有细胞核的典型真核细胞。","储存大部分遗传信息的结构"],
  ["cytoplasm","细胞质","细胞膜以内、细胞核以外的部分，包括细胞质基质和其中的细胞器。引线指向基质。","包含基质和多种细胞器的区域"],
  ["mitochondrion","线粒体","内膜向内折叠形成嵴。它是有氧呼吸的主要场所，植物细胞和动物细胞都需要通过呼吸获得可用的能量。","内膜形成嵴，有氧呼吸的主要场所"],
  ["wall","细胞壁","植物细胞膜外还有一层以纤维素为主要成分的细胞壁，支撑和保护细胞。动物细胞没有这层结构。","细胞膜外起支撑和保护作用的结构"],
  ["vacuole","中央液泡","成熟植物细胞常有一个大的中央液泡，内部的细胞液含有水和多种溶质。它能贮存物质，也有助于维持膨压。","内含细胞液、有助于维持膨压的结构"],
  ["chloroplast","叶绿体","绿色叶肉细胞中的光合作用在这里进行。植物体各处的细胞并不都含有叶绿体，例如许多根部细胞就没有。","绿色叶肉细胞进行光合作用的场所"],
];

export function cellMapLesson(question) {
  const q=question.normalize("NFKC").replace(/\s+/g,"");
  const plant=/植物细胞|动植物|叶肉细胞|动物与植物|动物和植物|植物与动物|植物和动物/.test(q);
  const animal=/动物细胞|人体细胞|人的细胞|动植物|动物和植物|动物与植物|植物和动物|植物与动物/.test(q);
  if(!plant && !animal)return null;
  // A structural diagram cannot explain the direction of water transport.
  if(/溶液|溶质|水往|水流|外液|外面更[浓稀]|细胞外更[浓稀]/.test(q))return null;
  if(q.length>180 || /[\d=]|原核|细菌|真菌|低等|成熟红细胞|组织|分裂|分化|培养|实验步骤|切片|制片|显微镜|电镜|标本|等渗|高渗|低渗|水分子|清水|盐水|渗压|渗透|吸水|失水|质壁|遗传|基因|代谢|净光合|强度|呼吸速率|能量流|循环|反应式|核糖体|高尔基体|溶酶体|中心体|内质网|双层膜|运输过程|排列顺序|完整过程|所有细胞器|画一幅画/.test(q))return null;
  if(!/结构|区别|比较|对比|异同|图解|标注|识图|模式图|读图|哪一层|怎么分|细胞器|画个图|细胞(膜|核|质|壁)|叶绿体|液泡|线粒体/.test(q))return null;
  const both=animal && plant;
  const illustrated=plant?parts:parts.slice(0,4);
  const priority=illustrated.findIndex(([,label])=>q.includes(label.replace("中央","")));
  const items=priority>0 ? [illustrated[priority], ...illustrated.filter((_,i)=>i!==priority)] : illustrated;
  const correction=animal && /(?:为什么|为何).{0,4}(?:没有|缺少|不含)叶绿体/.test(q) ? "典型动物细胞不通过光合作用合成有机物，没有叶绿体。叶肉细胞里绿色的小椭圆是叶绿体，可与两图共有的线粒体对照。" : plant && /(?:没有|不含|不存在|不需要)(?:了)?线粒体/.test(q)
    ? "植物细胞也有线粒体。叶绿体负责光合作用，线粒体参与有氧呼吸，在图里找内膜有折叠的椭圆形结构。" : "";
  const intro=both?"两种细胞都有细胞膜、细胞质、细胞核和线粒体。辨认成熟绿色叶肉细胞，先找膜外的细胞壁，再看大液泡和叶绿体。"
    : plant?"以成熟的绿色叶肉细胞为例。最外面是细胞壁，细胞膜在它内侧。大液泡占据中央，细胞核常被挤到一侧。"
    :"典型动物细胞最外面是细胞膜，没有细胞壁、叶绿体和植物式的大中央液泡。图中选出四处常考结构。";
  return {
    kind:"cellMap", title:both?"动植物细胞对照":plant?"植物细胞结构":"动物细胞结构",
    opening:(correction || intro)+" 点图上的标注看作用，或切到「读图自测」按编号辨认。",
    defaults:{part:0},quantities:{},
    input:{plant,animal,parts:items.map(([key,label,,hint])=>({key,label,hint}))},
    steps:items.map(([key,label,text])=>[key,label,text]),
  };
}
