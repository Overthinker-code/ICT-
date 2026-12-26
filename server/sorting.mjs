import { withoutRepeatedReferences } from "./sequence-input.mjs";
import { sortNames, sortingTrace } from "../labs/sorting.mjs";

const methods = [
  ["insertion", /(?:直接)?插入排序|插排(?=法|时|过程|算法|排序|演示|可视化|把|这|[\s，,：:\[])(?=.*(?:数组|暂存|序列|排序|逐格|同值|[0-9]\s*[,、]))|直接插入法|插入排序法|\binsertion sort\b/i],
  ["bubble", /(?:冒泡|气泡)排序|冒泡法|\bbubble sort\b/i],
  ["selection", /(?:简单|直接)?选择排序|\bselection sort\b/i],
];
const number = /[+-]?(?:\d+(?:\.\d+)?|\.\d+)/g;
const list = /[+-]?(?:\d+(?:\.\d+)?|\.\d+)(?:(?:\s*[,、;]\s*|\s+)[+-]?(?:\d+(?:\.\d+)?|\.\d+))+/g;
function validValues(values) {
  return (
    Array.isArray(values) &&
    values.length >= 2 &&
    values.length <= 10 &&
    values.every(
      (v) => Number.isFinite(v) && Math.abs(v) <= 9999 && String(v).length <= 6 && !String(v).includes("e"),
    )
  );
}
export function sortingLesson(query, previous) {
  if (typeof query !== "string" || query.length > 260) return null;
  let q = query
    .normalize("NFKC")
    .replaceAll("−", "-")
    .trim()
    .replace(/(?:不想|不要|别|不用)(?:只|光|仅)?(?:看|给我|给|写|是|贴)?(?:纯)?代码/g, "");
  const showPasses = /(?:每一?|逐|各)(?:趟|轮)/.test(q);
  // A proposed first move is a claim, not another array or a positional constraint.
  const claim = showPasses && q.match(/第(?:一|1)(?:轮|趟)(?:先|就)?把([+-]?\d+(?:\.\d+)?)放(?:在|到)?(?:最前面?|第一位)吗/);
  if (claim) q = q.replace(claim[0], "");
  if (
    /只(?:要|给|看|用|想要|需|输出|返回)(?:我|纯|最终)?(?:答案|结果|文字|代码|文本)|不要(?:图|演示|动画|画|可视化)|不用(?:图|演示|动画|画|可视化)|纯文|不要用|别用|复杂度|程序|代码|翻译|快排|快速排序|归并|二分|折半|希尔|堆排序|桶排序|计数排序|基数排序|随机|倒数|多组|字符串|链表|自定义|绝对值|第[一二三四五六七八九十\d]+[轮步趟]|code only|text only|without (?:a )?(?:visual|diagram)|python|java/i.test(
      q,
    )
  )
    return null;
  if (
    /(?:用|只需|仅需|只给|仅给)(?:简单|一段)?文字|文字(?:描述|说明|解释|讲解|即可)|(?:不需要|不要|不用|别|无需|不想看)(?:再|给我|做|用|画|画出|生成|打开|看)*(?:可视化|演示|图|画布|实验|动画)|(?:再|同时|还要|另外)(?:讲|帮|说明|介绍)|单句|一句话|只要.{0,4}(?:答案|结果)|无须展示/.test(
      q,
    )
  )
    return null;
  const prior =
    previous?.kind === "sorting" &&
    Object.hasOwn(sortNames, previous.input?.algorithm) &&
    validValues(previous.input.values)
      ? previous.input
      : null;
  const directionUp = /升序|从小到大|由小到大|递增|从低到高|ascending/i.test(q);
  const directionDown = /降序|从大到小|由大到小|递减|从高到低|descending/i.test(q);
  if (directionUp && directionDown) return null;

  const matches = [...q.matchAll(list)];
  if (matches.length > 1) return null;
  const count = q.match(/(?:这|那|共|有)([一二两三四五六七八九十]|\d+)\s*个(?:数|元素|整数)/);
  if (count && matches.length) {
    const expected = Number(count[1]) || "一二三四五六七八九十".indexOf(count[1].replace("两","二")) + 1;
    if (matches[0][0].match(number).length !== expected) return null;
    q = q.replace(count[0],"");
  }
  const body = withoutRepeatedReferences(q.replace(list, "#"), matches[0]?.[0].match(number).map(Number));
  if (
    /\d|[.+-]#|#[.+-]|[一二三四五六七八九零十 两]\s*[、,]\s*[一二三四五六七八九零十]|[a-z]\s*[,、]|[,、]\s*[a-z]\b/i.test(
      body,
    )
  )
    return null;
  const brackets = body.match(/[\[\]【】{}]/g);
  if (
    brackets &&
    (!matches.length || brackets.length !== 2 || !/(?:\[\s*#\s*\]|【\s*#\s*】|\{\s*#\s*\})/.test(body))
  )
    return null;
  const methodsFound = methods.filter(([, pattern]) => pattern.test(q));
  if (methodsFound.length > 1) return null;
  const follow =
    prior &&
    /^(?:请|继续|再|能|可以|用|把|改成|改为|换成|切换到|换为|不变|保持|沿用|上面|同样|同一|上次|之前|刚才|这|那|组|原|个|的|按|数组|排序|数列|序列|数据|数字|排|看|试试|演示|一遍|重复|一次|一下|从大到小|从小到大|升序|降序|呢|吧|吗|直接插入|插入|冒泡|选择|[。,.!?？、，\s#\[\]【】])+$/u.test(
      body,
    );
  if (
    !methodsFound.length &&
    (!follow || !(matches.length || directionUp || directionDown || /冒泡|插入|选择/.test(body)))
  )
    return null;
  if (
    !follow &&
    /上面|同样|同一|上次|之前|刚才|沿用|不变|这组|这个数组|上述|给定|以下/.test(q) &&
    !matches.length
  )
    return null;
  const algorithm =
    methodsFound[0]?.[0] ??
    (/冒泡/.test(q)
      ? "bubble"
      : /插入/.test(q)
        ? "insertion"
        : /选择/.test(q)
          ? "selection"
          : prior?.algorithm);
  const descending = directionDown || (!directionUp && !!(follow && prior.descending));
  const example = !matches.length && !follow;
  if (
    example &&
    /数组是|数组为|数据是|数据为|对以下|对给定|为空|空数组|空列表|单个元素|只有一个|[一二三四五六七八九十两]+个(?:数字|元素|整数)|给出|如下/.test(
      q,
    )
  )
    return null;
  const values = matches.length
    ? matches[0][0].match(number).map(Number)
    : follow
      ? prior.values
      : [3, 2, 3, 1, 5];
  if (!validValues(values)) return null;
  if (claim && !matches.length) return null;
  const input = { algorithm, descending, values, ...(showPasses && { showPasses:true }) };
  const { frames, labels, result, chapters, stability } = sortingTrace(input);
  const duplicate = new Set(values).size < values.length;
  const first = frames[chapters.first],
    detail = frames[chapters.detail],
    last = frames.at(-1);
  const milestones = showPasses
    ? Object.entries(chapters).filter(([key]) => key.startsWith("pass")).map(([key,index]) => {
        const frame = frames[index];
        const order = frame.order.map(i => labels[i]);
        const correction = claim && frame.pass === 1
          ? (values[frame.order[0]] === Number(claim[1]) ? "是的。" : "第一项实际为 " + order[0] + "。")
          : "";
        return [key, "第 " + frame.pass + " 趟", correction + frame.title + "。" + frame.note + " 此时顺序为 [" + order.join(",") + "]。"];
      })
    : [[
        "detail",
        detail.phase === "compare" ? "遇到相同的数" : "观察位置变化",
        "第 " + detail.pass + " 趟，" + detail.title + "。" + detail.note,
      ]];
  const order = descending ? "从大到小" : "从小到大";
  const title = sortNames[algorithm];
  return {
    kind: "sorting",
    title: title + " · " + (descending ? "降序" : "升序"),
    input,
    defaults: { step: 0 },
    quantities: {
      comparisons: { label: "比较次数", unit: "次" },
      ...(algorithm === "insertion"
        ? { shifts: { label: "右移次数", unit: "次" } }
        : { swaps: { label: "交换次数", unit: "次" } }),
    },
    opening:
      (example ? "以一组数据演示，" : follow && !matches.length ? "沿用上次的数组，" : "") +
      "用**" +
      title +
      "**把 " +
      JSON.stringify(values) +
      " " +
      order +
      "排列。" +
      (duplicate ? "相同数值按出现顺序标上 A、B 等字母，比较时只看数值。" : "") +
      "点一个数字，可以跟踪它从原位到当前位置的变化。",
    steps: [
      ["start", "先看规则", frames[0].note],
      ["first", "第一次比较", first.title + "。" + first.note],
      ...milestones,
      [
        "done",
        "核对结果",
        "最终顺序为 " +
          JSON.stringify(result) +
          "。" +
          (duplicate ? "带标记的顺序是 " + last.order.map((i) => labels[i]).join("、") + "。" : "") +
          "比较 " +
          last.comparisons +
          " 次，" +
          (algorithm === "insertion" ? "右移 " + last.shifts : "交换 " + last.swaps) +
          " 次。" +
          stability,
      ],
    ],
  };
}
