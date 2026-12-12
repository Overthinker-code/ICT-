// One non-turning lane crossing a footpath, with an interlock on either
// side of the pedestrian phase. This is an illustrative cycle, not local law.
export function junctionAt(t) {
  const slot=((t%12)+12)%12;
  return {car:slot<5?"绿":slot<7?"黄":"红",pedestrian:slot>=7.5&&slot<10.5,clear:slot>=10.5&&slot<11.5,slot};
}
export function crosswalk(lab){
  const {stage,canvasView,control}=lab;
  stage.setAttribute("aria-label","直行车道与人行横道。车辆和行人分时通行，中间留出清空路面的时间。");
  control("time","周期内时刻",0,12,.1,"s");
  return canvasView(stage,(c,w,h,s)=>{
    const {slot,car,pedestrian,clear}=junctionAt(s.time),t=slot;
    const middle=w*.57,d=h*.24;
    const rect=(x,y,l,b,color,r=0)=>{
      c.fillStyle=color;c.beginPath();c.roundRect(x,y,l,b,r);c.fill();
    };
    const text=(msg,x,y,color)=>{c.fillStyle=color;c.textAlign="center";c.font="600 12px system-ui";c.fillText(msg,x,y);};
    rect(0,0,w,h,"#e7f0e8");rect(0,h*.5-d,w,2*d,"#536572");
    for(let x=8;x<w;x+=42)if(Math.abs(x-middle)>74)rect(x,h*.5-1,24,2,"#abbac1");
    for(let y=h*.5-d+4;y<h*.5+d-3;y+=12)rect(middle-23,y,46,6,"#edf3f3");
    rect(middle-45,h*.5-d,3,2*d,"#fff");
    const queue=middle-75;
    const vehicle=(x,y,paint)=>{
      rect(x-23,y-12,46,24,paint,7);rect(x-15,y-10,26,20,"#314f5a",4);rect(x-10,y-10,15,20,paint,2);
      rect(x+19,y-9,3,5,"#fff6cc",2);rect(x+19,y+4,3,5,"#fff6cc",2);
    };
    const f=Math.min(1,t/5),move=(w+38-queue)*f;
    vehicle(queue+move,h*.5+d*.44,"#e8ad62");
    vehicle(queue-(1-f)*(queue+46),h*.5-d*.44,"#adcbc7");
    const y=h*.5-d-18+(2*d+36)*Math.max(0,Math.min(1,(t-7.5)/4));
    rect(middle-11,y-6,22,12,"#306f9e",6);
    c.fillStyle="#a56132";c.beginPath();c.arc(middle,y-1,6,0,2*Math.PI);c.fill();
    const lamp=(x,y,on)=>{rect(x-5,y-5,10,10,on==="黄"?"#b1770f":on?"#087268":"#a63820",5);};
    lamp(w*.07,21,car==="黄"?car:car==="绿");text("直行车 · "+car+"灯",w*.07+56,25,"#1b4750");
    lamp(w*.07,h-18,pedestrian);text(pedestrian?"行人 · 通行":clear?"行人 · 清空":"行人 · 等待",w*.07+58,h-14,"#1b4750");
  });
}
