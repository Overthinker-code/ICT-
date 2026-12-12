import { dragOnCanvas } from "./experiments.mjs";
import { clamp, tau } from "./models.mjs";

// The view looks at the same side of both axles. Positive angles run clockwise.
export function driveReading(input,{teethIn,teethOut,rpmIn,turnIn}){
  const gain=teethIn/teethOut,sign=input.driveType==="gear"?-1:1;
  const omegaIn=(input.direction??1)*rpmIn*tau/60;
  return {ratio:1/gain,rpmOut:rpmIn*gain,omegaIn,omegaOut:sign*gain*omegaIn,
    turnOut:sign*turnIn*gain,passed:Math.abs(turnIn)*teethIn/360};
}

// Coordinate along the open chain: top span moves right for a clockwise
// driver. The arc endpoints and tangents match for either sprocket order.
export function chainPath(left,right,y,r,s){
  const d=right-left,a=Math.acos((r-s)/d),cos=Math.cos(a),sin=Math.sin(a);
  const span=d*sin,rightArc=2*a*s,leftArc=(tau-2*a)*r;
  const length=2*span+rightArc+leftArc;
  const point=(x,R,angle)=>[x+R*Math.cos(angle),y+R*Math.sin(angle)];
  function at(distance){
    let u=((distance%length)+length)%length;
    if(u<span)return [left+r*cos+u*sin,y-r*sin+u*cos];
    u-=span;
    if(u<rightArc)return point(right,s,-a+u/s);
    u-=rightArc;
    if(u<span)return [right+s*cos-u*sin,y+s*sin+u*cos];
    return point(left,r,a+(u-span)/r);
  }
  return {span,rightArc,leftArc,length,at,a};
}

export function driveLayout(w,h,chain,state,bicycle=chain){
  const {teethIn:p,teethOut:q}=state;
  const y=h/2;
  if(!chain){
    // Equal module. Pitch diameters, not outer diameters, determine spacing.
    const m=Math.min((w-32)/(p+q+4),(h-95)/(Math.max(p,q)+4));
    const r=m*p/2,s=m*q/2;
    return {a:w/2-s,b:w/2+r,r,s,m,y,crank:0};
  }
  if(!bicycle){
    const m=Math.min((w-70)/(p+q+4),(h-98)/(Math.max(p,q)+3));
    const r=m*p/2,s=m*q/2,b=20+s,a=w-20-r;
    return {a,b,r,s,m,y,crank:0,path:chainPath(b,a,y,s,r)};
  }
  const wheel=Math.min(w*.226,(h-91)/2);
  const m=Math.min(w*.29/p,wheel*1.25/q,(h-120)/p);
  const r=m*p/2,s=m*q/2,crank=Math.max(r+9,Math.min(w*.16,wheel*.82));
  const a=w-Math.max(crank+24,w*.223),b=wheel+12;
  return {a,b,y,r,s,m,wheel,crank,path:chainPath(b,a,y,s,r)};
}

const ink="#203c42",sub="#576f77",teal="#087767",blue="#365f98",gold="#ba601f";
const brief=n=>String(Number(n.toPrecision(4)));
function drawDrive(ctx,w,h,scene,state,motion){
  if(w<170||h<155)return;
  const chain=scene.input.driveType==="chain";
  const bicycle=!!scene.input.bicycle;
  const {a,b,y,r,s,m,crank,wheel,path}=driveLayout(w,h,chain,state,bicycle);
  const {teethIn:p,teethOut:q,turnIn}=state;
  const {turnOut,rpmOut}=driveReading(scene.input,state);
  const first=turnIn*tau/360,last=turnOut*tau/360;
  const compact=w<380;
  ctx.lineWidth=1;ctx.lineJoin="round";ctx.lineCap="round";
  ctx.fillStyle="#fff";ctx.fillRect(0,0,w,h);
  function label(text,x,y,color,align,size,limit=w){
    ctx.fillStyle=color;ctx.textAlign=align;ctx.textBaseline="middle";
    ctx.font="550 "+size+"px system-ui,sans-serif";
    ctx.fillText(text,x,y,Math.max(1,limit));
  }
  function paint(fill,edge,width){
    if(fill){ctx.fillStyle=fill;ctx.fill();}
    if(edge){ctx.strokeStyle=edge;ctx.lineWidth=width;ctx.stroke();}
  }
  function line(x,y,x2,y2,color,width=1){
    ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x2,y2);paint(null,color,width);
  }
  function circle(x,y,r,fill,edge,width=1){
    ctx.beginPath();ctx.arc(x,y,r,0,tau);paint(fill,edge,width);
  }
  function steel(x,y,r,tone,light){
    const fill=ctx.createLinearGradient(x-r*.7,y-r,x+r*.7,y+r);
    fill.addColorStop(0,light);fill.addColorStop(.45,"#f7fafa");fill.addColorStop(1,tone);
    return fill;
  }
  function arrow(x,y,R,sign,color,axis=-Math.PI/2){
    if(R<19||!state.rpmIn)return;
    const arc=R*.63,tip=axis+sign*.57;
    ctx.save();ctx.translate(x,y);
    ctx.beginPath();ctx.arc(0,0,arc,tip-sign*1.14,tip,sign<0);paint(null,color,2);
    ctx.rotate(tip);ctx.translate(arc,0);
    ctx.beginPath();ctx.moveTo(0,4*sign);ctx.lineTo(-4,-3*sign);ctx.lineTo(4,-3*sign);ctx.closePath();
    paint(color);ctx.restore();
  }
  // Involute flanks above the base circle; simplified root fillets for
  // legibility. The pitch line remains the kinematic reference.
  function wheelShape(x,R,n,t,color,light,shade){
    const step=tau/n;
    const angle=22*Math.PI/180,base=R*Math.cos(angle);
    const root=R-m*(chain?.8:1.15),top=R+m*(chain?.68:.88);
    const half=ra=>{
      const beta=Math.acos(Math.min(1,base/ra));
      return Math.max(.024*step,step*.244+Math.tan(angle)-angle-Math.tan(beta)+beta);
    };
    const floor=half(root),crest=half(top);
    ctx.save();ctx.translate(x,y);
    const fill=steel(0,0,R,shade,light);
    ctx.rotate(t);ctx.beginPath();
    const polar=(ra,alpha)=>ctx.lineTo(ra*Math.cos(alpha),ra*Math.sin(alpha));
    for(let j=0;j<n;j++){
      const c=j*step;
      polar(root,c-floor);
      if(base>root)polar(base,c-floor);
      polar(R,c-half(R));polar(top,c-crest);
      ctx.arc(0,0,top,c-crest,c+crest);
      polar(R,c+half(R));
      if(base>root)polar(base,c+floor);
      polar(root,c+floor);
      ctx.arc(0,0,root,c+floor,c+step-floor);
    }
    ctx.closePath();paint(fill,color,clamp(.25*m,.65,1.35));
    const core=Math.max(.45*R,root*.84);
    circle(0,0,core,"#ffffff9c",color+"58",1);
    if(R>24){
      for(let j=0;j<6;j++){
        const a=j*tau/6;
        circle(core*.69*Math.cos(a),core*.69*Math.sin(a),core*.158,"#fff",color+"66",.9);
      }
    }
    if(!chain){
      ctx.setLineDash([2.4,3]);circle(0,0,R,null,color,.9);ctx.setLineDash([]);
    }
    line(0,0,R*.84,0,color,clamp(R*.061,1.2,4));
    circle(R*.84,0,clamp(R*.068,1.5,6),color,"#fff",1.25);
    const hub=clamp(.18*R,2,13);
    circle(0,0,hub,"#fff",color,1.5);circle(0,0,.51*hub,color);
    ctx.restore();
  }
  function title(left,name,n,rpm,tint){
    const x=left?12:w-12,align=left?"left":"right",limit=w/2-14;
    label(name+"  "+n+" 齿",x,16,tint,align,compact?12:14,limit);
    label(brief(rpm)+" r/min",x,34,sub,align,compact?11:12,limit);
  }
  title(!chain,bicycle?"脚踏齿盘":"主动轮",p,state.rpmIn,teal);
  title(chain,bicycle?"后链轮":"从动轮",q,rpmOut,blue);
  if(w>=420){
    ctx.beginPath();ctx.roundRect(w/2-46,10,92,24,12);paint("#edf5f4");
    label((chain?"同向":"反向")+" · "+(p>q?"增速":p<q?"减速":"等速"),w/2,22,ink,"center",12);
  }
  if(chain){
    // Rear tyre and hub share rotation only during engaged drive.
    if(bicycle){
      circle(b,y,wheel,"#fff","#40545c",6);
      circle(b,y,wheel-4,null,"#a6b9be",2);
      ctx.save();ctx.translate(b,y);ctx.rotate(last);
      for(let i=0;i<16;i++){
        const t=tau*i/16;
        line(0,0,(wheel-5)*Math.cos(t),(wheel-5)*Math.sin(t),"#b4c6c9",1);
      }
      circle(wheel,0,4,blue,"white",1.6);
      ctx.restore();
    }
    const arm=Math.atan2(-.86,.5),peg=crank;
    const pedal=(sign,front)=>{
      const t=arm+first,px=a+sign*peg*Math.cos(t),py=y+sign*peg*Math.sin(t);
      line(a,y,px,py,front?"#284a51":"#96aab1",7);
      line(a,y,px,py,front?"#b9d5d2":"#d4dfe0",3);
      ctx.beginPath();ctx.roundRect(px-14,py-5,28,10,4);paint(front?teal:"#789b9e","#fff",1);
      if(front){circle(px,py,3,"#fff");circle(px,py,12,null,"#0877676b",1.2);}
    };
    if(bicycle)pedal(-1,false);
    wheelShape(b,s,q,last,blue,"#cae0f8","#8dafcf");
    wheelShape(a,r,p,first,teal,"#c3e8dc","#87b9ab");
    const {at,length}=path;
    const count=Math.max(36,Math.round(length/3));
    ctx.beginPath();ctx.moveTo(...at(0));
    for(let i=1;i<=count;i++)ctx.lineTo(...at(i*length/count));
    ctx.closePath();
    paint(null,"#37565e",4.5);paint(null,"#c9d6da",2.1);
    const offset=r*first;
    const n=Math.max(8,Math.round(length/8));
    for(let j=0;j<n;j++){
      const [x,d]=at(offset+j*length/n);
      if(j===0)circle(x,d,4.5,gold,"#fff",1.25);
      else circle(x,d,1.7,"#496570");
    }
    if(bicycle){pedal(1,true);circle(a,y,4,"#fff",teal,1.4);}
    else arrow(a,y,r,motion,teal);
    arrow(b,y,wheel??s,motion,blue,Math.PI);
  }else{
    const phase=Math.PI+Math.PI/q;
    wheelShape(a,r,p,first,teal,"#c3e8dc","#87b9ab");
    wheelShape(b,s,q,last+phase,blue,"#cae0f8","#8dafcf");
    arrow(a,y,r,motion,teal);arrow(b,y,s,-motion,blue);
    circle(a+r,y,4,gold,"#fff",1.3);
  }
  line(11,h-35,w-11,h-35,"#e0e8e8");
  for(const [left,value,color] of [[!chain,turnIn,teal],[chain,turnOut,blue]]){
    const amount=Math.abs(value)<1e-8?"零位":(value>0?"顺时针":"逆时针")+" "+brief(Math.abs(value)/360)+" 圈";
    label(amount,left?12:w-12,h-17,color,left?"left":"right",compact?11:13,w/2-14);
  }
}

export function drive(lab){
  const {input,defaults}=lab.scene,chain=input.driveType==="chain";
  const draw=lab.canvasView(lab.stage,(ctx,w,h,s)=>drawDrive(ctx,w,h,lab.scene,s,input.direction));
  const canvas=lab.stage.querySelector("canvas");
  canvas.style.minHeight="248px";
  canvas.setAttribute("aria-label",input.bicycle?"拖动脚踏看链条和后轮，也可用方向键调整":"拖动齿轮看另一轮的转动，也可用方向键调整");
  canvas.tabIndex=0;
  const metrics=lab.stage.parentElement.querySelector(".metrics");
  metrics.style.gridTemplateColumns="repeat(auto-fit,minmax(min(100%,max(121px,29%)),1fr))";
  lab.control("teethIn",input.bicycle?"前盘齿数":"主动轮齿数",8,120,1," 齿");
  lab.control("teethOut",input.bicycle?"后链轮齿数":"从动轮齿数",8,120,1," 齿");
  lab.control("rpmIn",input.bicycle?"踩踏转速":"主动轮转速",0,Math.max(120,defaults.rpmIn*1.5),.1," r/min");
  const durationFactor=state=>Math.max(1,Math.ceil(state.rpmIn*Math.max(1,state.teethIn/state.teethOut)/45));
  const sign=input.direction??1;
  let frame=0,previous=0,reported=0;
  const play=lab.button("转动演示",()=>{
    if(frame){stop();return;}
    if(!lab.state.rpmIn)return;
    play.textContent="暂停";frame=requestAnimationFrame(tick);
  },true);
  function stop(){
    if(frame){cancelAnimationFrame(frame);frame=0;previous=0;lab.set({});}
    play.textContent="转动演示";
  }
  function tick(now){
    if(previous){
      const dt=Math.min(.08,(now-previous)/1000);
      const turnIn=lab.state.turnIn+sign*dt*6*lab.state.rpmIn/durationFactor(lab.state);
      const notify=now-reported>=220;
      lab.set({turnIn},notify);if(notify)reported=now;
    }
    previous=now;frame=requestAnimationFrame(tick);
  }
  lab.button(input.bicycle?"踩一圈":"转一圈",()=>{stop();lab.set({turnIn:lab.state.turnIn+360*sign});});
  lab.button("回零",()=>{stop();lab.set({turnIn:0});});
  canvas.onkeydown=e=>{
    const n=({ArrowRight:1,ArrowLeft:-1,ArrowUp:1,ArrowDown:-1,Home:0})[e.key];
    if(typeof n!=="number")return;
    e.preventDefault();stop();
    const turn=n===0?0:lab.state.turnIn+n*360/lab.state.teethIn;
    lab.set({turnIn:input.bicycle?Math.max(0,turn):turn});
  };
  dragOnCanvas(lab.stage,(x,y,w,h)=>{
    const {a,b,y:cy,r,s,crank}=driveLayout(w,h,chain,lab.state,input.bicycle);
    const dIn=Math.hypot(x-a,y-cy),dOut=Math.hypot(x-b,y-cy);
    const driver=dIn<=(input.bicycle?crank+23:r+14)&&(input.bicycle||dIn-r<=dOut-s);
    if(!driver&&(input.bicycle||dOut>s+15))return;
    const cx=driver?a:b;
    if(Math.hypot(x-cx,y-cy)<3)return;
    stop();
    const scale=driver?1:(chain?1:-1)*lab.state.teethOut/lab.state.teethIn;
    const start=lab.state.turnIn;
    let angle=Math.atan2(y-cy,x-cx),sweep=0;
    return (u,v)=>{
      if(Math.hypot(u-cx,v-cy)<3)return;
      const next=Math.atan2(v-cy,u-cx);
      const delta=Math.atan2(Math.sin(next-angle),Math.cos(next-angle));
      angle=next;sweep+=delta;
      // Some touch devices round a pointer-down and a pointer-move to
      // different pixels. Close the loop only upon reaching the grab point.
      const loops=Math.round(sweep/tau);
      const closed=loops!==0&&Math.hypot(u-x,v-y)<1.5&&Math.abs(sweep-loops*tau)<.04;
      const turn=start+scale*(closed?loops*360:sweep*360/tau);
      if(delta)lab.set({turnIn:input.bicycle?Math.max(0,turn):turn});
    };
  });
  return {stop,cues:{
    mesh:()=>({turnIn:0}),
    roll:()=>({turnIn:sign*360/lab.state.teethIn}),
    compare:()=>({turnIn:defaults.turnIn||360*sign}),
  },render(state){
    draw(state);
    const m=driveReading(input,state),factor=durationFactor(state);
    play.disabled=state.rpmIn===0;
    const instruction=input.bicycle?"顺时针拖动右侧脚踏，跟着橙色链节看后轮。":chain?"拖动任意链轮，观察橙色链节沿直线和圆弧移动。":"拖动任意齿轮，观察橙色切点两侧的运动。";
    const speed=factor>1?"演示放慢至 1/"+factor+"，读数按实际转速。":"";
    const status=instruction+speed;
    if(lab.status.textContent!==status)lab.status.textContent=status;
    return m;
  }};
}
