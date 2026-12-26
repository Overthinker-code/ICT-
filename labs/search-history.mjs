import { element } from "./lab-dom.mjs";
import { motionSetting } from "./algorithm-motion.mjs";

const rules=`
.search-history{display:none}
:root[data-look=mist] .stage[data-panel=binary]{
  border-radius:16px;background:linear-gradient(142deg,#fff,#f2f7fe);box-shadow:var(--lab-lift);
  border:1px solid var(--lab-line);gap:14px
}
:root[data-look=mist] .search-history{display:grid;gap:6px;min-width:0;align-content:start;min-height:var(--history-space);font-variant-numeric:tabular-nums}
:root[data-look=mist] .binary-head .binary-target{color:#17518c;background:#e4effa;border-radius:9px;padding:6px 12px;font-weight:600}
:root[data-look=mist] .tile.candidate{background:#dbf2ed;border:1px solid #82bdaf;color:#164943}
:root[data-look=mist] .tile.hit{background:#007368;color:#fff;border-color:#007368}
:root[data-look=mist] .tile.current{background:#ffe5ac;color:#794208;border-color:#c88926}
:root[data-look=mist] .tile.wrong{background:#ffe0dd;color:#973629;border-color:#ad4b39}
:root[data-look=mist] .tile.current small,:root[data-look=mist] .tile.hit small{color:inherit}
.search-history header{display:flex;justify-content:space-between;gap:6px;align-items:center;color:#4b6271;font-size:12px;margin:4px 0 2px}
.search-history header strong{color:#254759;font-size:13px}
.search-history .search-step{
  display:grid;grid-template-columns:4em 1fr 7em;align-items:center;gap:8px;border:1px solid transparent;
  border-radius:8px;padding:3px 7px;text-align:left;min-height:36px;color:#375368;background:#fff;font-weight:500;font-size:12px;
}
.search-step[aria-current=true]{background:#e4effa;border-color:#bad1e9;color:#133e65}
.search-step:hover{border-color:#739dd4;background:#eef6fd}
.search-step .search-line{display:flex;gap:2px;height:20px;align-items:center}
.search-step .search-line i{height:60%;background:#e3ebf2;flex:1 1 auto;border-radius:3px;min-width:0}
.search-step i[data-mode=kept]{background:#5aaea3;height:78%}
.search-step i[data-mode=eliminated]{background:repeating-linear-gradient(125deg,#dde4ea 0 2px,#eef2f5 2px 4px);height:78%}
.search-step i[data-mode=checked]{background:#de8f22;height:98%;box-shadow:inset 0 0 0 1px #b6771d}
.search-step i[data-mode=saved]{background:#2b68a4;height:85%}
.search-step i[data-mode=matched]{background:#006b5f;height:98%;box-shadow:inset 0 0 0 2px #00544a}
.search-step span:last-child{text-align:right;overflow-wrap:anywhere}
.search-method{display:grid;gap:7px;padding:13px 14px;background:#edf5fb;border-left:3px solid #4d83b4;border-radius:0 8px 8px 0;color:#355970;font-size:13px;line-height:1.55}
.search-method[hidden]{display:none}
.search-method strong{font-size:14px;color:#1a4772}
.search-legend{display:flex;gap:12px;flex-wrap:wrap;font-size:12px;color:#425969}
.search-legend span::before{content:"";display:inline-block;margin-right:5px;background:var(--mark);height:8px;width:8px;border-radius:2px}
@media(max-width:470px){.search-history .search-step{grid-template-columns:3.5em 1fr 5.8em;gap:4px;padding:3px;font-size:11px}}
`;

// Only reveal steps already taken. A learner predicting the next midpoint
// must not be shown its index, nor the number of comparisons yet to come.
export function searchHistory(stage,{items,base=0,english:en,mode},go){
  const history=element("div",undefined,"search-history");
  // Reserve by array size, not the hidden trace length. This keeps playback
  // controls in place and never gives away the number of remaining guesses.
  history.style.setProperty("--history-space",(52+42*(Math.floor(Math.log2(items.length))+3))+"px");
  const animate=motionSetting(stage);
  const header=element("header");
  header.append(element("strong",en?"Search history":"区间缩小过程"),element("span",en?"Select a row to revisit":"点击任一行回到该步"));
  const legend=element("div",undefined,"search-legend");
  for(const [name,color] of [
    [en?"Retained":"保留","#5aaea3"],[en?"Midpoint":"中点","#de8f22"],
    ...((mode==="first"||mode==="last")?[[en?"Saved":"暂存","#2b68a4"]]:[]),
    [en?"Hit":"命中","#006b5f"]
  ]){
    const swatch=element("span",name);
    swatch.style.setProperty("--mark",color);
    legend.append(swatch);
  }
  const method=element("div",undefined,"search-method");
  const formula=element("strong");
  const advice=element("span");
  method.append(formula,advice);
  history.append(header,legend,method);
  stage.append(element("style",rules),history);
  const rows=[];
  let priorKey;
  return (steps,cursor,target)=>{
    const key=cursor+"/"+target;
    if(key===priorKey)return;
    const motion=animate() && priorKey!==undefined && document.documentElement.dataset.look==="mist";
    priorKey=key;
    const {low,high,mid}=steps[cursor];
    const open=Math.floor(Math.log2(items.length))+2-cursor;
    method.hidden=open<2;
    formula.textContent=mid==null ? (en?"Midpoint = ⌊(left + right) / 2⌋":"中点下标 = ⌊(左端下标 + 右端下标) / 2⌋")
      :(en?"Midpoint":"本次中点")+" = ⌊("+ (low+base)+" + "+(high+base)+") / 2⌋ = "+(mid+base);
    advice.hidden=open<3;
    advice.textContent=en?"In a sorted list, one comparison can rule out half the candidates."
      :mode==="last"?"数据按升序排列。找到相等的值后，先记下位置，再向右继续找，确认它是不是最后一个。"
      :mode==="first"?"数据按升序排列。找到相等的值后，先记下位置，再向左继续找，确认它是不是第一个。"
      :"数据按升序排列。把中点值和目标比较，一次就能排除约一半候选项。";
    while(rows.length>cursor+1)rows.pop().button.remove();
    for(let i=0;i<=cursor;i++){
      const {low,high,mid,best,found}=steps[i], next=steps[i+1];
      if(!rows[i]){
        const button=element("button",undefined,"search-step");
        button.type="button";
        button.onclick=()=>go(i);
        const cells=items.map(()=>element("i"));
        const line=element("span",undefined,"search-line");
        line.setAttribute("aria-hidden","true");
        line.append(...cells);
        const label=element("span");
        button.append(element("span",!i?(en?"Start":"起点"):mid==null?(en?"Result":"结果"):en?"Step "+i:"第 "+i+" 次"),line,label);
        legend.before(button);
        rows.push({button,cells,label});
        if(motion&&i===cursor)button.animate([{opacity:0,transform:"translateY(-6px)"},{opacity:1,transform:"none"}],{duration:230,easing:"ease-out"});
      }
      const {button,cells,label}=rows[i];
      const hit=found?(best??mid):null;
      const value=found ? (en?"Hit ":"命中 ")+(hit+base):mid==null ? (i===0?"["+base+", "+(items.length-1+base)+"]":en?"Missing":"未找到"):
        items[mid]+(items[mid]===target?" = ":items[mid]>target?" > ":" < ")+target;
      label.textContent=value;
      button.setAttribute("aria-current",String(i===cursor));
      button.setAttribute("aria-label",(en?"Review step ":"回看第 ")+i+(en?", ":" 步，")+steps[i].text);
      cells.forEach((c,j)=>{
        c.dataset.mode=j===hit?"matched":j===mid?"checked":j===best?"saved":
          j<low||j>high?"outside":found||next&&(j<next.low||j>next.high)?"eliminated":"kept";
      });
    }
  };
}
