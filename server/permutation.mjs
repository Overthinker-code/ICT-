import { permutationModel } from "../labs/permutation.mjs";

const token = "[A-Za-z0-9]{2,12}";
const explicit = [
  new RegExp("(?:^|[^A-Za-z0-9])("+token+")(?![A-Za-z0-9])\\s*(?:这个字符串|这些字符|这组字符)?\\s*(?:的)?\\s*(?:全部|全|所有)?(?:不重复|不同|唯一|去重后)?(?:的)?排列", "u"),
  new RegExp("(?:排列|重排|字符串|字母串|字符序列|字母序列|单词|输入)\\s*(?:为|是|:|=)?\\s*("+token+")(?![A-Za-z0-9])","u"),
  new RegExp("(?:permutations?|rearrangements?|anagrams?)\\s+(?:of|for)\\s+(?:(?:the\\s+)?(?:string|word|letters)\\s+)?("+token+")\\b","iu"),
];
const grammar = /排列|重排|异位词|\b(?:permutations?|rearrangements?|anagrams?)\b/iu;
const unsupported = /组合|子集|子串|环形|圆排列|圆桌|不要画|不需要画|不画图|纯文字|只用文字|文字即可|text only|no diagram|倒序|逆序|降序|组成.{0,10}位数|按位置区分|视为不同|首位|末位|首尾|开头|结尾|相邻|相连|间隔|恰好|第\s*(?:\d|[一二两三四五六七八九十])|取(?:出)?[一二两三四五六七八九十\d]+(?:个|位)|选(?:取)?[一二两三四五六七八九十\d]+(?:个|位)|码点|大小写不敏感|忽略大小写|随机|求导|代码|源码|复杂度|程序|以.+为首|不允许同一字符|无重复字符的|circular|subset|substring|combination|adjacent|start(?:ing|s)? with|end(?:ing|s)? with|case.insensitive|source code|without replacement from/i;
const commonWords = /^(?:all|anagrams?|distinct|unique|stack|string|letters|backtrack|recursion|of|for|the|print|generate|permutations?|show)$/i;
function extract(q) {
  const lists=[...q.matchAll(/\[([^\[\]]*)\]/gu)];
  if(lists.length>1)return null;
  if(lists.length){
    const match=lists[0],inner=match[1].replace(/[，、]/g,",");
    let items;
    try{items=JSON.parse("["+inner+"]");}catch{
      const tokens=inner.split(",").map(x=>x.trim());
      if(tokens.some(x=>!/^[-+]?\d+(?:\.\d+)?$|^[\p{L}\p{N}]{1,12}$/u.test(x)))return null;
      items=tokens.map(x=>/^[-+]?\d+(?:\.\d+)?$/.test(x)?Number(x):x);
    }
    if(items.length<2||items.length>12||!items.every(x=>typeof x===typeof items[0]&&
      ((typeof x==="number"&&Number.isSafeInteger(x))||(typeof x==="string"&&/^[\p{L}\p{N}]{1,12}$/u.test(x)))))return null;
    return {items,rest:q.replace(match[0]," ")};
  }
  const quoted=[...q.matchAll(/["'“‘「『`]([^"'”’」』`\r\n]+)["'”’」』`]/gu)];
  if(quoted.length>1)return null;
  if(quoted.length){
    const text=quoted[0][1];return /^[\p{L}\p{N}]{2,12}$/u.test(text)?{letters:text,rest:q.replace(quoted[0][0]," ")}:null;
  }
  // Explicit bare ASCII wording only; a Chinese operand without delimiters cannot
  // generally be separated from the surrounding sentence without guessing.
  for(const pattern of explicit){
    const match=pattern.exec(q);
    if(match&&!commonWords.test(match[1])){
      const start=match.index+match[0].lastIndexOf(match[1]);
      return {letters:match[1],rest:q.slice(0,start)+q.slice(start+match[1].length)};
    }
  }
  return null;
}
export function permutationLesson(query) {
  if (typeof query!=="string")return null;
  const q=query.trim();
  if(q.length>400||!grammar.test(q)||unsupported.test(q))return null;
  const parsed=extract(q);
  if(!parsed)return null;
  const {letters,items,rest}=parsed, characters=items||Array.from(letters);
  const operand=items?JSON.stringify(items):letters;
  // The ordinary all-distinct case already has an existing recursion lesson.
  if(new Set(characters).size===characters.length)return null;
  if(/\b[A-Z0-9]{2,}\b/.test(rest.replace(/\b(?:DFS|STACK|RECURSION|BACKTRACKING|ANAGRAMS?)\b/gi,"")) || /\d/.test(rest) || /[\[\]=<>]/.test(rest))return null;
  const english=/用英语|用英文|in english/i.test(q)||!/[\p{Script=Han}]/u.test(q);
  const lexicographic=/字典序|lexicograph|alphabetical/i.test(q);
  const model=permutationModel(items||letters,lexicographic);
  const frequencies=model.types.map((s,i)=>s+" × "+model.counts[i]).join("、");
  const divisors=model.counts.filter(n=>n>1).map(n=>n+"!").join("\\cdot ");
  const count="$\\frac{"+characters.length+"!}{"+divisors+"}="+model.total+"$";
  const steps=english?[
    ["choose","Choose a prefix","Each available character value creates one child. The stack remembers the prefixes still being explored."],
    ["skip","Group equal choices","Choosing either copy of the same character at the same depth yields the same suffix problem. Take one branch and keep the remaining count."],
    ["result","Record a leaf","When no characters remain, the prefix is a complete arrangement. Record it once."],
    ["back","Backtrack","Restore the character consumed by the returning call. Continue with the next distinct choice at its parent."],
  ]:[
    ["choose","从当前前缀选择元素","每一种剩余元素对应一个分支。选定一个元素后把新前缀压入栈，保留上层还要尝试的选择。"],
    ["skip","同一层合并相同选择","同一层选用任意一个同值元素都会得到相同前缀和相同余量，只展开其中一个分支。下一层仍能使用剩余副本。"],
    ["result","在叶节点记录排列","剩余元素用完时，当前前缀就是一个完整排列，记一次。"],
    ["back","撤销选择，回到上层","子调用返回时，把刚选的元素放回，再试上层的下一个不同字符。"],
  ];
  return {kind:"permutation",title:english?"Distinct permutations and backtracking":"重复元素的全排列与回溯",
    input:{...(items?{items}:{letters}),lexicographic,english},defaults:{step:0},
    quantities:{
      generated:{label:english?"Distinct results found":"已找到的不同排列",unit:english?"":"种"},
      remaining:{label:english?"Characters at this depth":"本层剩余元素",unit:english?"":"个"},
      skipped:{label:english?"Equal branches skipped":"累计合并的同层分支",unit:english?"":"个"},
    },
    opening:english?operand+" has multiplicities "+frequencies.replaceAll("、",", ")+". Dividing by the factorials of repeated multiplicities gives "+count+" distinct arrangements."
      :(items?"原序列 ":"原字符串 ")+operand+" 的元素次数为 "+frequencies+"。同值元素互换不产生新字符串，因此不同排列共有 "+count+" 种。",steps};
}
