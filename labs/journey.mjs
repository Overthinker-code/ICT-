// SVG primitives only. All generated labels go through textContent.
const NS="http://www.w3.org/2000/svg";
const glyphs={
  water:"M0-14C-3-8-10 0-10 4A10 10 0 0 0 10 4C10 0 3-8 0-14ZM-6 5Q-5 9-2 9",
  cloud:"M-9 8C-17 7-17-4-10-4C-5-15 6-11 7-5C18-5 18 8 9 8Z",
  rain:"M-9 2C-17 2-17-9-9-9C-4-16 4-15 7-9C17-10 18 2 9 2ZM-6 6l-3 6M2 6l-3 6M10 6l-3 6",
  sun:"M7 0a7 7 0 1 0-14 0a7 7 0 1 0 14 0M10 0h4M-10 0h-4M0 10v4M0-10v-4M7 7l3 3M-7-7l-3-3M7-7l3-3M-7 7l-3 3",
  wind:"M-13-5H3a4 4 0 1 0-4-4M-10 1H10a4 4 0 1 0-3-6M-13 7H2a3 3 0 1 1-3 3",
  leaf:"M-9 8Q-15-9 12-12Q14 12-6 11ZM-12 13L5-5M-3 4v-7M0 1h7",
  earth:"M12 0a12 12 0 1 0-24 0a12 12 0 1 0 24 0M-12 0H12M0-12Q-11 0 0 12Q11 0 0-12",
  heat:"M0 13C-13 10-11-1-5-6L-4 0Q3-4 1-14C9-8 18 10 0 13ZM0 12Q-7 9 2 2Q9 9 0 12",
  heart:"M0 12C-2 9-17 0-12-8Q-7-15 0-7Q8-15 12-7C16 1 4 8 0 12ZM-10 1H-4L-2-3L1 5L4 0H10",
  lungs:"M0-14V-3L-6 3M0-3L6 3M-4-7C-10-8-17 13-10 11Q-2 10-3 3L-4-7M4-7C10-8 17 13 10 11Q2 10 3 3L4-7",
  cell:"M-12-1Q-12-12 3-11Q14-9 12 1C12 15-13 17-12-1ZM4 0a4 4 0 1 0-8 0a4 4 0 1 0 8 0M6-6h.1M-7 6h.1",
  organ:"M-5-13C-6 3 8-14 10-4C13 6 9 13-4 9Q-10 7-10 13M-1-13C-1-7 3-2 0 2Q-1 5-7 5Q-14 4-14 12",
  gear:"M12 0a12 12 0 1 0-24 0a12 12 0 1 0 24 0M5 0a5 5 0 1 0-10 0a5 5 0 1 0 10 0M-12 0h6M6 0h6M0-12v6M0 6v6",
  pump:"M-12 9V-9H12V9ZM-12 0H-16M12 0h4M-6 0H6L1-5M6 0L1 5",
  store:"M-11-7C-11-13 11-13 11-7C11-1-11-1-11-7V8C-11 14 11 14 11 8V-7M-11 0C-11 6 11 6 11 0",
  light:"M1-14L-9 1H0L-3 14L10-3H2Z",
  signal:"M-13-4Q0-17 13-4M-9 1Q0-8 9 1M-5 6Q0 1 5 6M0 10v1",
  gate:"M-11 11V-11H11V11M-4 0H14L9-5M14 0L9 5",
  parcel:"M0-13L12-6V7L0 14L-12 7V-6ZM0 14V0L-12-6M0 0L12-6M-6-10L6-3V2"
};
function el(root,tag,attrs={},text) {
  const node=document.createElementNS(NS,tag);
  for(const [k,v] of Object.entries(attrs))node.setAttribute(k,v);
  if(text!=null)node.textContent=text;
  root.append(node);
  return node;
}
function landscape(svg) {
  const gradient=el(el(svg,"defs"),"linearGradient",{id:"air",x1:0,y1:0,x2:0,y2:1});
  el(gradient,"stop",{offset:0,"stop-color":"#d1e9f3"});
  el(gradient,"stop",{offset:1,"stop-color":"#fff8e9"});
  el(svg,"rect",{width:600,height:340,fill:"url(#air)"});
  const path=(d,fill)=>el(svg,"path",{d,fill});
  el(svg,"circle",{cx:526,cy:67,r:27,fill:"#ffd893"});
  path("M0 189 Q64 167 197 210L435 198Q531 211 600 174 V340H0Z","#b9d6da");
  path("M0 254H208V340H0Z","#58a9b5");
  for(let i=0;i<11;i++)path("M"+(i*29%113)+" "+(260+i*7)+"q17 -3 36 0l-22 1Z","#cfeafa");
  path("M34 340L135 244 180 205 238 171 303 119 416 206 508 266 600 275V340Z","#6f9987");
  path("M303 119L323 181 310 201 343 238 327 260 399 340H600V275L488 249 422 195Z","#d6aa76");
  path("M81 340L233 230 258 178 303 119 223 202Z","#aac3a0");
  path("M303 119L354 152 396 208 460 254 383 218Z","#bd8c60");
  path("M90 340Q170 242 302 261T600 319V340Z","#416f66");
  for(let x=134;x<255;x+=14){
    const y=310-(x-134)*.36;
    path("M"+x+" "+y+"l9 -26 9 26Z","#315f58");
  }
  for (const [x,y] of [[55,54],[112,82],[181,62]]) {
    el(svg,"path",{d:glyphs.cloud,transform:"translate("+x+" "+y+") scale(3.4)",fill:"#fff","fill-opacity":.9});
  }
  const drops=el(svg,"g",{stroke:"#2876a4","stroke-width":2,"stroke-linecap":"round"});
  for(let i=0;i<28;i++){
    const x=125+(37*i)%115,y=93+(21*i)%85;
    el(drops,"path",{d:"M"+x+" "+y+"l-3 8"});
  }
  const line=el(svg,"line",{x1:0,x2:320,stroke:"#266f91","stroke-width":1.8,"stroke-dasharray":"4 5"});
  return {drops,line};
}
function points(place,n) {
  if(place==="ridge")return [[52,207],[153,133.5],[272,60],[410,133.5],[537,207]];
  if(place==="cycle")return Array.from({length:n},(_,i)=>{
    const a=(i/n-.25)*2*Math.PI;
    return [300+220*Math.cos(a),200+142*Math.sin(a)];
  });
  const mid=Math.ceil(n/2);
  const row=(i,k)=>k===1?300:80+440*i/(k-1);
  return Array.from({length:n},(_,i)=> i<mid ? [row(i,mid),85]:[600-row(i-mid,n-mid),272]);
}
export function parcelAt({cloudBase,progress}){
  const h=2.5,turn=progress/50;
  const altitudeKm=h*(1-Math.abs(1-turn));
  const saturated=Math.max(0,h-cloudBase);
  const airTemp=24-10*altitudeKm+4*(turn>1?saturated:Math.max(0,altitudeKm-cloudBase));
  return {airTemp,altitudeKm,leeDifference:4*saturated};
}

export function journey({scene,stage,set,control,animate,button,status}) {
  const {stops,place,tracer}=scene.input,n=stops.length,closed=place==="cycle",ridge=place==="ridge";
  const positions=points(place,n),end=closed?n:n-1;
  stage.style.cssText="padding:0;overflow:hidden;background:linear-gradient(160deg,#f2f8fb,#f7fbf5);";
  const header=document.createElement("div");
  header.style.cssText="display:flex;align-items:center;justify-content:space-between;padding:14px 16px 0;font-size:13px;color:#476065";
  const now=document.createElement("strong");
  header.append("追踪 · "+tracer,now); stage.append(header);
  const svg=el(stage,"svg",{viewBox:"0 0 600 "+(ridge?340:425),width:"100%","aria-label":scene.title});
  svg.style.touchAction="pan-y";
  const terrain=ridge&&landscape(svg);
  if(terrain&&!scene.input.profile)terrain.line.setAttribute("visibility","hidden");
  const paths=[],tokens=[];
  positions.forEach(([x,y],i)=>{
    if(i===end)return;
    const [u,v]=positions[(i+1)%n];
    const bend=(v-y)>145&&x===u?" Q"+(x+78)+" "+(y+v)/2+" ":" L";
    const d="M"+x+" "+y+(closed?" Q"+(300+(u+x-600)*.54)+" "+(200+(v+y-400)*.54)+" ":bend)+u+" "+v;
    el(svg,"path",{d,fill:"none",stroke:"#fff","stroke-width":13});
    const p=el(svg,"path",{d,fill:"none",stroke:"#b6d2d2","stroke-width":6});
    const len=p.getTotalLength(),a=p.getPointAtLength(len*.5),b=p.getPointAtLength(len*.51);
    el(svg,"path",{d:"M-6 -6L2 0L-6 6",transform:"translate("+a.x+" "+a.y+")rotate("+Math.atan2(b.y-a.y,b.x-a.x)*180/Math.PI+")",stroke:"#29555d",fill:"none","stroke-width":3});
    paths.push([p,len]);
  });
  const dot=el(svg,"g");
  el(dot,"circle",{r:13,fill:"#ffc36e",opacity:.45});
  el(dot,"circle",{r:7,fill:"#bd5812",stroke:"white","stroke-width":2});
  const stop=animate("跟随"+tracer,"progress",100,100/(3.1*end),{once:true});
  const jump=i=>{stop();set({progress:i/end*100});};
  positions.forEach(([x,y],i)=>{
    const item=stops[i],g=el(svg,"g",{transform:"translate("+x+" "+y+")",role:"button",tabindex:0,"aria-label":item.label,style:"cursor:pointer"});
    const halo=el(g,"circle",{r:33,fill:"#008572",opacity:0});
    const bg=el(g,"circle",{r:25,fill:"#fff",stroke:"#90b9b5","stroke-width":2});
    const shape=el(g,"path",{d:glyphs[item.icon],fill:"none","stroke-width":1.9,"stroke-linecap":"round","stroke-linejoin":"round"});
    const label=el(g,"text",{x:0,y:48,"text-anchor":"middle","font-size":17,"font-weight":650,"paint-order":"stroke",stroke:"#fff","stroke-width":5,"stroke-linejoin":"round",fill:"#194443"},item.label);
    if(item.label.length>6){label.setAttribute("textLength",104);label.setAttribute("lengthAdjust","spacingAndGlyphs");}
    g.onclick=()=>jump(i);g.onkeydown=e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();jump(i);}};
    tokens.push([g,halo,bg,shape]);
  });
  const mark=document.createElement("span");
  mark.style.cssText="font-size:12px;color:var(--sub);margin:0 14px 11px";
  mark.textContent="点击节点定位 · 路径表示先后关系，间距和速度仅作示意";stage.append(mark);
  let index=0;
  const prev=button("上一步",()=>jump(index-1)),next=button("下一步",()=>jump(index+1));
  control("progress","沿途观察",0,100,.1,"%");
  if(scene.input.profile)control("cloudBase","凝结高度",0,3.5,.1,"km");
  const stageAt=s=>Math.round(Math.max(0,Math.min(100,s.progress))*end/100)%n;
  return {stop,chapter:stageAt,cues:Object.fromEntries(stops.map((_,i)=>["stop"+i,()=>({progress:i*100/end})])),
    render(s){
      const at=Math.max(0,Math.min(100,s.progress))*end/100;
      index=stageAt(s);
      prev.disabled=index===0;next.disabled=index===n-1&&!closed;
      const segment=Math.min(end-1,Math.floor(at));
      const [path,length]=paths[segment];
      const pt=path.getPointAtLength((at-segment)*length);
      dot.setAttribute("transform","translate("+pt.x+" "+pt.y+")");
      const profile=scene.input.profile?parcelAt(s):null;
      if(terrain){
        const enabled=!profile||s.cloudBase<2.5;
        terrain.drops.setAttribute("opacity",enabled?.26+.74*Math.max(0,1-Math.abs(at-2)):0);
        if(profile){
          const y=Math.max(5,207-147*s.cloudBase/2.5);
          terrain.line.setAttribute("y1",y);terrain.line.setAttribute("y2",y);
        }
      }
      paths.forEach(([p],j)=>p.setAttribute("stroke",j<at?"#198577":"#b6d2d2"));
      tokens.forEach(([g,halo,bg,shape],j)=>{
        const active=index===j;
        g.setAttribute("aria-pressed",String(active));
        halo.setAttribute("opacity",active?.21:0);
        bg.setAttribute("fill",active?"#076b62":"white");shape.setAttribute("stroke",active?"white":"#22645f");
      });
      now.textContent=(index+1)+" / "+n+"　"+stops[index].change;
      status.textContent=profile ? (s.cloudBase>=2.5?
        "凝结高度不低于山顶。这段路没有饱和后继续上升的过程，模型中两侧山脚温度相同。":
        "虚线标出凝结高度。假设凝结水已移走，下沉途中不再蒸发，背风山脚约 "+Number((24+profile.leeDifference).toFixed(2))+" ℃。") : stops[index].text;
      return profile??{};
    }
  };
}
