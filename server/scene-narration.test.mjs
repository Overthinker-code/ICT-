import test from "node:test";
import assert from "node:assert/strict";
import { decimalGuide, lessonReading, narrationGuide, planningGuide } from "./scene-narration.mjs";
import { composeStage } from "./stage-tool.mjs";
import { calculusOpening, verifiedCalculusLesson } from "./calculus-answer.mjs";
import { maasTurn } from "./model.mjs";

test("近似读数默认最多两位小数，允许题目指定精度或科学计数法", () => {
  const basic = lessonReading();
  assert.deepEqual([0,-0,1.005,2.5,3.14159,1.234e-8].map(basic),["0","0","1.01","2.5","3.14","1.23E-8"]);
  assert.equal(lessonReading("请保留四位小数")(1.5),"1.5000");
  assert.equal(lessonReading("小数点后 ３ 位")(Math.PI),"3.142");
  assert.equal(lessonReading("结果精确到0.0001")(Math.PI),"3.1416");
  assert.equal(lessonReading("用两位有效数字")(123.1),"120");
  assert.equal(lessonReading("用科学计数法，保留四位有效数字")(0.00015489),"1.549E-4");
});

test("动态场景只格式化首句中的测量值，输入、原始读数和复算证据不被覆盖", () => {
  const source = {
    title:"传感器位移",unit:"m",driver:"t",
    controls:[{key:"t",value:1.23456,min:1,max:3,label:"时间",unit:"s"}],
    points:[{id:"O",x:0,y:0},{id:"P",x:"t",y:"sqrt(t)"}],
    objects:[{type:"line",from:"O",to:"P"}],
    readings:[{key:"z",expr:"sqrt(t)",label:"高度",unit:"m"}],
  };
  const saved = structuredClone(source);
  const a = composeStage(source);
  const b = composeStage(source,null,"初始高度，保留四位小数");
  assert.match(a.summary,/1\.23456s，高度约 1\.11m/);
  assert.match(b.summary,/1\.23456s，高度约 1\.1111m/);
  assert.equal(a.verified.values.z.value,Math.sqrt(1.23456));
  assert.deepEqual(a.verified.values,b.verified.values);
  assert.deepEqual(source,saved);
});

test("微积分的近似面积与区间边界、分数结论分开排版", () => {
  const input = {
    scene:{inputs:{mode:"integral",expression:"x^2"}},
    measurements:{riemann:0.25,integral:1/3,positive:1/3,negative:0,error:1/12},
    defaults:{a:0,b:1,n:1,sample:1},
    verified:{signedRegions:[{from:0,to:0.1234567,area:1.234e-7}]},
    html:"ready",artifactId:"lab",
    lessonTargets:[{id:"area",action:{key:"signed"}}],
  };
  const opening = calculusOpening(input);
  assert.match(opening,/0\.1234567/);
  assert.ok(opening.includes("1.23\\times 10^{-7}"));
  assert.match(opening,/参考积分约为 \$0\.33\$/);
  assert.match(calculusOpening({...input,displayQuestion:"保留三位小数"}),/参考积分约为 \$0\.333\$/);
  const text=verifiedCalculusLesson(input,{variable:"x",explicitSample:true});
  assert.match(text,/定积分 \$\\frac\{1\}\{3\}\$/);
  assert.equal(input.measurements.integral,1/3);
});

test("纯文本、重试、微积分和已核验画布使用同一展示约定，建模提示和模型原文不重写",async () => {
  assert.ok(!planningGuide.includes(decimalGuide));
  assert.ok(narrationGuide({type:"dynamicScene", verification:{checked:true}}).includes(decimalGuide));
  const answer = "题设 1.23456，精确值为 $1/3$。";
  for (const options of [{},{final:true,synthesize:true},{final:true,calculusAnswer:{}}]) {
    const next = maasTurn({query:"请解释 1.23456 的意义",history:[],memory:[],tools:[]},
      async (_url,{body}) => {
        const {messages} = JSON.parse(body);
        assert.ok(messages[0].content.includes(decimalGuide));
        return Response.json({choices:[{message:{content:answer},finish_reason:"stop"}]});
      });
    assert.equal((await next([],options)).text,answer);
  }
});
