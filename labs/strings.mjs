export function stringModes({tension,lineMass,span,harmonic}){
  const speed=Math.sqrt(tension*1000/lineMass),wavelength=2*span/harmonic;
  return {pitch:100*speed/wavelength,speed,wavelength,nodes:harmonic+1};
}
export function displacements(x,n,time){
  const k=n*Math.PI*x;
  const right=Math.sin(k-time)/2,left=Math.sin(k+time)/2;
  return [right,left,right+left];
}

export function strings({stage,state,scene,set,canvasView,status,button,control,animate}){
  const d=scene.defaults;
  stage.setAttribute("aria-label","上下两列行波与它们的合波。拖动探针观察位移如何相加。");
  const colors=["#2861a6","#aa5219","#08695e"];
  const draw=canvasView(stage,(c,w,h,s)=>{
    const n=Math.round(s.harmonic),x0=24,x1=w-24,span=x1-x0,H=s.parts?h*.30:h*.68;
    const base=s.parts?h*.735:h*.51,amp=H*.48;
    const t=2*Math.PI*s.clock,label=(txt,x,y,color,align="left")=>{
      c.fillStyle=color;c.textAlign=align;c.font="600 12px system-ui";c.fillText(txt,x,y);
    };
    function path(fn,color,width=1,dash=[]){
      c.beginPath(); c.setLineDash(dash);c.strokeStyle=color;c.lineWidth=width;fn();c.stroke();c.setLineDash([]);
    }
    const X=x0+s.probe*span/100;
    const ys=[h*.162,h*.395,base],parts=displacements(s.probe/100,n,t);
    c.fillStyle="#f6fafb";c.fillRect(0,0,w,h);
    c.fillStyle="#ebf6f1";c.fillRect(0,s.parts?h*.55:0,w,h);
    for(let i=0;i<=n;i++){
      const x=x0+span*i/n;
      path(()=>{c.moveTo(x,12);c.lineTo(x,h-18);},"#a9c9bd",1,[4,4]);
    }
    for(const side of [-1,1]){
      path(()=>{for(let k=0;k<=360;k++)c.lineTo(x0+span*k/360,base+side*amp*Math.sin(n*Math.PI*k/360));},"#77af9d",1.2,[4,4]);
    }
    path(()=>{c.moveTo(X,15);c.lineTo(X,h-18);},"#99702a",1.4);
    ys.forEach((y,i)=>{
      if(i<2&&!s.parts)return;
      const col=colors[i];
      path(()=>{c.moveTo(x0,y);c.lineTo(x1,y);},"#b1c9ca");
      path(()=>{for(let k=0;k<=360;k++)c.lineTo(x0+span*k/360,y-amp*displacements(k/360,n,t)[i]);},col,i===2?3:2);
      c.fillStyle=col;c.beginPath();c.arc(X,y-amp*parts[i],4.6,0,Math.PI*2);c.fill();
      const ty=y-(i===2?amp+4:amp*.55+4);
      label(["向右 →","← 向左","合波"][i],x0,Math.max(13,ty),col);
      label((parts[i]>.005?"+":"")+(Math.abs(parts[i])<.005?0:parts[i]).toFixed(2)+" A",x1,Math.max(13,ty),col,"right");
    });
    for(let i=0;i<=n;i++){
      c.beginPath();c.arc(x0+span*i/n,base,3.4,0,Math.PI*2);c.fillStyle="white";c.fill();c.strokeStyle="#08695e";c.lineWidth=2;c.stroke();
    }
    label("○ 波节",x0,h-7,"#1f6359");label("探针 "+Number((s.span*s.probe/100).toFixed(2))+" cm",x1,h-7,"#7b4f18","right");
  });
  const canvas=stage.querySelector("canvas");
  const stop=animate("慢放","clock",1,()=>stringModes(state).pitch/Math.max(250,stringModes(d).pitch*2));
  const toggle=button("拆开两列波",()=>set({parts:1-state.parts}));
  button("探针到波节",()=>set({probe:state.harmonic===1?0:100/state.harmonic}));
  button("探针到波腹",()=>set({probe:50/state.harmonic}));
  control("harmonic","振动阶数",1,6,1,"阶");
  control("tension","张力",1,200,.1,"N");
  control("span","弦长",10,150,.1,"cm");
  control("lineMass","线密度",.5,15,.01,"g/m");
  control("clock","周期进度",0,1,.001);
  control("probe","探针位置",0,100,.01,"%");
  canvas.style.cssText="cursor:ew-resize;touch-action:none";
  const probe=e=>{
    const r=canvas.getBoundingClientRect();
    set({probe:100*(e.clientX-r.left-24)/(r.width-48)});
  };
  canvas.onpointerdown=e=>{canvas.setPointerCapture(e.pointerId);probe(e);};
  canvas.onpointermove=e=>{if(canvas.hasPointerCapture(e.pointerId))probe(e);};
  return {stop,cues:{
    waves:()=>({parts:1,clock:.12}),
    node:()=>({parts:1,clock:.18,probe:state.harmonic===1?0:100/state.harmonic}),
    harmonics:()=>({harmonic:Math.min(6,d.harmonic+1),clock:0,parts:0}),
    tension:()=>({harmonic:d.harmonic,tension:d.tension,parts:0,clock:0})
  },render(s){
    draw(s);toggle.textContent=s.parts?"只看合波":"拆开两列波";
    const v=Math.abs(Math.sin(s.harmonic*Math.PI*s.probe/100));
    status.textContent=(v<1e-7?"探针位于波节，任意时刻合位移都为零。":v>.99999?"探针位于波腹，振幅达到最大值 A。":"此处的振幅为 "+Number(v.toFixed(4))+" A。")+" A 表示合波在波腹处的振幅。动画为慢放。";
    return stringModes(s);
  }};
}
