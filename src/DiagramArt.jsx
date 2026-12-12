import React from "react";

export default function DiagramArt({ id }) {
  const drawing=plate(id);
  if (!drawing) return null;
  return <svg className="diagram-art" aria-hidden="true" viewBox="0 0 72 48" strokeWidth="1.65"
    fill="none" strokeLinecap="round" strokeLinejoin="round">{drawing}</svg>;
}

function plate(id) {
  const blue = "#3873a9", gold = "#c07532", teal = "#147e6f";
  switch (id) {
    case "slice":
      return <>
        <path d="M16 14L36 3.5L56 14V34L36 44.5L16 34Z" stroke="#7293a4" fill="#eef6fa"/>
        <path d="M36 3.5V23.5L16 34M36 23.5L56 34" stroke="#91aaba" strokeDasharray="2.6 2.6"/>
        <path d="M26 8.75H46L56 24L46 39.25H26L16 24Z" fill="#7ccdb9" fillOpacity=".56" stroke={teal}/>
        <path d="M16 14L36 24.5L56 14M36 24.5V44.5" stroke={blue} strokeWidth="1.45"/>
        {[[26,8.75],[46,8.75],[56,24],[46,39.25],[26,39.25],[16,24]].map(([x,y],i)=>
          <circle key={i} cx={x} cy={y} r={i===2?2.8:1.95} fill={i===2?gold:teal}/>)}
      </>;
    case "pivot":
      return <>
        <path d="M30 4H54M42 4V31" stroke="#536f7e" strokeWidth="2.3"/>
        <path d="M42 4L4.85 12" stroke="#87a7b7" strokeDasharray="3 3"/>
        <circle cx="4.85" cy="12" r="3" fill="#9fbfd4"/>
        <path d="M4.85 12A38 38 0 0 0 42 42A11 11 0 0 0 51.53 36.5" stroke={teal} strokeWidth="2.2"/>
        <path d="M51.53 36.5A11 11 0 1 0 31 31" stroke="#69ab9f" strokeDasharray="2 3"/>
        <path d="M42 31L51.53 36.5" stroke="#48748c" strokeWidth="2"/>
        <circle cx="42" cy="31" r="2.6" fill="#fff" stroke="#486474"/>
        <circle cx="51.53" cy="36.5" r="4.55" fill={gold}/>
        <path d="M56 29L63 17M57.5 19L63 17L64 23" stroke={blue} strokeWidth="2"/>
      </>;
    case "liquid":
      return <>
        <path d="M12 23V25C12 52 60 52 60 25V11H48V25C48 39 24 39 24 25V23Z" fill="#9dcfed"/>
        <path d="M12 7H24V23H12Z" fill="#f8cf79"/>
        <path d="M12 7H24M12 23H24" stroke={gold}/>
        <path d="M48 11H60" stroke={blue}/>
        <path d="M12 4V25C12 52 60 52 60 25V4M24 4V25C24 39 48 39 48 25V4" stroke="#517087"/>
        <path d="M24 23H60" stroke={teal} strokeDasharray="2.6 2.6"/>
        {[18,54].map(x=><circle key={x} cx={x} cy="23" r="2.3" fill={teal}/>)}
      </>;
    case "manometer":
      return <>
        <path d="M12 13V9Q12 5 16 5H25Q30 5 30 10V13" stroke={teal} strokeWidth="2.5"/>
        <ellipse cx="12" cy="22" rx="7.8" ry="10.5" fill="#b3dfd4" stroke={teal}/>
        <path d="M8 20Q8 16 11 15" stroke="#fff" strokeWidth="2.3"/>
        <path d="M25 27C25 50 63 50 63 27V12H53V27C53 37 35 37 35 27Z" fill="#99cdea"/>
        <path d="M25 27H35M53 12H63" stroke={blue} strokeWidth="2"/>
        <path d="M25 12H35V27C35 37 53 37 53 27V5M25 12V27C25 50 63 50 63 27V5" stroke="#526f83"/>
        <path d="M44 12V27M41 15L44 12L47 15M41 24L44 27L47 24" stroke={gold} strokeWidth="1.7"/>
      </>;
    case "freeSurface":
      return <>
        <path d="M12 11L48 23V32H12Z" fill="#a5d7ed"/>
        <path d="M12 11L48 23" stroke={blue} strokeWidth="2"/>
        <path d="M12 6V32H48V6" stroke="#516f7c" strokeWidth="2"/>
        <path d="M6 34H54" stroke={teal} strokeWidth="4"/>
        <path d="M3 45H64" stroke="#91a5b3" strokeWidth="1.25"/>
        {[16,44].map(x=><circle key={x} cx={x} cy="40" r="4" fill="#fff" stroke="#426777" strokeWidth="2"/>)}
        <path d="M54 16H68M63 11L68 16L63 21" stroke={gold} strokeWidth="2.3"/>
      </>;
    case "rollingRace":
      return <>
        <path d="M4 14L68 29M4 30L68 45" stroke="#718e9c" strokeWidth="2"/>
        {[[30,13.4,blue,"#f7fbfd"],[39,31.5,teal,"#98d4c5"]].map(([x,y,stroke,fill],i)=>
          <g key={x} transform={"translate("+x+" "+y+")"}>
            <circle r="6.7" stroke={stroke} fill={fill} strokeWidth={i?1.7:2.5}/>
            <path d={i?"M0 0L4 -4.9":"M0 0L-3.6 -5.4"} stroke={stroke}/>
            <circle r="1.4" fill={stroke}/>
          </g>)}
        <path d="M43 10L60 14M56 9L60 14L54 17" stroke={gold} strokeWidth="2"/>
      </>;
    case "opticalBench":
      return <>
        <path d="M3 24H69" stroke="#809fae" strokeDasharray="3 3" strokeWidth="1.2"/>
        {[18,42].map(x=><ellipse key={x} cx={x} cy="24" rx="4" ry="20" stroke={blue} fill="#c8e5f5"/>)}
        <path d="M3 9H18L42 18L69 36M3 39H18L42 30L69 12" stroke={gold} strokeWidth="1.8"/>
        <path d="M31 7H38M34 4L31 7L34 10M46 7H53M50 4L53 7L50 10" stroke={teal}/>
        <circle cx="51" cy="24" r="2.7" fill={teal}/>
      </>;
    case "aperture":
      return <>
        <path d="M4 24H68" stroke="#9db0ba" strokeWidth="1.15" strokeDasharray="3 3"/>
        <ellipse cx="36" cy="24" rx="4.5" ry="20" fill="#d0eaf4" stroke={blue}/>
        <path d="M9 12L36 12" stroke={gold} strokeDasharray="2 3"/>
        <rect x="30" y="3" width="12" height="21" rx="2" fill="#426079"/>
        <path d="M9 12L36 30L63 36M9 12L36 36H63" stroke={gold}/>
        <path d="M9 33V12M5 17L9 12L13 17" stroke={teal} strokeWidth="2.65"/>
        <path d="M63 15V36M59 31L63 36L67 31" stroke="#71ab9e" strokeWidth="2.65"/>
      </>;
    case "integral":
      return <>
        {[8.6,-6.5,-14,-14,-6.5,8.6].map((h,i)=><rect key={i} x={6+i*10} y={24-Math.max(h,0)} width="10" height={Math.abs(h)}
          stroke={h>0?"#70ad9e":"#cc8b41"} fill={h>0?"#b6e6da":"#f8dbb4"}/>)}
        <path d="M2 24H70M36 4V44" stroke="#8098aa" strokeWidth="1.1"/>
        <path d="M6 5Q36 73 66 5" stroke={teal} strokeWidth="2.2"/>
      </>;
    case "bounces":
      return <>
        <path d="M3 42H70" stroke="#93abaa"/>
        <path d="M7 5V42Q19.5 -5.36 32 42Q42 11.68 52 42Q60 22.6 68 42" stroke={blue} strokeWidth="2"/>
        <circle cx="7" cy="5" r="3.5" fill={teal}/>
        <circle cx="19.5" cy="18.32" r="3.5" fill={gold}/>
        <circle cx="42" cy="26.84" r="3.5" fill={gold}/>
        <circle cx="60" cy="32.3" r="3.5" fill={gold}/>
      </>;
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
    case "angle":
      return <>
        <circle cx="36" cy="24" r="20" stroke="#75a2bb" fill="#e2edf6"/>
        <path d="M8 24H64M36 2V46" stroke="#93abaa" strokeWidth="1.15"/>
        <path d="M36 8H48V24" stroke="#427f88" strokeDasharray="2 3"/>
        <path d="M36 24L48 8M43 24A7 7 0 0 0 40.2 18.4" stroke="#354f61"/>
        <path d="M36 24V8" stroke={teal} strokeWidth="2.7"/>
        <path d="M36 24H48" stroke={blue} strokeWidth="2.7"/>
        <circle cx="48" cy="8" r="3" fill={gold}/>
      </>;
    case "sampling":
      return <>
        {[2,6,15,26,32,26,15,6,2].map((h,i)=><rect key={i} x={5+i*7} y={42-h} width="6" height={h} rx="1" fill={i===4?teal:"#8bc9bc"}/>)}
        <path d="M3 42H69" stroke="#7597a8"/>
        <path d="M4 40C22 38 22 6 36 6S50 38 68 40" stroke={blue} strokeWidth="2"/>
        <circle cx="36" cy="6" r="2.4" fill={gold}/>
      </>;
    case "drive":
      return <>
        <circle cx="21" cy="24" r="15" fill="#cae7df" stroke={teal}/>
        <circle cx="56" cy="24" r="8" fill="#c6dfef" stroke={blue}/>
        <path d="M24.4 7.35L57.8 15.18A9 9 0 0 1 57.8 32.82L24.4 40.65A17 17 0 1 1 24.4 7.35Z"
          stroke="#537784" strokeDasharray="2 2.1" strokeWidth="2"/>
        <path d="M21 24L34 10M30 10H38" stroke={gold} strokeWidth="3"/>
        <path d="M45 7L55 9M52 5L55 9L51 12" stroke={blue}/>
        {[21,56].map(x=><circle key={x} cx={x} cy="24" r="2.6" fill="#395a68"/>)}
      </>;
    case "gear":
      return <>
        {[[24,18,36,teal,"#cde9e0"],[48,6,12,blue,"#d3e7f3"]].map(([x,r,n,stroke,fill])=><g key={x} stroke={stroke}>
          <circle cx={x} cy="24" r={r-1} fill={fill}/>
          <circle cx={x} cy="24" r={r} pathLength={2*n} strokeWidth="2.8" strokeDasharray="1 1" strokeLinecap="butt" strokeDashoffset={x===24 ? .5 : -.5}/>
          <circle cx={x} cy="24" r="2" fill="#fff"/>
        </g>)}
        <path d="M13 24A11 11 0 0 1 35 24M30 20L35 24L38 19M59 24A11 11 0 0 0 48 13M52 9L48 13L52 17" stroke={gold} strokeWidth="2"/>
      </>;
    case "doppler":
      return <>
        {[1,2,3,4].map(k=><circle key={k} cx={41-k*2.9} cy="24" r={5.2*k} stroke={blue} opacity={1-k*.105}/>)}
        <circle cx="41" cy="24" r="3.8" fill={gold}/>
        <path d="M55 24H68M63 19L68 24L63 29" stroke={teal} strokeWidth="2.35"/>
      </>;
    case "flux":
      return <>
        <path d="M38 28V38H62V28" stroke="#597987"/>
        <circle cx="50" cy="38" r="7.2" fill="#fff" stroke={teal}/>
        <path d="M50 41L46.5 35" stroke={teal} strokeWidth="2"/>
        {[38,44,50,56,62].map(x=><ellipse key={x} cx={x} cy="18" rx="4" ry="10.5" stroke={gold}/>)}
        <path d="M4 13H16V23H4Z" fill={blue}/>
        <path d="M16 13H28V23H16Z" fill="#cf674f"/>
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
    case "projection":
      return <>
        <path d="M4 42H68M10 42V7" stroke="#648394" strokeWidth="2"/>
        <path d="M10 7L64 42H10Z" fill="#ffdfa0" opacity=".55"/>
        <path d="M10 7L64 42" stroke={gold}/>
        <circle cx="10" cy="7" r="4.3" fill="#eeb355"/>
        <path d="M37 42H64" stroke="#405d70" strokeWidth="3"/>
        <circle cx="37" cy="27" r="2.7" fill={teal}/>
        <path d="M37 31V36L34 41M37 36L40 41M33 35L37 31L41 35" stroke={teal} strokeWidth="2.3"/>
      </>;
    case "pinhole":
      return <>
        <path d="M36 4V21M36 27V44M65 4V44" stroke="#516e80" strokeWidth="2.5"/>
        <path d="M9 8L63 40M9 40L63 8" stroke={gold}/>
        <path d="M9 40V8M5 14L9 8L13 14" stroke={teal} strokeWidth="2.8"/>
        <path d="M63 8V40M59 34L63 40L67 34" stroke={blue} strokeWidth="2.8"/>
      </>;
    case "fluids":
      return <>
        <path d="M7 17H20V32H39V17H65V42H7Z" fill="#9bceeb"/>
        <path d="M7 5V42H65V5M20 5V32H39V5" stroke="#527789" strokeWidth="2"/>
        <path d="M7 17H20M39 17H65" stroke={blue} strokeWidth="2"/>
        <path d="M20 17H39" stroke={teal} strokeDasharray="2 3"/>
      </>;
    case "sound":
      return <>
        <path d="M4 24Q10 7 16 24T28 24M33 11Q38 24 33 37" stroke={teal} strokeWidth="2.5"/>
        <path d="M36 23L43 16L48 24" stroke={gold} strokeWidth="3.8"/>
        <path d="M48 24a10 10 0 1 1 7 11a7.8 7.8 0 1 1 10-9a5.3 5.3 0 1 1-5-4a3 3 0 0 1 1 6" stroke={blue} strokeWidth="2.2"/>
      </>;
    case "airWave":
      return <>
        {Array.from({length:21},(_,i)=><path key={i} d={"M"+(5+3*i-1.85*Math.sin(i*.65))+" 10v27"} stroke={i===9?gold:teal} strokeWidth={i===9?3:1.4} strokeDasharray="1 3"/>)}
        <path d="M21 4h29l-4 -3M30 43H43M32 41l-2 2 2 2M41 41l2 2 -2 2" stroke={blue}/>
      </>;
    case "microphone":
      return <>
        <rect x="24" y="3" width="23" height="29" rx="11" stroke={teal} fill="#d8f0e8" strokeWidth="2.5"/>
        <path d="M19 19q0 18 17 18t16-18M36 37v7m-10 0h20M25 13h7M25 20h7M40 13h7M40 20h7" stroke={blue} strokeWidth="2.3"/>
        <path d="M5 19v6m5-12v17m50-17v17m5-11v6" stroke={gold} strokeWidth="2.3"/>
      </>;
    case "speaker":
      return <>
        <path d="M8 16h10L36 5v38L18 32H8Z" fill="#c8eade" stroke={teal} strokeWidth="2.2"/>
        <path d="M18 17v14" stroke={teal}/>
        {[43,50,57].map((x,i)=><path key={x} d={"M"+x+" "+(16-4*i)+"q"+(10+3*i)+" "+(8+4*i)+" 0 "+(16+8*i)} stroke={blue} strokeWidth="2.4"/>)}
      </>;
    case "siphon":
      return <>
        <path d="M6 18H38V37H6Z" fill="#b1d9ed"/>
        <path d="M6 11V37H38V11" stroke="#56778d" strokeWidth="2"/>
        <path d="M20 30V16C20 1 51 1 51 16V36" stroke={blue} strokeWidth="5"/>
        <path d="M20 30V16C20 1 51 1 51 16V36" stroke="#b6dfed" strokeWidth="1.5"/>
        <path d="M60 21V35M56 31L60 35L64 31" stroke={teal} strokeWidth="2"/>
        <circle cx="51" cy="43" r="2.6" fill={blue}/>
      </>;
    case "locks":
      return <>
        <path d="M4 33H19V25H53V12H68V43H4Z" fill="#b4d9ee"/>
        <path d="M4 33H19M19 25H53M53 12H68" stroke={blue}/>
        <path d="M19 5V43M53 5V43" stroke="#617f91" strokeWidth="3"/>
        <path d="M24 20H48L44 26H28Z" stroke={teal} fill="#91ccbd"/>
        <path d="M29 20V14H39V20" stroke={teal}/>
        <path d="M36 40V31M32 35L36 31L40 35" stroke={gold} strokeWidth="2"/>
      </>;
    case "referenceFrames":
      return <>
        <rect x="13" y="6" width="34" height="37" rx="2" stroke="#62859a" fill="#e1eff4"/>
        <path d="M30 2V6M22 40H38" stroke="#517085" strokeWidth="3"/>
        <circle cx="30" cy="15" r="4" fill={teal}/>
        <path d="M30 21V30M24 27L30 21L36 27M26 37L30 29L34 37" stroke={teal} strokeWidth="3.2"/>
        <path d="M58 29V6M53 11L58 6L63 11" stroke={blue} strokeWidth="2.5"/>
        <path d="M58 33V42M54 38L58 42L62 38" stroke={gold} strokeWidth="2"/>
      </>;
    case "rolling":
      return <>
        <path d="M3 40H69" stroke="#7f99a4"/>
        <circle cx="36" cy="30" r="10" fill="#c8e6df" stroke={teal} strokeWidth="2"/>
        <path d="M36 30V20" stroke={teal}/>
        <path d="M4.6 40C4.6 33 18 20 36 20" stroke={blue} strokeWidth="2"/>
        <path d="M36 20C54 20 67.4 33 67.4 40" stroke={blue} strokeDasharray="2 3"/>
        <circle cx="36" cy="20" r="3" fill="#c95545"/>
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
    case "linkage":
      return <>
        <path d="M52 39L23 14A38 38 0 0 1 62 2.3Z" fill="#c7e4ef"/>
        <path d="M23 14A38 38 0 0 1 62 2.3" stroke={blue} strokeDasharray="3 3"/>
        <path d="M5 42H62" stroke="#829caa"/>
        <path d="M15 39L7 28" stroke={gold} strokeWidth="4"/>
        <path d="M7 28L44 23" stroke={blue} strokeWidth="3"/>
        <path d="M52 39L36 7" stroke={teal} strokeWidth="3"/>
        <path d="M39 13L34 4" stroke="#365366" strokeWidth="4"/>
        {[[15,39],[7,28],[44,23],[52,39]].map(([x,y])=><circle key={x} cx={x} cy={y} r="2.5" fill="#fff" stroke="#547888"/>)}
      </>;
    case "windowLab":
      return <>
        <path d="M3 13H69V44H3Z" fill="#b2d9ec"/>
        <path d="M11 13H61L36 35Z" fill="#eff9fa"/>
        <path d="M3 13H69" stroke={blue}/>
        <path d="M11 13L36 35L61 13" stroke={teal} strokeDasharray="2 2"/>
        <path d="M17 3L27 13L36 35" stroke={gold} strokeWidth="2"/>
        <circle cx="17" cy="4" r="3.2" fill="#efb04b"/>
        <path d="M28 36Q36 27 44 36Q36 45 28 36Z" fill="#fff" stroke="#355d79"/>
        <circle cx="36" cy="35" r="2.7" fill={blue}/>
      </>;
    case "expansion":
      return <>
        <path d="M19 29V8A5 5 0 0 1 29 8V29A9 9 0 1 1 19 29Z" fill="#fff" stroke={blue}/>
        <circle cx="24" cy="36" r="5.8" fill="#d86e49"/>
        <path d="M24 36V14" stroke="#d86e49" strokeWidth="3.8"/>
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
        <path d="M5 4H31M18 4V9L10 12L26 16L10 20L26 24L18 28V32" stroke="#426985" strokeWidth="2"/>
        <rect x="10" y="32" width="16" height="11" rx="2" fill="#cce8e3" stroke={teal}/>
        <path d="M30 25H68" stroke="#81a1bb" strokeDasharray="2 3"/>
        <path d="M33 25Q42 -6 50 25T67 25" stroke={gold} strokeWidth="2.1"/>
      </>;
    case "prism":
      return <>
        <path d="M12 40L29 7L47 40Z" fill="#dbeaf5" stroke={blue}/>
        <path d="M2 26L21 22L38 23" stroke="#718b9b" strokeWidth="2"/>
        {["#ce5546","#df8c37","#69a357","#3887a5","#6d63a7"].map((c,i)=>
          <path key={c} d={"M38 23L67 "+(27+4*i)} stroke={c} strokeWidth="1.9"/>)}
      </>;
    case "eclipses":
      return <>
        <circle cx="20" cy="24" r="16" stroke="#dc923b" fill="#ffdb8c"/>
        <path d="M28 10L64 24L28 38" stroke="#93a6b5" strokeDasharray="3 3"/>
        <circle cx="42" cy="24" r="6.5" fill="#718b9d" stroke="#526d80"/>
        <circle cx="60" cy="24" r="9" fill="#81bdd1" stroke={blue}/>
        <path d="M60 15A9 9 0 0 1 60 33Z" fill="#315677"/>
      </>;
    case "triangle":
      return <g transform="translate(9 9) scale(.84)">
        <path d="M9 11H22V24H9ZM22 24H41V43H22Z" fill="#deefe9" stroke={teal}/>
        <path d="M22 11L35 -8L54 5L41 24Z" fill="#f8ddb2" stroke={gold}/>
        <path d="M22 11V24H41ZM22 20H26V24" stroke="#496d90" fill="#fff"/>
      </g>;
    case "sort":
      return <>
        {[9,19,29,15,25,5].map((h,i)=><rect key={i} x={6+i*10.5} y={42-h} width="7" height={h}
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
      </>;
    case "lever":
      return <>
        <path d="M7 23H66" stroke={teal} strokeWidth="4"/>
        <path d="M50 26L40 42H60Z" fill="#d5e7f7" stroke={blue}/>
        <rect x="55" y="7" width="12" height="13" rx="2" fill="#f8deba" stroke={gold}/>
        <path d="M10 3V18M6 13L10 18L14 13" stroke={blue} strokeWidth="2.2"/>
        <circle cx="50" cy="24" r="3" fill="#315777"/>
      </>;
    case "pulley":
      return <>
        <path d="M13 4H34M36 22V35" stroke="#466b81" strokeWidth="2.4"/>
        <circle cx="36" cy="21" r="11" fill="#d4e5ef" stroke={blue}/>
        <path d="M23 4V21A13 13 0 0 0 49 21V4M45 9L49 4L53 9" stroke={teal} strokeWidth="2"/>
        <circle cx="36" cy="21" r="2.7" fill={blue}/>
        <rect x="28" y="35" width="16" height="10" rx="1.5" fill="#f8deba" stroke={gold}/>
      </>;
    case "hydraul":
      return <>
        <path d="M8 22V41H64V14H38V32H20V22Z" stroke={blue} fill="#c7e0f3"/>
        <path d="M7 22H21M37 14H65" stroke={teal} strokeWidth="3.6"/>
        <path d="M14 5V17M10 13L14 17L18 13M51 13V2M47 6L51 2L55 6" stroke={gold} strokeWidth="2"/>
      </>;
    case "star":
      return <>
        <path d="M6 6H45M6 17H45M6 41H45" stroke={blue} strokeWidth="2.2"/>
        <circle cx="21" cy="6" r="3" fill={teal}/>
        <path d="M21 8V17M17 13L21 17L25 13" stroke={teal} strokeWidth="2"/>
        <path d="M30 12Q33 5 36 12T42 12T48 12T54 12T60 12L67 12M63 8L67 12L63 16" stroke="#ca5942"/>
      </>;
    case "histogram":
      return [0,1,2].map(i=><g key={i} transform={"translate("+(5+22*i)+" 8)"}>
        <path d="M0 32V0H18V32Z" stroke={i===1?gold:teal} fill={i===1?"#eac788":"#dfefea"}/>
        {i===1?<path d="M0 0L9 4V37L0 32Z" fill="#fff7e6" stroke={gold}/>:<circle cx="13" cy="17" r="1.7" fill={teal}/>}
      </g>);
    case "mountains":
      return <>
        <path d="M3 42L39 11L69 42Z" fill="#cee4dd" stroke={teal}/>
        <path d="M39 11L69 42H46Z" fill="#e5bf92"/>
        <path d="M6 17C28 18 33 -9 53 16L62 27M55 26L62 27L62 20" stroke={blue} strokeWidth="2"/>
        <path d="M10 22L8 27M17 20L15 25M24 17L22 22" stroke={blue}/>
      </>;
    case "string":
      return <>
        <path d="M4 24H68" stroke="#a7bcbc"/>
        <path d="M4 24Q20 -10 36 24T68 24" stroke={teal} strokeWidth="2.3"/>
        <path d="M4 24Q20 58 36 24T68 24" stroke={blue} strokeDasharray="3 3"/>
        {[4,36,68].map(x=><circle key={x} cx={x} cy="24" r="3.3" fill={gold}/>)}
      </>;
    case "lamps":
      return <>
        <path d="M33 39H6V13H66V39H39M33 32V46M39 35V43" stroke={teal} strokeWidth="2.1"/>
        {[22,50].map(x=><g key={x} transform={"translate("+x+" 13)"}>
          <circle r="9" fill="#ffe6a5" stroke={gold}/>
          <path d="M-6 -6L6 6M-6 6L6 -6" stroke={gold}/>
        </g>)}
      </>;
    case "diffusion":
      return <>
        <path d="M9 6V41H63V6M9 12H63" stroke="#75a3b5"/>
        {Array.from({length:34},(_,i)=><circle key={i} cx={36+Math.sin(i*13)*Math.min(22,4+i*.65)}
          cy={25+Math.cos(i*1.81)*Math.min(12,5+i*.46)} r="1.25" fill={blue} opacity=".7"/>)}
        <path d="M32 15L38 16L36 23L43 20L46 24L50 21" stroke={gold}/>
        <circle cx="50" cy="21" r="2.6" fill={gold}/>
      </>;
    case "incline":
      return <>
        <path d="M4 41L66 10V41Z" fill="#e5f1fb" stroke="#7695a7"/>
        <path d="M14 36Q16 38 16 41" stroke="#537285"/>
        <g transform="translate(32 27) rotate(-26.565)">
          <rect x="-8" y="-12" width="16" height="12" rx="1.4" fill="#cce9e3" stroke={teal}/>
          <path d="M0 -6V-24.8M-3 -20.8L0 -24.8L3 -20.8" stroke={blue}/>
          <path d="M0 -6H9.4M6.4 -8.5L9.4 -6L6.4 -3.5" stroke={teal}/>
        </g>
        <path d="M29.3 21.6V42.6M26.3 38.6L29.3 42.6L32.3 38.6" stroke={gold}/>
      </>;
    case "charges":
      return <>
        <path d="M36 2V46M2 24H70" stroke="#9ab2ba" strokeWidth="1" strokeDasharray="2 3"/>
        <path d="M16 24C17 -4 55 -4 56 24C55 52 17 52 16 24ZM16 24Q36 2 56 24Q36 46 16 24Z" stroke={teal} strokeWidth="1.35"/>
        <path d="M22 24H50M34 21L38 24L34 27" stroke={teal}/>
        <circle cx="16" cy="24" r="7" fill="#c45a3c"/>
        <circle cx="56" cy="24" r="7" fill={blue}/>
        <path d="M12 24H20M16 20V28M52 24H60" stroke="white"/>
      </>;
    case "monotonic":
      return <>
        <path d="M3 24H69M36 3V45" stroke="#8eaaa6" strokeWidth="1.2"/>
        <path d="M22 10V24M50 38V24" stroke="#9ca9a5" strokeDasharray="2 3"/>
        <path d="M8 38C26.667 -46 45.333 94 64 10" stroke={teal} strokeWidth="2.2"/>
        <path d="M11 10H33M39 38H61" stroke={gold}/>
        <circle cx="22" cy="10" r="2.6" fill={gold}/>
        <circle cx="50" cy="38" r="2.6" fill={gold}/>
      </>;
    case "seasons":
      return <>
        <ellipse cx="36" cy="24" rx="29" ry="17" stroke="#90a9b0" strokeDasharray="2 3"/>
        <circle cx="36" cy="24" r="8" fill="#f4c676" stroke="#d68a34"/>
        {[11,61].map((x,i)=><g key={x} transform={"translate("+x+" 24)"}>
          <circle r="9" fill="#94cce9" stroke={blue}/>
          <path d={i?"M0 -9A9 9 0 0 1 0 9Z":"M0 -9A9 9 0 0 0 0 9Z"} fill={blue}/>
          <path d="M-5 13L5 -13" stroke="#375a65" strokeWidth="1.2"/>
        </g>)}
      </>;
    case "polarized":
      return <>
        <circle cx="20" cy="24" r="15" fill="#f0f7f8" stroke={blue}/>
        <circle cx="52" cy="24" r="15" fill="#f0f7f8" stroke={teal}/>
        <path d="M20 12V36M40 24H64" stroke={blue} strokeWidth="2"/>
        {["#cc5875","#e6a541","#189780","#6880bc"].map((c,i)=>
          <path key={c} d={"M"+(24+i*5)+" 34l12 -20"} stroke={c} strokeWidth="4"/>)}
      </>;
    case "light":
      return <>
        <rect x="2" y="20" width="11" height="8" rx="2" fill="#b4cbdd" stroke={blue}/>
        <path d="M14 24L24 16M14 24L24 32" stroke={teal}/>
        <path d="M24 5V13M24 19V29M24 35V43" stroke="#58717b" strokeWidth="3"/>
        {[8,16,24,32].map(r=><path key={r} d={"M28 7Q"+(28+r)+" 24 28 41"} stroke={teal} opacity={1-r/56}/>)}
        {[6,12,18,24,30,36,42].map(y=><path key={y} d={"M56 "+y+"h12"} stroke={teal} strokeWidth="3"/>)}
      </>;
    case "transformer":
      return <>
        <path d="M16 6v30h19V22h18M54 6v36" stroke={teal}/>
        <path d="M31 22h8l-3-3m3 3-3 3" stroke={blue}/>
        {[5,19,33].map((y,i)=><rect key={y} x="42" y={y} width="24" height="9" rx="2.5" stroke={i===1?blue:teal} fill={i===1?"#e8efff":"#e4f4ef"}/>)}
        {[7,21].map(y=><rect key={y} x="4" y={y} width="24" height="9" rx="2.5" stroke={y===7?teal:gold} fill={y===7?"#e4f4ef":"#ffefd9"}/>)}
        <circle cx="16" cy="36" r="2.5" fill={teal}/>
      </>;
    case "mitosis":
    case "meiosis":
    case "compare":
      return <>
        <ellipse cx="36" cy="24" rx="30" ry="20" fill="#f4faf6" stroke="#87b2a6"/>
        <path d="M11 24L28 11M11 24L28 37M11 24H27M61 24L44 11M61 24L44 37M61 24H45" stroke="#a3c4b6" strokeWidth="1.1"/>
        <path d={id==="mitosis"?"M31 11L24 17L31 23M31 25L24 31L31 37":"M24 12L31 23M31 12L24 23M24 26L31 36M31 26L24 36"} stroke={blue} strokeWidth="3.3"/>
        <path d={id==="meiosis"?"M41 12L48 23M48 12L41 23M41 26L48 36M48 26L41 36":"M41 11L48 17L41 23M41 25L48 31L41 37"} stroke={gold} strokeWidth="3.3"/>
      </>;
    case "lens":
      return <>
        <path d="M3 24H69" stroke="#a0b5bf" />
        <path d="M36 2Q26 24 36 46Q46 24 36 2Z" fill="#cde5f7" stroke={blue}/>
        <path d="M10 10H36L62 38L10 10Z" stroke={gold}/>
        <path d="M10 24V10M7 14L10 10L13 14" stroke={teal} strokeWidth="2.6"/>
        <path d="M62 24V38M59 34L62 38L65 34" stroke={blue} strokeWidth="2.6"/>
      </>;
    case "cell":
    case "osmosis":
      return <>
        <rect x="6" y="5" width="60" height="38" rx="11" stroke={teal} fill="#eff7eb" strokeWidth="2.2"/>
        <rect x={id==="cell"?10:16} y={id==="cell"?9:13} width={id==="cell"?52:40} height={id==="cell"?30:22} rx="9" stroke="#b58253" fill="#fff8df"/>
        <ellipse cx="33" cy="24" rx="12" ry="8" fill="#d1e8f7" stroke={blue}/>
        <circle cx="49" cy="27" r="4.2" fill="#afa0bf" stroke="#75638a"/>
      </>;
    case "wave":
      return [24,48].map((x,i)=><g key={x} stroke={i?teal:blue}>
        {[8,14,20].map(r=><circle key={r} cx={x} cy="24" r={r} opacity={1-r/40}/>)}
        <circle cx={x} cy="24" r="2" fill={i?teal:blue}/>
      </g>);
    case "leaf":
      return <>
        <path d="M18 35C8 14 34 9 54 6Q54 43 18 35Z" fill="#d7ecce" stroke="#5a9661"/>
        <path d="M10 43L46 14M24 31L24 21M32 25L32 16M32 25L43 25M23 32L34 32" stroke={teal}/>
        <path d="M7 10H21M17 6L21 10L17 14M49 37H65M61 33L65 37L61 41" stroke={blue}/>
      </>;
    case "dice":
      return [0,1].map(i=><g key={i} transform={i?"translate(45 27) rotate(13)":"translate(23 20) rotate(-14)"}>
        <rect x="-14" y="-14" width="28" height="28" rx="6" fill="white" stroke={i?blue:teal}/>
        {(i?[[-6,-6],[6,6],[-6,6],[6,-6],[0,0]]:[[-6,-6],[0,0],[6,6]]).map(([x,y])=><circle key={x+","+y} cx={x} cy={y} r="2.4" stroke="none" fill={i?blue:teal}/>)}
      </g>);
    case "gas":
      return <>
        <path d="M9 4V42H66M14 8Q16 34 62 35" stroke={blue}/>
        <path d="M23 24V42M46 33V42" stroke="#91a4ad" strokeDasharray="2 3"/>
        <circle cx="23" cy="24" r="3" stroke={gold} fill={gold}/><circle cx="46" cy="33" r="3" fill={teal} stroke={teal}/>
      </>;
    case "permutation":
      return <>
        <path d="M9 24L32 12L58 6M9 24L32 36L58 40M32 12L58 22" stroke="#729594"/>
        {[[9,24],[32,12],[32,36],[58,6],[58,22],[58,40]].map(([x,y],i)=><circle key={y} cx={x} cy={y} r={i?4:5} stroke="none" fill={i<3?teal:gold}/>)}
      </>;
    case "ecology":
      return <path d="M36 4L44 15H28ZM25 20H47L53 28H19ZM16 33H56L63 42H9Z" stroke={teal} fill="#d5ebd1"/>;
    case "mirror":
      return <>
        <path d="M36 4V44" stroke={blue} strokeWidth="3"/>
        <path d="M11 35V12M7 18L11 12L15 18" stroke={teal} strokeWidth="2.5"/>
        <path d="M11 12L36 27L12 42" stroke={gold}/>
        <path d="M36 27L61 12V35" stroke={blue} strokeDasharray="3 3"/>
      </>;
    case "pendulum":
      return <>
        <path d="M12 5H60M36 5L17 34M36 5V39" stroke="#55738d"/>
        <path d="M17 34Q36 45 55 34L36 5" stroke="#79a9c4" strokeDasharray="3 3"/>
        <circle cx="17" cy="34" r="6" fill={blue} stroke="none"/>
        <circle cx="36" cy="39" r="5" fill={teal} stroke="none"/>
      </>;
    case "statistics":
      return <>
        <path d="M6 42H66" stroke="#8ea7aa"/>
        {[8,15,26,26,33].map((h,i)=><path key={i} d={"M"+(13+11*i)+" 38v-"+h} stroke={i===2?gold:teal} strokeWidth="7"/>)}
      </>;
    case "lunar":
      return <>
        <circle cx="36" cy="24" r="20" fill="#365a78" stroke="none"/>
        <path d="M36 4a20 20 0 0 1 0 40Q54 24 36 4" fill="#fff0be" stroke="none"/>
      </>;
  }
}
