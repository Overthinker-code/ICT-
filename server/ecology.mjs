import { energyProfile, energyText } from "../labs/ecology.mjs";

// Adjacent assimilation ratio as used in the high-school model.
// https://swxjx.ecnu.edu.cn/CN/article/downloadArticleFile.do?attachType=PDF&id=13484
// https://openstax.org/books/biology-2e/pages/46-2-energy-flow-through-ecosystems
const roles=["生产者","初级消费者","次级消费者","三级消费者","四级消费者","五级消费者"];
const levels="一二三四五六";
const ordinal=s=>/^\d+$/.test(s)?Number(s):levels.indexOf(s.replace("两","二"))+1;
const producer=/^(?:[a-z]|生产者|草|小草|水草|野草|牧草|青草|浮游植物|稻|水稻|小麦|麦子|稻谷|玉米|玉米植株|豆苗|野花|苜蓿|苔藓|海藻|藻|水藻|藻类|绿藻|硅藻|藻类植物|树叶|乔木|草本植物|植物|绿色植物|草籽|草地植物|树|树木|白菜|蔬菜|青菜|灌木|花草|大豆|谷物|竹子)$/i;
const valid=name=>/^(?:[\p{Script=Han}]{1,8}|[a-z])$/iu.test(name)&&!/传递|能量|营养级|食物|吃|流动|同化|分解者|捕食|个体|摄入|太阳|效率|已知|其中|分别|计算|多少/.test(name);

function chainOf(text) {
  const clauses=text.split(/[,;。:「」『』“”()【】!?]/);
  const chains=clauses.filter(clause=>clause.includes("→"));
  if (!chains.length) {
    const links=clauses.filter(c=>c.includes("吃")).map(c=>c.match(/^([\p{Script=Han}]{1,6})吃([\p{Script=Han}]{1,6})$/u));
    if(!links.length)return;
    if (links.some(link=>!link) || links.length>=roles.length) return null;
    const start=links.find(([,a,b])=>producer.test(b));
    if(!start)return null;
    const names=[start[2]];
    for(let i=0;i<links.length;i++){
      const next=links.filter(([,a,b])=>b===names.at(-1));
      if(next.length!==1 || names.includes(next[0][1]) || !valid(next[0][1]))return null;
      names.push(next[0][1]);
    }
    return names;
  }
  if (chains.length!==1) return null;
  const chain=chains[0].split("→");
  if (chain.length<2||chain.length>roles.length) return null;
  chain[0]=chain[0].replace(/^.*食物链(?:是|为|有|中)?/,"")
    .replace(/^(?:请|帮我|给我|演示|可视化|模拟|图解|分析|画出|画|用|以|在|从|展示|假设|已知|讲讲|沿着|沿)+/,"");
  chain[chain.length-1]=chain.at(-1).replace(/(?:这条|这几级|之间|组成|构成|的|中|里|各|每|能量|食物链|如果|按|请|做一|画一|为例|有多少|能得到|可以得到|可获得|展示|演示|可视化|讲解|分析|画出).*$/,"");
  if (!producer.test(chain[0]) || !chain.every(valid) || new Set(chain).size!==chain.length) return null;
  return chain;
}
export function ecologyLesson(query){
  const text=query.normalize("NFKC").replace(/\s+/g,"").replace(/(?:-+>|[➡⟶⇒]|(?<=[\p{Script=Han}a-zA-Z])[—-](?=[\p{Script=Han}a-zA-Z]))/gu,"→").replaceAll("\ufe0f","")
    .replace(/第[一1]营养级(?=的?(?:同化|能量|固定|有|为|是))/g,"生产者");
  if (text.length>260 || !/食物链|能量金字塔|营养级|生态系统|生态学|生产者|→|吃/.test(text) ||
      !/能量|同化|传递效率|金字塔|[kKmM]?J|焦耳/.test(text) ||
      /食物网|循环|生物量|个体数|一只|一头|种群数量|体重|体积|体长|数量金字塔|摄食量|摄入|摄取|粪便|净生产|呼吸量|分解者|输入太阳|太阳辐射|照射|光能利用|光合效率|富集|反推|至少|最少|最多|最大|最小|需要多少|倒推|饲料|实验步骤|比较两|千克|公斤|kg|只用文字|不要画|不用图|翻译|代码/.test(text)) return null;
  const chain=chainOf(text);
  if (chain===null || !chain && /吃|被捕食|捕食关系|、[^\d]|例如|分别为.*和.*和|兔|蛙|鹰|狼|鼠|鱼|蛇|鹿|狐狸|蝗虫/.test(text)) return null;

  const estimate=/10%(?:~|—|–|-|至|到)20%/.test(text);
  if (estimate && /\d(?:万)?(?:千焦|焦耳|[kKM]?J)/.test(text))return null;
  const normalized=text.replace(/10%(?:~|—|–|-|至|到)20%/g,"");
  const count=normalized.match(/([一二三四五六两\d]+)个营养级/);
  const destination=text.match(/第([一二三四五六两\d]+)营养级/);
  if (count && ![2,3,4,5,6].includes(ordinal(count[1])) || destination&&!ordinal(destination[1]))return null;
  if (/[七八九十百]个?营养级|第[七八九十百]营养级|[\d%]~|负\d|[-−]\d|[\d.]\.\.|[^\d]\.\d|\d,\d{3}|百分之|成分|千卡/.test(normalized)) return null;
  let leftover=normalized.replace(count?.[0]??"","").replace(destination?.[0]??"","");
  const rates=[...leftover.matchAll(/(\d+(?:\.\d+)?)%/g)].map(([,n])=>Number(n));
  if(rates.some(p=>p<.1||p>=100||Math.abs(p*100-Math.round(p*100))>1e-8))return null;
  if (rates.length && (!/效率|逐级|每级|传递|流入|流向|按|传给/.test(text) ||
    /[％%](?:到|至|或|提高|降低|改|调整|损失|消耗)|增加|减少|传递率变化|消耗|损失率/.test(text))) return null;
  leftover=leftover.replace(/\d+(?:\.\d+)?%/g,"");
  const energy=leftover.match(/(\d+(?:\.\d+)?)(万)?(千焦耳?|焦耳|MJ|[kK]J|J)(?![a-zA-Z/·])/);
  const suffix=energy?.[3];
  const unit=suffix==="MJ"?"MJ":suffix==="J"||suffix==="焦耳"?"J":"kJ";
  const amount=energy?Number(energy[1])*(energy[2]?1e4:1):10000;
  if (/[\d%×^]|[一二三四五六七八九十百千万]千?焦/.test(leftover.replace(energy?.[0]??"","")) || !(amount>=.001&&amount<=1e9)) return null;
  if (energy) {
    const lead=leftover.slice(0,energy.index).split(/[,;。]/).at(-1);
    if (chain?.slice(1).some(name=>lead.includes(name)) || /消费者|次级|末级|顶级|顶端|获得了?|流入到/.test(lead) ||
      !(/生产者|初始|起始|固定|起点|输入|基底|底层|起初/.test(lead) || chain&&lead.includes(chain[0]) || /第[一1]营养级/.test(text)))return null;
  }
  const named=chain?.findIndex(name=>text.split(/[,;。!?]/).some(s=>!s.includes("→")&&s.includes(name)&&/多少|求|计算|算出/.test(s)));
  const requested=destination?ordinal(destination[1]):named>0?named+1:null;
  const n=chain?.length??(count?ordinal(count[1]):rates.length>1?rates.length+1:requested??4);
  if(n<2||n>6||requested>n||count && ordinal(count[1])!==n||rates.length>1 && rates.length!==n-1) return null;
  if((!rates.length||!energy)&&/多少(?:焦耳|千焦|能量)|求.{0,12}(?:同化量|能量)|算出|是多少|能量为多少/.test(text))return null;
  if(energy&&!chain&&!count&&!requested&&rates.length<=1)return null;
  const names=chain??(energy||count||requested||rates.length>1 ? roles.slice(0,n)
    : /水生|海洋|湖泊|池塘/.test(text)?["浮游植物","浮游动物","小鱼","大鱼"]:["草","蝗虫","青蛙","蛇"]);
  const ratesByLink=names.slice(1).map((_,i)=>rates[i]??rates[0]??10);
  const defaults={energy:amount,level:requested??n,...Object.fromEntries(ratesByLink.map((rate,i)=>["eff"+(i+1),rate]))};
  const energies=energyProfile(defaults,n);
  const demo=!energy||!rates.length;
  const statement=(estimate?"10%～20% 是常用估计，不同生态系统的传递效率会有差异。":"")+
    (demo?"能量沿食物链单向传递、逐级递减。以这条链为例，":"按题设，")+names.join(" → ")+"。"+(!energy?"假设生产者固定 10000 kJ。":"")+
    (!rates.length?"先假设各级传递效率为 10%。":"")+
    "经过 "+(defaults.level-1)+" 次传递，"+names[defaults.level-1]+"这一营养级的同化量为 **"+energyText(energies[defaults.level-1])+" "+unit+"**。";
  const readings=names.map((name,i)=>name+" "+energyText(energies[i])+" "+unit).join(" → ");
  return {kind:"ecology",title:"食物链与能量金字塔",input:{names,unit},defaults,
    quantities:{selectedEnergy:{label:"本级同化量",unit},share:{label:"占生产者的比例",unit:"%"},topEnergy:{label:"最高级同化量",unit}},
    opening:statement,
    steps:[
      ["chain","沿箭头读食物链","在同一范围、同一时间内，按每一级的总同化量比较。"+readings+"。这些量描述整个营养级，不能直接当作一只动物吃进的能量，也不能换算成生物数量或生物量。"],
      ["link","比较相邻两级","传递效率等于下一级同化量除以本级同化量。第一段是 "+energyText(amount)+" × "+ratesByLink[0]+"% = "+energyText(energies[1])+" "+unit+"。10%～20% 是常用的教学估计，实际效率随生态系统和营养级变化，并非定律。"],
      ["end","为什么越往上能量越少","每多一段就要再乘一次传递效率。未传给下一级的部分，有的通过呼吸以热散失，有的留在本级或随遗体残留物进入分解者途径。点选一层，调节传入效率，比较它和更高各层的变化。默认图压缩了层宽差异，点「按比例显示」可看实际比例。"],
    ]};
}
