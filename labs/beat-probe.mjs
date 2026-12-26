import { beat, tau } from "./models.mjs";
import { waves } from "./visuals.mjs";
import { canvasView } from "./lab-dom.mjs";

const pad=20, green="#10796e", blue="#3e72b2", amber="#ae571c", ink="#23434a", faint="#597079";
const clamp = x=>Math.max(0,Math.min(x,1));
const ms = t=>Number((t*1000).toFixed(2))+" ms";
const difference = s=>Math.abs(s.f1-s.f2);
const duration = s=>difference(s)>12 ? 6/difference(s) : 1;
const windowStart = (t,end)=>Math.max(0,Math.min(end-.012,t-.006));
const mist = ()=>document.documentElement.dataset.look==="mist";

// One probe samples the analytical envelope and a local view of the two
// carriers. No context saved with a lesson is changed by moving the cursor.
function scope(c,w,h,s,cursor,pinned){
  if(!mist()||w<285||h<245)return waves(c,w,h,s);
  const width=w-2*pad, x=v=>pad+v*width;
  const end=duration(s), t=cursor*end, delta=difference(s);
  const envelope=t=>2*Math.abs(Math.cos(Math.PI*delta*t));
  const signal=t=>beat(s.f1,s.f2,t);
  const sampleCount=Math.max(540,Math.ceil(width));
  const split=h*(s.detail ? .39 : .53), top=(split-68)/4, mid=(split-6)/2;
  const left=pinned??windowStart(t,end), lower=(h+split+4)/2, size=(h-split-68)/4;
  const probe=x(cursor), offset=x((t-left)/.012);
  c.save();
  function label(text,u,v,color=ink,align="left",max=width){
    c.font="600 12px system-ui,sans-serif"; c.textAlign=align; c.textBaseline="middle";
    c.fillStyle=color; c.fillText(text,u,v,max);
  }
  function curve(y,color,thickness=1.6,dash=[]){
    c.beginPath();
    for(let i=0;i<=sampleCount;i++)c.lineTo(x(i/sampleCount),y(i/sampleCount));
    c.strokeStyle=color;c.lineWidth=thickness;c.setLineDash(dash);c.stroke();c.setLineDash([]);
  }
  function mark(u,v,color){
    c.beginPath();c.arc(u,v,4.4,0,tau);c.fillStyle=color;c.fill();
    c.strokeStyle="#fff";c.lineWidth=1.6;c.stroke();
  }
  function axis(x0,y0,x1,y1,color){
    c.beginPath();c.moveTo(x0,y0);c.lineTo(x1,y1);c.strokeStyle=color;c.lineWidth=1;c.stroke();
  }
  label("振幅包络",pad,17);
  const phase=Math.abs(Math.cos(Math.PI*delta*t));
  if(width>340&&(phase<1e-7||phase>1-1e-7))
    label(phase<1e-7?"反相抵消":"同相增强",x(.37),17,phase<1e-7?blue:amber,"center");
  label(ms(t)+"  ·  振幅 "+envelope(t).toFixed(2),w-pad,17,green,"right",width-75);
  const glint=c.createLinearGradient(0,mid-2*top,0,mid+2*top);
  glint.addColorStop(0,"#26b69f3d");glint.addColorStop(.5,"#2f9e9310");glint.addColorStop(1,"#26b69f3d");
  c.beginPath();
  for(const side of [-1,1])for(let i=0;i<=sampleCount;i++){
    const v=side===-1?i/sampleCount:1-i/sampleCount;
    c.lineTo(x(v),mid+side*top*envelope(v*end));
  }
  c.closePath();c.fillStyle=glint;c.fill();
  for(let n=1;n<Math.round(delta*end);n++){
    const u=x(n/(delta*end));
    axis(u,mid-2*top,u,mid+2*top,"#bfdad8");
  }
  axis(pad,mid,w-pad,mid,"#b3cfd0");
  curve(v=>mid-top*envelope(v*end),green,2);
  curve(v=>mid+top*envelope(v*end),green,1.6,[3,3]);
  c.fillStyle="#3073a323";c.fillRect(x(left/end),mid-2*top,Math.min(width*(.012/end),w-pad-x(left/end)),4*top);
  axis(probe,mid-2*top,probe,mid+2*top,blue);
  mark(probe,mid-top*envelope(t),green);
  label("0",pad,split-18,faint);label("拖动探针查看波形",w/2,split-18,faint,"center",width-142);
  label(end===1?"1 s":ms(end),w-pad,split-18,faint,"right");
  axis(pad,split,w-pad,split,"#dce7e8");
  label(s.f1+" Hz",pad,split+18,blue);
  label(s.f2+" Hz",x(.32),split+18,green);
  label("合波  ·  12 ms",w-pad,split+18,amber,"right",width*.385);
  for(let i=1;i<6;i++)axis(x(i/6),lower-2*size,x(i/6),lower+2*size,"#e0ebed");
  axis(pad,lower,w-pad,lower,"#bbced3");
  const at=v=>left+v*.012;
  curve(v=>lower-size*Math.sin(tau*s.f1*at(v)),blue,1.4);
  curve(v=>lower-size*Math.sin(tau*s.f2*at(v)),green,1.4,[4,2]);
  curve(v=>lower-size*signal(at(v)),amber,2.2);
  axis(offset,lower-2*size,offset,lower+2*size,blue);
  mark(offset,lower-size*signal(t),amber);
  label(ms(left),pad,h-14,faint);
  label(ms(left+.012),w-pad,h-14,faint,"right");
  c.restore();
}

export function beatProbe(lab){
  let cursor=0;
  const draw=canvasView(lab.stage,(c,w,h,s)=>scope(c,w,h,s,cursor,localStart));
  const canvas=lab.stage.querySelector("canvas"), original=canvas.getAttribute("aria-label");
  let pointer, localStart;
  function move(value){
    cursor=clamp(value);
    draw(lab.state);
    canvas.setAttribute("aria-valuenow",String(Math.round(cursor*100)));
    const time=cursor*duration(lab.state);
    const amplitude=2*Math.abs(Math.cos(Math.PI*difference(lab.state)*time));
    canvas.setAttribute("aria-valuetext",ms(time)+"，合振幅 "+amplitude.toFixed(2));
  }
  function probe(e){
    const rect=canvas.getBoundingClientRect();
    const x=clamp((e.clientX-rect.left-pad)/(rect.width-2*pad));
    const delta=difference(lab.state), end=duration(lab.state);
    const fraction=localStart==null?x:clamp((localStart+.012*x)/end);
    // Snap close to a peak or a node; these are the positions at which
    // the two component waves are exactly in phase or in opposition.
    const stops=2*delta*end;
    const snap=stops ? Math.round(fraction*stops)/stops : fraction;
    const scale=localStart==null?1:end/.012;
    move(Math.abs(snap-fraction)*rect.width*scale<5?snap:fraction);
  }
  canvas.addEventListener("pointerdown",e=>{
    if(!mist()||e.button!==0||pointer!=null)return;
    const rect=canvas.getBoundingClientRect(), end=duration(lab.state);
    const split=rect.height*(lab.state.detail ? .39 : .53);
    localStart=(e.clientY-rect.top>split)?(localStart??windowStart(cursor*end,end)):null;
    pointer=e.pointerId;canvas.setPointerCapture(pointer);probe(e);
  });
  canvas.addEventListener("pointermove",e=>{if(e.pointerId===pointer)probe(e);});
  canvas.addEventListener("lostpointercapture",()=>{pointer=undefined;});
  canvas.addEventListener("keydown",e=>{
    if(!mist())return;
    const step=.5/(difference(lab.state)*duration(lab.state)||5);
    const key={ArrowLeft:cursor-step,ArrowRight:cursor+step,Home:0,End:1}[e.key];
    if(typeof key==="number"){e.preventDefault();localStart=null;move(key);}
  });
  let lastEnd;
  function render(){
    const end=duration(lab.state);
    if(end!==lastEnd){localStart=null;lastEnd=end;}
    canvas.dataset.minHeight=mist()?"276":"180";
    canvas.classList.toggle("direct",mist());
    canvas.tabIndex=mist()?0:-1;
    canvas.setAttribute("role",mist()?"slider":"img");
    canvas.setAttribute("aria-label",mist()?"拍频包络时间探针，左右键在强弱位置之间移动":original);
    if(mist())move(cursor);
    else{
      canvas.removeAttribute("aria-valuenow");canvas.removeAttribute("aria-valuetext");draw(lab.state);
    }
  }
  addEventListener("huiyu:repaint",render);
  return {render,reset:()=>{cursor=0;localStart=null;lab.set(lab.scene.defaults);}};
}
