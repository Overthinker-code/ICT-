// Cross-section of a symmetric prism. Angles are measured from face normals.
// n(lambda)=a+b/lambda², with its two constants specified by n(550) and
// n(400)-n(700). See https://wp.optics.arizona.edu/jpalmer/wp-content/uploads/sites/65/2018/11/dispeqns.pdf
export function prismRay(p,wavelength=p.wavelength){
  const rad=Math.PI/180,half=p.apex/2;
  const indexAtWave=p.index+p.dispersion*(1/wavelength**2-1/550**2)/(1/400**2-1/700**2);
  const first=Math.asin(Math.sin(p.angle*rad)/indexAtWave)/rad;
  const second=p.apex-first;
  const critical=Math.asin(1/indexAtWave)/rad;
  const sine=indexAtWave*Math.sin(second*rad);
  const exit=sine>1+1e-12?null:Math.abs(sine-1)<1e-12?90:Math.asin(sine)/rad;
  const deviation=exit===null?null:p.angle+exit-p.apex;
  const edgeSine=indexAtWave*Math.sin((p.apex-critical)*rad);
  const threshold=edgeSine>=0&&edgeSine<=Math.sin(80*rad)?Math.asin(edgeSine)/rad:null;
  // Unit height, y positive downwards. Choose an entry high enough that even a
  // normally incident ray always reaches the other sloping face before the base.
  const base=Math.tan(half*rad),a=Math.min(.48,.89*Math.cos(p.apex*rad));
  const b=a*Math.cos(first*rad)/Math.cos(second*rad);
  const entry=[-base*a,a],boundary=[base*b,b];
  const direction=exit===null?180-3*half+first:exit-half;
  const bounce=exit===null?[base*b+(1-b)/Math.tan(direction*rad),1]:null;
  return {indexAtWave,first,second,critical,exit,deviation,threshold,entry,boundary,bounce,direction,base};
}

function prismReading(p){
  const {indexAtWave,first,second,critical,exit,deviation}=prismRay(p);
  const violet=prismRay(p,400),red=prismRay(p,700);
  const spread=!p.white||violet.exit===null||red.exit===null?null:violet.exit-red.exit;
  return {indexAtWave,first,second,critical,exit,deviation,spread};
}

const field=(label,unit,min,max)=>({label,unit,min,max});
const angle=label=>({label,unit:"°"});
export const prismModel={
  title:"三棱镜与白光色散",
  assumption:"空气折射率取 1。均匀棱镜服从正常色散的二项柯西模型，波长为真空波长。示意颜色和亮度。全反射后只画到下一界面。",
  fields:{
    angle:field("第一面入射角","°",0,80),
    apex:field("棱镜顶角","°",45,75),
    index:field("550 nm 折射率","",1.45,1.8),
    dispersion:field("n(400) − n(700)","",0,.08),
    wavelength:field("观察波长","nm",400,700),
    white:{...field("白光 1，单色光 0","",0,1),integer:true,values:[0,1]},
  },
  metrics:{
    indexAtWave:{label:"所选波长折射率",unit:""},first:angle("第一面折射角"),second:angle("第二面入射角"),
    critical:angle("临界角"),exit:angle("第二面出射角"),deviation:angle("偏向角"),spread:angle("400 至 700 nm 角色散"),
  },
  solve(p){return {end:0,at:()=>prismReading(p)};},
};

function mountPrism({current,original,fields},prismRay,prismReading){
  const el=id=>document.getElementById(id);
  const canvas=el("bench"),screen=el("spread"),ctx=canvas.getContext("2d"),plot=screen.getContext("2d");
  const live=parent!==window;
  if(live)el("title").hidden=true;
  const rad=Math.PI/180,clamp=(n,min,max)=>Math.max(min,Math.min(max,n));
  const text=(id,value)=>{if(el(id).textContent!==value)el(id).textContent=value;};
  const round=(n,d=2)=>Number(n.toFixed(d)),degrees=x=>x===null?"—":round(x)+"°";
  const valid=(key,v)=>Number.isFinite(v)&&v>=fields[key].min&&v<=fields[key].max&&(key!=="white"||Number.isInteger(v));
  const keys=Object.keys(fields),p={...current};
  let w,h,pw,ph,ax,ay,sourceLength,focus="",formValid=true,projected=[];
  let running,startTime,fromAngle,holding,stopAt,reported=0;
  // Display colours indicate order only. They are not a spectrophotometer.
  function color(n){
    const t=(n-400)/300;
    const anchors=[[155,93,255],[89,108,255],[52,208,255],[73,247,135],[249,245,83],[255,142,61],[255,70,56]];
    const i=Math.min(5,Math.floor(t*6)),f=t*6-i;
    return "rgb("+anchors[i].map((v,j)=>Math.round(v+(anchors[i+1][j]-v)*f)).join(",")+")";
  }
  function line(c,a,b,stroke,width=1,dash=[]){
    c.beginPath();c.moveTo(...a);c.lineTo(...b);c.setLineDash(dash);
    c.strokeStyle=stroke;c.lineWidth=width;c.stroke();c.setLineDash([]);
  }
  const shifted=([x,y],angle,length)=>[x+Math.cos(angle*rad)*length,y+Math.sin(angle*rad)*length];
  function dot(c,[x,y],r,fill){
    c.beginPath();c.arc(x,y,r,0,2*Math.PI);c.fillStyle=fill;c.fill();
  }
  function label(c,x,y,title,fill="#d5e5ed",anchor="center",size=12){
    c.save();c.font="550 "+size+"px system-ui";c.textAlign=anchor;c.fillStyle=fill;
    if(c===ctx){c.strokeStyle="#102534";c.lineWidth=3;c.lineJoin="round";c.strokeText(title,x,y);}
    c.fillText(title,x,y);c.restore();
  }
  function source(center,orientation){
    ctx.save();ctx.translate(...center);ctx.rotate(orientation*rad);
    const metal=ctx.createLinearGradient(0,-9,0,9);
    for(const [x,c] of [[0,"#3e5b69"],[.2,"#f0f9fb"],[.55,"#96adb8"],[.9,"#405665"],[1,"#2a3545"]])metal.addColorStop(x,c);
    ctx.beginPath();ctx.arc(0,0,21,0,Math.PI*2);
    ctx.strokeStyle=focus==="incidence"?"#fff4a1":"#a7bdca";ctx.lineWidth=focus==="incidence"?2.5:1;ctx.stroke();
    ctx.fillStyle=metal;ctx.beginPath();ctx.roundRect(-16,-8,31,16,3);ctx.fill();
    for(let i=-10;i<-2;i+=3)line(ctx,[i,-6],[i,6],"#2c465777",1.7);
    ctx.fillStyle="#192e3e";ctx.fillRect(9,-7,6,14);
    line(ctx,[16,-4],[16,4],p.white?"white":color(p.wavelength),2.8);
    ctx.restore();
  }
  function draw(ray){
    const half=p.apex/2,theta=half-p.angle;
    const x=w*.455,y=h*.12,height=Math.min(h*.735,w*.205/ray.base);
    const pos=([u,v])=>[x+height*u,y+height*v];
    const A=pos(ray.entry),B=pos(ray.boundary);
    [ax,ay]=A;
    const light=ctx.createRadialGradient(x,y+height/2,1,x,y+height/2,.7*w);
    light.addColorStop(0,"#224958");light.addColorStop(.78,"#0f2635");light.addColorStop(1,"#0d1e2b");
    ctx.fillStyle=light;ctx.fillRect(0,0,w,h);
    const G=ctx.createLinearGradient(x-height*.45,y,x+height*.6,y+height);
    for(const [a,c]of [[0,"#7db3cc88"],[.25,"#b9e0ee55"],[.35,"#8ab3ca35"],[.36,"#28577688"],[.86,"#96c9da71"],[1,"#d0e9f696"]])G.addColorStop(a,c);
    function triangle(dx=0,dy=0){
      ctx.beginPath();ctx.moveTo(x+dx,y+dy);ctx.lineTo(x-height*ray.base+dx,y+height+dy);ctx.lineTo(x+height*ray.base+dx,y+height+dy);ctx.closePath();
    }
    triangle(-4,4);ctx.strokeStyle="#638ca4";ctx.lineWidth=2;ctx.stroke();
    triangle();ctx.fillStyle=G;ctx.fill();ctx.strokeStyle="#c1e7f2";ctx.lineWidth=1.7;ctx.stroke();
    line(ctx,[x-height*ray.base+3,y+height-3],[x+height*ray.base-3,y+height-3],"#f5ffff62",1.6);
    const size=Math.min(40,height*.26);
    line(ctx,shifted(A,half,-size),shifted(A,half,size),"#d3f2edb5",1,[4,4]);
    line(ctx,shifted(B,-half,-size),shifted(B,-half,size),"#d3f2edb5",1,[4,4]);
    sourceLength=Math.min((ax-24)/Math.cos(theta*rad),(theta>0?ay-23:h-ay-23)/Math.abs(Math.sin(theta*rad)),w*.30);
    const holder=shifted(A,theta,-sourceLength),white=p.white?"#fff":color(p.wavelength);
    ctx.save();ctx.shadowColor=white;ctx.shadowBlur=10;line(ctx,holder,A,white,2.8);ctx.restore();
    source(holder,theta);
    const selected={...ray,wavelength:p.wavelength};
    const rays=p.white&&p.dispersion>0?Array.from({length:31},(_,i)=>({wavelength:400+10*i,...prismRay(p,400+10*i)})):[selected];
    function trace(t,outer,pass){
      const b=pos(t.boundary);
      const end=t.bounce?pos(t.bounce):shifted(b,t.direction,w*2);
      const tone=pass&&p.white?"#fff":p.white&&!p.dispersion?"white":color(t.wavelength);
      const narrow=pass||rays.length===1;
      ctx.globalAlpha=narrow?1:outer ? (t.bounce ? .045:.115):.045;
      if(outer)line(ctx,b,end,tone,narrow?1.9:1.45);
      else line(ctx,A,b,tone,narrow?1.9:2.8);
    }
    ctx.save();ctx.globalCompositeOperation="lighter";
    for(const t of rays){trace(t,false,false);trace(t,true,false);}
    ctx.restore();
    if(rays.length>1){
      if(focus==="exit"||focus==="critical")trace(selected,true,true);
      if(focus==="incidence")trace(selected,false,true);
    }
    dot(ctx,A,3.5,"#fff");dot(ctx,B,3.5,"#fff");
    if(focus==="exit"||focus==="critical"||ray.bounce)dot(ctx,B,7,"#ffd16b69");
    label(ctx,x,y-7,"A = "+p.apex+"°");
    label(ctx,ax-10,ay+18,"①");
    label(ctx,B[0]+12,B[1]-10,"②");
    label(ctx,12,h-11,"入射 "+degrees(p.angle),"#f9eed9","left");
    label(ctx,w-12,ray.direction>35&&!ray.bounce?20:h-11,ray.bounce?"第二面全反射":ray.exit===90?"沿界面出射":"偏向 "+degrees(ray.deviation),"#daf9f3","right");
    canvas.setAttribute("data-state",ray.bounce?"tir":ray.exit===90?"critical":"exit");
    canvas.setAttribute("aria-valuenow",p.angle);
    canvas.setAttribute("aria-valuetext",degrees(p.angle));
  }
  function spectrum(ray){
    // Show the transmitted angular interval on its own axis, without altering
    // the actual ray slopes in the prism drawing.
    plot.fillStyle="#112939";plot.fillRect(0,0,pw,ph);
    projected=[];
    if(p.white&&p.dispersion>0)for(let wavelength=700;wavelength>=400;wavelength--){
      const d=prismRay(p,wavelength).deviation;
      if(d!==null)projected.push({wavelength,d});
    }
    const left=19,right=pw-19;
    const first=projected[0],last=projected.at(-1);
    if(projected.length<2||last.d-first.d<1e-10){
      projected=[];
      const out=projected.length?first.d:ray.deviation;
      if(out===null){
        label(plot,pw/2,ph/2+4,"第二面没有透射光","#e3eff3");return;
      }
      const stroke=p.white&&!p.dispersion?"white":color(first?.wavelength??p.wavelength);
      plot.save();plot.shadowBlur=13;plot.shadowColor=stroke;
      line(plot,[pw/2,7],[pw/2,ph-22],stroke,4);
      plot.restore();
      label(plot,pw/2,ph-6,"单一出射方向 · "+degrees(out),"#e7f2f4","center",11);return;
    }
    const place=d=>left+(right-left)*(d-first.d)/(last.d-first.d);
    const gradient=plot.createLinearGradient(left,0,right,0);
    for(const v of projected){
      v.x=place(v.d);
      gradient.addColorStop(clamp((v.x-left)/(right-left),0,1),color(v.wavelength));
    }
    plot.fillStyle=gradient;plot.fillRect(left,11,right-left,ph-36);
    label(plot,left,ph-7,degrees(first.d)+" · 700 nm","#ffcbbe","left",11);
    label(plot,right,ph-7,last.wavelength+" nm · "+degrees(last.d),"#d2daf9","right",11);
    if(ray.deviation!==null){
      const x=place(ray.deviation);
      line(plot,[x,6],[x,ph-21],"#0a1729",3.8);
      line(plot,[x,6],[x,ph-21],"white",1.8);
    }
  }
  function report(){
    if(live)parent.postMessage({type:"learning:config",valid:formValid,values:{...p,fontSize:Number(el("size").value)},
      measurements:{...prismReading(p),t:0}},"*");
  }
  function render(send=true){
    const r=prismRay(p),m=prismReading(p);
    draw(r);spectrum(r);
    text("headline",round(p.wavelength)+" nm · n = "+round(r.indexAtWave,4));
    el("hue").style.backgroundColor=color(p.wavelength);
    el("paper").dataset.focus=focus;
    for(const k of ["first","second","critical","exit","deviation"])text("m-"+k,degrees(m[k]));
    for(const k of keys){
      if(k==="white")continue;
      const exact=el("n-"+k),slider=el(k);
      if(exact!==document.activeElement)exact.value=round(p[k],k==="angle"?2:5);
      slider.value=p[k];slider.style.setProperty("--pct",(p[k]-fields[k].min)*100/(fields[k].max-fields[k].min)+"%");
    }
    for(const [id,state] of [["white",1],["mono",0]])el(id).setAttribute("aria-pressed",String(p.white===state));
    el("critical-angle").disabled=r.threshold===null;
    text("interval",!p.white?"单色光":m.spread===null?projected.length?"部分透射":"无透射":"红紫相隔 "+degrees(m.spread));
    const message=r.exit===null?"选定波长在第二面超过临界角，没有出射光。图中只追踪反射到下一界面。":
      r.exit===90?"第二面恰好达到临界角，折射光沿表面传播。再减小第一面入射角，就会全反射。":
      focus==="critical"?"第二面入射角超过临界角才会全反射。若当前材料和顶角允许，点「临界位置」精确定位。":
      focus==="exit"?"偏向角等于入射角与出射角之和减去顶角。下方按偏向角展开实际出射的波长。":
      !p.white?"单色光只有一条光路。调整波长看它怎样偏折，也可以切回白光比较。":
      !p.dispersion?"折射率不随波长变化，各色光沿同一路径出射。提高色散，观察红光和紫光怎样分开。":
      projected.length<301?"只有部分波长能从第二面射出。光谱条只显示能出射的波长。":
      "拖动银色光源，观察两次折射。下方把偏向角范围放大，点选光谱可切换观察波长。";
    text("note",message);
    if(send)report();
  }
  function size(){
    for(const [c,g] of [[canvas,ctx],[screen,plot]]){
      const scale=Math.min(2,devicePixelRatio||1);
      c.width=Math.max(1,Math.round(c.clientWidth*scale));c.height=Math.max(1,Math.round(c.clientHeight*scale));
      g.setTransform(scale,0,0,scale,0,0);
    }
    w=canvas.clientWidth;h=canvas.clientHeight;pw=screen.clientWidth;ph=screen.clientHeight;
    if(w>0&&h>0)render(false);
  }
  function pause(){
    if(running!==undefined)cancelAnimationFrame(running);
    running=undefined;text("play","演示入射");
  }
  function change(patch){
    pause();focus="";formValid=true;text("error","");
    for(const k of keys)if(valid(k,patch[k]))p[k]=patch[k];
    render();
  }
  function attach(node,fn){
    const update=e=>{const b=node.getBoundingClientRect();fn(e.clientX-b.left,e.clientY-b.top);};
    node.onpointerdown=e=>{if(e.isPrimary&&e.button===0){node.setPointerCapture(e.pointerId);update(e);}};
    node.onpointermove=e=>{if(node.hasPointerCapture(e.pointerId))update(e);};
  }
  attach(canvas,(x,y)=>{
    if(x>=ax-4)return;
    const a=clamp(p.apex/2+Math.atan2(y-ay,ax-x)/rad,0,80);
    const c=prismRay(p).threshold;
    change({angle:c!==null&&Math.abs(a-c)<.6?c:round(a,1)});
  });
  attach(screen,x=>{
    if(projected.length<2)return;
    const target=projected.reduce((best,v)=>Math.abs(v.x-x)<Math.abs(best.x-x)?v:best);
    change({wavelength:target.wavelength});
  });
  canvas.onkeydown=e=>{
    const values={ArrowLeft:p.angle-1,ArrowRight:p.angle+1,ArrowDown:p.angle-1,ArrowUp:p.angle+1,Home:0,End:80};
    if(Object.hasOwn(values,e.key)){e.preventDefault();change({angle:clamp(values[e.key],0,80)});}
  };
  for(const key of keys){
    if(key==="white")continue;
    const input=el("n-"+key);
    el(key).oninput=e=>change({[key]:e.target.valueAsNumber});
    input.onfocus=pause;
    input.oninput=()=>{
      const value=input.valueAsNumber;
      if(!valid(key,value)){
        formValid=false;text("error",fields[key].label+"范围为 "+fields[key].min+" 至 "+fields[key].max+"。");report();return;
      }
      change({[key]:value});
    };
    input.onblur=()=>{input.value=round(p[key],key==="angle"?2:5);if(!formValid)change({});};
    input.onkeydown=e=>{if(e.key==="Enter")input.blur();};
  }
  el("white").onclick=()=>change({white:1});el("mono").onclick=()=>change({white:0});
  el("critical-angle").onclick=()=>{const angle=prismRay(p).threshold;if(angle!==null)change({angle});};
  el("crown").onclick=()=>change({index:1.52,dispersion:.02});
  el("dense").onclick=()=>change({index:1.62,dispersion:.055});
  el("clear").onclick=()=>change({dispersion:0});
  el("reset").onclick=()=>change(original);
  el("play").onclick=()=>{
    if(running!==undefined){pause();report();return;}
    text("play","暂停");focus="";fromAngle=p.angle<2?60:p.angle;
    startTime=performance.now();stopAt=prismRay(p).threshold;
    holding=stopAt!==null&&stopAt<fromAngle;
    function tick(now){
      const a=fromAngle-(now-startTime)/145;
      if(holding&&a<=stopAt){
        p.angle=stopAt;
        if(stopAt-a>8){fromAngle=stopAt;startTime=now;holding=false;}
      }else p.angle=clamp(a,0,80);
      if(p.angle===0){pause();render();return;}
      render(now-reported>=175);
      if(now-reported>=175)reported=now;
      running=requestAnimationFrame(tick);
    }
    running=requestAnimationFrame(tick);
  };
  const font=n=>{if(Number.isInteger(n)&&n>=12&&n<=22){document.documentElement.style.fontSize=n+"px";el("size").value=n;}};
  el("size").oninput=e=>{font(e.target.valueAsNumber);report();};
  addEventListener("visibilitychange",()=>{if(document.hidden){pause();report();}});
  addEventListener("message",e=>{
    if(e.source!==parent)return;
    const d=e.data;
    if(d?.type==="learning:pause-demo"){pause();report();}
    if(d?.type==="learning:init"){
      const next={...current};
      for(const k of keys)if(valid(k,d.values?.[k]))next[k]=d.values[k];
      font(d.values?.fontSize);change(next);
    }
    if(d?.type==="learning:cue"&&Array.isArray(d.actions)){
      const cue=d.actions.find(a=>a?.kind==="plot"&&["incidence","dispersion","exit","critical"].includes(a.key));
      if(cue){pause();focus=cue.key;render(false);}
      parent.postMessage({type:"learning:cue-result",ticket:d.ticket,applied:!d.actions.length||!!cue},"*");
    }
  });
  size();const observer=new ResizeObserver(size);observer.observe(canvas);observer.observe(screen);
}

const style=`
:root{font:15px/1.5 system-ui,"PingFang SC",sans-serif;background:white;color:#153939;--line:#dae7e4;--muted:#506966;--teal:#087568}
*{box-sizing:border-box}body{margin:0}main{max-width:880px;margin:auto;padding:8px 13px 15px;font-variant-numeric:tabular-nums}
h1{font-size:1.1rem;margin:0 0 8px}
button,input{font:inherit;color:inherit;accent-color:var(--teal);min-width:0}
button,input[type=number]{border-radius:8px;border:1px solid var(--line);background:white;padding:5px 9px}
button,input[type=range],summary{cursor:pointer}
button{min-height:31px}
button:enabled:hover{border-color:#8dbbb3}
button[aria-pressed=true],#play{background:var(--teal);color:white;border-color:var(--teal)}
button:disabled{cursor:default;opacity:.5}
:focus-visible{outline:2px solid #1ca595;outline-offset:2px}
.row,nav{display:flex;align-items:center;flex-wrap:wrap;gap:5px;font-size:.8rem}
.row{justify-content:space-between;color:var(--muted)}
.row b{display:flex;align-items:center;gap:5px;color:#184845}
#hue{display:inline-block;width:12px;height:12px;border-radius:50%;border:1px solid #21344b30}
canvas{display:block;touch-action:none;width:100%;border-radius:14px}
#bench{height:clamp(210px,min(56vw,36vh),355px);cursor:grab;margin:7px 0}
#bench:active{cursor:grabbing}
#spread{height:62px;border-radius:9px;cursor:crosshair;margin:4px 0 7px}
dl{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:2px;margin:4px 0 7px}
dl div{padding:5px;border-radius:8px}
dt,footer,summary,label,.control{color:var(--muted);font-size:.75rem}
dd{margin:0;font-weight:650;color:var(--teal);overflow-wrap:anywhere}
[data-focus=incidence] dl div:first-child,[data-focus=critical] dl div:nth-child(2),[data-focus=critical] dl div:nth-child(3),[data-focus=exit] dl div:nth-last-child(-n+2){background:#e1f3ee}
[data-focus=dispersion] #spread{box-shadow:0 0 0 3px #b5e1d5}
.controls{background:#f3f8f7;border-radius:11px;padding:6px 10px;display:grid;gap:5px}
.control{display:grid;align-items:center;gap:8px;grid-template-columns:6.2em minmax(40px,1fr) 5.4em}
.control input{width:100%;margin:0;color:#194041}
.control input[type=range]{appearance:none;background:transparent;min-height:24px}
.control input::-webkit-slider-runnable-track{height:5px;background:linear-gradient(to right,#138677 var(--pct),#d2e4e0 var(--pct));border-radius:9px}
.control input::-webkit-slider-thumb{appearance:none;box-shadow:0 1px 4px #19343332;width:16px;height:16px;margin-top:-5.5px;border:1px solid #b0d3cc;background:#fff;border-radius:50%}
.control input#wavelength::-webkit-slider-runnable-track{background:linear-gradient(to right,#a155ee,#585efe,#41b2ee,#49c574,#e8d332,#ff9637,#ef553d)}
.controls input[type=number]{padding:4px 5px}
#actions{margin-top:7px}
#reset{margin-left:auto}
#note{font-size:.81rem;color:#324d50;margin:8px 0}
#error{font-size:.78rem;color:#973719}
details nav{margin:6px 0}footer{margin-top:6px;line-height:1.6}
@media(max-width:390px){main{padding:7px}dd{font-size:.9rem}dt{font-size:.68rem}dl div{padding:4px 2px}button{font-size:.74rem;padding:4px 6px}.row{font-size:.76rem}.controls{padding:6px}.control{gap:4px}}
`;

export function renderPrism(scene){
  const {title,fields,assumption}=prismModel;
  const current=scene.parameters,original=scene.original?.parameters??current;
  const data=JSON.stringify({current,original,fields}).replaceAll("<","\\u003c");
  function control(key,label){
    const {min,max}=fields[key];
    return `<div class="control"><label for="${key}">${label}</label><input type="range" min="${min}" max="${max}" step="any" id="${key}">
      <input type="number" min="${min}" max="${max}" step="any" id="n-${key}" aria-label="${label} 精确值"></div>`;
  }
  const cards=[["first","面①折射"],["second","面②入射"],["critical","临界角"],["exit","面②出射"],["deviation","偏向角"]];
  return `<!doctype html><html lang="zh-CN" data-paper-canvas data-prism="1"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><style>${style}</style>
<main id="paper"><h1 id="title">${title}</h1>
<div class="row"><nav><button id="white">白光</button><button id="mono">单色光</button></nav>
<b><span id="hue"></span><span id="headline"></span></b></div>
<canvas id="bench" role="slider" tabindex="0" aria-label="拖动棱镜左侧的光源改变入射角" aria-valuemin="0" aria-valuemax="80"></canvas>
<div class="row"><span>出射光 · 偏向角放大</span><span id="interval"></span></div>
<canvas id="spread" role="img" aria-label="出射光按偏向角排列，点选颜色观察对应波长"></canvas>
<dl>${cards.map(([key,name])=>`<div><dt>${name}</dt><dd id="m-${key}"></dd></div>`).join("")}</dl>
<div class="controls">${control("angle","入射角 °")}${control("wavelength","波长 nm")}</div>
<nav id="actions"><button id="play">演示入射</button><button id="critical-angle">临界位置</button><button id="reset">恢复题设</button></nav>
<p id="note"></p><div id="error" role="status"></div>
<details><summary>棱镜材料与顶角</summary>
<nav><button id="crown">低色散玻璃</button><button id="dense">高色散玻璃</button><button id="clear">无色散对照</button></nav>
<div class="controls">${control("apex","顶角 °")}${control("index","n₅₅₀")}${control("dispersion","色散 Δn")}</div>
<label>Δn = n₄₀₀ − n₇₀₀　·　字号 <input id="size" type="range" min="12" max="22" value="15"></label>
</details>
<footer>虚线为法线，读数对应所选波长。${assumption}</footer>
</main><script>${prismRay}
${prismReading}
(${mountPrism})(${data},prismRay,prismReading);</script></html>`;
}
