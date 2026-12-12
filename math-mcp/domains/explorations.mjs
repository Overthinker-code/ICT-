// The MCP and the offline iframe execute the same model. The rendered page
// receives coefficients, not executable expressions supplied by the learner.
export function explorationDomains(h) {
  const {field,format:f,marker:mark,line,plot,reading:read}=h;
  const sample=(fn,lo,hi)=>Array.from({length:361},(_,i)=>fn(lo+(hi-lo)*i/360));
  function ellipse(p,inputs,{focus}={}) {
    h.assertKeys(inputs,[]);
    const {rx,ry,angle}=p;
    const a=Math.max(rx,ry), b=Math.min(rx,ry);
    const c=Math.sqrt((a-b)*(a+b)), wide=rx>=ry;
    const point=t=>[rx*Math.cos(t),ry*Math.sin(t)];
    const quadrant=angle/90;
    const [x,y]=Number.isInteger(quadrant)?[[rx,0],[0,ry],[-rx,0],[0,-ry]][((quadrant%4)+4)%4]:point(angle*Math.PI/180);
    const left=wide?[-c,0]:[0,-c], right=wide?[c,0]:[0,c];
    const r1=Math.hypot(x-left[0],y-left[1]),r2=Math.hypot(x-right[0],y-right[1]);
    const series=[line(sample(point,0,2*Math.PI),"ink"),
      line([left,[x,y]],focus==="foci"?"dim":"blue",{dash:focus==="foci"}),
      line([right,[x,y]],focus==="foci"?"dim":"rose",{dash:focus==="foci"})];
    const marks=c===0?[mark(0,0,"F₁=F₂",{color:"blue"})]:
      [mark(...left,"F₁",{color:"blue"}),mark(...right,"F₂",{color:"rose"})];
    marks.push(mark(x,y,"P",{color:"amber",dragAngle:"angle",radii:[rx,ry]}));
    return {
      diagram:plot([-rx-.24*a,rx+.24*a,-ry-.24*a,ry+.24*a],series,marks,{equal:true}),
      readings:[read("c","半焦距 c",c),read("r1","PF₁",r1),read("r2","PF₂",r2),read("sum","两段之和",r1+r2),read("twiceA","长轴长 2a",2*a)],
      formula:"x² / "+f(rx*rx)+" + y² / "+f(ry*ry)+" = 1",
      summary:"P ("+f(x)+", "+f(y)+")　"+f(r1)+" + "+f(r2)+" ≈ "+f(2*a),
      details:[c===0?"两条半轴相等，焦点在圆心重合。":"焦点在"+(wide?"横轴":"纵轴")+"上，半焦距 c = √(a² − b²)。",
        "沿椭圆拖动 P，比较两段焦半径。点的位置用参数角表示。"],
      legend:[["blue","PF₁"],["rose","PF₂"],["amber","拖动 P"]]
    };
  }
  function polynomialTerm(coefficient,power) {
    return coefficient===0?"0":(coefficient===1?"":coefficient===-1?"−":f(coefficient))+power;
  }
  function intersections(p,inputs,{focus}={}) {
    h.assertKeys(inputs,["variable"]);
    const {a,m,b}=p, variable=inputs.variable??"b";
    if(!["b","m"].includes(variable))throw Error("请确认正在比较截距 b 还是斜率 m。");
    const flat=a===0;
    const critical=flat?null:-(m*m)/(4*a);
    const raw=m*m+4*a*b;
    const mag=flat||a*b>0?null:2*Math.sqrt(-a*b);
    // A representable value on either side of tangency must keep its actual sign.
    const tangent=!flat&&(b===critical || (mag!==null&&Math.abs(m)===mag));
    const delta=tangent?0:raw===0&&!flat?4*a*(b-critical):raw;
    let roots=[],infinite=false;
    if(flat) {
      if(m!==0)roots=[-b/m];else infinite=b===0;
    }else if(delta===0)roots=[m/(2*a)];
    else if(delta>0){
      // The product of the roots is -b/a; this avoids cancellation at a small root.
      const q=(m+(m<0?-1:1)*Math.sqrt(delta))/2;
      roots=[q/a,-b/q].sort((u,v)=>u-v);
    }
    const fixed=variable==="m";
    const turningX=flat?0:m/(2*a);
    const xs=[0,...roots,turningX],ys=[0,b,...roots.map(x=>m*x+b),a*turningX**2];
    if(![...xs,...ys].every(Number.isFinite))throw Error("交点坐标超出数值精度，请缩放坐标单位。");
    const handleX=roots.some(x=>Math.abs(x-1)<.08)?-1:1;
    if(fixed){xs.push(handleX);ys.push(m*handleX+b);}
    const xpad=Math.max(2,(Math.max(...xs)-Math.min(...xs))*.22);
    const ypad=Math.max(3,(Math.max(...ys)-Math.min(...ys))*.25);
    const lo=Math.min(...xs)-xpad,hi=Math.max(...xs)+xpad;
    const bounds=[lo,hi,Math.min(...ys)-ypad,Math.max(...ys)+ypad];
    const marks=roots.map((x,i)=>mark(x,m*x+b,roots.length===1&&!flat?"T":i?"B":"A",{color:"blue"}));
    marks.push(mark(0,b,"b",fixed?{color:"amber"}:{dragY:"b",color:"amber"}));
    if(fixed)marks.push(mark(handleX,m*handleX+b,"转动直线",{dragY:"m",originY:b,scaleY:handleX,color:"amber"}));
    const series=[line(sample(x=>[x,a*x*x],lo,hi),"mint"),line([[lo,m*lo+b],[hi,m*hi+b]],"amber")];
    if(!flat&&focus==="tangency"&&delta!==0){
      const tangents=fixed?(mag===null?[]:[...new Set([-mag,mag])].map(s=>[s,b])):[[m,critical]];
      for(const [s,k] of tangents)series.push(line([[lo,s*lo+k],[hi,s*hi+k]],"dim",{dash:true}));
    }
    const lineFormula=m===0?f(b):polynomialTerm(m,"x")+(b===0?"":(b<0?" − ":" + ")+f(Math.abs(b)));
    const exact={roots,coincident:infinite,criticalIntercept:critical,criticalSlopeMagnitude:mag};
    const readings=[...(!flat?[read("delta","判别式 Δ",delta),...(fixed?[read("fixedIntercept","固定截距 b",b)]:[read("critical","相切时的 b",critical)])]:[]),
      ...(fixed&&mag!==null?[read("slopeMagnitude","相切时 |m|",mag)]:[]),
      ...(!infinite?[read("count","交点数",roots.length)]:[])];
    const summary=infinite?"两条直线均为 y = 0，所有点都重合，有无穷多个交点。":roots.length?
      "交点　"+roots.map(x=>"("+f(x)+", "+f(m*x+b)+")").join("、"):flat?"两条水平线平行，没有交点。":"Δ < 0，两条曲线没有实交点。";
    return {diagram:plot(bounds,series,marks),...(fixed&&{controls:["m","a"]}),readings,exact,formula:"y = "+polynomialTerm(a,"x²")+"　　y = "+lineFormula,summary,
      details:flat?["a = 0 时第一条曲线成为横轴。用 mx+b=0 求两条直线的交点。"]:
        [fixed?"改变斜率 m，观察直线绕纵轴截距旋转。":"拖动纵轴截距 b，观察直线平移。","联立得到 ax²−mx−b=0，判别式 Δ=m²+4ab。"],
      legend:[["mint",flat?"横轴 y = 0":"抛物线"],["amber",fixed?"拖动金点改变斜率":"直线与截距"],["blue","交点"]]};
  }
  function timeAtDistance(p,position) {
    const reactionDistance=p.v*p.reaction,brakingDistance=p.v*p.v/(2*p.decel);
    if(p.v===0)return 0;
    const x=Math.max(0,Math.min(reactionDistance+brakingDistance,position));
    if(x>=reactionDistance+brakingDistance)return p.reaction+p.v/p.decel;
    if(x<=reactionDistance)return x/p.v;
    // The rationalized inverse is stable just after the brake is applied.
    const d=x-reactionDistance;
    if(d>=brakingDistance)return p.reaction+p.v/p.decel;
    return p.reaction+2*d/(p.v+Math.sqrt(Math.max(0,p.v*p.v-2*p.decel*d)));
  }
  function stop(p,inputs,{focus}={}) {
    h.assertKeys(inputs,[]);
    const {v,reaction,decel,time}=p;
    const brake=v/decel,end=v===0?0:reaction+brake,first=v*reaction,second=v*brake/2,total=first+second;
    const elapsed=Math.min(Math.max(0,time-reaction),brake);
    const at=time>=end?0:v-elapsed*decel;
    const distance=time>=end?total:v*Math.min(time,reaction)+elapsed*(v+at)/2;
    const phase=time>=end?"已经停稳":time<reaction?"反应阶段":"制动阶段";
    const right=Math.max(end,time,1)*1.08,top=Math.max(1,v)*1.22;
    const fills=[{color:"blue",alpha:focus==="braking"?"28":"49",points:[[0,0],[0,v],[reaction,v],[reaction,0]]},
      {color:"rose",alpha:focus==="reaction"?"28":"49",points:[[reaction,0],[reaction,v],[end,0]]}];
    const lines=v===0?[]:[line([[0,v],[reaction,v]],"blue"),line([[reaction,v],[end,0]],"rose")];
    lines.push(line([[end,0],[right,0]],"dim",{dash:true}),line([[time,0],[time,at]],"amber",{dash:true}));
    const drive={distance,total,reactionDistance:first,brakingDistance:second,end,time,speed:at,phase};
    return {
      diagram:plot([-.04*right,right,-.12*top,top],lines,[mark(time,at,"P",{color:"amber",dragX:"time"})],{fills,drive,xlabel:"t / s",ylabel:"v / (m/s)"}),
      readings:[read("reactionDistance","反应距离",first,"m"),read("brakingDistance","制动距离",second,"m"),
        read("total","总路程",total,"m"),read("stopTime","停车时刻",end,"s"),read("speedNow","当前速度",at,"m/s"),read("traveled","当前路程",distance,"m"),
        read("timeNow","观察时刻",time,"s")],
      formula:"停车路程 = v₀ t₀ + v₀² / (2a)",
      summary:"第 "+f(time)+" s　"+phase+"，已行驶 "+f(distance)+" m。",
      details:["车辆按匀速反应、匀减速制动两个阶段运动。拖动车或图上的 P 可以回看同一时刻。",
        "速度图下矩形与三角形的面积分别为反应距离和制动距离。停车后速度为零，车的位置保持不变。"],
      legend:[["blue","反应阶段"],["rose","制动阶段"],["amber","观察点 P"]]};
  }
  return {
    ellipse_foci:{title:"椭圆的两条焦半径",fields:{rx:field("横向半轴",.1,100,.1),ry:field("纵向半轴",.1,100,.1),
      angle:field("参数角 θ（°）",0,360,.5,48)},solve:ellipse},
    parabola_line:{title:"直线与抛物线的交点",fields:{a:field("二次项 a",-100,100,.05),m:field("直线斜率 m",-100,100,.1),
      b:field("截距 b",-5000,5000,.05)},solve:intersections},
    stopping_distance:{title:"反应与制动的速度图",fields:{v:field("初速度（m/s）",0,80,.1),
      reaction:field("反应时间（s）",0,10,.05),decel:field("减速度大小（m/s²）",.05,20,.1),time:field("观察时刻（s）",0,1800,.01,0)},timeAtDistance,solve:stop}
  };
}
