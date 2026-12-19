// Declarations only. All user- and model-supplied text is rendered as text.
import {anchor,interpolate,railCoordinates} from "./joints.mjs";
import {carriageReading,stationText,rockerReading,transferPhase,transferReading,transferChapter,relationReadings} from "./workshop-motion.mjs";
import {clamp} from "./models.mjs";

const TAU=2*Math.PI;
const palette=["#007767","#2468af","#bd5d21","#8360b5","#167e9e","#a54d65","#4b7450","#916224","#4c607a"];
const mix=(a,b,t)=>a+(b-a)*t;
export function frameAt(frames,progress,assembly){
  const position=clamp(Number.isFinite(progress)?progress:0,0,100);
  const at=position*(frames.length-1)/100;
  const a=frames[Math.floor(at)],b=frames[Math.ceil(at)];
  const poses=interpolate(a.poses,b.poses,at%1,frames[0].joints,frames[0]);
  if(assembly==="transfer"){
    const phase=transferPhase(position);
    poses[1][5]=phase==="intake"?100:0;
    poses[4][5]=phase==="outlet"?100:0;
    return {index:transferChapter(position),poses};
  }
  return {index:Math.round(at),poses};
}

// Project the same material point the learner pressed, not just the centre.
// Use the renderer's constrained poses. A straight chord misses the arc of
// a hinged rod and vanishes altogether for a complete turn.
const tracks=new WeakMap();
function motionTrack(frames){
  if(tracks.has(frames))return tracks.get(frames);
  const track=[{p:0,poses:frameAt(frames,0).poses}],last=frames.length-1;
  for(let i=0;i<last;i++){
    const turn=Math.max(...frames[i].poses.map((a,j)=>Math.abs(frames[i+1].poses[j][4]-a[4])));
    const steps=Math.max(24,Math.ceil(turn/6));
    for(let j=1;j<=steps;j++){
      const p=(i+j/steps)*100/last;
      track.push({p,poses:frameAt(frames,p).poses});
    }
  }
  tracks.set(frames,track);
  return track;
}
function relative([u,v,w,h,turn],x,y){
  const a=turn*Math.PI/180,c=Math.cos(a),s=Math.sin(a);
  return [2*((x-u)*c+(y-v)*s)/w,2*((y-v)*c-(x-u)*s)/h];
}
// Coordinates match shape(), including the gauge's semicircular scale and
// the valve's changing aperture. Off-centre grabs keep their relative offset.
export function handlePoint([x,y,w,h,turn,amount],handle){
  const f=amount/100;
  let {u,v}=handle;
  switch(handle.kind){
    case "level":v=1-2*f;break;
    case "needle":{
      const a=(1+f)*Math.PI,r=Math.min(w/2,h*.76)*.71;
      u=2*r*Math.cos(a)/w;v=.71*Math.sin(a);break;
    }
    case "valve":u*=f;v*=f;break;
    case "glow":u*=1+f;v*=1+f;break;
    case "core":u*=.1+.26*f;v*=.1+.26*f;break;
    case "membrane":u=2*f-1;break;
    case "wave":v=.1+.88*f;break;
  }
  return anchor([x,y,w,h,turn],u,v);
}
function handlePath(frames,id,kind,u,v){
  const handle={kind,u,v};
  let span=0;
  const points=[];
  for(const {p,poses} of motionTrack(frames)){
    const [x,y]=handlePoint(poses[id],handle);
    if(points.length)span=Math.max(span,Math.hypot(x-points[0][0],y-points[0][1]));
    points.push([x,y,p]);
  }
  return {...handle,points,span};
}
// On the return stroke the same slider position represents a different
// crank angle. Keep a stroke until the finger reaches its turning point.
function strokePath(frames,id,handle,angle){
  const c=Math.cos(angle),s=Math.sin(angle);
  const project=([x,y])=>c*x+s*y;
  const at=p=>project(handlePoint(frameAt(frames,p).poses[id],handle));
  const knots=[{p:0,q:at(0)}];
  const {points}=handle;
  let lastSign=0,prev=0;
  for(let i=1;i<points.length;i++){
    const step=project(points[i])-project(points[i-1]);
    if(Math.abs(step)<1e-10){
      // A dwell has no unique inverse. Leave it on the nearest-pose path.
      if(i-prev>1)return handle;
      continue;
    }
    const sign=Math.sign(step);
    if(lastSign&&sign!==lastSign){
      let lo=points[prev-1][2],hi=points[i][2];
      for(let n=0;n<40;n++){
        const a=mix(lo,hi,1/3),b=mix(lo,hi,2/3);
        if(lastSign*(at(a)-at(b))>0)hi=b;else lo=a;
      }
      const p=(lo+hi)/2;
      knots.push({p,q:at(p)});
    }
    lastSign=sign;prev=i;
  }
  knots.push({p:100,q:at(100)});
  handle.travel={knots,at,project};
  return handle;
}
function scrubSlider({knots,at,project},x,y,start,direction,snap){
  let i=1;
  while(i<knots.length-1 && (knots[i].p<start-1e-6||
    Math.abs(start-knots[i].p)<1e-6&&direction>=0))i++;
  const q=project([x,y]);
  // An offset crank can begin a fraction of a pixel before a reversal.
  // Crossing a subpixel stroke must not strand a touch on the first pose.
  const tiny=knots[i].q-knots[i-1].q;
  if(Math.abs(tiny)<snap){
    if(i<knots.length-1 && direction>=0 && (q-knots[i-1].q)*tiny<0)i++;
    else if(i>1 && direction<=0 && (q-knots[i].q)*tiny>0)i--;
  }
  const a=knots[i-1],b=knots[i],sign=Math.sign(b.q-a.q);
  const edge=Math.min(snap,.08*Math.abs(b.q-a.q));
  if((q-a.q)*sign<=(a.p===0?0:edge))return a.p;
  if((b.q-q)*sign<=(b.p===100?0:edge))return b.p;
  let lo=a.p,hi=b.p;
  for(let n=0;n<33;n++){
    const mid=(lo+hi)/2;
    if((at(mid)-q)*sign<0)lo=mid;else hi=mid;
  }
  return (lo+hi)/2;
}
export function workshopHandle(frames,id,actor,progress=0,grab){
  const pose=frameAt(frames,progress).poses[id];
  if(!pose)return null;
  const [, ,w,h]=pose;
  const changes=j=>motionTrack(frames).some(f=>Math.abs(f.poses[id][j]-frames[0].poses[id][j])>1e-6);
  const [u,v]=grab?relative(pose,...grab):[0,0];
  const trace=(kind,x=0,y=0)=>handlePath(frames,id,kind,x,y);
  const slide=frames[0].joints?.find(j=>j.part===id&&j.kind==="slide");
  if(slide){
    const handle=trace("move",u,v);
    return handle.span>.05?strokePath(frames,id,handle,frames[0].poses[slide.base][4]*Math.PI/180):null;
  }
  const rocker=frames[0].joints?.find(j=>j.part===id&&j.kind==="rocker");
  if(rocker){
    const [a,b]=rocker.at;
    let handle=grab?trace("turn",u,v):null;
    if(!handle||handle.span<.6)handle=trace("turn",-a,-b);
    if(handle.span<.05)return null;
    // On a short arc a projection along the tangent at the middle angle
    // is strictly monotone in the rocker's angle. It has the same reversal
    // points as the grabbed spot, even for a non-terminal grab.
    const angles=motionTrack(frames).map(f=>f.poses[id][4]);
    const low=Math.min(...angles),high=Math.max(...angles);
    if(high-low>155)return handle;
    const axis=Math.atan2((handle.v-b)*h,(handle.u-a)*w)+(low+high)*Math.PI/360;
    return strokePath(frames,id,handle,axis+Math.PI/2);
  }
  const resize=changes(2)||changes(3),turn=changes(4)||frames[0].joints?.some(j=>j.kind==="bar"&&j.part===id);
  const action=turn?"turn":resize?"resize":"move";
  const {shape}=actor;
  if(changes(5)){
    let signal;
    if(shape==="vessel")signal=trace("level",grab?clamp(u,-.95,.95):.72);
    if(shape==="gauge")signal=trace("needle");
    if(shape==="valve")signal=trace("valve",w>=h?(u<0?-1:1):0,h>w?(v<0?-1:1):0);
    if(shape==="membrane"&&h>2*w)signal=trace("membrane");
    if(shape==="wave")signal=trace("wave",-1/6);
    if(shape==="cell")signal=trace("core",Math.min(w,h)/w);
    if(shape==="lamp"||shape==="heat")signal=trace("glow",u<0?-1:1);
    if(signal?.span>.1&&!resize&&!turn)return signal;
  }
  if(grab){
    const point=trace(action,clamp(u,-1,1),clamp(v,-1,1));
    if(point.span>.12 && (!(turn||resize)||point.span>.6))return point;
  }
  if(!turn&&!resize){
    const center=trace("move");
    return center.span>.05?center:null;
  }
  // At a true pivot or a stationary centre there is no inverse. Choose a
  // visible edge whose travel best expresses this particular movement.
  if((shape==="wheel"||shape==="fan")&&turn){
    const drive=frames[0].joints?.find(j=>j.kind==="bar"&&j.base===id);
    if(drive){
      const pin=trace("turn",...drive.on);
      if(pin.span>.1)return pin;
    }
    const rim=trace("turn",.8*Math.min(w,h)/w);
    if(rim.span>.1)return rim;
  }
  const oval=["balloon","drop","leaf"].includes(shape);
  const edges=[...(oval?[[.86,.38],[-.86,.38]]:[[1,0],[-1,0]]),[0,-1],[0,1]].map(([x,y])=>trace(action,x,y));
  const best=edges.reduce((a,b)=>a.span>=b.span?a:b);
  if(shape==="rod" && frames[0].joints?.some(j=>j.base===id&&Math.hypot(j.on[0]-best.u,j.on[1]-best.v)<.2))
    return trace(action,.62*best.u,.62*best.v);
  return best.span>.05?best:null;
}

export function projectHandle(frames,id,x,y,start,handle,direction=0,snap=0){
  if(!frames[0]?.poses[id]||![x,y,start].every(Number.isFinite))return null;
  let target=handle??handlePath(frames,id,"move",0,0);
  if(target.span<.05)target=workshopHandle(frames,id,{},start);
  if(!target)return null;
  if(target.travel)return scrubSlider(target.travel,x,y,start,direction,snap);
  const {points}=target;
  const candidates=[];
  for(let i=1;i<points.length;i++){
    const [ax,ay,a]=points[i-1],[bx,by,b]=points[i];
    const dx=bx-ax,dy=by-ay,len=dx*dx+dy*dy;
    if(len<1e-15)continue;
    const t=clamp(((x-ax)*dx+(y-ay)*dy)/len,0,1);
    const p=mix(a,b,t),dist=(ax+t*dx-x)**2+(ay+t*dy-y)**2;
    candidates.push({p,lo:a,hi:b,dist});
  }
  // Chords of the outgoing and returning arcs generally have different
  // lengths. Compare the true local minima before picking a stroke, or a
  // subpixel touch offset can teleport a grab to the return journey.
  const nearest=candidates.filter((c,i)=>c.dist<=(candidates[i-1]?.dist??Infinity)&&
    c.dist<=(candidates[i+1]?.dist??Infinity));
  let best=Infinity,result=null;
  const at=p=>handlePoint(frameAt(frames,p).poses[id],target);
  const rank=c=>c.dist+.00005*Math.abs(start-c.p);
  nearest.sort((a,b)=>rank(a)-rank(b));
  for(const {p,lo,hi} of nearest.slice(0,12)){
    let progress=p;
    for(let i=0;i<4;i++){
      const [px,py]=at(progress);
      if((px-x)**2+(py-y)**2<1e-16)break;
      const a=Math.max(lo,progress-.0001),b=Math.min(hi,progress+.0001);
      const [ax,ay]=at(a),[bx,by]=at(b);
      const dx=bx-ax,dy=by-ay;
      if(dx*dx+dy*dy<1e-20)break;
      const next=clamp(progress+(b-a)*((x-px)*dx+(y-py)*dy)/(dx*dx+dy*dy),lo,hi);
      if(Math.abs(next-progress)<1e-10)break;
      progress=next;
    }
    const [px,py]=at(progress);
    const reverse=direction && (progress-start)*direction<0;
    const score=(x-px)**2+(y-py)**2+Math.abs(start-progress)*.00005+(reverse ? .000005 : 0);
    if(score<best){best=score;result=progress;}
  }
  return result;
}
function path(c,points,color,w,dashes=[]){
  c.beginPath();c.lineJoin="round";c.lineCap="round";c.setLineDash(dashes);
  for(const [x,y] of points)c.lineTo(x,y);
  c.strokeStyle=color;c.lineWidth=w;c.stroke();c.setLineDash([]);
}
function box(c,x,y,w,h,r,fill,stroke,size=.35){
  c.beginPath();c.roundRect(x,y,w,h,Math.max(0,r));finish(c,fill,stroke,size);
}
function ellipse(c,x,y,rx,ry,fill,stroke,size=.36){
  c.beginPath();c.ellipse(x,y,rx,ry,0,0,TAU);finish(c,fill,stroke,size);
}
function finish(c,fill,stroke,w){
  if(fill){c.fillStyle=fill;c.fill();}
  if(stroke){c.lineWidth=w;c.strokeStyle=stroke;c.stroke();}
}
function head(c,x,y,r,color){
  c.save();c.translate(x,y);c.rotate(r);
  path(c,[[-1.1,-.87],[0,0],[-1.1,.87]],color,.45);
  c.restore();
}
function steel(c,w,h,col){
  const g=c.createLinearGradient(-w/2,-h/2,-w/2,h/2);
  g.addColorStop(0,col+"8a");g.addColorStop(.4,"#fdfefe");g.addColorStop(1,col+"a6");
  return g;
}
function shape(c,actor,[x,y,w,h,angle,amount],col,selected,rim,open,drive){
  const r=Math.min(w,h)/2,f=amount/100,l=-w/2,t=-h/2,rr=w/2,b=h/2;
  c.save();c.translate(x,y);c.rotate(angle*Math.PI/180);
  if(selected){
    if(["wheel","fan","gauge","ball","cell","heat","lamp","seed","lens"].includes(actor.shape)){
      const round=actor.shape==="wheel"||actor.shape==="fan";
      ellipse(c,0,0,(round?r:rr)+.95,(round?r:b)+.95,col+"0b",col+"55",.29);
    }else box(c,l-1.45,t-1.45,w+2.9,h+2.9,1.7,col+"0b",col+"68",.34);
  }
  const light=col+"22";
  switch(actor.shape){
    case "air":{
      ellipse(c,0,0,rr,b,"#8ac4ea2b");
      for(let i=1;i<38;i++){
        const k=Math.sqrt(i/40);
        ellipse(c,rr*k*Math.cos(i*2.4),b*k*Math.sin(i*2.4),.22,.22,col+"b2");
      }
      break;
    }
    case "hand":
      c.scale(w/10,h/12);
      for(let i=0;i<4;i++)box(c,-3.45+i*1.9,-4.7-[0,1.2,.55,-.7][i],1.8,6,.9,"#eab980","#b37b4b",.17);
      c.save();c.rotate(-.6);box(c,-4.35,-4,2,6,.94,"#edbc87","#b37b4b",.17);c.restore();
      box(c,-3.58,-1.4,7.5,6,1.9,"#edbc87");box(c,-2.7,3.4,5.6,2.6,.35,col);break;
    case "membrane":{
      if(h>2*w){
        c.beginPath();c.moveTo(0,t);c.quadraticCurveTo(w*(f-.5)*2,0,0,b);
        finish(c,null,col,Math.min(w,.98));
        for(const v of [t,b])ellipse(c,0,v,.7,.7,"white",col,.29);
        break;
      }
      const a=rim?rim[0]-x-rim[2]/2:l,z=rim?rim[0]-x+rim[2]/2:rr,d=rim?rim[1]-y+rim[3]/2:0;
      c.beginPath();c.moveTo(a,d);c.quadraticCurveTo((a+z)/2,-d,z,d);
      finish(c,null,col,Math.min(1.35,h));
      for(const u of [a,z])ellipse(c,u,d,.68,.68,"#fff",col);
      break;
    }
    case "bottle":{
      const neck=w*.14;
      c.beginPath();c.moveTo(-neck,t);c.lineTo(-neck,t+h*.1);c.quadraticCurveTo(l,t+h*.18,l,t+h*.35);
      c.lineTo(l,b);if(open)c.moveTo(rr,b);else c.lineTo(rr,b);
      c.lineTo(rr,t+h*.35);c.quadraticCurveTo(rr,t+h*.18,neck,t+h*.1);c.lineTo(neck,t);
      finish(c,"#94cce11c","#587f89",.56);break;
    }
    case "funnel":
      for(const dir of [-1,1])path(c,[[dir*rr,t],[dir*rr*.2,h*.25],[dir*rr*.2,b]],"#618a95",.79);
      break;
    case "grains":
      for(let i=1;i<=35;i++){
        const k=Math.sqrt(i/37),r0=.112*r;
        ellipse(c,rr*k*Math.cos(i*2.4),b*k*Math.sin(i*2.4),r0,r0,"#dcac67","#9c6d32",.1);
      }
      break;
    case "arc":
      if(actor.masonry){
        const at=u=>[rr*Math.sin(Math.PI*u/2),b-h*Math.cos(Math.PI*u/2)];
        const blocks=Array.from({length:47},(_,i)=>at((i-23)/23));
        path(c,blocks,"#8c765c",4.9);path(c,blocks,"#eed7b9",4.3);
        for(let i=-8;i<=8;i++){
          const u=(i+.5)/8.5,[x,y]=at(u),a=Math.atan2(h*Math.sin(u*Math.PI/2),rr*Math.cos(u*Math.PI/2));
          const dx=Math.sin(a)*2.18,dy=Math.cos(a)*2.18;
          path(c,[[x-dx,y+dy],[x+dx,y-dy]],"#8c765c",.27);
        }
        for(const side of [-1,1]){
          path(c,Array.from({length:19},(_,i)=>at(side*i/18)),"#a24617",.41);
          for(const phase of [.33,.64,.89]){
            const [x,y]=at(side*phase),[x2,y2]=at(side*(phase+.01));
            head(c,x,y,Math.atan2(y2-y,x2-x),"#923d19");
          }
          const [sx,sy]=at(side);
          path(c,[[sx,sy],[sx+side*5,sy+3]],"#a24617",.52);
          head(c,sx+side*5,sy+3,Math.atan2(3,side*5),"#923d19");
        }
        break;
      }
      c.beginPath();c.moveTo(l,b);c.bezierCurveTo(l,b-h*1.33,rr,b-h*1.33,rr,b);finish(c,null,col,.82);break;
    case "box":
      if(open){path(c,[[l,b],[l,t],[rr,t],[rr,b]],actor.color??"#678a8a",.65);break;}
      box(c,l,t,w,h,1.6,actor.color?light:"#d5e6e532",actor.color??"#678a8a",.55);
      box(c,l+.57,t+.57,w-1.14,h-1.14,1.2,null,"#ffffff",.37);
      break;
    case "vessel":{
      if(f>0){
        const surface=b-h*f,g=c.createLinearGradient(0,surface,0,b);
        g.addColorStop(0,"#9adbeaaf");g.addColorStop(1,"#3d9fbac2");
        box(c,l,surface,w,h*f,.35,g);
        path(c,[[l,surface],[rr,surface]],"#2188a8",.38);
      }
      if(open){
        for(const side of [l,rr])path(c,[[side,t],[side,b]],"#668288",.82);
        break;
      }
      path(c,[[l,t],[l,b],[rr,b],[rr,t]],"#668288",.82);
      path(c,[[l,t],[l,b],[rr,b],[rr,t]],"#d7e6ea",.29);
      break;
    }
    case "valve":{
      const vertical=h>w;
      if(vertical)c.rotate(Math.PI/2);
      const d=Math.max(w,h)/2;
      box(c,-d,-r,2*d,2*r,.5,"#ebf1ef","#577b78");
      for(const side of [-1,1]){
        const width=(1-f)*d;
        if(width>0)box(c,side===1?d-width:-d,-r,width,2*r,.3,"#6c8a88");
      }
      ellipse(c,0,0,.84,.84,f>.5?"#029975":"#a75331","#fff",.24);
      break;
    }
    case "wheel":
    case "fan":{
      const rim=c.createRadialGradient(-.25*r,-.36*r,.12*r,0,0,r);
      rim.addColorStop(0,"#ffffff");rim.addColorStop(.84,"#f3f9f8");rim.addColorStop(1,col+"28");
      ellipse(c,0,0,r,r,rim,col,.54);
      if(actor.shape==="wheel"&&r>=4)ellipse(c,0,0,r-.85,r-.85,null,col+"80",.19);
      for(let j=0;j<6;j++){
        c.rotate(TAU/6);
        if(actor.shape==="wheel")path(c,[[0,0],[r-.4,0]],col+"80",.38);
        else {c.beginPath();c.moveTo(0,0);c.bezierCurveTo(1,-r,1,-r,r*.66,-r*.5);c.quadraticCurveTo(r*.46,0,0,0);finish(c,col+"99");}
      }
      ellipse(c,0,0,r*.21,r*.21,col,"#fff",.28);
      if(actor.shape==="wheel"&&r>=4)ellipse(c,0,0,r*.086,r*.086,"#e7f0ef",col+"aa",.19);
      if(!drive)ellipse(c,r*.8,0,.76,.76,actor.color??"#d26a26","#fff",.3);
      break;
    }
    case "heat":
    case "lamp":
    case "ball":{
      const warm=actor.shape!=="ball",color=actor.color??(warm?"#e59c32":col);
      const g=c.createRadialGradient(-r*.36,-r*.46,0,0,0,r);
      g.addColorStop(0,"#fff");g.addColorStop(.6,color+"ad");g.addColorStop(1,color);
      if(warm)ellipse(c,0,0,rr*(1+f),b*(1+f),"rgba(242,173,52,"+f*.25+")");
      ellipse(c,0,0,rr,b,warm&&!amount?"#f5f7f9":g,warm?"#aa7935":col);
      break;
    }
    case "person":
      c.scale(w/10,h/20);
      ellipse(c,0,-7.5,2.1,2.2,"#de9e72","#83533c",.24);
      path(c,[[-2.6,9],[-1,2],[1,2],[2.6,9]],"#304b61",1.55);
      path(c,[[-4.4,1.8],[-2,-3.8],[2,-3.8],[4.4,1.8]],col,1.2);
      box(c,-2.2,-5,4.4,8,1.3,col);break;
    case "soil":{
      const soil=c.createLinearGradient(0,0,0,26);
      soil.addColorStop(0,"#f2e2c5");soil.addColorStop(1,"#f7f1e200");
      box(c,l,0,w,Math.max(1,60-y),0,soil);
      path(c,[[l,0],[rr,0]],"#a47a43",.6);
      for(let i=1;i<=38;i++)ellipse(c,l+w*((i*.7629)%1),(i*2.13)%10,.23,.13,"#ad885b87");
      break;
    }
    case "seed":
      ellipse(c,0,0,rr,b,"#cf9462","#774725");
      c.beginPath();c.moveTo(-rr*.7,b*.12);c.quadraticCurveTo(0,b*.57,rr*.65,-b*.12);
      finish(c,null,"#f8dfbf",.55);break;
    case "stem":
    case "root":{
      const root=actor.shape==="root",ink=root?"#a77743":"#43844d";
      c.beginPath();c.moveTo(0,t);c.bezierCurveTo(-rr,t+h*.44,rr,b-h*.4,0,b);
      finish(c,null,ink,Math.min(1.65,w*.46));
      if(root)for(const d of [-1,1])path(c,[[0,h*.02],[d*rr,b*.72]],ink,.35);
      if(actor.shoot&&h>4)for(const side of [-1,1]){
        const u=Math.min(2,h*.14);
        c.save();c.translate(side*u,t+u/2);c.rotate(side*-.48);
        ellipse(c,0,0,u*1.28,u*.53,"#86bc6d","#44873f",.24);c.restore();
      }
      break;
    }
    case "cloud":
      for(const [u,v,k] of [[-.48,.18,.51],[.48,.18,.51],[0,-.17,.72]])
        ellipse(c,u*rr,v*b,k*rr,k*b,"#bedde8");
      break;
    case "cell":
      ellipse(c,0,0,rr,b,light,col);ellipse(c,0,0,.5*r,.5*r,col+"66");
      ellipse(c,0,0,(.1+.26*f)*r,(.1+.26*f)*r,col);
      break;
    case "balloon":
    case "drop":
    case "leaf":{
      c.beginPath();c.moveTo(0,t);c.bezierCurveTo(w*.2,t+h*.18,w*.95,b,0,b);
      c.bezierCurveTo(-w*.95,b,-w*.2,t+h*.18,0,t);
      finish(c,col+"63",col,.42);
      if(actor.shape==="leaf"){
        path(c,[[0,b],[0,t+h*.12]],col,.43);
        for(const side of [-1,1])path(c,[[0,h*.22],[side*w*.27,-h*.02]],col,.26);
      }else ellipse(c,-.18*w,h*.1,.06*w,h*.13,"#ffffffbf");
      break;
    }
    case "lens":
      ellipse(c,0,0,rr,b,"#aff0f573","#36879d");path(c,[[0,t],[0,b]],"#ffffffe0",.4);break;
    case "car":
    case "boat":{
      if(actor.shape==="car"){
        box(c,l,-h*.16,w,h*.48,.7,col);
        for(const p of [-.29,.29])ellipse(c,w*p,h*.28,r*.4,r*.4,"#334d52","#e5eeee",.35);
      }else{
        c.beginPath();c.moveTo(l,0);c.lineTo(rr,0);c.lineTo(.32*w,b);c.lineTo(-.35*w,b);c.closePath();finish(c,col);
      }
      box(c,-.28*w,t,w*.48,h*.56,.7,"white",col);
      box(c,-.2*w,t+h*.11,w*.32,h*.24,.15,"#507789");
      break;
    }
    case "spring":
      path(c,Array.from({length:21},(_,i)=>[l+w*i/20,(i===0||i===20)?0:(i%2===0?-.4:.4)*h]),col,.43);break;
    case "gauge":{
      const g=Math.min(rr,h*.76);
      ellipse(c,0,0,rr,b,"#fff",col);
      for(let i=0;i<=10;i++){
        const a=Math.PI*(1+i/10);
        path(c,[[Math.cos(a)*rr*.68,Math.sin(a)*b*.68],[Math.cos(a)*rr*.82,Math.sin(a)*b*.82]],"#51676e",.26);
      }
      path(c,[[0,0],[Math.cos((1+f)*Math.PI)*g*.71,Math.sin((1+f)*Math.PI)*b*.71]],actor.color??"#bf552a",.5);
      ellipse(c,0,0,.64,.64,col);break;
    }
    case "wave":
      path(c,Array.from({length:91},(_,i)=>[l+w*i/90,Math.sin(i*TAU/30)*h*(.05+.44*f)]),col,.45);break;
    case "arrow":
      path(c,[[l,0],[rr,0]],col,.38+f*.7);head(c,rr,0,0,col);break;
    case "piston":
      box(c,l,t,w,h,.4,steel(c,w,h,col),col);
      path(c,[[l*.81,t],[l*.81,b]],"#395f61",.64);break;
    case "block":
      if(/吊钩|挂钩|弯钩|钩子|^钩$|hook/i.test(actor.label)){
        c.beginPath();c.moveTo(0,t);c.lineTo(0,t*.1);
        c.bezierCurveTo(-w*.52,0,-w*.43,h*.44,0,h*.43);
        c.quadraticCurveTo(w*.37,h*.4,w*.36,h*.03);
        finish(c,null,col,.92);ellipse(c,0,t+.45,.62,.62,"white",col,.34);
        break;
      }
      if(/小桶|水桶|吊桶|空桶|bucket/i.test(actor.label)){
        c.beginPath();c.moveTo(l*.92,t*.46);c.quadraticCurveTo(0,t*1.57,rr*.92,t*.46);
        finish(c,null,"#536c72",.4);
        c.beginPath();c.moveTo(l,t*.48);c.lineTo(l*.74,b);c.lineTo(rr*.74,b);c.lineTo(rr,t*.48);c.closePath();
        finish(c,steel(c,w,h,col),col,.32);
        ellipse(c,0,t*.48,rr,h*.09,"#fafdfd",col,.34);
        break;
      }
      if(/轿厢|升降机|电梯/.test(actor.label)){
        box(c,l,t,w,h,.8,"#fff",col,.36);
        box(c,l+w*.09,t+h*.25,w*.82,h*.75,.2,steel(c,w,h,col),col,.22);
        path(c,[[0,t+h*.25],[0,b]],col,.2);
        box(c,-w*.15,t+h*.08,w*.3,h*.09,.24,col);
        break;
      }
      if(/对重|砝码|配重/.test(actor.label)){
        path(c,[[0,t],[0,b]],col,.78);
        for(let i=0;i<3;i++)box(c,l,t+h*(i+.13)/3,w,h*.28,.42,steel(c,w,h*.4,col),col,.25);
        break;
      }
      box(c,l,t,w,h,.96,actor.color??steel(c,w,h,col),col);
      break;
    case "screen":
      box(c,l,t,w,h,.96,actor.color??steel(c,w,h,col),col);
      box(c,l+.64,t+.64,w-1.28,h-1.28,.6,"#264f60");
      break;
    case "pipe":case "surface":case "wall":case "rod":
      box(c,l,t,w,h,.35,steel(c,w,h,col),col);
      if(actor.shape==="surface"||actor.shape==="wall")path(c,[[l,t],[rr,t]],col,.57);
      break;
  }
  c.restore();
}
function connector(c,link,poses,progress,lit,actors){
  const anchor=id=>{
    const [x,y,,h,angle]=poses[id];
    if(actors[id].shape==="balloon"&&link.kind==="pipe"){
      const a=angle*Math.PI/180;
      return [x+Math.sin(a)*h/2,y-Math.cos(a)*h/2];
    }
    return [x,y];
  };
  const a=anchor(link.from-1),b=anchor(link.to-1);
  const points=[a.slice(0,2),...(link.via||[]),b.slice(0,2)];
  const color=lit?"#287875":"#82999d";
  switch(link.kind){
    case "flow":
    case "pipe":
      path(c,points,"#6c949e",1.72);
      path(c,points,"#deeff1",1.1);
      if(link.kind==="pipe")break;
      c.lineDashOffset=-progress*.48;path(c,points,"#238695",.7,[1.9,1.6]);c.lineDashOffset=0;
      break;
    case "force":
      path(c,points,lit?"#ae5021":"#976a46",lit?.79:.48);
      break;
    case "rod":
      path(c,points,"#5e747b",1);path(c,points,"#c2d1d5",.42);break;
    case "spring":{
      const [x,y]=a,dx=b[0]-x,dy=b[1]-y,l=Math.hypot(dx,dy)||1;
      path(c,Array.from({length:23},(_,i)=>{
        const k=i===0||i===22?0:(i%2?1.65:-1.65);
        return [x+dx*i/22-dy*k/l,y+dy*i/22+dx*k/l];
      }),color,.38);break;
    }
    default:path(c,points,link.kind==="ray"?"#d57324":color,.44,link.kind==="dash"?[1.2,.8]:[]);
  }
  if(link.kind==="ray"||link.kind==="flow"||link.kind==="force"){
    const ink=link.kind==="flow"?"#166779":"#ae5021";
    for(let i=1;i<points.length;i++){
      const p=points[i-1],q=points[i],dx=q[0]-p[0],dy=q[1]-p[1];
      if(Math.hypot(dx,dy)<3)continue;
      const t=lit?.32+.38*((progress*.05)%1):.57;
      head(c,mix(p[0],q[0],t),mix(p[1],q[1],t),Math.atan2(dy,dx),ink);
    }
  }
}
// Test both sets of separating axes. An inclined rod or connector need
// not reserve its entire bounding rectangle. When no free space remains,
// keep the active button in the legend instead of covering the apparatus.
export function labelPlacement(poses,id,width,height,shape,physical=poses.length){
  const a=width/2,b=height/2;
  if(!(a>0&&a<49.5&&b>0&&b<29.5))return null;
  const bounds=poses.map(([x,y,w,h,angle])=>{
    const theta=angle*Math.PI/180,c=Math.cos(theta),s=Math.sin(theta);
    const C=Math.abs(c),S=Math.abs(s);
    return {x,y,c,s,w,h,rx:(C*w+S*h)/2,ry:(S*w+C*h)/2,
      along:w/2+C*a+S*b,across:h/2+S*a+C*b};
  });
  const {x,y,rx,ry}=bounds[id];
  let best;
  function consider(px,py0){
    const pos=clamp(px,a+.5,99.5-a),py=clamp(py0,b+.5,59.5-b);
    let score=Math.hypot(pos-x,py-y);
    if(best&&score>=best.score)return;
    for(const q of bounds){
      const u=pos-q.x,v=py-q.y;
      if(Math.abs(u)<a+q.rx+.8&&Math.abs(v)<b+q.ry+.8&&
         Math.abs(u*q.c+v*q.s)<q.along+.8&&Math.abs(v*q.c-u*q.s)<q.across+.8)return;
    }
    let bend;
    if(blocked(x,y,pos,py)){
      // Use one right-angle bend through a free aisle in a crowded assembly.
      // Both segments must clear their neighbours.
      if(Math.abs(pos-x)>rx+.5&&!blocked(x,y,pos,y)&&!blocked(pos,y,pos,py))bend=[pos,y];
      else if(Math.abs(py-y)>ry+.5&&!blocked(x,y,x,py)&&!blocked(x,py,pos,py))bend=[x,py];
      score=bend?Math.abs(x-pos)+Math.abs(y-py)+1:score+150;
      if(best&&score>=best.score)return;
    }
    best={pos,py,score,bend};
  }
  function blocked(ax,ay,bx,by){
    for(let i=0;i<physical;i++){
      if(i===id)continue;
      const q=bounds[i],dx=ax-q.x,dy=ay-q.y,u=bx-ax,v=by-ay;
      const sx=dx*q.c+dy*q.s,sy=dy*q.c-dx*q.s;
      if(ax===x&&ay===y&&Math.abs(sx)<=q.w/2+.3&&Math.abs(sy)<=q.h/2+.3)continue;
      let lo=0,hi=1;
      for(const [start,d,extent] of [[sx,u*q.c+v*q.s,q.w/2+.3],[sy,v*q.c-u*q.s,q.h/2+.3]]){
        if(Math.abs(d)<1e-9){
          if(Math.abs(start)>extent)lo=2;
        }else{
          const t=(-extent-start)/d,r=(extent-start)/d;
          lo=Math.max(lo,Math.min(t,r));hi=Math.min(hi,Math.max(t,r));
        }
      }
      if(lo<hi)return true;
    }
    return false;
  }
  for(const [dx,dy] of [[0,-1],[0,1],[1,0],[-1,0],[1,-1],[-1,-1],[1,1],[-1,1]])
    consider(x+dx*(rx+a+3),y+dy*(ry+b+3));
  if(!best||best.score>=150){
    // Nearby candidates can all be blocked at a crowded joint. Bound
    // work per frame even for plans with many bends and trail samples.
    for(let i=0;i<=20;i++)for(let j=0;j<=12;j++)consider(5*i,5*j);
  }
  if(!best)return null;
  // Intersect the leader with the real rotated boundary, not its bounding box.
  const pose=poses[id];
  const [u,v]=relative(pose,...(best.bend??[best.pos,best.py]));
  const elliptical=["gauge","ball","cell","heat","lamp","seed","lens"].includes(shape);
  const round=shape==="wheel"||shape==="fan";
  const extent=round?Math.hypot(u*pose[2],v*pose[3])/Math.min(pose[2],pose[3]):
    elliptical?Math.hypot(u,v):Math.max(Math.abs(u),Math.abs(v));
  const k=Math.max(1,extent);
  best.start=anchor(pose,u/k,v/k);
  return best;
}
// An authored rail specifies its centreline and stroke. Its rendered
// channel also needs to clear the carriage, including at an inclined angle.
export function guideEnvelope(rail,slider,scale=3){
  const delta=(slider[4]-rail[4])*Math.PI/180;
  const t=clamp(rail[3]/2,2/scale,1.1);
  const r=(slider[2]*Math.abs(Math.sin(delta))+slider[3]*Math.abs(Math.cos(delta)))/2+2/scale;
  return {r,t,height:2*r+3*t};
}
function guideRail(c,rail,slider,col,scale,openSide=0){
  const [x,y,w,,angle]=rail;
  const [q]=railCoordinates(rail,slider);
  c.save();c.translate(x,y);c.rotate(angle*Math.PI/180);
  const limit=w/2,{r,t,height}=guideEnvelope(rail,slider,scale);
  box(c,-limit,-r,w,2*r,.4,"#e8f0f4a0");
  path(c,[[-limit,0],[limit,0]],"#7f9a9f",1/scale,[5/scale,3/scale]);
  for(const sign of [-1,1]){
    if(sign===openSide)continue;
    const y=sign*(r+t/2);
    box(c,-limit,y-t/2,w,t,t/3,steel(c,w,t,"#748e93"),"#7d969b",1/scale);
    for(const end of [-limit,limit])path(c,[[end,y-sign*t],[end,y+sign*t]],col,1.6/scale);
  }
  const edge=(r+t/2)*(openSide===1?-1:1);
  path(c,[[-limit,edge],[q,edge]],col,1.9/scale);
  c.restore();
  return height;
}
function hinge(c,x,y,col,scale){
  const r=clamp(.9*scale,3.4,6.8)/scale;
  ellipse(c,x,y,r,r,"#fff",col,1.4/scale);
  ellipse(c,x,y,.48*r,.48*r,col);
}

// True common tangents. For a crossed belt the contact on the second
// pulley is on the opposite normal, and its arc winds the other way.
export function beltGeometry(a,b,crossed=false) {
  const r=a[2]/2, s=b[2]/2, dx=b[0]-a[0],dy=b[1]-a[1], d=Math.hypot(dx,dy);
  if(!(r>0&&s>0&&d>r+s))return null;
  const sign=crossed?-1:1, angle=Math.atan2(dy,dx), alpha=Math.acos((r-sign*s)/d);
  const line=side=>{
    const u=Math.cos(angle+side*alpha),v=Math.sin(angle+side*alpha);
    return [[a[0]+r*u,a[1]+r*v],[b[0]+sign*s*u,b[1]+sign*s*v]];
  };
  const offset=crossed?Math.PI:0;
  return {first:line(1),second:line(-1),
    arcA:[a[0],a[1],r,angle-alpha,angle+alpha,true],
    arcB:[b[0],b[1],s,angle+alpha+offset,angle-alpha+offset,!crossed]};
}
function drawBelt(c,geometry,travel,scale){
  const {first,second,arcA,arcB}=geometry;
  c.save();
  c.beginPath();c.moveTo(...first[0]);c.lineTo(...first[1]);c.arc(...arcB);
  c.lineTo(...second[0]);c.arc(...arcA);c.closePath();
  c.lineWidth=clamp(4.2/scale,.6,1.1);
  c.strokeStyle="#405363";c.stroke();
  c.lineWidth*=.38;c.strokeStyle="#dcebea";
  c.setLineDash([1.1,1.65]);c.lineDashOffset=travel;c.stroke();
  c.restore();
}
function spinArrow(c,pose,delta,color,scale){
  const [x,y,w]=pose,r=w*.29;
  const direction=Math.sign(delta);
  if(!direction||r*scale<9)return;
  const middle=-Math.PI/2, sweep=.88*direction;
  c.save();c.translate(x,y);
  c.beginPath();c.arc(0,0,r,middle-sweep,middle+sweep,direction<0);
  c.strokeStyle=color;c.lineWidth=1.6/scale;c.stroke();
  c.translate(r*Math.cos(middle+sweep),r*Math.sin(middle+sweep));
  const size=clamp(r*.31,3.2/scale,5/scale);
  c.rotate(middle+sweep+direction*Math.PI/2);
  c.beginPath();c.moveTo(size*.55,0);c.lineTo(-size,-size*.82);c.lineTo(-size,size*.82);
  c.closePath();c.fillStyle=color;c.fill();c.restore();
}
function pitchContact(c,x,y,scale){
  const r=clamp(3/scale,.38,.95);
  ellipse(c,x,y,r,r,"#bd541a","#fff",1.3/scale);
}
function rackTeeth(c,wheel,member,rail,color,scale){
  const [q,d]=railCoordinates(rail,wheel),sign=Math.sign(d);
  const [at]=railCoordinates(rail,member);
  const a=rail[4]*Math.PI/180;
  const length=Math.max(member[2],member[3]),h=Math.min(member[2],member[3]);
  c.save();c.translate(rail[0],rail[1]);c.rotate(a);
  const n=clamp(Math.floor(length*scale/6),4,36);
  for(let i=0;i<n;i++){
    const x=at+length*((i+.5)/n-.5);
    path(c,[[x,sign*h*.47],[x,sign*h*.17]],color,1/scale);
  }
  pitchContact(c,q,sign*h/2,scale);
  c.restore();
}
export function workshop({stage,scene,state,status,canvasView,button,animate,set,control}){
  const {actors,links,frames}=scene.input,last=frames.length-1;
  const colors=actors.map((actor,i)=>actor.color??palette[i]);
  const row=(name,owner)=>{
    const e=document.createElement("div");e.className="ws-"+name;owner.append(e);return e;
  };
  const track=row("track",stage),surface=row("surface",stage),legend=row("legend",stage);
  stage.classList.add("workshop");
  surface.setAttribute("aria-label","拖动标记调节物件，左右滑动空白处回看。也可用演示进度条。");
  const pump=scene.input.assembly==="transfer";
  const handles=actors.map((a,i)=>pump&&a.shape==="valve"?null:workshopHandle(frames,i,a));
  const joints=frames[0].joints??[];
  const relations=frames[0].relations??[];
  const slides=joints.filter(j=>j.kind==="slide");
  const rails=new Set(slides.map(j=>j.base));
  const bars=joints.filter(j=>j.kind==="bar");
  const rods=new Set(bars.map(j=>j.part));
  const family=actors.map((_,i)=>i);
  for(const j of joints){
    const other=family[j.part];
    const connected=j.driver!==undefined?family[j.driver]:-1;
    for(let i=0;i<family.length;i++)if(family[i]===other||family[i]===connected)family[i]=family[j.base];
  }
  for(const r of relations){
    const other=family[r.to];
    for(let i=0;i<family.length;i++)if(family[i]===other)family[i]=family[r.from];
  }
  if(scene.input.rope){
    const {wheel,left,right}=scene.input.rope;
    const suspended=[family[left],family[right]];
    for(let i=0;i<family.length;i++)if(suspended.includes(family[i]))family[i]=family[wheel];
  }
  const backing=new Set(relations.filter(r=>r.kind==="shaft").map(r=>
    frames[0].poses[r.from][2]>frames[0].poses[r.to][2]?r.from:r.to));
  const rotating=new Set(actors.flatMap((a,i)=>a.shape==="wheel"&&
    (relations.some(r=>r.to===i)||frames.some(f=>f.poses[i][4]!==frames[0].poses[i][4]))?[i]:[]));
  const racks=relations.filter(r=>r.kind==="rack").map(r=>{
    const wheel=actors[r.from].shape==="wheel"?r.from:r.to;
    const member=r.from===wheel?r.to:r.from;
    return {wheel,member,rail:slides.find(j=>j.part===member).base};
  });
  let metrics,grip;
  function factor(i,selected){
    return family[selected]===family[i]||links.some(({from,to})=>from-1===i&&to-1===selected||from-1===selected&&to-1===i);
  }
  const brake=actors.findIndex(a=>Number.isInteger(a.contact));
  let clampView;
  if(brake>=0){
    const section=row("closeup",stage);
    section.setAttribute("aria-label","两侧夹紧的局部剖面");
    clampView=canvasView(section,(c,w,h,s)=>{
      const closed=frameAt(frames,s.progress).poses[brake][5]/100;
      const x=w*.52,y=h/2,t=5+12*(1-closed);
      c.font="600 12px system-ui";c.textBaseline="middle";c.textAlign="left";
      c.fillStyle="#345359";c.fillText("两侧夹紧 · 剖面",10,y);
      box(c,x-5,y-14,10,28,2,"#bbcbd1","#496478",1);
      for(const dir of [-1,1]){
        const col=closed>.99?"#a04f1a":"#00766d";
        box(c,x+dir*t-(dir<0?12:0),y-10,12,20,2,col);
        path(c,[[x+dir*43,y],[x+dir*(t+14),y]],col,2);
        path(c,[[x+dir*(t+19),y-4],[x+dir*(t+14),y],[x+dir*(t+19),y+4]],col,2);
      }
      c.textAlign="right";c.fillStyle=closed>.99?"#964313":"#286760";
      c.fillText(closed>.99?"接触":closed>.01?"靠近":"有间隙",w-10,y);
    });
    section.querySelector("canvas").style.height="44px";
  }
  const rims=new Set(actors.flatMap(a=>Number.isInteger(a.rim)?[a.rim]:[]));
  const picked=s=>Number.isInteger(s.selected)&&s.selected>0&&s.selected<=actors.length;
  const draw=canvasView(surface,(c,w,h,s)=>{
    const {poses,index}=frameAt(frames,s.progress,scene.input.assembly);
    const scale=Math.min(w/104,h/64),x0=(w-100*scale)/2,y0=(h-60*scale)/2;
    const selected=picked(s)?s.selected-1:frames[index].focus;
    const active=grip?.id===selected?grip.handle:handles[selected];
    const marker=active?handlePoint(poses[selected],active):null;
    metrics={x0,y0,scale,poses,selected,marker};
    c.save();c.translate(x0,y0);c.scale(scale,scale);
    for(let x=0;x<=100;x+=5)for(let y=0;y<=60;y+=5)ellipse(c,x,y,.12,.12,"#bce0db");
    // Underlay the travel envelope, leaving the objects and their links on
    // top. The only foreground affordance is a hollow ring at the grab point.
    const labelColor=colors[selected];
    const avoid=poses.slice();
    if(marker)avoid.push([...marker,15/scale,15/scale,0]);
    const avoidSegment=([x,y],[u,v],thickness)=>{
      avoid.push([(x+u)/2,(y+v)/2,Math.hypot(u-x,v-y),thickness,Math.atan2(v-y,u-x)*180/Math.PI]);
    };
    for(const l of links){
      const route=[poses[l.from-1],...(l.kind==="spring"?[]:l.via??[]),poses[l.to-1]];
      for(let i=1;i<route.length;i++)avoidSegment(route[i-1],route[i],l.kind==="spring"?3.8:2);
    }
    if(scene.input.rope){
      const {wheel,left,right}=scene.input.rope,[x,y,w]=poses[wheel];
      avoidSegment([x-w/2,y],poses[left],1);
      avoidSegment([x+w/2,y],poses[right],1);
    }
    const belts=[];
    for(const r of relations)if(r.kind==="belt"){
      const a=poses[r.from], b=poses[r.to];
      const geometry=beltGeometry(a,b,r.crossed);
      if(!geometry)continue;
      for(const segment of [geometry.first,geometry.second])avoidSegment(...segment,1.4);
      belts.push({geometry,travel:(a[4]-frames[0].poses[r.from][4])*Math.PI*a[2]/360});
    }
    if(active){
      const guide=handles[selected]??active;
      const circular=["wheel","fan","gauge"].includes(actors[selected].shape);
      if(circular&&guide.scale!==scale){
        guide.scale=scale;
        const track=motionTrack(frames);
        guide.outline=guide.points.map(([x,y],i)=>{
          const pose=track[i].poses[selected];
          const [cx,cy,w,h]=pose,r=Math.hypot(x-cx,y-cy);
          const radius=actors[selected].shape==="gauge"&&r>0?
            r/Math.hypot(...relative(pose,x,y)):Math.min(w,h)/2;
          const k=r>0?(radius+8/scale)/r:1;
          return [cx+(x-cx)*k,cy+(y-cy)*k];
        });
      }
      const points=circular?guide.outline:active.points;
      for(let i=0;i<points.length;i+=Math.ceil(points.length/16)){
        avoid.push([points[i][0],points[i][1],2,2,0]);
      }
      path(c,points,labelColor+"85",1.4/scale,[4/scale,4/scale]);
      for(const [x,y] of [points[0],points.at(-1)])ellipse(c,x,y,2.5/scale,2.5/scale,"white",labelColor+"b3",1.2/scale);
    }
    const order=actors.map((actor,i)=>({actor,i,base:["box","vessel","wall","bottle","funnel","soil"].includes(actor.shape)||i===actors[brake]?.contact}));
    const paint=({actor,i})=>{
      const emergence=actor.attached||actor.shape==="stem"||actor.shape==="root"?poses[i][5]/100:1;
      if(!emergence)return;
      c.globalAlpha=(!picked(s)||factor(i,selected)?1:.38)*emergence;
      shape(c,actor,poses[i],colors[i],i===selected,poses[actor.rim],rims.has(i),bars.some(j=>j.base===i));c.globalAlpha=1;
    };
    for(const index of rails){
      const travel=slides.find(j=>j.base===index&&j.part===selected)??slides.find(j=>j.base===index);
      const rack=racks.find(r=>r.rail===index);
      const open=rack?Math.sign(railCoordinates(poses[index],poses[rack.wheel])[1]):0;
      const height=guideRail(c,poses[index],poses[travel.part],colors[index],scale,open);
      avoid[index]=poses[index].slice();
      avoid[index][3]=height;
    }
    order.filter(a=>a.base&&!rails.has(a.i)).forEach(paint);
    for(const [i,a] of actors.entries())if(a.inlet!==undefined){
      const [x,y,,h]=poses[a.inlet],[bx,by,,bh]=poses[i];
      const inlet=[[x,y-h/2-2],[x,y-h*.32],[bx,by-bh/2]];
      path(c,inlet,"#49777d",1.56);path(c,inlet,"#deedf1",.97);
    }
    const connect=l=>{
      if(pump&&l.kind==="pipe"){
        const [a,b]=[l.from-1,l.to-1];
        const start=poses[a],end=poses[b];
        const valve=actors[a].shape==="valve"?start:end;
        const y=valve[1],left=start[0]+start[2]/2,right=end[0]-end[2]/2;
        const axis=[[left,y],[right,y]];
        path(c,axis,"#58787e",1.75);path(c,axis,"#dfeff1",1.16);
        if(valve[5]===100){
          c.lineDashOffset=-s.progress*.47;
          path(c,axis,"#2487a9",.73,[1.5,1.8]);c.lineDashOffset=0;
          head(c,(left+right)/2,y,0,"#005878");
        }
        return;
      }
      connector(c,l,poses,s.progress,l.from===selected+1||l.to===selected+1,actors);
    };
    links.filter(l=>l.kind!=="force").forEach(connect);
    const rope=scene.input.rope;
    if(rope){
      const [x,y,w]=poses[rope.wheel],r=w/2;
      c.save();
      c.lineWidth=clamp(2.6/scale,.38,.84);
      c.strokeStyle="#526b75";
      c.beginPath();
      c.moveTo(x-r,poses[rope.left][1]-poses[rope.left][3]/2);
      c.arc(x,y,r,Math.PI,2*Math.PI);
      c.lineTo(x+r,poses[rope.right][1]-poses[rope.right][3]/2);
      c.stroke();c.restore();
    }
    const faces=order.filter(a=>!a.base&&!rails.has(a.i)&&!rods.has(a.i));
    faces.filter(a=>backing.has(a.i)).sort((a,b)=>poses[b.i][2]-poses[a.i][2]).forEach(paint);
    for(const {geometry,travel} of belts)drawBelt(c,geometry,travel,scale);
    faces.filter(a=>!backing.has(a.i)).forEach(paint);
    if(rotating.size){
      const before=frameAt(frames,s.progress-.02).poses,after=frameAt(frames,s.progress+.02).poses;
      for(const id of rotating)if(!backing.has(id)&&factor(id,selected))
        spinArrow(c,poses[id],after[id][4]-before[id][4],colors[id],scale);
      for(const r of relations)if(r.kind==="mesh"){
        const a=poses[r.from],b=poses[r.to],k=a[2]/(a[2]+b[2]);
        pitchContact(c,mix(a[0],b[0],k),mix(a[1],b[1],k),scale);
      }
      for(const r of racks)rackTeeth(c,poses[r.wheel],poses[r.member],poses[r.rail],colors[r.member],scale);
    }
    if(relations.length)for(const {actor,i} of faces)if(actor.shape==="gauge"){
      const [x,y,w,h,a,f]=poses[i];
      if(a||h*scale<32||w*scale<44)continue;
      c.save();c.fillStyle=colors[i];c.textAlign="center";c.textBaseline="middle";
      c.font="600 "+clamp(.21*h,9/scale,13/scale)+"px system-ui";
      c.fillText(Number(f.toFixed(1))+"%",x,y+.254*h,w*.65);
      c.restore();
    }
    for(const j of bars){
      paint(order[j.part]);
      const [x,y]=anchor(poses[j.base],...j.on);
      hinge(c,x,y,colors[j.base],scale);
      const [px,py]=j.targetAt?anchor(poses[j.target],...j.targetAt):poses[j.target];
      hinge(c,px,py,colors[j.target],scale);
    }
    for(const j of joints)if(j.kind==="rocker"||!j.kind&&actors[j.part].shape==="rod"&&handles[j.part]?.kind==="turn"){
      const [x,y]=anchor(poses[j.base],...j.on);
      hinge(c,x,y,colors[j.base],scale);
    }
    links.filter(l=>l.kind==="force").forEach(connect);
    // Keep names in the keyboard-accessible legend; the leaders never
    // obscure the apparatus or swap positions as an object moves.
    const name=actors[selected].label;
    c.font="600 "+clamp(12/scale,2.4,4.2)+"px system-ui";
    const width=Math.min(50,c.measureText(name).width+4),height=Math.max(5.2,20/scale);
    const caption=labelPlacement(avoid,selected,width,height,actors[selected].shape,actors.length);
    if(caption){
      const {pos,py,start,bend}=caption;
      path(c,bend?[[pos,py],bend,start]:[[pos,py],start],labelColor,.26);
      box(c,pos-width/2,py-height/2,width,height,1.3,"#fff",labelColor,.25);
      c.textAlign="center";c.textBaseline="middle";c.fillStyle=labelColor;
      c.fillText(name,pos,py,width-2);
    }
    if(marker){
      const [x,y]=marker,r=(grip?5.2:4.2)/scale;
      ellipse(c,x,y,r,r,null,"#ffffffef",4/scale);
      ellipse(c,x,y,r,r,null,labelColor,1.9/scale);
    }
    c.restore();
  });
  const canvas=surface.querySelector("canvas");
  canvas.style.cssText="height:clamp(205px,54vw,385px);touch-action:none;cursor:grab";
  const stop=animate("播放演示","progress",100,100/(last*3.5),{once:true});
  const jump=i=>{stop();set({progress:i*100/last,selected:0});};
  const positions=frames.map((f,i)=>{
    const el=button((i+1)+" · "+f.label,()=>jump(i),false,track);
    el.title=f.label;
    return el;
  });
  const tags=actors.map((actor,i)=>{
    const el=button(actor.label,()=>{stop();set({selected:state.selected===i+1?0:i+1});},false,legend);
    el.style.setProperty("--actor",colors[i]);return el;
  });
  function coords(e){
    const r=canvas.getBoundingClientRect();
    return [((e.clientX-r.left)*canvas.clientWidth/r.width-metrics.x0)/metrics.scale,
      ((e.clientY-r.top)*canvas.clientHeight/r.height-metrics.y0)/metrics.scale];
  }
  function hit(x,y){
    const {marker,selected,poses,scale}=metrics;
    if(marker&&Math.hypot(x-marker[0],y-marker[1])*scale<=8)return selected;
    for(const j of bars){
      const [a,b]=anchor(poses[j.base],...j.on);
      if(Math.hypot(x-a,y-b)*scale<=8)return j.base;
      const [tx,ty]=j.targetAt?anchor(poses[j.target],...j.targetAt):poses[j.target];
      if(Math.hypot(x-tx,y-ty)*scale<=8)return j.target;
    }
    let id=-1,area=Infinity;
    poses.forEach((pose,i)=>{
      const [,,w,h,,amount]=pose;
      if(!amount&&(actors[i].attached||["root","stem"].includes(actors[i].shape)))return;
      const [u,v]=relative(pose,x,y);
      const pad=10/scale;
      if(["wheel","fan"].includes(actors[i].shape)&&Math.hypot(u*w,v*h)>Math.min(w,h)+pad) return;
      const weight=rails.has(i)?Infinity:w*h;
      if(Math.abs(u)*w<=w+pad&&Math.abs(v)*h<=h+pad&&weight<area){id=i;area=weight;}
    });
    return id;
  }
  canvas.onpointerdown=e=>{
    if(!metrics||e.button!==0||grip)return;
    stop();const [x,y]=coords(e),id=hit(x,y);
    const handle=handles[id]?workshopHandle(frames,id,actors[id],state.progress,[x,y]):null;
    const origin=handle?handlePoint(metrics.poses[id],handle):null;
    grip={id,x,y,handle,origin,p:e.pointerId,x0:e.clientX,start:state.progress,direction:0};
    canvas.setPointerCapture(e.pointerId);canvas.style.cursor=handle?"grabbing":id<0?"ew-resize":"default";
    set({selected:id+1});
  };
  canvas.onpointermove=e=>{
    if(!grip&&metrics){
      const id=hit(...coords(e));
      canvas.style.cursor=id<0?"ew-resize":handles[id]?"grab":"pointer";
      return;
    }
    if(e.pointerId!==grip?.p)return;
    const [x,y]=coords(e);
    const {id,handle,origin,start,x0,direction}=grip;
    if(id<0){set({progress:start+(e.clientX-x0)*110/canvas.clientWidth});return;}
    if(!handle)return;
    const p=projectHandle(frames,id,origin[0]+x-grip.x,origin[1]+y-grip.y,state.progress,handle,direction,1.15/metrics.scale);
    if(p===null||Math.abs(p-state.progress)<1e-6)return;
    // Touch coordinates may alternate by a pixel at the same dead centre.
    // Latch the incoming direction until the handle has clearly left it.
    const travel=handle.travel;
    if(travel){
      const turn=travel.knots.find(k=>Math.abs(k.p-p)<1e-6);
      if(grip.turn&&Math.abs(travel.at(p)-grip.turn.q)*metrics.scale>3)grip.turn=null;
      if(!grip.turn||turn&&turn!==grip.turn)grip.direction=Math.sign(p-state.progress);
      if(turn)grip.turn=turn;
    }else grip.direction=Math.sign(p-state.progress);
    set({progress:p});
  };
  canvas.onlostpointercapture=()=>{grip=null;canvas.style.cursor="grab";draw(state);};
  control("progress","演示进度",0,100,.1,"%",()=>({selected:0}));
  const label=row("note",stage);
  const hints={level:"上下拖动液面",turn:"沿弧线拖动圆点",resize:"拖动边缘改变大小",needle:"沿弧线拖动表针",
    valve:"拖动阀口改变开度",core:"拖动内圈",glow:"拖动光晕",membrane:"左右拖动膜的中点",wave:"拖动波谷",move:"沿虚线拖动物件"};
  const chapter=s=>scene.input.assembly==="transfer"?transferChapter(s.progress):frameAt(frames,s.progress).index;
  return {stop,chapter,cues:Object.fromEntries(frames.map((s,i)=>["scene"+i,()=>({progress:i*100/last,selected:0})])),
    render(s){
      const k=chapter(s),part=s.progress*last/100;
      const mid=Math.abs(part-k)>.001;
      positions.forEach((b,i)=>{
        b.setAttribute("aria-pressed",String(i===k&&!mid));
        b.toggleAttribute("data-between",mid&&Math.abs(part-i)<1);
        if(mid&&Math.abs(part-i)<1)b.style.setProperty("--weight",Math.round(100*(1-Math.abs(part-i)))+"%");
      });
      tags.forEach((b,i)=>b.setAttribute("aria-pressed",String(picked(s)?s.selected===i+1:frames[k].focus===i)));
      let caption=frames[k].text;
      const id=picked(s)?s.selected-1:frames[k].focus;
      const action=handles[id];
      draw(s);
      const slide=slides.find(j=>j.part===id||j.rod===id||j.driver===id||j.base===id)??slides[0];
      let hint=(action?hints[action.kind]:"左右滑动空白处回看")+" · 速度和尺寸仅作示意";
      if(slide){
        const reading=carriageReading(actors,slide,metrics.poses);
        if(mid){
          caption=stationText(reading)+"当前处于「"+frames[Math.floor(part)].label+"」与「"+frames[Math.ceil(part)].label+"」之间。";
        }
        hint=(slide.rod===undefined?"沿导轨拖动":"拖动铰点或滑块")+" · "+reading.part+"位于导轨 "+reading.position.toFixed(1)+"% 处";
      }
      const rocker=joints.find(j=>j.kind==="rocker"&&[j.part,j.driver,j.rod,j.base].includes(id))??
        (!slide&&joints.find(j=>j.kind==="rocker"));
      if(rocker){
        const {text}=rockerReading(actors,rocker,metrics.poses);
        const angle=metrics.poses[rocker.driver][4]-frames[0].poses[rocker.driver][4];
        const drivingSlide=slides.find(j=>j.part===rocker.driver);
        hint=drivingSlide?"拖动铰点 · "+stationText(carriageReading(actors,drivingSlide,metrics.poses)):
          "拖动铰点 · "+actors[rocker.driver].label+"相对起点"+(angle>=0?"顺时针":"逆时针")+" "+Math.abs(angle).toFixed(1)+"°";
        if(mid)caption=text+"观察连杆两端，铰点之间的距离保持不变。";
      }
      if(relations.length){
        const readings=relationReadings(actors,frames,metrics.poses);
        const current=readings.find(r=>r.from===actors[id].label)??readings.find(r=>r.to===actors[id].label);
        if(current) {
          hint=current.name+" · "+current.text;
          if(mid)caption=(action?hints[action.kind]:"拖动进度条")+"，对照两个部件相对起点的变化。";
        }
      }
      if(scene.input.rope){
        const {left,right}=scene.input.rope,dy=metrics.poses[left][1]-frames[0].poses[left][1];
        const a=actors[left].label,b=actors[right].label;
        hint="拖动任一端 · 两侧位移大小相同";
        if(mid)caption=Math.abs(dy)<.01?"两端均在起始高度。":
          "与起点相比，"+a+(dy<0?"升高":"下降")+"，"+b+(dy<0?"下降":"升高")+"。绳子绷紧，两段的长度之和不变。";
      }
      if(scene.input.assembly==="transfer"){
        hint="拖动活塞 · 绿色表示阀门打开，棕色表示关闭";
        if(mid)caption=transferReading(actors,s.progress);
      }
      if(status.textContent!==caption)status.textContent=caption;
      if(label.textContent!==hint)label.textContent=hint;
      clampView?.(s);return {};
    }};
}
