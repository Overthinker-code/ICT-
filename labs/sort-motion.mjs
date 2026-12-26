import { motionSetting } from "./algorithm-motion.mjs";
// Read the existing step trace. The chart never infers moves from the labels:
// equal keys keep their identity, and a held key leaves a genuine gap.
const css = `
.sort-extras{display:none}
:root[data-look=mist] [data-panel=sorting]{
  background:linear-gradient(150deg,#fff 12%,#f4fafb 60%,#eef5fb);
  box-shadow:var(--lab-lift);border:1px solid #d4e5e9;border-radius:16px;
}
:root[data-look=mist] [data-panel=sorting] .sort-head small{padding:3px 10px;background:#e4f4ef;color:#12685b;border-radius:16px;font-weight:620}
:root[data-look=mist] .sort-board:not(.vertical){height:207px;background:linear-gradient(110deg,#e3f4f466,#eeeffb80);border-radius:10px}
:root[data-look=mist] .sort-board.uses-gap:not(.vertical){height:183px}
:root[data-look=mist] .sort-board path{stroke:#7693ac;stroke-opacity:.52;stroke-width:1.8}
:root[data-look=mist] .sort-board path.in-play{stroke:#b36716;stroke-opacity:.85;stroke-width:2}
:root[data-look=mist] .sort-board path.traced{stroke:#3161b3;stroke-opacity:1;stroke-width:3}
:root[data-look=mist] .sort-board .token{box-shadow:0 3px 6px #122e4310;border-color:#c9d9e5;background:#fff;color:#254a62;font-variant-numeric:tabular-nums}
:root[data-look=mist] .sort-board .fixed{background:linear-gradient(#148776,#00695f);color:white;border-color:#007467}
:root[data-look=mist] .sort-board .hot{color:#793808;background:linear-gradient(#fff5db,#ffdda0);border-color:#d69136}
:root[data-look=mist] .sort-board .held{box-shadow:0 6px 14px #b56e263a}
:root[data-look=mist] .sort-board button[aria-pressed=true]{outline:2px solid #295faa;outline-offset:2px;}
:root[data-look=mist] .sort-board .sort-hole{background:repeating-linear-gradient(-45deg,#e8eef4 0 2px,transparent 2px 6px);border-color:#90a7b9}
:root[data-look=mist] .sort-profile{position:relative;display:block;isolation:isolate;height:clamp(82px,14vh,125px);margin:0 0 12px;background:linear-gradient(#e5f0f35c,#fff9);border-radius:10px}
.sort-profile:before{content:"";position:absolute;top:var(--zero);left:0;right:0;border-top:1px solid #9aafbc}
.sort-profile button{position:absolute;top:0;bottom:0;display:block;transform:translateX(-50%);width:calc(100% / var(--n));padding:0;border:0;background:none;border-radius:6px}
.sort-profile button:active:not(:disabled){transform:translateX(-50%)}
.sort-profile button:hover{background:#c8def33b}
.sort-profile i{display:block;position:absolute;left:50%;transform:translateX(-50%);width:68%;max-width:58px;border-radius:5px 5px 1px 1px;background:linear-gradient(#6994bb,#bdd7e9);border:1px solid #6594bb70}
.sort-profile i.negative{border-radius:1px 1px 5px 5px;background:repeating-linear-gradient(-45deg,#fff0 0 4px,#fff5 4px 6px),linear-gradient(#bfd5ea,#668aaf)}
.sort-profile .fixed i{background:linear-gradient(#0c8d7a,#74c7b2);border-color:#03816a70}
.sort-profile .hot i{background:linear-gradient(#de8f28,#f7d197);border-color:#cd7a2870}
.sort-profile [aria-pressed=true] i{outline:2px solid #295faa;outline-offset:2px}
.sort-profile button.held i{background:transparent;border:1px dashed #b86c18}
.sort-profile button.held{opacity:1}
:root[data-look=mist] .sort-rail{display:flex;gap:4px;align-items:center;margin-top:9px}
.sort-rail button{position:relative;flex:1;min-width:0;padding:0 2px;line-height:1.2;min-height:30px;font-size:12px;border:1px solid transparent;background:#e3edf5;color:#365775;white-space:nowrap}
.sort-rail button.past{background:#d8eee8;color:#135e55}
.sort-rail button[aria-current=true]{background:#00685f;color:white}
.sort-rail button:hover{border-color:#00685f}
:root[data-look=mist] .sort-keys span:first-child:before{background:#007467}
:root[data-look=mist] .sort-keys span+span:before{background:#d88821}
:root[data-look=mist] .sort-keys .sort-extra-label{display:initial;color:#425e75;margin-left:auto}
:root[data-look=mist] .sort-keys .sort-extra-label:before{display:none}
@media(prefers-reduced-motion:no-preference){
 :root[data-look=mist] [data-panel=sorting]:not([data-still]) .sort-profile i{transition:height .34s ease,top .34s ease}
 :root[data-look=mist] [data-panel=sorting] .sort-board :is(.token,path){transition:none}
 :root[data-look=mist] [data-panel=sorting]:not([data-still]) .sort-board[data-adjacent] .token{transition:left .42s cubic-bezier(.42,0,.58,1),top .42s cubic-bezier(.42,0,.58,1)}
 :root[data-look=mist] [data-panel=sorting]:not([data-still]) .sort-board[data-adjacent] path{transition:d .42s cubic-bezier(.42,0,.58,1)}
}
[data-panel=sorting][data-still] .sort-board :is(.token,path){transition:none}
@container(max-width:385px){.sort-rail button{font-size:11px}.sort-rail{gap:2px}}
`;

export function sortMotion({stage, board, legend, frames, values, labels, elements, make, trace, jump}) {
  const count = values.length;
  const end = frames.length - 1;
  board.classList.toggle("uses-gap",frames.some(f=>f.held!=null));
  const mist = () => document.documentElement.dataset.look === "mist";
  make("style",stage,null,css);
  const graph = make("div",stage,"sort-profile sort-extras");
  board.after(graph);
  graph.style.setProperty("--n",count);
  graph.setAttribute("role","group");
  graph.setAttribute("aria-label","按数值绘制，虚线轮廓代表暂存值，点选柱形跟踪对应项");
  // Normalize first so opposite signs near Number.MAX_VALUE don't overflow.
  const magnitude = Math.max(...values.map(Math.abs)) || 1;
  const scaled = values.map(v=>v/magnitude);
  const min = Math.min(0,...scaled), max = Math.max(0,...scaled);
  const y = v => max===min ? 50 : 6+(max-v)*88/(max-min);
  graph.style.setProperty("--zero",y(0)+"%");
  // The ribbons follow identities, the value histogram follows slots.
  // Swapped bars change height at a fixed index instead of obscuring each other.
  const bars = scaled.map((_,i)=>{
    const button = make("button",graph);
    button.type="button";
    button.style.left=((i+.5)/count*100)+"%";
    make("i",button);
    return button;
  });
  const hint = make("span",legend,"sort-extra-label sort-extras","柱高表示数值 · 横线为零");
  const rail = make("div",stage,"sort-rail sort-extras");
  rail.setAttribute("role","group");
  rail.setAttribute("aria-label","跳到每趟结束时的排列");
  const waypoints=[];
  frames.forEach(({phase,pass},i)=>{
    if(!["start","pass","insert","done"].includes(phase))return;
    const b=make("button",rail,null,i===0?"起点":i===end?"结果":pass);
    b.type="button";
    const title=i===0?"从头看":i===end?"查看排序结果":"第 "+pass+" 趟结束";
    b.setAttribute("aria-label",title);
    b.title=title;
    b.onclick=()=>jump(i);
    waypoints.push({i,b});
  });
  const animate=motionSetting(stage);
  let last=-1, orientation;
  window.addEventListener("huiyu:repaint",()=>{
    for(const {token} of elements)token.getAnimations().forEach(a=>a.cancel());
  });
  stage.addEventListener("keydown",e=>{
    if(!mist()||e.altKey||e.ctrlKey||e.metaKey)return;
    const step={ArrowLeft:-1,ArrowRight:1}[e.key];
    if(!step&&e.key!=="Home"&&e.key!=="End")return;
    e.preventDefault();
    jump(step?Math.max(0,Math.min(end,last+step)):e.key==="Home"?0:end);
  });
  return (cursor,tracked,vertical)=>{
    const frame=frames[cursor], prior=frames[last];
    const moving=mist() && prior && orientation===vertical && Math.abs(last-cursor)===1 && animate();
    const skip=mist() && prior && Math.abs(last-cursor)>1;
    if (last!==cursor || vertical!==orientation) {
      board.toggleAttribute("data-adjacent",!!moving && !vertical);
      if (skip || vertical) {
        for (const {token} of elements) token.getAnimations().forEach(a=>a.cancel());
        if (prior && animate() && mist()) board.animate([{opacity:.66},{opacity:1}],{duration:180});
      }
    }
    orientation=vertical;
    const swap=cursor>last?frame:prior;
    const gap=frame.order.indexOf(null);
    const current=waypoints.findLast(p=>p.i<=cursor);
    for(const {i,b} of waypoints){
      b.classList.toggle("past",i<cursor);
      b.setAttribute("aria-current",String(current.i===i));
    }
    hint.textContent=gap>=0?"虚线柱为暂存值 · 横线为零":"柱高表示数值 · 横线为零";
    elements.forEach(({token,path},id)=>{
      const held=frame.held===id;
      const i=held?gap:frame.order.indexOf(id);
      const bar=bars[i], fill=bar.firstElementChild, v=scaled[id];
      bar.onclick=()=>trace(id);
      fill.classList.toggle("negative",v<0);
      fill.style.top=Math.min(y(0),y(v))+"%";
      fill.style.height="max(2px,"+Math.abs(y(v)-y(0))+"%)";
      bar.classList.toggle("fixed",token.classList.contains("fixed"));
      bar.classList.toggle("hot",frame.active.includes(id));
      bar.classList.toggle("held",held);
      bar.setAttribute("aria-label",labels[id]+"，"+(held?"暂存值":"第 "+(i+1)+" 位")+"，跟踪该项");
      bar.setAttribute("aria-pressed",String(tracked===id));
      path.classList.toggle("in-play",frame.active.includes(id));
      if(moving && !vertical && swap.phase==="swap" && swap.active.includes(id)){
        // CSS left/top handles the longitudinal move. A perpendicular
        // excursion separates the two keys while they trade places.
        const distance = i-prior.order.indexOf(id);
        const lift = Math.abs(distance)>1 ? 46 : 31;
        const offset="0 "+(-Math.sign(distance)*lift)+"px";
        token.getAnimations().filter(a=>a.id==="swap").forEach(a=>a.cancel());
        token.animate([
          {translate:"0 0",easing:"ease-out"},
          {translate:offset,offset:.26},{translate:offset,offset:.74,easing:"ease-in"},
          {translate:"0 0"}
        ],{id:"swap",duration:420});
      }
    });
    last=cursor;
  };
}
