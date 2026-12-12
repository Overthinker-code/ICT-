import {dragOnCanvas} from "./experiments.mjs";

export const maxSamples=100, maxTrials=10000;
export const populationLabels=["公平六面骰","公平硬币","偏斜的 0/1"];
const round=(x,n=3)=>Number(x.toFixed(n));
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
export function populationModel(population,probability=.1) {
  if(population===0)return {min:1,max:6,mean:3.5,variance:35/12,pmf:Array(6).fill(1/6)};
  const p=population===1?.5:probability;
  return {min:0,max:1,mean:p,variance:p*(1-p),pmf:[1-p,p]};
}
// The coefficient at index k is P(sum = n*min + k). Convolve probabilities,
// never factorials or outcome counts, which grow exponentially in n.
export function samplingLaw(n,population=0,probability=.1) {
  if(!Number.isInteger(n)||n<1||n>maxSamples||![0,1,2].includes(population)||!(probability>0&&probability<1))return null;
  const model=populationModel(population,probability);
  let mass=Float64Array.of(1);
  for(let i=0;i<n;i++){
    const next=new Float64Array(mass.length+model.pmf.length-1);
    for(let k=0;k<mass.length;k++)
      for(let face=0;face<model.pmf.length;face++)next[k+face]+=mass[k]*model.pmf[face];
    mass=next;
  }
  return {...model,mass,standardError:Math.sqrt(model.variance/n)};
}

// Indexed pseudorandom stream. Each group has a stable row of up to 100
// draws so changing n only includes or removes columns of the same sample.
// The MurmurHash3 finalizer decorrelates consecutive integer counters.
function randomAt(seed,counter){
  let x=(seed+Math.imul(counter+1,0x9e3779b9))>>>0;
  x=Math.imul(x^(x>>>16),0x85ebca6b);
  x=Math.imul(x^(x>>>13),0xc2b2ae35);
  return ((x^(x>>>16))>>>0)/4294967296;
}

export function createSamplingRun(probability=.1) {
  const stride=maxSamples+1;
  let rows=new Uint16Array(0),key,law,n,cached;
  return function sample({sampleSize,trials,seed,population}){
    if(!Number.isInteger(trials)||trials<1||trials>maxTrials||!Number.isInteger(seed)||
      seed<0||seed>2147483647||!Number.isInteger(sampleSize)||sampleSize<1||sampleSize>maxSamples||
      ![0,1,2].includes(population))return null;
    const source=population+"-"+seed;
    if(key!==source){
      key=source;rows.fill(0);n=null;
    }
    if(n!==sampleSize){
      n=sampleSize;
      law=samplingLaw(n,population,probability);
      if(!law)return null;
      cached=null;
    }
    if(cached?.trials===trials)return cached;
    if(!law)return null;
    if(rows.length<trials*stride){
      const more=new Uint16Array(Math.min(maxTrials*stride,Math.max(2*rows.length,trials*stride)));
      more.set(rows);
      rows=more;
    }
    const counts=new Uint32Array(law.mass.length);
    let total=0,scatter=0;
    for(let i=0;i<trials;i++){
      // One contiguous typed array: the first column gives the number of
      // available prefix sums for this group. No per-draw object allocation.
      const row=i*stride,filled=rows[row];
      if(filled<n){
        let sum=filled?rows[row+filled]:0;
        for(let j=filled;j<n;j++){
          const u=randomAt(seed,i*maxSamples+j);
          sum+=population===0?1+Math.floor(u*6):Number(u<law.mean);
          rows[row+j+1]=sum;
        }
        rows[row]=n;
      }
      const sum=rows[row+n];
      counts[sum-n*law.min]++;
      total+=sum;scatter+=sum*sum;
    }
    const current=(trials-1)*stride;
    const faces=Array.from({length:n},(_,i)=>rows[current+i+1]-(i===0?0:rows[current+i]));
    const empiricalMean=total/(n*trials);
    // Descriptive (population) standard deviation of the R plotted means,
    // not the SD of the underlying draws and not their standard error.
    const empiricalSD=trials===1?null:Math.sqrt(Math.max(0,scatter/(n*n*trials)-empiricalMean**2));
    const latest=rows[current+n];
    cached={...law,counts,trials,sampleSize:n,faces,total:latest,last:latest/n,empiricalMean,empiricalSD};
    return cached;
  };
}

// Abramowitz & Stegun 26.2.17. Compare frequencies to probability masses
// over the SAME interval, not to raw density heights.
function normalCdf(z){
  if(z===0)return .5;
  const t=1/(1+.2316419*Math.abs(z));
  const tail=Math.exp(-z*z/2)/Math.sqrt(2*Math.PI)*t*
    (.31938153+t*(-.356563782+t*(1.781477937+t*(-1.821255978+t*1.330274429))));
  return z>0?1-tail:tail;
}
export function normalMass(mean,se,x,width){
  return clamp(normalCdf((x+width/2-mean)/se)-normalCdf((x-width/2-mean)/se),0,1);
}

export function samplingBins(run) {
  const {mass,counts,sampleSize:n,standardError,mean,min}=run;
  // Symmetric padding: equally wide bins with boundaries halfway between
  // attainable means. Keep a single cell when the lattice is already coarse.
  const span=Math.max(1,2*Math.floor((n*standardError*.48-1)/2)+1);
  let length=Math.ceil(mass.length/span);
  if((length*span-mass.length)%2)length++;
  const start=(mass.length-length*span)/2;
  const width=span/n;
  const bins=Array.from({length},(_,i)=>{
    const first=start+span*i;
    const x=min+(first+(span-1)/2)/n;
    let count=0,exact=0;
    for(let k=first;k<first+span;k++){
      count+=counts[k]??0;
      exact+=mass[k]??0;
    }
    return {x,count,exact,observed:count/run.trials,normal:normalMass(mean,standardError,x,width)};
  });
  return {bins,width,span,lo:bins[0].x-width/2,hi:bins.at(-1).x+width/2};
}

const ink="#173c44",muted="#536e74",accent="#158778",blue="#25496a",amber="#b96222";
function text(c,str,x,y,color=ink,size=12,weight=500,align="center"){
  c.fillStyle=color;c.textAlign=align;c.textBaseline="middle";
  c.font=weight+" "+size+"px system-ui, sans-serif";c.fillText(str,x,y);
}
function segment(c,x,y,tx,ty,color,size=1){
  c.strokeStyle=color;c.lineWidth=size;c.beginPath();c.moveTo(x,y);c.lineTo(tx,ty);c.stroke();
}
function circle(c,x,y,r,color){
  c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fillStyle=color;c.fill();
}
function die(c,i,x,y,size){
  c.fillStyle="#f3f8f7";c.strokeStyle="#becfce";c.lineWidth=1;
  c.beginPath();c.roundRect(x-size,y-size,2*size,2*size,5);c.fill();c.stroke();
  const offset=size*.49;
  if(i%2)circle(c,x,y,size*(i===1?.226:.15),i===1?amber:ink);
  if(i>1)for(const n of [-1,1])circle(c,x+n*offset,y-n*offset,size*.15,ink);
  if(i>=4)for(const n of [-1,1])circle(c,x+n*offset,y+n*offset,size*.15,ink);
  if(i===6)for(const n of [-1,1])circle(c,x+n*offset,y,size*.15,ink);
}
function drawGroup(c,w,run,population,seed){
  const compact=w<396;
  const {faces,sampleSize:n,trials,total,last}=run;
  text(c,"第 "+trials+" 组",14,17,muted,compact?12:13,600,"left");
  if(w>390)text(c,"种子 "+seed,w/2,17,muted,11);
  text(c,total+" ÷ "+n+(Number.isInteger(last*1000)?" = ":" ≈ ")+round(last),w-14,17,ink,compact?14:16,660,"right");
  const grouped=n>6;
  const points=grouped?Array.from({length:run.pmf.length},(_,i)=>run.min+i):faces;
  const distance=Math.min(grouped?(population===0?86:126):48,(w-14)/points.length);
  const size=compact?9:11;
  const y=compact&&grouped?44:50;
  points.forEach((face,i)=>{
    const cx=w/2+(i-(points.length-1)/2)*distance;
    const x=cx-(grouped&&!compact?16:0);
    if(!population)die(c,face,x,y,size);
    else{
      circle(c,x,y,size,face?"#f9e2b2":"#dfeeed");
      text(c,face,x,y,face?"#875421":ink,12,660);
    }
    if(grouped){
      const count=faces.reduce((total,v)=>total+Number(v===face),0);
      text(c,"×"+count,compact?cx:x+15,compact?y+18:y,count?muted:"#92a4a9",compact?10:12,550,compact?"center":"left");
    }
  });
  segment(c,12,74,w-12,74,"#e3ebea");
}

export function samplingLayout(w,h){
  return {left:w<380?35:45,right:w-16,top:112,base:h-47};
}
function drawDistribution(c,w,h,run,distribution,selected){
  const {bins,lo,hi,width,span}=distribution;
  const {left,right,top,base}=samplingLayout(w,h),small=w<390;
  const chart=right-left,step=chart/bins.length;
  const axis=x=>left+(x-lo)/(hi-lo)*chart;
  const normal=x=>normalMass(run.mean,run.standardError,x,width);
  const peak=Math.max(normal(run.mean),...bins.map(bin=>Math.max(bin.observed,bin.exact)));
  const interval=peak>.4?.1:peak>.15?.05:.02;
  const max=Math.min(1,Math.ceil(peak*1.07/interval)*interval);
  const level=p=>base-(base-top)*p/max;
  const marks=[["实测频率",accent],["精确概率",blue],["正态近似",amber]];
  marks.forEach(([label,color],i)=>{
    const x=w*(i+.5)/marks.length-33;
    if(i===0){c.fillStyle=color;c.fillRect(x,86,11,10);}
    else segment(c,x,91,x+12,91,color,i===1?3:1.9);
    text(c,label,x+17,91,muted,small?11:12,540,"left");
  });
  for(let i=0;i<=2;i++){
    const amount=max*i/2,y=level(amount);
    segment(c,left,y,right,y,"#dbe7e6");
    text(c,round(amount*100,1)+"%",left-5,y,muted,small?10:11,510,"right");
  }
  const ticks=run.min===1?[1,2,3,4,5,6]:[0,.25,.5,.75,1];
  ticks.forEach(value=>text(c,value,axis(value),base+15,muted,11));
  text(c,"组均值"+(span>1?" · 相邻 "+span+" 个取值合为一柱":""),(left+right)/2,h-12,muted,11);
  const beam=axis(run.mean);
  c.setLineDash([3,4]);segment(c,beam,top,beam,base,"#92aba8");c.setLineDash([]);
  for(const [i,bin] of bins.entries()){
    const x=axis(bin.x),bar=Math.max(1,step*.78);
    const y=level(bin.observed);
    if(selected===i){c.fillStyle="#e1f2eb";c.fillRect(x-step/2,top,step,base-top);}
    c.fillStyle=i===selected?"#007665":"#71b7a9";
    c.fillRect(x-bar/2,y,bar,base-y);
    const mark=level(bin.exact),tick=Math.max(1,bar*.54);
    if(base-mark>.55)segment(c,x-tick,mark,x+tick,mark,blue,step<6?1.35:2.1);
  }
  c.strokeStyle=amber;c.lineWidth=1.85;c.beginPath();
  for(let i=0;i<=210;i++){
    const y=level(normal(lo+(hi-lo)*i/210));
    if(base-y>.6)c.lineTo(left+i*chart/210,y);
  }
  c.stroke();
  const x=axis(bins[selected].x);
  c.fillStyle="#006e60";c.beginPath();c.moveTo(x,base-2);c.lineTo(x+4,base+4);c.lineTo(x-4,base+4);c.fill();
}
function detail(run,dist,index){
  const {x,count,observed,exact,normal}=dist.bins[index];
  const half=(dist.span-1)/(2*run.sampleSize);
  const range=dist.span===1?round(x):round(Math.max(run.min,x-half))+"～"+round(Math.min(run.max,x+half));
  const format=p=>p>0&&p<.00005?"<0.005%":round(p*100,2)+"%";
  return "均值 "+range+" · "+count+" 组，实测 "+format(observed)+"，精确 "+format(exact)+"，正态近似 "+format(normal)+"。";
}

export function sampling(lab) {
  const {cases,probability}=lab.scene.input;
  const sample=createSamplingRun(probability);
  let lastRun,dist,selection=-1;
  const draw=lab.canvasView(lab.stage,(c,w,h,state)=>{
    if(!lastRun)return;
    c.fillStyle="white";c.fillRect(0,0,w,h);
    drawGroup(c,w,lastRun,state.population,state.seed);
    drawDistribution(c,w,h,lastRun,dist,selection);
  });
  const canvas=lab.stage.querySelector("canvas");
  canvas.style.minHeight="260px";
  canvas.tabIndex=0;canvas.setAttribute("role","slider");
  canvas.setAttribute("aria-label","查看各均值区间频率，左右键切换");
  const style=document.createElement("style");
  style.textContent=`
  [data-kind=sampling]{gap:8px}
  [data-kind=sampling] .controls{grid-template-columns:repeat(2,minmax(0,1fr))}
  [data-kind=sampling] .metrics{grid-template-columns:repeat(3,minmax(0,1fr))}
  [data-kind=sampling] .status{font-size:12px;line-height:1.55;min-height:2.8em}
  .sample-modes{display:grid;grid-template-columns:minmax(108px,1.75fr) repeat(4,minmax(0,1fr));gap:5px;align-items:center}
  .sample-modes select{min-width:0;border:1px solid #d6e2e1;color:#244444;background:white;padding:6px 7px;font:550 13px system-ui;height:34px;border-radius:9px}
  .sample-modes button{padding-inline:3px}
  [data-kind=sampling] .toolbar{gap:5px}
  [data-kind=sampling] .toolbar button{padding-inline:8px}
  [data-kind=sampling] canvas:focus-visible{outline-offset:-3px}
  @media (max-width:480px) {
    .sample-modes{gap:4px;grid-template-columns:minmax(98px,1.75fr) repeat(4,minmax(0,1fr))}
    .sample-modes select,.sample-modes button{font-size:12px;padding-inline:2px}
    [data-kind=sampling] .control{padding-inline:6px}
    [data-kind=sampling] .measure{padding-inline:4px}
    [data-kind=sampling] .measure strong{font-size:14px}
    [data-kind=sampling] .toolbar button,[data-kind=sampling] .toolbar select{font-size:12px;padding-inline:5px}
  }
  @media (max-width:405px){
    [data-kind=sampling] .toolbar{display:grid;grid-template-columns:repeat(3,minmax(0,1fr))}
    [data-kind=sampling] .toolbar > *{width:100%;text-align:center}
  }
  @media (max-height:540px) and (min-width:460px){
    [data-kind=sampling]{gap:5px}
    [data-kind=sampling] .status{min-height:1.55em}
  }`;
  const row=document.createElement("div");
  row.className="sample-modes";
  const chooser=document.createElement("select");chooser.setAttribute("aria-label","抽样总体");
  populationLabels.forEach((name,i)=>chooser.add(new Option(i===2?"取 1 占 "+round(probability*100,2)+"%":name,String(i))));
  chooser.onchange=()=>{stop();lab.set({population:Number(chooser.value)});};
  row.append(chooser);lab.stage.before(style,row);
  const sizes=[...new Set([...(lab.scene.input.comparison??[]),1,2,10,36])].slice(0,4);
  const picks=sizes.map(n=>{
    const b=lab.button("n="+n,()=>{stop();lab.set({sampleSize:n});},false,row);
    b.setAttribute("aria-label","每组 "+n+" 次");return b;
  });
  lab.control("sampleSize","每组样本量 n",1,maxSamples,1);
  lab.control("trials","重复组数 R",1,maxTrials,1);
  const stop=lab.animate("连续抽样","trials",maxTrials,()=>lab.state.trials<12?2:lab.state.trials<150?35:lab.state.trials<1000?250:1100,
    {min:1,once:true,discrete:true});
  const one=lab.button("+1 组",()=>{stop();lab.set({trials:lab.state.trials+1});});
  const more=lab.button("+100 组",()=>{stop();lab.set({trials:Math.min(maxTrials,lab.state.trials+100)});});
  const shuffle=lab.button("换一批",()=>{stop();lab.set({seed:(lab.state.seed+1)%2147483648});});
  function pick(index){
    const next=clamp(index,0,dist.bins.length-1);
    if(next!==selection){selection=next;lab.set({},false);}
  }
  dragOnCanvas(lab.stage,(x,y,w,h)=>{
    const {left,right,top,base}=samplingLayout(w,h);
    if(!dist || x<left || x>right || y<top-8 || y>base+12)return;
    stop();
    return px=>pick(Math.floor((px-left)/(right-left)*dist.bins.length));
  });
  canvas.addEventListener("keydown",e=>{
    if(!dist)return;
    const i={ArrowLeft:selection-1,ArrowDown:selection-1,ArrowRight:selection+1,ArrowUp:selection+1,Home:0,End:dist.bins.length-1}[e.key];
    if(!Number.isInteger(i))return;
    e.preventDefault();stop();pick(i);
  });
  return {
    stop,
    cues:Object.fromEntries(Object.entries(cases).map(([key,state])=>[key,()=>{selection=-1;return state;}])),
    reset(){selection=-1;lab.set(lab.scene.defaults);},
    render(state){
      const run=sample(state);if(!run)return {};
      if(lastRun!==run||selection<0){
        lastRun=run;dist=samplingBins(run);
        selection=clamp(Math.floor((run.last-dist.lo)/dist.width),0,dist.bins.length-1);
      }
      chooser.value=String(state.population);
      picks.forEach((b,i)=>b.setAttribute("aria-pressed",String(sizes[i]===state.sampleSize)));
      one.disabled=run.trials>=maxTrials;
      more.disabled=run.trials+100>maxTrials;
      shuffle.title="更换随机种子 · 当前 "+state.seed;
      const summary=detail(run,dist,selection);
      canvas.setAttribute("aria-valuemin","1");
      canvas.setAttribute("aria-valuemax",String(dist.bins.length));
      canvas.setAttribute("aria-valuenow",String(selection+1));
      canvas.setAttribute("aria-valuetext",summary);
      if(lab.status.textContent!==summary)lab.status.textContent=summary;
      draw(state);
      return {empiricalMean:run.empiricalMean,empiricalSD:run.empiricalSD,standardError:run.standardError};
    },
  };
}
