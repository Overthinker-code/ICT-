import test from "node:test";
import assert from "node:assert/strict";
import {createElement} from "react";
import {renderToStaticMarkup} from "react-dom/server";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";
import {bindCanvasCues,copyAnswerText,prepareMarkdown,streamingTail} from "../src/markdown.js";

const tex=String.raw;
function html(text,streaming=false){
  const source=prepareMarkdown(text,streaming);
  return renderToStaticMarkup(createElement(Markdown,{
    skipHtml:true,
    remarkPlugins:[remarkGfm,remarkMath,bindCanvasCues],
    rehypePlugins:[[rehypeKatex,{strict:"ignore",trust:false,maxSize:30,maxExpand:500}]],
  },streaming?streamingTail(source)[0]:source));
}
const equations=markup=>[...markup.matchAll(/<annotation encoding="application\/x-tex">([\s\S]*?)<\/annotation>/g)].map(m=>m[1]);
const dihedral=tex`2024 年全国卷，平面四边形。
$$n_1\cdot n_2=\sqrt 3,\quad |n_1|=\sqrt{13}, |n_2|=\sqrt{15}.$$
\sin=\sqrt{1-\frac{3}{195}}=\sqrt{\frac{64}{65}}=\frac8{\sqrt{65}}.$$
（法向量夹角与二面角相等或互补。）
\boxed{\sin(\text{二面角})=\dfrac8{\sqrt{65}}\approx0.9923}
[看图](#canvas-x-v3) ## 画布操作说明
- **打开实验**，拖动点 $P$。
- 观察 $\theta=90^\circ$ 时的数据。`;
test("the dihedral-angle answer keeps its symbols and its lesson chapter even with missing opening delimiters",()=>{
  for(const streaming of [true,false]){
    const result=html(dihedral,streaming),formula=equations(result);
    assert.equal(formula.length,5);
    assert.ok(formula[1].startsWith("\\sin="));
    assert.ok(formula[2].includes("\\sin(\\text{二面角})"));
    assert.equal(formula.at(-1),"\\theta=90^\\circ");
    assert.match(result,/<h2 data-narration-key="x-v3">画布操作说明<\/h2>/);
    assert.match(result,/<strong>打开实验<\/strong>/);
    assert.doesNotMatch(result,/katex-error/);
  }
});

test("no inference between sin, sin squared, squared argument or an unsupported numerical claim",()=>{
  const formulas=["\\sin^2\\theta","\\sin²\\theta","\\sin\\theta","\\sin(\\theta^2)","\\sin\\theta=64/65"];
  const input=formulas.map(s=>"$"+s+"$").join("，");
  assert.deepEqual(equations(html(input)),formulas);
  assert.equal(copyAnswerText(input),input);
  assert.deepEqual(equations(html("先算 \\sin^2\\theta=64/65，再由 $x$ 取 \\sin\\theta=8/\\sqrt{65}。")),
    ["\\sin^2\\theta=64/65","x","\\sin\\theta=8/\\sqrt{65}"]);
});

test("a formula group preserves row separators, text labels and explicit alignment",()=>{
  const formula=tex`\begin{aligned}
\sin^2\theta &= 1-\cos^2\theta \\
&=1-\frac{3}{195} && \text{（代入数据）} \\
\sin\theta&=\frac{8}{\sqrt{65}} && \text{（取正）}
\end{aligned}`;
  for(const body of [formula,"$$\n"+formula+"\n$$","\\[\n"+formula+"\n\\]"]){
    const result=html(body+"\n## 下一步");
    assert.equal(equations(result).length,1);
    assert.ok(equations(result)[0].includes("\\text{（取正）}"));
    assert.match(result,/<h2>下一步<\/h2>/);
    assert.doesNotMatch(result,/katex-error/);
  }
  assert.deepEqual(equations(html(tex`$$\\sin^2\\theta=\\frac{64}{65}$$`)),[tex`\sin^2\theta=\frac{64}{65}`]);
});

test("malformed delimiters stop at their own line; valid multiline fractions survive",()=>{
  const example=tex`结果 $\frac{1}{2}
后面还有 $x^2+3$，加上 $a$。`;
  assert.deepEqual(equations(html(example)),[tex`\frac{1}{2}`,"x^2+3","a"]);
  const group=tex`$$
\frac{1}{2}
（取正）
\sin\theta=\frac8{\sqrt{65}}
$$
[看图](#canvas-example-1) **继续**
观察 $P$。`;
  const rendered=html(group);
  assert.match(rendered,/data-narration-key="example-1"/);
  assert.deepEqual(equations(rendered),[tex`\frac{1}{2}`,tex`\sin\theta=\frac8{\sqrt{65}}`,"P"]);
  const fraction="先求 $\\frac{a+b}{\nc+d}$。";
  assert.deepEqual(equations(html(fraction)),["\\frac{a+b}{ c+d}"]);
  assert.equal(streamingTail(prepareMarkdown(fraction.slice(0,-2),true))[0],"先求 ");
  assert.deepEqual(equations(html("$$x=2\n（由上式可知）\n$$\ny=3\n$$")),["x=2","y=3"]);
});

test("GFM does not split absolute values, convert a norm to single bars, or lose a tight list cue",()=>{
  const table=tex`| 名称 | 值 |
|---|---|
| 绝对值 | $$|x|$$ |
| 范数 | $\left\|x\right\|$ |
| 条件概率 | $P(A|B)$ |`;
  for (const source of [table,table.split("\n").map(r=>r.slice(1,-1)).join("\n")]){
    const rendered=html(source);
    assert.equal((rendered.match(/<td>/g)??[]).length,6);
    assert.ok(equations(rendered)[1].includes("\\Vert"));
    assert.equal(equations(rendered).length,3);
    assert.doesNotMatch(rendered,/katex-error/);
  }
  const list=html("- [看图](#canvas-x-v1) **第一步**\n- [看图](#canvas-x-v2) **第二步**");
  assert.match(list,/<li data-narration-key="x-v1"/);
  assert.match(list,/<li data-narration-key="x-v2"/);
});

test("literal code, prices, explicit source requests and source-copy do not turn into math",()=>{
  const fence=String.fromCharCode(96).repeat(3);
  const code=fence+"js\nconst literal='[看图](#canvas-x-v1)';\nconst source='\\frac12';\n"+fence;
  const lesson="[看图](#canvas-x-v1) **结果**\n\n"+code;
  const wrapped=fence+"md\n"+lesson+"\n"+fence;
  assert.equal(copyAnswerText(wrapped).trim(),"**结果**\n\n"+code);
  assert.equal(copyAnswerText(wrapped,true),wrapped);
  assert.equal(prepareMarkdown(code),code);
  assert.deepEqual(equations(html(code)),[]);
  assert.deepEqual(equations(html("价格 $5 and $10 with $x$，优惠价 $5–$10 元。")),["x"]);
  assert.doesNotMatch(html(fence+"markdown\n这是推导 $x$。"),/<pre>/);
});

test("an unfinished math argument cannot consume a paragraph; deliberate text groups remain intact",()=>{
  const partial="$$\\sin\\theta=\\frac{8}{\\sqrt{65}\n文字说明不应该被吞。\n## 公式";
  assert.match(prepareMarkdown(partial),/65\}\n\$\$\n\n文字说明/);
  const text="$$\n\\text{先做\n二次求根}\n$$";
  assert.equal(prepareMarkdown(text).trim(),text);
  assert.equal(prepareMarkdown("普通文字 \\sin x tells us something."),"普通文字 $\\sin x$ tells us something.");
  assert.doesNotMatch(prepareMarkdown("读数 $$x$$--- ## 操作"),/---/);
});

test("CJK punctuation between adjacent strong phrases cannot steal a closing marker",()=>{
  for(const live of [false,true]){
    const s=html("支撑力有**竖直向上的分量**，正好抵消重力。这正是原因：**压力提供向上的分力**，桥面才稳定。",live);
    assert.doesNotMatch(s,/\*\*/);
    assert.equal((s.match(/<strong>/g)||[]).length,2);
    assert.match(html("**解释：**两侧压力不同。",live),/<strong>解释<\/strong>：两侧/);
    assert.match(html("下面是**“甲”与“乙”**两种情况。",live),/<strong>“甲”与“乙”<\/strong>/);
  }
});
