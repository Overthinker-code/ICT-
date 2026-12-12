import { diceInputs } from "./discrete-inputs.mjs";
import { summarizeDice } from "../labs/dice-lesson.mjs";

const numbers=["零","一","二","三","四","五","六","七","八","九","十","十一","十二"];
const numeric=token=>/^\d+$/.test(token)?Number(token):numbers.indexOf(token);
const relations=[
  [/大于或等于|大于等于|不小于|不少于|至少|>=|≥/,"≥",(x,y)=>x>=y],
  [/小于或等于|小于等于|不大于|不超过|至多|<=|≤/,"≤",(x,y)=>x<=y],
  [/不等于|不是|≠|!=/,"≠",(x,y)=>x!==y],
  [/大于|超过|高于|>/,">",(x,y)=>x>y],
  [/小于|低于|少于|</,"<",(x,y)=>x<y],
  [/等于|为|是|=/,"=",(x,y)=>x===y]
];
const operand="(\\d+|十二|十一|[零一二三四五六七八九十])";
const comparison=new RegExp("("+relations.map(([r])=>r.source).join("|")+")"+operand);
const parity=[
  [/偶数|双数/,"偶数",x=>x%2===0],
  [/奇数|单数/,"奇数",x=>x%2===1],
  [/质数|素数/,"质数",x=>[2,3,5,7,11].includes(x)],
  [/合数/,"合数",x=>[4,6,8,9,10,12].includes(x)]
];

function descriptor(id,label,match) {return {id,label,match};}
const all=descriptor("all","不设条件",()=>true);
function ordinary(scope,relation,n) {
  const prefix={value:"点数",sum:"点数和",first:"第一枚",second:"第二枚",both:"两枚都",either:"至少一枚",one:"恰好一枚"}[scope];
  const name=n===undefined?"为"+relation:relation==="="?"为 "+n:" "+relation+" "+n;
  const predicate=parity.find(([,word])=>word===relation)?.[2]??
    (x=>relations.find(([,symbol])=>symbol===relation)[2](x,n));
  const test=(a,b)=>{
    if(scope==="sum")return predicate(a+b);
    if(scope==="both")return predicate(a)&&predicate(b);
    if(scope==="either")return predicate(a)||predicate(b);
    if(scope==="one")return predicate(a)!==predicate(b);
    return predicate(scope==="second"?b:a);
  };
  return descriptor(scope,prefix+name,test);
}
function same(equal=true){
  return descriptor(equal?"same":"different",equal?"两枚点数相同":"两枚点数不同",(a,b)=>(a===b)===equal);
}

function eventOf(text,pair){
  if ((text.match(/奇数|偶数|质数|合数|相同|相等|不同/g)??[]).length>1) return null;
  let scope="value";
  if(pair) {
    if(/点数和|之和|两数的和|和值|总和|和为|和是/.test(text))scope="sum";
    else if(/第[一1]|首枚/.test(text))scope="first";
    else if(/第[二2]/.test(text))scope="second";
    else if(/至少(?:有)?[一1]/.test(text))scope="either";
    else if(/(?:恰好|正好|只有)(?:有)?[一1]/.test(text))scope="one";
    else if(/都|均/.test(text))scope="both";
    else if(/相同|相等|一样|对子/.test(text))return same(!/不同|不相|不一样/.test(text));
    else if(/点数不同/.test(text))return same(false);
    else return null;
  }
  const src=text.replace(/(?:至少|恰好|正好|只有)(?:有)?[一1](?:个|颗|枚|粒)?/,"")
    .replace(/第[一二12](?:枚|个|颗|粒)?/,"").replace(/之?和是|之?和为|和值为/,"为");
  const hit=src.match(comparison);
  const classification=parity.filter(([pattern])=>pattern.test(src));
  if(hit){
    if(classification.length || comparison.test(src.replace(hit[0],"")))return null;
    const n=numeric(hit[2]);
    if (n<0||n>(scope==="sum"?12:6)||/[0-9]面|十一[一二三四五六七八九]|十[三四五六七八九]/.test(hit[0]))return null;
    const relation=relations.find(([r])=>r.test(hit[1]))[1];
    return ordinary(scope,relation,n);
  }
  if(classification.length!==1 || /不是|非|不为|不能|不可能|至少|至多/.test(src))return null;
  return ordinary(scope,classification[0][1]);
}

function parse(q,pair) {
  // Keep the distinction between an unspecified die and a named die, including
  // questions that first mention a weaker condition and then tighten it.
  if (pair && /至少(?:有)?[一1]/.test(q) && !/奇数|偶数|质数|点数和|之和|相同|不同|对子/.test(q)) {
    const previous=diceInputs(q);
    if(!previous)return null;
    const {face,event,condition}=previous;
    return {known:ordinary(condition,"=",face),target:ordinary(event,"=",face),face};
  }
  const clauses=q.split(/[，,。;?!、]|条件下|的情况下|再求|则|[求问](?=第|两|点|掷|和|大于|小于|偶数|奇数|质数)/).filter(Boolean);
  const events=clauses.map(c=>({condition:/已知|给定|知道|如果|确认|确定|假设/.test(c),event:eventOf(c,pair)}));
  const selected=events.filter(x=>x.event);
  if(events.some(x=>x.condition&&!x.event) || !selected.length || selected.length>2)return null;
  if(selected.length===1) return selected[0].condition?null:{known:all,target:selected[0].event};
  if(selected.every(x=>x.condition))return null;
  const index=selected[1].condition?1:0;
  if(!selected[index].condition&&!/条件下|的情况下|时[,，]|再求|则/.test(q))return null;
  return {known:selected[index].event,target:selected[1-index].event};
}

export function diceLesson(question) {
  if(typeof question!=="string" || question.length>170)return null;
  const q=question.normalize("NFKC").replace(/\s+/g,"").replaceAll("色子","骰子");
  if(!/骰/.test(q) || !/概率|可能性|几率|样本空间|机会/.test(q)) return null;
  // Uniform enumeration is not a probability model for biased rolls or a
  // protocol that reveals the value of a randomly selected die.
  if (/[不非](?:均匀|公平|独立)|偏[向骰置]|有偏|加权|不等概|权重|作弊|灌铅|关联|抽样|随机(?:挑|选择|选)|重复|模拟|实验次数|代码|证明|期望|方差|不放回|乘积|之积|之差|最大|最小|倍数|相邻|平方|至少[两二]|不同颜色的球|不画|不要图|不用图|只用文字|仅用文字|不要画|一句话|[^六6]面(?:的)?骰|(?:[三四五六七八九十]|[3-9]|\d{2,})[个颗枚粒只].{0,7}骰|(?:[二两三四五六七八九十]|[2-9]|\d{2,})次|\d\.\d|[-−]\d|十[三四五六七八九]/.test(q))return null;
  if (/或者|还是|并且|且[点大为小等]|[0-9一二三四五六七八九十][或至到、][0-9一二三四五六七八九十]|(?:不小于|不大于|超过|以上|以下).{0,7}(?:不小于|不大于|超过|以上|以下)/.test(q))return null;
  const pair=/(?:两|二|2)[枚个颗粒只]?(?:独立|公平|均匀|相同|不同|普通|标准|的|六面|6面)*骰|双骰/.test(q);
  if(!pair && /[两二2][枚个颗粒只].{0,7}骰|第[一二12][个枚颗粒]|点数和|点数之和/.test(q))return null;
  const parsed=parse(q,pair);
  if(!parsed)return null;
  const {known,target,face}=parsed;
  const rolls=Array.from({length:pair?36:6},(_,i)=>pair?[1+Math.floor(i/6),1+i%6]:[i+1]);
  const alternatives=pair?
    [...["either","first","second","both","one"].map(scope=>ordinary(scope,"=",face??6)),
      same(),same(false),ordinary("sum","=",7),ordinary("sum","≥",9),ordinary("sum","偶数"),ordinary("first","偶数"),ordinary("second","奇数")]:
    [...parity.map(([,title])=>ordinary("value",title)),
      ...[1,2,3,4,5].flatMap(n=>[ordinary("value",">",n),ordinary("value","≤",n)]),
      ...[1,2,3,4,5,6].map(n=>ordinary("value","=",n))];
  const byLabel=new Map([all,known,target,...alternatives].map(rule=>[rule.label,rule]));
  const events=[...byLabel.values()].map(({label,match})=>({label,ids:rolls.flatMap((roll,i)=>match(...roll)?[i]:[])}));
  const index=rule=>events.findIndex(e=>e.label===rule.label);
  const defaults={known:index(known),target:index(target),stage:2};
  if(!events[defaults.known].ids.length)return null;
  const input={sides:6,pair,face,condition:known.id,event:target.id,rolls,events};
  const m=summarizeDice(input,defaults);
  const restricted=known.id!=="all";
  const matches=rolls.filter((_,i)=>m.outcomes[i]==="match");
  const labels=matches.length<=6 && matches.length?"，即 "+matches.map(x=>pair?"("+x.join(", ")+")":x[0]).join("、"):"";
  return {
    kind:"diceLesson",title:pair?"两枚骰子的样本空间":"一枚骰子的样本空间",
    defaults,input,
    quantities:{eligible:{label:"条件内结果",unit:"种"},good:{label:"命中结果",unit:"种"},chance:{label:restricted?"条件概率":"概率",unit:"%"}},
    opening:(pair?"假设两枚六面骰子独立且公平。":"假设六面骰子公平。")+
      (restricted?"已知「"+known.label+"」，":"")+"「"+target.label+"」的概率是 $"+m.fraction+"$。",
    steps:[
      ["sample","先列出等可能的结果",pair?"行代表第一枚，列代表第二枚。每格是一对有顺序的结果，一共有 36 格。":"从 1 到 6，每个点数各占一格。公平骰子的六种结果等可能。"],
      ["condition",restricted?"只保留已知条件允许的结果":"选定样本空间",restricted?
        "排除不满足「"+known.label+"」的结果，剩下 "+m.eligible+" 种。这就是计算条件概率用的分母。":
        "题目没有给出筛选条件，保留全部 "+rolls.length+" 种结果。试着更换条件，观察分母怎么变。"],
      ["answer","在保留的格子里数命中","满足「"+target.label+"」的有 "+m.good+" 种"+labels+"。"+
        "用命中数除以保留数，得到 $\\frac{"+m.good+"}{"+m.eligible+"}"+(m.fraction===m.good+"/"+m.eligible?"":"="+m.fraction)+"$。"]
    ]
  };
}
