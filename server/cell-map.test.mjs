import test from "node:test";
import assert from "node:assert/strict";
import { buildConceptArtifact, conceptLab, conceptLesson } from "./concept-lab.mjs";
import { cellMapLesson } from "./cell-map.mjs";

test("结构和讲解一一对应，读图支持单独看植物或动物，也能对照",()=>{
  for (const [q,n,key] of [
    ["画个动物细胞结构图，细胞核在哪？",4,"nucleus"],
    ["植物细胞没有线粒体，对吗？",7,"mitochondrion"],
    ["动植物细胞有哪些区别？",7,"membrane"],
  ]){
    const lab=conceptLab(q);
    assert.equal(lab.kind,"cellMap");
    assert.equal(lab.input.parts.length,n);
    assert.equal(lab.input.parts[0].key,key);
    if(key==="mitochondrion")assert.match(lab.opening,/也有线粒体/);
    assert.deepEqual(lab.input.parts.map(p=>p.key),lab.steps.map(s=>s[0]));
    assert.equal(conceptLesson(lab,"atlas").steps.length,n);
    assert.ok(buildConceptArtifact(lab).html.includes("cellMap"));
  }
});
test("渗透、分裂、特殊细胞和纯文字请求不会被普通细胞图截走",()=>{
  assert.equal(conceptLab("植物细胞内外等渗时，水还会通过细胞膜吗？画示意图。")?.kind,"osmosis");
  for(const q of ["植物细胞放入清水后，细胞壁为什么不破？","画出植物细胞分裂时的细胞膜","动物细胞中成熟红细胞有细胞核吗？"])
    assert.equal(cellMapLesson(q),null);
  assert.equal(conceptLab("只用文字讲动植物细胞的区别"),null);
});
