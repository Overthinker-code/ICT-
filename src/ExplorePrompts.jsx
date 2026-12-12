import React, { useId, useState } from "react";
import { ArrowUpRight, ChevronRight, Shuffle } from "lucide-react";
import { diagramPrompts } from "./DiagramCatalog.jsx";
import "./explore.css";

const groups=[
  [
    ["integral","面积为什么有正负？","用矩形演示定积分，f(x)=x²−4，在 [-3,3] 上正负面积各是多少？净面积和总面积一样吗？"],
    ["prism","白光怎样分成七色？"],
    ["seasons","四季是怎么来的？"],
  ],[
    ["pendulum","摆长怎样影响周期？"],
    ["monotonic","切线水平就是极值？"],
    ["wave","两列波如何相消？"],
  ],[
    ["charges","中点的电场为零吗？"],
    ["diffusion","墨水怎样扩散？"],
    ["string","弦上哪些点不动？"],
  ]
];
const series=(n,fn)=>Array.from({length:n},(_,i)=>fn(i));
const palette=["#cb5946","#d98720","#dfb324","#53aa65","#119ca0","#3272ca","#855db8"];
const green="#00776e",blue="#396faa",ochre="#cc7032";
const line=(n,fn)=>series(n+1,i=>fn(i/n).join(",")).join(" ");

function sketch(id,s,uid){
  if(id==="integral" || id==="monotonic"){
    const area=id==="integral";
    const Y=x=>area?44-(x*x-4)*7:47-14*(x**3-3*x);
    const X=x=>116+x*(area?29:43);
    const n=6+Math.round(s*22),step=6/n,p=(s-.5)*3.6,m=-42*(p*p-1)/43;
    return <>
      <path d="M14 44h204M116 5v82" stroke="#84bcb1" strokeWidth=".9"/>
      {area?series(n,i=>{
        const x=-3+i*step,top=Y(x+step/2);
        return <rect key={i} x={X(x)} y={Math.min(44,top)} width={29*step-1} height={Math.abs(top-44)} fill={top>44?"#e79e64":"#109a8b"} opacity=".68"/>;
      }):<line x1={X(p)-44} y1={Y(p)-44*m} x2={X(p)+44} y2={Y(p)+44*m} stroke={ochre} strokeWidth="2"/>}
      <polyline points={line(96,t=>{const x=(t-.5)*(area?6.1:4.2);return [X(x),Y(x)];})} fill="none" stroke={green} strokeWidth="2.3"/>
      {area?[-2,2].map(x=><circle key={x} cx={X(x)} cy="44" r="3" fill="white" stroke={green} strokeWidth="1.6"/>):<circle cx={X(p)} cy={Y(p)} r="4" fill={ochre} stroke="white" strokeWidth="1.6"/>}
    </>;
  }
  if(id==="prism"){
    const tilt=11*(s-.5);
    return <>
      <defs>
        <linearGradient id={uid} x1="0" y1="0" x2="1" y2=".7">
          <stop stopColor="#b1d6ea"/><stop offset=".45" stopColor="#fff"/><stop offset="1" stopColor="#90c3d6"/>
        </linearGradient>
      </defs>
      <path d="M65 79L104 10L120 6L161 73L145 79Z" fill={"url(#"+uid+")"} stroke="#77a8bf" strokeWidth="1.2"/>
      <path d="M104 10L145 79M145 79L161 73" stroke="#6199ad" fill="none"/>
      <path d="M4 72L86 42" stroke="#abc8d6" strokeWidth="4" opacity=".65"/>
      <path d="M4 72L86 42" stroke="white" strokeWidth="2.4"/>
      {palette.map((c,i)=><path key={c} d={"M86 42L"+(125+i*.5)+" "+(44+i*.85)+"L232 "+(51+6.5*i+tilt)} stroke={c} strokeWidth={2+i*.12} opacity=".91" fill="none"/>)}
    </>;
  }
  if(id==="seasons") {
    const x=116-83*Math.cos(2*Math.PI*s), y=48+24*Math.sin(2*Math.PI*s);
    return <>
      <defs>
        <radialGradient id={uid}><stop offset=".3" stopColor="#fff3c4"/><stop offset="1" stopColor="#edab4a"/></radialGradient>
        <clipPath id={uid+"earth"}><circle r="15"/></clipPath>
      </defs>
      <ellipse cx="116" cy="48" rx="83" ry="24" stroke="#b5bda3" fill="none" strokeDasharray="3 3"/>
      <circle cx="116" cy="48" r="26" fill="#ffd682" opacity=".21"/>
      <circle cx="116" cy="48" r="18" fill={"url(#"+uid+")"}/>
      {[33,199].map(v=><circle key={v} cx={v} cy="48" r="3.5" fill="#739587"/>)}
      <g transform={"translate("+x+" "+y+") rotate(23.5)"}>
        <path d="M0 -23V23" stroke="#42676a" strokeWidth="1.5"/>
        <g clipPath={"url(#"+uid+"earth)"}>
          <circle r="15" fill="#528ec1"/><path d="M-10-15Q-18-2-10-3T-4 4L-1 9L-6 18L3 18L4 10L9 1L5-2L7-8L15-10L15-17Z" fill="#8bceaa"/>
          <path d="M0-16Q-6-1 0 16H17V-16Z" transform={"rotate("+(Math.atan2(y-48,x-116)*180/Math.PI-23.5)+")"} fill="#153949" opacity=".47"/>
          <path d="M-15 0Q0 6 15 0" stroke="white" strokeDasharray="2 2" fill="none"/>
        </g>
      </g>
    </>;
  }
  if(id==="pendulum")return <>
    <path d="M28 9H202" stroke="#658780" strokeWidth="2"/>
    {[0,1].map(i=>{
      const len=i?66:36,x=i?157:75,angle=Math.cos(s*6.28*(i?1:1.5))*.46;
      return <g key={i}>
        <path d={"M"+(x-len*.44)+" "+(9+len*.9)+"q"+(len*.44)+" "+(.2*len)+" "+(len*.88)+" 0"} fill="none" stroke="#87afaa" strokeDasharray="3 3"/>
        <line x1={x} x2={x+len*Math.sin(angle)} y1="9" y2={9+len*Math.cos(angle)} stroke="#789697" strokeWidth="1.6"/>
        <circle cx={x+len*Math.sin(angle)} cy={9+len*Math.cos(angle)} r="8.5" fill={i?green:blue} />
        <circle cx={x} cy="9" r="3" fill="#446264" />
      </g>;
    })}
  </>;
  if(id==="charges")return <>
    {[-1,1].map(sign=>series(5,i=><path key={sign*10+i} d={"M"+(84-s*32)+" 45 q"+(32+s*32)+" "+(sign*i*24)+" "+(64+s*64)+" 0"} fill="none" stroke={i===0?"#5f8492":"#508e93"} strokeWidth="1.3" opacity={1-.12*i}/>))}
    {[1,-1].map(sign=><g key={sign} transform={"translate("+(116-(32+s*32)*sign)+" 45)"}><circle r="10" fill={sign>0?ochre:blue}/><path d={sign>0?"M-5 0h10M0-5v10":"M-5 0h10"} stroke="white" strokeWidth="1.8"/></g>)}
  </>;
  if(id==="diffusion")return <>
    <path d="M49 10V69Q49 79 59 79H173Q183 79 183 69V10" stroke="#6e99b0" fill="none" strokeWidth="1.6"/>
    <path d="M51 25Q84 21 116 25T181 25V69Q181 77 173 77H59Q51 77 51 69Z" fill="#cdeae8"/>
    {series(120,i=><circle key={i} cx={116+Math.sin(73*i)*(12+48*s)*Math.sqrt(i/120)} cy={50+Math.sin(i*89)*(5+19*s)} r="1.65" fill={blue} opacity=".68"/>)}
  </>;
  return <>
    <path d="M10 45H222" stroke="#abc4ca" strokeDasharray="3,3"/>
    {[0,1,2].map(i=><polyline key={i} points={line(96,t=>{
      const x=t*3*Math.PI,phase=s*Math.PI*2;
      const a=Math.sin(x-phase),b=id==="wave"?Math.sin(x+phase*.5):Math.sin(x+phase);
      return [10+212*t,45+16*[a,b,a+b][i]];
    })} strokeWidth={i===2?2.4:1.5} fill="none" stroke={[blue,ochre,green][i]}/>)}
  </>;
}
function Sketch({id}) {
  const uid=useId().replaceAll(":","")+"fig";
  const [ratio,setRatio]=useState(null);
  function follow(e){
    if(document.documentElement.dataset.reduceMotion==="true" || matchMedia("(prefers-reduced-motion: reduce)").matches)return;
    const rect=e.currentTarget.getBoundingClientRect();
    setRatio(Math.max(0,Math.min(1,(e.clientX-rect.left)/rect.width)));
  }
  return <svg viewBox="0 0 232 92" aria-hidden="true" className="mini-scene" onPointerMove={follow} onPointerLeave={()=>setRatio(null)}>
    {sketch(id,ratio??(id==="seasons"?.58:.38),uid)}
  </svg>;
}
export default function ExplorePrompts({choose,hidden,browse}) {
  const [group,show]=useState(0);
  return <section className="explore" aria-label="试试这些问题" aria-hidden={hidden} inert={hidden}>
    <div className="explore-head">
      <button type="button" onClick={browse}>探索图解<ChevronRight size={15}/></button>
      <button type="button" onClick={()=>show((group+1)%groups.length)}><Shuffle size={14}/>换一组</button>
    </div>
    <div className="explore-prompts" aria-live="polite">
      {groups[group].map(([id,title,sample])=>{
        const prompt=sample??diagramPrompts.find(row=>row.id===id).sample;
        return <button key={id} type="button" onClick={()=>choose(prompt)} title={prompt}>
          <Sketch id={id}/><span>{title}</span><ArrowUpRight size={15} />
        </button>;
      })}
    </div>
  </section>;
}
