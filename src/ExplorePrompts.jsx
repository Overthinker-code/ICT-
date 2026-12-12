import React, { useId, useState } from "react";
import { ArrowUpLeft, ChevronRight, PencilLine, RotateCcw, Shuffle } from "lucide-react";
import { prismRay } from "../physics-mcp/studio/prism.mjs";
import { diagramPrompts } from "./DiagramCatalog.jsx";
import "./explore.css";
import "./starter.css";

// Keep a single source for each prompt and draft id across the home and catalog.
const examples=new Map(diagramPrompts.map(item=>[item.id,item]));
const starters=[
  ["integral","面积为什么有正负？","细分矩形，对比净面积和总面积","math"],
  ["prism","白光怎样分成七色？","改变入射角，观察光谱","physics"],
  ["seasons","四季是怎么来的？","拖动地球，对比南北半球昼长"],
  ["sort","插入排序怎么排？","换一组数，看每一步怎样移动"],
  ["mitosis","染色体为什么会加倍？","切换分裂时期，数一数染色体"],
  ["doppler","警笛声为什么会变低？","调整车速，观察波面间距"],
  ["pendulum","摆长怎样影响周期？","调节摆长，比较摆动快慢"],
  ["monotonic","函数在哪里递增？","拖动切点，看导数怎样变号","math"],
  ["wave","两列波如何相消？","移动探针，读出合振幅"],
  ["charges","中点的电场为零吗？","拖动探针，比较场强和电势","physics"],
  ["diffusion","墨水怎样扩散？","调节水温，跟踪一颗粒子"],
  ["string","弦上哪些点不动？","叠加两列行波，寻找波节"],
];
const fragments={
  integral:[["改函数","x²−4"],["改区间","[-3,3]"]],
  pendulum:[["改短摆","36"],["改长摆","81"]],
  monotonic:[["改函数","x³-3x"]],
  wave:[["改振幅","2 厘米和 5 厘米"],["改路程差","半个波长"]],
  sort:[["换一组数","9,1,6,1,0,-3"]],
  charges:[["改电荷","等量异号"]],
  seasons:[["改观察目标","南北半球的昼夜长短"]],
  doppler:[["改观察位置","路边"]],
  prism:[["改入射光","白光"]],
  mitosis:[["改分裂时期","后期"]],
  string:[["改问题","怎么会有不动的点"]],
  diffusion:[["改液体","清水"]],
};
const series=(n,fn)=>Array.from({length:n},(_,i)=>fn(i));
const palette=["#cb5946","#d98720","#dfb324","#53aa65","#119ca0","#3272ca","#855db8"];
const green="#00776e",blue="#396faa",ochre="#cc7032";
const line=(n,fn)=>series(n+1,i=>fn(i/n).join(",")).join(" ");

function sketch(id,s,uid){
  if(id==="integral" || id==="monotonic"){
    const area=id==="integral";
    const Y=x=>area?44-(x*x-4)*7:44-14*(x**3-3*x);
    const X=x=>116+x*(area?29:43);
    const n=6+Math.round(s*22),step=6/n,p=(s-.5)*3.6,m=-42*(p*p-1)/43;
    const extent=Math.min(42,X(p)-8,224-X(p),(Math.min(86-Y(p),Y(p)-4))/(Math.abs(m)||1e-6));
    return <>
      <path d="M14 44h204M116 5v82" stroke="#84bcb1" strokeWidth=".9"/>
      {area?series(n,i=>{
        const x=-3+i*step,top=Y(x+step/2);
        return <rect key={i} x={X(x)} y={Math.min(44,top)} width={29*step-1} height={Math.abs(top-44)} fill={top>44?"#cc6454":"#337ac2"} opacity=".68"/>;
      }):<line x1={X(p)-extent} y1={Y(p)-extent*m} x2={X(p)+extent} y2={Y(p)+extent*m} stroke={ochre} strokeWidth="2"/>}
      <polyline points={line(96,t=>{const x=(t-.5)*(area?6.1:4.2);return [X(x),Y(x)];})} fill="none" stroke={green} strokeWidth="2.3"/>
      {area?[-2,2].map(x=><circle key={x} cx={X(x)} cy="44" r="3" fill="white" stroke={green} strokeWidth="1.6"/>):<circle cx={X(p)} cy={Y(p)} r="4" fill={ochre} stroke="white" strokeWidth="1.6"/>}
    </>;
  }
  if(id==="prism"){
    const p={angle:51+8*s,apex:60,index:1.52,dispersion:.08};
    const toScreen=([x,y])=>[91+70*x,8+70*y];
    const {entry,base}=prismRay(p,550),[ix,iy]=toScreen(entry);
    const incoming="M7 "+(iy+(ix-7)*Math.tan((p.angle-30)*Math.PI/180))+"L"+ix+" "+iy;
    return <>
      <defs>
        <linearGradient id={uid} x1="0" y1="0" x2="1" y2=".7">
          <stop stopColor="#b1d6ea"/><stop offset=".45" stopColor="#fff"/><stop offset="1" stopColor="#90c3d6"/>
        </linearGradient>
      </defs>
      <polygon points={[toScreen([-base,1]),toScreen([0,0]),toScreen([base,1])].join(" ")} fill={"url(#"+uid+")"} stroke="#77a8bf" strokeWidth="1.2"/>
      <path d={incoming} stroke="#abc8d6" strokeWidth="5" opacity=".8"/>
      <path d={incoming} stroke="white" strokeWidth="3"/>
      {palette.map((c,i)=>{
        const {boundary,direction}=prismRay(p,[700,613,550,499,459,427,400][i]);
        const [x,y]=toScreen(boundary);
        return <path key={c} d={"M"+ix+" "+iy+"L"+x+" "+y+"L225 "+(y+(225-x)*Math.tan(direction*Math.PI/180))} stroke={c} strokeWidth={2.5+i*.15} opacity=".85" fill="none"/>;
      })}
    </>;
  }
  if(id==="seasons") {
    const x=116-83*Math.cos(2*Math.PI*s), y=46+26*Math.sin(2*Math.PI*s);
    return <>
      <defs>
        <radialGradient id={uid}><stop offset=".3" stopColor="#fff3c4"/><stop offset="1" stopColor="#edab4a"/></radialGradient>
        <clipPath id={uid+"earth"}><circle r="12"/></clipPath>
      </defs>
      <ellipse cx="116" cy="46" rx="83" ry="26" stroke="#a7b49b" fill="none" strokeDasharray="3 3"/>
      <circle cx="116" cy="46" r="21" fill="#ffd682" opacity=".25"/>
      <circle cx="116" cy="46" r="13" fill={"url(#"+uid+")"}/>
      {[33,199].map(v=><circle key={v} cx={v} cy="46" r="3.5" fill="#739587"/>)}
      <g transform={"translate("+x+" "+y+") rotate(23.5)"}>
        <path d="M0 -19V19" stroke="#42676a" strokeWidth="1.5"/>
        <g clipPath={"url(#"+uid+"earth)"}>
          <circle r="15" fill="#528ec1"/><path d="M-10-15Q-18-2-10-3T-4 4L-1 9L-6 18L3 18L4 10L9 1L5-2L7-8L15-10L15-17Z" fill="#8bceaa"/>
          <path d="M0-16V16H17V-16Z" transform={"rotate("+(Math.atan2(y-46,x-116)*180/Math.PI-23.5)+")"} fill="#153949" opacity=".5"/>
          <path d="M-15 0Q0 6 15 0" stroke="white" strokeDasharray="2 2" fill="none"/>
        </g>
      </g>
    </>;
  }
  if(id==="pendulum")return <>
    <path d="M28 9H202" stroke="#658780" strokeWidth="2"/>
    {[0,1].map(i=>{
      const len=i?67.5:30,x=i?157:75,angle=Math.cos(s*Math.PI*2*(i?1:1.5))*.26;
      return <g key={i}>
        <path d={"M"+(x-len*Math.sin(.26))+" "+(9+len*Math.cos(.26))+"a"+len+" "+len+" 0 0 0 "+(2*len*Math.sin(.26))+" 0"} fill="none" stroke="#87afaa" strokeDasharray="3 3"/>
        <line x1={x} x2={x+len*Math.sin(angle)} y1="9" y2={9+len*Math.cos(angle)} stroke="#789697" strokeWidth="1.6"/>
        <circle cx={x+len*Math.sin(angle)} cy={9+len*Math.cos(angle)} r="8.5" fill={i?green:blue} />
        <circle cx={x} cy="9" r="3" fill="#446264" />
      </g>;
    })}
  </>;
  if(id==="charges")return <>
    {series(7,i=><g key={i} opacity={1-.12*Math.abs(i-3)}>
      <path d={"M"+(84-s*32)+" 45 q"+(32+s*32)+" "+((i-3)*24)+" "+(64+s*64)+" 0"} fill="none" stroke="#508e93" strokeWidth="1.3"/>
      <path d={"M112 "+(42+(i-3)*12)+"l7 3-7 3Z"} fill="#257174"/>
    </g>)}
    {[1,-1].map(sign=><g key={sign} transform={"translate("+(116-(32+s*32)*sign)+" 45)"}><circle r="10" fill={sign>0?ochre:blue}/><path d={sign>0?"M-5 0h10M0-5v10":"M-5 0h10"} stroke="white" strokeWidth="1.8"/></g>)}
  </>;
  if(id==="diffusion")return <>
    <path d="M49 10V69Q49 79 59 79H173Q183 79 183 69V10" stroke="#6e99b0" fill="none" strokeWidth="1.6"/>
    <path d="M51 25Q84 21 116 25T181 25V69Q181 77 173 77H59Q51 77 51 69Z" fill="#cdeae8"/>
    {series(120,i=><circle key={i} cx={116+Math.sin(73*i)*(12+48*s)*Math.sqrt(i/120)} cy={50+Math.sin(i*89)*(5+19*s)} r="1.65" fill={blue} opacity=".68"/>)}
  </>;
  if(id==="sort"){
    const values=[9,1,6,1,0,-3],n=1+Math.round(5*s);
    const prefix=values.slice(0,n).sort((a,b)=>a-b);
    const active=prefix.lastIndexOf(values[n-1]);
    return <>
      <path d="M24 60H208" stroke="#96b3ac"/>
      {[...prefix,...values.slice(n)].map((value,i)=><g key={i} transform={"translate("+(41+i*30)+" 60)"}>
        <rect x="-10" y={-5*Math.max(0,value)} width="20" height={Math.max(1.8,5*Math.abs(value))} rx="2"
          fill={i===active?ochre:i<n?green:"#9ebcb5"}/>
        <text y={value>=0?14:-7} fill="#3c5957" textAnchor="middle" fontSize="11">{value}</text>
      </g>)}
    </>;
  }
  if(id==="mitosis"){
    const separation=Math.max(0,2*s-1)*38;
    return <>
      <ellipse cx="116" cy="46" rx="80" ry="41" fill="#f7fbff" stroke="#88a8c7" strokeWidth="1.3"/>
      {[-1,1].map(sign=><g key={sign}>
        <circle cx={116+63*sign} cy="46" r="4" fill={ochre}/>
        {[17,36,55,74].map((y,i)=>{
          const x=116+sign*separation;
          return <g key={y}>
            <path d={"M"+(116+63*sign)+" 46L"+x+" "+y} stroke="#98bebf" strokeWidth="1.1"/>
            <path d={"M"+(x-7*sign)+" "+(y-6)+"l"+7*sign+" 6 "+(-7*sign)+" 6"} fill="none" stroke={i%2?blue:green} strokeWidth="4" strokeLinecap="round"/>
          </g>;
        })}
      </g>)}
    </>;
  }
  if(id==="doppler"){
    const x=110+40*s,phase=2*s%1;
    return <>
      <path d="M19 46H214" stroke="#c9b493" strokeDasharray="3 4"/>
      {series(7,i=><circle key={i} cx={x-(i+phase)*10} cy="46" r={(i+phase)*13} stroke={green} strokeWidth="1.35" opacity={1-(i+phase)/7} fill="none"/>)}
      <circle cx={x} cy="46" r="5" fill={ochre} stroke="white" strokeWidth="1.4"/>
      <path d={"M"+(x+8)+" 46h16m-5-4 5 4-5 4"} stroke={ochre} fill="none" strokeWidth="2"/>
    </>;
  }
  return <>
    <path d="M10 45H222" stroke="#abc4ca" strokeDasharray="3,3"/>
    {[0,1,2].map(i=><polyline key={i} points={line(96,t=>{
      const x=t*3*Math.PI,phase=s*Math.PI*2;
      const a=(id==="wave"?12:16)*Math.sin(x-phase);
      const b=id==="wave"?-30*Math.sin(x-phase):16*Math.sin(x+phase);
      return [10+212*t,45+[a,b,a+b][i]];
    })} strokeWidth={i===2?2.4:1.5} fill="none" stroke={[blue,ochre,green][i]}/>)}
    {id==="string" && series(4,i=><circle key={i} cx={10+212*i/3} cy="45" r="3" fill={green} stroke="white"/>)}
  </>;
}

function Starter({id,title,verb,choose}) {
  const uid=useId().replaceAll(":","")+"fig";
  const [ratio,setRatio]=useState(null);
  const initial=id==="seasons" ? .56 : id==="mitosis" ? .83 : .38;
  const drawing=React.useMemo(()=>sketch(id,ratio??initial,uid),[id,ratio,initial,uid]);
  function follow(e){
    if(document.documentElement.dataset.reduceMotion==="true" || matchMedia("(prefers-reduced-motion: reduce)").matches)return;
    const rect=e.currentTarget.getBoundingClientRect();
    setRatio(Math.round(90*Math.max(0,Math.min(1,(e.clientX-rect.left)/rect.width)))/90);
  }
  function step(e){
    if(e.key!=="ArrowLeft"&&e.key!=="ArrowRight")return;
    e.preventDefault();
    const increment=id==="sort" ? .2 : .1;
    setRatio(prev=>Math.max(0,Math.min(1,(prev??initial)+(e.key==="ArrowLeft"?-increment:increment))));
  }
  const example=examples.get(id);
  return <button type="button" aria-label={title} aria-description={verb+"。选中后填入输入框，可修改。"}
    onClick={()=>choose(example)} onKeyDown={step} onBlur={()=>setRatio(null)}
    onPointerMove={follow} onPointerLeave={()=>setRatio(null)}>
    <svg viewBox="0 0 232 92" aria-hidden="true" className="mini-scene">
      {drawing}
    </svg>
    <span className="starter-copy"><strong>{title}</strong><small>{verb}</small></span>
    <ArrowUpLeft size={15} className="starter-arrow"/>
  </button>;
}

function EditExample({example,inputRef,replaceSeed}){
  function select(text){
    const input=inputRef?.current;
    if(!input || input.value!==example.sample)return;
    const start=input.value.indexOf(text);
    if(start<0)return;
    input.focus({preventScroll:true});
    input.setSelectionRange(start,start+text.length);
  }
  const fields=fragments[example.id]?.filter(([,text])=>example.sample.includes(text));
  return <div className="starter-edit" role="group" aria-label="编辑示例">
    <span><PencilLine size={14}/>{fields?.length?"选中修改":"示例已填入，可以直接修改"}</span>
    {fields?.map(([name,text])=><button type="button" key={name} onClick={()=>select(text)} title={text}>{name}</button>)}
    <button type="button" onClick={replaceSeed}><RotateCcw size={13}/>换成我的题</button>
  </div>;
}

export default function ExplorePrompts({choose,hidden,browse,seedId,replaceSeed,inputRef,tools}) {
  const [group,show]=useState(0);
  const available=starters.filter(([,,,tool])=>!tool||tools?.some(t=>t.id===tool&&t.installed));
  const seed=hidden&&examples.get(seedId);
  return <section className="explore" aria-label="试试这些问题" aria-hidden={hidden&&!seed} inert={hidden&&!seed}>
    <div className="starter-strip" aria-hidden={hidden} inert={hidden}>
      <div className="explore-head">
        <button type="button" onClick={browse}>探索图解<ChevronRight size={15}/></button>
        <small>点击填入示例，可自行修改</small>
        <button type="button" onClick={()=>show((group+1)%Math.ceil(available.length/3))}><Shuffle size={14}/>换一组</button>
      </div>
      <div className="explore-prompts" aria-live="polite">
        {series(3,i=>{
          const [id,title,verb]=available[(group*3+i)%available.length];
          return <Starter key={id} {...{id,title,verb,choose}}/>;
        })}
      </div>
    </div>
    {seed && <EditExample example={seed} inputRef={inputRef} replaceSeed={replaceSeed}/>}
  </section>;
}
