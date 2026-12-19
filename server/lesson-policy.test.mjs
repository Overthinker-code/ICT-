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
