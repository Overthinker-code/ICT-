// Shared instrument lettering and drawing units. The physics models never
// consume canvas pixels, including during a resize or a high-DPI redraw.
export const ink="#173f49",aqua="#00776d",clay="#b45322",mist="#678799",sea="#2466a0";
export const fmt=(n,d=2)=>Number(n.toFixed(d));
export function instrument(c,w){
  const font=Math.max(11,Math.min(14,w/41));
  function line(pts,stroke=mist,width=1.6,dash=[]){
    c.beginPath();c.lineJoin="round";c.lineCap="round";c.setLineDash(dash);
    for(const [x,y] of pts)c.lineTo(x,y);
    c.lineWidth=width;c.strokeStyle=stroke;c.stroke();c.setLineDash([]);
  }
  function rect(x,y,width,height,fill,r=0,edge){
    c.beginPath();c.roundRect(x,y,width,height,r);c.fillStyle=fill;c.fill();
    if(edge){c.lineWidth=1.1;c.strokeStyle=edge;c.stroke();}
  }
  function dot(x,y,r,color,edge=null){
    c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fillStyle=color;c.fill();
    if(edge){c.lineWidth=1.7;c.strokeStyle=edge;c.stroke();}
  }
  function label(t,x,y,color=ink,max=w,size=font,align="center"){
    c.fillStyle=color;c.font="600 "+size+"px system-ui";c.textAlign=align;c.textBaseline="middle";
    c.fillText(t,x,y,max);
  }
  function handle(x,y,color){
    dot(x,y,8,"#fff",color);dot(x,y,3.15,color);
  }
  function arrow(x,y,X,Y,color=ink){
    const len=Math.hypot(X-x,Y-y);if(len<2)return;
    const dx=(X-x)/len,dy=(Y-y)/len,d=Math.min(7,len*.38);
    line([[x,y],[X,Y]],color,2.15);
    line([[X-d*dx+.62*d*dy,Y-d*dy-.62*d*dx],[X,Y],[X-d*dx-.62*d*dy,Y-d*dy+.62*d*dx]],color,2.15);
  }
  return {line,rect,dot,label,handle,arrow,font};
}

export function dragInstrument(canvas,action){
  let pull;
  const local=e=>{
    const r=canvas.getBoundingClientRect();
    return {x:e.clientX-r.left,y:e.clientY-r.top,w:r.width,h:r.height};
  };
  canvas.style.touchAction="none";
  canvas.style.cursor="grab";
  canvas.onpointerdown=e=>{
    if(e.button!==0||pull)return;
    const move=action(local(e));
    if(!move)return;
    canvas.setPointerCapture(e.pointerId);
    pull={id:e.pointerId,move};
    canvas.style.cursor="grabbing";
  };
  canvas.onpointermove=e=>{if(pull?.id===e.pointerId)pull.move(local(e));};
  canvas.onlostpointercapture=()=>{pull=null;canvas.style.cursor="grab";};
}
