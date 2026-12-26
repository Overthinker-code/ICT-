import { readingScript } from "../format.mjs";
import { createScenePlayback } from "../../shared/scene-playback.mjs";

const field=(label,unit,min,max,defaultValue)=>({label,unit,min,max,...(defaultValue!==undefined&&{defaultValue})});
const metric=(label,unit)=>({label,unit});
export const oscillatorModel={
  title:"弹簧振子的平衡位置与能量",
  assumption:"理想轻弹簧两端固定连接，无阻尼。正方向为向右或竖直向下。位移从平衡位置算，弹簧形变从原长算。重力势能在弹簧原长处取零。",
  fields:{
    mass:field("物块质量","kg",.01,100),
    stiffness:field("劲度系数","N/m",.1,5000),
    vertical:{...field("放置方式（0 水平、1 竖直）","",0,1,0),values:[0,1]},
    displacement:field("相对平衡位置的初位移","m",-10,10),
    velocity:field("初速度","m/s",-40,40,0),
    length:field("原长（0 仅示意）","m",0,20,0),
    g:field("重力加速度","m/s²",.01,100,9.8),
    duration:field("观察时长（0 取两周期）","s",0,120,0)
  },
  metrics:{
    equilibrium:metric("平衡时伸长量","m"),extension:metric("相对原长的形变","m"),
    amplitude:metric("振幅","m"),period:metric("固有周期","s"),
    x:metric("相对平衡位置的位移","m"),v:metric("速度","m/s"),a:metric("加速度","m/s²"),
    elasticForce:metric("沿振动方向的弹力","N"),net:metric("回复力","N"),
    kinetic:metric("动能","J"),elastic:metric("弹性势能","J"),gravitational:metric("重力势能","J"),
    effective:metric("相对平衡点的总势能","J"),energy:metric("振动能量","J"),
  },
  solve:solveOscillator
};

// u measures spring extension, x=u−mg/k (or x=u for a horizontal guide).
// Ug=−mgu in the vertical case. Subtracting the minimum of Ue+Ug gives kx²/2.
export function solveOscillator({mass,stiffness,vertical=0,displacement,velocity=0,g=9.8,length=0,duration=0}){
  const omega=Math.sqrt(stiffness/mass),period=2*Math.PI/omega;
  const equilibrium=vertical?mass*g/stiffness:0;
  const amplitude=Math.hypot(displacement,velocity/omega);
  if(length>0&&length+equilibrium<=amplitude)throw Error("这组参数会把弹簧压到零长度，请减小初位移或初速度。");
  const end=duration||2*period,energy=stiffness*amplitude**2/2;
  const phase=Math.atan2(velocity/omega,displacement);
  const wrap=u=>((u%Math.PI)+Math.PI)%Math.PI;
  const firstBalance=amplitude?wrap(phase+Math.PI/2)/omega:0;
  const firstTurn=amplitude?wrap(phase)/omega:0;
  const events=[{t:0,label:"初始状态"}];
  if(firstBalance>0&&firstBalance<end)events.push({t:firstBalance,label:"经过平衡位置"});
  if(firstTurn>0&&firstTurn<end)events.push({t:firstTurn,label:"到达端点"});
  events.push({t:end,label:"观察结束"});events.sort((a,b)=>a.t-b.t);
  return {end,period,amplitude,omega,equilibrium,firstBalance,firstTurn,events,at(seconds){
    const phase=omega*(Math.max(0,Math.min(end,seconds))%period);
    const c=Math.cos(phase),s=Math.sin(phase);
    const x=displacement*c+velocity*s/omega,v=velocity*c-omega*displacement*s;
    const extension=equilibrium+x,net=-stiffness*x;
    return {period,amplitude,equilibrium,extension,x,v,a:net/mass,
      elasticForce:-stiffness*extension,net,kinetic:mass*v*v/2,elastic:stiffness*extension**2/2,
      gravitational:vertical?-mass*g*extension:0,effective:stiffness*x*x/2,energy};
  }};
}

function mountOscillator({current,original,fields},solve){
  const el=id=>document.getElementById(id),bench=el("bench"),graph=el("graph"),time=el("time"),speed=el("speed");
  const clamp=(v,l,h)=>Math.min(h,Math.max(l,v));
  const valid=(k,v)=>Number.isFinite(v)&&v>=fields[k].min&&v<=fields[k].max&&(!fields[k].values||fields[k].values.includes(v));
  const txt=(id,t)=>{const n=el(id);if(n.textContent!==t)n.textContent=t;};
  const fmt=n=>Math.abs(n)<1e-11?"0":readingText(n);
  const teal="#087869",copper="#b26023",blue="#3969a2",ink="#203d43",gray="#567074",lineColor="#dce8e7";
  const embedded=parent!==window;
  const controls={},steps=["equilibrium","motion","energy"];
  let p,orbit,t=0,focus="motion",ok=true,reduce=false,tick=0,handle,drag,windowSpan;
  if(embedded)el("title").hidden=true;
  const clock=createScenePlayback(v=>{
    t=v;draw();if(performance.now()-tick>240){tick=performance.now();report();}
  },()=>{pause();report();});
  function report(){
    if(embedded)parent.postMessage({type:"learning:config",valid:ok,values:{...p,fontSize:Number(el("size").value)},
      measurements:ok?{...orbit.at(t),t}:{},trackState:{time:t,metric:focus==="energy"?"kinetic":"x",window:focus,speed:speed.value,graph:"curve"}},"*");
  }
  function paint(canvas){
    const w=canvas.clientWidth,h=canvas.clientHeight,ratio=Math.min(2,devicePixelRatio||1);
    const width=Math.round(w*ratio),height=Math.round(h*ratio);
    if(width!==canvas.width||height!==canvas.height){canvas.width=width;canvas.height=height;}
    const c=canvas.getContext("2d");c.setTransform(ratio,0,0,ratio,0,0);
    c.fillStyle="#fff";c.fillRect(0,0,w,h);c.lineCap="round";c.lineJoin="round";
    function label(s,x,y,fill=gray,align="left",font=11,max=w){
      c.fillStyle=fill;c.textAlign=align;c.textBaseline="middle";c.font="550 "+font+"px system-ui";c.fillText(s,x,y,max);
    }
    function stroke(color,width=1,dash=[]){c.strokeStyle=color;c.lineWidth=width;c.setLineDash(dash);c.stroke();c.setLineDash([]);}
    function line(x,y,a,b,color=gray,width=1,dash=[]){c.beginPath();c.moveTo(x,y);c.lineTo(a,b);stroke(color,width,dash);}
    function box(x,y,w,h,r,color){
      c.fillStyle=color;c.beginPath();c.roundRect(x,y,w,h,r);c.fill();
    }
    function arrow(x,y,dx,dy,color){
      const l=Math.hypot(dx,dy);if(l<1)return;
      c.save();c.translate(x,y);c.rotate(Math.atan2(dy,dx));line(0,0,l,0,color,2);
      const tip=Math.min(l*.5,7);
      c.fillStyle=color;c.beginPath();c.moveTo(l,0);c.lineTo(l-tip,tip*.5);c.lineTo(l-tip,-tip*.5);c.fill();c.restore();
    }
    return {w,h,c,label,stroke,line,box,arrow};
  }

  function apparatus(m){
    const {w,h,c,label,stroke,line,box,arrow}=paint(bench);
    if(w<80||h<80)return;
    const vertical=p.vertical===1,portrait=w<415;
    const room=portrait?w:Math.round(w*.57);
    const ref=orbit.equilibrium,amplitude=orbit.amplitude;
    const L=drag?.L||p.length||Math.max(.14,ref*1.25,amplitude*1.28);
    const anchor=vertical?30:23;
    const span=(vertical?h-83:room-78);
    const scale=drag?.scale||span/(L+ref+Math.max(amplitude,.14*L));
    const base=anchor+L*scale,balance=base+ref*scale,edge=balance+m.x*scale;
    const axis=vertical?Math.max(102,room*.39):h*.54;
    const centre=edge+16;
    handle={axis,centre,vertical,scale,balance,L};
    label(vertical?"竖直 · 向下为正":"水平 · 向右为正",12,14,ink,"left",12);
    label("T = "+fmt(orbit.period)+" s",room-10,14,teal,"right",12,room*.43);
    c.save();
    if(vertical)c.transform(0,1,1,0,0,0);
    if(!vertical){
      line(11,axis+21,room-9,axis+21,gray,2);
      for(let i=15;i<room-11;i+=10)line(i,axis+23,i-4,axis+28,"#acc3bf",1.4);
    }
    box(anchor-5,axis-36,6,72,1,"#5b747a");
    const rail=c.createLinearGradient(0,axis-14,0,axis+14);
    rail.addColorStop(0,"#527078");rail.addColorStop(.35,"#bacdd1");rail.addColorStop(.76,"#58787e");rail.addColorStop(1,"#314f55");
    const cap=Math.min((edge-anchor)*.12,10);
    const coils=Math.max(2,Math.min(10,Math.floor(Math.max(26,L*scale)/12)));
    line(anchor,axis,anchor+cap,axis,"#52686e",2.5);
    for(let j=0;j<coils;j++){
      const step=(edge-anchor-2*cap)/coils,ox=anchor+cap+j*step;
      c.beginPath();c.moveTo(ox,axis);
      c.bezierCurveTo(ox+step*.25,axis-18,ox+step*1.15,axis-18,ox+step*.5,axis);
      c.bezierCurveTo(ox-step*.15,axis+18,ox+step*.75,axis+18,ox+step,axis);
      stroke(rail,2.5);
    }
    line(edge-cap,axis,edge,axis,"#52686e",2.5);
    box(edge-1,axis-21,34,42,5,"#09695e");
    const face=c.createLinearGradient(edge,axis-15,edge+28,axis+15);
    face.addColorStop(0,"#40a595");face.addColorStop(1,"#097768");
    box(edge,axis-20,32,40,4,face);
    line(edge+3,axis-17,edge+28,axis-17,"#9cd4cb",1.2);
    for(const n of vertical?[base,balance]:[balance]){
      line(n,axis+23,n,axis+65,n===balance?teal:gray,1.3,[4,3]);
    }
    if(Math.abs(edge-balance)>2){
      const u=axis+(vertical?41:47);
      arrow(balance,u,edge-balance,0,ink);
      line(edge,axis+22,edge,u+5,ink,1);
    }
    const max=Math.max(.00001,p.stiffness*(ref+amplitude));
    const start=vertical?clamp(centre,76,h-67):clamp(centre,55,room-53);
    const forceScale=37/max;
    line(start,axis-29,start,axis-86,"#dae8e7",1,[2,3]);
    arrow(start,axis-35,m.elasticForce*forceScale,0,blue);
    if(vertical)arrow(start,axis-60,p.mass*p.g*forceScale,0,copper);
    arrow(start,axis-85,m.net*forceScale,0,teal);
    if(!vertical)line(centre,axis-29,centre,axis-77,"#dae8e7",1,[2,3]);
    c.restore();
    label("m",vertical?axis:centre,vertical?centre:axis,"white","center",14);
    if(vertical){
      const delta=Math.max(0,(23-(balance-base))/2),x=axis+78;
      for(const [v,b,title,color] of [[base,base-delta,"原长处",gray],[balance,balance+delta,"平衡位置",teal]]){
        line(axis+65,v,x-4,b,color);
        label(title,x,b,color,"left",12,room-x-4);
      }
      label("合力",axis-85,h-15,teal,"center",10);
      label("重力",axis-60,h-15,copper,"center",10);
      label("弹力",axis-35,h-15,blue,"center",10);
      if(Math.abs(edge-balance)>18)label("x",axis+51,(edge+balance)/2,ink,"center",12);
    }else{
      label("原长处 = 平衡位置",clamp(balance,64,room-64),axis+80,teal,"center",12);
      label("弹力",13,axis-50,blue,"left",11);
      label("回复力",13,axis-100,teal,"left",11);
      if(Math.abs(edge-balance)>18)label("x",(edge+balance)/2,axis+57,ink,"center",12);
    }
    if(!portrait){
      const x=room+16,right=w-16,span=right-x;
      line(room+2,17,room+2,h-17,lineColor);
      label("振动能量",x,28,ink,"left",13);
      label(fmt(m.energy)+" J",right,28,ink,"right",13,span*.53);
      const frac=m.energy?clamp(m.kinetic/m.energy,0,1):0;
      box(x,46,span,10,3,lineColor);
      if(m.energy){box(x,46,span*frac,10,2,copper);box(x+span*frac,46,span*(1-frac),10,2,teal);}
      const rows=[["动能",m.kinetic,copper],["相对势能",m.effective,teal],
        ["弹性势能",m.elastic,blue],["重力势能",m.gravitational,gray],["弹力",m.elasticForce,blue],["回复力",m.net,teal]];
      rows.forEach(([name,n,color],i)=>{
        const y=78+i*25+(i>=2?7:0);
        label(name,x,y,color,"left",12);
        label(fmt(n)+(i>3?" N":" J"),right,y,color,"right",12,span*.57);
      });
      line(x,115,right,115,lineColor);
    }
    const shift=vertical?"平衡伸长 "+fmt(ref)+" m":"振幅 "+fmt(amplitude)+" m";
    label(shift,room-8,h-15,gray,"right",11,room*(vertical?.56:.9));
  }

  function graphReading(m){
    const {w,h,c,label,line,stroke,box}=paint(graph);
    if(w<80||h<50)return;
    const energy=focus==="energy";
    const l=49,r=w-20,top=33,bottom=h-22;
    const span=Math.min(orbit.end,Math.max(orbit.period*2,.00001));
    const start=Math.max(0,Math.min(orbit.end-span,Math.floor(Math.max(0,t-1e-10)/span)*span));
    const px=n=>l+(r-l)*(n-start)/span;
    const py=v=>energy?bottom-(bottom-top)*v/(m.energy||1):(bottom+top)/2-(bottom-top)*v/(m.amplitude||1)/2;
    windowSpan={l,r,start,span};
    label(energy?"能量 / J":"位移 / m",10,14,ink,"left",12);
    label(energy?"动能":"x(t)",energy?w-114:w-54,14,energy?copper:teal,"center",11);
    if(energy)label("相对势能",w-40,14,teal,"center",11);
    for(const v of energy?[0,m.energy]:[-m.amplitude,0,m.amplitude]){
      line(l,py(v),r,py(v),v===0?"#809a9d":lineColor);
      label(fmt(v),l-5,py(v),gray,"right",10,l-7);
    }
    const ticks=w<376?2:4;
    for(let i=0;i<=ticks;i++){
      const n=start+span*i/ticks;
      line(px(n),top,px(n),bottom,lineColor);
      label(fmt(n),px(n),h-9,gray,"center",10,39);
    }
    label("t/s",w-2,bottom-6,gray,"right",10);
    for(const [key,color] of energy?[["kinetic",copper],["effective",teal]]:[["x",teal]]){
      c.beginPath();
      for(let i=0;i<=256;i++){
        const n=start+span*i/256;
        c.lineTo(px(n),py(orbit.at(n)[key]));
      }
      stroke(color,2,key==="effective"?[5,3]:[]);
      box(px(t)-4,py(m[key])-4,8,8,4,color);
    }
    line(px(t),top-4,px(t),bottom+2,"#365756",1.1);
    graph.setAttribute("aria-valuenow",String(t));
  }

  function draw(){
    if(!ok)return;
    const m=orbit.at(t);apparatus(m);graphReading(m);
    for(const [key,unit] of [["x"," m"],["v"," m/s"],["extension"," m"],["net"," N"],["elastic"," J"],
      ["kinetic"," J"],["effective"," J"],["energy"," J"],["gravitational"," J"],["elasticForce"," N"]])
      txt(key,fmt(m[key])+unit);
    txt("clock",fmt(t)+" s");time.value=t;
    for(const key of steps)el(key).setAttribute("aria-pressed",String(focus===key));
    txt("guide",!m.amplitude?"物块在平衡位置静止。拖开后松手，再播放。":
      focus==="equilibrium"?(p.vertical?"原长处弹力为零。平衡处弹力恰好抵消重力，回复力为零。":"弹力与回复力相同，水平导轨的支持力抵消重力。"):
      focus==="energy"?"相对势能以平衡位置的总势能为零点。拖动曲线，核对它和动能之和。":
      "拖动物块设定新起点，松手后从静止开始。拖动下方曲线逐帧回看。");
    txt("hint",(p.vertical?"蓝色表示弹力，橙色表示重力，绿色表示回复力。":"蓝色表示弹力，绿色表示回复力。") +
      (p.length?"":"原长仅示意。"));
  }
  function pause(){clock.stop();txt("play",t===orbit?.end?"重播":"播放");}
  function seek(n){if(!ok)return;pause();t=clamp(n,0,orbit.end);draw();report();}
  function run(){
    if(!ok||!orbit.amplitude)return;
    if(clock.active){pause();report();return;}
    if(t>=orbit.end)t=0;
    const total=orbit.end/orbit.period;
    const seconds=Math.max(2.5,3.9*total);
    txt("play","暂停");draw();
    clock.start(t,[{from:0,to:orbit.end,duration:1000*seconds}],()=>Number(speed.value));
  }
  function cue(key){
    if(!ok||!steps.includes(key))return false;
    pause();focus=key;
    if(key==="equilibrium")t=orbit.firstBalance<=orbit.end?orbit.firstBalance:0;
    if(key==="motion")t=0;
    if(key==="energy")t=p.duration?orbit.end:Math.min(orbit.end,orbit.period/8);
    if(key==="motion"&&!reduce)run();
    draw();report();return true;
  }
  function showError(s){
    pause();ok=false;el("display").hidden=true;txt("error",s);report();
  }
  function setup(next,at=0,send=true){
    pause();
    for(const [k,f] of Object.entries(fields))if(!valid(k,next[k])){
      showError("请检查"+f.label+"，可取 "+f.min+" 至 "+f.max+"。");return false;
    }
    try{orbit=solve(next);}catch(err){showError(err.message);return false;}
    p={...next};ok=true;t=clamp(at,0,orbit.end);
    for(const k of Object.keys(controls))if(document.activeElement!==controls[k])controls[k].value=p[k];
    el("display").hidden=false;el("play").disabled=!orbit.amplitude;txt("error","");
    el("vertical").setAttribute("aria-pressed",String(!!p.vertical));
    el("horizontal").setAttribute("aria-pressed",String(!p.vertical));
    for(const key of ["mass","stiffness"]){
      const field=el("slider-"+key);
      field.value=Math.log(p[key]);txt("output-"+key,fmt(p[key])+" "+fields[key].unit);
    }
    graph.setAttribute("aria-valuemax",String(orbit.end));
    time.max=orbit.end;draw();if(send)report();return true;
  }
  for(const [k,f] of Object.entries(fields)){
    if(k==="vertical")continue;
    const item=document.createElement("label"),input=document.createElement("input");
    item.textContent=f.label+" / "+f.unit;
    Object.assign(input,{type:"number",name:k,min:f.min,max:f.max,step:"any",value:p?.[k]??current[k]});
    input.oninput=()=>setup({...p,...Object.fromEntries(Object.entries(controls).map(([k,v])=>[k,v.valueAsNumber]))});
    item.append(input);el("parameters").append(item);controls[k]=input;
  }
  for(const key of ["mass","stiffness"]){
    const field=el("slider-"+key);
    field.min=Math.log(fields[key].min);field.max=Math.log(fields[key].max);
    field.oninput=()=>setup({...p,[key]:+Math.exp(field.valueAsNumber).toPrecision(4)});
  }
  function switchAxis(vertical){
    if(setup({...p,vertical}))focus="motion";
    draw();
  }
  el("vertical").onclick=()=>switchAxis(1);
  el("horizontal").onclick=()=>switchAxis(0);
  el("parameters").onsubmit=e=>e.preventDefault();time.oninput=()=>seek(time.valueAsNumber);
  el("reset").onclick=()=>{focus="motion";setup(original);};
  el("play").onclick=run;
  el("step").onclick=()=>seek(t>=orbit.end?0:t+orbit.period/64);
  for(const key of steps)el(key).onclick=()=>cue(key);
  function pos(event,root){
    const r=root.getBoundingClientRect();
    return {x:event.clientX-r.left,y:event.clientY-r.top};
  }
  bench.onpointerdown=e=>{
    if(!ok||e.button!==0)return;
    const {x,y}=pos(e,bench),u=handle.vertical?y:x,v=handle.vertical?x:y;
    if(Math.abs(u-handle.centre)>26||Math.abs(v-handle.axis)>29)return;
    pause();focus="motion";drag={...handle,shift:u-handle.centre,id:e.pointerId,moved:false};bench.setPointerCapture(e.pointerId);
  };
  bench.onpointermove=e=>{
    if(!drag||drag.id!==e.pointerId)return;
    const {x,y}=pos(e,bench);
    const u=(drag.vertical?y:x)-drag.shift-16;
    const limit=Math.min(10,drag.L+orbit.equilibrium-1e-8);
    const delta=(u-drag.balance)/drag.scale;
    const displacement=clamp(Math.abs(u-drag.balance)<4?0:+delta.toPrecision(4),-limit,limit);
    drag.moved=true;setup({...p,displacement,velocity:0});
  };
  bench.onpointerup=()=>{const go=drag?.moved;drag=null;if(go&&!reduce)run();};
  bench.onpointercancel=bench.onlostpointercapture=()=>{drag=null;};
  graph.onpointerdown=e=>{if(ok&&e.button===0){graph.setPointerCapture(e.pointerId);graph.onpointermove(e);}};
  graph.onpointermove=e=>{
    if(!ok||!graph.hasPointerCapture(e.pointerId))return;
    const {l,r,start,span}=windowSpan;
    seek(start+span*clamp((pos(e,graph).x-l)/(r-l),0,1));
  };
  graph.onkeydown=e=>{
    if(!ok)return;
    const targets={ArrowLeft:t-orbit.period/80,ArrowRight:t+orbit.period/80,Home:0,End:orbit.end};
    if(Object.hasOwn(targets,e.key)){e.preventDefault();seek(targets[e.key]);}
  };
  const size=n=>{document.documentElement.style.fontSize=n+"px";el("size").value=n;};
  el("size").oninput=()=>{size(el("size").valueAsNumber);report();};
  document.addEventListener("visibilitychange",()=>{if(document.hidden){pause();report();}});
  addEventListener("message",e=>{
    if(e.source!==parent)return;
    const d=e.data;
    if(d?.type==="learning:pause-demo"){pause();report();}
    if(d?.type==="learning:init"){
      const next={...current};
      for(const k of Object.keys(fields))if(valid(k,d.values?.[k]))next[k]=d.values[k];
      if(Number.isInteger(d.values?.fontSize)&&d.values?.fontSize>=12&&d.values?.fontSize<=22)size(d.values.fontSize);
      if(["0.25","0.5","1","2"].includes(d.view?.speed))speed.value=d.view.speed;
      focus=steps.includes(d.view?.window)?d.view.window:"motion";reduce=!!d.reduceMotion;
      setup(next,Number.isFinite(d.view?.time)?d.view.time:0);
    }
    if(d?.type==="learning:cue"&&Array.isArray(d.actions)){
      const action=d.actions.find(a=>a.kind==="plot"&&steps.includes(a.key));
      parent.postMessage({type:"learning:cue-result",ticket:d.ticket,applied:!!action&&cue(action.key)},"*");
    }
  });
  setup(current,0,false);new ResizeObserver(draw).observe(bench);
}

const style=`
:root{font:15px/1.45 system-ui,"PingFang SC",sans-serif;color:#203d43;--line:#dce7e6;--green:#087869;--quiet:#527174;color-scheme:light}
*{box-sizing:border-box}body{margin:0;background:white}[hidden]{display:none!important}main{max-width:880px;margin:auto;padding:7px 12px;font-variant-numeric:tabular-nums}
h1{font-size:1.12rem;margin:0}button,input,select{font:inherit;color:inherit;min-width:0;accent-color:var(--green)}
button,select,input[type=number]{border:1px solid var(--line);background:white;min-height:31px;border-radius:8px;padding:5px 9px}
button,select,summary,input[type=range]{cursor:pointer}button[aria-pressed=true],button:hover{color:var(--green);background:#e7f5f0;border-color:#c1ded7}button:disabled{opacity:.5}
:focus-visible{outline:2px solid var(--green);outline-offset:1px}
canvas{display:block;width:100%;height:clamp(247px,36vh,342px);touch-action:none;cursor:grab}canvas:active{cursor:grabbing}
#board{border:1px solid var(--line);border-radius:12px;overflow:hidden}#graph{cursor:ew-resize;height:126px;border-top:1px solid var(--line)}
nav,.row{display:flex;gap:6px;flex-wrap:wrap;align-items:center;font-size:.78rem;margin:7px 0}
nav button{flex:1;white-space:nowrap}#play{background:var(--green);color:white}
#time{flex:1;width:35px}#clock{min-width:6ch;text-align:right}
dl{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));margin:0;padding:7px 2px;row-gap:7px;border-bottom:1px solid var(--line)}
dl div{padding:0 8px}dl div+div{border-left:1px solid var(--line)}
dt{font-size:.73rem;color:var(--quiet)}dd{margin:0;font-size:.9rem;color:var(--green);font-weight:600;overflow-wrap:anywhere}
#sliders{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:7px;font-size:.77rem}
#sliders label{background:#f3f7f6;border-radius:8px;display:grid;grid-template-columns:auto 1fr;gap:4px;padding:5px 9px}
#sliders input{grid-column:1/-1;width:100%;margin:0}#sliders output{text-align:right;color:var(--green)}
#hint{margin-right:auto;color:var(--quiet)}#extra{display:none}
p,details{font-size:.77rem;color:var(--quiet);margin:6px 0}#error{color:#a64b1d}
form{display:grid;grid-template-columns:repeat(auto-fit,minmax(122px,1fr));gap:8px;margin:7px 0}
form label{display:grid;gap:4px;align-content:end}form input{width:100%}
@media(max-width:440px){main{padding:5px 8px}button,select{padding-inline:6px}dl div{padding:0 5px}#extra{display:grid;grid-template-columns:repeat(3,minmax(0,1fr))}}
@media(max-width:335px){dl{grid-template-columns:repeat(2,minmax(0,1fr))}nav button{font-size:.7rem}#sliders label{padding-inline:3px}}
`;

export function renderOscillator(scene){
  const {fields,title}=oscillatorModel;
  const defaults=Object.fromEntries(Object.entries(fields).map(([k,f])=>[k,f.defaultValue]));
  const current={...defaults,...scene.parameters},original={...defaults,...(scene.original?.parameters??scene.parameters)};
  const data=JSON.stringify({current,original,fields}).replaceAll("<","\\u003c");
  const item=(key,label)=>'<div><dt>'+label+'</dt><dd id="'+key+'"></dd></div>';
  return `<!doctype html><html lang="zh-CN" data-paper-canvas data-oscillator="1"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><style>${style}</style><main>
<h1 id="title">${title}</h1>
<div id="display"><div id="board"><canvas id="bench" role="img" aria-label="弹簧振子，拖动物块设置初位移"></canvas>
<canvas id="graph" role="slider" tabindex="0" aria-valuemin="0" aria-label="沿曲线拖动回看位移或能量变化"></canvas></div>
<dl>${item("extension","弹簧形变")+item("x","相对位移 x")+item("v","速度")+item("net","回复力")}</dl>
<dl id="extra">${item("elasticForce","弹力")+item("elastic","弹性势能")+item("gravitational","重力势能")+item("kinetic","动能")+item("effective","相对势能")+item("energy","振动能量")}</dl>
<nav><button id="equilibrium">原长与平衡点</button><button id="motion">观察振动</button><button id="energy">能量转换</button></nav>
<div class="row"><button id="play">播放</button><button id="step">单步</button>
<select id="speed" aria-label="演示速度"><option value="0.25">0.25×</option><option value="0.5">0.5×</option><option value="1" selected>1×</option><option value="2">2×</option></select>
<input type="range" id="time" min="0" step="any" aria-label="时间"><output id="clock"></output></div>
<p id="guide"></p></div>
<div id="sliders"><label>质量<output id="output-mass"></output><input type="range" id="slider-mass" step="any" aria-label="质量"></label>
<label>劲度系数<output id="output-stiffness"></output><input type="range" id="slider-stiffness" step="any" aria-label="劲度系数"></label></div>
<div class="row"><button id="vertical">竖直</button><button id="horizontal">水平</button><span id="hint"></span><button id="reset">恢复题设</button></div>
<p id="error" role="alert"></p><details><summary>精确设定与初速度</summary><form id="parameters"></form>
<label class="row">画布字号<input type="range" id="size" min="12" max="22" value="15"></label>
<p>原长处的重力势能取零，振动能量以平衡时的总势能为基准。箭头按同一力标度绘制，动画速度作教学调整。</p></details>
</main><script>${readingScript}${createScenePlayback}\n(${mountOscillator})(${data},${solveOscillator});</script></html>`;
}
