export function functionDomains(h) {
  const {field,format,reading,line,marker,plot,assertKeys,compactIntervals}=h;
  const weight=(label,initial)=>field(label,-1000,1000,.05,initial);
  const probe=weight("切点横坐标");
  const relation=(a,b,op)=>({eq:a===b,gt:a>b,ge:a>=b,lt:a<b,le:a<=b})[op];
  const signs={eq:"=",gt:">",ge:"≥",lt:"<",le:"≤"};
  const interval=(lo,hi,lClosed=false,rClosed=false)=>({lo,hi,lClosed,rClosed});
  const admits=(i,x)=>(x>i.lo||i.lClosed&&x===i.lo)&&(x<i.hi||i.rClosed&&x===i.hi);
  function intersect(i,j) {
    const lo=Math.max(i.lo,j.lo),hi=Math.min(i.hi,j.hi);
    const lClosed=admits(i,lo)&&admits(j,lo),rClosed=admits(i,hi)&&admits(j,hi);
    return lo<hi||lo===hi&&lClosed&&rClosed ? interval(lo,hi,lClosed,rClosed) : null;
  }
  function requestedDomain(d) {
    if(d===undefined) return interval(-Infinity,Infinity);
    assertKeys(d,["min","max","includeMin","includeMax"]);
    for(const k of ["min","max"]) if(k in d && (!Number.isFinite(d[k]) || Math.abs(d[k])>1e5)) throw Error("定义域端点须为有限数值，未指定的一侧可以省略。");
    for(const k of ["includeMin","includeMax"]) if(k in d && typeof d[k]!=="boolean") throw Error("请确认区间端点是否包含。");
    const lo=d.min??-Infinity,hi=d.max??Infinity;
    const lc=Number.isFinite(lo)&&(d.includeMin??true),rc=Number.isFinite(hi)&&(d.includeMax??true);
    if(lo>hi || lo===hi&&!(lc&&rc)) throw Error("题设区间为空，请核对左右端点。");
    return interval(lo,hi,lc,rc);
  }
  function quadraticRoots(a,b,c) {
    if(a===0) return b===0?[]:[-c/b];
    const det=b*b-4*a*c;
    if(det<0) return [];
    if(det===0) return [-b/(2*a)];
    const q=-.5*(b+(b<0?-1:1)*Math.sqrt(det));
    return [q/a,c/q].sort((x,y)=>x-y);
  }
  function interior(a,b) {
    if(!Number.isFinite(a)) return Number.isFinite(b)?b-Math.max(1,Math.abs(b)*.5):0;
    if(!Number.isFinite(b)) return a+Math.max(1,Math.abs(a)*.5);
    return (a+b)/2;
  }
  function solveInterval(piece,d,level,op) {
    const roots=piece.roots.filter(x=>admits(d,x));
    if(piece.constant!==undefined) return {roots,all:piece.constant===level,solution:relation(piece.constant,level,op)?[d]:[]};
    const inner=roots.filter(x=>x>d.lo&&x<d.hi);
    const points=[d.lo,...inner,d.hi].filter((v,i,a)=>i===0||v!==a[i-1]);
    const solution=[];
    for(let i=0;i<points.length;i++) {
      const x=points[i];
      if(Number.isFinite(x)&&admits(d,x)){
        const delta=roots.includes(x)?0:piece.delta?piece.delta(x):piece.f(x)-level;
        if(relation(delta,0,op)) solution.push(interval(x,x,true,true));
      }
      if(i+1<points.length) {
        const mid=interior(x,points[i+1]),value=piece.delta?piece.delta(mid):piece.f(mid)-level;
        if(relation(value,0,op))solution.push(interval(x,points[i+1]));
      }
    }
    return {roots,all:false,solution};
  }
  function normalize(arr) {
    const out=[];
    for(const s of arr.sort((a,b)=>a.lo-b.lo||a.hi-b.hi)) {
      const last=out.at(-1);
      if(last&&last.hi===s.lo&&(last.rClosed||s.lClosed)) {last.hi=s.hi;last.rClosed=s.rClosed;}
      else out.push({...s});
    }
    return out;
  }
  function polynomial(p){
    const {a,b,c,level}=p;const f=x=>a*x*x+b*x+c;
    return {pieces:[{range:interval(-Infinity,Infinity),f,df:x=>2*a*x+b,roots:quadraticRoots(a,b,c-level),...(a===0&&b===0?{constant:c}:{})}],
      formula:"f(x) = "+format(a)+"x² "+signed(b)+"x "+signed(c),
      details:[a===0?(b===0?"二次项和一次项系数均为零，函数为常值。":"二次项系数为零，当前为一次函数。"):"顶点 ("+format(-b/(2*a))+", "+format(f(-b/(2*a)))+")，判别式 Δ = "+format(b*b-4*a*(c-level))+"。"],
      width:[-5,5]};
  }
  function signed(x){return (x<0?"− ":"+ ")+format(Math.abs(x));}
  function rational(p){
    const {a,h:pole,k,level}=p,df=x=>-a/(x-pole)**2,f=x=>a/(x-pole)+k;
    const fn={f,df,roots:level!==k&&a!==0?[pole+a/(level-k)]:[],...(a===0?{constant:k}:{})};
    return {pieces:[{...fn,range:interval(-Infinity,pole)},{...fn,range:interval(pole,Infinity)}],
      formula:"f(x) = "+format(a)+" / "+(pole===0?"x":"(x "+signed(-pole)+")")+(k===0?"":" "+signed(k)), guides:a!==0?[pole]:[],
      holes:a===0?[marker(pole,k,"空点",{hollow:true})]:[],
      details:[a===0?"分子为零，原式在 x = "+format(pole)+" 仍未定义。":"竖直渐近线 x = "+format(pole)+"，水平渐近线 y = "+format(k)+"。"],
      width:[pole-5,pole+5]};
  }
  function logRatio(p){
    const {width:L,a,b,level}=p,c=L/2;
    function f(x){const t=x-c;return Math.log(x)-Math.log(L-x)+a*x+b*t**3;}
    function df(x){return L/(x*(L-x))+a+3*b*(x-c)**2;}
    function delta(x) {
      const t=x-c,z=t/c;
      if(Math.abs(z)>=.05)return f(x)-level;
      // Evaluate the first terms together at a degenerate central root (e.g. fifth order).
      let tail=0;for(let k=2;k<=10;k++)tail+=2*z**(2*k+1)/(2*k+1);
      return (a*c-level)+(2/c+a)*t+(2/(3*c**3)+b)*t**3+tail;
    }
    const u=quadraticRoots(-3*b,3*b*c*c-a,L+a*c*c);
    const turning=[...new Set(u.filter(v=>v>=0&&v<c*c).flatMap(v=>[c-Math.sqrt(v),c+Math.sqrt(v)]))].filter(x=>x>0&&x<L).sort((x,y)=>x-y);
    const endpoints=[0,...turning,L],roots=[];
    const classify=x=>{
      if(x===0) return -1;
      if(x===L) return 1;
      const value=delta(x);if(x===c)return Math.sign(value);
      const t=x-c,z=t/c;
      const scale=Math.abs(z)<.05?Math.abs(a*c-level)+Math.abs((2/c+a)*t)+Math.abs((2/(3*c**3)+b)*t**3)+Math.abs(z**5)
        :Math.max(1,Math.abs(level),Math.abs(a*x),Math.abs(b*t**3));
      return Math.abs(value)<=16*Number.EPSILON*scale?0:Math.sign(value);
    };
    // A uniform x-grid cannot resolve roots next to an open logarithmic endpoint.
    // In the coordinate U=ln(x/(L−x)), every monotone branch has finite brackets.
    const bound=2+Math.abs(level)+Math.abs(a)*L+Math.abs(b)*c**3;
    const logit=x=>x===0?-bound:x===L?bound:Math.log(x)-Math.log(L-x);
    const logistic=t=>t<0?L*Math.exp(t)/(1+Math.exp(t)):L/(1+Math.exp(-t));
    for(let i=0;i<endpoints.length-1;i++){
      const x0=endpoints[i],x1=endpoints[i+1],lower=classify(x0),upper=classify(x1);
      if(!lower) roots.push(x0);
      if(lower*upper>=0)continue;
      let lo=logit(x0),hi=logit(x1);
      for(let j=0;j<94;j++){
        const mid=(lo+hi)/2;if(mid===lo||mid===hi)break;
        const x=logistic(mid),value=Math.abs(mid)<.09?delta(x):mid+a*x+b*(x-c)**3-level;
        if(Math.sign(value)===lower)lo=mid;else hi=mid;
      }
      const x=logistic((lo+hi)/2);
      if(x===0||x===L)throw Error("交点非常接近开放的定义域端点，当前双精度无法区分，请调整参数或使用高精度求解。");
      roots.push(x);
    }
    return {pieces:[{range:interval(0,L),f,df,delta,roots:[...new Set(roots)]}],
      formula:"f(x) = ln[x / ("+format(L)+" − x)] "+signed(a)+"x "+signed(b)+"(x − "+format(c)+")³",
      guides:[0,L],width:[-.15*L,1.15*L],
      extraReads:[reading("symmetryX","对称中心横坐标",c),reading("symmetryY","对称中心纵坐标",a*c),
        ...(b===0?[reading("minDerivative","全定义域最小导数",2/c+a)]:[])],
      exact:{center:["L/2","aL/2"],increasingThresholdAtBZero:"a ≥ −4/L",centerCrossingThresholdAtAEqualsMinusFourOverL:"b ≥ −16/(3L³)"},
      details:["定义域为 (0, "+format(L)+")，f(c+t)+f(c−t)=2ac，c=L/2。中心为 ("+format(c)+", "+format(a*c)+")。",
        "当 b=0 时，f′ 的最小值为 a+4/L。因此 f′≥0 的充要条件是 a≥"+format(-2/c)+"。",
        "若要 f(x)>f(c) 恰在 x>c 成立且 a=−4/L，临界条件为 b≥−16/(3L³)。令 u=(x−c)/c，ln[(1+u)/(1−u)]=2(u+u³/3+u⁵/5+⋯)，由首个非零项定号。"]};
  }
  function piecewise(p,inputs){
    const segments=inputs.pieces;
    if(!Array.isArray(segments)||segments.length<1||segments.length>8)throw Error("请给出 1–8 段一次函数的区间和系数。");
    const pieces=segments.map(s=>{
      assertKeys(s,["min","max","includeMin","includeMax","slope","intercept"]);
      if(!Number.isFinite(s.slope)||!Number.isFinite(s.intercept)||Math.abs(s.slope)>1e5||Math.abs(s.intercept)>1e5)throw Error("每段请给出有限的 slope、intercept。");
      const {slope:m,intercept:k,...domain}=s,d=requestedDomain(domain);
      return {range:d,f:x=>m*x+k,df:()=>m,roots:m===0?[]:[(p.level-k)/m],...(m===0?{constant:k}:{})};
    }).sort((a,b)=>a.range.lo-b.range.lo);
    for(let i=1;i<pieces.length;i++) if(intersect(pieces[i-1].range,pieces[i].range)) throw Error("两段定义域重叠，请确认公共端点属于哪一段。");
    const finite=pieces.flatMap(x=>[x.range.lo,x.range.hi]).filter(Number.isFinite);
    const center=finite.length?(Math.min(...finite)+Math.max(...finite))/2:0;
    const half=Math.max(3,...finite.map(x=>1.3*Math.abs(x-center)));
    return {pieces,formula:"分段一次函数  f(x) = mᵢx + bᵢ",width:[center-half,center+half],
      details:["空心点表示该段不含端点，实心点表示包含端点。切线只在双侧导数存在时显示。"]};
  }
  function actualSlope(active, pieces, x, type) {
    if(!active) return undefined;
    if(x!==active.d.lo&&x!==active.d.hi) return active.part.df(x);
    const left=pieces.find(({d})=>d.lo<x&&d.hi===x),right=pieces.find(({d})=>d.lo===x&&d.hi>x);
    if(type!=="piecewise_linear"||!left||!right) return undefined;
    const f=active.part.f(x),dl=left.part.df(x),dr=right.part.df(x);
    return left.part.f(x)===f&&right.part.f(x)===f&&dl===dr ? dl:undefined;
  }
  function run(type,p,inputs,opts={}){
    assertKeys(inputs,type==="piecewise_linear"?["domain","relation","pieces"]:type==="reciprocal"?["domain","relation","focus","compareSides"]:["domain","relation"]);
    const asymptoteView=type==="reciprocal"&&inputs.focus==="asymptotes";
    if(inputs.compareSides!==undefined && (typeof inputs.compareSides!=="boolean"||!asymptoteView))throw Error("请在渐近线视图中确认是否比较两侧。");
    if(inputs.focus!==undefined&&!asymptoteView)throw Error("请确认要观察的渐近线。");
    const op=inputs.relation??"eq";if(!Object.hasOwn(signs,op))throw Error("比较方式应为 eq、gt、ge、lt 或 le。");
    const spec={quadratic:polynomial,reciprocal:rational,log_ratio:logRatio,piecewise_linear:piecewise}[type](p,inputs);
    const requested=requestedDomain(inputs.domain);
    const pieces=spec.pieces.map(part=>({d:intersect(requested,part.range),part})).filter(x=>x.d);
    if(!pieces.length)throw Error("题设区间与函数定义域没有交集，请核对区间。");
    const solved=pieces.map(({d,part})=>solveInterval(part,d,p.level,op));
    const roots=[...new Set(solved.flatMap(x=>x.roots))].sort((x,y)=>x-y);
    const infinite=solved.some((s,i)=>s.all&&pieces[i].d.lo<pieces[i].d.hi);
    for(let i=0;i<solved.length;i++)if(solved[i].all&&pieces[i].d.lo===pieces[i].d.hi&&!roots.includes(pieces[i].d.lo))roots.push(pieces[i].d.lo);
    const answer=normalize(solved.flatMap(s=>s.solution)),active=pieces.find(({d})=>admits(d,p.probe));
    const slope=actualSlope(active,pieces,p.probe,type);
    const f0=active?.part.f(p.probe);
    const compareBranches=asymptoteView&&inputs.compareSides===true;
    const probeGap=compareBranches?Math.abs(p.probe-p.h):0;
    let [xmin,xmax]=compareBranches?[p.h-2.5,p.h+2.5]:spec.width;
    if(Number.isFinite(requested.lo)&&Number.isFinite(requested.hi)){
      const pad=Math.max(.1,(requested.hi-requested.lo)*.09);xmin=requested.lo-pad;xmax=requested.hi+pad;
    }
    const mid=(xmin+xmax)/2,half=(xmax-xmin)/2/(opts.zoom??1);xmin=mid-half;xmax=mid+half;
    const paths=[],values=[],marks=[...(spec.holes||[])];
    const divisions=Math.min(1000,Math.max(100,opts.pixels||260));const shade=[];
    for(const {part,d} of pieces){
      const lo=Math.max(xmin,d.lo),hi=Math.min(xmax,d.hi); if(lo>hi)continue;
      const n=Math.max(3,Math.ceil(divisions*(hi-lo)/(xmax-xmin)));
      const fun=[],der=[];
      for(let j=0;j<=n;j++){
        // Reconstructing the endpoint arithmetically can overshoot a decimal pole.
        const x=type==="reciprocal"&&j===n?hi:lo+(hi-lo)*j/n;
        if(type==="reciprocal"&&!admits(d,x))continue;
        const y=part.f(x),dy=part.df(x);
        if(Number.isFinite(y)){fun.push([x,y]);values.push(y);}
        if(Number.isFinite(dy)) der.push([x,dy]);
      }
      if(compareBranches && p.a!==0 && (lo===p.h||hi===p.h)){
        const side=lo===p.h?1:-1,limit=Math.max(Math.abs(hi-p.h),Math.abs(lo-p.h));
        const outer=limit/Math.max(1,n)*3;
        const small=probeGap?Math.min(outer*.25,probeGap*.45):outer*.03;
        if(small>0 && small<outer){
          const samples=[...fun.map(([x])=>x)];
          const logs=Math.log(outer)-Math.log(small);
          for(let j=0;j<=48;j++)samples.push(p.h+side*Math.exp(Math.log(small)+logs*j/48));
          if(probeGap)samples.push(p.h+side*probeGap);
          fun.length=0;
          for(const x of [...new Set(samples)].sort((a,b)=>a-b)){
            if(x<lo||x>hi||!admits(d,x))continue;
            const y=part.f(x);if(Number.isFinite(y))fun.push([x,y]);
          }
        }
      }
      paths.push(line(fun));
      if(!asymptoteView)paths.push(line(der,"blue",{dash:true}));
      for(const [x,closed,origin] of [[d.lo,d.lClosed,"right"],[d.hi,d.rClosed,"left"]])if(Number.isFinite(x)){
        const y=part.f(x);if(Number.isFinite(y))marks.push(marker(x,y,"",{hollow:!closed,color:"mint",origin}));
      }
    }
    values.sort((a,b)=>a-b);
    const q=n=>values.length?values[Math.floor(n*(values.length-1))]:0;
    const displayedLevel=asymptoteView?p.k:p.level;
    // Keep the overview at a stable scale as the learner approaches the pole.
    // For very close samples the detail view below magnifies the actual x interval.
    const sideSpan=compareBranches&&probeGap>=.06?Math.abs(p.a/probeGap):0;
    const ymin=Math.min(q(.06),displayedLevel,0,...(Number.isFinite(sideSpan)&&sideSpan>0?[p.k-sideSpan]:[]));
    const ymax=Math.max(q(.94),displayedLevel,0,...(Number.isFinite(sideSpan)&&sideSpan>0?[p.k+sideSpan]:[]));
    const pad=Math.max(.6,(ymax-ymin)*.14);
    if(active&&(!asymptoteView||Number.isFinite(f0))){
      marks.push(marker(p.probe,f0,inputs.compareSides?(p.probe<p.h?"左 T":"右 T"):"T",{color:"amber",dragX:"probe"}));
      const w=(xmax-xmin)*.16;
      if(!asymptoteView&&Number.isFinite(slope)) paths.push(line([[p.probe-w,f0-w*slope],[p.probe+w,f0+w*slope]],"amber",{dash:true}));
    }
    if(asymptoteView){
      const guides=[];
      if(p.a!==0 && requested.lo<=p.h && p.h<=requested.hi)guides.push({axis:"x",value:p.h,label:"x = "+format(p.h),name:"竖直渐近线",color:"dim"});
      if(p.a!==0 && (!Number.isFinite(requested.lo)||!Number.isFinite(requested.hi)))guides.push({axis:"y",value:p.k,label:"y = "+format(p.k),name:"水平渐近线",color:"rose"});
      const pairs=[];
      let closeView;
      if(inputs.compareSides){
        const gap=Math.abs(p.probe-p.h),l=p.h-gap,r=p.h+gap;
        pairs.push(reading("sideGap","距竖线的横向距离",gap));
        if(gap>0&&l!==p.h&&r!==p.h&&admits(requested,l)&&admits(requested,r)){
          const lv=p.a/(l-p.h)+p.k,rv=p.a/(r-p.h)+p.k;
          pairs.push(reading("leftX","左探针 x",l),reading("leftValue","左侧函数值",lv),reading("rightX","右探针 x",r),reading("rightValue","右侧函数值",rv));
          if(l!==p.probe)marks.push(marker(l,lv,"左",{color:"blue"}));
          if(r!==p.probe)marks.push(marker(r,rv,"右",{color:"blue"}));
          const span=2.4*Math.abs(p.a/gap),left=p.h-3*gap,right=p.h+3*gap;
          if(p.a!==0&&gap<.06&&Number.isFinite(span*2)&&left<p.h&&right>p.h){
            const curves=[];
            for(const side of [-1,1]){
              const pts=[];
              for(let i=0;i<=100;i++){
                const offset=gap*(.35+i*.027);
                const x=p.h+side*offset;
                if(x===p.h||!admits(requested,x))continue;
                const y=p.a/(x-p.h)+p.k;if(Number.isFinite(y))pts.push([x,y]);
              }
              if(pts.length)curves.push(line(pts,"mint"));
            }
            closeView=plot([left,right,p.k-span,p.k+span],curves,[
              marker(l,lv,"左",{color:p.probe<p.h?"amber":"blue"}),
              marker(r,rv,"右",{color:p.probe>p.h?"amber":"blue"})],
              {asymptotes:guides,caption:"断点附近放大 · 两侧取样距离 "+format(gap)+"（坐标保留原单位）",xlabel:"x",ylabel:"y"});
          }
        }
      }
      if(compareBranches && (!active||!Number.isFinite(f0)||f0<ymin-pad||f0>ymax+pad)){
        const track=ymin-pad*.75;
        marks.push(marker(p.probe,track,active?"横坐标探针":"横坐标 · 无定义",{color:"amber",hollow:true,dragX:"probe",role:"probe-axis"}));
      }
      const summary=p.a===0?"当 x ≠ "+format(p.h)+" 时，曲线与 y = "+format(p.k)+" 重合。x = "+format(p.h)+" 处是空点。":
        guides.length?guides.map(g=>g.name+" "+g.label).join("，")+"。":"当前定义域不能趋近分母的零点或无穷远处。";
      return {formula:spec.formula,summary:summary+(!active?" 当前探针位于定义域外。":!Number.isFinite(f0)?" 函数值超出数值范围。":""),
        details:closeView?[...spec.details,"下图放大竖直渐近线附近的小区间。横坐标探针用来移动取样位置，函数值以曲线和读数为准。"]:spec.details,
        exact:spec.exact,roots,solution:answer.map(i=>({...i,lo:Number.isFinite(i.lo)?i.lo:null,hi:Number.isFinite(i.hi)?i.hi:null})),
        controls:["a","h","k","probe"],readings:[...pairs,...guides.map(g=>reading(g.axis==="x"?"verticalAsymptote":"horizontalAsymptote",g.name+" "+g.axis,g.value)),
          reading("probePosition","探针横坐标",p.probe),...(Number.isFinite(f0)?[reading("functionValue","探针函数值",f0)]:[])],
        diagram:plot([xmin,xmax,ymin-pad,ymax+pad],paths,marks,{asymptotes:guides}),...(closeView&&{secondary:closeView}),
        legend:[["mint","函数图像"],...guides.map(g=>[g.color,g.name+" "+g.label]),...(inputs.compareSides?[["blue","等距的另一侧"]]:[])],zoom:true};
    }
    for(const r of roots)marks.push(marker(r,p.level,"",{color:"rose"}));
    paths.unshift(line([[xmin,p.level],[xmax,p.level]],"rose",{dash:true}));
    for(const bound of spec.guides||[])paths.unshift(line([[bound,ymin-pad],[bound,ymax+pad]],"dim",{dash:true}));
    if(op!=="eq")for(const i of answer)shade.push([Math.max(xmin,i.lo),Math.min(xmax,i.hi)]);
    const readings=[reading("level","水平线",p.level),...(f0!==undefined?[reading("functionValue","切点函数值",f0)]:[]),
      ...(Number.isFinite(slope)?[reading("derivative","切点导数",slope)]:[]),...(!infinite?[reading("rootCount","实交点数",roots.length)]:[]),...(spec.extraReads||[])];
    return {formula:spec.formula,readings,summary:"f(x) "+signs[op]+" "+format(p.level)+" 的解集为 "+compactIntervals(answer)+"。",
      details:[...spec.details,...(!active?["当前探针位于定义域外。"]:!Number.isFinite(slope)?["当前点没有双侧导数。"]:[]), "定义域 "+compactIntervals(pieces.map(x=>x.d))+"。"],
      exact:spec.exact,roots,solution:answer.map(i=>({...i,lo:Number.isFinite(i.lo)?i.lo:null,hi:Number.isFinite(i.hi)?i.hi:null})),
      diagram:plot([xmin,xmax,ymin-pad,ymax+pad],paths,marks,{shades:shade}),legend:[["mint","原函数"],["blue","导函数"],["rose","水平线"],["amber","切线"]],zoom:true};
  }
  function logCriteria(p,inputs,opts){
    assertKeys(inputs,[]);
    const c=p.width/2,target=p.target,forcedA=target/c,s=2+target;
    const lowerA=-2/c;
    let lowerB,strict=false,criticalX,conclusion;
    if(s===0){
      lowerB=-2/(3*c**3);conclusion="b ≥ "+format(lowerB)+"，端点取到";
    }else if(s<0){
      conclusion="不存在合适的 b，因为中心处一阶导数为负";
    }else{
      // At v=u², F(v)=s/v+2/3+2v/5+2v²/7+... is strictly convex.
      const derivativeSign=u=>{
        if(u<.05){let sum=-2*s;for(let k=2;k<=10;k++)sum+=4*(k-1)*u**(2*k)/(2*k+1);return sum;}
        return u*(2/(1-u*u)+target)-3*(Math.log1p(u)-Math.log1p(-u)+target*u);
      };
      let l=0,r=1;for(let i=0;i<70;i++){const m=(l+r)/2;if(derivativeSign(m)<0)l=m;else r=m;}
      const u=(l+r)/2;criticalX=c*(1+u);
      let minimum;
      if(u<.05){
        minimum=s/(u*u)+2/3;for(let k=2;k<=10;k++)minimum+=2*u**(2*k-2)/(2*k+1);
      }else minimum=(Math.log1p(u)-Math.log1p(-u)+target*u)/(u**3);
      lowerB=-minimum/c**3;strict=true;conclusion="b 必须严格大于临界值（约 "+format(lowerB)+"）";
    }
    const b=(lowerB??0)+p.bOffset;
    const data=run("log_ratio",{width:p.width,a:forcedA,b,level:target,probe:p.probe},{relation:"gt"},opts);
    data.summary="要求 f(x)>h 恰在 (L/2,L) 成立，连续性先给出 a=2h/L="+format(forcedA)+"；"+conclusion+"。图中 b="+format(b)+"。";
    data.readings.unshift(reading("requiredA","中心条件给出 a",forcedA),reading("minAAtBZero","b=0 时最小 a",lowerA));
    if(lowerB!==undefined)data.readings.push(reading("thresholdB","临界 b",lowerB),reading("thresholdIncluded","b 端点能取（1/0）",strict?0:1));
    data.details.push("在 c=L/2 处须有 f(c)=h。函数相对中心 (c,h) 为奇对称，故只需判断 c 右侧。置 u=(x−c)/c。",
      s===0?"h=−2 时，ln[(1+u)/(1−u)]−2u = 2u³/3 + 2u⁵/5 + …（0<u<1）。三次项非负且更高项严格为正，故端点能取。":
      s<0?"h<−2 时，中心右侧充分小位置的函数值低于 h，任何有限 b 都不能改变这个一次项。":
      "h>−2 时，在 v=u² 上考察 F(v)=(2+h)/v + 2/3 + 2v/5 + 2v²/7 + …。F 严格凸且两端趋向正无穷，内部存在唯一最小值。临界 b=−min(F)/c³；等号会在 x≈"+format(criticalX)+" 产生额外等点，故排除。");
    data.exact={requiredA:"2h/L",minAAtBZero:"−4/L",...(s===0?{thresholdB:"−16/(3L³)",closed:true}:s>0?{closed:false}:{empty:true})};
    return data;
  }
  const base={level:weight("水平线 y",0),probe:{...probe,initial:0}};
  const spec={
    quadratic:{title:"二次函数与零点",fields:{a:weight("二次项 a"),b:weight("一次项 b"),c:weight("常数项 c"),...base}},
    reciprocal:{title:"反比例平移与间断点",fields:{a:weight("分子 a"),h:weight("垂直渐近位置 h"),k:weight("竖直平移 k"),...base}},
    log_ratio:{title:"对数函数与导数",fields:{width:field("区间上界 L",.01,100,.1,2),a:weight("一次项 a"),b:weight("三次项 b"),...base,probe:weight("切点横坐标",1)}},
    piecewise_linear:{title:"分段函数与端点",fields:base}
  };
  for(const [key,d] of Object.entries(spec))d.solve=(p,input,opts)=>run(key,p,input,opts);
  spec.log_criteria={title:"对数函数 · 参数临界条件",fields:{width:field("区间上界 L",.05,100,.1,2),target:weight("阈值 h"),bOffset:weight("相对临界 b 的偏移量",0),probe:weight("探针 x",1)},solve:logCriteria};
  return spec;
}
