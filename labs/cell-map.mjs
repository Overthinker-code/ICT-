import { clamp } from "./models.mjs";

// Leader lines terminate on the named structure. Keep the same index across both drawings.
const plantLabels={
  membrane:[126,86,69], nucleus:[151,145,145], cytoplasm:[172,232,225],
  wall:[304,42,40], chloroplast:[267,84,93], vacuole:[272,163,164], mitochondrion:[280,226,233],
};
const animalLabels={membrane:[137,73,54], nucleus:[185,143,150],cytoplasm:[150,209,227],mitochondrion:[295,120,102]};
const prefix="http://www.w3.org/2000/svg";
const css = [
  '.stage[data-panel=cellMap]{display:block;background:white;padding:8px 7px 10px}',
  '.atlas-modes{display:flex;gap:3px;padding:3px;border-radius:10px;background:#f1f5f5}',
  '.atlas-modes button{padding:5px 4px;flex:1;font-size:13px;border:0;min-height:32px;background:transparent;color:#425957}',
  '.atlas-modes button[aria-pressed=true]{background:#fff;color:#00695d;box-shadow:0 1px 5px #1946481c}',
  '.cell-sheet{margin:8px 0 0;text-align:center}',
  '.cell-sheet svg{display:block;margin:auto;width:100%;max-width:610px;overflow:visible}',
  '.cell-sheet strong{display:block;font-size:13px;font-weight:620;color:#2d5252}',
  '.cell-sheet [data-ref]{cursor:pointer;transition:opacity .15s}',
  '.cell-sheet .muted{opacity:.22}',
  '.cell-sheet g[role=button]:focus-visible{outline:none}',
  '.cell-sheet g[role=button]:focus-visible rect,.cell-sheet g[role=button]:hover rect{stroke:#008473;stroke-width:1.7}',
  '.cell-sheet text{font:600 16px system-ui,sans-serif;pointer-events:none}',
  '.cell-pages{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,380px),1fr));gap:4px}',
  '.cell-pages:has(.cell-sheet:only-child) svg{max-height:370px}',
  '.cell-pages:has(.cell-sheet:nth-child(2)) svg{max-height:clamp(204px,31vh,246px)}',
  '.cell-instruction{margin:10px 4px 0;font-size:13px;color:#36514f;line-height:1.6}',
  'main[data-kind=cellMap] .status{font-size:13px;min-height:3.2em}',
].join("\n");

export function cellMap(lab) {
  const {plant,animal,parts}=lab.scene.input;
  const root=lab.stage;
  root.dataset.panel="cellMap";
  function add(tag,container,text='',cls=''){
    const node=document.createElement(tag);
    node.className=cls;node.textContent=text;container.append(node);return node;
  }
  add("style",root,css);
  const modes=add("div",root,"","atlas-modes");
  const note=add("p",root,"","cell-instruction");
  const sheets=add("div",root,"","cell-pages");
  let mode=0,wrong=-1,found=false,previous=-1;
  const labels=[],drawings=[];
  function choose(next) {
    wrong=-1;found=false;mode=next;
    parent.postMessage({type:"learning:practice",active:mode===2},"*");
    lab.set({});
  }
  const switches=["课本标注","聚焦结构","读图自测"].map((label,i)=>lab.button(label,()=>choose(i),false,modes));
  function jump(i){
    wrong=-1;found=false;
    lab.set({part:i});
    if(mode!==2)parent.postMessage({type:"learning:select-step",index:i},"*");
  }
  function pick(i){
    if(mode!==2){jump(i);return;}
    found=i===lab.state.part;
    wrong=found?-1:i;
    lab.set({});
  }
  function sheet(isPlant){
    const body=add("figure",sheets,"","cell-sheet");
    add("strong",body,isPlant?"成熟绿色叶肉细胞":"典型动物细胞");
    const svg=document.createElementNS(prefix,"svg");
    svg.setAttribute("viewBox","0 0 440 274");body.append(svg);
    function paint(tag,attrs,group=svg){
      const node=document.createElementNS(prefix,tag);
      for(const [key,value] of Object.entries(attrs))node.setAttribute(key,value);
      group.append(node);return node;
    }
    function structure(key){
      const group=paint("g",{"data-ref":key});
      const i=parts.findIndex(p=>p.key===key);
      group.onclick=()=>pick(i); drawings.push([i,group]);return group;
    }
    const shape=(d,fill,stroke,width,group)=>paint("path",{d,fill,stroke,"stroke-width":width,"stroke-linejoin":"round","stroke-linecap":"round"},group);
    const ellipse=(cx,cy,rx,ry,fill,stroke,group)=>paint("ellipse",{cx,cy,rx,ry,fill,stroke,"stroke-width":1.6},group);
    const border="M154 50Q129 50 126 83L125 210Q126 242 151 243L289 241Q314 239 313 211L315 84Q317 52 289 51Z";
    const contour="M155 59C195 28 280 35 309 81C343 134 322 190 285 214C240 247 164 245 129 187C104 146 110 86 155 59Z";
    if (isPlant) shape("M145 41Q116 40 115 78L114 216Q116 254 149 254L293 251Q325 250 325 215L326 77Q326 41 292 41Z","#badbc0","#47856a",3,structure("wall"));
    const fill=isPlant?"#f2f6df":"#fff1e0";
    const cytoplasm=structure("cytoplasm");
    shape(isPlant?border:contour,fill,"none",0,cytoplasm);
    for(let i=0;i<86;i++){
      const a=(i*2.39996), r=Math.sqrt(i/86)*92;
      paint("circle",{cx:220+Math.cos(a)*r,cy:141+Math.sin(a)*r,r:i%5?.95:1.55,fill:isPlant?"#9fac66":"#c29064",opacity:.46},cytoplasm);
    }
    shape(isPlant?border:contour,"none","#25776d",3.4,structure("membrane"));
    if(isPlant){
      shape("M184 98Q200 78 236 96Q275 111 282 140Q295 196 251 211Q183 224 171 181Q183 160 175 137Q173 115 184 98Z","#d7f1f4","#5daabb",2,structure("vacuole"));
      const green=structure("chloroplast");
      for(const [x,y,a] of [[267,84,18],[157,80,-38],[150,207,53],[300,167,79],[204,67,3],[214,229,6]]){
        const g=paint("g",{transform:"translate("+x+" "+y+") rotate("+a+")"},green);
        ellipse(0,0,18,8.8,"#99cb70","#487d45",g);
        for(const u of [-9,-2,5]) for(const v of [-3,0,3])shape("M"+u+" "+v+"h4","none","#45793b",1.5,g);
      }
    }
    const nucleus=structure("nucleus");
    const [nx,ny,nr]=isPlant?[151,145,19]:[193,142,40];
    ellipse(nx,ny,nr,nr*1.05,"#d6cce9","#796397",nucleus);
    ellipse(nx+nr*.19,ny+nr*.16,nr*.32,nr*.32,"#9479bc","#8163a7",nucleus);
    for(let j=0;j<5;j++){
      const a=j*1.2566;
      paint("circle",{cx:nx+nr*.68*Math.cos(a),cy:ny+nr*.68*Math.sin(a),r:nr*.08,fill:"#a68bc5"},nucleus);
    }
    const mitochondria=structure("mitochondrion");
    for(const [x,y,a] of isPlant?[[280,226,-22],[146,109,0],[289,109,35]]:[[295,120,-34],[221,69,12],[244,191,28],[145,107,58],[182,206,-5]]){
      const g=paint("g",{transform:"translate("+x+" "+y+") rotate("+a+") scale("+(isPlant?.87:1.14)+")"},mitochondria);
      shape("M-17 1C-16 -11 -4 -5 1 -8S17 -7 17 0C17 8 5 6 1 8S-17 11 -17 1Z","#f4bf89","#a56030",1.6,g);
      shape("M-12 3Q-10 -6 -8 2T-4 1T1 0T6 -1T11 -2","none","#aa622d",1.6,g);
    }
    const targets=isPlant?plantLabels:animalLabels;
    for(const [i,part] of parts.entries()){
      if(!Object.hasOwn(targets,part.key))continue;
      const [x,y,v]=targets[part.key], left=x<220, stop=left?98:342;
      const g=paint("g",{"data-ref":part.key,role:"button",tabindex:0},svg);
      const line=shape("M"+x+" "+y+" L"+(left?107:334)+" "+v+" H"+stop,"none","#788982",1.2,g);
      const dot=paint("circle",{cx:x,cy:y,r:3.1,stroke:"#fff",fill:"#657773","stroke-width":1},g);
      const rect=paint("rect",{x:left?3:342,y:v-17,width:95,height:34,rx:8},g);
      const label=paint("text",{x:left?50:389,y:v+5.5,"text-anchor":"middle"},g);
      g.onclick=()=>pick(i);
      g.onkeydown=e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();pick(i)}};
      labels.push({i,g,line,dot,rect,label});
    }
  }
  if(plant)sheet(true);
  if(animal)sheet(false);
  const next=lab.button("下一处",()=>jump((lab.state.part+1)%parts.length),true);
  const reveal=lab.button("看标注",()=>choose(0));
  return {
    cues:Object.fromEntries(parts.map(({key},i)=>[key,()=>{
      if (mode===2) choose(0);
      return {part:i};
    }])),
    reset(){choose(0);jump(0);},
    render({part}){
      part=clamp(Math.round(part),0,parts.length-1);
      if (previous!==part) {wrong=-1;found=false;previous=part;}
      switches.forEach((s,i)=>s.setAttribute("aria-pressed",String(mode===i)));
      const quiz=mode===2,current=parts[part];
      note.textContent=quiz?"读图找结构　"+current.hint+"，是几号？":"点击图中结构或引线旁的名称，查看对应的讲解。";
      for(const [i,g] of drawings)g.style.opacity=(mode===1&&i!==part&&parts[i].key!=="cytoplasm")?".42":"1";
      for(const {i,g,line,dot,rect,label} of labels){
        const correct=i===part && (!quiz||found),bad=quiz && i===wrong;
        const color=correct?"#006f65":bad?"#a74d29":"#516969";
        g.classList.toggle("muted",mode===1&&i!==part);
        g.setAttribute("aria-label",quiz?"编号 "+(i+1):parts[i].label);
        line.setAttribute("stroke",color);line.setAttribute("stroke-width",correct?2:1.25);dot.setAttribute("fill",color);
        rect.setAttribute("fill",correct||bad?color:"#f3f7f7");
        label.setAttribute("fill",correct||bad?"#fff":"#243e42");
        label.textContent=quiz&&!correct&&!bad?String(i+1):(quiz?(i+1)+" ":"")+parts[i].label;
      }
      next.textContent=quiz?"下一题":"下一处";reveal.hidden=!quiz;
      lab.status.textContent=quiz?(found?"答对了。"+current.hint+"是"+current.label+"。":wrong>=0?"选中的是"+parts[wrong].label+"。再根据作用找一次。":"对照图中形态和位置作答。"):"当前观察 · "+current.label+"。"+current.hint+"。图示仅标主要结构，大小和数量不按比例。";
      return {};
    }
  };
}
