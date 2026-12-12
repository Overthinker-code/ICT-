import { models } from "../models.mjs";
import { createScenePlayback } from "../../shared/scene-playback.mjs";

// The paper embed runs offline. The solver passed below is the exact one used
// by physics_build so probes, the graph, and recorded values share its limits.
function mountRays({type,current,original,fields},solve,playback) {
  const el=id=>document.getElementById(id);
  const polar=type==="polarization", chart=el("chart"),graph=el("curve");
  const live=typeof parent!=="undefined"&&parent!==globalThis;
  if(live)el("heading").hidden=true;
  const rad=Math.PI/180,clamp=(n,a,b)=>Math.max(a,Math.min(n,b));
  const valid=(key,n)=>Number.isFinite(n)&&n>=fields[key].min&&n<=fields[key].max;
  const pretty=n=>String(!n?0:Math.abs(n)<.01?Number(n.toPrecision(3)):Number(n.toFixed(2)));
  const degrees=n=>pretty(n)+"°";
  const text=(id,value)=>{if(el(id).textContent!==value)el(id).textContent=value;};
  const gold="#ffd185",mint="#72efdb",pale="#d5e4ef",ink="#073e3c";
  const keys=Object.keys(fields);
  const maxAngle=fields.angle.max;
  let p={...current},reading,solution,validForm=true,focus="",lastReport=0;
  let cx,cy,r,w,h,plotW,plotH,curveKey,benchKey,motion=0;
  const stage=group(chart),light=group(chart),axes=group(graph),marker=group(graph);
  const left=41,right=19;
  const cues=polar?["axis","projection","intensity"]:["incidence","snell","critical"];
  function node(root,tag,attrs,caption){
    const n=document.createElementNS("http://www.w3.org/2000/svg",tag);
    for(const [k,v] of Object.entries(attrs))n.setAttribute(k,String(v));
    if(caption!==undefined)n.textContent=String(caption);
    root.append(n);return n;
  }
  function group(root,attrs={}){return node(root,"g",attrs);}
  function line(root,x,y,u,v,stroke,width=1,attrs={}){
    return node(root,"line",{x1:x,y1:y,x2:u,y2:v,stroke,"stroke-width":width,"stroke-linecap":"round",...attrs});
  }
  function circle(root,x,y,r,fill,attrs={}){
    return node(root,"circle",{cx:x,cy:y,r,fill,...attrs});
  }
  function rect(root,x,y,width,height,fill,rx=0,attrs={}){
    return node(root,"rect",{x,y,width,height,fill,rx,...attrs});
  }
  function path(root,d,stroke,width=1,attrs={}){
    return node(root,"path",{d,fill:"none",stroke,"stroke-width":width,"stroke-linejoin":"round","stroke-linecap":"round",...attrs});
  }
  function label(root,x,y,caption,fill=pale,anchor="middle",size=12,weight=500){
    return node(root,"text",{x,y,fill,"text-anchor":anchor,"font-size":size,"font-weight":weight},caption);
  }
  function arrow(root,x,y,dir,fill,size=6){
    const u=Math.cos(dir),v=Math.sin(dir);
    path(root,"M"+(x+size*u)+" "+(y+size*v)+"l"+(-size*(1.6*u-.7*v))+" "+(-size*(1.6*v+.7*u))+"l"+(-1.4*size*v)+" "+(1.4*size*u)+"Z","none",0,{fill});
  }
  // Degrees are clockwise from the upward normal. Use one pixel scale on both axes.
  function pt(deg,radius){return [cx+radius*Math.sin(deg*rad),cy-radius*Math.cos(deg*rad)];}
  function arc(root,a,b,radius,color,width){
    if(Math.abs(b-a)<.02)return;
    const d="M"+pt(a,radius).join(" ")+"A"+radius+" "+radius+" 0 "+(Math.abs(b-a)>180?1:0)+" "+(b>a?1:0)+" "+pt(b,radius).join(" ");
    path(root,d,color,width);
  }
  function bench(){
    const key=[w,h,focus].join();
    if(benchKey===key)return;
    benchKey=key;stage.replaceChildren();
    rect(stage,0,0,w,h,"url(#air)");
    if(!polar){
      rect(stage,0,cy,w,h-cy,"url(#glass)");
      line(stage,0,cy,w,cy,"#c1eff3",1.2,{"stroke-opacity":.65});
      line(stage,0,cy+3,w,cy+3,"#ceeaff",.6,{"stroke-opacity":.3});
      line(stage,cx,6,cx,h-6,"#b5cfd8",1,{"stroke-dasharray":"4 5"});
    }else{
      circle(stage,cx,cy,r+5,"#0b1825",{stroke:"#64818e","stroke-width":.8});
      circle(stage,cx,cy,r+1,"url(#rim)");
      circle(stage,cx,cy,r-5,"#173545",{stroke:"#162c38","stroke-width":2});
      circle(stage,cx,cy,r-17,"url(#filter)",{stroke:"#8db9c5","stroke-width":1.5});
    }
    let ticks="",major="";
    for(let d=0;d<360;d+=polar?5:2){
      if(!polar&&d>90&&d<180)continue;
      const outer=polar?r-7:r+3;
      const stroke="M"+pt(d,outer).join(" ")+"L"+pt(d,outer-(d%30===0?8:d%10===0?5:2)).join(" ");
      if(d%30===0)major+=stroke;else ticks+=stroke;
    }
    path(stage,ticks,"#cae3ee",.7,{opacity:.46});
    path(stage,major,"#e6f6fc",1.3,{opacity:.85});
    if(polar){
      label(stage,cx,15,"0°",pale,"middle",11);
      label(stage,cx,h-8,"180°",pale,"middle",11);
    }else{
      arc(stage,-90,90,r+3,"#c5d9e64d",.8);
      arc(stage,90,180,r+3,"#c5d9e64d",.8);
      label(stage,cx-8,h-10,"法线","#add1da","end",11);
    }
  }
  function beam(root,a,b,color,power=1){
    if(power<=0)return;
    for(const [width,opacity] of [[13,.07],[7,.14],[3.5,.38],[1.75,1]])
      line(root,...a,...b,color,width,{opacity:power*opacity});
  }
  function ray(angle,radius,color,key,reverse=false){
    const end=pt(angle,radius),d=rad*(angle-90);
    const section=group(light,{"data-ray":key});
    beam(section,[cx,cy],end,color,key==="reflection"&&reading.refraction!==null ? .58:1);
    const n=key==="transmission"?p.n2:p.n1;
    let fronts="";
    // Phase fronts get closer in the optically denser medium.
    const interval=20/n;
    for(let s=(1+(reverse?-1:1)*motion%1)*interval;s<radius-6;s+=interval){
      if(s<15)continue;
      const [x,y]=pt(angle,s);
      const dx=Math.sin(d)*4,dy=Math.cos(d)*4;
      fronts+="M"+(x-dx)+" "+(y+dy)+"l"+(2*dx)+" "+(-2*dy);
    }
    if(fronts)path(section,fronts,color,1,{opacity:.6});
    arrow(section,...pt(angle,(reverse ? .52:.66)*radius),d+(reverse?Math.PI:0),color,4.8);
  }
  function source(angle){
    const [x,y]=pt(-angle,r+1);
    const handle=group(light,{id:"source",transform:"translate("+x+" "+y+") rotate("+(-angle)+")"});
    circle(handle,0,0,22,"transparent");
    circle(handle,0,0,19,"none",{stroke:gold,"stroke-width":focus==="incidence"?1.8:.9,"stroke-opacity":focus==="incidence"?1:.55});
    rect(handle,-6,-14,12,28,"url(#metal)",3,{stroke:"#9fc4d1","stroke-width":.8});
    rect(handle,-6,6,12,6,"#172a36",2);
    rect(handle,-4.5,12,9,2.8,gold,1);
    for(let y=-10;y<=-4;y+=3)line(handle,-4,y,4,y,"#0c293b",1);
    circle(handle,0,1.5,2,gold);
  }
  function material(root,y,index,value){
    label(root,13,y,index+"  "+Number(value.toPrecision(5)),pale,"start",12,600);
  }
  function refraction(){
    const {angle,n1,n2}=p,{refraction:out,critical}=reading;
    const tir=out===null;
    const edge=out===90;
    const refracting=n1!==n2;
    const maxRay=d=>Math.min((cx-14)/Math.abs(Math.sin(d*rad)),(cy-11)/Math.abs(Math.cos(d*rad)),r*1.28);
    if(critical!==null && (focus==="critical"||tir||edge)){
      line(light,cx,cy,...pt(-critical,r+8),"#f4b56f",1.5,{"stroke-dasharray":"4 4",opacity:.8});
      arc(light,-90,-critical,r-10,"#f3b16473",3);
    }
    if(refracting){
      ray(angle,maxRay(angle),tir?gold:"#c4def7","reflection");
      arc(light,0,angle,r*.48,"#d8e9f5",1.4);
    }
    if(!tir){
      ray(180-out,edge?cx-14:maxRay(out),mint,"transmission");
      arc(light,180-out,180,r*.44,mint,focus==="snell"?3:2);
    }
    ray(-angle,r-13,gold,"incidence",true);
    arc(light,-angle,0,r*.38,gold,focus==="incidence"?3:2);
    source(angle);
    circle(light,cx,cy,8,"url(#flare)");
    circle(light,cx,cy,2.7,"#fff");
    material(light,21,"n₁",n1);material(light,h-12,"n₂",n2);
    label(light,w-13,21,refracting?"反射 "+degrees(angle):"无偏折",tir?gold:pale,"end",12,600);
    label(light,w-13,h-12,tir?"无折射光":edge?"沿界面":"折射 "+degrees(out),tir?"#d3e2ee":mint,"end",12,600);
  }
  function wave(x1,x2,color,relative,reverse=false){
    line(light,x1,cy,x2,cy,"#8cabb9",.8,{"stroke-dasharray":"3 4"});
    if(relative<=0||x2<x1)return;
    const amplitude=r*.37*relative;
    const length=Math.max(1,x2-x1),center=(x1+x2)/2;
    let d="";
    for(let i=0;i<=96;i++){
      const x=x1+length*i/96;
      const y=cy-amplitude*Math.sin(4*Math.PI*((x-center)/length-motion/2)+(reverse?Math.PI:0));
      d+=(i?"L":"M")+x.toFixed(2)+" "+y.toFixed(2);
    }
    path(light,d+"V"+cy+"H"+x1+"Z","none",0,{fill:color,opacity:.11});
    beam(light,[x1,cy],[x2,cy],color,.34*relative);
    path(light,d,color,2);
    arrow(light,x2-5,cy,0,color,4);
  }
  function polarizer(){
    const {angle,intensity}=p,{transmitted}=reading;
    const ratio=intensity?transmitted/intensity:0;
    const c=Math.cos(angle*rad);
    const radius=r-18,len=radius*.78;
    const gain=Math.sqrt(ratio);
    const leftEnd=cx-r-8,rightEnd=cx+r+8;
    const start=20,stop=w-24;
    const incoming=group(light,{"data-ray":"input"});
    rect(incoming,5,cy-12,13,24,"url(#metal)",3);
    rect(incoming,14,cy-7,5,14,"#213948",1.5,{stroke:"#557583"});
    if(intensity)rect(incoming,17,cy-5,2,10,gold,1);
    wave(start,leftEnd,gold,intensity?1:0);
    const exit=group(light,{"data-ray":"output"});
    rect(exit,stop,cy-26,13,52,"url(#metal)",5,{stroke:"#8aabad","stroke-width":1});
    rect(exit,stop+2,cy-22,9,44,"#142732",4);
    if(ratio){
      circle(exit,stop+5,cy,22,"url(#signal)",{opacity:ratio});
      circle(exit,stop+5,cy,4,mint,{opacity:ratio});
    }
    wave(rightEnd,stop,mint,gain,c<0);
    const disc=group(light,{id:"analyzer",transform:"translate("+cx+" "+cy+") rotate("+angle+")"});
    let lines="";
    for(let x=7;x<radius-1;x+=7){
      const y=Math.sqrt(radius*radius-x*x);
      lines+="M"+x+" "+(-y)+"V"+y+"M"+(-x)+" "+y+"V"+(-y);
    }
    if(lines)path(disc,lines,"#83cfd2",1.6,{opacity:.26});
    line(disc,0,-radius-2,0,radius+2,"#a8e8e2",focus==="axis"?3:1.5,{"stroke-dasharray":"4 4"});
    line(light,cx,cy-radius,cx,cy+radius,"#fff3c5",1,{"stroke-dasharray":"3 4",opacity:.45});
    arc(light,0,angle,r-11,mint,focus==="axis"?3.5:2);
    if(intensity){
      const [x,y]=pt(angle,len*c);
      const peak=cy-len;
      line(light,cx,cy,cx,peak,gold,3);
      arrow(light,cx,peak,-Math.PI/2,gold,4.8);
      if(Math.abs(c)<.99999)line(light,cx,peak,x,y,"#ecf6fa",1.4,{"stroke-dasharray":"3 3"});
      if(gain>1e-8){
        line(light,cx,cy,x,y,mint,focus==="projection"?4:3);
        if(len*gain>9)arrow(light,x,y,(angle-90)*rad+(c<0?Math.PI:0),mint,4.7);
      }
      circle(light,x,y,3.5,"white",{stroke:"#20776a","stroke-width":1.5});
    }
    circle(light,cx,cy,3,"#fff",{stroke:"#497881","stroke-width":1.5});
    const [x,y]=pt(angle,r-1);
    circle(light,x,y,18,"transparent",{id:"grip"});
    circle(light,x,y,10,"#102b3a",{stroke:mint,"stroke-width":focus==="axis"?3:1.8});
    circle(light,x,y,5,"url(#rim)");
    line(light,x-3,y,x+3,y,"#274858",1.2);
    const l=(start+leftEnd)/2,rgt=(rightEnd+stop)/2;
    const cap=cy-r*.72,foot=cy+r*.85;
    label(light,l,cap,"入射光",gold,"middle",12,600);
    label(light,rgt,cap,!intensity?"无入射":ratio?"透射光":"消光",mint,"middle",12,600);
    label(light,l,foot-6,"I₀",pale,"middle",11);
    label(light,rgt,foot-6,"I / I₀",pale,"middle",11);
    label(light,l,foot+13,pretty(intensity),gold,"middle",15,650);
    label(light,rgt,foot+13,intensity?pretty(100*ratio)+"%":"—",mint,"middle",15,650);
  }
  function drawCurve(){
    const key=[polar?p.intensity:p.n1,p.n2,plotW,plotH].join();
    const maxX=polar?360:90,maxY=polar?p.intensity||1:90;
    const x=a=>left+(plotW-left-right)*a/maxX;
    const y=b=>plotH-23-(plotH-35)*b/maxY;
    const cutoff=reading.critical;
    if(curveKey!==key){
      curveKey=key;axes.replaceChildren();
      const ticks=polar?[0,90,180,270,360]:[0,30,60,90];
      for(const value of ticks){
        line(axes,x(value),y(0),x(value),y(maxY),"#e2ebe9");
        label(axes,x(value),plotH-6,value+"°","#456664","middle",11);
      }
      for(const value of [0,.5*maxY,maxY]){
        line(axes,left,y(value),plotW-right,y(value),"#e2ebe9");
        label(axes,left-6,y(value)+3.5,polar?pretty(value):degrees(value),"#456664","end",11);
      }
      let points;
      if(polar)points=solution.lines[0];
      else{
        // Concentrate samples at the vertical tangent and stop at the critical
        // angle; beyond it the curve is undefined, not zero.
        const end=Math.min(maxAngle,cutoff??maxAngle);
        points=Array.from({length:141},(_,i)=>{
          const a=end*(1-(1-i/140)**2);
          return [a,solve({...p,angle:a}).at(0).refraction];
        });
        if(cutoff!==null){
          const x0=x(cutoff);
          rect(axes,x0,y(maxY),x(90)-x0,y(0)-y(maxY),"#fff1d9",0,{opacity:.75});
          line(axes,x0,y(0),x0,y(maxY),"#af743a",1.3,{"stroke-dasharray":"3 3"});
          if(x(90)-x0>57)label(axes,(x0+x(90))/2,plotH/2,"全反射","#9d5e24","middle",11);
        }
      }
      path(axes,points.map(([a,b],i)=>(i?"L":"M")+x(a).toFixed(3)+" "+y(b).toFixed(3)).join(""),"#067e70",2.4);
    }
    marker.replaceChildren();
    const value=polar?reading.transmitted:reading.refraction;
    const px=x(p.angle);
    line(marker,px,y(maxY)-4,px,y(0)+3,ink,1.2,{"stroke-dasharray":"3 3"});
    if(value!==null)circle(marker,px,y(value),5,"#00786a",{id:"point",stroke:"#fff","stroke-width":2});
    graph.setAttribute("aria-valuenow",String(p.angle));
    graph.setAttribute("aria-valuetext",degrees(p.angle)+"，"+(polar?"透射 "+pretty(value)+" W/m²":value===null?"全反射":"折射角 "+degrees(value)));
  }
  function readings(){
    if(polar){
      const ratio=p.intensity?reading.transmitted/p.intensity:null;
      text("first",pretty(reading.transmitted)+" W/m²");
      text("second",ratio===null?"—":pretty(ratio*100)+"%");
      text("third",reading.minimaSpacing===null?"—":degrees(reading.minimaSpacing));
      text("condition",!p.intensity?"光源关闭":ratio===0?"消光":ratio===1?"透振轴平行":"部分透射");
      text("law",!p.intensity?"I₀ = 0": "I = "+pretty(p.intensity)+" × cos²("+degrees(p.angle)+")");
      text("guide",!p.intensity?"没有入射光，各角度的光强都是零，无法区分极小值。":
        focus==="projection"?"金色为入射电场，虚线垂足给出透振轴上的投影。相对振幅 "+pretty(Math.sqrt(ratio))+"。":
        focus==="intensity"?"拖动曲线，观察每转半圈光强就重复一次。波形显示相对电场，光强与振幅的平方成正比。":
        "拖动圆环上的银色旋钮。圆心画电场投影，两侧波形按入射电场归一化。");
    }else{
      const {refraction:out,critical}=reading;
      const cut=out===null,edge=out===90;
      text("first",degrees(reading.reflection));
      text("second",cut?"无折射光":degrees(out));
      text("third",critical===null?"不存在":degrees(critical));
      text("condition",cut?"全反射":edge?"临界状态":p.n1===p.n2||!p.angle?"无偏折":p.n1>p.n2?"远离法线":"靠近法线");
      text("law",cut?"n₁ sin i > n₂":edge?"n₁ sin i = n₂":"n₁ sin i = n₂ sin r");
      text("guide",cut?"入射角超过临界角。右侧浅色区没有折射角，透射光束消失。":
        edge?"入射角恰好等于临界角。折射角达到 90°，折射光沿界面传播。":
        p.n1===p.n2?"两侧折射率相同，光线直行。反射角读数仅表示几何方向。":
        focus==="snell"?"拖动光源，比较界面两侧光线和法线的夹角。短刻线表示波面间距。":
        critical===null?"光从低折射率一侧进入高折射率一侧，不能发生全反射。试着交换介质。":
        critical>maxAngle?"临界角超过当前可调上限。调整两侧折射率，再拖动入射光源。":
        "拖动银色光源。入射角小于临界角，继续增大入射角，观察折射光何时沿界面传播。");
      el("limit").disabled=critical===null||critical>maxAngle;
      el("cross").disabled=critical===null||critical>=maxAngle;
    }
    text("clock",degrees(p.angle));
    for(const target of [chart,graph]){
      target.setAttribute("aria-valuenow",String(p.angle));
      target.setAttribute("aria-valuemax",String(maxAngle));
    }
    chart.setAttribute("aria-valuetext",degrees(p.angle)+"，"+el("condition").textContent);
    chart.setAttribute("data-state",el("condition").textContent);
    el("board").setAttribute("data-focus",focus);
    for(const [i,name] of cues.entries())el("m"+i).setAttribute("data-focus",String(name===focus));
  }
  function report(){
    if(live)parent.postMessage({type:"learning:config",valid:validForm,values:{...p,fontSize:Number(el("size").value)},
      measurements:{...reading,t:0}},"*");
  }
  function render(send=true){
    solution=solve(p);reading=solution.at(0);
    bench();light.replaceChildren();
    if(polar)polarizer();else refraction();
    drawCurve();readings();
    el("angle").value=p.angle;
    el("angle").style?.setProperty("--filled",100*p.angle/maxAngle+"%");
    for(const key of keys){
      const input=el("number-"+key);
      if(input!==document.activeElement)input.value=key==="angle"?pretty(p.angle):p[key];
    }
    if(send)report();
  }
  function layout(){
    w=chart.clientWidth||440;h=chart.clientHeight||260;
    cx=w/2;cy=h/2;
    r=Math.min(w*(polar ? .216:.305),cy-(polar?33:24));
    plotW=graph.clientWidth||w;plotH=graph.clientHeight||106;
    chart.setAttribute("viewBox","0 0 "+w+" "+h);
    graph.setAttribute("viewBox","0 0 "+plotW+" "+plotH);
    render(false);
  }
  const clock=playback(angle=>{
    motion+=.022;
    p.angle=angle;
    const now=performance.now();
    render(now-lastReport>150);
    if(now-lastReport>150)lastReport=now;
  },()=>{pause();report();});
  function pause(){clock.stop();text("play","播放");}
  function update(changes){
    pause();focus="";validForm=true;text("error","");
    Object.assign(p,changes);
    render();
  }
  function setAngle(value){update({angle:clamp(value,0,maxAngle)});}
  function stops(){
    const c=polar?null:reading.critical;
    return polar?[0,45,90,135,180,225,270,315,360]:[0,...(c!==null&&c<maxAngle?[c]:[]),maxAngle];
  }
  function snap(value,threshold){
    const nearest=stops().find(v=>Math.abs(value-v)<threshold);
    setAngle(nearest??Math.round(value*10)/10);
  }
  function attach(svg,move){
    svg.onpointerdown=e=>{
      if(!e.isPrimary||e.button!==0)return;
      svg.setPointerCapture(e.pointerId);move(e);
    };
    svg.onpointermove=e=>{if(svg.hasPointerCapture(e.pointerId))move(e);};
    svg.onkeydown=e=>{
      const step=e.shiftKey?5:1;
      const positions={Home:0,End:maxAngle,ArrowRight:p.angle+step,ArrowLeft:p.angle-step,ArrowUp:p.angle+step,ArrowDown:p.angle-step};
      if(Object.hasOwn(positions,e.key)){e.preventDefault();setAngle(positions[e.key]);}
    };
  }
  attach(chart,e=>{
    const box=chart.getBoundingClientRect();
    const x=e.clientX-box.left-cx,y=cy-(e.clientY-box.top);
    if(Math.hypot(x,y)<12)return;
    if(polar){
      const a=(Math.atan2(x,y)/rad+360)%360;
      snap(a,1.25);
    }else{
      snap(Math.atan2(Math.abs(x),Math.max(0,y))/rad,.5);
    }
  });
  attach(graph,e=>{
    const x=e.clientX-graph.getBoundingClientRect().left;
    snap(clamp((x-left)/(plotW-left-right),0,1)*(polar?360:90),polar?2:.65);
  });
  el("angle").oninput=e=>setAngle(e.target.valueAsNumber);
  el("reset").onclick=()=>update(original);
  el("step").onclick=()=>setAngle(p.angle>=maxAngle?0:p.angle+(polar?5:1));
  el("play").disabled=false;
  el("play").onclick=()=>{
    if(clock.active){pause();report();return;}
    if(!validForm)return;
    if(p.angle>=maxAngle)setAngle(0);
    const ticks=stops(),segments=ticks.slice(1).map((to,i)=>({
      from:ticks[i],to,duration:(to-ticks[i])*(polar?41:113),hold:polar?440:1150,
    }));
    text("play","暂停");
    clock.start(p.angle,segments,()=>Number(el("speed").value)||1);
  };
  if(polar){
    for(const value of [0,45,90])el("at-"+value).onclick=()=>setAngle(value);
  }else{
    el("swap").onclick=()=>update({n1:p.n2,n2:p.n1});
    el("limit").onclick=()=>{if(reading.critical!==null)setAngle(reading.critical);};
    el("cross").onclick=()=>{if(reading.critical!==null)setAngle(reading.critical+5);};
  }
  for(const key of keys){
    const field=fields[key],input=el("number-"+key);
    input.oninput=()=>{
      pause();
      validForm=keys.every(k=>valid(k,el("number-"+k).valueAsNumber));
      if(!validForm){
        text("error",field.label+"应在 "+field.min+" 至 "+field.max+" 之间。");
        report();return;
      }
      // The other fields are formatted for display. Preserve their exact
      // numbers (especially asin(n2/n1) on the critical ray).
      update({[key]:input.valueAsNumber});
    };
    input.onchange=()=>{
      if(validForm)input.value=key==="angle"?pretty(p.angle):p[key];
    };
    input.onblur=()=>{if(!validForm){input.value=p[key];update({});}};
    input.onfocus=()=>pause();
  }
  el("parameters").onsubmit=e=>{e.preventDefault();document.activeElement?.blur();};
  const font=size=>{
    if(Number.isInteger(size)&&size>=12&&size<=22){
      el("size").value=size;document.documentElement.style.fontSize=size+"px";
    }
  };
  el("size").oninput=()=>{font(el("size").valueAsNumber);report();};
  addEventListener("visibilitychange",()=>{if(document.hidden){pause();report();}});
  addEventListener("message",event=>{
    if(event.source!==parent)return;
    const d=event.data;
    if(d?.type==="learning:init"){
      const next={...current};
      for(const key of keys)if(valid(key,d.values?.[key]))next[key]=d.values[key];
      font(d.values?.fontSize);update(next);
    }
    if(d?.type==="learning:pause-demo"){pause();report();}
    if(d?.type==="learning:cue"&&Array.isArray(d.actions)){
      const cue=d.actions.find(a=>a?.kind==="plot"&&cues.includes(a.key));
      if(cue){pause();focus=cue.key;render(false);}
      parent.postMessage({type:"learning:cue-result",ticket:d.ticket,applied:!d.actions.length||!!cue},"*");
    }
  });
  layout();
  if(typeof ResizeObserver==="function"){
    const observer=new ResizeObserver(layout);
    observer.observe(chart);observer.observe(graph);
  }
}

const styles=`
:root{font:15px/1.45 system-ui,"PingFang SC","Microsoft YaHei",sans-serif;background:#fff;color:#163c3d;--ink:#123c3c;--accent:#007569;--line:#dde8e7;--muted:#526b6c;color-scheme:light}
*{box-sizing:border-box}body{margin:0}main{max-width:840px;min-width:0;margin:auto;padding:9px 13px 14px;font-variant-numeric:tabular-nums}
h1{font-size:1.1rem;letter-spacing:-.02em;margin:2px 0 10px}
button,input,select{font:inherit;min-width:0;color:inherit;accent-color:var(--accent)}
input[type=range],button,select,summary{cursor:pointer}
button,select,input[type=number]{background:#fff;border:1px solid var(--line);border-radius:8px;padding:5px 9px;min-height:31px}
button:disabled{opacity:.4;cursor:default}
button:enabled:hover,select:hover{background:#edf7f4;border-color:#aed4cb}
:focus-visible{outline:2px solid #158379;outline-offset:2px}
svg{display:block;width:100%;touch-action:none;user-select:none;-webkit-user-select:none}
#chart{height:clamp(207px,min(59vw,38vh),343px);cursor:grab;border-radius:15px;background:#102535}
#chart:active{cursor:grabbing}
#curve{height:clamp(92px,16vh,139px);cursor:ew-resize;border-radius:7px}
#lawline,.strip,.row,.group,details summary{display:flex;align-items:center;flex-wrap:wrap;gap:6px}
#lawline{justify-content:space-between;min-height:30px;margin:0 0 7px}
#law{font:600 .95rem/1.4 "STIX Two Text",Georgia,serif;letter-spacing:.01em}
#condition{color:var(--accent);background:#e4f4ef;border-radius:99px;padding:4px 10px;font-size:.76rem;font-weight:650}
#readings{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:3px;margin:9px 0}
#readings div{padding:4px 7px;border:1px solid transparent;border-radius:9px}
dt,small,summary,.row,footer,.strip,form{font-size:.8rem;color:var(--muted)}
dd{color:var(--ink);font-weight:650;margin:0;font-size:1.02rem;overflow-wrap:anywhere}
#readings [data-focus=true]{background:#e9f7f3;border-color:#bfdfd8}
#readings [data-focus=true] dd{color:var(--accent)}
#row{flex-wrap:nowrap;padding:5px 10px;border-radius:10px;background:#f1f7f5}
#row input{flex:1;width:60px;min-height:24px;appearance:none;background:none}
#row input::-webkit-slider-runnable-track{height:5px;background:linear-gradient(to right,#128274 var(--filled),#d2e4e0 var(--filled));border-radius:8px}
#row input::-webkit-slider-thumb{appearance:none;width:16px;height:16px;margin-top:-5.5px;border-radius:50%;background:white;border:1px solid #b7d4cf;box-shadow:0 1px 3px #0b383c28}
#row input::-moz-range-track{height:5px;background:#d2e4e0;border-radius:8px}
#row input::-moz-range-progress{height:5px;background:#128274;border-radius:8px}
#row input::-moz-range-thumb{width:16px;height:16px;border-radius:50%;background:white;border:1px solid #b7d4cf}
#clock{min-width:6.5ch;text-align:right;color:var(--accent);font-size:.9rem;font-weight:650}
.strip{justify-content:space-between;margin-top:8px}
.group{gap:4px}
#play,#play:hover{background:var(--accent);border-color:var(--accent);color:#fff}
#guide{margin:7px 2px;color:#365355;font-size:.82rem;min-height:2.9em}
#scale{display:grid;gap:1px;margin:6px 0 9px;padding:6px 5px 0;border:1px solid var(--line);border-radius:12px;background:#fbfdfc}
#scale .row{justify-content:space-between;padding:0 7px;font-size:.74rem}
[data-focus=intensity] #scale,[data-focus=snell] #scale,[data-focus=critical] #scale{border-color:#87bfb7;box-shadow:0 0 0 2px #16867311}
form{display:grid;grid-template-columns:repeat(auto-fit,minmax(86px,1fr));gap:7px}
form label{display:grid;align-content:end;gap:3px}
form input{width:100%;font-size:.88rem;min-height:32px;color:var(--ink);padding:4px 5px}
#reset{font-size:.8rem;color:var(--ink)}
footer{margin-top:9px;font-size:.73rem}
details{margin:8px 1px}details summary{display:list-item}
details .row{padding-top:5px}details input{flex:1}
#error{margin:2px 0;color:#a84b21;font-size:.76rem}#error:empty{display:none}
@media(max-width:490px){.strip{display:grid;grid-template-columns:auto 1fr}.strip .group:nth-child(2){grid-area:2/1/3/3}.strip .group:nth-child(2) button{flex:1}#reset{justify-self:end}}
@media(max-width:435px){main{padding:6px 8px}#readings div{padding-inline:4px}dt{font-size:.72rem}dd{font-size:.95rem}.group button,.group select{padding-inline:7px}.strip,.group{gap:4px}#guide{font-size:.79rem}#reset{padding-inline:6px}}
@media(max-width:360px){#readings div{padding-inline:2px}#row{padding-inline:6px}#chart{height:210px}.strip{justify-content:flex-start}#guide{min-height:0}#scale .row{padding:0 3px}.strip #reset{margin-left:auto}}
@media(max-height:540px){#chart{height:202px}#curve{height:88px}#readings{margin:5px 0}}
`;

export function renderRays(scene){
  const type=scene.type;
  if(!["polarization","refraction"].includes(type))throw new TypeError("Unsupported ray diagram");
  const {title,fields,solve,assumption}=models[type];
  const polar=type==="polarization",current=scene.parameters,original=scene.original?.parameters??current;
  const data=JSON.stringify({type,current,original,fields}).replaceAll("<","\\u003c");
  const inputs=Object.entries(fields).map(([key,{min,max,label,unit}])=>
    `<label>${label}${unit?" ("+unit+")":""}<input id="number-${key}" name="${key}" type="number" min="${min}" max="${max}" step="any" required></label>`);
  const labels=polar?["透射光强","透射率","极小值间隔"]:["反射角","折射角","临界角"];
  const m=labels.map((name,i)=>`<div id="m${i}"><dt>${name}</dt><dd id="${["first","second","third"][i]}"></dd></div>`).join("");
  return `<!doctype html><html lang="zh-CN" data-paper-canvas data-rays="1"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><style>${styles}</style>
<main id="board"><h1 id="heading">${title}</h1>
<div id="lawline"><span id="law"></span><span id="condition"></span></div>
<svg id="chart" role="slider" aria-label="${polar?"旋转检偏器的透振轴":"拖动光源改变入射角"}" tabindex="0" aria-valuemin="0">
<defs>
<radialGradient id="air" cy="72%" r="73%"><stop stop-color="#234452"/><stop offset="1" stop-color="#0c1f2e"/></radialGradient>
<linearGradient id="glass" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#20556b"/><stop offset="1" stop-color="#103746"/></linearGradient>
<linearGradient id="rim" x1="0" y1="0" x2="1" y2=".86"><stop stop-color="#f2f7fa"/><stop offset=".22" stop-color="#708999"/><stop offset=".5" stop-color="#385767"/><stop offset=".77" stop-color="#c6d6e3"/><stop offset=".94" stop-color="#687f8b"/></linearGradient>
<linearGradient id="metal"><stop stop-color="#3a5665"/><stop offset=".3" stop-color="#f0f5f8"/><stop offset=".68" stop-color="#869fac"/><stop offset="1" stop-color="#304956"/></linearGradient>
<linearGradient id="filter" x1="0" y1="0" x2=".87" y2="1"><stop stop-color="#386972"/><stop offset=".46" stop-color="#163e4b"/><stop offset=".47" stop-color="#103441"/><stop offset="1" stop-color="#092734"/></linearGradient>
<radialGradient id="flare"><stop stop-color="#fff"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>
<radialGradient id="signal"><stop stop-color="#befff6"/><stop offset="1" stop-color="#72efdb" stop-opacity="0"/></radialGradient>
</defs></svg>
<dl id="readings" aria-label="即时读数">${m}</dl>
<label id="row" class="row">${polar?"检偏器夹角":"入射角"}<input type="range" id="angle" min="0" max="${fields.angle.max}" step="any"><output id="clock"></output></label>
<nav class="strip"><div class="group"><button id="play">播放</button><button id="step">单步</button>
<select id="speed" aria-label="演示速度"><option value=".5">0.5×</option><option value="1" selected>1×</option><option value="2">2×</option></select></div>
<div class="group">${polar?'<button id="at-0">0°</button><button id="at-45">45°</button><button id="at-90">90°</button>':
  '<button id="swap">交换介质</button><button id="limit">临界角</button><button id="cross">越过临界</button>'}</div>
<button id="reset">恢复题设</button></nav>
<p id="guide"></p>
<div id="scale"><div class="row"><span>${polar?"透射光强 / (W/m²)":"折射角 r"}</span><span>${polar?"透振轴夹角 θ":"入射角 i"} →</span></div>
<svg id="curve" role="slider" tabindex="0" aria-label="${polar?"拖动光强曲线改变偏振夹角":"拖动折射角曲线改变入射角"}" aria-valuemin="0"></svg></div>
<form id="parameters" aria-label="编辑实验参数">${inputs.join("")}</form>
<p id="error" role="status"></p><footer>${assumption}</footer>
<details><summary>显示设置</summary><label class="row">画布字号<input id="size" type="range" min="12" max="22" value="15"></label></details>
</main>
<script>(${mountRays})(${data},({${solve}}).solve,${createScenePlayback});</script></html>`;
}
