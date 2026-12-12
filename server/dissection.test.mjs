import assert from "node:assert/strict";
import test from "node:test";
import katex from "katex";
import {squareLayer,pythagorasLayout} from "../labs/dissection.mjs";
import {dissectionLesson} from "./dissection.mjs";
import {buildConceptArtifact,conceptLab} from "./concept-lab.mjs";
const qOdd="用图形展示为什么 1+3+5+...+(2n-1)=n²，我想逐层去拼。";
const qPyth="勾股定理到底是怎么通过拼图来证明的？让我操作一下。";
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-8*Math.max(1,b),a+" ≠ "+b);
for(const n of [1,2,5,12,24]){
  test("逐层对应 "+n+"²，不重叠也不遗漏",()=>{
    const cells=new Set();
    for(let k=1;k<=n;k++){
      const layer=squareLayer(k);assert.equal(layer.length,2*k-1);
      for(const [x,y] of layer){assert.ok(x===k-1||y===k-1);const key=x+","+y;assert.ok(!cells.has(key));cells.add(key);}
      assert.equal(cells.size,k*k);
    }
    for(let x=0;x<n;x++)for(let y=0;y<n;y++)assert.ok(cells.has(x+","+y));
  });
}
const area=poly=>Math.abs(poly.reduce((sum,[x,y],i)=>{const [u,v]=poly[(i+1)%poly.length];return sum+x*v-y*u;},0)/2);
function inside(poly,x,y){
 const signs=poly.map(([u,v],i)=>{const [a,b]=poly[(i+1)%poly.length];return (a-u)*(y-v)-(b-v)*(x-u);});
 return signs.every(k=>k>=0)||signs.every(k=>k<=0);
}
for(const [a,b] of [[3,4],[5,12],[1,1],[.1,50],[7.3,2.1]]){
  test("四块刚性拼图和两个端态面积 "+a+" / "+b,()=>{
    const first=pythagorasLayout(a,b,[0,0,0]),last=pythagorasLayout(a,b,[1,1,1]),mid=pythagorasLayout(a,b,[.2,.55,.9]);
    assert.equal(first.first,true);assert.equal(last.last,true);assert.ok(!mid.first&&!mid.last);
    const inner=first.center;
    for(const [i,p] of first.pieces.entries()){
      near(area(p.polygon),a*b/2);near(area(mid.pieces[i].polygon),a*b/2);near(area(last.pieces[i].polygon),a*b/2);
      const moved=mid.pieces[i].polygon[0].map((v,j)=>v-p.polygon[0][j]);
      for(const [j,v] of mid.pieces[i].polygon.entries())for(let axis=0;axis<2;axis++)near(v[axis]-p.polygon[j][axis],moved[axis]);
      const [x,y]=inner[i],[u,v]=inner[(i+1)%4],[m,n]=inner[(i+2)%4];
      near((u-x)*(m-u)+(v-y)*(n-v),0);
    }
    near(area(inner),a*a+b*b);near(first.frameArea-first.triangleArea,area(inner));near(last.remaining,area(inner));
    for(let row=0;row<13;row++)for(let col=0;col<15;col++){
      const x=(col+.271)*first.s/15,y=(row+.397)*first.s/13;
      assert.equal(first.pieces.filter(v=>inside(v.polygon,x,y)).length+(inside(inner,x,y)?1:0),1);
      const inSquares=(x<a&&y<a)||(x>a&&y>a);
      assert.equal(last.pieces.filter(v=>inside(v.polygon,x,y)).length+(inSquares?1:0),1);
    }
  });
}
test("自然问法、指定 n、指定两直角边与后续修改保留题设",()=>{
 const odd=dissectionLesson(qOdd),py=dissectionLesson(qPyth);
 assert.equal(odd.input.mode,"odd");assert.equal(py.input.mode,"pythagoras");
 assert.equal(dissectionLesson("请改成 n=8",odd).defaults.n,8);
 assert.equal(dissectionLesson("请用拼图证明前 12 个正奇数的和。").defaults.n,12);
 const custom=dissectionLesson("两条直角边分别为 5 cm 和 12 cm，用拼图证明勾股定理。");
 assert.deepEqual([custom.defaults.a,custom.defaults.b,custom.input.unit],[5,12,"cm"]);
 assert.deepEqual([dissectionLesson("把 a=9",custom).defaults.a,dissectionLesson("把 a=9",custom).defaults.b],[9,12]);
 assert.equal(dissectionLesson("改成 n=2",{kind:"dissection"}),null);
 for(const q of [qOdd,qPyth]){
   const l=conceptLab(q);assert.equal(l.kind,"dissection");assert.equal(l.steps.length,3);
   assert.match(buildConceptArtifact(l).html,/lab-data/);
   for(const text of [l.opening,...l.steps.map(row=>row[2])])for(const [,t] of text.matchAll(/\$([^$]+)\$/g))katex.renderToString(t,{throwOnError:true});
 }
});
test("错误等式、混合单位与其他证明方法不能截掉",()=>{
 for(const q of ["用拼图说明1+3+5+...+(2n-1)=n³。","画前 30 个正奇数的和。","拼图说明前 5 个正奇数的和与偶数的和有什么关系。","勾股定理不要画图，只用文字。","用拼图证明余弦定理。","勾股定理拼图，直角边为 3cm 和 4m。","作勾股定理的拼图，一条直角边 a=0。","勾股定理拼图证明，a=4,b=0。","用相似三角形证明勾股定理并画图。","拼勾股定理的图，用英文讲。"])
   assert.equal(dissectionLesson(q),null,q);
});
