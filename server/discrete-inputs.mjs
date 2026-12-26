// Only accept the variables and rules the corresponding interactive model can preserve.
const numberWord = value => /^\d+$/.test(value) ? Number(value) :
  value==="两" ? 2 : "一二三四五六七八九十".indexOf(value)+1;

export function binaryInputs(text,previous=null) {
  if (/降序|逆序|无序|未排序|没有排序|没排序|没排好|不排序|旋转|插入|边界证明|复杂度|大于等于|小于等于|第一个大于|第一个小于|所有下标|给我写|比较.*?线性|哈希|代码|python|javascript|java\b|c\+\+|pseudocode|complexity|\b(?:code|descending|unsorted|rotated|lower_bound|upper_bound)\b/i.test(text)) return null;
  const q=text.normalize("NFKC").replaceAll("−","-");
  const bracket=q.match(/\[\s*[+-]?\d+(?:(?:\s*[,、]\s*|\s+)[+-]?\d+)*\s*\]/);
  if (!bracket && /[[\]【】]/.test(q)) return null;
  const raw=bracket ?? q.match(/(?<![\d.])[+-]?\d+(?:\s*[,、]\s*[+-]?\d+)+(?![\d.])/)
    ?? (/数组|列表|序列|有序|升序|sorted|array/i.test(q)
      ? q.match(/(?<![\d.])[+-]?\d+(?:\s+[+-]?\d+){1,23}(?![\d.])/) : null);
  const prior=raw?null:previous;
  if (!raw && !prior && /上面|刚才|原来|之前|这组|上述|同一(?:数组|列表)|同样(?:的)?(?:数组|列表)|还是(?:这个|那组)|same (?:list|array)/i.test(q)) return null;
  const items=raw ? raw[0].match(/[+-]?\d+/g).map(Number) : prior?.items ?? [2,5,8,12,19,27,36,50];
  if (items.length>24 || items.some((n,i)=>Math.abs(n)>10000 || i>0 && n<items[i-1])) return null;
  const rest=raw?q.replace(raw[0]," "):q;
  const english=/in English|用英语|英文解说/i.test(q) || !/\p{Script=Han}/u.test(q);
  const first=/第一个|首次|最左|first(?:\s+occurrence)?\s+(?:of\s+)?[+-]?\d|leftmost/i.test(rest);
  const last=/最后一个|最后(?:一次)?(?:出现)?的(?=\s*[+-]?\d)|最后一次出现|最右|last(?:\s+occurrence)?\s+(?:of\s+)?[+-]?\d|rightmost/i.test(rest);
  if (first && last) return null;
  const baseMatch=rest.match(/从\s*([01零一])\s*(?:开始|计|起)|([01])[- ]based|([01零一])\s*(?:起始|起算|基下标|基索引)/i);
  const explicitBase=baseMatch?.slice(1).find(Boolean);
  const base=explicitBase==="零"?0:explicitBase==="一"?1:Number(explicitBase??prior?.base??0);
  const any=/任意|随便|普通二分|找到(?:一个|就停)|any (?:match|occurrence)/i.test(rest);
  const mode=first?"first":last?"last":any?"any":prior?.mode??"any";
  const question=baseMatch?rest.replace(baseMatch[0]," "):rest;
  const cue=question.match(/(?:寻找|查|找|搜|最后(?:一次)?(?:出现)?的|目标(?:值)?(?:是|为)?|第一个|最后一个|最[左右](?:侧|边)?(?:出现)?(?:的)?|find|search(?:\s+for)?|target(?:\s+is)?|occurrence\s+of|leftmost|rightmost)\s*[:=]?\s*([+-]?\d+)(?!\d|\.\d)/i);
  if (/\d|[\[\]]/.test(cue?question.replace(cue[0],""):question)) return null;
  const target=cue ? Number(cue[1]) : items[Math.floor(items.length*.68)];
  if (!Number.isSafeInteger(target) || Math.abs(target)>10000 || (!cue && (first || last || prior))) return null;
  const prediction=/先.{0,3}(?:猜|预测|点|选)|(?:预测|点选).{0,8}中点|每(?:步|轮).{0,10}作答|guess|predict/i.test(q);
  return {items,target,prediction,english,base,mode,example:!(raw||prior)||!cue};
}

export function recursionInputs(text, fib) {
  const q=text.normalize("NFKC").replaceAll("−","-");
  if (/记忆化|缓存|迭代|递推优化|自定义|定义为|源码|代码|复杂度|矩阵快速幂|汉诺塔|快排|二叉树|归并|尾调用|尾递归|互相调用|扩展欧几里得|最小公倍数|python|javascript|=|[-.]\d/i.test(q.replace(/\bn\s*=\s*(?=\d)/ig,""))) return null;
  if (/排列/.test(q)) {
    const token=q.match(/(?:^|[^A-Za-z0-9])([A-Za-z0-9]{2,4})(?![A-Za-z0-9])\s*["'”’」】]?\s*(?:的)?\s*(?:全|全部|所有)排列/);
    if (!token || /条件|要求|相邻|不含|必须|不能|限制|禁止|以.+开头|字典序|逆序|重复|环形|组合|交换/.test(q) ||
        /[A-Za-z0-9]/.test(q.replace(token[0],"")) || new Set(token[1]).size!==token[1].length) return null;
    return {kind:"permutation",letters:token[1]};
  }
  if (/辗转相除|欧几里得|最大公[因约]数|\bgcd\b/i.test(q)) {
    const call=q.match(/(?:gcd|最大公[因约]数|欧几里得算法|辗转相除法)\s*\(\s*(\d+)\s*,\s*(\d+)\s*\)|(\d+)\s*(?:和|与|、)\s*(\d+)\s*的最大公[因约]数/i);
    if (!call||/\d/.test(q.replace(call[0],""))) return null;
    const a=Number(call[1]??call[3]),b=Number(call[2]??call[4]);
    return a>0 && a<=9999 && b>=0 && b<=9999 ? {kind:"gcd",a,b}:null;
  }
  const explicit=fib
    ? q.match(/(?:fibonacci|fib|F|斐波那契(?:数列)?)\s*\(\s*(\d+)\s*\)|(?:斐波那契(?:数列)?\s*(?:的)?\s*第|n\s*=)\s*(\d+)/i)
    : q.match(/(\d+)\s*(?:!|的阶乘)|(?:factorial|fact)\s*\(\s*(\d+)\s*\)|阶乘\s*(?:n\s*=\s*)?(\d+)/i);
  if (/\d/.test(explicit?q.replace(explicit[0],""):q)) return null;
  if (!fib && !explicit && !/阶乘|factorial/i.test(q)) {
    // Use the factorial example only for a generic request about stack mechanics.
    const rest=q.replace(/请|能否|能|帮我|我想|给我|让|用|一个|互动图|动画|可视化|演示|展示|解释|讲解|一下|逐步|单步|看看|怎么|如何|怎样|递归|的|调用栈|调用过程|工作|运行|原理|是|吗|呢|[,。?!\s]/g,"");
    if (rest) return null;
  }
  const n=explicit?Number(explicit.slice(1).find(Boolean)):fib?5:3;
  return n<=7 ? {kind:fib?"fibonacci":"factorial",n}:null;
}

export function doorInputs(text) {
  if (/随机(?:地|随便)?打?开|随便开|不知道|不知情|不一定|不是无条件|有时|有可能|可能开出|不均匀|指定门|偏好|没开门|不开门|全部打开|两辆|多辆|两个奖|多奖|多次换/.test(text)) return null;
  const q=text.normalize("NFKC").replaceAll(/\s+/g,"");
  const doors=q.match(/(\d+|十二|十一|[一二两三四五六七八九十])(?:扇门|道门|门版本|门版|门问题|doors?\b)/i);
  const count=doors?({"十一":11,"十二":12}[doors[1]]??numberWord(doors[1])):3;
  const open=q.match(/(?:打开|开启|揭开|开)(?:了|掉|其中|恰好|另外|其余|剩下的|的)*(\d+|[一二两三四五六七八九十])(?:扇|道|个)/);
  const trialsMatch=q.match(/(\d+)(?:局|次)/);
  const opened=open?numberWord(open[1]):count-2;
  const trials=trialsMatch?Number(trialsMatch[1]):1000;
  const rest=[doors,open,trialsMatch].reduce((s,m)=>m?s.replace(m[0],""):s,q);
  if (/\d|开.*?一半|只剩.*?[三四五六七八九十]|不止一扇|[零百千万亿]扇门|[万千百]次|[万千百]局|(?:打?开|开了)[^，。]{0,6}[一二两三四五六七八九十][扇道]/.test(rest) ||
      count<3||count>12||opened<1||opened>count-2||trials<1||trials>10000) return null;
  if (opened<count-2 && !/随机|等概率|均匀/.test(q)) return null;
  return {count,opened,trials};
}

export function diceInputs(text) {
  const q=text.normalize("NFKC").replaceAll(/\s+/g,"");
  if (/不公平|不均匀|有偏|指定|不独立|点数和|之和|相加|之积|都不|奇数|偶数|恰好|只有|随机(选|挑)|(?<![六6])面骰|至少两|大于|小于|不少于|不超过|至多|不为|(?<!是)不是[一二三四五六1-6]/.test(q)) return null;
  const atLeast=q.match(/至少(?:有|出现|掷出)?[一1](?:[枚个颗粒])?(?:骰子)?(?:的)?(?:点数)?(?:是|为|掷出|得到|出现)?([一二三四五六1-6])/);
  if (!atLeast) return null;
  const face=numberWord(atLeast[1]);
  const clauses=[...q.matchAll(/第([一二12])[枚颗个粒]?(?:骰子)?(?:的)?(?:点数)?(?:也)?(?:是|为|掷出|得到|出现)?([一二三四五六1-6])/g)];
  if (clauses.length>2||clauses.some(c=>numberWord(c[2])!==face)) return null;
  const both=q.match(/(?:两[枚颗个粒](?:骰子)?(?:都|同时)?|两个点数都|都)(?:是|为|掷出|得到|出现|等于)?([一二三四五六1-6])/);
  if (both && numberWord(both[1])!==face) return null;
  const position=c=>numberWord(c[1])===1?"first":"second";
  let condition="either",event=both?"both":clauses.length?position(clauses[0]):null;
  if (clauses.length===2 || (clauses.length && both)) {
    if (!/(?:知道|已知|如果|确定|得知|已看到|已看到的|已确定|已看见|假设|告诉我)[^，,。？?]{0,10}第/.test(q)) return null;
    condition=position(clauses[0]);
    event=both?"both":position(clauses[1]);
    if (event===condition) return null;
  }
  if (!event) return null;
  return {sides:6,face,event,condition};
}
