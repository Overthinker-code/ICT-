export function circuitReadings({supply,ohmsA,ohmsB,parallel,removedA,removedB}) {
  const series=removedA||removedB?0:supply/(ohmsA+ohmsB);
  const a=parallel?(removedA?0:supply/ohmsA):series;
  const b=parallel?(removedB?0:supply/ohmsB):series;
  return {a,b,totalCurrent:parallel?a+b:a,powerA:a*a*ohmsA,powerB:b*b*ohmsB};
}
const fmt=v=>String(Number(v.toPrecision(3)));
export function lamps({scene,stage,button,choice,control,set,status,canvasView,state}) {
  const {lamps}=scene.input;
  stage.setAttribute("aria-label","点击元件断开或接回。黄色表示功率，箭头表示电源外部的电流方向。");
  let hits=[];
  const colors=["#096d62","#2a5c93"];
  const draw=canvasView(stage,(c,w,h,s)=>{
    hits=[];
    const {a,b,totalCurrent}=circuitReadings(s);
    const font=Math.max(10,Math.min(14,w/35)),rack=Math.max(25,w*.10),far=w-rack,top=h*(s.parallel?.28:.39),lower=h*.62,base=h*.86;
    function label(str,x,y,color="#304c50",size=font){
      c.fillStyle=color;c.textAlign="center";c.textBaseline="middle";c.font="600 "+size+"px system-ui";c.fillText(str,x,y);
    }
    function line(x,y,X,Y,color="#799a96",width=2.4){
      c.strokeStyle=color;c.lineWidth=width;c.beginPath();c.moveTo(x,y);c.lineTo(X,Y);c.stroke();
    }
    function circ(x,y,r,fill,border="#557876"){
      c.fillStyle=fill;c.beginPath();c.arc(x,y,r,0,2*Math.PI);c.fill();c.lineWidth=1.9;c.strokeStyle=border;c.stroke();
    }
    function wire(y,active,color,x=rack,to=far){
      const ink=active?color:"#829897";
      line(x,y,to,y,ink);
      if(active) {
        const tip=x+(to-x)*.16;
        line(tip,y,tip-6,y-4,ink);line(tip,y,tip-6,y+4,ink);
      }
    }
    c.fillStyle="#f4f9f9";c.fillRect(0,0,w,h);
    for (const x of [rack,far])line(x,top,x,base);
    line(rack,base,w/2-6,base);line(far,base,w/2+6,base);
    for(const sign of [-1,1]){
      const x=w/2+6*sign,r=sign===-1?13:7;
      line(x,base-r,x,base+r,"#264649",3);
      label(sign===-1?"+":"−",x+12*sign,base-13,"#264649",13);
    }
    label(fmt(s.supply)+" V",w/2,base+19);
    label(fmt(totalCurrent)+" A",(rack+w/2)/2,base-15,"#106e68");
    if(s.parallel){
      wire(top,a,colors[0]);wire(lower,b,colors[1]);
      for(const x of [rack,far])circ(x,lower,3,"#2b5657","#2b5657");
    }else{
      wire(top,a,colors[0],rack,w/2);wire(top,b,colors[1],w/2,far);
    }
    const radius=Math.max(14,Math.min(29,(s.parallel?.086:.128)*h,w/15));
    for(const [index,current] of [a,b].entries()){
      const id=index?"B":"A",r=s["ohms"+id],out=s["removed"+id],color=colors[index],y=s.parallel&&index?lower:top,x=s.parallel?w/2:w*(index?.69:.31);
      hits.push([x,y,radius+14,"removed"+id]);c.fillStyle="#f4f9f9";c.fillRect(x-radius,y-5,2*radius,10);
      if(out){
        for (const sign of [-1,1])circ(x+sign*radius,y,3,"#fff");
        label("断开",x,y,"#b04e27",Math.min(12,radius*.67));
      }else if(lamps){
        const strength=1-Math.exp(-current*current*r/2);
        const light=c.createRadialGradient(x,y,0,x,y,2*radius);
        light.addColorStop(0,"rgba(255,182,32,"+strength+")");light.addColorStop(1,"#ffd77d00");
        c.fillStyle=light;c.fillRect(x-2*radius,y-2*radius,4*radius,4*radius);
        circ(x,y,radius,current?"hsl(44,100%,"+(98-strength*40)+"%)":"white",color);
        const d=radius/Math.sqrt(2);
        for(const sign of [-1,1])line(x-d,y-d*sign,x+d,y+d*sign,color,1.7);
      }else{
        c.fillStyle="white";c.strokeStyle=color;c.lineWidth=2;
        c.fillRect(x-radius,y-10,2*radius,20);c.strokeRect(x-radius,y-10,2*radius,20);
      }
      const load=id+"  ·  "+r+" Ω", reading=(out?"":fmt(current*r)+" V   /   ")+fmt(current)+" A";
      if(s.parallel){
        // The comparison drawer can reduce the circuit height to 180 px.
        // Annotate the wires on either side, never between adjacent branches.
        const dx=(far-rack)/4;
        label(load,x-dx,y-13,color,Math.min(font,dx/5.4));
        label(reading,x+dx,y-13,color,Math.min(font,dx/7.1));
      }else{
        label(load,x,y-radius-14,color);
        label(reading,x,y+radius+13,color);
      }
    }
  });
  const switcher=document.createElement("div");switcher.className="row";stage.before(switcher);
  choice("parallel",[["串联",0],["并联",1]],switcher);
  const flip=k=>set({[k]:1-state[k]});
  const toggles=["A","B"].map(id=>button("",()=>flip("removed"+id),false,switcher));
  const canvas=stage.querySelector("canvas");
  const match=e=>{
    const rect=canvas.getBoundingClientRect();
    return hits.find(([x,y,r])=>Math.hypot(e.clientX-rect.left-x,e.clientY-rect.top-y)<=r);
  };
  canvas.onpointermove=e=>canvas.style.cursor=match(e)?"pointer":"default";
  canvas.onclick=e=>{const hit=match(e);if(hit)flip(hit[3]);};
  control("supply","电源电压",1,12,.5,"V");
  for(const id of ["A","B"])control("ohms"+id,id+" 的电阻",2,100,1,"Ω");
  const d=scene.defaults,closed={removedA:0,removedB:0};
  return {cues:{divide:()=>({...closed,parallel:0}),share:()=>({...closed,parallel:1}),
      remove:()=>({parallel:d.parallel,removedA:1,removedB:0}),compare:()=>({parallel:1-d.parallel,removedA:1,removedB:0}),
      resist:()=>({...closed,ohmsA:d.ohmsA*2})},
    render(s){
      const {totalCurrent,powerA,powerB}=circuitReadings(s);
      toggles.forEach((btn,i)=>{const id=i?"B":"A";btn.textContent=(s["removed"+id]?"接回 ":"取下 ")+id;});
      status.textContent=!totalCurrent?"电源两端没有闭合通路，整个电路没有电流。":s.removedA||s.removedB?
        "并联支路相互独立。"+(s.removedA?"B":"A")+" 仍接在电源两端，电流为 "+fmt(totalCurrent)+" A。":
        (s.parallel?"两支路电压都为 "+s.supply+" V。总电流等于两支路电流之和。":"两处电流相同。电阻、电压之比均为 "+s.ohmsA+" ∶ "+s.ohmsB+"。")+"点图中 "+(lamps?"灯泡":"电阻")+" 可取下或接回。";
      draw(s);return {totalCurrent,powerA,powerB};
    }};
}
