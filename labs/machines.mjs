import { readingText } from "./reading-text.mjs";
import { dragOnCanvas } from "./experiments.mjs";
import { clamp } from "./models.mjs";

// An ideal pump has a delivery stroke and an unloaded return. During the
// return the inlet opens; the outlet closes and the chair stays where it is.
export function pumpPhase(strokes,progress){
  const t=clamp(progress,0,100)/100*(strokes-.28);
  const whole=Math.floor(t),phase=t-whole;
  const down=phase<=.72+1e-10;
  const portion=down?Math.min(1,phase/.72):1;
  return {down,whole,delivered:whole+portion,compression:down?portion:(1-phase)/.28};
}

export function machineReading(input,state){
  const {machine}=input,{progress}=state;
  const r=progress/100;
  let advantage,inputTravel;
  if(machine==="lever"){
    advantage=state.armIn/state.armOut;
    // Tangential contact forces: a single arm sweeps an arc of radius r.
    inputTravel=state.armIn*input.turn*r;
  }else if(machine==="pulley"){
    advantage=state.supports;
    inputTravel=state.lift*advantage*r;
  }else{
    advantage=state.areaOut/state.areaIn;
    inputTravel=state.stroke*pumpPhase(state.strokes,progress).delivered;
  }
  const outputForce=state.loadForce??state.appliedForce*advantage;
  const effort=state.appliedForce??outputForce/advantage;
  const outputTravel=inputTravel/advantage;
  // When the free end points up it also shares the moving sheave's rise.
  const lastChange=inputTravel-(advantage===3?outputTravel:0);
  const totalChange=lastChange-2*outputTravel;
  return {effort,outputForce,advantage,inputTravel,outputTravel,
    inputWork:effort*inputTravel/100,outputWork:outputForce*outputTravel/100,
    ...(input.compound&&{firstChange:-outputTravel,secondChange:-outputTravel,lastChange,
      ropeChange:Math.abs(totalChange)<1e-9?0:totalChange}),
    ...(machine==="hydraulic"&&{pressure:10*effort/state.areaIn,fluid:state.areaIn*inputTravel})};
}

// Two vertical reeving paths. The upper sheave's diameter equals the lower
// radius: in the 3-part arrangement the dead end is directly over the hook.
// Both use the same scale so switching preserves the load's elevation.
export function tackleGeometry(width,height,supports,progress){
  const three=supports===3,top=53;
  const radius=Math.min(width*.128,height*.112,48),small=radius/2;
  const fixedY=top+small+9,bottom=height-87-radius;
  const gripClearance=38;
  const rise=Math.max(1,Math.min((bottom-gripClearance-top)/3,(height-64-gripClearance-fixedY)/2,bottom-radius-33-fixedY));
  const dy=rise*clamp(progress,0,100)/100;
  const cy=bottom-dy,cx=width/2-(three?0:small);
  const mobile={x:cx,y:cy,r:radius,rotation:-(three?2:1)*dy/radius};
  const fixed={x:cx+(three?-small:radius+small),y:fixedY,r:small,rotation:(three?-1:2)*dy/small};
  const tied=three?cy-radius-9:top;
  const initialHand=three?bottom-gripClearance:fixedY+gripClearance;
  const hand=initialHand+(three?-3:2)*dy;
  const legs=three?[
    [cx,tied,fixedY],[cx-radius,fixedY,cy],[cx+radius,cy,hand]
  ]:[
    [cx-radius,tied,cy],[cx+radius,cy,fixedY],[cx+2*radius,fixedY,hand]
  ];
  // Store arcs as wheel, start angle, signed sweep, using canvas angles.
  const pi=Math.PI;
  const arcs=three?[[fixed,0,-pi],[mobile,pi,-pi]]:[[mobile,pi,-pi],[fixed,pi,pi]];
  const straight=legs.map(([,a,b])=>Math.abs(a-b));
  const length=straight.reduce((a,b)=>a+b,0)+pi*(small+radius);
  function locate(distance){
    let rest=clamp(distance,0,length);
    for(let i=0;i<3;i++){
      const [x,y,end]=legs[i];
      if(rest<=straight[i]||i===2)return [x,y+Math.sign(end-y)*rest];
      rest-=straight[i];
      const [wheel,start,sweep]=arcs[i],arc=Math.abs(sweep)*wheel.r;
      if(rest<=arc){
        const angle=start+sweep*rest/arc;
        return [wheel.x+wheel.r*Math.cos(angle),wheel.y+wheel.r*Math.sin(angle)];
      }
      rest-=arc;
    }
  }
  return {cx,cy,mobile,fixed,top,tied,hand,initialHand,handX:legs[2][0],loadY:cy+radius+9,
    rise,dy,length,legs,arcs,straight,locate};
}

// Material coordinates on an inextensible rope. Positive screen y points down.
// With a moving wheel, its left tangency point slides along stationary rope.
export function pulleyGeometry(width,height,supports,progress){
  const r=clamp(progress/100,0,1),movable=supports===2;
  const top=51,cx=width/2,radius=Math.min(width*.102,height*.098,33);
  const left=cx-radius,right=cx+radius;
  const bottom=height-86-radius;
  const rise=movable?(bottom-top-radius-52)/2:bottom-top-radius-38;
  const cy=movable?bottom-rise*r:top+radius+10;
  const loadY=movable?cy+radius+9:bottom+radius-11-rise*r;
  const tied=movable?top:loadY;
  const hand=movable?bottom-radius-18-2*rise*r:cy+24+rise*r;
  const s1=movable?cy-tied:tied-cy;
  const mid=Math.PI*radius;
  const s2=movable?cy-hand:hand-cy;
  const length=s1+mid+s2;
  const sign=movable?1:-1;
  function locate(s){
    if(s<=s1)return [left,tied+sign*s];
    if(s<=s1+mid){
      const phi=(s-s1)/radius;
      return [cx-radius*Math.cos(phi),cy+sign*radius*Math.sin(phi)];
    }
    return [right,cy-sign*(s-s1-mid)];
  }
  return {cx,cy,top,left,right,radius,loadY,tied,hand,rise,length,s1,s2,locate,rotation:-sign*rise*r/radius};
}

const ink="#193c40",gray="#557276",teal="#087c6d",blue="#396995",amber="#b95d20",pale="#deebe9";
const fmt = readingText;
const compact=n=>String(Number(n.toPrecision(4)));
const tau=Math.PI*2;
function painter(ctx,w,h){
  const c=ctx;
  c.fillStyle="white";c.fillRect(0,0,w,h);c.lineCap="round";c.lineJoin="round";
  function label(value,x,y,color=gray,align="left",size=12,limit=w){
    c.textBaseline="middle";c.textAlign=align;c.fillStyle=color;
    c.font="550 "+size+"px system-ui, sans-serif";
    c.fillText(value,x,y,Math.max(1,limit));
  }
  function stroke(color,width=1,dash=[]){
    c.lineWidth=width;c.strokeStyle=color;c.setLineDash(dash);c.stroke();c.setLineDash([]);
  }
  function line(x,y,u,v,color=gray,thickness=1,dash=[]){
    c.beginPath();c.moveTo(x,y);c.lineTo(u,v);stroke(color,thickness,dash);
  }
  function ball(x,y,r,fill,edge,thickness=1){
    c.beginPath();c.arc(x,y,r,0,tau);c.fillStyle=fill;c.fill();
    if(edge)stroke(edge,thickness);
  }
  function box(x,y,a,b,r,fill,edge){
    c.beginPath();c.roundRect(x,y,a,b,r);c.fillStyle=fill;c.fill();if(edge)stroke(edge);
  }
  function gradient(x,y,u,v,colors){
    const g=c.createLinearGradient(x,y,u,v);
    colors.forEach((color,i)=>g.addColorStop(i/(colors.length-1),color));
    return g;
  }
  const steel=(x,y,u,v)=>gradient(x,y,u,v,["#526d74","#b6cacc","#f6fafa","#a4bec0","#4f6c72"]);
  function arrow(x,y,a,b,color,width=2){
    const length=Math.hypot(a,b);if(length<1)return;
    c.save();c.translate(x,y);c.rotate(Math.atan2(b,a));line(0,0,length-2,0,color,width);
    const r=Math.min(length*.48,7);
    c.beginPath();c.moveTo(length,0);c.lineTo(length-r,r*.58);c.lineTo(length-r,-r*.58);c.closePath();
    c.fillStyle=color;c.fill();c.restore();
  }
  function handle(x,y,color){
    ball(x,y,10,"white",color,1.5);ball(x,y,6,color);
    line(x-2,y-3,x-2,y+3,"#fff",1);line(x+2,y-3,x+2,y+3,"#fff",1);
  }
  return {c,w,h,line,label,stroke,ball,box,gradient,steel,arrow,handle};
}

function captions(p,m,names){
  const {w,label,line}=p,small=w<340,half=w/2;
  const left=names[0]+"  "+compact(m.effort)+" N",right=names[1]+"  "+compact(m.outputForce)+" N";
  label(left,12,18,teal,"left",small?11:13,half-16);
  label(right,w-12,18,amber,"right",small?11:13,half-16);
  line(12,34,w-12,34,pale);
}
function footer(p,m,names){
  const {w,h,line,label,box}=p,half=w/2,small=w<350;
  line(12,h-38,w-12,h-38,pale);
  label(names[0]+" "+compact(m.inputTravel)+" cm",10,h-19,teal,"left",small?11:12,half-12);
  label(names[1]+" "+compact(m.outputTravel)+" cm",w-10,h-19,amber,"right",small?11:12,half-12);
  if(w>=448){
    box(half-44,h-31,88,24,12,"#edf6f3");
    label("力比 "+compact(m.advantage),half,h-19,ink,"center",11,79);
  }
}

function leverFrame(w,h,state){
  const plierSpan=Math.min(w-56,(h-195)/Math.sin(.27)*.63);
  const left=(w-plierSpan)/2,right=w-left;
  const scale=plierSpan/(state.armIn+state.armOut);
  return {left,right,scale,pivot:left+scale*state.armIn,mid:h/2+2};
}
function lever(p,m,s,input){
  const {w,h,c,label,line,ball,box,handle,stroke,steel,gradient,arrow}=p;
  const {left,right,scale,pivot,mid}=leverFrame(w,h,s);
  const pliers=input.pliers,reach=s.progress/100;
  const a=pliers?.27-input.turn*reach:-input.turn*reach;
  const r=s.armIn*scale,b=s.armOut*scale;
  const cx=Math.cos(a),sy=Math.sin(a),leftTip=pivot-cx*r,rightTip=pivot+cx*b;
  captions(p,m,pliers?["握力","单侧夹力"]:["动力","阻力"]);
  const split=w/2;
  const nameA=pliers?"手柄":"动力臂",nameB=pliers?"钳口":"阻力臂";
  label(nameA+" "+compact(s.armIn)+" cm",13,52,teal,"left",12,split-18);
  label(nameB+" "+compact(s.armOut)+" cm",w-13,52,amber,"right",12,split-18);
  line(left,72,pivot,72,teal,2);line(pivot,72,right,72,amber,2);
  for(const [x,color] of [[left,teal],[right,amber],[pivot,ink]])line(x,67,x,77,color,1.5);
  line(pivot,77,pivot,mid-14,"#90a3a3",1,[3,4]);
  const arrowLength=clamp((mid-82)-Math.abs(r*sy)-13,14,32);
  if(pliers){
    const inset=Math.min(b*.15,10),gap=Math.abs(b*sy);
    box(rightTip-inset,mid-gap,2*inset,2*gap,Math.min(3,gap),gradient(0,mid-gap,0,mid+gap,["#df9044","#ffce8e","#d47a2c"]),"#af6525");
    // Each beam is rigid. Forces at both tips are tangent to the arcs.
    for(const sign of [-1,1]){
      c.save();c.translate(pivot,mid);
      c.rotate(a*sign);c.scale(1,sign);
      const collar=Math.min(.48*r,34);
      const thick=clamp(r*.08,5,10);
      line(-r,0,b,0,"#526963",Math.min(9,thick)+2);
      line(-r,0,b,0,steel(0,-4,0,5),Math.min(9,thick));
      // Curved padded grip and a forged jaw with fine teeth.
      c.beginPath();c.moveTo(-collar,0);
      c.bezierCurveTo(-.48*r,-thick*.4,-r*.67,-thick*1.6,-r,0);
      stroke("#115f59",2*thick);
      stroke(gradient(0,-thick*1.9,0,thick,["#0c655e","#39a194","#168174","#065a52"]),2*thick-2);
      c.beginPath();c.moveTo(-collar,-thick*.42);
      c.bezierCurveTo(-.5*r,-thick*.95,-r*.7,-thick*2,-r,-thick*.5);
      stroke("#79b8ae",1.1);
      c.beginPath();c.moveTo(2,-4);
      c.quadraticCurveTo(.53*b,2,b,0);
      c.lineTo(b,Math.min(13,.27*b));
      c.quadraticCurveTo(.5*b,Math.min(23,b*.42),1,5);c.closePath();
      c.fillStyle=steel(0,-1,0,17);c.fill();stroke("#577579",1.1);
      for(let j=0;j<4;j++){
        const u=b*(.65+.085*j);line(u,2,u-1,5,"#70888c",.9);
      }
      arrow(-r,-thick-3-arrowLength,0,arrowLength,teal,2.4);
      arrow(b,17+clamp(mid-112-gap,12,28),0,-clamp(mid-112-gap,12,28),amber,2.4);
      c.restore();
    }
    ball(pivot,mid,14,steel(pivot-12,mid-13,pivot+12,mid+13),"#445e63",1.4);
    handle(pivot,mid,ink);
    // Outside markers show where each handle started the stroke.
    for(const sign of [-1,1]){
      const from=mid+sign*Math.sin(.27)*r;
      const to=mid+sign*sy*r;
      if(Math.abs(to-from)>8)line(leftTip-14,from,leftTip-14,to,teal,1.4,[3,3]);
    }
  }else{
    const foot=mid+54;
    c.beginPath();c.moveTo(pivot,mid);c.lineTo(pivot-25,foot);c.lineTo(pivot+25,foot);c.closePath();
    c.fillStyle="#dce8e7";c.fill();stroke("#537877",1.2);
    line(pivot-33,foot,pivot+33,foot,gray,2);
    for(let i=-28;i<32;i+=7)line(pivot+i,foot+2,pivot+i-4,foot+8,"#9eb8b5");
    c.save();c.translate(pivot,mid);c.rotate(a);
    box(-r,-6,r+b,12,4,steel(0,-6,0,6),"#496668");
    line(-r+1,-6,0,-6,teal,3);line(0,-6,b,-6,amber,3);
    arrow(-r,-46,0,35,teal,2.5);arrow(b,-46,0,35,amber,2.5);
    c.restore();
    ball(leftTip,mid-sy*r,4,teal,"white");ball(rightTip,mid+sy*b,4,amber,"white");
    handle(pivot,mid,ink);
  }
  const canMove=left+8<pivot&&pivot<right-8;
  if(canMove){
    const y=pliers?mid+27:mid-28;
    if(!pliers||Math.min(r,b)>90)label("支点",pivot,y,ink,"center",11);
  }
  label(pliers?"两柄相向夹合 · 以下读数按单侧计算":"箭头表示作用在杆上的力 · 方向与杆垂直",w/2,h-54,gray,"center",11,w-20);
  footer(p,m,pliers?["手柄弧长","钳口弧长"]:["动力端弧长","阻力端弧长"]);
}

function sheave(p,{x:cx,y:cy,r,rotation}){
  const {c,ball,line,steel}=p;
  const disk=c.createRadialGradient(cx-.38*r,cy-.32*r,1,cx,cy,r);
  disk.addColorStop(0,"#fbfefe");disk.addColorStop(.6,"#e7f1f1");disk.addColorStop(.88,"#9db9ba");disk.addColorStop(1,"#44676b");
  ball(cx,cy,r-1,disk,"#435f63",1.3);ball(cx,cy,r*.69,"#fff9","#96b3b3");
  for(let i=0;i<5;i++){
    const a=tau*i/5+rotation,x=cx+r*.7*Math.cos(a),y=cy+r*.7*Math.sin(a);
    line(cx,cy,x,y,i===0?teal:"#8da7a9",Math.min(3.8,r*.13));
  }
  ball(cx,cy,6,steel(cx-3,cy-5,cx+3,cy+4),"#4f6969");ball(cx,cy,2,teal);
}

function loadAndGrip(p,hook,loadY,right,hand){
  const {w,line,box,gradient,label}=p;
  const bw=clamp(w*.107,32,57);
  box(hook-bw/2,loadY,bw,31,5,gradient(hook-bw/2,0,hook+bw/2,0,["#985021","#ce7639","#b55e26"]),"#965020");
  line(hook-bw/2+4,loadY+3,hook+bw/2-4,loadY+3,"#f1c09b",1.3);
  label("G",hook,loadY+16,"white","center",14);
  box(right-13,hand-5,26,10,4,teal,"#106157");
  for(let i=-4;i<=4;i+=4)line(right+i,hand-2,right+i,hand+2,"#b2ddd4",1);
  return bw;
}

function tackle(p,m,s){
  const {w,h,c,steel,line,box,stroke,ball,label,arrow}=p;
  const g=tackleGeometry(w,h,s.supports,s.progress);
  const {top,fixed,mobile,cx,cy,tied,loadY,hand,handX,legs,arcs}=g;
  const three=s.supports===3,n=three?3:2,r=mobile.r;
  captions(p,m,["绳端拉力 T","重物重力 G"]);
  if(w>=370)label(n+"T = G",w*.5,18,ink,"center",14);
  const railX=cx-r-14,railRight=three?cx+11:handX+14;
  box(railX,top-8,railRight-railX,7,1,steel(0,top-8,0,top-1),"#617e80");
  line(fixed.x,top-1,fixed.x,fixed.y,"#658284",5);
  if(three)line(cx,tied,cx,cy,"#658284",4);
  line(cx,cy,cx,loadY,"#587273",4);
  sheave(p,fixed);sheave(p,mobile);
  // The three straight spans and both wraps form a single continuous rope.
  c.beginPath();c.moveTo(legs[0][0],tied);
  for(let i=0;i<3;i++){
    c.lineTo(legs[i][0],legs[i][2]);
    if(i<2){
      const [wheel,start,sweep]=arcs[i];
      c.arc(wheel.x,wheel.y,wheel.r,start,start+sweep,sweep<0);
    }
  }
  stroke("#81572b",4.4);stroke("#f5c472",2.5);
  for(let d=12;d<g.length-5;d+=16){
    const [x,y]=g.locate(d);
    ball(x,y,1.65,"#784f21");
  }
  ball(legs[0][0],tied,5,amber,"white",1.25);
  if(w>315){
    if(three)label("绳头",cx-7,tied,amber,"right",11,r-17);
    else label("绳头",legs[0][0]-9,tied+6,amber,"right",11);
  }
  loadAndGrip(p,cx,loadY,handX,hand);
  const direction=three?-1:1;
  arrow(handX+21,hand-10*direction,0,22*direction,teal,2);
  label(three?"上拉":"下拉",handX+30,hand,teal,"left",12,w-handX-34);

  // Point to the vertical strands actually acting on the moving assembly.
  arrow(cx-r-10,cy+5,0,-23,blue);
  arrow(cx+r+11,cy+5,0,-23,blue);
  if(three)arrow(cx+10,tied,0,-19,blue);
  const colors=[blue,"#77599c",teal];
  function badge(i,x,y){
    ball(x,y,8,colors[i],"white",1.1);
    label(String(i+1),x,y+.4,"white","center",10);
  }
  for(const [i,[x,a,b]] of legs.entries()){
    const y=i===2?a+Math.sign(b-a)*Math.max(1,(Math.abs(b-a)-4)*.5):(a+b)/2;
    badge(i,x,y);
  }
  const room=Math.min(w*.29,148,cx-r-32);
  if(room>=84){
    const x=Math.max(10,Math.round((w*.39-room)/2)),y=h*.5-56;
    label("三段直绳的变化",x,y,gray,"left",12,room);
    [m.firstChange,m.secondChange,m.lastChange].forEach((change,i)=>{
      const cy=y+27+i*25;
      badge(i,x+9,cy);
      if(room>=117)label(i<2?"−h":"+2h",x+26,cy,colors[i],"left",12);
      label((change>0?"+":"")+compact(change)+" cm",x+room,cy,colors[i],"right",12,room-(room>=117?55:24));
    });
    line(x,y+94,x+room,y+94,pale);
    label(room>=117?"弧长不变，总长不变":"总长不变",x,y+110,ink,"left",12);
  }
  if(w>=490){
    // Side-by-side rulers use the same physical scale for h and n·h.
    const baseline=h*.47;
    for(const [x,distance,caption,color,sign] of [
      [w*.807,g.rise,"重物",amber,-1],[w*.93,n*g.rise,"绳端",teal,direction]
    ]){
      const a=baseline-sign*distance/2,b=baseline+sign*distance/2;
      const current=a+(b-a)*s.progress/100;
      line(x,a,x,b,"#dfebea",4);
      for(let j=0;j<=Math.round(distance/g.rise);j++){
        const y=a+sign*g.rise*j;
        line(x-5,y,x+5,y,"#8ea8a6",1);
      }
      line(x,a,x,current,color,3);
      ball(x,current,4,color,"white");
      label(caption,x,Math.min(a,b)-16,color,"center",12);
      label((sign>0?"↓ ":"↑ ")+(caption==="重物"?"h":n+"h"),x,Math.max(a,b)+16,color,"center",12);
    }
  }
  footer(p,m,["拉绳距离","重物上升"]);
}

function pulley(p,m,s){
  const {w,h,c,steel,line,box,stroke,ball,label,arrow}=p;
  const g=pulleyGeometry(w,h,s.supports,s.progress);
  const {left,right,top,cx,cy,radius:r,loadY,tied,hand,rotation}=g;
  const movable=s.supports===2;
  captions(p,m,["绳端拉力","重物重力"]);
  const axle=movable?left:cx;
  box(axle-32,top-8,64,7,1,steel(0,top-8,0,top-1),"#617e80");
  if(!movable)line(cx,top-1,cx,cy,"#566f72",5);
  else ball(left,top,5,"#426567");
  sheave(p,{x:cx,y:cy,r,rotation});
  c.beginPath();c.moveTo(left,tied);c.lineTo(left,cy);
  c.arc(cx,cy,r,Math.PI,0,movable);c.lineTo(right,hand);
  stroke("#97602c",4);stroke("#edb768",2.2);
  for(let s=9;s<g.length-5;s+=16){
    const [x,y]=g.locate(s);ball(x,y,1.7,"#714f28");
  }
  const hook=movable?cx:left;
  if(movable){
    line(hook,cy+6,hook,loadY,"#4b686b",3.5);
    line(hook-1,cy+7,hook-1,loadY-2,"#a6bcc0",1);
  }
  const bw=loadAndGrip(p,hook,loadY,right,hand);
  arrow(right+24,hand+(movable?20:-20),0,movable?-29:29,teal,2.4);
  const supportY=movable?cy-r*.16:loadY-20;
  for(const x of movable?[left-12,right+12]:[left-12]){
    const dy=movable?Math.min(25,(cy-hand)*.62):24;
    arrow(x,supportY,0,-dy,blue);
  }
  const count=movable?"两段承重":"一段承重";
  label(count,12,top+22,blue,"left",11,Math.max(34,left-36));
  label(movable?"向上拉":"向下拉",right+32,hand,teal,"left",11,w-right-37);
  if(movable){
    label("T",left-23,cy-r*.53,blue,"center",12);
    label("T",right+24,cy-r*.53,blue,"center",12);
  }
  const initial=pulleyGeometry(w,h,s.supports,0);
  const hookStart=initial.loadY+15,scaleX=hook-bw/2-17;
  if(w>=420){
    // Both scales use identical centimetres per pixel. The faint remainder
    // shows how much of the requested stroke is still available.
    const graduated=(x,start,signedLength,n,color,caption)=>{
      const y=start+signedLength*s.progress/100;
      line(x,start,x,start+signedLength,"#dbe6e7",4);
      for(let i=0;i<=4;i++){
        const v=start+signedLength*i/4;
        line(x-5,v,x+5,v,"#8ba7a7",1);
      }
      line(x,start,x,y,color,4);
      ball(x,y,4,color,"white");
      const at=Math.min(start,start+signedLength)-13;
      label(caption,x,at,color,"center",11);
      label(compact(n)+" cm",x,Math.max(start,start+signedLength)+14,color,"center",11,w*.23);
    };
    graduated(w*.18,initial.loadY-7,-g.rise,m.outputTravel,amber,"重物 · h");
    graduated(w*.83,initial.hand,(movable?-2:1)*g.rise,m.inputTravel,teal,movable?"绳端 · 2h":"绳端 · h");
    label(movable?"2T = G":"T = G",w*.18,top+46,blue,"center",13);
  }else if(Math.abs(initial.loadY-loadY)>7){
    line(scaleX,hookStart,scaleX,loadY+15,amber,1.6);
    for(const y of [hookStart,loadY+15])line(scaleX-4,y,scaleX+4,y,amber,1.4);
  }
  footer(p,m,["拉绳距离","重物上升"]);
}

export function hydraulicFrame(w,h,s){
  const cycle=pumpPhase(s.strokes,s.progress);
  const small=w<370;
  const left=w*.19,right=w*.79,base=h-100;
  const total=s.stroke*s.strokes*s.areaIn/s.areaOut;
  const scale=Math.min((base-126)/(2*s.stroke),(base-182)/(2*total));
  const a=clamp(w*.19,40,98);
  const wide=Math.max(s.areaIn,s.areaOut);
  // Diameters scale as sqrt(area). The vertical travel scale is common.
  const dl=a*Math.sqrt(s.areaIn/wide),dr=a*Math.sqrt(s.areaOut/wide);
  return {cycle,left,right,dl,dr,base,small,scale,
    shiftIn:s.stroke*scale,shiftOut:total*scale,
    yIn:base-21-s.stroke*scale*(1-cycle.compression),
    yOut:base-21-scale*s.stroke*cycle.delivered*s.areaIn/s.areaOut};
}

function hydraulic(p,m,s,input){
  const {c,w,h,steel,stroke,line,label,box,ball,arrow,gradient}=p;
  const {cycle,left,right,dl,dr,base,shiftIn,shiftOut,yIn,yOut}=hydraulicFrame(w,h,s);
  const rail=base+18,mid=.48*w;
  const valve=cycle.down?teal:blue;
  captions(p,m,["压入所需力","负载"]);
  label("S₁ = "+compact(s.areaIn)+" cm²",10,52,teal,"left",11,w*.33);
  label("S₂ = "+compact(s.areaOut)+" cm²",w-10,52,amber,"right",11,w*.33);
  const feed=s.strokes>1;
  const phase=feed?(cycle.down?"压油":"回程补油"):"压力传递";
  const wording=feed?(cycle.whole+1)+" / "+s.strokes+" · "+phase:phase;
  label(wording,mid,52,valve,"center",11,w*.26);
  const water=gradient(0,74,0,rail,["#e7f5fb","#bee1ef","#8cc8df"]);
  const tube=(points,active)=>{
    c.beginPath();points.forEach(([x,y])=>c.lineTo(x,y));
    stroke("#7294a1",12);stroke("#aedcf0",8);stroke("#f7ffff",1.65);
    if(!active)return;
    c.lineDashOffset=-s.progress*.84;stroke("#317b9b",2,[3,12]);c.lineDashOffset=0;
  };
  tube([[left,base-8],[left,rail],[right,rail],[right,base-8]],cycle.down);
  function piston(x,d,y,travel){
    const edge=x-d/2,top=base-35-travel;
    box(edge,top,d,base-top,2,"#edf4f4");
    box(edge,y,d,base-y,1,water);
    for(const z of [edge,x+d/2])box(z-2.5,top,5,base-top+2,1,steel(z-2.5,0,z+2.5,0));
    if(d>14)for(const dir of [-1,1])line(x+dir*5,base,x+dir*d/2,base,"#7598a1",4);
    box(x-4,y-18-travel,8,17+travel,1,steel(x-4,0,x+4,0));
    box(edge+1,y-8,Math.max(1,d-2),9,2,steel(0,y-8,0,y),"#52696d");
  }
  piston(left,dl,yIn,shiftIn);piston(right,dr,yOut,shiftOut);
  const shoe=Math.min(37,w*.113);
  const leverY=yIn-26-shiftIn;
  box(left-shoe,leverY,2*shoe,10,3,teal,"#075349");
  for(let i=-2;i<=2;i++)line(left+i*6-1,leverY+3,left+i*6+1,leverY+6,"#c1eee2",1.4);
  const a=left-dl/2-12;
  arrow(Math.max(8,Math.min(a,left-shoe-8)),leverY+(cycle.down?-15:23),0,cycle.down?27:-27,valve,2.6);
  if(input.chair){
    const seatW=Math.min(55,w*.132),seat=yOut-29-shiftOut;
    const fabric=gradient(0,seat-7,0,seat+9,["#d59a60","#bf6d37","#924e25"]);
    box(right-seatW*.63,seat+5,seatW*1.26,6,2,"#6b8183");
    box(right-seatW,seat-7,seatW*2,13,6,fabric,"#975222");
    c.save();c.translate(right+seatW*.78,seat);c.rotate(.12);
    box(-4,-47,8,47,4,"#74858a");
    box(-11,-50,17,43,7,gradient(-10,0,6,0,["#d9904d","#b45e2e"]),"#995825");c.restore();
    line(right-seatW*.7,seat-9,right-seatW*.7,seat-25,"#526e78",3);
    line(right-seatW*.87,seat-25,right+seatW*.33,seat-25,"#526e78",5);
    arrow(right-seatW*.12,seat-43,0,29,amber);
  }else{
    const width=Math.min(110,w*.26);
    box(right-width/2,yOut-46-shiftOut,width,29,4,gradient(0,yOut-46-shiftOut,0,yOut-15-shiftOut,["#d78e53","#ae5c29"]),"#9b5928");
    label("G",right,yOut-31-shiftOut,"white","center",13);
  }
  arrow(right+dr/2+13,yOut+7,0,-30,amber);
  if(feed){
    const reservoirW=Math.min(w*.157,64),y=rail-77;
    if(w>384){
      label("已排入升降缸",mid,y-55,gray,"center",11);
      label(compact(m.fluid)+" cm³",mid,y-34,blue,"center",15,w*.2);
    }
    tube([[mid,y+20],[mid,rail]],!cycle.down);
    box(mid-reservoirW/2,y-3,reservoirW,33,5,"#f4f9fa","#6a9ba9");
    const fraction=(cycle.delivered-cycle.compression)/s.strokes;
    const height=26-18*fraction;
    box(mid-reservoirW/2+2,y+28-height,reservoirW-4,height,3,"#a2dae9");
    label("储油",mid,y+13,ink,"center",11);
    const link=(x,y,rotation,open)=>{
      c.save();c.translate(x,y);c.rotate(rotation);
      box(-10,-8,20,16,3,"white","#7aa1ad");
      if(open)arrow(-6,0,12,0,teal,1.8);else{ball(-2,0,3.6,gray);line(3,-5,3,5,gray,2);}
      c.restore();
    };
    link(mid,rail-25,Math.PI/2,!cycle.down);
    link((mid+right)/2,rail,0,cycle.down);
  }else arrow(mid-16,rail,32,0,teal,2.5);
  label("传递压强  "+compact(m.pressure)+" kPa",w/2,h-57,blue,"center",11,w-20);
  footer(p,m,["累计压入","上升高度"]);
}

export function machines(lab){
  const {input,defaults:d}=lab.scene;
  const leverMode=input.machine==="lever",wheel=input.machine==="pulley",jack=input.machine==="hydraulic";
  const draw=lab.canvasView(lab.stage,(ctx,w,h,s)=>{
    if(w<125||h<135)return;
    const p=painter(ctx,w,h),m=machineReading(input,s);
    if(leverMode)lever(p,m,s,input);
    else if(input.compound)tackle(p,m,s);
    else if(wheel)pulley(p,m,s);
    else hydraulic(p,m,s,input);
  });
  const canvas=lab.stage.querySelector("canvas");
  canvas.style.minHeight=jack?"338px":input.compound?"342px":wheel?"329px":"310px";
  const grid=lab.stage.parentElement.querySelector(".metrics");
  grid.style.gridTemplateColumns="repeat(auto-fit,minmax(min(100%,max(125px,29%)),1fr))";
  const forceKey=d.loadForce!==undefined?"loadForce":"appliedForce";
  const control=(key,label,unit,low,high,step)=>lab.control(key,label,low,high,step,unit);
  lab.control("progress","行程进度",0,100,.1,"%");
  control(forceKey,forceKey==="loadForce"?(input.pliers?"单侧夹力":"负载"):"输入力"," N",.01,Math.max(20,3*d[forceKey]),.01);
  let armMin,armMax;
  if(leverMode){
    const total=d.armIn+d.armOut;
    armMin=Math.min(d.armIn,d.armOut,total*.115);
    armMax=total-armMin;
    for(const [key,label] of [["armIn",input.pliers?"手柄臂长":"动力臂"],["armOut",input.pliers?"钳口臂长":"阻力臂"]])
      control(key,label," cm",armMin,armMax,.01);
  }else if(wheel){
    control("lift","上升目标"," cm",.01,Math.max(50,2*d.lift),.01);
  }else{
    for(const [key,label] of [["areaIn","输入面积"],["areaOut","输出面积"]])
      control(key,label," cm²",Math.max(.01,d[key]/3),d[key]*3,.01);
    control("stroke","每次压入"," cm",.01,Math.max(12,2*d.stroke),.01);
    control("strokes","按压次数"," 次",1,Math.max(8,d.strokes),1);
  }
  const stop=lab.animate(jack?"演示泵送":wheel?"提升重物":input.pliers?"夹紧":"转动杠杆","progress",100,
    ()=>jack?100/Math.max(3,1.75*(lab.state.strokes-.28)):22,{once:true});
  if(wheel){
    const switcher=document.createElement("div");
    if(input.compound){
      switcher.className="toolbar";
      switcher.setAttribute("role","group");
      switcher.setAttribute("aria-label","绳头固定位置");
      lab.stage.before(switcher);
      lab.choice("supports",[["系横梁 · 2 段",2],["系动轮 · 3 段",3]],switcher);
    }else{
      switcher.style.display="contents";
      lab.stage.parentElement.querySelector(".toolbar").append(switcher);
      lab.choice("supports",[["动滑轮",2],["定滑轮",1]],switcher);
    }
  }
  if(leverMode)lab.button("等臂对照",()=>{
    stop();const arm=(lab.state.armIn+lab.state.armOut)/2;
    lab.set({armIn:arm,armOut:arm});
  });
  if(jack)lab.button("压一次",()=>{
    stop();const n=lab.state.strokes;
    const delivered=pumpPhase(n,lab.state.progress).delivered;
    const k=delivered>=n-1e-8?1:Math.floor(delivered+1e-8)+1;
    lab.set({progress:100*(k-.28)/(n-.28)});
  });
  const setProgress=portion=>lab.set({progress:clamp(portion*100,0,100)});
  dragOnCanvas(lab.stage,(x,y,w,h)=>{
    if(y<36||y>h-37)return;
    stop();
    const s={...lab.state},initial=s.progress/100;
    if(leverMode){
      const {scale,pivot,mid}=leverFrame(w,h,s);
      if(Math.abs(pivot-x)<24||Math.abs(y-72)<12){
        const total=s.armIn+s.armOut;
        return u=>{
          const arm=clamp(s.armIn+(u-x)/scale,Math.max(armMin,total-armMax),Math.min(armMax,total-armMin));
          lab.set({armIn:arm,armOut:total-arm});
        };
      }
      const lower=y>=mid?1:-1;
      const len=(x<pivot?s.armIn:s.armOut)*scale;
      const a=(input.pliers?.27:0)-initial*input.turn;
      return (_,v)=>{
        const sign=input.pliers?lower:(x<pivot?-1:1);
        const angle=Math.asin(clamp(Math.sin(a)+(v-y)*sign/len,-1,1));
        setProgress(initial+(a-angle)/input.turn);
      };
    }
    if(input.compound){
      const g=tackleGeometry(w,h,s.supports,s.progress);
      const [x3,y3,end]=g.legs[2];
      const three=s.supports===3;
      const free=Math.abs(x-x3)<22&&y>=Math.min(y3,end)-14&&y<=Math.max(y3,end)+14;
      const load=Math.abs(x-g.cx)<g.mobile.r+8&&y>=g.cy-g.mobile.r-10&&y<=g.loadY+37;
      const middle=Math.abs(x-g.legs[1][0])<15&&y>=g.fixed.y&&y<=g.cy;
      const knot=three&&Math.abs(x-g.cx)<15&&y>=g.fixed.y&&y<=g.tied;
      // A grabbed material point on the central strand moves up by 2h
      // for a ceiling tie and down by h for a moving tie.
      const factor=free?(three?-3:2):load||knot?-1:middle?(three?1:-2):0;
      if(!factor)return;
      return (_,v)=>setProgress(initial+(v-y)/(g.rise*factor));
    }
    if(wheel){
      const g=pulleyGeometry(w,h,s.supports,s.progress);
      const rope=x>g.cx+g.radius*.5;
      const direction=rope&&s.supports===1?1:-1;
      return (_,v)=>setProgress(initial+(v-y)*direction/(g.rise*(rope?s.supports:1)));
    }
    const {cycle,scale}=hydraulicFrame(w,h,s);
    const total=s.strokes;
    return (_,v)=>{
      if(v===y)return;
      const delta=(v-y)/scale/s.stroke;
      if(x<w/2){
        const pressed=clamp(cycle.compression+delta,0,1);
        setProgress((cycle.whole+.72*pressed)/(total-.28));
      }else{
        const delivered=clamp(cycle.delivered-delta*s.areaOut/s.areaIn,0,total);
        const whole=Math.max(0,Math.ceil(delivered)-1);
        setProgress((whole+.72*(delivered-whole))/(total-.28));
      }
    };
  });
  return {stop,cues:{
    setup:()=>({progress:0}),
    move:()=>({progress:jack?100*.72/(lab.state.strokes-.28):50}),
    work:()=>({progress:100})
  },render(state){
    draw(state);
    const m=machineReading(input,state);
    const status=leverMode?(input.pliers?"拖动铆钉改变两臂长度，拖动握柄夹合。":"拖动支点，或向下拖左端。")+
      (m.advantage>1?"动力臂越长，所需的力越小。":m.advantage<1?"现在费力，动力端移动更短。":"两臂等长，力和路程相同。"):
      input.compound?(!input.compare&&state.supports!==d.supports?"换法对照。":"")+(state.supports===3?
        "向上拖绿色绳端。绳头跟着动轮上升，也提供一份拉力。重物每升 1 cm，手要上拉 3 cm。":
        "向下拖绿色绳端。绳头系在横梁上，动轮两侧承重。重物每升 1 cm，手要下拉 2 cm。"):
      wheel?(state.supports===2?"拖动绿色绳端向上拉。棕色标记随绳移动，重物上升距离为拉绳距离的一半。":
        "向下拖动绿色绳端。定滑轮改变方向，力和路程保持相同。"):
        (pumpPhase(state.strokes,state.progress).down?"拖动左活塞压油，右活塞随之上升。":"回程从储油罐补油，出口关闭，座椅高度不变。")+
        "累计压油 "+compact(m.fluid)+" cm³。";
    if(lab.status.textContent!==status)lab.status.textContent=status;
    return m;
  }};
}
