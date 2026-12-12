import { lookupCounts, lookupLimit } from "../labs/lookup.mjs";

// A comparison of *lookups*. A concrete search, index construction, or timing
// experiment needs its own inputs and should stay on the normal model route.
export function lookupLesson(question) {
  if (typeof question!=="string" || question.length>160) return null;
  const q=question.normalize("NFKC").replace(/\s+/g,"");
  const hash=/哈希表|散列表|哈希查找|散列查找|hash(?:map|table)/i.test(q);
  const linear=/(?:线性|顺序)(?:查找|搜索|扫描)|linearsearch/i.test(q);
  if (hash===linear || !/二分(?:查找|搜索)?|折半查找|binarysearch/i.test(q) ||
      !/对比|比较|区别|差异|复杂度|差别|差距|增长|性能|效率|[快慢]|耗时|几次|多少次|怎么选|哪个|哪种|vs/i.test(q)) return null;
  if (/代码|伪码|实现|编程|实测|跑分|计时|具体耗时|毫秒|纳秒|基准|证明|推导|逐步|每一步|python|java|c\+\+|code|benchmark/i.test(q) ||
      /插入|删除|更新|空间|建表|扩容|失败|不存在|没找到|命中率|平均比较|均摊|期望值|范围|查找第|第[几一二三四五六七八九]|重复/.test(q) ||
      /链表|跳表|开放寻址|探测|树|二分图|二分法|二分答案|无序|降序|字符串|自定义|上面|刚才|之前|这个数组|这个例子/.test(q) ||
      /只[要用需]|仅用|纯文字|别画|不.{0,4}(?:图|可视化|画|演示)|英文|英语|翻译|一句话|[十百千万亿](?:条|个|组|级|时|规模)/.test(q))return null;
  const size=q.match(/(?:n=|数据(?:量|规模)(?:为|是|取|=)|数组长度(?:为|是|=))(\d+)(?![\d.万亿千百^×+*/e])/i);
  const rest=q.replace(size?.[0]??"","").replace(/o\((?:1|log2?n|n)\)/gi,"");
  if (/[\d=<>^{}[\]]/.test(rest) || !/[\u4e00-\u9fa5]/.test(q))return null;
  const n=size?Number(size[1]):1024;
  if (!Number.isInteger(n)||n<1||n>lookupLimit)return null;
  const initial=lookupCounts(n,0);
  const other=hash?"哈希表":"线性查找";
  const base=["given","在同一组数据中找最大键",
    "用升序排列的 $1$ 到 $"+n+"$ 查找 $"+n+"$。二分每轮取靠左的中点，只保留比它大的候选项，直到命中。"+
    "按一次检查一个键来数，共 **"+initial.binary+" 次**，也是这种二分的最坏次数 $\\lfloor\\log_2 n\\rfloor+1$。"];
  const scale=n*2<=lookupLimit?n*2:Math.floor(n/2);
  const scaled=lookupCounts(scale,0);
  return {
    kind:"lookup",title:"二分查找与"+other,
    input:{hash,scale},defaults:hash?{n,stage:0}:{n},
    quantities:{binary:{label:"二分查找",unit:"次"},[hash?"hash":"linear"]:{label:other,unit:"次"}},
    opening:hash?
      "二分查找有时更快，因为几次在缓存中的整数比较，可能比一次哈希计算加一次不在缓存中的读表还便宜。二分查找最坏 $O(\\log n)$。在键操作为常数成本、散列均匀且装载因子受控时，哈希查找期望 $O(1)$。**这个 1 不代表只做一次操作，也不保证更快。**":
      "从头逐个查找，最坏要检查 $n$ 个键，时间复杂度是 $O(n)$。二分每次排除约一半候选，最坏只要 $O(\\log n)$，前提是数据有序且能按下标快速访问。",
    steps:[
      base,
      ...(hash?[
        ["spread","先看没有冲突的情况","用 $n$ 个桶，按键除以 $n$ 的余数选桶。这组键正好每桶一个，算出桶号后只需比较 **1 次**。图里统计键比较次数，哈希计算和内存等待不在计数内。"],
        ["collide","让所有键落到同一个桶","改用总是返回 0 的哈希函数。按从小到大的顺序把键接到同一条链的末尾，目标排在最后，要比较 **"+n+" 次**。这种链式哈希表最坏会退化为 $O(n)$。"]
      ]:[
        ["scan","从头检查到末尾","同样找最大键，线性查找从第一个位置走到最后一个位置，需要 **"+n+" 次**。如果改找第一个键，线性查找一下就能命中。最坏次数不能代表每次查询。"]
      ]),
      ["scale","改变数据量，看增长速度",
        "把数据量"+(scale>n?"翻倍到":n%2?"减半后向下取整到":"减半到")+" "+scale+"，仍然找最大键。二分的比较次数从 "+initial.binary+" 变为 "+scaled.binary+"，"+
        (hash?"无冲突时哈希仍只比较 1 次。要知道谁在你的设备上更快，需用相同的键和查询序列实测，并把建表与排序的耗时分开算。":
          "线性查找从 "+n+" 变为 "+scale+" 次。若只查一次且原数据无序，还要考虑排序开销。连续扫描也能利用缓存，比较次数不等于运行时间。")]
    ]
  };
}
