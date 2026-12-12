export function crossing({boatSpeed:v,currentSpeed:u,riverWidth:w,heading}){
  const a=heading*Math.PI/180;
  const dx=u-v*Math.sin(a),dy=v*Math.cos(a);
  const flight=w/dy,shift=dx*flight;
  const drift=Math.abs(shift)<1e-8?0:shift;
  return {flight,drift,distance:Math.hypot(w,drift),best:v===u?null:Math.asin(Math.min(v,u)/Math.max(v,u))*180/Math.PI};
}
export function river({stage,control,status,set,button,animate,state,canvasView}){
  stage.setAttribute("aria-label","俯视渡河。水流向右。拖动船头调整航向，虚线连接起点和预计登陆点。");
  const stop=animate("开始渡河","progress",100,13,{once:true});
  const short=()=>({progress:0,heading:crossing(state).best??80});
  button("用时最短",()=>{stop();set({heading:0,progress:0});});
  const minimize=button("航程最短",()=>{stop();set(short());});
  control("heading","向上游偏", -85,85,.1,"°");
  control("progress","航程进度",0,100,.1,"%");
  control("boatSpeed","静水船速",.5,12,.1,"m/s");
  control("currentSpeed","水速",0,12,.1,"m/s");
  control("riverWidth","河宽",10,500,1,"m");

  const draw=canvasView(stage,(c,w,h,s)=>{
    const {drift,flight}=crossing(s),a=s.heading*Math.PI/180,t=s.progress/100;
    const cyan="#066b60",blue="#1c6eac",rust="#b35a2b",ink="#264e59";
    const text=(label,x,y,color=ink,align="center")=>{c.font="600 12px system-ui";c.textAlign=align;c.fillStyle=color;c.fillText(label,x,y);};
    const line=(x,y,X,Y,color,size,dashed)=>{
      c.strokeStyle=color;c.lineWidth=size;c.setLineDash(dashed?[5,4]:[]);c.beginPath();c.moveTo(x,y);c.lineTo(X,Y);c.stroke();c.setLineDash([]);
    };
    const arrow=(x,y,X,Y,color,size=2.2)=>{
      const len=Math.hypot(X-x,Y-y);
      if(len<.5)return;
      const d=Math.atan2(Y-y,X-x);
      line(x,y,X,Y,color,size);
      for(const dir of [-1,1])line(X,Y,X-Math.min(7,len*.35)*Math.cos(d+dir*.55),Y-Math.min(7,len*.35)*Math.sin(d+dir*.55),color,size);
    };
    const scale=Math.min((h-104)/s.riverWidth,(w-136)/Math.max(1,Math.abs(drift)));
    const gap=Math.max(54,scale*s.riverWidth),top=(h-gap)/2,base=top+gap;
    const start=(w-drift*scale)/2,end=w-start;
    const water=c.createLinearGradient(0,top,0,base);
    water.addColorStop(0,"#a7d3d8");water.addColorStop(.46,"#d3eff2");water.addColorStop(1,"#a8d6db");
    c.fillStyle="#eff5e8";c.fillRect(0,0,w,h);c.fillStyle=water;c.fillRect(0,top,w,gap);
    for (const y of [top,base])line(0,y,w,y,"#96b6a8",4);
    text("船对水",w*.21,18,blue);text("水对岸",w*.5,18,rust);text("船对岸",w*.79,18,cyan);
    c.save();c.beginPath();c.rect(0,top,w,gap);c.clip();
    if(s.currentSpeed)for(let i=0;i<5;i++)for(let j=-1;j<6;j++){
      const x=j*w/5+(20*i+s.currentSpeed*flight*t*scale)%(w/5),y=top+gap*(i+.5)/5;
      arrow(x,y,x+Math.min(30,w/13),y,"#70b3be",1);
    }
    c.restore();
    line(start,base,start,top,ink,1,true);line(start,base,end,top,cyan,2,true);
    const bx=start+(end-start)*t,by=base-gap*t;
    line(start,base,bx,by,cyan,3);
    text("到达点",end,top-11);text("出发点",start,base+22);
    const k=Math.min(49,gap*.52)/Math.max(s.currentSpeed,s.boatSpeed);
    const x=bx-k*s.boatSpeed*Math.sin(a),y=by-k*s.boatSpeed*Math.cos(a);
    c.save();c.translate(bx,by);c.rotate(-a);
    c.fillStyle="#fff";c.strokeStyle=ink;c.lineWidth=1.5;
    c.beginPath();c.moveTo(0,-16);c.quadraticCurveTo(11,-8,7,13);c.lineTo(-7,13);c.quadraticCurveTo(-11,-8,0,-16);c.fill();c.stroke();
    c.fillStyle=rust;c.fillRect(-4,3,8,7);c.restore();
    if(t<.8){
      arrow(bx,by,x,y,blue);arrow(x,y,x+k*s.currentSpeed,y,rust);
      arrow(bx,by,x+k*s.currentSpeed,y,cyan,3);
    }
    text("t = "+Number((flight*t).toFixed(2))+" s",12,h-9,ink,"left");
    if(scale*s.riverWidth<54)text("纵向放大",w-15,h-9,rust,"right");
  });
  const canvas=stage.querySelector("canvas");canvas.style.cssText="touch-action:none;cursor:grab";
  let last;
  canvas.onpointerdown=e=>{stop();canvas.setPointerCapture(e.pointerId);last={x:e.clientX,angle:state.heading};};
  canvas.onpointermove=e=>{
    if(canvas.hasPointerCapture(e.pointerId))set({heading:Math.round((last.angle+(last.x-e.clientX)*180/canvas.clientWidth)*10)/10});
  };
  return {stop,cues:{aim:()=>({progress:0,heading:25}),fast:()=>({progress:0,heading:0}),short},
    render(s){
      const {flight,drift,distance,best}=crossing(s);draw(s);
      minimize.disabled=best!==null&&best>85;
      minimize.textContent=best===null?"接近最短":"航程最短";
      const route=!drift?"直达正对岸":"落在"+(drift>0?"下游":"上游")+" "+Number(Math.abs(drift).toFixed(2))+" m 处";
      status.textContent=(best===null?"此时不存在有限时间的最短航线。":best>85?"理论最短航线角度超出可调范围。":"")+
        "预计"+route+"。左右拖动调整船头，偏移正号表示下游。";
      return {flight,drift,distance};
    }};
}
