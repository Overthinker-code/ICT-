import { test } from "node:test";
import assert from "node:assert/strict";
import { mayCompose } from "./lesson-policy.mjs";

test("忽略损耗不阻止在空会话就地建模，真实的资料过滤优先", () => {
  const fresh = { q: "忽略损耗", history: [], files: [], exclude: [] };
  const empty = { restricted: true, scoped: false, selected: [], refs: [], images: [] };
  assert.equal(mayCompose(fresh, empty), true);
  for (const key of ["files", "exclude", "history", "image", "origin", "experiment"]) {
    assert.equal(mayCompose({ ...fresh, [key]: [{}] }, empty), false, key);
  }
  for (const key of ["selected", "scoped", "refs", "images"]) {
    assert.equal(mayCompose(fresh, { ...empty, [key]: [{}] }), false, key);
  }
  assert.equal(mayCompose({ ...fresh, history: [{}] }, { restricted: false }), true);
});

import { translationRequest, presentationMode } from "./subject-tools.mjs";
test("区分真正的翻译指令与作为讲解材料的例子", () => {
  for (const q of [
    "用机器翻译举例说明自注意力的作用",
    "用一个翻译例子讲讲编码器和解码器如何配合",
    "以机器翻译为例，图解对齐的过程",
    "用中英翻译任务演示语料如何标注",
    "转录后蛋白质翻译的过程如何发生？",
  ]) {
    assert.equal(translationRequest(q), false, q);
    assert.equal(presentationMode(q, "canvas"), "canvas", q);
  }
  for (const q of [
    "翻译：用机器翻译为例，介绍这个词",
    "把下面这段话翻译成英语，里面有个翻译例子",
    "Translate this paragraph about Transformer",
    "请翻译这张图里关于细胞转录和翻译的说明",
  ]) {
    assert.equal(translationRequest(q), true, q);
    assert.equal(presentationMode(q, "canvas"), "text", q);
  }
});

import { mayRecallText } from "./lesson-policy.mjs";
test("文字追问保留原题条件；资料、历史和混合排除始终优先",()=>{
 const ask=(q,scoped=false)=>mayRecallText({q,files:[],exclude:[]},{restricted:true,scoped,selected:[],refs:[],images:[]});
 for(const q of ["沿用定义域，只用文字告诉我原因","只用中文回答","只用公式推导。"]){
   assert.equal(ask(q),true,q);
   assert.equal(ask(q,true),false,q);
 }
 for(const q of ["只用文字版附件","只用文字稿","不要参考讲义，只用文字说明","忽略上个回答，只用文字","只用《文字》","只用文字回答，排除第二段"])assert.equal(ask(q),false,q);
});

import { conceptLab } from "./concept-lab.mjs";
test("an example survives the whole routing chain, while commands stay text-only", () => {
  for (const q of [
    "Transformer 翻译一个句子时，编码器与解码器怎么传递信息？",
    "我想弄懂 Transformer 翻译一句话时，编码器和解码器是怎么配合的？能给我完整的架构，逐词看看注意力怎么变吗？",
    "用一个翻译案例解释 Transformer 里面的交叉注意力，给我看看架构图",
    "用机器翻译举例说明 Transformer 的自注意力和交叉注意力，有图可拖。",
    "用法语和中文的翻译过程来讲编码器和解码器，画个 Transformer。",
  ]) assert.equal(conceptLab(q)?.kind, "transformer", q);
  for (const q of ["请翻译这段介绍 Transformer 翻译过程时解释架构的中文", "帮我翻译这个 Transformer 架构图", "把这段 Transformer 的论文翻译成中文", "Translate this Transformer caption"]) {
    assert.equal(conceptLab(q), null, q);
  }
});
