export function planeDomains(h,sceneInputs={}) {
  const {field,integer,format,reading,line,marker,plot,assertKeys}=h;
  const coord=label=>field(label,-30,30,.05);
  const rad=x=>x*Math.PI/180,deg=x=>180*x/Math.PI;
  function circular(angle) {
    if(Number.isInteger(angle/90)){
      const i=((angle/90)%4+4)%4;
      return [[1,0],[0,1],[-1,0],[0,-1]][i];
    }
    return [Math.cos(rad(angle)),Math.sin(rad(angle))];
  }
  const arc=(c,r,start=0,end=2*Math.PI,n=100)=>Array.from({length:n+1},(_,i)=>{const t=start+(end-start)*i/n;return [c[0]+r*Math.cos(t),c[1]+r*Math.sin(t)];});
  function vector(p,inputs){
    assertKeys(inputs,[]);
    const [cos,sin]=circular(p.angle),x=p.ux*cos-p.uy*sin,y=p.ux*sin+p.uy*cos;
    const nu=Math.hypot(p.ux,p.uy),nv=Math.hypot(p.vx,p.vy),dot=x*p.vx+y*p.vy,det=x*p.vy-y*p.vx;
    const angle=nu&&nv?deg(Math.atan2(Math.abs(det),dot)):null;
    const arg=nu?(deg(Math.atan2(y,x))<=-180+1e-12?180:deg(Math.atan2(y,x))):null;
    const limit=1.25*Math.max(1,nu,nv),proj=nv?dot/nv:null;
    const series=[line([[0,0],[p.ux,p.uy]],"dim",{dash:true}),line([[0,0],[x,y]],"mint",{arrow:true}),line([[0,0],[p.vx,p.vy]],"amber",{arrow:true})];
    const pts=[marker(p.ux,p.uy,"u",{color:"dim",dragX:"ux",dragY:"uy"}),marker(x,y,"u′"),marker(p.vx,p.vy,"v",{color:"amber",dragX:"vx",dragY:"vy"})];
    if(nv){const foot=[proj*p.vx/nv,proj*p.vy/nv];series.push(line([[x,y],foot],"blue",{dash:true}));pts.push(marker(...foot,"H",{color:"blue"}));}
    return {formula:"u′ = u · (cos θ + i sin θ)",summary:"旋转后坐标 ("+format(x)+", "+format(y)+")，u′·v = "+format(dot)+"。"+
      (angle===null?"零向量的夹角未定义。":"夹角为 "+format(angle)+"°。"),details:["点 u 是待旋转复数的原位置，u′ 是像，v 为投影方向。逆时针为正，辐角主值取 (−180°, 180°]。"],
      readings:[reading("rotatedX","旋转后实部",x),reading("rotatedY","旋转后虚部",y),reading("dot","数量积",dot),reading("norm","模长",nu),
        ...(angle!==null?[reading("between","夹角",angle,"°")]:[]),...(arg!==null?[reading("argument","辐角主值",arg,"°")]:[]),...(proj!==null?[reading("projection","有向投影",proj)]:[])],
      diagram:plot([-limit,limit,-limit,limit],series,pts,{equal:true}),legend:[["mint","旋转像 u′"],["amber","参考向量 v"],["blue","垂直投影"]]};
  }
  function circle(p,inputs,view={}) {
    assertKeys(inputs,["referenceAngle"]);
    const ref=inputs.referenceAngle;
    if(ref!==undefined&&(!Number.isFinite(ref)||Math.abs(ref)>720))throw Error("请核对参照角。");
    const t=rad(p.angle),[x,y]=circular(p.angle),turns=Math.trunc(p.angle/360),rem=p.angle%360;
    const arcs=[];
    if(turns)arcs.push(line(arc([0,0],.22,0,Math.sign(turns)*2*Math.PI,72),"mint",{arrow:true,role:"turn"}));
    if(rem)arcs.push(line(arc([0,0],turns ? .32 : .27,0,rad(rem),Math.max(2,Math.ceil(Math.abs(rem)/5))),"mint",{arrow:Math.abs(rem)>=12,role:"remainder"}));
    const origin=[0,0],point=[x,y],horizontal=[x,0],vertical=[0,y];
    // Both dashed lines start at P. A blue perpendicular meets the blue cosine
    // coordinate on x; the amber perpendicular meets the amber sine coordinate on y.
    const shape=plot([-1.14,1.14,-1.14,1.14],[
      line(arc(origin,1),"dim",{role:"circle"}),
      line([point,horizontal],"blue",{dash:true,role:"cosine-perpendicular"}),
      line([point,vertical],"amber",{dash:true,role:"sine-perpendicular"}),
      line([origin,horizontal],"blue",{arrow:true,role:"cosine-component",width:view.focus==="projection"?3.8:3}),
      line([origin,vertical],"amber",{arrow:true,role:"sine-component",width:view.focus==="projection"?3.8:3}),
      ...arcs,line([origin,point],"mint",{role:"radius",width:2.1}),
    ],[marker(x,y,"P",{color:"mint",dragAngle:"angle",role:"point"}),
      marker(x,0,"cos θ",{color:"blue",role:"cosine-foot"}),
      marker(0,y,"sin θ",{color:"amber",role:"sine-foot"}),
    ],{equal:true,xlabel:"x",ylabel:"y"});
    const delta=p.angle-ref,whole=Math.round(delta/360);
    const residual=delta-360*whole;
    const same=ref!==undefined && Math.abs(residual)<=2*Number.EPSILON*Math.max(Math.abs(delta),Math.abs(p.angle),Math.abs(ref));
    const degrees=n=>Number(n.toPrecision(15)).toString();
    const nearTurn=!same&&Math.abs(residual)<.001?" 与整圈仍相差 "+Number(Math.abs(residual).toPrecision(4))+"°。":"";
    if(ref!==undefined){
      const [u,v]=circular(ref);
      shape.series.unshift(line([[0,0],[u,v]],"dim",{dash:true}));
      if(same)shape.markers[0].label="P = Q";
      else shape.markers.push(marker(u,v,"Q",{color:"dim"}));
    }
    // Keep both sides of zero in sight. Beyond the central view the window
    // follows the current angle continuously, including across a whole turn.
    const center=Math.sign(p.angle)*Math.max(0,Math.abs(p.angle)-120);
    const lo=Number.isFinite(view.waveStart)?view.waveStart:center-180,hi=lo+360;
    const samples=Array.from({length:181},(_,i)=>lo+2*i);
    const wave=plot([lo,hi,-1.16,1.16],[
      line(samples.map(a=>[a,circular(a)[1]]),"amber",{role:"sine"}),
      line(samples.map(a=>[a,circular(a)[0]]),"blue",{role:"cosine"})],
      [marker(p.angle,x,"",{color:"blue",role:"cosine-value"}),marker(p.angle,y,"",{color:"amber",role:"sine-value"})],
      {xlabel:"θ / °",ylabel:"",caption:"正弦与余弦 · 拖动读数线改变角度"});
    return {formula:"P = (cos θ, sin θ)",summary:"θ = "+degrees(p.angle)+"°，cos θ = "+format(x)+"，sin θ = "+format(y)+"。"+(ref===undefined?"":"与参照角 "+degrees(ref)+"° 的终边"+(same?"重合。":"不重合。"+nearTurn)),details:["正角逆时针、负角顺时针。内侧箭头表示整圈，余下的角度接着按原方向转。蓝色是 x 轴上的余弦有向坐标，橙色是 y 轴上的正弦有向坐标。函数图采用角度制。"],
      readings:[reading("cosine","余弦",x),reading("sine","正弦",y),reading("radians","弧度",t,"rad"),reading("completeTurns","已转整圈",turns,"圈"),reading("remainderDegrees","余下转角",rem,"°")],diagram:shape,secondary:wave,
      legend:[["mint","半径 OP"],["blue","横坐标 cos θ"],["amber","纵坐标 sin θ"],...(ref!==undefined?[["dim","参照 OQ"]]:[])]};
  }
  function triangle(p,inputs) {
    assertKeys(inputs,[]);
    const A=[p.ax,p.ay],B=[p.bx,p.by],C=[p.cx,p.cy],dx=C[0]-B[0],dy=C[1]-B[1],bc=Math.hypot(dx,dy);
    if(!bc)throw Error("B、C 重合，底边方向不确定。请拖开其中一点。");
    const ab=Math.hypot(A[0]-B[0],A[1]-B[1]),ac=Math.hypot(A[0]-C[0],A[1]-C[1]);
    const twice=(B[0]-A[0])*(C[1]-A[1])-(B[1]-A[1])*(C[0]-A[0]),area=Math.abs(twice)/2;
    const u=((A[0]-B[0])*dx+(A[1]-B[1])*dy)/(bc*bc);
    const H=[B[0]+u*dx,B[1]+u*dy],D=[(ac*B[0]+ab*C[0])/(ab+ac),(ac*B[1]+ab*C[1])/(ab+ac)];
    const xs=[p.ax,p.bx,p.cx,H[0]],ys=[p.ay,p.by,p.cy,H[1]];
    const step=p.stage,series=[line([A,B,C,A],"mint",{fill:true})];
    const marks=[marker(...A,"A",{dragX:"ax",dragY:"ay"}),marker(...B,"B",{dragX:"bx",dragY:"by"}),marker(...C,"C",{dragX:"cx",dragY:"cy"})];
    const more=[],ghost=[];
    if(step>=1){series.push(line([A,H],"blue",{dash:true}));marks.push(marker(...H,"H",{color:"blue"}));if(u<0||u>1)series.push(line([u<0?B:C,H],"dim",{dash:true}));}
    const degenerate=area<=1e-12*Math.max(1,bc*(ab+ac));
    if(step>=2&&!degenerate){series.push(line([A,D],"amber"));marks.push(marker(...D,"D",{color:"amber"}));more.push(reading("bisectorBD","角平分交点 BD",bc*ab/(ab+ac)));}
    if(p.rotation){
      const th=rad(p.rotation);const rot=([x,y])=>[p.ax+(x-p.ax)*Math.cos(th)-(y-p.ay)*Math.sin(th),p.ay+(x-p.ax)*Math.sin(th)+(y-p.ay)*Math.cos(th)];
      const rb=rot(B),rc=rot(C);series.push(line([A,rb,rc,A],"rose",{dash:true}));marks.push(marker(...rb,"B′",{color:"rose"}),marker(...rc,"C′",{color:"rose"}));xs.push(rb[0],rc[0]);ys.push(rb[1],rc[1]);ghost.push(["rose","旋转像"]);
    }
    const midX=(Math.max(...xs)+Math.min(...xs))/2,midY=(Math.max(...ys)+Math.min(...ys))/2;
    const width=Math.max(2,Math.max(...xs)-Math.min(...xs),Math.max(...ys)-Math.min(...ys))*.68;
    return {formula:"AH ⟂ BC　·　S = ½ BC × AH",summary:degenerate?"顶点共线或重合，三角形退化，面积为零。":"面积 "+format(area)+"，高 AH = "+format(area*2/bc)+"。垂足位于"+(u<0||u>1?"底边的延长线。":"线段 BC 上。"),
      details:["拖动 A、B、C。先揭示高，再揭示内角平分线；改变角度可叠加绕 A 的旋转像。"],
      readings:[reading("area","面积",area),reading("altitude","高 AH",area*2/bc),reading("base","底边 BC",bc),reading("footFraction","垂足位置 BH/BC（有向）",u),...more],
      diagram:plot([midX-width,midX+width,midY-width,midY+width],series,marks,{equal:true}),legend:[["mint","三角形"],["blue","高 AH"],["amber","角平分线 AD"],...ghost]};
  }
  function prepareCircleLine(parameters,inputs) {
    assertKeys(inputs,["circleEquation"]);
    if(!Object.hasOwn(inputs,"circleEquation"))return parameters;
    const equation=inputs.circleEquation;
    if(!Array.isArray(equation)||equation.length!==3||equation.some(x=>!Number.isFinite(x)||Math.abs(x)>1e6))throw Error("请按 x²+y²+Dx+Ey+F=0 提供 circleEquation=[D,E,F]。");
    const [d,e,f]=equation,cx=-d/2,cy=-e/2,squared=cx*cx+cy*cy-f;
    if(squared<0)throw Error("配方后半径平方为负，请核对圆方程的常数项或符号。");
    return {cx,cy,radius:Math.sqrt(squared),...parameters};
  }
  function circleLine(p,inputs) {
    assertKeys(inputs,["circleEquation"]);
    const {cx,cy,radius:r,a,b,c}=p,normal=Math.hypot(a,b);
    if(!normal)throw Error("直线方程的 a、b 不能同时为零，请核对原直线。");
    const nx=a/normal,ny=b/normal,raw=a*cx+b*cy+c,signedDistance=raw/normal,distance=Math.abs(signedDistance);
    const denom=a*a+b*b,amount=raw/denom;
    const H=Number.isFinite(amount)?[cx-amount*a,cy-amount*b]:[cx-signedDistance*nx,cy-signedDistance*ny],ux=-ny,uy=nx;
    if(!H.every(Number.isFinite)||!Number.isFinite(distance))throw Error("距离超出有限坐标范围，请用等比例的常规直线系数。");
    const xmin=Math.min(cx-r,H[0]),xmax=Math.max(cx+r,H[0]),ymin=Math.min(cy-r,H[1]),ymax=Math.max(cy+r,H[1]);
    const pad=.24*Math.max(1,r,distance),reach=4*Math.max(xmax-xmin,ymax-ymin,pad);
    const marks=[marker(cx,cy,"O",{dragX:"cx",dragY:"cy"}),marker(...H,"H",{color:"amber"})];
    const paths=[line([[H[0]-ux*reach,H[1]-uy*reach],[H[0]+ux*reach,H[1]+uy*reach]],"blue"),line([[cx,cy],H],"amber",{dash:true})];
    const reads=[reading("centerX","点 O 横坐标",cx),reading("centerY","点 O 纵坐标",cy),reading("footX","垂足 H 横坐标",H[0]),reading("footY","垂足 H 纵坐标",H[1]),reading("distance","垂线段 OH",distance)];
    if(distance>1e-10) {
      const g=Math.min(Math.max(r,distance,.2)*.045,distance/3),dx=Math.sign(signedDistance)*nx*g,dy=Math.sign(signedDistance)*ny*g;
      paths.push(line([[H[0]+dx,H[1]+dy],[H[0]+dx+ux*g,H[1]+dy+uy*g],[H[0]+ux*g,H[1]+uy*g]],"amber"));
    }
    let position="";
    if(r>0){
      paths.unshift(line(arc([cx,cy],r),"mint"));
      const tol=32*Number.EPSILON*Math.max(1,r,distance),count=distance>r+tol?0:Math.abs(distance-r)<=tol?1:2;
      reads.push(reading("intersections","圆与直线交点数",count),reading("radius","半径",r));
      if(count===2){
        const h=Math.sqrt(Math.max(0,(r-distance)*(r+distance)));
        marks.push(marker(H[0]+ux*h,H[1]+uy*h,"A",{color:"blue"}),marker(H[0]-ux*h,H[1]-uy*h,"B",{color:"blue"}));
      }
      position=count===2?"直线与圆相交。":count===1?"直线与圆相切，切点就是 H。":"直线与圆相离。";
    }
    let expression=String(Math.abs(raw))+"/√("+String(a*a+b*b)+")";
    if(distance===0)expression="0";
    else if(Number.isInteger(a)&&Number.isInteger(b)&&Number.isSafeInteger(2*raw)){
      let radicand=a*a+b*b,part=1;
      for(let i=2;i*i<=radicand;i++)while(radicand%(i*i)===0){part*=i;radicand/=i*i;}
      const [numer,denom]=h.reduced(BigInt(Math.abs(2*raw)),BigInt(2*part*radicand)).split("/");
      expression=(numer==="1"&&radicand!==1?"":numer)+(radicand===1?"":"√"+radicand)+(denom==="1"?"":"/"+denom);
    }
    const exactText=expression===format(distance)?expression:expression+" ≈ "+format(distance);
    return {formula:"d = |a·Oₓ + b·Oᵧ + c| / √(a²+b²)",summary:"O("+format(cx)+", "+format(cy)+") 到直线的距离为 "+exactText+"，垂足 H("+format(H[0])+", "+format(H[1])+")。"+position,
      readings:reads,exact:{distanceExpression:expression},details:["沿直线单位法向量 n=(a,b)/√(a²+b²)，从 O 减去有向距离乘 n 得到垂足 H。"+(r>0?"比较 OH 与半径决定相交、相切或相离。":"")],
      diagram:plot([xmin-pad,xmax+pad,ymin-pad,ymax+pad],paths,marks,{equal:true}),legend:[["mint",r>0?"原圆 / 圆心":"给定点"],["blue","原直线"],["amber","垂距 OH"]]};
  }
  function prepareSine(parameters,inputs) {
    assertKeys(inputs,["extrema","gap","gapPi","omegaSign","reference","transformation"]);
    if(inputs.reference!==undefined && parameters.phase!==undefined){
      const {phase, ...rest}=parameters;
      if(!Number.isFinite(phase) || (rest.phasePi!==undefined && Math.abs(phase-Math.PI*rest.phasePi)>1e-10))throw Error("请核对弧度 phase 与 π 倍数 phasePi 的取值。");
      parameters={...rest,phasePi:phase/Math.PI};
    }
    const hasGap=inputs.gap!==undefined||inputs.gapPi!==undefined;
    if(!hasGap){
      if(inputs.extrema!==undefined||inputs.omegaSign!==undefined)throw Error("请给出相邻特征点的横向距离或直接给出 ω。");
      return parameters;
    }
    if(parameters.amplitude===0)throw Error("振幅为零时曲线为常值，无法从峰谷或零点间距反求 ω。");
    if(inputs.gap!==undefined&&inputs.gapPi!==undefined)throw Error("请用 gap 或 π 的倍数 gapPi 中的一种给出间距。");
    let gap=inputs.gap;
    if(inputs.gapPi!==undefined){
      if(!Array.isArray(inputs.gapPi)||inputs.gapPi.length!==2||inputs.gapPi.some(x=>!Number.isSafeInteger(x)||x<=0))throw Error("请按正整数分子、分母给出 gapPi，例如 [1,2] 代表 π/2。");
      gap=Math.PI*inputs.gapPi[0]/inputs.gapPi[1];
    }
    const jumps={opposite_extrema:Math.PI,same_extrema:2*Math.PI,consecutive_zeros:Math.PI};
    if(!Object.hasOwn(jumps,inputs.extrema))throw Error("这段距离连接相邻峰与谷、同类极值，还是相邻零点？");
    if(!Number.isFinite(gap)||gap<=0)throw Error("请确认图上两相邻特征点的横向距离为正。");
    if(inputs.extrema==="consecutive_zeros"&&(parameters.offset??0)!==0)throw Error("正弦曲线有竖直平移时，相邻零点间距可能交替变化。请给出同类极值或具体相位。");
    if(!parameters.omega&&inputs.omegaSign!==1&&inputs.omegaSign!==-1)throw Error("给定间距可以确定 |ω|，请确认题设中 ω 的正负。");
    const inferred=(inputs.omegaSign??Math.sign(parameters.omega))*jumps[inputs.extrema]/gap;
    if(parameters.omega!==undefined&&Math.abs(parameters.omega-inferred)>1e-9*Math.max(1,Math.abs(inferred)))throw Error("当前 ω 与给定的相邻极值或零点间距不一致，请确认哪一项是已知条件。");
    return {...parameters,omega:inferred};
  }
  function piAngle(radians) {
    const part=radians/Math.PI;
    for(let d=1;d<=360;d++){
      const n=Math.round(part*d);
      if(Math.abs(part-n/d)>8*Number.EPSILON*Math.abs(part))continue;
      if(n===0)return "0";
      return (n<0?"−":"")+(Math.abs(n)===1?"":Math.abs(n))+"π"+(d===1?"":"/"+d);
    }
    return format(radians)+" rad";
  }
  function sineLabel({amplitude,omega,phase,offset}) {
    const coeff=n=>n===1?"":n===-1?"−":format(n);
    const arg=coeff(omega)+"x"+(phase===0?"":phase<0?" − "+piAngle(-phase):" + "+piAngle(phase));
    return coeff(amplitude)+"sin("+arg+")"+(offset===0?"":(offset<0?" − ":" + ")+format(Math.abs(offset)));
  }
  function compareSines(p,inputs) {
    const ref=inputs.reference;
    if(inputs.transformation!==undefined&&typeof inputs.transformation!=="boolean")throw Error("请确认是否展示正弦图像变换。");
    assertKeys(ref,["amplitude","omega","phase","offset"]);
    if(!["amplitude","omega","phase","offset"].every(k=>Number.isFinite(ref[k]))||Math.abs(ref.amplitude)>100||Math.abs(ref.offset)>100||Math.abs(ref.phase)>50||Math.abs(ref.omega)>1000)
      throw Error("请给出参照曲线的 amplitude、omega、phase（弧度）和 offset，并核对取值范围。");
    const target={amplitude:p.amplitude,omega:p.omega,phase:p.phasePi*Math.PI,offset:p.offset};
    const f=(wave,x)=>wave.amplitude*Math.sin(wave.omega*x+wave.phase)+wave.offset;
    const period=wave=>(wave.omega && wave.amplitude)?2*Math.PI/Math.abs(wave.omega):null;
    const periods=[period(target),period(ref)].filter(v=>v!==null);
    if(periods.some(v=>!Number.isFinite(v*2)))throw Error("角频率过于接近零，无法在当前精度下比较周期。");
    const width=periods.length?Math.min(Math.max(...periods),4*Math.min(...periods)):2*Math.PI;
    const lo=p.probe-width*.64,hi=p.probe+width*.64;
    const sample=wave=>Array.from({length:401},(_,i)=>{const x=lo+(hi-lo)*i/400;return [x,f(wave,x)];});
    const yMin=Math.min(...[target,ref].map(w=>w.offset-Math.abs(w.amplitude)));
    const yMax=Math.max(...[target,ref].map(w=>w.offset+Math.abs(w.amplitude)));
    const pad=Math.max(.35,.14*(yMax-yMin));
    const y=f(target,p.probe),base=f(ref,p.probe);
    const phaseShift=period(target)===null?null:-target.phase/target.omega;
    const sameOmega=target.omega===ref.omega && period(ref)!==null && phaseShift!==null;
    const shift=sameOmega?(ref.phase-target.phase)/target.omega:null;
    const shiftText=t=>t===0?"两个同相位点横坐标重合。":"绿线同相位点在蓝线的"+(t<0?"左侧 ":"右侧 ")+piAngle(Math.abs(t))+"。";
    const readings=[reading("phaseRadians","当前初相",target.phase,"rad"),reading("functionValue","绿线探针值",y),
      reading("referenceValue","蓝线探针值",base),reading("valueDifference","两曲线纵差",y-base)];
    if(shift!==null)readings.push(reading("relativeShiftPi","相对横移（向右为正）",shift/Math.PI,"π"));
    if(period(target)!==null)readings.push(reading("period","绿线周期",period(target),"rad"));
    if(period(ref)!==null)readings.push(reading("referencePeriod","蓝线周期",period(ref),"rad"));
    const lines=[line(sample(ref),"blue",{dash:true}),line(sample(target),"mint")];
    const marks=[marker(p.probe,y,"F",{dragX:"probe",color:"mint"}),marker(p.probe,base,"G",{dragX:"probe",color:"blue"})];
    const details=["相位滑杆每一单位代表 π 弧度。保持 A、ω、d 不变时，初相变化 Δφ，同一相位点横移 −Δφ/ω。",
      "F 与 G 在同一横坐标取值。蓝色虚线保留题设参数，两条曲线重合的地方可用探针读数核对。"];
    let visibleShift=false;
    if(sameOmega){
      const refX=-ref.phase/ref.omega,T=period(ref);
      const first=Math.ceil((Math.max(lo,lo-shift)-refX)/T);
      const last=Math.floor((Math.min(hi,hi-shift)-refX)/T);
      const sourcePhaseX=refX+Math.max(first,Math.min(last,Math.round((p.probe-refX)/T)))*T;
      const destPhaseX=sourcePhaseX+shift;
      visibleShift=first<=last && Math.abs(shift)>(hi-lo)/400;
      if(visibleShift){
        const level=yMin-pad*.48;
        lines.push(line([[sourcePhaseX,ref.offset],[sourcePhaseX,level],[destPhaseX,level],[destPhaseX,target.offset]],"amber",{dash:true}));
        marks.push(marker(destPhaseX,level,"横移 "+piAngle(Math.abs(shift)),{color:"amber"}));
      }
      details.push("取相同正弦自变量 ωx＋φ，可求得横坐标差 (φ蓝−φ绿)/ω。正弦函数有周期，图中保留滑杆当前选择的相位分支。");
    }
    let correspondence=false,transformSummary="";
    if(inputs.transformation&&target.omega&&ref.omega&&ref.amplitude){
      const scaleX=ref.omega/target.omega,shiftX=(ref.phase-target.phase)/target.omega;
      const scaleY=target.amplitude/ref.amplitude,shiftY=target.offset-scaleY*ref.offset;
      transformSummary="横坐标乘 "+format(scaleX)+(shiftX===0?"，无横移":"，再向"+(shiftX<0?"左":"右")+"移 "+piAngle(Math.abs(shiftX)))+"。纵坐标乘 "+format(scaleY)+(shiftY===0?"，无竖移。":"，再向"+(shiftY<0?"下":"上")+"移 "+format(Math.abs(shiftY))+"。");
      readings.push(reading("horizontalScale","横坐标倍率",scaleX),reading("horizontalShiftPi","再横移（右为正）",shiftX/Math.PI,"π"),reading("verticalScale","纵坐标倍率",scaleY),reading("verticalShift","再竖移（上为正）",shiftY));
      const refX=(Math.PI/2-ref.phase)/ref.omega,newX=scaleX*refX+shiftX;
      if([refX,newX].every(x=>x>=lo&&x<=hi)){
        const G=[refX,ref.offset+ref.amplitude],F=[newX,target.offset+target.amplitude];
        lines.push(line([G,F],"amber",{dash:true}));marks.push(marker(...G,"G₁",{color:"blue"}),marker(...F,"F₁",{color:"mint"}));correspondence=true;
      }
      details.push("比较同一正弦自变量的点：绿线横坐标 = "+format(scaleX)+" × 蓝线横坐标 + ("+piAngle(shiftX)+")；绿线纵坐标 = "+format(scaleY)+" × 蓝线纵坐标 + ("+format(shiftY)+")。");
    }
    return {formula:"f(x) = "+sineLabel(target)+"　·　g(x) = "+sineLabel(ref),
      summary:transformSummary||"绿线初相 "+piAngle(target.phase)+"。"+(sameOmega?shiftText(shift):"改变绿线初相，观察两个探针读数。"),
      details,exact:{targetPhase:piAngle(target.phase),referencePhase:piAngle(ref.phase),...(shift!==null&&{relativeShift:piAngle(shift)})},readings,
      diagram:plot([lo,hi,yMin-pad,yMax+pad],lines,marks,{xlabel:"x / rad",piTicks:true}),
      legend:[["mint","f · 可调曲线"],["blue","g · 固定参照"],...(correspondence?[["amber","相位 π/2 的对应点"]]:visibleShift?[["amber","同相位点横移"]]:[])]};
  }
  function sine(p,inputs) {
    assertKeys(inputs,["extrema","gap","gapPi","omegaSign","reference","transformation"]);
    if(inputs.reference!==undefined)return compareSines(p,inputs);
    if(inputs.transformation)throw Error("图像变换需要一条确定的参照曲线。");
    const {amplitude:A,omega:w,phase,offset,probe}=p,
      evaluate=x=>A*Math.sin(w*x+phase)+offset,diff=x=>A*w*Math.cos(w*x+phase);
    const period=w!==0&&A!==0?2*Math.PI/Math.abs(w):null;
    if(period!==null&&!Number.isFinite(2*period))throw Error("ω 过于接近零，当前精度无法画出完整周期。");
    const width=period??(2*Math.PI),center=p.probe,lo=center-.65*width,hi=center+.65*width;
    const y=evaluate(probe),slope=diff(probe),scale=Math.max(1,Math.abs(A)),pad=.28*scale;
    const samples=Array.from({length:301},(_,i)=>{const x=lo+(hi-lo)*i/300;return [x,evaluate(x)];});
    const marks=[marker(probe,y,"T",{dragX:"probe",color:"amber"})],lines=[line([[lo,offset],[hi,offset]],"dim",{dash:true}),line(samples)];
    let note="当前函数取常值，基波周期不唯一。";
    if(period){
      const peak=phaseX=> (phaseX-phase)/w;
      const from=Math.floor((Math.min(w*lo+phase,w*hi+phase)-Math.PI/2)/Math.PI);
      const to=Math.ceil((Math.max(w*lo+phase,w*hi+phase)-Math.PI/2)/Math.PI);
      for(let k=from;k<=to;k++){
        const x=peak(Math.PI/2+k*Math.PI);if(x<lo||x>hi)continue;
        const value=offset+A*(k%2===0?1:-1);marks.push(marker(x,value,value>offset?"峰":"谷",{color:"blue"}));
        lines.push(line([[x,offset],[x,value]],"blue",{dash:true}));
      }
      note="相邻峰与谷之间恰好相隔 T/2 = π/|ω|。同类极值间隔一个周期。";
    }
    const tangentWidth=width*.07;lines.push(line([[probe-tangentWidth,y-tangentWidth*slope],[probe+tangentWidth,y+tangentWidth*slope]],"amber",{dash:true}));
    return {formula:"f(x) = "+format(A)+" sin("+format(w)+"x "+(phase<0?"− ":"+ ")+format(Math.abs(phase))+") "+(offset<0?"− ":"+ ")+format(Math.abs(offset)),
      summary:period?"ω = "+format(w)+"，周期 T = "+format(period)+"，相邻峰谷横距 "+format(period/2)+"。":note,
      details:[note,"横轴和相位均用弧度。虚线连接曲线极值与中线，短黄虚线为当前探针切线。"],
      exact:period?{period:"2π/|ω|",oppositeExtremaGap:"π/|ω|"}:{},
      readings:[reading("frequencyFactor","ω",w),reading("functionValue","探针函数值",y),reading("derivative","切线斜率",slope),
        ...(period?[reading("period","周期",period),reading("oppositeGap","峰谷横距",period/2)]:[])],
      diagram:plot([lo,hi,offset-scale-pad,offset+scale+pad],lines,marks,{xlabel:"x / rad",piTicks:true}),
      legend:[["mint","正弦曲线"],["blue","相邻极值"],["amber","切线"]]};
  }
  function circles(p,inputs) {
    assertKeys(inputs,[]);
    const O=[p.x1,p.y1],Q=[p.x2,p.y2],dx=p.x2-p.x1,dy=p.y2-p.y1,d=Math.hypot(dx,dy);
    const marks=[marker(...O,"O₁",{dragX:"x1",dragY:"y1"}),marker(...Q,"O₂",{dragX:"x2",dragY:"y2",color:"blue"})];
    const paths=[line(arc(O,p.r1),"mint"),line(arc(Q,p.r2),"blue"),line([O,Q],"dim",{dash:true})];
    const tol=32*Number.EPSILON*Math.max(1,p.r1,p.r2,d);
    let count=0,name="外离",chord=null;
    if(d===0){name=p.r1===p.r2?"重合":"同心不等半径";if(p.r1===p.r2)count=null;}
    else if(d<p.r1+p.r2+tol && d>Math.abs(p.r1-p.r2)-tol) {
      const u=dx/d,v=dy/d,a=(p.r1*p.r1-p.r2*p.r2+d*d)/(2*d),j=O[0]+u*a,k=O[1]+v*a;
      const tangent=Math.abs(d-p.r1-p.r2)<=tol||Math.abs(d-Math.abs(p.r1-p.r2))<=tol;
      const height=tangent?0:Math.sqrt(Math.max(0,p.r1*p.r1-a*a));
      count=tangent?1:2;name=tangent?(d>=Math.max(p.r1,p.r2)?"外切":"内切"):"两点相交";chord=2*height;
      marks.push(marker(j-v*height,k+u*height,"A",{color:"amber"}));
      if(!tangent){marks.push(marker(j+v*height,k-u*height,"B",{color:"amber"}));paths.push(line([[j-v*height,k+u*height],[j+v*height,k-u*height]],"amber"));}
    }else if(d<Math.abs(p.r1-p.r2)){name="内含";}
    const x0=Math.min(p.x1-p.r1,p.x2-p.r2),x1=Math.max(p.x1+p.r1,p.x2+p.r2);
    const y0=Math.min(p.y1-p.r1,p.y2-p.r2),y1=Math.max(p.y1+p.r1,p.y2+p.r2),b=.12*Math.max(x1-x0,y1-y0);
    return {formula:"|r₁ − r₂| ≤ d ≤ r₁ + r₂",summary:"两圆的位置关系为"+name+"。"+(count===null?"交点无穷多。":"共同点有 "+count+" 个。"),readings:[reading("distance","圆心距 d",d),...(count!==null?[reading("intersections","交点个数",count)]:[]),...(chord!==null?[reading("commonChord","公共弦长",chord)]:[])],
      details:["拖动圆心时，半径与所属圆保持。相交时 O₁O₂ 垂直平分公共弦；相切时 A、B 合为一点。"],
      diagram:plot([x0-b,x1+b,y0-b,y1+b],paths,marks,{equal:true}),legend:[["mint","圆 O₁"],["blue","圆 O₂"],["amber","共同点 / 公共弦"]]};
  }
  return {
    sine_wave:{title:sceneInputs.reference!==undefined?"正弦曲线 · 相位对照":"正弦曲线与峰谷间距",fields:{
      ...(sceneInputs.reference!==undefined&&{phasePi:field("初相 φ / π",-12,12,1/12,0)}),
      amplitude:field("振幅系数 A",-100,100,.05,1),omega:field("角频率 ω",-1000,1000,.05),
      ...(sceneInputs.reference===undefined&&{phase:field("初相（rad）",-50,50,.025,0)}),
      offset:field("竖直平移",-100,100,.05,0),probe:field("探针 x（rad）",-100,100,.025,0)},prepare:prepareSine,solve:sine},
    circle_line_distance:{title:"点到直线与圆的位置",fields:{cx:field("点 O 横坐标",-1e3,1e3,.05),cy:field("点 O 纵坐标",-1e3,1e3,.05),a:field("直线系数 a",-1000,1000,.1),b:field("直线系数 b",-1000,1000,.1),c:field("直线常数 c",-1e5,1e5,.1),radius:field("半径（单点取0）",0,1e3,.05,0)},prepare:prepareCircleLine,solve:circleLine},
    circle_intersections:{title:"两圆位置与公共弦",fields:{x1:coord("O₁ 横坐标"),y1:coord("O₁ 纵坐标"),r1:field("第一圆半径 r₁",.001,30,.05),x2:coord("O₂ 横坐标"),y2:coord("O₂ 纵坐标"),r2:field("第二圆半径 r₂",.001,30,.05)},solve:circles},
    unit_circle:{title:"单位圆与三角函数",fields:{angle:field("角 θ（°）",-720,720,1)},solve:circle},
    vector_complex:{title:"向量投影与复数旋转",fields:{ux:coord("u 的横坐标"),uy:coord("u 的纵坐标"),vx:coord("v 的横坐标"),vy:coord("v 的纵坐标"),angle:field("旋转角 θ（°）",-720,720,1,0)},solve:vector},
    triangle_construction:{title:"三角形的约束构造",fields:{ax:coord("A 横坐标"),ay:coord("A 纵坐标"),bx:coord("B 横坐标"),by:coord("B 纵坐标"),cx:coord("C 横坐标"),cy:coord("C 纵坐标"),stage:{...integer("辅助线",0,2,1),choices:["原图","作高","角平分线"]},rotation:field("绕 A 旋转（°）",-180,180,1,0)},solve:triangle}
  };
}
