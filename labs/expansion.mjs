import { clamp, tau } from "./models.mjs";
import { dragOnCanvas } from "./experiments.mjs";

// Representative values near 20 °C for ethanol and ordinary glass.
// https://openstax.org/books/university-physics-volume-2/pages/1-3-thermal-expansion
// All volumes in µL (= mm³), heights in mm. The 20 °C mark contains the
// same *total* liquid volume for each bore, not just the liquid in the bulb.
const reference=20, filled=100, stemFill=2.8;
const ethanol=1.1e-3, glass=27e-6;
export function expansionAt({temperature,bore}) {
  if(!Number.isFinite(temperature)||temperature<0||temperature>50||
      !Number.isFinite(bore)||bore<.24||bore>.48)
    throw RangeError("液温范围为 0–50 °C，内径为 0.24–0.48 mm。");
  const area=Math.PI*bore*bore/4, delta=temperature-reference;
  const liquidDelta=filled*ethanol*delta;
  const glassDelta=filled*glass*delta;
  const excess=liquidDelta-glassDelta;
  // First-order approximation. Applying thermal expansion of the bore to
  // the additional column would introduce terms of order (delta T)^2.
  const spacing=filled*(ethanol-glass)/area;
  const displacement=excess/area;
  const baseline=stemFill/area;
  return {liquidDelta,glassDelta,excess,area,displacement,spacing,baseline,height:baseline+displacement};
}

const green="#08766a", warm="#b74832", ink="#304f60", blue="#326ca0";
const signed=n=>(n>0?"+":n<0?"−":"")+Number(Math.abs(n).toPrecision(5));
const zoom=6;
function positions(w,h,state,r) {
  const panel=clamp(w*.405,169,285);
  const cx=panel*.48, neck=h-55, top=29;
  // Fixed vertical scale: changing the bore really changes the height shown.
  const scale=(neck-top-10)/145;
  const level=neck-r.height*scale, datum=neck-r.baseline*scale;
  const x0=panel+11, x1=w-12, width=x1-x0;
  const lensTop=39, lensBottom=h-105;
  const enlargedX=x0+(width<300 ? width*.39 : width*.26);
  const enlargedY=(lensTop+lensBottom)/2;
  const radial=Math.min(88,width*.41);
  return {panel,cx,neck,top,scale,level,datum,x0,x1,width,lensTop,lensBottom,enlargedX,enlargedY,
    radial,radius:state.bore*radial};
}
function rect(c,x,y,w,h,r,fill,stroke) {
  c.beginPath();c.roundRect(x,y,w,h,r);
  if(fill){c.fillStyle=fill;c.fill();}
  if(stroke){c.strokeStyle=stroke;c.lineWidth=1;c.stroke();}
}
function line(c,x,y,u,v,color,width=1,dash=[]) {
  c.beginPath();c.moveTo(x,y);c.lineTo(u,v);c.setLineDash(dash);
  c.strokeStyle=color;c.lineWidth=width;c.stroke();c.setLineDash([]);
}
function dot(c,x,y,r,color) {
  c.beginPath();c.arc(x,y,r,0,tau);c.fillStyle=color;c.fill();
}
function text(c,label,x,y,color=ink,align="left",size=12) {
  c.font="550 "+size+"px system-ui";c.fillStyle=color;c.textAlign=align;c.textBaseline="middle";c.fillText(label,x,y);
}
function gradient(c,x,r,colors) {
  const g=c.createLinearGradient(x-r,0,x+r,0);
  colors.forEach((color,i)=>g.addColorStop(i/(colors.length-1),color));return g;
}
function glassTint(c,x,r) {
  return gradient(c,x,r,["#a9cbd7","#edf8fc","#fff","#e6f3f8","#a4c3d1"]);
}
// An organic liquid wets the glass. Draw a concave meniscus: its lowest
// point is the reading, at y. Both views use that same reference line.
function column(c,x,y,r,bottom) {
  const sag=Math.min(8,.25*r);
  c.beginPath();c.moveTo(x-r,y-sag);c.quadraticCurveTo(x,y+sag,x+r,y-sag);
  c.lineTo(x+r,bottom);c.lineTo(x-r,bottom);c.closePath();
  c.fillStyle=gradient(c,x,r,["#b73d2f","#fa8871","#ee614b","#e44f3a","#bf4130"]);c.fill();
  c.beginPath();c.moveTo(x-r,y-sag);c.quadraticCurveTo(x,y+sag,x+r,y-sag);
  c.strokeStyle="#a53729";c.lineWidth=1.4;c.stroke();
}

function drawStem(c,h,s,r,g) {
  const {cx,neck,top,level,scale,datum}=g;
  const radius=s.bore*10.5;
  const bulb=h-29;
  const shell=glassTint(c,cx,19);
  // Draw a single continuous glass contour, so no wall crosses the neck.
  c.beginPath();c.moveTo(cx-18,top+17);
  c.quadraticCurveTo(cx-18,top,cx,top);c.quadraticCurveTo(cx+18,top,cx+18,top+17);
  c.lineTo(cx+18,neck-1);c.quadraticCurveTo(cx+18,neck+5,cx+12,neck+5);
  c.arc(cx,bulb,24,-Math.PI/3,4*Math.PI/3);
  c.quadraticCurveTo(cx-18,neck+5,cx-18,neck-1);c.closePath();
  c.fillStyle=shell;c.fill();c.strokeStyle="#7ea6ba";c.lineWidth=1.2;c.stroke();
  line(c,cx-13,top+14,cx-13,neck-3,"#ffffffea",2.6);
  rect(c,cx-radius-1,top+10,2*radius+2,bulb-top-11,radius,"#eef6f8","#80a7b7");
  column(c,cx,level,radius,bulb);
  const shade=c.createRadialGradient(cx-6,bulb-7,1,cx,bulb,19);
  shade.addColorStop(0,"#ffb397");shade.addColorStop(.5,"#ed6751");shade.addColorStop(1,"#ba3f30");
  dot(c,cx,bulb,18.8,shade);
  const px=r.spacing*scale;
  for(let n=0;n<=50;n+=px<2.4?5:1){
    const y=datum-(n-reference)*px;
    const major=n%(px>=1.42?10:20)===0;
    line(c,cx+9,y,cx+(major?32:n%5===0?25:19),y,major?ink:"#7695a4",major?1.3:.8);
    if(major)text(c,String(n),cx+37,y,ink,"left",11);
  }
  line(c,cx-16,datum,cx+32,datum,green,1.2,[3,2]);
  text(c,"毛细管",9,17,ink);
  line(c,51,17,cx,17,"#7d9ba9");line(c,cx,17,cx,top+9,"#7d9ba9");
  dot(c,cx,top+9,2,ink);
  text(c,"°C",cx+44,top+5,ink,"center");
  text(c,"玻璃泡",9,bulb,ink);
  line(c,50,bulb,cx-21,bulb,"#7096a5");dot(c,cx-21,bulb,1.9,ink);
  const y=clamp(level,55,neck-2);
  rect(c,5,y-12,54,24,7,"#fdf0ea");
  text(c,Number(s.temperature.toFixed(1))+"°C",32,y,warm,"center");
  line(c,59,y,cx-radius-3,level,warm,1.3);
  c.beginPath();c.arc(cx,level,radius+6,0,tau);
  c.strokeStyle=warm;c.lineWidth=1.3;c.stroke();
}

function drawLens(c,s,r,g){
  const {x0,x1,width,enlargedX:x,enlargedY:y,radius:a,lensTop:top,lensBottom:bottom,scale}=g;
  text(c,"液面放大",x0,17,ink);
  text(c,"内径 "+s.bore.toFixed(2)+" mm",x1,17,ink,"right");
  rect(c,x0,top-6,width,bottom-top+10,11,"#f4f8fa");
  c.save();c.beginPath();c.rect(x0,top,width,bottom-top);c.clip();
  const shell=glassTint(c,x,a+12);
  c.fillStyle=shell;c.fillRect(x-a-11,top,2*a+22,bottom-top);
  c.fillStyle="white";c.fillRect(x-a,top,2*a,bottom-top);
  for(const dir of [-1,1]){
    line(c,x+dir*a,top,x+dir*a,bottom,"#7d9ca9",1.4);
    line(c,x+dir*(a+11),top,x+dir*(a+11),bottom,"#92b6c3");
  }
  column(c,x,y,a,bottom);
  const tick=x+a+17, px=scale*r.spacing*zoom;
  const major=px>=15?1:px>=8?2:5;
  for(let n=0;n<=50;n++){
    const yy=y+(s.temperature-n)*px;
    if(yy<top+6 || yy>bottom-5)continue;
    const big=n%major===0;
    line(c,tick,yy,tick+(big?16:8),yy,n===reference?green:big?ink:"#7996a6",big?1.3:.85);
    if(big)text(c,n+"°",tick+21,yy,n===reference?green:ink,"left",11);
  }
  line(c,x-a-6,y,tick+18,y,"#993022",1.25,[4,3]);
  dot(c,x,y,3,"white");dot(c,x,y,2,warm);
  // Directly draggable edges in the magnified view.
  const rail=top+(y-top)*.43;
  for(const dir of [-1,1]){
    const at=x+dir*(a+5);
    dot(c,at,rail,8,"white");dot(c,at,rail,7,green);
    line(c,at+dir*2,rail,at-dir*1.5,rail-3,"white",1.5);
    line(c,at+dir*2,rail,at-dir*1.5,rail+3,"white",1.5);
  }
  const free=x1-(x+g.radial*.48+68);
  if(width>=300){
    const center=x1-free/2;
    text(c,"管内横截面",center,y-a-23,ink,"center",11);
    dot(c,center,y,a+9,"#b4cfd8");dot(c,center,y,a+7,"#e6f2f6");
    dot(c,center,y,a,"#f5a28e");
    line(c,center-a,y,center+a,y,warm,1.2);
    for(const dir of [-1,1]){
      line(c,center+dir*a,y,center+dir*(a-5),y-3,warm,1.2);
      line(c,center+dir*a,y,center+dir*(a-5),y+3,warm,1.2);
    }
    text(c,Number(r.area.toPrecision(4))+" mm²",center,y+a+23,green,"center",11);
  }
  c.restore();
}

function drawChanges(c,h,r,g) {
  const {x0,x1,width}=g;
  text(c,"相对 20 °C",x0,h-78,green);
  text(c,"体积变化 / μL",x1,h-78,ink,"right",11);
  const left=x0+54,right=x1-70;
  const origin=left+.4*(right-left);
  for(const [i,title,delta,color] of [[0,"液体",r.liquidDelta,warm],[1,"玻璃内腔",r.glassDelta,blue],[2,"两者之差",r.excess,green]]){
    const y=h-56+21*i;
    text(c,title,x0,y,ink,"left",11);text(c,signed(delta),x1,y,color,"right");
    if(right-left>39){
      rect(c,left,y-3,right-left,6,3,"#eef3f5");
      line(c,origin,y-7,origin,y+7,"#afc3cb");
      c.fillStyle=color;c.fillRect(origin,y-3,(right-left)*delta/5.5,6);
    }
  }
}

function draw(c,w,h,s) {
  if(w<290||h<245)return;
  const r=expansionAt(s),g=positions(w,h,s,r);
  c.fillStyle="white";c.fillRect(0,0,w,h);
  line(c,g.panel,12,g.panel,h-12,"#e4ecee");
  drawStem(c,h,s,r,g);drawLens(c,s,r,g);drawChanges(c,h,r,g);
}

export function expansion({scene,state,stage,canvasView,control,animate,button,set,status}) {
  stage.setAttribute("aria-label","酒精温度计剖面。上下拖动液面改变温度，左右拖动放大图中绿色手柄改变内径。");
  const display=canvasView(stage,draw);
  const canvas=stage.querySelector("canvas");
  canvas.style.minHeight="316px";
  const stop=animate("升温演示","temperature",50,3,{once:true});
  function select(values){stop();set(values);}
  button("20 °C",()=>select({temperature:20}));
  button("细管",()=>select({bore:.24}));
  button("粗管",()=>select({bore:.48}));
  control("temperature","液温",0,50,.1," °C");
  control("bore","内径",.24,.48,.01," mm");
  dragOnCanvas(stage,(x,y,w,h)=>{
    const r=expansionAt(state),g=positions(w,h,state,r);
    if(x<g.panel){
      if(y<g.top || y>g.neck)return;
      stop();
      return (_,Y)=>set({temperature:Math.round(10*(reference+(g.datum-Y)/g.scale/r.spacing))/10});
    }
    if(y<g.lensTop||y>g.lensBottom)return;
    const distance=Math.abs(x-g.enlargedX);
    const handle=g.lensTop+(g.enlargedY-g.lensTop)*.43;
    stop();
    if(Math.abs(distance-g.radius-5)<12&&Math.abs(y-handle)<14){
      const dir=Math.sign(x-g.enlargedX),start=state.bore;
      return X=>set({bore:Math.round((start+dir*(X-x)/g.radial)*100)/100});
    }
    const from=state.temperature;
    return (_,Y)=>set({temperature:Math.round(10*(from+(y-Y)/(zoom*g.scale*r.spacing)))/10});
  });
  const {temperature,bore}=scene.defaults;
  const compare=temperature===20?35:temperature;
  return {stop,cues:{
    surface:()=>({temperature,bore}),
    volume:()=>({temperature:reference,bore}),
    fine:()=>({temperature:compare,bore:.24}),
    wide:()=>({temperature:compare,bore:.48}),
  },
  render(s){
    const {excess,displacement,spacing}=expansionAt(s);
    display(s);
    const hint="上下拖液面调温，左右拖绿点换管。纵向放大 "+zoom+" 倍，管宽为示意。";
    if(status.textContent!==hint)status.textContent=hint;
    return {excess,displacement,spacing};
  }};
}
