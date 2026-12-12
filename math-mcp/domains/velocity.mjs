import { polynomialTools } from "./polynomial.mjs";

// Both panels integrate the same signed velocity. No starting position is assumed.
export function velocityDomain(h,inputs={},lessonTargets=[]) {
  h.assertKeys(inputs,["interval","fractions","boundsFractions","unit"]);
  const span=inputs.interval,unit=inputs.unit??"";
  if(!Array.isArray(span)||span.length!==2||!span.every(v=>Number.isFinite(v)&&v>=0&&v<=1e5)||span[1]<=span[0])throw Error("请给出实际运动的时间段，终点必须晚于起点。");
  if(!["","m","km","cm"].includes(unit))throw Error("请确认速度使用的长度单位。");
  const math=polynomialTools();
  const boundsFractions=inputs.boundsFractions;
  if(boundsFractions!==undefined&&(!Array.isArray(boundsFractions)||boundsFractions.length!==2||boundsFractions.some((v,i)=>math.number(math.read(v))!==span[i])))throw Error("时间分数与题给端点不一致。");
  const exactBounds=boundsFractions?boundsFractions.map(math.read):span.map(math.decimal);
  const [lo,hi]=span,w=hi-lo,fields={a:h.field("速度二次项 a",-1e5,1e5,.1),b:h.field("速度一次项 b",-1e5,1e5,.1),c:h.field("初始速度系数 c",-1e5,1e5,.1),time:h.field("观察时刻",lo,hi,w/120,hi)};
  const f=n=>Number(n.toPrecision(7)).toString(),speedUnit=unit?unit+"/s":"";
  function solve(p,_inputs,{focus,viewport}={}){
    const {a,b,c,time}=p;
    const coeff=math.coefficients({a:0,b:a,c:b,d:c},inputs.fractions).slice(1);
    const primitive=math.primitive(coeff);
    const roots=math.critical(primitive).filter(r=>r.x>=lo&&r.x<=hi);
    const vel=t=>(a*t+b)*t+c;
    const signed=(l,r)=>(r-l)*(vel(l)+4*vel((l+r)/2)+vel(r))/6;
    const zero=math.fraction(0n);
    const events=roots.filter(r=>r.x>lo&&r.x<hi);
    const points=[{x:lo,rational:null},...events,{x:hi,rational:null}];
    const rational=p=>p.rational?math.read(p.rational):p.x===lo?exactBounds[0]:p.x===hi?exactBounds[1]:null;
    const pieces=[];let length=0,exactLength=zero;
    for(let i=1;i<points.length;i++){
      const l=points[i-1],r=points[i],at=(l.x+r.x)/2,dir=Math.sign(vel(at)),delta=signed(l.x,r.x);
      const L=rational(l),R=rational(r),exact=L&&R?math.add(math.evaluate(primitive,R),math.neg(math.evaluate(primitive,L))):null;
      pieces.push({lo:l.x,hi:r.x,dir,delta,distanceBefore:length,exact:exact&&math.texFraction(exact)});
      length+=Math.abs(delta);if(exactLength&&exact)exactLength=math.add(exactLength,exact[0]<0n?math.neg(exact):exact);else exactLength=null;
    }
    const at=t=>{
      if(t===lo)return [0,0];
      if(t===hi)return [signed(lo,hi),length];
      const part=pieces.find(v=>t>=v.lo&&t<=v.hi);
      return [signed(lo,t),part.distanceBefore+Math.abs(signed(part.lo,t))];
    };
    const [net,path]=at(time),exactNet=math.add(math.evaluate(primitive,exactBounds[1]),math.neg(math.evaluate(primitive,exactBounds[0])));
    const margin=w*.05,baseline=[lo-margin,hi+margin],center=(lo+hi)/2+(viewport?.x??0),half=(w+2*margin)/(2*(viewport?.scale??1));
    const shownLo=Math.max(lo,center-half),shownHi=Math.min(hi,center+half);
    const series=[],fills=[],pointsDown=[[],[]],tints={1:"mint",0:"dim","-1":"rose"};
    for(const piece of pieces){
      const l=Math.max(piece.lo,shownLo),r=Math.min(piece.hi,shownHi);
      if(l>=r)continue;
      const xs=Array.from({length:91},(_,j)=>l+(r-l)*j/90);
      const curve=xs.map(t=>[t,vel(t)]);
      series.push(h.line(curve,tints[piece.dir]));
      const fillEnd=Math.min(r,time);
      if(fillEnd>l){
        const clip=curve.filter(([x])=>x<fillEnd);clip.push([fillEnd,vel(fillEnd)]);
        fills.push({points:[[l,0],...clip,[fillEnd,0]],color:tints[piece.dir]});
      }
      for(const t of xs){const [x,s]=at(t);pointsDown[0].push([t,x]);pointsDown[1].push([t,s]);}
    }
    const tick=roots.some(r=>r.x===time)?0:vel(time);
    const pos=[vel(lo),vel(hi),0,...(a&&-b/(2*a)>lo&&-b/(2*a)<hi?[vel(-b/(2*a))]:[])];
    const range=values=>{const low=Math.min(...values),high=Math.max(...values),pad=Math.max(1e-8,(high-low)*.16,high===low?1:0);return [low-pad,high+pad];};
    const heights=range(pos),lower=range([0,length,signed(lo,hi),...events.map(r=>signed(lo,r.x))]);
    const markers=roots.filter(r=>r.x!==time).map(r=>h.marker(r.x,0,r.x===lo||r.x===hi?"端点":r.multiplicity===1?"换向":"瞬时静止",{color:"blue"}));
    markers.push(h.marker(time,tick,"P",{color:"amber",dragX:"time"}));
    series.push(h.line([[time,0],[time,tick]],"amber",{dash:true}));
    const rest=a===0&&b===0&&c===0;
    const order=focus==="displacement"?[1,0]:[0,1];
    return {formula:"v(t) = "+math.expression(coeff).replaceAll("x","t"),
      summary:"从 "+f(lo)+" s 到 "+f(time)+" s，位移 "+f(net)+(unit?" "+unit:"")+"，路程 "+f(path)+(unit?" "+unit:"")+"。",
      exact:{segments:pieces,events:roots.map(r=>({t:r.x,tex:r.tex,turn:r.x>lo&&r.x<hi&&r.multiplicity===1})),rest,
        displacementTex:math.texFraction(exactNet),distanceTex:exactLength&&math.texFraction(exactLength),primitiveTex:math.expression(primitive,true).replaceAll("x","t")},
      details:["速度图上，横轴下方的面积对位移取负，对路程取正。下图的零点取在开始时刻的起点。",rest?"这段时间物体始终静止。":"速度为零后符号发生改变，物体才会换向。"],
      readings:[h.reading("timeNow","观察时刻",time,"s"),h.reading("velocity","速度 v(t)",tick,speedUnit),h.reading("displacement","当前位移",net,unit),h.reading("distance","当前路程",path,unit),
        h.reading("finalDisplacement","全程位移",signed(lo,hi),unit),h.reading("totalDistance","全程路程",length,unit)],
      diagram:h.plot([...baseline,...heights],series,markers,{xlabel:"t / s",ylabel:unit?"v / ("+speedUnit+")":"速度 v",fills}),
      secondary:{...h.plot([...baseline,...lower],order.map(j=>h.line(pointsDown[j],j?"blue":"mint",{dash:!!j})),
        [h.marker(time,net,"位移",{color:"mint"}),h.marker(time,path,Math.abs(net-path)>1e-8?"路程":"",{color:"blue"})],{syncX:true,xlabel:"t / s"}),caption:"从起点累计　·　绿色实线是位移，蓝色虚线是路程"},
      legend:[["mint","向正方向运动"],["rose","向负方向运动"],["amber","观察时刻"]]};
  }
  return {title:"速度、位移与路程",fields,solve,lessonTargets};
}
