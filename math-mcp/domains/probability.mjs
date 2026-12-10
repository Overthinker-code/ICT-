export function probabilityDomains(h) {
  const {integer,reading,format,assertKeys,listNumbers,reduced,rng}=h;
  const simulation={trials:integer("重复试验次数",1,10000,1000),seed:integer("随机种子",0,4294967295,17)};
  function compare(exact,observed,threshold,trials,firstScore=0) {
    const den=exact.reduce((a,b)=>a+b,0n);
    const num=exact.slice(Math.max(0,threshold-firstScore)).reduce((a,b)=>a+b,0n);
    const count=observed.slice(Math.max(0,threshold-firstScore)).reduce((a,b)=>a+b,0);
    const frac=reduced(num,den),ratio=Number(num)/Number(den);
    return {readings:[reading("probability","精确概率",ratio),reading("frequency","模拟频率",count/trials),reading("successes","模拟成功数",count),reading("trials","试验次数",trials)],
      exactFraction:frac,numerator:String(num),denominator:String(den),distribution:exact.map(String),observed,
      diagram:{kind:"bars",categories:exact.map((_,i)=>String(i+firstScore)),series:[{label:"精确概率",color:"mint",values:exact.map(n=>Number(n)/Number(den))},{label:"模拟频率",color:"amber",values:observed.map(n=>n/trials)}],threshold:threshold-firstScore},
      legend:[["mint","精确概率"],["amber","模拟频率"]],summary:"达到至少 "+threshold+" 的精确概率为 "+frac+" ≈ "+format(ratio)+"。模拟 "+trials+" 次，命中 "+count+" 次。"};
  }
  let previousDeck="",cachedDist;
  function card(p,inputs) {
    assertKeys(inputs,["cardsA","cardsB"]);
    const a=listNumbers(inputs.cardsA,"甲的卡片",8),b=listNumbers(inputs.cardsB,"乙的卡片",8);
    if(a.length!==b.length)throw Error("请确认双方各有同样张数的卡片。");
    const n=a.length,key=JSON.stringify([a,b]);
    if(key!==previousDeck) {
      const dist=Array(n+1).fill(0n);
      function visit(i,mask,wins){
        if(i===n){dist[wins]++;return;}
        for(let j=0;j<n;j++)if(!(mask & (1<<j)))visit(i+1,mask|(1<<j),wins+Number(a[i]>b[j]));
      }
      visit(0,0,0);previousDeck=key;cachedDist=dist;
    }
    const pick=rng(p.seed),hist=Array(n+1).fill(0);
    for(let t=0;t<p.trials;t++){
      const shuffled=b.slice();let wins=0;
      for(let i=0;i<n;i++){
        const j=i+pick(n-i);[shuffled[i],shuffled[j]]=[shuffled[j],shuffled[i]];
        wins+=Number(a[i]>shuffled[i]);
      }
      hist[wins]++;
    }
    return {...compare(cachedDist,hist,p.threshold,p.trials),formula:"P(S ≥ "+p.threshold+") = 有利配对数 / "+n+"!",
      details:["甲 "+a.join("、")+"；乙 "+b.join("、")+"。每轮双方各出一张，较大者得分，平局时甲得 0 分。",
        "双方独立均匀且均不放回。固定甲的出牌顺序后，乙的 "+n+"! 种排列等可能；卡面相同仍按不同实体计数。"]};
  }
  function choose(n,k){
    if(k<0||k>n)return 0n;
    let c=1n;for(let i=1;i<=Math.min(k,n-k);i++)c=c*BigInt(n+1-i)/BigInt(i);return c;
  }
  function urn(p,inputs){
    assertKeys(inputs,[]);
    const {red,blue,draws,replace,seenRed,seenBlue}=p;
    if(red+blue===0)throw Error("袋中至少需要一个球，请给出红球或蓝球数。");
    if(seenRed+seenBlue>draws)throw Error("已观察的次数超过了总抽取次数，请核对条件。");
    if(replace===0&&(draws>red+blue||seenRed>red||seenBlue>blue))throw Error("不放回时数量不足，请核对抽取次数和已观察结果。");
    if((red===0&&seenRed>0)||(blue===0&&seenBlue>0))throw Error("给定观察事件概率为零，请核对条件。");
    const r=replace?red:red-seenRed,b=replace?blue:blue-seenBlue,d=draws-seenRed-seenBlue;
    const exact=[],hist=Array(d+1).fill(0),pick=rng(p.seed);
    for(let k=0;k<=d;k++)exact.push(replace?choose(d,k)*BigInt(r)**BigInt(k)*BigInt(b)**BigInt(d-k):choose(r,k)*choose(b,d-k));
    for(let i=0;i<p.trials;i++){
      let remainingR=r,pool=r+b,k=0;
      for(let j=0;j<d;j++){
        const hit=pick(pool)<remainingR;k+=Number(hit);
        if(!replace){pool--;if(hit)remainingR--;}
      }
      hist[k]++;
    }
    return {...compare(exact,hist,p.threshold,p.trials,seenRed),
      formula:replace?"P(X = k) = C(n, k) pᵏ(1−p)ⁿ⁻ᵏ":"P(X = k) = C(R, k) C(B, n−k) / C(R+B, n)",
      details:["条件为前 "+(seenRed+seenBlue)+" 次共观察到 "+seenRed+" 红、"+seenBlue+" 蓝。图横轴是本轮最终红球总数。",
        "剩余 "+d+" 次；式中 X 只计剩余次数的红球数，最终总数为 "+seenRed+" + X。"+(replace?"每次放回，单次红球概率不变。":"剩余袋中 "+r+" 红、"+b+" 蓝。")]};
  }
  function statistics(p,inputs) {
    assertKeys(inputs,["values","points"]);
    const paired=Array.isArray(inputs.points);
    if(paired===Array.isArray(inputs.values))throw Error("请提供一列 values，或一组横纵坐标 points。");
    let ys;
    if(paired){
      if(inputs.points.length<1||inputs.points.length>256||inputs.points.some(v=>!Array.isArray(v)||v.length!==2||v.some(n=>!Number.isFinite(n)||Math.abs(n)>1e6)))throw Error("请给出最多 256 对有限坐标 [x,y]。");
      ys=inputs.points.map(v=>v[1]);
    }else ys=listNumbers(inputs.values,"观测数据",256);
    if(p.item>ys.length)throw Error("样本编号应在 1 到 "+ys.length+" 之间。");
    const n=ys.length,sum=arr=>arr.reduce((a,b)=>a+b,0),mean=sum(ys)/n,sorted=[...ys].sort((a,b)=>a-b);
    const ss=sum(ys.map(y=>(y-mean)**2)),median=(sorted[Math.floor((n-1)/2)]+sorted[Math.floor(n/2)])/2;
    const readings=[reading("sampleSize","样本量",n),reading("mean","均值",mean),reading("median","中位数",median),
      reading("populationVariance","总体方差（除 n）",ss/n),...(n>1?[reading("sampleVariance","样本方差（除 n−1）",ss/(n-1))]:[])];
    let diagram,legend,details,formula;
    if(paired){
      const xs=inputs.points.map(pt=>pt[0]),avgX=sum(xs)/n;
      const xx=sum(xs.map(x=>(x-avgX)**2)),xy=sum(xs.map((x,i)=>(x-avgX)*(ys[i]-mean)));
      const series=[],marks=inputs.points.map(([x,y],i)=>h.marker(x,y,i+1===p.item?"#"+p.item:"",{color:i+1===p.item?"amber":"mint"}));
      const minX=Math.min(...xs),maxX=Math.max(...xs),padX=Math.max(.1,(maxX-minX)*.12),padY=Math.max(.1,(sorted.at(-1)-sorted[0])*.14);
      const idx=p.item-1;formula="ŷ = α + βx";details=["以 y 为响应，按最小竖直残差平方和拟合直线。高亮第 "+p.item+" 号数据。"];
      if(xx>0){
        const slope=xy/xx,intercept=mean-slope*avgX,pred=x=>intercept+slope*x,residual=ys[idx]-pred(xs[idx]);
        series.push(h.line([[minX,pred(minX)],[maxX,pred(maxX)]],"blue"),h.line([[xs[idx],ys[idx]],[xs[idx],pred(xs[idx])]],"amber",{dash:true}));
        readings.push(reading("slope","拟合斜率 β",slope),reading("intercept","截距 α",intercept),reading("residual","高亮点残差",residual));
        if(ss>0)readings.push(reading("correlation","Pearson 相关系数",xy/Math.sqrt(xx*ss)));
      }else details.push("所有横坐标相同，斜率和相关系数未定义。");
      diagram=h.plot([minX-padX,maxX+padX,sorted[0]-padY,sorted.at(-1)+padY],series,marks);
      legend=[["mint","观测点"],["blue","回归直线"],["amber","选中数据"]];
    }else{
      const low=sorted[0],high=sorted.at(-1),bins=low===high?1:p.bins,span=high-low;
      const counts=Array(bins).fill(0),bin=x=>span?Math.min(bins-1,Math.floor((x-low)*bins/span)):0;
      ys.forEach(v=>counts[bin(v)]++);
      const labels=counts.map((_,i)=>format(low+(span/bins)*i));
      diagram={kind:"bars",categories:labels,series:[{label:"相对频率",color:"mint",values:counts.map(v=>v/n)}],axisTitle:"频率",note:"横轴 · 组的左端点"};
      legend=[["mint","实测相对频率"]];formula="频率 = 组内样本数 / 总样本数";
      details=["区间等宽，左闭右开，最后一组包含最大值。第 "+p.item+" 项为 "+format(ys[p.item-1])+"，落在第 "+(bin(ys[p.item-1])+1)+" 组。"];
      readings.push(reading("selected","所选样本值",ys[p.item-1]),reading("selectedCount","其组内样本数",counts[bin(ys[p.item-1])]));
    }
    return {formula,summary:"共有 "+n+" 个观测值，均值 "+format(mean)+"，中位数 "+format(median)+"。"+(paired?"这些统计量取自 y 列。":""),readings,details,diagram,legend};
  }
  return {
    sample_statistics:{title:"样本分布与拟合",fields:{bins:integer("直方图组数",1,20,6),item:integer("选中样本编号",1,256,1)},solve:statistics},
    card_match:{title:"抽卡比赛 · 精确计数",fields:{threshold:integer("甲至少得分",0,9),...simulation},solve:card},
    urn_sample:{title:"抽样分布与条件概率",fields:{red:integer("红球数",0,60),blue:integer("蓝球数",0,60),draws:integer("总抽取次数",1,30),threshold:integer("至少红球数",0,31),
      replace:{...integer("放回规则",0,1),choices:["不放回","放回"]},seenRed:integer("已见红球",0,30,0),seenBlue:integer("已见蓝球",0,30,0),...simulation},solve:urn}
  };
}
