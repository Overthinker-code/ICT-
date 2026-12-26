import test from "node:test";
import assert from "node:assert/strict";
import { scalarCompiler } from "./scalar-expression.mjs";

const compile = scalarCompiler({ x: 1, a: 1, d: 1 }, 1e6, null, {
  select: (v, yes, no) => (v >= 0 ? yes : no),
});

test("复合条件仅在 select 内生效，保留符号阈值、算术括号与逻辑优先级", () => {
  const test = compile("select(x<0 or x>2 and x<=4,5,7)");
  assert.deepEqual(
    [-1, 0, 2, 3, 4, 5].map((x) => test({ x })),
    [5, 7, 7, 5, 5, 7],
  );
  const nested = compile("select(((x-a)*2>1 && (x+1)<4) || (x==5), x, -1)");
  assert.deepEqual(
    [0, 1, 2, 3, 5].map((x) => nested({ x, a: 1 })),
    [-1, -1, 2, -1, 5],
  );
  assert.equal(compile("select((x-a),4,0)")({ x: 1, a: 1 }), 4);
  assert.equal(compile("select(x<0 or (x>1 and x<3), select(x<0,1,2),0)")({ x: 2 }), 2);
  assert.equal(compile("select(x>1 and select(a>1,3,0)<1,6,5)")({ x: 2, a: 1 }), 6);
});
test("运算树不会隐去定义域错误，不接收布尔算术或不完整的比较", () => {
  for (const expr of [
    "select((x>1)+1,0,1)",
    "select(x>1 and x,1,0)",
    "x<1",
    "(x>1)",
    "select(0<x<3,1,2)",
    "select(x<0 ||,2,3)",
    "select(x>0,1,x>1)",
    "select(x>0 and a.b>0,0,1)",
  ])
    assert.throws(() => compile(expr));
  assert.ok(Number.isNaN(compile("select(x==0 or 1/x>1,1,0)")({ x: 0 })));
  assert.ok(Number.isNaN(compile("select(x>0 and x<1,1,1/a)")({ x: 0.5, a: 0 })));
});
test("按十进制步长取整，正负边界精确，紧邻边界的真实差异不能被吞掉", () => {
  const down = compile("floor(x/d)"),
    up = compile("ceil(x/d)");
  for (let i = -100; i <= 100; i++) {
    for (const d of [0.1, 0.05, 0.0001, 0.07]) {
      const params = { x: Number((i * d).toFixed(6)), d };
      assert.equal(down(params), i);
      assert.equal(up(params), i);
    }
  }
  assert.equal(down({ x: 0.29999999999999993, d: 0.1 }), 2);
  assert.equal(up({ x: 0.3000000000000001, d: 0.1 }), 4);
  assert.equal(down({ x: -0.3000000000000001, d: 0.1 }), -4);
  assert.equal(compile("floor(0.3/0.1-0.000000001)")({}), 2);
});
