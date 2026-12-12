import { dragOnCanvas } from "./experiments.mjs";
import { clamp } from "./models.mjs";

// Numerical concentrations are ideal-dilute estimates at 25 °C.
export function ionicReadings(ph) {
  const poh=Number((14-ph).toFixed(6));
  return { hydronium:10**(-ph), hydroxide:10**(-poh), poh };
}

const exponent = n=>String(n).replace(/[-\d]/g,c=>c==="-"?"⁻":"⁰¹²³⁴⁵⁶⁷⁸⁹"[Number(c)]);
function scientific(n) {
  const [v,p]=n.toExponential(2).split("e");
  return (Number(v)===1?"":Number(v)+" × ")+"10"+exponent(Number(p));
}

export function acidity(lab) {
  const {min,max,stops}=lab.scene.input;
  const orange="#bc501e", blue="#2868ad", teal="#076c62";
  const bounds=w=>[w<335?43:54,w-24];
  const draw=lab.canvasView(lab.stage,(ctx,w,h,{ph})=>{
    const {hydronium,hydroxide,poh}=ionicReadings(ph);
    const [left,right]=bounds(w);
    const top=66,base=h-35,neutral=min<=7&&max>=7;
    const span=Math.min(7,Math.ceil(Math.max(Math.abs(min-7),Math.abs(max-7)))+1);
    const x=p=>left+(p-min)*(right-left)/(max-min);
    // The axes use the decimal exponents directly; small concentrations never
    // become indistinguishable from zero through linear scaling.
    const y=e=>top+(e-7+span)*(base-top)/(2*span);
    const text=(s,px,py,color,align="left",size=11,limit=w)=>{
      ctx.fillStyle=color;ctx.textAlign=align;ctx.font="550 "+size+"px system-ui";ctx.fillText(s,px,py,limit);
    };
    const line=(a,b,c,d,color,width=1,dash=[])=>{
      ctx.strokeStyle=color;ctx.lineWidth=width;ctx.setLineDash(dash);
      ctx.beginPath();ctx.moveTo(a,b);ctx.lineTo(c,d);ctx.stroke();ctx.setLineDash([]);
    };
    const mark=(p,e,color,r=5)=>{
      ctx.beginPath();ctx.arc(x(p),y(e),r,0,2*Math.PI);
      ctx.fillStyle=color;ctx.fill();ctx.strokeStyle="white";ctx.lineWidth=1.8;ctx.stroke();
    };
    ctx.fillStyle="#f8fafb";ctx.fillRect(0,0,w,h);
    const center=clamp(x(7),left,right);
    ctx.fillStyle="#fff3e9";ctx.fillRect(left,top,center-left,base-top);
    ctx.fillStyle="#eaf2fd";ctx.fillRect(center,top,right-center,base-top);
    const acid=ph<7?"酸性":ph===7?"中性":"碱性";
    text("pH "+ph.toFixed(2)+" · "+acid,13,21,ph<7?orange:ph>7?blue:teal,"left",14,w*.48);
    text("25 ℃ · 浓度对数轴",w-12,21,"#465f68","right",11,w*.44);
    text("H₃O⁺ ≈ "+scientific(hydronium),13,44,orange,"left",12,w/2-34);
    text("OH⁻ ≈ "+scientific(hydroxide),w-12,44,blue,"right",12,w/2-34);
    text("mol/L",w/2,44,"#698083","center",10,w*.1);
    const stride=Math.max(1,Math.ceil(44*span/(base-top)));
    for(let e=7-span;e<=7+span;e++) {
      const labelled=(e-7)%stride===0;
      line(left,y(e),right,y(e),labelled?"#cbd9d9":"#e6eaea",1,e===7?[]:[3,4]);
      if(labelled)text("10"+exponent(-e),left-6,y(e)+4,"#496668","right",11,left-10);
    }
    const divisions=w<360?2:w<540?4:5;
    const labels=[min,max];
    const step=Math.max(1,Math.ceil((max-min)/divisions));
    for(let n=Math.ceil(min);n<max;n+=step) {
      if(labels.every(p=>Math.abs(x(n)-x(p))>32)) labels.push(n);
    }
    for(const p of labels){
      line(x(p),top,x(p),base,"#d9e1e3");
      if(Math.abs(x(ph)-x(p))>=32)text(String(p),x(p),base+17,"#365557","center",11,29);
    }
    line(left,base,right,base,"#a1b6b7");
    if(neutral)line(x(7),top,x(7),base,"#789e95",1,[4,4]);
    line(left,y(min),right,y(max),orange,2.5);
    line(left,y(14-min),right,y(14-max),blue,2.5);
    if(neutral)mark(7,7,teal,4);
    const px=x(ph);
    line(px,top-3,px,base,teal,1.5);
    for(const [v,color] of [[ph,orange],[poh,blue]])line(left,y(v),px,y(v),color,1,[4,3]);
    if (ph===7) mark(7,7,teal,6);
    else {
      mark(ph,ph,orange);
      mark(ph,poh,blue,Math.abs(y(ph)-y(poh))<9?3.3:5);
    }
    ctx.beginPath();ctx.roundRect(px-6,base-4,12,9,4);ctx.fillStyle=teal;ctx.fill();
    text(String(Number(ph.toFixed(2))),px,base+17,teal,"center",12,33);
    text("pH",right,base+30,"#476364","right");
  });
  lab.control("ph","pH",min,max,.01);
  const lower=lab.button("−1 pH",()=>lab.set({ph:Math.max(min,+(lab.state.ph-1).toFixed(2))}));
  const upper=lab.button("+1 pH",()=>lab.set({ph:Math.min(max,+(lab.state.ph+1).toFixed(2))}));
  if(min<=7&&max>=7)lab.button("看中性点",()=>lab.set({ph:7}));
  dragOnCanvas(lab.stage,()=> (px,_,width)=>{
    const [left,right]=bounds(width);
    const raw=min+clamp((px-left)/(right-left),0,1)*(max-min);
    const nearest=Math.round(raw);
    const ph=nearest>=min&&nearest<=max && Math.abs(nearest-raw)*(right-left)/(max-min)<3
      && raw!==min&&raw!==max?nearest:+raw.toFixed(2);
    lab.set({ph});
  });
  return {
    cues:{begin:()=>({ph:stops[0]}),step:()=>({ph:stops[1]}),end:()=>({ph:stops[2]})},
    render(state) {
      const {ph}=state;
      lower.disabled=ph-1<min-1e-9;
      upper.disabled=ph+1>max+1e-9;
      draw(state);
      const d=+(ph-stops[0]).toFixed(5);
      lab.status.textContent=ph===7?"两种离子浓度相等。左右拖动读数线，对照其他稀溶液。":
        d===0?"左右拖动读数线。pH 每升高 1，橙线降低一个数量级。":
          "与起点 pH "+stops[0]+" 相比，氢离子活度"+(d>0?"降至原来的 1/":"升至原来的 ")+Number((10**Math.abs(d)).toPrecision(4))+(d>0?"。":" 倍。");
      return ionicReadings(ph);
    }
  };
}
