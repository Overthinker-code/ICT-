const radians=Math.PI/180;
const clamp=(n,a,b)=>Math.max(a,Math.min(n,b));
const cos=a=>a===90?0:Math.cos(a*radians);
const fixed=n=>Number(n.toPrecision(12));
const fmt=(n,k=4)=>String(Number(n.toPrecision(k)));
const signed=n=>(n>0?"+":n<0?"−":"")+fmt(Math.abs(n),3);

// An open circular tube in a large bath. For an ideal, static, uniform
// contact line, πdγ cos θ balances the *excess* water weight ρg πd²h/4.
// h is a volume-equivalent mean height, not a reading at the rim.
// d and heights in mm, γ in N/m, pressure in Pa.
export const water={sigma:.072,density:1000,g:9.8};
export function capillaryReadings({bore,reference,contact}){
  if(![bore,reference].every(d=>Number.isFinite(d)&&d>=.3&&d<=1.5)||
      !Number.isFinite(contact)||contact<0||contact>180)return {};
  const factor=4000*water.sigma*cos(contact);
  const head=d=>factor/d/(water.density*water.g)*1000;
  return {rise:fixed(head(bore)),referenceRise:fixed(head(reference)),
    pressure:fixed(factor/bore),sag:fixed(meniscus(bore,contact,0))};
}

// Height of the wall contact line above a point on the interface. The
// meridian is a circular arc of signed curvature cos θ / r. Rationalize
// R−sqrt(R²−x²) so the limit θ → 90° is stable. t is x/r in [−1,1].
export function meniscus(bore,angle,t){
  const a=angle*radians,c=cos(angle),s=Math.sin(a);
  const u=clamp(Math.abs(t),0,1);
  if(!c||u===1)return 0;
  return (bore/2)*c*(1-u*u)/(Math.sqrt(Math.max(0,1-(c*u)**2))+s);
}

// Both vectors start at the right contact point. Canvas y runs down; the
// liquid-side angle is measured from the downward wall to this tangent.
export function contactTangent(angle){
  return {x:-Math.sin(angle*radians),y:cos(angle)};
}

export function capillaryLayout(w,h,s){
  const stacked=w<475;
  const left=stacked?w:Math.round(w*.493);
  const height=stacked?Math.round(h*.52):h;
  const right=stacked?0:left,top=stacked?height:0;
  const rw=w-right,rh=h-top;
  const halfColumn=(left-37)*.25;
  const xA=34+halfColumn,xB=xA+2*halfColumn;
  const middle=(height+40)/2;
  const vertical=(height-110)/210;
  const radial=Math.min(35,halfColumn*.47);
  const detailY=top+rh*.5,detailX=right+rw*.5;
  const scale=Math.min((rw-46)/1.5,(rh-112)/1.5);
  const radius=scale*s.bore*.5;
  const arm=Math.min(49,rh*.5-58,Math.max(21,radius*1.27));
  const v=contactTangent(s.contact);
  return {left,height,xA,xB,middle,vertical,radial,right,top,rw,rh,detailY,detailX,scale,radius,
    gripY:31,detailGripY:top+39,arm,knobX:detailX+radius+arm*v.x,knobY:detailY+arm*v.y};
}

function pen(c){
  function segment(x,y,X,Y,color,width=1,dash=[]){
    c.beginPath();c.moveTo(x,y);c.lineTo(X,Y);
    c.setLineDash(dash);c.lineWidth=width;c.strokeStyle=color;c.stroke();c.setLineDash([]);
  }
  function label(text,x,y,ink,size=12,weight=600,align="center"){
    c.font=weight+" "+size+"px system-ui,sans-serif";c.textAlign=align;
    c.textBaseline="middle";c.fillStyle=ink;c.fillText(text,x,y);
  }
  function rect(x,y,w,h,r,fill,border){
    c.beginPath();c.roundRect(x,y,w,h,r);
    if(fill){c.fillStyle=fill;c.fill();}
    if(border){c.lineWidth=1;c.strokeStyle=border;c.stroke();}
  }
  function dot(x,y,r,fill,outline){
    c.beginPath();c.arc(x,y,r,0,2*Math.PI);c.fillStyle=fill;c.fill();
    if(outline){c.strokeStyle=outline;c.lineWidth=1.5;c.stroke();}
  }
  function tint(x,y,u,v,palette){
    const g=c.createLinearGradient(x,y,u,v);
    palette.forEach((color,i)=>g.addColorStop(i/(palette.length-1),color));
    return g;
  }
  function handle(x,y,direction,tone){
    dot(x,y,7.5,tone,"white");
    for(const side of [-1,1])segment(x+1.5*direction,y,x-1.5*direction,y+side*3,"#fff",1.5);
  }
  return {segment,label,rect,dot,tint,handle};
}

const green="#087768",blue="#355faf",ink="#203f4c",orange="#ffb05a";
function reservoir(c,p,g,s,r){
  const {left,height,middle:zero,xA,xB,vertical,radial,gripY}=g;
  const {rect,tint,label,segment,handle}=p;
  const wall=9,bottom=height-11,top=zero-17;
  c.fillStyle=tint(0,0,0,height,["#f9fcfd","#f1f8fa","#f7fbfc"]);c.fillRect(0,0,left,height);
  rect(29,top,left-36,bottom-top,9,"#ffffffb8","#98b1bd");
  c.save();c.clip();
  c.fillStyle=tint(0,zero,0,bottom,["#79dbdbaa","#62c4d080","#53a1c080"]);
  c.fillRect(31,zero,left-40,bottom-zero-3);
  segment(31,zero,left-8,zero,"#257978",1.6);
  segment(33,top+4,33,bottom-4,"#ffffffda",2);c.restore();
  label("mm",16,gripY,ink,10.5);
  for(let n=-100;n<=100;n+=10){
    const y=zero-n*vertical,major=n%50===0;
    segment(27,y,left-8,y,major?"#618e9c30":"#618e9c14");
    segment(major?26:28,y,31,y,major?"#406779":"#95b1bb");
    if(major)label(String(n),25,y,ink,10,500,"right");
  }
  const tags=[];
  for(const [tag,x,bore,rise,tone] of [["A",xA,s.bore,r.rise,green],["B",xB,s.reference,r.referenceRise,blue]]){
    const a=radial*bore,level=zero-rise*vertical;
    const foot=bottom-13;
    // Tube widths are exaggerated here. Keep the mean height on the
    // ruler and use the enlarged section for the actual contact angle.
    label(tag+" · "+fmt(bore)+" mm",x,13,tone,12);
    c.fillStyle="#f8fdff";c.fillRect(x-a,gripY+1,2*a,foot-gripY-1);
    c.fillStyle=tint(x-a,0,x+a,0,tag==="A"?["#319a98","#75dbcc","#46baaf","#25888b"]:["#498bbc","#a1d9f0","#6caed4","#3d84b8"]);
    c.fillRect(x-a,level,2*a,foot-level);
    for(const side of [-1,1]){
      const edge=x+side*a;
      const shell=tint(edge,0,edge+side*wall*.56,0,["#71a4b8","#f8ffff","#a2c1d0"]);
      rect(Math.min(edge,edge+side*wall*.56),gripY,wall*.56,foot-gripY,2,shell,"#7298a8");
      handle(edge+side*3,gripY,side,tone);
    }
    segment(x-a,level,x+a,level,tone,2);
    segment(x-a+2,level+1,x+a-2,level+1,"#cefff8",1);
    const at=level<58?level+13:level-13;
    const value=signed(rise);
    const size=Math.max(31,value.length*7.45+7);
    tags.push({x,size,at,tone,value});
    for(const side of [-1,1]){
      const end=x+side*(a+8);
      segment(x+side*(a+4),level,end,level,tone,1.3);
    }
  }
  segment(30,zero,left-7,zero,"#336d76a8",1,[3,4]);
  for(const {x,size,at,tone,value} of tags){
    rect(x-size/2,at-8.5,size,17,5,"#fff");
    label(value,x,at,tone,11.5,650);
  }
}

function profile(c,x,y,d,angle,scale){
  // Sample by angle around the rim, not by x. This keeps a vertical
  // tangent smooth at complete wetting and dewetting.
  c.beginPath();
  for(let i=0;i<=96;i++){
    const t=-Math.cos(i*Math.PI/96);
    c.lineTo(x+t*d*scale/2,y+scale*meniscus(d,angle,t));
  }
}
function zoom(c,p,g,s,r){
  const {right,top,rw,rh,detailX:x,detailY:y,radius:a,scale,knobX,knobY,arm}=g;
  const {segment,tint,rect,label,dot,handle}=p;
  const wall=x+a,capY=top+31,floor=top+rh-45;
  c.save();c.beginPath();c.rect(right,top,rw,rh);c.clip();
  c.fillStyle=tint(0,top,0,floor,["#102d40","#173f52","#123649"]);
  c.fillRect(right,top,rw,rh);
  for(let yy=y%19+top+26;yy<floor;yy+=19)segment(right,yy,right+rw,yy,"#8dd4ee0d");
  label("A 管 · 液面放大",right+11,top+15,"#dcf6ff",12,600,"left");
  label("θ = "+fmt(s.contact)+"°",right+rw-11,top+15,orange,12,650,"right");
  rect(x-a,capY,2*a,floor-capY,0,tint(x-a,0,x+a,0,["#214654","#285062","#15394b"]));
  profile(c,x,y,s.bore,s.contact,scale);
  c.lineTo(wall,floor);c.lineTo(x-a,floor);c.closePath();
  c.fillStyle=tint(0,y-a,0,floor,["#31b9b7","#299caa","#23778d"]);c.fill();
  c.save();c.clip();
  for(const sign of [-1,1]){
    const px=x+sign*a;
    c.fillStyle=tint(px,0,px-sign*Math.min(12,a),0,["#efffffa0","#cff4ff00"]);
    c.fillRect(px,y-a,-sign*Math.min(12,a),floor-y+a);
  }
  c.restore();
  for(const side of [-1,1]){
    const px=x+side*a;
    rect(Math.min(px,px+side*8),capY,8,floor-capY,2,tint(px,0,px+side*8,0,["#69a8ba","#cee8f0","#7097ad","#4e7588"]),"#accad4");
    handle(px+side*4,g.detailGripY,side,green);
  }
  if(s.bore!==s.reference){
    profile(c,x,y,s.reference,s.contact,scale);
    c.setLineDash([3,4]);c.strokeStyle="#bbcaffd4";c.lineWidth=1.6;c.stroke();c.setLineDash([]);
    const gap=s.reference*scale/2;
    for(const side of [-1,1])dot(x+side*gap,y,2.7,"#b4c6ff","#465b86");
  }
  profile(c,x,y,s.bore,s.contact,scale);
  c.strokeStyle="#b6fff4";c.lineWidth=2.3;c.stroke();
  dot(x,y+scale*r.sag,2.6,"#c5fff5","#247a78");
  // The marked sector is between the downward wall and the inward
  // tangent, measured through the liquid (even when θ > 90°).
  const theta=s.contact*radians;
  const radius=Math.min(18,arm*.48);
  c.beginPath();c.moveTo(wall,y);c.arc(wall,y,radius,Math.PI/2,Math.PI/2+theta);c.closePath();
  c.fillStyle="#fbac5266";c.fill();
  c.beginPath();c.arc(wall,y,radius,Math.PI/2,Math.PI/2+theta);c.strokeStyle="#ffcf82";c.lineWidth=1.5;c.stroke();
  segment(wall,y,wall,y+arm,orange,1.1,[3,3]);
  segment(wall,y,knobX,knobY,"#5b3927a0",4);
  segment(wall,y,knobX,knobY,orange,2.15);
  dot(wall,y,3.6,"#fff0bc","#935228");dot(knobX,knobY,6.6,orange,"#fff");
  label(s.contact<90?"凹液面":s.contact===90?"平液面":"凸液面",right+11,top+rh-30,"#c4ffe9",12,600,"left");
  label("拖橙点调角度",right+rw-11,top+rh-30,"#ffd3a0",11.5,550,"right");
  label(s.bore===s.reference?"两管轮廓重合":"实线 A、虚线 B · 管壁处对齐",x,top+rh-12,"#c8dae9",11,500);
  c.restore();
}

const styles=`
[data-kind=capillary] .stage{padding:0;gap:0;min-height:0;overflow:hidden;background:#f3f9f9}
[data-kind=capillary] .stage canvas{height:clamp(336px,min(63vw,54vh),410px);touch-action:none;cursor:grab}
[data-kind=capillary] .stage canvas:active{cursor:grabbing}
[data-kind=capillary] .status{font-size:13px;line-height:1.55;min-height:3.1em}
[data-kind=capillary] .metrics{grid-template-columns:repeat(4,minmax(0,1fr))}
[data-kind=capillary] .measure{font-variant-numeric:tabular-nums;padding-inline:7px}
[data-kind=capillary] .measure strong{font-size:clamp(13px,2.8vw,16px)}
[data-kind=capillary] .toolbar{gap:5px}
[data-kind=capillary] .toolbar button{padding-inline:9px}
[data-kind=capillary] .cap-note{margin:0;font-size:11.5px;color:#516970}
@media(max-width:505px){
 [data-kind=capillary] .stage canvas{height:clamp(415px,min(141vw,59vh),501px)}
 [data-kind=capillary] .toolbar button{padding:5px 7px;min-height:33px;font-size:12px}
 [data-kind=capillary] .metrics{grid-template-columns:repeat(2,minmax(0,1fr))}
 [data-kind=capillary] .controls{grid-template-columns:repeat(2,minmax(0,1fr))}
 [data-kind=capillary] .measure:nth-child(3):before{display:none}
}
`;

export function capillary({scene,state,stage,canvasView,set,button,control,status}){
  const style=document.createElement("style"),holder=document.createElement("div");
  style.textContent=styles;stage.append(style,holder);
  const note=document.createElement("p");
  note.className="cap-note";
  note.textContent="横拖管壁改变内径。水槽图横向放大，标平均高差。局部图按相同比例比较弯月面。只展示平衡状态，不表示上升速度。";
  stage.closest("main").append(note);
  const draw=canvasView(holder,(c,w,h,{s,r})=>{
    if(w<135||h<190)return;
    const g=capillaryLayout(w,h,s),p=pen(c);
    c.save();c.lineCap=c.lineJoin="round";reservoir(c,p,g,s,r);zoom(c,p,g,s,r);c.restore();
  });
  const canvas=holder.querySelector("canvas");canvas.tabIndex=0;
  canvas.setAttribute("aria-label","毛细升降实验。拖动两管管壁或橙色切线，左右键调 A 管内径，上下键调液侧接触角。");
  let grab=null,last=0;
  function stop(){
    if(grab){grab=null;set({});}
  }
  function choose(values){stop();set(values);}
  button("对换内径",()=>choose({bore:state.reference,reference:state.bore}),true);
  const contacts=[["亲水",30],["齐平",90],["疏水",120]].map(([key,contact])=>
    [contact,button(key,()=>choose({contact}))]);
  control("bore","A 内径",.3,1.5,.01," mm");
  control("reference","B 内径",.3,1.5,.01," mm");
  control("contact","液侧接触角",0,180,1,"°");
  function pointer(e,begin=false){
    const b=canvas.getBoundingClientRect();
    const x=e.clientX-b.left,y=e.clientY-b.top;
    const g=capillaryLayout(b.width,b.height,state);
    if(begin){
      if(!e.isPrimary||e.button!==0)return;
      stop();
      if(Math.hypot(x-g.knobX,y-g.knobY)<15){
        grab={key:"contact",x:g.detailX+g.radius,y:g.detailY};
      }else if(g.top?y>=g.top:x>=g.right){
        const d=x-g.detailX;
        if(Math.abs(Math.abs(d)-g.radius-4)>16||y<g.top+25||y>g.top+g.rh-41)return;
        grab={key:"bore",x,start:state.bore,speed:Math.sign(d||1)*2/g.scale};
      }else{
        const first=Math.abs(x-g.xA)<Math.abs(x-g.xB);
        const key=first?"bore":"reference",d=x-(first?g.xA:g.xB);
        if(Math.abs(d)>state[key]*g.radial+16||y<17||y>g.height-16)return;
        grab={key,x,start:state[key],speed:Math.sign(d||1)/g.radial};
      }
      grab.id=e.pointerId;canvas.setPointerCapture(e.pointerId);return;
    }
    if(!grab||grab.id!==e.pointerId)return;
    let value;
    if(grab.key==="contact"){
      const dx=grab.x-x,dy=y-grab.y;
      if(Math.hypot(dx,dy)<6)return;
      value=Math.round(Math.atan2(Math.max(0,dx),dy)/radians);
      const snap=Math.round(value/90)*90;
      if(Math.abs(value-snap)<3)value=snap;
    }else value=Math.round(clamp(grab.start+(x-grab.x)*grab.speed,.3,1.5)*100)/100;
    const now=performance.now(),send=now-last>100;
    if(send)last=now;
    set({[grab.key]:value},send);
  }
  canvas.onpointerdown=e=>pointer(e,true);
  canvas.onpointermove=e=>pointer(e);
  canvas.onpointercancel=canvas.onlostpointercapture=canvas.onpointerup=e=>{if(grab?.id===e.pointerId)stop();};
  canvas.onkeydown=e=>{
    if(e.key==="ArrowLeft"||e.key==="ArrowRight")choose({bore:clamp(fixed(state.bore+(e.key==="ArrowLeft"?-.05:.05)),.3,1.5)});
    else if(e.key==="ArrowUp"||e.key==="ArrowDown")choose({contact:clamp(state.contact+(e.key==="ArrowUp"?5:-5),0,180)});
    else return;
    e.preventDefault();
  };
  const plan=scene.input;
  return {stop,cues:{surface:()=>({...scene.defaults}),narrow:()=>({...plan.narrow}),
    wide:()=>({...plan.wide}),reverse:()=>({...plan.reverse})},
    render(s){
      const r=capillaryReadings(s);
      draw({s,r});
      const text=s.contact===90?"此时液面水平，表面张力没有竖直分量，两管与水槽齐平。":
        (s.contact<90?"管壁处水面更高，管内水位上升。":"管壁处水面更低，管内水位下降。")+
        (s.bore===s.reference?"两管内径相同，水位相同。":
        (s.bore<s.reference?"A":"B")+" 管更细，水位偏离更大，但管壁与管心之间的高度差更小。");
      if(status.textContent!==text)status.textContent=text;
      for(const [v,button] of contacts)button.setAttribute("aria-pressed",String(v===s.contact));
      return r;
    }};
}
