import { dragOnCanvas } from "./experiments.mjs";
import { clamp } from "./models.mjs";

// Source samples have at most four decimal places. Sum in scaled integer units
// so that a reordering of the observations never produces a spurious shift.
export function summarizeSample(values) {
  const sorted = [...values].sort((a,b)=>a-b);
  const sum = values.reduce((n,x)=>n+Math.round(x*10000),0)/10000;
  const n = sorted.length;
  const median = (Math.round(sorted[(n-1)>>1]*10000)+Math.round(sorted[n>>1]*10000))/20000;
  return { sorted, sum, mean:sum/n, median };
}
export function displayNumber(value) {
  return String(Number(value.toFixed(6)));
}

export function sampleExtent(values) {
  const min = Math.min(...values), max = Math.max(...values);
  const digits = Math.max(...values.map(v=>String(v).split(".")[1]?.length||0));
  const step = 10**(-digits);
  const spread = Math.max(max-min || Math.abs(max)*.2,4*step);
  const magnitude = 10**Math.floor(Math.log10(spread));
  const tick = magnitude*(spread/magnitude>5 ? 2 : spread/magnitude>2 ? 1 : .5);
  const lo = Math.floor((min-.05*spread)/tick)*tick;
  const hi = Math.ceil((max+.05*spread)/tick)*tick;
  return { lo:+(Math.floor(lo/step)*step).toFixed(4), hi:+(Math.ceil(hi/step)*step).toFixed(4), step };
}

export function statistics(lab) {
  const { values,unit,modified } = lab.scene.input;
  const source = summarizeSample(values);
  const initial = lab.scene.defaults;
  // Reserve a second line on small screens to keep the plot steady during a drag.
  lab.status.style.minHeight="clamp(1.65em,calc(460px - 100vw),3.3em)";
  const { lo,hi,step } = sampleExtent([...values, initial.value]);
  const green="#047469", blue="#3669a4", orange="#c85616", dark="#224342";
  const number = displayNumber;
  const delta = x=>x===0 ? "不变" : (x>0?"增加 ":"减少 ")+number(Math.abs(x))+unit;
  const indexOf = s=>clamp(Math.round(s.index),0,values.length-1);
  let points=[], highlight="mean";
  const bounds = w=>[w<360?26:38,w-(w<360?26:38)];
  const draw = lab.canvasView(lab.stage,(ctx,w,h,s)=>{
    const [left,right] = bounds(w);
    const x = value=>left+(right-left)*(value-lo)/(hi-lo);
    const index=indexOf(s);
    const row=(h-22)/2;
    const width=w<360?11:12;
    ctx.fillStyle="#f6f9fa";
    ctx.fillRect(0,0,w,row);
    ctx.fillStyle="#f2faf7";
    ctx.fillRect(0,row,w,h-row);
    const ticks=w<360?2:4;
    ctx.font="500 11px system-ui";
    ctx.textAlign="center";
    for (let i=0;i<=ticks;i++) {
      const v=lo+(hi-lo)*i/ticks, px=x(v);
      ctx.fillStyle="#657d7c";
      ctx.fillText(number(v),px,h-7,Math.min(2*left-2,(right-left)/ticks-4));
      ctx.fillStyle="#dfeae9";
      for (let line=0;line<2;line++) ctx.fillRect(px,line*row+32,1,row-36);
    }
    function panel(k,series,stats) {
      const y=k*row, base=y+row-20;
      const a=x(stats.mean), b=x(stats.median);
      ctx.font="600 "+width+"px system-ui";
      ctx.textAlign="left";ctx.fillStyle=dark;
      const label=k ? "调整后" : "原数据";
      ctx.fillText(label,12,y+20);
      const mean="均值 "+number(stats.mean)+unit, median="中位数 "+number(stats.median)+unit;
      const cell=(w-70)/2;
      ctx.fillStyle=green;ctx.fillText(mean,60,y+20,cell-5);
      ctx.fillStyle=blue;ctx.fillText(median,60+cell,y+20,cell-3);
      ctx.fillStyle="#adc1c3";
      ctx.fillRect(left,base,right-left,1);
      if (highlight==="mean") {
        ctx.fillStyle="#01776912";
        ctx.fillRect(a-5,y+29,10,base-y-29);
      }
      if (k && Math.abs(a-x(source.mean))>8) {
        const prev=x(source.mean);
        ctx.setLineDash([3,4]);ctx.strokeStyle="#95b6b4";ctx.lineWidth=1.3;
        ctx.beginPath();ctx.moveTo(prev,y+33);ctx.lineTo(prev,base);ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle="#aadad1";ctx.fillRect(Math.min(prev,a),y+35,Math.abs(prev-a),2);
      }
      ctx.fillStyle=green;
      ctx.fillRect(a,y+28,1.6,base-y-28);
      ctx.beginPath();ctx.moveTo(a-4,y+28);ctx.lineTo(a+4,y+28);ctx.lineTo(a,y+34);ctx.fill();
      ctx.fillStyle=blue;
      ctx.setLineDash([2,3]);ctx.strokeStyle=blue;ctx.lineWidth=1.5;
      ctx.beginPath();ctx.moveTo(b,y+40);ctx.lineTo(b,base);ctx.stroke();ctx.setLineDash([]);
      ctx.fillRect(b-.8,base,1.6,10);
      ctx.beginPath();ctx.moveTo(b-4,base+11);ctx.lineTo(b+4,base+11);ctx.lineTo(b,base+5);ctx.fill();
      // Stack close observations in separate lanes, including duplicate values.
      // Keep the active sample on the front lane, so it stays under the pointer.
      const lanes=[];
      const groups=new Map();
      for (const [i,v] of series.entries()) {
        if (!groups.has(v)) groups.set(v,{x:x(v),i,count:0});
        if (i===index) groups.get(v).i=index;
        groups.get(v).count++;
      }
      const active=groups.get(series[index]);
      groups.delete(series[index]);
      const ordered=Array.from(groups.values()).sort((a,b)=>a.x-b.x);
      for (const p of [active,...ordered]) {
        let lane=lanes.findIndex(items=>items.every(other=>Math.abs(other.x-p.x)>(p.count>1||other.count>1?21:15)));
        if (lane<0) {lane=lanes.length;lanes.push([]);}
        lanes[lane].push(p);
        p.lane=lane;
      }
      const gap=Math.min(17,(row-55)/Math.max(1,lanes.length-1));
      const middleValues=[stats.sorted[(series.length-1)>>1],stats.sorted[series.length>>1]];
      for (const p of [...ordered,active]) {
        const focus=p===active;
        const cy=base-9-p.lane*gap;
        const count=p.count>1 && (gap>=12 || lanes.length===1);
        const radius=count?9:focus?7:Math.max(1.1,Math.min(5.8,gap*.43));
        if(highlight==="middle" && middleValues.includes(series[p.i])) {
          ctx.fillStyle="#3669a428";ctx.strokeStyle=blue;ctx.lineWidth=1.5;
          ctx.beginPath();ctx.arc(p.x,cy,radius+2,0,2*Math.PI);ctx.fill();ctx.stroke();
        }
        ctx.fillStyle=focus?orange:k?"#309e91":"#7e9b9f";
        ctx.strokeStyle="#fff";ctx.lineWidth=radius>3?1.5:.5;
        ctx.beginPath();ctx.arc(p.x,cy,radius,0,2*Math.PI);ctx.fill();ctx.stroke();
        if (count) {
          ctx.fillStyle="#fff";ctx.font="650 10px system-ui";ctx.textAlign="center";
          ctx.fillText(String(p.count),p.x,cy+3.3);
        }
        p.y=cy;
        if (k) points.push({...p,y:cy});
      }
      ctx.font="600 "+width+"px system-ui";
      const tag=number(series[index])+unit+(active.count>1?" × "+active.count:"");
      const tagWidth=Math.min(ctx.measureText(tag).width+14,w*.33);
      const pos=clamp(active.x,tagWidth/2+4,w-tagWidth/2-4);
      const top=Math.min(active.y,...ordered.filter(p=>Math.abs(p.x-pos)<tagWidth/2+10).map(p=>p.y))-36;
      if (top>=y+25) {
        ctx.fillStyle="#fff1df";ctx.beginPath();
        ctx.roundRect(pos-tagWidth/2,top,tagWidth,20,7);ctx.fill();
        ctx.fillStyle="#a84b19";ctx.textAlign="center";ctx.fillText(tag,pos,top+14,tagWidth-8);
      }
      // Annotate the remaining dots only when a label fits without covering
      // another dot or label. The picker exposes every original value.
      ctx.font="500 11px system-ui";
      ctx.fillStyle="#4e696b";ctx.textAlign="center";
      const occupied=[{x:pos,y:top+10,r:tagWidth/2}];
      for(const p of ordered) {
        const label=number(series[p.i]), r=ctx.measureText(label).width/2;
        const mid=p.y-17;
        if (mid<y+42 || p.x-r<4 || p.x+r>w-4 ||
            [active,...ordered].some(d=>d!==p && Math.abs(d.x-p.x)<r+11 && Math.abs(d.y-mid)<16) ||
            occupied.some(d=>Math.abs(d.x-p.x)<r+d.r+4 && Math.abs(d.y-mid)<18)) continue;
        ctx.fillStyle=k?"#f2faf7":"#f6f9fa";
        ctx.fillRect(p.x-r-1,mid-6,2*r+2,12);
        ctx.fillStyle="#4e696b";ctx.fillText(label,p.x,mid+4);
        occupied.push({x:p.x,y:mid,r});
      }
    }
    points=[];
    panel(0,values,source);
    const changed=values.with(index,s.value);
    panel(1,changed,summarizeSample(changed));
  });

  const pick=document.createElement("select");
  pick.setAttribute("aria-label","选择调整的样本");
  for (const [i,v] of values.entries()) pick.add(new Option("第 "+(i+1)+" 项 · "+v+unit,String(i)));
  pick.onchange=()=>lab.set({index:Number(pick.value),value:values[Number(pick.value)]});
  const original=lab.button("还原该点",()=>lab.set({value:values[indexOf(lab.state)]}));
  original.before(pick);
  lab.control("value","样本值",lo,hi,step," "+unit);
  dragOnCanvas(lab.stage,(px,py)=>{
    const nearest=points.reduce((best,p)=>{
      const distance=Math.hypot(px-p.x,py-p.y);
      return distance<=best.distance ? {distance,p} : best;
    },{distance:22}).p;
    if (!nearest) return;
    const offset=px-nearest.x;
    return (x,_,w)=>{
      const [l,r]=bounds(w);
      const current=lo+clamp((x-offset-l)/(r-l),0,1)*(hi-lo);
      const value=+clamp(Math.round(current/step)*step,lo,hi).toFixed(4);
      lab.set({index:nearest.i,value});
    };
  });
  return {
    cues:{
      mean:()=>{highlight="mean";return initial;},
      middle:()=>{highlight="middle";return initial;},
      explore:()=>{highlight="";return {...initial,value:values[initial.index]};},
    },
    reset(){highlight="mean";lab.set(initial);},
    render(s) {
      draw(s);
      const i=indexOf(s), after=summarizeSample(values.with(i,s.value));
      pick.value=String(i);
      original.disabled=s.value===values[i];
      lab.status.textContent=(values[i]===s.value ? "拖动下排任一点，一次调整一项。" :
        number(values[i])+unit+" → "+number(s.value)+unit+"，均值"+delta(after.mean-source.mean)+"，中位数"+delta(after.median-source.median)+"。")+
        (modified && i===initial.index && s.value===initial.value ? "拖动橙点试试。" : "")+
        (new Set(after.sorted).size<values.length ? "点内数字为重复次数。" : "");
      return {mean:after.mean,median:after.median};
    }
  };
}
