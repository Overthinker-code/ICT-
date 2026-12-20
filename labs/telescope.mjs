import { dragOnCanvas } from "./experiments.mjs";

const round=n=>Math.round(n*1e9)/1e9;
const fmt=n=>Number(n.toPrecision(4));
export function telescopeLimits({objective:F,eyepiece:f,aperture:D}){
  return {
    spacing:[round(F+0.3*f),round(F+1.7*f)],
    eyepiece:[round(f*.6),round(Math.min(F*.8,1.5*f))],
    aperture:[round(.4*D),round(Math.min(.25*F,2*D))]
  };
}

// Distances in mm, axial pencil entering from infinity. Each thin lens
// changes the paraxial slope by −height/f. The eye lens is not a stop.
export function telescopeModel({objective:F,eyepiece:f,spacing:L,aperture:D,wavelength}){
  if(![F,f,L,D,wavelength].every(Number.isFinite)||F<50||F>5000||
    f<=0||f>=F||D<=0||D>F*.25||L<=F||wavelength<380||wavelength>780)
    throw RangeError("需要正焦距、近轴光束和可见波长，目镜须位于物镜焦点之后。");
  const delta=round(L-F-f);
  const error=Math.abs(delta)<1e-9?0:delta;
  const ray=h=>({h,y:h*(1-L/F),slope:h*error/(F*f)});
  const angular=1.22*wavelength*1e-6/D;
  const readings={spacing:L,error,power:-F/f,limit:angular*648000/Math.PI,
    lunar:384400*angular,ratio:F/D};
  return {ray,readings,mode:error===0?"平行":error<0?"发散":"会聚"};
}

function frame(w,h,F,f0){
  const scale=.82*w/(F+2*f0);
  const x=.11*w;
  return {x,scale,focus:x+F*scale,axis:h*.42};
}
const aqua="#64efe2",gold="#ffd487",white="#f0f7fa",muted="#a5c3d1";
function draw(c,w,h,s,defaults){
  if(w<210||h<220)return;
  const {objective:F,eyepiece:f,spacing:L,aperture:D}=s;
  const {x,scale,axis,focus}=frame(w,h,F,defaults.eyepiece);
  const {ray,readings:m,mode}=telescopeModel(s);
  const eye=x+L*scale,near=eye-f*scale,maxD=telescopeLimits(defaults).aperture[1];
  // Enlarge transverse distances only. Both input and output use the same
  // vertical scale. Limit the output window before large slopes hit a label.
  const dy=h*.39/maxD;
  const end=w-10;
  const txt=(str,x,y,color=white,align="center",size=12,max=w)=>{
    c.fillStyle=color;c.font="550 "+size+"px system-ui,sans-serif";
    c.textBaseline="middle";c.textAlign=align;c.fillText(str,x,y,max);
  };
  const line=(a,b,d,e,t,width=1,dash=[])=>{
    c.beginPath();c.moveTo(a,b);c.lineTo(d,e);c.strokeStyle=t;c.lineWidth=width;
    c.setLineDash(dash);c.stroke();c.setLineDash([]);
  };
  const dot=(a,b,r,t)=>{c.beginPath();c.arc(a,b,r,0,2*Math.PI);c.fillStyle=t;c.fill()};
  function lens(center,r){
    const a=Math.min(.026*w,r*.33);
    c.beginPath();c.moveTo(center,axis-r);
    c.quadraticCurveTo(center+a,axis,center,axis+r);
    c.quadraticCurveTo(center-a,axis,center,axis-r);
    const glass=c.createLinearGradient(center-a*.5,0,center+a*.5,0);
    glass.addColorStop(0,"#bbefffba");glass.addColorStop(.5,"#7ab9ff22");glass.addColorStop(1,"#98fff399");
    c.fillStyle=glass;c.fill();c.lineWidth=1.25;c.strokeStyle="#9cdff2";c.stroke();
  }
  c.save();
  const sky=c.createLinearGradient(0,0,0,h);
  sky.addColorStop(0,"#0a1e32");sky.addColorStop(.75,"#153747");sky.addColorStop(1,"#0d2335");
  c.fillStyle=sky;c.fillRect(0,0,w,h);
  for(let i=0;i<120;i++)dot((i*389.97)%w,(i*i*8.71)%(.75*h),.35+i%4*.13,"#d5f8ff43");
  txt("物镜  "+fmt(F)+" mm",12,22,aqua,"left",13,w*.3);
  txt("出射光"+mode,w/2,22,white,"center",14,w*.29);
  txt("目镜  "+fmt(f)+" mm",w-12,22,gold,"right",13,w*.3);
  line(0,axis,w,axis,"#7299ae",1,[4,4]);
  line(focus,h*.22,focus,h*.615,aqua,1,[3,4]);
  if(m.error)line(near,h*.22,near,h*.615,gold,1,[3,4]);
  const apertureRadius=D*.5*dy;
  lens(x,apertureRadius+7);
  lens(eye,Math.max(16,Math.abs(ray(D/2).y)*dy+9));
  c.save();c.beginPath();c.rect(0,h*.18,w,h*.47);c.clip();
  for(const frac of [-1,-.66,-.33,.33,.66,1]){
    const {h:height,y,slope}=ray(D*frac/2);
    const yi=axis-height*dy,yo=axis-y*dy;
    const out=yo-(end-eye)/scale*slope*dy;
    const t=frac>0?gold:aqua;
    line(0,yi,x,yi,t,1.35);
    line(x,yi,eye,yo,t,1.35);
    line(eye,yo,end,out,t,1.35);
    const arrow=x+.27*(focus-x),ay=axis-.73*height*dy;
    if(Math.abs(frac)===1){
      const drift=6*height*dy/(focus-x);
      line(arrow,ay,arrow-6,ay-drift-4,t,1.4);
      line(arrow,ay,arrow-6,ay-drift+4,t,1.4);
    }
  }
  c.restore();
  dot(focus,axis,3.5,aqua);
  if(m.error)dot(near,axis,3,gold);
  // Resolve the thin exit beam without distorting the main optical path.
  if(w>=390&&defaults.eyepiece/F<.2){
    const left=w*.53,right=w*.78,cy=h*.572;
    const probe=ray(D/2);
    const after=probe.y+f*probe.slope;
    const magnify=.047*h/Math.max(Math.abs(probe.y),Math.abs(after));
    c.fillStyle="#071f30e6";
    c.beginPath();c.roundRect(left-7,cy-.065*h,right-left+14,.13*h,7);c.fill();
    line(left,cy,right,cy,muted,1,[3,3]);
    for(const fraction of [-1,-.5,.5,1])
      line(left,cy-fraction*probe.y*magnify,right,cy-fraction*after*magnify,fraction>0?gold:aqua,1.3);
    txt("出射光局部放大",(left+right)/2,h*.66,muted,"center",11,w*.23);
  }
  line(x,.135*h,eye,.135*h,muted);
  for(const z of [x,eye])line(z,.135*h-5,z,.135*h+5,white);
  txt("镜距 "+fmt(L)+" mm",(x+eye)/2,.19*h,white);
  txt(m.error?"物镜后焦点与目镜前焦点相距 "+fmt(Math.abs(m.error))+" mm":"物镜后焦点与目镜前焦点重合",12,h*.704,white,"left",12,w*.68);
  txt("↔ 拖动目镜",w-12,h*.704,gold,"right",12,w*.25);
  line(10,h*.76,w-10,h*.76,"#527080");
  txt("月面分辨尺度",12,h*.83,muted,"left");
  txt("约 "+fmt(m.lunar)+" km",12,h*.925,white,"left",16,w*.38);
  // Rayleigh reference: the first minimum of one PSF falls at the other peak.
  const r=Math.min(h*.079,w*.065)*defaults.aperture*.4/D;
  const cx=w*.55,cy=h*.881;
  for(const a of [cx-r/2,cx+r/2]){
    const g=c.createRadialGradient(a,cy,0,a,cy,r);
    g.addColorStop(0,"#ffffff");g.addColorStop(.43,"#78eee181");g.addColorStop(1,"#72c6f600");
    dot(a,cy,r,g);
    c.beginPath();c.arc(a,cy,r,0,Math.PI*2);c.strokeStyle="#c1edf366";c.lineWidth=1;c.stroke();
  }
  txt("瑞利判据 · 示意",w-12,h*.84,muted,"right",11,w*.29);
  txt(fmt(m.limit)+"″",w-12,h*.922,white,"right",15,w*.29);
  c.restore();
}

export function telescope(lab){
  const init=lab.scene.defaults;
  const ranges=telescopeLimits(init);
  const view=lab.canvasView(lab.stage,(c,w,h,state)=>draw(c,w,h,state,init));
  const canvas=lab.stage.querySelector("canvas");
  canvas.style.minHeight="332px";
  canvas.setAttribute("aria-label","左侧物镜接收平行光。拖动右侧目镜或调整镜距，比较两束出射光。纵向放大示意。");
  lab.control("spacing","镜距",...ranges.spacing,.1," mm");
  lab.control("eyepiece","目镜焦距",...ranges.eyepiece,.1," mm");
  lab.control("aperture","物镜口径",...ranges.aperture,.1," mm");
  const focus=()=>({spacing:round(init.objective+lab.state.eyepiece)});
  const offset=sign=>({spacing:round(focus().spacing+sign*.16*init.eyepiece)});
  lab.button("缩短镜距",()=>lab.set(offset(-1)));
  lab.button("共焦",()=>lab.set(focus()));
  lab.button("拉长镜距",()=>lab.set(offset(1)));
  lab.button("换短焦目镜并共焦",()=>{
    const eyepiece=.6*init.eyepiece;
    lab.set({eyepiece,spacing:round(init.objective+eyepiece)});
  });
  dragOnCanvas(lab.stage,(u,v,w,h)=>{
    const {x,scale}=frame(w,h,init.objective,init.eyepiece);
    if(v>h*.735||Math.abs(u-x-scale*lab.state.spacing)>Math.max(28,w*.09))return;
    const start=lab.state.spacing;
    return px=>{
      const next=start+(px-u)/scale,ideal=focus().spacing;
      lab.set({spacing:Math.abs(next-ideal)*scale<1.5?ideal:Math.round(next*10)/10});
    };
  });
  return {cues:{focus,short:()=>offset(-1),long:()=>offset(1),resolution:()=>({...focus(),aperture:init.aperture*.5})},
    render(state){
      const {mode,readings}=telescopeModel(state);
      view(state);
      lab.status.textContent=(readings.error?"相对共焦位置"+(readings.error>0?"偏远":"偏近")+fmt(Math.abs(readings.error))+" mm，出射光"+mode+"。":"出射光平行，视角放大 "+fmt(-readings.power)+" 倍，像倒立。")+"纵向放大示意。月面尺度按理想共焦、圆孔衍射计算。";
      return readings;
    }};
}
