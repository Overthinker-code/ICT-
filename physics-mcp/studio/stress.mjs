// A rotated ideal linear retarder between two ideal polarizers. In the plate
// basis the two amplitude projections add as a + b exp(i · 2πΔ/λ).
// Wyant, Optics 505, Waves and Polarization, WP-5, pp. 7–8:
// https://wp.optics.arizona.edu/jcwyant/wp-content/uploads/sites/13/2016/08/1Waves-and-Polarization.pdf#page=7
export function stressReading({axis,analyzer,retardation}){
  const t=axis*Math.PI/180, u=analyzer*Math.PI/180;
  const clear=Math.cos(u)**2, coupling=Math.sin(2*t)*Math.sin(2*(t-u));
  function intensity(lambda){
    const value=clear-coupling*Math.sin(Math.PI*retardation/lambda)**2;
    return value<1e-15?0:value>1-1e-15?1:value;
  }
  return {red:intensity(650),green:intensity(530),blue:intensity(460)};
}

// Prescribed spatial variation for illustration only. The center section
// spans every legal Δ once, so any saved reading has an exact location.
function pathAt(x,y){
  const v=2*y-1;
  const pocket=Math.exp(-(((x-.47)/.17)**2));
  const side=Math.sin(2*Math.PI*x);
  const d=x+v*v*x*(1-x)*(1.45*pocket+.64*side);
  return 2000*Math.min(1,Math.max(0,d));
}

function mountStress({current,original},reading,field){
  const el=id=>document.getElementById(id);
  const live=parent!==window;
  if(live)el("heading").hidden=true;
  const sample=el("sample"),section=el("section");
  const paint=sample.getContext("2d"),stripe=section.getContext("2d");
  const limits={axis:180,analyzer:180,retardation:2000};
  const keys=Object.keys(limits);
  const channels=["red","green","blue"];
  const allowed=(key,value)=>Number.isFinite(value)&&value>=0&&value<=limits[key];
  const clamp=(v,max=1)=>Math.max(0,Math.min(max,v));
  const nice=n=>Number(n.toFixed(2));
  const text=(id,v)=>{if(el(id).textContent!==String(v))el(id).textContent=v;};
  const point={x:current.retardation/2000,y:.5};
  const p={...current};
  let mode="striped",focus="",valid=true,frame,previous=0,lastReport=0;
  let paletteKey="",imageKey="",pixels,paths,band;
  const colors=new Uint8ClampedArray(2001*4);
  const gamma=c=>Math.round(255*(c<=.0031308?12.92*c:1.055*c**(1/2.4)-.055));
  const css=rgb=>"rgb("+channels.map(c=>gamma(rgb[c])).join(",")+")";
  function buildPalette(){
    const key=p.axis+","+p.analyzer;
    if(key===paletteKey)return;
    paletteKey=key;
    for(let d=0;d<=2000;d++){
      const m=reading({axis:p.axis,analyzer:p.analyzer,retardation:d}),j=4*d;
      colors[j]=gamma(m.red);colors[j+1]=gamma(m.green);colors[j+2]=gamma(m.blue);colors[j+3]=255;
    }
  }
  function paintRow(row,index,u,v){
    const j=4*Math.round(field(u,v));
    row[index]=colors[j];row[index+1]=colors[j+1];row[index+2]=colors[j+2];row[index+3]=255;
  }
  function drawSwatches(rgb){
    const w=sample.width,h=sample.height;
    if(mode==="uniform"){
      imageKey="";
      paint.fillStyle=stripe.fillStyle=css(rgb);
      paint.fillRect(0,0,w,h);stripe.fillRect(0,0,w,1);
    }else{
      buildPalette();
      if(imageKey!==paletteKey){
        imageKey=paletteKey;
        const out=pixels.data;
        for(let i=0;i<paths.length;i++){
          const j=4*paths[i],k=4*i;
          out[k]=colors[j];out[k+1]=colors[j+1];out[k+2]=colors[j+2];out[k+3]=255;
        }
        paint.putImageData(pixels,0,0);
      }
      for(let i=0;i<w;i++)paintRow(band.data,4*i,i/(w-1),point.y);
      stripe.putImageData(band,0,0);
    }
    const board=el("field");
    board.style.setProperty("--u",point.x*100+"%");
    board.style.setProperty("--v",point.y*100+"%");
    board.dataset.mode=mode;
    el("swatch").style.background=css(rgb);
  }
  function resize(){
    const scale=Math.min(2,window.devicePixelRatio||1);
    const w=Math.max(2,Math.round(sample.clientWidth*scale)),h=Math.max(2,Math.round(sample.clientHeight*scale));
    if(pixels&&w===sample.width&&h===sample.height)return;
    sample.width=section.width=w;sample.height=h;section.height=1;
    pixels=paint.createImageData(w,h);paths=new Uint16Array(w*h);band=stripe.createImageData(w,1);
    for(let j=0;j<h;j++)for(let i=0;i<w;i++)paths[j*w+i]=Math.round(field(i/(w-1),j/(h-1)));
    imageKey="";
    drawSwatches(reading(p));
  }
  function report(){
    if(live)parent.postMessage({type:"learning:config",valid,values:{...p,fontSize:Number(el("size").value)},measurements:{...reading(p),t:0},
      camera:{kind:"plot",x:point.x,y:point.y,scale:1,focus:mode}},"*");
  }
  function note(){
    if(focus==="polarizers")return "起偏器固定在 0°。点「零光程差」去掉薄片的延迟，再转动检偏器，观察两片正交时的消光。";
    if(focus==="plate")return "拖动中间的透明薄片。两个主轴分量累积的相位差为 2πΔ/λ。固定光程差，试着从 0° 转到 45°。";
    if(focus==="colors")return "横截面取自虚线这一行。点选不同位置，比较三个波长的透射比例。起偏器后的各色光强均取 1。";
    if(mode==="uniform")return p.retardation===0?
      "薄片不引入延迟，三色的透射比例相同。转动检偏器，只改变明暗。":
      "均匀片的光程差处处相同，整片一起变化。两片正交时，转动薄片主要改变明暗，颜色比例不变。";
    if(p.axis%90===0 || (p.axis-p.analyzer)%90===0)
      return "薄片主轴与某片透振轴重合或垂直，条纹消失。试把薄片转到 45°，检偏器转到 90°。";
    return "拖动光斑取样。这里假设受力让各处光程差不同，出现彩色条纹。切换「均匀片」可对照整片一起转动的效果。";
  }
  function render(send=true){
    const m=reading(p);
    drawSwatches(m);
    for(const key of keys){
      const field=el("number-"+key),range=el("range-"+key);
      if(document.activeElement!==field)field.value=nice(p[key]);
      range.value=p[key];range.style.setProperty("--pct",100*p[key]/limits[key]+"%");
      if(key!=="retardation"){
        el("rotor-"+key).setAttribute("transform","rotate("+p[key]+" 60 60)");
        text(key+"-angle",nice(p[key])+"°");
        el(key).setAttribute("aria-valuenow",p[key]);
      }
    }
    for(const key of channels){
      text(key,nice(m[key]*100)+"%");
      el(key+"-bar").style.width=m[key]*100+"%";
    }
    for(const view of ["striped","uniform"])el(view).setAttribute("aria-pressed",String(view===mode));
    text("caption",mode==="striped"?"所选光程差":"整片光程差");
    text("delta",nice(p.retardation)+" nm");
    text("guide",note());
    const description="光程差 "+nice(p.retardation)+" 纳米";
    for(const target of [sample,section]){
      target.setAttribute("aria-valuetext",description);
      target.setAttribute("aria-valuenow",p.retardation);
    }
    el("lab").dataset.focus=focus;
    if(send)report();
  }
  function pause(){
    if(frame!==undefined)cancelAnimationFrame(frame);
    frame=undefined;text("play","转动薄片");
  }
  function control(){
    pause();focus="";valid=true;text("error","");
  }
  function locate(d){
    p.retardation=d;point.x=d/2000;point.y=.5;
  }
  function set(key,value){
    control();
    if(key==="retardation")locate(value);else p[key]=value;
    render();
  }
  function load(base,values={},camera){
    control();
    for(const key of keys)p[key]=allowed(key,values?.[key])?values[key]:base[key];
    locate(p.retardation);
    if(camera?.kind==="plot"&&["uniform","striped"].includes(camera.focus)) {
      mode=camera.focus;
      const {x,y}=camera;
      if([x,y].every(v=>Number.isFinite(v)&&v>=0&&v<=1)&&
          (mode==="uniform"||Math.abs(field(x,y)-p.retardation)<=.50001)){
        point.x=x;point.y=y;
      }
    }
    render();
  }
  function drag(node,update){
    function move(e){
      const b=node.getBoundingClientRect();
      update(clamp((e.clientX-b.left)/b.width),clamp((e.clientY-b.top)/b.height));
    }
    node.onpointerdown=e=>{
      if(e.button!==0||!e.isPrimary)return;
      node.setPointerCapture(e.pointerId);move(e);
    };
    node.onpointermove=e=>{if(node.hasPointerCapture(e.pointerId))move(e);};
  }
  function keyboard(node,key){
    node.onkeydown=e=>{
      const d=(key==="retardation"?10:1)*(e.shiftKey?5:1);
      const values={ArrowUp:p[key]+d,ArrowRight:p[key]+d,ArrowDown:p[key]-d,ArrowLeft:p[key]-d,Home:0,End:limits[key]};
      if(Object.hasOwn(values,e.key)){e.preventDefault();set(key,clamp(values[e.key],limits[key]));}
    };
  }
  for(const key of ["axis","analyzer"]){
    const knob=el(key);
    keyboard(knob,key);
    drag(knob,(x,y)=>{
      if(Math.hypot(x-.5,y-.5)<.08)return;
      const raw=(Math.atan2(x-.5,.5-y)*180/Math.PI+360)%180;
      const nearest=Math.round(raw/45)*45;
      set(key,Math.abs(nearest-raw)<2?nearest:Math.round(raw));
    });
  }
  function probe(x,y){
    control();
    if(mode==="striped"){
      point.x=x;point.y=y;
      p.retardation=Math.round(field(x,y));
    }else{point.x=x;point.y=y;}
    render();
  }
  drag(sample,probe);
  drag(section,x=>probe(x,point.y));
  for(const node of [sample,section])keyboard(node,"retardation");
  for(const key of keys){
    const numeric=el("number-"+key);
    el("range-"+key).oninput=e=>set(key,e.target.valueAsNumber);
    numeric.onfocus=pause;
    numeric.oninput=()=>{
      control();
      if(!allowed(key,numeric.valueAsNumber)){
        valid=false;text("error","请输入 0 至 "+limits[key]+" 之间的数值。");report();return;
      }
      set(key,numeric.valueAsNumber);
    };
    numeric.onblur=()=>{numeric.value=nice(p[key]);if(!valid){control();report();}};
    numeric.onkeydown=e=>{if(e.key==="Enter")numeric.blur();};
  }
  for(const view of ["uniform","striped"])el(view).onclick=()=>{control();if(mode!=="striped"&&view==="striped")locate(p.retardation);mode=view;render();};
  el("reset").onclick=()=>{mode="striped";load(original);};
  el("clear").onclick=()=>{mode="uniform";set("retardation",0);};
  el("cross").onclick=()=>set("analyzer",90);
  el("play").onclick=()=>{
    if(frame!==undefined){pause();report();return;}
    control();text("play","暂停");
    if(p.axis===180)p.axis=0;
    previous=performance.now();
    function tick(now){
      p.axis=Math.min(180,p.axis+Math.min(60,Math.max(0,now-previous))*.016);
      previous=now;
      if(p.axis===180){pause();render();return;}
      render(now-lastReport>160);
      if(now-lastReport>160)lastReport=now;
      frame=requestAnimationFrame(tick);
    }
    frame=requestAnimationFrame(tick);
  };
  function size(n){
    if(Number.isInteger(n)&&n>=12&&n<=22){el("size").value=n;document.documentElement.style.fontSize=n+"px";}
  }
  el("size").oninput=()=>{size(el("size").valueAsNumber);report();};
  addEventListener("visibilitychange",()=>{if(document.hidden){pause();report();}});
  addEventListener("message",e=>{
    if(e.source!==parent)return;
    const d=e.data;
    if(d?.type==="learning:init"){size(d.values?.fontSize);load(current,d.values,d.camera);}
    if(d?.type==="learning:pause-demo"){pause();report();}
    if(d?.type==="learning:cue"&&Array.isArray(d.actions)){
      const cue=d.actions.find(action=>action?.kind==="plot"&&["polarizers","plate","colors"].includes(action.key));
      if(cue){pause();focus=cue.key;render(false);}
      parent.postMessage({type:"learning:cue-result",ticket:d.ticket,applied:!d.actions.length||!!cue},"*");
    }
  });
  resize();render(false);
  new ResizeObserver(resize).observe(sample);
}

function dial(key,name){
  const active=key!=="source",plastic=key==="axis",tint=plastic?"#ffcf82":"#76e6db";
  let marks="",wires="";
  for(let a=0;a<360;a+=10)marks+=`<path d="M60 12v${a%30?3:6}" transform="rotate(${a} 60 60)"/>`;
  for(let x=-30;x<=30;x+=6){
    const r=Math.sqrt(35*35-x*x);
    wires+=`<line x1="${60+x}" x2="${60+x}" y1="${60-r}" y2="${60+r}"/>`;
  }
  return `<div class="instrument" id="box-${key}">
    <svg viewBox="0 0 120 120" id="${key}" aria-label="${name}" ${active?'role="slider" tabindex="0" aria-valuemin="0" aria-valuemax="180"':'role="img"'}>
      <defs>
        <linearGradient id="edge-${key}" x1="0" y1="0" x2=".9" y2="1">
          <stop stop-color="#fff"/><stop offset=".18" stop-color="#9dabb1"/><stop offset=".52" stop-color="#415868"/><stop offset=".8" stop-color="#c3d3d8"/><stop offset="1" stop-color="#5b7280"/>
        </linearGradient>
        <linearGradient id="face-${key}" x1="0" y1=".85" x2=".9" y2=".1">
          <stop stop-color="#116479"/><stop offset=".48" stop-color="#1b4351"/><stop offset=".49" stop-color="#496e7c"/><stop offset="1" stop-color="#1a3648"/>
        </linearGradient>
      </defs>
      <circle cx="60" cy="60" r="53" fill="url(#edge-${key})"/>
      <circle cx="60" cy="60" r="49.5" fill="#0e2230"/>
      <g fill="none" stroke="#bcd4de" stroke-width=".9">${marks}</g>
      <g id="rotor-${key}">${plastic?
        '<rect x="30" y="30" width="60" height="60" rx="5" fill="url(#face-axis)" stroke="#ffd89c" stroke-width="1.6"/><path d="M34 59L59 34M43 86L86 43" stroke="#f1fff8" stroke-width="3" opacity=".18"/><path d="M32 60H88" stroke="#ffc975" stroke-dasharray="3 3"/>':
        `<circle cx="60" cy="60" r="37" fill="url(#face-${key})" stroke="#c6dbe4"/><g stroke="#95d9de" stroke-width="1.8" opacity=".38">${wires}</g>`}
        <path d="M60 22V98M55 29L60 22L65 29M55 91L60 98L65 91" stroke="${tint}" stroke-width="2.3" fill="none" stroke-linecap="round"/>
        ${active?`<circle cx="60" cy="10" r="8" fill="#0e2332" stroke="${tint}" stroke-width="1.8"/>
          <circle cx="60" cy="10" r="4.8" fill="url(#edge-${key})"/>`:""}
      </g>
    </svg>
    <span>${name} <b id="${key}-angle">0°</b></span>
  </div>`;
}
const styles=`
:root{font:15px/1.45 system-ui,"PingFang SC",sans-serif;color:#153839;background:#fff;--line:#dae7e4;--muted:#516b68;--teal:#00766a;color-scheme:light}
*{box-sizing:border-box}body{margin:0}main{margin:auto;max-width:810px;padding:8px 13px 15px;font-variant-numeric:tabular-nums}
h1{font-size:1.08rem;margin:0 0 8px}
button,input{font:inherit;color:inherit;accent-color:var(--teal);min-width:0}
button{border:1px solid var(--line);border-radius:8px;background:white;cursor:pointer;padding:5px 9px;min-height:31px}
button:hover{border-color:#8ab8ad}button[aria-pressed=true],#play{background:var(--teal);color:#fff;border-color:var(--teal)}
button:focus-visible,input:focus-visible,canvas:focus-visible,svg:focus-visible{outline:2px solid #20af91;outline-offset:2px}
.bar,nav,.readout,.caption{display:flex;align-items:center;gap:5px;flex-wrap:wrap;font-size:.82rem}
.bar{justify-content:space-between;margin-bottom:7px}.bar nav{gap:3px}.bar strong{font-weight:650;color:#345656}
#apparatus{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));align-items:center;padding:8px 0 7px;border-radius:15px;background:radial-gradient(ellipse at center,#234958,#0c2130)}
.instrument{position:relative;display:grid;justify-items:center;gap:1px;min-width:0;color:#cde1e4;font-size:.79rem;user-select:none;-webkit-user-select:none}
.instrument:not(:last-child):after{position:absolute;content:"";top:calc(50% - 13px);right:-7%;width:14%;height:4px;border-top:1.5px solid #e6f4ed;border-radius:1px;box-shadow:0 -2px 9px #a6d8cd35}
.instrument:not(:first-child):before{position:absolute;content:"";top:calc(50% - 16px);left:5%;border:4px solid transparent;border-left:5px solid #dfefee}
.instrument b{font-weight:650;color:white;margin-left:3px}#axis-angle{color:#ffcf82}#analyzer-angle{color:#88e5de}
svg{width:min(80%,136px);height:auto;display:block;touch-action:none}
svg[role=slider]{cursor:grab}svg[role=slider]:active{cursor:grabbing}
[data-focus=plate] #axis,[data-focus=polarizers] #analyzer,[data-focus=polarizers] #source{border-radius:50%;box-shadow:0 0 0 2px #a3f4dfb8,0 0 20px #74eed83b}
[data-focus=colors] #readings{background:#ebf8f3}
#field{margin:9px 0 7px;--u:25%;--v:50%}
.image,.slice{position:relative;isolation:isolate;overflow:hidden;border-radius:10px;box-shadow:0 0 0 1px #17433c1f}
canvas{display:block;width:100%;touch-action:none;cursor:crosshair}
#sample{height:clamp(92px,min(29vw,21vh),180px)}
.cross{position:absolute;pointer-events:none;left:0;right:0;top:var(--v);border-top:1px dashed white;filter:drop-shadow(0 1px 1px #163532)}
.probe{position:absolute;pointer-events:none;left:var(--u);top:var(--v);border:2px solid white;box-shadow:0 0 0 1px #14312f,inset 0 0 0 1px #14312f;width:18px;height:18px;transform:translate(-50%,-50%);border-radius:50%}
.caption{justify-content:space-between;color:var(--muted);font-size:.76rem;padding:5px 2px 4px}
.caption strong{color:var(--teal)}
.slice{border-radius:4px}#section{height:19px;cursor:ew-resize}
.slice span{pointer-events:none;position:absolute;inset:0 auto 0 var(--u);border-left:2px solid #fff;box-shadow:0 0 0 1px #183735;transform:translateX(-1px)}
#readings{display:grid;grid-template-columns:1.1fr repeat(3,minmax(0,1fr));align-items:center;padding:6px 3px 9px;gap:13px;border-radius:9px}
.readout{color:var(--muted);font-size:.74rem;gap:7px;flex-wrap:nowrap}#swatch{display:block;min-width:30px;flex:1;height:43px;border-radius:9px;border:1px solid #25483a24}
.band{display:grid;gap:2px;font-size:.73rem;color:var(--muted)}.band strong{font-size:.94rem;color:#23423e;font-weight:650}
.track{width:100%;height:4px;overflow:hidden;background:#e9eeee;border-radius:3px}.track i{display:block;height:100%}
#red-bar{background:#bd594a}#green-bar{background:#14865f}#blue-bar{background:#436bb5}
.controls{display:grid;gap:6px;background:#f4f8f7;border-radius:11px;padding:8px 11px}
.controls div{display:grid;grid-template-columns:6em minmax(44px,1fr) 6em;align-items:center;gap:10px;font-size:.8rem}
.controls input[type=number]{width:100%;border:1px solid var(--line);border-radius:6px;background:white;padding:4px}
.controls input[type=range]{width:100%;margin:0;cursor:pointer;appearance:none;background:none;min-height:24px}
.controls input[type=range]::-webkit-slider-runnable-track{height:5px;border-radius:8px;background:linear-gradient(to right,#168776 var(--pct),#d1e5e0 var(--pct))}
.controls input[type=range]::-webkit-slider-thumb{appearance:none;border:1px solid #b2d2ca;box-shadow:0 1px 4px #093e3824;width:16px;height:16px;background:white;border-radius:50%;margin-top:-5.5px}
.controls input[type=range]::-moz-range-track{height:5px;background:#d1e5e0}
.controls input[type=range]::-moz-range-progress{height:5px;background:#168776}
.controls input[type=range]::-moz-range-thumb{background:white;border:1px solid #b2d2ca}
#actions{margin:8px 0}#reset{margin-left:auto}
#guide{margin:6px 0 8px;font-size:.82rem;line-height:1.55;color:#294743}
#error{color:#943c1b;font-size:.79rem;margin:4px 0}#error:empty{display:none}
footer,details{font-size:.75rem;color:var(--muted);margin-top:6px}
summary{cursor:pointer}
@media(max-width:395px){main{padding:6px 8px}.instrument{font-size:.7rem}.instrument b{margin:0}.controls{padding:6px}.controls div{gap:5px;grid-template-columns:5.9em minmax(42px,1fr) 5em}
#readings{gap:7px}.readout{display:grid;gap:1px}#swatch{height:24px;width:100%}.band{font-size:.66rem}.band strong{font-size:.83rem}
button{padding:4px 6px;font-size:.74rem}.bar strong{font-size:.76rem}#actions{gap:3px}#guide{font-size:.79rem}}
`;

export function renderStress(scene){
  const current=scene.parameters,original=scene.original?.parameters??current;
  const data=JSON.stringify({current,original}).replaceAll("<","\\u003c");
  const controls=[["axis","薄片主轴 °",180],["analyzer","检偏器 °",180],["retardation","光程差 nm",2000]].map(([k,title,max])=>
    `<div><label for="range-${k}">${title}</label><input id="range-${k}" type="range" min="0" max="${max}" step="any"><input type="number" name="${k}" aria-label="${title} 精确值" id="number-${k}" min="0" max="${max}" step="any"></div>`).join("");
  const readings=[["red",650],["green",530],["blue",460]].map(([key,wavelength])=>
    `<div class="band">${wavelength} nm<strong id="${key}"></strong><div class="track"><i id="${key}-bar"></i></div></div>`).join("");
  return `<!doctype html><html lang="zh-CN" data-paper-canvas data-stress="1"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><style>${styles}</style>
<main id="lab">
<h1 id="heading">偏振片间的透明薄片</h1>
<div class="bar"><strong>透射光 · 三波长示意</strong><nav><button id="uniform">均匀片</button><button id="striped">受力条纹</button></nav></div>
<div id="apparatus">${dial("source","起偏器")}${dial("axis","薄片")}${dial("analyzer","检偏器")}</div>
<div id="field">
<div class="image"><canvas id="sample" role="slider" tabindex="0" aria-label="在薄片上拖动取样" aria-valuemin="0" aria-valuemax="2000"></canvas><span class="cross"></span><span class="probe"></span></div>
<div class="caption"><span>沿虚线的横截面</span><span><span id="caption"></span>　<strong id="delta"></strong></span></div>
<div class="slice"><canvas id="section" role="slider" tabindex="0" aria-label="沿横截面拖动取样" aria-valuemin="0" aria-valuemax="2000"></canvas><span></span></div>
</div>
<div id="readings"><div class="readout"><span id="swatch"></span>选点颜色</div>${readings}</div>
<div class="controls">${controls}</div><p id="error" role="status"></p>
<nav id="actions"><button id="play">转动薄片</button><button id="cross">两片正交</button><button id="clear">零光程差</button><button id="reset">恢复题设</button></nav>
<p id="guide"></p>
<footer>起偏器后的各色光强为 1。三种代表波长的加色仅作示意，不能预测实物真彩。条纹来自假设的光程差分布，不能用于测量应力。</footer>
<details><summary>显示设置</summary><label>画布字号 <input id="size" type="range" min="12" max="22" value="15"></label></details>
</main><script>(${mountStress})(${data},${stressReading},${pathAt});</script></html>`;
}
