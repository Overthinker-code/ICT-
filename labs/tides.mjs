// Equatorial equilibrium tide, lunar co-rotating frame. Directions are held
// fixed over one lunar day. Relative height is normalized to the lunar term.
export function tideLevel(angle,sunPhase,solarTide) {
  return Math.cos(2*angle) + solarTide*.46*Math.cos(2*(angle-sunPhase*Math.PI/180));
}
export function tides({stage,status,set,button,control,animate,canvasView}){
  stage.setAttribute("aria-label","地月连线固定，金色观察点绕地心运动。拖动海岸点，观察两次隆起。");
  const stop=animate("走一个太阴日","progress",100,6.25,{once:true});
  const draw=canvasView(stage,(c,w,h,s)=>{
    const ox=w*.48,oy=h*.5,R=Math.min(w*.219,h*.285),theta=s.progress*.02*Math.PI;
    const circle=(x,y,r,col)=>{c.fillStyle=col;c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fill();};
    const text=(msg,x,y,color="#224858")=>{
      c.textAlign="center";c.fillStyle=color;c.font="600 12px system-ui";c.fillText(msg,x,y);
    };
    const rel=a=>tideLevel(a,s.sunPhase,s.solarTide);
    c.fillStyle="#f5fafb";c.fillRect(0,0,w,h);
    c.lineWidth=1;c.strokeStyle="#8099a8";c.setLineDash([4,4]);c.beginPath();c.moveTo(12,oy);c.lineTo(w-12,oy);c.stroke();c.setLineDash([]);
    circle(w*.91,oy,16,"#929fbb");circle(w*.91-4,oy-4,5,"#7a8da8");circle(w*.91+5,oy+6,3,"#7a8da8");
    text("月球",w*.91,oy+32);
    if(s.solarTide){
      const a=s.sunPhase*Math.PI/180,x=ox+Math.cos(a)*w*.29,y=oy-Math.sin(a)*h*.423;
      c.strokeStyle="#c17921";c.setLineDash([3,4]);c.beginPath();c.moveTo(ox,oy);c.lineTo(x,y);c.stroke();c.setLineDash([]);
      circle(x,y,11,"#f5bd50");text("太阳方向",x,y<34?y+28:y-20,"#874e1b");
    }
    c.beginPath();
    for(let i=0;i<=180;i++){
      const a=i*Math.PI/90,r=R*(1+.19*rel(a));
      c.lineTo(ox+r*Math.cos(a),oy-r*Math.sin(a));
    }
    c.closePath();c.fillStyle="#add7eb";c.fill();c.strokeStyle="#3574a7";c.lineWidth=2;c.stroke();
    const land=c.createRadialGradient(ox-R*.25,oy-R*.31,R*.1,ox,oy,R*.7);
    land.addColorStop(0,"#548d99");land.addColorStop(1,"#185663");
    circle(ox,oy,R*.67,land);
    c.save(); c.translate(ox,oy); c.rotate(-theta); c.scale(.67*R,.67*R);
    c.beginPath();c.arc(0,0,1,0,Math.PI*2);c.clip();
    c.fillStyle="#88bfa5";
    const continent=new Path2D("M-1 -.51L-.73 -.83L-.41 -.9L-.18 -.69L-.4 -.6L-.25 -.44L-.5 -.32L-.63 -.48L-.86 -.32L-1 -.3ZM.32 -1L.8 -.7L.95 -.36L.74 -.28L.58 -.48L.47 -.36L.08 -.49L.22 -.62L-.12 -.82ZM.8 .15L1 .2L.85 .65L.56 .62L.26 .92L-.12 .81L-.03 .39L.24 .27L.4 .37L.52 .13Z");
    c.fill(continent);c.lineWidth=.012;c.strokeStyle="#e8fffa70";
    for (let i=0;i<6;i++){c.beginPath();c.moveTo(-1,0);c.lineTo(1,0);c.stroke();c.rotate(Math.PI/6);}
    c.beginPath();c.arc(0,0,.64,0,Math.PI*2);c.stroke();c.restore();
    circle(ox,oy,Math.min(R*.4,24),"#105460d9");
    for(let j=0;j<2;j++){
      const sign=j===0?1:-1;
      const offset=oy-9;
      c.beginPath();c.moveTo(ox+sign*R*.61,offset);c.lineTo(ox+sign*R*1.18,offset);c.strokeStyle="#153f59";c.lineWidth=2;c.stroke();
      c.beginPath();c.moveTo(ox+sign*R*1.18,offset);c.lineTo(ox+sign*(R*1.18-7),offset-4);c.lineTo(ox+sign*(R*1.18-7),offset+4);c.fillStyle="#153f59";c.fill();
    }
    text("地球",ox,oy+4,"white");
    const X=ox+R*.67*Math.cos(theta),Y=oy-R*.67*Math.sin(theta);
    c.beginPath();c.moveTo(X,Y);c.lineTo(ox+R*(1+.19*rel(theta))*Math.cos(theta),oy-R*(1+.19*rel(theta))*Math.sin(theta));
    c.lineWidth=2.5;c.strokeStyle="#ab5f15";c.stroke();circle(X,Y,7,"white");circle(X,Y,5,"#eb8c29");
    text("地月连线固定",52,20);text("海面形变已放大",w-62,h-10);
  });
  const canvas=stage.querySelector("canvas");
  canvas.style.cssText="cursor:grab;touch-action:none";
  const drag=e=>{
    const r=canvas.getBoundingClientRect();
    const a=Math.atan2(r.top+r.height*.5-e.clientY,e.clientX-r.left-r.width*.48);
    set({progress:(a*50/Math.PI+100)%100});
  };
  canvas.onpointerdown=e=>{stop();canvas.setPointerCapture(e.pointerId);drag(e);};
  canvas.onpointermove=e=>{if(canvas.hasPointerCapture(e.pointerId))drag(e);};
  button("只看月球",()=>{stop();set({solarTide:0});});
  button("大潮",()=>{stop();set({solarTide:1,sunPhase:0});});
  button("小潮",()=>{stop();set({solarTide:1,sunPhase:90});});
  control("progress","太阴日进度",0,100,.1,"%");
  control("sunPhase","日月夹角",0,180,1,"°",()=>({solarTide:1}));
  return {stop,cues:{relative:()=>({solarTide:0,progress:0}),rotate:()=>({solarTide:0,progress:50}),compare:()=>({solarTide:1,sunPhase:90,progress:0})},
    render(s){
      draw(s);const height=tideLevel(s.progress*Math.PI/50,s.sunPhase,s.solarTide);
      status.textContent=(s.solarTide?"已叠加太阳引潮项，强度取月球的约 46%。":"只看月球的作用。")+"箭头表示月球引起的相对加速度。金点可拖动，潮位按月潮振幅归一化，不对应具体港口。";
      return {level:Math.abs(height)<1e-8?0:height,hours:s.progress/100*(24+50/60)};
    }};
}
