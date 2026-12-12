const clamp=(v,a=0,b=1)=>Math.min(b,Math.max(a,v));
const point=(t,a,b)=>clamp((t-a)/(b-a));
const show=n=>Number(n.toFixed(2));
export function fluidState({mode},s){
  const t=s.progress;
  if(mode==="lock"){
    const gain=(s.high-s.low)*point(t,33,69);
    return {chamber:s.low+gain,gain};
  }
  if(mode==="siphon"){
    const head=Math.max(0,50-s.outlet);
    return {head,flowSpeed:s.primed?Math.sqrt(2*9.8*head/100):0};
  }
  const {areaRatio:r,leftLevel:a,rightLevel:b}=s;
  const finalDepth=(a+b*r)/(1+r),moved=1-(1-point(t,5,100))**2;
  if(moved===1)return {finalDepth,leftNow:finalDepth,rightNow:finalDepth};
  return {finalDepth,leftNow:a+(finalDepth-a)*moved,rightNow:b+(finalDepth-b)*moved};
}
const dark="#224851",teal="#00776c",steel="#627d89",rust="#ab5626";
function pens(c,w,h){
  function box(x,y,W,H,color,r=0){
    c.fillStyle=color;c.beginPath();c.roundRect(x,y,W,H,r);c.fill();
  }
  function line(pts,color=steel,width=2,dash=[],offset=0){
    c.lineWidth=width;c.strokeStyle=color;c.lineJoin="round";c.lineCap="round";
    c.beginPath();c.setLineDash(dash);c.lineDashOffset=offset;
    for(const p of pts)c.lineTo(...p);
    c.stroke();c.setLineDash([]);c.lineDashOffset=0;
  }
  function text(msg,x,y,color=dark){
    c.fillStyle=color;c.font="600 "+clamp(w/39,11,14)+"px system-ui";c.textBaseline="middle";c.textAlign="center";c.fillText(msg,x,y);
  }
  function water(a,b,y,d){
    const g=c.createLinearGradient(0,y,0,d);
    g.addColorStop(0,"#9de0e7");g.addColorStop(1,"#5fa9cc");
    box(a,y,b-a,d-y,g);line([[a,y],[b,y]],"#2d8da3",2);
    for(let i=a+6;i+12<b;i+=28)line([[i,y+5],[i+10,y+5]],"#ffffff6b",1.6);
  }
  function pipe(pts,t,on=true,dir=1){
    line(pts,"#4e7585",13);line(pts,on?"#ade9ee":"#f5fafa",9);
    if(on&&dir)line(pts,"#2986ae",4,[7,14],-dir*t*2);
  }
  function handle(x,y){
    c.fillStyle="white";c.beginPath();c.arc(x,y,8,0,Math.PI*2);c.fill();
    c.fillStyle=teal;c.beginPath();c.arc(x,y,5,0,Math.PI*2);c.fill();
  }
  box(0,0,w,h,"#f5f9f9");
  return {box,line,text,water,pipe,handle};
}
function chamber(c,w,h,s,lab){
  const {box,line,text,water,pipe,handle}=pens(c,w,h),t=s.progress;
  const base=h-56,k=(base-51)/8,Y=v=>base-k*v;
  const {chamber}=fluidState({mode:"lock"},s),y=Y(chamber),a=w*.3,b=w*.7;
  const entry=1-point(t,19,29),exit=point(t,70,80),fill=t>32&&t<70;
  const gate=(x,r)=>{
    const top=35+(base-35)*r;
    if(r<1){
      box(x-6,top,12,base-top,steel,2);
      box(x-3,top,4,base-top,"#99adb7");
      for(let i=top+12;i<base;i+=15)line([[x-5,i],[x+5,i]],"#466575",2);
    }
  };
  text("下游",a/2,18);text("闸室",w*.5,18);text("上游",w-a/2,18);
  water(0,a,Y(s.low),base);water(a,b,y,base);water(b,w,Y(s.high),base);
  gate(a,entry);gate(b,exit);
  box(0,base,w,h-base,"#dfe6e7");line([[0,base],[w,base]],steel,3);
  pipe([[w*.86,base-12],[w*.86,base+19],[w*.58,base+19],[w*.58,base-12]],t,fill);
  box(b-6,base+12,12,14,fill?teal:rust,2);
  text(fill?"充水阀开启":"充水阀关闭",w*.31,base+24,fill?teal:rust);
  const cx=w*(.14+.36*point(t,0,18)+.36*point(t,81,100)),size=Math.min(1,w/465,(h-10)/240);
  c.save();c.translate(cx,y);c.scale(size,size);
  box(-20,-23,35,19,"#fafcf9",4);box(-20,-25,35,4,teal,2);
  for(let i=-16;i<12;i+=10)box(i,-18,8,7,"#36657a",1);
  line([[-10,-23],[-10,-36]],steel,2);box(-9,-36,13,7,"#d97846",1);
  c.fillStyle="#244b62";c.beginPath();c.moveTo(-36,-8);c.lineTo(40,-8);c.lineTo(25,6);c.lineTo(-24,6);c.fill();
  line([[-31,-3],[32,-3]],"#d67b4d",2);c.restore();
  for(const [x,value] of [[.12,s.low],[.5,chamber],[.88,s.high]])text(show(value)+" m",x*w,Math.min(base-10,Y(value)+17),"#184662");
  handle(cx-25*size,y-8);
  lab.drag=(x0,y0,x1,y1,start)=>{
    if(Math.abs(y1-y0)>Math.abs(x1-x0)*1.35){
      const gain=fluidState({mode:"lock"},start).gain+(y0-y1)/k;
      return {progress:33+36*clamp(gain/(start.high-start.low))};
    }
    return {progress:start.progress+120*(x1-x0)/w};
  };
}
function siphon(c,w,h,s,lab){
  const {box,line,text,water,pipe,handle}=pens(c,w,h);
  const k=(h-78)/100,Y=v=>h-36-k*v,x=.77*w,y=Y(s.outlet),B=Y(0),A=Y(50),H=Y(s.crest);
  const {flowSpeed,head}=fluidState({mode:"siphon"},s);
  water(.075*w,.445*w,A,B);
  line([[.075*w,Y(64)],[.075*w,B],[.445*w,B],[.445*w,Y(64)]],steel,4);
  text("源水面",.165*w,A+19);text("50 cm",.165*w,A+37);
  line([[.45*w,A],[w-10,A]],"#648b99",1.6,[4,4]);
  const tip=.31*w,points=[[tip,B-15],[tip,H+10],[tip+10,H],[x-10,H],[x,H+10],[x,y]];
  if(s.primed){
    pipe(points,s.progress,true,flowSpeed>0?1:0);
    if(flowSpeed>0){
      line([[x,y+5],[x,B+4]],"#3391b8",4,[4,8],-s.progress*2);
      line([[x-9,B+7],[x+10,B+7]],"#69b4ce",2);
    }
  }else{
    pipe(points,0,false);
    line([[tip,B-15],[tip,A]],"#439abc",7);
  }
  handle(x,y);handle((x+tip)/2,H);
  text("管顶 "+show(s.crest)+" cm",(x+tip)/2,H-21);
  text("出口",x+35,y-10,teal);text(show(s.outlet)+" cm",x+35,y+8,teal);
  text("有效落差 "+show(head)+" cm",w*.42,h-14);
  lab.drag=(x0,y0,x1,y1,initial)=>x0<.67*w ? {crest:Math.round(initial.crest+(y0-y1)/k)}:{outlet:Math.round(initial.outlet+(y0-y1)/k)};
}
function communicating(c,w,h,s,lab){
  const {box,line,text,water,pipe,handle}=pens(c,w,h),{leftNow,rightNow}=fluidState({mode:"communicating"},s);
  const base=h-35,K=(base-46)/50,a=w*.25,b=w*.75;
  const d=.36*w/Math.max(1,s.areaRatio),D=d*s.areaRatio;
  const dir=Math.sign(leftNow-rightNow);
  pipe([[a,base-10],[b,base-10]],s.progress,s.progress>=5&&!!dir,dir);
  box(w*.5-6,base-20,12,20,s.progress<5?rust:teal,3);
  for (const [x,width,level] of [[a,d,leftNow],[b,D,rightNow]]){
    const y=base-K*level;
    water(x-width/2,x+width/2,y,base);
    line([[x-width/2,34],[x-width/2,base],[x+width/2,base],[x+width/2,34]],steel,3);
    handle(x,y);
    text(show(level)+" cm",x,y-19);
  }
  text("截面积比 1 ∶ "+show(s.areaRatio),w*.5,h-13);
  lab.drag=(x0,y0,x1,y1,initial)=>{
    const key=x0<w/2?"leftLevel":"rightLevel";
    return {[key]:Math.round((key==="leftLevel"?fluidState({mode:"communicating"},initial).leftNow:fluidState({mode:"communicating"},initial).rightNow)+(y0-y1)/K),progress:0};
  };
}
export function fluids(lab){
  const {scene,state,stage,button,control,set,canvasView,animate,status}=lab;
  const mode=scene.input.mode;
  const lock=mode==="lock",curve=mode==="siphon",renderer=lock?chamber:curve?siphon:communicating;
  stage.setAttribute("aria-label",scene.title+"。拖动图中圆点或使用下方控件。");
  const draw=canvasView(stage,(c,w,h,s)=>renderer(c,w,h,s,lab));
  const canvas=stage.querySelector("canvas");
  const stop=animate(lock?"演示过闸":curve?"观察流向":"打开阀门","progress",100,
    curve?()=>fluidState(scene.input,state).flowSpeed*12:lock?6:14,{once:!curve});
  let tune;
  if(lock){
    button("进闸",()=>{stop();set({progress:18});});
    button("充水",()=>{stop();set({progress:51});});
    button("出闸",()=>{stop();set({progress:100});});
    control("high","上游水位",5,8,.5,"m");
    control("low","下游水位",1.5,4,.5,"m");
  }else if(curve){
    tune=button("断开水柱",()=>{stop();set({primed:1-state.primed});});
    button("等高",()=>{stop();set({outlet:50});});
    control("outlet","出口高度",4,60,1,"cm");
    control("crest","管顶高度",75,100,1,"cm");
  }else{
    button("等截面",()=>{stop();set({areaRatio:1});});
    button("交换高低",()=>{stop();set({leftLevel:state.rightLevel,rightLevel:state.leftLevel,progress:0});});
    control("leftLevel","左侧初始水深",8,48,1,"cm");
    control("rightLevel","右侧初始水深",8,48,1,"cm");
    control("areaRatio","右侧 / 左侧截面积",.5,3,.1);
  }
  if(!curve)control("progress","演示进度",0,100,.1,"%");
  let grip;
  canvas.style.cssText="cursor:grab;touch-action:none";
  canvas.onpointerdown=e=>{
    if(grip||e.button!==0)return;
    stop();const rect=canvas.getBoundingClientRect();
    grip={rect,x:e.clientX-rect.left,y:e.clientY-rect.top,pointer:e.pointerId,start:{...state}};
    canvas.setPointerCapture(e.pointerId);
  };
  canvas.onpointermove=e=>{
    if(e.pointerId!==grip?.pointer)return;
    const {rect,x,y,start}=grip;
    set(lab.drag(x,y,e.clientX-rect.left,e.clientY-rect.top,start));
  };
  canvas.onlostpointercapture=()=>{grip=null;};
  return {stop,cues:lock?{enter:()=>({progress:8}),close:()=>({progress:31}),fill:()=>({progress:51}),open:()=>({progress:80}),leave:()=>({progress:100})}:
    curve?{path:()=>({primed:1,outlet:16}),height:()=>({primed:1,outlet:50}),break:()=>({primed:0,outlet:16})}:
      {start:()=>({progress:0}),flow:()=>({progress:36}),balance:()=>({progress:100})},
    render(s){
      const r=fluidState(scene.input,s);draw(s);
      if(curve){
        stop.setEnabled(r.flowSpeed>0);
        tune.textContent=s.primed?"断开水柱":"充满管道";
        status.textContent=!s.primed?"水柱中断，普通虹吸不再持续。":r.head===0?"出口不低于源水面，无法靠重力持续排出。":
          "出口比水面低 "+show(r.head)+" cm。拖动管顶，再拖出口，对比速度。";
      }else if(lock){
        status.textContent=s.progress<=18?"船从下游驶入。左右拖船回看，向上拖动可观察充水。":
          s.progress<33?"下游闸门关闭后才允许充水。":s.progress<69?"小阀通水，两端主闸门都关闭。船随水位上升。":
          s.progress<81?"闸室已与上游水位齐平，可以开闸。":"船沿上游水面驶出。";
      }else status.textContent=s.progress<5?"两侧目前隔开，拖动水面的圆点调整初始高度。":r.leftNow===r.rightNow?"底部压强相等，水面齐平。":
        (r.leftNow>r.rightNow?"左侧":"右侧")+"底部水压较大，水正在流向另一侧。";
      return r;
    }};
}
