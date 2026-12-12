export const lookupLimit=2**16;

// Target is the largest key. With a left midpoint, each miss leaves floor(n/2)
// keys. In the chained table the target is the last key inserted, at the tail.
export function lookupCounts(size,collision) {
  const n=Number.isFinite(size)?Math.max(1,Math.min(lookupLimit,Math.floor(size))):1;
  return {n,binary:Math.floor(Math.log2(n))+1,hash:collision?n:1,linear:n};
}

const styleRules=`
[data-kind=lookup] .stage{padding:10px 12px 8px;background:white;min-width:0;gap:6px}
[data-kind=lookup] .lookup-title{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:5px;font-size:12px;color:#526568}
[data-kind=lookup] .lookup-title strong{color:#134b46;font-size:14px;font-variant-numeric:tabular-nums}
[data-kind=lookup] .lookup-graph{min-width:0;overflow:hidden}
[data-kind=lookup] .lookup-graph canvas{height:clamp(170px,42vw,248px);cursor:ew-resize;touch-action:pan-y}
[data-kind=lookup] .lookup-caption{font-size:11.5px;color:#536c6b;text-align:center}
[data-kind=lookup] .metrics{order:-1;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));border:0;padding:0;gap:8px}
[data-kind=lookup] .measure{--series:#087267;background:#edf8f5;border-radius:12px;padding:10px 12px}
[data-kind=lookup] .measure:nth-child(2){--series:#345e9c;background:#eff4fb}
[data-kind=lookup] .measure + .measure:before{display:none}
[data-kind=lookup] .measure span{color:var(--series);font-weight:600;display:flex;gap:5px;align-items:center}
[data-kind=lookup] .measure span:before{content:"";width:8px;height:8px;border-radius:50%;background:var(--series)}
[data-kind=lookup] .measure:nth-child(2) span:before{border-radius:1px;transform:rotate(45deg)}
[data-kind=lookup] .measure strong{color:var(--series);font-size:clamp(19px,4vw,23px);letter-spacing:-.03em}
[data-kind=lookup] .measure small{display:block;font-size:12px;color:#3d565c}
[data-kind=lookup] .lookup-modes{display:flex;align-items:center;gap:5px}
[data-kind=lookup] .lookup-modes button{font-size:12px;min-height:30px;padding:3px 9px}
@media(max-width:400px){[data-kind=lookup] .measure{padding:8px}
[data-kind=lookup] .stage{padding:8px}[data-kind=lookup] .toolbar button{font-size:12px;padding:6px 9px}}
`;

const left=44,right=22;
const toX=(n,width)=>left+(width-left-right)*Math.log2(n)/16;
const toN=(x,width)=>2**(Math.max(0,Math.min(1,(x-left)/(width-left-right)))*16);

function draw(ctx,width,height,{n,binary,other,flat}){
  if(width<=left+right || height<50)return;
  const x=value=>toX(value,width),y=value=>14+(height-43)*(1-Math.log2(value)/16);
  const stroke=(color,thickness)=>{ctx.strokeStyle=color;ctx.lineWidth=thickness;ctx.stroke();};
  ctx.font="11px system-ui";
  ctx.fillStyle="#50676b";
  ctx.beginPath();
  for(const t of [1,16,256,4096,lookupLimit]){
    ctx.moveTo(left,y(t));ctx.lineTo(width-right,y(t));
    ctx.moveTo(x(t),14);ctx.lineTo(x(t),height-29);
    ctx.textAlign="right";ctx.fillText(t,left-7,y(t)+4);
    ctx.textAlign="center";ctx.fillText(t,x(t),height-8);
  }
  stroke("#e2edeb",1);
  // Both axes use powers of two. Binary comparison counts jump at each power;
  // interpolating them as a smooth log curve would show fractional comparisons.
  ctx.lineJoin="round";
  ctx.beginPath();ctx.moveTo(x(1),y(1));
  ctx.lineTo(x(lookupLimit),y(flat?1:lookupLimit));stroke("#345e9c",2.5);
  ctx.beginPath();ctx.moveTo(x(1),y(1));
  for(let exponent=1;exponent<=16;exponent++){
    ctx.lineTo(x(2**exponent),y(exponent));ctx.lineTo(x(2**exponent),y(exponent+1));
  }
  stroke("#087267",2.5);
  const px=x(n);
  ctx.beginPath();ctx.setLineDash([3,3]);
  ctx.moveTo(px,6);ctx.lineTo(px,height-23);stroke("#607a76",1.5);
  ctx.setLineDash([]);
  const joint=other===binary;
  for(const [value,color,diamond] of [[other,"#345e9c",true],[binary,"#087267",false]]){
    const py=y(value);
    ctx.beginPath();
    if(diamond){
      const r=joint?10:7;
      ctx.moveTo(px-r,py);ctx.lineTo(px,py-r);ctx.lineTo(px+r,py);ctx.lineTo(px,py+r);ctx.closePath();
    }else ctx.arc(px,py,joint?3.5:5.5,0,2*Math.PI);
    ctx.fillStyle=color;ctx.fill();stroke("#fff",1.6);
  }
}

export function lookup(lab){
  const {defaults,input:{hash,scale}}=lab.scene;
  const style=document.createElement("style");style.textContent=styleRules;
  const bar=document.createElement("div"),title=document.createElement("strong");
  bar.className="lookup-title";bar.append(title);
  const graph=document.createElement("div");graph.className="lookup-graph";
  const caption=document.createElement("div");caption.className="lookup-caption";
  caption.textContent="横向拖动改变 n · 纵轴为比较次数 · 两轴均为对数刻度";
  lab.stage.append(style,bar,graph,caption);
  if(hash){
    const modes=document.createElement("div");modes.className="lookup-modes";bar.append(modes);
    lab.choice("stage",[["无冲突",0],["全部冲突",1]],modes);
  }
  const [first,second]=Array.from(lab.stage.closest("main").querySelectorAll(".measure"),card=>{
    const note=document.createElement("small");card.append(note);return note;
  });
  first.textContent="有序数组 · O(log n)";
  const plot=lab.canvasView(graph,draw);
  const canvas=graph.querySelector("canvas");
  function select(e){
    const rect=canvas.getBoundingClientRect();
    if(rect.width>left+right)lab.set({n:Math.round(toN(e.clientX-rect.left,rect.width))});
  }
  canvas.onpointerdown=e=>{
    if(!e.isPrimary||e.button!==0)return;
    canvas.setPointerCapture(e.pointerId);select(e);
  };
  canvas.onpointermove=e=>{if(canvas.hasPointerCapture(e.pointerId))select(e);};
  lab.control("n","数据规模 n",1,lookupLimit,1);
  const half=lab.button("减半",()=>lab.set({n:Math.floor(lab.state.n/2)}));
  const twice=lab.button("翻倍",()=>lab.set({n:lab.state.n*2}));
  return {
    cues:{given:()=>defaults,scale:()=>({...defaults,n:scale}),...(hash?
      {spread:()=>defaults,collide:()=>({...defaults,stage:1})}:{scan:()=>defaults})},
    render(s){
      const {n,binary,hash:chain,linear}=lookupCounts(s.n,s.stage);
      const flat=hash&&!s.stage,other=hash?chain:linear;
      title.textContent="在 1 至 "+n+" 中查找 "+n;
      second.textContent=hash?(flat?"一桶一键 · O(1)":"一条链 · O(n)"):"从头扫描 · O(n)";
      half.disabled=n<=1;twice.disabled=n*2>lookupLimit;
      plot({n,binary,other,flat});
      const kind=hash?"哈希表":"线性查找";
      canvas.setAttribute("aria-label","键比较次数随数据规模变化。当前二分查找 "+binary+" 次，"+kind+" "+other+" 次。");
      lab.status.textContent=(hash?(flat?"算出桶号就能直接比对目标。":n===1?"只有一个键，暂时没有其他键与它冲突。":"所有键都落在同一桶，目标排在链尾。"):
        "目标在末尾，顺序扫描要读完所有键。")+"只统计键比较次数，"+(hash?"未计哈希计算和内存等待。":"次数不能直接换算成耗时。");
      return {binary,[hash?"hash":"linear"]:other};
    }
  };
}
