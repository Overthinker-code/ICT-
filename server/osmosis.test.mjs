import test from "node:test";
import assert from "node:assert/strict";
import { conceptLab, conceptLesson, buildConceptArtifact, readConceptScene } from "./concept-lab.mjs";
import { osmosisFrame } from "../labs/osmosis.mjs";

test("质壁分离解释直接纠正液泡膨大和间隙含空气的误解", () => {
  const lab=conceptLab("画个图说明植物细胞质壁分离，为什么高浓度盐水中液泡反而会变大？");
  assert.equal(lab.kind,"osmosis");
  assert.match(lab.opening,/液泡会缩小/);
  assert.equal(osmosisFrame(lab.defaults).direction,1);
  assert.match(conceptLab("质壁分离的空隙里是空气吗？").opening,/外界溶液/);
  const lesson=conceptLesson(lab,"plant");
  assert.deepEqual(lesson.steps.map(s=>s.actions[0].key),["concentrated","equal","dilute"]);
  assert.deepEqual(readConceptScene(buildConceptArtifact(lab).html).defaults,lab.defaults);
});

test("等渗仍发生双向水交换，低渗下会吸水，旧参数可回放", () => {
  const equal=conceptLab("植物细胞在等渗环境，水分子就停止运动了吗？");
  assert.match(equal.opening,/双向/);
  assert.equal(equal.steps[0][0],"equal");
  assert.equal(osmosisFrame(equal.defaults).direction,0);
  const low=conceptLab("为什么植物细胞在低渗溶液中会质壁分离？");
  assert.match(low.opening,/通常不会引起质壁分离/);
  assert.equal(low.steps[0][0],"dilute");
  assert.equal(osmosisFrame(low.defaults).direction,-1);
  const start=osmosisFrame({concentration:135,progress:0});
  assert.equal(start.volume,82);
  const end=concentration=>osmosisFrame({concentration,progress:100});
  assert.ok(end(155).gap>0 && end(155).volume<start.volume);
  assert.equal(end(100).volume,start.volume);
  assert.ok(end(58).volume>start.volume && end(58).gap===0);
  const recovery=conceptLab("画出质壁分离与复原的过程。");
  const initial=osmosisFrame({concentration:58,progress:0},recovery.input.recovery);
  assert.equal(initial.volume,end(155).volume);
});

test("不以通用植物细胞图替代具体题设、其他细胞或操作问题", () => {
  for(const q of [
    "怎样做质壁分离实验？", "质壁分离如何制片？", "高渗环境中动物细胞会质壁分离吗？",
    "计算植物细胞在浓度为0.2的溶液中的质壁分离程度。","植物细胞质壁分离的自动复原与尿素有什么关系？",
    "根据图中三组数据，比较渗透作用。","只用文字说明质壁分离。","别画图，说明植物细胞内液泡的渗透作用。",
  ]) assert.equal(conceptLab(q),null,q);
});

test("口语描述外液浓淡时显示水流方向，避免被细胞壁结构图抢占", () => {
  for (const [question, direction] of [
    ["植物细胞外面溶液更浓，溶质进不去，水往哪走？细胞壁会不会一起缩？", 1],
    ["植物细胞外液比细胞液稀，液泡怎么变？", -1],
    ["成熟植物细胞置于高渗液，溶质不可透，质壁分离是细胞壁自己缩了吗？", 1],
  ]) {
    const lab=conceptLab(question);
    assert.equal(lab?.kind, "osmosis", question);
    assert.equal(osmosisFrame(lab.defaults).direction, direction);
    if (direction === 1) assert.match(lab.steps[0][2],/细胞壁伸缩性小/);
  }
  assert.equal(conceptLab("植物细胞外面溶液更浓，但溶质能透过细胞膜，水往哪走？"),null);
  assert.equal(conceptLab("植物细胞壁和液泡分别有什么作用？")?.kind,"cellMap");
});
