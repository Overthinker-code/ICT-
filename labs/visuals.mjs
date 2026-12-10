import { beat, market, moonPosition, period, seaBreeze, tau } from "./models.mjs";

function circle(ctx, x, y, radius, fill) {
  ctx.beginPath(); ctx.arc(x, y, radius, 0, tau); ctx.fillStyle = fill; ctx.fill();
}
function line(ctx, points, color, width = 2, dash = []) {
  ctx.beginPath();
  ctx.moveTo(...points[0]);
  for (const point of points.slice(1)) ctx.lineTo(...point);
  ctx.strokeStyle = color; ctx.lineWidth = width; ctx.setLineDash(dash); ctx.stroke(); ctx.setLineDash([]);
}
function label(ctx, text, x, y, color = "#254445", align = "left") {
  ctx.font = '600 13px "PingFang SC",sans-serif';
  ctx.fillStyle = color; ctx.textAlign = align; ctx.fillText(text, x, y); ctx.textAlign = "left";
}
function arrow(ctx, x, y, endX, endY, color) {
  const a = Math.atan2(endY - y, endX - x);
  line(ctx, [[x,y],[endX,endY]],color,2.5);
  line(ctx, [[endX-9*Math.cos(a-.5),endY-9*Math.sin(a-.5)],[endX,endY],[endX-9*Math.cos(a+.5),endY-9*Math.sin(a+.5)]],color,2.5);
}
function sphere(ctx,x,y,r,light,dark) {
  const fill=ctx.createRadialGradient(x-r*.35,y-r*.4,0,x,y,r);
  fill.addColorStop(0,light);fill.addColorStop(1,dark);circle(ctx,x,y,r,fill);
}

export function lunar(ctx, w, h, { phase, spin, earthView }) {
  const { angle, mark, facing } = moonPosition(phase, spin);
  const cx=w/2, cy=h/2;
  if (earthView) {
    sphere(ctx,cx,cy,57,"#e7e9e2","#7c8796");
    for (const [x,y,r] of [[-19,-16,10],[17,13,13],[10,-26,6]])circle(ctx,cx+x,cy+y,r,"#818c9640");
    if (facing > 1e-6) circle(ctx,cx+52*Math.sin(mark-angle-Math.PI),cy,5,"#bd5b31");
    label(ctx,facing>1e-6?"月面标记可见":"月面标记在背面",cx,h-19,"#254445","center");
    return;
  }
  const orbit = Math.min(w,h)*.35, x=cx+orbit*Math.cos(angle), y=cy-orbit*Math.sin(angle);
  ctx.beginPath();ctx.arc(cx,cy,orbit,0,tau);ctx.setLineDash([3,4]);ctx.strokeStyle="#779797";ctx.stroke();ctx.setLineDash([]);
  line(ctx,[[cx,cy],[x,y]],"#afbfbe",1,[4,5]);
  sphere(ctx,cx,cy,25,"#95cac6","#316b83");
  circle(ctx,cx-8,cy-4,6,"#a9cd9e");circle(ctx,cx+7,cy+7,7,"#a3c69b");
  sphere(ctx,x,y,14,"#f6ead8","#8b919c");
  circle(ctx,x+12*Math.cos(mark),y-12*Math.sin(mark),3.8,"#bc4f30");
  label(ctx,"地球",cx,cy+(y>cy? -34:42),"#254445","center");
  label(ctx,"月球",x,y+(y>cy?-22:32),"#254445","center");
}

export function coast(ctx,w,h,{hour,amplitude,observations}) {
  const {land,sea,difference}=seaBreeze(hour,amplitude,observations);
  const daylight=Math.cos((hour-12)/24*tau);
  const light=Math.min(1,Math.max(0,(daylight+.16)/.46));
  const ground=h*.73, shore=w*.48;
  const blend=(night,day)=>"rgb("+night.map((value,index)=>Math.round(value+(day[index]-value)*light)).join(",")+")";
  const sky=ctx.createLinearGradient(0,0,0,ground);
  sky.addColorStop(0,blend([20,40,61],[167,213,232]));
  sky.addColorStop(1,blend([64,90,108],[246,249,231]));
  ctx.fillStyle=sky;
  ctx.fillRect(0,0,w,ground+1);

  const halfDay=(hour+18)%12/12;
  const starY=ground-7-Math.sin(Math.PI*halfDay)*h*.56;
  const starX=w*(.12+.76*halfDay);
  const halo=ctx.createRadialGradient(starX,starY,4,starX,starY,27);
  halo.addColorStop(0,daylight>0?"#ffe8a9aa":"#f2f7ff90");
  halo.addColorStop(1,"#ffffff00");
  circle(ctx,starX,starY,27,halo);
  circle(ctx,starX,starY,10,daylight>0?"#ffe3a1":"#e8eef3");

  const water=ctx.createLinearGradient(0,ground,0,h);
  water.addColorStop(0,blend([63,114,136],[134,190,206]));
  water.addColorStop(1,blend([30,69,101],[52,123,148]));
  ctx.fillStyle=water;ctx.fillRect(0,ground,shore+2,h-ground);
  for(let row=0;row<3;row++){
    ctx.beginPath();
    for(let x=0;x<=shore;x+=3){
      const y=ground+8+row*15+1.7*Math.sin(x/12+row);
      if(!x)ctx.moveTo(x,y);else ctx.lineTo(x,y);
    }
    ctx.lineTo(shore,ground+8+row*15);
    ctx.strokeStyle="#f0fbfc50";ctx.lineWidth=1;ctx.stroke();
  }

  const soil=ctx.createLinearGradient(0,ground-19,0,h);
  soil.addColorStop(0,blend([93,125,110],[155,172,121]));
  soil.addColorStop(.36,blend([79,102,86],[176,168,125]));
  soil.addColorStop(1,blend([57,77,79],[161,131,95]));
  ctx.fillStyle=soil;
  ctx.beginPath();ctx.moveTo(shore-3,ground);
  ctx.quadraticCurveTo(w*.56,ground-10,w*.66,ground-15);
  ctx.quadraticCurveTo(w*.82,ground-27,w,ground-14);
  ctx.lineTo(w,h);ctx.lineTo(shore-3,h);ctx.closePath();ctx.fill();

  const left=w*.20,right=w*.80, center=(left+right)/2;
  const high=h*.29, near=h*.58;
  const topColor=blend([218,239,246],[41,83,111]);
  const nearColor=blend([132,218,235],[29,104,130]);
  const riseColor=blend([251,201,133],[167,89,32]);
  if(Math.abs(difference)>.25){
    const warm=difference>0?right:left,cool=difference>0?left:right;
    arrow(ctx,cool,near,warm,near,nearColor);
    arrow(ctx,warm,near-10,warm,high+9,riseColor);
    arrow(ctx,warm,high,cool,high,topColor);
    arrow(ctx,cool,high+9,cool,near-10,topColor);
    callout(ctx,"高空回流",center,high-10);
    callout(ctx,difference>0?"近地面 · 海风":"近地面 · 陆风",center,near-10);
  }else{
    callout(ctx,"海陆温差小 · 环流弱",center,h*.48);
  }
  callout(ctx,"海洋 "+sea.toFixed(1)+" °C",w*.25,h-14);
  callout(ctx,"陆地 "+land.toFixed(1)+" °C",w*.75,h-14);
}

function callout(ctx,value,x,baseline){
  ctx.font='650 12px "PingFang SC",sans-serif';
  const width=ctx.measureText(value).width+16;
  ctx.fillStyle="#f8fcf5ec";
  ctx.beginPath();ctx.roundRect(x-width/2,baseline-15,width,21,5);ctx.fill();
  ctx.fillStyle="#254148";ctx.textAlign="center";ctx.fillText(value,x,baseline);ctx.textAlign="left";
}

export function waves(ctx,w,h,{f1,f2,detail}) {
  const difference=Math.abs(f1-f2);
  const width=w-38,middle=h*.47, amplitude=(h-60)*.21;
  const end=detail ? .012 : difference>12 ? 6/difference : 1;
  line(ctx,[[18,middle],[w-12,middle]],"#c7d6d5",1);
  const x=i=>18+i*width;
  for(const sign of [-1,1]){
    const points=Array.from({length:181},(_,i)=>[x(i/180),middle-sign*2*amplitude*Math.abs(Math.cos(Math.PI*(f1-f2)*end*i/180))]);
    line(ctx,points,"#158177",2,sign<0?[3,3]:[]);
  }
  if(detail){
    const signal=Array.from({length:721},(_,i)=>[x(i/720),middle-amplitude*beat(f1,f2,end*i/720)]);
    line(ctx,signal,"#ac592b",2);
  }else{
    // Resolve the carrier only in the zoomed view. Fill the same envelope as
    // the upper boundary even when the wide view changes its time scale.
    const envelope=Array.from({length:181},(_,i)=>[x(i/180),middle-2*amplitude*Math.abs(Math.cos(Math.PI*(f1-f2)*end*i/180))]);
    ctx.beginPath(); ctx.moveTo(18,middle);
    envelope.forEach(point=>ctx.lineTo(...point));
    [...envelope].reverse().forEach(([px,py])=>ctx.lineTo(px,2*middle-py));
    ctx.closePath();ctx.fillStyle="#2a8b801d";ctx.fill();
  }
  label(ctx,"0",18,h-13);label(ctx,detail?"12 ms":end===1?"1 s":Number((end*1000).toFixed(2))+" ms",w-12,h-13,"#254445","right");
}

export function pendulums(ctx,w,h,{left,right,time}) {
  const scale=(h-55)/4.1;
  for(const [length,x,color] of [[left,w*.26,"#118273"],[right,w*.74,"#315f9a"]]){
    const y=30, r=length*scale;
    const angle=.29*Math.cos(tau*time/period(length));
    const end=[x+r*Math.sin(angle),y+r*Math.cos(angle)];
    line(ctx,[[x,y],[x,y+r]],"#b3c7c5",1,[4,5]);
    line(ctx,[[x,y],end],color);
    circle(ctx,x,y,4,"#254445");sphere(ctx,...end,10,"#f8f9ed",color);
    label(ctx,length.toFixed(2)+" m",x,18,"#254445","center");
  }
}

export function supplyDemand(ctx,w,h,{demand,cost}){
  const left=32, bottom=h-27, width=w-left-14, height=h-44;
  const x=q=>left+q/14*width,y=p=>bottom-p/24*height;
  const p=(q,p)=>[x(q),y(p)];
  line(ctx,[p(0,23),p(0,0),p(14,0)],"#779796",1.5);
  label(ctx,"价格",2,16);label(ctx,"数量",w-12,h-9,"#254445","right");
  line(ctx,[p(0,14),p(14,0)],"#99b6b5",1,[4,4]);
  line(ctx,[p(0,2),p(14,16)],"#a7bad2",1,[4,4]);
  line(ctx,[p(0,14+demand),p(14,demand)],"#147a68");
  line(ctx,[p(0,2+cost),p(14,16+cost)],"#315f9a");
  const {quantity,price}=market(demand,cost);
  line(ctx,[p(0,price),p(quantity,price),p(quantity,0)],"#a47639",1,[4,3]);
  circle(ctx,...p(quantity,price),5,"#ad652e");
  label(ctx,"均衡",x(quantity)>w-90?x(quantity)-10:x(quantity)+10,y(price)-6,"#254445",x(quantity)>w-90?"right":"left");
}


export function busBraking(ctx,w,h,{time,deceleration,busView}){
  const baseline=h*.72,y=h*.45;
  const brakeTime=Math.min(time,8/deceleration);
  const distance=8*brakeTime-.5*deceleration*brakeTime**2;
  const delta=8*time-distance;
  const scale=Math.min(11,w/28);
  const busX=busView?w*.23:15+distance*scale;
  const personX=busX+30+delta*scale;
  line(ctx,[[0,baseline+12],[w,baseline+12]],"#7e9b9a",2,[6,6]);
  ctx.fillStyle="#d5ebe6";ctx.strokeStyle="#267869";ctx.lineWidth=2;
  ctx.beginPath();ctx.roundRect(busX-5,y-31,Math.max(w*.35,97),baseline-y+37,10);ctx.fill();ctx.stroke();
  circle(ctx,busX+10,baseline+6,7,"#365253");circle(ctx,busX+Math.max(w*.35,97)-20,baseline+6,7,"#365253");
  circle(ctx,personX,y-11,8,"#ba6232");
  line(ctx,[[personX,y-2],[personX,baseline-6]],"#ba6232",4);
  if(time<8/deceleration)arrow(ctx,busX+51,y-42,busX+18,y-42,"#287668");
  label(ctx,busView?"车内参照系":"地面参照系",9,19);
  label(ctx,"前进方向 →",w-12,19,"#254445","right");
}
