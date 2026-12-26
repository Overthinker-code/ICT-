import { readingText } from "./reading-text.mjs";
const inks=["#237b71","#5578a4","#ad7539","#865c80"];
const fills=["#9ecdc0","#b8cce5","#e9c798","#d7bfd2"];
const clamp=(x,min,max)=>Math.min(max,Math.max(min,x));
const fmt = readingText;

export function squareLayer(k){
  if(!Number.isInteger(k)||k<1||k>24)throw Error("层数应为 1 到 24 的整数。");
  return [...Array.from({length:k},(_,i)=>[i,k-1]),...Array.from({length:k-1},(_,i)=>[k-1,i])];
}
export function pythagorasLayout(a,b,progress=[0,0,0]){
  if(![a,b].every(v=>Number.isFinite(v)&&v>0))throw Error("两条直角边须为正。");
  const s=a+b,t=[progress[0]??0,0,progress[1]??0,progress[2]??0].map(x=>clamp(x,0,1));
  const sources=[[0,0],[s,0],[s,s],[0,s]],targets=[[0,a],[s,0],[a,s],[a,a]];
  const legs=[[[a,0],[0,b]],[[0,a],[-b,0]],[[-a,0],[0,-b]],[[0,-a],[b,0]]];
  const pieces=sources.map(([x,y],i)=>{
    const move=[targets[i][0]-x,targets[i][1]-y];
    const pose=(p)=>{const start=[x+move[0]*p,y+move[1]*p];return [start,...legs[i].map(v=>[start[0]+v[0],start[1]+v[1]])];};
    return {move,polygon:pose(t[i]),target:pose(1),fixed:i===1,key:"p"+i,at:t[i]};
  });
  const center=[[a,0],[s,a],[b,s],[0,b]];
  return {s,pieces,center,triangleArea:2*a*b,frameArea:s*s,remaining:a*a+b*b,first:t.every(v=>v===0),last:t[0]===1&&t[2]===1&&t[3]===1};
}

function polygon(ctx,nodes,fill,ink,dash=[]) {
  if(!nodes.length)return;
  ctx.beginPath();ctx.moveTo(...nodes[0]);for(const point of nodes.slice(1))ctx.lineTo(...point);ctx.closePath();
  if(fill){ctx.fillStyle=fill;ctx.fill();}
  if(ink){ctx.strokeStyle=ink;ctx.lineWidth=1.35;ctx.setLineDash(dash);ctx.stroke();ctx.setLineDash([]);}
}
function label(ctx,x,y,text,size=12,color="#294846",align="center"){
  ctx.save();ctx.font="600 "+size+"px system-ui";ctx.textAlign=align;ctx.textBaseline="middle";ctx.fillStyle=color;ctx.fillText(text,x,y);ctx.restore();
}
function insideTriangle(x,y,points){
  const cross=points.map((p,i)=>{const q=points[(i+1)%3];return(q[0]-p[0])*(y-p[1])-(q[1]-p[1])*(x-p[0]);});
  return cross.every(v=>v>=-1e-8)||cross.every(v=>v<=1e-8);
}
function setupCanvas(lab,draw,move,release){
  const paint=lab.canvasView(lab.stage,draw);
  const canvas=lab.stage.querySelector("canvas");canvas.classList.add("direct");canvas.tabIndex=0;
  const coords=e=>{const r=canvas.getBoundingClientRect();return[e.clientX-r.left,e.clientY-r.top];};
  let dragging=null;
  canvas.onpointerdown=e=>{if(e.button!==0||dragging)return;const update=move(...coords(e));if(update){dragging=update;canvas.setPointerCapture(e.pointerId);}};
  canvas.onpointermove=e=>{if(dragging&&canvas.hasPointerCapture(e.pointerId))dragging(...coords(e));};
  canvas.onpointerup=e=>{if(dragging){release?.(...coords(e));dragging=null;}};
  canvas.onpointercancel=()=>{dragging=null;release?.(NaN,NaN);};
  canvas.onlostpointercapture=()=>{if(dragging){dragging=null;release?.(NaN,NaN);}};
  return {paint,canvas};
}
function odd(lab){
  let box,tray,dragging=null,origin=null,timer=null;
  const stop=()=>{if(timer)clearInterval(timer);timer=null;play.textContent="逐层播放";};
  const count=()=>clamp(Math.round(lab.state.placed),0,Math.round(lab.state.n));
  function alter(next){stop();dragging=null;lab.set({placed:clamp(next,0,lab.state.n)});}
  const view=setupCanvas(lab,(ctx,w,h,state)=>{
    const n=Math.round(state.n),k=clamp(Math.round(state.placed),0,n),next=k+1;
    const side=Math.min(h-58,w*.61),cell=side/n,left=Math.max(16,(w*.65-side)*.5),top=(h-side)*.5-2;
    box={left,top,side};const rightX=w*.82,available=w*.29;
    ctx.fillStyle="#f8faf6";ctx.fillRect(0,0,w,h);ctx.lineJoin="round";
    ctx.fillStyle="#fff";ctx.fillRect(left,top,side,side);
    ctx.lineWidth=.65;
    for(let i=1;i<n;i++){
      ctx.strokeStyle="#e1e8df";ctx.beginPath();ctx.moveTo(left+i*cell,top);ctx.lineTo(left+i*cell,top+side);
      ctx.moveTo(left,top+i*cell);ctx.lineTo(left+side,top+i*cell);ctx.stroke();
    }
    ctx.strokeStyle="#a3b4ab";ctx.lineWidth=1.2;ctx.strokeRect(left,top,side,side);
    function layer(kk,x,y,c,color,ghost=false){
      const cells=squareLayer(kk);ctx.lineWidth=ghost?1:.65;
      for(const [col,row] of cells){
        ctx.fillStyle=ghost?"#e4ede24f":color;ctx.fillRect(x+col*c,y+row*c,c,c);
        ctx.strokeStyle=ghost?"#729887":"#ffffffc9";ctx.setLineDash(ghost?[3,3]:[]);ctx.strokeRect(x+col*c,y+row*c,c,c);
      }
      ctx.setLineDash([]);
    }
    for(let i=1;i<=k;i++)layer(i,left,top,cell,i%2?"#94c2ac":"#5d9b87");
    if(k<n)layer(next,left,top,cell,"",true);
    label(ctx,left+side/2,top+side+16,"目标 "+n+" × "+n,11);
    if(k<n){
      const step=Math.min(25,available/next,(h*.49)/next);
      const midY=h*.48;
      const sx=rightX-next*step*.5,sy=midY-next*step*.5;
      tray={x:sx-5,y:sy-5,w:step*next+10,h:step*next+10};
      label(ctx,rightX,Math.max(12,sy-14),"第 "+next+" 层",12);
      layer(next,sx,sy,step,"#d7a45c");
      label(ctx,rightX,sy+step*next+18,(2*next-1)+" 格",12,"#855727");
      if(dragging)layer(next,dragging[0]-cell*next/2,dragging[1]-cell*next/2,cell,"#cf9c51b8");
    }else{
      tray=null;label(ctx,rightX,h*.44,n+"²",24,"#23664f");label(ctx,rightX,h*.44+28,(n*n)+" 格");
    }
  },(x,y)=>{
    if(!tray||x<tray.x||y<tray.y||x>tray.x+tray.w||y>tray.y+tray.h)return null;
    stop();origin=[x,y];dragging=[x,y];return (px,py)=>{dragging=[px,py];view.paint(lab.state);};
  },(x,y)=>{
    if(!dragging)return;const click=Number.isFinite(x)&&Math.hypot(x-origin[0],y-origin[1])<5;
    const onBoard=x>box.left-6&&x<box.left+box.side+6&&y>box.top-6&&y<box.top+box.side+6;
    dragging=null;origin=null;if(click||onBoard)alter(count()+1);else view.paint(lab.state);
  });
  const add=lab.button("拼入下一层",()=>alter(count()+1),true);
  const remove=lab.button("撤下一层",()=>alter(count()-1));
  const play=lab.button("逐层播放",()=>{
    if(timer){stop();return;}if(count()===lab.state.n)lab.set({placed:0});
    play.textContent="暂停";timer=setInterval(()=>{const k=count();lab.set({placed:k+1});if(k+1>=lab.state.n)stop();},500);
  });
  lab.button("拼成正方形",()=>alter(lab.state.n));
  lab.control("n","目标边长 n",1,24,1,"格",()=>({placed:0}));
  view.canvas.setAttribute("aria-label","方格拼图，可拖入下一层；右方向键添加，左方向键撤回");
  view.canvas.onkeydown=e=>{if(e.key==="ArrowRight"||e.key==="ArrowLeft"){e.preventDefault();alter(count()+(e.key==="ArrowRight"?1:-1));}};
  return {stop,cues:{unit:()=>({placed:Math.min(1,lab.state.n)}),layer:()=>({placed:Math.max(1,Math.min(lab.state.n-1,3))}),total:()=>({placed:lab.state.n})},
    chapter:s=>s.placed>=s.n?2:s.placed>1?1:0,
    render(s){const k=count();add.disabled=k>=s.n;remove.disabled=k===0;view.paint(s);lab.status.textContent=k?
      "第 "+k+" 层加入 "+(2*k-1)+" 格。"+(k-1)+"² + "+(2*k-1)+" = "+k+"² = "+k*k+"。":"把右边的第一片拖进白色方格，或点击「拼入下一层」。";
      return {side:k,tiles:k*k,layer:k?2*k-1:0};}};
}
function pythagoras(lab){
  let layout,frame,anim=0,sent=0;
  const moves=["p0","p2","p3"],empty=Object.fromEntries(moves.map(k=>[k,0])),full=Object.fromEntries(moves.map(k=>[k,1]));
  const stop=()=>{cancelAnimationFrame(anim);anim=0;play.textContent="播放拼合";};
  const paintShape=(ctx,poly,left,top,scale,fill,ink,dash)=>polygon(ctx,poly.map(([x,y])=>[left+x*scale,top+y*scale]),fill,ink,dash);
  const view=setupCanvas(lab,(ctx,w,h,s)=>{
    const {a,b}=s;layout=pythagorasLayout(a,b,moves.map(k=>s[k]));
    const size=Math.min(h-46,w*.65),left=Math.max(16,(w*.69-size)/2),top=(h-size)/2-1,k=size/layout.s;
    frame={left,top,k};ctx.fillStyle="#f6f8f3";ctx.fillRect(0,0,w,h);ctx.lineJoin="round";
    const draw=(poly,fill,ink,dash)=>paintShape(ctx,poly,left,top,k,fill,ink,dash);
    ctx.fillStyle="white";ctx.fillRect(left,top,size,size);
    if(layout.first)draw(layout.center,"#e1efe1","#689876");
    if(layout.last){ctx.fillStyle="#e1efe1";ctx.fillRect(left,top,a*k,a*k);ctx.fillStyle="#f0e6c9";ctx.fillRect(left+a*k,top+a*k,b*k,b*k);}
    if(!layout.first&&!layout.last)for(const t of layout.pieces.filter(v=>!v.fixed))draw(t.target,null,"#779180",[4,4]);
    for(const [i,t] of layout.pieces.entries()){
      draw(t.polygon,fills[i],inks[i]);
      const center=[0,1].map(j=>t.polygon.reduce((n,p)=>n+p[j],0)/3);
      if(Math.min(a,b)*k>22)label(ctx,left+center[0]*k,top+center[1]*k,i===1?"固定":["①","","②","③"][i],11,"#294842");
    }
    ctx.lineWidth=1.5;ctx.strokeStyle="#566f63";ctx.strokeRect(left,top,size,size);
    if(layout.first)label(ctx,left+size/2,top+size/2,"c²",23,"#2a6549");
    if(layout.last){if(a*k>22)label(ctx,left+a*k/2,top+a*k/2,"a²",18);if(b*k>22)label(ctx,left+(a+b/2)*k,top+(a+b/2)*k,"b²",18,"#86692f");}
    label(ctx,left+size/2,top+size+15,"a + b = "+fmt(a+b),11);
    const mini=Math.min(w*.21,78,h*.23),rx=w*.835;
    for(const [j,stage] of [0,1].entries()){
      const yy=(j+.53)*h/2;
      const layout2=pythagorasLayout(a,b,[stage,stage,stage]);
      ctx.fillStyle="#fff";ctx.fillRect(rx-mini/2,yy-mini/2,mini,mini);
      for(const [i,t] of layout2.pieces.entries())paintShape(ctx,t.polygon,rx-mini/2,yy-mini/2,mini/layout.s,fills[i],inks[i]);
      ctx.strokeStyle="#82988b";ctx.strokeRect(rx-mini/2,yy-mini/2,mini,mini);
      label(ctx,rx,yy+mini/2+12,stage?"留白 a² + b²":"留白 c²",10);
    }
  },(x,y)=>{
    const world=[(x-frame.left)/frame.k,(y-frame.top)/frame.k];
    const item=[...layout.pieces].reverse().find(t=>!t.fixed&&insideTriangle(...world,t.polygon));
    if(!item)return null;
    stop();const from=item.at,[dx,dy]=item.move.map(v=>v*frame.k),len=dx*dx+dy*dy;
    return (px,py)=>{let fraction=clamp(from+((px-x)*dx+(py-y)*dy)/len,0,1);if(fraction<.025)fraction=0;if(fraction>.975)fraction=1;lab.set({[item.key]:fraction});};
  });
  const next=lab.button("移动下一块",()=>{stop();const key=moves.find(k=>lab.state[k]<1);if(key)lab.set({[key]:1});},true);
  const back=lab.button("退回一块",()=>{stop();const key=[...moves].reverse().find(k=>lab.state[k]>0);if(key)lab.set({[key]:0});});
  const play=lab.button("播放拼合",()=>{
    if(anim){stop();return;}
    if(matchMedia("(prefers-reduced-motion: reduce)").matches){lab.set(full);return;}
    if(moves.every(k=>lab.state[k]===1))lab.set(empty);
    play.textContent="暂停";
    let before=performance.now();const tick=now=>{
      const key=moves.find(k=>lab.state[k]<1);
      if(!key){stop();return;}
      const value=Math.min(1,lab.state[key]+Math.min(.1,(now-before)/1000)*1.05);
      before=now;const report=now-sent>150||value===1;lab.set({[key]:value},report);if(report)sent=now;
      anim=requestAnimationFrame(tick);
    };anim=requestAnimationFrame(tick);
  });
  lab.button("查看第二种拼法",()=>{stop();lab.set(full);});
  lab.control("a","直角边 a",.1,50,.1,lab.scene.input.unit);lab.control("b","直角边 b",.1,50,.1,lab.scene.input.unit);
  view.canvas.setAttribute("aria-label","四个直角三角形拼图，拖动色块或按右方向键移动下一块");
  view.canvas.onkeydown=e=>{if(e.key==="ArrowRight"||e.key==="ArrowLeft"){e.preventDefault();(e.key==="ArrowRight"?next:back).click();}};
  return {stop,cues:{hypotenuse:()=>empty,rearrange:()=>({...empty,p0:1}),areas:()=>full},
    chapter:s=>moves.every(k=>s[k]===1)?2:moves.every(k=>s[k]===0)?0:1,
    render(s){view.paint(s);next.disabled=layout.last;back.disabled=layout.first;
      lab.status.textContent=layout.first?"四条斜边围成边长 c 的正方形。拖动编号色块或点「移动下一块」。":layout.last?
        "第二种拼法留出两个正方形。"+fmt(s.a)+"² + "+fmt(s.b)+"² = "+fmt(layout.remaining)+"，与第一种的 c² 相等。":
        "平移时色块可能暂时相叠。每块自身的面积不变，拼好后再读留白面积。";
      return {frameArea:layout.frameArea,triangleArea:layout.triangleArea,remaining:layout.first||layout.last?layout.remaining:null};}};
}
export function dissection(lab){return lab.scene.input.mode==="odd"?odd(lab):pythagoras(lab);}
