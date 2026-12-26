import { readingScript } from "../format.mjs";
import { createScenePlayback } from "../../shared/scene-playback.mjs";

const field=(label,unit,min,max,defaultValue)=>({label,unit,min,max,...(defaultValue!==undefined&&{defaultValue})});
const metric=(label,unit)=>({label,unit});
export const inclineModel={
  title:"斜面上的受力与运动",
  assumption:"固定的右高斜面足够长，沿坡向上为正，法向指向面外。单个物块视为质点，外力恒定，忽略空气阻力。静止时先比较所需摩擦力和最大静摩擦力。",
  fields:{
    mass:field("质量","kg",.01,200),
    angle:field("倾角","°",0,89),
    force:field("外力大小","N",0,2000,0),
    direction:field("外力方向角（逆时针为正）","°",-180,180,0),
    horizontal:{...field("方向基准（0 沿坡向上，1 水平向右）","",0,1,0),values:[0,1]},
    staticFriction:field("静摩擦因数","",0,3),
    friction:field("动摩擦因数","",0,3),
    velocity:field("沿坡初速度","m/s",-50,50,0),
    g:field("重力加速度","m/s²",.01,100,9.8),
    duration:field("观察时长","s",.05,60,3),
  },
  metrics:{
    normal:metric("支持力","N"),frictionForce:metric("沿坡摩擦力","N"),maxStatic:metric("最大静摩擦力","N"),
    drive:metric("除摩擦外的沿坡合力","N"),acceleration:metric("沿坡加速度","m/s²"),
    v:metric("沿坡速度","m/s"),x:metric("沿坡位移","m"),height:metric("离面距离","m"),heat:metric("摩擦耗散","J"),
  },
  solve:solveIncline
};

// Exact solution under a constant applied force. At zero velocity, solve the
// static inequality again; kinetic friction cannot drive a block backwards.
export function solveIncline({mass,angle,force=0,direction=0,horizontal=0,staticFriction,friction,velocity=0,g=9.8,duration=3}){
  if(staticFriction<friction)throw Error("此模型要求静摩擦因数不小于动摩擦因数。");
  const rad=Math.PI/180,theta=angle*rad,beta=(direction-(horizontal?angle:0))*rad;
  const weight=mass*g,parallel=force*Math.cos(beta),outward=force*Math.sin(beta);
  const eps=64*Number.EPSILON*Math.max(weight,force);
  const tidy=n=>Math.abs(n)<=eps?0:n;
  const drive=tidy(parallel-weight*Math.sin(theta)),reaction=tidy(weight*Math.cos(theta)-outward);
  const normal=Math.max(reaction,0),maxStatic=staticFriction*normal;
  const lift=Math.max(0,-reaction)/mass,airborne=lift>0;
  const holds=!airborne&&Math.abs(drive)<=maxStatic+eps;
  const critical=holds&&normal>0&&Math.abs(Math.abs(drive)-maxStatic)<=eps&&maxStatic>0;
  function segment(v){
    const rest=v===0&&holds;
    const frictionForce=tidy(rest?-drive:-Math.sign(v||drive)*friction*normal);
    return {frictionForce,acceleration:tidy(drive+frictionForce)/mass,rest};
  }
  const start=segment(velocity);
  const stopTime=velocity*start.acceleration<0?-velocity/start.acceleration:null;
  const stopPosition=stopTime===null?null:velocity*stopTime/2;
  const next=segment(0);
  const events=[{t:0,label:airborne?"脱离斜面":start.rest?"静止平衡":"开始观察"}];
  if(stopTime!==null&&stopTime<=duration)events.push({t:stopTime,label:next.rest?"停止滑动":"沿坡速度反向"});
  events.push({t:duration,label:"观察结束"});
  return {
    end:duration,events,normal,maxStatic,drive,airborne,holds,critical,lift,stopTime,stopPosition,
    parallel:tidy(parallel),outward:tidy(outward),
    at(requested){
      const t=Math.min(duration,Math.max(0,requested));
      const switched=stopTime!==null&&t>=stopTime;
      const {frictionForce,acceleration}=switched?next:start;
      const dt=switched?t-stopTime:t,initial=switched?0:velocity;
      const dx=(initial+acceleration*dt/2)*dt;
      const x=(switched?stopPosition:0)+dx;
      const distance=(switched?Math.abs(stopPosition):0)+Math.abs(dx);
      return {normal,frictionForce,maxStatic,drive,acceleration,x,v:initial+acceleration*dt,
        height:lift*t*t/2,heat:friction*normal*distance};
    }
  };
}

// Locate the boundary of static equilibrium in the current force frame.
// A change of contact alone is not a static-friction threshold.
export function limitingAngle(p,solve=solveIncline){
  function margin(angle){
    const r=solve({...p,angle,velocity:0});
    if(!r.normal)return null;
    return Math.abs(r.drive)-r.maxStatic;
  }
  const roots=[];
  let before=margin(0);
  for(let i=1;i<=356;i++){
    let a=(i-1)/4,b=i/4;
    const after=margin(b);
    if(before!==null&&after!==null&&(before<=0)!==(after<=0)){
      for(let j=0;j<54;j++){
        const mid=(a+b)/2;
        if((margin(mid)<=0)===(before<=0))a=mid;else b=mid;
      }
      roots.push((a+b)/2);
    }
    before=after;
  }
  return roots.sort((a,b)=>Math.abs(a-p.angle)-Math.abs(b-p.angle))[0]??null;
}

function mountIncline({parameters,original,fields},solve,criticalAngle){
  const el=id=>document.getElementById(id);
  const scene=el("bench"),plot=el("timeline");
  const frame=parent!==window,buttons=["resolve","friction","motion"];
  const fmt=n=>Math.abs(n)<1e-11?"0":readingText(n);
  const brief=n=>Math.abs(n)<1e-10?"0":String(Number(n.toPrecision(3)));
  const clamp=(x,a,b)=>Math.min(b,Math.max(a,x));
  const put=(n,v)=>{if(n.textContent!==v)n.textContent=v;};
  const text=(id,t)=>{const node=el(id);if(node.textContent!==t)node.textContent=t;};
  const attr=(node,attrs)=>{for(const [k,v] of Object.entries(attrs))node.setAttribute(k,v);return node;};
  const teal="#047668",blue="#355f90",purple="#8252a0",copper="#b4581a",ink="#193b42",gray="#657d80";
  const rad=Math.PI/180;
  let p,track,t=0,focus="resolve",critical,valid=true,reduced=false,update,chart,geom,drag=null,reported=0;
  if(frame)el("title").hidden=true;
  const play=el("play"),bar=el("time"),rate=el("rate");
  function drawNode(root,name,attrs,caption){
    const node=attr(document.createElementNS("http://www.w3.org/2000/svg",name),attrs);
    if(caption!=null)node.textContent=String(caption);root.append(node);return node;
  }
  const line=(root,x1,y1,x2,y2,stroke,width=1,dash="")=>drawNode(root,"line",{x1,y1,x2,y2,stroke,"stroke-width":width,"stroke-dasharray":dash});
  const label=(root,x,y,str,fill=gray,size=11,align="middle",extra={})=>drawNode(root,"text",{x,y,fill,"font-size":size,"text-anchor":align,...extra},str);
  function dot(root,x,y,r,fill,id){
    return drawNode(root,"circle",{cx:x,cy:y,r,fill,...(id&&{id,class:"handle",stroke:"white","stroke-width":2})});
  }
  function report(){
    if(!frame)return;
    parent.postMessage({type:"learning:config",valid,values:{...p,fontSize:Number(el("size").value)},
      measurements:valid?{...track.at(t),t}:{},
      trackState:{time:t,graph:"curve",metric:"v",window:focus,speed:rate.value}},"*");
  }
  function prepareCanvas(){
    const w=Math.max(220,scene.clientWidth),h=Math.max(236,scene.clientHeight);
    scene.replaceChildren();attr(scene,{viewBox:"0 0 "+w+" "+h});
    const a=p.angle*rad,c=Math.cos(a),s=Math.sin(a);
    const ox=w*.5,oy=h*.55,R=Math.min((w*.5-18)/c,(h*.42)/Math.max(.001,s));
    const top={x:ox+R*c,y:oy-R*s},base={x:ox-R*c,y:oy+R*s};
    const radius=w<330?13:17;
    const stop=track.stopTime!==null&&track.stopTime<=track.end?track.stopPosition:0;
    const last=track.at(track.end);
    const reach=Math.max(Math.abs(stop),Math.hypot(last.x,last.height))||1;
    const weight=p.mass*p.g;
    const fMax=Math.max(weight,p.force,track.normal,Math.abs(track.at(0).frictionForce),Math.abs(last.frictionForce));
    const scale=Math.max(31,Math.min(73,w*.21,h*.26))/fMax;
    const external=(p.direction+(p.horizontal?0:p.angle))*rad;
    const barLength=p.force*scale,ux=Math.cos(external),uy=-Math.sin(external);
    // Keep the longest downward, upward and applied vectors inside the frame
    // at both ends of the motion. This only changes the travel display scale.
    const yStart=oy-radius*c, xStart=ox-radius*s;
    const knob=Math.min(Math.max(46,barLength+20),Math.hypot(top.x-xStart,top.y-yStart)-30);
    const gripRoom=Math.hypot(top.x-xStart-ux*knob,top.y-yStart-uy*knob)-25;
    const topRoom=yStart-Math.max(c*track.normal*scale+21,-uy*knob+13);
    const baseRoom=h-yStart-Math.max(weight*scale+22,uy*knob+13);
    const sideRoom=Math.min(xStart,w-xStart)-Math.max(scale*fMax+20,Math.abs(ux)*knob+13);
    const motionScale=Math.max(5,Math.min(52,.42*R,topRoom,baseRoom,sideRoom,gripRoom))/reach;
    const stripe=drawNode(scene,"pattern",{id:"hatch",width:8,height:8,patternUnits:"userSpaceOnUse",patternTransform:"rotate(35)"});
    line(stripe,2,0,2,8,"#a2bab7",1.2);
    const wood=drawNode(scene,"linearGradient",{id:"block",x1:0,y1:0,x2:0,y2:1});
    for(const [offset,color] of [[0,"#f8ebd3"],[.65,"#edc28f"],[1,"#dba96b"]])drawNode(wood,"stop",{offset,"stop-color":color});
    const pts=base.x+","+base.y+" "+top.x+","+top.y+" "+top.x+","+base.y;
    drawNode(scene,"polygon",{points:pts,fill:"#f2f7f6",stroke:"#d7e5e1"});
    drawNode(scene,"rect",{x:-R,y:0,width:2*R,height:8,fill:"url(#hatch)",transform:"translate("+ox+" "+oy+") rotate("+(-p.angle)+")"});
    line(scene,base.x,base.y,top.x,top.y,"#455e5d",2.5);
    if(p.angle>4){
      const ar=Math.min(R*.34,47);
      drawNode(scene,"path",{d:"M"+(base.x+ar)+" "+base.y+"A"+ar+" "+ar+" 0 0 0 "+(base.x+ar*c)+" "+(base.y-ar*s),fill:"none",stroke:teal,"stroke-width":1.4});
      if(p.angle>=78)label(scene,base.x+25,base.y-13,brief(p.angle)+"°",teal,11,"start");
      else if(base.x>48&&p.angle>=40)
        label(scene,base.x-8,base.y-13,brief(p.angle)+"°",teal,11,"end");
      else if(p.angle>=20&&w>340)label(scene,base.x+(ar+20)*Math.cos(a/2),base.y-(ar+20)*Math.sin(a/2)+4,brief(p.angle)+"°",teal,11);
    }
    dot(scene,base.x,base.y,3,gray);
    dot(scene,top.x,top.y,12,"#d7eee9");
    const angleGrip=dot(scene,top.x,top.y,8.5,teal,"angle-handle");
    drawNode(angleGrip,"title",{},"上下拖动，改变斜面倾角");
    dot(scene,top.x,top.y,2.2,"white");
    const origin=drawNode(scene,"g",{});
    const trail=line(scene,0,0,0,0,"#698783",1.3,"3 4");
    const block=drawNode(origin,"g",{transform:"rotate("+(-p.angle)+")"});
    drawNode(block,"rect",{x:-radius*1.25,y:-radius,width:2.5*radius,height:2*radius,fill:"url(#block)",rx:3,stroke:"#976f48","stroke-width":1.25});
    for(const dy of [-.61,.65])line(block,-radius,dy*radius,radius,dy*radius,"#c19464",.65);
    line(block,-radius*1.12,-radius+2,radius*1.12,-radius+2,"#fff4d9",1.5);
    line(block,-radius*1.14,radius-2,radius*1.14,radius-2,"#9e6c41",1.4);
    const gravity=weight*scale;
    const helper=drawNode(origin,"path",{stroke:blue,"stroke-dasharray":"4 3",opacity:.58,fill:"none",
      d:"M0 "+gravity+"L"+(-s*c*gravity)+" "+(s*s*gravity)+"L0 0L"+(s*c*gravity)+" "+(c*c*gravity)+"L0 "+gravity});
    const labelPositions=[];
    function vector(letter,color,u,v,off=0){
      const length=Math.hypot(u,v);
      if(length<1e-7)return;
      const x=-off*v/length,y=off*u/length;
      const arrow=drawNode(origin,"g",{transform:"translate("+x+" "+y+") rotate("+(Math.atan2(v,u)/rad)+")",fill:color,"data-vector":letter||"F"});
      const head=Math.min(8,length*.52);
      line(arrow,0,0,length-head*.65,0,"#ffffffb0",4.3);
      line(arrow,0,0,length-head*.65,0,color,2.5);
      drawNode(arrow,"path",{d:"M"+length+" 0l-"+head+" "+head*.51+"v-"+head*1.02+"z"});
      if(!letter)return;
      const tx=x+u,ty=y+v;
      const ux=u/length,uy=v/length;
      let lx=tx+13*ux,ly=ty+13*uy;
      const offsets=letter==="f"?[12*Math.sign(off),0,22*Math.sign(off),-14,14]:[0,12,-12,22,-22];
      for(const delta of offsets){
        const q=tx+13*ux-delta*uy,r=ty+13*uy+delta*ux;
        if(Math.hypot(q,r)>radius+6 && labelPositions.every(([xx,yy])=>Math.hypot(q-xx,r-yy)>19)){lx=q;ly=r;break;}
      }
      if(Math.hypot(lx-tx,ly-ty)>16)
        line(origin,tx,ty,tx+.6*(lx-tx),ty+.6*(ly-ty),color,1,"2 2");
      labelPositions.push([lx,ly]);
      label(origin,lx,ly+4,letter,color,14,"middle",{"font-weight":700,"paint-order":"stroke",stroke:"white","stroke-width":3.2});
    }
    const upper=drawNode(scene,"g",{});
    dot(upper,0,0,12,"#f0e8f6");
    const handle=dot(upper,0,0,9,p.force?purple:"white","force-handle");
    attr(handle,{stroke:purple,"stroke-width":1.6});
    drawNode(handle,"title",{},"拖动紫色端点，改变外力大小和方向");
    label(upper,0,4,"F",p.force?"white":purple,11,"middle",{"font-weight":700});
    const indicator=drawNode(scene,"g",{});
    const mark=drawNode(indicator,"rect",{width:96,height:22,rx:10,fill:"#e7f5f0"});
    const mode=label(indicator,48,15,"",teal,11,"middle",{"font-weight":600});
    attr(indicator,{transform:"translate(9 9)"});
    const phase=label(scene,w-11,h-9,"",ink,11,"end",{"paint-order":"stroke",stroke:"white","stroke-width":3});
    let prior;
    return m=>{
      const vOffset=radius+m.height*motionScale;
      const dx=motionScale*m.x*c-vOffset*s,dy=-motionScale*m.x*s-vOffset*c;
      const x=ox+dx,y=oy+dy;
      attr(origin,{transform:"translate("+x+" "+y+")"});
      attr(trail,{x1:ox-radius*s,y1:oy-radius*c,x2:x,y2:y,visibility:t>0?"visible":"hidden"});
      attr(helper,{visibility:focus==="resolve"?"visible":"hidden"});
      if(m.frictionForce!==prior){
        prior=m.frictionForce;labelPositions.length=0;
        labelPositions.push([knob*ux,knob*uy]);
        origin.replaceChildren(block,helper);
        vector("G",blue,0,gravity);
        vector("N",teal,-s*track.normal*scale,-c*track.normal*scale);
        vector("f",copper,c*m.frictionForce*scale,-s*m.frictionForce*scale,radius*Math.sign(m.frictionForce));
        if(p.force){
          const offset=Math.abs(Math.cos(external))<.11||Math.abs(Math.cos(external-a))<.11?6:0;
          vector("",purple,ux*barLength,uy*barLength,offset);
        }
        dot(origin,0,0,2.6,ink);
      }
      const gripX=x+knob*ux,gripY=y+knob*uy;
      attr(upper,{transform:"translate("+gripX+" "+gripY+")"});
      geom={x,y,ox,oy,top,scale,gripX,gripY,knob,barLength,external};
      const rest=t===0?p.velocity===0&&track.holds:m.v===0&&track.holds;
      const state=track.airborne?"脱离斜面":rest?track.critical?"静止 · 临界":"静止平衡":
        (m.v||m.acceleration)>0?"沿坡向上":"沿坡向下";
      put(mode,state);
      attr(mark,{fill:rest?"#e5f3ef":track.airborne?"#f2eafa":"#fbf1e7"});
      attr(mode,{fill:rest?teal:track.airborne?purple:copper});
      put(phase,track.airborne?"离面 "+fmt(m.height)+" m":"沿坡位移 "+fmt(m.x)+" m");
    };
  }

  function prepareTimeline(){
    const w=Math.max(220,plot.clientWidth),h=82,l=48,r=w-23,top=16,bottom=h-18;
    plot.replaceChildren();attr(plot,{viewBox:"0 0 "+w+" "+h});
    const times=[0,...(track.stopTime>0&&track.stopTime<track.end?[track.stopTime]:[]),track.end];
    const speeds=times.map(t=>track.at(t).v);
    let lo=Math.min(0,...speeds),hi=Math.max(0,...speeds);
    if(lo===hi){lo=-1;hi=1;}
    const px=t=>l+(r-l)*t/track.end,py=v=>bottom-(bottom-top)*(v-lo)/(hi-lo);
    line(plot,l,top,l,bottom,"#c7d7d8");
    line(plot,l,py(0),r,py(0),"#98aeb0");
    label(plot,8,11,"v / (m/s)",ink,10,"start");
    for(const n of [lo,hi]){
      label(plot,l-5,py(n)+4,brief(n),gray,10,"end");
      if(n)line(plot,l,py(n),r,py(n),"#dce7e8",1,"3 4");
    }
    for(const u of [0,track.end/2,track.end]){
      line(plot,px(u),top,px(u),bottom,"#e1ebea");label(plot,px(u),h-4,brief(u));
    }
    label(plot,w-3,h-17,"t/s",gray,10,"end");
    drawNode(plot,"polyline",{points:times.map((t,i)=>px(t)+","+py(speeds[i])).join(" "),fill:"none",stroke:teal,"stroke-width":2.4});
    if(times.length===3)dot(plot,px(times[1]),py(0),3.8,copper);
    const cursor=line(plot,0,top-4,0,bottom+2,ink);
    const point=dot(plot,0,0,5,teal,"readout");
    return m=>{
      attr(cursor,{x1:px(t),x2:px(t)});attr(point,{cx:px(t),cy:py(m.v)});
      attr(plot,{"aria-valuenow":t,"aria-valuemax":track.end,"aria-valuetext":brief(t)+" 秒，沿坡速度 "+brief(m.v)+" 米每秒"});
    };
  }
  function draw(){
    if(!valid)return;
    const m=track.at(t);
    update(m);chart(m);
    bar.value=t;
    text("clock",fmt(t)+" s");
    text("mg",fmt(p.mass*p.g)+" N");
    for(const [key,unit] of [["normal"," N"],["frictionForce"," N"],["acceleration"," m/s²"],["v"," m/s"],["maxStatic"," N"],["drive"," N"]])
      text(key,fmt(m[key])+unit);
    const moving=m.v!==0||m.acceleration!==0;
    text("kind",track.airborne?"无接触":!m.frictionForce?"摩擦力为零":moving?"滑动摩擦 f":"静摩擦 f");
    const half=Math.max(Math.abs(track.drive),track.maxStatic,1e-10)*1.16;
    el("margin").style.width=(100*track.maxStatic/half)+"%";
    el("pointer").style.left=(50+50*track.drive/half)+"%";
    const guide=track.airborne?"外力向外的分量超过重力压向斜面的分量，支持力和摩擦力均为零。":
      focus==="motion"?(track.stopTime!==null&&track.stopTime<=track.end?
        "在 "+fmt(track.stopTime)+" s 时速度为零，随后"+(track.holds?"保持静止。":"反向滑动。"):
        moving?"拖动速度图回看同一时刻的位移和受力。":"静摩擦足以维持平衡。拖高斜面右端，再看速度图。"):
      focus==="friction"?(moving?"滑动摩擦与相对运动方向相反，大小为 μₖN。":"静摩擦抵消沿坡的驱动力，只有临界状态才达到上限。"):
        "拖动绿色端点调倾角，拖动紫色 F 改变外力。虚线表示重力分解。";
    text("guide",guide);
    for(const key of buttons)el(key).setAttribute("aria-pressed",String(key===focus));
  }
  function layout(){if(valid){update=prepareCanvas();chart=prepareTimeline();draw();}}
  const reel=createScenePlayback(value=>{
    t=value;draw();
    if(performance.now()-reported>240){report();reported=performance.now();}
  },()=>{pause();report();});
  function pause(){reel.stop();text("play",t>=track?.end?"重播":"播放");}
  function run(){
    if(!valid)return;
    if(reel.active){pause();report();return;}
    if(t>=track.end)t=0;
    focus="motion";text("play","暂停");draw();
    const stop=track.stopTime;
    const marks=[0,...(stop>0&&stop<track.end?[stop]:[]),track.end];
    reel.start(t,marks.slice(1).map((to,i)=>({from:marks[i],to,duration:Math.max(1150,5600*(to-marks[i])/track.end),hold:to===stop?620:0})),()=>Number(rate.value));
  }
  function seek(next){
    if(!valid)return;
    t=clamp(next,0,track.end);pause();focus="motion";draw();report();
  }
  function cue(key){
    if(!valid||!buttons.includes(key))return false;
    focus=key;t=0;pause();
    if(key==="motion"&&!reduced&&(!track.holds||p.velocity!==0))run();
    else if(key==="motion"&&reduced)t=track.end;
    draw();report();return true;
  }
  function invalid(message){
    pause();valid=false;text("error",message);
    el("visual").hidden=true;play.disabled=true;bar.disabled=true;el("step").disabled=true;report();
  }
  const entries={},sliders={};
  const bound=(v,key)=>Number.isFinite(v)&&v>=fields[key].min&&v<=fields[key].max&&(!fields[key].values||fields[key].values.includes(v));
  function set(next,at=0,send=true){
    pause();
    for(const key of Object.keys(fields))if(!bound(next[key],key)){
      invalid("请检查"+fields[key].label+"，范围为 "+fields[key].min+" 到 "+fields[key].max+"。");return;
    }
    try{track=solve(next);}catch(err){invalid(err.message);return;}
    p={...next};valid=true;t=clamp(at,0,track.end);
    el("visual").hidden=false;play.disabled=false;bar.disabled=false;el("step").disabled=false;
    critical=criticalAngle(p,solve);
    el("critical").disabled=critical===null;
    text("critical",critical===null?"无临界角":"临界角 "+fmt(critical)+"°");
    for(const key of Object.keys(fields)){
      if(document.activeElement!==entries[key])entries[key].value=String(p[key]);
      if(sliders[key]){
        if(key==="force")sliders[key].max=Math.min(fields.force.max,Math.max(10,Math.ceil(p.mass*p.g*2),Math.ceil(p.force)));
        sliders[key].value=p[key];text("out-"+key,fmt(p[key])+(fields[key].unit?" "+fields[key].unit:""));
      }
    }
    const absolute=p.horizontal?p.direction:p.direction+p.angle;
    const dir=p.horizontal?(p.direction===0?"水平向右":Math.abs(p.direction)===180?"水平向左":p.direction===90?"竖直向上":p.direction===-90?"竖直向下":"custom"):
      p.direction===0?"沿坡向上":Math.abs(p.direction)===180?"沿坡向下":p.direction===90?"垂直拉起":p.direction===-90?"垂直压紧":"custom";
    el("bearing").value=dir;
    text("bearing-note",dir==="custom"?(p.horizontal?"水平":"沿坡")+"基准 "+fmt(p.direction)+"°":"");
    bar.max=track.end;attr(scene,{"aria-label":"斜面倾角 "+fmt(p.angle)+" 度，外力相对水平向右 "+fmt(absolute)+" 度"});
    text("error","");layout();if(send)report();
  }
  function edit(){
    const next=Object.fromEntries(Object.keys(fields).map(key=>[key,Number(entries[key].value||NaN)]));
    set(next);
  }
  for(const [key,f] of Object.entries(fields)){
    const item=document.createElement("label"),input=document.createElement("input");
    item.textContent=f.label+(f.unit?" / "+f.unit:"");item.append(input);
    Object.assign(input,{name:key,type:"number",min:f.min,max:f.max,step:f.values?1:"any",value:parameters[key]});
    input.oninput=edit;entries[key]=input;el("parameters").append(item);
  }
  for(const key of ["angle","force","staticFriction","friction"]){
    const slider=el("slide-"+key);
    sliders[key]=slider;slider.min=fields[key].min;slider.max=fields[key].max;
    slider.step=key==="angle"?.1:key==="force"?"any":.01;
    slider.oninput=()=>{
      const x=key==="force"?Number(slider.valueAsNumber.toPrecision(4)):slider.valueAsNumber;
      const next={...p,[key]:x};
      if(key==="friction"&&x>next.staticFriction)next.staticFriction=x;
      if(key==="staticFriction"&&x<next.friction)next.friction=x;
      focus=key==="angle"||key==="force"?"resolve":"friction";set(next);
    };
  }
  const directions={"沿坡向上":[0,0],"沿坡向下":[180,0],"水平向右":[0,1],"水平向左":[180,1],"竖直向上":[90,1],"竖直向下":[-90,1],"垂直拉起":[90,0],"垂直压紧":[-90,0]};
  el("bearing").onchange=e=>{
    const selected=directions[e.target.value];
    if(selected){focus="resolve";set({...p,direction:selected[0],horizontal:selected[1]});}
  };
  el("parameters").onsubmit=e=>e.preventDefault();
  el("critical").onclick=()=>{
    if(critical===null)return;
    focus="friction";set({...p,angle:critical,velocity:0});
  };
  play.onclick=run;
  bar.oninput=()=>seek(bar.valueAsNumber);
  el("reset").onclick=()=>{focus="resolve";set(original);};
  el("step").onclick=()=>seek(t>=track.end?0:t+track.end/90);
  for(const key of buttons)el(key).onclick=()=>cue(key);
  function resize(v){el("size").value=v;document.documentElement.style.fontSize=v+"px";}
  el("size").oninput=()=>{resize(el("size").valueAsNumber);report();};
  function pointer(e,root){
    const r=root.getBoundingClientRect();
    return {x:e.clientX-r.left,y:e.clientY-r.top};
  }
  function move(e){
    if(!valid||!drag||drag.id!==e.pointerId)return;
    const {x,y}=pointer(e,scene),{g}=drag;
    if(drag.angle){
      const angle=Math.atan2(g.oy-y,x-g.ox)/rad;
      focus="resolve";set({...p,angle:clamp(Math.round(angle*10)/10,0,89)});
    }else{
      const dx=x-g.x,dy=g.y-y,len=Math.hypot(dx,dy);
      let angle=Math.atan2(dy,dx)/rad-(drag.horizontal?0:p.angle);
      if(angle< -180)angle+=360;
      if(angle>180)angle-=360;
      const snap=Math.round(angle/90)*90;
      const direction=Math.abs(angle-snap)<3?snap:Math.round(angle*10)/10;
      const force=clamp((len-(g.knob-g.barLength))/g.scale,0,fields.force.max);
      focus="resolve";set({...p,force:+force.toPrecision(4),direction});
    }
  }
  scene.onpointerdown=e=>{
    if(!valid||e.button!==0)return;
    const {x,y}=pointer(e,scene);
    const a=Math.hypot(x-geom.top.x,y-geom.top.y),b=Math.hypot(x-geom.gripX,y-geom.gripY);
    if(Math.min(a,b)>28)return;
    e.preventDefault();
    pause();drag={id:e.pointerId,angle:a<b,g:geom,horizontal:p.horizontal};
    scene.setPointerCapture(e.pointerId);
  };
  scene.onpointermove=move;
  scene.onpointerup=scene.onpointercancel=scene.onlostpointercapture=()=>{drag=null;};
  plot.onpointerdown=e=>{if(valid&&e.button===0){plot.setPointerCapture(e.pointerId);plot.onpointermove(e);}};
  plot.onpointermove=e=>{if(plot.hasPointerCapture(e.pointerId))seek((pointer(e,plot).x-48)/(plot.clientWidth-71)*track.end);};
  plot.onkeydown=e=>{
    const steps={ArrowLeft:t-track.end/80,ArrowRight:t+track.end/80,End:track.end,Home:0};
    if(Object.hasOwn(steps,e.key)){e.preventDefault();seek(steps[e.key]);}
  };
  document.addEventListener("visibilitychange",()=>{if(document.hidden&&valid){pause();report();}});
  addEventListener("message",e=>{
    if(e.source!==parent)return;
    const d=e.data;
    if(d?.type==="learning:init"){
      const next={...parameters};
      for(const key of Object.keys(fields))if(bound(d.values?.[key],key))next[key]=d.values[key];
      if(Number.isInteger(d.values?.fontSize)&&d.values.fontSize>=12&&d.values.fontSize<=22)resize(d.values.fontSize);
      if(["0.25","0.5","1","2"].includes(d.view?.speed))rate.value=d.view.speed;
      focus=buttons.includes(d.view?.window)?d.view.window:"resolve";
      reduced=!!d.reduceMotion;
      set(next,Number.isFinite(d.view?.time)?d.view.time:0);
    }
    if(d?.type==="learning:pause-demo"){pause();report();}
    if(d?.type==="learning:cue"&&Array.isArray(d.actions)){
      const action=d.actions.find(a=>a.kind==="plot"&&buttons.includes(a.key));
      const applied=!!action&&cue(action.key);
      parent.postMessage({type:"learning:cue-result",ticket:d.ticket,applied},"*");
    }
  });
  set(parameters,0,false);new ResizeObserver(layout).observe(scene);
}

const style=`
:root{font:15px/1.48 system-ui,"PingFang SC",sans-serif;color:#193b42;--line:#dce7e6;--green:#047668;--faint:#507076;color-scheme:light}
*{box-sizing:border-box}body{margin:0;background:#fff}[hidden]{display:none!important}
main{max-width:850px;margin:auto;padding:7px 12px 14px}h1{font-size:1.1rem;margin:4px 0 8px}
button,input,select{font:inherit;color:inherit;min-width:0;accent-color:var(--green)}
button,select,input[type=number]{border:1px solid var(--line);background:#fff;border-radius:8px;padding:5px 9px;min-height:30px}
button,select,summary,input[type=range]{cursor:pointer}button:hover,button[aria-pressed=true]{background:#e8f4f1;color:#065b53;border-color:#b7d8d2}
:focus-visible{outline:2px solid var(--green);outline-offset:1px}
svg{display:block;width:100%;touch-action:none;user-select:none;-webkit-user-select:none}
#bench{height:clamp(246px,35vh,344px)}#timeline{height:82px;cursor:ew-resize}
.handle{cursor:grab}.handle:active{cursor:grabbing}svg text{pointer-events:none}
main,output,input[type=number]{font-variant-numeric:tabular-nums}
#diagram{border:1px solid var(--line);border-radius:12px;overflow:hidden}
dl{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));margin:0;border-block:1px solid var(--line);padding:7px 0}
dl div{padding:0 9px}dl div+div{border-left:1px solid var(--line)}
dt{font-size:.73rem;color:var(--faint)}dd{margin:0;font-weight:600;font-size:.91rem;overflow-wrap:anywhere}
#mg{color:#355f90}#normal{color:var(--green)}#frictionForce{color:#b4581a}
#meter{display:grid;grid-template-columns:auto 1fr auto;align-items:center;gap:9px;font-size:.74rem;padding:7px 10px}
#meter span{white-space:nowrap}#meter span:last-child{text-align:right}
#axis{position:relative;background:#f7e5d6;height:8px;border-radius:8px}
#margin{height:100%;background:#92c8bb;border-radius:8px;position:absolute;left:50%;transform:translateX(-50%)}
#axis:after{content:"";position:absolute;top:-2px;left:50%;width:1px;height:12px;background:#48686a}
#pointer{width:11px;height:11px;border-radius:50%;background:#183c43;border:1px solid white;position:absolute;top:50%;transform:translate(-50%,-50%);z-index:1}
nav,.row,.line{display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin:7px 0;font-size:.78rem}
nav button{flex:1;white-space:nowrap}#play{background:var(--green);border-color:var(--green);color:white;padding-inline:14px}
#time{flex:1;width:36px}#clock{min-width:6ch;text-align:right}
#sliders{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px}
#sliders label{display:grid;grid-template-columns:auto 1fr;gap:3px 6px;border-radius:8px;background:#f4f8f7;padding:5px 9px;font-size:.78rem}
input[type=range]{margin:0;width:100%}#sliders input{grid-column:1/-1}#sliders output{text-align:right;font-weight:600;color:var(--green)}
.line label{color:#8252a0}#critical{margin-left:auto}#critical:disabled{opacity:.6}
footer,details,p{font-size:.77rem;color:var(--faint);margin:6px 0;line-height:1.5}
#guide{color:#20484a}#error{color:#a44113}
form{display:grid;grid-template-columns:repeat(auto-fit,minmax(122px,1fr));gap:7px;margin:8px 0}
form label{display:grid;align-content:end;gap:4px}form input{width:100%}
@media(max-width:430px){main{padding:4px 8px 12px}dl div{padding:0 5px}button,select{padding:4px 7px}#meter{grid-template-columns:1fr auto;gap:6px}#axis{grid-row:2;grid-column:1/-1}#critical{margin-left:0}}
@media(max-width:335px){dl{grid-template-columns:repeat(2,1fr);row-gap:6px}dl div:nth-child(3){border:0}#sliders label{padding:5px 6px;font-size:.7rem}nav{font-size:.73rem}}
`;
export function renderIncline(scene){
  const defaults=Object.fromEntries(Object.entries(inclineModel.fields).map(([k,f])=>[k,f.defaultValue]));
  const parameters={...defaults,...scene.parameters};
  const original={...defaults,...(scene.original?.parameters??scene.parameters)};
  const data=JSON.stringify({parameters,original,fields:inclineModel.fields}).replaceAll("<","\\u003c");
  const range=(key,name)=>'<label>'+name+'<output id="out-'+key+'"></output><input type="range" id="slide-'+key+'" aria-label="'+name+'"></label>';
  return `<!doctype html><html lang="zh-CN" data-paper-canvas data-incline="1"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><style>${style}</style><main>
<h1 id="title">${inclineModel.title}</h1>
<div id="visual"><div id="diagram"><svg id="bench" role="img" aria-label="斜面受力图"></svg>
<dl><div><dt>重力 G</dt><dd id="mg"></dd></div><div><dt>支持力 N</dt><dd id="normal"></dd></div><div><dt id="kind">摩擦力 f</dt><dd id="frictionForce"></dd></div><div><dt>沿坡加速度</dt><dd id="acceleration"></dd></div></dl>
<div id="meter"><span>驱动力 <b id="drive"></b></span><div id="axis"><i id="margin"></i><i id="pointer"></i></div><span>静摩擦上限 <b id="maxStatic"></b></span></div>
<svg id="timeline" role="slider" tabindex="0" aria-valuemin="0" aria-label="沿坡速度随时间变化，拖动回看"></svg></div>
<nav><button id="resolve">分解受力</button><button id="friction">判断摩擦</button><button id="motion">观察运动</button></nav>
<p id="guide"></p></div>
<div class="row"><button id="play">播放</button><button id="step">单步</button><select id="rate" aria-label="演示速度"><option value="0.25">0.25×</option><option value="0.5">0.5×</option><option value="1" selected>1×</option><option value="2">2×</option></select>
<input id="time" type="range" aria-label="实验时间" min="0" step="any"><output id="clock"></output><span id="v"></span></div>
<div id="sliders">${range("angle","斜面倾角") + range("force","外力 F") + range("staticFriction","静摩擦因数 μₛ") + range("friction","动摩擦因数 μₖ")}</div>
<div class="line"><label>方向 <select id="bearing"><option>沿坡向上</option><option>沿坡向下</option><option>水平向右</option><option>水平向左</option><option>竖直向上</option><option>竖直向下</option><option>垂直拉起</option><option>垂直压紧</option><option disabled value="custom">自定义</option></select></label><span id="bearing-note"></span><button id="critical" title="从静止释放，设为最邻近的临界倾角">临界角</button><button id="reset">恢复题设</button></div>
<p id="error" role="alert"></p>
<details><summary>精确设定与初速度</summary><form id="parameters"></form>
<label class="row">画布字号<input type="range" id="size" min="12" max="22" value="15"></label>
<p>沿坡向上为正，向下为负。绿色区间代表静摩擦能平衡的驱动力。滑杆联动保持 μₛ ≥ μₖ。临界角按从静止释放计算。</p>
</details></main><script>${readingScript}${createScenePlayback}\n(${mountIncline})(${data},${solveIncline},${limitingAngle});</script></html>`;
}
