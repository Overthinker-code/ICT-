const decimalAngle = "(?:\\d+(?:\\.\\d+)?|\\.\\d+)";
const angleToken = "[+-]?"+decimalAngle+"(?:/"+decimalAngle+")?";
const anglePattern = new RegExp("("+angleToken+")(?:°|度)","g");
const revisedAngle = new RegExp("(?:把)?(?:角度|角θ|角|θ)(?:调到|调成|改为|改成|换成|变为|换为)("+angleToken+")(?:°|度)");
function degreeValue(text) {
  const [numerator,denominator="1"]=text.split("/");
  return Number(numerator)/Number(denominator);
}
function texDegrees(n) {
  const [coefficient,exponent]=n.toString().split("e");
  return exponent===undefined?coefficient:coefficient+"\\times 10^{"+Number(exponent)+"}";
}
function normalizeAngle(text) {
  return text.normalize("NFKC").replaceAll("−","-").replaceAll("⁄","/").replace(/\s+/g,"");
}

export function localMathLesson(question) {
  const q=normalizeAngle(question);
  const render = !/不要.{0,3}(图|演示)|不用.{0,3}(图|演示)|只(讲解|用文字|要文字|推公式)|别画/.test(q);
  const angles = [...q.matchAll(anglePattern)];
  if(render && /单位圆/.test(q) && /坐标|投影|正弦|余弦|sin|cos/i.test(q) &&
    /看|拖|画|展示|演示|图解|投影|说明|动点|动起来/.test(q) &&
    !/\d|[＝=π°]|pi|[一二三四五六七八九十百半]+度|弧度|锐角|钝角|象限|负角|角度为|设角|求|相位|倍角|和差|平方|弦长|三角形|证明|推导|比较|tan|正切|反三角|方程|函数图像|相交|对称|旋转矩阵|极坐标|复数|弧长|面积|距离|代码/i.test(q)){
    return {kind:"circle",render:true,value:30,text:
      "沿单位圆拖动点 $P$。从正 $x$ 轴逆时针转过角 $\\theta$，半径始终为 1。先看示例角 $30^\\circ$，慢慢转到第二象限。"+
      "\n\n从 $P$ 分别向两条坐标轴作垂线。两处垂足的有向坐标给出 $P=(\\cos\\theta,\\sin\\theta)$。比如 $30^\\circ$ 对应 $(\\sqrt{3}/2,1/2)$。过了 $90^\\circ$，横坐标先变负，纵坐标仍为正。线段的长度只给出绝对值。"+
      "\n\n把角度当作横轴，分别记录这两个坐标，就得到余弦和正弦曲线。转一整圈，点回到原处，所以两个坐标每隔 $360^\\circ$ 重复一次。"};
  }
  if (angles.length === 1 && /单位圆|正弦|余弦|sin|cos/i.test(q)
      && !/弧度|半径|三角形|方程|不等式|二倍角|二次|平方/.test(q)
      && !/\d/.test(q.replace(angles[0][0], ""))) {
    const value = degreeValue(angles[0][1]);
    if (!Number.isFinite(value) || Math.abs(value) > 720) return null;
    const radians = value * Math.PI / 180;
    const format = x => Number(x.toFixed(4));
    return { kind: "circle", value, render, text:
      "从单位圆的正 x 轴出发，按角度的正负分别逆时针或顺时针转到 " + value + "°。设终点为 P，从 P 向 x 轴作垂线。\n\n半径等于 1，所以 P 的横坐标就是余弦，纵坐标就是正弦。代入这个角度，得到 **cos(" + value + "°) ≈ " + format(Math.cos(radians)) + "**，**sin(" + value + "°) ≈ " + format(Math.sin(radians)) + "**。\n\n拖动圆周上的点 P，比较两条投影和下方曲线的位置。横坐标的正负由左右决定，纵坐标的正负由上下决定。" };
  }
  return null;
}

export function circleRevision(question,previous,scene,ref) {
  if(scene?.type!=="unit_circle" || !previous || !ref || question.length>140) return null;
  const prior=localMathLesson(previous);
  if(!prior?.render || scene.parameters?.angle!==prior.value)return null;
  const q=normalizeAngle(question);
  const match=q.match(revisedAngle);
  if(!match||!/终边|重合|同一个点|比较/.test(q) || /\d|半径|求证|坐标系|函数值域|正切|不等式|极值|弧度|方程|代码/.test(q.replace(match[0],"")))return null;
  const angle=degreeValue(match[1]),referenceAngle=prior.value;
  if(!Number.isFinite(angle)||Math.abs(angle)>720)return null;
  const delta=angle-referenceAngle;
  const same=Math.abs(delta-360*Math.round(delta/360))<=2*Number.EPSILON*Math.max(Math.abs(delta),Math.abs(angle),Math.abs(referenceAngle));
  const pair=degrees=>[Math.cos(degrees*Math.PI/180),Math.sin(degrees*Math.PI/180)]
    .map(v=>Number(v.toFixed(5))).join(", ");
  const body=[
    "这两个角的终边**"+(same?"重合":"不重合")+"**。从 $"+texDegrees(referenceAngle)+"^\\circ$ 到 $"+texDegrees(angle)+"^\\circ$，转过 $"+texDegrees(Number(delta.toPrecision(15)))+"^\\circ$。"+
      (same?"相差整圈，回到了同一位置。":"角度差不是整圈。"),
    "任意两个角的差若为 $360^\\circ$ 的整数倍，终边就重合。原来的点 $Q$ 约为 $("+pair(referenceAngle)+")$，现在的点 $P$ 约为 $("+pair(angle)+")$。",
    "拖动圆周上的 P，灰色参照线保持原来的方向。让 P 再回到 Q 的位置，观察正弦、余弦读数。"
  ].join("\n\n");
  return {args:{type:"unit_circle",parameters:{angle}},revision:{sceneRef:ref,changes:{angle},inputs:{referenceAngle},output:"canvas"},body};
}
