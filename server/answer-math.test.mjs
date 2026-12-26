import test from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import { bindCanvasCues, prepareMarkdown, streamingTail } from "../src/markdown.js";
import { answerMathPlugins } from "../src/answer-math.mjs";

function render(text, live = false) {
  const md = prepareMarkdown(text, live);
  return renderToStaticMarkup(createElement(Markdown, {
    skipHtml: true,
    remarkPlugins: [remarkGfm, remarkMath, bindCanvasCues],
    rehypePlugins: answerMathPlugins(),
  }, live ? streamingTail(md)[0] : md));
}

test("单独的汉字下标恢复行内、行间和可复制原式，保留看图锚点", () => {
  const lesson = "[看图](#canvas-axis-v1) 两段路程分别为 \\(|x_{\\甲}|\\)、\\(|y_\\乙|\\)。\n" +
    "\\[\nd=\\sqrt{x_{\\甲}^2+y_{\\乙}^2}\n\\]\n再比较 $v_{\\小车}$。";
  for (const live of [false, true]) {
    const html = render(lesson, live);
    assert.doesNotMatch(html, /formula-invalid|katex-error/);
    assert.match(html, /data-narration-key="axis-v1"/);
    assert.ok(html.includes('data-tex="|x_{\\text{甲}}|"'));
    assert.ok(html.includes('data-tex="|y_{\\text{乙}}|"'));
    assert.ok(html.includes('<formula-block data-tex="d=\\sqrt{x_{\\text{甲}}^2+y_{\\text{乙}}^2}"'));
    assert.ok(html.includes('data-tex="v_{\\text{小车}}"'));
    assert.equal((html.match(/<annotation/g) ?? []).length, 4);
  }
});

test("合法宏、换行符和已有中英文下标按原始 TeX 复制，代码块保持字面量", () => {
  for (const tex of ["x_{甲}", "v_{\\text{乙}}", "s_{\\min}", "\\def\\甲{9}x_{\\甲}", "x_{\\\\甲}"]) {
    const html = render("$"+tex+"$");
    assert.ok(html.includes('data-tex="'+tex+'"'));
    assert.doesNotMatch(html,/formula-invalid/);
  }
  const tick = String.fromCharCode(96);
  assert.match(render(tick+"x_{\\甲}"+tick), /<code>x_\{\\甲\}<\/code>/);
});

test("其他错误不猜测，拒绝一半修好的公式并保留原文，链接权限不放宽", () => {
  for (const tex of [
    "x_{\\甲2}", "x\\_{\\甲}", "x_{\\alpah}", "x_{\\甲}+\\unknown",
    "x_{\\甲}+\\href{https://example.invalid/}{y}", "\\甲 + 1", "x^{\\甲}",
    "\\def\\甲{9}x_{\\甲}+y_{\\乙}",
  ]) {
    const html = render("$"+tex+"$");
    assert.ok(html.includes('<formula-invalid data-tex="'+tex+'"'), html);
    assert.doesNotMatch(html, /<a |<img |<script/);
  }
});
