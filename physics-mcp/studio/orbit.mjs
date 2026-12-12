// One coupled view of the magnetic field, the actual orbit and the force
// triangle. Rebuild the static guides only when the orbit changes.
export function magneticInstrument(svg){
  const ns="http://www.w3.org/2000/svg";
  const ink="#1c3942",blue="#255da8",teal="#027668",orange="#b85c20";
  const fmt=x=>String(Number(x.toPrecision(4)));
  function add(name,attrs,text){
    const node=document.createElementNS(ns,name);
    for(const [key,value] of Object.entries(attrs))node.setAttribute(key,value);
    if(text)node.textContent=text;
    svg.append(node);return node;
  }
  function text(x,y,str,fill=ink,size=10){
    return add("text",{x,y,fill,"font-size":size,"font-weight":600},str);
  }
  function dot(r,color){return add("circle",{r,fill:color,stroke:"#fff","stroke-width":1.1});}
  function path(color,w,dash="none"){
    return add("path",{stroke:color,"stroke-width":w,"stroke-linecap":"round","stroke-linejoin":"round",fill:"none","stroke-dasharray":dash});
  }
  function place(node,x,y){
    node.setAttribute("cx",x);node.setAttribute("cy",y);
  }
  function vector(node,x,y,u,v){
    const n=Math.hypot(u,v);
    if(!n){node.removeAttribute("d");return;}
    const dx=u/n,dy=v/n,px=x+dx*27,py=y+dy*27;
    node.setAttribute("d","M"+x+","+y+"L"+px+","+py+"l"+(-5*dx-3*dy)+","+(-5*dy+3*dx)+"M"+px+","+py+"l"+(-5*dx+3*dy)+","+(-5*dy-3*dx));
  }
  let last,project,trace,speed,force,ball,sign,arm,guide,angle,description,center;
  return function draw(p,points,current,time){
    const {charge:q,field:B,speed:v,mass:m}=p,w=q*B/m;
    const bent=!!(w&&v);
    if(last!==points||!svg.contains(ball)){
      last=points;
      svg.replaceChildren();
      const xs=points.map(a=>a.x),ys=points.map(a=>a.y);
      const x0=Math.min(...xs),x1=Math.max(...xs),y0=Math.min(...ys),y1=Math.max(...ys);
      const unit=Math.max((x1-x0)/178,(y1-y0)/122)||1;
      project=([x,y])=>[129+(x-(x0+x1)/2)/unit,107-(y-(y0+y1)/2)/unit];
      guide=points.map(o=>project([o.x,o.y]).join(","));
      add("rect",{x:3,y:4,width:251,height:206,rx:11,fill:"#f1f7fa"});
      if(B)for(let x=16;x<=246;x+=23)for(let y=18;y<=200;y+=22){
        if(B<0)add("path",{d:"M"+(x-2)+","+(y-2)+"l4,4m-4,0l4,-4",stroke:"#abc2d2","stroke-width":.9});
        else add("circle",{cx:x,cy:y,r:1.4,fill:"#9cb6ca"});
      }
      const spacing=10**Math.floor(Math.log10(unit*54));
      const scale=spacing*(spacing/unit<11?5:spacing/unit<24?2:1);
      path(ink,1.15).setAttribute("d","M15 193v5m0,-2.5h"+(scale/unit)+"m0,-2.5v5");
      text(19+scale/unit,199,fmt(scale)+" m",ink,9);
      text(265,22,B<0?"×  磁场向里":B>0?"•  磁场向外":"无磁场",ink,11);
      text(265,40,q<0?"负电荷":q>0?"正电荷":"不带电",q<0?blue:orange);
      text(265,66,"速度 v",teal);
      text(265,80,fmt(v)+" m/s",ink,11);
      text(265,103,"洛伦兹力 F",orange);
      text(265,117,fmt(Math.abs(q*B*v))+" N",ink,11);
      text(265,141,"偏转角",ink);angle=text(265,155,"",blue,11);
      text(265,181,bent?w>0?"顺时针":"逆时针":v?"直线运动":"静止",ink,11);
      text(265,197,bent?"力垂直于速度":"磁力为零","#527076",9);
      path("#87aab9",1.4,"3 4").setAttribute("d","M"+guide.join("L"));
      trace=path(teal,2.25);
      const [x,y]=project([0,0]);
      add("circle",{cx:x,cy:y,r:4,fill:"white",stroke:teal,"stroke-width":1.25});
      center=bent?project([0,-v/w]):null;
      if(center&&center[0]>8&&center[0]<246&&center[1]>10&&center[1]<196){
        arm=path("#587e96",1.1,"2 3");
        place(dot(2.7,"#526e7d"),...center);
      }else arm=null;
      speed=path(teal,2.15);force=path(orange,2.15);
      ball=dot(6.5,q<0?blue:q>0?orange:ink);
      sign=text(0,0,q>0?"+":q<0?"−":"0","white",10);
      sign.setAttribute("text-anchor","middle");
      description=svg.querySelector("desc")||add("desc",{});
    }
    const [x,y]=project([current.x,current.y]);
    let end=0;
    while(end+1<points.length&&points[end+1].t<=time)end++;
    trace.setAttribute("d","M"+guide.slice(0,end+1).join("L")+"L"+x+","+y);
    if(arm)arm.setAttribute("d","M"+center.join(",")+"L"+x+","+y);
    vector(speed,x,y,current.vx,-current.vy);
    vector(force,x,y,w*current.vy,w*current.vx);
    place(ball,x,y);sign.setAttribute("x",x);sign.setAttribute("y",y+3.2);
    angle.textContent=fmt(bent?Math.abs(w*time)*180/Math.PI:0)+"°";
    description.textContent=(bent?w>0?"向下弯曲":"向上弯曲":v?"匀速直线运动":"静止")+"，偏转 "+angle.textContent;
    return project;
  };
}
