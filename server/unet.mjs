import {unetExamples,unetShape,tensor} from "../labs/unet.mjs";
import {presentationIntent,presentationMode,independentExplanation,shortAnswerRequested} from "./subject-tools.mjs";

const model=/(?<![a-z0-9])u[-_‐‑–—]?net(?![a-z0-9])|u[型形]分割网络/;
const other=/\+{2}|(?:nn|trans|res|swin|vit)u-?net|unet3|3d|三维|巢状|嵌套|注意力|attention|扩散|diffusion|transformer|resnet|vae|gan|lstm|densenet|残差网络|权重数|计算量|参数量|参数个数|参数总数|感受野|显存|运行时间|速度|训练|反向传播|梯度|优化器|学习率|数据集|损失|dice|指标|iou|代码|源码|伪码|编程|pytorch|tensorflow|keras|报错|实现一下|复现|调试|写一|翻译|英文|英语|论文总结|摘要|文献|引用|不要画|不用画|不演示|只讲|只用|纯文|不要图|对比|比较|区别|差异|vs|空洞|深度可分离|可变形|双线性|最近邻|不同结构|改进|设计模型|删掉|去掉|不拼接|相加替代|新题|换一道|上图|如图|图中|附件|拍照|这张照片/;
const named=i=>i===0?"input":i<=4?"encoder":i===5?"bridge":i<10?"skip":"output";

function parse(text,previous){
  if(typeof text!=="string"||text.length>190||shortAnswerRequested(text)||!independentExplanation(text)||presentationMode(text)==="text")return;
  const q=presentationIntent(text.normalize("NFKC")).toLowerCase().replace(/(u[-‐‑–—_]?net)\s+(?=\d)/g,"$1,").replace(/\s+/g,"");
  if(other.test(q)||!/[\u4e00-\u9fa5]/.test(q))return;
  const focus=/尺寸|大小|层|拼接|跳接|跳跃|跳连|编码|解码|通道|架构|结构|流程|原理|干什么|是什么|可视化|图解|结构图|网络图|怎么工作|怎么分割|为什么|特征图|采样|concat|skip|padding|裁剪|分辨率|原版|原论文|瓶颈/.test(q);
  const follow=previous?.kind==="unet"&&/^(?:那|再|如果|刚才|上次|继续|把|改|换|调|沿用|第|[ed][1-4])/.test(q)&&
    /通道|跳接|跳跃连接|拼接|解码|编码|采样|特征图|卷积|裁剪|分辨率|输入|原版|原论文|2015|padding|填充|[ed][1-4]/.test(q);
  if(!follow&&!(model.test(q)&&focus))return;
  if(/(?:新话题|另一个|另一题|换个模型|池化层数|下采样次数|自编码器|分割结果|分类任务|卷积参数|正则化|复杂度|激活函数|图像增强|池化改|直接相加|拼接改|线性层|代码|语言模型|语义检索|傅里叶|全连接|卷积核大小|注意力|视频|vit|vgg|yolo|bert|gpt|lora|dense|fcn|rnn|pnet|batch|prompt|损失函数|三层|五层|六层|最后一层为什么)/.test(q))return;
  if(follow&&!model.test(q)&&!/输入.{0,8}\d|通道.{0,6}\d|跳接|跳跃连接|拼接|特征图|裁剪|原版|原论文|2015|padding|同填充|无填充|[ed][1-4]|分辨率.{0,6}\d/.test(q))return;
  if(!follow&&/沿用|刚才|其余不变|上一次/.test(q))return;
  if(/不同的|几层网络|三次下采样|五次下采样|输入未知|条件不足|为何不用|和.*相比|两种版本|卷积步长|步幅|输入顺序|输出层激活|原理之外/.test(q))return;
  const paper=/2015|原版|原始论文|原论文|最初|最早/.test(q)||/572[×x*]572/.test(q)&&/388[×x*]388/.test(q);
  const valid=paper||/valid|不填充|不补零|无填充|padding=0/.test(q);
  const same=/same|同填充|等尺寸填充|padding=1|教学版/.test(q);
  if(same&&valid)return;
  let side,channels,base,classes,stage;
  let rest=q.replace(/2015|padding=[01]|(?:3×3|3x3)卷积/g,"");
  if(paper&&/572[×x*]572/.test(rest))rest=rest.replace(/388[×x*]388(?:[×x*]2)?(?![\d×x*])/,"输出尺寸");
  const dims=rest.match(/(\d+)[×x*](\d+)(?:[×x*](\d+))?/);
  if(dims){
    const [a,b,c]=dims.slice(1).map(Number);
    if(a===b){side=a;channels=dims[3]?c:undefined;}
    else if(b===c){side=b;channels=a;}else return;
    if(/(?:输出|瓶颈|特征图|解码器)(?:尺寸|分辨率)?(?:是|为|到|=)?$/.test(rest.slice(0,dims.index)))return;
    rest=rest.replace(dims[0],"#");
  }else{
    rest=rest.replace(/(?:输入(?:边长|尺寸|大小|分辨率)?|分辨率|边长)(?:是|为|=|改成|调整为|改为|换成|调到|变成|取)?(\d+)(?:像素|px)?/i,(_,n)=>{side=+n;return "#";});
  }
  let entered;
  rest=rest.replace(/(?:输入通道数?|通道数)(?:是|为|=|改成|改为|换成|调到|设为|取)?(\d+)/, (m,n,index)=>{
    if(!m.startsWith("输入") && /首层|初始|基础|起始|首级|第一层|输出/.test(rest.slice(Math.max(index-6,0),index)))return m;
    entered=+n;return "#";
  });
  if(entered!==undefined){
    if(channels!==undefined&&channels!==entered)return;
    channels=entered;
  }
  rest=rest.replace(/(?:首层|第一个卷积层|基础|第一层|初始|起始|首级|base)(?:的)?(?:通道数?|宽度)(?:是|为|=|改成|改为|换成|调到|设为|取)?(\d+)/,(_,n)=>{base=+n;return "#";});
  rest=rest.replace(/(?:输出|分割|分为|分成|类别数|输出通道数?)(?:是|为|=|改为|改成|设为)?(\d+)(?:个)?(?:类|通道)?/,(_,n)=>{classes=+n;return "#";});
  rest=rest.replace(/(?:第)?([ed])([1-4])/,(_,k,l)=>{stage=k==="d"?10-Number(l):Number(l);return "#";});
  const digit=n=>Number(n)||"一二三四".indexOf(n)+1;
  rest=rest.replace(/第([1234一二三四])(?:个|层|级|条|次)?(?:的)?(跳跃连接|跳接|编码|解码|上采样)/,(_,v,k)=>{
    const i=digit(v);
    stage=k==="编码"?i:k==="跳跃连接"||k==="跳接"?10-i:5+i;return "#";
  });
  if(/[\d=+^%]|[三四五六七八九十百]+(?:个)?(?:类|通道|层网络)|多个输出|四次卷积|变宽|(?:把|将).{0,8}(?:翻倍|减半)/.test(rest))return;
  if(/二分类|两类/.test(q)){if(classes!==undefined&&classes!==2)return;classes=2;}
  if(/rgb|彩色/.test(q)){if(channels!=null&&channels!==3)return;channels=3;}
  if(/灰度|单通道/.test(q)){if(channels!=null&&channels!==1)return;channels=1;}
  const prior=follow?previous.defaults:null;
  const variant=valid?1:same?0:side===572?1:prior?.valid??0;
  const source=!paper&&prior&&prior.valid===variant?prior:unetExamples[variant];
  const s={...source,stage:stage??(/跳跃|跳接|拼接|concat|skip/.test(q)?6:/输出/.test(q)?10:/瓶颈/.test(q)?5:0)};
  for(const [k,v] of Object.entries({channels,base,classes,side}))if(v!==undefined){
    if(paper&&v!==unetExamples[1][k])return;
    s[k]=v;
  }
  return unetShape(s)?s:null;
}

export function unetLesson(q,previous){
  const s=parse(q,previous);
  if(!s)return null;
  const layers=unetShape(s),output=layers[10],b=layers[5],d=layers[s.stage]?.level?layers[s.stage]:layers[6];
  const show=x=>tensor(x.width,x.features);
  const original=s.valid&&Object.keys(unetExamples[1]).every(k=>unetExamples[1][k]===s[k]);
  const mode=original?"沿用 2015 年 U-Net 论文图 1 的示例。":s.valid?"用无填充的尺寸演示，参数由图中设置决定。":"图中采用同填充的教学示例。2015 年原论文用无填充卷积，图 1 的输入边长 572，输出边长 388。";
  const trace=(a,b)=>layers.slice(a,b).map(t=>t.name+" "+show(t)).join(" → ");
  const details={
    input:["从输入开始","张量按高 × 宽 × 通道写，省略批次维。输入为 "+show(layers[0])+"。每个卷积块用两次步幅 1 的 3×3 卷积，"+(s.valid?"每次边长减 2。":"每侧填充 1 格，边长不变。")],
    encoder:["下采样前留下一份特征","编码端每级先做两次卷积，再用 2×2 最大池化把边长减半。留给跳接的是池化前的特征。"+trace(1,5)+"。"],
    bridge:["看最深处的特征","第四次池化后，边长为 "+b.input+"。经过两次卷积得到 "+show(b)+"。这一层汇集更大范围的上下文，但精细的边缘已经难以定位。"],
    skip:["把 E"+d.level+" 的细节送到 D"+d.level,"先通过 2×2、步幅 2 的转置卷积得到 "+tensor(d.up,d.features)+"。"+(d.crop?"E"+d.level+" 的边长是 "+d.source+"，上下左右各裁 "+d.crop+" 格后与它对齐。":"同级编码特征的高、宽已经匹配。")+"沿通道维拼接，"+d.features+" + "+d.features+" = "+d.concatChannels+"，得到 **"+tensor(d.up,d.concatChannels)+"**。后续卷积可以分别读取两路特征，再学会怎么融合。"],
    decoder:["逐级恢复空间分辨率","每次拼接后再卷积两次，得到各级输出。"+trace(6,10)+"。拼接本身增加通道数，放大空间尺寸的是上采样。"],
    output:["得到逐像素分数","最后用 1×1 卷积把通道数从 "+output.inChannels+" 改为 "+output.features+"，得到 "+show(output)+" 的分数图。"+(s.valid?"无填充卷积让输出对应输入中心区域。":"空间位置和输入逐点对应。")+"这里演示张量尺寸，不执行训练或图像推理。"]
  };
  const first=named(s.stage);
  const order=[first,...Object.keys(details).filter(k=>k!==first)];
  return {kind:"unet",title:"U-Net · 特征图与跳跃连接",defaults:s,input:{order},
    quantities:{width:{label:"本级边长",unit:"px"},features:{label:"输出通道"},concatChannels:{label:"拼接通道"},crop:{label:"单边裁剪",unit:"px"},outputSide:{label:"最终边长",unit:"px"}},
    opening:"分割图像时，要同时判断「是什么」和「边界在哪」。U-Net 把编码端保留下来的细节送到对应的解码层，与上采样得到的上下文特征按通道拼接。"+mode,
    steps:order.map(k=>[k,...details[k]])};
}
