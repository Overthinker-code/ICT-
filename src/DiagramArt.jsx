import React from "react";
import { useDiagramMotion } from "./useDiagramMotion.js";

export default function DiagramArt({id,preview}) {
  return preview ? <Preview id={id}/> : <Artwork id={id}/>;
}
function Preview({id}){
  const [svg,phase]=useDiagramMotion();
  return <Artwork id={id} svg={svg} phase={phase}/>;
}
function Artwork({id,svg,phase=0}){
  const drawing=plate(id,phase);
  if (!drawing) return null;
  return <svg ref={svg} className="diagram-art" aria-hidden="true" viewBox="0 0 72 48" strokeWidth="1.65"
    fill="none" strokeLinecap="round" strokeLinejoin="round">{drawing}</svg>;
}

const tau=2*Math.PI;
const shift=(dx,dy)=>"translate("+dx+" "+dy+")";
const spin=(degrees,x,y)=>"rotate("+degrees+" "+x+" "+y+")";
function trace(path,color,phase) {
  return <path d={path} pathLength="100" stroke={color} strokeWidth="3.4"
    strokeDasharray="5 95" strokeDashoffset={-95*phase} opacity={Math.min(1,phase*8,(1-phase)*8)}/>;
}
// Project the cut x+y-z=c on an isometric unit cube. The vertices move
// along actual edges, so crossing a corner changes the number of sides.
function cut(c){
  const vertices=c<0?[[0,0],[1+c,0],[0,1+c]]:c>1?[[c-1,1],[1,c-1],[1,1]]:
    [[0,c],[c,0],[1,0],[1,c],[c,1],[0,1]];
  return vertices.map(([x,y])=>[36+20*(x-y),3.5+10.5*(x+y)+20*(x+y-c)]);
}
function plate(id,t) {
  const blue = "#3873a9", gold = "#c07532", teal = "#147e6f";
  const a=t*tau,s=Math.sin(a),pulse=(1-Math.cos(a))/2;
  switch (id) {
    case "slice":{
      const polygon=cut(.5+.83*s);
      return <>
        <path d="M16 14L36 3.5L56 14V34L36 44.5L16 34Z" stroke="#7293a4" fill="#eef6fa"/>
        <path d="M36 3.5V23.5L16 34M36 23.5L56 34" stroke="#91aaba" strokeDasharray="2.6 2.6"/>
        <polygon points={polygon.join(" ")} fill="#7ccdb9" fillOpacity=".56" stroke={teal}/>
        <path d="M16 14L36 24.5L56 14M36 24.5V44.5" stroke={blue} strokeWidth="1.45"/>
        {polygon.map(([x,y],i)=>
          <circle key={i} cx={x} cy={y} r={i===2?2.8:1.95} fill={i===2?gold:teal}/>)}
      </>;
    }
    case "pivot":
      return <>
        <path d="M30 4H54M42 4V31" stroke="#536f7e" strokeWidth="2.3"/>
        <path d="M42 4L4.85 12" stroke="#87a7b7" strokeDasharray="3 3"/>
        <circle cx="4.85" cy="12" r="3" fill="#9fbfd4"/>
        <path d="M4.85 12A38 38 0 0 0 42 42A11 11 0 0 0 51.53 36.5" stroke={teal} strokeWidth="2.2"/>
        <path d="M51.53 36.5A11 11 0 1 0 31 31" stroke="#69ab9f" strokeDasharray="2 3"/>
        <g transform={spin(-360*t,42,31)}>
          <path d="M42 31L51.53 36.5" stroke="#48748c" strokeWidth="2"/>
          <circle cx="42" cy="31" r="2.6" fill="#fff" stroke="#486474"/>
          <circle cx="51.53" cy="36.5" r="4.55" fill={gold}/>
        </g>
        <path d="M56 29L63 17M57.5 19L63 17L64 23" stroke={blue} strokeWidth="2"/>
      </>;
    case "liquid":{
      const left=23-3*pulse,right=11+3*pulse,oil=7+5*pulse;
      return <>
        <path d={"M12 "+left+"V25C12 52 60 52 60 25V"+right+"H48V25C48 39 24 39 24 25V"+left+"Z"} fill="#9dcfed"/>
        <path d={"M12 "+oil+"H24V"+left+"H12Z"} fill="#f8cf79"/>
        <path d={"M12 "+oil+"H24M12 "+left+"H24"} stroke={gold}/>
        <path d={"M48 "+right+"H60"} stroke={blue}/>
        <path d="M12 4V25C12 52 60 52 60 25V4M24 4V25C24 39 48 39 48 25V4" stroke="#517087"/>
        <path d={"M24 "+left+"H60"} stroke={teal} strokeDasharray="2.6 2.6"/>
        {[18,54].map(x=><circle key={x} cx={x} cy={left} r="2.3" fill={teal}/>)}
      </>;
    }
    case "manometer":{
      const left=27-6*pulse,right=12+6*pulse;
      return <>
        <path d="M12 13V9Q12 5 16 5H25Q30 5 30 10V13" stroke={teal} strokeWidth="2.5"/>
        <ellipse cx="12" cy="22" rx={7.8+2*pulse} ry="10.5" fill="#b3dfd4" stroke={teal}/>
        <path d="M8 20Q8 16 11 15" stroke="#fff" strokeWidth="2.3"/>
        <path d={"M25 "+left+"V27C25 50 63 50 63 27V"+right+"H53V27C53 37 35 37 35 27V"+left+"Z"} fill="#99cdea"/>
        <path d={"M25 "+left+"H35M53 "+right+"H63"} stroke={blue} strokeWidth="2"/>
        <path d="M25 12H35V27C35 37 53 37 53 27V5M25 12V27C25 50 63 50 63 27V5" stroke="#526f83"/>
        <path d={"M44 "+right+"V"+left+"M41 "+right+"h6M41 "+left+"h6"} stroke={gold}/>
      </>;
    }
    case "freeSurface":
      return <>
        <path d={"M12 "+(17-6*Math.cos(a))+"L48 "+(17+6*Math.cos(a))+"V32H12Z"} fill="#a5d7ed"/>
        <path d={"M12 "+(17-6*Math.cos(a))+"L48 "+(17+6*Math.cos(a))} stroke={blue} strokeWidth="2"/>
        <path d="M12 6V32H48V6" stroke="#516f7c" strokeWidth="2"/>
        <path d="M6 34H54" stroke={teal} strokeWidth="4"/>
        <path d="M3 45H64" stroke="#91a5b3" strokeWidth="1.25"/>
        {[16,44].map(x=><circle key={x} cx={x} cy="40" r="4" fill="#fff" stroke="#426777" strokeWidth="2"/>)}
        <path d="M54 16H68M63 11L68 16L63 21" transform={"translate(61 0) scale("+Math.cos(a)+" 1) translate(-61 0)"} stroke={gold} strokeWidth="2.3"/>
      </>;
    case "rollingRace":
      return <>
        <path d="M4 14L68 29M4 30L68 45" stroke="#718e9c" strokeWidth="2"/>
        {[[30,13.4,blue,"#f7fbfd"],[39,31.5,teal,"#98d4c5"]].map(([x,y,stroke,fill],i)=>
          <g key={x} transform={shift(x+(i?20:15)*(.35*t+.65*t*t),y+(i?20:15)*(.35*t+.65*t*t)*15/64)+spin((i?20:15)*(.35*t+.65*t*t)*8.8,0,0)}>
            <circle r="6.7" stroke={stroke} fill={fill} strokeWidth={i?1.7:2.5}/>
            <path d={i?"M0 0L4 -4.9":"M0 0L-3.6 -5.4"} stroke={stroke}/>
            <circle r="1.4" fill={stroke}/>
          </g>)}
        <path d="M43 10L60 14M56 9L60 14L54 17" stroke={gold} strokeWidth="2"/>
      </>;
    case "opticalBench":{
      const x=42+6*s,y=9+(x-18)*.375,out=y+(69-x)*(.375+(24-y)/20.57);
      return <>
        <path d="M3 24H69" stroke="#809fae" strokeDasharray="3 3" strokeWidth="1.2"/>
        {[18,x].map((x,i)=><ellipse key={i} cx={x} cy="24" rx="4" ry="20" stroke={blue} fill="#c8e5f5"/>)}
        <path d={"M3 9H18L"+x+" "+y+"L69 "+out+"M3 39H18L"+x+" "+(48-y)+"L69 "+(48-out)} stroke={gold} strokeWidth="1.8"/>
        <path d="M31 7H38M34 4L31 7L34 10M46 7H53M50 4L53 7L50 10" stroke={teal}/>
        <circle cx={x+(24-y)*(69-x)/(out-y)} cy="24" r="2.7" fill={teal}/>
      </>;
    }
    case "aperture":
      return <>
        <path d="M4 24H68" stroke="#9db0ba" strokeWidth="1.15" strokeDasharray="3 3"/>
        <ellipse cx="36" cy="24" rx="4.5" ry="20" fill="#d0eaf4" stroke={blue}/>
        <path d="M9 12L36 12" stroke={gold} strokeDasharray="2 3"/>
        <rect x="30" y="3" width="12" height={21-18*pulse} rx="2" fill="#426079"/>
        <path d="M9 12H36L63 36" stroke={gold} opacity={pulse}/>
        <path d="M9 12L36 30L63 36M9 12L36 36H63" stroke={gold}/>
        <path d="M9 33V12M5 17L9 12L13 17" stroke={teal} strokeWidth="2.65"/>
        <path d="M63 15V36M59 31L63 36L67 31" stroke={teal} opacity={.55+.45*pulse} strokeWidth="2.65"/>
      </>;
    case "integral":{
      const depth=Math.min(2,Math.floor(t*3)),n=12*2**depth,dx=60/n;
      const split=(1-Math.cos((3*t-depth)*Math.PI))/2;
      const height=x=>34*((x-36)/30)**2-15;
      return <>
        {Array.from({length:n},(_,i)=>{
          const x=6+i*dx,h=height(x+(i%2?0:dx))*(1-split)+height(x+dx/2)*split;
          return <rect key={i} x={x} y={24-Math.max(h,0)} width={dx-.65*(i%2?1:split)} height={Math.abs(h)}
            fill={h>0?"#78a8d6":"#e6a298"}/>;
        })}
        <path d="M2 24H70M36 4V44" stroke="#8098aa" strokeWidth="1.1"/>
        <path d="M6 5Q36 73 66 5" stroke={teal} strokeWidth="2.2"/>
      </>;
    }
    case "bounces":{
      const time=t*(1+1.6+1.28+1.024);
      let bx=7,by=5+37*time*time;
      for(const [start,span,x,width] of [[1,1.6,7,25],[2.6,1.28,32,20],[3.88,1.024,52,16]]){
        if(time<start)break;
        const f=(time-start)/span;
        bx=x+width*f;
        by=42-37*span*span*f*(1-f);
      }
      return <>
        <path d="M3 42H70" stroke="#93abaa"/>
        <path d="M7 5V42Q19.5 -5.36 32 42Q42 11.68 52 42Q60 22.6 68 42" stroke={blue} strokeWidth="2"/>
        <circle cx={bx} cy={by} r="3.5" fill={teal}/>
        <circle cx="19.5" cy="18.32" r="3.5" fill={gold}/>
        <circle cx="42" cy="26.84" r="3.5" fill={gold}/>
        <circle cx="60" cy="32.3" r="3.5" fill={gold}/>
      </>;
    }
    case "solid":
      return <>
        <path d="M7 28L33 6L65 34L41 44Z" fill="#e1f0ea" stroke={teal}/>
        <path d="M33 6L41 44L65 34Z" fill="#accfc7" stroke={teal}/>
        <path d="M7 28L29 21L65 34M29 21L33 6" stroke={blue} strokeDasharray="3 3"/>
        <circle cx="33" cy="6" r="2.6" fill={gold}/>
      </>;
    case "ellipse":
      return <>
        <ellipse cx="36" cy="24" rx="29" ry="16" stroke={teal} fill="#e1f3ee"/>
        <path d="M12 24H60M12 24L43 8.5L60 24" stroke={blue}/>
        {[12,60].map(x=><circle key={x} cx={x} cy="24" r="2.4" fill={blue}/>)}
        <circle cx="43" cy="8.5" r="2.6" fill={gold}/>
      </>;
    case "parabola":
      return <>
        <path d="M4 19H68M36 3V45" stroke="#93abaa"/>
        <path d="M10 6Q36 71 62 6" stroke={teal} strokeWidth="2.3"/>
        {[16,56].map(x=><circle key={x} cx={x} cy="19" r="2.7" fill={gold}/>)}
      </>;
    case "angle":{
      const angle=Math.atan2(16,12)+a,x=36+20*Math.cos(angle),y=24-20*Math.sin(angle);
      return <>
        <circle cx="36" cy="24" r="20" stroke="#75a2bb" fill="#e2edf6"/>
        <path d="M8 24H64M36 2V46" stroke="#93abaa" strokeWidth="1.15"/>
        <path d={"M36 "+y+"H"+x+"V24"} stroke="#427f88" strokeDasharray="2 3"/>
        <path d={"M36 24L"+x+" "+y} stroke="#354f61"/>
        <path d={"M36 24V"+y} stroke={teal} strokeWidth="2.7"/>
        <path d={"M36 24H"+x} stroke={blue} strokeWidth="2.7"/>
        <circle cx={x} cy={y} r="3" fill={gold}/>
      </>;
    }
    case "sampling":
      return <>
        {[2,6,15,26,32,26,15,6,2].map((h,i)=>{
          const v=h+(13-h)*pulse;
          return <rect key={i} x={5+i*7} y={42-v} width="6" height={v} rx="1" fill={i===4?teal:"#8bc9bc"}/>;
        })}
        <path d="M3 42H69" stroke="#7597a8"/>
        <path d="M4 40C22 38 22 6 36 6S50 38 68 40" stroke={blue} strokeWidth="2"/>
        <circle cx="36" cy="6" r="2.4" fill={gold}/>
      </>;
    case "drive":
      return <>
        <circle cx="21" cy="24" r="15" fill="#cae7df" stroke={teal}/>
        <circle cx="56" cy="24" r="8" fill="#c6dfef" stroke={blue}/>
        <path d="M24.4 7.35L57.8 15.18A9 9 0 0 1 57.8 32.82L24.4 40.65A17 17 0 1 1 24.4 7.35Z"
          stroke="#537784" strokeDasharray="2 2.1" strokeDashoffset={-a*17} strokeWidth="2"/>
        <path d="M21 24L34 10M30 10H38" transform={spin(360*t,21,24)} stroke={gold} strokeWidth="3"/>
        <path d="M56 24V17" transform={spin(360*t*17/9,56,24)} stroke={blue} strokeWidth="2.5"/>
        <path d="M45 7L55 9M52 5L55 9L51 12" stroke={blue}/>
        {[21,56].map(x=><circle key={x} cx={x} cy="24" r="2.6" fill="#395a68"/>)}
      </>;
    case "gear":
      return <>
        {[[24,18,36,teal,"#cde9e0"],[48,6,12,blue,"#d3e7f3"]].map(([x,r,n,stroke,fill])=><g key={x} stroke={stroke} transform={spin((n===36?120:-360)*t,x,24)}>
          <circle cx={x} cy="24" r={r-1} fill={fill}/>
          <circle cx={x} cy="24" r={r} pathLength={2*n} strokeWidth="2.8" strokeDasharray="1 1" strokeLinecap="butt" strokeDashoffset={x===24 ? .5 : -.5}/>
          <circle cx={x} cy="24" r="2" fill="#fff"/>
          <circle cx={x} cy={24+r*.63} r="1.65" fill={stroke}/>
        </g>)}
        <path d="M13 24A11 11 0 0 1 35 24M30 20L35 24L38 19M59 24A11 11 0 0 0 48 13M52 9L48 13L52 17" stroke={gold} strokeWidth="2"/>
      </>;
    case "doppler":{
      const x=27+29*t;
      return <>
        {[0,1,2,3].map(k=>{
          const phase=k+10*t%1;
          return <circle key={k} cx={x-phase*2.9} cy="24" r={5.2*phase} stroke={blue} opacity={1-phase/4}/>;
        })}
        <circle cx={x} cy="24" r="3.8" fill={gold}/>
        <path d="M55 24H68M63 19L68 24L63 29" stroke={teal} strokeWidth="2.35"/>
      </>;
    }
    case "flux":
      return <>
        <path d="M38 28V38H62V28" stroke="#597987"/>
        <circle cx="50" cy="38" r="7.2" fill="#fff" stroke={teal}/>
        <path d="M50 41V34" transform={spin(-45*s,50,41)} stroke={teal} strokeWidth="2"/>
        {[38,44,50,56,62].map(x=><ellipse key={x} cx={x} cy="18" rx="4" ry="10.5" stroke={gold}/>)}
        <path d="M4 13H16V23H4Z" transform={shift(16*pulse,0)} fill={blue}/>
        <path d="M16 13H28V23H16Z" transform={shift(16*pulse,0)} fill="#cf674f"/>
        <path d="M11 32H27M23 28L27 32L23 36" stroke={teal} strokeWidth="2"/>
      </>;
    case "generator":
      return <>
        <rect x="6" y="10" width="9" height="28" rx="2" fill={blue}/>
        <rect x="57" y="10" width="9" height="28" rx="2" fill="#cf674f"/>
        <path d="M17 15H55M17 24H55M17 33H55" stroke="#78a6c1" strokeDasharray="3 3"/>
        <path d="M24 32L48 16" stroke={gold} strokeWidth="4"/>
        <path d="M20 16A18 18 0 0 1 45 8M38 9L45 8L42 3" stroke={teal} strokeWidth="2"/>
        <circle cx="36" cy="24" r="3" fill="#fff" stroke={teal}/>
      </>;
    case "projection":{
      const x=37-12*pulse,end=x*2-10;
      return <>
        <path d="M4 42H68M10 42V7" stroke="#648394" strokeWidth="2"/>
        <path d={"M10 7L"+end+" 42H10Z"} fill="#ffdfa0" opacity=".55"/>
        <path d={"M10 7L"+end+" 42"} stroke={gold}/>
        <circle cx="10" cy="7" r="4.3" fill="#eeb355"/>
        <path d={"M"+x+" 42H"+end} stroke="#405d70" strokeWidth="3"/>
        <circle cx={x} cy="27" r="2.7" fill={teal}/>
        <path d="M37 31V36L34 41M37 36L40 41M33 35L37 31L41 35" transform={shift(x-37,0)} stroke={teal} strokeWidth="2.3"/>
      </>;
    }
    case "pinhole":{
      const distance=27-12*pulse,x=36+distance,height=16*distance/27;
      return <>
        <path d={"M36 4V21M36 27V44M"+(x+2)+" 4V44"} stroke="#516e80" strokeWidth="2.5"/>
        <path d={"M9 8L"+x+" "+(24+height)+"M9 40L"+x+" "+(24-height)} stroke={gold}/>
        <path d="M9 40V8M5 14L9 8L13 14" stroke={teal} strokeWidth="2.8"/>
        <path d={"M"+x+" "+(24-height)+"V"+(24+height)+"m-4-6 4 6 4-6"} stroke={blue} strokeWidth="2.8"/>
      </>;
    }
    case "fluids":{
      const l=17-10*(1-t)**3,r=17+5*(1-t)**3;
      return <>
        <path d={"M7 "+l+"H20V32H39V"+r+"H65V42H7Z"} fill="#9bceeb"/>
        <path d="M7 5V42H65V5M20 5V32H39V5" stroke="#527789" strokeWidth="2"/>
        <path d={"M7 "+l+"H20M39 "+r+"H65"} stroke={blue} strokeWidth="2"/>
        <path d="M20 17H39" stroke={teal} strokeDasharray="2 3"/>
      </>;
    }
    case "sound":
      return <>
        <path d={"M4 24Q10 "+(24-17*Math.cos(4*a))+" 16 24T28 24M33 11Q"+(38+6*Math.sin(4*a))+" 24 33 37"} stroke={teal} strokeWidth="2.5"/>
        <path d={"M"+(36+3*Math.sin(4*a))+" 23L43 16L48 24"} stroke={gold} strokeWidth="3.8"/>
        <path d="M48 24a10 10 0 1 1 7 11a7.8 7.8 0 1 1 10-9a5.3 5.3 0 1 1-5-4a3 3 0 0 1 1 6" stroke={blue} strokeWidth="2.2"/>
      </>;
    case "airWave":
      return <>
        {Array.from({length:21},(_,i)=><path key={i} d={"M"+(5+3*i-1.85*Math.sin(i*.65-2*a))+" 10v27"} stroke={i===9?gold:teal} strokeWidth={i===9?3:1.4} strokeDasharray="1 3"/>)}
        <path d="M21 4h29l-4 -3M30 43H43M32 41l-2 2 2 2M41 41l2 2 -2 2" stroke={blue}/>
      </>;
    case "microphone":
      return <>
        <rect x="24" y="3" width="23" height="29" rx="11" stroke={teal} fill="#d8f0e8" strokeWidth="2.5"/>
        <path d="M19 19q0 18 17 18t16-18M36 37v7m-10 0h20M25 13h7M25 20h7M40 13h7M40 20h7" stroke={blue} strokeWidth="2.3"/>
        {[5,10,60,65].map((x,i)=>{
          const amp=6+4*Math.sin(4*a+i);
          return <path key={x} d={"M"+x+" "+(21-amp)+"v"+(2*amp)} stroke={gold} strokeWidth="2.3"/>;
        })}
      </>;
    case "speaker":
      return <>
        <path d="M8 16h10L36 5v38L18 32H8Z" fill="#c8eade" stroke={teal} strokeWidth="2.2"/>
        <path d="M18 17v14" stroke={teal}/>
        {[43,50,57].map((x,i)=><path key={x} d={"M"+x+" "+(16-4*i)+"q"+(10+3*i)+" "+(8+4*i)+" 0 "+(16+8*i)} stroke={blue} strokeWidth="2.4" opacity={.63+.37*Math.cos(3*a-i*1.6)}/>)}
      </>;
    case "siphon":
      return <>
        <path d="M6 18H38V37H6Z" fill="#b1d9ed"/>
        <path d="M6 11V37H38V11" stroke="#56778d" strokeWidth="2"/>
        <path d="M20 30V16C20 1 51 1 51 16V36" stroke={blue} strokeWidth="5"/>
        <path d="M20 30V16C20 1 51 1 51 16V36" stroke="#e0f6ff" strokeDasharray="5 7" strokeDashoffset={-72*t} strokeWidth="2"/>
        <path d="M60 21V35M56 31L60 35L64 31" stroke={teal} strokeWidth="2"/>
        <circle cx="51" cy={38+7*(5*t%1)**2} r="2.6" fill={blue}/>
      </>;
    case "locks":
      return <>
        <path d={"M4 33H19V"+(25-13*pulse)+"H53V12H68V43H4Z"} fill="#b4d9ee"/>
        <path d={"M4 33H19M19 "+(25-13*pulse)+"H53M53 12H68"} stroke={blue}/>
        <path d="M19 5V43M53 5V43" stroke="#617f91" strokeWidth="3"/>
        <path d="M24 20H48L44 26H28Z" transform={shift(0,-13*pulse)} stroke={teal} fill="#91ccbd"/>
        <path d="M29 20V14H39V20" transform={shift(0,-13*pulse)} stroke={teal}/>
        <path d="M36 40V31M32 35L36 31L40 35" stroke={gold} strokeWidth="2"/>
      </>;
    case "referenceFrames":
      return <>
        <g transform={shift(0,-4*pulse)}>
        <rect x="13" y="6" width="34" height="37" rx="2" stroke="#62859a" fill="#e1eff4"/>
        <path d="M30 2V6M22 40H38" stroke="#517085" strokeWidth="3"/>
        <circle cx="30" cy="15" r="4" fill={teal}/>
        <path d="M30 21V30M24 27L30 21L36 27M26 37L30 29L34 37" stroke={teal} strokeWidth="3.2"/>
        </g>
        <path d="M58 29V6M53 11L58 6L63 11" stroke={blue} strokeWidth="2.5" opacity={1-.78*pulse}/>
        <path d="M58 33V42M54 38L58 42L62 38" stroke={gold} strokeWidth="2"/>
      </>;
    case "rolling":
      return <>
        <path d="M3 40H69" stroke="#7f99a4"/>
        <g transform={shift(20*s,0)+spin(360*s/Math.PI,36,30)}>
          <circle cx="36" cy="30" r="10" fill="#c8e6df" stroke={teal} strokeWidth="2"/>
          <path d="M36 30V20" stroke={teal}/>
          <circle cx="36" cy="20" r="3" fill="#c95545"/>
        </g>
        <path d="M4.6 40C4.6 33 18 20 36 20" stroke={blue} strokeWidth="2"/>
        <path d="M36 20C54 20 67.4 33 67.4 40" stroke={blue} strokeDasharray="2 3"/>
        <path d="M28 9H44M40 5L44 9L40 13" stroke={gold} strokeWidth="2"/>
      </>;
    case "disk":
      return <>
        <circle cx="36" cy="24" r="20" fill="#d8ebe9" stroke={teal}/>
        <path d="M36 24H56" stroke={teal} strokeDasharray="3 3"/>
        <path d="M36 24C51 24 45 40 36 44" stroke={blue} strokeWidth="2.3"/>
        <circle cx="36" cy="24" r="2.7" fill={teal}/>
        <circle cx="36" cy="44" r="3" fill={gold}/>
      </>;
    case "linkage":{
      // Circle intersection for a rigid crank, connecting rod and rocker.
      const crank=-2.2+.58*s,x=15+13.6*Math.cos(crank),y=39+13.6*Math.sin(crank);
      const len=Math.hypot(52-x,39-y);
      const theta=Math.atan2(y-39,x-52)+Math.acos((len*len+320-1394)/(2*len*Math.sqrt(320)));
      const u=52+Math.sqrt(320)*Math.cos(theta),v=39+Math.sqrt(320)*Math.sin(theta);
      return <>
        <path d="M52 39L23 14A38 38 0 0 1 62 2.3Z" fill="#c7e4ef"/>
        <path d="M23 14A38 38 0 0 1 62 2.3" stroke={blue} strokeDasharray="3 3"/>
        <path d="M5 42H62" stroke="#829caa"/>
        <path d={"M15 39L"+x+" "+y} stroke={gold} strokeWidth="4"/>
        <path d={"M"+x+" "+y+"L"+u+" "+v} stroke={blue} strokeWidth="3"/>
        <g transform={spin(theta*360/tau,52,39)}>
          <path d="M52 39H88" stroke={teal} strokeWidth="3"/>
          <path d="M81 39H90" stroke="#365366" strokeWidth="4"/>
        </g>
        {[[15,39],[x,y],[u,v],[52,39]].map(([x,y],i)=><circle key={i} cx={x} cy={y} r="2.5" fill="#fff" stroke="#547888"/>)}
      </>;
    }
    case "windowLab":{
      const theta=.55*Math.sin(a-.75),wall=36+22*Math.tan(theta);
      const sun=wall+10*Math.tan(Math.asin(1.333*Math.sin(theta)));
      return <>
        <path d="M3 13H69V44H3Z" fill="#b2d9ec"/>
        <path d="M11 13H61L36 35Z" fill="#eff9fa"/>
        <path d="M3 13H69" stroke={blue}/>
        <path d="M11 13L36 35L61 13" stroke={teal} strokeDasharray="2 2"/>
        <path d={"M"+sun+" 3L"+wall+" 13L36 35"} stroke={gold} strokeWidth="2"/>
        <circle cx={sun} cy="4" r="3.2" fill="#efb04b"/>
        <path d="M28 36Q36 27 44 36Q36 45 28 36Z" fill="#fff" stroke="#355d79"/>
        <circle cx="36" cy="35" r="2.7" fill={blue}/>
      </>;
    }
    case "expansion":
      return <>
        <path d="M19 29V8A5 5 0 0 1 29 8V29A9 9 0 1 1 19 29Z" fill="#fff" stroke={blue}/>
        <circle cx="24" cy="36" r="5.8" fill="#d86e49"/>
        <path d={"M24 36V"+(14-7*s)} stroke="#d86e49" strokeWidth="3.8"/>
        {[6,10,14,18,22,26].map((y,i)=><path key={y} d={"M33 "+y+"h"+(i%2?5:10)} stroke="#577892"/>)}
        <path d="M52 34V10M47 15L52 10L57 15" stroke={teal} strokeWidth="2.5"/>
      </>;
    case "workshop":
      return <>
        <path d="M5 41H67M10 41L16 29L22 41M47 41L53 29L59 41" stroke="#6f8da0" fill="#dcebf3"/>
        <path d="M16 29L27 10L46 14L53 29" stroke={teal} strokeWidth="3.5"/>
        {[[16,29],[27,10],[46,14],[53,29]].map(([x,y])=><circle key={x} cx={x} cy={y} r="3" fill="#fff" stroke={blue}/>)}
        <path d="M5 22A14 14 0 0 1 13 13M7 12L13 13L12 19" stroke={gold} strokeWidth="2"/>
      </>;
    case "trajectory":
      return <>
        <path d="M5 40H67" stroke="#9baebb"/>
        <path d="M9 39Q36 -21 63 39" stroke={blue} strokeWidth="2" strokeDasharray="3 3"/>
        <circle cx="43" cy="11" r="5" fill={gold}/>
        <path d="M9 39L18 19M13 21L18 19L20 25" stroke={teal} strokeWidth="2"/>
      </>;
    case "motion":
      return <>
        <path d="M4 37H68" stroke="#7897a7"/>
        <rect x="8" y="20" width="18" height="16" rx="2" stroke={teal} fill="#c9e7df"/>
        <rect x="46" y="15" width="18" height="21" rx="2" stroke={blue} fill="#ccdeed"/>
        <path d="M10 11H32M27 6L32 11L27 16" stroke={gold} strokeWidth="2.2"/>
      </>;
    case "electric":
      return <>
        <path d="M32 9H8V38H64V9H39M32 4V14M39 2V16" stroke={blue} strokeWidth="2"/>
        <rect x="24" y="32" width="24" height="12" rx="1" stroke={teal} fill="#d8ebe3"/>
        <path d="M15 29V19M11 23L15 19L19 23" stroke={gold}/>
      </>;
    case "spring":
      return <>
        <path d="M5 4H31M18 4V9L10 12L26 16L10 20L26 24L18 28V32" stroke="#426985" strokeWidth="2"
          transform={"translate(0 4) scale(1 "+(1-.35*Math.sin(a)**2)+") translate(0 -4)"}/>
        <rect x="10" y={32-9.8*Math.sin(a)**2} width="16" height="11" rx="2" fill="#cce8e3" stroke={teal}/>
        <path d="M30 25H68" stroke="#81a1bb" strokeDasharray="2 3"/>
        <path d="M33 25Q42 -6 50 25T67 25" stroke={gold} strokeWidth="2.1"/>
        {trace("M33 25Q42 -6 50 25T67 25",teal,t)}
      </>;
    case "prism":
      return <>
        <path d="M12 40L29 7L47 40Z" fill="#dbeaf5" stroke={blue}/>
        <path d={"M2 "+(26+4*s)+"L21 22L38 "+(23-2*s)} stroke="#718b9b" strokeWidth="2"/>
        {["#ce5546","#df8c37","#69a357","#3887a5","#6d63a7"].map((c,i)=>
          <path key={c} d={"M38 "+(23-2*s)+"L67 "+(27+4*i-4*s)} stroke={c} strokeWidth="1.9"/>)}
      </>;
    case "eclipses":
      return <>
        <circle cx="20" cy="24" r="16" stroke="#dc923b" fill="#ffdb8c"/>
        <path d="M28 10L64 24L28 38" stroke="#93a6b5" strokeDasharray="3 3"/>
        <circle cx="42" cy={24+15*s} r="6.5" fill="#718b9d" stroke="#526d80"/>
        <circle cx="60" cy="24" r="9" fill="#81bdd1" stroke={blue}/>
        <path d="M60 15A9 9 0 0 1 60 33Z" fill="#315677"/>
        <ellipse cx="53" cy="24" rx="1.8" ry="3.8" fill="#34475b" opacity={Math.max(0,1-4*Math.abs(s))}/>
      </>;
    case "triangle":
      return <g transform="translate(9 9) scale(.84)">
        <path d="M9 11H22V24H9Z" fill="#deefe9" stroke={teal}/>
        <path d="M22 24H41V43H22Z" fill="#deefe9" stroke={teal}/>
        <path d="M22 11L35 -8L54 5L41 24Z" fill="#f8ddb2" stroke={gold}/>
        {trace("M22 11H9V24H22V43H41V24L54 5L35 -8L22 11",blue,t)}
        <path d="M22 11V24H41ZM22 20H26V24" stroke="#496d90" fill="#fff"/>
      </g>;
    case "sort":
      return <>
        {[9,19,29,15,25,5].map((h,i)=><rect key={i} x={6+10.5*(i+([0,1,1,-2,0,0][i])*Math.min(1,t*1.4))} y={42-h-(i===3?13*Math.sin(Math.PI*Math.min(1,t*1.4)):0)} width="7" height={h}
          rx="1.5" fill={i===3?gold:i<3?teal:"#a1b6c9"}/>)}
        <path d="M41 21C40 -1 14 -1 14 20M10 15L14 20L18 15" stroke={gold}/>
      </>;
    case "frame":
      return <>
        <path d="M3 20H69V44H3Z" fill="#d8edf7"/>
        <path d="M3 20H69" stroke={blue}/>
        <path d="M9 4L29 20L53 40" stroke={gold} strokeWidth="3.2"/>
        <path d="M29 20L53 30L42 20" stroke={teal} strokeDasharray="3 3"/>
        <path d="M53 40L42 20L22 2" stroke={teal}/>
        {trace("M53 40L42 20L22 2",gold,t)}
      </>;
    case "lever":
      return <>
        <g transform={spin(-18*pulse,50,24)}>
          <path d="M7 23H66" stroke={teal} strokeWidth="4"/>
          <rect x="55" y="7" width="12" height="13" rx="2" fill="#f8deba" stroke={gold}/>
        </g>
        <path d="M50 26L40 42H60Z" fill="#d5e7f7" stroke={blue}/>
        <path d="M10 3V18M6 13L10 18L14 13" transform={shift(2*pulse,12*pulse)} stroke={blue} strokeWidth="2.2"/>
        <circle cx="50" cy="24" r="3" fill="#315777"/>
      </>;
    case "pulley":
      return <>
        <path d="M13 4H34" stroke="#466b81" strokeWidth="2.4"/>
        <g transform={shift(0,-5*pulse)}>
          <path d="M36 22V35" stroke="#466b81" strokeWidth="2.4"/>
          <circle cx="36" cy="21" r="11" fill="#d4e5ef" stroke={blue}/>
          <path d="M36 21H46" stroke={blue} transform={spin(-5*pulse*360/(tau*13),36,21)}/>
          <circle cx="36" cy="21" r="2.7" fill={blue}/>
          <rect x="28" y="35" width="16" height="10" rx="1.5" fill="#f8deba" stroke={gold}/>
        </g>
        <path d={"M23 4V"+(21-5*pulse)+"a13 13 0 0 0 26 0V"+(14-10*pulse)+"m-4 5 4-5 4 5"} stroke={teal} strokeWidth="2"/>
      </>;
    case "hydraul":
      return <>
        <path d={"M8 "+(22+8*pulse)+"V41H64V"+(14-8*pulse*12/26)+"H38V32H20V"+(22+8*pulse)+"Z"} stroke={blue} fill="#c7e0f3"/>
        <path d={"M7 "+(22+8*pulse)+"H21M37 "+(14-8*pulse*12/26)+"H65"} stroke={teal} strokeWidth="3.6"/>
        <path d="M14 5V17M10 13L14 17L18 13" transform={shift(0,8*pulse)} stroke={gold} strokeWidth="2"/>
        <path d="M51 13V2M47 6L51 2L55 6" stroke={gold} strokeWidth="2"/>
      </>;
    case "star":
      return <>
        <path d="M6 6H45M6 17H45M6 41H45" stroke={blue} strokeWidth="2.2"/>
        <circle cx="21" cy={t<.24?6:17} r="3" fill={teal}/>
        <path d="M21 8V17M17 13L21 17L25 13" stroke={teal} strokeWidth="2"/>
        <path d="M30 12Q33 5 36 12T42 12T48 12T54 12T60 12L67 12M63 8L67 12L63 16" stroke="#ca5942"/>
        {trace("M30 12Q33 5 36 12T42 12T48 12T54 12T60 12L67 12",gold,Math.max(0,(t-.24)/.76))}
      </>;
    case "histogram":
      return [0,1,2].map(i=><g key={i} transform={"translate("+(5+22*i)+" 8)"}>
        <path d="M0 32V0H18V32Z" stroke={i===1?gold:teal} fill={i===1?"#eac788":"#dfefea"}/>
        {i===1?<path d={"M0 0L"+(9+9*Math.cos(a))+" "+(5*pulse)+"v32L0 32Z"} fill="#fff7e6" stroke={gold}/>:<circle cx="13" cy="17" r="1.7" fill={teal}/>}
      </g>);
    case "mountains":
      return <>
        <path d="M3 42L39 11L69 42Z" fill="#cee4dd" stroke={teal}/>
        <path d="M39 11L69 42H46Z" fill="#e5bf92"/>
        <path d="M6 17C28 18 33 -9 53 16L62 27M55 26L62 27L62 20" stroke={blue} strokeWidth="2"/>
        {trace("M6 17C28 18 33 -9 53 16L62 27",gold,t)}
        <path d="M10 22L8 27M17 20L15 25M24 17L22 22" stroke={blue} transform={shift(-3*(5*t%1),4*(5*t%1))}/>
      </>;
    case "string":
      return <>
        <path d="M4 24H68" stroke="#a7bcbc"/>
        <path d={"M4 24Q20 "+(24-34*Math.cos(2*a))+" 36 24T68 24"} stroke={teal} strokeWidth="2.3"/>
        <path d="M4 24Q20 58 36 24T68 24" stroke={blue} strokeDasharray="3 3"/>
        {[4,36,68].map(x=><circle key={x} cx={x} cy="24" r="3.3" fill={gold}/>)}
      </>;
    case "lamps":
      return <>
        <path d="M33 39H6V13H13M31 13H66V39H39M33 32V46M39 35V43" stroke={teal} strokeWidth="2.1"/>
        {[22,50].map(x=><g key={x} transform={shift(x,13+(x===22?14*pulse:0))}>
          <circle r="9" fill={pulse<.12?"#ffe6a5":"#f6f7f8"} stroke={gold}/>
          <path d="M-6 -6L6 6M-6 6L6 -6" stroke={gold}/>
        </g>)}
      </>;
    case "diffusion":
      return <>
        <path d="M9 6V41H63V6M9 12H63" stroke="#75a3b5"/>
        {Array.from({length:34},(_,i)=><circle key={i} cx={36+Math.sin(i*13)*Math.min(22,4+i*.65)}
          cy={25+Math.cos(i*1.81)*Math.min(12,5+i*.46)} r="1.25" fill={blue} opacity=".7"/>)}
        <path d="M32 15L38 16L36 23L43 20L46 24L50 21" stroke={gold}/>
        {trace("M32 15L38 16L36 23L43 20L46 24L50 21",gold,t)}
      </>;
    case "incline":{
      const angle=Math.atan(.5)-.23*pulse,normal=21*Math.cos(angle),friction=21*Math.sin(angle);
      const h=41-28*Math.tan(angle),x=32-6*Math.sin(angle),y=h-6*Math.cos(angle);
      return <>
        <path d={"M4 41L66 "+(41-62*Math.tan(angle))+"V41Z"} fill="#e5f1fb" stroke="#7695a7"/>
        <path d={"M14 "+(41-10*Math.tan(angle))+"Q16 39 16 41"} stroke="#537285"/>
        <g transform={shift(32,h)+spin(-angle*360/tau,0,0)}>
          <rect x="-8" y="-12" width="16" height="12" rx="1.4" fill="#cce9e3" stroke={teal}/>
          <path d={"M0 -6v-"+normal+"m-3 4 3-4 3 4"} stroke={blue}/>
          <path d={"M0 -6h"+friction+"m-3-2.5 3 2.5-3 2.5"} stroke={teal}/>
        </g>
        <path d={"M"+x+" "+y+"v21m-3-4 3 4 3-4"} stroke={gold}/>
      </>;
    }
    case "charges":
      return <>
        <path d="M36 2V46M2 24H70" stroke="#9ab2ba" strokeWidth="1" strokeDasharray="2 3"/>
        <path d="M16 24C17 -4 55 -4 56 24C55 52 17 52 16 24ZM16 24Q36 2 56 24Q36 46 16 24Z" stroke={teal} strokeWidth="1.35"/>
        <path d="M22 24H50M34 21L38 24L34 27" stroke={teal}/>
        <circle cx="16" cy="24" r="7" fill="#c45a3c"/>
        <circle cx="56" cy="24" r="7" fill={blue}/>
        <path d="M12 24H20M16 20V28M52 24H60" stroke="white"/>
        <g transform={shift(0,17*s)}>
          <path d={"M36 24h"+(12/(1+.72*s*s)**1.5)+"m-3-2.4 3 2.4-3 2.4"} stroke={gold}/>
          <circle cx="36" cy="24" r="2.5" fill="white" stroke={gold}/>
        </g>
      </>;
    case "monotonic":{
      const x=-1+2.6*pulse,y=24-7*(x**3-3*x),slope=-1.5*(x*x-1);
      const dx=12/Math.hypot(1,slope);
      return <>
        <path d="M3 24H69M36 3V45" stroke="#8eaaa6" strokeWidth="1.2"/>
        <path d="M22 10V24M50 38V24" stroke="#9ca9a5" strokeDasharray="2 3"/>
        <path d="M8 38C26.667 -46 45.333 94 64 10" stroke={teal} strokeWidth="2.2"/>
        <path d="M11 10H33M39 38H61" stroke={gold}/>
        <circle cx="22" cy="10" r="2.6" fill={gold}/>
        <circle cx="50" cy="38" r="2.6" fill={gold}/>
        <g transform={shift(36+14*x,y)}>
          <path d={"M"+(-dx)+" "+(-slope*dx)+"L"+dx+" "+slope*dx} stroke={blue} strokeWidth="2.4"/>
          <circle r="3.3" fill={blue}/>
        </g>
      </>;
    }
    case "seasons":{
      const x=27*Math.cos(a),y=15*Math.sin(a);
      return <>
        <ellipse cx="36" cy="24" rx="29" ry="17" stroke="#90a9b0" strokeDasharray="2 3"/>
        <circle cx="36" cy="24" r="8" fill="#f4c676" stroke="#d68a34"/>
        <g transform={shift(36+x,24+y)}>
          <circle r="6.5" fill="#94cce9" stroke={blue}/>
          <path d="M0 -6.5A6.5 6.5 0 0 1 0 6.5Z" fill={blue} transform={spin(Math.atan2(y,x)*360/tau,0,0)}/>
          <path d="M-3.4 8L3.4 -8" stroke="#375a65" strokeWidth="1.2"/>
        </g>
      </>;
    }
    case "polarized":
      return <>
        <circle cx="20" cy="24" r="15" fill="#f0f7f8" stroke={blue}/>
        <circle cx="52" cy="24" r="15" fill="#f0f7f8" stroke={teal}/>
        <path d="M20 12V36" stroke={blue} strokeWidth="2"/>
        <path d="M40 24H64" transform={spin(180*t,52,24)} stroke={blue} strokeWidth="2"/>
        {["#cc5875","#e6a541","#189780","#6880bc"].map((c,i)=>
          <path key={c} d={"M"+(24+i*5)+" 34l12 -20"} stroke={c} opacity={.62+.38*Math.cos(a+i*.4)} strokeWidth="4"/>)}
      </>;
    case "light":
      return <>
        <rect x="2" y="20" width="11" height="8" rx="2" fill="#b4cbdd" stroke={blue}/>
        <path d="M14 24L24 16M14 24L24 32" stroke={teal}/>
        <path d="M24 5V13M24 19V29M24 35V43" stroke="#58717b" strokeWidth="3"/>
        {[0,8,16,24,32].map(r=><path key={r} d={"M28 7Q"+(28+r+8*(6*t%1))+" 24 28 41"} stroke={teal} opacity={1-r/40-(6*t%1)/5}/>)}
        {[6,12,18,24,30,36,42].map((y,i)=><path key={y} d={"M56 "+y+"h12"} stroke={teal} opacity={.22+.78*Math.min(1,t*1.5)*(1-.12*Math.abs(i-3))} strokeWidth="3"/>)}
      </>;
    case "transformer":
      return <>
        <path d="M16 6v30h19V22h18M54 6v36" stroke={teal}/>
        <path d="M31 22h8l-3-3m3 3-3 3" stroke={blue}/>
        {[5,19,33].map((y,i)=><rect key={y} x="42" y={y} width="24" height="9" rx="2.5" stroke={i===1?blue:teal} fill={i===1?"#e8efff":"#e4f4ef"}/>)}
        {[7,21].map(y=><rect key={y} x="4" y={y} width="24" height="9" rx="2.5" stroke={y===7?teal:gold} fill={y===7?"#e4f4ef":"#ffefd9"}/>)}
        <circle cx="16" cy="36" r="2.5" fill={teal}/>
        {trace("M16 6v30h19V22h18",gold,t)}
      </>;
    case "mitosis":
    case "meiosis":
    case "compare":
      return <>
        <ellipse cx="36" cy="24" rx="30" ry="20" fill="#f4faf6" stroke="#87b2a6"/>
        {[-1,1].map(sign=>{
          const x=36+sign*(9+8*t),pole=36+sign*26;
          const split=id==="mitosis"||id==="compare"&&sign===1;
          return <g key={sign}>
            <path d={"M"+pole+" 24L"+x+" 17M"+pole+" 24L"+x+" 31"} stroke="#a3c4b6" strokeWidth="1.1"/>
            <path transform={shift(x,0)+"scale("+sign+" 1)"} stroke={sign<0?blue:gold} strokeWidth="3.3"
              d={split?"M-4 11L3 17L-4 23M-4 25L3 31L-4 37":"M3 12L-4 23M-4 12L3 23M3 26L-4 36M-4 26L3 36"}/>
          </g>;
        })}
      </>;
    case "lens":{
      const u=26+3*s,v=13*u/(u-13),y=24+14*v/u;
      return <>
        <path d="M3 24H69" stroke="#a0b5bf" />
        <path d="M36 2Q26 24 36 46Q46 24 36 2Z" fill="#cde5f7" stroke={blue}/>
        <path d={"M"+(36-u)+" 10H36L"+(36+v)+" "+y+"Z"} stroke={gold}/>
        <path d="M10 24V10M7 14L10 10L13 14" stroke={teal} strokeWidth="2.6" transform={shift(26-u,0)}/>
        <path d={"M"+(36+v)+" 24V"+y+"m-3-4 3 4 3-4"} stroke={blue} strokeWidth="2.6"/>
      </>;
    }
    case "cell":
    case "osmosis":
      return <>
        <rect x="6" y="5" width="60" height="38" rx="11" stroke={teal} fill="#eff7eb" strokeWidth="2.2"/>
        <g transform={id==="osmosis"?"translate(36 24) scale("+(1+.25*s)+") translate(-36 -24)":undefined}>
        <rect x={id==="cell"?10:16} y={id==="cell"?9:13} width={id==="cell"?52:40} height={id==="cell"?30:22} rx="9" stroke="#b58253" fill="#fff8df"/>
        <ellipse cx="33" cy="24" rx="12" ry="8" fill="#d1e8f7" stroke={blue}/>
        <circle cx="49" cy="27" r="4.2" fill="#afa0bf" stroke="#75638a"/>
        </g>
        {id==="cell"&&<circle cx="49" cy="27" r={6+4*pulse} stroke={gold} opacity={.18+.8*pulse}/>}
      </>;
    case "wave":
      return [24,48].map((x,i)=><g key={x} stroke={i?teal:blue}>
        {[0,7,14].map(r=><circle key={r} cx={x} cy="24" r={r+7*(5*t%1)} opacity={1-(r+7*(5*t%1))/21}/>)}
        <circle cx={x} cy="24" r="2" fill={i?teal:blue}/>
      </g>);
    case "leaf":
      return <>
        <path d="M18 35C8 14 34 9 54 6Q54 43 18 35Z" fill="#d7ecce" stroke="#5a9661"/>
        <path d="M10 43L46 14M24 31L24 21M32 25L32 16M32 25L43 25M23 32L34 32" stroke={teal}/>
        <path d="M7 10H21M17 6L21 10L17 14M49 37H65M61 33L65 37L61 41" stroke={blue} transform={shift(4*s,0)}/>
        <circle cx="10" cy="7" r={3+pulse} fill={gold} opacity={pulse}/>
      </>;
    case "dice":{
      const left=[3,2,6,5,4][Math.min(4,Math.floor(5*t))];
      const dots=[null,null,[0,8],[0,4,8],[0,2,6,8],[0,2,4,6,8],[0,2,3,5,6,8]];
      return [0,1].map(i=><g key={i} transform={i?"translate(45 27) rotate(13)":"translate(23 20) rotate(-14)"}>
        <rect x="-14" y="-14" width="28" height="28" rx="6" fill="white" stroke={i?blue:teal}/>
        {dots[i?8-left:left].map(k=><circle key={k} cx={6*(k%3-1)} cy={6*(Math.floor(k/3)-1)} r="2.4" stroke="none" fill={i?blue:teal}/>)}
      </g>);
    }
    case "gas":{
      const v=51-34*pulse;
      return <>
        <path d="M9 4V42H66" stroke={blue}/>
        <polyline points={Array.from({length:42},(_,i)=>[23+i,42-480/(14+i)]).join(" ")} stroke={teal}/>
        <path d={"M9 "+(42-480/v)+"H"+(9+v)+"V42"} stroke="#91a4ad" strokeDasharray="2 3"/>
        <circle cx={9+v} cy={42-480/v} r="3" fill={gold}/>
      </>;
    }
    case "permutation":
      return <>
        <path d="M9 24L32 12L58 6M9 24L32 36L58 40M32 12L58 22" stroke="#729594"/>
        {[[9,24],[32,12],[32,36],[58,6],[58,22],[58,40]].map(([x,y],i)=><circle key={y} cx={x} cy={y} r={i?4:5} stroke="none" fill={i<3?teal:gold}/>)}
        {trace("M9 24L32 12L58 6L32 12L58 22L32 12L9 24L32 36L58 40",blue,t)}
      </>;
    case "ecology":
      return ["M16 33H56L63 42H9Z","M25 20H47L53 28H19Z","M36 4L44 15H28Z"].map((d,i)=>
        <path key={d} d={d} stroke={teal} fill={teal} fillOpacity={.18+.65*Math.max(0,1-Math.abs(2*t-i))}/>);
    case "mirror":
      return <>
        <path d="M36 4V44" stroke={blue} strokeWidth="3"/>
        <path d="M11 35V12M7 18L11 12L15 18" transform={shift(12*pulse,0)} stroke={teal} strokeWidth="2.5"/>
        <path d={"M"+(11+12*pulse)+" 12L36 27L"+(11+12*pulse)+" 42"} stroke={gold}/>
        <path d={"M36 27L"+(61-12*pulse)+" 12V35"} stroke={blue} strokeDasharray="3 3"/>
      </>;
    case "pendulum":
      return <>
        <path d="M8 5H64" stroke="#55738d"/>
        {[15,33.75].map((len,i)=><g key={len} transform={shift(i?49:20,5)+spin(18*Math.cos((i?2:3)*a),0,0)}>
          <path d={"M0 0V"+len} stroke="#55738d"/>
          <circle cy={len} r="5" fill={i?teal:blue}/>
        </g>)}
      </>;
    case "statistics":
      return <>
        <path d="M6 42H66" stroke="#8ea7aa"/>
        {[8+6*s,15,26,26,33].map((h,i)=><path key={i} d={"M"+(13+11*i)+" 38v-"+h} stroke={i===2?gold:teal} strokeWidth="7"/>)}
        <path d={"M6 "+(38-(108+6*s)/5)+"H66"} stroke={blue} strokeDasharray="3 2"/>
      </>;
    case "lunar":
      return <>
        <circle cx="36" cy="24" r="20" fill="#365a78" stroke="none"/>
        <path d={"M36 4a20 20 0 0 "+(Math.sin(a+1)>0?1:0)+" 0 40a"+
          Math.abs(20*Math.cos(a+1))+" 20 0 0 "+(Math.sin(2*(a+1))<0?1:0)+" 0-40"} fill="#fff0be" stroke="none"/>
      </>;
  }
}
