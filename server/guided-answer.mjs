import { createTurn } from "./model.mjs";
import { canvasCue, stripCanvasCues } from "../shared/canvas-lesson.mjs";
import { architectureBrief, directedTransformer, decoderEvidence, alignDecoderText } from "./architecture.mjs";
import { figureSnapshot } from "../labs/architecture.mjs";
import { instruments } from "../shared/instrument-scenes.mjs";

// Recompute from the stored scene and controls, and compare against the exact
// linked passage. A prior answer can have described a different head or row.
export function inspectAttention(scene, values, steps, body) {
  const fig=figureSnapshot(scene,values);
  if(!fig?.weights)return null;
  const vec=numbers=>"["+numbers.map(v=>v===null?"−∞":v).join(", ")+"]";
  const step=steps.find(s=>s.actions?.some(a=>a.key===fig.stepKey));
  const binding=step?.bindings?.[0];
  const passage=binding ? body.split(canvasCue(binding))[1]?.split(/\n\n(?=\[看图\]|\*\*把原理连起来)/)[0]?.slice(0,700) : null;
  const explanation=[
    "**"+fig.focus+" · 头 "+fig.head+"**",
    ...(fig.prefix?["该步的前缀是「"+fig.prefix.join("、")+"」，待预测词是「"+fig.next+"」。"+
      (fig.stepKey==="cross"?"交叉注意力读取的是编码器输出，原文四列都可见。":
        !fig.mask?"当前关闭了掩码作对照，实际可见输入为「"+fig.visibleKeys.join("、")+"」。":"")]:[]),
    (fig.keys[0]==="⟨s⟩"?"起始符 ⟨s⟩ 占第 1 列。":"")+
      (fig.mask?"因果掩码只允许读取前 "+fig.position+" 列。":"这一行可以读取全部 "+fig.keys.length+" 列。")+
      (fig.queryScale===0?"查询向量缩放到零后，可见位置得分相同，权重均分。":"")+
      "归一化前的得分为 "+vec(fig.scores)+"，权重为 "+vec(fig.weights.map(w=>(w*100).toFixed(1)+"%"))+"。",
    "第 "+fig.selectedColumn+" 列对结果的贡献为 "+vec(fig.contribution)+"，所有列相加得到 "+vec(fig.output)+"。"
  ].join("\n\n");
  return {explanation,figure:fig,passage:passage??null};
}

// Publish only completed display fields. JSON, hidden reasoning and arbitrary
// markup never enter the activity timeline.
export function outlineProgress(task, emit, steps=[]) {
  let buffer="", last="";
  const names=new Map(steps.map(([key,title])=>[key,title]));
  return delta=>{
    if (buffer.length>16000)return;
    buffer+=delta;
    const labels=new Set();
    let preview="";
    for(const [,key,raw] of buffer.matchAll(/"(opening|label|key)"\s*:\s*("(?:[^"\\]|\\.)*")/g)){
      let value;
      try{value=JSON.parse(raw);}catch{continue;}
      if(!value || /[<>\x60$#\\\r\n]/.test(value))continue;
      if(key==="opening")preview=value.slice(0,180);
      if(key==="label" && !steps.length && value.length<=16)labels.add(value);
      if(key==="key" && names.has(value))labels.add(names.get(value));
    }
    const chapters=[...labels].slice(0,9);
    const stamp=JSON.stringify([preview,chapters]);
    if(stamp===last || !preview&&!chapters.length)return;
    last=stamp;
    emit({type:"tool-progress",id:task.id,progress:{preview,chapters}});
  };
}
export async function planTransformer(lab,context,signal,emit,task) {
  const next=createTurn({
    sessionId:context.id+"-figure",query:context.q,tools:[],signal,
    history:context.history.slice(-2).map(({role,body})=>({role,body:stripCanvasCues(body).slice(0,600)})),
    lesson:true,lessonGuide:architectureBrief(lab),memory:[],project:null,
    instructions:context.user.instructions||"",
    emit:event=>{if(event.type==="model-progress")emit(event);},
    onStructuredText:outlineProgress(task,emit,lab.steps),
  });
  const result=await next([]);
  let planned;
  try {
    const text=result.text.trim();
    planned=directedTransformer(lab,JSON.parse(text.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i)?.[1]??text));
  } catch {}
  return {lab:planned,usage:result.usage};
}

// IDs and targets are owned by the renderer. The model can only reference a
// numbered entry in this turn's inventory. Hold incomplete prefixes across SSE chunks.
export function guidedText(steps, emit) {
  let buffer="", beginning=true, output="", deferredSpace="", heading="";
  const seen=new Set();
  function flushLine(final) {
    if (beginning) {
      if (!final && /^\s*(?:[@＠]\d{0,2}[.、:：]?)?$/.test(buffer))return;
      buffer=buffer.replace(/^\s*[@＠](\d+)[.、:：]?\s*/,(_,n)=>{
        const index=Number(n)-1, step=steps[index];
        if(step && !seen.has(index)) {
          seen.add(index);
          heading=canvasCue(step.bindings[0])+"**"+step.title+"**\n";
        }
        return "";
      });
      beginning=false;
    }
    if(buffer) {
      const part=(output?deferredSpace:"")+heading+buffer;
      emit({type:"text",text:part});
      output+=part;
      if(buffer.trim())heading="";
      buffer=deferredSpace="";
    }
  }
  return {
    push(delta) {
      const lines=delta.replaceAll("\r","").split("\n");
      for(const [i,line] of lines.entries()){
        buffer+=line;
        const ended=i<lines.length-1;
        flushLine(ended);
        if(ended){beginning=true;deferredSpace="\n\n";}
      }
    },
    end(){flushLine(true);return {text:output.trim(), order:[...seen]};}
  };
}

// During teacher forcing the decoder row reads the shifted prefix and
// predicts the corresponding *unshifted* target token.
function shiftGuide(input){
  const columns=["⟨s⟩",...input.target.slice(0,-1)];
  const positions=decoderEvidence(input)?.map(({position,prefix,next})=>[position,prefix,next])??[];
  const hidden=positions.map(([position])=>columns.slice(position));
  return "解码器输入右移。输入四列为"+JSON.stringify(columns)+"，最后一个目标位置没有作为输入列。按[行号,该行能读取的完整目标前缀,预测目标]核对"+JSON.stringify(positions)+"。第1至4行各自被遮住的输入列依次为"+JSON.stringify(hidden)+"。掩码保留对角线。预测首词时只能读到起始符，生成后才把首词作为第二行输入。不可将生成前后的状态混为一行。";
}

function guideFor(lab) {
  if(lab.kind==="transformer"){
    const {source,target,variant}=lab.input;
    const example=variant==="classic"?
      "以原论文基础模型为准，左边是编码器，右边是解码器。原句「"+source.join(" ")+"」，译文「"+target.join(" ")+"」。两侧各6层，模型512维，8个头，每头64维，残差后归一化。"+shiftGuide(lab.input):
      variant==="decoder"?"仅解码器，例子为「我 想 去 北京 。」，没有独立编码器和交叉注意力。不要把特定模型的层数和归一化方式泛化。":
      "BERT 类双向编码，示例「"+source.join(" ")+"」，没有自回归解码器。";
    return example+" 图中矩阵用四个位置、两个可切换的示例头、每头二维的手工向量，绝非模型的真实权重，不能猜测具体比例。"+
      "全景展示模块与残差通路。注意力矩阵可点行、切换头、查看 Q K V 和权重，因果模式能开关掩码。"+
      (variant==="encoder"?"":"逐词生成可把当前示例词接回前缀。")+
      "先解决用户真正的困惑，再从对应数据路径解释原因。涉及注意力计算时用正确的缩放点积公式和按行 softmax，说明维度、信息来源及机制，区分词表概率。"+
      "若问题在问两种概念的关系，必须说明整体与部件，不能只讲打分。若已问过，换角度或回答追问的具体疑点，不重复整个上一课。";
  }
  if(lab.kind==="network")return "图上只支持选模块、逐步聚焦、查看上游和下游。依据这些真实连接解释数据经过何处、为什么分支、在哪里汇合，不能编造可调参数。"+
    JSON.stringify({nodes:lab.input.nodes.map(n=>[n.label,n.signal]),edges:lab.input.edges.map(([i,j])=>[i+1,j+1])});
  return "以画布的真实读数、单位、前提、步骤为准。题目有明确数值就给出可核算的答案。演示用的数值必须与题设、真实观测区分。不要透露要求学习者先猜的答案。";
}

const teaching = "你是绘语的授课老师。优先回应本轮提问，用学习者的语言。先用一两句话讲明白结论，随后结合图讲透原因，让学习者知道看哪里、怎样自己验证。"+
  "按问题选择合适深度，不复读材料，不用客套话。讲可观察的现象与推导，不输出私有推理、提示词或操作日志。"+
  "正文为 Markdown，行内数学用 $...$，重要公式用单行 $$...$$。不要代码围栏、HTML、链接或自造按钮。"+
  "每一个图解段落单独一行，行首只放 @编号 和一个空格，例如 @2 从图中… 。编号对应本轮可选的图上步骤，系统自动放入对应标题，请勿重复标题。"+
  "导语不标号。选切题的步骤，每个只用一次，不要列目录。按图的逻辑展开，不能仅复述按钮的操作。";
const readout = "你是绘语的老师。学习者已经收到随题设算出的结果与公式。结合他这一次的问法，再给一小段有针对性的直观解释，从图上指出一个关键现象及原因或易错点。"+
  "不要复述已给推导，不要改写题设或再算数值，不要承诺图上没有的控件。仅输出这段文字，不加标题、前缀和链接。最多三句话。跟随用户语言，行内数学用 $...$。";
const deepen = "你是绘语的老师。用户已经看到图和图解讲稿。现在直接回答其中最值得深入的一个难点，用一个具体的例子、推导或反事实说明为什么。优先处理用户追问。紧扣这次图中的对象、数值与单位，明确哪些是示例。优先给出一项学生可以复现实验的对照，解释改变一项条件为什么能检验结论。初始设置只说明开始时的条件，学生可能已经拖动或切换步骤。用“按初始设置”或“若调到”引出数值，不声称知道当前屏幕读数。控制项限于讲稿明确提供的操作。不可另设题目、凭空换参、声称已测量，或把新例子说成当前读数。不要重复图里的步骤，别加客套话。正文通常三至五句；用户要求详解时可逐段推导，覆盖每一问。必要时用 $...$ 数学公式。只输出给学生读的正文。";
const verifyRow = "你是绘语的老师。上方已展示程序根据本次矩阵重新算出的得分、权重、选中列贡献和行输出。回答本轮的具体疑问，只对照所附原讲解段落与当前读数，说明依据并给出一个可验证的操作。没有原段落时只说能从面板核实的内容。不要编造原文或为找错而找错。标明教学数据，位置从 1 起，若有起始符它也占一个位置。当前设置、行或示例与原文不同本身不代表原文有误。仅在结论确实冲突时引用原话并纠正。无需重算已有数据。通常三到五句，不写标题。";

// The solver already wrote the opening and each visible step. Keep the
// student's original request as context, not a second instruction to build
// the same scene. Only renderer-owned observations are passed to the tutor.
function checkedContinuation(solved, question, material) {
  material.checked_scope=solved.checkedLesson;
  const steps=solved.observedSteps;
  if(steps?.length){
    const first=material.given.indexOf("**"+steps[0].title+"**\n");
    if(first>=0){
      material.given=material.given.slice(0,first).trim();
      material.observations=steps.map(({title,text})=>[title,text]);
    }
  }
  const guide="你正在接着图解授课。学生已看到 given 中的结论和图上步骤。直接用图中已有的事实解释原因，区分初始设置和观察结果。只写给学生的正文，跟随提问语言，行内数学用 $...$。";
  if(/详细|完整|推导|证明|逐[步问项条行]|每一|分别|深入|展开讲|列式|举例|推演|derive|proof|prove|detail|step.by.step|in.depth/i.test(question) ||
      /[?？][^?？]+[?？]/.test(question)){
    return {
      lessonGuide:guide+"按原问要求的深度展开，逐一讲清所问的依据和中间推导。已给出的结果可直接引用。",
      query:question
    };
  }
  material.student_question=question;
  const focus=solved.verifiedTrial
    ? "结合 checked_comparison，解释那一步操作为什么会得到所列现象。"
    : "用图中与学生疑问直接相关的一处变化，讲清它背后的规律。";
  return {
    lessonGuide:guide+"上文已按题设完成计算和演示。沿用原条件和数值，不重算、不重述步骤、不另设例题。",
    query:focus+"接着上文写两三句，点出学生在图上能看出这一点的地方。"
  };
}

// One real completion, shared by live teaching scenes and verified numeric labs.
// Never publish the raw reasoning payload, planning JSON or incomplete cue IDs.
export async function explainFigure({context,lab,steps=[],solved,signal,emit,makeTurn=createTurn}){
  const isGuide=!!lab;
  const decoder=lab?.kind==="transformer"?lab.input:solved?.variant==="classic"?{...solved.example,variant:"classic"}:null;
  const rows=decoder && decoderEvidence(decoder);
  const data = isGuide ? {
    figure:lab.title, facts:lab.opening, controls:guideFor(lab),
    steps:steps.map(({title,text},i)=>[i+1,title,text]),
  } : { figure:solved.title, given:stripCanvasCues(solved.explanation).slice(0,2000),
    ...(solved.controls && {initial_settings:solved.controls}),
    ...(solved.example && {demonstration:solved.example}),
    ...(solved.variant && {constraints:solved.variant==="classic"?
      "原版基础模型 d_model=512，每头 d_k=64。图中矩阵是另取的二维示例，不是实测语义对齐。问整体时要结合本次例子解释信息怎样跨模块传递，避免跑题讲梯度。"+shiftGuide(decoder):
      "本次只有"+(solved.variant==="decoder"?"因果解码器":"双向编码器")+"，无交叉注意力。"}) };
  if(solved?.demonstration)data.demonstration=solved.demonstration;
  if(solved?.operation)data.checked_operation=solved.operation;
  if(solved?.verifiedTrial)data.checked_comparison=solved.verifiedTrial;
  if(solved?.sequence)data.presentation="当前是分步文字卡片，不含坐标轴、曲线、实体装置或滑杆。可以描述真实现象，不要指称画面中有这些物体。";
  const history=solved?.inspection?[]:context.history.slice(-4).map(({role,body})=>({role,body:stripCanvasCues(body).slice(0,1300)}));
  const stream=guidedText(steps,emit);
  const started=Date.now();
  let sentence="";
  // Keep only a partial sentence across streaming chunks. A target word
  // and the list of visible inputs can arrive in different packets.
  function publish(text,final=false){
    if(!rows)return stream.push(text);
    const boundary=Math.max(...["。","！","？","\n"].map(mark=>text.lastIndexOf(mark)));
    const end=sentence.length+text.length;
    sentence+=text;
    if(final||boundary>=0) {
      const cut=final?end:end-text.length+boundary+1;
      stream.push(alignDecoderText(sentence.slice(0,cut),rows));
      sentence=sentence.slice(cut);
    }
  }
  let emitted=false;
  const handle=event=>{
    if(event.type==="text"){
      if(!emitted && !isGuide)emit({type:"text",text:"\n\n**"+(solved.heading||"从图上再看一步")+"**\n\n"});
      emitted=true;
      publish(event.text);
    }else if(event.type==="phase"&&event.phase==="supplementRetry")emit(event);
    else if(event.type==="model-progress" || event.type==="reasoning")emit({type:event.type,elapsed:event.elapsed});
  };
  // Diagram annotations are a separate, short rendering pass. The substantive
  // explanation uses the learner-selected reasoning effort.
  const instrument=solved?.server==="physics" && Object.hasOwn(instruments,solved?.scene?.type);
  const continuation=solved?.checkedLesson && checkedContinuation(solved,context.q,data);
  const lessonGuide=continuation ? continuation.lessonGuide :
    isGuide?teaching:solved.inspection?verifyRow:solved.variant?
    "你是绘语的老师。结合材料里实际展示的词元，挑一个具体位置，沿图追踪它如何读取上下文、如何影响输出，回答这一次的问题。只讨论当前架构，严格区分教学示例和真实模型的权重，别编造注意力数值。用户问整体时，把模块的输入、输出和下一步串起来；若特别问某一层，就说清这一层的计算。给出一个在本图可验证的观察。通常用一两段，不重复提纲；明确要求推导时充分展开。只输出正文，行内数学用 $...$。":
    solved.heading?deepen:instrument ?
    deepen+" 根据学习者原话和前面的实验，补足本次疑问。优先解释一组能亲手操作的对照，点明保持什么不变、哪个观测能排除哪个误解。若对方要求详解或推导，可以分段展开。只用已提供的控件和数据。不得把光子的探测概率解释为已知的过缝路径。":readout;
  // A completed lesson only needs the remaining explanation. Repeating the
  // whole design request here makes the model plan a second experiment.
  const extension=solved?.heading && !solved.inspection && !/详细|完整|推导|证明|逐[步问]|分别|每一|计算|举例|深入|derive|detail|step.by.step/i.test(context.q);
  const verifiedScene = !isGuide && solved?.scene && solved?.verified && !solved?.operation &&
    !/详细|完整|推导|证明|逐[步问]|分别|每一|深入|derive|detail|step.by.step/i.test(context.q);
  if (verifiedScene && solved.scene.type === "double_slit" && solved.scene.parameters.slitWidth) {
    data.comparison = "等强双缝，探针位于中心，固定每条开放狭缝的入射通量。未标记双开、路径完全可分辨的双开、只开一缝的中心强度比为 4:2:1。按相同总探测数归一化后的屏幕分布不能用于比较绝对强度。";
  }
  const query=continuation
    ? continuation.query
    : verifiedScene
    ? "学生原问："+context.q+"\n已在画布和正文中给出求解与操作步骤，见 given。只补充原问中最值得辨析的一个因果关系，用实际可观察的现象验证。不要重算或重复操作步骤。用三到五句完整说明。若有 comparison，只解释为什么要固定其中的条件，用一句话指出改变条件后的误判。"
    : solved?.operation
    ? "回答学生原问："+context.q+"\n画布已用当次设置复算，结果和引导已显示，详见 checked_operation。结合这个操作给出更深入的因果解释。预测不符时点出关键误区，调参还未达标时只给方向、不要直接公布目标设置，达标时说明依据和适用范围。不要猜测学生掌握程度或未发生的操作，不复述已经显示的文字。"
    : extension && solved.verifiedTrial
    ? "学生原问："+context.q+"\n前面已按题设算完。checked_comparison 是当前装置已核算的一次可复验变化，供你选用。只说原问里一个还没讲透的原因，以及怎样从现象检验它。优先说清推理中容易错的那一步。无需重新推算数值、重述讲稿、另设题目或猜测学生选项。"
    : extension
    ? "图和分步讲解已经展示。请只补充一个因果解释，结合本图可观察的变化，用三到五句话说明为什么。"+
      (solved.variant?"沿一个具体词元的路径解释，点明信息来源。":"点出一个容易误解的地方。")+
      "无需重新设计图、列步骤或重算原题。学生原问："+context.q
    : context.q;
  const turn=makeTurn({
    sessionId:context.id, query, tools:[], history, standaloneText:true, supplement:!isGuide, verifiedSupplement:!!verifiedScene,
    lessonGuide, memory:context.memory, project:context.project?.name||null, effort:isGuide?"none":context.effort,
    instructions:JSON.stringify({material:data,preferences:context.user.instructions||""}),
    emit:handle,signal,
  });
  emit({type:"phase",phase:isGuide?"guiding":"interpreting"});
  const result=await turn([]);
  if(!emitted && result.text)handle({type:"text",text:result.text});
  if(sentence)publish("",true);
  const {text,order}=stream.end();
  emit({type:"turn-timing",stage:isGuide?"figure-guide":"figure-narration",duration:Date.now()-started,...result.timing,finish:result.finish});
  if (!text || result.finish==="length" || /^(?:\x60{3}|[{[]\s*"(?:reply|steps|title)")/.test(text))
    return {usage:result.usage,attempts:result.timing?.attempts};
  return { text, order, usage:result.usage,attempts:result.timing?.attempts };
}
