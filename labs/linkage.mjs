import { dragOnCanvas } from "./experiments.mjs";
import { clamp, tau } from "./models.mjs";

const rad=Math.PI/180,deg=1/rad;
const tidy=value=>Math.abs(value)<1e-10?0:value;
const fmt=value=>String(Number(tidy(value).toPrecision(4)));

// All lengths in cm. Positive angle is clockwise, y increases downwards.
// The full allowed rectangle of (r,L) satisfies |L-b| < d-r < d+r < L+b.
// Thus every input angle has two circle intersections and one continuous branch.
export function linkageLimits(input){
  // Leave enough physical separation for the slider guide and crank disc,
  // including the icons' outline on a narrow screen.
  return input.mechanism==="slider"
    ?{radius:[1.5,4.5],rod:[11.5,16]}:{radius:[1.5,4.5],rod:[11,13]};
}

export function linkageSolver(input,{radius:r,rod:L,rpm}){
  const slider=input.mechanism==="slider",d=input.ground,b=input.arm;
  if(!(r>0&&L>r&&rpm>0&&[r,L,rpm].every(Number.isFinite))||
     (!slider&&!(d>r&&b>r&&d-r>Math.abs(L-b)&&d+r<L+b)))
    throw RangeError("这组杆长不能让曲柄连续旋转一整圈。");
  const omega=rpm*tau/60;
  // At a reversal, crank and connecting rod are collinear. The output
  // pin B then lies precisely L+r or L-r from the input pivot O.
  function endPoint(sign){
    const reach=L+sign*r;
    if(slider)return {angle:sign>0?0:180,value:reach};
    const axis=deg*Math.acos((reach*reach+d*d-b*b)/(2*d*reach));
    return {angle:axis+(sign<0?180:0),value:deg*Math.acos((reach*reach-d*d-b*b)/(2*d*b))};
  }
  const turn=endPoint(1),reverse=endPoint(-1);
  const span=Math.abs(turn.value-reverse.value);
  function at(angle){
    const a=angle*rad,x=r*Math.cos(a),y=r*Math.sin(a);
    const vx=-omega*y,vy=omega*x;
    let u,v,readings;
    if(slider){
      const dx=Math.sqrt(L*L-y*y);
      u=x+dx;v=0;
      readings={position:u,stroke:2*r,speed:tidy(vx-y*vy/dx)};
    }else{
      const length=Math.hypot(d-x,y),ex=(d-x)/length,ey=-y/length;
      const along=(L*L+length*length-b*b)/(2*length);
      const normal=Math.sqrt(L*L-along*along);
      u=x+along*ex-normal*ey;v=y+along*ey+normal*ex;
      // Differentiate |B-A|² = L². Output velocity is perpendicular to DB.
      const rate=((u-x)*vx+(v-y)*vy)/(-(u-x)*v+(v-y)*(u-d));
      readings={rockAngle:Math.atan2(v,u-d)*deg,span,swingSpeed:tidy(deg*rate)};
    }
    const error=10*Math.max(Math.abs(Math.hypot(u-x,v-y)-L),
      slider?Math.abs(v):Math.abs(Math.hypot(u-d,v)-b));
    return {x,y,u,v,readings:{...readings,error,rodAngle:tidy(deg*Math.atan2(v-y,u-x)),period:60/rpm,
      travel:slider?4*r:2*b*span*rad}};
  }
  return {turn,reverse,at};
}

export function linkageLayout(w,h,input){
  const slider=input.mechanism==="slider";
  const x0=slider?-6.5:-6,x1=slider?23.6:input.wiper?23.5:20.6;
  const y0=slider?-6.6:input.wiper?-11.25:-6,y1=slider?6.6:8.3;
  const scale=Math.max(.1,Math.min((w-28)/(x1-x0),(h-130)/(y1-y0)));
  const ox=w/2-(x0+x1)*scale/2,oy=(h-59)/2-(y0+y1)*scale/2;
  return {ox,oy,scale,left:54,right:w-18,top:h-74,base:h-24};
}

const ink="#263f44",slate="#607781",teal="#087c68",blue="#305f9f",amber="#ac5a1f";
function diagram(c,w,h,input,state,model,data,curve){
  if(w<170||h<200)return;
  const slider=input.mechanism==="slider",wiper=input.wiper;
  const {ox,oy,scale,left,right,top,base}=linkageLayout(w,h,input);
  const X=x=>ox+x*scale,Y=y=>oy+y*scale;
  const small=w<390;
  const look=c.canvas?.ownerDocument?.documentElement?.dataset.look;
  const mist=look==="mist";
  const {x,y,u,v,readings}=data;
  const ax=X(x),ay=Y(y),bx=X(u),by=Y(v),dx=slider?bx:X(input.ground);
  const R=state.radius*scale,t=readings.rockAngle*rad;
  const output=slider?readings.position:readings.rockAngle;
  const velocity=slider?readings.speed:readings.swingSpeed;
  const unit=slider?" cm":"°";
  const spacing=small?10:13;
  c.lineCap="round";c.lineJoin="round";c.fillStyle="#fff";c.fillRect(0,0,w,h);
  function draw(fill,stroke,weight=1){
    if(fill){c.fillStyle=fill;c.fill();}
    if(stroke){c.strokeStyle=stroke;c.lineWidth=weight;c.stroke();}
  }
  function line(x,y,u,v,color,width=1,dash=[]){
    c.beginPath();c.moveTo(x,y);c.lineTo(u,v);c.setLineDash(dash);draw(null,color,width);c.setLineDash([]);
  }
  function arc(x,y,r,a,b,color,weight,dash=[]){
    c.beginPath();c.arc(x,y,r,a,b);c.setLineDash(dash);draw(null,color,weight);c.setLineDash([]);
  }
  function dot(x,y,r,fill,stroke,width=1){
    c.beginPath();c.arc(x,y,r,0,tau);draw(fill,stroke,width);
  }
  function text(value,x,y,color,align="left",size=12,max=w){
    c.font="550 "+size+"px system-ui,sans-serif";c.textBaseline="middle";c.textAlign=align;c.fillStyle=color;
    c.fillText(value,x,y,Math.max(2,max));
  }
  if(look){
    c.save();
    c.beginPath();c.rect(0,60,w,top-76);c.clip();
    if(mist){
      const wash=c.createLinearGradient(0,60,w,top);
      wash.addColorStop(0,"#e4f5f3");wash.addColorStop(.6,"#f6fafc");wash.addColorStop(1,"#e6eefa");
      c.fillStyle=wash;c.fillRect(0,60,w,top);
    }
    // Grid pitch in whole centimetres, referenced to the fixed pivot.
    const step=scale*Math.max(1,Math.ceil(14/scale));
    c.beginPath();
    for(let x=ox%step;x<w;x+=step)for(let y=oy%step;y<top;y+=step)c.rect(x-.7,y-.7,1.4,1.4);
    draw("#36577033");
    if(slider)line(0,oy,w,oy,"#59768380",1,[7,4,2,4]);
    c.restore();
  }
  function bar(x1,y1,x2,y2,tone,highlight,width){
    if(look && !small)width*=1.32;
    if(look==="print"){
      line(x1,y1,x2,y2,tone,width);
      line(x1,y1,x2,y2,"#ffffffa8",width*.42);
      return;
    }
    line(x1,y1+1.5,x2,y2+1.5,"#284b5821",width+2);
    line(x1,y1,x2,y2,tone,width);
    const angle=Math.atan2(y2-y1,x2-x1);
    const nx=Math.sin(angle)*width*.42, ny=-Math.cos(angle)*width*.42;
    const face=c.createLinearGradient(x1+nx,y1+ny,x1-nx,y1-ny);
    face.addColorStop(0,"#ffffffca");
    face.addColorStop(.25,highlight);
    face.addColorStop(.85,tone);
    face.addColorStop(1,"#18303b80");
    line(x1,y1,x2,y2,face,width*.84);
  }
  function fixed(x,y){
    dot(x,y,8,"#f9fbfb",ink,1.6);dot(x,y,4.1,ink);dot(x-1,y-1,1.2,"#edf4f4");
  }
  function joint(x,y,tone,active){
    if(active)dot(x,y,13,tone+"1f",tone+"9c");
    dot(x,y,active?8.6:6.8,"#fff",tone,1.8);
    dot(x,y,active?5.6:3.7,tone);
    if(active)dot(x-1.5,y-1.4,1.6,"#fff");
  }
  text("曲柄  "+fmt(state.angle)+"°",spacing,16,teal,"left",small?12:14,w/2-spacing-4);
  text((slider?"滑块位置":"摇杆角度")+"  "+fmt(output)+unit,w-spacing,16,blue,"right",small?12:14,w/2-spacing-4);
  line(spacing,31,w-spacing,31,"#e0ebe9");
  if(!slider && w>510){
    const sweep=(model.reverse.angle-model.turn.angle+360)%360;
    text("去程 "+fmt(sweep/(6*state.rpm))+" s   回程 "+fmt((360-sweep)/(6*state.rpm))+" s",w-spacing,47,slate,"right",12);
  }
  const legend=[[teal,"曲柄"],[amber,"连杆"],[blue,slider?"滑块":"摇杆"]];
  const column=wiper&&w<550;
  legend.forEach(([color,label],i)=>{
    const cx=spacing+(column?0:i*57),cy=47+(column?17*i:0);
    line(cx,cy,cx+11,cy,color,4);text(label,cx+17,cy,color,"left",11);
  });
  if(slider){
    const start=X(state.rod-state.radius),stop=X(state.rod+state.radius),r=Math.min(15,scale);
    const topEdge=oy-r-4,lower=oy+r+4;
    if(mist){
      const rail=c.createLinearGradient(0,topEdge,0,lower);
      rail.addColorStop(0,"#9fb4c4");rail.addColorStop(.14,"#d3dfe8");
      rail.addColorStop(.65,"#fdfefe");rail.addColorStop(1,"#b4c5d1");
      c.beginPath();c.roundRect(start-r-4,topEdge,stop-start+2*r+8,lower-topEdge,3);
      draw(rail);
      for(const j of [topEdge,lower]){
        line(start-r-4,j,stop+r+4,j,"#455c6a",6.5);
        line(start-r-4,j-1,stop+r+4,j-1,"#b2c4ce",3);
      }
    }
    for(const j of [topEdge,lower]){
      line(start-r-4,j,stop+r+4,j,"#597783",3.2);
      line(start-r-4,j-.8,stop+r+4,j-.8,"#c0cfd2",1.5);
    }
    for(const edge of [start,stop])line(edge,topEdge-9,edge,lower+16,amber,1,[3,3]);
    line(start,lower+13,stop,lower+13,amber,1.3);
    text("行程 "+fmt(2*state.radius)+" cm",(start+stop)/2,lower+25,amber,"center",11);
    c.beginPath();c.roundRect(bx-r,oy-r,2*r,2*r,3);draw("#cee1ee",blue,1.4);
    if(mist && r>8){
      const steel=c.createLinearGradient(bx-r,oy-r,bx+r,oy+r);
      steel.addColorStop(0,"#eff7fd");steel.addColorStop(.53,"#94c0e8");steel.addColorStop(1,"#456fa7");
      c.beginPath();c.roundRect(bx-r+1,oy-r+1,2*r-2,2*r-2,2);draw(steel);
      for(const side of [-1,1])line(bx+side*r*.8,oy-r*.61,bx+side*r*.8,oy+r*.61,"#305888b0",1.3);
    }
    if(Math.abs(velocity)>.001){
      const dir=Math.sign(velocity),tx=bx+dir*19,ty=topEdge-12;
      line(bx,ty,tx,ty,blue,1.7);
      line(tx,ty,tx-dir*5,ty-3,blue,1.7);line(tx,ty,tx-dir*5,ty+3,blue,1.7);
    }
  }else{
    const start=model.turn.value*rad,end=model.reverse.value*rad;
    if(wiper){
      const sweep=10.2*scale;
      // Rigid extension on the opposite side of the output pivot. The
      // swept sector is bounded by the two exact angular extrema.
      const first=Math.PI+start,last=Math.PI+end;
      c.beginPath();c.arc(dx,oy,sweep,first,last);c.arc(dx,oy,.42*sweep,last,first,true);c.closePath();
      draw("#edf5fb","#d5e5f2",1);
      const current=clamp(Math.PI+t,first,last);
      c.beginPath();c.arc(dx,oy,sweep,first,current);c.arc(dx,oy,.42*sweep,current,first,true);c.closePath();
      draw("#c9e3f4");
      const endpoint=(theta,ratio)=>[dx-ratio*sweep*Math.cos(theta),oy-ratio*sweep*Math.sin(theta)];
      for(const a of [start,end])line(dx,oy,...endpoint(a,1),"#799fbd",1,[3,4]);
      bar(dx,oy,...endpoint(t,.7),"#2b4d67","#7b9bb1",5);
      line(...endpoint(t,.4),...endpoint(t,1),"#173854",small?5:7);
      line(...endpoint(t,.42),...endpoint(t,.98),"#5b7d9a",1.9);
      dot(...endpoint(t,.7),3,"#fafcff",ink);
    }
    line(ox,oy,dx,oy,"#90a7b1",1.5,[3,5]);
    arc(dx,oy,input.arm*scale,start,end,"#c5d9ec",5);
    for(const a of [start,end])dot(dx+input.arm*scale*Math.cos(a),oy+input.arm*scale*Math.sin(a),3,blue);
    bar(dx,oy,bx,by,blue,"#87add4",small?8:10);
    fixed(dx,oy);
  }
  dot(ox,oy,R,"#ecf7f4");
  if(look && R>22){
    c.beginPath();c.moveTo(ox,oy);c.arc(ox,oy,R,0,state.angle*rad);c.closePath();
    draw("#11887825");
    arc(ox,oy,R*.55,0,tau,"#65aa9c88",1);
    line(ox,oy,ox+R,oy,"#40756691",1,[3,3]);
  }
  arc(ox,oy,R,0,tau,"#78b4a9",1.6,[3,4]);
  if(R>36)for(let i=0;i<36;i++){
    const a=tau*i/36,inner=R-(i%3===0?7:3);
    line(ox+inner*Math.cos(a),oy+inner*Math.sin(a),ox+R*Math.cos(a),oy+R*Math.sin(a),"#69a598");
  }
  if(R>21)arc(ox,oy,R,0,state.angle*rad,"#218777a1",2.2);
  if(R>18){
    c.save();c.translate(ox,oy);c.rotate(Math.PI+state.angle*rad);
    arc(0,0,R*.73,-.78,.22,teal,1.7);
    c.rotate(.22);c.translate(R*.73,0);
    c.beginPath();c.moveTo(0,4);c.lineTo(-3.6,-3);c.lineTo(3.6,-3);c.closePath();draw(teal);
    c.restore();
  }
  bar(ax,ay,bx,by,"#9a612a","#efbd76",small?6:8);
  bar(ox,oy,ax,ay,teal,"#74b7ab",small?9:12);
  fixed(ox,oy);
  joint(bx,by,blue,false);joint(ax,ay,teal,true);

  const high=Math.max(model.turn.value,model.reverse.value);
  const low=Math.min(model.turn.value,model.reverse.value);
  const graphX=a=>left+(right-left)*a/360;
  const graphY=value=>base-(base-top)*(value-low)/(high-low);
  line(10,top-13,w-10,top-13,"#e4ebe9");
  for(const val of [high,low]){
    const y=graphY(val);
    text(fmt(val)+unit,left-6,y,slate,"right",10,left-10);
    line(left,y,right,y,"#d9e4e8",1);
  }
  for(const angle of [0,90,180,270,360]){
    const x=graphX(angle);
    line(x,top,x,base,"#e5ebef");
    text(angle+"°",x,base+13,slate,"center",10);
  }
  c.beginPath();curve.forEach(([angle,value],i)=>i?c.lineTo(graphX(angle),graphY(value)):c.moveTo(graphX(angle),graphY(value)));
  draw(null,blue,look?2.25:1.9);
  if(mist){
    c.lineTo(right,base);c.lineTo(left,base);c.closePath();
    const wash=c.createLinearGradient(0,top,0,base);
    wash.addColorStop(0,"#4381c649");wash.addColorStop(1,"#4381c605");draw(wash);
  }
  for(const {angle,value} of [model.turn,model.reverse]){
    dot(graphX(angle),graphY(value),3.6,amber,"#fff",1);
  }
  line(graphX(state.angle),top-3,graphX(state.angle),base+3,teal,1.2);
  dot(graphX(state.angle),graphY(output),4.6,teal,"#fff",1.3);
}

export function linkage(lab){
  const {input}=lab.scene,slider=input.mechanism==="slider";
  const ranges=linkageLimits(input);
  let model,curve,data,previous;
  function prepare(state){
    const key=[state.radius,state.rod,state.rpm].join(",");
    if(previous!==key){
      model=linkageSolver(input,state);
      const angles=[...Array.from({length:181},(_,i)=>2*i),model.turn.angle,model.reverse.angle].sort((a,b)=>a-b);
      curve=angles.map(angle=>{
        const reading=model.at(angle).readings;
        return [angle,slider?reading.position:reading.rockAngle];
      });
      previous=key;
    }
    return model;
  }
  const view=lab.canvasView(lab.stage,(ctx,w,h,state)=>diagram(ctx,w,h,input,state,model,data,curve));
  const canvas=lab.stage.querySelector("canvas");
  canvas.ownerDocument?.defaultView?.addEventListener("huiyu:repaint",()=>view(lab.state));
  canvas.style.height="clamp(346px,min(74vw,55vh),520px)";
  canvas.style.minHeight=slider?"305px":"346px";
  canvas.tabIndex=0;
  canvas.setAttribute("aria-label","拖动绿色曲柄，或拖下方曲线。方向键调整，空格暂停或播放。");
  lab.stage.parentElement.querySelector(".metrics").style.gridTemplateColumns="repeat(auto-fit,minmax(min(100%,max(120px,29%)),1fr))";
  lab.control("angle","曲柄角度",0,360,.1,"°");
  lab.control("rpm","曲柄转速",3,30,.1," r/min");
  lab.control("radius","曲柄半径",...ranges.radius,.1," cm");
  lab.control("rod","连杆长度",...ranges.rod,.1," cm");
  const stop=lab.animate("播放", "angle",360,()=>lab.state.rpm*6);
  const play=lab.stage.parentElement.querySelector(".toolbar button.primary");
  const go=key=>{stop();lab.set({angle:prepare(lab.state)[key].angle});};
  lab.button(slider?"最右端":"最小摆角",()=>go("turn"));
  lab.button(slider?"最左端":"最大摆角",()=>go("reverse"));
  canvas.addEventListener("keydown",e=>{
    if(e.key===" "){e.preventDefault();play?.click();return;}
    if(!["Home","ArrowRight","ArrowLeft"].includes(e.key))return;
    e.preventDefault();stop();
    lab.set({angle:e.key==="Home"?0:(lab.state.angle+(e.key==="ArrowRight"?2:-2)+360)%360});
  });
  dragOnCanvas(lab.stage,(x,y,w,h)=>{
    const {ox,oy,scale,top,left,right}=linkageLayout(w,h,input);
    if(y>top-12){
      stop();
      const {turn,reverse}=prepare(lab.state);
      const width=right-left;
      return u=>{
        const target=360*clamp((u-left)/width,0,1);
        // Pin a click within the visible marker to the true extremum. A
        // rounded screen coordinate would otherwise show a nonzero speed.
        const mark=[turn.angle,reverse.angle].find(a=>Math.abs(a-target)*width/360<4);
        const tick=Math.round(target/90)*90;
        lab.set({angle:mark??(Math.abs(target-tick)*width/360<1.2?tick:target)});
      };
    }
    const r=Math.hypot(x-ox,y-oy);
    if(r<4||r>lab.state.radius*scale+20)return;
    stop();
    const start=lab.state.angle,origin=Math.atan2(y-oy,x-ox);
    let prior=0;
    return (u,v)=>{
      if(Math.hypot(u-ox,v-oy)<4)return;
      const a=Math.atan2(v-oy,u-ox)-origin;
      if(a!==prior)lab.set({angle:(start+a*deg+720)%360});
      prior=a;
    };
  });
  return {stop,cues:{drive:()=>({angle:90}),
    turn:()=>({angle:prepare(lab.state).turn.angle}),
    reverse:()=>({angle:prepare(lab.state).reverse.angle})},
    render(state){
      data=prepare(state).at(state.angle);
      view(state);
      const m=data.readings;
      const v=slider?m.speed:m.swingSpeed;
      const moving=slider?v>0?"滑块向右":"滑块向左":v>0?"摇杆顺时针摆动":"摇杆逆时针摆动";
      const changed=state.radius!==lab.scene.defaults.radius||state.rod!==lab.scene.defaults.rod;
      const status=!v?"换向点。曲柄和连杆共线，输出瞬时速度为零，曲柄仍在转。":changed?
        moving+"。调节后"+(slider?"两端位置":"两端角度")+"为 "+fmt(model.turn.value)+" 和 "+fmt(model.reverse.value)+(slider?" cm。":"°。"):
        "拖绿色曲柄或下方曲线。"+moving+"，橙点标出两次换向。";
      if(lab.status.textContent!==status)lab.status.textContent=status;
      return m;
    }};
}
