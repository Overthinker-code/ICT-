import { readingScript } from "./format.mjs";
import { solveCircuitNetwork } from "./circuit-network.mjs";

function activateCircuit(scene, solve) {
  const get = id => document.getElementById(id);
  const svg = get("diagram");
  const initial = {voltage:0,internalResistance:0,ratio:1,closed:1,...scene.parameters};
  const values = {...initial};
  let selected=scene.network.probe ?? scene.network.branches.find(b=>b.kind==="resistor")?.id ?? scene.network.branches[0].id;
  const precision = number => number == null ? "未定" : readingText(number);
  const ns="http://www.w3.org/2000/svg";
  function node(tag, attrs, target = svg, content) {
    const el=document.createElementNS(ns,tag);
    for (const [key,value] of Object.entries(attrs)) el.setAttribute(key,String(value));
    if (content!=null) el.textContent=content;
    target.appendChild(el);
    return el;
  }
  const positions = new Map(scene.network.nodes.map((n,i) => {
    if (Number.isFinite(n.x)&&Number.isFinite(n.y)) return [n.id,[53+n.x*474,43+n.y*205]];
    const angle=2*Math.PI*i/scene.network.nodes.length-Math.PI/2;
    return [n.id,[290+187*Math.cos(angle),142+92*Math.sin(angle)]];
  }));
  const pairs=new Map();
  for (const branch of scene.network.branches) {
    const key=[branch.from,branch.to].sort().join("\0");
    if(!pairs.has(key))pairs.set(key,[]);
    pairs.get(key).push(branch.id);
  }
  function drawBranch(b) {
    const [x,y]=positions.get(b.from), [vx,vy]=positions.get(b.to);
    const dx=vx-x,dy=vy-y,len=Math.max(Math.hypot(dx,dy),1);
    const family=pairs.get([b.from,b.to].sort().join("\0"));
    const lane=(family.indexOf(b.id)-(family.length-1)/2)*(b.from<b.to?32:-32);
    const mx=(x+vx)/2-lane*dy/len,my=(y+vy)/2+lane*dx/len;
    const r=Math.min(17,len*.14), ex=dx/len,ey=dy/len;
    const color=b.id===selected?"#00796e":b.open?"#6c8187":"#304e5d";
    node("path",{d:`M${x} ${y} L${mx-r*ex} ${my-r*ey} M${mx+r*ex} ${my+r*ey} L${vx} ${vy}`,stroke:color,fill:"none","stroke-width":2});
    const g=node("g",{transform:`translate(${mx} ${my}) rotate(${Math.atan2(dy,dx)*180/Math.PI})`,stroke:color,"stroke-width":2,fill:b.id===selected?"#dcf4ec":"white"});
    if (b.kind==="voltmeter"||b.kind==="ammeter") {
      node("circle",{r},g);
      node("text",{x:mx,y:my+4.3,"text-anchor":"middle",fill:color,"font-size":Math.min(16,r*1.3)},svg,b.kind==="voltmeter"?"V":"A");
    } else if(b.kind==="switch") {
      node("circle",{cx:-r,r:2.8},g);node("circle",{cx:r,r:2.8},g);
      node("path",{d:`M${-r} 0 L${r} ${b.open?-10:0}`},g);
    } else if(b.kind==="capacitor") {
      node("path",{d:`M${-r} 0 H-3 M3 0 H${r} M-3 -10 V10 M3 -10 V10`,fill:"none"},g);
    } else if(b.kind==="wire") {
      node("path",{d:`M${-r} 0 H${r}`},g);
    } else {
      node("rect",{x:-r,y:-5,width:2*r,height:10,rx:1.5},g);
      if(b.kind==="rheostat") node("path",{d:"M-8 9 L6 -8 m-5 1 l5 -1 l0 5",fill:"none"},g);
    }
    if(b.kind!=="wire"){
      const lx=-dy/len, ly=dx/len, direction=ly>0?-1:1;
      const tx=mx+29*direction*lx,ty=my+26*direction*ly+4;
      const id=node("text",{x:Math.max(38,Math.min(542,tx)),y:Math.max(18,Math.min(280,ty)),"text-anchor":"middle",fill:color,
        "font-size":16,stroke:"#fff","stroke-width":4,"paint-order":"stroke"},svg,b.id);
      if(id.getComputedTextLength()>60){id.setAttribute("textLength",60);id.setAttribute("lengthAdjust","spacingAndGlyphs");}
    }
    const target=node("circle",{cx:mx,cy:my,r:20,fill:"transparent",cursor:"pointer"});
    node("title",{},target,"查看 "+b.id+" 的读数");
    target.onclick=()=>{get("branch").value=b.id;selected=b.id;update();};
  }
  function update() {
    let solution;
    get("ratio-out").textContent=precision(values.ratio*100)+"%";
    get("switch").textContent=values.closed?"断开 "+(scene.network.switchId??""):"闭合 "+(scene.network.switchId??"");
    get("switch").setAttribute("aria-pressed",String(!!values.closed));
    try {
      solution=solve(values,[],scene.network);
      get("warning").textContent="";
    } catch(e) {
      get("warning").textContent=e.message; svg.replaceChildren(); get("inspect").textContent="";get("stats").textContent="";
      parent.postMessage({type:"learning:config",valid:false,values,measurements:{}},"*");
      return;
    }
    const circuit=solution.topology, reading=solution.at(0);
    svg.replaceChildren();
    for(const b of circuit.branches) drawBranch(b);
    for(const n of circuit.nodes){
      const [x,y]=positions.get(n.id);
      node("circle",{cx:x,cy:y,r:4.5,fill:"#284a58"});
      const terminal=n.id===circuit.positive?" ＋":n.id===circuit.negative?" −":"";
      const title=node("text",{x:x>488?x-9:x+9,y:y-9,"text-anchor":x>488?"end":"start",fill:"#173f44","font-size":16,
        stroke:"#ffffff","stroke-width":3,"paint-order":"stroke"},svg,n.id+terminal);
      if(title.getComputedTextLength()>74){title.setAttribute("textLength",74);title.setAttribute("lengthAdjust","spacingAndGlyphs");}
    }
    const b=circuit.branches.find(b=>b.id===selected);
    get("inspect").textContent=b.id+"（"+b.from+" → "+b.to+"）   U = "+precision(b.voltage)+" V     I = "+precision(b.current)+" A";
    get("stats").replaceChildren(...[["端电压",reading.terminalVoltage,"V"],["总电流",reading.totalCurrent,"A"],["负载功率",reading.loadPower,"W"]]
      .map(([label,n,unit])=>{
        const box=document.createElement("div"), title=document.createElement("small"),value=document.createElement("b");
        title.textContent=label;value.textContent=precision(n)+" "+unit;
        box.append(title,value);return box;
      }));
    parent.postMessage({type:"learning:config",values,measurements:{...reading,t:0}},"*");
  }
  for(const branch of scene.network.branches) get("branch").add(new Option(branch.id,branch.id));
  get("branch").value=selected;get("branch").onchange=e=>{selected=e.target.value;update();};
  get("ratio-row").hidden=!scene.network.variable;get("switch").hidden=!scene.network.switchId;
  get("ratio-name").textContent=(scene.network.variable??"滑片")+" 有效比例";
  function sync(){
    get("voltage").value=String(values.voltage);get("ratio").value=String(values.ratio);update();
  }
  get("voltage").onchange=e=>{
    const v=e.target.valueAsNumber;
    if(Number.isFinite(v)&&v>=0&&v<=1000) values.voltage=v;
    sync();
  };
  get("ratio").oninput=e=>{values.ratio=e.target.valueAsNumber;update();};
  get("switch").onclick=()=>{values.closed=1-values.closed;update();};
  get("reset").onclick=()=>{Object.assign(values,initial);sync();};
  addEventListener("message",e=>{
    if(e.source!==parent||e.data?.type!=="learning:init"||!e.data.values)return;
    const v=e.data.values;
    for(const [key,max] of [["voltage",1000],["internalResistance",1e6],["ratio",1],["closed",1]]) {
      if(Number.isFinite(v[key])&&v[key]>=0&&v[key]<=max&&(key!=="closed"||Number.isInteger(v[key])))values[key]=v[key];
    }
    if(Number.isInteger(v.fontSize)&&v.fontSize>=12&&v.fontSize<=22) document.documentElement.style.fontSize=v.fontSize+"px";
    sync();
  });
  sync();
}

export function renderCircuit(scene) {
  const data=JSON.stringify(scene).replaceAll("<","\\u003c");
  return `<!doctype html><html lang="zh-CN" data-paper-canvas data-circuit-network="2"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<style>
:root{font:15px/1.5 system-ui,"PingFang SC",sans-serif;color:#223d43;background:#fff}
*{box-sizing:border-box}body{margin:0 auto;padding:8px 12px;max-width:800px}
svg{display:block;width:100%;height:auto;border:1px solid #e0eae9;border-radius:13px;background:white}
#stats{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));padding:9px 0;margin:9px 0;border-block:1px solid #dfe9e7}
#stats div{padding-inline:9px;min-width:0}#stats div+div{border-left:1px solid #dfe9e7}
#stats small,#stats b{display:block;overflow-wrap:anywhere;font-variant-numeric:tabular-nums}
#stats small{font-size:.76rem;color:#577076}#stats b{color:#007269;font-size:1rem}
.controls,.controls label{display:flex;align-items:center;gap:6px 8px;flex-wrap:wrap;min-width:0}
.controls{font-size:.83rem;margin:10px 0}
input,select,button{font:inherit;color:inherit;max-width:100%;min-width:0}
button,select,input[type=number]{background:white;border-radius:8px;padding:6px 9px;border:1px solid #d4e1df}
#switch{background:#edf7f4;color:#00665c}button,select,input[type=range]{cursor:pointer}
input[type=number]{width:7.3em}input[type=range]{width:min(160px,36vw);accent-color:#00796e}
#inspect{font-variant-numeric:tabular-nums;background:#f4f8f8;padding:9px 12px;border-radius:10px;font-size:.9rem;white-space:pre-wrap;overflow-wrap:anywhere}
#warning{color:#994727}#warning:empty,#inspect:empty,#stats:empty,[hidden]{display:none!important}
@media(max-width:430px){body{padding:6px}#stats div{padding-inline:5px}#stats b{font-size:.88rem}}
</style></head><body>
<svg id="diagram" viewBox="0 0 580 287" role="img" aria-label="电路连接图，圆点代表已连接的节点"></svg><div id="stats"></div>
<div class="controls"><label>观察支路 <select id="branch"></select></label><button id="switch"></button><button id="reset">恢复题设</button></div>
<div id="inspect"></div><div class="controls"><label>电源电动势 <input type="number" id="voltage" min="0" max="1000" step="any"> V</label><label id="ratio-row"><span id="ratio-name"></span><input type="range" id="ratio" min="0" max="1" step=".01"><output id="ratio-out"></output></label></div>
<p id="warning" role="status"></p><script>${readingScript}(${activateCircuit})(${data},${solveCircuitNetwork})</script></body></html>`;
}
