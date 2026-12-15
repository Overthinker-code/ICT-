import { divisionCounts } from "../labs/division.mjs";

// High-school counting convention: one joined pair of sisters counts as one
// chromosome until separation. 1 C means the DNA content of a haploid genome.
export function divisionLesson(query) {
  const q=query.normalize("NFKC").replace(/\s+/g,"").replace(/(?:小学|初中|高中)?(?:[1-9]|1[012])年级|(?:初|高)[123](?!\d)/g,"");
  const distinguish=/染色体/.test(q) && /染色单体/.test(q) && /区分|区别|分不清|混淆|差别|一样吗/.test(q);
  const mitosis=/有丝(?:分裂|[与和、]减数)/.test(q) || distinguish && !/同源|减数/.test(q);
  const meiosis=/减数(?:第[一二12]次?)?分裂|减数[与和、]有丝|减(?:数)?(?:II?|[一二])(?:前期|中期|后期|末期|分裂)/.test(q) ||
    !mitosis && distinguish && /同源/.test(q);
  if ((!mitosis && !meiosis) || q.length>240 ||
      /异常|缺失|易位|结构变异|非整倍|多倍体|受精|交叉|交换|互换|标记|基因型|遗传病|突变|极体|卵细胞|精子|精细胞|性染色体|纺锤体抑制|图像判断|实验步骤|制片|培养|试剂|连续|多次|[+-]\d|药物|抑制剂|显微镜|实验设计|癌|周期调控|蛋白|凋亡|无丝分裂|二分裂|翻译|英文|用英语|出一道|写一|编一|测验|quiz/i.test(q)) return null;
  if (/不分离/.test(q) && (!meiosis || !/姐妹染色单体.{0,7}不分离/.test(q) || /如果|假设|导致|后果/.test(q)))return null;
  if (mitosis && meiosis && /基因|遗传|四分体|纺锤|配子|单倍体/.test(q))return null;
  if (/低等植物|细菌|原核|红细胞|神经元|病毒|酵母|真菌|中心粒|中心体|动植物/.test(q) ||
      /动物|人类|人体/.test(q) && /植物|根尖/.test(q) ||
      meiosis && /根尖|根部|皮肤|口腔|表皮|叶肉|体细胞.{0,5}(?:会|进行|做|能)|细胞板|分裂沟|第一次.*第二次.*(?:前期|中期|后期|末期)/.test(q))return null;
  const input=q.replace(/排在中间(?:那会儿|的时候)?/g,"中期")
    .replace(/刚拉开(?=还没分成)/g,"后期")
    .replace(/第1次/g,"第一次").replace(/第2次/g,"第二次").replace(/G1期?/gi,"复制前").replace(/G2期?/gi,"复制后");
  const given=input.match(/(?:^|[^0-9a-z])((2?n)(?:=|为|是|:)(\d+)(?:条)?|(\d+)(条|对)(?:同源)?染色体|染色体(?:总数|数量|数目|数)?(?:为|有|是|:|=)?(\d+)(条|对|(?=[,。;？?]|$)))/i);
  let leftover=given?input.replace(given[1],""):input;
  // An anaphase count in a "why" question is a claim to verify, not a
  // second initial karyotype. Only consume the count if it checks out.
  if (mitosis && !meiosis && given?.[2]?.toLowerCase()==="2n") {
    const count=Number(given[3]);
    // A proposed count in a yes/no question is not a new initial chromosome count.
    if (/吗[?。]?$/.test(input)) {
      if (/中期/.test(input)) leftover=leftover.replace(/(染色单体都变(?:成)?)\d+条(?=吗)/,"$1");
      if (/后期/.test(input)) leftover=leftover.replace(/(两极各)\d+条染色体(?=吗)/,"$1");
    }
    leftover=leftover.replace(/后期(?:为什么|为何|怎么)?(?:暂时|会|变为|出现|变成|有|是|达到|变成了|增加到)*(\d+)条(?:染色体)?/,
      (all,value)=>Number(value)===count*2?"后期":all);
  }
  if (/\d|[零一二两三四五六七八九十百]+(?:条|对|组|倍体)|[+-][nN]|[=±]/.test(leftover.replaceAll("二倍体","").replace(/\b[24][nNcC]\b/g,""))) return null;
  if (given && !given[2] && /后期|子细胞|分裂后|减[ⅠⅡ]|减数第/.test(input.slice(0,given.index+1))) return null;
  const human=/人类|人体|人的(?:皮肤|口腔|体细胞|有丝分裂|减数分裂)/.test(input);
  if (!given && /洋葱|豌豆|水稻|果蝇|小鼠|玉米|小麦/.test(input))return null;
  const count=given?Number(given[3]??given[4]??given[6]):human?46:4;
  const diploid=given && (given[2]?.toLowerCase()==="n" || (given[5]??given[7])==="对")?count*2:count;
  if (diploid<2 || diploid>120 || diploid%2 || human && diploid!==46) return null;
  if (!mitosis || !meiosis) {
    if (/单倍体/.test(input) && !/为什么.*单倍体|变为单倍体|产生单倍体|形成单倍体/.test(input)) return null;
    if (/基因|遗传/.test(input) && !/遗传物质|遗传信息/.test(input))return null;
    return singleLesson(input,diploid,meiosis,!!given||human);
  }

  const opening=(given||human?"按":"以")+"二倍体 $2n="+diploid+"$ "+(given||human?"计算":"为例")+
    "，逐个细胞数染色体。有丝分裂后期，姐妹染色单体分开，条数暂时加倍到 "+(2*diploid)+" 条。胞质分裂后，每个子细胞恢复到 "+diploid+" 条。减数分裂结束后，每个子细胞有 "+(diploid/2)+" 条。";
  const labels=[
    ["复制前","按高中题目的计数方法，数着丝粒就能数染色体。$1C$ 表示一个未复制的单倍体基因组的 DNA 含量。"],
    ["复制后","DNA 已复制，但两条姐妹染色单体仍相连，合计一条染色体。"],
    ["后期，胞质还未分开","有丝分裂中姐妹染色单体已成为独立染色体。减数第一次分裂中分开的是同源染色体，姐妹染色单体仍相连。"],
    ["第一次胞质分裂后","此时分别数每个新细胞。减数第一次分裂后，每对同源染色体只有一条进入该细胞。"],
    ["减数第二次分裂后期","两次减数分裂之间没有再复制 DNA。此时姐妹染色单体分开，每个尚未分开的细胞中染色体数暂时加倍。左侧保留有丝分裂的终点。"],
    ["最终的子细胞","一次有丝分裂产生两个子细胞。典型的减数分裂经过两次胞质分裂，产生四个单倍体细胞。"],
  ];
  const steps=labels.map(([label,text],i)=>{
    const {mitosis,meiosis}=divisionCounts(diploid,i);
    const read=x=>x.chromosomes+" 条染色体，核 DNA 含量为 "+x.dna+"C";
    const values=read(mitosis)===read(meiosis)
      ?"两侧每个细胞都有 "+read(mitosis)+"。"
      :"逐细胞看，有丝分裂一侧有 "+read(mitosis)+"。减数分裂一侧有 "+read(meiosis)+"。";
    return ["s"+i,label,text+values];
  });
  return {kind:"division",title:"有丝与减数分裂 · 逐细胞计数",defaults:{step:0},input:{diploid},quantities:{},opening,steps};
}

function singleLesson(q,diploid,meiosis,given) {
  const mode=meiosis?"meiosis":"mitosis", name=meiosis?"减数分裂":"有丝分裂";
  const cell=/植物|根尖|洋葱|豌豆|水稻|玉米|小麦/.test(q)?"plant":/动物|人体|人类|人的|分裂沟/.test(q)?"animal":/细胞板/.test(q)?"plant":undefined;
  const phases=[
    ["复制前",0,"start","先定计数单位","只看一个细胞。白点代表高中题中用来数染色体的着丝粒。1C 指一个未复制的单倍体基因组的 DNA 含量。间期图形只示意数量。"],
    ["复制后",1,"copy","间期的 S 期复制 DNA","一条染色体复制后有两条相连的姐妹染色单体。图中每个 X 算一条染色体，DNA 含量从 2C 增到 4C。"],
    ...(meiosis?[
      ["Ⅰ前期",1,"pair","同源染色体配对","一对同源染色体联会后含四条染色单体，称为四分体。颜色区分来源，示意图省略了片段交换。"],
      ["Ⅰ中期",1,"pairedPlate","成对排列","同源染色体成对排列在赤道板两侧，来自两极的纺锤丝分别牵引两个同源成员。图中只示意一种朝向。"],
      ["Ⅰ后期",2,"separate","先分同源染色体","同源染色体向相反的两极移动。姐妹染色单体仍然连在一起。虽已分到两侧，此时胞质还没分开。"],
      ["Ⅰ结束",3,"daughter","分成两个细胞","第一次胞质分裂后，每个细胞只保留每对同源染色体中的一个成员。每条染色体仍有两条姐妹染色单体。"],
      ["Ⅱ前期",3,"prophase","两次分裂之间不再复制","此时每个细胞已是单倍体。进入第二次分裂前没有新的 S 期，DNA 含量仍为 2C。"],
      ["Ⅱ中期",3,"plate","这次单独排列","染色体各自排列，着丝粒靠近赤道板。每条染色体的两条姐妹染色单体朝向相反的两极。"],
      ["Ⅱ后期",4,"separate","再分姐妹染色单体","姐妹染色单体分开后各算一条染色体，单个细胞的染色体数暂时加倍。DNA 没有再复制。"],
      ["Ⅱ结束",5,"daughter","得到单倍体细胞","典型的减数分裂共形成四个单倍体细胞。与原来的二倍体细胞相比，每个细胞的染色体数减半。"],
    ]:[
      ["前期",1,"prophase","染色体凝缩","染色质逐渐凝缩成可辨认的染色体，纺锤体开始形成。之前已完成 DNA 复制。"],
      ["中期",1,"plate","着丝粒排在赤道板上","纺锤丝从两极连到姐妹染色单体的动粒。图中的虚线表示赤道板，它是位置标记，没有实体隔板。"],
      ["后期",2,"separate","姐妹染色单体分开","姐妹染色单体分开后各自成为一条染色体。此时整个细胞内的条数暂时加倍，DNA 含量仍为 4C。"],
      ["末期",2,"nuclei","看清两个新核","两组染色体分别到达两极，核膜重建。图中选取胞质尚未完全分开的时刻。每个新核已经有 "+diploid+" 条染色体、2C 的 DNA。"],
      ["分裂后",3,"daughter","两个子细胞分别计数","胞质分裂完成后，两个子细胞的染色体数各自与母细胞相同。回看后期就能发现，整个过程中的条数曾短暂加倍。"],
    ]),
  ];
  if (!meiosis && cell) {
    phases[5][3]=cell==="plant"?"中央形成细胞板":"细胞膜向内凹陷";
    phases[5][4]=(cell==="plant"?"坚硬的细胞壁限制了细胞向内收缩。细胞板从中央向四周扩展，参与形成新的细胞壁。":"细胞膜内侧的收缩环逐渐收紧，牵动细胞膜向内凹陷形成分裂沟，不形成细胞板。")+phases[5][4];
  }
  let point;
  if (meiosis && /第?二次|减(?:数)?(?:分裂)?II|减二/.test(q))
    point=/后期/.test(q)?8:/中期/.test(q)?7:/末期|结束/.test(q)?9:/前期|复制/.test(q)?6:8;
  else if (/后期/.test(q)) point=4;
  else if (/中期|赤道板|排列/.test(q)) point=3;
  else if (/前期|联会|四分体/.test(q)) point=2;
  else if (/末期|第一次分裂结束|细胞板|分裂沟|内凹|凹陷/.test(q)) point=5;
  else if (/复制前/.test(q)) point=0;
  else if (/复制后/.test(q)) point=1;
  else if (/一直不变|始终不变|加倍|分离|着丝粒分裂/.test(q)) point=4;
  else if (meiosis && /同源/.test(q)) point=2;
  else if (/复制|姐妹|染色单体|DNA/i.test(q)) point=1;
  else if (/减半|分裂后|子细胞|终点/.test(q)) point=meiosis?5:6;
  const clarify=/同源/.test(q)
    ?"一对同源染色体是两条染色体，姐妹染色单体则来自同一条染色体的复制。"+(meiosis?"":"有丝分裂中，同源染色体不联会。")
    :/复制|染色单体/.test(q)?"复制后，两条姐妹染色单体仍相连，合计一条染色体。":"";
  let opening=clarify+(meiosis
    ?"减数分裂只复制一次 DNA，却分裂两次。第一次分开同源染色体，第二次分开姐妹染色单体。"
    :"有丝分裂把复制好的染色体均等分给两个子细胞。后期姐妹染色单体分开，染色体数暂时加倍，DNA 含量保持不变。胞质分裂后每个子细胞的条数恢复到原值。")+
    (given?"按":"以")+"二倍体 $2n="+diploid+"$ "+(given?"计算":"为例")+"，每个子细胞最终有 "+(meiosis?diploid/2:diploid)+" 条染色体。";
  const asksChromatids=/染色单体|单体几条/.test(q);
  const chromatidReading=({joined,chromosomes})=>!asksChromatids?"":joined
    ?"每条染色体含两条相连的姐妹染色单体，共 "+(2*chromosomes)+" 条染色单体。"
    :"按高中教材计数，此时没有相连的姐妹染色单体，染色单体数为 0。";
  const steps=phases.map(([phase,anchor,,title,explain],i)=>{
    const counts=divisionCounts(diploid,anchor)[mode];
    const {chromosomes,dna}=counts;
    return ["s"+i,phase+" · "+title,explain+" 每个细胞共 "+chromosomes+" 条染色体，核 DNA 总量为 "+dna+"C。"+chromatidReading(counts)];
  });
  // The transcript follows its first cue on load. Give a targeted question
  // its own cue, then keep the entire chronological lesson for replay.
  const focused=point>0 && !/全过程|完整过程|从头|各阶段|各个阶段|各期|每个阶段|依次/.test(q) &&
    ((q.match(/前期|中期|后期|末期/g)??[]).length<=2) &&
    /前期|中期|后期|末期|复制后|分裂结束|胞质分裂后|两次分裂之间|四分体|细胞板|分裂沟|内凹|凹陷/.test(q);
  if (focused) {
    const [phase,anchor,,title,detail]=phases[point];
    const counts=divisionCounts(diploid,anchor)[mode];
    const {chromosomes,dna}=counts;
    const scope=(given?"按":"以")+"二倍体 $2n="+diploid+"$ "+(given?"计算":"为例")+"，";
    if ((!meiosis && point===4) || (meiosis && point===8)) {
      const middle=meiosis?"减数第二次分裂中期":"有丝分裂中期";
      opening=scope+middle+"每个细胞有 **"+(chromosomes/2)+" 条染色体**，后期暂时变为 **"+chromosomes+
        " 条**。姐妹染色单体分开后各算一条染色体，DNA 没有再次复制，每个细胞的核 DNA 总量仍为 "+dna+"C。"+chromatidReading(counts);
      steps.unshift(["focus","先看"+phase+" · 按整个细胞计数",
        "两极各有 "+(chromosomes/2)+" 条染色体，胞质还没分开，所以两侧要相加。点一下「"+phases[point-1][0]+"」，再切回「"+phase+"」，对照白点数和 DNA 含量。"]);
    } else {
      opening=scope+phase+"每个细胞有 **"+chromosomes+" 条染色体**，核 DNA 总量为 "+dna+"C。"+chromatidReading(counts)+detail;
      const before=divisionCounts(diploid,phases[point-1][1])[mode];
      const delta=before.chromosomes===chromosomes && before.dna===dna
        ?"两个阶段的数值相同，观察图中染色体的排列与位置。"
        :"每个细胞的读数从 "+before.chromosomes+" 条、"+before.dna+"C 变为 "+chromosomes+" 条、"+dna+"C。";
      steps.unshift(["focus","先看"+phase+" · "+title,"切换「"+phases[point-1][0]+"」和「"+phase+"」。"+delta]);
    }
  }
  return {kind:"division",title:name+" · 染色体的去向",defaults:{step:focused?point:0},
    input:{diploid,mode,cell,point,focused,phases:phases.map(([phase,anchor,pattern,title])=>({phase,anchor,pattern,title}))},
    quantities:{},opening,steps};
}
