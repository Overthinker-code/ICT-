import { readingText } from "./reading-text.mjs";
import { dragOnCanvas } from "./experiments.mjs";
import { clamp } from "./models.mjs";

const fmt = readingText;
const colors=["#345e9d","#81538d","#8b6529"];
const green="#067869",blue="#265e99",orange="#b55319",gray="#567078",ink="#253e45";
function loads(s){
  return Array.from({length:s.loadCount},(_,i)=>({i,mass:s["load"+(i+1)],at:s["loadAt"+(i+1)]}));
}

// Solve the zero-moment condition for a single load outside the table.
// The ratio is known even when neither of the two masses has been supplied.
export function balanceLimit(s){
  if(s.loadCount!==1||Math.abs(s.offset)>=s.deskWidth/2)return null;
  const x=s.offset+s.loadAt1-s.beamLength/2;
  const side=x<0?-1:1;
  const armLoad=Math.abs(x)-s.deskWidth/2;
  if(armLoad<=1e-10*s.beamLength)return null;
  const armBeam=s.deskWidth/2-side*s.offset;
  const ratio=armBeam/armLoad;
  return {side,armLoad,armBeam,ratio,grams:s.beamMass*ratio};
}

// World coordinates in cm, origin at the centre of the desktop. Right is
// positive. Moments about a selected table edge are positive clockwise.
// A unilateral contact permits an upward resultant only inside the overlap.
export function balanceReading(s){
  const {beamLength:L,deskWidth:W,offset,beamMass,gravity:g,loadCount:n}=s;
  if(![L,W,beamMass,g].every(x=>Number.isFinite(x)&&x>0)||!Number.isFinite(offset)||
     !Number.isInteger(n)||n<0||n>3)return null;
  let mass=beamMass,weighted=beamMass*L/2;
  for(const load of loads(s)){
    if(!(load.mass>0&&Number.isFinite(load.mass)&&load.at>=0&&load.at<=L))return null;
    weighted+=load.mass*load.at;mass+=load.mass;
  }
  const center=weighted/mass;
  const start=offset-L/2,finish=start+L,world=start+center;
  const low=Math.max(start,-W/2),high=Math.min(finish,W/2);
  const epsilon=1e-10*Math.max(L,W);
  const contact=high+epsilon>=low;
  const dir=world<0?-1:1,edge=dir*W/2;
  const gap=W/2-Math.abs(world),margin=Math.abs(gap)<epsilon?0:gap;
  const weight=mass*g/1000;
  const state=!contact?"free":margin>0?"stable":margin<0?"tip":"critical";
  const balanced=state==="stable"||state==="critical";
  return {state,dir,edge,low,high,world,start,finish,center,weight,margin,
    overlap:Math.max(0,high-low),maxLeft:center,maxRight:L-center,
    leftLimit:L/2-center-W/2,rightLimit:L/2-center+W/2,
    leftOver:clamp(-W/2-start,0,L),rightOver:clamp(finish-W/2,0,L),
    moment:contact?(margin===0?0:weight*(world-edge)/100):null,
    support:balanced?weight:contact?null:0,
    contactAt:balanced?world:null};
}

// A fixed pixels-per-cm scale keeps the grab continuous, even at the extreme
// ends of the slide. Only pan when the ruler would leave the viewport.
export function balanceLayout(w,h,s){
  const L=s.beamLength,scale=(w-44)/(2.25*L);
  const x0=clamp(w/2,22-(s.offset-L/2)*scale,w-22-(s.offset+L/2)*scale);
  const X=x=>x0+x*scale;
  const y=clamp(h*.5,142,h-138),a=X(s.offset-L/2),b=X(s.offset+L/2);
  const left=X(-s.deskWidth/2),right=X(s.deskWidth/2);
  const tags=loads(s).map(it=>({...it,anchor:a+it.at*scale})).sort((p,q)=>p.anchor-q.anchor);
  // Labels move apart, point loads remain at the precise ruler coordinates.
  const separation=39;
  for(let i=0;i<tags.length;i++)tags[i].x=Math.max(tags[i].anchor,i?tags[i-1].x+separation:21);
  for(let i=tags.length-1;i>=0;i--){
    tags[i].x=Math.min(tags[i].x,i<tags.length-1?tags[i+1].x-separation:w-21);
    tags[i].y=y-58;
  }
  return {a,b,left,right,tags,scale,y,X};
}

function drawBalance(c,w,h,s,m,active){
  if(w<180||h<265)return;
  const {a,b,left,right,tags,scale,y,X}=balanceLayout(w,h,s);
  const compact=w<410,top=y-26;
  const fail=m.state==="tip"||m.state==="free",critical=m.state==="critical";
  const tone=fail?orange:critical?"#946320":green;
  const side=m.dir<0?"左":"右";
  const edge=X(m.edge),center=X(m.world);
  c.fillStyle="#fff";c.fillRect(0,0,w,h);c.lineJoin="round";c.lineCap="round";
  function paint(fill,stroke,width=1,dash=[]){
    if(fill){c.fillStyle=fill;c.fill();}
    if(stroke){c.strokeStyle=stroke;c.lineWidth=width;c.setLineDash(dash);c.stroke();c.setLineDash([]);}
  }
  function line(x,y,u,v,color,width=1,dash=[]){
    c.beginPath();c.moveTo(x,y);c.lineTo(u,v);paint(null,color,width,dash);
  }
  function label(text,x,y,color=gray,align="left",size=12,limit=w){
    c.textAlign=align;c.textBaseline="middle";c.font="560 "+size+"px system-ui,sans-serif";
    c.fillStyle=color;c.fillText(text,x,y,Math.max(2,limit));
  }
  function box(x,y,w,h,r,fill,stroke,width){
    c.beginPath();c.roundRect(x,y,w,h,r);paint(fill,stroke,width);
  }
  function dot(x,y,r,fill,stroke,width){
    c.beginPath();c.arc(x,y,r,0,Math.PI*2);paint(fill,stroke,width);
  }
  function arrow(x,y,u,v,color,width=2){
    const length=Math.hypot(u-x,v-y);
    if(length<.5)return;
    c.save();c.translate(x,y);c.rotate(Math.atan2(v-y,u-x));
    line(0,0,length-2,0,color,width);
    c.beginPath();c.moveTo(length,0);c.lineTo(length-7,-4);c.lineTo(length-7,4);c.closePath();
    paint(color);c.restore();
  }
  const headline=m.state==="stable"?"静止平衡":critical?side+"侧临界":m.state==="tip"?"将向"+side+"倾覆":"已离开桌面";
  label(headline,12,18,tone,"left",compact?13:15,w*.39);
  const gap=m.state==="free"?"无支承":critical?"重心线通过桌沿":
    (fail?"重心越界 ":"距临界 ")+fmt(Math.abs(m.margin))+" cm";
  label(gap,w-12,18,tone,"right",compact?11:13,w*.55);
  line(10,34,w-10,34,"#e1e8e9");
  const wood=c.createLinearGradient(0,y,0,y+44);
  wood.addColorStop(0,"#d1dee1");wood.addColorStop(1,"#f0f4f5");
  box(left,y+2,right-left,37,3,wood);
  line(left,y+2,right,y+2,"#506970",2);
  for(const x of [left,right])line(x,y+1,x,y+38,"#667e83",1.6);
  if(m.overlap>0)line(X(m.low),y+2,X(m.high),y+2,green,5);
  if(!fail){
    arrow(center,y+56,center,y+6,blue,2.2);
    const place=center<w-66 && (center<66||edge<=center)?1:-1;
    label("支持力",center+place*8,y+47,blue,place>0?"left":"right",11);
  }
  const ruler=c.createLinearGradient(0,top,0,y);
  ruler.addColorStop(0,"#fff5d6");ruler.addColorStop(1,"#e8ce94");
  box(a,top,b-a,24,3,ruler,"#ac894e",1);
  const ticks=compact?20:40;
  for(let i=0;i<=ticks;i++){
    const x=a+(b-a)*i/ticks,major=i%(ticks/2)===0;
    line(x,y-2,x,y-(major?10:i%5?5:7),"#896632",major?1.2:.75);
  }
  label("0",a+5,top+9,"#735222","left",10);
  label(fmt(s.beamLength)+" cm",b-5,top+9,"#735222","right",10,(b-a)*.42);
  for(let i=-1;i<=1;i++)line((a+b)/2+i*4,top+5,(a+b)/2+i*4,top+12,"#856e47",1.35);
  // Show the line of action of the combined weight. Its horizontal
  // coordinate is exact; no vertical mass distribution is assumed here.
  line(center,47,center,y+5,tone,1.35,[3,4]);
  const textSide=center>w*.61?-1:1;
  label("重心线 · "+fmt(m.weight)+" N",center+textSide*9,52,orange,textSide>0?"left":"right",11,w*.33);
  arrow(center,48,center,y-(y>176?96:80),orange,2.25);
  for(const tag of tags){
    const {x,y:cy,i,anchor}=tag,col=colors[i];
    line(x,cy+11,anchor,top-1,col,1.3);
    dot(anchor,top-1,2.7,col,"#fff",1);
    if(i===active)box(x-18,cy-17,36,33,7,"#fff",col,1);
    box(x-6,cy-13,12,6,2,col);
    box(x-14,cy-9,28,21,4,col);
    label(String(i+1),x,cy+1,"#fff","center",12);
    if(y>176){
      c.fillStyle="#fff";c.fillRect(x-17,cy-31,34,13);
      label(fmt(tag.mass)+" g",x,cy-24,col,"center",10,34);
    }
  }
  if(m.state!=="free"){
    const touch=edge>=a-.001&&edge<=b+.001;
    if(touch){
      dot(edge,y+2,5.2,"white",tone,1.7);
      dot(edge,y+2,2.7,tone);
    }
    line(edge,y+8,edge,y+68,tone,1,[3,3]);
    if(m.state==="tip"){
      const out=edge+m.dir*28;
      c.beginPath();c.arc(edge,y+4,28,m.dir>0?-.2:Math.PI-.97,m.dir>0?.97:Math.PI+.2);
      paint(null,orange,2);
      arrow(out-m.dir*4,y+18,out-m.dir*12,y+28,orange);
    }
    const yArm=y+70;
    line(center,y+55,center,yArm,gray,1,[2,3]);
    line(edge,yArm,center,yArm,tone,1.1);
    for(const x of [center,edge])line(x,yArm-4,x,yArm+4,tone,1.3);
    label(side+"桌沿 · 力臂 "+fmt(Math.abs(m.margin))+" cm",clamp((edge+center)/2,79,w-79),yArm+15,tone,"center",11,w-24);
  }else{
    label("无接触，桌沿不能作为转轴",w/2,y+79,orange,"center",12);
  }
  const foot=h-45;
  if(foot-y>130&&m.state!=="free"){
    const torque=fmt(Math.abs(m.moment))+" N·m";
    const sign=m.moment>0?"顺时针":m.moment<0?"逆时针":"";
    const opposite=m.moment>0?"逆时针":m.moment<0?"顺时针":"";
    label("重力矩  "+sign+" "+torque,12,y+115,orange,"left",11,w*.48-14);
    label(fail?"静力平衡失效":"支持力矩  "+opposite+" "+torque,w-12,y+115,blue,"right",11,w*.48-14);
  }
  line(10,foot,w-10,foot,"#e1eaeb");
  label("左伸 "+fmt(m.leftOver)+" cm",12,foot+22,gray,"left",compact?10:12,w*.29);
  label("接触 "+fmt(m.overlap)+" cm",w/2,foot+22,green,"center",compact?10:12,w*.33);
  label("右伸 "+fmt(m.rightOver)+" cm",w-12,foot+22,gray,"right",compact?10:12,w*.29);
}

export function balance(lab){
  const {defaults:d}=lab.scene,L=d.beamLength;
  let active=d.loadCount-1;
  const view=lab.canvasView(lab.stage,(ctx,w,h,state)=>drawBalance(ctx,w,h,state,balanceReading(state),active));
  const canvas=lab.stage.querySelector("canvas");
  canvas.style.minHeight="327px";
  canvas.tabIndex=0;
  canvas.setAttribute("aria-label","横拖尺身和砝码，左右键移尺。读数中的重心位置从尺子左端算起。");
  const main=lab.stage.parentElement;
  main.querySelector(".metrics").style.gridTemplateColumns="repeat(auto-fit,minmax(min(100%,max(120px,29%)),1fr))";
  const settings=main.querySelector(".controls");
  lab.control("offset","中心偏移", -1.4*L,1.4*L,.01," cm");
  lab.control("deskWidth","桌面宽度",.15*L,1.5*L,.01," cm");
  lab.control("beamMass","尺身质量",1,Math.max(300,3*d.beamMass),.1," g");
  const items=[];
  for(let i=1;i<=3;i++){
    lab.control("load"+i,"砝码 "+i+" 质量",1,Math.max(300,3*d["load"+i]),.1," g");
    const weight=settings.lastElementChild;
    lab.control("loadAt"+i,"砝码 "+i+" 位置",0,L,.01," cm");
    items.push([weight,settings.lastElementChild]);
  }
  const add=lab.button("＋ 砝码",()=>{
    const n=lab.state.loadCount;
    if(n>=3)return;
    active=n;
    lab.set({loadCount:n+1});
  },true);
  const remove=lab.button("移除砝码",()=>{
    const n=lab.state.loadCount;
    if(!n)return;
    const i=Math.max(1,Math.min(n,active+1)),changes={loadCount:n-1};
    for(const name of ["load","loadAt"]){
      for(let j=i;j<n;j++)changes[name+j]=lab.state[name+(j+1)];
      changes[name+n]=d[name+n];
    }
    active=n-2;lab.set(changes);
  });
  const threshold=lab.button("临界质量",()=>{
    const limit=balanceLimit(lab.state);
    if(limit)lab.set({load1:limit.grams});
  });
  lab.button("左临界",()=>lab.set({offset:balanceReading(lab.state).leftLimit}));
  lab.button("右临界",()=>lab.set({offset:balanceReading(lab.state).rightLimit}));
  function move(offset,tolerance){
    const m=balanceReading(lab.state);
    for(const edge of [m.leftLimit,m.rightLimit])if(Math.abs(offset-edge)<tolerance)offset=edge;
    lab.set({offset});
  }
  canvas.onkeydown=e=>{
    if(!["ArrowLeft","ArrowRight","Home"].includes(e.key))return;
    e.preventDefault();
    move(e.key==="Home"?0:lab.state.offset+(e.key==="ArrowRight"?1:-1)*L/100,L/1000);
  };
  dragOnCanvas(lab.stage,(x,y,w,h)=>{
    const state={...lab.state};
    const g=balanceLayout(w,h,state);
    const target=g.tags.find(tag=>Math.abs(tag.x-x)<18&&Math.abs(tag.y-y)<21);
    if(target){
      active=target.i;
      return u=>lab.set({["loadAt"+(target.i+1)]:clamp(target.at+(u-x)/g.scale,0,L)});
    }
    if(y>=g.y-37&&y<=g.y+10&&x>=g.a-8&&x<=g.b+8){
      return u=>{if(u!==x)move(state.offset+(u-x)/g.scale,2.6/g.scale);};
    }
    if(y>g.y+10&&y<=g.y+46&&Math.min(Math.abs(x-g.left),Math.abs(x-g.right))<17){
      const dir=x>g.X(0)?1:-1;
      return u=>lab.set({deskWidth:state.deskWidth+dir*2*(u-x)/g.scale});
    }
  });
  const side=lab.scene.input.side;
  const massExample=()=>{
    if(!lab.scene.input.measured||!(lab.scene.input.sampleMass||lab.scene.input.solveLoad))return null;
    const limit=balanceLimit(lab.state);
    return limit&&limit.grams>=1&&limit.grams*1.2<=Math.max(300,3*d.load1)?limit:null;
  };
  return {cues:{
    support:()=>({offset:d.offset}),
    critical:()=>{
      const limit=massExample();
      return limit?{load1:limit.grams}:{offset:balanceReading(lab.state)[side<0?"leftLimit":"rightLimit"]};
    },
    tip:()=>{
      const limit=massExample();
      if(limit)return {load1:limit.grams*1.2};
      const m=balanceReading(lab.state);
      return {offset:side<0?m.leftLimit-Math.min(.12*L,.6*m.maxRight):m.rightLimit+Math.min(.12*L,.6*m.maxLeft)};
    }
  },render(state){
    const m=balanceReading(state);
    if(!m)return {};
    const limit=balanceLimit(state);
    threshold.hidden=!limit||limit.grams<1||limit.grams>Math.max(300,3*d.load1);
    if(!threshold.hidden)threshold.textContent="临界质量 "+fmt(limit.grams)+" g";
    active=state.loadCount===0?-1:clamp(active,0,state.loadCount-1);
    items.forEach((controls,i)=>controls.forEach(el=>{el.style.display=i===active?"":"none";}));
    add.disabled=state.loadCount===3;remove.hidden=state.loadCount===0;
    if(!remove.hidden)remove.textContent="移除 "+(active+1)+" 号";
    view(state);
    const about=m.dir<0?"左":"右";
    const text=m.state==="stable"?"拖尺身或砝码。绿色段接触桌面，支持力合力经过重心线。":
      m.state==="critical"?"支持力移到"+about+"桌沿。再向"+about+"推一点，就无法维持平衡。":
      m.state==="free"?"尺子已完全离开桌面。没有支点，无法再用桌沿判断倾覆。":
      "重心在"+about+"桌沿外，重力矩使尺子向"+about+"倾覆。图中保留松手瞬间。";
    const note=lab.scene.input.sampleMass&&state.loadCount?"示例质量可调。":"";
    if(lab.status.textContent!==note+text)lab.status.textContent=note+text;
    return m;
  }};
}
