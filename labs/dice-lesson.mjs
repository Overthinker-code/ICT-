// Both the authored explanation and the interactive controls use this same sample space.
export function summarizeDice(input,state) {
  const {events,rolls}=input;
  const known=events[state.known]?.ids.length ? events[state.known] : events[0];
  const target=events[state.target]??events[0];
  const eligible=known.ids.length;
  const selected=new Set(known.ids), requested=new Set(target.ids);
  const outcomes=rolls.map((_,i)=>selected.has(i) ? requested.has(i) ? "match":"kept" : "excluded");
  const good=outcomes.filter(s=>s==="match").length;
  let n=eligible,d=good;
  while (d) [n,d]=[d,n%d];
  const numerator=good/n, denominator=eligible/n;
  return {known,target,outcomes,eligible,good,chance:100*good/eligible,
    fraction:denominator===1?String(numerator):numerator+"/"+denominator};
}

const styleRules = `
.stage.dice-board{display:grid;gap:12px;background:#fff;padding:14px;align-content:start;color:#163c3a}
.dice-filters{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
.dice-filters label{display:grid;gap:4px;color:#4b6265;font:500 12px system-ui}
.dice-filters select{font:600 13px system-ui;color:#164d49;max-width:100%;width:100%;min-width:0;min-height:36px;padding:5px 7px;border-radius:9px;border:1px solid #cbdedb;background:#f6faf9;text-overflow:ellipsis}
[data-kind=diceLesson] .metrics{grid-template-columns:repeat(3,minmax(0,1fr));gap:3px}
[data-kind=diceLesson] .measure{padding:6px}
@media(max-width:400px){[data-kind=diceLesson] .measure strong{font-size:14px}[data-kind=diceLesson] .toolbar{gap:4px}[data-kind=diceLesson] .toolbar button{padding:6px 8px}}
.dice-board .samples{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:clamp(4px,1.5vw,10px)}
.dice-board .samples.pair{grid-template-columns:25px repeat(6,minmax(0,1fr));gap:4px}
.samples .edge{color:#526769;text-align:center;align-self:center;font:600 12px system-ui}
.samples .edge.active{color:#a45413;font-weight:800}
.samples .outcome{
  display:flex;align-items:center;justify-content:center;flex-direction:column;gap:6px;
  border:1px solid #d9e4e2;min-width:0;padding:12px 0;white-space:nowrap;color:#365650;
  background:white;border-radius:12px;line-height:1.3;font-variant-numeric:tabular-nums;
  transition:background .18s,border-color .18s,box-shadow .18s
}
.samples .outcome[data-tone=excluded]{color:#778886;border-color:#ebf0ef;background:repeating-linear-gradient(135deg,#f5f7f7 0 4px,#edf1f0 4px 5px)}
.samples .outcome[data-tone=kept]{color:#06655c;border-color:#92c5bc;background:#e4f5f1}
.samples .outcome[data-tone=match]{color:#fff;border-color:#00645c;background:#006e63;font-weight:650}
.samples .outcome:hover,.samples .outcome[aria-pressed=true]{box-shadow:0 0 0 2px #cc6518;z-index:1}
.samples .outcome svg{display:block;width:clamp(27px,8.6vw,50px);height:auto;overflow:visible}
.samples .outcome small{font-size:11px}
.samples.pair .outcome{border-radius:7px;font-size:clamp(11px,2.6vw,14px);padding:5px 0;min-height:clamp(27px,6vw,36px)}
.dice-board .roll-key,.dice-board .roll-summary{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;font-size:12px;color:#506766}
.roll-key .tone{display:inline-flex;align-items:center;gap:5px}
.roll-key .tone:before{content:"";width:10px;height:10px;border-radius:3px;background:#e2eae8}
.roll-key .tone.kept:before{background:#aeccc4}
.roll-key .tone.hit:before{background:#006e63}
.dice-board .roll-summary{padding:8px 10px;background:#f6f9f8;border-radius:9px;color:#244846}
.roll-summary strong{font-variant-numeric:tabular-nums;color:#056459;font-size:16px}
@media(max-width:450px){.stage.dice-board{padding:9px;gap:9px}.dice-board .samples:not(.pair){grid-template-columns:repeat(3,minmax(0,1fr))}.samples .outcome{padding:7px 0;gap:3px}.samples .outcome svg{width:30px}.dice-board .samples.pair{grid-template-columns:17px repeat(6,minmax(0,1fr));gap:3px}.dice-filters select{font-size:12px;padding:4px}}
@media(prefers-reduced-motion:reduce){.samples .outcome{transition:none}}
`;

function item(tag,text,css){
  const out=document.createElement(tag);
  if(text!==undefined)out.textContent=text;
  if(css)out.className=css;
  return out;
}
function pipFace(value){
  const svg=name=>document.createElementNS("http://www.w3.org/2000/svg",name);
  const face=svg("svg");
  face.setAttribute("viewBox","0 0 40 40");
  face.setAttribute("aria-hidden","true");
  const outline=svg("rect");
  for(const [key,val] of Object.entries({x:1,y:1,width:38,height:38,rx:9,fill:"none",stroke:"currentColor","stroke-opacity":.55}))
    outline.setAttribute(key,val);
  face.append(outline);
  const dots=[];
  if(value%2)dots.push([20,20]);
  if(value>=2)dots.push([10,10],[30,30]);
  if(value>=4)dots.push([30,10],[10,30]);
  if(value===6)dots.push([10,20],[30,20]);
  for(const [x,y] of dots){
    const dot=svg("circle");
    dot.setAttribute("cx",x);dot.setAttribute("cy",y);dot.setAttribute("r",value===1?4.6:3.2);
    dot.setAttribute("fill","currentColor");
    face.append(dot);
  }
  return face;
}

export function diceLesson(lab) {
  const {input,defaults}=lab.scene;
  const {pair,rolls,events}=input;
  let selected=-1;
  lab.stage.classList.add("dice-board");
  const filters=item("div",undefined,"dice-filters");
  function picker(field,label){
    const wrapper=item("label"),picker=item("select");
    picker.setAttribute("aria-label",label);
    events.forEach((event,i)=>{if(field!=="known"||event.ids.length)picker.add(new Option(field==="target"&&i===0?"任意结果":event.label,String(i)));});
    picker.onchange=()=>{selected=-1;lab.set({[field]:Number(picker.value),stage:2});};
    wrapper.append(item("span",label),picker);
    filters.append(wrapper);
    return picker;
  }
  const known=picker("known","已知条件"),target=picker("target","所求事件");
  const key=item("div",undefined,"roll-key");
  key.append(item("span",pair?"行 · 第一枚　列 · 第二枚":"一枚公平骰子"),
    item("span","排除","tone"),item("span","保留","tone kept"),item("span","命中","tone hit"));
  const grid=item("div",undefined,"samples"+(pair?" pair":""));
  grid.setAttribute("role","group");grid.setAttribute("aria-label","点选任意结果查看判断");
  const rows=[],columns=[];
  if(pair){
    grid.append(item("span","↘","edge"));
    for(let i=1;i<=6;i++){const header=item("span",i,"edge");columns.push(header);grid.append(header);}
  }
  const cells=rolls.map(([a,b],i)=>{
    if(pair&&b===1){const header=item("span",a,"edge");rows.push(header);grid.append(header);}
    const tile=lab.button("",()=>{selected=selected===i?-1:i;lab.set({});},false,grid);
    tile.className="outcome";
    if(pair)tile.textContent=a+","+b;
    else tile.append(pipFace(a),item("small",a+" 点"));
    return tile;
  });
  const summary=item("div",undefined,"roll-summary");
  const detail=item("span"),probability=item("strong");
  summary.append(detail,probability);
  lab.stage.append(item("style",styleRules),filters,key,grid,summary);
  const modes=[["全部结果",0],["按条件排除",1],["标出命中",2]];
  const tabs=modes.map(([label,stage])=>lab.button(label,()=>{selected=-1;lab.set({stage});}));
  function restore(stage){
    selected=-1;
    return {...defaults,stage};
  }
  return {
    cues:{sample:()=>restore(0),condition:()=>restore(1),answer:()=>restore(2)},
    reset(){lab.set(restore(defaults.stage));},
    render(s){
      const m=summarizeDice(input,s);
      const overlay=s.stage;
      known.value=String(s.known);target.value=String(s.target);
      tabs.forEach((tab,i)=>tab.setAttribute("aria-pressed",String(overlay===i)));
      const label={match:"命中",kept:"保留但未命中",excluded:"不满足已知条件"};
      cells.forEach((cell,i)=>{
        const actual=m.outcomes[i];
        cell.dataset.tone=overlay===0?"plain":overlay===1&&actual!=="excluded"?"kept":actual;
        cell.setAttribute("aria-pressed",String(i===selected));
        cell.setAttribute("aria-label",rolls[i].join("，")+" 点，"+label[actual]);
      });
      rows.forEach((row,i)=>row.classList.toggle("active",rolls[selected]?.[0]===i+1));
      columns.forEach((col,i)=>col.classList.toggle("active",rolls[selected]?.[1]===i+1));
      detail.textContent=overlay===0?rolls.length+" 种等可能结果":overlay===1?"排除 "+(rolls.length-m.eligible)+" 种，保留 "+m.eligible+" 种":
        "保留 "+m.eligible+" 种，命中 "+m.good+" 种";
      probability.textContent=overlay===0?"Ω":overlay===1?"分母 "+m.eligible:
        m.good+" / "+m.eligible+(m.fraction===m.good+"/"+m.eligible?"":" = "+m.fraction);
      if(selected>=0){
        const value=pair?"("+rolls[selected].join(", ")+")":rolls[selected][0]+" 点";
        lab.status.textContent=value+"　"+(m.outcomes[selected]==="excluded"?"不满足「"+m.known.label+"」，先排除。":
          "满足「"+m.known.label+"」，"+(m.outcomes[selected]==="match"?"也满足":"不满足")+"「"+m.target.label+"」。");
      }else lab.status.textContent=overlay===0?"每种结果等可能。先点「按条件排除」，再看哪些符合所求事件。":
        overlay===1?"已知「"+m.known.label+"」，被排除的结果不再计入分母。":
          "在「"+m.known.label+"」的条件下，「"+m.target.label+"」的概率为 "+m.fraction+"。点选任意一格查看原因。";
      return {eligible:m.eligible,good:m.good,chance:m.chance};
    }
  };
}
