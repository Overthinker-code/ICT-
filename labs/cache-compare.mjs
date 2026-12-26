import { element, block } from "./trace-dom.mjs";
import { motionSetting } from "./algorithm-motion.mjs";
import { el } from "./figure.mjs";

const names=["LRU","FIFO"];
// Replay both policies from a single request index. Only the selected
// policy is reported to the existing measurement and follow-up channel.
export function cacheSteps(model) {
  const steps=model.source.items.map((value,i)=>{
    const frames=[0,1].map(view=>model.frame({cursor:i+1,view}));
    return {value,frames};
  });
  const eviction=steps.findIndex(({frames:[a,b]})=>a.evicted!==b.evicted);
  const outcome=steps.findIndex(({frames:[a,b]})=>a.read.hit!==b.read.hit);
  return {steps,eviction,outcome};
}

function result(frame){
  return frame.read.hit?"命中":frame.evicted===undefined?"未命中":"换出 "+frame.evicted;
}

function lane(owner,view,capacity,wide) {
  const lane=block(owner,"cc-lane");
  const header=block(lane,"cc-header");
  element(header,"strong","",names[view]);
  const badge=element(header,"span","cc-badge");
  block(lane,"cc-rule",view?"先进入的页先移出":"最久未访问的页先移出");
  const layout=()=>{
    const row=block(lane,"cc-slots");
    row.style.setProperty("--slots",capacity>6||wide&&capacity>4?Math.ceil(capacity/2):capacity);
    return Array.from({length:capacity},()=>block(row,"cc-slot"));
  };
  const singleRow=capacity<=6 && !(wide&&capacity>4);
  block(lane,"cc-heading",singleRow?"访问前 ↓ 访问后":"访问前");
  const before=layout();
  const link=singleRow ? el(lane,"svg",{class:"cc-link","aria-hidden":"true",viewBox:"0 0 "+capacity*100+" 42",preserveAspectRatio:"none"})
    : block(lane,"cc-heading","访问后");
  const after=layout();
  const totals=block(lane,"cc-totals");
  const hits=element(totals,"span","");
  const misses=element(totals,"span","");
  const meter=block(lane,"cc-meter");
  const fill=element(meter,"i","");
  let displayed=[];
  function draw({before:prior,after:now,read,evicted},value,selected,transition) {
    lane.toggleAttribute("data-selected",selected);
    badge.textContent=read.hit?"命中":evicted===undefined?"未命中":"换出 "+evicted;
    badge.dataset.kind=read.hit?"hit":evicted===undefined?"new":"exit";
    hits.textContent="命中 "+read.hits;
    misses.textContent="未命中 "+read.misses;
    fill.style.width=100*read.hits/(read.hits+read.misses)+"%";
    before.forEach((cell,i)=>{
      const key=prior[i];
      cell.textContent=key??"·";
      cell.dataset.state=key===undefined?"vacant":key===evicted?"exit":key===value?"hit":"";
    });
    // The curved edges map each retained page to its exact destination.
    // Newly loaded pages have no incoming edge, evicted pages no outgoing one.
    if(singleRow) {
      link.replaceChildren();
      for(const [i,key] of prior.entries()){
        const j=now.indexOf(key);
        if(j<0) continue;
        const x=i*100+50,y=j*100+50;
        const path=el(link,"path",{
          d:"M"+x+" 1 C"+x+" 23 "+y+" 19 "+y+" 41",
          "vector-effect":"non-scaling-stroke",pathLength:1,
          "data-hit":String(key===value)
        });
        if(transition && key===value)
          path.animate([{strokeDasharray:"1 1",strokeDashoffset:"1"},{strokeDasharray:"1 1",strokeDashoffset:"0"}],{duration:355,easing:"ease-out"});
      }
    }
    // Sample the actual on-screen positions to support rapid clicks and
    // reversals while a key is still in flight. Never mutate model arrays.
    const positions=new Map();
    after.forEach((cell,i)=>{
      if(transition && displayed[i]!==undefined)positions.set(displayed[i],cell.getBoundingClientRect());
      cell.getAnimations().forEach(a=>a.cancel());
    });
    after.forEach((cell,i)=>{
      const key=now[i];
      cell.textContent=key??"·";
      cell.dataset.state=key===undefined?"vacant":key===value?"current":"";
    });
    if(transition)after.forEach((cell,i)=>{
      const key=now[i];
      if(key===undefined)return;
      const initial=positions.get(key);
      if(!initial || transition.jump){
        cell.animate([{opacity:.38,transform:"translateY(-7px)"},{opacity:1,transform:"none"}],
          {duration:215,easing:"ease-out"});
        return;
      }
      const rect=cell.getBoundingClientRect(),dx=initial.left-rect.left,dy=initial.top-rect.top;
      if(Math.abs(dx)+Math.abs(dy)<1)return;
      const bring=transition.value===key;
      const ox=dx/2, oy=dy/2-(bring?41:0);
      cell.animate([
        {transform:"translate("+dx+"px,"+dy+"px)",zIndex:bring?3:1},
        {transform:"translate("+ox+"px,"+oy+"px)",zIndex:bring?3:1},
        {transform:"none",zIndex:bring?3:1}
      ],{duration:390,easing:"cubic-bezier(.25,.5,.35,1)"});
    });
    displayed=now;
  }
  return draw;
}

export function cacheCompare(panel,model,go) {
  const {source:{items,capacity}}=model;
  const {steps,eviction,outcome}=cacheSteps(model);
  const animate=motionSetting(panel);
  const wide=items.some(item=>String(item).length>5);
  const ui=document.createElement("div");
  ui.className="cc-compare";
  const header=block(ui,"cc-header");
  const request=element(header,"strong","");
  element(header,"span","","容量 "+capacity+" · 点选任一请求");
  const rail=block(ui,"cc-rail");
  const limit=wide?5:10;
  rail.style.setProperty("--requests",Math.ceil(items.length/Math.ceil(items.length/limit)));
  const buttons=items.map((value,i)=>{
    const b=element(rail,"button","cc-request");
    b.type="button";
    b.dataset.focus="source-"+i;
    element(b,"small","",i+1);
    element(b,"strong","",value);
    b.onclick=()=>go(i+1);
    b.setAttribute("aria-label","第 "+(i+1)+" 次访问 "+value);
    return b;
  });
  rail.addEventListener("keydown",event=>{
    const i=buttons.indexOf(event.target);
    if(i<0||event.ctrlKey||event.metaKey||event.altKey)return;
    const to={ArrowLeft:i-1,ArrowRight:i+1,Home:0,End:items.length-1}[event.key];
    if(to===undefined || !buttons[to])return;
    event.preventDefault();
    buttons[to].focus({preventScroll:true});
    go(to+1);
  });
  const lanes=block(ui,"cc-lanes");
  if(capacity>4 || wide) lanes.classList.add("cc-stack");
  const draw=names.map((_,view)=>lane(lanes,view,capacity,wide));
  const marks=block(ui,"cc-marks");
  const jumps=[];
  for(const [index,label] of [[eviction,"首次淘汰不同"],[outcome,"首次命中差异"]]){
    if(index<0)continue;
    const b=element(marks,"button","","第 "+(index+1)+" 次 · "+label);
    b.type="button";
    b.onclick=()=>go(index+1);
    jumps.push({index,b});
  }
  if(!jumps.length)element(marks,"span","","这组请求里，命中和淘汰结果始终相同。");
  const hint=block(ui,"cc-hint");
  let previous=-1;
  return (cursor,view)=>{
    const index=cursor-1;
    const {value,frames}=steps[index];
    const attached=ui.parentNode===panel;
    if(!attached)panel.replaceChildren(ui);
    buttons.forEach((button,i)=>{
      button.setAttribute("aria-pressed",String(i===index));
      button.classList.toggle("cc-past",i<index);
    });
    request.textContent="请求 "+value;
    for(const {index:i,b} of jumps)b.setAttribute("aria-current",String(i===index));
    const transition=attached && animate() && previous!==index;
    const movement=transition ? {jump:Math.abs(previous-index)!==1, value:steps[Math.max(index,previous)].value} : null;
    draw.forEach((show,i)=>show(frames[i],value,view===i,movement));
    previous=index;
    const [a,b]=frames;
    const detail=a.read.hit && b.read.hit
      ? a.before.at(-1)===value?"刚访问的页已经排在 LRU 末尾，无需移动。":"LRU 把 "+value+" 移到最近访问的一端，FIFO 保持进入顺序。"
      : a.read.hit!==b.read.hit?"两种策略保留的页不同，这次只有 "+(a.read.hit?"LRU":"FIFO")+" 命中。"
      : a.evicted!==b.evicted?"最近访问时间和进入时间选出了不同的淘汰页。"
      : a.evicted===undefined?"两边都有空位，直接放入新页。":"两边都已满，移出最左侧的页，再放入 "+value+"。";
    hint.textContent=detail;
    return "访问 "+value+"，LRU "+result(a)+"，FIFO "+result(b)+"。下方读数跟随 "+names[view]+"。";
  };
}
