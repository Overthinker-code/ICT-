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
  return null;
}
