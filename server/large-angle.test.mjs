import test from "node:test";
import assert from "node:assert/strict";
import { largeAngleLesson } from "./large-angle.mjs";
import { finiteAnglePeriod, pendulumMotion } from "../labs/large-angle.mjs";

function close(a,b,error=1e-10){
  assert.ok(Math.abs(a-b)<error,a+" ≠ "+b);
}

// Independent quadrature of the time-of-flight integral.
function integral(degrees,length,g){
  const n=2048,h=Math.PI/(2*n),k=Math.sin(degrees*Math.PI/360);
  let sum=0;
  for(let i=0;i<=n;i++)sum+=(i===0||i===n?1:i%2?4:2)/Math.sqrt(1-(k*Math.sin(i*h))**2);
  return 4*Math.sqrt(length/g)*h*sum/3;
}

test("finite-amplitude periods agree with quadrature and return to the release point",()=>{
  for(const degrees of [.1,2,15.5,30,60,75,89.9,90])
    for(const [length,g] of [[1,9.81],[.45,9.8],[3,10]]){
      const model=pendulumMotion(degrees,length,g);
      close(model.period,integral(degrees,length,g));
      close(model.at(0),degrees);
      close(model.at(model.period/4),0,1e-6);
      close(model.at(model.period/2),-degrees,1e-6);
      close(model.at(100.75*model.period),0,1e-6);
    }
  close(finiteAnglePeriod(0,1,9.81),2*Math.PI/Math.sqrt(9.81));
  const nonlinear=pendulumMotion(75,1,9.81);
  assert.ok(Math.abs(nonlinear.at(nonlinear.period/8)-75*Math.SQRT1_2)>1);
});

test("same-length and reversed angles use the same time axis and actual periods",()=>{
  const result=largeAngleLesson("单摆长度都是 1m，摆角分别是 2° 和 75°，长周期的是哪个？");
  assert.equal(result.kind,"largeAngle");
  assert.deepEqual(result.defaults,{leftAngle:2,rightAngle:75,left:1,right:1,gravity:9.81,time:0});
  assert.match(result.opening,/2\.00622 s.*2\.24471 s.*右摆的周期更长.*0\.238487/);
  const reversed=largeAngleLesson("两只单摆摆长都是一米，分别从七十五度和两度释放，哪个周期长？");
  assert.match(reversed.opening,/左摆的周期更长/);
  assert.equal(largeAngleLesson("单摆长一米，摆角二和七十五度，哪个周期长？").defaults.leftAngle,2);
  assert.match(largeAngleLesson("单摆长0.75m，摆角都为8.5°，周期相同吗？").opening,/两摆周期相同/);
});

test("honor alternate gravity, shared units and one-angle comparisons",()=>{
  const q=largeAngleLesson("单摆长45和80cm，摆角分别为60和15度，g 取 10 m/s²，谁的周期长？");
  assert.deepEqual(q.defaults,{left:.45,right:.8,leftAngle:60,rightAngle:15,gravity:10,time:0});
  assert.match(q.opening,/右摆的周期更长/);
  const single=largeAngleLesson("单摆长90厘米，释放角60度，周期多长？");
  assert.match(single.opening,/作对照/);
  assert.equal(single.defaults.leftAngle,60);
  assert.equal(single.defaults.left,.9);
  assert.equal(largeAngleLesson("单摆摆角 3° 和 63° 比较周期").input.example,true);
});

test("leave unsupported dynamics, ambiguous data and older lessons alone",()=>{
  for(const q of ["单摆摆长1m和4m，比较周期","单摆周期，摆长1m，大角度","单摆1m，从100°释放，周期？",
    "单摆角度0°和45°比较周期","有阻尼的单摆30°求周期","单摆1m，摆角30°，初速度2m/s，求周期",
    "单摆摆角30°、45°、60°周期","单摆30°，只用文字解释周期","单摆长度1/2米，30°周期",
    "摆长1m的单摆与水平方向成30度释放求周期","等长单摆摆长1m与2m，30°和60°比较周期"])
    assert.equal(largeAngleLesson(q),null,q);
});

test("distinguish period comparison from a ratio, reject relative angles and unmodelled counts",()=>{
  const same=largeAngleLesson("两个单摆都为45°，摆长一米，哪个周期长？");
  assert.equal(same.input.reference,false);
  assert.match(same.opening,/两摆周期相同/);
  const pair=largeAngleLesson("单摆摆长分别为0.6米和1米，摆角均为45度，周期比较");
  assert.equal(pair.defaults.leftAngle,pair.defaults.rightAngle);
  assert.match(pair.opening,/右摆的周期更长/);
  for(const q of ["单摆线和水平成60度，求周期","两个单摆初始摆角相同，分别为20度和45度，哪个周期更长？",
    "三个单摆的摆角为20和40度，比较周期","单摆摆长1m，摆角30°，求摆动十次的时间",
    "单摆摆角75°求周期，请勿画图","单摆摆角20度，和另一个相差15度，比较周期"])
    assert.equal(largeAngleLesson(q),null,q);
});
