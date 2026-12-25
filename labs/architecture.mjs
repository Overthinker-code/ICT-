import {createTour} from "./transformer-tour.mjs";
// Teaching figures use the same step identifiers as the narration. All labels
// are text nodes, including in graphs planned by a model.
const el=(tag,cls,text)=>{
  const node=document.createElement(tag);
  if(cls)node.className=cls;
  if(text!=null)node.textContent=text;
  return node;
};
function action(text,fn,active,cls) {
  const b=el("button",cls,text);
  b.type="button";
  if(active!=null)b.setAttribute("aria-pressed",String(active));
  b.onclick=fn;
  return b;
}
const NS="http://www.w3.org/2000/svg";
function svgNode(parent,name,props,text){
  const node=document.createElementNS(NS,name);
  for(const [key,value] of Object.entries(props))node.setAttribute(key,value);
  if(text!=null)node.textContent=text;
  parent.append(node);
  return node;
}
function figure(parent,w,h,title){
  const svg=svgNode(parent,"svg",{viewBox:"0 0 "+w+" "+h,role:"group","aria-label":title,class:"paper-figure"});
  const defs=svgNode(svg,"defs",{});
  for(const ink of ["base","active","memory"]){
    const marker=svgNode(defs,"marker",{id:ink,markerWidth:7,markerHeight:7,refX:6,refY:3,orient:"auto",markerUnits:"userSpaceOnUse"});
    svgNode(marker,"path",{d:"M0 0L6 3L0 6Z",class:ink});
  }
  return svg;
}
function edge(svg,d,style="base",animate=false){
  svgNode(svg,"path",{d,class:"link "+style,"marker-end":"url(#"+style+")"});
  if(animate)svgNode(svg,"path",{d,class:"moving-ink"});
}
const tag=(svg,x,y,text,style="node-label",align="middle")=>svgNode(svg,"text",{x,y,class:style,"text-anchor":align},text);
function selectable(svg,label,key,active,choose){
  const g=svgNode(svg,"g",{role:"button",tabindex:0,"aria-label":label,"aria-pressed":String(active),class:"diagram-node","data-key":key});
  g.onclick=choose;
  g.onkeydown=e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();choose();}};
  return g;
}
function showStep(index){
  if(index>=0)parent.postMessage({type:"learning:select-step",index,locate:true},"*");
}
function replace(root,render){
  const focused=document.activeElement;
  const key=root.contains(focused)?focused.getAttribute("data-key"):null;
  const fragment=document.createDocumentFragment();
  render(fragment);
  root.replaceChildren(fragment);
  if(key)root.querySelector('[data-key="'+key+'"]')?.focus({preventScroll:true});
}
const round=x=>Number(x.toFixed(3));
const labels={
  overview:"从词元到预测",embed:"词嵌入与位置",encode:"编码器自注意力",masked:"因果自注意力",
  cross:"交叉注意力",mix:"多头合并",block:"残差与前馈",output:"词表预测",feature:"上下文表示"
};
const notes={
  overview:"先沿左路读原文。右路每生成一个词，都会通过中间的 K、V 连线回看原文。",
  embed:"每个位置对应一个向量。词嵌入提供内容，位置编码让网络区分“谁先谁后”。",
  encode:"每个查询都能看到整句。Q、K、V 来自同一批输入表示，经不同的矩阵投影得到。",
  masked:"目标序列右移一位。预测时只读取已有前缀，训练时用因果掩码挡住未来位置。",
  cross:"解码器提供查询 Q，编码器输出提供 K 和 V。译文中的每个位置都能查阅整段原文。",
  mix:"各个头独立计算权重与加权结果。将各头输出拼接，再做一次线性投影。",
  block:"注意力跨位置交换信息，前馈网络在每个位置独立加工。侧边的短路表示把输入加回输出。",
  output:"线性层把隐藏向量映射到词表，Softmax 变成概率。选中下一个词，再把它接在前缀后面。",
  feature:"每个输入位置都有一份上下文表示，交给分类、标注或掩码词预测等任务头。"
};
const prefixTokens=target=>["⟨s⟩",...target.slice(0,-1)];
const prompt=["我","想","去","北京"];
const completion=["想","去","北京","。"];
const tokensFor=({variant,source,target})=>variant==="decoder"?prompt:variant==="encoder"?source:prefixTokens(target);

// Row i reads through the i-th shifted input and predicts target i.
// Positions matter: the same spelling may occur again later in the sentence.
export function decoderRows(input) {
  if (input.variant==="encoder") return [];
  const tokens=tokensFor(input);
  return (input.variant==="classic"?input.target:completion).map((next,i)=>({
    position:i+1, prefix:tokens.slice(0,i+1), next,
  }));
}

// Each head has its own small set of projected vectors. These are illustrative
// numbers, not weights sampled from a trained model.
export function attentionExample(mode,head,mask,scale=1){
  const source=[[1,.2],[.1,1.3],[-.9,.2],[.3,-1.1]];
  const target=[[.4,-.5],[1.1,.5],[.2,1.3],[-.9,0]];
  const Q=(mode===0?source:target).map(([x,y])=>head?[y-x*.35,x+y]:[x*1.6,y*1.4]);
  const K=(mode===1?target:source).map(([x,y])=>head?[x-y*.2,y*1.25]:[x*1.2,y-.4*x]);
  const V=(mode===1?target:source).map(([x,y])=>head?[y,x-y]:[x+.2*y,y]);
  return Q.map(([a,b],i)=>{
    const scores=K.map(([x,y],j)=>mode===1&&mask&&j>i?-Infinity:scale*(a*x+b*y)/Math.sqrt(2));
    const top=Math.max(...scores);
    const exp=scores.map(x=>Math.exp(x-top));
    const sum=exp.reduce((a,b)=>a+b,0);
    const weights=exp.map(x=>x/sum);
    const value=[0,1].map(k=>weights.reduce((s,w,j)=>s+w*V[j][k],0));
    return {scores,weights,value,K,V,query:[a*scale,b*scale]};
  });
}

function drawStack(root,scene,state,focus,choose) {
  const {variant,source}=scene.input, classic=variant==="classic", enc=variant==="encoder";
  const svg=figure(root,620,classic?451:375,"Transformer 数据流，从上至下。选择模块可查看它的输入和输出。");
  const left=classic?144:191, right=classic?476:191;
  const on=k=>k===focus || (focus==="mix"&&k===["encode","masked","cross"][state.mode]);
  const vertical=(x,a,b,k)=>edge(svg,"M"+x+" "+a+"V"+b,on(k)?"active":"base",on(k));
  function box(x,y,key,title,subtitle,tone="teal",height=38,add=false) {
    const g=selectable(svg,title,key,on(key),()=>choose(key,true));
    const w=classic?206:248, l=x-w/2, r=x+w/2;
    g.classList.add(tone);
    svgNode(g,"rect",{x:l,y,width:w,height,rx:8,class:"module"});
    tag(g,x,y+(subtitle?16:height/2+5),title);
    if(subtitle)tag(g,x,y+31,subtitle,"caption");
    if(add){
      const b=y+height+4;
      svgNode(g,"rect",{x:l+9,y:b,width:w-18,height:19,rx:5,class:"normalization"});
      tag(g,x,b+14,classic?"残差相加  ·  层归一化":"残差连接  ·  归一化","norm");
      edge(svg,"M"+x+" "+(y-6)+"H"+(r+12)+"V"+(b+9)+"H"+(r-8),on(key)?"active":"base");
      svgNode(g,"path",{d:"M"+x+" "+(b-4)+"v4",class:"link base"});
    }
  }
  function lane(x,side,words){
    tag(svg,x,16,side,"lane-title");
    fitLabel(svg,x,41,words.join("   "),"tokens",244);
    vertical(x,45,56,"embed");
    box(x,57,"embed",classic?"词嵌入  +  位置编码":"词嵌入与位置信息",null,"sand",30);
    const inset=classic?126:151;
    svgNode(svg,"rect",{x:x-inset,y:103,width:inset*2,height:classic?243:163,rx:14,class:"stack-box"});
    tag(svg,x-inset+11,118,classic?"× 6":"× N","repeat","start");
    vertical(x,87,128,"embed");
  }
  if(classic||enc){
    lane(left,"编码器  ·  Encoder",source);
    box(left,129,"encode","多头自注意力","Q、K、V  ←  源序列","teal",37,true);
    vertical(left,189,205,"block");
    box(left,206,"block","前馈网络  FFN",null,"sand",31,true);
    vertical(left,260,284,"encode");
    box(left,285,classic?"encode":"feature","上下文表示",classic?"末层输出  ·  H":"每个位置一个向量","teal",39);
    if(enc){vertical(left,324,338,"feature");box(left,339,"feature","下游任务头",null,"violet",31);}
  }
  if(!enc){
    lane(right,classic?"解码器  ·  Decoder":"因果解码器  ·  Decoder",classic?prefixTokens(scene.input.target).slice(0,state.token+1):prompt.slice(0,state.token+1));
    box(right,129,"masked","掩码多头自注意力","只读取当前位置和之前的词","violet",37,true);
    if(classic){
      vertical(right,189,205,"cross");
      tag(svg,right-20,202,"Q","edge-label");
      box(right,206,"cross","多头交叉注意力","Q 读原文的 K、V","blue",37,true);
      edge(svg,"M247 304H298Q310 304 310 292V236Q310 224 322 224H372","memory",focus==="cross"||focus==="overview");
      tag(svg,320,269,"K, V","bridge-label","start");
    }
    const base=classic?281:206;
    vertical(right,classic?266:189,base-1,"block");
    box(right,base,"block","前馈网络  FFN",null,"sand",31,true);
    const y=classic?362:283;
    vertical(right,base+54,y-1,"output");
    box(right,y,"output","线性层  →  Softmax",null,"violet",31);
    vertical(right,y+31,y+45,"output");
    box(right,y+46,"output","预测示例   "+(classic?scene.input.target:completion)[state.token],null,"teal",31);
  }
  if(classic){
    tag(svg,20,378,"原论文基础模型","caption","start");
    tag(svg,20,401,"512 维   /   8 个头   /   每头 64 维","annotation","start");
    tag(svg,20,428,"箭头沿数据流向，侧线为残差。","caption","start");
  }else{
    const rows=enc?[["双向上下文","每个位置都能看左右两侧"],["并行编码","输出与输入位置一一对应"],["表示交给任务头","例如分类、标注和补词"]]:
      [["单路输入","提示和生成内容属于同一序列"],["看不到未来","只保留因果自注意力"],["逐词延长","选出下一项，接回输入末尾"]];
    rows.forEach(([a,b],i)=>{tag(svg,380,97+i*68,a,"annotation","start");tag(svg,380,120+i*68,b,"caption","start");});
    tag(svg,380,320,"示意图省略具体归一化顺序","caption","start");
  }
}

function drawMatrix(root,scene,state,set,choose,details){
  const {mode,head,row,column,mask}=state;
  const {source,variant}=scene.input;
  const queries=mode===0?source:tokensFor(scene.input);
  const keys=mode===1?queries:source;
  const options=el("div","fig-options");
  if(variant==="classic")["编码自注意力","因果自注意力","交叉注意力"].forEach((label,i)=>{
    options.append(action(label,()=>choose(["encode","masked","cross"][i]),mode===i));
  });
  options.append(action("头 1",()=>set({head:0}),head===0,"head-select"),action("头 2",()=>set({head:1}),head===1));
  root.append(options);
  if(mode!==0){
    const {prefix,next}=decoderRows(scene.input)[row];
    const active=mode===2||mask;
    const info=el("div","decoder-position");
    info.setAttribute("role","status");
    info.append(el("strong","","第 "+(row+1)+" 行"),
      el("span","",active?"已读前缀":"对照输入"),
      el("b","decoder-prefix",(active?prefix:queries).join("　")),
      el("span","",active?"→ 待预测":"· 原目标"),
      el("b","decoder-next",next));
    root.append(info);
  }
  const rows=attentionExample(mode,head,mask,state.scale);
  const grid=el("div","weight-grid");
  grid.append(el("span","axis-label","Q ↓  K →"));
  keys.forEach(k=>grid.append(el("strong","axis-label",k)));
  for(const [i,r] of rows.entries()){
    const name=action(queries[i],()=>set({row:i}),i===row,"query-key");
    name.setAttribute("aria-label","查看第 "+(i+1)+" 行 "+queries[i]);name.dataset.key="row"+i;
    grid.append(name);
    r.weights.forEach((w,j)=>{
      const hidden=r.scores[j]===-Infinity;
      const cell=action(hidden?"—":(100*w).toFixed(1)+"%",()=>set({row:i,column:j}),null,"weight-tile");
      if(i===row && j===column)cell.setAttribute("aria-current","true");
      const mass=Math.min(1,Math.sqrt(w)*1.06);
      cell.style.setProperty("--mass",mass);
      // sRGB mix from #f1f9f7 to #00574f crosses black/white contrast at ~74.4%.
      cell.style.setProperty("--tile-ink",mass>.744?"white":mass>.63?"black":"#072324");
      if(!hidden && w<.39)cell.style.color="#123b38";
      cell.dataset.selected=i===row;
      cell.dataset.masked=hidden;
      const info=queries[i]+" → "+keys[j]+"  "+(hidden?"未来位置，权重为零":"缩放后得分 "+round(r.scores[j])+"，权重 "+(100*w).toFixed(2)+"%");
      cell.title=info;cell.setAttribute("aria-label",info);cell.dataset.key="w"+i+j;
      grid.append(cell);
    });
  }
  root.append(grid);
  const {value,query,scores,weights}=rows[row];
  const hint=el("div","matrix-line");
  hint.append(el("span","caption",mode===2?"查询来自解码器，键和值来自整句原文":mode===1?mask?"斜纹位置被屏蔽，权重为 0":row<queries.length-1?"解除掩码后，后面的输入也参与计算":"最后一行没有后续输入可遮挡":"选一行，查看它从哪些位置取值"));
  if(mode===1)hint.append(action(mask?"因果掩码已开":"掩码已关 · 对照",()=>set({mask:1-mask}),!!mask));
  root.append(hint);
  const math=el("div","matrix-proof");
  const tuple=values=>"["+values.map(x=>Number.isFinite(x)?round(x):"−∞").join(", ")+"]";
  const weight=weights[column],pair=el("div","weight-path");
  pair.append(el("strong","",queries[row]+" → "+keys[column]),el("span","",scores[column]===-Infinity?
    "这个位置在未来，掩码把它的贡献置为 0。":
    (100*weight).toFixed(1)+"% × "+tuple(rows[row].V[column])+" ≈ "+tuple(rows[row].V[column].map(v=>v*weight))));
  root.append(pair);
  for (const [name,v] of [["查询向量 Q",tuple(query)],["QKᵀ / √2"+(mode===1&&mask?" + M":""),tuple(scores)],["Softmax",tuple(weights)],["加权结果 Σ αⱼVⱼ",tuple(value)]]) {
    math.append(el("span","",name),el("code","",v));
  }
  details.append(math);
  const fold=el("details","projection-data");
  fold.append(el("summary","","展开本头的键向量 K 和值向量 V"));
  keys.forEach((key,i)=>fold.append(el("p","",key+"    K = "+tuple(rows[row].K[i])+"    V = "+tuple(rows[row].V[i]))));
  details.append(fold,el("div","fine-print","二维教学向量 · 两个示例头可切换，颜色表示权重，百分比经过四舍五入。"));
}
function drawGeneration(root,scene,state,set) {
  const classic=scene.input.variant==="classic";
  const steps=decoderRows(scene.input);
  const i=state.token;
  const wrap=el("div","generate-strip");
  if(classic)wrap.append(el("div","source-line","原文　"+scene.input.source.join("　")));
  const prefix=el("div","token-stream");
  for(const token of steps[i].prefix)prefix.append(el("span","",token));
  prefix.append(el("span","cursor-token","?"));
  wrap.append(el("small","","已经读到的前缀"),prefix,el("span","path-down","↓"),
    el("div","generate-block",classic?"掩码自注意力 → 读取原文 → 前馈网络":"因果自注意力 → 前馈网络"),
    el("span","path-down","↓"),el("div","distribution","词表分布  ·  选中示例词"),el("strong","next-word",steps[i].next));
  const controls=el("div","token-controls");
  const back=action("上一步",()=>set({token:i-1}));back.disabled=i===0;
  const next=action(i===steps.length-1?"重新演示":"接入前缀 →",()=>set({token:(i+1)%steps.length}),true);
  controls.append(back,el("span","",i+1+" / "+steps.length),next);wrap.append(controls);
  root.append(wrap,el("div","fine-print","逐词演示使用示例序列，不代表模型实测预测。每次只接入一个词。"));
}
export function transformer({scene,stage,status,set,control}){
  const zoom=el("div","matrix-zoom");
  stage.after(zoom);
  const details=el("div","matrix-details");
  control("scale","查询向量倍率",0,4,.1,"×",null,"range",zoom,"缩放 Q · 观察权重变化");
  zoom.append(details);
  const {variant,keys,modules}=scene.input;
  const enc=variant==="encoder",classic=variant==="classic";
  const moduleId=k=>Math.max(0,modules.indexOf(k));
  let current;
  function adjust(change){
    if(change.row!==undefined&&current.mode!==0)change.token=change.row;
    if(change.token!==undefined)change.row=change.token;
    set(change);
  }
  function select(key,fromDiagram=false){
    const mode=["encode","masked","cross"].indexOf(key);
    const panel=fromDiagram?0:mode>=0||key==="mix"?1:key==="output"?2:0;
    const token=current.panel===1 && current.mode!==0?current.row:current.token;
    set({module:moduleId(key),panel,...(mode>=0&&{mode,mask:1}),
      ...(key==="output"&&current.mode===0&&{mode:1,mask:1,row:token}),
      ...(!enc&&{token}),...(mode>0&&{row:token})});
    showStep(keys.indexOf(key));
  }
  const cues=Object.fromEntries(keys.map(k=>[k,()=>{
    const mode=["encode","masked","cross"].indexOf(k);
    if(classic&&scene.defaults.panel===3){
      if(k==="overview")return {...scene.defaults};
      const step=k;
      return {module:moduleId(step),panel:3,mode:["embed","encode"].includes(step)?0:step==="masked"?1:2};
    }
    return {module:moduleId(k),panel:k==="output"?2:k==="mix"||mode>=0?1:0,
      ...(mode>=0&&{mode,mask:1}),
      ...((mode>0||k==="output")&&{row:scene.defaults.row,token:scene.defaults.row,column:scene.defaults.column})};
  }]));
  let last="";
  const tour=classic && createTour({input:scene.input,set,el,action,svgNode,attentionExample,decoderRows});
  return { cues,stop:classic?tour.stop:undefined,render(s){
    const data=currentState(scene.input,s);
    current=data;
    zoom.hidden=data.panel!==1;
    const stamp=JSON.stringify(data);
    if(stamp===last)return {};
    last=stamp;
    const key=modules[data.module];
    const expanded=details.querySelector(".projection-data")?.open;
    replace(stage,root=>{
      const tabs=el("div","figure-tabs");
      (enc?["架构全景","注意力矩阵"]:["架构全景","注意力矩阵","逐词生成"]).forEach((label,i)=>{
        const item=action(label,()=>select(i===0?"overview":i===1?["encode","masked","cross"][data.mode]:"output"),i===data.panel);
        item.dataset.key="tab"+i;tabs.append(item);
      });
      if(classic)tabs.append(action("架构动画",()=>tour.go(0),data.panel===3));
      root.append(tabs);
      if(data.panel===3){tour.draw(root,data);return}
      if(classic)tour.stop();
      if(data.panel===0)drawStack(root,scene,data,key,select);
      if(data.panel===1){
        details.replaceChildren();
        drawMatrix(root,scene,data,adjust,select,details);
        if(expanded)details.querySelector(".projection-data").open=true;
      }
      if(data.panel===2)drawGeneration(root,scene,data,adjust);
      const caption=el("div","figure-note");
      const description=key==="overview"&&!classic?(enc?"双向编码每个输入位置，形成带有上下文的信息。":"提示和生成词共用同一条路径。这里只展示通用的仅解码器结构。"):
        key==="embed"&&!classic?"词元表示还需要位置信息，具体注入方式取决于所选模型。":notes[key];
      caption.append(el("strong","",key==="overview"&&enc?"双向编码":labels[key]),el("span","",data.panel===1&&data.mode===1&&!data.mask?"解除掩码仅用于对照。这样训练会泄露未来信息。实际逐词生成时没有未来词可读。":description));
      if(data.panel===0 && ["encode","masked","cross","mix"].includes(key))caption.append(action("展开计算 →",()=>select(key)));
      if(data.panel===1){
        zoom.querySelector(".figure-note")?.remove();
        zoom.append(caption);
      }
      else root.append(caption);
    });
    status.hidden=true;
    return {};
  }};
}


// Longest forward dependency determines the rank. A skip or feedback edge
// uses a side channel so it can never run through the middle of a node.
export function topology(nodes,edges){
  const rank=nodes.map(()=>0);
  for(let i=0;i<nodes.length;i++)for(const [a,b] of edges)if(a===i&&b>a)rank[b]=Math.max(rank[b],rank[a]+1);
  const layers=[];
  for(const level of new Set([...rank].sort((a,b)=>a-b))){
    const ids=rank.flatMap((r,i)=>r===level?[i]:[]);
    for(let i=0;i<ids.length;i+=2)layers.push(ids.slice(i,i+2));
  }
  return rank.map((_,i)=>{
    const y=layers.findIndex(layer=>layer.includes(i)), peers=layers[y];
    return {x:peers.length===1?310:peers[0]===i?172:448,y:15+84*y,w:peers.length===1?314:222};
  });
}
function fitLabel(svg,x,y,value,kind,width){
  const node=tag(svg,x,y,value,kind);
  const estimate=Array.from(value).reduce((sum,c)=>sum+(c.charCodeAt(0)>255?1:.57),0);
  const limit=kind==="node-label"||kind==="tokens"?16:13;
  if(estimate*limit>width)node.style.fontSize=Math.max(10,width/estimate)+"px";
  return node;
}
export function network({scene,stage,state,status,set}){
  const {nodes,edges}=scene.input;
  const layout=topology(nodes,edges),height=Math.max(...layout.map(x=>x.y))+67;
  let last=-1;
  function go(i){set({step:i});showStep(i);}
  return {
    cues:Object.fromEntries(nodes.map((_,i)=>["n"+i,()=>({step:i})])),
    render(s){
      const i=Math.min(nodes.length-1,Math.max(0,Math.round(s.step)));
      if(last===i)return {};
      last=i;
      replace(stage,root=>{
        const row=el("div","map-progress");
        const prev=action("←",()=>go(i-1));prev.disabled=i===0;prev.setAttribute("aria-label","上个模块");
        const next=action(i===nodes.length-1?"回到起点":"下个模块 →",()=>go((i+1)%nodes.length));
        row.append(el("strong","",String(i+1).padStart(2,"0")+" / "+nodes.length+"　"+nodes[i].label),prev,next);
        root.append(row);
        const svg=figure(root,620,height,scene.title);
        let lane=0;
        for(const [a,b] of edges){
          const A=layout[a], B=layout[b], active=i===a||i===b;
          let d;
          if(B.y-A.y===84){
            d="M"+A.x+" "+(A.y+55)+"C"+A.x+" "+(A.y+70)+" "+B.x+" "+(B.y-15)+" "+B.x+" "+(B.y-1);
          }else if(A.y===B.y){
            const sign=Math.sign(B.x-A.x);
            d="M"+(A.x+sign*A.w/2)+" "+(A.y+27)+"H"+(B.x-sign*(B.w/2+1));
          }else{
            const right=A.x+B.x>620 || (A.x+B.x===620 && B.y<A.y);
            const sign=right?1:-1, via=right?592-(lane%4)*7:28+(lane%4)*7;
            lane++;
            const sideA=A.x===310?sign:Math.sign(A.x-310);
            const sideB=B.x===310?sign:Math.sign(B.x-310);
            const start=A.x+sideA*A.w/2, end=B.x+sideB*(B.w/2+1);
            const exit=sideA===sign?"M"+start+" "+(A.y+27)+"H"+via:
              "M"+A.x+" "+(A.y+55)+"V"+(A.y+64)+"H"+via;
            d=exit+(sideB===sign?"V"+(B.y+27)+"H"+end:"V"+(B.y-10)+"H"+B.x+"V"+(B.y-1));
          }
          edge(svg,d,active?i===a?"active":"memory":"base",active);
        }
        layout.forEach(({x,y,w},id)=>{
          const {label,signal}=nodes[id], g=selectable(svg,label,id,i===id,()=>go(id));
          g.classList.add(edges.some(([a,b])=>a===id&&b===i)?"blue":id===i||edges.some(([a,b])=>a===i&&b===id)?"teal":"mute");
          svgNode(g,"rect",{x:x-w/2,y,width:w,height:55,rx:10,class:"module"});
          fitLabel(g,x,y+22,label,"node-label",w-18);
          fitLabel(g,x,y+43,signal,"caption",w-15);
        });
        const note=el("div","figure-note");
        note.append(el("strong","",nodes[i].label),el("span","",nodes[i].text));
        for(const incoming of [true,false]){
          const peers=edges.filter(pair=>pair[incoming?1:0]===i).map(pair=>pair[incoming?0:1]);
          if(!peers.length)continue;
          const links=el("div","map-links");
          links.append(el("span","",incoming?"来自":"送往"));
          for(const id of peers)links.append(action(nodes[id].label,()=>go(id)));
          note.append(links);
        }
        root.append(note);
      });
      status.hidden=true;
      return {};
    }
  };
}

function currentState(input,s) {
  const num=(v,max)=>Number.isFinite(v)?Math.max(0,Math.min(max,Math.round(v))):0;
  const enc=input.variant==="encoder";
  return {panel:num(s.panel,enc?1:input.variant==="classic"?3:2),module:num(s.module,input.modules.length-1),
    mode:input.variant==="classic"?num(s.mode,2):enc?0:1,row:num(s.row,3),column:num(s.column,3),head:num(s.head,1),
    scale:Number.isFinite(s.scale)?Math.min(4,Math.max(0,s.scale)):1,mask:num(s.mask,1),token:num(s.token,3)};
}

// Use the stored scene + numeric controls for follow-ups. Never accept client
// descriptions or probabilities as a substitute for the teacher's calculation.
export function figureSnapshot(scene,s){
  if(!scene?.input)return;
  const {input}=scene;
  if(scene.kind==="network"){
    const i=Math.max(0,Math.min(input.nodes.length-1,Math.round(s.step||0)));
    const names=indices=>indices.map(j=>input.nodes[j].label);
    return {layout:"模块连接图",focus:input.nodes[i].label,description:input.nodes[i].text,
      output:input.nodes[i].signal,
      upstream:names(input.edges.filter(e=>e[1]===i).map(e=>e[0])),
      downstream:names(input.edges.filter(e=>e[0]===i).map(e=>e[1]))};
  }
  if(scene.kind!=="transformer")return;
  const {panel,module,mode,row,column,head,scale,mask,token}=currentState(input,s);
  const common={layout:input.variant,teachingExample:true};
  if(panel===2||panel===3&&input.modules[module]==="output")return {...common,focus:"逐词生成 · 第 "+(token+1)+" 步",...decoderRows(input)[token]};
  if(!panel||panel===3&&!["encode","masked","cross"].includes(input.modules[module]))return {...common,focus:labels[input.modules[module]],
    ...(input.variant!=="decoder" && {source:input.source}),
    ...(input.variant!=="encoder" && decoderRows(input)[token])};
  const quantity=attentionExample(mode,head,mask,scale)[row];
  return {...common,focus:["编码自注意力","因果自注意力","交叉注意力"][mode]+" · 第 "+(row+1)+" 行",
    stepKey:["encode","masked","cross"][mode],position:row+1,
    ...(mode!==0 && decoderRows(input)[row]),
    visibleKeys:(mode===1?tokensFor(input):input.source).filter((_,i)=>Number.isFinite(quantity.scores[i])),
    scores:quantity.scores.map(score=>Number.isFinite(score)?round(score):null),
    queryToken:(mode===0?input.source:tokensFor(input))[row], keys:mode===1?tokensFor(input):input.source,
    selectedColumn:column+1, contribution:quantity.V[column].map(v=>round(quantity.weights[column]*v)),
    head:head+1, queryScale:scale, mask:mode===1&&!!mask, query:quantity.query.map(round),
    keyVectors:quantity.K.map(k=>k.map(round)),valueVectors:quantity.V.map(v=>v.map(round)),
    weights:quantity.weights.map(v=>Number(v.toFixed(6))), output:quantity.value.map(round)};
}
