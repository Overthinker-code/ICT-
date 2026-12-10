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

export function coast(ctx,w,h, {hour, amplitude}) {
  const { daylight, difference, land, sea } = seaBreeze(hour, amplitude);
  const shore = w*.49, ground=h*.68;
  const sky=ctx.createLinearGradient(0,0,0,ground);
  sky.addColorStop(0,daylight?"#c5e8f1":"#243951");sky.addColorStop(1,daylight?"#f6faf3":"#58788a");
  ctx.fillStyle=sky;ctx.fillRect(0,0,w,h);
  circle(ctx,w*.76,h*.16,12,daylight?"#eac570":"#eef1e4");
  ctx.fillStyle=daylight?"#72b4c3":"#397487";ctx.fillRect(0,ground,shore,h-ground);
  ctx.fillStyle=daylight?"#b3c89d":"#779281";ctx.fillRect(shore,ground,w-shore,h-ground);
  for(let x=10;x<shore;x+=26)line(ctx,[[x,ground+14],[x+12,ground+14]],"#fff7",1);
  const air=daylight?"#254b57":"#f0f6ee";
  const left=w*.23,right=w*.77;
  if(Math.abs(difference)>.25){
    const warm=difference>0?right:left,cool=difference>0?left:right;
    arrow(ctx,cool,ground-13,warm,ground-13,"#237a93");
    arrow(ctx,warm,ground-22,warm,h*.32,"#c1803f");
    arrow(ctx,warm,h*.28,cool,h*.28,air);
    arrow(ctx,cool,h*.32,cool,ground-22,air);
  }
  const groundText=daylight?"#183a41":"#f5fbfa";
  label(ctx,"海洋  "+sea.toFixed(1)+" °C",left,h-18,groundText,"center");
  label(ctx,"陆地  "+land.toFixed(1)+" °C",right,h-18,groundText,"center");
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
