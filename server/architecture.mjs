import { z } from "zod";
import { shortAnswerRequested } from "./subject-tools.mjs";
import { attentionExample, decoderRows } from "../labs/architecture.mjs";

// The representation depends on what the learner is asking to see. A reference
// to a module in a system question is not a request to tune that module.
const transformer = /\btransformers?\b|attention\s+is\s+all\s+you\s+need|变换器架构|编解码器注意力/i;
const attention = /\battention\b|自注意力|交叉注意力|注意力(?:机制|头)|多头注意力|\bQKV\b|Q\s*[,、/]\s*K\s*[,、/]\s*V/i;
const decoder = /\bGPT(?:-?\d[\w.]*)?\b|decoder[- ]only|仅解码器|纯解码器|只用解码器/i;
const encoder = /\bBERT\b|encoder[- ]only|仅编码器|纯编码器/i;
const detail = /架构|结构|流程|模块|全貌|数据流|整体|原理|为什么|区别|如何|关系|扮演|机制|讲解|讲讲|通俗|直观|内部|原论文|图解|工作|生成|推理|怎么|理解|介绍|学一下|是什么|什么是|explain|architecture|how (does|do)|walk me through/i;
const skip = /源码|写代码|实现代码|翻成|翻译成|译成|变压器|小作文|仅.{0,2}公式|求导|证明|训练脚本|调试|报错|中译英|英译中|价格|多少钱|注册|登录|版本号|开通|下载|推荐|最新|新闻|只说结论|(?:flash|linear|sparse)[ -]?attention|线性注意力|稀疏注意力|反向传播|梯度|[数几]个(?:注意力)?头|多少(?:个)?(?:注意力)?头/i;
const specialized = /为什么|如何|怎么|讲解|详解|讲讲|图解|原理|什么是|架构|机制|流程|数据流|示意图|画出|模块|怎样|经历|经过|运行|运作|工作|可视化|介绍|分支|路径|结构|干嘛|干什么|捋一下|能否|回路|跳跃连接|KV\s*cache|画一|explain|diagram/i;
const otherSystem = /\b(?:U-?Net|RAG|ResNet\d*|LSTM|CNN|RNN|ViT|VAE|GAN|CLIP|MoE|GNN|BPE|GRU|DETR|LoRA|GCN|Swin|LLaMA|T5|YOLO\w*|Diffusion|TCP|DNS|HTTP[S]?|CDN|Kubernetes|Redis|MapReduce|Kafka|MLP|DQN)\b|大语言模型|大模型|语言模型|残差块|残差连接|投影捷径|反馈回路|\bLLMs?\b|卷积神经网络|图神经网络|扩散模型|检索增强|残差网络|检索增强生成|跳跃连接|强化学习|图像分割|自动编码器|知识蒸馏|微服务|浏览器渲染|编译器|操作系统|计算机网络|缓存一致性|光合作用.{0,12}暗反应|双循环|血液循环|心肺循环|肺循环|体循环|水循环|碳循环|食物网|信号转导|电力系统|流水线|路由器|神经网络|编码器.{0,4}解码器/i;
const subtopic = /位置编码|残差|多头|前馈|编码器|解码器|掩码|遮罩|因果|归一化|层归一|(?:cross|self|masked)[- ]attention|\bFFN\b|\bQKV\b|自注意力|交叉注意力/i;
const compare = /对比|比较|区别|异同|差别|\bvs\.?\b|differ/i;

export function visualGoal(q, previous) {
  if (!q || q.length>450 || shortAnswerRequested(q) || skip.test(q) || /配图即可|校对|修改代码|[写做]一[份篇]|^\s*翻译[:：]/.test(q)) return null;
  const hasTransformer=transformer.test(q), gpt=decoder.test(q), bert=encoder.test(q);
  const system=hasTransformer || gpt || bert;
  const revisit=previous?.kind==="transformer" && !otherSystem.test(q) &&
    (subtopic.test(q) || /偷看未来|未来词|下一词|预测下一个词|遮住后面/.test(q) ||
      /继续|刚[才刚]|上面|这里|这个|这张|图里|其中|再讲|展开|^那/.test(q) &&
      /这层|这一层|这两条|箭头|这个头|这一步|注意力|多头|维度|生成下一个|解码|屏蔽|未来词|预测下一个|下一词|这个模块|Q\s*[,、/]\s*K/i.test(q));
  const maskDemo=/解码器|decoder/i.test(q) && /自注意力|self[ -]attention/i.test(q) && /掩码|遮罩|遮挡|屏蔽|未来|因果|mask/i.test(q);
  const scoreExperiment=/温度|分数|得分|权重.{0,6}(?:调|计算|分布)|点积\s*[=:为]?\s*-?\d|[dD]_?k?\s*=|[零一二两三四五六七八九十\d]+(?:个)?(?:注意力)?头|\d+\s*[- ]head|heads?\b|头数|[「“"]|给我演示\s*Attention$/i.test(q);
  if (scoreExperiment && !system && !revisit && !maskDemo) return null;
  if (/(?:求|算出|算一下|计算出|帮我算).{0,20}(?:矩阵|向量|维度|参数量|头数|复杂度|输出)|(?:Q|K|V|d_k|d_model|点积)\s*[=:为]\s*[\d\[-]/i.test(q))return null;
  if (compare.test(q) && !/示意图|结构图|数据流|架构图|连线/.test(q) &&
      ((system && /RNN|LSTM|CNN|卷积网络/i.test(q)) || gpt&&bert))return "compare";
  const other = otherSystem.test(system ? q.replace(/编码器.{0,4}解码器|神经网络|大?语言模型|大模型|残差连接|\bLLMs?\b/gi,"") : q);
  if ((system || attention.test(q)) && (other || /(?:KV\s*cache|RoPE|旋转位置编码|GQA|MQA|多查询|分组查询|滑动窗口|混合专家|视觉Transformer|视觉\s+Transformer|交叉熵|蒸馏|分词器|微调|对齐训练|训练过程|beam search|束搜索)/i.test(q))) {
    return detail.test(q)||specialized.test(q) ? "network" : null;
  }

  if ((system && (hasTransformer || detail.test(q) || subtopic.test(q) || /^(?:GPT|BERT)$/i.test(q.trim()))) || revisit ||
      (!other && attention.test(q) && (!scoreExperiment || maskDemo) && (subtopic.test(q) || /缩放|点积|机制|矩阵|原理|计算过程|如何计算|讲解|讲讲|为什么|直观|是什么|什么是/i.test(q)))) {
    if (!system && !revisit && /注意力(?:不集中|训练|分散|管理)|心理学|比较单头|头数|给我.{0,8}模拟/.test(q))return null;
    return "transformer";
  }
  if (/不画|不用图|只用文字|不要图|算出|计算题|高考|已知|证明|^如何安装|用.{0,8}编写/.test(q))return null;
  if (compare.test(q) && !/架构图|流程图|结构图|数据流|模块图/.test(q))return other?"compare":null;
  if (/(?:架构图|模块图|结构框图|数据流图|拓扑图|信息流图|计算图)|(?:论文|模块|系统|网络|算法|模型).{0,14}(?:整体结构|架构|数据流)|(?:架构|数据流).{0,10}(?:图解|演示|结构|模块)/.test(q) ||
      other && specialized.test(q))return "network";
  return null;
}

const shape = {
  overview:["先看信息怎样流动","Transformer 把注意力放在层内，让每个位置读取别处的信息。前馈网络再逐位置变换特征，残差通路保留原表示。"],
  embed:["词序怎样进入模型","把词元变成向量，再加入位置信息。原论文中词嵌入与正弦位置编码相加，位置不同，送入后续层的向量就不同。"],
  encode:["编码器先读完整句子","源句各位置都可以读取整句。同一层的输入分别投影为 Q、K、V。每个位置一行权重，决定从哪些位置读取内容。"],
  masked:["为什么要遮住未来","目标序列右移一位。掩码在 Softmax 前把未来位置排除，当前位置只能看自己和之前的位置。比较开关前后的灰色上三角。"],
  cross:["解码器怎样找到原文","交叉注意力的 Q 来自解码器，K 和 V 来自编码器末层输出。每一行都是一个目标位置对整句原文的读取。"],
  mix:["从匹配分数到新向量","每个头分别计算 $\\operatorname{softmax}(QK^\\top/\\sqrt{d_k})V$。按行归一化后再对 V 加权，各头的结果拼接后还要做输出投影。"],
  block:["残差、归一化与前馈","注意力让位置之间交换信息，前馈层对每个位置分别使用同一组参数。原始结构在每个子层外做残差相加和层归一化。"],
  output:["如何生成下一个词","最后一个位置的向量经线性映射得到词表分数，Softmax 给出下一个词的分布。选中一个词后，把它放入下一轮上下文。"],
  feature:["怎样使用编码结果","双向编码器输出每个位置的上下文表示。分类等任务会再接任务头，掩码语言建模则用对应位置的表示预测被遮住的词。"],
};
const topics={
  classic:["overview","embed","encode","masked","cross","mix","block","output"],
  decoder:["overview","embed","masked","mix","block","output"],
  encoder:["overview","embed","encode","mix","block","feature"]
};
function requestedRow(question) {
  const numbers=new Set();
  for(const [,n] of question.normalize("NFKC").matchAll(/第\s*([一二三四1-4])\s*行/g))
    numbers.add(Number(n)||"一二三四".indexOf(n)+1);
  if(/首行|第一行|预测(?:首词|第一个词)/.test(question))numbers.add(1);
  if(/末行|最后一行/.test(question))numbers.add(4);
  // A comparison between several rows has no single requested start.
  return numbers.size===1?[...numbers][0]-1:1;
}
export function transformerLesson(q, previous) {
  const revisit=previous?.kind==="transformer" && !transformer.test(q);
  const type=encoder.test(q)&&!decoder.test(q)?"encoder":decoder.test(q)&&!encoder.test(q)&&!/原论文|原版|原始架构/.test(q)?"decoder":
    revisit && !/交叉注意|cross[- ]attention/i.test(q) && Object.hasOwn(topics,previous?.input?.variant)?previous.input.variant:"classic";
  const classic=type==="classic", enc=type==="encoder";
  const focused=/交叉注意力|自注意力|因果掩码|多头|层归一化|位置编码|前馈|残差|QKV|cross[- ]attention/i.test(q);
  const tour=classic&&/动画|动态演示|计算透视|跟踪数据流|演示因果掩码|掩码.{0,10}对比.{0,12}交叉注意力/.test(q);
  const full=tour||transformer.test(q) && (/整体|全貌|原论文|先.{0,6}架构|总图|全景/.test(q) ||
    !focused && !/(仅|重点|只|专门)(?:用|想|看|讲|解释|演示|展示)|为什么|怎么计算|是干什么|起什么作用/.test(q));
  let focus = full?"overview":/交叉|cross[- ]attention/i.test(q)?"cross":
    /因果|遮|掩码|未来|masked/i.test(q)?"masked":/位置编码|词嵌入/.test(q)?"embed":
    /归一化|残差|前馈|\bFFN\b/i.test(q)?"block":/下一个|下一词|逐词|怎么生成/.test(q)?"output":
    /编码器.{0,6}自注意力/.test(q)?"encode":
    attention.test(q)||/多头/.test(q)?"mix":"overview";
  if(!topics[type].includes(focus))focus="overview";
  const keys=topics[type].filter(k=>k!==focus);
  const order=[focus,...keys];
  const timeline=focus==="overview"?order:order.filter(k=>k===focus||k==="mix"||
    (["encode","masked","cross","block","embed"].includes(k) && !(focus==="output" && k==="block")));
  const header={
    classic:"Transformer · 编码与生成",
    decoder:"GPT 类模型 · 逐词生成",
    encoder:"BERT 类模型 · 双向编码",
  }[type];
  const statements={
    ...shape,
    ...(!classic && {
      overview:enc?["双向编码器","BERT 类模型用一组编码器层让每个词读取双向上下文，不接原始 Transformer 的自回归解码器。"]:
        ["仅解码器架构","GPT 类模型把提示和已生成的词放在同一条序列里，用因果自注意力读取前缀。没有单独的源句编码器或交叉注意力。"],
      embed:["词元与位置","先得到每个词元的表示，再把位置信息引入计算。具体位置表示随模型而异。"],
      block:["残差与前馈","每个子层都保留残差连接。前馈网络在每个位置独立变换特征。归一化放在子层之前还是之后，取决于具体模型。"]
    })
  };
  const opening={
    classic:"Transformer 是整套网络，Attention 是其中让不同位置交换信息的运算。以翻译为例，编码器读完整句原文，解码器一边看已生成的译文，一边回看原文，逐词预测下一项。",
    decoder:"GPT 类模型每次只根据已有前缀预测下一项。把提示和已生成的词放在一起，层层做因果自注意力，就能用同一条路径反复生成。",
    encoder:"BERT 类模型用双向自注意力读完整个输入。它先为每个位置形成上下文表示，后续任务再利用这些表示。"
  }[type];
  if(tour){
    statements.masked=["为什么要遮住未来","把参考译文向右移一位，第二行输入 I，标签是 like。右移仍把 like 留在第三列，所以还要在 Softmax 之前把未来列设为负无穷。关闭掩码，观察第三列的权重。"];
    statements.block=["一个词怎样经过前馈网络","同一套前馈网络逐行处理各词。第一层把 512 维扩到 2048 维，ReLU 将负数置零，第二层压回 512 维。输出与原输入逐维相加后再做层归一化。"];
  }
  const entry=tour?(/掩码|偷看|泄露/.test(q)?"masked":/交叉/.test(q)?"cross":"encode"):focus;
  const mode = entry==="cross"?2:entry==="masked"||type==="decoder"?1:0;
  const row=requestedRow(q);
  return {
    kind:"transformer",title:header,
    input:{variant:type,focus,keys:timeline,modules:topics[type],source:["我","喜欢","读","书"],target:["I","like","reading","books"]},
    defaults:{panel:tour?3:focus==="overview"||focus==="embed"||focus==="block"||focus==="feature"?0:focus==="output"?2:1,
      module:topics[type].indexOf(entry),mode,row,column:tour&&mode===1?Math.min(row+1,3):Math.min(row,1),head:tour&&/第[二2]个?头|头\s*2/.test(q)?1:0,mask:1,token:row,scale:1},
    quantities:{},opening:tour?"训练时，解码器可以并行计算整句译文，但每一行能读取的范围不同。以「我喜欢读书」为例，跟着第 "+(row+1)+" 行，看它怎样预测 "+["I","like","reading","books"][row]+"。先看右移后的输入，再关闭因果掩码，最后对照交叉注意力。":focus==="overview"?opening:statements[focus][1],
    steps:timeline.map(key=>[key,...statements[key]]),
  };
}

const plain=(n)=>z.string().trim().min(1).max(n).regex(/^[^<>\r\n$]+$/);
const prose=(n)=>z.string().trim().min(5).max(n).refine(t=>!/[<>]|#canvas-|!\[|\]\(|@\d/.test(t));
const schema=z.object({
  title:plain(48),opening:prose(380),
  nodes:z.array(z.object({label:plain(16),text:prose(270),signal:plain(26)})).min(3).max(9),
  edges:z.array(z.tuple([z.number().int(),z.number().int()])).min(2).max(16)
});
export const networkGuide = "为这个问题设计一张适合论文或教材的结构图。只返回 JSON 对象 {title, opening, nodes:[{label,signal,text}],edges:[[1,2],[2,3]]}。"+
  "选 4 至 7 个能解释因果或数据依赖的真实模块。按讲解顺序编号，从 1 开始。edges 是以序号表示的有向边，直接传递数据才连线。分支、汇合、跳连、反馈都应忠实保留，无需为了好看编造。所有节点必须连通，不能自环。"+
  "label 用模块名，限 10 个汉字。signal 用不超过 16 个字说明该处产生的具体数据或物质。text 用一到两句解释这个模块收到什么，做了什么，为什么需要，避免重复 signal。opening 一两句回答原问题。用中文纯文本，避免 Markdown、公式和长英文。看不出系统依赖时返回 {}。";
// Accept equivalent wire representations, but never manufacture a missing edge.
function normalizedGraph(spec) {
  if (!Array.isArray(spec?.nodes) || !Array.isArray(spec.edges) ||
      spec.nodes.length>9 || spec.edges.length>16) return spec;
  const pairs=spec.edges.map(e=>Array.isArray(e)?e:[e?.from??e?.source,e?.to??e?.target]);
  const endpoints=pairs.flat();
  const ids=spec.nodes.map(node=>node?.id);
  const labels=spec.nodes.map(node=>node?.label);
  const named=[ids,labels].find(list=>list.every(x=>typeof x==="string" && x.trim()) &&
    new Set(list).size===list.length && endpoints.every(id=>list.includes(id)));
  if (named) return {...spec,edges:pairs.map(pair=>pair.map(x=>named.indexOf(x)+1))};
  if (!endpoints.every(x=>Number.isInteger(x)||typeof x==="string"&&/^\d{1,2}$/.test(x)))return spec;
  const base=endpoints.some(x=>Number(x)===0)?1:0;
  return {...spec,edges:pairs.map(pair=>pair.map(x=>Number(x)+base))};
}
export function networkLesson(spec) {
  const parsed=schema.safeParse(normalizedGraph(spec));
  if(!parsed.success)return null;
  const {nodes,edges,title,opening}=parsed.data;
  if(new Set(nodes.map(n=>n.label)).size!==nodes.length)return null;
  const links=[], seen=new Set(), n=nodes.length;
  for(const [from,to] of edges) {
    if(from<1||from>n||to<1||to>n||from===to)return null;
    const pair=from+"-"+to;
    if(!seen.has(pair))links.push([from-1,to-1]);
    seen.add(pair);
  }
  const reach=new Set([0]);
  for(let i=0;i<n;i++)for(const [a,b] of links)if(reach.has(a)||reach.has(b)){reach.add(a);reach.add(b);}
  if(reach.size!==n)return null;
  return {kind:"network",title,opening,defaults:{step:0},quantities:{},
    steps:nodes.map(({label,text},i)=>["n"+i,label,text]),input:{nodes,edges:links}};
}


// Compare the decoder's displayed inputs against an independent shift of the
// unmodified targets. Scores, not rounded weights, determine visibility.
export function decoderEvidence(input) {
  if (input?.variant!=="classic" || ![input.target,input.source].every(words=>
    Array.isArray(words)&&words.length===4&&Array.from(words).every(w=>typeof w==="string"&&w.trim()))) return;
  const rows=decoderRows(input);
  const causal=attentionExample(1,0,1,0), cross=attentionExample(2,0,1,0);
  for(const [i,{position,prefix,next}] of rows.entries()) {
    if(position!==i+1 || prefix.length!==i+1 || prefix[0]!=="⟨s⟩" || next!==input.target[i] ||
       prefix.slice(1).some((token,j)=>token!==input.target[j]) ||
       causal[i].weights.some((w,j)=>j>i?w!==0||causal[i].scores[j]!==-Infinity:w!==1/(i+1)) ||
       cross[i].weights.some(w=>w!==1/input.source.length)) return;
  }
  return rows;
}

function rowFact({position,prefix,next}) {
  return "第 "+position+" 行的目标前缀是「"+prefix.join("、")+"」，待预测词是「"+next+"」。";
}

// The planner supplies the example and the explanation. Bind its numerical
// demonstration to the selected row so changing the example cannot leave an
// old prefix, a target in the input, or an incorrect number of visible keys.
function maskLesson(rows,index,reason) {
  const row=rows[index];
  const n=row.position;
  const why=reason.split(/(?<=[。！？])/u).find(line=>
    /防止|避免|阻止|不能|不可|不让|否则|才不会/.test(line) &&
    /未来|训练|偷看|答案|前缀|自回归|泄漏|泄露/.test(line) &&
    !/[a-z0-9⟨⟩]|第[一二三四]|看到|读到|读入|允许|输入|百分/i.test(line));
  return (why?why.replace(/([^。！？])$/,"$1。"):"训练时把译文右移一位，并用因果掩码防止解码器提前读到答案。")+rowFact(row)+
    "开启因果掩码，把 Q 的倍率调到 0，前 "+n+" 列各占 "+(n===1?"100%":"1/"+n)+"。";
}

// Guard concrete target-prefix claims in other paragraphs too. Only a
// named prediction with an explicit list of visible tokens is rewritten.
// Distinguish duplicate tokens by position whenever the row is specified.
export function alignDecoderText(text,rows) {
  if(!rows?.length)return text;
  const words=s=>s.toLowerCase().match(/[a-z]+(?:['’-][a-z]+)*/g)??[];
  const tokens=rows.map(row=>row.next.toLowerCase());
  return text.split(/(?<=[。！？\n])/u).map(line=>{
    // A diagnostic with the mask disabled, or a statement about the next
    // iteration, is allowed to mention that token as an input.
    if (/(?:关闭|关掉|去掉|移除|解除|不开|没有|不用).{0,5}掩码|掩码(?:已关|关闭)|下一(?:行|步|轮)|(?:预测|生成).{0,16}(?:之后|以后|后[，,])/.test(line)) return line;
    const action=line.match(/(?:预测|生成|译出|输出)(?:目标词|下一个词|单词|词元|出|的)?[\s「“"'*]*([a-z]+(?:['’-][a-z]+)*)/i);
    if(!action)return line;
    const byWord=rows.filter((_,i)=>tokens[i]===action[1].toLowerCase());
    const ordinal=line.match(/第\s*([1-4一二三四])\s*(?:行|步)/)?.[1];
    const row=ordinal?rows[(Number(ordinal)||"一二三四".indexOf(ordinal)+1)-1]:byWord.length===1?byWord[0]:null;
    if(!row||!byWord.length)return line;
    // Decoder columns are *inputs*, shifted one place from the targets.
    // Correct a named, quoted list only. A target word can still occur in a
    // general statement, or at another position when tokens repeat.
    const hidden=rows.at(-1).prefix.slice(row.position);
    if(row.next.toLowerCase()===action[1].toLowerCase() && /掩码|未来/.test(line)){
      line=line.replace(/((?:未来(?:的)?|后面(?:的)?|后续(?:的)?|目标侧(?:的)?)\s*)((?:[「“"'][a-zA-Z'’-]+[」”"'][\s、,，和与]*)+?)(?=\s*(?:列|位置|词元|都)?被(?:遮|屏蔽|挡))/gu,
      (all,lead,list)=>{
        const stated=words(list);
        if(!stated.length||stated.some(w=>!tokens.includes(w)))return all;
        let rest=hidden.map(w=>w.toLowerCase());
        const invalid=stated.some(w=>{
          const k=rest.indexOf(w);
          if(k<0)return true;
          rest.splice(k,1);return false;
        });
        return invalid&&hidden.length?lead+hidden.map(w=>"“"+w+"”").join("、"):all;
      });
    }
    const access=line.match(/(?<![不未无没])(?:只能看|只允许看|只看|能看到|可见(?:的词)?[为是有]?|读到|只能读|前缀(?:是|为|包括)|输入(?:是|为|包括))([^。！？；\n]*)/);
    if(!access)return line;
    const visible=access[1].split(/但|无法|不能|不可见|不会|看不到|遮住|屏蔽|预测|生成|未来|[；。]/)[0];
    const seen=words(visible).filter(w=>tokens.includes(w));
    const remaining=row.prefix.slice(1).map(w=>w.toLowerCase());
    // Consume occurrences, not distinct spellings.
    const outside=seen.some(w=>{
      const at=remaining.indexOf(w);
      if(at<0)return true;
      remaining.splice(at,1);
      return false;
    });
    return outside||!byWord.includes(row)?(line.match(/^\s*[@＠]\d+[.、:：]?\s*/)?.[0]??"")+rowFact(row):line;
  }).join("");
}

// The model chooses the route through the actual figure and a running example.
// Widget functions remain local. New queries never look up a stored response.
// Some providers return a whitespace-delimited sentence. Accept only an
// unambiguous four-token segmentation so every Q/K row has its own label.
const tokens=z.preprocess(value=>{
  if(typeof value!=="string")return value;
  const sentence=value.trim();
  return /^\p{Script=Han}{4}$/u.test(sentence)?[...sentence]:sentence.split(/\s+/);
},z.array(plain(9).regex(/^\S+$/u)).length(4));
const itinerary=z.object({
  opening:z.string().trim().min(10).max(280),
  lens:z.object({stage:z.enum(["encode","masked","cross"]),head:z.number().int().min(1).max(2),
    column:z.number().int().min(1).max(4),scale:z.union([z.literal(0),z.literal(1),z.literal(2)])}).optional().catch(undefined),
  steps:z.array(z.object({key:plain(16), text:z.string().trim().min(5).max(300)})).min(2).max(8),
  source:tokens.optional().catch(undefined),
  target:tokens.optional().catch(undefined)
});
export function directedTransformer(lab,spec) {
  const result=itinerary.safeParse(spec);
  if(!result.success)return null;
  const {steps,source,target,opening}=result.data;
  const selected=steps.map(s=>s.key);
  const available=new Map(lab.steps.map(([key,label])=>[key,label]));
  const {focus,variant}=lab.input;
  if (!selected.includes(focus) || selected.some(key=>!available.has(key)) || new Set(selected).size!==selected.length)
    return null;
  if(variant==="classic" && (!source || !target || [...source,...target].some(t=>/^(?:⟨s⟩|\[?BOS\]?|起始符)$/i.test(t))))return null;
  if (selected[0]!==focus) {
    const i=selected.indexOf(focus);
    steps.unshift(...steps.splice(i,1));
    selected.unshift(...selected.splice(i,1));
  }
  if (focus==="overview" && (steps.length<4 || variant==="classic" &&
    !["encode","masked","cross","output"].every(key=>available.has(key) && selected.includes(key))))return null;
  if ([opening,...steps.map(s=>s.text)].some(t=>/[<>]|#canvas-|```|\[看图\]|\]\(|@\d/.test(t)))return null;
  const input={...lab.input,keys:selected,...(variant==="classic"?
    {source,target:target.map((word,i)=>i===0||word==="i"?word[0].toUpperCase()+word.slice(1):word)}:{})};
  const rows=decoderEvidence(input);
  if(variant==="classic"&&!rows)return null;
  const lens=variant==="classic"&&result.data.lens;
  const defaults=lens&&selected.includes(lens.stage)?{...lab.defaults,panel:3,head:lens.head-1,
    mode:["encode","masked","cross"].indexOf(lens.stage),module:input.modules.indexOf(lens.stage),
    column:lens.column-1,scale:lens.scale}:lab.defaults;
  return {...lab,input,defaults,opening:alignDecoderText(opening,rows),steps:steps.map(({key,text})=>{
      const label=available.get(key);
      const content=text.startsWith(label)?text.slice(label.length).replace(/^[：:，。？?\s]+/,""):text;
      return [key,label,rows&&key==="masked"?maskLesson(rows,lab.defaults.row,content):alignDecoderText(content||text,rows)];
    })};
}
export function architectureBrief(lab) {
  const classic=lab.input.variant==="classic";
  return "根据本轮提问设计可实际操作的 Transformer 图解课。只返回 JSON {"+
    (classic?'source:["中文词1","中文词2","中文词3","中文词4"],target:["Word1","word2","word3","word4"],':"")+"opening,steps:[{key,text}]}。"+
    (classic?'需要架构动画或计算透视时增加 lens 字段，例如 "lens":{"stage":"masked","head":1,"column":3,"scale":1}。stage 只能从本次 steps 中选择 encode、masked 或 cross。head 取 1 或 2，column 取 1 到 4，scale 为 Q 倍率，默认 1，可取 0 或 2。按问题选择最能解释疑惑的矩阵格。':"")+
    (classic?"只设计一句话及其译文。每个数组元素只放一个词，禁止放整句、标点、空格或起始符。source 是中文原句的四个分词，target 是对应英文译文的四个单词，仅句首单词首字母大写，其余普通词用小写。选择贴合提问的自然表达，重复提问时换一个例句和切入点，未指定例句时用复数主语、频率副词、及物动词、复数名词宾语，各占一格，词长不超过9。英译句法正确，主谓一致。讲解用这同一句话，须区分已读前缀和待预测的下一个词。原版有编码器和解码器两路，不能说两个自注意力都能看全句。":"")+
    (classic?"目标右移一位。输入依次为起始符、target[0]、target[1]、target[2]，各行预测 target 同一行的词。masked 的 text 仅用一句讲清训练时为何防止偷看答案。具体行号、词表和权重由画布复算补充。":"")+
    "opening 用易懂的两句话直接回答主要问题。每项 text 约45至85字，讲清一个具体变化及其原因。别写成操作手册，别重复标题和开场白。"+
    "必须以 "+lab.input.focus+" 开始，每个 key 最多用一次。"+
    (lab.input.focus==="overview"?"按实际数据流选4至7步。"+(classic?"必须包括 overview、encode、masked、cross、output。若同时问到 Attention，再加入 mix，讲透 Q 和 K 怎样产生权重、如何读取 V。":""):
      "仅选最切题的2到4步。")+
    "可选的 key 和标题如下。"+JSON.stringify(lab.steps.map(([key,title])=>[key,title]))+
    "原版基础模型两侧各 6 层、512 维、8 个头、每头 64 维。不要把这些数字套用到其他变体。交叉注意力的 Q 来自解码器，K 和 V 来自编码器输出。"+
    "可点模块、查看可复算的二维教学示例矩阵、切换示例头和查询行、点击矩阵格查看该词的加权贡献、缩放查询向量 Q。各头的向量为教学数据，与词义无关，不得依据词义推断哪个词权重大。"+
    (lab.input.variant!=="encoder"?"因果模式能开关掩码。初始选择第 "+(lab.defaults.row+1)+" 行，开启掩码并把 Q 调到 0 时可见列权重相等。":"")+
    (lab.input.variant!=="encoder"?"逐词生成演示可以推进前缀。":"")+
    "不要杜撰百分比和控件。没有读取模型内部权重。用中文纯文本，数学符号用 Unicode，不要 Markdown。";
}
