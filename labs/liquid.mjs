import {instrument,dragInstrument,fmt,ink,aqua,clay,mist,sea} from "./bench-drawing.mjs";
import {clamp} from "./models.mjs";

// Pressures are gauge values in Pa. Heights refer to a common datum above
// the bend. Both legs have 21 cm of water at zero applied load.
export function columnReadings(s){
  const {oilDepth:h=0,oilDensity:rho=800,applied=0,areaRatio:r,probe=50,probeLevel,gravity:g}=s;
  if(!(h>=0&&h<=24&&rho>0&&rho<1000&&Math.abs(applied)<=1800&&r>=.5&&r<=2&&g>=9&&g<=10&&probe>=0&&probe<=100))
    throw RangeError("超出演示量程");
  if(probeLevel!==undefined&&!(Number.isFinite(probeLevel)&&probeLevel>=0&&probeLevel<=42))throw RangeError("探针越界");
  const head=applied+rho*g*h/100;
  const delta=head*100/(1000*g);
  // A_right = r A_left, so A_left * drop = A_right * rise.
  const left=21-r*delta/(1+r),right=21+delta/(1+r);
  // Integrate the water and oil columns separately. A probe in the air
  // measures zero gauge pressure. Equality only follows in connected water.
  const probeHeight=probeLevel??probe/100*Math.min(left,right);
  const oilAbove=clamp(left+h-probeHeight,0,h);
  const pLeft=applied+rho*g*oilAbove/100+10*g*Math.max(0,left-probeHeight);
  const pRight=10*g*Math.max(0,right-probeHeight);
  const pressureGap=Math.abs(pLeft-pRight);
  return {delta,left,right,oilTop:left+h,freeGap:h-delta,probeHeight,pLeft,pRight,head,
    pressureGap:pressureGap<1e-8?0:pressureGap};
}

function layout(w,h,s,r){
  const K=(h-119)/42,base=h-65,x=w*.25,X=w*.75;
  const Y=z=>base-K*z;
  const size=Math.min(62,w*.14),a=size/Math.max(1,Math.sqrt(s.areaRatio)),b=a*Math.sqrt(s.areaRatio);
  return {x,X,Y,K,base,a,b,probeY:Y(r.probeHeight),handleY:Y(s.oilDepth!=null?r.oilTop:r.left)};
}
function columns(c,w,h,s,oil){
  const r=columnReadings(s);
  const {x,X,Y,K,base,a,b,probeY,handleY}=layout(w,h,s,r);
  const {dot,line,rect,handle,label,font}=instrument(c,w);
  const y=Y(r.left),v=Y(r.right);
  const top=oil?34:75;
  const near=w<430;
  const glass="#698e9e",dateLine=Y(21);
  // Rounded glass wall and the water in the connected bottom channel.
  function bend(color,width){
    const z=base+8;
    c.beginPath();c.moveTo(x,base-10);c.quadraticCurveTo(x,z,x+18,z);
    c.lineTo(X-18,z);c.quadraticCurveTo(X,z,X,base-10);
    c.strokeStyle=color;c.lineWidth=width;c.stroke();
  }
  const thickness=Math.min(22,a,b);
  bend(glass,thickness+4);bend("#99d7e6",thickness);
  for(const [cx,d,level] of [[x,a,y],[X,b,v]]){
    const l=cx-d/2;
    rect(l,top,d,base-top,"#f7fcfd",6);
    const water=c.createLinearGradient(l,0,l+d,0);
    water.addColorStop(0,"#63abc9");water.addColorStop(.24,"#b2eaf2");
    water.addColorStop(.8,"#80ccdf");water.addColorStop(1,"#59a3c1");
    rect(l,level,d,base-level,water,0);
    for(const u of [l,l+d])line([[u,top],[u,base]],glass,2);
    line([[l,level],[l+d,level]],sea,2);
    const dX=cx===x?-1:1,ax=cx+dX*(d/2+7);
    for(let i=0;i<=40;i+=2){
      if(Y(i)<top)continue;
      line([[ax,Y(i)],[ax+dX*(i%10===0?8:4),Y(i)]],mist,1);
      if(i%10===0)label(String(i),ax+dX*20,Y(i),mist,18,11);
    }
  }
  if(oil){
    label("左管 · "+(s.oilDepth?"油与水":"水"),x,18,s.oilDepth?clay:sea,w*.42);
    label("右管 · 水",X,18,sea,w*.42);
    if(s.oilDepth>0){
      const g=c.createLinearGradient(x-a/2,0,x+a/2,0);
      g.addColorStop(0,"#e89e43");g.addColorStop(.24,"#ffdd85");g.addColorStop(1,"#e9a03e");
      rect(x-a/2+1,handleY,a-2,y-handleY,g);
      line([[x-a/2,handleY],[x+a/2,handleY]],clay,2);
      // Do not draw the probe through the liquid label.
      const oilY=[.5,.26,.74].map(f=>handleY+f*(y-handleY))
        .find(z=>z>handleY+15&&z<y-10&&Math.abs(z-probeY)>13);
      if(oilY!==undefined)label("油",x,oilY,"#743b0a",a-5);
    }
  }else{
    // Pressure is an applied boundary condition, not a gas-law calculation.
    const t=s.applied/1800,width=w*.18;
    line([[x,top],[x,48]],glass,8);line([[x,top],[x,48]],"#e0efed",4);
    rect(x-a/2-3,top-4,a+6,10,"#576c75",4);
    rect(x-width/2,28+t*8,width,26-t*8,"#d1ede5",14,aqua);
    label("气囊",x,41+t*4,aqua,width-5,12);
    label((s.applied>0?"+":"")+fmt(s.applied,0)+" Pa",x,12,aqua);
    label("接大气",X,42,sea,w*.41);
    handle(x+width/2,28+t*8,aqua);
  }
  // Mark the two water surfaces independently of the optional probe.
  const mid=w/2;
  const leftEnd=x+a/2+4,rightStart=X-b/2-4;
  line([[leftEnd,dateLine],[rightStart,dateLine]],"#95afba",1,[2,5]);
  line([[leftEnd,y],[mid+3,y]],sea,1.3,[4,3]);
  line([[mid-3,v],[rightStart,v]],sea,1.3,[4,3]);
  line([[mid,y],[mid,v]],sea,1.7);
  for(const mark of [y,v])line([[mid-5,mark],[mid+5,mark]],sea,1.7);
  const labelY=probeY<Math.min(y,v)-7&&probeY>Math.min(y,v)-47?
    Math.max(y,v)+28:Math.min(y,v)-19;
  label("水位差",mid,labelY-9,sea,w*.25);
  label(fmt(r.delta)+" cm",mid,labelY+6,ink,w*.25);
  line([[x,probeY],[X,probeY]],aqua,1.75,[5,3]);
  for(const cx of [x,X])dot(cx,probeY,4,aqua,"#fff");
  handle(mid,probeY,aqua);handle(x,handleY,oil?clay:sea);
  const p=(x,num)=>label(fmt(num,1)+" Pa",x,h-18,aqua,near?w*.3:w*.35,font+1);
  p(x,r.pLeft);p(X,r.pRight);
  label(oil?"Δp "+fmt(r.pressureGap,1)+" Pa":"同高测压",mid,h-18,r.pressureGap?clay:mist,w*.25,font-1);
}
export function liquid({stage,status,canvasView,scene,state,button,control,animate,set}){
  const oil=scene.input.mode==="oil";
  const draw=canvasView(stage,(c,w,h,s)=>columns(c,w,h,s,oil));
  const canvas=stage.querySelector("canvas");
  canvas.dataset.minHeight="328";
  canvas.style.height="clamp(316px,61vw,440px)";
  const full=oil&&Object.hasOwn(state,"probeLevel");
  const onBoundary=()=>full?{probeLevel:columnReadings(state).left}:{probe:100};
  const midOil=()=>({probeLevel:columnReadings(state).left+state.oilDepth/2});
  const stop=animate(oil?"缓慢注油":"逐渐加压",oil?"oilDepth":"applied",oil?24:1800,oil?2.2:245,{once:true});
  if(oil){
    button("只装水",()=>{stop();set({oilDepth:0});});
    control("oilDepth","油层厚度",0,24,.1,"cm");
    control("oilDensity","油的密度",400,990,1,"kg/m³");
  }else{
    button("松开气囊",()=>{stop();set({applied:0});});
    button("改为负压",()=>{stop();set({applied:-800});});
    control("applied","左端相对大气压",-1800,1800,1,"Pa");
  }
  const above=full&&button("测油层",()=>{stop();set(midOil());});
  button(oil?"移到界面":"探针移到最高",()=>{stop();set(onBoundary());});
  control("areaRatio","右管 / 左管截面积",.5,2,.01);
  if(full)control("probeLevel","探针离底高度",0,42,.1,"cm");
  else control("probe","探针相对高度",0,100,.1,"%");
  dragInstrument(canvas,({x,y,w,h})=>{
    stop();
    const r=columnReadings(state),m=layout(w,h,state,r);
    if(x>.37*w&&x<.63*w&&Math.abs(y-m.probeY)<28){
      if(full)return p=>{
        const z=(m.base-p.y)/m.K;
        set({probeLevel:Math.abs(z-r.left)*m.K<4?r.left:fmt(clamp(z,0,42),2)});
      };
      return p=>set({probe:fmt(clamp((m.base-p.y)/m.K/Math.min(r.left,r.right)*100,0,100),1)});
    }
    const start={...state},share=start.areaRatio/(1+start.areaRatio);
    if(oil&&x<w*.5)return p=>set({oilDepth:fmt(start.oilDepth+(y-p.y)/m.K/(1-start.oilDensity/1000*share),1)});
    if(oil&&start.oilDepth>0)return p=>set({oilDensity:Math.round(start.oilDensity+(y-p.y)/m.K*(1+start.areaRatio)*1000/start.oilDepth)});
    if(oil)return null;
    const squeeze=x<w*.5&&y<65;
    return p=>set({applied:Math.round(start.applied+(p.y-y)*(squeeze?30:10*start.gravity/m.K*(x<w*.5?1/share:-(1+start.areaRatio))))});
  });
  const values=scene.defaults;
  return {stop,cues:{levels:()=>({...values}),balance:onBoundary,
      layers:()=>({oilDepth:values.oilDepth||12,probeLevel:columnReadings({...state,oilDepth:values.oilDepth||12}).left+(values.oilDepth||12)/2}),
      change:()=>({...(full?{probeLevel:5}:{probe:55}),...(oil?
      {oilDepth:values.oilDepth||12,oilDensity:values.oilDensity>=800?600:920}:{applied:values.applied>0?-800:800})})},
    render(s){
      const r=columnReadings(s);draw(s);
      if(above)above.disabled=!s.oilDepth;
      const hint=oil?(s.oilDepth>0?"油面比右水面高 "+fmt(r.freeGap)+" cm。拖左侧改厚度，拖右侧改密度。":"只装水，两边齐平。向上拖左管注油。"):
        (r.delta>0?"左低右高。":r.delta<0?"左高右低。":"两边齐平。")+"上下拖气囊，观察读数换向。";
      const text=full&&s.probeLevel>r.left+1e-8
        ? s.probeLevel>=r.oilTop?"两支探针都在液面上或上方，表压为零。下移到油层再比较。":
          "左侧在油中，右侧在"+(s.probeLevel>=r.right?"空气":"水")+"中。等高但压强相差 "+fmt(r.pressureGap,2)+" Pa。移到界面再比。"
        : hint+(full?"两侧等高同压，向上拖动绿色探针试试。":"拖动绿色探针核对两侧表压。");
      if(status.textContent!==text)status.textContent=text;
      return r;
    }};
}
