import { readingText } from "./reading-text.mjs";
// Lengths inside this lab are centimetres. For a left clamp the standing
// shape is sin(kx). A free end has zero transverse force, hence cos(kL)=0.
const validMode=n=>Number.isInteger(n)&&n>=1&&n<=6;
const halfWaves=(n,freeEnd)=>freeEnd?n-.5:n;
export function relativeAmplitude({probe,harmonic},input={}){
  if(!validMode(harmonic) || !(probe>=0 && probe<=100))return null;
  const value=Math.abs(Math.sin(halfWaves(harmonic,input.freeEnd)*Math.PI*probe/100));
  return value<1e-12?0:value;
}
export function stringModes({tension,lineMass,waveSpeed,span,harmonic,probe},input={}){
  if(!validMode(harmonic)||!(span>0))return null;
  const speed=waveSpeed??Math.sqrt(tension*1000/lineMass);
  const wavelength=2*span/halfWaves(harmonic,input.freeEnd);
  if(!(speed>0&&Number.isFinite(speed)&&Number.isFinite(wavelength)))return null;
  return {pitch:100*speed/wavelength,speed,wavelength,nodes:input.freeEnd?harmonic:harmonic+1,
    ...(input.specified?{antinodes:harmonic}:{}),
    ...(Number.isFinite(probe)?{relative:relativeAmplitude({probe,harmonic},input)}:{})};
}

// Fractions of L, measured from the fixed end. The free end is included
// exactly once in the antinode set and never in the node set.
export function stringPositions(n,freeEnd=false){
  if(!validMode(n))return null;
  const waves=halfWaves(n,freeEnd);
  return {nodes:Array.from({length:freeEnd?n:n+1},(_,i)=>i/waves),
    antinodes:Array.from({length:n},(_,i)=>(i+.5)/waves)};
}
export function displacements(x,n,time,freeEnd=false){
  if(!validMode(n))return null;
  const k=halfWaves(n,freeEnd)*Math.PI*x;
  const right=Math.sin(k-time)/2,left=Math.sin(k+time)/2;
  return [right,left,right+left];
}

export function strings({stage,state,scene,set,canvasView,status,button,control,animate}){
  const d=scene.defaults,input=scene.input??{},free=!!input.freeEnd;
  const sites=n=>stringPositions(n,free);
  const atNode=n=>100*(sites(n).nodes[1]??0);
  const atBelly=n=>100*sites(n).antinodes[0];
  const fixed="左端固定为波节，"+(free?"右端自由为波腹。":"右端固定为波节。");
  stage.setAttribute("aria-label",fixed+"拖动探针观察两列行波的合位移。");
  const colors=["#2861a6","#aa5219","#08695e"];
  const draw=canvasView(stage,(c,w,h,s)=>{
    const n=s.harmonic,x0=24,x1=w-24,span=x1-x0,H=s.parts?h*.28:h*.62;
    const base=s.parts?h*.725:h*.50,amp=H*.48;
    const {nodes,antinodes}=sites(n),wave=halfWaves(n,free);
    const t=2*Math.PI*s.clock,label=(txt,x,y,color,align="left")=>{
      c.fillStyle=color;c.textAlign=align;c.font="600 12px system-ui";c.fillText(txt,x,y);
    };
    function path(fn,color,width=1,dash=[]){
      c.beginPath();c.setLineDash(dash);c.strokeStyle=color;c.lineWidth=width;fn();c.stroke();c.setLineDash([]);
    }
    const X=x0+s.probe*span/100;
    const ys=[h*.17,h*.405,base],parts=displacements(s.probe/100,n,t,free);
    c.fillStyle="#f6fafb";c.fillRect(0,0,w,h);
    c.fillStyle="#ebf6f1";c.fillRect(0,s.parts?h*.55:0,w,h);
    for(const fraction of nodes){
      const x=x0+span*fraction;
      path(()=>{c.moveTo(x,12);c.lineTo(x,h-24);},"#a9c9bd",1,[4,4]);
    }
    for(const side of [-1,1]){
      path(()=>{for(let k=0;k<=360;k++)c.lineTo(x0+span*k/360,base+side*amp*Math.sin(wave*Math.PI*k/360));},"#77af9d",1.2,[4,4]);
    }
    if(input.specified){
      // The end ring can slide vertically without an imposed displacement.
      for(const x of [x0,x1]){
        const travel=x===x1&&free?amp+6:10;
        path(()=>{c.moveTo(x,base-travel);c.lineTo(x,base+travel);},"#527b7b",3);
      }
    }
    path(()=>{c.moveTo(X,15);c.lineTo(X,h-23);},"#99702a",1.4);
    ys.forEach((y,i)=>{
      if(i<2&&!s.parts)return;
      const col=colors[i];
      path(()=>{c.moveTo(x0,y);c.lineTo(x1,y);},"#b1c9ca");
      path(()=>{for(let k=0;k<=360;k++)c.lineTo(x0+span*k/360,y-amp*displacements(k/360,n,t,free)[i]);},col,i===2?3:2);
      c.fillStyle=col;c.beginPath();c.arc(X,y-amp*parts[i],4.6,0,Math.PI*2);c.fill();
      const ty=y-(i===2?amp+5:amp*.55+4);
      label(["向右 →","← 向左","合波"][i],x0,Math.max(13,ty),col);
      label((parts[i]>.005?"+":"")+(Math.abs(parts[i])<.005?0:parts[i]).toFixed(2)+" A",x1,Math.max(13,ty),col,"right");
    });
    for(const fraction of nodes){
      c.beginPath();c.arc(x0+span*fraction,base,3.6,0,Math.PI*2);c.fillStyle="white";c.fill();c.strokeStyle="#08695e";c.lineWidth=2;c.stroke();
    }
    if(input.specified){
      for(const fraction of antinodes){
        const x=x0+span*fraction,y=base-amp*displacements(fraction,n,t,free)[2];
        c.beginPath();c.arc(x,y,4.1,0,Math.PI*2);c.fillStyle="#ad5517";c.fill();c.strokeStyle="white";c.lineWidth=1.4;c.stroke();
      }
      label("固定端",x0,h-7,"#1f6359");
      label(free?"自由端":"固定端",x1,h-7,free?"#974711":"#1f6359","right");
    }else label("○ 波节",x0,h-7,"#1f6359");
    label("探针 "+Number((s.span*s.probe/100).toFixed(2))+" cm",input.specified?w/2:x1,h-7,"#7b4f18",input.specified?"center":"right");
  });
  const canvas=stage.querySelector("canvas");
  canvas.dataset.minHeight="222";
  const reference=stringModes(d,input).pitch;
  const scale=input.specified?reference*2:Math.max(250,reference*2);
  const stop=animate("慢放","clock",1,()=>Math.min(2.5,stringModes(state,input).pitch/scale));
  let list;
  const presets=[];
  // Keep the probe at the same place on the string when comparing modes.
  // Moving to the new node or antinode is a separate deliberate action.
  const compare=n=>({harmonic:n,clock:0});
  if(input.specified){
    list=document.createElement("div");
    list.style.cssText="padding:0 15px 10px;display:flex;gap:4px 20px;flex-wrap:wrap;font-size:13px;font-variant-numeric:tabular-nums";
    const entries=[["#08695e","○ 波节"],["#974711","● 波腹"]];
    for(const [color,title] of entries){
      const e=document.createElement("div");e.style.color=color;e.dataset.label=title;list.append(e);
    }
    stage.append(list);
    for(const n of [1,2])presets.push(button("第"+(n===1?"一":"二")+"振型",()=>{stop();set(compare(n));}));
  }
  const toggle=button("拆开两列波",()=>set({parts:1-state.parts}));
  button("探针到波节",()=>set({probe:atNode(state.harmonic)}));
  button("探针到波腹",()=>set({probe:atBelly(state.harmonic)}));
  control("harmonic",input.specified?"振型序号":"振动阶数",1,6,1,"阶",input.specified?compare:null);
  if(d.waveSpeed!=null)control("waveSpeed","波速",1,2000,.1,"m/s");
  else{
    control("tension","张力",1,200,.1,"N");
    control("lineMass","线密度",.5,15,.01,"g/m");
  }
  control("span","弦长",10,input.specified?1000:150,.1,"cm");
  control("clock","周期进度",0,1,.001);
  control("probe","探针位置",0,100,.01,"%");
  canvas.style.cssText="cursor:ew-resize;touch-action:none";
  const probe=e=>{
    const r=canvas.getBoundingClientRect();
    set({probe:100*(e.clientX-r.left-24)/(r.width-48)});
  };
  canvas.onpointerdown=e=>{canvas.setPointerCapture(e.pointerId);probe(e);};
  canvas.onpointermove=e=>{if(canvas.hasPointerCapture(e.pointerId))probe(e);};
  const modes=Object.fromEntries(Array.from({length:6},(_,i)=>["mode"+(i+1),()=>compare(i+1)]));
  let lastMode=d.harmonic,previousLabel;
  return {stop,cues:{
    ...modes,
    waves:()=>({parts:1,clock:.12}),
    node:()=>({parts:1,clock:.18,probe:atNode(state.harmonic)}),
    harmonics:()=>({harmonic:Math.min(6,d.harmonic+1),clock:0,parts:0}),
    tension:()=>({harmonic:d.harmonic,tension:d.tension,parts:0,clock:0})
  },render(s){
    // Reject an invalid restored mode without silently inventing a fractional
    // eigenfrequency. Other valid fields in the snapshot are still replayed.
    if(!validMode(s.harmonic))set({harmonic:lastMode},false);
    lastMode=s.harmonic;
    draw(s);toggle.textContent=s.parts?"只看合波":"拆开两列波";
    if(list&&previousLabel!==s.span+"|"+s.harmonic){
      previousLabel=s.span+"|"+s.harmonic;
      const {nodes,antinodes}=sites(s.harmonic);
      for(const [i,points] of [nodes,antinodes].entries()){
        const row=list.children[i];
        row.textContent=row.dataset.label+"　"+points.map(f=>readingText(s.span*f/100)).join("、")+" m";
        presets[i].setAttribute("aria-pressed",String(s.harmonic===i+1));
      }
    }
    const v=relativeAmplitude(s,input);
    const tip=(v<1e-7?"探针位于波节，任意时刻合位移都为零。":v>.99999?"探针位于波腹，振幅达到最大值 A。":"此处振幅为 "+Number(v.toFixed(4))+" A。")+
      (input.specified?"从左侧固定端量起，切换振型时探针保持在原处。":" A 表示合波在波腹处的振幅。动画为慢放。");
    if(status.textContent!==tip)status.textContent=tip;
    return stringModes(s,input);
  }};
}
