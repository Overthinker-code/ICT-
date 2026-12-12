// Plane travelling wave. The air column has a metric x scale. The
// transducers are separate, enlarged sketches with no length calibration.
const tau=2*Math.PI;
const ocean="#165469",teal="#087b72",amber="#b05221",violet="#7447ac";
export function soundReading(s){
  return {wavelength:s.soundSpeed/s.frequency,period:1000/s.frequency};
}
export function particle(x,s){
  const l=s.soundSpeed/s.frequency;
  return x-.046*l*(s.drive/100)*Math.sin(tau*(x/l-s.phase/100));
}

function drawLesson(c,w,h,s,input){
  const {mode,stages}=input,ear=mode==="ear",emit=mode==="speaker"||mode==="air";
  const focus=stages[s.focus]?.key||stages[0].key;
  const {wavelength:l}=soundReading(s);
  const phase=s.phase/100;
  const scale=Math.min(w/640,h/342);
  c.save();c.translate((w-scale*640)/2,(h-scale*342)/2);c.scale(scale,scale);
  const size=Math.min(21,Math.max(13,12/scale));
  const text=(label,x,y,color=ocean,max=160)=>{
    c.fillStyle=color;c.font="600 "+size+"px system-ui";c.textAlign="center";c.textBaseline="middle";c.fillText(label,x,y,max);
  };
  const line=(pts,color,width=2,dash=[])=>{
    c.beginPath();c.lineCap="round";c.lineJoin="round";
    c.setLineDash(dash);
    for(const p of pts)c.lineTo(...p);
    c.strokeStyle=color;c.lineWidth=width;c.stroke();c.setLineDash([]);
  };
  const box=(x,y,W,H,r,fill,ink=null)=>{
    c.beginPath();c.roundRect(x,y,W,H,r);c.fillStyle=fill;c.fill();
    if(ink){c.strokeStyle=ink;c.lineWidth=1.6;c.stroke();}
  };
  const spot=(x,y,r,color,edge)=>{
    c.beginPath();c.arc(x,y,r,0,tau);c.fillStyle=color;c.fill();
    if(edge){c.strokeStyle=edge;c.lineWidth=2;c.stroke();}
  };
  const bright=(key,x,y,width,height)=>{
    if(focus===key)box(x,y,width,height,13,"#dcf0ea","#6fb9b0");
  };
  const from=emit?(mode==="air"?115:245):28;
  const end=emit?610:ear?246:380;
  const origin=emit?from:end;
  const length=ear?2:2.4;
  const at=x=>from+x*(end-from)/length;
  const px=particle(emit?0:length,s)-(emit?0:length);
  const amplitude=px/l*235;
  const mid=origin+amplitude;
  bright("air",from-8,56,end-from+16,183);
  bright("spacing",from-8,241,end-from+16,84);
  bright(emit?"source":"membrane",origin-21,61,42,164);
  line([[from,45],[end-10,45]],teal,2.5);
  line([[end-22,39],[end-10,45],[end-22,51]],teal,2.5);
  text(ear?"空气与外耳道":"空气 · 波的传播方向",(from+end)/2,24,teal,end-from-8);
  // Every marker keeps its identity as the wave passes. Never move a dot
  // with the advancing compression front.
  c.save();c.beginPath();c.rect(from,83,end-from,117);c.clip();
  const count=ear?44:54;
  for(let i=-2;i<=count+2;i++){
    for(let j=0;j<9;j++){
      const x=length*(i+(j%2)*.5)/count;
      const peak=Math.cos(tau*(x/l-phase));
      spot(at(particle(x,s)),94+j*12,2.08,"rgba(14,102,129,"+(.63+peak*.31*s.drive/100)+")");
    }
  }
  c.restore();
  const ref=length*.48;
  line([[at(ref),75],[at(ref),210]],"#658597",1.4,[4,4]);
  spot(at(particle(ref,s)),142,6.1,amber,"#fff");
  line([[from+5,74],[end-5,74]],"#7aabb7",3);
  line([[from+5,211],[end-5,211]],"#7aabb7",3);
  text("橙点 · 同一团空气",(from+end)/2,231,amber,end-from-10);
  const a=(length-l)*.5,b=a+l;
  // A moveable bracket measures one full spatial period even in a
  // viewport narrower than two wavelengths.
  const x1=at(a),x2=at(b);
  line([[x1,261],[x1,274],[x2,274],[x2,261]],teal,2.4);
  text("λ ≈ "+Number(l.toPrecision(3))+" m",(from+end)/2,297,teal,end-from-5);
  c.beginPath();c.moveTo(origin,85);c.quadraticCurveTo(origin+2*amplitude,141,origin,199);
  c.lineWidth=6;c.strokeStyle=violet;c.stroke();
  for(const y of [83,201])spot(origin,y,5,violet);
  if(ear){
    bright("bones",270,58,151,165);
    bright("cochlea",425,47,202,190);
    text("中耳",345,25);
    text("内耳",526,25);
    const pivot=[320,116],contact=[mid,142],joint=[293+amplitude*.6,85],stirrup=[409+amplitude*.36,149];
    const bone=(points,width)=>{line(points,"#ac7744",width+3.6);line(points,"#ffe1a6",width);};
    bone([contact,[284+amplitude*.7,174],joint],9);
    bone([joint,pivot,[358+amplitude*.36,147]],11);
    bone([[358+amplitude*.36,147],[stirrup[0],134],[stirrup[0],164],[358+amplitude*.36,147]],5);
    spot(...joint,9,"#ffedc7","#a87642");spot(...pivot,6,"#f5ce92","#a87642");
    line([stirrup,[442,150]],teal,4);
    const curl=Array.from({length:181},(_,i)=>{
      const angle=i/180*tau*2.57,r=77-i*.38;
      return [519-r*Math.cos(angle),150-r*Math.sin(angle)];
    });
    line(curl,"#37728d",21);line(curl,"#b3e3e3",17);
    for(let i=0;i<9;i++)spot(...curl[Math.round((i+phase)*19)],3.8,teal);
    line([[520,149],[553,176],[604,130],[627,130]],"#a06acb",8);
    const pulses=[[553,176],[570,161],[590,143],[604,130],[626,130]];
    if(s.drive>0)spot(...pulses[Math.min(4,Math.floor(phase*5))],5,"#f2c247","#765489");
    line([[origin,209],[origin,249],[287,249]],violet,1.4);
    text("鼓膜",317,249,violet,53);
    text("锤骨 · 砧骨 · 镫骨",345,207,ocean,139);
    text("耳蜗",504,248,teal);
    text("听神经",589,248,violet,77);
    text("机械振动   →   感觉细胞   →   神经信号",450,295,ocean,347);
  }else if(mode!=="air"){
    const dir=emit?-1:1;
    const x=dist=>mid+dir*dist;
    bright("coil",emit?14:417,54,211,177);
    text(emit?"动圈扬声器":"动圈麦克风",emit?119:507,24);
    for(const sign of [-1,1]){
      const bx=origin+dir*100-58;
      box(bx,sign<0?77:179,116,29,4,sign<0?"#b75444":"#427db7");
      text(sign<0?"N":"S",bx+58,sign<0?91:193,"#fff");
    }
    line([[x(89),142],[x(43),142],[origin,87],[mid,142],[origin,198],[x(43),142]],"#456a79",3);
    // Moving voice coil is shown schematically between the pole pieces.
    box(Math.min(x(73),x(126)),115,53,54,7,"#ecd3a783","#c38d4f");
    for(let k=0;k<6;k++){
      spot(x(77+k*9),122,3.4,amber,"#fff");
      spot(x(77+k*9),162,3.4,amber,"#fff");
    }
    line([[x(123),119],[x(169),119],[x(169),93]],amber);
    line([[x(123),165],[x(169),165],[x(169),194]],amber);
    text("磁隙中的线圈",origin+dir*113,234,ocean,180);
    text(emit?"电信号 → 振膜":"振膜 → 电信号",origin+dir*116,287,violet,205);
  }else{
    text("振膜",55,85,violet,82);
    line([[36,142],[mid-8,142]],violet,5);
    line([[59,175],[91,175]],violet,2);
    line([[68,169],[59,175],[68,181]],violet);line([[82,169],[91,175],[82,181]],violet);
    text("往复振动",59,228,amber,92);
  }
  c.restore();
}

export function sound({scene,stage,button,animate,status,canvasView,state,set,control}){
  const {input}=scene;
  const draw=canvasView(stage,(c,w,h,s)=>drawLesson(c,w,h,s,input));
  const stop=animate("观察振动","phase",100,()=>25*state.frequency/500);
  const canvas=stage.querySelector("canvas");
  canvas.style.cssText="cursor:ew-resize;touch-action:none;height:auto;aspect-ratio:640/342;max-height:440px";
  let start;
  canvas.onpointerdown=e=>{
    if(start||e.button!==0)return;
    stop();start={id:e.pointerId,x:e.clientX,phase:state.phase};
    canvas.setPointerCapture(e.pointerId);
  };
  canvas.onpointermove=e=>{
    if(e.pointerId!==start?.id)return;
    set({phase:start.phase+(e.clientX-start.x)/canvas.clientWidth*126});
  };
  canvas.onlostpointercapture=()=>{start=null;};
  control("frequency","频率",200,1000,1,"Hz");
  control("drive","相对振幅",10,100,1,"%");
  control("soundSpeed","空气中声速",300,380,1,"m/s");
  control("phase","一个周期",0,100,.1,"%");
  const labels={air:"空气",membrane:"振膜",source:"声源",bones:"听小骨",cochlea:"耳蜗",spacing:"波长",coil:"线圈"};
  const cues={},buttons=input.stages.map(({key},i)=>{
    cues[key]=()=>({focus:i});
    const label=key==="membrane"&&input.mode==="ear"?"鼓膜":labels[key];
    return button(label,()=>{stop();set(cues[key]());});
  });
  const chapter=s=>input.stages[s.focus]?s.focus:0;
  return {stop,cues,chapter,render(s){
    const i=chapter(s);
    buttons.forEach((btn,k)=>btn.setAttribute("aria-pressed",String(k===i)));
    const tip=input.stages[i].title+"。拖动画面查看振动，橙点不会跟着波跑到另一端。";
    if(status.textContent!==tip)status.textContent=tip;
    draw(s);return soundReading(s);
  }};
}
