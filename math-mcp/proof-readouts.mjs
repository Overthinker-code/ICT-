import { close, math, numberText as n, latexNumber, latexRadical, frac } from "./exact-display.mjs";

const normalize = source => source.normalize("NFKC")
  .replace(/\\frac\{\\sqrt\{(\d+)\}\}\{(\d+)\}/g,"√$1/$2")
  .replace(/\\sqrt\{?(\d+)\}?/g,"√$1")
  .replaceAll("\\perp","⊥").replaceAll("\\parallel","∥").replace(/[−–—]/g,"-")
  .replace(/[\s$]/g,"");
const changedRequest = /改成|改为|变式|另外求|假设|假如|如果|拓展/;
const lengthToken = "(?:√\\d+(?:\\+\\d+(?:\\.\\d+)?)?|\\d+(?:\\.\\d+)?)";
const readLength = value => {
  if (!value?.startsWith("√")) return Number(value);
  const [radicand, offset="0"] = value.slice(1).split("+");
  return Math.sqrt(Number(radicand))+Number(offset);
};
function formatLength(token) {
  if (!token.startsWith("√")) return token;
  const [a,b]=token.slice(1).split("+");
  return latexRadical(Number(a))+(b?"+"+b:"");
}

function pyramidProof(source) {
  if (!/四棱锥P-ABCD/.test(source) || !/PA⊥(?:平面)?ABCD/.test(source) ||
      !/BC(?:∥|\/\/)AD/.test(source) || !/AB⊥AD/.test(source) ||
      !/(?:证明|证)[:：]?(?:平面)?PAB⊥(?:平面)?PAD/.test(source) ||
      !/P[,、]B[,、]C[,、]D.{0,10}(?:球面|共球)/.test(source) ||
      !/O在(?:平面)?ABCD(?:上|内)/.test(source) ||
      !/AC.{0,10}PO.{0,10}余弦/.test(source)) return;
  const equal=new RegExp("(?:PA=AB|AB=PA)=("+lengthToken+")").exec(source)?.[1];
  const ad=new RegExp("AD=("+lengthToken+")").exec(source)?.[1];
  const bc=new RegExp("BC=("+lengthToken+")").exec(source)?.[1];
  const u=readLength(equal), v=readLength(ad), w=readLength(bc);
  if (![u,v,w].every(x=>Number.isFinite(x)&&x>0&&x<1e4) || !close(u*u,v*(v-w))) return;
  const cosine=w*w/2/(Math.hypot(u,w)*Math.hypot(u,w/2));
  const a=formatLength(equal), b=formatLength(ad), c=formatLength(bc);
  const explanation=[
    "## （1）两平面垂直",
    "题设给出 $AB\\perp AD$，且 $PA\\perp$ 底面，所以 $AB\\perp PA$。因为 $PA$、$AD$ 相交，$AB\\perp$ 平面 $PAD$。又因为 $AB$ 在平面 $PAB$ 内，故平面 $PAB\\perp$ 平面 $PAD$。",
    "## （2）球心坐标与异面角",
    "以 $A$ 为原点，沿 $AB,AD,AP$ 建立直角坐标系，记 $u=AB=PA="+a+"$，$v=AD="+b+"$，$w=BC="+c+"$。",
    math("B=(u,0,0),\\quad C=(u,w,0),\\quad D=(0,v,0),\\quad P=(0,0,u)"),
    "设球心 $O=(x,y,z)$。由 $OB^2=OC^2$ 得 $y=w/2$；再由 $OC^2=OD^2$ 得 $2ux=u^2-v(v-w)$。题设给出的长度满足 $u^2=v(v-w)$，因此 $x=0$。由 $OB^2=OP^2$ 得 $x=z$，所以 $z=0$，球心在底面上。",
    math("O=(0,"+latexNumber(w/2)+",0),\\quad \\overrightarrow{AC}=(u,w,0),\\quad \\overrightarrow{PO}=(0,w/2,-u)"),
    math("\\cos\\theta="+frac("w^2/2","\\sqrt{u^2+w^2}\\sqrt{u^2+w^2/4}")+"=\\boxed{"+latexRadical(cosine*cosine)+"}\\approx "+n(cosine)),
    "画布会显示球心的有向高度、两平面夹角和异面角余弦。拖动顶点 $P$ 改变 $PA$ 后，球心可离开底面，恢复题设即回到 $z=0$。",
  ].join("\n\n");
  return {type:"right_pyramid_sphere",parameters:{PA:u,AB:u,AD:v,BC:w},inputs:{},
    readouts:{sphereHeight:0,lineCosine:cosine,planeAngle:90},explanation};
}

function ellipseProof(source) {
  if (!/椭圆/.test(source) || !/离心率(?:为|是|=)?√(\d+)\/(\d+)/.test(source) ||
      !/长轴长(?:为|是|=)?(\d+(?:\.\d+)?)/.test(source) ||
      !/与(?:椭圆)?C?交于A[,、]B/.test(source) || !/O(?:为|是)(?:坐标)?原点/.test(source) ||
      !/求(?:弦长|\|AB\|)/.test(source)) return;
  const eccentricity=/离心率(?:为|是|=)?√(\d+)\/(\d+)/.exec(source);
  const length=/长轴长(?:为|是|=)?(\d+(?:\.\d+)?)/.exec(source);
  const anchor=/过(?:点)?\(0,(-?\d+(?:\.\d+)?)\)/.exec(source);
  const areaPattern=/(?:Δ|△|三角形|S_?\{?)OAB\}?(?:的?面积)?(?:为|等于|=)/;
  const physicalArea = new RegExp(areaPattern.source + "(" + lengthToken + ")").exec(source)?.[1];
  const e=Math.sqrt(Number(eccentricity[1]))/Number(eccentricity[2]), a=Number(length[1])/2;
  const b2=a*a*(1-e*e), b=Math.sqrt(b2), q=Number(anchor?.[1]), target=readLength(physicalArea);
  if (!(a>0 && b>0 && b<a && q*q>b2 && a<1e4 && Math.abs(q)<1e4) || !close(target,a*b/2)) return;
  const slope2=(2*q*q-b2)/(a*a), chord=a*b/Math.abs(q)*Math.sqrt(1+slope2);
  const explanation=[
    "## （1）椭圆方程",
    "由长轴与离心率得 $a="+latexNumber(a)+"$，$b^2=a^2(1-e^2)="+latexNumber(b2)+"$，所以",
    math(frac("x^2",latexNumber(a*a))+"+"+frac("y^2",latexNumber(b2))+"=1"),
    "## （2）利用面积条件求弦长",
    "竖直线 $x=0$ 经过原点，三角形面积为零。其余过定点的直线设为 $y=kx+q$，其中 $q="+n(q)+"$。令 $X=b^2+a^2k^2$，把直线代入椭圆方程，由一元二次方程的两根之差得",
    math("|x_A-x_B|="+frac("2ab\\sqrt{X-q^2}","X")+",\\qquad S_{\\triangle OAB}="+frac("|q|ab\\sqrt{X-q^2}","X")),
    "这个面积等于题给的 $ab/2$。两边平方并约去正因子，得到 $(X-2q^2)^2=0$，所以 $X=2q^2$，且 $k^2="+latexNumber(slope2)+"$。两个斜率符号都成立，弦长相同。",
    math("|AB|=|x_A-x_B|\\sqrt{1+k^2}="+frac("ab","|q|")+"\\sqrt{1+k^2}=\\boxed{"+latexRadical(chord*chord)+"}"),
    "画布初始取正斜率的一条弦，面积和弦长分别为 $"+latexRadical(target*target)+"$、$"+latexRadical(chord*chord)+"$。拖动直线可观察读数变化，另一条满足同一面积条件的弦由对称性得到。",
  ].join("\n\n");
  return {type:"ellipse_chord",parameters:{a,b,p:0,q,ox:0,oy:0,anchorX:0,anchorY:0,angle:Math.atan(Math.sqrt(slope2))*180/Math.PI},
    inputs:{},readouts:{triangleArea:target,chordLength:chord,eccentricity:e},explanation};
}

export function proofFromSource(statement, request) {
  if (changedRequest.test(request)) return;
  const source=normalize(statement);
  if (/\([3-9]\)/.test(source)) return;
  return pyramidProof(source) ?? ellipseProof(source);
}

export function proofExplanation(proof, scene, measurements) {
  if (proof?.type===scene.type && Object.entries(proof.readouts).every(([key,value])=>close(measurements[key],value))) {
    return proof.explanation;
  }
}
