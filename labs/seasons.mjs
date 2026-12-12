import { dragOnCanvas } from "./experiments.mjs";

// A classroom year. Interpolate the Sun's ecliptic longitude between
// representative equinoxes and solstices, rather than predict a civil ephemeris.
export const terms=[
  {day:79,key:"march",name:"春分"}, {day:172,key:"june",name:"夏至"},
  {day:266,key:"september",name:"秋分"}, {day:355,key:"december",name:"冬至"},
];
export const earthTilt=23.44;
const rad=Math.PI/180, clamp=(x,min,max)=>Math.max(min,Math.min(max,x));
const tidy=n=>Number(n.toFixed(8));
const months=[31,28,31,30,31,30,31,31,30,31,30,31];
export function ordinal(month,date) {
  if(!Number.isInteger(month)||!Number.isInteger(date)||month<1||month>12||date<1||date>months[month-1])return null;
  return months.slice(0,month-1).reduce((sum,n)=>sum+n,date);
}
export function dateName(day) {
  let d=Math.round(day),m=1;
  while(m<=12 && d>months[m-1]){d-=months[m-1];m++;}
  return m+"月"+d+"日";
}
export const latitudeName=value=>value===0?"赤道":Math.abs(value)===90?(value>0?"北极点":"南极点"):(value>0?"北纬":"南纬")+Number(Math.abs(value).toFixed(3))+"°";
export function longitude(day) {
  const d=day<terms[0].day?day+365:day;
  const i=d>=terms[3].day?3:d>=terms[2].day?2:d>=terms[1].day?1:0;
  return 90*(i+(d-terms[i].day)/((terms[i+1]?.day??terms[0].day+365)-terms[i].day));
}
export function orbitalDay(angle) {
  const arc=((angle%360)+360)%360/90;
  const i=Math.floor(arc)%4,start=terms[i].day,end=terms[i+1]?.day??terms[0].day+365;
  return (Math.round(start+(arc-i)*(end-start))-1)%365+1;
}

// At hour angle H the solar altitude h satisfies
// sin(h) = sin(phi)sin(delta) + cos(phi)cos(delta)cos(H).
// USNO's geometric day length uses the Sun's centre and no refraction:
// https://aa.usno.navy.mil/faq/rs_solstices
export function seasonReading({day,latitude,tilt=earthTilt}) {
  const declination=tidy(Math.asin(Math.sin(tilt*rad)*Math.sin(longitude(day)*rad))/rad);
  const noon=tidy(90-Math.abs(latitude-declination));
  const midnight=tidy(Math.abs(latitude+declination)-90);
  const horizon=noon===0 && midnight===0;
  const daylight=horizon?null:midnight>=0?24:noon<=0?0:
    tidy(Math.acos(clamp(-Math.tan(latitude*rad)*Math.tan(declination*rad),-1,1))/rad*2/15);
  const regime=horizon?"沿地平线":midnight>=0?"极昼":noon<=0?"极夜":daylight===12?"昼夜等长":daylight>12?"昼长夜短":"昼短夜长";
  return {daylight,noon,midnight,declination,regime};
}
export function duration(hours) {
  if(hours===null)return "—";
  const minutes=Math.round(hours*60);
  return Math.floor(minutes/60)+"小时"+(minutes%60?minutes%60+"分":"");
}

const ink="#203d46",slate="#537078",green="#076e62",amber="#b86113",night="#294862";
function path(c,points,color,width=1,dash=[]) {
  c.beginPath();
  for(const [x,y] of points)c.lineTo(x,y);
  c.lineCap="round";c.lineJoin="round";c.setLineDash(dash);c.strokeStyle=color;c.lineWidth=width;c.stroke();c.setLineDash([]);
}
function circle(c,x,y,r,fill,stroke,width=1) {
  c.beginPath();c.arc(x,y,r,0,2*Math.PI);c.fillStyle=fill;c.fill();
  if(stroke){c.strokeStyle=stroke;c.lineWidth=width;c.stroke();}
}
function label(c,text,x,y,color=ink,size=12,weight=550,align="center") {
  c.textAlign=align;c.textBaseline="middle";c.fillStyle=color;
  c.font=weight+" "+size+"px system-ui, sans-serif";c.fillText(text,x,y);
}
function handle(c,x,y,color) {
  circle(c,x,y,9,color+"28");
  circle(c,x,y,5.5,color,"white",1.8);
}

// Left: looking down the orbital normal. Right: the noon meridian, with
// the north pole inclined by tilt. In this second frame the direction to
// the Sun is the equatorial direction rotated northward by declination.
export function seasonLayout(w,h,sky=false) {
  const boundary=w*.44, orbitX=boundary/2, earthX=(w+boundary)/2;
  const small=w<440, y=h/2;
  const orbitY=sky?y-45:y;
  const orbit=Math.max(20,Math.min(boundary*.37,orbitY-43));
  const radius=Math.max(24,Math.min((w-boundary)/2-29,h/2-44));
  return {boundary,orbitX,earthX,orbit,radius,small,y,orbitY,sky};
}
function orbitView(c,h,layout,state) {
  const {orbitX:x,orbitY:y,orbit:r,small,sky}=layout;
  const phase=longitude(state.day)*rad;
  c.save();c.translate(x,y);
  c.beginPath();c.arc(0,0,r,0,Math.PI*2);c.strokeStyle="#9ab8b7";c.lineWidth=1.3;c.stroke();
  for(let i=0;i<4;i++){
    c.save();c.rotate(-i*Math.PI/2);
    circle(c,0,-r,3,"#427a80","#fff");
    c.rotate(-Math.PI/4);
    path(c,[[3,-r-3],[-3,-r],[3,-r+3]],"#427a80",1.6);
    c.restore();
  }
  const sun=Math.min(27,r*.295);
  const halo=c.createRadialGradient(0,0,0,0,0,2.25*sun);
  halo.addColorStop(0,"#ffb23077");halo.addColorStop(1,"#f3b34200");
  circle(c,0,0,2.25*sun,halo);
  for(let i=0;i<12;i++) {
    c.rotate(Math.PI/6);path(c,[[0,sun+3],[0,sun*1.32+3]],"#e9a93f",1.4);
  }
  const light=c.createLinearGradient(0,-sun,0,sun);
  light.addColorStop(0,"#ffe897");light.addColorStop(1,"#f5b23b");
  circle(c,0,0,sun,light,"#eaae45");
  if(sun>14)label(c,"太阳",0,0,"#774613",11);
  c.rotate(-phase);
  const dot=clamp(r*.164,8,15);
  path(c,[[0,-sun-3],[0,-r+dot]],"#c48332",1.25,[3,3]);
  circle(c,0,-r,dot+4,"#006f6514","#7fbeb5");
  circle(c,0,-r,dot,night);
  c.beginPath();c.arc(0,-r,dot,0,Math.PI);c.fillStyle="#60c5b5";c.fill();
  c.restore();
  if (r>70 && y-r>63){
    label(c,"春分",x,y-r-27,slate,12);
    label(c,"秋分",x,y+r+27,slate,12);
    label(c,"夏至",x-r-15,y+28,slate,12);
    label(c,"冬至",x+r+15,y+28,slate,12);
  }
  const term=terms.find(t=>t.day===state.day);
  label(c,(term?term.name+"  ":"")+dateName(state.day),x,18,ink,small?12:14,650);
  label(c,"拖动地球换日期",x,2*y-16,green,small?11:12);
  if (sky) {
    const {noon}=seasonReading(state), a=noon*rad;
    const start=x-24, base=noon<0?h-52:h-38;
    path(c,[[10,h-87],[2*x-10,h-87]],"#dfe8e7");
    path(c,[[start-12,base],[start+49,base]],slate);
    path(c,[[start,base],[start,h-78]],"#98abaa",1,[3,2]);
    const length=noon<0?28:36;
    const end=[start+length*Math.cos(a),base-length*Math.sin(a)];
    path(c,[[start,base],end],amber,1.6);
    c.beginPath();c.arc(start,base,18,0,-a,noon>0);c.strokeStyle=amber;c.stroke();
    circle(c,start,base,2,slate);circle(c,...end,5,"#ffc65d",amber);
    label(c,"正午 "+Number(noon.toFixed(2))+"°",x,h-12,ink,small?11:12,650);
  }
}
function globeView(c,h,layout,state,reading) {
  const {earthX:x,y,radius:r,small}=layout;
  const t=state.tilt*rad, phi=state.latitude*rad;
  c.save();c.translate(x,y);
  c.save();c.rotate(t-reading.declination*rad);
  const light=c.createLinearGradient(0,-r,r,r);
  light.addColorStop(0,"#bdede2");light.addColorStop(.96,"#eff8eb");
  circle(c,0,0,r,night);
  c.beginPath();c.arc(0,0,r,-Math.PI/2,Math.PI/2);c.fillStyle=light;c.fill();
  for(const level of [-.56,-.28,0,.28,.56]) {
    const start=Math.sqrt(1-level**2)*r+5;
    const yy=level*r;
    if(Math.hypot(start-r*Math.cos(phi-reading.declination*rad),yy+r*Math.sin(phi-reading.declination*rad))<12)continue;
    path(c,[[start+13,yy],[start,yy],[start+4,yy-3]],"#d59a3f",1.5);
    path(c,[[start,yy],[start+4,yy+3]],"#d59a3f",1.5);
  }
  c.restore();
  c.rotate(t);
  for(const ratio of [.38,.72]){
    c.beginPath();c.ellipse(0,0,r*ratio,r,0,0,Math.PI*2);
    c.lineWidth=.85;c.strokeStyle="#80abab99";c.stroke();
  }
  for(const lat of [-60,-30,0,30,60]) {
    const edge=r*Math.cos(lat*rad), dy=-r*Math.sin(lat*rad);
    path(c,[[-edge,dy],[edge,dy]],lat===0?"#729799":"#88a9a9a6",lat===0?1.3:.8,lat===0?[4,3]:[]);
  }
  path(c,[[0,-r-15],[0,r+10]],"#346d99",1.6);
  const mx=r*Math.cos(phi),my=-r*Math.sin(phi);
  path(c,[[-mx,my],[mx,my]],"#fff",3);
  path(c,[[-mx,my],[mx,my]],"#d2751e",1.8);
  const apex=-r-14;
  c.save();c.translate(0,apex);c.rotate(-t);
  handle(c,0,0,"#2769a5");
  label(c,"北",-12,-1,"#275982",11,650);
  c.restore();
  handle(c,mx,my,"#c95d14");
  c.restore();
  label(c,latitudeName(state.latitude)+" · "+reading.regime,x,18,ink,small?11:14,650);
  label(c,"蓝点调地轴",x-(small?33:39),h-16,"#2769a5",small?11:12);
  label(c,"橙点调纬度",x+(small?33:39),h-16,amber,small?11:12);
}
function paint(c,w,h,state,sky) {
  c.fillStyle="#fff";c.fillRect(0,0,w,h);
  const layout=seasonLayout(w,h,sky);
  path(c,[[layout.boundary,12],[layout.boundary,h-12]],"#dfe8e7");
  orbitView(c,h,layout,state);globeView(c,h,layout,state,seasonReading(state));
}
function mountStrip(lab) {
  const panel=document.createElement("div");
  panel.className="solar-panel";
  const style=document.createElement("style");
  style.textContent=`
  [data-kind=seasons]{gap:9px}
  [data-kind=seasons] .stage canvas{min-height:196px}
  [data-kind=seasons] .metrics{grid-template-columns:repeat(3,minmax(0,1fr))}
  [data-kind=seasons] .controls{grid-template-columns:repeat(2,minmax(0,1fr))}
  [data-kind=seasons] .status{font-size:12px}
  [data-kind=seasons] .solar-panel{display:grid;gap:6px;padding-inline:6px}
  .solar-strip{display:grid;grid-template-columns:5.9em minmax(0,1fr) 6.5em;align-items:center;gap:7px;font-size:12px;color:#364955;font-variant-numeric:tabular-nums}
  .solar-strip b{text-align:right;font-weight:600}
  .solar-strip i{height:10px;background:#34536c;border-radius:4px;display:flex;justify-content:center;overflow:hidden}
  .solar-strip i span{background:#f7c060;display:block}
  .solar-strip:first-child strong{color:#b25914}
  .solar-strip strong{font-weight:600}
  .season-dates{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:5px}
  .season-dates button{padding-inline:2px}
  [data-kind=seasons] .toolbar{gap:5px}
  @media(max-width:420px){
    [data-kind=seasons] .toolbar button{font-size:12px;padding-inline:6px}
    [data-kind=seasons] .toolbar select{padding-inline:1px}
    [data-kind=seasons] .control{padding-inline:6px}
    [data-kind=seasons] .solar-strip{font-size:11px;gap:4px}
    [data-kind=seasons] .measure strong{font-size:13px}
  }`;
  const rail=document.createElement("div");
  rail.className="season-dates";
  rail.setAttribute("role","group");rail.setAttribute("aria-label","二分二至");
  lab.stage.after(style,rail,panel);
  return {rail,rows:[1,-1].map(sign=>{
    const row=document.createElement("div"),name=document.createElement("strong"),track=document.createElement("i"),
      band=document.createElement("span"),value=document.createElement("b");
    row.className="solar-strip";row.append(name,track,value);track.append(band);panel.append(row);
    return (latitude,daylight)=>{
      name.textContent=latitudeName(latitude*sign);
      const hours=daylight===null?null:sign===1?daylight:24-daylight;
      value.textContent=hours===null?"沿地平线":duration(hours);
      track.style.visibility=hours===null?"hidden":"visible";
      band.style.width=hours*100/24+"%";
      row.hidden=sign<0 && latitude===0;
    };
  })};
}

export function seasons(lab) {
  const sky=lab.scene.input.sky;
  const draw=lab.canvasView(lab.stage,(c,w,h,state)=>paint(c,w,h,state,sky)),def=lab.scene.defaults;
  const {rail,rows}=mountStrip(lab);
  const canvas=lab.stage.querySelector("canvas");
  if(sky)canvas.style.minHeight="282px";
  canvas.tabIndex=0;
  canvas.setAttribute("aria-label","地球公转与日照。左右方向键调整一天，上下方向键调整七天。");
  canvas.addEventListener("keydown",event=>{
    const delta={ArrowRight:1,ArrowLeft:-1,ArrowUp:7,ArrowDown:-7}[event.key];
    if (!delta)return;
    event.preventDefault();
    stop();
    lab.set({day:(lab.state.day+delta+364)%365+1});
  });
  const buttons=terms.map(({day,name})=>lab.button(name,()=>{stop();lab.set({day});},false,rail));
  lab.control("latitude","纬度",-90,90,.1,"°");
  lab.control("tilt","地轴倾角",0,60,.01,"°");
  const stop=lab.animate("播放公转","day",366,15,{min:1,discrete:true});
  const flip=lab.button("换半球",()=>{stop();lab.set({latitude:-lab.state.latitude});});
  dragOnCanvas(lab.stage,(x,y,w,h)=>{
    const {boundary,earthX,orbitX,orbit,radius,y:cy,orbitY}=seasonLayout(w,h,sky);
    if(x<boundary){
      if(Math.abs(Math.hypot(x-orbitX,y-orbitY)-orbit)>21)return;
      stop();
      return (px,py)=>{
        if(Math.hypot(px-orbitX,py-orbitY)<orbit*.4)return;
        const day=orbitalDay(Math.atan2(orbitX-px,orbitY-py)/rad);
        lab.set({day:terms.find(t=>Math.abs(t.day-day)<=1)?.day??day});
      };
    }
    const tilt=lab.state.tilt,t=tilt*rad;
    const distance=Math.hypot(x-earthX,y-cy);
    const axis=Math.hypot(x-earthX-(radius+14)*Math.sin(t),y-cy+(radius+14)*Math.cos(t));
    const mark=Math.hypot(x-earthX-radius*Math.cos(t-lab.state.latitude*rad),y-cy-radius*Math.sin(t-lab.state.latitude*rad));
    if(axis<18 && axis<mark){
      stop();
      return (px,py)=>{
        if(py>=cy)return;
        const angle=clamp(Math.atan2(px-earthX,cy-py)/rad,0,60);
        lab.set({tilt:Math.abs(angle-earthTilt)<1?earthTilt:Math.round(angle*10)/10});
      };
    }
    if(Math.abs(distance-radius)>20 || (x-earthX)*Math.cos(t)+(y-cy)*Math.sin(t)<-4)return;
    stop();
    return (px,py)=>{
      if(Math.hypot(px-earthX,py-cy)<radius*.4)return;
      const phi=clamp((t-Math.atan2(py-cy,px-earthX))/rad,-90,90);
      lab.set({latitude:Math.round(phi*10)/10});
    };
  });
  return {
    stop,
    cues:{
      initial:()=>def,
      ...Object.fromEntries(terms.map(({key,day})=>[key,()=>({...def,day})])),
      opposite:()=>({...def,latitude:-def.latitude}),
      equator:()=>({...def,latitude:0,day:79}),
      polar:()=>({day:172,latitude:75,tilt:earthTilt}),
      untilted:()=>({...def,tilt:0}),
      juneTilt:()=>({...def,day:172,tilt:earthTilt}),
    },
    render(state){
      const {day,latitude}=state;
      const {daylight,noon,midnight,declination}=seasonReading(state);
      draw(state);
      rows.forEach(update=>update(latitude,daylight));
      flip.disabled=latitude===0;
      buttons.forEach((b,i)=>b.setAttribute("aria-pressed",String(day===terms[i].day)));
      const hint=daylight===null?"太阳中心全天沿地平线移动。":Math.abs(latitude)>60?"午夜太阳高度 "+Number(midnight.toFixed(2))+"°。":"金色表示白天，深蓝表示黑夜。";
      const text=hint+" 北纬为正，南纬为负。";
      if(lab.status.textContent!==text)lab.status.textContent=text;
      return {daylight:daylight===null?null:Number(daylight.toFixed(2)),noon:Number(noon.toFixed(2)),declination:Number(declination.toFixed(2))};
    }
  };
}
