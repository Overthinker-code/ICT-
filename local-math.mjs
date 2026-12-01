import {ellipseChordLesson} from "./ellipse-chord.mjs";
import {diagramLesson} from "./diagram-lesson.mjs";
import { parameterLesson } from "./parameter-lesson.mjs";

export function localMathLesson(question) {
  const q = question.normalize("NFKC").replace(/\s+/g, "");
  const render = !/不要.{0,3}(图|演示)|不用.{0,3}(图|演示)|只(讲解|用文字|要文字|推公式)|别画/.test(q);
  const angles = [...q.matchAll(/(-?\d+(?:\.\d+)?)(?:°|度)/g)];
  if (angles.length === 1 && /单位圆|正弦|余弦|sin|cos/i.test(q)
      && !/弧度|半径|三角形|方程|不等式|二倍角|二次|平方/.test(q)
      && !/\d/.test(q.replace(angles[0][0], ""))) {
    const value = Number(angles[0][1]);
    if (Math.abs(value) > 360) return null;
    const radians = value * Math.PI / 180;
    const format = x => Number(x.toFixed(4));
    return { kind: "circle", value, render, text:
      "从单位圆的正 x 轴出发，按角度的正负分别逆时针或顺时针转到 " + value + "°。设终点为 P，从 P 向 x 轴作垂线。\n\n半径等于 1，所以 P 的横坐标就是余弦，纵坐标就是正弦。代入这个角度，得到 **cos(" + value + "°) ≈ " + format(Math.cos(radians)) + "**，**sin(" + value + "°) ≈ " + format(Math.sin(radians)) + "**。" };
  }
  if (/2024.*新课标(?:I|Ⅰ|一|1)卷.*第?16题/i.test(q) && /面积|割线|讲解|怎么做/.test(q) && !/改为|改成|换成|假设/.test(q)) {
    return { kind:"ellipse", value:Math.atan(.5)*180/Math.PI, render, text:
      "将 A(0,3)、P(3,3/2) 代入，得到椭圆 x²/12 + y²/9 = 1，离心率是 1/2。\n\n设另一交点为 B=(3+t,3/2+kt)。代入椭圆并去掉对应 P 的根 t=0，可得 t=−(18+12k)/(3+4k²)。三角形面积是 |t(3k+3/2)|/2。令它等于 9，解得 **k=1/2 或 k=3/2**。竖直割线的面积是 9/2，不满足条件。\n\n两条直线分别为 y−3/2=(x−3)/2 和 y−3/2=3(x−3)/2。" };
  }
  return ellipseChordLesson(question, render) ?? diagramLesson(question, render) ?? parameterLesson(question, render);
}
