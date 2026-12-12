// One row per landmark. Each triple counts chromosomes and nuclear DNA
// in one cell, then the number of cells. The mitosis result stays on screen.
const stages=[
  ["复制前","复制前","复制前",[2,2,1],[2,2,1],"按一个细胞计数。白点标示着丝粒，颜色区分同源染色体的两种来源。"],
  ["复制后","复制后","复制后",[2,4,1],[2,4,1],"每个 X 仍算一条染色体。两条姐妹染色单体相连，DNA 含量已加倍。"],
  ["后期","有丝后期","减Ⅰ后期",[4,4,1],[2,4,1],"两侧都还没完成胞质分裂。左图姐妹染色单体分开，右图同源染色体分开，DNA 总量都未改变。"],
  ["分胞后","分裂完成","减Ⅰ结束",[2,2,2],[1,2,2],"第一次胞质分裂已经完成。现在只数其中一个子细胞，右图的染色体仍带两条姐妹染色单体。"],
  ["减Ⅱ后期","分裂完成","减Ⅱ后期",[2,2,2],[2,2,2],"左图保留终点。右图姐妹染色单体刚分开，每个细胞内染色体数暂时加倍，DNA 没有再复制。"],
  ["终点","分裂完成","减Ⅱ结束",[2,2,2],[1,1,4],"两侧都只画一个子细胞。比较白点数，减数分裂最终每个细胞的染色体数减半。"],
];

export function divisionCounts(diploid,step) {
  const [label,left,right,a,b,note]=stages[step];
  const count=([factor,dna,cells],phase)=>({
    chromosomes:diploid*factor/2,centromeres:diploid*factor/2,dna,cells,phase,
    joined:dna>factor,
  });
  return {label,note,mitosis:count(a,left),meiosis:count(b,right)};
}

export function division(lab) {
  const {diploid}=lab.scene.input;
  const {stage}=lab;
  const element=(tag,text,owner,cls="")=>{
    const item=document.createElement(tag);
    item.className=cls;
    if(text) item.textContent=text;
    owner.append(item);
    return item;
  };
  stage.dataset.panel="division";
  element("style",styles,stage);
  const timeline=element("div",null,stage,"division-timeline");
  timeline.setAttribute("role","group");
  timeline.setAttribute("aria-label","选择分裂阶段");
  const jump=(step,overview=false)=>{
    lab.set({step});
    // Focused questions have a leading answer before the chronological steps.
    const index=lab.scene.input.focused?(overview?0:step+1):step;
    parent.postMessage({type:"learning:select-step",index},"*");
  };
  if (lab.scene.input.mode && lab.scene.input.phases)
    return singleDivision(lab,element,timeline,jump);
  const buttons=stages.map(([label],i)=>lab.button(label,()=>jump(i),false,timeline));
  const grid=element("div",null,stage,"division-grid");
  const views=["有丝分裂","减数分裂"].map(name=>{
    const panel=element("section",null,grid);
    element("strong",name,panel);
    const phase=element("span",null,panel,"division-phase");
    const diagram=document.createElementNS("http://www.w3.org/2000/svg","svg");
    diagram.setAttribute("viewBox","0 0 240 176");
    diagram.setAttribute("role","img");
    panel.append(diagram);
    const total=element("div",null,panel,"division-total");
    const measures=["着丝粒","染色体","核 DNA"].map(title=>{
      const row=element("div",null,panel,"division-value");
      element("span",title,row);
      return element("b",null,row);
    });
    return {phase,diagram,total,measures};
  });
  element("div","2n = "+diploid+"　·　每侧只画 1 个细胞　·　白点为着丝粒",stage,"division-key");
  const prev=lab.button("上一阶段",()=>jump(lab.state.step-1));
  const next=lab.button("下一阶段",()=>jump(lab.state.step+1),true);
  let last=-1;
  return {
    cues:Object.fromEntries(stages.map((_,index)=>["s"+index,()=>({step:index})])),
    render({step}){
      const index=Math.max(0,Math.min(stages.length-1,Math.round(step)));
      const {mitosis,meiosis,note}=divisionCounts(diploid,index);
      prev.disabled=index===0;
      next.disabled=index===stages.length-1;
      buttons.forEach((item,i)=>item.setAttribute("aria-pressed",String(i===index)));
      [mitosis,meiosis].forEach((state,i)=>{
        const {phase,diagram,total,measures}=views[i];
        phase.textContent=state.phase;
        total.textContent="共 "+state.cells+" 个细胞";
        measures[0].textContent=state.centromeres+" 个";
        measures[1].textContent=state.chromosomes+" 条";
        measures[2].textContent=state.dna+"C";
        drawCell(diagram,state,index,i===1);
        if (last>=0 && last!==index && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
          diagram.getAnimations().forEach(effect=>effect.cancel());
          diagram.animate([{opacity:.6,transform:"translateY(3px)"},{opacity:1,transform:"translateY(0)"}],{duration:190,easing:"ease-out"});
        }
      });
      last=index;
      lab.status.textContent=note;
      return {};
    }
  };
}

function drawCell(svg,state,step,meiosis,focus) {
  const split=step===2 || step===4 && meiosis;
  const kept=meiosis && step>=3;
  const groups=split?2:1;
  const n=state.chromosomes/groups;
  const pattern=focus?.pattern;
  const aligned=pattern==="plate" || pattern==="pairedPlate";
  const spindle=aligned || pattern==="separate";
  const width=split?83:aligned?(pattern==="pairedPlate"?94:72):185;
  const pairWidth=kept || split && meiosis ? 1 : 2;
  const lanes=pattern==="pairedPlate"?2:1;
  const columns=aligned?lanes*Math.ceil(n/(lanes*6)):
    Math.min(n,pairWidth*Math.max(1,Math.round(Math.sqrt(n*width/96)/pairWidth)));
  const rows=Math.ceil(n/columns);
  const pitch=Math.min(44,width/columns,(pattern==="nuclei"?106:116)/(rows*1.36));
  const make=(tag,attrs)=>{
    const node=document.createElementNS(svg.namespaceURI,tag);
    for (const [name,value] of Object.entries(attrs)) node.setAttribute(name,value);
    svg.append(node);
    return node;
  };
  svg.replaceChildren();
  svg.setAttribute("aria-label",state.phase+"，一个细胞含 "+state.chromosomes+" 条染色体，核 DNA 含量 "+state.dna+"C");
  const plant=focus?.cell==="plant", furrow=focus?.cell==="animal" && pattern==="nuclei";
  if (focus) {
    if (plant) make("rect",{x:1,y:6,width:238,height:164,rx:12,fill:"#dcebe0",stroke:"#4b8468","stroke-width":2});
    if (furrow) make("path",{d:"M120 44C104 -6 4 -10 4 88S104 182 120 135C136 182 236 186 236 88S136 -6 120 44Z",fill:"#fffefa",stroke:"#455d62","stroke-width":1.4,"data-part":"furrow"});
    else make("rect",{x:4,y:9,width:232,height:158,rx:plant?9:70,fill:"#fffefa",stroke:"#455d62","stroke-width":1.1});
    if (pattern==="start" || pattern==="copy" || pattern==="daughter")
      make("rect",{x:20,y:21,width:200,height:134,rx:55,fill:"#f1f7fa",stroke:"#96b1bf","stroke-width":.9});
    if (pattern==="nuclei") for(const cx of [68,172])
      make("rect",{x:cx-48,y:32,width:96,height:122,rx:38,fill:"#f1f7fa",stroke:"#96b1bf"});
    if (spindle && !plant) for(const x of [17,223]){
      make("path",{d:"M"+(x-4)+" 88h8M"+x+" 84v8M"+(x-3)+" 85l6 6M"+(x-3)+" 91l6 -6",stroke:"#66787a","stroke-width":1.2});
    }
    if (aligned) make("path",{d:"M120 16V160",stroke:"#67808e","stroke-dasharray":"3 3"});
  } else make("rect",{x:4,y:9,width:232,height:158,rx:53,fill:meiosis?"#edf4fb":"#e8f5f1",stroke:meiosis?"#c4d8ee":"#b2ddd0","stroke-width":1.6});
  if(split){
    if (plant && pattern==="nuclei") make("path",{d:"M120 42V142",stroke:"#31855e","stroke-width":4,"stroke-linecap":"round","data-part":"plate"});
    else if (!furrow) make("path",{d:"M120 21V155",stroke:"#87a2a4","stroke-width":1.5,"stroke-dasharray":"4 4"});
    if (pattern!=="nuclei")
      make("path",{d:"M105 24H71l7 -5M71 24l7 5M135 24H169l-7 -5M169 24l-7 5",fill:"none",stroke:"#547b7e","stroke-width":1.7});
  }
  for (let group=0;group<groups;group++){
    for(let i=0;i<n;i++){
      const row=Math.floor(i/columns), onRow=Math.min(columns,n-row*columns);
      const pairOrder=meiosis && !kept && !split && (pattern==="pair" || pattern==="pairedPlate");
      const arranged=pairOrder && Math.floor(i/2)%2 ? i%columns+(i%2?-1:1) : i%columns;
      // In a crowded metaphase I drawing, mirror each pair across the plate.
      const slot=pattern==="pairedPlate" ?
        (arranged%2 ? onRow/2+Math.floor(arranged/2) : onRow/2-1-Math.floor(arranged/2)) : arranged;
      const x=(split?68+104*group:120)+(slot-(onRow-1)/2)*pitch;
      const y=(split?95:88)+(row-(rows-1)/2)*pitch*1.36;
      const homologue=kept || split && meiosis ? i : Math.floor(i/2);
      const side=kept?i%2:split && meiosis?(i+group)%2:i%2;
      const height=pitch*(homologue%2 ? .37 : .49);
      const dx=state.joined?pitch*.23:0;
      const stroke=side?"#b9552a":"#057e76";
      if (pattern==="pair" && i%2===0) {
        const first=x-(slot%2)*pitch;
        make("rect",{x:first-.47*pitch,y:y-.65*pitch,width:1.94*pitch,height:1.30*pitch,rx:pitch*.25,
          fill:"#f5f8f7",stroke:"#58777b","stroke-width":Math.min(.95,pitch*.04),"stroke-dasharray":"3 2"});
      }
      const arm=offset=>"M"+(-offset)+" "+(-height)+" C"+(-offset)+" "+(-height*.18)+" "+offset+" "+(height*.18)+" "+offset+" "+height;
      if (spindle) {
        const poles=split || pairOrder?[x<120?17:223]:[17,223];
        for(const pole of poles){
          const fiber=make("path",{d:"M"+pole+" 88 Q"+(x+pole)/2+" "+(y+.16*(y-88))+" "+x+" "+y,
            stroke:"#859da4",opacity:n>12 ? .32 : .75,fill:"none","stroke-width":.75,"pointer-events":"none"});
          svg.insertBefore(fiber,svg.querySelector("g"));
        }
      }
      const body=make("path",{d:arm(dx)+(state.joined?" "+arm(-dx):""),
        transform:"translate("+x+" "+y+")",fill:"none",stroke,"stroke-linecap":"round","stroke-width":pitch*.14});
      const point=make("circle",{cx:x,cy:y,r:pitch*.088,fill:"white",stroke,"stroke-width":pitch*.045});
      if (focus) {
        const item=make("g",{"data-homologue":homologue,"data-color":stroke,role:"button",tabindex:-1,
          "aria-label":"放大第 "+(i+1+group*n)+" 条染色体"});
        const halo=make("rect",{x:x-.44*pitch,y:y-.63*pitch,width:.88*pitch,height:1.26*pitch,rx:.27*pitch,fill:"transparent"});
        item.append(halo,body,point);
      }
    }
  }
}

const styles='[data-panel=division]{min-height:0;gap:12px;padding:12px;background:white}'+
  '[data-panel=division] .division-timeline{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:3px;padding:4px;border-radius:12px;background:#f0f5f5}'+
  '[data-panel=division] .division-timeline button{padding:5px 1px;border:0;font-size:12px;white-space:normal}'+
  '[data-panel=division] .division-timeline button[aria-pressed=false]{background:transparent;color:#506466}'+
  '[data-panel=division] .division-timeline button:hover:not([aria-pressed=true]){background:#fff;color:#164d4d}'+
  '.division-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px}'+
  '.division-grid section{min-width:0;text-align:center}'+
  '.division-grid section strong{color:#066c5d;font-size:15px}'+
  '.division-grid section+section strong{color:#305e94}'+
  '.division-phase,.division-total,.division-key{font-size:12px;color:#52696a;text-align:center}'+
  '.division-phase{display:block}.division-total{margin:0 0 6px}'+
  '.division-grid svg{width:100%;height:auto;max-height:194px;display:block}'+
  '.division-value{display:flex;justify-content:space-between;flex-wrap:wrap;gap:2px;align-items:center;border-top:1px solid #e5eeee;padding:5px 6px;color:#425d5a;font-size:13px}'+
  '.division-value b{font-size:15px;color:#153d39;font-variant-numeric:tabular-nums}'+
  '@media(max-width:465px){[data-panel=division]{padding:9px;gap:9px}[data-panel=division] .division-timeline{grid-template-columns:repeat(3,minmax(0,1fr))}.division-grid{gap:9px}.division-value{padding:5px 2px;font-size:12px}.division-value b{font-size:13px}}';

// The inset enlarges a single chromosome; the main figure keeps the full count.
function singleDivision(lab,element,timeline,jump) {
  const {diploid,mode,phases,point,focused}=lab.scene.input;
  const meiotic=mode==="meiosis";
  const stage=lab.stage;
  stage.classList.add("division-single");
  element("style",paperStyles,stage);
  const nodes=phases.map(({phase},i)=>lab.button(phase,()=>jump(i),false,timeline));
  timeline.style.setProperty("--columns",meiotic?5:7);
  const heading=element("div",null,stage,"division-heading");
  const title=element("strong",null,heading);
  const count=element("span",null,heading);
  const figures=element("div",null,stage,"division-figures");
  const svg=(owner,viewBox)=>{
    const el=document.createElementNS("http://www.w3.org/2000/svg","svg");
    el.setAttribute("viewBox",viewBox);
    owner.append(el);
    return el;
  };
  const cell=svg(figures,"0 0 240 176");
  cell.setAttribute("role","group");
  const inset=element("div",null,figures,"division-inset");
  const focusName=element("span",null,inset);
  const zoom=svg(inset,"0 0 174 124");
  zoom.setAttribute("aria-hidden","true");
  const focusHint=element("strong",null,inset);
  const legend=element("div",null,stage,"division-key");
  element("span","颜色区分亲本来源",legend,"division-colors");
  element("span","白点为着丝粒",legend);
  const metrics=element("div",null,stage,"division-numbers");
  const outputs=["每细胞染色体","着丝粒","核 DNA 总量"].map(key=>{
    const item=element("div",null,metrics);
    element("span",key,item);
    return element("strong",null,item);
  });
  const prev=lab.button("上一阶段",()=>jump(lab.state.step-1));
  const next=lab.button("下一阶段",()=>jump(lab.state.step+1),true);
  const focusButton=Number.isInteger(point)?lab.button("定位"+phases[point].phase,()=>jump(point,true)):null;
  let current=-1,focusIndex=0,marks=[],state,pattern;
  function select(index) {
    focusIndex=index;
    const target=marks[index];
    marks.forEach((mark,i)=>{
      mark.setAttribute("aria-pressed",String(i===index));
      mark.setAttribute("tabindex",i===index?"0":"-1");
      const related=mark.dataset.homologue===target.dataset.homologue &&
        ((pattern==="pair" || pattern==="pairedPlate") || (pattern==="separate" && (meiotic || mark.dataset.color===target.dataset.color)));
      mark.classList.toggle("related",i!==index && related);
    });
    focusName.textContent="局部放大 · 第 "+(index+1)+" 条";
    focusHint.textContent=state.joined?"含 2 个 DNA 分子":"含 1 个 DNA 分子";
    drawInset(zoom,state.joined,target.dataset.color);
  }
  cell.addEventListener("click",event=>{
    const mark=event.target.closest("g");
    const i=marks.indexOf(mark);
    if (i>=0)select(i);
  });
  cell.addEventListener("keydown",event=>{
    if (!marks.includes(event.target))return;
    const offset={ArrowDown:1,ArrowRight:1,ArrowUp:-1,ArrowLeft:-1,Enter:0," ":0}[event.key];
    if (offset===undefined)return;
    event.preventDefault();
    select((focusIndex+marks.length+offset)%marks.length);
    marks[focusIndex].focus();
  });
  const cues=Object.fromEntries(phases.map((_,i)=>["s"+i,()=>({step:i})]));
  if (focused) cues.focus=()=>({step:point});
  return {
    cues,
    reset(){focusIndex=0;current=-1;jump(lab.scene.defaults.step,true);},
    render({step}) {
      const i=Math.max(0,Math.min(phases.length-1,Math.round(step)));
      if (i===current)return {};
      const {phase,anchor,title:caption}=phases[i];
      pattern=phases[i].pattern;
      const previous=state;
      state=divisionCounts(diploid,anchor)[mode];
      state.phase=phase;
      title.textContent=caption;
      count.textContent="共 "+state.cells+" 个细胞 · 图示其一";
      nodes.forEach((button,k)=>button.setAttribute("aria-pressed",String(k===i)));
      prev.disabled=i===0;
      next.disabled=i===phases.length-1;
      if (focusButton) focusButton.disabled=i===point;
      const values=[state.chromosomes+" 条",state.centromeres+" 个",state.dna+"C"];
      outputs.forEach((out,k)=>{
        const before=focused && i===point?divisionCounts(diploid,phases[i-1].anchor)[mode]:previous;
        const field=["chromosomes","centromeres","dna"][k];
        out.classList.toggle("changed",!!before && before[field]!==state[field]);
        out.textContent=values[k];
      });
      drawCell(cell,state,anchor,meiotic,{pattern,cell:lab.scene.input.cell});
      marks=Array.from(cell.querySelectorAll("g"));
      select(Math.min(focusIndex,marks.length-1));
      const animate=current!==-1 && !matchMedia("(prefers-reduced-motion: reduce)").matches;
      if (animate && pattern==="separate"){
        marks.forEach((node,k)=>node.animate([
          {transform:"translateX("+(k<marks.length/2?30:-30)+"px)",opacity:.57},
          {transform:"translateX(0)",opacity:1}
        ],{duration:520,easing:"ease-out"}));
      }
      current=i;
      const notes={
        start:"点一下染色体，放大看它的结构。图中用简化符号表示间期的染色体。",
        copy:"两条姐妹染色单体仍相连。数白点，看看为什么 DNA 增加了，染色体条数却没变。",
        prophase:"染色体逐渐凝缩。每个 X 中有两条姐妹染色单体。",
        pair:"每个虚线框是一对联会的同源染色体。两个 X 合计两条染色体、四条染色单体。",
        pairedPlate:"虚线是赤道板。同源染色体成对排列，两极分别牵引一对中的不同成员。",
        plate:"着丝粒排列在赤道板上。虚线表示这个假想平面，细线表示两极的牵引。",
        separate:meiotic && anchor===2?"同源染色体分开了，但每个 X 仍保持完整。胞质尚未分裂。":"姐妹染色单体已分开，分别计为染色体。现在按一个完整细胞数白点。",
        nuclei:lab.scene.input.cell==="plant"?"外框表示细胞壁，中间绿色实线是正在形成的细胞板。胞质尚未完全分开。":lab.scene.input.cell==="animal"?"两个新核之间，细胞膜向内凹陷形成分裂沟。胞质尚未完全分开。":"核膜重新形成。图示胞质还未分完的时刻，一个细胞里已有两个新核。",
        daughter:meiotic && anchor===3?"每个子细胞只保留每对同源染色体中的一个成员。接下来不再复制 DNA。":"子细胞已经分开。现在只数其中一个细胞，与复制前对比。",
      };
      lab.status.textContent=notes[pattern];
      return {};
    }
  };
}

function drawInset(svg,joined,color) {
  svg.replaceChildren();
  const make=(tag,attrs,text)=>{
    const node=document.createElementNS(svg.namespaceURI,tag);
    for(const [key,value] of Object.entries(attrs))node.setAttribute(key,value);
    if(text)node.textContent=text;
    svg.append(node);
  };
  const arm=side=>"M"+(46+side*20)+" 17 C"+(46+side*20)+" 55 "+(46-side*20)+" 69 "+(46-side*20)+" 107";
  make("path",{d:joined?arm(-1)+" "+arm(1):"M46 17V107",stroke:color,"stroke-width":10,"stroke-linecap":"round",fill:"none"});
  make("circle",{cx:46,cy:62,r:6,stroke:color,"stroke-width":2.6,fill:"#fff"});
  for(const [x,y,label] of [[46,62,"着丝粒"],[joined?65:46,20,joined?"染色单体":"染色体"]]){
    make("path",{d:"M"+x+" "+y+"H84",stroke:"#496268","stroke-width":1.2,fill:"none"});
    make("text",{x:90,y:y+5,fill:"#263f44","font-size":19},label);
  }
}

const paperStyles=String.raw`
[data-panel=division].division-single{gap:10px;padding:11px 14px;min-width:0}
[data-panel=division].division-single .division-timeline{grid-template-columns:repeat(var(--columns),minmax(0,1fr))}
.division-heading,.division-single .division-key{display:flex;flex-wrap:wrap;align-items:center;gap:5px 14px}
.division-heading{justify-content:space-between;padding-inline:5px;font-size:15px}
.division-heading span,.division-inset span,.division-numbers span{color:#506566;font-size:12px}
.division-figures{display:grid;grid-template-columns:minmax(0,1.85fr) minmax(0,1fr);align-items:center;gap:12px}
.division-figures svg{width:100%;max-height:258px;display:block;overflow:visible}
.division-figures g{cursor:pointer;outline:none}
.division-figures g:hover rect,.division-figures g.related rect{fill:#ecd59540}
.division-figures g[aria-pressed=true] rect{fill:#ffe3a7a8;stroke:#bb781d;stroke-width:1}
.division-figures g:focus-visible rect{stroke:#275a99;stroke-width:2}
.division-inset{display:grid;gap:5px;justify-items:center;align-items:center;min-width:0;padding-left:9px;border-left:1px solid #dce6e5;text-align:center}
.division-inset svg{width:100%;max-height:125px}
.division-inset strong{font-size:12px;font-weight:600}
.division-single .division-key{justify-content:center;gap:4px 12px}
.division-colors:before{content:"";display:inline-block;width:16px;height:7px;margin-right:6px;background:linear-gradient(90deg,#057e76 44%,transparent 44%,transparent 56%,#b9552a 56%);border-radius:2px}
.division-numbers{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));border-top:1px solid #dce6e5;padding-top:8px}
.division-numbers div{text-align:center;display:grid;align-content:space-between;gap:2px}
.division-numbers div+div{border-left:1px solid #e0e9e8}
.division-numbers strong{font-size:18px;font-variant-numeric:tabular-nums}
.division-numbers .changed{color:#a4551a}
@media(max-width:465px){
 [data-panel=division].division-single{padding:8px;gap:8px}
 [data-panel=division].division-single .division-timeline{grid-template-columns:repeat(4,minmax(0,1fr))}
 [data-panel=division].division-single .division-timeline:has(:nth-child(10)){grid-template-columns:repeat(5,minmax(0,1fr))}
 .division-figures{grid-template-columns:minmax(0,1.55fr) minmax(0,1fr);gap:6px}
 .division-inset{padding-left:6px}.division-inset strong,.division-inset span,.division-numbers span{font-size:11px}
 .division-numbers strong{font-size:15px}
}
@media(max-width:345px){
 .division-figures{grid-template-columns:minmax(0,1fr)}
 .division-figures>svg{max-height:165px}
 .division-inset{display:flex;gap:3px;justify-content:center;align-items:center;border:0;padding:0}
 .division-inset svg{max-height:87px;width:49%;flex:none}
 .division-inset>span,.division-inset>strong{flex:1}
}
`;
