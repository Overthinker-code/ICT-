export function discreteDomains(h) {
  const {integer,field,reading,format,assertKeys,reduced}=h;
  // A nonzero common difference preserves arithmetic progressions under index ↔ value.
  let shape="",cached;
  function partitions(n,size){
    const key=n+"/"+size;if(shape===key)return cached;
    const full=(1<<n)-1,byCell=Array.from({length:n},()=>[]),memo=new Map([[0,[]]]);
    for(let step=1;step*(size-1)<n;step++)for(let first=1;first+(size-1)*step<=n;first++){
      const ids=Array.from({length:size},(_,i)=>first+i*step);const mask=ids.reduce((m,i)=>m|(1<<(i-1)),0);
      for(const i of ids)byCell[i-1].push({ids,mask});
    }
    function cover(mask){
      if(memo.has(mask))return memo.get(mask);
      let best;
      for(let i=0;i<n;i++)if(mask & (1<<i)){
        const choices=byCell[i].filter(g=>(g.mask&mask)===g.mask);
        if(!best||choices.length<best.length)best=choices;
        if(!best.length)break;
      }
      for(const group of best){
        const rest=cover(mask^group.mask);
        if(rest){const answer=[group.ids,...rest];memo.set(mask,answer);return answer;}
      }
      memo.set(mask,null);return null;
    }
    const pairs=new Map();
    for(let i=1;i<=n;i++)for(let j=i+1;j<=n;j++){
      const groups=cover(full^(1<<(i-1))^(1<<(j-1)));
      if(groups)pairs.set(i+","+j,groups);
    }
    shape=key;cached=pairs;return pairs;
  }
  function solve(p,inputs){
    assertKeys(inputs,[]);
    const n=p.groups*p.size+2;
    if(n>22)throw Error("本实验对有限索引做穷尽检验，最多支持 22 项。请减小组数或每组项数。");
    if(!p.difference)throw Error("当前构造要求公差非零，请核对数列公差。");
    if(p.removeI>=p.removeJ||p.removeJ>n)throw Error("删项下标须满足 1 ≤ i < j ≤ "+n+"。");
    const pairs=partitions(n,p.size),witness=pairs.get(p.removeI+","+p.removeJ)??null,total=n*(n-1)/2;
    const rest=Array.from({length:n},(_,i)=>i+1).filter(i=>i!==p.removeI&&i!==p.removeJ);
    const exactFraction=reduced(BigInt(pairs.size),BigInt(total));
    const details=["图上方是项的下标。aₖ = "+format(p.start)+" + (k−1) × "+format(p.difference)+"。每次从尚未覆盖的下标中选约束最强的一项，再枚举包含它的候选等差组。",
      witness?"现有分组给出构造证据。对任意更长数列，只要保留这两个删项下标，每在末尾追加一组连续的 "+p.size+" 项，原分组仍成立。":"所有候选分组均已检查，本次有限实例不可分。"];
    let bound="";
    if(p.size===4){
      bound=" 当每组取四项时，两类可构造的删项对给出 Pₘ ≥ (m²+m+1) / C(4m+2,2) > 1/8。";
      details.push("一般性构造一：删 (4k+1,4ℓ+2)，0≤k≤ℓ≤m。三段剩余连续下标的长度均为4的倍数，逐四项分组，共 (m+1)(m+2)/2 对。",
        "一般性构造二：删 (4k+2,4ℓ+1)，0≤k、k+2≤ℓ≤m。取 d=ℓ−k。在 [4k+1,4ℓ+2] 内平移为 1 至 4d+2，删 2 和 4d+1 后，每个模 d 的余数类恰剩四项；两侧连续段照常分组，共 m(m−1)/2 对。",
        "两类删项对互异，至少 m²+m+1 对。由于 8(m²+m+1)−C(4m+2,2)=2m+7>0，均匀删一对下标的可分概率大于1/8。这个下界适用于任意正整数 m。");
    }
    if(n<=10)details.push("所有可分的 (i, j) 为 "+Array.from(pairs.keys(),k=>"("+k+")").join("、")+"。");
    return {formula:"aₖ = a₁ + (k−1)d",summary:"共 "+n+" 项，删去第 "+p.removeI+"、"+p.removeJ+" 项后"+(witness?"可分成 "+p.groups+" 组。":"没有符合条件的分组。")+"所有删项配对中 "+pairs.size+" / "+total+" 可分。"+bound,
      readings:[reading("partitionable","本组可分",witness?1:0),reading("validPairs","可分配对数",pairs.size),reading("totalPairs","总配对数",total),reading("probability","均匀删两项的概率",pairs.size/total)],
      witness,exactFraction,allPairs:n<=10?Array.from(pairs.keys(),s=>s.split(",").map(Number)):undefined,details,
      diagram:{kind:"tiles",n,removed:[p.removeI,p.removeJ],groups:witness||[],values:rest.map(i=>p.start+(i-1)*p.difference)},legend:[["mint","保留项"],["rose","删去项"]] };
  }
  return {ap_partition:{title:"等差数列 · 删项分组",fields:{groups:integer("剩余组数 m",1,6),size:integer("每组项数",2,6,4),removeI:integer("删去第 i 项",1,21),removeJ:integer("删去第 j 项",2,22),start:field("首项", -200,200,.5,1),difference:field("公差 d",-100,100,.25,1)},solve}};
}
