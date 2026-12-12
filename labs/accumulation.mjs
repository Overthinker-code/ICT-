export function accumulationAt({elapsed,increment}) {
  const count=Math.floor(elapsed);
  return {count,total:count*increment,difference:+((elapsed-count)*increment).toFixed(6)};
}
const teal="#087a70",gold="#b5531b",steel="#526d7c";
export function accumulation({scene,stage,button,control,animate,status,set,canvasView,state}){
  const {stepUnit,suffix,name}=scene.input;
  function drawSteps(c,w,h,s){
    const {count,total}=accumulationAt(s);
    const dx=(w-87)/6,dy=(h-144)/6;
    const X=t=>57+t*dx,Y=n=>h-38-n*dy;
    const line=(a,b,color,width=1,dash=[])=>{
      c.setLineDash(dash);c.beginPath();c.moveTo(...a);c.lineTo(...b);c.strokeStyle=color;c.lineWidth=width;c.stroke();c.setLineDash([]);
    };
    const label=(t,x,y,col=steel,max=80)=>{
      c.font="600 "+(w<380?11:13)+"px system-ui";c.fillStyle=col;c.textAlign="center";c.textBaseline="middle";c.fillText(t,x,y,max);
    };
    const dot=(x,y,col,r=4,solid=true)=>{
      c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fillStyle=solid?col:"#fff";c.fill();
      c.strokeStyle=col;c.lineWidth=1.8;c.stroke();
    };
    label(name+"  "+total+suffix,76,21,teal,122);
    label(count?"第 "+count+" 次增加后":"尚未计入第一笔",w-80,21,steel,126);
    for(let i=0;i<6;i++){
      const x=12+i*(w-24)/6,d=(w-24)/6-5;
      c.beginPath();c.roundRect(x,41,d,32,7);c.fillStyle=i<count?teal:"#dae8e7";c.fill();
      label(i<count?"+"+s.increment:"·",x+d/2,57,i<count?"#fff":steel,d-3);
    }
    for(let n=0;n<=6;n++){
      line([X(0),Y(n)],[X(6),Y(n)],"#cddde0");
      label(String(s.increment*n),29,Y(n),steel,43);
      label(n+stepUnit,X(n),h-17,n===count?teal:steel,dx*.92);
    }
    if(s.continuous)line([X(0),Y(0)],[X(6),Y(6)],gold,1.9,[6,4]);
    for(let i=0;i<6;i++){
      line([X(i),Y(i)],[X(i+1),Y(i)],teal,3);
      dot(X(i),Y(i),teal);dot(X(i+1),Y(i),teal,4,false);
    }
    dot(X(6),Y(6),teal);
    const x=X(s.elapsed);
    line([x,Y(0)],[x,Y(6)-7],"#728994",1.5,[3,4]);
    if(s.continuous)dot(x,Y(s.elapsed),gold,4.8);
    dot(x,Y(count),teal,6.2);dot(x,Y(count),"#fff",2.3);
    label("按期增加",w*.32,90,teal);
    if(s.continuous)label("虚线 · 均匀增加",w*.69,90,gold,130);
  }
  const draw=canvasView(stage,drawSteps);
  const stop=animate("逐期增加","elapsed",6,.48,{once:true});
  const toggle=button("隐藏虚线",()=>{stop();set({continuous:1-state.continuous});});
  button("下一次增加",()=>{stop();set({elapsed:state.elapsed>=6?0:Math.floor(state.elapsed)+1});});
  control("elapsed","经过时间",0,6,.01,stepUnit);
  control("increment","每次增加",1,1000,1,suffix);
  const canvas=stage.querySelector("canvas");
  canvas.style.cssText="height:clamp(320px,60vw,420px);touch-action:none;cursor:ew-resize";
  function move(e){
    const r=canvas.getBoundingClientRect();
    const t=(e.clientX-r.left-57)*6/(r.width-87);
    set({elapsed:Math.abs(t-Math.round(t))<.038?Math.round(t):Math.round(t*100)/100});
  }
  canvas.onpointerdown=e=>{if(e.button!==0)return;stop();canvas.setPointerCapture(e.pointerId);move(e);};
  canvas.onpointermove=e=>{if(canvas.hasPointerCapture(e.pointerId))move(e);};
  return {stop,cues:{before:()=>({elapsed:scene.defaults.elapsed}),jump:()=>({elapsed:1}),compare:()=>({elapsed:2.5,continuous:1})},
    render(s){
      const r=accumulationAt(s);draw(s);
      toggle.textContent=s.continuous?"隐藏虚线":"比较均匀增加";
      status.textContent="经过 "+Number(s.elapsed.toFixed(2))+stepUnit+"，已有 "+r.count+" 笔计入。"+name+"为 "+r.total+suffix+"。"+(r.difference?"拖动绿点看下一次跳变。":"此刻两种累计方式相等。");
      return r;
    }};
}
