import {createRig} from './rig.mjs';
import {createScenePlayback} from '../../shared/scene-playback.mjs';

const fmt=(x,places=2)=>Number.isFinite(x)?Number(x.toFixed(places)).toString():'—';
const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
const by=id=>document.getElementById(id);
function paintCanvas(canvas,draw){
  const w=canvas.clientWidth,h=canvas.clientHeight;if(!w||!h)return;
  const dpr=Math.min(2,window.devicePixelRatio||1),px=Math.round(w*dpr),py=Math.round(h*dpr);
  if(canvas.width!==px||canvas.height!==py){canvas.width=px;canvas.height=py}
  const c=canvas.getContext('2d');c.setTransform(dpr,0,0,dpr,0,0);c.clearRect(0,0,w,h);draw(c,w,h);
}
function stroke(c,pts,color,width=1,dash=[]){
  if(!pts.length)return;c.beginPath();c.moveTo(...pts[0]);for(const p of pts.slice(1))c.lineTo(...p);
  c.strokeStyle=color;c.lineWidth=width;c.setLineDash(dash);c.stroke();c.setLineDash([]);
}
function label(c,text,x,y,color='#b8cebd',align='left'){
  c.font='11px system-ui,sans-serif';c.fillStyle=color;c.textAlign=align;c.fillText(text,x,y);c.textAlign='left';
}
function dot(c,p,r,col){c.beginPath();c.arc(...p,r,0,2*Math.PI);c.fillStyle=col;c.fill()}
function dense(solution){return Array.from({length:141},(_,i)=>{const t=solution.end*i/140;return {t,...solution.at(t)}})}
function eventIndex(events,t){let n=-1;for(let i=0;i<events.length;i++)if(t+1e-9>=events[i].t)n=i;return n}

export function mount(config,solve,packedAsset){
  document.title=config.title;
  const base=Object.fromEntries(Object.entries(config.fields).map(([k,field])=>[k,field.defaultValue]).filter(([,v])=>Number.isFinite(v)));
  const original={...base,...config.original},initial={...base,...config.parameters};
  const values={...initial};
  const scaled=config.type==='spring_rebound_scaled',energyMode=config.type!=='spring_launch';
  const mainKey=scaled?'restitution':energyMode?'energy':'compression';
  const timeUnit=scaled?'T':'s', heightUnit=scaled?'h':'m', rangeUnit=scaled?'v₀T':'m',speedUnit=scaled?'v₀':'m/s';
  if(scaled)by('metric').querySelector('option[value=kinetic]')?.remove();
  let sim,baseline,samples,baselineSamples,phaseTime=0,rig=null,flatOnly=config.presentation==='schematic';
  let compare=false,view=energyMode?'overview':'detail',autoView=!energyMode,emitting=0,alive=true,epoch=0;
  const reduced=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let styleSize=15;
  const inputs=new Map(),outputs=new Map(),eventButtons=[];
  by('primaryLabel').textContent=scaled?'恢复系数 e':energyMode?'弹性势能':'初始压缩量';
  by('primary').setAttribute('aria-label',by('primaryLabel').textContent);
  by('assumption').textContent=scaled?config.assumption:energyMode?'从离台时刻开始。反弹按竖直恢复系数计算，忽略空气阻力。':config.assumption;
  for(const [key,field] of Object.entries(config.fields)){
    const wrapper=document.createElement('label');wrapper.textContent=field.label+(field.unit?' / '+field.unit:'');
    const input=document.createElement('input');Object.assign(input,{type:'number',name:key,min:field.min,max:field.max,step:'any'});
    wrapper.append(input);by('parameters').append(wrapper);inputs.set(key,input);
    input.addEventListener('change',()=>change(key,input.valueAsNumber));
  }
  for(const [key,field] of Object.entries(config.metrics)){
    const wrapper=document.createElement('label');wrapper.textContent=field.label+(field.unit?' / '+field.unit:'');
    const output=document.createElement('output');wrapper.append(output);by('numbers').append(wrapper);outputs.set(key,output);
  }
  const sizeLabel=document.createElement('label');sizeLabel.textContent='画布字号';const size=document.createElement('input');
  Object.assign(size,{type:'range',min:12,max:22,value:styleSize});sizeLabel.append(size);by('parameters').append(sizeLabel);
  size.oninput=()=>{styleSize=Number(size.value);document.body.style.fontSize=styleSize+'px';notify()};
  const known=(key,v)=>Number.isFinite(v)&&v>=config.fields[key].min&&v<=config.fields[key].max;
  const launch=()=>energyMode?0:(sim.events.find(e=>e.label==='离台')?.t??0);
  const hit=()=>energyMode?sim.hitTime:sim.end;
  const altitude=()=>energyMode?sim.launchHeight:values.height;
  const firstRange=()=>sim.firstRange??sim.at(hit()).x;
  const departure=()=>sim.exitSpeed??sim.at(launch()).vx;
  function notify(){
    if(emitting||window.parent===window)return;
    emitting=requestAnimationFrame(()=>{emitting=0;
      parent.postMessage({type:'learning:config',values:{...values,fontSize:styleSize},measurements:{
        ...sim.at(phaseTime),t:phaseTime,firstRange:firstRange(),exitSpeed:departure(),launchHeight:altitude()
      }},'*');
    });
  }
  function align(){
    if(!rig||!sim)return;
    const ref=compare?baseline:null;
    rig.updatePath(sim,altitude(),values.compression||0,firstRange(),ref);
    rig.setView(view);rig.pose(sim.at(phaseTime),phaseTime,sim.end);
  }
  function ambient(){
    by('camera').disabled=!rig||flatOnly;
    by('camera').textContent=view==='detail'?'运动全景':'装置特写';
    by('mode').hidden=!rig;by('mode').textContent=flatOnly?'三维视图':'二维视图';
    by('flat').hidden=!!rig&&!flatOnly;by('gl').style.visibility=rig&&!flatOnly?'visible':'hidden';
    by('hint').textContent=compare?'浅蓝为原题轨迹 · 琥珀为当前轨迹':rig&&!flatOnly?(view==='detail'?'装置特写 · 拖动旋转':'运动全景 · 拖动旋转'):(scaled?'归一化侧视 · 横纵轴各自定标':'侧视图 · 横纵等比例');
  }
  function events(){
    eventButtons.length=0;by('events').replaceChildren();
    for(const event of sim.events){
      const button=document.createElement('button');button.textContent=event.label+' '+fmt(event.t)+' '+timeUnit;
      button.onclick=()=>jump(event.t,true);by('events').append(button);eventButtons.push(button);
    }
  }
  function refresh(preserve=true){
    const oldTime=phaseTime,previousEnd=sim?.end;
    sim=solve({...values});baseline=solve({...original});
    samples=dense(sim);baselineSamples=dense(baseline);
    phaseTime=preserve&&previousEnd?clamp(oldTime/previousEnd*sim.end,0,sim.end):0;
    by('time').max=sim.end||1;by('time').disabled=!sim.end;by('play').disabled=!sim.end;by('step').disabled=!sim.end;
    const control=by('primary'),f=config.fields[mainKey],p=values[mainKey],orig=original[mainKey];
    control.min=f.min;control.max=Math.min(f.max,Math.max(energyMode?1:.40,p,2*orig));control.step='any';control.value=p;
    by('primaryValue').textContent=fmt(p)+' '+(f.unit||'');
    for(const [k,input] of inputs)input.value=values[k];
    by('speed').textContent=fmt(departure())+' '+speedUnit;by('range').textContent=fmt(firstRange())+' '+rangeUnit;
    by('status').hidden=true;events();align();paint();
  }
  function change(k,v){
    if(!known(k,v)){by('status').hidden=false;by('status').textContent=config.fields[k].label+'的范围是 '+config.fields[k].min+' 至 '+config.fields[k].max+'。';inputs.get(k).value=values[k];return}
    pause(false);values[k]=v;refresh();notify();
  }
  function chart(current){
    paintCanvas(by('curve'),(c,w,h)=>{
      const key=by('metric').value,points=samples,field=config.metrics[key],ref=compare?baselineSamples:[];
      const ys=[...points,...ref].map(s=>s[key]).filter(Number.isFinite);if(!ys.length)return;
      const low=Math.min(0,...ys),hi=Math.max(low+.001,...ys),total=Math.max(sim.end,compare?baseline.end:0,.001);
      const left=5,right=w-55,top=6,bottom=h-11;
      const map=s=>[left+s.t/total*(right-left),bottom-(s[key]-low)/(hi-low)*(bottom-top)];
      stroke(c,[[left,bottom],[right,bottom]],'#4a6152');stroke(c,[[left,top],[right,top]],'#354e40',1,[3,5]);
      if(ref.length)stroke(c,ref.map(map),'#8dc1d5',1.5,[3,4]);
      stroke(c,points.map(map),'#badbaf',1.8);
      const cursor=map({...current,t:phaseTime});stroke(c,[[cursor[0],top],[cursor[0],bottom]],'#f1bb76',1);
      dot(c,cursor,3.1,'#ffc781');
      label(c,fmt(hi)+' '+(field.unit||''),right+5,top+5);
      label(c,fmt(total)+' '+timeUnit,right+5,h-3);
      by('curveLabel').textContent=({x:'x(t)',y:'y(t)',vx:'vₓ(t)',vy:'vᵧ(t)',kinetic:'Eₖ(t)'})[key];
    });
  }
  function flat(s){
    paintCanvas(by('flat'),(c,w,h)=>{
      const H=Math.max(.025,altitude(),compare?baselineSamples[0].y:0);
      const xMin=Math.min(-.4,-(values.compression||0)*1.5),xMax=Math.max(.45,samples.at(-1).x,compare?baselineSamples.at(-1).x:0);
      const scale=Math.min((w-64)/(xMax-xMin),(h-60)/H);
      const left=(w-(xMax-xMin)*scale)/2-xMin*scale,floor=h-29,pt=s=>[left+s.x*scale,floor-s.y*scale];
      for(let y=24;y<h-22;y+=28)stroke(c,[[13,y],[w-13,y]],'#2d463a',.65);
      stroke(c,[[15,floor],[w-15,floor]],'#96ae99');
      const edge=pt({x:0,y:altitude()});stroke(c,[[Math.max(12,left-(w*.24)),edge[1]],[left,edge[1]],[left,floor]],'#aac8b3',2);
      if(compare)stroke(c,baselineSamples.map(pt),'#95c9d9',1.6,[5,4]);
      stroke(c,samples.map(pt),'#758c7c',1,[3,5]);
      const now=pt(s);stroke(c,[...samples.filter(v=>v.t<phaseTime).map(pt),now],'#f3b772',2.3);
      c.fillStyle='#e5a852';c.fillRect(now[0]-5,now[1]-7,10,8);
      if(s.vx||s.vy){const mag=Math.hypot(s.vx,s.vy),length=Math.min(32,11+mag*2);stroke(c,[now,[now[0]+length*s.vx/mag,now[1]-length*s.vy/mag]],'#d6f2a2',2)}
      label(c,'离台',clamp(left+5,5,w-37),clamp(edge[1]-10,14,h-40));label(c,'R = '+fmt(firstRange())+' '+rangeUnit,clamp(left+firstRange()*scale,55,w-55),floor+15,'#edc590','center');
    });
  }
  function paint(){
    const current=sim.at(phaseTime),events=sim.events,idx=eventIndex(events,phaseTime);
    by('time').value=phaseTime;by('clock').textContent=fmt(phaseTime)+' '+timeUnit;
    by('phase').textContent=!sim.end?'静止':energyMode?(phaseTime<sim.hitTime?'离台平抛':phaseTime>=sim.end?'再次触地':'触地后反弹'):(phaseTime<launch()?'弹簧释放':phaseTime>=sim.end?'落地':'离台平抛');
    by('altitude').textContent=fmt(current.y)+' '+heightUnit;for(const [k,output] of outputs)output.textContent=fmt(current[k]);
    eventButtons.forEach((el,i)=>el.setAttribute('aria-pressed',String(i===idx)));
    by('formula').textContent=scaled?'H/h = 1/e² = '+fmt(sim.launchHeight)+'　·　R/(v₀T) = 1/e = '+fmt(sim.firstRange):energyMode?'H = h/e²　·　R = v₀√(2H/g)':'v₀ = x₀√(k/m)　·　R = v₀√(2H/g)';
    if(rig&&!flatOnly)rig.pose(current,phaseTime,sim.end);else flat(current);chart(current);
  }
  function pause(emit=true){
    playback.stop();by('play').textContent='播放';by('play').setAttribute('aria-pressed','false');
    if(emit)notify();
  }
  function chooseView(mode){view=mode;rig?.setView(view);ambient()}
  function jump(t,reframe){
    pause(false);phaseTime=clamp(t,0,sim.end);
    if(reframe&&autoView&&!energyMode)chooseView(phaseTime>=launch()&&phaseTime>0?'overview':'detail');
    paint();notify();
  }
  const playback=createScenePlayback(value=>{
    const old=phaseTime;phaseTime=value;
    if(autoView&&view==='detail'&&old<launch()&&phaseTime>=launch())chooseView('overview');
    paint();
  },()=>{
    by('play').textContent='重播';by('play').setAttribute('aria-pressed','false');notify();
  });
  by('play').onclick=()=>{
    if(playback.active){pause();return}
    if(phaseTime>=sim.end)jump(0,true);
    const cues=[0,...new Set(sim.events.map(event=>event.t).filter(t=>t>0 && t<sim.end)),sim.end];
    const timeline=cues.slice(1).map((to,index)=>{
      const from=cues[index];
      return {from,to,duration:Math.max(960,6400*(to-from)/sim.end),hold:to<sim.end?840:0};
    });
    by('play').textContent='暂停';by('play').setAttribute('aria-pressed','true');
    playback.start(phaseTime,timeline,()=>Number(by('spring-speed').value));
  };
  by('step').onclick=()=>jump(phaseTime+sim.end/180,true);
  by('time').oninput=e=>jump(Number(e.target.value),true);
  by('primary').oninput=e=>change(mainKey,Number(Number(e.target.value).toPrecision(4)));
  by('compare').onclick=()=>{compare=!compare;by('compare').setAttribute('aria-pressed',compare);if(compare)chooseView('overview');align();paint()};
  by('camera').onclick=()=>{autoView=false;chooseView(view==='detail'?'overview':'detail')};
  by('mode').onclick=()=>{flatOnly=!flatOnly;ambient();if(!flatOnly)rig.resize();paint()};
  by('metric').onchange=paint;
  by('reset').onclick=()=>{pause(false);Object.assign(values,original);autoView=!energyMode;view=energyMode?'overview':'detail';refresh(false);ambient();notify()};
  document.addEventListener('visibilitychange',()=>{if(document.hidden)pause()});
  window.addEventListener('message',e=>{
    if(e.source!==parent||e.data?.type!=='learning:init')return;
    const incoming=e.data.values||{};
    if(Number.isInteger(incoming.fontSize)&&incoming.fontSize>=12&&incoming.fontSize<=22){
      styleSize=incoming.fontSize;size.value=styleSize;document.body.style.fontSize=styleSize+'px';
    }
    let touched=false;for(const k of Object.keys(config.fields))if(known(k,incoming[k])&&values[k]!==incoming[k]){values[k]=incoming[k];touched=true}
    if(touched)refresh();
  });
  // Paint a working diagram first. Rendering the authored mesh never blocks changing a parameter.
  refresh(false);ambient();
  const observer=new ResizeObserver(()=>{if(alive)paint()});observer.observe(by('flat').parentElement);observer.observe(by('curve'));
  function fallback(){rig=null;flatOnly=true;ambient();paint()}
  const start=()=>{const id=++epoch;createRig(by('gl'),packedAsset,fallback,energyMode).then(created=>{
    if(!alive||id!==epoch){created.dispose();return}
    rig=created;align();ambient();paint();
  }).catch(fallback)};
  if(reduced)by('play').title='按下播放后才开始运动';
  requestAnimationFrame(()=>requestAnimationFrame(start));
  window.addEventListener('pagehide',()=>{alive=false;epoch++;pause(false);cancelAnimationFrame(emitting);observer.disconnect();rig?.dispose()},{once:true});
}
