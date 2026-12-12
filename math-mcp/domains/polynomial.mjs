// Fractions preserve decimal/fractional input before testing the sign of b²−3ac.
export function polynomialTools() {
  function fraction(n,d=1n) {
    if(d===0n)throw Error("分母不能为零。");
    if(d<0n){n=-n;d=-d;}
    let x=n<0n?-n:n,y=d;
    while(y){const r=x%y;x=y;y=r;}
    return [n/x,d/x];
  }
  const add=(x,y)=>fraction(x[0]*y[1]+y[0]*x[1],x[1]*y[1]);
  const mul=(x,y)=>fraction(x[0]*y[0],x[1]*y[1]);
  const neg=x=>[-x[0],x[1]];
  const number=x=>Number(x[0])/Number(x[1]);
  const str=x=>x[0].toString()+(x[1]===1n?"":"/"+x[1].toString());
  function decimal(s) {
    const m=String(s).match(/^([+-]?)(\d*)(?:\.(\d*))?(?:e([+-]?\d+))?$/i);
    if(!m||!(m[2]+(m[3]??"")) || Math.abs(Number(m[4]??0))>90)throw Error("系数超出支持的精度。");
    const exponent=(m[3]??"").length-Number(m[4]??0);
    const n=BigInt((m[2]+(m[3]??""))||"0")*(m[1]==="-"?-1n:1n);
    return exponent>=0?fraction(n,10n**BigInt(exponent)):fraction(n*10n**BigInt(-exponent));
  }
  function read(s) {
    if(typeof s!=="string"||s.length>95||!/^[+-]?\d+(?:\/[1-9]\d*)?$/.test(s))throw Error("请给出合法的分数系数。");
    const [n,d="1"]=s.split("/");return fraction(BigInt(n),BigInt(d));
  }
  const zero=()=>fraction(0n);
  function trim(p) {while(p.length>1&&p.at(-1)[0]===0n)p.pop();return p;}
  function product(left,right) {
    if(left.length+right.length-2>3)throw Error("仅支持不超过三次的多项式。");
    const p=Array.from({length:left.length+right.length-1},zero);
    for(const [i,c] of left.entries())for(const [j,e] of right.entries())p[i+j]=add(p[i+j],mul(c,e));
    return trim(p);
  }
  function parse(expression) {
    if(typeof expression!=="string"||expression.length>180)throw Error("多项式过长。");
    const input=expression.replace(/\s+/g,""),tokens=input.match(/(?:\d+(?:\.\d*)?|\.\d+)|x|[()+*^/-]/g);
    if(!tokens?.length||tokens.join("")!==input||tokens.length>96)throw Error("请给出数值系数的多项式。");
    let i=0;
    const take=()=>tokens[i++];
    function atom(){
      if(tokens[i]==="("){take();const p=sum();if(take()!==")")throw Error("括号不配对。");return p;}
      if(tokens[i]==="x"){take();return [zero(),fraction(1n)];}
      if(!/^(?:\d|\.)/.test(tokens[i]??""))throw Error("多项式缺少一项。");
      return [decimal(take())];
    }
    function signed(){
      if(tokens[i]==="+"||tokens[i]==="-"){const sign=take();const p=signed();return sign==="-"?p.map(neg):p;}
      let p=atom();
      if(tokens[i]==="^"){
        take();const exp=take();if(!/^[0-3]$/.test(exp??""))throw Error("只支持零到三次幂。");
        const base=p;p=[fraction(1n)];for(let j=0;j<Number(exp);j++)p=product(p,base);
      }
      return p;
    }
    function terms(){
      let p=signed();
      while(i<tokens.length&&(tokens[i]==="*"||tokens[i]==="/"||tokens[i]==="("||tokens[i]==="x")){
        const operator=["*","/"].includes(tokens[i])?take():"*";
        const r=signed();
        if(operator==="/"){
          if(r.length!==1||r[0][0]===0n)throw Error("除数必须是非零常数。");
          p=p.map(c=>mul(c,fraction(r[0][1],r[0][0])));
        } else p=product(p,r);
      }
      return p;
    }
    function sum(){
      let p=terms();
      while(tokens[i]==="+"||tokens[i]==="-"){
        const op=take(),q=terms();p=trim(Array.from({length:Math.max(p.length,q.length)},(_,j)=>add(p[j]??zero(),op==="-"?neg(q[j]??zero()):q[j]??zero())));
      }
      return p;
    }
    const p=sum();if(i!==tokens.length)throw Error("请核对多项式。");
    return [3,2,1,0].map(k=>str(p[k]??zero()));
  }
  const equal=(v,w)=>v===w;
  function coefficients(params,given){
    if(given!==undefined && (!Array.isArray(given)||given.length!==4))throw Error("需要按三次项到常数项给出四个分数。");
    return ["a","b","c","d"].map((k,i)=>{
      const exact=given&&read(given[i]);return exact&&equal(number(exact),params[k])?exact:decimal(params[k]);
    });
  }
  function texFraction(v){
    return v[1]===1n?String(v[0]):(v[0]<0n?"-":"")+"\\frac{"+(v[0]<0n?-v[0]:v[0])+"}{"+v[1]+"}";
  }
  function integerRoot(n) {
    if(n<2n)return n;
    let x=1n<<BigInt(Math.ceil(n.toString(2).length/2)),y=(x+n/x)/2n;
    while(y<x){x=y;y=(x+n/x)/2n;}
    return x;
  }
  function critical([a,b,c]) {
    const A=number(a),B=number(b),C=number(c);
    const quotient=(n,d)=>mul(n,fraction(d[1],d[0]));
    const twoB=mul(fraction(2n),b),threeA=mul(fraction(3n),a);
    if(!A)return B?[{x:-C/(2*B),multiplicity:1,tex:texFraction(quotient(neg(c),twoB)),rational:str(quotient(neg(c),twoB))}]:[];
    const disc=add(mul(b,b),neg(mul(threeA,c)));
    if(disc[0]<0n)return [];
    if(!disc[0])return [{x:-B/(3*A),multiplicity:2,tex:texFraction(quotient(neg(b),threeA)),rational:str(quotient(neg(b),threeA))}];
    const q=-B-(B<0?-1:1)*Math.sqrt(number(disc));
    const values=[q/(3*A),C/q].sort((u,v)=>u-v);
    const n=integerRoot(disc[0]),d=integerRoot(disc[1]);
    const root=n*n===disc[0]&&d*d===disc[1]?fraction(n,d):null;
    return values.map((x,i)=>{
      const plus=(A>0)===(i===1);
      if(root)return {x,multiplicity:1,tex:texFraction(quotient(add(neg(b),plus?root:neg(root)),threeA)),rational:str(quotient(add(neg(b),plus?root:neg(root)),threeA))};
      const numerator=(b[0]!==0n?texFraction(neg(b)):"")+(plus?(b[0]===0n?"":"+"):"-")+"\\sqrt{"+texFraction(disc)+"}";
      return {x,multiplicity:1,tex:threeA[0]===threeA[1]?numerator:"\\frac{"+numerator+"}{"+texFraction(threeA)+"}"};
    });
  }
  function expression(coeff,tex=false) {
    let result="";
    coeff.forEach((v,i)=>{
      if(v[0]===0n)return;
      const degree=coeff.length-1-i,n=v[0]<0n?-v[0]:v[0],d=v[1];
      const sign=v[0]<0n?(tex?"-":"−"):result?"+":"";
      const mag=degree&&n===d?"":d===1n?String(n):tex?"\\frac{"+n+"}{"+d+"}":String(n)+"/"+String(d);
      const exponent=degree===1?"x":degree===0?"":tex?"x^{"+degree+"}":"x"+["","","²","³"][degree];
      result+=sign+mag+exponent;
    });
    return result||"0";
  }
  const derivative=c=>c.slice(0,-1).map((v,i)=>mul(v,fraction(BigInt(c.length-1-i))));
  function tangentAt(coeff,x){
    const at=terms=>terms.reduce((sum,v)=>add(mul(sum,x),v),fraction(0n));
    const y=at(coeff),slope=at(derivative(coeff));
    return {y:texFraction(y),slope:texFraction(slope),line:expression([slope,add(y,neg(mul(slope,x)))],true)};
  }
  const evaluate=(terms,x)=>terms.reduce((sum,v)=>add(mul(sum,x),v),fraction(0n));
  const primitive=terms=>[...terms.map((v,i)=>mul(v,fraction(1n,BigInt(terms.length-i)))),fraction(0n)];
  return {parse,read,number,coefficients,critical,expression,derivative,texFraction,tangentAt,fraction,add,neg,decimal,evaluate,primitive};
}

export function polynomialDomain(h,inputs={},lessonTargets=[]) {
  h.assertKeys(inputs,["domain","fractions"]);
  const math=polynomialTools(),D=inputs.domain;
  if(D!==undefined&&(!Array.isArray(D)||D.length!==2||!D.every(x=>Number.isFinite(x)&&Math.abs(x)<=1e6)||D[1]<=D[0]))throw Error("请给出由小到大排列的有限闭区间端点。");
  const fields={};
  for(const [k,label] of [["a","三次项 a"],["b","二次项 b"],["c","一次项 c"],["d","常数项 d"]])fields[k]=h.field(label,-1e5,1e5,.1);
  fields.probe=h.field("切点横坐标",D?.[0]??-1e6,D?.[1]??1e6,.01,D?(D[0]+D[1])/2:0);
  const names={max:"极大点",min:"极小点",flat:"水平拐点",edge:"端点驻点"};
  const fmt=x=>Number(x.toPrecision(8)).toString();
  const inside=(x,lo,hi)=>x>=lo&&x<=hi;
  function solve(p,_inputs,{focus,viewport}={}){
    const coeff=math.coefficients(p,inputs.fractions),{a,b,c,d,probe}=p;
    const roots=math.critical(coeff),constant=!a&&!b&&!c;
    const f=x=>((a*x+b)*x+c)*x+d;
    const df=x=>(3*a*x+2*b)*x+c;
    const [lo,hi]=D??[-Infinity,Infinity];
    const finite=roots.filter(r=>inside(r.x,lo,hi)).map(r=>({...r,x:r.x===0?0:r.x}));
    if(finite.some(r=>!Number.isFinite(r.x)||Math.abs(r.x)>1e6))throw Error("驻点超出可观察的坐标范围。请缩放变量，或指定当前研究的有限区间。");
    const realSign=x=>{
      if(!a&&!b)return Math.sign(c);
      if(roots.length===0)return Math.sign(a);
      if(roots.some(r=>r.x===x))return 0;
      if(!a)return (x<roots[0].x?-1:1)*Math.sign(b);
      return roots.length===2&&x>roots[0].x&&x<roots[1].x?-Math.sign(a):Math.sign(a);
    };
    // Signs adjacent to a root come from multiplicity, independent of sampling density.
    const stationary=finite.map(({x,multiplicity,tex})=>{
      let kind;
      if(x===lo||x===hi)kind="edge";
      else if(multiplicity===2)kind="flat";
      else if(!a)kind=b>0?"min":"max";
      else kind=((x===roots[0].x)=== (a>0))?"max":"min";
      return {x,y:f(x),kind,tex};
    });
    const cuts=[lo,...finite.map(r=>r.x).filter(x=>x>lo&&x<hi),hi];
    const segments=[];
    for(let i=1;i<cuts.length;i++){
      const l=cuts[i-1],r=cuts[i];
      const check=Number.isFinite(l)&&Number.isFinite(r)?(l+r)/2:Number.isFinite(l)?l+Math.max(1,Math.abs(l)):Number.isFinite(r)?r-Math.max(1,Math.abs(r)):0;
      segments.push({lo:Number.isFinite(l)?l:null,hi:Number.isFinite(r)?r:null,sign:realSign(check)});
    }
    const monotone=[];
    for(const interval of segments){
      if(monotone.length&&monotone.at(-1).sign===interval.sign)monotone.at(-1).hi=interval.hi;
      else monotone.push({...interval});
    }
    const anchors=D?[...D]:finite.length?finite.map(r=>r.x):[0];
    let left=Math.min(...anchors),right=Math.max(...anchors);
    const margin=D?0:right>left?Math.max((right-left)*.42,1e-9*Math.max(1,Math.abs(left),Math.abs(right))):1.8;
    left-=margin;right+=margin;
    if(!D&&probe<left){left=probe-Math.max(.5,(right-probe)*.07);}
    else if(!D&&probe>right){right=probe+Math.max(.5,(probe-left)*.07);}
    const baseline=[left,right],width=right-left;
    const xCenter=(left+right)/2+(viewport?.x??0),half=width/(2*(viewport?.scale??1));
    const viewLeft=Math.max(lo,xCenter-half),viewRight=Math.min(hi,xCenter+half);
    const centerRoot=stationary.find(r=>r.x===probe);
    const y=f(probe),slope=centerRoot?0:df(probe),sign=realSign(probe);
    const derivativeAt=x=>roots.some(r=>r.x===x)?0:df(x);
    const padBounds=values=>{
      let l=Math.min(...values),r=Math.max(...values),gap=r-l;
      if(gap===0)gap=Math.max(1,Math.abs(l)*.15);
      if(l>0&&l<gap*.45)l=0;
      if(r<0&&-r<gap*.45)r=0;
      return [l-gap*.15,r+gap*.15];
    };
    const fHeight=padBounds([f(left),f(right),...stationary.map(r=>r.y)]);
    const dHeight=padBounds([0,df(left),df(right),...(a&&inside(-b/(3*a),left,right)?[df(-b/(3*a))]:[])]);
    const grid=[viewLeft,...finite.map(r=>r.x).filter(x=>x>viewLeft&&x<viewRight),viewRight];
    const primary=[],secondary=[],dot=[],zeros=[],chips=[];
    for(let i=1;i<grid.length&&viewRight>viewLeft;i++){
      const start=grid[i-1],end=grid[i],mid=(end+start)/2,col=realSign(mid)>0?"mint":realSign(mid)<0?"rose":"dim";
      const pts=Array.from({length:101},(_,j)=>j===100?end:start+(end-start)*j/100);
      primary.push(h.line(pts.map(x=>[x,f(x)]),col));
      secondary.push(h.line(pts.map(x=>[x,derivativeAt(x)]),col));
    }
    for(const r of stationary){
      if(r.x!==probe)dot.push(h.marker(r.x,r.y,names[r.kind],{color:r.kind==="flat"?"dim":"blue"}));
      if(r.x!==probe)zeros.push(h.marker(r.x,0,fmt(r.x),{color:"dim"}));
    }
    const tangentSpan=(viewRight-viewLeft)*.28;
    if(tangentSpan>0){
      const l=Math.max(viewLeft,probe-tangentSpan),r=Math.min(viewRight,probe+tangentSpan);
      if(l<r)primary.push(h.line([[l,y+slope*(l-probe)],[r,y+slope*(r-probe)]],"amber",{dash:true}));
    }
    secondary.push(h.line([[probe,0],[probe,slope]],"amber",{dash:true}));
    dot.push(h.marker(probe,y,centerRoot?"P · "+names[centerRoot.kind]:"P",{dragX:"probe",color:"amber"}));
    zeros.push(h.marker(probe,slope,"Q",{color:"amber",dragX:"probe"}));
    const domainLabel=(l,r)=>"("+ (l===null?"−∞":fmt(l))+", "+(r===null?"+∞":fmt(r))+")";
    for(const [i,s] of segments.entries()){
      const l=s.lo??left,r=s.hi??right;
      if(l<r)chips.push({text:(s.sign>0?"＋ 递增":s.sign<0?"− 递减":"0 常数")+" "+domainLabel(s.lo,s.hi),probe:(l+r)/2,sign:s.sign,selected:!centerRoot&&(probe>s.lo||s.lo===null)&&(probe<s.hi||s.hi===null)});
      const root=stationary.find(v=>v.x===s.hi);
      if(root)chips.push({text:names[root.kind]+" "+fmt(root.x),probe:root.x,selected:root.x===probe});
      if(i===0&&stationary.some(v=>v.x===s.lo))chips.unshift({text:"端点驻点 "+fmt(s.lo),probe:s.lo,selected:probe===s.lo});
    }
    const extrema=stationary.filter(r=>r.kind==="max"||r.kind==="min");
    let extremes;
    if(D){
      const candidates=[{x:lo,y:f(lo)},{x:hi,y:f(hi)},...extrema];
      const min=Math.min(...candidates.map(k=>k.y)),max=Math.max(...candidates.map(k=>k.y));
      extremes={min,max,minAt:constant?"all":candidates.filter(k=>k.y===min).map(k=>k.x),maxAt:constant?"all":candidates.filter(k=>k.y===max).map(k=>k.x)};
    }else if(constant){extremes={min:d,max:d,minAt:"all",maxAt:"all"};}
    else if(!a&&b){const r=extrema[0];extremes=b>0?{min:r.y,minAt:[r.x],max:null}:{max:r.y,maxAt:[r.x],min:null};}
    else extremes={min:null,max:null};
    const derivativeFormula=math.expression(math.derivative(coeff)),formula=math.expression(coeff);
    const tangentLabel=centerRoot?names[centerRoot.kind]:constant?"常函数":sign>0?"斜率为正":"斜率为负";
    const text=monotone.map(r=>(r.sign>0?"递增":r.sign<0?"递减":"常值")+" "+domainLabel(r.lo,r.hi)).join("，");
    return {formula:"f(x) = "+formula+"　　f′(x) = "+derivativeFormula,
      summary:"P ("+fmt(probe)+", "+fmt(y)+")，切线斜率 "+fmt(slope)+"。"+tangentLabel+"。",
      details:[text+"。",constant?"导数处处为零。按严格局部极值的定义，没有孤立极值点。":"驻点的两侧导数变号才产生内部极值。闭区间求最值时须另比较端点。",
        "在两张图中拖动同一横坐标，或点击区间与驻点。两图共享横向视野。"+(D?"端点处显示多项式在该点的切线，端点另行参与闭区间最值比较。":"")],
      exact:{stationary,segments,monotone,extremes,constant,window:baseline,formula,derivativeFormula},
      readings:[h.reading("xNow","切点横坐标",probe),h.reading("functionValue","函数值 f(x)",y),
        h.reading("derivative","切线斜率 f′(x)",slope),h.reading("tangentIntercept","切线截距",y-slope*probe),
        h.reading("extremumCount","内部极值点数",extrema.length),...(D?[h.reading("intervalMinimum","闭区间最小值",extremes.min),h.reading("intervalMaximum","闭区间最大值",extremes.max)]:[])],
      diagram:h.plot([...baseline,...fHeight],primary,dot,{xlabel:"x",signChips:chips}),
      secondary:{...h.plot([...baseline,...dHeight],secondary,zeros,{xlabel:"x",syncX:true}),caption:"导函数 f′(x)　·　横轴上方斜率为正，下方为负"},
      legend:[["mint","递增"],["rose","递减"],["amber","当前切线 / 导数"]]};
  }
  return {title:"切线、单调区间与极值",fields,solve,lessonTargets};
}
