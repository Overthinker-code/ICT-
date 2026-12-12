import { conicHit } from "./conic-hit.mjs";
import { z } from "zod";

export const chordInput = {
  a:z.number().positive().max(1000).describe("水平半轴"),
  b:z.number().positive().max(1000).describe("竖直半轴"),
  p:z.number().min(-2000).max(2000).describe("过点 P 的横坐标"),
  q:z.number().min(-2000).max(2000).describe("过点 P 的纵坐标"),
  angle:z.number().min(0).max(180).default(35).describe("直线方向角（度）"),
};

function mountChord(initial,hit){
  const get=id=>document.getElementById(id),canvas=get("plot"),ctx=canvas.getContext("2d");
  const embedded=window.parent!==window;
  get("heading").hidden=embedded;
  document.body.classList.toggle("embedded",embedded);
  initial={ox:0,oy:0,speed:22,...initial};
  const state={...initial},controls=new Map(),handles=[];
  const teal="#11786d",coral="#c55635",violet="#7358ae",ink="#223d3c";
  const digits=n=>Number.isFinite(n)?String(Number(n.toFixed(3))):"—";
  const base=Math.max(initial.a+Math.abs(initial.ox),initial.b+Math.abs(initial.oy),
    Math.abs(initial.p),Math.abs(initial.q),Math.abs(initial.anchorX??0),Math.abs(initial.anchorY??0),.1);
  const labels={a:"水平半轴 a",b:"竖直半轴 b",p:"横坐标 x",q:"纵坐标 y",angle:"方向角 θ",ox:"中心横坐标",oy:"中心纵坐标",speed:"演示速度（度/秒）"};
  let w=1,h=1,scale=1,cx=0,cy=0,zoom=1,drag=null,frame=0,previous=0,ready=false,lastStamp="";
  const limit=4*base,minAxis=Math.min(.05,initial.a/5,initial.b/5);
  function stop(){cancelAnimationFrame(frame);frame=0;previous=0;get("play").textContent="▶  演示";get("play").setAttribute("aria-pressed","false")}
  function set(key,v){
    const c=controls.get(key);
    state[key]=Math.max(c.min,Math.min(c.max,v));
    c.range.value=state[key];
    c.range.style.setProperty("--progress",100*(state[key]-c.min)/(c.max-c.min)+"%");
    c.input.value=Number(state[key].toPrecision(8));
  }
  for(const key of Object.keys(labels)){
    const min=key==="speed"?1:key==="angle"?0:["a","b"].includes(key)?minAxis:-limit,max=key==="speed"?90:key==="angle"?180:limit;
    const row=document.createElement("div");row.className="control";
    const label=document.createElement("label"),input=document.createElement("input"),range=document.createElement("input");
    label.textContent=labels[key];label.htmlFor="range-"+key;
    range.type="range";range.id=label.htmlFor;input.type="number";input.setAttribute("aria-label",labels[key]+" 数值");
    for(const el of [range,input])Object.assign(el,{min,max,step:"any"});
    row.append(label,input,range);get(key==="speed"||key==="angle"?"direction":key==="ox"||key==="oy"?"center":["a","b"].includes(key)?"axes":"point").append(row);
    controls.set(key,{min,max,range,input});set(key,state[key]);
    range.oninput=()=>{stop();set(key,range.valueAsNumber);draw()};
    input.onchange=()=>{stop();set(key,Number.isFinite(input.valueAsNumber)?input.valueAsNumber:state[key]);draw()};
  }
  function pixel(x,y){return [w/2+(x-cx)*scale,h/2-(y-cy)*scale]}
  function world(x,y){return [cx+(x-w/2)/scale,cy-(y-h/2)/scale]}
  function stroke(a,b,color,width=1,dash=[]){ctx.beginPath();ctx.setLineDash(dash);ctx.strokeStyle=color;ctx.lineWidth=width;ctx.moveTo(...a);ctx.lineTo(...b);ctx.stroke();ctx.setLineDash([])}
  function mark(x,y,name,color,key,square=false,offset=[8,-10]){
    if(!Number.isFinite(x)||!Number.isFinite(y))return;
    const [u,v]=pixel(x,y);ctx.beginPath();
    if(square){ctx.rect(u-4,v-4,8,8);ctx.fillStyle="white";ctx.strokeStyle=color}
    else{ctx.arc(u,v,key==="p"?6:4.8,0,Math.PI*2);ctx.fillStyle=color;ctx.strokeStyle="white"}
    ctx.fill();ctx.lineWidth=2;ctx.stroke();ctx.font="italic bold 16px Georgia";ctx.fillStyle=color;
    ctx.lineWidth=3;ctx.strokeStyle="white";ctx.strokeText(name,u+offset[0],v+offset[1]);ctx.fillText(name,u+offset[0],v+offset[1]);
    if(key)handles.push({u,v,key});
  }
  function draw(){
    w=canvas.clientWidth;h=canvas.clientHeight;if(w<=58||h<=43)return;
    const dpr=Math.min(2,devicePixelRatio||1);
    if(canvas.width!==Math.round(w*dpr)||canvas.height!==Math.round(h*dpr)){canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr)}
    ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,w,h);
    scale=Math.min((w-55)/(base*2.5),(h-40)/(base*2.15))*zoom;
    handles.length=0;
    const raw=55/scale,pow=10**Math.floor(Math.log10(raw)),step=([1,2,5,10].find(v=>v*pow>=raw)||10)*pow;
    const [xmin,ymax]=world(0,0),[xmax,ymin]=world(w,h),O=pixel(0,0);
    ctx.font="11px system-ui";ctx.fillStyle="#758580";
    for(let i=Math.ceil(xmin/step);i<=Math.floor(xmax/step);i++){const x=pixel(i*step,0)[0];if(get("grid").checked)stroke([x,0],[x,h],"#e8eeee");if(i && get("grid").checked)ctx.fillText(digits(i*step),x+4,Math.max(13,Math.min(h-5,O[1]+15)))}
    for(let i=Math.ceil(ymin/step);i<=Math.floor(ymax/step);i++){const y=pixel(0,i*step)[1];if(get("grid").checked)stroke([0,y],[w,y],"#e8eeee");if(i && get("grid").checked)ctx.fillText(digits(i*step),Math.max(3,Math.min(w-30,O[0]+5)),y-4)}
    stroke([0,O[1]],[w,O[1]],"#adbebd");stroke([O[0],0],[O[0],h],"#adbebd");
    const {a,b,angle,ox,oy}=state,p=state.p-ox,q=state.q-oy,th=angle*Math.PI/180,dx=Math.cos(th),dy=Math.sin(th);
    ctx.beginPath();ctx.ellipse(...pixel(ox,oy),a*scale,b*scale,0,0,2*Math.PI);ctx.fillStyle="#167b6810";ctx.fill();ctx.lineWidth=2.6;ctx.strokeStyle=teal;ctx.stroke();
    const factor=Math.hypot(p/a,q/b)/2;
    if(get("locus").checked && factor>0){
      ctx.beginPath();ctx.lineWidth=2;ctx.strokeStyle=violet;ctx.setLineDash([5,4]);let next=true;
      for(let i=0;i<=540;i++){const t=i*Math.PI/270,x=p/2+a*factor*Math.cos(t),y=q/2+b*factor*Math.sin(t);
        if((x/a)**2+(y/b)**2>1+1e-10){next=true;continue}
        if(next)ctx.moveTo(...pixel(x+ox,y+oy));else ctx.lineTo(...pixel(x+ox,y+oy));next=false}
      ctx.stroke();ctx.setLineDash([]);
    }
    const reach=Math.hypot(w,h)/scale+Math.hypot(state.p-cx,state.q-cy);
    stroke(pixel(state.p-reach*dx,state.q-reach*dy),pixel(state.p+reach*dx,state.q+reach*dy),"#b79b85",1.4,[6,5]);
    const mat=[[-1,0,0],[0,1/(a*a),0],[0,0,1/(b*b)]];
    const ends=[0,1].map(k=>hit(mat,p,q,dx,dy,k).map((n,i)=>n+(i?oy:ox)));
    const [[ax,ay],[bx,by]]=ends,length=Math.hypot(ax-bx,ay-by),mx=(ax+bx)/2,my=(ay+by)/2;
    const anchor=Number.isFinite(state.anchorX)&&Number.isFinite(state.anchorY);
    let area, chordName="";
    const tangent=length<1e-8*Math.max(a,b);
    if(Number.isFinite(length)){
      if(anchor){
        area=Math.abs((ax-state.anchorX)*(by-state.anchorY)-(bx-state.anchorX)*(ay-state.anchorY))/2;
        ctx.beginPath();ctx.moveTo(...pixel(state.anchorX,state.anchorY));ctx.lineTo(...pixel(ax,ay));ctx.lineTo(...pixel(bx,by));ctx.closePath();ctx.fillStyle="#d99a422b";ctx.fill();
      }
      const isP=(x,y)=>Math.hypot(x-state.p,y-state.q)<1e-7*Math.max(a,b);
      const uName=anchor?(isP(ax,ay)?"":isP(bx,by)?"B":"U"):"A";
      const vName=anchor?(isP(bx,by)?"":isP(ax,ay)?"B":"V"):"B";
      stroke(pixel(ax,ay),pixel(bx,by),coral,3.4);
      // If P coincides with an endpoint, its drag handle takes precedence.
      chordName=tangent?"":isP(ax,ay)?"PB":isP(bx,by)?(anchor?"PB":"AP"):(anchor?"UV":"AB");
      if(!isP(ax,ay)) mark(ax,ay,uName,coral,"angle");
      if(!tangent&&!isP(bx,by)) mark(bx,by,vName,coral,"angle");
      if(!tangent)mark(mx,my,"M",violet,null,false,[-17,19]);
    }
    get("chord-name").textContent=chordName?"弦 "+chordName:tangent?"切线":"直线";
    get("length-label").textContent=chordName?"弦长 |"+chordName+"|":"弦长";
    if(anchor)mark(state.anchorX,state.anchorY,"A","#a06923",null,false,[-18,-9]);
    get("area-field").hidden=!anchor;get("area").textContent=digits(area);
    const measurements={intersectionCount:!Number.isFinite(length)?0:tangent?1:2,
      eccentricity:Math.sqrt(Math.max(0,1-(Math.min(a,b)/Math.max(a,b))**2)),
      ...(Number.isFinite(length)?{chordLength:length,midX:mx,midY:my}:{}),
      ...(Number.isFinite(area)?{triangleArea:area}:{})};
    const values=Object.fromEntries([...controls.keys()].map(k=>[k,state[k]]));
    if(anchor)Object.assign(values,{anchorX:state.anchorX,anchorY:state.anchorY});
    values.grid=get("grid").checked;values.focus=get("focus").checked;values.locus=get("locus").checked;
    const stamp=JSON.stringify([values,measurements]);
    if(ready&&stamp!==lastStamp){parent.postMessage({type:"learning:config",values,measurements},"*");}
    lastStamp=stamp;
    if(get("focus").checked){const f=Math.sqrt(Math.abs(a*a-b*b));for(const sign of [-1,1])mark(ox+(a>=b?sign*f:0),oy+(b>a?sign*f:0),sign<0?"F₁":"F₂","#617a78",null)}
    mark(ox,oy,"C",teal,"center",true);mark(ox-a,oy,"a",teal,"a",true,[-16,-9]);mark(ox,oy-b,"b",teal,"b",true,[8,16]);mark(state.p,state.q,"P",ink,"p");
    get("len").textContent=digits(length);get("mid").textContent=Number.isFinite(mx)?"("+digits(mx)+", "+digits(my)+")":"—";
    get("case").textContent=!Number.isFinite(length)?"无实交点":tangent?"相切":"两点相交";
    const squared=(axis,offset)=>offset?"("+axis+(offset<0?" + ":" − ")+digits(Math.abs(offset))+")²":axis+"²";
    const square=v=>String(Number((v*v).toPrecision(6)));
    get("eq").textContent=squared("x",ox)+" / "+square(a)+" + "+squared("y",oy)+" / "+square(b)+" = 1";
    get("zoom").textContent=Math.round(zoom*100)+"%";
  }
  function pos(e){const r=canvas.getBoundingClientRect();return [e.clientX-r.left,e.clientY-r.top]}
  function nearest(x,y){return handles.map(k=>({...k,d:Math.hypot(k.u-x,k.v-y)})).filter(k=>k.d<15).sort((a,b)=>a.d-b.d)[0]}
  canvas.onpointerdown=e=>{if(e.button!==0)return;stop();const [x,y]=pos(e);drag={id:e.pointerId,key:nearest(x,y)?.key||"pan",x,y};canvas.setPointerCapture(e.pointerId);canvas.style.cursor="grabbing"};
  canvas.onpointermove=e=>{const [x,y]=pos(e);if(!drag){canvas.style.cursor=nearest(x,y)?"move":"grab";return}if(drag.id!==e.pointerId)return;
    const [u,v]=world(x,y);
    if(drag.key==="p"){set("p",u);set("q",v)}
    else if(drag.key==="center"){set("ox",u);set("oy",v)}
    else if(drag.key==="a")set("a",Math.abs(u-state.ox));else if(drag.key==="b")set("b",Math.abs(v-state.oy));
    else if(drag.key==="angle")set("angle",(Math.atan2(v-state.q,u-state.p)*180/Math.PI+180)%180);
    else{cx-=(x-drag.x)/scale;cy+=(y-drag.y)/scale}
    drag.x=x;drag.y=y;draw();
  };
  canvas.onlostpointercapture=()=>{drag=null;canvas.style.cursor="grab"};
  function magnify(factor,x=w/2,y=h/2){const next=Math.max(.2,Math.min(8,zoom*factor)),k=next/zoom;cx+=(x-w/2)/scale*(1-1/k);cy-=(y-h/2)/scale*(1-1/k);zoom=next;draw()}
  canvas.onwheel=e=>{e.preventDefault();magnify(Math.exp(-Math.max(-150,Math.min(150,e.deltaY))*.0025),...pos(e))};
  get("plus").onclick=()=>magnify(1.25);get("minus").onclick=()=>magnify(.8);
  get("zoom").onclick=()=>{cx=cy=0;zoom=1;draw()};
  canvas.onkeydown=e=>{
    if(e.ctrlKey||e.metaKey||e.altKey)return;
    if(e.key==="+"||e.key==="=")magnify(1.25);
    else if(e.key==="-")magnify(.8);
    else if(e.key==="0")get("zoom").click();
    else {
      const pan={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,1],ArrowDown:[0,-1]}[e.key];
      if(!pan)return;
      cx+=pan[0]*24/scale;cy+=pan[1]*24/scale;draw();
    }
    e.preventDefault();
  };
  get("reset").onclick=()=>{
    stop();
    for(const key of controls.keys())set(key,initial[key]);
    for(const id of ["grid","focus","locus"])get(id).checked=initial[id]??(id!=="focus");
    cx=cy=0;zoom=1;draw();
  };
  get("play").onclick=()=>{if(frame){stop();return}get("play").textContent="Ⅱ  暂停";get("play").setAttribute("aria-pressed","true");
    function tick(now){if(previous)set("angle",(state.angle+Math.min(now-previous,100)*state.speed/1000)%180);previous=now;draw();frame=requestAnimationFrame(tick)}
    frame=requestAnimationFrame(tick);
  };
  for(const id of ["grid","focus","locus"])get(id).onchange=draw;
  addEventListener("message",e=>{
    if(e.source!==parent)return;
    if(e.data?.type==="learning:pause-demo"){stop();return}
    if(e.data?.type!=="learning:init")return;
    for(const [key] of controls)if(Number.isFinite(e.data.values?.[key]))set(key,e.data.values[key]);
    for(const key of ["grid","focus","locus"])if(typeof e.data.values?.[key]==="boolean")get(key).checked=e.data.values[key];
    ready=false;draw();ready=true;
  });
  document.addEventListener("visibilitychange",()=>{if(document.hidden)stop()});
  new ResizeObserver(draw).observe(canvas);draw();ready=true;
}
const style=`
:root{color-scheme:light;font:14px/1.5 system-ui,"PingFang SC",sans-serif;color:#172b2e;background:white;--teal:#08766a;--edge:#e1e8e8;--muted:#52666a;--wash:#f6f9f9}
*{box-sizing:border-box}body,h1,h2,p{margin:0}button,input{font:inherit;accent-color:var(--teal)}
button{cursor:pointer;border:0;color:var(--teal);padding:7px 11px;background:var(--wash);border-radius:9px;font-size:13px}
button:hover{background:#e7f3f0}button:focus-visible,input:focus-visible,canvas:focus-visible{outline:2px solid var(--teal);outline-offset:1px}
main{max-width:1230px;margin:auto;padding:clamp(10px,1.7vw,24px)}.embedded main{padding:0}
header{padding:10px 4px 20px}h1{font-size:clamp(22px,2.4vw,30px);letter-spacing:.015em}header small{font-size:13px;color:var(--muted)}
.layout{display:grid;grid-template-columns:minmax(0,1fr) 310px;border:1px solid var(--edge);border-radius:15px;overflow:hidden}
.embedded .layout{border-radius:0;border:0}.drawing{min-width:0}
.fighead,.under,.sidehead,.legend,.toggles{display:flex;align-items:center;gap:7px 12px;flex-wrap:wrap}
.fighead,.under,.sidehead{justify-content:space-between}
.fighead{padding:9px 14px;border-bottom:1px solid var(--edge)}
#eq{font:italic 18px/1.4 Georgia,"Times New Roman",serif;font-variant-numeric:tabular-nums;overflow-wrap:anywhere}
.legend{font-size:12px;color:var(--muted)}
.legend span:before{content:"";display:inline-block;width:16px;border-top:2.5px solid var(--line);vertical-align:middle;margin-right:5px}
.legend span:last-child:before{border-top-style:dashed}
.stage{position:relative;background:white}
canvas{display:block;width:100%;height:clamp(300px,55vh,570px);touch-action:none;cursor:grab}
.zoom{display:flex;position:absolute;right:10px;bottom:10px;background:#ffffffef;border:1px solid var(--edge);border-radius:10px;box-shadow:0 1px 5px #19393b0d}
.zoom button{padding:0 8px;min-width:32px;height:32px;background:transparent;font-size:17px}
.zoom button:hover{background:var(--wash)}.zoom #zoom{font-size:12px;font-variant-numeric:tabular-nums;min-width:47px;padding:0}
.under{padding:8px 14px;border-top:1px solid var(--edge);font-size:12px;color:var(--muted)}
.toggles label{display:flex;gap:4px;align-items:center;cursor:pointer}.toggles input{margin:0;width:14px;height:14px}
.stats{display:grid;grid-template-columns:1fr 1.4fr 1fr;padding:12px 0;border-block:1px solid var(--edge)}
.stats:has(#area-field:not([hidden])){grid-template-columns:1fr 1.4fr 1fr 1fr}
.stats div{padding:0 13px;min-width:0}.stats div+div{border-left:1px solid var(--edge)}
.stats small{display:block;color:var(--muted);line-height:1.5}
.stats strong{display:block;font-size:clamp(15px,2.6vw,19px);font-weight:600;overflow-wrap:anywhere;font-variant-numeric:tabular-nums}
#len{color:#b14d28}#mid{color:#7358ae}#area{color:var(--teal)}
aside{padding:12px 14px;border-left:1px solid var(--edge)}h2{font-size:15px}.sidehead{margin-bottom:12px}
#play{background:var(--teal);color:white}#play:hover{background:#005e55}
.groups{display:grid;gap:9px;grid-template-columns:minmax(0,1fr)}
fieldset{border:0;background:var(--wash);border-radius:12px;margin:0;padding:10px 12px;min-width:0}
legend{float:left;color:var(--teal);font-size:12px;font-weight:600;margin-bottom:6px;padding:0}
.control{clear:both;display:grid;grid-template-columns:minmax(0,1fr) 98px;gap:1px 6px;align-items:center}
.control + .control{margin-top:7px}
.control label{font-size:12px;color:var(--muted)}
.control input[type=number]{appearance:textfield;width:100%;border:1px solid var(--edge);border-radius:7px;background:white;padding:3px 6px;color:#163f41;text-align:right;font-size:13px;font-variant-numeric:tabular-nums}
.control input[type=number]::-webkit-inner-spin-button{appearance:none}
.control input[type=range]{appearance:none;grid-column:1/-1;width:100%;height:22px;margin:0;border:0;background:linear-gradient(to right,var(--teal) var(--progress),#dbe5e4 var(--progress)) center/100% 5px no-repeat;cursor:pointer}
.control input[type=range]::-webkit-slider-thumb{appearance:none;width:16px;height:16px;border:1px solid #c4d3d2;border-radius:50%;background:white;box-shadow:0 1px 3px #0c353629}
.control input[type=range]::-moz-range-thumb{width:15px;height:15px;border:1px solid #c4d3d2;border-radius:50%;background:white;box-shadow:0 1px 3px #0c353629}
@media(max-width:860px){
.layout{grid-template-columns:minmax(0,1fr)}aside{border:0}.groups{grid-template-columns:repeat(2,minmax(0,1fr))}
canvas{height:clamp(218px,42vh,430px)}.legend{font-size:11px;gap:6px 10px}
}
@media(max-width:480px){
main{padding:6px}aside{padding:10px}.fighead,.under{padding:8px 10px}.legend{order:2;width:100%}#eq{font-size:16px}
.groups{grid-template-columns:minmax(0,1fr)}.stats div{padding:0 8px}.stats small{font-size:11px}
.stats:has(#area-field:not([hidden])){grid-template-columns:repeat(2,minmax(0,1fr));gap:8px 0}
.stats div:nth-child(3){border-left:none}.toggles{gap:14px}canvas{height:clamp(210px,36vh,335px)}
}
`;
export function chordView(initial){
  const title="椭圆动弦与中点轨迹";
  const html=`<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title><style>${style}</style><main>
<header id="heading"><small>数学画板 / 解析几何</small><h1>${title}</h1></header>
<div class="layout"><section class="drawing"><div class="fighead"><strong id="eq"></strong><div class="legend"><span style="--line:#11786d">椭圆</span><span style="--line:#c55635" id="chord-name">弦</span><span style="--line:#7358ae">中点轨迹</span></div><button id="reset">恢复题设</button></div>
<div class="stage"><canvas id="plot" tabindex="0" aria-label="椭圆动弦，可拖动点 P、交点和半轴手柄"></canvas><div class="zoom"><button id="minus" aria-label="缩小">−</button><button id="zoom" aria-label="恢复视野" title="恢复视野"></button><button id="plus" aria-label="放大">＋</button></div></div>
<div class="under"><span>拖 C 平移椭圆 · 拖 P 改定点 · 拖另一交点转弦</span><div class="toggles"><label><input id="locus" type="checkbox" checked>轨迹</label><label><input id="focus" type="checkbox">焦点</label><label><input id="grid" type="checkbox" checked>网格</label></div></div>
<div class="stats"><div><small id="length-label">弦长</small><strong id="len"></strong></div><div><small>中点 M</small><strong id="mid"></strong></div><div id="area-field" hidden><small>三角形面积</small><strong id="area"></strong></div><div><small>直线与椭圆</small><strong id="case"></strong></div></div></section>
<aside><div class="sidehead"><h2>参数调节</h2><button id="play" aria-pressed="false">▶  演示</button></div><div class="groups"><fieldset class="group" id="direction"><legend>动弦</legend></fieldset><fieldset class="group" id="axes"><legend>椭圆</legend></fieldset><fieldset class="group" id="center"><legend>中心 C</legend></fieldset><fieldset class="group" id="point"><legend>过点 P</legend></fieldset></div></aside></div></main>
<script>(${mountChord})(${JSON.stringify(initial).replaceAll("<","\\u003c")},${conicHit})</script></html>`;
  return {title,topic:"解析几何",summary:"椭圆水平半轴 "+initial.a+"，竖直半轴 "+initial.b+"，直线过 P("+initial.p+","+initial.q+")，初始方向角 "+initial.angle+"°。",html,defaults:{},preferenceKeys:[]};
}
export function registerChord(mcp){
  mcp.registerTool("explore_ellipse_chord",{description:"按题设演示中心在原点的轴对齐椭圆、过点动弦及中点轨迹，可在图上调整半轴、定点和割线方向。",inputSchema:chordInput},args=>{
    const result=chordView(args);
    return {structuredContent:result,content:[{type:"text",text:result.summary}]};
  });
}
