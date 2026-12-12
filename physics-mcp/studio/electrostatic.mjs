// SI distances, nanocoulombs. The same evaluator drives the MCP tool,
// the displayed vectors and the samples along field lines in the browser.
export function electricAt(p,x=p.x,y=p.y){
  function term(q,dx,dy){
    const r=Math.hypot(dx,dy);
    if(!q)return [r,0,0,0];
    if(!r)return [r,null,null,null];
    const v=9*q/r, field=v/r;
    if(!Number.isFinite(field))return [r,null,null,null];
    return [r,field*(dx/r)||0,field*(dy/r)||0,v];
  }
  const [r1,ex1,ey1,v1]=term(p.q1,x-p.x1,y-p.y1);
  const [r2,ex2,ey2,v2]=term(p.q2,x-p.x2,y-p.y2);
  function sum(a,b){
    if(a===null||b===null||!Number.isFinite(a+b))return null;
    return Math.abs(a+b)<=32*Number.EPSILON*(Math.abs(a)+Math.abs(b))?0:a+b;
  }
  const ex=sum(ex1,ex2),ey=sum(ey1,ey2),potential=sum(v1,v2);
  const field=ex===null||ey===null?null:Math.hypot(ex,ey);
  return {r1,r2,ex1,ey1,ex2,ey2,v1,v2,ex,ey,field:Number.isFinite(field)?field:null,potential};
}

export function fieldZero(p){
  if(!p.q1||!p.q2||(p.x1===p.x2&&p.y1===p.y2))return null;
  const a=Math.sqrt(Math.abs(p.q1)),b=Math.sqrt(Math.abs(p.q2));
  if(p.q1===-p.q2)return null;
  // Like charges cancel between the sources. Unlike charges can only
  // cancel outside the segment on the side of the weaker source.
  const t=a/(a+(p.q1*p.q2>0?b:-b));
  return {x:p.x1+t*(p.x2-p.x1),y:p.y1+t*(p.y2-p.y1)};
}

const quantity=(label,unit)=>({label,unit});
const coord=label=>({...quantity(label,"m"),min:-1000,max:1000});
const charge=label=>({...quantity(label,"nC"),min:-1e6,max:1e6});
const component=label=>quantity(label,"N/C");
export const electrostaticModel={
  title:"点电荷的电场和电势",
  assumption:"真空中的静止点电荷，k 取 9×10⁹ N·m²/C²。无穷远处电势为零。探针不改变电场。非零点电荷所在处的场强和电势无定义。",
  fields:{
    q1:charge("电荷 1"),q2:charge("电荷 2"),
    x1:coord("电荷 1 的 x"),y1:coord("电荷 1 的 y"),
    x2:coord("电荷 2 的 x"),y2:coord("电荷 2 的 y"),
    x:coord("探针 x"),y:coord("探针 y"),
  },
  metrics:{
    ex:component("合场强 x 分量"),ey:component("合场强 y 分量"),field:component("合场强大小"),potential:quantity("合电势","V"),
    ex1:component("E₁ 的 x 分量"),ey1:component("E₁ 的 y 分量"),v1:quantity("电势 φ₁","V"),
    ex2:component("E₂ 的 x 分量"),ey2:component("E₂ 的 y 分量"),v2:quantity("电势 φ₂","V"),
    r1:quantity("到电荷 1 的距离","m"),r2:quantity("到电荷 2 的距离","m"),
  },
  solve(p){
    const values=electricAt(p);
    return {end:0,at:()=>({...values})};
  },
};

function mountField({current,original,fields},electricAt,fieldZero){
  const el=id=>document.getElementById(id);
  const canvas=el("field"),ctx=canvas.getContext("2d");
  const sheet=document.createElement("canvas"),bg=sheet.getContext("2d");
  const red="#bd4937",blue="#3867bc",ink="#183c41",teal="#007869";
  const TAU=Math.PI*2,clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
  const valid=(key,x)=>Number.isFinite(x)&&x>=fields[key].min&&x<=fields[key].max;
  const fmt=x=>x==null?"—":Math.abs(x)>99999||x&&Math.abs(x)<.001?x.toExponential(2):String(+x.toPrecision(5));
  const tag=(id,text)=>{if(el(id).textContent!==text)el(id).textContent=text;};
  const p={...current},keys=Object.keys(fields);
  const mid=()=>({x:(p.x1+p.x2)/2,y:(p.y1+p.y2)/2});
  const normal=()=>Math.hypot(p.x2-p.x1,p.y2-p.y1);
  const live=parent!==window;
  if(live)el("title").hidden=true;
  let w,h,ratio,scale,ox,oy,baseScale,cell;
  let contours=true,arrows=true,focus="",formValid=true;
  let drag=null,redraw=0,dirty=true;
  const position=(x,y)=>[ox+x*scale,oy-y*scale];
  const toWorld=(x,y)=>[(x-ox)/scale,(oy-y)/scale];
  const point=k=>position(p["x"+k],p["y"+k]);
  const base=()=>Math.max(1e-9,normal(),Math.hypot(p.x1-p.x,p.y1-p.y),Math.hypot(p.x2-p.x,p.y2-p.y));
  function fit(){
    const xlo=Math.min(p.x1,p.x2,p.x),xhi=Math.max(p.x1,p.x2,p.x);
    const ylo=Math.min(p.y1,p.y2,p.y),yhi=Math.max(p.y1,p.y2,p.y);
    const d=base()<=1e-9?2:base();
    scale=baseScale=Math.min(w/(xhi-xlo+d*1.06),h/(yhi-ylo+d*.85));
    ox=w/2-(xlo+(xhi-xlo)/2)*scale;
    oy=h/2+(ylo+(yhi-ylo)/2)*scale;
    dirty=true;
  }
  function onScreen(){
    return ["1","2",""].every(k=>{
      const [x,y]=point(k);return x>=14&&y>=14&&x<w-14&&y<h-14;
    });
  }
  function size(){
    w=canvas.clientWidth;h=canvas.clientHeight;
    if(!w||!h)return;
    ratio=Math.min(devicePixelRatio||1,2);
    for(const c of [canvas,sheet]){c.width=Math.round(w*ratio);c.height=Math.round(h*ratio);}
    bg.setTransform(ratio,0,0,ratio,0,0);
    ctx.setTransform(ratio,0,0,ratio,0,0);
    fit();paint();
  }
  function segment(c,x,y,u,v,color,width=1,dash=[]){
    c.beginPath();c.moveTo(x,y);c.lineTo(u,v);c.setLineDash(dash);
    c.strokeStyle=color;c.lineWidth=width;c.stroke();c.setLineDash([]);
  }
  function head(c,x,y,ux,uy,color,r){
    c.beginPath();c.moveTo(x,y);
    c.lineTo(x-r*ux-.43*r*uy,y-r*uy+.43*r*ux);
    c.lineTo(x-r*ux+.43*r*uy,y-r*uy-.43*r*ux);
    c.closePath();c.fillStyle=color;c.fill();
  }
  function disc(c,x,y,r,color){
    c.beginPath();c.arc(x,y,r,0,TAU);c.fillStyle=color;c.fill();
  }
  function caption(c,x,y,content,color,size=11,align="center"){
    c.save();c.textAlign=align;c.font="600 "+size+"px system-ui";c.textBaseline="middle";
    c.lineJoin="round";c.strokeStyle="#ffffffed";c.lineWidth=4;
    c.strokeText(content,x,y);c.fillStyle=color;c.fillText(content,x,y);c.restore();
  }
  function axes(){
    const ideal=55/scale,power=10**Math.floor(Math.log10(ideal));
    const unit=([1,2,5,10].find(k=>k*power>=ideal)??10)*power;
    const pixels=unit*scale;
    const x0=Math.ceil(-ox/pixels),y0=Math.ceil(-oy/pixels);
    if(!Number.isFinite(x0)||!Number.isFinite(y0))return;
    for(let i=0;i<w/pixels+1;i++){
      const x=ox+(x0+i)*pixels;
      segment(bg,x,0,x,h,Math.abs(x-ox)<.01?"#91aaa9":"#d2e2df75",.8);
    }
    for(let i=0;i<h/pixels+1;i++){
      const y=oy+(y0+i)*pixels;
      segment(bg,0,y,w,y,Math.abs(y-oy)<.01?"#91aaa9":"#d2e2df75",.8);
    }
    if(oy>10&&oy<h-10)caption(bg,w-11,oy-9,"x",ink);
    if(ox>10&&ox<w-10)caption(bg,ox+10,11,"y",ink);
    segment(bg,14,h-19,14+pixels,h-19,ink,1.6);
    for(const x of [14,14+pixels])segment(bg,x,h-23,x,h-15,ink,1.6);
    caption(bg,14+pixels/2,h-9,fmt(unit)+" m",ink,10);
  }
  function potentialMap(){
    const delta=clamp(Math.round(Math.max(w,h)/180),2,4);
    const cols=1+Math.ceil(w/delta),rows=1+Math.ceil(h/delta);
    const a=new Float64Array(cols*rows);
    const [x1,y1]=point("1"),[x2,y2]=point("2");
    const unit=9*Math.max(Math.abs(p.q1),Math.abs(p.q2))/(normal()||base());
    // Mask the point interiors in the drawing only. Never soften actual readings.
    for(let j=0;j<rows;j++)for(let i=0;i<cols;i++){
      const x=i*delta,y=j*delta;
      a[j*cols+i]=9*scale*(p.q1/Math.max(.01,Math.hypot(x-x1,y-y1))+p.q2/Math.max(.01,Math.hypot(x-x2,y-y2)));
    }
    cell={delta,rows,cols,a};
    if(!contours||!unit)return;
    for(const level of [-7.4,-4.8,-3.2,-2.2,-1.4,-.7,-.3,0,.3,.7,1.4,2.2,3.2,4.8,7.4]){
      contour(bg,level*unit,level<0?"#638ac799":level>0?"#c26f5a99":"#58606e",level?1.05:1.45);
    }
  }
  function contour(c,value,color,width){
    const {cols,rows,delta:d,a}=cell;
    // Adjacent cells must form continuous polylines. Starting a fresh dash
    // pattern in every two-pixel cell makes dashed equipotentials look solid.
    const links=new Map();
    function edge(id,x,y){
      if(!links.has(id))links.set(id,{x,y,next:[]});
      return links.get(id);
    }
    for(let j=1;j<rows;j++)for(let i=1;i<cols;i++){
      const k=j*cols+i;
      const nw=a[k-cols-1]-value,ne=a[k-cols]-value,se=a[k]-value,sw=a[k-1]-value;
      const A=nw>=0,B=ne>=0,C=se>=0,D=sw>=0;
      if(A===B&&A===C&&A===D)continue;
      const x=(i-1)*d,y=(j-1)*d;
      const cuts=[];
      if(A!==B)cuts.push(edge(2*(k-cols),x+d*nw/(nw-ne),y));
      if(B!==C)cuts.push(edge(2*k+1,x+d,y+d*ne/(ne-se)));
      if(C!==D)cuts.push(edge(2*k,x+d*sw/(sw-se),y+d));
      if(D!==A)cuts.push(edge(2*k-1,x,y+d*nw/(nw-sw)));
      if(cuts.length===4&&nw*se<ne*sw)cuts.unshift(cuts.pop());
      for(let n=0;n<cuts.length;n+=2){cuts[n].next.push(cuts[n+1]);cuts[n+1].next.push(cuts[n]);}
    }
    c.beginPath();
    for(const degree of [1,2])for(const start of links.values()){
      if(start.done||start.next.length!==degree)continue;
      c.moveTo(start.x,start.y);
      let prev=null,current=start;
      while(current&&!current.done){
        current.done=true;
        const next=current.next[0]!==prev?current.next[0]:current.next[1];
        if(next)c.lineTo(next.x,next.y);
        prev=current;current=next;
      }
    }
    c.setLineDash([4,3]);c.strokeStyle=color;c.lineWidth=width;c.stroke();c.setLineDash([]);
  }
  function fieldLines(){
    // Start at both sources for like charges. For a dipole use only the
    // stronger pole and integrate backwards if it is negative.
    const like=p.q1*p.q2>=0;
    const max=Math.max(Math.abs(p.q1),Math.abs(p.q2));
    if(!max||(!normal()&&p.q1===-p.q2))return;
    const order=Math.abs(p.q1)>=Math.abs(p.q2)?["1","2"]:["2","1"];
    const [a,b]=point("1"),[g,f]=point("2");
    const V=(x,y)=>{
      const u=x-a,v=y-b,r=Math.hypot(u,v),s=x-g,t=y-f,l=Math.hypot(s,t);
      if((p.q1&&r<11)||(p.q2&&l<11))return null;
      const one=p.q1?p.q1/r**3:0,two=p.q2?p.q2/l**3:0;
      const ex=one*u+two*s,ey=one*v+two*t,m=Math.hypot(ex,ey);
      return m?[ex/m,ey/m]:null;
    };
    const hue=focus==="field"?"#245f5e":"#346961bf";
    const arrows=[];
    bg.beginPath();
    for(const k of like&&normal()?order:order.slice(0,1)){
      const charge=p["q"+k];
      if(!charge)continue;
      const count=2*Math.max(2,Math.round((like?7:9)*Math.abs(charge)/max));
      const [x0,y0]=point(k),sign=Math.sign(charge),dt=sign*3;
      const other=point(k==="1"?"2":"1");
      const theta=Math.atan2(other[1]-y0,other[0]-x0);
      for(let i=0;i<count;i++){
        const alpha=theta+i*TAU/count;
        let x=x0+12*Math.cos(alpha),y=y0+12*Math.sin(alpha),last;
        bg.moveTo(x,y);
        for(let j=0;j<550&&x>=0&&x<=w&&y>=0&&y<=h;j++){
          const v=V(x,y);
          if(!v)break;
          const u=V(x+dt*v[0]/2,y+dt*v[1]/2);
          if(!u||u[0]*v[0]+u[1]*v[1]<.5||last&&u[0]*last[0]+u[1]*last[1]<.5)break;
          last=u;
          x+=dt*u[0];y+=dt*u[1];bg.lineTo(x,y);
          if((j%38===13)&&x>8&&x<w-8&&y>7&&y<h-7)arrows.push([x,y,u[0],u[1]]);
        }
      }
    }
    bg.strokeStyle=hue;bg.lineWidth=focus==="field"?1.65:1.25;bg.stroke();
    for(const arrow of arrows)head(bg,...arrow,"#2f6a64",6.4);
  }
  function background(){
    bg.fillStyle="#fcfdfc";bg.fillRect(0,0,w,h);
    for(const id of ["1","2"]){
      const q=p["q"+id];
      if(!q)continue;
      const [x,y]=point(id),radius=Math.min(h,w)*.45;
      const gradient=bg.createRadialGradient(x,y,0,x,y,radius);
      gradient.addColorStop(0,q>0?"#f69c754f":"#8aaeff52");
      gradient.addColorStop(1,q>0?"#ffbb9200":"#8aaeff00");
      bg.fillStyle=gradient;bg.fillRect(0,0,w,h);
    }
    axes();potentialMap();fieldLines();dirty=false;
  }
  function vector(x,y,u,v,color,width=2){
    const d=Math.hypot(u,v);
    if(d<1)return;
    const dx=u/d,dy=v/d;
    const size=clamp(d*.35,4,9);
    segment(ctx,x,y,x+u-dx*size*.75,y+v-dy*size*.75,"white",width+2.7);
    segment(ctx,x,y,x+u-dx*size*.75,y+v-dy*size*.75,color,width);
    head(ctx,x+u,y+v,dx,dy,color,size);
  }
  function vectors(m,x,y){
    if(m.field===null)return;
    const max=Math.max(m.field,Math.hypot(m.ex1,m.ey1),Math.hypot(m.ex2,m.ey2));
    if(!max)return;
    const nearest=Math.min(m.r1,m.r2)*scale;
    const unit=Math.min(w*.18,h*.23,Math.max(32,nearest-25))/max;
    const [dx,dy,u,v,a,b]=[m.ex*unit,-m.ey*unit,m.ex1*unit,-m.ey1*unit,m.ex2*unit,-m.ey2*unit];
    const parallel=m.field&&Math.abs(u*b-v*a)<1e-7 && u*a+v*b>0;
    if(arrows&&parallel){
      const k=12/Math.hypot(dx,dy),s=x+k*dy,t=y-k*dx;
      segment(ctx,x,y,s,t,"#677a78",1,[2,2]);
      segment(ctx,x+dx,y+dy,s+dx,t+dy,"#677a78",1,[2,2]);
      vector(s,t,u,v,"#6947ad");vector(s+u,t+v,a,b,"#c87821");
    }else if(arrows){
      segment(ctx,x+u,y+v,x+dx,y+dy,"#c87821",1.7,[3,3]);
      segment(ctx,x+a,y+b,x+dx,y+dy,"#6947ad",1.7,[3,3]);
      vector(x,y,u,v,"#6947ad");vector(x,y,a,b,"#c87821");
    }
    if(m.field){
      vector(x,y,dx,dy,"#083837",3.2);
      caption(ctx,clamp(x+dx-(dy/m.field)/unit*12,10,w-10),clamp(y+dy+(dx/m.field)/unit*12,12,h-12),"E",ink,13);
    }
  }
  function chargeMark(id){
    const [x,y]=point(id),q=p["q"+id],color=q>0?red:q<0?blue:"#6e7f81";
    ctx.save();ctx.shadowColor="#102a3852";ctx.shadowBlur=8;ctx.shadowOffsetY=2;
    disc(ctx,x,y,16,"white");ctx.restore();
    disc(ctx,x,y,14,color);
    disc(ctx,x-3,y-5,7,"#ffffff12");
    segment(ctx,x-6,y,x+6,y,"#fff",2.6);
    if(q>0)segment(ctx,x,y-6,x,y+6,"#fff",2.6);
    if(!q)caption(ctx,x,y,"0",ink);
    const side=point(id==="1"?"2":"1");
    const dy=y<33?26:y>h-33?-26:y<=side[1]?-26:26;
    caption(ctx,x,y+dy,id==="1"?"Q₁":"Q₂",color,13);
  }
  function paint(){
    if(!w||!h)return;
    if(dirty)background();
    ctx.drawImage(sheet,0,0,w,h);
    const [x,y]=point(""),m=electricAt(p);
    if(focus==="potential"&&m.potential!==null&&m.field>0)contour(ctx,m.potential,"#8a5184",2.6);
    if(focus==="midpoint"){
      const [a,b]=point("1"),[u,v]=point("2");
      segment(ctx,a,b,u,v,"#637275",1.5,[5,4]);
      disc(ctx,(a+u)/2,(b+v)/2,6,ink);
      if(Math.hypot(x-(a+u)/2,y-(b+v)/2)>26)caption(ctx,(a+u)/2,(b+v)/2-14,"中点",ink);
    }
    vectors(m,x,y);
    chargeMark("1");chargeMark("2");
    if(m.field===null){
      ctx.beginPath();ctx.arc(x,y,20,0,TAU);ctx.strokeStyle="#6c409d";ctx.lineWidth=3;ctx.stroke();
    }else{
      disc(ctx,x,y,10,"#fff");disc(ctx,x,y,8,ink);disc(ctx,x,y,3,"white");
    }
    const labelY=y>h-36?y-22:y+(m.field===null?28:20);
    caption(ctx,x,labelY,"P",teal,14);
  }
  function frame(){
    if(!redraw)redraw=requestAnimationFrame(()=>{redraw=0;paint();});
  }
  function display(m){
    const same=p.q1*p.q2>0;
    const equal=Math.abs(p.q1)===Math.abs(p.q2);
    const center=mid(),atCenter=Math.hypot(p.x-center.x,p.y-center.y)<1e-11*normal();
    const singular=m.field===null;
    const zero=fieldZero(p);
    el("zero").disabled=!zero||!valid("x",zero.x)||!valid("y",zero.y);
    el("mid").setAttribute("aria-pressed",String(atCenter));
    el("like").setAttribute("aria-pressed",String(same));
    el("unlike").setAttribute("aria-pressed",String(p.q1*p.q2<0));
    el("contours").setAttribute("aria-pressed",String(contours));
    el("components").setAttribute("aria-pressed",String(arrows));
    el("paper").dataset.focus=focus;
    const main=singular?"探针与非零点电荷重合。此处场强和电势无定义，拖开 P 即可继续。":
      !p.q1&&!p.q2?"两个电荷量都是零，场强和电势都为零。":
      !normal()?"电荷重合，其他位置相当于电荷量相加后的单个电荷。请用坐标输入分开它们。":
      m.field===0?"两份场强大小相等、方向相反，合场强为零。此处没有合场强方向。":
      m.potential===0?"两份电势大小相等、符号相反，合电势为零。场强仍有方向。":
      focus==="midpoint"&&!atCenter?"点「中点」让 P 回到两点正中，比较同号与异号。":
      atCenter&&!equal?"电荷量的绝对值不相等，中点处的两份场强无法完全抵消。":
      focus==="vectors"?"紫色和金色箭头分别代表两份场强，深色箭头表示它们的矢量和。":
      "拖动 Q₁、Q₂ 或 P，也可以直接点选画布上的位置。";
    tag("guide",focus==="potential"&&!singular&&m.field>0?"加粗虚线通过 P，线上电势相同。场强垂直于等势线，并指向电势降低的方向。":main);
    tag("position","P ("+fmt(p.x)+", "+fmt(p.y)+") m");
    tag("distance","r₁ "+fmt(m.r1)+" m　r₂ "+fmt(m.r2)+" m");
    for(const name of ["ex1","ey1","ex2","ey2","ex","ey","field","v1","v2","potential"])tag(name==="field"?"total":name,fmt(m[name]));
    for(const i of [1,2])tag("field"+i,m["ex"+i]===null?"—":fmt(Math.hypot(m["ex"+i],m["ey"+i])));
    for(const key of keys)if(el(key)!==document.activeElement)el(key).value=Number(p[key].toPrecision(9));
    for(const i of [1,2])el("badge"+i).style.color=p["q"+i]>0?red:blue;
    canvas.setAttribute("aria-label",el("position").textContent+"，合场强 "+fmt(m.field)+" N/C，合电势 "+fmt(m.potential)+" V");
  }
  function report(){
    if(live)parent.postMessage({type:"learning:config",valid:formValid,values:{...p,fontSize:Number(el("size").value)},
      measurements:{...electricAt(p),t:0},camera:{kind:"plot",x:ox/w,y:oy/h,scale:scale/baseScale,focus:(contours?"c":"")+(arrows?"a":"")}},"*");
  }
  function set(values,resize=false){
    for(const key of keys){
      if(valid(key,values[key])&&p[key]!==values[key]){
        dirty||=key!=="x"&&key!=="y";p[key]=values[key];
      }
    }
    if(resize&&!onScreen())fit();
    formValid=true;tag("error","");display(electricAt(p));frame();report();
  }
  function getPointer(e){
    const box=canvas.getBoundingClientRect();
    return [e.clientX-box.left,e.clientY-box.top];
  }
  function move(e){
    const [u,v]=getPointer(e),key=drag.id;
    const x=clamp(u+drag.dx,17,w-17),y=clamp(v+drag.dy,17,h-17);
    const step=10**Math.floor(Math.log10(2/scale));
    const snap=n=>clamp(Number((Math.round(n/step)*step).toPrecision(12)),-1000,1000);
    let [a,b]=toWorld(x,y).map(snap);
    if(key===""){
      const center=mid();
      for(const target of [center,{x:p.x1,y:p.y1},{x:p.x2,y:p.y2},fieldZero(p)]){
        if(target&&Math.hypot(a-target.x,b-target.y)*scale<6){a=target.x;b=target.y;break;}
      }
    }
    set({["x"+key]:a,["y"+key]:b});
  }
  canvas.onpointerdown=e=>{
    if(!e.isPrimary||e.button!==0)return;
    const [x,y]=getPointer(e);
    let id="",best=24,dx=0,dy=0;
    for(const k of ["","1","2"]){
      const [a,b]=point(k),distance=Math.hypot(a-x,b-y);
      if(distance<best){best=distance;id=k;dx=a-x;dy=b-y;}
    }
    drag={id,dx,dy};canvas.setPointerCapture(e.pointerId);
    if(best===24)move(e);
  };
  canvas.onpointermove=e=>{if(drag&&canvas.hasPointerCapture(e.pointerId))move(e);};
  canvas.onlostpointercapture=()=>{drag=null;};
  canvas.onkeydown=e=>{
    const directions={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,1],ArrowDown:[0,-1]};
    if(!Object.hasOwn(directions,e.key))return;
    e.preventDefault();const [dx,dy]=directions[e.key];
    const delta=10**Math.floor(Math.log10(12/scale))*(e.shiftKey?5:1);
    set({x:+(p.x+dx*delta).toPrecision(12),y:+(p.y+dy*delta).toPrecision(12)},true);
  };
  for(const key of keys){
    const input=el(key);
    input.oninput=()=>{
      const v=input.valueAsNumber;
      if(!valid(key,v)){formValid=false;tag("error",fields[key].label+"须在 "+fields[key].min+" 至 "+fields[key].max+" 之间。");report();return;}
      set({[key]:v},true);
    };
    input.onblur=()=>{input.value=Number(p[key].toPrecision(9));if(!formValid)set({});};
    input.onkeydown=e=>{if(e.key==="Enter")input.blur();};
  }
  el("mid").onclick=()=>{focus="midpoint";set(mid());};
  el("zero").onclick=()=>{const point=fieldZero(p);if(point)set(point,true);};
  for(const [name,sign] of [["like",1],["unlike",-1]])el(name).onclick=()=>{
    const q1=p.q1||Math.abs(p.q2)||2;
    set({q1,q2:Math.sign(q1)*sign*(Math.abs(p.q2)||Math.abs(q1))});
  };
  el("equal").onclick=()=>{
    const q1=p.q1||Math.abs(p.q2)||2;
    set({q1,q2:(Math.sign(p.q2)||-Math.sign(q1))*Math.abs(q1)});
  };
  el("contours").onclick=()=>{contours=!contours;dirty=true;focus=contours?"potential":"";set({});};
  el("components").onclick=()=>{arrows=!arrows;focus=arrows?"vectors":"";set({});};
  el("fit").onclick=()=>{fit();set({});};
  function load(base,values={},cam){
    focus="";contours=true;arrows=true;
    for(const key of keys)p[key]=valid(key,values?.[key])?values[key]:base[key];
    fit();
    if(cam?.kind==="plot"&&[cam.x,cam.y,cam.scale].every(Number.isFinite)&&cam.scale>0){
      ox=cam.x*w;oy=cam.y*h;scale=baseScale*cam.scale;
      if(!onScreen())fit();
      if(["","c","a","ca"].includes(cam.focus)){
        contours=cam.focus.includes("c");arrows=cam.focus.includes("a");
      }
    }
    set({});
  }
  el("reset").onclick=()=>load(original);
  function font(v){if(Number.isInteger(v)&&v>=12&&v<=22){el("size").value=v;document.documentElement.style.fontSize=v+"px";}}
  el("size").oninput=e=>{font(e.target.valueAsNumber);report();};
  addEventListener("message",e=>{
    if(e.source!==parent)return;
    const d=e.data;
    if(d?.type==="learning:init"){font(d.values?.fontSize);load(current,d.values,d.camera);}
    if(d?.type==="learning:pause-demo")report();
    if(d?.type==="learning:cue"&&Array.isArray(d.actions)){
      const cue=d.actions.find(a=>a?.kind==="plot"&&["field","vectors","potential","midpoint"].includes(a.key));
      if(cue&&!drag){
        focus=cue.key;
        if(focus==="vectors")arrows=true;
        if(focus==="potential")contours=true;
        dirty=true;display(electricAt(p));frame();
      }
      parent.postMessage({type:"learning:cue-result",ticket:d.ticket,applied:!d.actions.length||!!cue&&!drag},"*");
    }
  });
  size();display(electricAt(p));
  new ResizeObserver(()=>{if(canvas.clientWidth!==w||canvas.clientHeight!==h)size();}).observe(canvas);
}

const style=`
:root{font:15px/1.5 system-ui,"PingFang SC",sans-serif;color:#173739;background:#fff;--soft:#f1f7f5;--teal:#087769;--line:#dce9e6;--text:#506b69}
*{box-sizing:border-box}
body{margin:0}main{max-width:900px;margin:auto;padding:8px 13px 14px}
h1{font-size:1.1rem;margin:2px 0 8px}
main,input,button{font-variant-numeric:tabular-nums}
input,button{font:inherit;color:inherit;min-width:0;border:1px solid var(--line);padding:5px 8px;background:white;border-radius:8px}
button{cursor:pointer;white-space:nowrap;min-height:31px}
button[aria-pressed=true],button:enabled:hover{background:#e0f3ee;color:#006558;border-color:#a4ccc4}
button:disabled{opacity:.45;cursor:default}
:focus-visible{outline:2px solid var(--teal);outline-offset:2px}
.row,nav,#legend{display:flex;align-items:center;gap:5px;flex-wrap:wrap;color:var(--text);font-size:.8rem}
.row{justify-content:space-between;padding:3px 0 6px}
#legend{gap:12px;font-size:.73rem}
#legend b{font-size:.9rem;color:#39645d}
#legend i{display:inline-block;width:18px;border-top:1.5px dashed #956466;margin-right:5px;vertical-align:middle}
#field{display:block;width:100%;height:clamp(268px,min(73vw,47vh),490px);border-radius:15px;border:1px solid var(--line);cursor:grab;touch-action:none;user-select:none;-webkit-user-select:none}
#field:active{cursor:grabbing}
#position{font-size:.85rem;color:#245652;overflow-wrap:anywhere}
nav{margin:3px 0 7px}
#reset{margin-left:auto}
table{width:100%;border-collapse:separate;border-spacing:0;text-align:right;font-size:.83rem;table-layout:fixed}
th,td{padding:4px;overflow-wrap:anywhere}
th{font-weight:550;font-size:.76rem;color:var(--text)}
th:first-child{width:16%;text-align:left;padding-left:8px}
tbody tr:last-child{background:var(--soft);font-weight:650;color:#005a50}
tbody tr:last-child th{font-weight:650;color:inherit;border-radius:8px 0 0 8px}
tbody tr:last-child td:last-child{border-radius:0 8px 8px 0}
[data-focus=potential] tr>*:last-child,[data-focus=vectors] tr>*:nth-child(2),[data-focus=vectors] tr>*:nth-child(3){background:#f6f1fa}
[data-focus=midpoint] #mid{box-shadow:0 0 0 2px #a1d9ce}
#guide{font-size:.82rem;color:#315451;min-height:1.65em;margin:6px 1px}
footer,summary,details,.edit{font-size:.76rem;color:var(--text)}
summary{cursor:pointer;margin-top:8px}
.edit{display:flex;align-items:center;gap:7px;flex-wrap:wrap}
.edit label{flex:1 1 120px;background:var(--soft);border-radius:9px;display:flex;align-items:center;gap:5px;padding:5px 7px}
.edit input{width:60px;flex:1;text-align:right;padding:4px 5px;font-size:.86rem}
.coordinates{display:grid;gap:4px;grid-template-columns:repeat(auto-fit,minmax(120px,1fr));margin:6px auto}
.coordinates label{display:flex;align-items:center;gap:5px}
.coordinates input{flex:1;width:36px}
footer{margin-top:7px}
#error{color:#a14126;font-size:.79rem}
@media(max-width:460px){main{padding:4px 8px 10px}table{font-size:.78rem}th,td{padding:4px 2px}th{font-size:.7rem}.row,nav{font-size:.75rem}button{padding-inline:6px}#guide{min-height:2.8em}#reset{margin-left:0}.edit label{flex-basis:97px}}
@media(max-width:358px){#legend{gap:7px}.edit label{flex-basis:108px}th:first-child{width:14%;padding-left:4px}#distance{font-size:.7rem}}
`;

export function renderElectrostatic(scene){
  const {fields,title,assumption}=electrostaticModel;
  const current=scene.parameters,original=scene.original?.parameters??current;
  const data=JSON.stringify({current,original,fields}).replaceAll("<","\\u003c");
  const input=k=>`<input id="${k}" type="number" name="${k}" step="any" min="${fields[k].min}" max="${fields[k].max}" aria-label="${fields[k].label} (${fields[k].unit})">`;
  const positions=["x1","y1","x2","y2","x","y"].map((key,i)=>`<label>${["Q₁","Q₂","P"][i>>1]} · ${key[0]}${input(key)}</label>`).join("");
  const body=["1","2",""].map((suffix,i)=>`<tr><th scope="row" style="color:${["#6947ad","#a25b0b","#006257"][i]}">${["E₁","E₂","合成"][i]}</th>
  ${["ex","ey","field",suffix?"v":"potential"].map(key=>`<td id="${key==="field"&&!suffix?"total":key+suffix}"></td>`).join("")}</tr>`).join("");
  return `<!doctype html><html lang="zh-CN" data-paper-canvas data-electrostatic="1"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><style>${style}</style><main id="paper">
<h1 id="title">${title}</h1>
<div class="row"><span id="legend"><span><b>⟶</b> 电场线</span><span><i></i>等势线</span></span>
<button id="fit">适应画布</button></div>
<canvas id="field" tabindex="0" aria-label="拖动电荷或探针，方向键移动探针"></canvas>
<div class="row"><strong id="position"></strong><span id="distance"></span></div>
<nav><button id="components">分矢量</button><button id="contours">等势线</button><button id="mid">中点</button>
<button id="zero">零场点</button><button id="reset">恢复题设</button></nav>
<table aria-label="场强分量与电势"><thead><tr><th></th><th>Eₓ</th><th>Eᵧ</th><th>|E|</th><th>φ / V</th></tr></thead><tbody>${body}</tbody></table>
<p id="guide"></p>
<div class="edit"><label><b id="badge1">Q₁</b>${input("q1")} nC</label><label><b id="badge2">Q₂</b>${input("q2")} nC</label></div>
<nav><button id="like">同号</button><button id="unlike">异号</button><button id="equal">等量</button></nav>
<div id="error" role="status"></div>
<details><summary>精确坐标（m）与显示设置</summary>
<div class="coordinates">${positions}</div>
<label>字号 <input type="range" id="size" min="12" max="22" value="15"></label></details>
<footer>场强单位 N/C，电势单位 V。分矢量与合矢量在同一位置按同一比例显示，移点时自动缩放。${assumption}</footer>
</main><script>(${mountField})(${data},${electricAt},${fieldZero});</script></html>`;
}
