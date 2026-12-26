import { readingText } from "./reading-text.mjs";
const clamp=(n,lo,hi)=>Math.max(lo,Math.min(hi,n));
const fmt=(n,precision)=>precision == null ? readingText(n) : String(Number(n.toPrecision(precision)));
const rounded=n=>Number(n.toPrecision(13));
const equal=(a,b)=>Math.abs(a-b)<=Math.max(Math.abs(a),Math.abs(b))*1e-12;

// Near a focal plane, rounding d and f₁ + f₂ to the same label can falsely
// suggest that a distant virtual or real intersection is afocal.
export function benchDistanceLabel(s){
  const pair="gap" in s;
  const value=pair?s.gap:s.objectDistance;
  const edges=pair?[s.focal,s.focal+s.focal2]:[s.focal];
  for(let precision=5;precision<=14;precision++){
    const digits=fmt(value,precision);
    if(edges.every(edge=>equal(value,edge)||digits!==fmt(edge,precision)))return digits;
  }
  return String(value);
}

// Rays travel toward +x. Height is positive above the axis and slope is
// dy/dx. A stop intercepts the ray at its actual plane before refraction.
export function paraxialTrace(ray,elements){
  const path=[{...ray}];
  let {x,y,slope}=ray;
  for(const plane of elements){
    if(plane.x<x)throw RangeError("光学元件应按光传播方向排列。");
    y+=(plane.x-x)*slope;
    x=plane.x;
    if(y<(plane.min??-Infinity)||y>(plane.max??Infinity)||plane.closed){
      path.push({x,y,blocked:true});break;
    }
    if(plane.focal!==undefined)slope-=y/plane.focal;
    path.push({x,y,slope});
  }
  return path;
}

// Area below a straight blade in a circular pupil. The blade position is
// measured as a fraction of the diameter, not as a fraction of the area.
// Evaluate the smaller segment near an edge to retain precision.
export function pupilFraction(blocked){
  const b=clamp(blocked/100,0,1);
  if(b===.5)return .5;
  const a=2*Math.asin(Math.sqrt(Math.min(b,1-b)));
  const part=(a<.001 ? a**3*(2/3-2*a*a/15) : a-Math.sin(a)*Math.cos(a))/Math.PI;
  return b<=.5 ? 1-part : part;
}

export function opticalState(s){
  const f=s.focal;
  if("focal2" in s){
    const {focal2:g,gap:d}=s;
    const afocalGap=rounded(f+g),atFirst=equal(f,d);
    const offset=atFirst?0:rounded(f-d);
    if(equal(f+g,d))return {kind:"parallel",offset,afocalGap};
    // Incoming ray height y₀, y₂ = y₀(1−d/f₁), slope₂ = −y₀/f₁−y₂/f₂.
    // Use their ratio; the usual intermediate 1/u₂ is singular at d=f₁.
    const imageDistance=atFirst?0:rounded(g*(f-d)/(f+g-d));
    return {kind:atFirst?"plane":imageDistance<0?"virtual":"converge",imageDistance,offset,afocalGap};
  }
  const u=s.objectDistance,transmission=rounded(100*pupilFraction(s.blocked));
  if(s.blocked>=100)return {kind:"covered",transmission:0,...(u>f&&!equal(u,f)&&{illumination:0})};
  if(equal(u,f))return {kind:"focus",transmission};
  return {kind:u>f?"real":"virtual",transmission,imageDistance:rounded(f*u/(u-f)),
    magnification:rounded(-f/(u-f)),...(u>f&&{illumination:transmission})};
}

export function opticalBenchReadings(s){
  if(!Number.isFinite(s?.focal)||s.focal<=0)return {};
  if("focal2" in s){
    if(!(Number.isFinite(s.focal2)&&s.focal2>0&&Number.isFinite(s.gap)&&s.gap>0))return {};
  }else if(!(Number.isFinite(s.objectDistance)&&s.objectDistance>0&&Number.isFinite(s.blocked)&&s.blocked>=0&&s.blocked<=100))return {};
  const {kind,...measurements}=opticalState(s);
  // Persist exactly the precision used by the observation service, including
  // distances very near the focal plane that can exceed 10⁵ cm.
  return Object.fromEntries(Object.entries(measurements).map(([key,value])=>
    [key,Math.abs(value)<1e-12?0:Number(value.toPrecision(12))]));
}

export function benchPreset(key,s){
  const f=s.focal,g=s.focal2;
  if(key==="converge")return {gap:rounded(.6*f)};
  if(key==="plane")return {gap:f};
  if(key==="virtual")return {gap:rounded(f+.5*g)};
  if(key==="parallel")return {gap:rounded(f+g)};
  if(key==="far")return {gap:rounded(f+2*g)};
  if(key==="open")return {blocked:0};
  if(key==="half")return {blocked:50};
  if(key==="cover")return {blocked:100};
  if(key==="focus")return {objectDistance:f,blocked:50};
  if(key==="inside")return {objectDistance:rounded(.55*f),blocked:50};
  return {};
}

export function benchLimits(defaults){
  const f=defaults.focal;
  const focal=[rounded(.75*f),rounded(1.25*f)];
  if("focal2" in defaults){
    const g=defaults.focal2;
    return {focal,focal2:[rounded(.75*g),rounded(1.25*g)],
      gap:[rounded(.16*f),rounded(Math.max(defaults.gap,1.25*(f+2*g)))]};
  }
  return {focal,objectDistance:[rounded(.25*f),rounded(Math.max(3.5*f,defaults.objectDistance))],blocked:[0,100]};
}

export function benchGeometry(w,h,s,defaults){
  const pair="gap" in s;
  const body=h-(pair?116:107),cy=body*.49,rail=body-25;
  const radius=(rail-cy)*.8;
  const limits=benchLimits(defaults);
  if(pair){
    const lensX=Math.max(35,.135*w),limit=Math.max(limits.gap[1]+defaults.focal2*1.32,defaults.focal+defaults.focal2*4.25);
    const sx=(w-lensX-15)/limit;
    // A fixed collimated source must not shrink while dragging lens two.
    const spread=Math.max(1.8,limits.gap[1]/s.focal-1);
    const beam=.03*Math.min(s.focal,s.focal2/(1+spread));
    const sy=.86*radius/spread/beam;
    return {pair,cy,body,rail,radius,lensX,sx,sy,beam,
      second:lensX+s.gap*sx,focus:lensX+s.focal*sx,common:lensX+(s.focal+s.focal2)*sx,
      chart:{left:16,right:w-14,mid:body+61,amplitude:31,max:limits.gap[1]}};
  }
  const lensX=w*.501,sx=(lensX-17)/limits.objectDistance[1],pupil=.018*s.focal;
  const maskX=w/6,maskY=body+43,maskR=Math.min(33,w*.096);
  return {pair,cy,body,rail,radius,lensX,sx,sy:radius/pupil,pupil,objectX:lensX-s.objectDistance*sx,
    maskX,maskY,maskR};
}

const ice="#61e1e2",gold="#ffd47e",blue="#88caff",paper="#eff8fa";
function art(c){
  function line(x,y,u,v,color,width=1,dash=[]){
    c.beginPath();c.moveTo(x,y);c.lineTo(u,v);c.strokeStyle=color;c.lineWidth=width;
    c.setLineDash(dash);c.stroke();c.setLineDash([]);
  }
  function text(str,x,y,color=paper,size=12,align="center",weight=570){
    c.fillStyle=color;c.font=weight+" "+size+"px system-ui,sans-serif";
    c.textAlign=align;c.textBaseline="middle";c.fillText(str,x,y);
  }
  function box(x,y,w,h,r,fill,edge){
    c.beginPath();c.roundRect(x,y,w,h,r);c.fillStyle=fill;c.fill();
    if(edge){c.strokeStyle=edge;c.lineWidth=1;c.stroke();}
  }
  function dot(x,y,r,fill,edge){
    c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fillStyle=fill;c.fill();
    if(edge){c.strokeStyle=edge;c.lineWidth=1.4;c.stroke();}
  }
  function fade(x,y,u,v,colors){
    const g=c.createLinearGradient(x,y,u,v);
    colors.forEach((color,i)=>g.addColorStop(i/(colors.length-1),color));
    return g;
  }
  function halo(x,y,r,color){
    const g=c.createRadialGradient(x,y,0,x,y,r);
    g.addColorStop(0,color);g.addColorStop(1,"#ffffff00");dot(x,y,r,g);
  }
  function light(x,y,u,v,color,alpha=1,arrow=false){
    c.save();c.globalAlpha=alpha*.18;line(x,y,u,v,color,4);
    c.globalAlpha=alpha;line(x,y,u,v,color,1.25);
    if(arrow&&Math.hypot(u-x,v-y)>34){
      c.translate(.42*x+.58*u,.42*y+.58*v);c.rotate(Math.atan2(v-y,u-x));
      c.beginPath();c.moveTo(4,0);c.lineTo(-3,-3.2);c.lineTo(-3,3.2);c.closePath();c.fillStyle=color;c.fill();
    }
    c.restore();
  }
  function base(x,y,selected=false){
    box(x-9,y-5,18,10,2,fade(0,y-5,0,y+5,selected?["#83f3dd","#379885","#135f59"]:["#a9bec8","#4d6678","#273d52"]),"#233949");
    dot(x,y,1.9,"#1c394c","#b2ccd3");
  }
  function lens(x,y,r,thick,active=false){
    c.beginPath();c.moveTo(x,y-r);c.bezierCurveTo(x+thick,y-r*.52,x+thick,y+r*.52,x,y+r);
    c.bezierCurveTo(x-thick,y+r*.52,x-thick,y-r*.52,x,y-r);c.closePath();
    c.fillStyle=fade(x-thick,y,x+thick,y,["#48bbd769","#bffcff72","#2383bc50","#7ff7e2ae"]);c.fill();
    c.strokeStyle=active?"#93ffea":"#9ee8ff";c.lineWidth=1.4;c.stroke();
    c.beginPath();c.moveTo(x,y-r*.88);c.quadraticCurveTo(x-.7*thick,y-r*.38,x-.5*thick,y);
    c.strokeStyle="#e9ffffaf";c.lineWidth=1.1;c.stroke();
    line(x,y-r,x,y+r,"#d4fffb64",.85,[3,4]);
    for(const sign of [1,-1])box(x-4,y+sign*r-2.2,8,4.4,1,active?"#96e7cd":"#95aab7");
  }
  return {line,text,box,dot,fade,halo,light,base,lens};
}

function deck(c,w,g,a){
  const {line,box,fade}=a;
  c.fillStyle=fade(0,0,0,g.body,["#102334","#172f43","#112332"]);c.fillRect(0,0,w,g.body);
  for(let x=g.lensX%24;x<w;x+=24)line(x,31,x,g.rail,"#81bbdd0f",1);
  for(let y=g.cy%22+22;y<g.rail;y+=22)line(0,y,w,y,"#c2deee0a",1);
  line(6,g.cy,w-6,g.cy,"#bfd6e5a6",1,[4,5]);
  box(7,g.rail-3,w-14,6,2,fade(0,g.rail-3,0,g.rail+3,["#7b939f","#203e52","#567383"]));
  const size=10**Math.floor(Math.log10(12/g.sx));
  const spacing=[1,2,5,10].find(v=>v*size*g.sx>=5)*size*g.sx;
  for(const side of [-1,1])for(let i=1;i<w/spacing;i++){
    const x=g.lensX+side*i*spacing;
    if(x>=9&&x<=w-9)line(x,g.rail-3,x,g.rail-(i%5?6:9),"#88a4b3",1);
  }
  const height=g.cy+g.radius;
  for(const x of g.pair?[g.lensX,g.second]:[g.lensX]){
    line(x,height,x,g.rail,"#6593a7",4);
    line(x+.75,height,x+.75,g.rail,"#e5e8d664",1);
  }
}

function candle(c,a,x,y,height,brightness=1,virtual=false){
  if(!(brightness>0)||Math.abs(height)<1)return;
  c.save();c.translate(x,y);
  if(height<0)c.rotate(Math.PI);
  const h=Math.abs(height),w=h*.214;
  // The gauge is linear irradiance. The screen icon uses display contrast
  // compensation and should not be read as a calibrated photometer.
  c.globalAlpha*=brightness**(1/2.2);
  const {box,line,fade,halo}=a;
  if(virtual){
    c.setLineDash([3,2]);
    box(-w/2,-h*.58,w,h*.58,w*.1,"#81cbff69",blue);
    line(0,-h*.58,0,-h*.73,blue,1,[3,2]);
    c.beginPath();c.moveTo(0,-h);
    c.bezierCurveTo(-.045*h,-h*.88,-h*.19,-h*.67,0,-h*.66);
    c.bezierCurveTo(h*.13,-h*.68,h*.08,-h*.9,0,-h);c.closePath();
    c.fillStyle="#8de1ff91";c.fill();c.strokeStyle=blue;c.lineWidth=1;c.stroke();
    c.restore();return;
  }
  halo(0,-h*.84,h*.48,"#ffa42569");
  box(-w/2,-h*.61,w,h*.61,w*.12,fade(-w*.5,0,w*.5,0,["#5d827e","#e5f5e3","#9fc7bc","#608d88"]));
  box(-w/2,-h*.61,w,h*.09,w*.13,"#fff8de");
  line(0,-h*.61,0,-h*.78,"#815732",1.5);
  c.beginPath();c.moveTo(0,-h);
  c.bezierCurveTo(-.045*h,-h*.88,-h*.19,-h*.67,0,-h*.66);
  c.bezierCurveTo(h*.13,-h*.68,h*.08,-h*.9,0,-h);c.closePath();
  c.fillStyle=fade(0,-h*.66,0,-h,["#fa761b","#ffce4d","#fff9d6"]);c.fill();
  c.beginPath();c.ellipse(0,-.769*h,.036*h,.083*h,0,0,Math.PI*2);
  c.fillStyle="#fff9ce";c.fill();
  c.restore();
}

function grip(a,x,y,w){
  a.box(x-w/2,y-5,w,10,5,"#cfede6","#bdf7eb");
  for(const dx of [-4,0,4])a.line(x+dx,y-2,x+dx,y+2,"#2c726f",1.2);
}

function apertureTray(c,a,w,g,s,result,lower){
  const {maskX:x,maskY:y,maskR:r,body}=g;
  const {dot,text,box,line,fade}=a;
  const color="#254853",brightness=result.transmission/100;
  c.fillStyle="#f5f9fa";c.fillRect(0,body,w,107);
  dot(x,y,r+4,"#354c60","#859eae");
  dot(x,y,r,fade(x-r,y-r,x+r,y+r,["#6ebacf","#d9ffff","#6aabc1"]));
  c.save();c.clip();c.fillStyle="#213547";
  const h=2*r*s.blocked/100;
  c.fillRect(x-r,lower?y+r-h:y-r,2*r,h);
  for(let i=0;i<h-2;i+=5)line(x-r,lower?y+r-i:y-r+i,x+r,lower?y+r-i:y-r+i,"#405364",1);
  c.restore();
  const edge=y+(lower?1:-1)*(r-h);
  line(x-r-3,edge,x+r+3,edge,"#e7fff3",1.5);
  grip(a,x,edge,21);
  text("正面 · 拖挡板",x,body+92,color,11.5);
  const focus=equal(s.objectDistance,s.focal),real=s.objectDistance>s.focal&&!focus;
  for(const [at,alpha,label] of [[.5,1,"无遮挡"],[5/6,brightness,"当前"]]){
    const cx=w*at,half=Math.min(w*.133,53);
    box(cx-half,y-32,2*half,64,7,fade(cx-half,y-32,cx+half,y+32,["#405568","#203144","#162637"]),"#7790a1");
    if(alpha===0)text("无光",cx,y,"#bcd3de",11.5);
    else if(real)candle(c,a,cx,y-21,-43,alpha);
    else if(focus)text("无清晰像",cx,y,"#bcd3de",11.5);
    else candle(c,a,cx,y+21,43,alpha,true);
    text(label+(real?"光屏":focus||alpha===0?"":"虚像"),cx,body+92,color,11.5);
  }
}

function apertureDraw(c,w,g,s,result,lower,a){
  const {cy,objectX,lensX:x,rail,pupil:r,sx,sy,radius}=g;
  const {line,text,dot,box,light}=a;
  const u=s.objectDistance,f=s.focal,h=.53*r;
  const edge=(lower?-1:1)*r*(1-2*s.blocked/100);
  const lo=lower?edge:-r,hi=lower?r:edge;
  const screenX=x+sx*result.imageDistance;
  const imHeight=h*sy*result.magnification;
  const visible=screenX>=10&&screenX<=w-10&&cy-imHeight>24&&cy-imHeight<rail-8;
  const virtual=result.kind==="virtual",shadow=result.kind==="covered";
  const kind=shadow?"全遮 · 无光":result.kind==="focus"?"平行出射":virtual?"正立虚像":"倒立实像";
  text("蜡烛 ↔",12,15,paper,12,"left");text("挡板 ↕",x,15,ice,12);
  text(kind+(!visible&&result.imageDistance!==undefined?" · 图外":""),w-12,15,gold,12,"right");
  const shadeY=cy-edge*sy;
  c.save();c.beginPath();c.rect(5,27,w-10,rail-32);c.clip();
  if(visible&&result.kind==="real"){
    const halfWidth=Math.max(6,Math.abs(imHeight)*.17);
    box(screenX-halfWidth,cy-5,2*halfWidth,Math.abs(imHeight)+10,2,"#b6daee15","#abc7d26e");
  }
  for(const [height,color] of [[h,gold],[0,ice]]){
    const samples=shadow?[]:[.055,.35,.65,.945].map(t=>lo+t*(hi-lo));
    if(s.blocked>0){
      const sign=lower?-1:1;
      for(const t of [.23,.73])samples.push(edge+(sign*r-edge)*t);
    }
    for(const [i,target] of samples.entries()){
      const [origin,hit]=paraxialTrace({x:-u,y:height,slope:(target-height)/u},[{x:0,focal:f,min:lo,max:hi,closed:shadow}]);
      const yy=cy-sy*hit.y,sourceY=cy-sy*origin.y;
      const alpha=hit.blocked ? .32 : (i===0||i===3 ? .94 : .37)*(.24+.76*Math.sqrt(result.transmission/100));
      light(objectX,sourceY,x,yy,color,alpha,!hit.blocked&&i===0);
      if(hit.blocked)continue;
      const outX=result.kind==="real"?Math.min(w-6,screenX):w-6;
      const outY=cy-sy*(hit.y+hit.slope*(outX-x)/sx);
      light(x,yy,outX,outY,color,alpha,i===3);
      if(virtual&&(i===0||i===3)){
        const end=Math.max(6,screenX);
        line(x,yy,end,cy-sy*(hit.y+hit.slope*(end-x)/sx),blue,1.3,[4,4]);
      }
    }
  }
  if(visible&&!shadow)candle(c,a,screenX,cy,imHeight,result.transmission/100,virtual);
  c.restore();
  a.lens(x,cy,radius,Math.min(13,w*.029),false);
  const top=lower?shadeY:cy-radius;
  if(s.blocked>0)box(x-11,top,18,2*radius*s.blocked/100,2,a.fade(x-11,0,x+7,0,["#273b47","#637683","#344754"]),"#95adbb");
  grip(a,x,shadeY,25);
  line(objectX,cy+1,objectX,rail,"#637b87",3);a.base(objectX,rail,true);
  candle(c,a,objectX,cy,h*sy);a.base(x,rail);
  for(const side of [-1,1]){
    const px=x+side*sx*f;
    if(Math.abs(px-objectX)>6)dot(px,cy,2.7,"#bbeedc","#12364c");
    text(side<0?"F":"F′",px,rail+13,"#dceef9",11.5);
  }
  apertureTray(c,a,w,g,s,result,lower);
}

function pairChart(c,a,w,g,s,result){
  const {left,right,mid,amplitude,max}=g.chart;
  const {line,text,dot}=a;
  const chartX=d=>left+(right-left)*d/max;
  const {focal:f,focal2:f2}=s;
  const sum=f+f2,plane=chartX(f),parallel=chartX(sum);
  const scale=amplitude/(2.4*f2);
  c.fillStyle="#f8fbfc";c.fillRect(0,g.body,w,116);
  text("像距随镜距变化",left,g.body+14,"#244d58",12,"left");
  text("向右增大镜距 →",right,g.body+14,"#4d6b78",11,"right",500);
  c.fillStyle="#edf5f6";c.fillRect(left,mid-amplitude,right-left,amplitude);
  c.fillStyle="#fcf1e6";c.fillRect(plane,mid,parallel-plane,amplitude);
  line(left,mid,right,mid,"#8ea7ac");
  line(plane,mid-amplitude,plane,mid+amplitude,"#8bb9ab",1.2,[2,3]);
  line(parallel,mid-amplitude,parallel,mid+amplitude,"#a46536",1.5,[3,2]);
  text("0",left*.5,mid,"#59757c",10);
  text("F₁",plane,mid+amplitude+12,"#205751",11);
  text("共焦",parallel,mid+amplitude+12,"#884f2b",11);
  c.save();c.beginPath();c.rect(left,mid-amplitude,right-left,2*amplitude);c.clip();
  // The vertical asymptote separates two branches. Do not interpolate across it.
  for(const [from,to,color] of [[left,plane,"#227566"],[plane,parallel,"#b85626"],[parallel,right,"#227566"]]){
    c.beginPath();
    const count=Math.max(2,Math.ceil(to-from));
    for(let i=0;i<=count;i++){
      const px=from+(to-from)*i/count;
      const gap=max*(px-left)/(right-left);
      const value=opticalState({focal:f,focal2:f2,gap}).imageDistance;
      if(value!==undefined)c.lineTo(px,mid-clamp(value*scale,-amplitude-30,amplitude+30));
    }
    c.lineWidth=2;c.strokeStyle=color;c.stroke();
  }
  c.restore();
  const x=chartX(s.gap),y=mid-result.imageDistance*scale;
  line(x,mid-amplitude,x,mid+amplitude,"#183f51",1.3);
  if(result.kind==="parallel"){
    for(const sign of [-1,1])dot(x,mid+sign*amplitude,3.5,"white","#b3562c");
  }else if(Math.abs(mid-y)>amplitude){
    const sign=Math.sign(y-mid),end=mid+sign*amplitude;
    line(x-4,end-sign*4,x,end,"#143948",2);line(x+4,end-sign*4,x,end,"#143948",2);
  }else dot(x,y,5,"#154d5b","#fff");
}

function pairDraw(c,w,g,s,result,a){
  const {cy,rail,lensX:x,second:x2,radius:r,sx,sy,beam,focus,common}=g;
  const {line,text,light,dot}=a;
  const {focal:f,focal2:f2,gap:d}=s;
  const x3=x2+result.imageDistance*sx;
  const diverges=result.kind==="virtual";
  const visible=Number.isFinite(x3)&&x3>=7&&x3<=w-7;
  const label={plane:"镜面交叉",parallel:"平行出射",converge:"会聚",virtual:"发散"}[result.kind];
  text("轴向平行光",11,15,paper,12,"left");
  text(label+(!visible&&result.kind!=="parallel"?" · 交点在图外":""),w-11,15,gold,12,"right");
  text(w>=360?"拖动第二片 ↔":"镜二 ↔",w*.5,15,ice,12);
  c.save();c.beginPath();c.rect(5,26,w-10,rail-32);c.clip();
  line(focus,cy-r,focus,rail-7,"#ffc471b3",1,[3,4]);
  line(common,cy-r,common,rail-7,"#94dbfa9c",1,[3,4]);
  for(let i=-3;i<=3;i++){
    const color=i===0?"#fffde3":i>0?gold:ice;
    const alpha=i===0 ? .45 : Math.abs(i)===3 ? .97 : .64;
    const [entry,first,second]=paraxialTrace({x:-x/sx,y:i*beam/3,slope:0},[{x:0,focal:f},{x:d,focal:f2}]);
    const y=cy-first.y*sy,y2=cy-second.y*sy;
    const outer=Math.abs(i)===3;
    light(entry.x*sx+x,y,x,y,color,alpha,outer);
    light(x,y,x2,y2,color,alpha,outer);
    const slope=second.slope*sy/sx;
    light(x2,y2,w-4,y2-slope*(w-4-x2),color,alpha,outer);
    if(diverges&&outer){
      const end=Math.max(x3,5);
      line(x2,y2,end,y2-slope*(end-x2),blue,1.6,[4,3]);
    }
  }
  c.restore();
  const thickness=Math.min(13,w*.026,(x2-x)*.54);
  a.lens(x,cy,r,thickness);a.lens(x2,cy,r,thickness,true);
  if(d>f){a.halo(focus,cy,9,"#ffe4b1bd");dot(focus,cy,2.6,"#fff7d8");}
  if(visible){
    if(!diverges)a.halo(x3,cy,13,"#ffefa3a6");
    dot(x3,cy,4,diverges?"#153044":"#fff3aa",diverges?blue:gold);
  }
  a.base(x,rail);a.base(x2,rail,true);
  grip(a,x2,cy-r-3,23);
  text("L₁",x-9,rail+13,paper,11);
  text("L₂",x2+8,rail+13,ice,11);
  const distanceText=benchDistanceLabel(s)+" cm";
  if(x2-x>=c.measureText(distanceText).width+5)text(distanceText,(x2+x)/2,rail+13,paper,11);
  pairChart(c,a,w,g,s,result);
}

const styleText=`
[data-kind=opticalBench] .stage{min-height:0;padding:0;gap:0;overflow:hidden;background:#f5f9fa}
[data-kind=opticalBench] .stage canvas{height:clamp(338px,min(70vw,54vh),475px);cursor:grab;touch-action:none}
[data-kind=opticalBench] .stage canvas:active{cursor:grabbing}
[data-kind=opticalBench] .status{font-size:13px;min-height:3.15em;line-height:1.5}
[data-kind=opticalBench] .metrics{grid-template-columns:repeat(3,minmax(0,1fr))}
[data-kind=opticalBench] .measure strong{font-variant-numeric:tabular-nums;letter-spacing:-.02em}
[data-kind=opticalBench] .measure:nth-child(4){display:none}
[data-kind=opticalBench] .bench-note{font-size:11.5px;color:#4f686e;margin:0}
[data-kind=opticalBench] .toolbar{gap:5px}
[data-kind=opticalBench] .toolbar button{padding-inline:9px}
@media(max-width:535px){
  [data-kind=opticalBench] .toolbar button{font-size:12px;padding:5px 7px;min-height:32px}
  [data-kind=opticalBench] .measure{padding-inline:5px}
  [data-kind=opticalBench] .measure strong{font-size:14px}
  [data-kind=opticalBench] .controls{grid-template-columns:repeat(2,minmax(0,1fr))}
}
`;

function caption(s,r){
  if("gap" in s){
    if(r.kind==="parallel")return "两镜共焦。出射光平行，没有有限交点。向左右拖一拖第二片，对照曲线的两支。";
    if(r.kind==="plane")return "光在第二片的光心交叉，交点距镜二为 0。通过光心的光线方向不变，穿出后发散。";
    const side=r.kind==="virtual"?"左":"右";
    const near=Math.abs(r.imageDistance)>15*r.afocalGap?"镜距接近共焦值，出射光几乎平行。":"";
    return near+(r.kind==="virtual"?"出射光发散。蓝色虚线反向延长，在":"出射光会聚在")+
      "第二片"+side+"侧 "+fmt(Math.abs(r.imageDistance))+" cm。"+
      (r.kind==="virtual"?"这里没有真实光点。":s.gap>s.focal?"先经过第一焦点，再重新会聚。":"交点比第一焦点更靠前。");
  }
  if(r.kind==="covered")return "挡板完全盖住通光口，没有光能穿过。向回拖动挡板，再看光屏。";
  if(r.kind==="focus")return "蜡烛在前焦面上。每个物点发出的光通过透镜后各自平行，光屏接不到清晰像。";
  if(r.kind==="virtual")return "蓝色虚线沿出射光反向延伸，形成正立虚像，光屏接不到。拖回焦点外再比较照度。";
  return (s.blocked>0?"两束光各自相交，整支蜡烛仍能成像。":"无遮挡，光屏接到完整的倒立实像。")+
    "同一物距下，像面照度约为无遮挡时的 "+fmt(r.illumination)+"%。";
}

export function opticalBench(lab){
  const {state,stage,scene,set,button,control}=lab;
  const pair=scene.input.mode==="pair",lower=scene.input.lower;
  const style=document.createElement("style"),plate=document.createElement("div"),note=document.createElement("p");
  style.textContent=styleText;stage.append(style,plate);
  note.className="bench-note";
  note.textContent=pair?"横向拖动第二片透镜或曲线。金色虚线标第一焦点，浅蓝色虚线标共焦位置。按共轴薄透镜计算，镜片口径足够大，纵向放大示意。":
    "上下拖挡板，左右拖蜡烛。预览放大显示同一物距的像，明暗只作示意。照度按圆形通光面积估算，忽略衍射、像差和渐晕。";
  stage.closest("main").append(note);
  const limits=benchLimits(scene.defaults);
  const draw=lab.canvasView(plate,(c,w,h,{s,r})=>{
    if(w<125||h<160)return;
    const g=benchGeometry(w,h,s,scene.defaults),a=art(c);
    c.save();c.lineCap=c.lineJoin="round";
    deck(c,w,g,a);
    if(pair)pairDraw(c,w,g,s,r,a);else apertureDraw(c,w,g,s,r,lower,a);
    c.restore();
  });
  const canvas=plate.querySelector("canvas");
  canvas.tabIndex=0;
  canvas.setAttribute("aria-label",pair?"双透镜光具座。拖动第二片或按左右键改变镜距。":"挡板与蜡烛。按上下键移动挡板，左右键改变物距。");
  const legend=pair?[["converge","会聚"],["plane","焦平面"],["virtual","虚交点"],["parallel","平行"],["far","再会聚"]]:
    [["open","全开"],["half","半遮"],["cover","全遮"],["focus","焦点"],["inside","焦内"]];
  const field=pair?"gap":"blocked",playLabel=pair?"扫镜距":"移挡板";
  let frame=0,grab=null,reported=0;
  function stop(){
    const active=frame||grab;
    cancelAnimationFrame(frame);frame=0;grab=null;
    play.textContent=playLabel;if(active)set({});
  }
  function preset(key){
    stop();set(benchPreset(key,state));
  }
  const play=button(playLabel,()=>{
    if(frame){stop();return;}
    if(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches){
      const index=legend.findIndex(([key])=>Object.entries(benchPreset(key,state)).every(([k,x])=>state[k]===x));
      preset(legend[(index+1)%(pair?5:3)][0]);return;
    }
    stop();play.textContent="暂停";
    const points=(pair?legend.map(([key])=>benchPreset(key,state).gap):[0,25,50,100,50]);
    const travel=1.6,hold=1.05;
    let last=0,elapsed=0,reportedStop=-1;
    function tick(now){
      if(last)elapsed+=Math.min(.07,(now-last)/1000);
      last=now;
      const i=Math.min(points.length-1,Math.floor(elapsed/(travel+hold)));
      const u=clamp((elapsed-i*(travel+hold)-hold)/travel,0,1);
      const value=rounded(points[i]+((points[i+1]??points[i])-points[i])*u*u*(3-2*u));
      // A late frame can round to the stop before the hold begins. Emit
      // each exact stop once even if the previous repaint already matched.
      const reachedStop=i!==reportedStop;
      if(reachedStop||value!==state[field]){
        const send=reachedStop||now-reported>135;
        if(reachedStop)reportedStop=i;
        if(send)reported=now;
        set({[field]:value},send);
      }
      if(i===points.length-1)stop();else frame=requestAnimationFrame(tick);
    }
    frame=requestAnimationFrame(tick);
  },true);
  const choices=legend.map(([key,label])=>[key,button(label,()=>preset(key))]);
  const add=(key,label,unit)=>control(key,label,...limits[key],key==="blocked" ? .1 : Math.max(1e-5,10**(Math.floor(Math.log10(limits[key][1]))-3)),unit);
  if(pair){
    add("gap","镜距 d"," cm");add("focal","焦距 f₁"," cm");add("focal2","焦距 f₂"," cm");
  }else{
    add("blocked","遮挡直径","%");add("objectDistance","物距 u"," cm");add("focal","焦距 f"," cm");
  }
  const distanceReadout=stage.closest("main").querySelectorAll(".controls output")[pair?0:1];
  function move(e,begin=false){
    const b=canvas.getBoundingClientRect(),x=e.clientX-b.left,y=e.clientY-b.top;
    const g=benchGeometry(b.width,b.height,state,scene.defaults);
    if(begin){
      const handle=g.cy+(lower?1:-1)*g.radius*(1-state.blocked/50);
      let key,perPixel,pointer;
      if(pair){
        if(y>=g.body+21){key="gap";perPixel=g.chart.max/(g.chart.right-g.chart.left);pointer=x-g.chart.left;}
        else if(Math.abs(x-g.second)<24){key="gap";perPixel=1/g.sx;}
      }else if(y>=g.body&&Math.hypot(x-g.maskX,y-g.maskY)<g.maskR+12){
        key="blocked";perPixel=(lower?-1:1)*50/g.maskR;
        if(Math.abs(g.maskY+(state.blocked-50)/perPixel-y)>9)pointer=y-g.maskY;
      }else if(Math.abs(x-g.lensX)<21&&Math.abs(y-g.cy)<g.radius+17){
        key="blocked";perPixel=(lower?-1:1)*50/g.radius;
        if(Math.abs(y-handle)>9)pointer=y-g.cy;
      }else if(Math.abs(x-g.objectX)<18&&y>=g.cy-g.radius&&y<=g.rail+13){
        key="objectDistance";perPixel=-1/g.sx;
      }
      if(!key)return;
      stop();canvas.setPointerCapture(e.pointerId);
      const at=key==="blocked"?y:x;
      grab={id:e.pointerId,key,perPixel,at,value:pointer===undefined?state[key]:pointer*perPixel+(key==="blocked"?50:0)};
      if(pointer===undefined)return;
    }
    if(grab?.id!==e.pointerId)return;
    const {key,perPixel,at,value}=grab;
    const n=value+((key==="blocked"?y:x)-at)*perPixel;
    const snap=(key==="blocked"?[0,50,100]:key==="gap"?[state.focal,state.focal+state.focal2]:[state.focal,2*state.focal])
      .find(k=>Math.abs((n-k)/perPixel)<3.8);
    const now=performance.now(),send=now-reported>90;
    if(send)reported=now;
    set({[key]:rounded(clamp(snap??Number(n.toPrecision(4)),...limits[key]))},send);
  }
  canvas.onpointerdown=e=>{if(e.isPrimary&&e.button===0)move(e,true);};
  canvas.onpointermove=e=>{if(grab)move(e);};
  canvas.onpointerup=canvas.onlostpointercapture=canvas.onpointercancel=e=>{if(grab?.id===e.pointerId)stop();};
  canvas.onkeydown=e=>{
    const vertical=e.key==="ArrowDown"||e.key==="ArrowUp";
    if((vertical&&pair)||(!vertical&&e.key!=="ArrowLeft"&&e.key!=="ArrowRight"))return;
    e.preventDefault();stop();
    const key=vertical?"blocked":pair?"gap":"objectDistance";
    const step=vertical?(lower?-1:1)*2:(pair?1:-1)*scene.defaults.focal/50;
    set({[key]:rounded(clamp(state[key]+(e.key==="ArrowDown"||e.key==="ArrowRight"?1:-1)*step,...limits[key]))});
  };
  return {
    stop,
    cues:{initial:()=>({...scene.defaults}),...Object.fromEntries(legend.map(([key])=>[key,()=>({...scene.defaults,...benchPreset(key,scene.defaults)})]))},
    render(s){
      const r=opticalState(s),text=caption(s,r);
      if(lab.status.textContent!==text)lab.status.textContent=text;
      const label=benchDistanceLabel(s)+" cm";
      if(distanceReadout&&distanceReadout.textContent!==label)distanceReadout.textContent=label;
      draw({s,r});
      for(const [key,item] of choices){
        const active=Object.entries(benchPreset(key,s)).every(([k,v])=>equal(v,s[k]));
        if(item.getAttribute("aria-pressed")!==String(active))item.setAttribute("aria-pressed",String(active));
      }
      return opticalBenchReadings(s);
    }
  };
}
