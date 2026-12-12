// Air is above the surface (z < 0), depth z grows downward. The virtual
// image in this meridian is the limit of two nearby rays' intersections.
// https://openstax.org/books/university-physics-volume-3/pages/2-3-images-formed-by-refraction
export function apparentPoint({depth,index,angle}){
  const rad=Math.PI/180,t=angle*rad;
  const i=Math.asin(Math.sin(t)/index);
  // Each air ray, continued back, has x(z) = d tan i − z tan t. Subtract
  // two such equations, then let their angle difference tend to zero.
  const apparent=index===1?depth:depth/index*(Math.cos(t)/Math.cos(i))**3;
  const lateral=index===1||angle===0?0:depth*Math.tan(i)-apparent*Math.tan(t);
  return {incidence:i/rad,apparent,paraxial:depth/index,lateral,rise:depth-apparent};
}

// Trace any point of the submerged portion to the SAME observing eye.
// x_exit(theta)+height*tan(theta) is strictly increasing on (-π/2,π/2).
export function rayThrough(depth,index,offset,eyeX,height){
  let lo=-Math.PI/2,hi=Math.PI/2;
  for(let j=0;j<44;j++){
    const mid=(lo+hi)/2;
    const x=offset+depth*Math.tan(Math.asin(Math.sin(mid)/index));
    if(x+height*Math.tan(mid)<eyeX)lo=mid;else hi=mid;
  }
  const t=(lo+hi)/2;
  return {angle:t*180/Math.PI,x:offset+depth*Math.tan(Math.asin(Math.sin(t)/index))};
}

const cm=label=>({label,unit:"cm"});
export const apparentModel={
  title:"水中物体与视深",
  assumption:"平静的平面界面，空气折射率取 1。视深是剖面内相邻折射光线反向延长交点的极限。斜看时并非所有光线都对应同一像点。",
  fields:{
    depth:{...cm("实际深度"),min:1,max:10000},index:{label:"下方介质折射率",unit:"",min:1,max:2},
    angle:{label:"空气侧观察角",unit:"°",min:0,max:65},tilt:{label:"筷子与竖直方向夹角",unit:"°",min:0,max:60},
    stick:{label:"0 水底点，1 筷子",unit:"",min:0,max:1,integer:true,values:[0,1]},
  },
  metrics:{
    incidence:{label:"水下入射角",unit:"°"},apparent:cm("局部视深"),paraxial:cm("近法线近似"),
    rise:cm("像点上移量"),lateral:cm("像点横向偏移"),
  },
  solve(p){return {end:0,at:()=>apparentPoint(p)};},
};

function mountApparent({current,original,fields},apparentPoint,rayThrough){
  const el=id=>document.getElementById(id);
  const board=el("board"),canvas=el("apparatus"),g=canvas.getContext("2d");
  const live=parent!==window;
  if(live)el("title").hidden=true;
  const rad=Math.PI/180,clamp=(x,a,b)=>Math.min(b,Math.max(a,x));
  const pretty=n=>String(+n.toFixed(2));
  const valid=(k,v)=>Number.isFinite(v)&&v>=fields[k].min&&v<=fields[k].max&&(k!=="stick"||Number.isInteger(v));
  const text=(k,v)=>{const target=el(k);if(target.textContent!==v)target.textContent=v;};
  const keys=Object.keys(fields),p={...current};
  let w,h,scale,ox,oy,eye,pivot,real,draft,request,last=0,start,offset,focus="",validForm=true;
  const teal="#006e68",ink="#244d59",gold="#ac5023";
  const xy=(u,v)=>[ox+u*scale,oy+v*scale];
  function line([x,y],[a,b],color,width=1,dash=[]){
    g.beginPath();g.moveTo(x,y);g.lineTo(a,b);g.strokeStyle=color;g.lineWidth=width;g.setLineDash(dash);g.stroke();g.setLineDash([]);
  }
  function caption(x,y,label,color=ink,align="center",size=12){
    g.save();g.font="600 "+size+"px system-ui";g.textBaseline="middle";g.textAlign=align;
    g.strokeStyle="#f3fbfb";g.lineWidth=4;g.strokeText(label,x,y);
    g.fillStyle=color;g.fillText(label,x,y);g.restore();
  }
  function dot([x,y],radius,fill){
    g.beginPath();g.arc(x,y,radius,0,2*Math.PI);g.fillStyle=fill;g.fill();
  }
  function arrow(a,b,color){
    const theta=Math.atan2(b[1]-a[1],b[0]-a[0]),c=Math.cos(theta),s=Math.sin(theta);
    const x=a[0]*.4+b[0]*.6,y=a[1]*.4+b[1]*.6;
    g.beginPath();g.moveTo(x+5*c,y+5*s);g.lineTo(x-4*c+4*s,y-4*s-4*c);
    g.lineTo(x-4*c-4*s,y-4*s+4*c);g.closePath();g.fillStyle=color;g.fill();
  }
  function drawEye([x,y],angle){
    g.save();g.translate(x,y);g.rotate(angle*rad);
    g.beginPath();g.moveTo(-19,0);g.quadraticCurveTo(0,-21,19,0);g.quadraticCurveTo(0,18,-19,0);g.closePath();
    g.fillStyle="white";g.fill();g.lineWidth=2;g.strokeStyle=ink;g.stroke();
    dot([0,1],8,teal);dot([0,2],5,"#0b3345");dot([-2,-1],1.6,"white");
    g.restore();
  }
  function dimension(x,z,color,title,side){
    const end=oy+z*scale;
    line([x,oy],[x,end],color,1.4);
    for(const y of [oy,end])line([x-4,y],[x+4,y],color,1.4);
    caption(x+side*5,Math.min(h-10,Math.max(oy+13,(oy+end)/2)),title,color,side>0?"left":"right",11);
  }
  function draw(){
    if(!w||!h)return;
    const m=apparentPoint(p),d=p.depth,t=p.angle*rad;
    const H=d*.66;
    // The stick is half submerged, with the tip as the origin in x.
    const length=p.stick?d*Math.tan(p.tilt*rad):0;
    const eyeX=d*Math.tan(m.incidence*rad)+H*Math.tan(t);
    if(!draft){
      scale=Math.min((w-108)/Math.max(eyeX+2*length,d*.95),(h-65)/(d*(p.stick?2:1.7)));
      ox=(w-(eyeX-2*length)*scale)*.5;
      oy=(h+(p.stick?0:-.34*d*scale))/2;
    }
    const start=xy(-2*length,-d);
    pivot=xy(-length,0);eye=xy(eyeX,-H);real=xy(0,d);
    const virtual=xy(m.lateral,m.apparent),exit=xy(d*Math.tan(m.incidence*rad),0);
    g.clearRect(0,0,w,h);g.lineJoin=g.lineCap="round";
    g.fillStyle="#fafcfc";g.fillRect(0,0,w,h);
    const water=g.createLinearGradient(0,oy,0,h);
    water.addColorStop(0,"#deeff2");water.addColorStop(.08,"#ebf8f9");water.addColorStop(1,"#c9e5eb");
    g.fillStyle=water;g.fillRect(0,oy,w,h-oy);
    line([0,oy],[w,oy],"#579ea8",1.6);line([0,oy+3],[w,oy+3],"#fff9",1);
    caption(12,16,"空气",ink,"left",11);
    caption(12,h-13,"n = "+Number(p.index.toPrecision(5)),ink,"left",11);
    const vision=el("image").checked,showRays=el("rays").checked;
    if(p.stick){
      const width=clamp(scale*d*.08,6,11);
      line(start,pivot,"#8c4d25",width+1);
      line(start,pivot,"#d39752",width-1.5);
      line([start[0]-1,start[1]],[pivot[0]-1,pivot[1]],"#f8d095",width*.29);
      line(pivot,real,focus==="actual"?"#995329":"#bd8d6f",width);
      line(pivot,real,"#f4d8a9",width*.48);
      if(vision){
        g.beginPath();g.moveTo(...pivot);
        for(let i=1;i<=48;i++){
          const z=d*i/48,x=-length*(1-i/48);
          const ray=rayThrough(z,p.index,x,eyeX,H);
          const point=apparentPoint({depth:z,index:p.index,angle:ray.angle});
          g.lineTo(...xy(x+point.lateral,point.apparent));
        }
        g.strokeStyle=teal;g.lineWidth=width*.68;g.stroke();
        g.strokeStyle="#79d8c946";g.lineWidth=width*.3;g.stroke();
      }
      dot(pivot,6,"#fff");dot(pivot,4,ink);
    }
    if(showRays){
      line([exit[0],oy-.43*d*scale],[exit[0],oy+.43*d*scale],"#698a92",1,[3,4]);
      // The eye icon stands for the pupil. Its two edges give neighbouring,
      // distinct outgoing rays. Readings use the limiting pair, not one ray.
      const width=Math.min(7/scale,.055*d);
      for(const sign of [-1,1]){
        const u=eyeX+width*sign;
        const ray=rayThrough(d,p.index,0,u,H);
        const hit=xy(ray.x,0),target=xy(u,-H);
        const hue=sign===-1?"#d67927":"#91571e";
        if(vision){
          const x=ray.x-m.apparent*Math.tan(ray.angle*rad);
          line(hit,xy(x,m.apparent),teal,1.6,[4,3]);
        }
        line(real,hit,hue,focus==="rays"?2.35:1.65);
        line(hit,target,hue,focus==="rays"?2.35:1.65);
        if(sign===1){arrow(real,hit,hue);arrow(hit,target,hue);}
        dot(hit,2.4,hue);
      }
    }
    drawEye(eye,p.angle);
    caption(eye[0],eye[1]-24,"观察 "+pretty(p.angle)+"°",teal);
    dimension(14,d,gold,"实深",1);
    if(vision)dimension(w-14,m.apparent,teal,"视深",-1);
    dot(real,8,"white");dot(real,5.6,gold);
    caption(real[0],real[1]+18,"P 实物",gold);
    if(vision&&p.index>1){
      dot(virtual,7,"white");dot(virtual,4.6,teal);
      caption(virtual[0]+13,virtual[1]-2,"P′ 虚像",teal,"left");
    }
    if(focus==="view"&&Math.hypot(m.lateral,m.apparent-m.paraxial)*scale>11){
      line(xy(0,m.paraxial),xy(m.lateral,m.paraxial),"#5c66ab",1.5,[4,4]);
      dot(xy(0,m.paraxial),4.5,"#5c66ab");
      const [u,v]=xy(0,m.paraxial);
      caption(u-9,v,"近似","#5c66ab","right",11);
    }
  }
  function report(){
    if(live)parent.postMessage({type:"learning:config",valid:validForm,values:{...p,fontSize:Number(el("size").value)},
      measurements:{...apparentPoint(p),t:0},camera:{kind:"plot",x:0,y:0,scale:1,focus:(el("image").checked?"i":"")+(el("rays").checked?"r":"")}},"*");
  }
  function refresh(send=true){
    const m=apparentPoint(p);
    draw();
    text("object",pretty(p.depth)+" cm");
    text("apparent",pretty(m.apparent)+" cm");
    text("paraxial",pretty(m.paraxial)+" cm");
    text("incidence",pretty(m.incidence)+"°");
    text("rise",pretty(m.rise)+" cm");
    text("law","n sin i = sin θ");
    text("difference","水平偏移 "+pretty(m.lateral)+" cm");
    board.dataset.focus=focus;
    el("chopstick").setAttribute("aria-pressed",String(p.stick===1));
    el("point").setAttribute("aria-pressed",String(p.stick===0));
    el("tilt-row").hidden=!p.stick;
    for(const key of keys){
      if(key==="stick")continue;
      const input=el("n-"+key),slider=el(key);
      if(document.activeElement!==input)input.value=Number(p[key].toPrecision(6));
      const ratio=(p[key]-fields[key].min)/(fields[key].max-fields[key].min);
      const normalized=key==="depth"?Math.log10(p.depth)/4:ratio;
      slider.value=key==="depth"?normalized:p[key];
      slider.style.setProperty("--pct",100*normalized+"%");
      if(key==="depth")slider.setAttribute("aria-valuetext",pretty(p.depth)+" cm");
    }
    canvas.setAttribute("aria-valuenow",p.angle);
    canvas.setAttribute("aria-valuetext","空气侧观察角 "+pretty(p.angle)+" 度");
    text("guide",p.index===1?"界面两侧的折射率相同，光线不偏折，虚像与实物重合。":
      focus==="actual"?"棕色是实物，P 是真实位置。固定物体，移眼观察光线方向的变化。":
      focus==="rays"?"顺着实线箭头看，光从 P 传到眼睛。在液面处光线偏离法线，空气侧角度较大。":
      focus==="apparent"?"把出射光线向后延长，两条邻近虚线在 P′ 附近相遇。人眼误以为光从那里发出。":
      !el("rays").checked||!el("image").checked?"可以拖动眼睛、实物端点 P 和筷子与水面的交点。勾选虚像与光路，看像点怎样形成。":
      p.angle<4?"近乎垂直观察时，局部视深接近实际深度除以折射率。拖动眼睛向右移，看看近似何时不再准确。":
      "拖动眼睛改变视角。实线是到眼睛的光路，虚线是反向延长线。在斜视方向，局部视深会偏离近法线近似。");
    if(send)report();
  }
  function size(){
    w=canvas.clientWidth;h=canvas.clientHeight;
    if(!w||!h)return;
    const r=Math.min(devicePixelRatio||1,2);
    canvas.width=Math.round(w*r);canvas.height=Math.round(h*r);g.setTransform(r,0,0,r,0,0);
    draw();
  }
  function pause(){
    if(request!==undefined)cancelAnimationFrame(request);
    request=undefined;text("play","移动视角");
  }
  function change(values){
    pause();focus="";validForm=true;text("error","");
    for(const key of keys)if(valid(key,values[key]))p[key]=values[key];
    refresh();
  }
  function pointer(e){
    const rect=canvas.getBoundingClientRect();
    return [e.clientX-rect.left,e.clientY-rect.top];
  }
  function move(e){
    const [x,y]=pointer(e);
    if(draft==="eye"){
      const eyeX=(x-ox)/scale;
      const angle=rayThrough(p.depth,p.index,0,eyeX,p.depth*.66).angle;
      change({angle:+clamp(angle,0,65).toFixed(1)});
    }else if(draft==="pivot"){
      change({tilt:+clamp(Math.atan((ox-x)/(scale*p.depth))/rad,0,60).toFixed(1)});
    }else if(draft==="depth"){
      change({depth:+clamp((y-oy)/scale,1,10000).toPrecision(5)});
    }
  }
  canvas.onpointerdown=e=>{
    if(!e.isPrimary||e.button!==0)return;
    const [x,y]=pointer(e),near=pt=>Math.hypot(pt[0]-x,pt[1]-y)<20;
    draft=p.stick&&near(pivot)?"pivot":near(real)?"depth":"eye";
    canvas.setPointerCapture(e.pointerId);pause();
    if(draft==="eye"&&!near(eye))move(e);
  };
  canvas.onpointermove=e=>{if(draft&&canvas.hasPointerCapture(e.pointerId))move(e);};
  canvas.onlostpointercapture=()=>{draft=null;draw();};
  canvas.onkeydown=e=>{
    const key={ArrowLeft:p.angle-1,ArrowRight:p.angle+1,Home:0,End:65};
    if(Object.hasOwn(key,e.key)){e.preventDefault();change({angle:clamp(key[e.key],0,65)});}
  };
  el("chopstick").onclick=()=>change({stick:1});
  el("point").onclick=()=>change({stick:0});
  el("normal").onclick=()=>change({angle:0});
  el("oblique").onclick=()=>change({angle:45});
  el("water").onclick=()=>change({index:4/3});
  el("same").onclick=()=>change({index:1});
  el("reset").onclick=()=>{el("rays").checked=el("image").checked=true;change(original);};
  for(const id of ["image","rays"])el(id).onchange=()=>change({});
  for(const key of keys){
    if(key==="stick")continue;
    const input=el("n-"+key);
    el(key).oninput=e=>{
      const n=e.target.valueAsNumber;
      change({[key]:key==="depth"?Number((10**(n*4)).toPrecision(4)):n});
    };
    input.onfocus=pause;
    input.oninput=()=>{
      const number=input.valueAsNumber;
      if(!valid(key,number)){
        validForm=false;text("error",fields[key].label+"应在 "+fields[key].min+" 至 "+fields[key].max+" 之间。");
        report();return;
      }
      change({[key]:number});
    };
    input.onblur=()=>{input.value=Number(p[key].toPrecision(6));if(!validForm)change({});};
    input.onkeydown=e=>{if(e.key==="Enter")input.blur();};
  }
  el("play").onclick=()=>{
    if(request!==undefined){pause();report();return;}
    if(!validForm)return;
    focus="view";el("rays").checked=el("image").checked=true;
    start=performance.now();offset=p.angle===65?0:p.angle;
    text("play","暂停");
    function tick(now){
      p.angle=Math.min(65,offset+(now-start)/170);
      if(p.angle>=65){pause();refresh();return;}
      refresh(now-last>180);if(now-last>180)last=now;
      request=requestAnimationFrame(tick);
    }
    request=requestAnimationFrame(tick);
  };
  const font=n=>{if(Number.isInteger(n)&&n>=12&&n<=22){document.documentElement.style.fontSize=n+"px";el("size").value=n;}};
  el("size").oninput=e=>{font(e.target.valueAsNumber);report();};
  addEventListener("visibilitychange",()=>{if(document.hidden){pause();report();}});
  addEventListener("message",e=>{
    if(e.source!==parent)return;
    const d=e.data;
    if(d?.type==="learning:pause-demo"){pause();report();}
    if(d?.type==="learning:init"){
      font(d.values?.fontSize);
      const next={...current};
      for(const key of keys)if(valid(key,d.values?.[key]))next[key]=d.values[key];
      const saved=d.camera?.focus;
      if(["","i","r","ir"].includes(saved)){
        el("image").checked=saved.includes("i");el("rays").checked=saved.includes("r");
      }
      change(next);
    }
    if(d?.type==="learning:cue"&&Array.isArray(d.actions)){
      const cue=d.actions.find(a=>a?.kind==="plot"&&["actual","rays","apparent","view"].includes(a.key));
      if(cue&&!draft){
        pause();focus=cue.key;
        el("rays").checked=focus!=="actual";
        el("image").checked=focus==="apparent"||focus==="view";
        refresh(false);
      }
      parent.postMessage({type:"learning:cue-result",ticket:d.ticket,applied:!d.actions.length||!!cue&&!draft},"*");
    }
  });
  size();refresh(false);new ResizeObserver(size).observe(canvas);
}

const css=`
:root{font:15px/1.45 system-ui,"PingFang SC",sans-serif;color:#193d3c;background:white;--ink:#173d3b;--muted:#526b69;--green:#006e65;--line:#d9e7e5}
*{box-sizing:border-box}body{margin:0}main{max-width:860px;padding:8px 12px 16px;margin:auto;font-variant-numeric:tabular-nums}
h1{font-size:1.1rem;margin:0 0 8px}button,input{font:inherit;min-width:0;color:inherit;accent-color:var(--green)}
button,input[type=number]{padding:5px 8px;border:1px solid var(--line);border-radius:8px;background:white}
button,input[type=range],summary,label{cursor:pointer}
button{min-height:32px;white-space:nowrap}
button:enabled:hover{border-color:#76b9b1}
button[aria-pressed=true],#play{color:white;background:var(--green);border-color:var(--green)}
:focus-visible{outline:2px solid #178377;outline-offset:2px}
nav,.row{display:flex;align-items:center;gap:5px;flex-wrap:wrap;font-size:.79rem}
.row{justify-content:space-between;color:var(--muted)}
.row strong{font:600 1rem Georgia,serif;color:var(--ink)}
#apparatus{display:block;width:100%;height:clamp(267px,min(77vw,46vh),420px);border:1px solid var(--line);border-radius:14px;cursor:grab;touch-action:none;margin:7px 0}
#apparatus:active{cursor:grabbing}
#legend span{display:flex;gap:5px;align-items:center}
#legend label{white-space:nowrap}#legend input{vertical-align:middle}
#legend i{display:inline-block;width:14px;border-top:3px solid #976135;border-radius:3px}
#legend .tint{border-color:#007267}
dl{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:3px;padding-block:5px;margin:5px 0;border-block:1px solid #e0ecea}
dl div{padding:4px 7px;border-radius:8px}
dt{font-size:.75rem;color:var(--muted)}
dd{margin:0;color:var(--green);font-size:1rem;font-weight:650;overflow-wrap:anywhere}
[data-focus=actual] dl div:first-child,[data-focus=apparent] dl div:nth-child(2),[data-focus=view] dl div:last-child{background:#e3f4ef}
[data-focus=view] #paraxial{color:#5c66ab}
#detail{margin:5px 0;font-size:.77rem}
#guide{font-size:.82rem;color:#294f51;line-height:1.6;margin:7px 0}
.controls{display:grid;gap:5px;background:#f3f8f7;border-radius:11px;padding:7px 10px}
.control{display:grid;grid-template-columns:6.5em minmax(45px,1fr) 6em;align-items:center;gap:7px;font-size:.78rem}
.control[hidden]{display:none}
.control input{margin:0;width:100%}
.control input[type=number]{padding:4px 5px}
.control input[type=range]{appearance:none;background:none;min-height:24px}
.control input::-webkit-slider-runnable-track{background:linear-gradient(to right,#158477 var(--pct),#d3e3e0 var(--pct));height:5px;border-radius:8px}
.control input::-webkit-slider-thumb{appearance:none;width:16px;height:16px;margin-top:-5.5px;border:1px solid #c2d9d4;background:white;box-shadow:0 1px 4px #26454232;border-radius:50%}
#actions{margin-top:8px}#reset{margin-left:auto}
footer,details{font-size:.75rem;color:var(--muted);margin-top:7px}
details nav{margin-block:7px}#error{color:#9a431d;font-size:.8rem}
@media(max-width:382px){main{padding:6px 7px}dl div{padding-inline:4px}dd{font-size:.91rem}nav,.row,#detail{font-size:.72rem}button{padding:4px 6px}#reset{margin-left:0}#guide{font-size:.79rem}.control{gap:4px;grid-template-columns:6em minmax(45px,1fr) 5.5em}}
`;

export function renderApparent(scene){
  const current=scene.parameters,original=scene.original?.parameters??current;
  const {fields,title}=apparentModel;
  const data=JSON.stringify({current,original,fields}).replaceAll("<","\\u003c");
  function control(key,label){
    const {min,max}=fields[key];
    return `<div class="control" id="${key}-row"><label for="${key}">${label}</label>
    <input type="range" id="${key}" min="${key==="depth"?0:min}" max="${key==="depth"?1:max}" step="any">
    <input id="n-${key}" aria-label="${label} 精确值" type="number" min="${min}" max="${max}" step="any"></div>`;
  }
  return `<!doctype html><html lang="zh-CN" data-paper-canvas data-apparent="1"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><style>${css}</style>
<main id="board"><h1 id="title">${title}</h1>
<div class="row"><nav><button id="chopstick">水中筷子</button><button id="point">水底点</button></nav><strong id="law"></strong></div>
<canvas id="apparatus" role="slider" tabindex="0" aria-label="左右移动眼睛，改变观察角" aria-valuemin="0" aria-valuemax="65"></canvas>
<div class="row" id="legend"><span><i></i>实物<i class="tint"></i>虚像</span><nav><label><input id="image" type="checkbox" checked>虚像</label><label><input id="rays" type="checkbox" checked>光路</label></nav></div>
<dl><div><dt>实际深度</dt><dd id="object"></dd></div><div><dt>局部视深</dt><dd id="apparent"></dd></div>
<div><dt>近法线近似</dt><dd id="paraxial"></dd></div></dl>
<div id="detail" class="row"><span>入射角 i <b id="incidence"></b></span><span id="difference"></span><span>上移 <b id="rise"></b></span></div>
<div class="controls">${control("angle","观察角 θ (°)")}${control("depth","实深 (cm)")}${control("tilt","筷子倾角 (°)")}</div>
<div id="error" role="status"></div>
<nav id="actions"><button id="play">移动视角</button><button id="normal">垂直看</button><button id="oblique">斜看 45°</button><button id="reset">恢复题设</button></nav>
<p id="guide"></p>
<details><summary>折射率与显示设置</summary><nav><button id="water">水 n ≈ 4/3</button><button id="same">无折射对照</button></nav>
<div class="controls">${control("index","折射率 n")}</div><label>字号 <input id="size" type="range" min="12" max="22" value="15"></label></details>
<footer>角度从法线量起。读数取图示剖面内相邻光线反向延长交点的极限。斜视时，另一束光的像点可能不同。忽略筷子遮挡，画面自动缩放。</footer>
</main><script>(${mountApparent})(${data},${apparentPoint},${rayThrough});</script></html>`;
}
