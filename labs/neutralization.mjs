// Solve [H+]-[OH-]=acid surplus with Kw at 25 °C. Rationalize
// the negative branch to avoid cancellation on the alkaline side.
export function ions(ml,acid,{volume=25,concentration=.1}={}){
  const diff=(acid?1:-1)*(ml-volume)*concentration,z=diff/(volume+ml);
  const d=Math.hypot(z,2e-7);
  const h=z>=0?(d+z)/2:2e-14/(d-z);
  return {pH:-Math.log10(h),excess:Math.abs(diff),diff};
}
export function neutralization({stage,status,button,animate,set,control,scene,canvasView}){
  stage.setAttribute("aria-label","左图是中和示意，右图可沿曲线拖动，改变已加体积。");
  const {acid,volume:eq=25,concentration=.1}=scene.input, max=2*eq;
  const stop=animate("观察中和","addedVolume",max,eq/10,{once:true});
  for (const v of [eq-.01,eq,eq+.01])button(v+" mL",()=>{stop();set({addedVolume:v});});
  control("addedVolume",acid?"加入盐酸":"加入氢氧化钠",0,max,.01,"mL");
  const draw=canvasView(stage,(c,w,h,s)=>{
    const v=s.addedVolume,{pH,diff}=ions(v,acid,scene.input),left=w*.53,end=w-18,Y=p=>h-40-p*(h-94)/14,X=ml=>left+(end-left)*ml/max;
    const text=(txt,x,y,color="#1c4550",size=12)=>{
      c.textAlign="center";c.font="600 "+size+"px system-ui";c.fillStyle=color;c.fillText(txt,x,y);
    };
    const line=(x,y,u,z,color,weight=1)=>{c.strokeStyle=color;c.lineWidth=weight;c.beginPath();c.moveTo(x,y);c.lineTo(u,z);c.stroke();};
    const cyan="#0b6c66",red="#ad4929",blue="#2b62a1";
    c.fillStyle="white";c.fillRect(0,0,w,h);
    text((acid?"盐酸":"氢氧化钠")+"　"+Number(v.toFixed(2))+" mL",w*.226,23);
    text("pH　"+pH.toFixed(3),w*.75,23,cyan,15);
    const L=w*.047,R=w*.4,bottom=h-39,top=bottom-(bottom-65)*(eq+v)/(eq+max);
    c.fillStyle="#e6f5fa";c.fillRect(L,top,R-L,bottom-top);
    line(L,52,L,bottom,"#6a8e98",2);line(R,52,R,bottom,"#6a8e98",2);line(L,bottom,R,bottom,"#6a8e98",2);
    const beads=(name,n,col,shift)=>{
      for(let i=0;i<n;i++){
        const x=L+10+((i*79+shift)%(R-L-20)),y=bottom-8-((i*37+shift)%(bottom-top-14));
        c.beginPath();c.arc(x,y,5,0,2*Math.PI);c.fillStyle=col;c.fill();
        text(name,x,y+3,"white",9);
      }
    };
    beads("+",Math.round(acid?12:v*12/eq),"#86a6ae",0);
    beads("−",Math.round(acid?v*12/eq:12),"#85b1a5",10);
    beads(diff>0?"+":"−",Math.round(Math.abs(diff)*12/(eq*concentration)),diff>0?red:blue,28);
    text(diff===0?"恰好中和":(diff>0?"H⁺":"OH⁻")+" 过量",w*.226,h-14,diff===0?cyan:diff>0?red:blue);
    for (const p of [0,7,14]){
      line(left,Y(p),end,Y(p),"#ccdcde");text(String(p),left-12,Y(p)+4);
    }
    for(const ml of [0,eq,max])text(String(ml),X(ml),h-20);
    line(X(eq),Y(0),X(eq),Y(14),"#99b7b5");
    c.strokeStyle=cyan;c.lineWidth=2.2;c.beginPath();
    for(let i=-180;i<=180;i++){
      const ml=eq+eq*(i/180)**3;
      c.lineTo(X(ml),Y(ions(ml,acid,scene.input).pH));
    }
    c.stroke();c.fillStyle="#bd652c";c.beginPath();c.arc(X(v),Y(pH),5.5,0,Math.PI*2);c.fill();
  });
  const canvas=stage.querySelector("canvas");canvas.style.cssText="cursor:ew-resize;touch-action:none";
  function move(e){
    const r=canvas.getBoundingClientRect();
    set({addedVolume:Math.round(max*100*(e.clientX-r.left-.53*r.width)/(.47*r.width-18))/100});
  }
  canvas.onpointerdown=e=>{if(e.clientX<canvas.getBoundingClientRect().left+canvas.clientWidth*.49)return;stop();canvas.setPointerCapture(e.pointerId);move(e);};
  canvas.onpointermove=e=>{if(canvas.hasPointerCapture(e.pointerId))move(e);};
  return {stop,cues:{before:()=>({addedVolume:eq-1}),equal:()=>({addedVolume:eq}),after:()=>({addedVolume:eq+.01})},
    render(s){
      const {pH,excess,diff}=ions(s.addedVolume,acid,scene.input);draw(s);
      status.textContent=(diff===0?"等量点仍有水的自偶电离。":(diff>0?"H⁺":"OH⁻")+" 过量 "+Number(excess.toPrecision(4))+" mmol。")+"红点 H⁺，蓝点 OH⁻，浅色为 Na⁺ 和 Cl⁻。圆点为示意，微量离子未画出，拖右图可改变体积。";
      return {pH,excess};
    }};
}
