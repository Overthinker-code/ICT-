// Illustration layer for the mist palette. Coordinates and counts still come
// from drawCell. A separate id scope is required for side by side figures.
function add(parent,tag,attrs) {
  const node=document.createElementNS(parent.namespaceURI,tag);
  for(const [key,value] of Object.entries(attrs))node.setAttribute(key,value);
  parent.append(node);
  return node;
}

function gradient(defs,id,colors,linear=false) {
  const g=add(defs,linear?"linearGradient":"radialGradient",linear?
    {id,x1:"0%",x2:"95%",y1:"0%",y2:"95%"}:{id,cx:"50%",cy:"48%",r:"55%",fx:"38%",fy:"35%"});
  colors.forEach((color,i)=>add(g,"stop",{offset:i/(colors.length-1),"stop-color":color}));
  return "url(#"+id+")";
}

export function cellLayers(svg,{plant,furrow,nuclei,spindle,aligned,meiosis}) {
  const prefix=meiosis?"mei-":"mit-";
  const defs=add(svg,"defs",{});
  const wash=gradient(defs,prefix+"cell",meiosis?
    ["#ffffff","#f5faff","#deedf9","#aecfe9"]:["#ffffff","#f3fdfa","#d7f2ed","#8dcec5"]);
  const edge=meiosis?"#5686ac":"#318d88";
  const frame=plant?{x:6,y:9,width:228,height:158,rx:9}:{x:4,y:9,width:232,height:158,rx:75};
  const border=furrow?{d:"M120 44C104 -6 4 -10 4 88S104 182 120 135C136 182 236 186 236 88S136 -6 120 44Z"}:frame;
  const tag=furrow?"path":"rect";
  if(plant)add(svg,"rect",{x:1,y:5,width:238,height:166,rx:13,fill:"#b5daba",stroke:"#488461","stroke-width":1.6});
  const shell=add(svg,tag,{...border,fill:wash,stroke:edge,"stroke-width":1.2});
  if(furrow)shell.dataset.part="furrow";
  add(svg,tag,{...border,fill:"none",stroke:"#ffffffca","stroke-width":1.1,transform:"translate(3 2.2) scale(.975)"});
  const clip=add(defs,"clipPath",{id:prefix+"clip"});
  add(clip,tag,border);
  // Restrict fine texture to the cortex, well away from the counting dots.
  const rim=add(svg,"g",{"clip-path":"url(#"+prefix+"clip)",opacity:.28,"pointer-events":"none"});
  for(let i=0;i<68;i++){
    const t=i*2.39996, k=1-(i%9)*.018;
    add(rim,"circle",{cx:120+110*k*Math.cos(t),cy:88+75*k*Math.sin(t),r:.38+i%4*.17,fill:edge});
  }
  if(nuclei){
    const glaze=gradient(defs,prefix+"nucleus",["#ffffff","#f3f6ff","#e2eaf9","#c8d8ee"]);
    const single=nuclei===1;
    for(const cx of single?[120]:[68,172]){
      const w=single?199:97;
      const nucleus={x:cx-w/2,y:single?20:31,width:w,height:single?136:124,rx:single?47:32};
      add(svg,"rect",{...nucleus,fill:glaze,stroke:"#809ebc","stroke-width":1});
      add(svg,"rect",{...nucleus,fill:"none",stroke:"#f5fbff","stroke-width":1.1,"stroke-dasharray":"1 7","stroke-linecap":"round"});
    }
  }
  if(spindle){
    for(const side of [-1,1])for(const span of [100,122,136]){
      add(svg,"path",{d:"M17 88 C67 "+(88+side*span*.63)+" 173 "+(88+side*span*.63)+" 223 88",
        stroke:"#4d93ae",opacity:.25,"stroke-width":.66,fill:"none"});
    }
    if(!plant)for(const x of [17,223]){
      add(svg,"circle",{cx:x,cy:88,r:9,fill:"#ffe39b",opacity:.44});
      for(let i=0;i<10;i++){
        const t=i*Math.PI/5;
        add(svg,"line",{x1:x,y1:88,x2:x+10*Math.cos(t),y2:88+10*Math.sin(t),stroke:"#bb7b2f","stroke-width":.8});
      }
      add(svg,"circle",{cx:x,cy:88,r:4,fill:"#c57821",stroke:"#ffedbf","stroke-width":1.4});
    }
    if(aligned)add(svg,"path",{d:"M120 15V161",stroke:"#45698d","stroke-width":1.1,"stroke-dasharray":"3 3"});
  }
}

export function chromosome(group,{x,y,pitch,height,joined,stroke,direction=0,large=false}){
  const width=pitch*(large ? .206 : .171);
  const base=stroke==="#057e76"?"#034e55":"#913720";
  const highlight=stroke==="#057e76"?"#90f3dd":"#ffd2a3";
  const arm=sign=>{
    const d=sign*pitch*.209;
    if(joined)return "M"+(-d)+" "+(-height)+"C"+(-d)+" "+(-height*.18)+" "+d+" "+(height*.18)+" "+d+" "+height;
    // At anaphase the centromere leads the two trailing arms.
    const a=direction*pitch*.24;
    return "M"+a+" "+(-height)+"Q"+(a*.16)+" "+(-height*.56)+" 0 0 Q"+(a*.14)+" "+(height*.56)+" "+a+" "+height;
  };
  for(const sign of joined?[-1,1]:[1]){
    const path={d:arm(sign),"stroke-linecap":"round",fill:"none"};
    const strand=(color,weight,shift=0)=>add(group,"path",{...path,transform:"translate("+(x+shift)+" "+y+")",
      stroke:color,"stroke-width":weight});
    if(pitch>9)strand(base,width*1.18);
    strand(stroke,width);
    if(pitch>9)strand(highlight,width*.29,-width*.21).setAttribute("opacity",.68);
  }
  add(group,"circle",{cx:x,cy:y,r:width*.61,fill:"white",stroke:base,"stroke-width":width*.28});
}

// A single-cell view may no longer contain the selected homologue after
// meiosis I. Follow its partner in that case, preserving the original choice
// so scrubbing backwards restores the exact chromosome (or separated sister).
export function trackedIndex(choice,markers){
  const exact=markers.findIndex(m=>m.lineage===choice.lineage);
  if(exact>=0)return exact;
  const sameColor=markers.findIndex(m=>m.homologue===choice.homologue && m.color===choice.color);
  return sameColor>=0?sameColor:markers.findIndex(m=>m.homologue===choice.homologue);
}

export function drawPair(svg,colors,selected){
  svg.replaceChildren();
  add(svg,"text",{x:87,y:18,"text-anchor":"middle","font-size":17,fill:"#263f44"}).textContent="一对同源染色体";
  add(svg,"path",{d:"M48 34V27H126V34",stroke:"#496268","stroke-width":1.4,fill:"none"});
  colors.forEach((stroke,index)=>{
    const x=48+78*index;
    if(selected===index)add(svg,"rect",{x:x-30,y:37,width:60,height:83,rx:14,fill:"#ffebc5",stroke:"#ba772a"});
    chromosome(svg,{x,y:78,pitch:60,height:31,joined:true,stroke,large:true});
  });
}

// During a phase change the endpoint of every spindle fibre follows its
// centromere. Interrupting a transition retires the detached SVG tree.
const transitions=new WeakMap();
export function moveChromosomes(svg,previous,poses) {
  cancelAnimationFrame(transitions.get(svg));
  if(!previous.size || poses.length>48)return;
  const origins=poses.map(p=>previous.get(p.id)??previous.get(p.start));
  const start=performance.now();
  function tick(now){
    if(!svg.isConnected)return;
    const t=Math.max(0,1-(now-start)/610)**2.4;
    poses.forEach(({node,x,y,pitch,fibers},index)=>{
      const from=origins[index];
      if(!from)return;
      const cx=x+(from.x-x)*t,cy=y+(from.y-y)*t;
      const scale=1+(from.pitch/pitch-1)*t;
      // Scale around the centromere while it follows the spindle.
      if(t)node.setAttribute("transform","matrix("+scale+" 0 0 "+scale+" "+(cx-x*scale)+" "+(cy-y*scale)+")");
      else node.removeAttribute("transform");
      for(const {fiber,pole} of fibers)fiber.setAttribute("d",fiberPath(pole,cx,cy));
    });
    if(t)transitions.set(svg,requestAnimationFrame(tick));
  }
  tick(start);
}
export function fiberPath(pole,x,y){
  return "M"+pole+" 88 Q"+(x+pole)/2+" "+(y+.16*(y-88))+" "+x+" "+y;
}

export function phasePlayer(lab,timeline,jump){
  const buttons=Array.from(timeline.querySelectorAll("button"));
  const stop=lab.animate("连续演示","step",buttons.length-1,.55,{discrete:true,once:true});
  const scrub=document.createElement("input");
  scrub.type="range";
  scrub.className="division-scrub";
  scrub.min="0";
  scrub.max=String(buttons.length-1);
  scrub.step="1";
  scrub.setAttribute("aria-label","拖动分裂阶段");
  const update=step=>{
    const index=Math.max(0,Math.min(buttons.length-1,Math.round(step)));
    scrub.value=String(index);
    scrub.setAttribute("aria-valuetext",buttons[index].textContent);
  };
  scrub.addEventListener("input",()=>jump(scrub.valueAsNumber));
  timeline.after(scrub);
  const sync=()=>{
    const mist=document.documentElement.dataset.look==="mist";
    if(!mist)stop();
    stop.setVisible(mist);
    scrub.hidden=!mist;
    update(lab.state.step);
  };
  sync();
  addEventListener("huiyu:repaint",sync);
  timeline.addEventListener("keydown",event=>{
    const index=buttons.indexOf(event.target);
    if(index<0)return;
    const to={ArrowRight:index+1,ArrowLeft:index-1,Home:0,End:buttons.length-1}[event.key];
    if(to==null)return;
    event.preventDefault();
    const next=Math.max(0,Math.min(buttons.length-1,to));
    jump(next);
    buttons[next].focus();
  });
  return Object.assign(stop,{update});
}
