import { dragOnCanvas } from "./experiments.mjs";

// Gross structure of protium. The reduced mass corrects the Rydberg constant
// for the moving proton. Ignore fine structure, recoil and line broadening.
// CODATA 2022, SI (exact h, c, e). Wavelengths are in vacuum.
const rydbergH=10973731.568157/(1+5.446170214889e-4);
const c=299792458;
export const hc=6.62607015e-34*c/1.602176634e-19*1e9; // eV nm
export const rydbergEnergy=hc*rydbergH*1e-9;
export const maxLevel=8;
export const validLevel=n=>Number.isInteger(n)&&n>0&&n<=maxLevel;
export const levelEnergy=n=>-rydbergEnergy/(n*n);
const families=["","莱曼系","巴耳末系","帕邢系","布拉开系","普丰德系","汉弗莱系","下能级 n=7"];
const greek="αβγδεζη";
export const spectralNumber=v=>Number(v.toPrecision(5));
export function transition({nFrom,nTo}) {
  if(!validLevel(nFrom)||!validLevel(nTo))return null;
  const from=levelEnergy(nFrom),to=levelEnergy(nTo);
  const lower=Math.min(nFrom,nTo),upper=Math.max(nFrom,nTo);
  const delta=to-from;
  if(!delta)return {from,to,lower,upper,delta,photon:null,wavelength:null,frequency:null,direction:"无跃迁",family:"",color:""};
  const photon=Math.abs(delta),wavelength=hc/photon;
  const family=families[lower]+(lower===2?" H"+greek[upper-lower-1]:"");
  const color=wavelength<380?"紫外":wavelength>780?"红外":wavelength>=620?"红光":wavelength>=590?"橙光":
    wavelength>=565?"黄光":wavelength>=500?"绿光":wavelength>=480?"蓝绿光":wavelength>=450?"蓝光":wavelength>=425?"蓝紫光":"紫光";
  return {from,to,lower,upper,delta,photon,wavelength,frequency:c/(wavelength*1e3),
    direction:delta>0?"吸收":"发射",family,color};
}

const ink="#173c41",muted="#586f78",teal="#007468",ochre="#b5651b";
const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
const palette=[
  [380,"#6942b6"],[405,"#7541dc"],[435,"#533fe5"],[455,"#2564f0"],
  [486,"#00b4dc"],[508,"#12cb9d"],[541,"#87d255"],[575,"#f2d33e"],
  [593,"#f7a01f"],[620,"#f05e27"],[656,"#e6353e"],[710,"#aa2a40"],[780,"#692f46"],
];
// Display hues identify the visible bands; ordinary RGB screens cannot show
// exact monochromatic colours. UV and IR have no assigned visible hue.
function hue(wavelength) {
  if(wavelength<380 || wavelength>780)return muted;
  return palette.reduce((a,b)=>Math.abs(a[0]-wavelength)<Math.abs(b[0]-wavelength)?a:b)[1];
}
function stroke(ctx,points,color,width=1,dash=[]) {
  ctx.beginPath();for(const p of points)ctx.lineTo(...p);
  ctx.lineCap="round";ctx.lineJoin="round";ctx.strokeStyle=color;
  ctx.lineWidth=width;ctx.setLineDash(dash);ctx.stroke();ctx.setLineDash([]);
}
function dot(ctx,x,y,r,fill,border,size=1) {
  ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fillStyle=fill;ctx.fill();
  if(border){ctx.strokeStyle=border;ctx.lineWidth=size;ctx.stroke();}
}
function text(ctx,value,x,y,color=ink,size=12,weight=550,anchor="center") {
  ctx.textBaseline="middle";ctx.textAlign=anchor;ctx.fillStyle=color;
  ctx.font=weight+" "+size+"px system-ui, sans-serif";
  ctx.fillText(value,x,y);
}
function arrow(c,x1,y1,x2,y2,color) {
  const a=Math.atan2(y2-y1,x2-x1);
  stroke(c,[[x1,y1],[x2,y2]],color,1.8);
  const tip=(offset)=>[x2-6*Math.cos(a+offset),y2-6*Math.sin(a+offset)];
  stroke(c,[tip(-.58),[x2,y2],tip(.58)],color,1.8);
}

export function hydrogenLayout(w,h) {
  const compact=w<455,boundary=w*(w<375?.55:.523);
  const left=compact?30:50, right=boundary-(compact?57:68);
  const start=left+(right-left)*.24,finish=left+(right-left)*.76;
  const low=h-113, high=43;
  // Keep actual energies as text. Reserve enough room between adjacent
  // lines for touch and add the remaining distance proportional to energy.
  const pitch=Math.min(26,(low-high)/(maxLevel-1));
  const spare=low-high-(maxLevel-1)*pitch;
  const y=n=>high+(maxLevel-n)*pitch+spare*(1/n**2-1/maxLevel**2)/(1-1/maxLevel**2);
  return {compact,boundary,left,right,start,finish,low,y,spectrumY:h-51};
}
function levels(c,layout,state,r) {
  const {compact,boundary,left,right,start,finish,y}=layout;
  const {nFrom,nTo,progress}=state;
  const f=compact?11:13;
  const pos=n=>String(n);
  text(c,"n",left/2,17,muted,f);
  text(c,"初态",start,17,teal,f,650);
  text(c,"末态",finish,17,ochre,f,650);
  text(c,"E / eV",boundary-10,17,muted,f,550,"right");
  const a=y(nFrom),b=y(nTo);
  for(let n=1;n<=maxLevel;n++){
    const y0=y(n),here=n===nFrom || n===nTo;
    const color=n===nFrom?teal:n===nTo?ochre:muted;
    if(here){
      c.fillStyle=n===nFrom?"#edf8f4":"#fff5e8";
      c.beginPath();c.roundRect(5,y0-9.5,boundary-10,19,5);c.fill();
    }
    text(c,pos(n),left/2,y0,color,f,here?700:500);
    stroke(c,[[left,y0],[right,y0]],here?color:"#b9cbce",here?1.6:1);
    text(c,levelEnergy(n).toFixed(2).replace("-","−"),boundary-10,y0,color,f,here?670:480,"right");
  }
  if(r.delta){
    const len=Math.hypot(finish-start,b-a);
    const ux=(finish-start)/len,uy=(b-a)/len;
    stroke(c,[[start,a],[finish,b]],"#fff",5);
    arrow(c,start,a,finish-10*ux,b-10*uy,ink);
  }
  // These pulses encode a change of state, never a continuous trajectory.
  const before=progress<(r.delta<0?30:70);
  for(const [x,y0,color,active] of [[start,a,teal,before],[finish,b,ochre,!before]]){
    if(active)dot(c,x,y0,10,color+"26");
    dot(c,x,y0,6,"white",color,2);
    if(active)dot(c,x,y0,3.2,color);
  }
}

function lightPacket(c,w,layout,state,r) {
  const {compact,boundary,low}=layout;
  const mid=(w+boundary)/2,box=w-boundary,center=low*.5;
  const size=compact?12:14;
  const title=r.delta?r.direction+"光子":"无跃迁";
  text(c,title,mid,17,ink,size,680);
  if(!r.delta){
    text(c,"能量差为 0",mid,center-10,ink,size,650);
    text(c,"换一个末态",mid,center+16,muted,size);
    return;
  }
  const emitting=r.delta<0,sign=emitting?1:-1,p=state.progress/100;
  const waveColor=hue(r.wavelength),tint=emitting?teal:ochre;
  text(c,"n = "+state.nFrom+" → "+state.nTo,mid,center*.55,tint,compact?16:21,660);
  const width=box*.78;
  const y=center*1.045;
  const amp=Math.min(26,low*.095);
  const cycles=clamp(2050/r.wavelength,1.5,8);
  const playing=p>0 && p<1;
  const path=[];
  const shift=playing?(emitting?clamp((p-.3)/.7,0,1):clamp(p/.7,0,1)):0;
  const phase=playing?(.08+.84*shift):.5;
  const visible=!playing || (emitting?p>=.3:p<.7);
  stroke(c,[[mid-width/2,y],[mid+width/2,y]],"#b6c6c6",1,[3,3]);
  if(visible) {
    for(let k=0;k<=144;k++) {
      const u=k/144;
      const envelope=Math.exp(-(((u-phase)/.235)**2));
      const wave=amp*envelope*Math.sin(2*Math.PI*cycles*(u-phase));
      path.push([mid+sign*(u-.5)*width,y-wave]);
    }
    stroke(c,path,waveColor,2.3);
  }
  arrow(c,mid-sign*width*.23,y+amp+6,mid+sign*width*.23,y+amp+6,tint);
  text(c,"原子能量变化",mid,low-26,muted,compact?11:12);
  text(c,(r.delta>0?"+":"−")+spectralNumber(r.photon)+" eV",mid,low-5,ink,compact?14:17,630);
}

export function spectrumRange(r) {
  if(!r?.delta)return null;
  const lines=[];
  for(let upper=r.lower+1;upper<=maxLevel;upper++){
    const wave=transition({nFrom:upper,nTo:r.lower}).wavelength;
    lines.push({upper,wave});
  }
  const visible=r.lower===2;
  const shortest=lines.at(-1)?.wave,longest=lines[0]?.wave;
  const min=visible?380:r.lower===1?90:Math.floor(shortest*.9/100)*100;
  const max=visible?780:r.lower===1?125:Math.ceil(longest*1.075/100)*100;
  return {min,max,visible,lines};
}
function spectrum(c,w,h,layout,r) {
  const {spectrumY:y,compact}=layout;
  const x=17,width=w-2*x;
  if(!r.delta){
    text(c,"初、末态相同，没有对应的光子或谱线",w/2,y+3,muted,compact?12:14);
    return;
  }
  const {min,max,visible,lines}=spectrumRange(r);
  const value=nm=>x+(nm-min)/(max-min)*width;
  const at=value(r.wavelength);
  const emit=r.delta<0;
  const f=compact?11:13;
  text(c,r.family+" · "+(emit?"发射":"吸收")+"谱",x,y-26,ink,f,650,"left");
  text(c,r.color+"  "+spectralNumber(r.wavelength)+" nm",w-x,y-26,ink,f,650,"right");
  c.save();c.beginPath();c.roundRect(x,y,width,23,5);c.clip();
  let fill=emit?"#182c3e":"#d7e2e9";
  if(!emit && visible){
    fill=c.createLinearGradient(x,0,w-x,0);
    for(const [v,color] of palette)fill.addColorStop((v-min)/(max-min),color);
  }
  c.fillStyle=fill;c.fillRect(x,y,width,23);
  if(emit && visible){
    c.shadowColor=hue(r.wavelength);c.shadowBlur=8;
  }
  stroke(c,[[at,y],[at,y+23]],visible?(emit?hue(r.wavelength):"#0d1921"):(emit?"#fff":"#3b5264"),3.5,visible?[]:[3,4]);
  c.restore();
  for(const {upper,wave} of lines)if(upper!==r.upper)dot(c,value(wave),y-5,2,"#809c9f");
  c.beginPath();c.moveTo(at,y-1);c.lineTo(at-4.5,y-10);c.lineTo(at+4.5,y-10);c.fillStyle=teal;c.fill();
  text(c,min+"",x,y+37,muted,11,500,"left");
  text(c,max+" nm",w-x,y+37,muted,11,500,"right");
  text(c,lines.length>1?"拖动谱标换线":"单条候选谱线",w/2,y+37,teal,11,600);
}
function paint(c,w,h,state) {
  const r=transition(state);
  if(!r)return;
  const layout=hydrogenLayout(w,h);
  c.fillStyle="white";c.fillRect(0,0,w,h);
  stroke(c,[[layout.boundary,10],[layout.boundary,layout.low+7]],"#dce7e6");
  levels(c,layout,state,r);
  lightPacket(c,w,layout,state,r);
  spectrum(c,w,h,layout,r);
}

export function hydrogen(lab) {
  const draw=lab.canvasView(lab.stage,paint),def=lab.scene.defaults;
  const canvas=lab.stage.querySelector("canvas");
  canvas.style.minHeight="315px";
  const style=document.createElement("style");
  style.textContent=`
    [data-kind=hydrogen]{gap:9px}
    [data-kind=hydrogen] .controls{grid-template-columns:repeat(2,minmax(0,1fr))}
    [data-kind=hydrogen] .metrics{grid-template-columns:repeat(3,minmax(0,1fr))}
    [data-kind=hydrogen] .toolbar{gap:5px}
    [data-kind=hydrogen] .status{font-size:12px}
    [data-kind=hydrogen] .series-marks{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:5px}
    .series-marks button{padding-inline:3px;font-variant-numeric:tabular-nums}
    @media(max-width:435px) {
      [data-kind=hydrogen] .measure strong{font-size:12px}
      [data-kind=hydrogen] .toolbar button{font-size:12px;padding-inline:6px}
      [data-kind=hydrogen] .measure{padding-inline:4px}
      .series-marks button{font-size:12px}
    }
    @media(max-height:580px) {
      [data-kind=hydrogen]{gap:5px}
    }`;
  const family=document.createElement("div");
  family.className="series-marks";family.setAttribute("role","group");
  family.setAttribute("aria-label","常见谱线");
  lab.stage.after(style,family);
  const movingDown=()=>lab.state.nFrom>=lab.state.nTo;
  const choose=(upper,lower,emission=movingDown())=>{
    stop();
    lab.set({nFrom:emission?upper:lower,nTo:emission?lower:upper,progress:100});
  };
  const choices=[[3,2,"Hα"],[4,2,"Hβ"],[2,1,"紫外"],[4,3,"红外"]];
  const buttons=choices.map(([upper,lower,name])=>lab.button(name,()=>choose(upper,lower),false,family));
  const stop=lab.animate("演示跃迁","progress",100,38,{once:true});
  const flip=lab.button("反向跃迁",()=>{stop();lab.set({nFrom:lab.state.nTo,nTo:lab.state.nFrom,progress:100});});
  const playback=flip.parentElement.querySelectorAll("button.primary,select");
  const reset=()=>({progress:100});
  lab.control("nFrom","初态 n",1,maxLevel,1,"",reset);
  lab.control("nTo","末态 n",1,maxLevel,1,"",reset);
  dragOnCanvas(lab.stage,(x,y,w,h)=>{
    const layout=hydrogenLayout(w,h);
    const {boundary,start,finish,spectrumY,low}=layout;
    const {nFrom,nTo}=lab.state;
    const r=transition(lab.state);
    if(r?.delta && y>spectrumY-16 && y<spectrumY+33){
      stop();
      const {min,max,lines}=spectrumRange(r);
      return px=>{
        const lambda=min+clamp((px-17)/(w-34),0,1)*(max-min);
        const chosen=lines.reduce((a,b)=>Math.abs(a.wave-lambda)<Math.abs(b.wave-lambda)?a:b);
        if(chosen.upper!==Math.max(lab.state.nTo,lab.state.nFrom))choose(chosen.upper,r.lower,r.delta<0);
      };
    }
    if(x>boundary || y>low+14 || y<29)return;
    const distance=(px,n)=>Math.hypot(px-x,layout.y(n)-y);
    const from=distance(start,nFrom),to=distance(finish,nTo);
    const key=Math.min(from,to)<=17?(from<to?"nFrom":"nTo"):x<(start+finish)/2?"nFrom":"nTo";
    stop();
    return (_,py)=>{
      let value=1;
      for(let n=2;n<=maxLevel;n++)if(Math.abs(py-layout.y(n))<Math.abs(py-layout.y(value)))value=n;
      if(lab.state[key]!==value)lab.set({[key]:value,progress:100});
    };
  });
  return {
    stop,
    cues:{initial:()=>({...def,progress:0}),line:()=>def,reverse:()=>({nFrom:def.nTo,nTo:def.nFrom,progress:100}),
      different:()=>lab.scene.input.different},
    render(state) {
      const r=transition(state);
      if(!r)return {};
      draw(state);
      flip.disabled=!r.delta;
      for(const el of playback)el.disabled=!r.delta;
      buttons.forEach((b,i)=>{
        const [upper,lower,name]=choices[i];
        const emission=r.delta<=0;
        const label=name+" "+(emission?upper+"→"+lower:lower+"→"+upper);
        if(b.textContent!==label)b.textContent=label;
        b.setAttribute("aria-pressed",String(r.upper===upper && r.lower===lower));
      });
      const hint=r.delta?"拖初态或末态。能级间距已展开，箭头表示能量变化。"+(r.color==="紫外"||r.color==="红外"?"虚线标出不可见光。":""):"初、末态相同。换一个能级再试。";
      if(lab.status.textContent!==hint)lab.status.textContent=hint;
      return r.delta?{photon:spectralNumber(r.photon),wavelength:spectralNumber(r.wavelength),frequency:spectralNumber(r.frequency)}:
        {photon:null,wavelength:null,frequency:null};
    }
  };
}
