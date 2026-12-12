// Declarations only. All user- and model-supplied text is rendered as text.
import {anchor,interpolate} from "./joints.mjs";
import {clamp} from "./models.mjs";

const TAU=2*Math.PI;
const palette=["#007767","#2468af","#bd5d21","#8360b5","#167e9e","#a54d65","#4b7450","#916224","#4c607a"];
const mix=(a,b,t)=>a+(b-a)*t;
export function frameAt(frames,progress){
  const at=clamp(Number.isFinite(progress)?progress:0,0,100)*(frames.length-1)/100;
  const a=frames[Math.floor(at)],b=frames[Math.ceil(at)];
  return {index:Math.round(at),poses:interpolate(a.poses,b.poses,at%1,frames[0].joints)};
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
export function workshopHandle(frames,id,actor,progress=0,grab){
  const pose=frameAt(frames,progress).poses[id];
  if(!pose)return null;
  const [, ,w,h]=pose;
  const changes=j=>frames.some(f=>Math.abs(f.poses[id][j]-frames[0].poses[id][j])>1e-6);
  const [u,v]=grab?relative(pose,...grab):[0,0];
  const trace=(kind,x=0,y=0)=>handlePath(frames,id,kind,x,y);
  const resize=changes(2)||changes(3),turn=changes(4);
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

export function projectHandle(frames,id,x,y,start,handle,direction=0){
  if(!frames[0]?.poses[id]||![x,y,start].every(Number.isFinite))return null;
  let target=handle??handlePath(frames,id,"move",0,0);
  if(target.span<.05)target=workshopHandle(frames,id,{},start);
  if(!target)return null;
  const {points}=target;
  let best=Infinity,progress=null,lo,hi;
  for(let i=1;i<points.length;i++){
    const [ax,ay,a]=points[i-1],[bx,by,b]=points[i];
    const dx=bx-ax,dy=by-ay,len=dx*dx+dy*dy;
    if(len<1e-15)continue;
    const t=clamp(((x-ax)*dx+(y-ay)*dy)/len,0,1);
    const p=mix(a,b,t),dist=(ax+t*dx-x)**2+(ay+t*dy-y)**2;
    // Keep a grab on the nearest pass through a repeated arc. If two
    // branches meet at a reversal, continue in the last time direction.
    const reverse=direction && (p-start)*direction<0;
    const score=dist+Math.abs(start-p)*.00005+(reverse ? .000005 : 0);
    if(score<best){best=score;progress=p;lo=a;hi=b;}
  }
  if(progress===null)return null;
  // Refine on the analytic curve rather than snapping to sampled vertices.
  const at=p=>handlePoint(frameAt(frames,p).poses[id],target);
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
  return progress;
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
function shape(c,actor,[x,y,w,h,angle,amount],col,selected,rim,open){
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
      ellipse(c,0,0,r,r,"#f9fcfd",col,.64);
      for(let j=0;j<6;j++){
        c.rotate(TAU/6);
        if(actor.shape==="wheel")path(c,[[0,0],[r-.4,0]],col+"80",.38);
        else {c.beginPath();c.moveTo(0,0);c.bezierCurveTo(1,-r,1,-r,r*.66,-r*.5);c.quadraticCurveTo(r*.46,0,0,0);finish(c,col+"99");}
      }
      ellipse(c,0,0,r*.21,r*.21,col);ellipse(c,r*.8,0,.76,.76,actor.color??"#d26a26","#fff",.3);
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
      box(c,l,t,w,h,.4,steel(c,w,h,"#67848b"),"#44606b");
      path(c,[[l*.81,t],[l*.81,b]],"#395f61",.64);break;
    case "block":
    case "screen":
      box(c,l,t,w,h,.96,actor.color??steel(c,w,h,col),col);
      if(actor.shape==="screen")box(c,l+.64,t+.64,w-1.28,h-1.28,.6,"#264f60");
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
// Place small legends in unused space. Compare rotated object extents
// rather than putting a fixed label on top of the next moving part.
export function labelPlacement(poses,id,width,height,shape){
  const bounds=poses.map(([x,y,w,h,angle])=>{
    const c=Math.abs(Math.cos(angle*Math.PI/180)),s=Math.abs(Math.sin(angle*Math.PI/180));
    return [x,y,(c*w+s*h)/2,(s*w+c*h)/2];
  });
  const [x,y,rx,ry]=bounds[id],a=width/2,b=height/2;
  let best;
  for(const [dx,dy] of [[0,-1],[0,1],[1,0],[-1,0],[1,-1],[-1,-1],[1,1],[-1,1]]){
    const pos=clamp(x+dx*(rx+a+3),a,100-a),py=clamp(y+dy*(ry+b+3),b,60-b);
    let score=Math.hypot(pos-x,py-y);
    for(const [k,[u,v,r,t]] of bounds.entries()){
      const overlap=Math.min(2*a,2*r,a+r+1-Math.abs(pos-u))*Math.min(2*b,2*t,b+t+1-Math.abs(py-v));
      if(Math.abs(pos-u)<a+r+1&&Math.abs(py-v)<b+t+1)score+=overlap*(k===id?15:1);
    }
    if(!best||score<best.score)best={pos,py,score};
  }
  // Intersect the leader with the real rotated boundary, not its bounding box.
  const pose=poses[id];
  const [u,v]=relative(pose,best.pos,best.py);
  const elliptical=["gauge","ball","cell","heat","lamp","seed","lens"].includes(shape);
  const round=shape==="wheel"||shape==="fan";
  const extent=round?Math.hypot(u*pose[2],v*pose[3])/Math.min(pose[2],pose[3]):
    elliptical?Math.hypot(u,v):Math.max(Math.abs(u),Math.abs(v));
  const k=Math.max(1,extent);
  best.start=anchor(pose,u/k,v/k);
  return best;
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
  const handles=actors.map((a,i)=>workshopHandle(frames,i,a));
  const family=actors.map((_,i)=>i);
  for(const {base,part} of frames[0].joints??[])family[part]=family[base];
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
    const {poses,index}=frameAt(frames,s.progress);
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
    const avoid=marker?[...poses,[...marker,15/scale,15/scale,0]]:poses;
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
      shape(c,actor,poses[i],colors[i],i===selected,poses[actor.rim],rims.has(i));c.globalAlpha=1;
    };
    order.filter(a=>a.base).forEach(paint);
    for(const [i,a] of actors.entries())if(a.inlet!==undefined){
      const [x,y,,h]=poses[a.inlet],[bx,by,,bh]=poses[i];
      const inlet=[[x,y-h/2-2],[x,y-h*.32],[bx,by-bh/2]];
      path(c,inlet,"#49777d",1.56);path(c,inlet,"#deedf1",.97);
    }
    const connect=l=>connector(c,l,poses,s.progress,l.from===selected+1||l.to===selected+1,actors);
    links.filter(l=>l.kind!=="force").forEach(connect);
    order.filter(a=>!a.base).forEach(paint);
    links.filter(l=>l.kind==="force").forEach(connect);
    // Keep names in the keyboard-accessible legend; the leaders never
    // obscure the apparatus or swap positions as an object moves.
    const name=actors[selected].label;
    c.font="600 "+clamp(12/scale,2.4,4.2)+"px system-ui";
    const width=Math.min(50,c.measureText(name).width+4),height=Math.max(5.2,20/scale);
    const {pos,py,start}=labelPlacement(avoid,selected,width,height,actors[selected].shape);
    path(c,[[pos,py],start],labelColor,.26);
    box(c,pos-width/2,py-height/2,width,height,1.3,"#fff",labelColor,.25);
    c.textAlign="center";c.textBaseline="middle";c.fillStyle=labelColor;
    c.fillText(name,pos,py,width-2);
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
    return [(e.clientX-r.left-metrics.x0)/metrics.scale,(e.clientY-r.top-metrics.y0)/metrics.scale];
  }
  function hit(x,y){
    const {marker,selected,poses,scale}=metrics;
    if(marker&&Math.hypot(x-marker[0],y-marker[1])*scale<=8)return selected;
    let id=-1,area=Infinity;
    poses.forEach((pose,i)=>{
      const [,,w,h,,amount]=pose;
      if(!amount&&(actors[i].attached||["root","stem"].includes(actors[i].shape)))return;
      const [u,v]=relative(pose,x,y);
      const pad=10/scale;
      if(Math.abs(u)*w<=w+pad&&Math.abs(v)*h<=h+pad&&w*h<area){id=i;area=w*h;}
    });
    return id;
  }
  canvas.onpointerdown=e=>{
    if(!metrics||e.button!==0||grip)return;
    stop();const [x,y]=coords(e),id=hit(x,y);
    const handle=id<0?null:workshopHandle(frames,id,actors[id],state.progress,[x,y]);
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
    const p=projectHandle(frames,id,origin[0]+x-grip.x,origin[1]+y-grip.y,state.progress,handle,direction);
    if(p===null||Math.abs(p-state.progress)<1e-6)return;
    grip.direction=Math.sign(p-state.progress);
    set({progress:p});
  };
  canvas.onlostpointercapture=()=>{grip=null;canvas.style.cursor="grab";draw(state);};
  control("progress","演示进度",0,100,.1,"%",()=>({selected:0}));
  const label=row("note",stage);
  const hints={level:"上下拖动液面",turn:"沿弧线拖动圆点",resize:"拖动边缘改变大小",needle:"沿弧线拖动表针",
    valve:"拖动阀口改变开度",core:"拖动内圈",glow:"拖动光晕",membrane:"左右拖动膜的中点",wave:"拖动波谷",move:"沿虚线拖动物件"};
  const chapter=s=>frameAt(frames,s.progress).index;
  return {stop,chapter,cues:Object.fromEntries(frames.map((s,i)=>["scene"+i,()=>({progress:i*100/last,selected:0})])),
    render(s){
      const k=chapter(s);
      positions.forEach((b,i)=>b.setAttribute("aria-pressed",String(i===k)));
      tags.forEach((b,i)=>b.setAttribute("aria-pressed",String(picked(s)?s.selected===i+1:frames[k].focus===i)));
      if(status.textContent!==frames[k].text)status.textContent=frames[k].text;
      const action=handles[picked(s)?s.selected-1:frames[k].focus];
      const hint=(action?hints[action.kind]:"左右滑动空白处回看")+" · 速度和尺寸仅作示意";
      if(label.textContent!==hint)label.textContent=hint;
      draw(s);clampView?.(s);return {};
    }};
}
