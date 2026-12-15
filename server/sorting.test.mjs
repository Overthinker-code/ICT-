import test from "node:test";
import assert from "node:assert/strict";
import { sortingLesson } from "./sorting.mjs";
import { sortingTrace } from "../labs/sorting.mjs";

const prompt = "能演示一下插入排序怎么一步步排 [9,1,6,1,0,-3] 吗？我不想只看代码。";
test("sorting preserves duplicates, counts the actual operations and links narrative milestones", () => {
  const lesson = sortingLesson(prompt);
  assert.deepEqual(lesson.input, { values: [9, 1, 6, 1, 0, -3], algorithm: "insertion", descending: false });
  const { frames, chapters, labels, result } = sortingTrace(lesson.input);
  assert.deepEqual(result, [-3, 0, 1, 1, 6, 9]);
  assert.deepEqual(frames.at(-1).order, [5, 4, 1, 3, 2, 0]);
  assert.deepEqual(
    lesson.steps.map((step) => step[0]),
    Object.keys(chapters),
  );
  assert.match(lesson.steps.at(-1)[2], /比较 15 次，右移 13 次/);
  assert.deepEqual(
    frames[chapters.detail].active.map((i) => labels[i]),
    ["1A", "1B"],
  );
  assert.equal(frames[chapters.detail].held, 3);
  assert.equal(frames[chapters.detail + 1].phase, "insert");
});

test("sorting handles negative decimals, changes of algorithm and direction, and refuses unrelated requests", () => {
  const a = sortingLesson("直接插入排序，降序演示：－0.5、2、2.1、0");
  assert.deepEqual(a.input.values, [-0.5, 2, 2.1, 0]);
  const b = sortingLesson("再用冒泡排序，数组不变", a);
  assert.deepEqual(b.input, { ...a.input, algorithm: "bubble" });
  const c = sortingLesson("改为升序", b);
  assert.deepEqual(c.input, { ...b.input, descending: false });
  assert.deepEqual(sortingLesson("换成 [3 1 3 -5]", c).input, {
    values: [3, 1, 3, -5],
    algorithm: "bubble",
    descending: false,
  });
  assert.equal(sortingLesson("改为降序"), null);
  assert.equal(sortingLesson("换成选择排序呢", c).input.algorithm, "selection");
  for (const bad of [
    "只给我插入排序代码",
    "用纯文字讲一下冒泡排序",
    "插入排序不要图",
    "不用画布，讲选择排序",
    "只要结果，冒泡排序 [4,3,2]",
    "用文字解释选择排序",
    "讲讲折半插入排序",
    "插入排序和归并排序有什么区别",
    "插入排序 []",
    "插入排序 [7]",
    "插入排序 [1 2 X 4]",
    "冒泡排序 [1,2,3,]",
    "选择排序 [1,2,3,4,5,6,7,8,9,10,11]",
    "冒泡排序复杂度",
    "改为快速排序",
    "讲讲天空的颜色",
    "换成选择题",
    "继续讲讲天空为什么是蓝色的？",
  ]) {
    assert.equal(sortingLesson(bad, c), null, bad);
  }
});

test("all three traces keep each original token exactly once, including the temporary register", () => {
  for (const algorithm of ["insertion", "bubble", "selection"])
    for (const descending of [false, true]) {
      for (const values of [
        [1, 1],
        [4, 2],
        [1, 2, 3, 4],
        [3, 3, 1],
        [3, -1, 2, 3, 2],
        [0.5, -3, -3, -2, 1],
        [9, 8, 7, 6, 5, 4, 3, 2, 1, 0],
      ]) {
        const { frames, result, chapters, changedTies } = sortingTrace({ algorithm, values, descending });
        const direction = descending ? -1 : 1;
        assert.deepEqual(
          result,
          [...values].sort((a, b) => (a - b) * direction),
        );
        assert.deepEqual(
          Object.values(chapters),
          [...new Set(Object.values(chapters))].sort((a, b) => a - b),
        );
        assert.ok(chapters.detail > chapters.first);
        let comparisons = 0,
          swaps = 0,
          shifts = 0;
        for (const f of frames) {
          const present = f.order.filter((id) => id !== null);
          if (f.held !== null) present.push(f.held);
          assert.deepEqual(
            present.sort((a, b) => a - b),
            values.map((_, i) => i),
          );
          if (f.phase === "compare") comparisons++;
          if (f.phase === "swap") swaps++;
          if (f.phase === "shift") shifts++;
          assert.deepEqual([f.comparisons, f.swaps, f.shifts], [comparisons, swaps, shifts]);
        }
        if (algorithm !== "selection") {
          const inversions = values.reduce(
            (sum, v, i) => sum + values.slice(i + 1).filter((w) => (v - w) * direction > 0).length,
            0,
          );
          assert.equal(swaps + shifts, inversions);
          assert.equal(changedTies, false);
        } else assert.equal(comparisons, (values.length * (values.length - 1)) / 2);
      }
    }
  const selection = sortingTrace({ algorithm: "selection", values: [2, 2, 1] });
  assert.equal(selection.changedTies, true);
  const sorted = sortingTrace({ algorithm: "bubble", values: [1, 2, 3, 4] });
  assert.equal(sorted.frames.at(-1).comparisons, 3);
  assert.equal(sorted.frames.at(-1).swaps, 0);
});

test("逐趟讲解的每段正文和图解跳转都取自实际执行轨迹", () => {
  for (const question of [
    "用直接插入排序升序处理 [4,2,3,1]，展示每趟结果。",
    "冒泡排序逐轮排 [1,2,3,4]",
    "选择排序降序排 [3,3,-1,5]，列每一趟。",
  ]) {
    const lesson=sortingLesson(question);
    const {frames,chapters,labels}=sortingTrace(lesson.input);
    assert.deepEqual(lesson.steps.map(s=>s[0]),Object.keys(chapters));
    const passes=lesson.steps.filter(s=>s[0].startsWith("pass"));
    assert.equal(passes.length,question.includes("冒泡")?1:3);
    for(const [key,,text] of passes) {
      const frame=frames[chapters[key]];
      assert.ok(["insert","pass"].includes(frame.phase));
      assert.ok(text.includes("["+frame.order.map(i=>labels[i]).join(",")+"]"));
    }
  }
  const {steps}=sortingLesson("升序插入排序 [4,2,3,1]，第一轮把1放最前面吗？列每轮。");
  assert.match(steps[2][2],/第一项实际为 2.*\[2,4,3,1\]/);
  assert.match(steps[3][2],/\[2,3,4,1\]/);
  assert.match(steps[4][2],/\[1,2,3,4\]/);
  assert.equal(sortingLesson("升序插入排序 [4,2,3,1]，第八轮在哪里？列每轮。"),null);
});
