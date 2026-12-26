import { heapTrace } from "../labs/heap-model.mjs";
import { sortInput } from "./sequence-input.mjs";

export function heapLesson(q) {
  if (
    !/堆排序|heap\s*sort/i.test(q) ||
    /斐波那契|多叉|三叉|四叉|归并|冒泡|选择排序|快排|插入排序|自顶向下|逐个插入|堆化后给|第.{1,3}趟|代码|伪码|实现函数|推导复杂度|priority queue/i.test(
      q,
    )
  )
    return null;
  const input = sortInput(q);
  if (
    !input ||
    input.values.length < 2 ||
    input.values.length > 12 ||
    input.values.some((x) => String(x).length > 5 || String(x).includes("e"))
  )
    return null;
  const minHeap = /小顶堆|小根堆|最小堆|min[- ]?heap/i.test(q);
  const maxHeap = /大顶堆|大根堆|最大堆|max[- ]?heap/i.test(q);
  if ((minHeap && !input.descending) || (maxHeap && input.descending)) return null;

  const { frames, tag } = heapTrace(input);
  const first = frames.findIndex((f) => f.phase === "extract");
  const finished = frames.at(-1);
  const top = input.descending ? "最小" : "最大";
  const toward = input.descending ? "较小" : "较大";
  const order = (frame) => "[" + frame.order.map(tag).join(", ") + "]";
  const steps = [
    [
      "start",
      "同一组数，两种读法",
      "从上到下、从左到右读树，顺序和下方数组完全一致。点一个数，观察它在两处的位置。",
    ],
    [
      "built",
      "自底向上建堆",
      "从最后一个非叶节点开始，逐个让父节点满足堆序。完整的堆为 " +
        order(frames[first - 1]) +
        "，堆顶是 " +
        tag(frames[first - 1].order[0]) +
        "。",
    ],
    [
      "extract",
      "缩小堆的范围",
      "交换堆顶和堆尾，" +
        tag(frames[first].order.at(-1)) +
        " 成为有序区的第一项。此时 " +
        order(frames[first]) +
        "，只检查剩下的堆。",
    ],
  ];
  const again = frames.findIndex((f, i) => i > first && f.phase === "extract");
  if (again > first + 1)
    steps.push([
      "repair",
      "为什么还要下沉",
      "新根来自原来的末尾，可能破坏父子次序。和" +
        toward +
        "的孩子比较，必要时交换，再沿着这一支向下检查。下一次取堆顶之前，数组为 " +
        order(frames[again - 1]) +
        "。",
    ]);
  steps.push([
    "finish",
    "核对完整次序",
    order(finished) +
      "。共比较 " +
      finished.read.comparisons +
      " 次，交换 " +
      finished.read.swaps +
      " 次。" +
      (new Set(input.values).size < input.values.length
        ? "同值项旁的字母记录原始顺序。堆排序不保证同值项的相对顺序。"
        : ""),
  ]);
  return {
    kind: "heapSort",
    title: "堆排序 · 树与数组",
    input,
    defaults: { step: 0 },
    steps,
    opening:
      "把 [" +
      input.values.join(",") +
      "] 按" +
      (input.descending ? "降序" : "升序") +
      "排列。每一轮先让堆顶成为剩余元素中的" +
      top +
      "值，再把它移到未排好部分的末尾。已经归位的数不再参加比较。",
    quantities: {
      comparisons: { label: "键值比较", unit: "次" },
      swaps: { label: "交换", unit: "次" },
      sorted: { label: "有序尾部", unit: "项" },
    },
  };
}
