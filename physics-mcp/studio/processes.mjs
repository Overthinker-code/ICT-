import { readingScript } from "../format.mjs";
import { models } from "../models.mjs";
import { createScenePlayback } from "../../shared/scene-playback.mjs";

const stages={
  gas:[["initial","共同初态"],["process","同体积对比"],["final","末态压强"]],
  piston:[["equilibrium","平衡位置"],["offset","一半位移"],["compare","题设位移"]],
  wave:[["source","初始波形"],["quarter","四分之一周期"],["period","一个周期"]]
};

// Distinguish a quasistatic displacement from a time coordinate. The slider
// and plot share the same domain even when the initial displacement is zero.
export function processDomain(type,p,solution){
  if(type==="wave"){
    const origin=Math.max(0,Math.floor(p.x/p.wavelength-.5))*p.wavelength;
    return {lo:0,hi:solution.end,cues:[0,solution.end/8,solution.end/2],origin};
  }
  if(type==="gas")return {lo:0,hi:1,cues:[0,.5,1]};
  const length=1000*p.volume/p.area;
  const span=Math.max(Math.abs(p.displacement),Math.min(50,.3*length));
  return {lo:Math.max(-span,Math.min(-.5*length,p.displacement)),hi:span,cues:[0,p.displacement/2,p.displacement],length};
}

function mountProcess({type,current,original,fields,metrics,steps},solve){
  const gas=type==="gas",piston=type==="piston",wave=type==="wave";
  const el=id=>document.getElementById(id),apparatus=el("apparatus"),chart=el("chart");
  const form=el("parameters"),bar=el("time"),play=el("play"),speed=el("rate"),selector=el("piston-curve");
  const embedded=typeof parent!=="undefined" && parent!==globalThis;
  if(embedded)el("heading").hidden=true;
  const teal="#087768",blue="#386ca5",amber="#b85b1a",ink="#204448",muted="#526d72";
  const clamp=(v,a,b)=>Math.max(a,Math.min(v,b));
  const fmt=n=>Math.abs(n)<1e-12?"0":readingText(n);
  const short=n=>Math.abs(n)<1e-10?"0":Math.abs(n)>=1e5||Math.abs(n)<1e-3?n.toExponential(1):String(Number(n.toPrecision(4)));
  const put=(node,value)=>{if(node.textContent!==value)node.textContent=value;};
  const valid=(key,value)=>Number.isFinite(value)&&value>=fields[key].min&&value<=fields[key].max;
  const keys=Object.keys(fields),inputs={},outputs={};
  const stageButtons=steps.map(([key,label],i)=>{
    const button=el("cue-"+key);button.onclick=()=>seek(domain.cues[i]);return button;
  });
  let state,solution,domain,value,validForm=true,plotX,apparatusX,redrawPlot,redrawTop;
  let playing=false,reduceMotion=false,reported=0,transition;
  const nowReading=()=>piston?solution.atDisplacement(value):solution.at(value);
  const chartMode=()=>piston?selector.value:wave?selector.value:"isothermal";
  const clock=createScenePlayback(v=>{
    value=transition?v===1?transition.to:transition.from+(transition.to-transition.from)*v:v;
    draw();
    if(performance.now()-reported>240){report();reported=performance.now();}
  },()=>{pause();report();});

  function attrs(node,props){
    for(const [key,v] of Object.entries(props))node.setAttribute(key,v);
    return node;
  }
  function svg(root,tag,props,text){
    const node=attrs(document.createElementNS("http://www.w3.org/2000/svg",tag),props);
    if(text!=null)node.textContent=String(text);
    root.append(node);return node;
  }
  function line(root,x1,y1,x2,y2,stroke,width=1,dash=""){
    return svg(root,"line",{x1,y1,x2,y2,stroke,"stroke-width":width,"stroke-dasharray":dash});
  }
  function label(root,x,y,text,fill=muted,anchor="middle",size=11,weight=500){
    return svg(root,"text",{x,y,fill,"font-size":size,"font-weight":weight,"text-anchor":anchor},text);
  }
  function dot(root,x,y,r,fill,id=""){
    return svg(root,"circle",{cx:x,cy:y,r,fill,...(id&&{id,stroke:"#fff","stroke-width":1.5})});
  }
  function rect(root,x,y,width,height,fill,rx=0){
    return svg(root,"rect",{x,y,width,height,fill,rx});
  }
  function gradient(id,stops,horizontal=false){
    const g=svg(apparatus,"linearGradient",{id,x1:"0%",y1:"0%",x2:horizontal?"100%":"0%",y2:horizontal?"0%":"100%"});
    stops.forEach((color,i)=>svg(g,"stop",{offset:i/(stops.length-1),"stop-color":color}));
    return "url(#"+id+")";
  }
  function pointer(root){
    const arrow=svg(root,"path",{fill:"none","stroke-width":2,"stroke-linejoin":"round","stroke-linecap":"round"});
    return (x,y,angle,length,color)=>attrs(arrow,{stroke:color,transform:"translate("+x+" "+y+") rotate("+angle+")",
      d:length>0?"M0 0H"+length+"l-5 -4m5 4l-5 4":""});
  }
  function measure(root,height){
    const w=Math.max(210,root.clientWidth||556);
    root.replaceChildren();
    attrs(root,{viewBox:"0 0 "+w+" "+height,height});
    return w;
  }

  function waveBench(){
    const width=measure(apparatus,183),left=34,right=width-24,zero=99;
    const {x,wavelength:L,amplitude:A}=state;
    const start=domain.origin,span=2*L;
    const px=n=>left+(n-start)/span*(right-left);
    const py=y=>zero-y/(A||1)*46;
    apparatusX=u=>clamp(start+(u-left)/(right-left)*span,0,fields.x.max);
    label(apparatus,12,18,"观察点 P · "+fmt(x)+" m",amber,"start",12,600);
    label(apparatus,right-32,18,"波向右",teal,"end",11,600);
    pointer(apparatus)(right-25,14,0,30,teal);
    const probeX=px(x);
    for(const a of A?[-A,0,A]:[0]){
      line(apparatus,left,py(a),right,py(a),a?"#dce7ea":"#8fa8ab",1,a?"3 4":"");
      if(!a)label(apparatus,left-7,py(a)+4,"0",muted,"end");
      else label(apparatus,left-7,py(a)+4,a>0?"+A":"−A",muted,"end");
    }
    const count=width<380?2:4;
    for(let i=0;i<=count;i++){
      const n=start+span*i/count,u=px(n);
      line(apparatus,u,50,u,151,"#e9efef");label(apparatus,u,165,short(n));
    }
    label(apparatus,right,179,"x / m",muted,"end");
    const ref=solution.profile(0).map(([u,v])=>px(start+u)+","+py(v)).join(" ");
    svg(apparatus,"polyline",{fill:"none",stroke:"#97a9ac","stroke-dasharray":"4 4",points:ref});
    const trace=svg(apparatus,"polyline",{fill:"none",stroke:teal,"stroke-width":2.2});
    const beads=Array.from({length:25},(_,j)=>dot(apparatus,px(start+span*j/24),zero,width<380?2.6:3.2,teal));
    line(apparatus,probeX,48,probeX,151,amber,1.2,"3 3");
    const probe=dot(apparatus,probeX,zero,6,amber,"probe"),arrow=pointer(apparatus);
    const crest=dot(apparatus,left,py(A),4.5,teal,"crest");
    const velocity=label(apparatus,left,179,"",amber,"start",11);
    const first=px(start+L/4),second=px(start+1.25*L);
    const limit=label(apparatus,(first+second)/2,36,"λ = "+short(L)+" m",teal,"middle",10);
    if(A){
      line(apparatus,first,41,second,41,teal);
      for(const z of [first,second])line(apparatus,z,37,z,45,teal);
    }else put(limit,"振幅为零");
    return m=>{
      const profile=solution.profile(value);
      attrs(trace,{points:profile.map(([u,v])=>px(start+u)+","+py(v)).join(" ")});
      beads.forEach((dot,j)=>attrs(dot,{cy:py(profile[5*j][1])}));
      const y=py(m.displacement),v=m.particleVelocity;
      attrs(probe,{cy:y});
      const peak=px(start+L/4+m.waveSpeed*value);
      attrs(crest,{cx:peak,visibility:A&&peak<=right&&Math.abs(peak-probeX)>10?"visible":"hidden"});
      const fraction=A?Math.abs(v)/(2*Math.PI*A*state.frequency):0;
      const available=v<0?153-y-8:y-45-8;
      arrow(probeX,y+(v<0?8:-8),v<0?90:-90,fraction>1e-8&&available>6?Math.min(available,6+12*fraction):0,amber);
      put(velocity,"P "+(fraction<1e-8?"瞬时静止":v<0?"向下运动":"向上运动"));
    };
  }

  function cylinderBench(){
    const height=gas?184:168,w=measure(apparatus,height);
    const left=17,right=w-34,span=right-left;
    const steel=gradient("steel",["#7a9699","#cfdcdd","#fcfefe","#91a7aa","#577378"]);
    const head=gradient("face",["#486468","#aabebf","#f4fafa","#7e9698","#455e63"],true);
    const tint=gradient("tint",["#e1f1f0","#f3faf9","#e6f3f1"]);
    const warm=gradient("warm",["#f4e4d2","#fff9ef","#f7ebdf"]);
    const cold=gradient("cold",["#daeaf6","#f6faff","#e2eff8"]);
    const maximum=gas?Math.max(1,state.ratio):1+domain.hi/domain.length;
    const scale=span/maximum,zero=left+scale;
    const lengthScale=piston?domain.length:1;
    const atStep=n=>gas?1+(state.ratio-1)*n:1+n/lengthScale;
    apparatusX=x=>gas?(state.ratio===1?value:(x-zero)/(scale*(state.ratio-1))):(x-zero)*lengthScale/scale;
    const bounce=n=>1-Math.abs(((n%2)+2)%2-1);
    const rows=gas?[{y:37,h:48,iso:true},{y:125,h:48,iso:false}]:[{y:56,h:81,iso:false}];
    const groups=rows.map(({y,h,iso},index)=>{
      const color=iso?teal:gas?amber:teal;
      const name=gas?iso?"等温":"绝热":"绝热气缸";
      label(apparatus,left,y-(gas?13:36),name,color,"start",13,650);
      const live=label(apparatus,w-13,y-(gas?13:36),"",ink,"end",w<360?11:12,550);
      const box=rect(apparatus,left,y,span,h,"#f7f9fa",3);
      attrs(box,{stroke:"#d2dfe0"});
      const fill=rect(apparatus,left,y,scale,h,tint,2);
      const radius=gas?2.4:3;
      const molecules=Array.from({length:gas?20:32},(_,i)=>{
        const phase=i*2.39996;
        return {spot:dot(apparatus,0,0,radius,color),a:Math.cos(phase),b:Math.sin(phase),
          x:(i+.5)*.61803399,y:(i+.2)*.41421356};
      });
      const cy=y+h/2;
      const shaft=rect(apparatus,zero,cy-4,10,8,steel,2);
      rect(apparatus,left-4,y-4,span+8,5,steel,1);
      rect(apparatus,left-4,y+h-1,span+8,5,steel,1);
      rect(apparatus,left-4,y-4,5,h+8,"#667e83",1);
      line(apparatus,zero,y-7,zero,y+h+7,"#81989b",1.2,"3 3");
      const plunger=svg(apparatus,"g",{id:"piston-"+index});
      rect(plunger,-5,y+1,10,h-2,head,2);
      for(const dy of [5,h-8])rect(plunger,-5.5,y+dy,11,3,"#3b545a",1);
      rect(plunger,-13,y,26,h,"transparent").setAttribute("class","handle");
      if(piston){
        label(apparatus,clamp(zero,36,w-36),158,"平衡位置",muted,"middle",11);
        label(apparatus,left,39,"净力",muted,"start",11);
      }
      const force=piston?pointer(apparatus):null;
      return m=>{
        const ratio=atStep(value),edge=left+scale*ratio;
        const T=iso?1:ratio**(1-state.gamma);
        const text=gas?(iso?"T / T₀ = 1":"T / T₀ = "+short(T))+"   ·   "+fmt((iso?m.isothermal:m.adiabatic)/1000)+" kPa":
          "ΔV / V₀ = "+fmt(m.relativeVolume)+"%";
        put(live,text);
        const fluid=iso?teal:T>1.001?amber:T<.999?blue:teal;
        attrs(fill,{width:Math.max(0,edge-left),fill:fluid===amber?warm:fluid===blue?cold:tint});
        attrs(shaft,{x:edge,width:w-11-edge});attrs(plunger,{transform:"translate("+edge+" 0)"});
        if(force){
          const f=m.force,x=clamp(edge,85,w-45);
          force(x,36,f<0?180:0,f===0?0:9+27*Math.tanh(Math.abs(m.relativeVolume)/15),amber);
        }
        // In normalized cylinder coordinates, the collision rate varies as
        // sqrt(T) / V. Integrate it so changing direction does not jump particles.
        const u=ratio-1;
        const integral=e=>Math.abs(u)<1e-9?1:e===0?Math.log1p(u)/u:Math.expm1(e*Math.log1p(u))/(e*u);
        const exponent=iso?0:(1-state.gamma)/2;
        const elapsed=reduceMotion?0:gas?value:value/(domain.hi-domain.lo);
        const dx=elapsed*integral(exponent)*240/scale,dy=elapsed*integral(exponent+1)*240/h;
        molecules.forEach(({spot,a,b,x,y:y0})=>{
          const size=Math.min(radius,Math.max(0,(edge-left-8)/8));
          attrs(spot,{cx:left+size+2+Math.max(0,edge-left-2*size-8)*bounce(x+dx*a),
            cy:y+size+2+(h-2*size-4)*bounce(y0+dy*b),fill:fluid,r:size});
        });
      };
    });
    return m=>groups.forEach(update=>update(m));
  }

  function graph(){
    const w=measure(chart,147),left=w<365?45:56,right=w-29,top=34,bottom=122;
    const k=chartMode(),pressure=piston&&k==="pressure";
    const series=gas?[["isothermal","等温",teal],["adiabatic","绝热",amber]]:
      pressure?[["pressure","压强",teal]]:piston?[["force","精确",teal],["linear","线性",amber]]:[[k,"观察点 P",amber]];
    const heading=gas||pressure?"压强 / kPa":piston?"回复力 / N":k==="particleVelocity"?"质点速度 / (m/s)":"质点位移 / m";
    const display=(m,k)=>m[k]/(gas||pressure?1000:1);
    const xValue=(n,m)=>gas?1000*m.volume:n;
    const all=Array.from({length:161},(_,i)=>{
      const n=domain.lo+(domain.hi-domain.lo)*i/160;
      return [n,piston?solution.atDisplacement(n):solution.at(n)];
    });
    const start=xValue(domain.lo,all[0][1]),end=xValue(domain.hi,all.at(-1)[1]);
    let xmin=Math.min(start,end),xmax=Math.max(start,end);
    if(xmin===xmax){xmin*=.8;xmax*=1.2;}
    const values=all.flatMap(([,m])=>series.map(([key])=>display(m,key)));
    let ymin=Math.min(...values),ymax=Math.max(...values);
    if(wave){
      const reach=(state.amplitude||1)*(k==="particleVelocity"?2*Math.PI*state.frequency:1);
      ymin=-reach;ymax=reach;
    }
    const pad=(ymax-ymin||Math.abs(ymax)||1)*.07;
    ymin-=pad;ymax+=pad;
    const px=x=>left+(x-xmin)/(xmax-xmin)*(right-left);
    const py=y=>bottom-(y-ymin)/(ymax-ymin)*(bottom-top);
    plotX=u=>start===end?value:domain.lo+(domain.hi-domain.lo)*(u-px(start))/(px(end)-px(start));
    label(chart,10,17,heading,ink,"start",12,600);
    series.forEach(([,name,color],i)=>{
      const x=w-(series.length-i)*62;
      line(chart,x,13,x+16,13,color,2,i?"5 4":"");
      label(chart,x+20,17,name,color,"start",11,600);
    });
    const ticks=w<370?2:4;
    for(let i=0;i<=ticks;i++){
      const x=xmin+(xmax-xmin)*i/ticks;
      line(chart,px(x),top,px(x),bottom,"#e6eded");label(chart,px(x),bottom+15,short(x));
    }
    const ys=wave?[ymin+pad,0,ymax-pad]:[...new Set([Math.min(...values),Math.max(...values),ymin<0&&ymax>0?0:(ymin+ymax)/2])];
    const visible=[];
    for(const y of ys){
      line(chart,left,py(y),right,py(y),y===0?"#91a9a9":"#e6eded");
      if(visible.every(v=>Math.abs(py(v)-py(y))>13)){
        label(chart,left-6,py(y)+4,short(y),muted,"end",10);visible.push(y);
      }
    }
    line(chart,left,top,left,bottom,"#829c9d");
    line(chart,left,bottom,right,bottom,"#829c9d");
    label(chart,w-2,bottom-5,gas?"V/L":wave?"t/s":"x/cm",muted,"end",10);
    if(piston)line(chart,px(0),top,px(0),bottom,"#819996",1,"3 3");
    for(const [i,[key,,color]] of series.entries()){
      svg(chart,"polyline",{points:all.map(([u,m])=>px(xValue(u,m))+","+py(display(m,key))).join(" "),fill:"none",
        stroke:color,"stroke-width":i?1.8:2.2,"stroke-linejoin":"round","stroke-dasharray":i?"5 4":""});
    }
    const guide=line(chart,left,top,left,bottom,"#344f53",1.2);
    const points=series.map(([key,,color],i)=>dot(chart,0,0,i?3.5:5.4,color,"reading-"+key));
    return m=>{
      const x=px(xValue(value,m));
      attrs(guide,{x1:x,x2:x});
      points.forEach((point,i)=>attrs(point,{cx:x,cy:py(display(m,series[i][0]))}));
    };
  }

  function draw(){
    const m=nowReading();
    redrawTop(m);redrawPlot(m);
    bar.value=value;
    const display=gas?fmt(100*value)+"%":fmt(value)+(piston?" cm":" s");
    put(el("clock"),display);
    attrs(chart,{"aria-valuenow":value,"aria-valuetext":display});
    attrs(apparatus,{"aria-valuenow":wave?state.x:value,"aria-valuetext":wave?fmt(state.x)+" m":display});
    stageButtons.forEach((button,i)=>button.setAttribute("aria-pressed",String(Math.abs(domain.cues[i]-value)<1e-12)));
    for(const [key,output] of Object.entries(outputs)){
      const n=m[key];
      put(output,fmt(key==="pressure"||key==="adiabatic"||key==="isothermal"?n/1000:gas&&key==="volume"?n*1000:n));
    }
    if(piston&&document.activeElement!==inputs.displacement)inputs.displacement.value=value;
    if(wave){
      put(el("guide"),"波长 "+fmt(state.wavelength)+" m，周期 "+fmt(1/state.frequency)+" s。拖动 P 改位置，拖下图回看。");
    }else if(piston){
      put(el("guide"),value===0?"净力为零。向左压缩或向右拉伸，比较精确值和线性近似。":
        (value<0?"压缩，净力向右。":"膨胀，净力向左。")+"拖动活塞或图线，观察力怎样指向平衡位置。");
    }else{
      put(el("guide"),state.ratio===1?"末体积等于初体积。调整体积比，观察两条曲线的差异。":
        (state.ratio>1?"膨胀时绝热气体降温。":"压缩时绝热气体升温。")+"拖动任一活塞，同步比较两条过程线。");
    }
  }
  function layout(){
    if(!validForm)return;
    redrawTop=wave?waveBench():cylinderBench();
    redrawPlot=graph();draw();
  }
  function report(){
    if(!embedded)return;
    const p={...state,...(piston&&{displacement:value})};
    const time=piston?0:value;
    parent.postMessage({type:"learning:config",valid:validForm,values:{...p,fontSize:Number(el("size").value)||15},
      measurements:validForm?{...nowReading(),t:time}:{},trackState:{time,graph:"curve",metric:chartMode(),speed:speed.value}},"*");
  }
  function pause(){
    clock.stop();playing=false;transition=null;
    put(play,"播放");
  }
  function seek(next){
    if(!validForm)return;
    pause();value=clamp(next,domain.lo,domain.hi);draw();report();
  }
  function follow(next,automatic){
    if(!automatic||reduceMotion||value===next){seek(next);return;}
    pause();playing=true;put(play,"暂停");
    transition={from:value,to:next};
    clock.start(0,[{from:0,to:1,duration:850,ease:true}],()=>1);
  }
  function invalid(msg){
    pause();validForm=false;put(el("status"),msg);
    for(const item of [play,el("step"),bar,...stageButtons])item.disabled=true;
    el("panels").hidden=true;el("readings").hidden=true;
    report();
  }
  function setup(next,position,notify=true){
    pause();
    try{
      const model=solve(next);
      domain=processDomain(type,next,model);
      // A saved measurement records the instantaneous piston coordinate. Keep
      // the lesson's endpoint when restoring a reading from midway through it.
      if(piston&&keys.every(k=>k==="displacement"||current[k]===next[k])){
        const base=processDomain(type,current,model);
        domain.lo=Math.min(base.lo,domain.lo);domain.hi=Math.max(base.hi,domain.hi);
        domain.cues=base.cues;
      }
      state={...next};solution=model;
    }catch(error){invalid(error.message);return;}
    validForm=true;put(el("status"),"");
    el("panels").hidden=false;el("readings").hidden=false;
    value=clamp(position??(piston?state.displacement:0),domain.lo,domain.hi);
    bar.min=domain.lo;bar.max=domain.hi;
    for(const item of [play,el("step"),bar,...stageButtons])item.disabled=false;
    for(const key of keys)if(document.activeElement!==inputs[key])inputs[key].value=state[key];
    attrs(chart,{"aria-valuemin":domain.lo,"aria-valuemax":domain.hi});
    attrs(apparatus,{"aria-valuemin":wave?0:domain.lo,"aria-valuemax":wave?fields.x.max:domain.hi});
    layout();if(notify)report();
  }
  function edit(){
    const next={};
    for(const key of keys){
      const f=fields[key],input=inputs[key];
      const n=validForm&&input!==document.activeElement&&piston&&key==="displacement"?value:
        validForm&&input!==document.activeElement&&wave&&key==="x"?state.x:input.valueAsNumber;
      if(!valid(key,n)){invalid("请将"+f.label+"设在 "+f.min+" 至 "+f.max+" 之间。");return;}
      next[key]=n;
    }
    setup(next);
  }
  for(const [key,{label,unit,min,max}] of Object.entries(fields)){
    const item=document.createElement("label"),input=document.createElement("input");
    item.textContent=label+(unit?" / "+unit:"");
    Object.assign(input,{type:"number",name:key,min,max,step:"any",value:current[key]});
    input.oninput=edit;item.append(input);form.append(item);inputs[key]=input;
  }
  form.onsubmit=e=>e.preventDefault();
  for(const [key,{label,unit}] of Object.entries(metrics)){
    const box=document.createElement("div"),dt=document.createElement("dt"),dd=document.createElement("dd");
    dt.textContent=label+" / "+(unit==="Pa"?"kPa":gas&&key==="volume"?"L":unit);
    dd.id="value-"+key;outputs[key]=dd;
    box.append(dt);box.append(dd);el("readings").append(box);
  }
  function changeProbe(x){
    if(!validForm)return;
    pause();
    const next=clamp(x,0,fields.x.max);
    state.x=next;solution=solve(state);inputs.x.value=next;
    if(next<domain.origin||next>domain.origin+2*state.wavelength)domain=processDomain(type,state,solution);
    layout();report();
  }
  function drag(root,bench){
    let start=null;
    function move(event){
      if(!validForm)return;
      const bounds=root.getBoundingClientRect();
      const px=event.clientX-bounds.left;
      const next=bench?apparatusX(px):plotX(px);
      if(bench&&wave){
        const quarter=state.wavelength/4,snap=Math.round(next/quarter)*quarter;
        changeProbe(Math.abs(next-snap)<state.wavelength*7/bounds.width?snap:next);
      }else {
        const snap=domain.cues.find(u=>Math.abs(u-next)<(domain.hi-domain.lo)*4/bounds.width);
        seek(snap??next);
      }
    }
    root.onpointerdown=e=>{
      if(!validForm||e.button!==0||start!==null)return;
      start=e.pointerId;root.setPointerCapture(start);move(e);
    };
    root.onpointermove=e=>{if(e.pointerId===start)move(e);};
    root.onpointerup=root.onpointercancel=root.onlostpointercapture=()=>{start=null;};
    root.onkeydown=e=>{
      const isProbe=bench&&wave;
      const n=isProbe?state.x:value,lo=isProbe?0:domain.lo,hi=isProbe?fields.x.max:domain.hi;
      const increment=isProbe?state.wavelength/40:(hi-lo)/80;
      const targets={ArrowLeft:n-increment,ArrowRight:n+increment,Home:lo,End:hi};
      if(!Object.hasOwn(targets,e.key))return;
      e.preventDefault();if(isProbe)changeProbe(targets[e.key]);else seek(targets[e.key]);
    };
  }
  drag(apparatus,true);drag(chart,false);
  play.onclick=()=>{
    if(!validForm)return;
    if(playing){pause();report();return;}
    if(value>=domain.hi)value=domain.lo;
    playing=true;put(play,"暂停");draw();
    clock.start(value,[{from:domain.lo,to:domain.hi,duration:wave?7200:5600}],()=>Number(speed.value)||1);
  };
  el("step").onclick=()=>seek(value>=domain.hi?domain.lo:value+(domain.hi-domain.lo)/80);
  el("reset").onclick=()=>setup(original);
  bar.oninput=()=>seek(bar.valueAsNumber);
  selector.onchange=()=>{layout();report();};
  const resize=n=>{
    el("size").value=n;
    if(document.documentElement)document.documentElement.style.fontSize=n+"px";
  };
  el("size").oninput=()=>{resize(el("size").valueAsNumber);report();};
  document.addEventListener?.("visibilitychange",()=>{if(document.hidden){pause();report();}});
  addEventListener("message",event=>{
    if(!embedded||event.source!==parent)return;
    const d=event.data;
    if(d?.type==="learning:pause-demo"){pause();report();}
    if(d?.type==="learning:init"){
      const p={...current};
      for(const key of keys)if(valid(key,d.values?.[key]))p[key]=d.values[key];
      const f=d.values?.fontSize;
      if(Number.isInteger(f)&&f>=12&&f<=22)resize(f);
      if(["0.25","0.5","1","2"].includes(d.view?.speed))speed.value=d.view.speed;
      if((wave&&["displacement","particleVelocity"].includes(d.view?.metric))||
          (piston&&["pressure","force"].includes(d.view?.metric)))selector.value=d.view.metric;
      reduceMotion=!!d.reduceMotion;
      setup(p,!piston&&Number.isFinite(d.view?.time)?d.view.time:undefined);
    }
    if(d?.type==="learning:cue"&&Array.isArray(d.actions)){
      const i=steps.findIndex(([key])=>d.actions.some(a=>a.kind==="plot"&&a.key===key));
      const applied=i>=0&&validForm;
      if(applied){
        if(piston&&i===2){selector.value="force";redrawPlot=graph();}
        follow(domain.cues[i],d.automatic);
      }
      parent.postMessage({type:"learning:cue-result",ticket:d.ticket,applied:applied||!d.actions.length},"*");
    }
  });
  setup(current,undefined,false);
  if(typeof ResizeObserver!=="undefined")new ResizeObserver(layout).observe(apparatus);
}

const style=`
:root{font:15px/1.48 system-ui,"PingFang SC",sans-serif;color:#1c383c;--line:#dce7e6;--teal:#087768;--quiet:#53686e;color-scheme:light}
*{box-sizing:border-box}body{margin:0;background:white}[hidden]{display:none!important}main{max-width:880px;margin:auto;padding:8px 13px 14px}
h1{font-size:1.08rem;margin:4px 0 8px}p{margin:0}
button,input,select{font:inherit;min-width:0;color:inherit;accent-color:var(--teal)}
button,select,input[type=number]{border:1px solid var(--line);padding:5px 9px;border-radius:8px;background:white;min-height:30px}
button,select,input[type=range],summary{cursor:pointer}
button:hover,button[aria-pressed=true]{background:#e6f4f0;border-color:#beded6;color:#06594f}
button:disabled{opacity:.55;cursor:default}
:focus-visible{outline:2px solid var(--teal);outline-offset:2px}
svg{display:block;width:100%;background:white;touch-action:none;user-select:none;cursor:crosshair;font-variant-numeric:tabular-nums}
#apparatus,.handle{cursor:grab}svg:active,.handle:active{cursor:grabbing}
#panels{border:1px solid var(--line);border-radius:12px}
#apparatus{border-radius:12px 12px 0 0}
#chart{border-radius:0 0 12px 12px;box-shadow:0 -1px var(--line)}
#readings{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));row-gap:9px;margin:9px 0 8px;border-bottom:1px solid var(--line);padding-bottom:9px}
#readings.five{grid-template-columns:repeat(5,minmax(0,1fr))}
#readings div{padding:0 7px;border-left:1px solid var(--line)}
#readings div:first-child{border:none}dt{color:var(--quiet);font-size:.71rem}
dd{font-weight:650;font-size:1rem;line-height:1.25;margin:3px 0 0;color:var(--teal);font-variant-numeric:tabular-nums;overflow-wrap:anywhere}
#events,nav,.row{display:flex;align-items:center;flex-wrap:wrap;gap:6px;font-size:.8rem;margin:8px 0}
#events button{flex:1 0 auto;font-size:.77rem;padding-inline:6px}
#play{background:var(--teal);color:white;border-color:var(--teal);padding-inline:15px}
#reset{margin-left:auto}.row{background:#f3f7f7;border-radius:9px;padding:6px 9px}.row input{flex:1;width:45px}
output{min-width:6ch;text-align:right;font-variant-numeric:tabular-nums}
details,footer,#guide,#status{font-size:.77rem;color:var(--quiet);margin-top:6px}
#status{color:#9b491c}#guide{color:#315455}
form{display:grid;grid-template-columns:repeat(auto-fit,minmax(122px,1fr));gap:8px;margin:8px 0}
form label{display:grid;gap:4px}form input{width:100%}
@media(max-width:535px){#readings.five{grid-template-columns:repeat(3,minmax(0,1fr))}#readings.five div:nth-child(4){border:0}#reset{margin-left:0}}
@media(max-width:390px){main{padding:4px 8px 12px}button,select{padding:5px 6px}#readings div{padding:0 4px}#events button{font-size:.72rem}dd{font-size:.92rem}}
`;

export function renderProcess(scene){
  const type=scene.type;
  if(!Object.hasOwn(stages,type))throw Error("无对应过程模型");
  const {fields,metrics,title,solve,assumption}=models[type];
  const current=scene.parameters,original=scene.original?.parameters??current,steps=stages[type];
  const json=JSON.stringify({type,current,original,steps,fields,metrics}).replaceAll("<","\\u003c");
  const gas=type==="gas",piston=type==="piston";
  const curve=piston?'<option value="force">回复力对比</option><option value="pressure">气体压强</option>':
    '<option value="displacement">质点位移</option><option value="particleVelocity">质点速度</option>';
  const note=gas?"分子仅示意热运动，色调表示相对初温的变化。":piston?"播放时扫描不同位移，不代表自由振动。":"灰色虚线为初始波形。播放以教学速度演示，时间按题设计。";
  return `<!doctype html><html lang="zh-CN" data-paper-canvas data-process="${type}"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><style>${style}</style><main>
<header id="heading"><h1>${title}</h1></header>
<div id="panels"><svg role="slider" tabindex="0" id="apparatus" aria-label="${gas?"拖动任一活塞改变两缸体积":piston?"拖动活塞改变位移":"拖动观察点 P 改变横坐标"}"></svg>
<svg role="slider" tabindex="0" id="chart" aria-label="${gas?"沿压强和体积曲线回看":piston?"沿图线读出不同位移下的力或压强":"沿振动图查看不同时间的质点运动"}"></svg></div>
<p role="status" id="status"></p><dl id="readings" class="${piston?"five":""}" aria-label="实验读数"></dl>
<div id="events">${steps.map(([id,name])=>'<button id="cue-'+id+'">'+name+'</button>').join("")}</div>
<nav><button id="play">播放</button><button id="step">单步</button>
<select id="rate" aria-label="演示速度"><option value="0.25">0.25×</option><option value="0.5">0.5×</option><option value="1" selected>1×</option><option value="2">2×</option></select>
<select id="piston-curve" aria-label="选择曲线" ${gas?"hidden":""}>${curve}</select><button id="reset">恢复题设</button></nav>
<label class="row">${gas?"过程进度":piston?"活塞位移":"实验时间"}<input type="range" step="any" value="0" id="time"><output id="clock"></output></label>
<p id="guide"></p>
<details><summary>更改题设参数</summary><form id="parameters"></form>
<label class="row">画布字号<input type="range" id="size" min="12" max="22" value="15"></label></details>
<footer>${assumption}${note}</footer></main>
<script>${readingScript}${processDomain}\n${createScenePlayback}\n(${mountProcess})(${json},({${solve}}).solve);</script></html>`;
}
