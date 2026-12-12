import test from "node:test";
import assert from "node:assert/strict";
import { interferenceLesson } from "./interference.mjs";
import { waveProbe } from "../labs/models.mjs";

const first=interferenceLesson("两个波源的振幅分别是3cm和4cm，初相位差为90度，等距点合振幅是多少？");
const amplitude=lab=>waveProbe(lab.defaults).amplitude;

test("电路和函数题的相位差不触发双源干涉，即使前一问是水波",()=>{
  for(const q of ["交流电路中电压和电流的相位差为90°，平均功率是多少？",
    "两个正弦函数相位差为90度，函数图像是什么关系？","继续用相位差解释交流电压图。",
    "把相位差改为180°，其余不变，比较两个正弦函数。","相位差90度代表什么？"]) {
    assert.equal(interferenceLesson(q),null,q);
    assert.equal(interferenceLesson(q,first),null,q);
  }
});

test("追问只替换指定的量，初相差、程差和振幅共同决定探针读数",()=>{
  assert.equal(amplitude(first),5);
  const reverse=interferenceLesson("把初相位差改为180度，其余不变。",first);
  assert.equal(amplitude(reverse),1);
  assert.match(reverse.opening,/4-3\|=1/);
  assert.equal(reverse.input.amplitudeUnit,"cm");
  const shift=interferenceLesson("把路程差调到半个波长，振幅保持不变。",reverse);
  assert.equal(shift.defaults.phase,180);
  assert.equal(shift.input.initialPath,.5);
  assert.equal(amplitude(shift),7);
  const updated=interferenceLesson("保持程差不变，把两列波的振幅改成 30 mm 和 5 cm。",shift);
  assert.equal(updated.input.amplitudeUnit,"mm");
  assert.equal(amplitude(updated),80);
  const middle=interferenceLesson("还是刚才的两列波，把 P 放在中垂线上。",updated);
  assert.equal(amplitude(middle),20);
  assert.equal(amplitude(first),5);
});

test("从不等幅切到等幅时不保留已失效的数值，无共同振幅时显式归一化",()=>{
  const source=interferenceLesson("两列水波振幅分别是2厘米和5厘米，初相位差为180度。请解释干涉。");
  assert.equal(amplitude(source),3);
  const next=interferenceLesson("沿用刚才的条件，把两列波的振幅改为相等。",source);
  assert.equal(amplitude(next),0);
  assert.equal(next.input.amplitudeUnit,"A");
  assert.match(next.opening,/未指定共同振幅/);
  const given=interferenceLesson("振幅都改为2厘米，初相差调成0度。",next);
  assert.equal(given.input.amplitudeUnit,"cm");
  assert.equal(amplitude(given),4);
});

test("冲突的条件和欠定的变化交还模型，换题时不带入旧值",()=>{
  for(const q of ["两列水波等幅，振幅分别为2和5cm，干涉后的合振幅是多少？",
    "两个波源同相，初相位差为180°。","两个水波源反相，初相差为0度。",
    "两列水波，P到两源等距，波程差为半个波长。",
    "继续，保持振幅不变，振幅都改为 6 cm。","沿用刚才的初相差不变，再把初相差改为180度。"])
    assert.equal(interferenceLesson(q,first),null,q);
  const next=interferenceLesson("换一道题，两列同频水波振幅分别为1cm和2cm，怎么干涉？",first);
  assert.equal(next.defaults.phase,0);
  assert.equal(amplitude(next),3);
  assert.match(next.opening,/不能单凭同频/);
  const unspecified=interferenceLesson("继续把路程差调到半个波长。",next);
  assert.match(unspecified.opening,/不能单凭同频/);
  assert.equal(amplitude(unspecified),1);
});
