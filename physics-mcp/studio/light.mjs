import { opticalFields, readLight, slitIntensity } from "../models.mjs";
import { slitSweep } from "../../shared/instrument-scenes.mjs";

export const isLight = type => type==="double_slit" || type==="photoelectric";

export function lightDefaults(scene) {
  const p={wavelength:550,separation:.2,distance:1,work:2,frequency:7,
    brightness:60,reverse:0,marked:0,hits:0,probe:0,duality:0,blocked:0,slitWidth:0,panel:scene.type==="photoelectric"?2:0};
  for(const [k,{min,max,integer}] of Object.entries(opticalFields)){
    const n=scene.parameters?.[k];
    if(Number.isFinite(n) && n>=min && n<=max && (!integer||Number.isInteger(n)))p[k]=n;
  }
  if(p.blocked)p.marked=0;
  if(p.slitWidth>=p.separation || p.blocked&&!p.slitWidth)p.slitWidth=p.separation/4;
  if(p.marked&&p.panel===0)p.panel=1;
  return p;
}

export function lightReadings(p) {
  const r=readLight(p);
  return p.panel===2 ? {photon:r.photon,threshold:r.threshold,collected:Number(r.arrival),
    ...(r.energy!==null && {energy:r.energy,stopping:r.stopping})}
    : {...(!p.marked && !p.blocked && {spacing:r.spacing}),intensity:r.intensity,
        ...(r.firstZero && {firstZero:r.firstZero,peak:p.blocked ? .25 : p.marked ? .5 : 1})};
}

// Extend older experiments at read time without rewriting the stored prompt,
// source or signed scene. Only the current instrument sends measurements.
export function lightMetadata(scene) {
  const p=lightDefaults(scene);
  const quantities={...opticalFields,photon:{label:"光子能量",unit:"eV"},threshold:{label:"截止频率",unit:"Hz"},
    energy:{label:"最大初动能",unit:"eV"},stopping:{label:"遏止电压",unit:"V"},collected:{label:"可到达收集极（1 是）"},
    spacing:{label:"干涉条纹间距",unit:"mm"},intensity:{label:"探针相对光强"},
    firstZero:{label:"衍射第一暗纹距中央",unit:"mm"},peak:{label:"中央相对光强"},
    marked:{label:"路径标记",states:["关闭","开启"]}};
  return {defaults:{...p,fontSize:15},parameterKeys:Object.keys(p),measurements:lightReadings(p),
    measurementKeys:Object.keys(quantities).filter(k=>!(k in p)),quantities,
    optionalParameters:Object.fromEntries(Object.entries(opticalFields).map(([k,{min,max}])=>[k,{type:"number",min,max}]))};
}

// Rebuild the same sampled screen at the same count. Do not assign trajectories
// through individual slits. No interference term for orthogonal path labels.
export function hitSampler(marked,extent,spacing,center=0,firstZero=null,blocked=0) {
  let seed=0x3602a0cd;
  const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  if(firstZero){
    seed^=blocked ? 0x134ab*blocked : marked ? 0x63a71 : 0;
    // A detector far from the central lobe can be very dim. A normalized
    // cumulative distribution has bounded cost even in that far-field tail.
    const n=2048,cdf=new Float64Array(n);
    let total=0;
    for(let i=0;i<n;i++){
      const y=center+extent*(1-(2*i+1)/n);
      cdf[i]=total+=slitIntensity(y,spacing,firstZero,marked,blocked);
    }
    return ()=>{
      const v=total*random();
      let lo=0,hi=n-1;
      while(lo<hi){
        const mid=(lo+hi)>>1;
        if(cdf[mid]<=v)lo=mid+1;else hi=mid;
      }
      return {x:random(),y:2*(lo+random())/n-1};
    };
  }
  return ()=>{
    let y;
    do {y=2*random()-1;} while(!marked && random()>Math.cos(Math.PI*(center-y*extent)/spacing)**2);
    return {x:random(),y};
  };
}

// The diagram uses a log scale for the three orders of magnitude in d. Keep
// the forward and inverse maps together so a stationary grab never edits d.
export function slitHandle(value,fromGrip=false){
  return fromGrip?10**((Math.max(16,Math.min(76,value))-16)/20-2):
    16+20*(Math.log10(value)+2);
}

// Move the detector window to the requested position, never move the probe
// onto a different fringe to fit the initial drawing.
export function detectorWindow(p,spacing,center=0){
  const half=Math.min(50*p.distance,p.slitWidth>0?Math.min(1.8*spacing*p.separation/p.slitWidth,20*spacing):
    12*4**Math.round(Math.log(spacing/2.75)/Math.log(4)));
  if(!Number.isFinite(center)||Math.abs(p.probe-center)>half+half*1e-10)center=Math.abs(p.probe)<=half?0:p.probe;
  center=Math.min(1000-half,Math.max(-1000+half,center));
  return {center,half};
}

// Uniform retarding field across a unit gap. The fastest electron at 1 eV
// takes one unit of time to cross in zero field. Stop at the first electrode.
export function electronPath(energy,reverse,t) {
  if(!(energy>0) || t<0)return null;
  const v=Math.sqrt(energy);
  if(energy-reverse>1e-12 && t>=2/(v+Math.sqrt(energy-reverse)))return {x:1,done:"collected"};
  if(reverse>0 && t>=4*v/reverse)return {x:0,done:"returned"};
  return {x:Math.max(0,Math.min(1,v*t-reverse*t*t/4)),back:reverse*t>2*v};
}

function mountLight(initial,bounds,sweep) {
  const $=id=>document.getElementById(id), canvas=$("bench"),g=canvas.getContext("2d");
  const clamp=(x,a,b)=>Math.max(a,Math.min(x,b)), tau=2*Math.PI;
  const fmt=(x,n=3)=>Number.isFinite(x)?(x!==0 && Math.abs(x)<.001?x.toExponential(2):String(+x.toFixed(n))):"—";
  const systemReduced=matchMedia("(prefers-reduced-motion: reduce)").matches;
  let reduce=systemReduced;
  let p={...initial}, r=readLight(p), playing=!reduce, tick=0, prev=0, frame=0, focus="", dragging=false;
  let center=0,firstInit=true,markerChoice=p.marked,grab=null,speed=1,chartRange;
  const slot=()=>p.blocked?1+p.blocked:p.marked;
  const savedCounts=[0,0,0,0],histogram=new Uint16Array(64);
  savedCounts[slot()]=p.hits;
  let referenceCount=0;
  const live=parent!==window;
  let sample, reference, count=0, sampleKey="", lastHit, lastHitTime=-1, nextHit=.1, lastReport=0;
  const dots=document.createElement("canvas");dots.width=190;dots.height=378;
  const ink=dots.getContext("2d");
  const control=document.createElement("canvas");control.width=190;control.height=378;
  const refInk=control.getContext("2d");
  // Cache the fixed optical table and the intensity profile independently.
  // A moving wavefront or probe does not change the illumination on the screen.
  const table=document.createElement("canvas"), tableInk=table.getContext("2d");
  const strip=document.createElement("canvas");strip.width=1;strip.height=376;
  const stripInk=strip.getContext("2d");
  let stripKey="",tableKey="",viewWidth=640;
  const photo=()=>p.panel===2;
  // Calibrated screen scale remains fixed for nearby values.
  // Keep a common ruler across wavelength / separation comparisons.
  // Independently zooming each pattern can invert the apparent change.
  const sweepSpacing=sweep?.map(s=>readLight({...initial,...s}).spacing);
  const windowSpacing=()=>sweepSpacing&&!p.slitWidth?Math.max(...sweepSpacing):r.spacing;
  const extent=()=>detectorWindow(p,windowSpacing(),center).half;
  const top=()=>center+extent(),bottom=()=>center-extent();
  const screenY=()=>146-94*(p.probe-center)/extent();
  const compact=()=>viewWidth<485;
  const offsetY=()=>compact()?36:0;
  const worldHeight=()=>294+2*offsetY();
  const voltageMax=()=>grab?.max??Math.max(4,(r.energy??0)+.2,p.reverse);
  function hue(nm){
    if(nm<380)return "#b4a1ff";
    if(nm>780)return "#ff9274";
    const h=nm<440?275-(nm-380)*.7:nm<490?233-(nm-440)*1.06:nm<580?180-(nm-490)*1.32:nm<650?61-(nm-580)*.87:0;
    return "hsl("+h+" 96% 67%)";
  }
  const nm=()=>photo()?2997.92458/p.frequency:p.wavelength;
  function report(){
    savedCounts[slot()]=p.hits;
    if(live)parent.postMessage({type:"learning:config",values:{...p},measurements:lightReadings(p),
      trackState:{time:tick,graph:playing?"play":"pause",speed:String(speed),overlay:!!markerChoice,
        metric:$("theory").open?"curve":"bench",window:JSON.stringify([center,...savedCounts])}},"*");
    lastReport=performance.now();
  }
  function sampleDetector(){
    const key=[p.wavelength,p.separation,p.distance,p.slitWidth,slot(),center].join("/");
    if(sampleKey!==key || count>p.hits){
      ink.clearRect(0,0,dots.width,dots.height);sampleKey=key;count=0;
      sample=hitSampler(p.marked,extent(),r.spacing,center,r.firstZero,p.blocked);lastHit=null;histogram.fill(0);
      refInk.clearRect(0,0,control.width,control.height);
      reference=hitSampler(false,extent(),r.spacing,center,r.firstZero);referenceCount=0;
    }
    refInk.fillStyle=ink.fillStyle=hue(p.wavelength);
    while(count<p.hits){
      const point=sample();
      histogram[Math.floor((point.y+1)*histogram.length/2)]++;
      lastHit=point;lastHitTime=tick;
      ink.fillRect(point.x*186,187*(point.y+1),3,3);
      count++;
    }
    const target=p.blocked ? savedCounts[0]||count : p.marked ? count : 0;
    while(referenceCount<target){
      const ref=reference();
      refInk.fillRect(ref.x*186,187*(ref.y+1),3,3);
      referenceCount++;
    }
  }
  const fields={
    wavelength:["波长","nm",380,780,1],separation:["缝距","mm",.01,1,.01],distance:["屏距","m",.1,4,.05],
    slitWidth:["缝宽","mm",.001,.1,.001],
    work:["逸出功","eV",.1,6,.05],frequency:["光频率","×10¹⁴ Hz",1,12,.05],
    brightness:["光子通量","%",0,100,1],reverse:["反向电压","V",0,4,.01],
  };
  for(const [key,[label,unit,min,max,step]] of Object.entries(fields)){
    const box=document.createElement("div");box.className="field";box.id="field-"+key;
    box.innerHTML='<label for="'+key+'">'+label+'</label><span><input type="number" id="edit-'+key+'" aria-label="'+label+'数值" step="any" min="'+bounds[key].min+'" max="'+bounds[key].max+'"> '+unit+'</span>'+
      '<input type="range" id="'+key+'" min="'+min+'" max="'+max+'" step="'+step+'" aria-label="'+label+'">';
    $("params").append(box);
    $(key).oninput=()=>edit(key,+$(key).value);
    const num=$("edit-"+key);
    num.onchange=()=>{
      const v=num.valueAsNumber;
      if(!Number.isFinite(v)||!num.checkValidity()){
        num.value=fmt(p[key],6);
        $("feedback").textContent="可调范围为 "+bounds[key].min+" 到 "+bounds[key].max+" "+unit+"。";
      } else edit(key,v);
    };
    num.onkeydown=e=>{if(e.key==="Enter")num.blur()};
  }
  function controls(){
    $("experiment").setAttribute("data-focus",focus);
    for(const [key,[label,unit,min,max]] of Object.entries(fields)){
      const el=$(key),shown=(["wavelength","separation","distance","slitWidth"].includes(key))!==photo();
      $("field-"+key).hidden=!shown;
      $("field-"+key).classList.toggle("focus",focus===key);
      el.min=Math.min(min,p[key]);el.max=Math.max(max,p[key],key==="reverse"?voltageMax():0);
      if(key==="slitWidth"){
        el.min=p.blocked ? .001 : 0;
        el.max=Math.min((Math.ceil(p.separation*1000)-1)/1000,Math.max(max,p[key]));
        el.step=.001;
      }
      if(key==="separation")el.min=Math.max(.01,(Math.floor(p.slitWidth*100)+1)/100);
      el.value=p[key];
      if(document.activeElement!==$("edit-"+key))$("edit-"+key).value=fmt(p[key],6);
      el.style?.setProperty("--pct",100*(p[key]-el.min)/(el.max-el.min)+"%");
      el.setAttribute("aria-valuetext",fmt(p[key],6)+" "+unit);
    }
    $("params").classList.toggle("tube",photo());
    for(const el of document.querySelectorAll("[data-panel]"))el.setAttribute("aria-pressed",+el.dataset.panel===p.panel);
    $("play").textContent=playing?"暂停":"播放";
    $("play").disabled=$("step").disabled=p.panel===1&&p.hits>=12000;
    $("step").textContent=p.panel===1?"发射 1 个":"单步";
    $("statistics").hidden=p.panel!==1;
    $("stop").hidden=!photo();$("stop").disabled=!(r.energy>0&&p.brightness>0);
    $("mark").hidden=p.panel!==1;
    $("mark").setAttribute("aria-pressed",!!p.marked);
    $("mark").textContent=p.marked?"移除路径标记":p.blocked?"双开并标记路径":"标记路径";
    $("apertures").hidden=photo();
    for(const [index,id] of ["both","upper","lower"].entries())
      $(id).setAttribute("aria-pressed",index===p.blocked && !p.marked);
    $("toggle").hidden=photo();
    $("dark").hidden=photo()||!!p.marked&&!r.firstZero;
    $("dark").textContent=p.marked||p.blocked?"衍射第一暗纹":"第一暗纹";
    $("dark").disabled=(p.marked||p.blocked?r.firstZero:r.spacing/2)>50*p.distance;
    $("threshold").hidden=!photo();
    $("clear").disabled=!p.hits;
    $("burst").disabled=p.hits>=12000;
    $("space").hidden=photo();
    $("space").min=bottom();$("space").max=top();$("space").step="any";
    $("space").value=p.probe;
    $("speed").value=String(speed);
    $("bench").style?.setProperty("aspect-ratio","640 / "+worldHeight());
    canvas.setAttribute("aria-label",photo()?"光电管反向电压，左右方向键调节":
      (p.blocked===1?"上缝遮住":p.blocked===2?"下缝遮住":p.marked?"两缝全开且路径已标记":"双缝全开")+"。探针高度，上下方向键调节。");
    canvas.setAttribute("aria-orientation",photo()?"horizontal":"vertical");
    canvas.setAttribute("aria-valuemin",String(photo()?0:bottom()));
    canvas.setAttribute("aria-valuemax",String(photo()?voltageMax():top()));
    canvas.setAttribute("aria-valuenow",String(photo()?p.reverse:p.probe));
    canvas.setAttribute("aria-valuetext",photo()?fmt(p.reverse,5)+" 伏，"+(r.arrival?"有光电流":"无光电流"):
      fmt(p.probe,6)+" 毫米，相对光强 "+fmt(r.intensity,5));
    $("chart-caption").textContent=photo()?"最大初动能与频率":r.firstZero?"屏上相对光强 · 虚线为双开衍射包络":"屏上相对光强";
    $("chart").setAttribute("aria-label",photo()?"在曲线上拖动光频率":"在光强曲线上拖动探针");
    $("chart").setAttribute("aria-valuemin",String(photo()?0:bottom()));
    $("chart").setAttribute("aria-valuemax",String(photo()?maxFrequency():top()));
    $("chart").setAttribute("aria-valuenow",String(photo()?p.frequency:p.probe));
    $("note").textContent=photo()?
      "两条能量尺共用刻度。蓝点代表沿法线逸出的最快电子，电流表只示意有无光电流。"+
      (r.energy>0&&p.brightness?"电压滑轨上的绿线标出遏止电压。":"")+
      "光子通量改变发射节奏。动画时间随初动能缩放，紫外和红外用示意色表示。":
      (r.firstZero?"远场近轴近似，光强以同一缝宽下无标记双缝中央为 1。":"缝宽为 0 表示理想窄缝，忽略衍射包络。遮缝时会启用有限缝宽。")+
      (p.panel===1?"落点按探测到的光子数抽样，用密度看形状，用相对光强比较亮度。":"缝距和波前示意放大。");
  }
  function readout(){
    let row, message;
    if(photo()){
      row=[["光子能量",fmt(r.photon)+" eV"],["截止频率",fmt(r.threshold/1e14)+" ×10¹⁴ Hz"],
        ["最大初动能",r.energy===null?"无逸出":fmt(r.energy,5)+" eV"],["遏止电压",r.energy===null?"—":fmt(r.stopping,5)+" V"]];
      message=(!p.frequency || !p.brightness)?"光源关闭。这里显示的是按频率计算的单光子能量条件，当前没有入射光子。":
        r.energy===null?"光子还差 "+fmt(p.work-r.photon)+" eV 才能克服逸出功。增加通量会让更多光子打在金属上，仍然没有电子飞出。":
        r.energy===0?"光子能量刚好抵消逸出功。最大初动能为零，电子无法自行飞到收集极。":
        !r.arrival?"有电子逸出，但反向电场使它减速。"+(Math.abs(r.energy-p.reverse)<1e-12?"最快的电子恰好在收集极处速度降为零，没有持续光电流。":"最快的电子只走过板间距的 "+fmt(100*r.energy/p.reverse,2)+"% 就折返。"):
        "一个光子交出 "+fmt(r.photon)+" eV，先用掉 "+fmt(p.work)+" eV 克服逸出功。最快的电子到达收集极时还剩 "+fmt(r.energy-p.reverse)+" eV。";
    } else {
      const incoherent=p.blocked||p.marked;
      row=[[p.panel===1?"累计落点":"中央到第一暗纹",p.panel===1?p.hits+" 次":fmt(incoherent?r.firstZero:r.spacing/2,6)+" mm"],
        incoherent&&r.firstZero?["中央相对光强",p.blocked?"0.25":"0.5"]:["干涉间距",p.marked?"无条纹":fmt(r.spacing,5)+" mm"],["探针位置",fmt(p.probe,6)+" mm"],["相对光强",r.intensity<1e-15?"0":fmt(r.intensity,5)]];
      message=p.marked?"两屏按相同数量分别模拟。中间保留无标记的对照，右边两条路径可区分，干涉项消失。增加落点，比较两屏上亮带的变化。":
        p.panel===1?"一次探测只留下一个亮点。"+(p.hits<100?"按「累积 1,000 个」，看中间的落点统计怎样变化。":"中间各横条表示相应高度的落点数。"+(r.firstZero?"试着遮住一条缝，再累积一组对照。":"试试标记路径后重新累积。")):
        "上下拖动屏上的白色探针，光程差约为 "+fmt(Math.abs(p.probe)/r.spacing)+" 个波长。"+(r.intensity>.97?"这里两列波几乎同相，形成亮纹。":r.intensity<.03?"这里两列波几乎反相，形成暗纹。":"继续向相邻的暗纹移动，观察两列波如何抵消。");
      if(p.blocked)message="只开"+(p.blocked===1?"下":"上")+"缝。双缝细条纹消失，单缝衍射仍在。第一暗纹距中央 "+fmt(r.firstZero,5)+" mm。"+(p.panel===1?"点「累积 1,000 个」，对比两屏的形状。":"");
      else if(p.marked&&r.firstZero)message="两条缝都通光，但路径已标记。干涉消失，两个单缝的光强相加，中央是只开一缝的两倍。";
      else if(r.firstZero&&p.panel===0)message="双缝产生细条纹，缝宽决定衍射包络。拖动探针，比较中央与两侧的亮纹。";
      if(center!==0)message="当前屏幕中心位于 "+fmt(center,6)+" mm。"+message;
      if(Math.abs(p.probe)>50*p.distance)message="探针已超出本演示的近轴范围，数值仅为公式外推。请点「探针归中」。";
    }
    row.forEach(([k,v],i)=>{
      const title=$("metric-"+i),value=$("reading-"+i);
      if(title.textContent!==k)title.textContent=k;
      if(value.textContent!==v)value.textContent=v;
    });
    if($("feedback").textContent!==message)$("feedback").textContent=message;
    $("clear").disabled=!p.hits;$("burst").disabled=p.hits>=12000;
    $("play").disabled=$("step").disabled=p.panel===1&&p.hits>=12000;
    if($("theory").open)plot();
  }
  function refresh(send=true) {
    r=readLight(p);
    if(!photo()){center=detectorWindow(p,windowSpacing(),center).center;sampleDetector();}
    controls();readout();draw();
    if(send)report();
  }
  function edit(k,v){
    if(!Number.isFinite(v)||!bounds[k]||v<bounds[k].min||v>bounds[k].max)return;
    if(k==="slitWidth" && (v>=p.separation || v===0&&p.blocked) || k==="separation"&&v<=p.slitWidth){
      $("feedback").textContent="每条缝的宽度必须小于缝距，遮住一缝时需要正的缝宽。";
      $("edit-"+k).value=fmt(p[k],6);
      return;
    }
    if(p[k]!==v && ["wavelength","separation","distance","slitWidth"].includes(k)){
      p.hits=0;savedCounts.fill(0);center=0;
    }
    if(k==="probe"&&v===0)center=0;
    p[k]=v;focus=k;refresh();
  }
  function mode(panel,marked,blocked=p.blocked){
    savedCounts[slot()]=p.hits;
    if(marked!==undefined)markerChoice=marked;
    if(blocked && !p.slitWidth){
      p.slitWidth=p.separation/4;
      savedCounts.fill(0);
    }
    p.blocked=blocked;
    if(blocked)markerChoice=0;
    p.panel=panel;
    if(panel!==2){p.marked=panel===1?markerChoice:0;p.hits=savedCounts[slot()];}
    if(panel===1&&p.hits>=12000)pause(false);
    nextHit=tick+.1;focus="";refresh();
  }
  function selectMode(panel,marked,blocked){
    mode(panel,marked,blocked);
    const plotKey=photo()?"eject":p.blocked?"single":p.marked?"marker":p.panel===1?"hits":"slits";
    if(live)parent.postMessage({type:"learning:select-step",plotKey},"*");
  }
  function line(x,y,a,b,color,width=1,dash=[]){
    g.strokeStyle=color;g.lineWidth=width;g.setLineDash(dash);
    g.beginPath();g.moveTo(x,y);g.lineTo(a,b);g.stroke();g.setLineDash([]);
  }
  function box(x,y,w,h,c,d=0){
    g.fillStyle=c;g.beginPath();g.roundRect(x,y,w,h,d);g.fill();
  }
  function label(s,x,y,color="#e4edf9",size=14,align="center",maxWidth=600){
    g.fillStyle=color;g.font="550 "+Math.max(size,Math.min(23,11*640/viewWidth))+"px system-ui, sans-serif";
    g.textAlign=align;g.fillText(s,x,compact()&&y===30?12:y,maxWidth);
  }
  function orb(x,y,r,color){
    g.fillStyle=color;g.beginPath();g.arc(x,y,r,0,tau);g.fill();
  }
  function glow(x,y,r,color){
    g.save();g.shadowColor=color;g.shadowBlur=9;orb(x,y,r,color);orb(x,y,r*.45,"white");g.restore();
  }
  function metal(x,y,w,h){
    const grad=g.createLinearGradient(0,y,0,y+h);
    ["#60819e","#dce6ef","#859daf","#41596e","#253448","#6e8295"].forEach((c,i)=>grad.addColorStop([0,.12,.29,.62,.86,1][i],c));
    box(x,y,w,h,grad,3);
  }
  function source(x,y,color){
    metal(x-51,y-15,10,30);
    metal(x-47,y-18,41,36);
    for(let i=0;i<4;i++)line(x-40+5*i,y-12,x-40+5*i,y+12,"#0c1f36a8",2);
    metal(x-16,y-19,5,38);
    metal(x-10,y-12,13,24);
    line(x-6,y-11,x-6,y+11,"#183343",2);
    box(x+1,y-7,3,14,color,2);
    if(color!=="#506074")glow(x+3,y,3,color);
  }
  function grip(x,y,active){
    orb(x,y,compact()?17:11,active?"#55e8d45c":"#c4e2ff38");
    orb(x,y,compact()?9:6,"#122a40");g.strokeStyle=active?"#80ffe9":"#f6fcff";g.lineWidth=2;g.stroke();
    if(active)orb(x,y,2.4,"#80ffe9");
  }
  const activeColor=(key,c="#e4edf9")=>focus===key?"#88f8df":c;
  function detector(x){
    box(x-5,47,105,198,"#071320",7);
    metal(x-4,48,103,196);
    box(x-2,50,99,192,"#06111c",3);
    for(const y of [54,238])orb(x-2,y,1.1,"#bdd1e1");
  }
  function interference(color){
    const key=[p.wavelength,p.separation,p.distance,p.slitWidth,p.marked,p.blocked,center].join("/");
    if(stripKey!==key){
      stripKey=key;
      const e=extent();
      stripInk.clearRect(0,0,1,376);stripInk.fillStyle=color;
      for(let i=0;i<376;i++){
        stripInk.globalAlpha=slitIntensity(center+(1-(i+.5)/188)*e,r.spacing,r.firstZero,p.marked,p.blocked);
        stripInk.fillRect(0,i,1,1);
      }
      stripInk.globalAlpha=1;
    }
    g.drawImage(strip,481,52,95,188);
  }
  const gap=()=>slitHandle(p.separation);
  const look=()=>canvas.ownerDocument?.documentElement?.dataset.look;
  function slits(){
    const color=hue(p.wavelength),dy=gap(), single=p.panel===1;
    const open=p.blocked===1?[1]:p.blocked===2?[-1]:[-1,1];
    label("单色光源",67,30,activeColor("wavelength"));
    label(p.blocked===1?"只开下缝":p.blocked===2?"只开上缝":p.marked?"路径标记":"双缝",195,30,activeColor(p.marked?"marked":"separation"));
    label(single?(compact()?p.hits+" 次":"探测屏 · "+p.hits+" 次"):"探测屏",528,30,activeColor("hits"));
    if(focus==="separation"||focus==="slitWidth")box(144,40,82,212,"#63ebdb10",12);
    // The collimator and shutter legs make the optical axis unambiguous.
    metal(45,158,10,30);metal(24,185,52,7);
    source(78,146,color);
    if(!single){
      const feather=g.createLinearGradient(0,128-dy,0,164+dy);
      for(const [k,c] of [[0,"transparent"],[.27,color],[.73,color],[1,"transparent"]])feather.addColorStop(k,c);
      g.save();g.globalAlpha=.19;
      box(82,128-dy,110,dy*2+36,feather);
      const period=18*p.wavelength/550;
      g.globalAlpha=.55;
      for(let i=82+(tick*23)%period;i<192;i+=period)line(i,133-dy,i,159+dy,feather,1.6);
      g.beginPath();g.rect(203,46,268,201);g.clip();g.globalCompositeOperation="lighter";
      for(const sign of open){
        const y=146+dy*sign;
        const grad=g.createRadialGradient(204,y,0,204,y,290);
        grad.addColorStop(0,color);grad.addColorStop(1,"transparent");
        g.globalAlpha=.24;
        box(204,42,268,209,grad);
        g.globalAlpha=look() ? .23 : .34;
        for(let rad=1+(tick*23)%period;rad<350;rad+=period){
          g.lineWidth=1.5;g.strokeStyle=color;g.beginPath();g.arc(204,y,rad,-1.56,1.56);g.stroke();
        }
      }
      g.restore();
      for(const sign of open){
        const y=146+dy*sign;
        if(look())line(204,y,480,screenY(),"#061b365e",3.5);
        line(204,y,480,screenY(),look()?"#f5fffe":"#d8f7edc5",look()?1.65:1.35,[4,5]);
      }
    } else {
      line(86,146,146,146,"#bbcbd897",1.5,[5,5]);
      line(138,141,146,146,"#bbcbd8",1.5);line(138,151,146,146,"#bbcbd8",1.5);
      if(playing&&count<12000){
        const pulse=1-clamp((nextHit-tick)/.16,0,1);
        glow(85+76*pulse,146,compact()?6:4,color);
      }
      if(p.marked||p.blocked){
        label(compact()?"双开对照":"双开对照 · "+referenceCount+" 次",345,30,"#c8e2ed",14,"center",160);
        detector(297);
        g.drawImage(control,297,52,95,188);
        if(!referenceCount)label("等待光子",345,150,"#91b2c7",13,"center",88);
      }else{
        label("落点统计",344,30,"#ccdfeb");
        box(274,50,142,192,"#041727a8",6);
        const peak=Math.max(1,...histogram);
        for(let i=0;i<histogram.length;i++){
          const bar=histogram[i]*128/peak;
          if(bar){g.fillStyle=color;g.fillRect(280,52+i*188/histogram.length,bar,2.6);}
        }
        line(280,52,280,240,"#8099a6");
        if(!count)label("等待光子",345,153,"#bccfde");
        else line(277,screenY(),415,screenY(),"#ffe8be99",1,[3,4]);
      }
    }
    for(const [a,b] of [[44,141-dy],[151-dy,141+dy],[151+dy,248]]){
      metal(192,a,12,b-a);
      line(193,a+2,193,b-2,"#d9eaf9aa");
      line(202,a+2,202,b-2,"#14283aaf",2);
    }
    for(const sign of [-1,1]){
      const y=146+sign*dy;
      if(!open.includes(sign)){
        box(185,y-9,26,18,"#a34b32",4);
        line(193,y-4,203,y+4,"#fff2d7",2);
        line(193,y+4,203,y-4,"#fff2d7",2);
      }
      else if(p.marked){box(208,y-9,23,18,sign===1?"#ad6636":"#4271aa",4);label(sign===1?"B":"A",219,y+5,"white",12);}
      else if(!single)glow(201,y,2.8,color);
    }
    line(171,146-dy,171,146+dy,"#d9e5f7");
    for(const y of [146-dy,146+dy]){
      line(171,y,191,y,"#d9e5f79c");
      grip(171,y,focus==="separation");
    }
    label("d = "+fmt(p.separation,4)+" mm",compact()?133:182,compact()?290:270,activeColor("separation"),14,"center",204);
    if(!single){
      line(236,236,455,236,"#90a6bb");for(const x of [236,455])line(x,231,x,241,"#90a6bb");
      box(266,compact()?198:209,158,compact()?35:23,"#081728be",6);
    }
    label("L = "+fmt(p.distance)+" m",345,single?(compact()?290:270):225,activeColor("distance"),14,"center",151);
    const e=extent();
    detector(481);
    if(single){
      g.drawImage(dots,481,52,95,188);
      if(lastHit&&tick-lastHitTime<.3)glow(482+lastHit.x*93,146+lastHit.y*93,3,color);
    }else interference(color);
    for(let i=-3;i<=3;i++)if(i)line(581,146-i*23.5,586,146-i*23.5,"#718fa0");
    for(const i of [-1,0,1]){
      const y=146-i*94;
      line(581,y,586,y,"#c2d5df",1.3);
      const value=+(center+i*e).toPrecision(4);
      label(fmt(value,6),634,y+5,"#d8e7f8",12,"right",41);
    }
    const y=screenY();
    line(475,y,579,y,"#091a2aad",3.5);
    line(475,y,579,y,"#ffffffdf",1.1);
    grip(478,y,focus==="probe");
    label("y = "+fmt(p.probe,4)+" mm",536,compact()?290:270,activeColor("probe","#c2d7e4"),13,"center",184);
    label(fmt(p.wavelength)+" nm",55,compact()?228:217,color,14,"center",95);
  }
  const knob=()=>281+140*Math.min(1,p.reverse/voltageMax());
  function electrode(x,cathode){
    const edge=cathode?"#fce1aa":"#dcecff";
    const gradient=g.createLinearGradient(x-8,0,x+8,0);
    gradient.addColorStop(0,cathode?"#805335":"#9bbdd3");
    gradient.addColorStop(.4,cathode?"#c3824d":"#6d90ab");
    gradient.addColorStop(1,cathode?"#ffda96":"#36536a");
    box(x-9,84,18,87,"#06162466",4);
    box(x-7,85,14,84,gradient,3);
    const inner=x+(cathode?6:-6);
    line(inner,87,inner,167,edge,2.4);
    line(x-5,86,x+5,86,edge,1.5);
    for(const y of [94,162])orb(x,y,1.5,"#152b3f80");
    metal(x-6,193,12,12);
  }
  function energyScale(){
    // Both bars use the same energy scale. Their lengths, not the flux,
    // determine whether one photon can free an electron.
    const high=Math.max(r.photon,p.work);
    const meter=(y,value,title,color)=>{
      label(title+"  "+fmt(value,3)+" eV",103,y,color,13,"center",191);
      box(26,y+7,154,5,"#3b5266",2.5);
      if(value>0)box(26,y+7,154*value/high,5,color,2.5);
    };
    meter(210,r.photon,compact()?"hν":"光子能量",activeColor("frequency","#9cdffa"));
    meter(253,p.work,compact()?"W":"逸出功",activeColor("work","#f1c184"));
  }
  function tube(){
    const on=!!(p.frequency&&p.brightness), light=on?hue(nm()):"#506074", emit=r.energy>0&&on;
    const speed=1.45,delay=1/speed,interval=initial.fluxFactor?10/Math.max(1,p.brightness):3/Math.max(1,p.brightness)**.72;
    // Under very small excess energies, 60 recent emitted electrons would
    // disappear before reaching either plate. Compress only the display clock.
    const flightRate=emit?Math.max(.6,.66/Math.sqrt(r.energy)):1;
    const phase=tick+delay+.35;
    const beam="光子 · "+(nm()<380?"紫外":nm()>780?"红外":fmt(nm(),0)+" nm");
    label(on?beam:"光源关闭",compact()?93:78,30,activeColor("frequency","#d8e9fd"),14,"center",150);
    label(compact()?"阴极 K":"金属薄膜阴极  K",242,30,activeColor("work"));label("收集极  A",516,30);
    line(242,38,242,90,"#9eafbf",1,[4,4]);line(516,38,516,90,"#9eafbf",1,[4,4]);
    // Wire, retarding supply and qualitative collection indicator.
    const wire="#adc6d5";
    line(242,157,242,240,wire,2.4);line(241,240,281,240,wire,2.4);
    line(421,240,516,240,wire,2.4);line(516,240,516,150,wire,2.4);
    const glass=g.createLinearGradient(0,56,0,201);
    for(const [s,a] of [[0,.12],[.08,.27],[.18,.09],[.68,.01],[.91,.08],[1,.21]])glass.addColorStop(s,"rgba(164,214,250,"+a+")");
    box(155,56,441,144,glass,70);g.strokeStyle="#9abfdc9c";g.lineWidth=1.3;g.stroke();
    g.beginPath();g.moveTo(166,120);g.quadraticCurveTo(177,66,233,66);
    g.lineTo(507,66);g.quadraticCurveTo(563,66,578,101);
    g.strokeStyle="#f5faff55";g.lineWidth=2.2;g.stroke();
    line(287,192,469,192,"#8bb7d32d",1.6);
    electrode(242,true);electrode(516,false);
    if(on){
      g.save();
      g.globalAlpha=.08+p.brightness*.0016;g.fillStyle=light;
      g.beginPath();g.moveTo(78,84);g.lineTo(239,105);g.lineTo(239,152);g.lineTo(78,96);g.closePath();g.fill();g.restore();
    }
    g.save();g.translate(79,90);g.rotate(.22);source(0,0,light);g.restore();
    label("通量 "+fmt(p.brightness,2)+"%",78,153,activeColor("brightness","#bdd0df"),13,"center",145);
    if(p.reverse>0&&emit){
      for(const x of [337,394,451]){
        line(x,91,x-28,91,"#d5e5f073",1.2);line(x-22,87,x-28,91,"#d5e5f073");line(x-22,95,x-28,91,"#d5e5f073");
      }
      label("电子受力",378,compact()?79:83,"#c4d7eb",12);
    }
    // Turning point of the fastest electrons in the retarding field.
    if(emit&&p.reverse-r.energy>1e-12){
      const turn=254+249*r.energy/p.reverse;
      line(turn,100,turn,154,"#ffcc88bf",1.5,[3,3]);
    }
    let impact=false,collect=false;
    if(on)for(let i=0;i<60;i++){
      const age=(phase%interval)+i*interval, t=(age-delay)*flightRate;
      const y=127+18*Math.sin((Math.floor(phase/interval)-i)*2.4);
      if(t<0){glow(84+150*age*speed,92+(y-92)*age*speed,4,light);continue;}
      if(age-delay<.08)impact=true;
      if(!emit)continue;
      const e=electronPath(r.energy,p.reverse,t);
      if(e.done){
        if(e.done==="collected"&&t-2/(Math.sqrt(r.energy)+Math.sqrt(r.energy-p.reverse))<.12*flightRate)collect=true;
        break;
      }
      const x=254+249*e.x;
      line(x,y,x+(e.back?11:-11),y,"#80cffe7f",1.8);glow(x,y,3.8,"#57c7ff");
    }
    if(impact)glow(246,128,6,light);
    if(collect)glow(511,129,5,"#84e0ff");
    const stopping=emit&&Math.abs(p.reverse-r.energy)<1e-12;
    label(!on?"无入射光":!emit?"无飞出电子":r.arrival?"电子到达收集极":stopping?"临界遏止":"电子受阻，返回阴极",379,compact()?185:178,r.arrival?"#a0e4ff":"#ffd5a2",15);
    box(272,221,158,37,focus==="reverse"?"#5cd9c785":"#6487a98f",10);
    box(273,222,156,35,"#142b42",9);
    line(273,240,429,240,"#9ab1c4",2);
    for(let i=0;i<=10;i++)line(281+14*i,228,281+14*i,i%5?231:234,"#9ebbd186");
    if(emit){
      const stopX=281+140*r.energy/voltageMax();
      line(stopX,234,stopX,252,"#91f7e0",2);
    }
    line(281,240,knob(),240,"#f1be74",3);grip(knob(),240,focus==="reverse");
    label("+",259,230,"#f5c278",18);label("−",445,230,"#d1e6fa",18);
    label("反向电压 "+fmt(p.reverse,5)+" V",351,compact()?296:277,activeColor("reverse","#e2e9f1"),14,"center",225);
    orb(516,239,21,r.arrival?"#66cdb3":"#7d90a8");orb(516,239,19,"#0d2236");
    label("μA",516,245,r.arrival?"#91ffe1":"#b3bfd4",14,"center",30);
    if(r.arrival)glow(547,239,3.4,"#7ef1cb");else orb(547,239,3.4,"#8397a7");
    label(r.arrival?"有光电流":"无光电流",compact()?549:523,compact()?296:276,r.arrival?"#8de2cd":"#b6c7d7",13);
    energyScale();
  }
  function draw(){
    const scale=canvas.width/640;
    g.setTransform(scale,0,0,scale,0,0);
    const key=canvas.width+"/"+canvas.height+"/"+look();
    if(tableKey!==key){
      tableKey=key;table.width=canvas.width;table.height=canvas.height;
      tableInk.setTransform(scale,0,0,scale,0,0);
      const bg=tableInk.createRadialGradient(265,92,4,303,208,426);
      if(look()==="mist"){
        bg.addColorStop(0,"#1b455a");bg.addColorStop(.63,"#101e39");bg.addColorStop(1,"#11162a");
      }else if(look()==="print"){
        bg.addColorStop(0,"#142434");bg.addColorStop(1,"#142434");
      }else{
        bg.addColorStop(0,"#1a334b");bg.addColorStop(1,"#09131f");
      }
      tableInk.fillStyle=bg;tableInk.fillRect(0,0,641,worldHeight()+1);
      tableInk.fillStyle="#a7c2dc1a";tableInk.beginPath();
      for(let x=14;x<640;x+=20)for(let y=13;y<worldHeight();y+=20){
        tableInk.moveTo(x+.75,y);tableInk.arc(x,y,.75,0,tau);
      }
      tableInk.fill();
    }
    g.drawImage(table,0,0,640,canvas.height/scale);
    g.translate(0,offsetY());
    if(photo())tube();else slits();
  }
  function maxFrequency(){
    return Math.min(bounds.frequency.max,Math.max(1.25*r.threshold/1e14,p.frequency*1.1));
  }
  function plot(){
    const c=$("chart"),ctx=c.getContext("2d");
    const lower=photo()?0:bottom(),upper=photo()?chartRange??maxFrequency():top();
    const at=x=>photo()?readLight({...p,frequency:x}).energy:readLight({...p,probe:x}).intensity;
    const high=photo()?at(upper):1;
    const X=x=>46+536*(x-lower)/(upper-lower),Y=y=>99-78*y/high;
    ctx.setTransform(2,0,0,2,0,0);ctx.clearRect(0,0,640,136);ctx.textAlign="center";ctx.font=(compact()?20:14)+"px system-ui";
    ctx.fillStyle="#425666";ctx.strokeStyle="#bacacb";ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(46,14);ctx.lineTo(46,99);ctx.lineTo(582,99);ctx.stroke();
    ctx.fillText(fmt(high,2),22,25,44);ctx.fillText(fmt(lower),54,123,104);ctx.fillText(fmt(upper),582,123,108);
    ctx.fillText(photo()?"光频率 / 10¹⁴ Hz":"探测位置 / mm",319,124);
    if(photo()){ctx.fillText("eV",21,62);ctx.fillText("截止",X(r.threshold/1e14),87);}
    if(photo()){
      const threshold=X(r.threshold/1e14);
      ctx.setLineDash([5,4]);ctx.beginPath();ctx.moveTo(threshold,14);ctx.lineTo(threshold,99);
      ctx.strokeStyle="#ac6733";ctx.stroke();ctx.setLineDash([]);
    }
    if(!photo()&&r.firstZero){
      ctx.strokeStyle="#b27637";ctx.lineWidth=1.6;ctx.setLineDash([4,4]);ctx.beginPath();
      for(let i=0;i<=500;i++){
        const x=lower+(upper-lower)*i/500;
        ctx.lineTo(X(x),Y(2*slitIntensity(x,r.spacing,r.firstZero,true,false)));
      }
      ctx.stroke();ctx.setLineDash([]);
    }
    ctx.strokeStyle="#087768";ctx.lineWidth=2.7;ctx.beginPath();
    if(photo())ctx.moveTo(X(r.threshold/1e14),Y(0));
    for(let i=0;i<=500;i++){
      const x=lower+(upper-lower)*i/500,y=at(x);
      if(y!==null)ctx.lineTo(X(x),Y(y));
    }
    ctx.stroke();
    const x=photo()?p.frequency:p.probe;
    ctx.fillStyle="#b25c22";
    if(at(x)===null)ctx.fillText("未逸出",Math.max(91,X(x)),60);
    else {ctx.beginPath();ctx.arc(X(x),Y(at(x)),compact()?7:5,0,tau);ctx.fill();}
  }
  addEventListener("huiyu:repaint",draw);
  function resize(){
    const w=canvas.clientWidth;
    if(!w)return;
    viewWidth=w;
    const px=Math.round(Math.max(640,w*clamp(devicePixelRatio,1,2)));
    if(canvas.width!==px)canvas.width=px;
    canvas.style?.setProperty("aspect-ratio","640 / "+worldHeight());
    const height=Math.round(px*worldHeight()/640);
    if(canvas.height!==height)canvas.height=height;
    draw();
    if($("theory").open)plot();
  }
  function animate(now){
    frame=0;
    if(!playing || document.hidden)return;
    const elapsed=prev?now-prev:0;
    if(!prev||elapsed>=32){
      tick+=Math.max(0,Math.min(.08,elapsed/1000))*speed;prev=now;
      if(p.panel===1 && tick>=nextHit){
        p.hits=Math.min(12000,p.hits+1);sampleDetector();nextHit=tick+.16;
        readout();
        if(now-lastReport>450 || p.hits===12000)report();
        if(p.hits===12000)pause();
      }
      draw();
    }
    schedule();
  }
  function schedule(){
    if(playing&&!frame&&!document.hidden)frame=requestAnimationFrame(animate);
  }
  function pause(send=true){
    playing=false;prev=0;cancelAnimationFrame(frame);frame=0;$("play").textContent="播放";
    if(send)report();
  }
  function play(){
    if(p.panel===1&&p.hits>=12000)return;
    playing=true;prev=0;$("play").textContent="暂停";schedule();report();
  }
  $("play").onclick=()=>playing?pause():play();
  $("speed").onchange=()=>{speed=Number($("speed").value);report();};
  $("step").onclick=()=>{pause(false);tick+=.15;if(p.panel===1)p.hits=Math.min(12000,p.hits+1);refresh();};
  $("clear").onclick=()=>{pause(false);p.hits=0;refresh();};
  $("burst").onclick=()=>{pause(false);p.hits=Math.min(12000,p.hits+1000);refresh();};
  $("mark").onclick=()=>selectMode(1,1-p.marked,0);
  for(const [i,id] of ["both","upper","lower"].entries())$(id).onclick=()=>selectMode(p.panel,0,i);
  $("stop").onclick=()=>edit("reverse",r.energy);
  $("threshold").onclick=()=>edit("frequency",r.threshold/1e14);
  $("toggle").onclick=()=>edit("probe",0);
  $("dark").onclick=()=>{center=0;edit("probe",p.marked||p.blocked?r.firstZero:r.spacing/2);};
  $("reset").onclick=()=>{
    pause(false);p={...initial};focus="";tick=0;nextHit=.1;
    savedCounts.fill(0);markerChoice=p.marked;center=0;speed=1;refresh();
  };
  $("space").oninput=()=>edit("probe",+$("space").value);
  $("theory").ontoggle=()=>{if($("theory").open)plot();if(!firstInit)report();};
  for(const el of document.querySelectorAll("[data-panel]"))el.onclick=()=>selectMode(+el.dataset.panel);
  function drag(e){
    if(e.isPrimary===false||e.type==="pointerdown"&&e.button!==0)return;
    const rect=canvas.getBoundingClientRect(),x=(e.clientX-rect.left)*640/rect.width,y=(e.clientY-rect.top)*worldHeight()/rect.height-offsetY();
    if(e.type==="pointerdown"){
      if(!photo()&&Math.abs(x-198)<15&&Math.abs(Math.abs(y-146)-gap())<14){
        const which=y<146?1:2;
        selectMode(p.panel,0,p.blocked===which?0:which);
        return;
      }
      dragging=photo()?(y>203&&x>250&&x<454?"voltage":false):x>438?"screen":x>115&&x<252?"gap":false;
      if(!dragging)return;
      canvas.setPointerCapture(e.pointerId);
      const current=dragging==="voltage"?knob():dragging==="screen"?screenY():146+(y<146?-1:1)*gap();
      const pointer=dragging==="voltage"?x:y;
      const hold=Math.abs(pointer-current)<(compact()?18:11);
      grab={hold,diff:hold?current-pointer:0,first:pointer,max:voltageMax(),sign:y<146?-1:1};
      if(hold)return;
    }
    if(!grab)return;
    if(grab.hold&&Math.abs(grab.first-(dragging==="voltage"?x:y))<1.5)return;
    grab.hold=false;
    if(dragging==="voltage"){
      const raw=clamp((x+grab.diff-281)/140,0,1)*grab.max;
      edit("reverse",r.energy>0&&Math.abs(r.energy-raw)<grab.max/120?r.energy:+raw.toFixed(4));
    }
    if(dragging==="screen"){
      const raw=center+clamp((146-y-grab.diff)/94,-1,1)*extent();
      const period=p.blocked||p.marked?r.firstZero:r.spacing/2;
      const nearby=period&&Math.round(raw/period)*period;
      edit("probe",period&&nearby>=bottom()&&nearby<=top()&&Math.abs(raw-nearby)<extent()*.024?nearby:raw);
    }
    if(dragging==="gap")edit("separation",+slitHandle((y+grab.diff-146)*grab.sign,true).toPrecision(5));
  }
  canvas.onpointerdown=drag;
  canvas.onpointermove=e=>{
    if(dragging){drag(e);return;}
    const rect=canvas.getBoundingClientRect(),x=(e.clientX-rect.left)*640/rect.width;
    const y=(e.clientY-rect.top)*worldHeight()/rect.height-offsetY();
    const shutter=Math.abs(x-198)<15&&Math.abs(Math.abs(y-146)-gap())<14;
    canvas.style.cursor=photo()?(y>203&&x>250&&x<454?"ew-resize":"default"):
      shutter?"pointer":x>438||x>115&&x<252?"ns-resize":"default";
  };
  canvas.onlostpointercapture=canvas.onpointerup=canvas.onpointercancel=()=>{dragging=false;grab=null;};
  canvas.onkeydown=e=>{
    if(e.altKey||e.metaKey||e.ctrlKey)return;
    const value=photo()?p.reverse:p.probe;
    const lo=photo()?0:bottom(),hi=photo()?voltageMax():top();
    const step=photo() ? .01 : Math.min(r.spacing/20,extent()/50);
    const delta=e.shiftKey?step*10:step;
    const positions={ArrowUp:value+delta,ArrowRight:value+delta,ArrowDown:value-delta,ArrowLeft:value-delta,Home:lo,End:hi};
    if(!Object.hasOwn(positions,e.key))return;
    e.preventDefault();edit(photo()?"reverse":"probe",clamp(+positions[e.key].toPrecision(12),lo,hi));
  };
  const curve=$("chart");
  function seek(e){
    const rect=curve.getBoundingClientRect();
    const t=clamp(((e.clientX-rect.left)*640/rect.width-46)/536,0,1);
    if(photo()){
      const raw=chartRange*t,threshold=r.threshold/1e14;
      edit("frequency",Math.abs(raw-threshold)<chartRange*.01?threshold:+raw.toFixed(5));
    }else{
      const raw=bottom()+2*t*extent(),period=p.blocked||p.marked?r.firstZero:r.spacing/2;
      const station=period&&Math.round(raw/period)*period;
      edit("probe",period&&station>=bottom()&&station<=top()&&Math.abs(raw-station)<extent()*.018?station:raw);
    }
  }
  curve.onpointerdown=e=>{
    if(e.isPrimary===false||e.button!==0)return;
    chartRange=maxFrequency();curve.setPointerCapture(e.pointerId);seek(e);
  };
  curve.onpointermove=e=>{if(curve.hasPointerCapture(e.pointerId))seek(e);};
  curve.onlostpointercapture=()=>{chartRange=undefined;controls();plot();};
  curve.onkeydown=e=>{
    const delta=photo() ? .05:r.spacing/20;
    const value=photo()?p.frequency:p.probe,min=photo()?0:bottom(),max=photo()?maxFrequency():top();
    const steps={ArrowLeft:value-delta,ArrowRight:value+delta,Home:min,End:max};
    if(Object.hasOwn(steps,e.key)){e.preventDefault();edit(photo()?"frequency":"probe",clamp(steps[e.key],min,max));}
  };
  addEventListener("message",e=>{
    if(e.source!==parent)return;
    const d=e.data;
    if(d?.type==="learning:init"){
      const virgin=firstInit;
      firstInit=false;
      reduce=systemReduced||d.reduceMotion===true;
      pause(false);p={...initial};focus="";center=0;
      for(const [k,s] of Object.entries(bounds)){
        const v=d.values?.[k];
        if(Number.isFinite(v)&&v>=s.min&&v<=s.max&&(!s.integer||Number.isInteger(v)))p[k]=v;
      }
      if(p.blocked)p.marked=0;
      if(p.slitWidth>=p.separation||p.blocked&&!p.slitWidth)p.slitWidth=p.separation/4;
      if(p.panel===0&&p.marked)p.panel=1;
      tick=Number.isFinite(d.view?.time)&&d.view.time>=0?d.view.time:0;nextHit=tick+.1;
      speed=[.5,1,2].includes(+d.view?.speed)?+d.view.speed:1;
      markerChoice=p.panel===1?p.marked:typeof d.view?.overlay==="boolean"?+d.view.overlay:p.marked;
      savedCounts.fill(0);
      if(typeof d.view?.window==="string"&&d.view.window.length<80){
        try{
          const saved=JSON.parse(d.view.window);
          if(Array.isArray(saved)&&[3,5].includes(saved.length)&&Number.isFinite(saved[0])&&saved.slice(1).every(n=>Number.isInteger(n)&&n>=0&&n<=12000)){
            center=saved[0];saved.slice(1).forEach((v,i)=>{savedCounts[i]=v;});
          }
        }catch{}
      }
      savedCounts[slot()]=p.hits;
      $("theory").open=d.view?.metric==="curve";
      refresh();
      if(virgin&&!reduce&&d.view?.graph!=="pause"&&!(p.hits&&p.panel===1))play();
    }
    if(d?.type==="learning:pause-demo")pause();
    if(d?.type==="learning:cue"){
      const key=d.actions?.find(a=>a.kind==="plot")?.key;
      const stage=sweep?.find(s=>s.key===key);
      const rule=stage?[0,key==="gap"?"separation":"wavelength"]:{slits:[0,"separation"],hits:[1,"hits"],single:[1,"slitWidth"],marker:[1,"marked"],eject:[2,"frequency"],flux:[2,"brightness"],stop:[2,"reverse"]}[key];
      if(Array.isArray(rule)){
        if(stage){
          p.wavelength=stage.wavelength;p.separation=stage.separation;
          p.distance=initial.distance;p.slitWidth=0;p.probe=readLight(p).spacing;
          p.hits=0;savedCounts.fill(0);center=0;
        }
        if(initial.fluxFactor && (key==="eject"||key==="flux")){
          p.brightness=key==="flux"?100:initial.brightness;
        }
        mode(key==="single"&&initial.panel===0?0:rule[0],key==="marker"?1:0,key==="single"?initial.blocked||initial.nextSlit||1:0);
        focus=rule[1];controls();draw();
        if(d.playing && !reduce)play();
      }
      parent.postMessage({type:"learning:cue-result",ticket:d.ticket,applied:Array.isArray(rule)},"*");
    }
  });
  document.addEventListener("visibilitychange",()=>{prev=0;if(document.hidden)pause();});
  let sizing=false;
  new ResizeObserver(()=>{
    if(sizing)return;
    sizing=true;
    requestAnimationFrame(()=>{sizing=false;resize();});
  }).observe(canvas);
  resize();refresh(false);if(!live)schedule();
}
export function renderLight(scene) {
  const initial=lightDefaults(scene);
  return `<!doctype html><html lang="zh-CN" data-paper-canvas data-light-lab="2"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<style>
*{box-sizing:border-box}
body{background:white;color:#192f39;margin:0;font:14px/1.5 system-ui,"PingFang SC",sans-serif;font-variant-numeric:tabular-nums}
main{max-width:960px;padding:8px 12px 14px;margin:auto}
nav,section,#statistics,#apertures{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
nav{background:#f0f5f5;border-radius:11px;padding:4px;margin:0 0 7px}
#apertures{margin-top:7px;gap:4px}
#apertures button{flex:1;padding:4px 5px;white-space:nowrap;font-size:12px}
button,input,select{font:inherit;color:inherit}
select{font-size:13px;min-height:31px;padding:4px;border-radius:8px;background:white;border:1px solid #dae3e5}
button{border:1px solid #dae3e5;background:white;border-radius:8px;padding:5px 10px;cursor:pointer;font-size:13px;line-height:1.45;transition:background .15s}
button:hover{background:#edf6f4}
button[aria-pressed=true],#play{background:#086c62;border-color:#086c62;color:white}
button:disabled{opacity:.48;cursor:default}
button:focus-visible,input:focus-visible,summary:focus-visible,select:focus-visible,canvas:focus-visible{outline:2px solid #267eaf;outline-offset:1px}
nav button{flex:1;background:none;border:0;font-size:14px;font-weight:540;color:#536872}
nav button[aria-pressed=true]{background:#fff;color:#006359;box-shadow:0 1px 5px #1539381c}
canvas{display:block;width:100%}
#bench{touch-action:none;border-radius:14px;aspect-ratio:640/294}
#bench:active{cursor:grabbing!important}
#chart{cursor:ew-resize;touch-action:none}
#chart:focus-visible{outline:2px solid #177b73;border-radius:8px}
section{margin-top:10px}#reset{margin-left:auto;background:transparent;border-color:transparent;color:#366360}
dl{display:grid;grid-template-columns:repeat(4,1fr);gap:4px;margin:10px 0 6px}
dl div{padding:3px 6px}
dl div+div{border-inline-start:1px solid #dfe9e7}
dt{font-size:12px;color:#556b72}dd{margin:3px 0 0;font-weight:600;font-size:clamp(14px,2.4vw,18px);color:#006a61}
p{margin:0}#feedback{background:#edf6f5;padding:9px 12px;line-height:1.65;border-radius:9px;color:#20483f;font-size:13px}
#params{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:4px;margin:8px 0}
#params.tube{grid-template-columns:repeat(2,minmax(0,1fr))}
.field{padding:6px 8px 3px;border-radius:9px;display:flex;flex-wrap:wrap;align-items:center;gap:4px;background:#f7f9f9;min-width:0}
.field.focus,[data-focus=hits] #readings div:first-child,[data-focus=marked] #readings div:nth-child(2){background:#e6f5ee;box-shadow:inset 0 0 0 1px #b6dad0;border-radius:9px}
.field span{margin-left:auto;font-size:12px;color:#415b66;white-space:nowrap}
dd{font-variant-numeric:tabular-nums;overflow-wrap:anywhere}
label{font-weight:520;font-size:13px}
input[type=number]{background:white;border:1px solid #d6e0e3;width:6.4em;padding:3px 4px;border-radius:6px;font-size:13px;color:#173e41}
input[type=range]{width:100%;height:22px;margin:0;accent-color:#08776d;cursor:grab}
.field input[type=range]{appearance:none;background:none}
.field input[type=range]::-webkit-slider-runnable-track{height:5px;border-radius:8px;background:linear-gradient(to right,#0e806e var(--pct),#dbe7e5 var(--pct))}
.field input[type=range]::-webkit-slider-thumb{appearance:none;width:16px;height:16px;margin-top:-5.5px;border-radius:50%;background:white;border:1px solid #b9d0ca;box-shadow:0 1px 3px #254e4426}
.field input[type=range]::-moz-range-track{height:5px;background:#dbe7e5}
.field input[type=range]::-moz-range-progress{height:5px;background:#0e806e}
.field input[type=range]::-moz-range-thumb{border-radius:50%;background:white;border:1px solid #b9d0ca}
details{border-block-start:1px solid #dae5e4;padding:8px 0}summary{cursor:pointer;font-size:13px;color:#275e59}
#note{font-size:12px;color:#5d717a;line-height:1.65}
[hidden]{display:none!important}
@media(max-width:500px){#params,dl{grid-template-columns:1fr 1fr}button{padding:4px 6px}main{padding-inline:6px}
  #params:not(.tube){grid-template-columns:1fr}#params:not(.tube) .field{display:grid;grid-template-columns:2.1rem minmax(38px,1fr) 8em;gap:6px;padding:4px 8px}
  #params:not(.tube) .field span{grid-column:3;grid-row:1;margin:0;text-align:right}
  #params:not(.tube) .field input[type=range]{grid-column:2;grid-row:1}
  .field span{margin-left:0}#speed{min-height:29px}
  .tube .field{display:grid;align-content:end;gap:2px;padding:4px 6px}
  .tube .field span{font-size:11px}#edit-frequency{width:5.8em}
  #readings div:nth-child(3){border-left:0}
  #readings div{padding:1px 5px}
}
@media(max-width:440px){section button,section select{padding-inline:5px;font-size:12px}section,#statistics{gap:4px}#reset{margin-left:0}}
@media(max-width:345px){nav button{font-size:13px}.tube .field span{font-size:10px}input[type=number]{font-size:12px}}
</style>
<main id="experiment">
<nav aria-label="选择实验"><button data-panel="0">光波与衍射</button><button data-panel="1">单光子累积</button><button data-panel="2">光电效应</button></nav>
<canvas id="bench" width="1280" height="588" role="slider" tabindex="0"></canvas>
<div id="apertures" role="group" aria-label="选择通光方式">
<button id="both">双缝全开</button><button id="upper">遮住上缝</button><button id="lower">遮住下缝</button><button id="mark">标记路径</button>
</div>
<section aria-label="实验操作">
<button id="play">播放</button><button id="step">单步</button>
<select id="speed" aria-label="演示速度"><option value="0.5">0.5×</option><option value="1" selected>1×</option><option value="2">2×</option></select>
<div id="statistics"><button id="burst">累积 1,000 个</button><button id="clear">清屏</button></div>
<button id="threshold">截止频率</button><button id="stop">调到遏止电压</button><button id="toggle">探针归中</button><button id="dark">第一暗纹</button>
<button id="reset">恢复题设</button>
</section>
<dl id="readings">${[0,1,2,3].map(i=>`<div><dt id="metric-${i}"></dt><dd id="reading-${i}"></dd></div>`).join("")}</dl>
<p id="feedback"></p>
<div id="params"></div>
<details id="theory"><summary id="chart-caption">辅助图</summary><canvas width="1280" height="272" id="chart" role="slider" tabindex="0"></canvas>
<input id="space" type="range" aria-label="探测位置"></details>
<p id="note"></p></main>
<script>
${slitIntensity}
${readLight}
${lightReadings}
${hitSampler}
${electronPath}
${detectorWindow}
${slitHandle}
(${mountLight})(${JSON.stringify(initial)},${JSON.stringify(opticalFields)},${JSON.stringify(slitSweep(scene)??null)});
</script></html>`;
}
