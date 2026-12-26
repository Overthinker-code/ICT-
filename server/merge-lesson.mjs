import { sortInput } from "./sequence-input.mjs";
import { mergeTrace } from "../labs/merge-model.mjs";
export function mergeLesson(q) {
  if (
    !/归并排序|合并排序|merge\s*sort/i.test(q) ||
    /自底向上|迭代|多路|三路|k路|链表|两个数组|两个有序|外排|逆序对|代码|堆排序|快排|选择排序|冒泡|插入排序|原地|bottom.up/i.test(
      q,
    )
  )
    return null;
  const input = sortInput(q);
  if (!input) return null;
  const { values, descending } = input;
  const { root, frames, tag } = mergeTrace(input);
  const tie = frames.findIndex((f) => f.choice?.tie);
  const terminal = frames.at(-1).read;
  const steps = [
    ["split", "递归拆分", "每次从中间切开，直到每一段只剩一项。点树中的分组，可以回到这一段。"],
    [
      "merge",
      "两个有序段怎样合并",
      "左右各看队首，先取" + (descending ? "较大" : "较小") + "的一项。某一侧取空后，另一侧按原顺序写入。",
    ],
    ...(tie < 0
      ? []
      : [["tie", "同值元素的先后", frames[tie].caption + "字母只标记原来的先后，不参与大小比较。"]]),
    [
      "finish",
      "核对最终次序",
      root.sorted.map(tag).join("、") +
        "。共比较 " +
        terminal.comparisons +
        " 次，写入合并结果 " +
        terminal.writes +
        " 次。",
    ],
  ];
  return {
    kind: "mergeSort",
    title: "归并排序 · 拆分与合并",
    input,
    defaults: { step: 0 },
    opening:
      "把 " +
      values.join("、") +
      " 按" +
      (descending ? "降序" : "升序") +
      "排列。先沿树向下拆分，再从叶子向上把有序的短段合成更长的有序段。",
    quantities: {
      comparisons: { label: "键值比较", unit: "次" },
      writes: { label: "合并写入", unit: "次" },
      width: { label: "当前分组", unit: "项" },
    },
    steps,
  };
}
