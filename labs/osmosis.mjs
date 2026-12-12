// The controls are dimensionless. Keep the original concentration, progress and
// volume keys so saved lessons and measurements can be opened without migration.
export function osmosisFrame({concentration,progress}, recovery = false) {
  const phase = Math.min(1,Math.max(0,progress/100));
  const direction = Math.sign(concentration - 100);
  const initial = recovery && direction < 0 ? 43.5 : 82;
  const target = Math.min(100,Math.max(26,82-(concentration-100)*.7));
  const volume = initial + (target-initial)*phase;
  return {volume, phase, direction, gap:Math.max(0,(82-volume)/56)};
}

const notes = {
  wall:"细胞壁维持外形，允许水和溶解的小分子通过。",
  membrane:"细胞膜包围原生质体。质壁分离时，膜随原生质体向内收缩。",
  tonoplast:"液泡膜包围细胞液。它和细胞膜之间的浅色区域是细胞质。",
  vacuole:"中央液泡内含细胞液。细胞失水时，液泡缩小。",
  nucleus:"细胞核位于细胞质中，通常被大液泡挤向一侧。",
  outside:"外液能通过细胞壁，填充细胞壁与细胞膜分开的空隙。",
};
const styles = String.raw`
.stage[data-panel=osmosis]{background:white;padding:10px 8px 6px;gap:3px;min-width:0}
.osm-regimes{display:flex;align-items:center;background:#eef3f2;border-radius:10px;padding:3px;max-width:330px;width:100%;margin:auto}
.osm-regimes button{flex:1;font-size:13px;border:none;color:#506764;min-height:31px;padding:4px;background:none}
.osm-regimes button[aria-pressed=true]{background:white;color:#005f56;font-weight:650;box-shadow:0 1px 4px #15443e20}
.osm-plate{margin:auto;display:block;width:100%;max-width:550px;user-select:none;touch-action:pan-y}
.osm-plate [role=button]{cursor:pointer;outline:none}
.osm-plate [role=button]:is(:hover,:focus-visible,[aria-pressed=true]) text{text-decoration:underline;text-underline-offset:4px}
.osm-plate [role=button] text{font-weight:600;font-size:15px}
.osm-plate [role=button] path{fill:none;stroke-width:1.3;stroke-linejoin:round}
.osm-plate .focus{stroke-width:4.4}
.osm-plate .wall.focus{stroke-width:17}
.osm-key{text-align:center;color:#3c5a69;font-size:12px}
main[data-kind=osmosis] .metrics{padding-block:1px;grid-template-columns:1fr}
main[data-kind=osmosis] .measure{display:flex;justify-content:space-between;align-items:center}
main[data-kind=osmosis] .status{min-height:3.3em}
@media (max-width:410px){.osm-plate [role=button] text{font-size:18px}.stage[data-panel=osmosis]{padding-inline:3px}}
@media (max-width:340px){.osm-plate [role=button] text{font-size:20px}}
`;

function svg(parent,name,attrs={},text) {
  const item=document.createElementNS("http://www.w3.org/2000/svg",name);
  for (const [key,value] of Object.entries(attrs)) item.setAttribute(key,value);
  if (text) item.textContent=text;
  parent.append(item);
  return item;
}

// The longitudinal section has one fixed wall. All inner contours and their
// leader lines share this coordinate system, including during playback.
export function osmosis(lab) {
  const {stage,scene}=lab;
  const recovery=!!scene.input?.recovery;
  stage.dataset.panel="osmosis";
  const css=document.createElement("style");
  css.textContent=styles;
  const choices=document.createElement("div");
  choices.className="osm-regimes";
  choices.setAttribute("role","group");
  choices.setAttribute("aria-label","外液与初始细胞液相比");
  stage.append(css,choices);
  const presets={dilute:58,equal:100,concentrated:155};
  const cues=Object.fromEntries(Object.entries(presets).map(([key,concentration])=>[key,()=>({concentration,progress:100})]));
  const buttons=["低渗","等渗","高渗"].map((txt,i)=>lab.button(txt,()=>{
    stop(); selected=null; lab.set(cues[Object.keys(presets)[i]]());
  },false,choices));
  const plate=svg(stage,"svg",{viewBox:"0 0 460 278",class:"osm-plate",role:"group","aria-label":"植物细胞结构，点按标注查看说明"});
  const surface=svg(plate,"g",{transform:"translate(230 139)"});
  const wallPath="M-149 -58 Q-148 -77 -126 -81 C-56 -88 69 -87 124 -81 Q149 -78 150 -57 L151 54 Q150 77 124 81 C53 87 -47 87 -122 82 Q-151 81 -151 55 Z";
  const wall=svg(surface,"path",{d:wallPath,class:"wall",fill:"#f7fbfd",stroke:"#315d4c","stroke-width":13});
  svg(surface,"path",{d:wallPath,fill:"none",stroke:"#c0d6b3","stroke-width":10});
  const body=svg(surface,"g");
  const membrane=svg(body,"path",{d:wallPath,fill:"#f6f3db",stroke:"#9d5626","stroke-width":2.8,"vector-effect":"non-scaling-stroke"});
  const nucleus=svg(body,"ellipse",{cx:94,cy:53,rx:17,ry:11,fill:"#d3c9df",stroke:"#75588f","stroke-width":1.7,transform:"rotate(-21 94 53)"});
  svg(body,"circle",{cx:98,cy:53,r:4.6,fill:"#856c9c"});
  for(const [x,y,a] of [[-103,-56,9],[-60,-66,-8],[59,-64,5],[123,-40,35],[-116,44,39],[-49,65,-6],[23,68,0],[126,28,115]]){
    const leaf=svg(body,"g",{transform:"translate("+[x,y]+") rotate("+a+")"});
    svg(leaf,"ellipse",{rx:11,ry:5,fill:"#a5c989",stroke:"#58814b","stroke-width":1.25});
    svg(leaf,"path",{d:"M-5 -2v4M0 -2.5v5M5 -2v4",stroke:"#4b7844","stroke-width":1.6});
  }
  const vacuole=svg(surface,"path",{
    d:"M-124 -16 C-118 -46 -84 -52 -37 -55 C22 -61 77 -54 101 -37 Q135 -15 116 15 Q110 28 82 35 Q53 54 0 55 C-67 55 -134 50 -124 -16Z",
    fill:"#d9edf7",stroke:"#3d7797","stroke-width":2,"vector-effect":"non-scaling-stroke"
  });
  const arrows=svg(surface,"g",{stroke:"#176fa8","stroke-linecap":"round",fill:"none"});
  const lines=[-1,1].flatMap(side=>[1,-1].map(sense=>{
    const row=svg(arrows,"g",{transform:"scale("+side+" 1)"});
    const shaft=svg(row,"path",{stroke:"white","stroke-width":6});
    const line=svg(row,"path",{"stroke-width":2.8});
    const tip=svg(row,"path",{d:"M0 0L-12 -6L-12 6Z",fill:"#176fa8",stroke:"none"});
    const bead=svg(row,"circle",{r:4.4,fill:"white","stroke-width":2});
    return {row,shaft,line,tip,bead,sense};
  }));
  let selected=null;
  const layers={wall,membrane,tonoplast:vacuole,nucleus,vacuole};
  function select(key) {
    selected=selected===key?null:key;
    update(lab.state);
  }
  const labels=[];
  function label(key,txt,x,y,color,anchor="start") {
    const group=svg(plate,"g",{tabindex:0,role:"button","aria-label":txt,fill:color});
    const line=svg(group,"path",{stroke:color});
    const point=svg(group,"circle",{r:3,stroke:"white","stroke-width":1});
    svg(group,"rect",{x:x-(anchor==="middle"?42:anchor==="end"?80:0),y:y-18,width:80,height:36,fill:"transparent"});
    svg(group,"text",{x,y:y+5,"text-anchor":anchor},txt);
    group.onclick=()=>select(key);
    group.onkeydown=e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();select(key);}};
    labels.push([key,group]);
    return (tx,ty)=>{
      if (anchor==="middle") {point.style.display="none";return;}
      const left=anchor==="start", px=left?84:376;
      line.setAttribute("d","M"+px+" "+y+"H"+(left?117:343)+"L"+tx+" "+ty);
      point.setAttribute("cx",tx);point.setAttribute("cy",ty);
    };
  }
  const wallLine=label("wall","细胞壁",13,24,"#315d4c");
  const membraneLine=label("membrane","细胞膜",447,24,"#994918","end");
  const innerLine=label("tonoplast","液泡膜",13,252,"#246381");
  const nuclearLine=label("nucleus","细胞核",447,252,"#705389","end");
  label("vacuole","液泡",230,139,"#205e7a","middle")();
  label("outside","外液",230,252,"#436b7d","middle")();
  const gapLine=svg(plate,"path",{stroke:"#587d8f","stroke-width":1.3});
  const gapDot=svg(plate,"circle",{cx:230,r:3,fill:"#436b7d",stroke:"white"});
  const caption=document.createElement("div");
  caption.className="osm-key";
  stage.append(caption);
  lab.control("concentration","外液相对浓度",45,185,1,"%");
  lab.control("progress","观察进度",0,100,1,"%");
  const stop=lab.animate("播放变化","progress",100,20);
  function update(state) {
    const {volume,gap,direction,phase}=osmosisFrame(state,recovery);
    const scale=.942-.31*gap, v=Math.sqrt(volume/100);
    body.setAttribute("transform","scale("+scale+" "+(scale-.03)+")");
    // Released corners round off as the protoplast separates from the wall.
    const top=58-46*gap, shoulder=126-56*gap;
    membrane.setAttribute("d","M-149 -"+top+" Q-148 -77 -"+shoulder+" -81 C-56 -88 69 -87 "+shoulder+
      " -81 Q149 -78 150 -"+top+" L151 "+top+" Q150 77 "+shoulder+" 81 C53 87 -47 87 -"+shoulder+
      " 82 Q-151 81 -151 "+top+" Z");
    vacuole.setAttribute("transform","scale("+v+")");
    wallLine(154,55);
    membraneLine(230+75*scale,139-(84-4*gap)*(scale-.03));
    innerLine(230-56*v,139+51*v);
    nuclearLine(230+94*scale,139+53*(scale-.03));
    const gapTarget=139+(79+85*(scale-.03))/2;
    gapLine.setAttribute("d",gap>.26?"M230 236V"+gapTarget:"");
    gapDot.setAttribute("cy",gapTarget);
    gapDot.style.display=gap>.26?"":"none";
    for (const {row,shaft,line,tip,bead,sense} of lines) {
      const show=!direction||sense===direction;
      row.style.display=show?"":"none";
      if(!show)continue;
      const y=direction?0:sense*10;
      const start=49*v+11, end=210;
      const a=sense>0?start:end, b=sense>0?end:start;
      const path="M"+a+" "+y+"H"+(b-6*sense);
      shaft.setAttribute("d",path);line.setAttribute("d",path);
      tip.setAttribute("transform","translate("+b+" "+y+") scale("+sense+" 1)");
      bead.setAttribute("cx",a+(b-a)*(.06+.8*((phase*4)%1)));
      bead.setAttribute("cy",y);
      bead.style.display=phase>0&&phase<1?"":"none";
    }
    buttons.forEach((button,i)=>button.setAttribute("aria-pressed",String(i===direction+1)));
    labels.forEach(([key,item])=>item.setAttribute("aria-pressed",String(selected===key)));
    for(const node of Object.values(layers))node.classList.toggle("focus",layers[selected]===node);
    const lead=["低渗 · 水净流入","等渗 · 双向等量","高渗 · 水净流出"][direction+1];
    caption.textContent="初始水流　"+lead+"　·　点标注看结构";
    const message=notes[selected] ?? (direction>0 ? "细胞壁轮廓基本不变。液泡缩小后，细胞膜随原生质体内缩，空隙中是外液。" :
      direction<0 ? (recovery?"有活性的细胞吸水后，原生质层重新贴壁。":"液泡吸水增大，膨压升高。细胞壁限制了细胞的膨胀。") :
      "水分子仍然进出，两个方向的水量相等，液泡大小基本不变。");
    if (lab.status.textContent!==message) lab.status.textContent=message;
    return {volume};
  }
  return {stop,cues,render:update,reset(){selected=null;lab.set(scene.defaults);},pauseForCue(){selected=null;stop();}};
}
