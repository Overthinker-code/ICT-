import { canvasCue } from "../shared/canvas-lesson.mjs";
import { close, math, frac, root, numberText as n, latexNumber, latexRadical } from "./exact-display.mjs";

const edge = p => p.match(/[A-Z]\d?/g)?.sort().join("/");
const tex = p => p.replace(/(\d)/g, "_$1");
const normalize = text => text.normalize("NFKC")
  .replace(/([A-Z])\s*_\{?(\d)\}?/g,"$1$2")
  .replaceAll("\\perp","⊥").replace(/\s+/g,"");

export function frustumAngle(source, request) {
  if (/改成|改为|变式|另外求|对比|比较.{0,12}(?:另一|不同)|假设|假如|如果|拓展/.test(request)) return;
  const statement=normalize(source);
  const shape=/三棱台([A-Z]\d?)([A-Z]\d?)([A-Z]\d?)[-−–—]([A-Z]\d?)([A-Z]\d?)([A-Z]\d?)/.exec(statement);
  if (!shape || /\([3-9]\)/.test(statement)) return;
  const [a,b,c,d,e,f]=shape.slice(1);
  if (new Set(shape.slice(1)).size!==6) return;
  const lower=a+b+c, lateral=a+d+f+c, plane=b+d+f;
  const ordered = labels => labels.match(/[A-Z]\d?/g)?.sort().join("/");
  const planeMatch=/平面([A-Z\d]+)⊥(?:平面)?([A-Z\d]+)/.exec(statement);
  if (!planeMatch || !planeMatch.slice(1).some(p=>ordered(p)===ordered(lower)) ||
      !planeMatch.slice(1).some(p=>ordered(p)===ordered(lateral))) return;
  const values=new Map(), equal=new Set();
  for (const match of statement.matchAll(/(?:[A-Z]\d?[A-Z]\d?=)+(?:(?:\d+(?:\.\d+)?)(?![A-Z\d])|[A-Z]\d?[A-Z]\d?)/g)) {
    const chain=match[0].split("="), tail=chain.at(-1);
    if (/^\d/.test(tail)) {
      for (const side of chain.slice(0,-1)) values.set(edge(side),Number(tail));
    } else {
      const sides=chain.map(edge);
      for (const x of sides) for (const y of sides) equal.add(x+"="+y);
    }
  }
  const length=values.get(edge(a+c)), top=values.get(edge(d+f)), leg=values.get(edge(a+d));
  if (!(length>top && top>0 && leg>0 && leg===values.get(edge(c+f))) ||
      !equal.has(edge(b+a)+"="+edge(b+c))) return;
  const proofMatch=/证明[:：]?([A-Z\d]+)⊥([A-Z\d]+)/.exec(statement);
  const verifiedProof=proofMatch?.slice(1).map(edge);
  if (!verifiedProof?.includes(edge(d+b)) || !verifiedProof.includes(edge(a+f))) return;
  const target=/([A-Z]\d?[A-Z]\d?)与(?:平面)?([A-Z]\d?[A-Z]\d?[A-Z]\d?)(?:所成的?角|夹角)(?:取得?|取到)?最大/.exec(statement);
  if (!target || edge(target[1])!==edge(b+e) || ordered(target[2])!==ordered(plane) ||
      !/求.{0,38}体积/.test(statement)) return;

  const half=length/2, topHalf=top/2, ratio=top/length;
  const height2=leg**2-(half-topHalf)**2;
  if (!(height2>0) || !close(topHalf*(half+topHalf),height2)) return;
  const height=Math.sqrt(height2), optimum2=height2/(1-ratio), optimum=Math.sqrt(optimum2);
  const sine=ratio/(2-ratio), angle=Math.asin(sine)*180/Math.PI;
  const volume=height*length*optimum*(1+ratio+ratio**2)/6;
  const max=Math.max(optimum*2.2,length);
  if (!Number.isFinite(volume) || max>1e5 || optimum<1e-5) return;
  const points={
    [a]:[-half,0,0],[b]:[0,"height",0],[c]:[half,0,0],
    [d]:[-topHalf,0,height],[e]:{from:b,similar:[a,c,d,f]},[f]:[topHalf,0,height],
  };
  const inputs={
    title:"三棱台的线面角与体积",
    controls:{height:{label:b+" 到 "+a+c+" 的距离",min:optimum*.22,max}},
    points,drag:{[b]:"height"},
    edges:[[a,b],[b,c],[c,a],[d,e],[e,f],[f,d],[a,d],[b,e],[c,f],[d,b],[a,f]],
    faces:[[a,b,c],[d,e,f],[a,b,e,d],[b,c,f,e],[a,c,f,d],[b,d,f]],
    measures:[
      {key:"perpendicular",label:d+b+" 与 "+a+f+" 的夹角",kind:"lineLineAngle",points:[d,b,a,f]},
      {key:"angle",label:b+e+" 与平面 "+plane+" 的线面角",kind:"linePlaneAngle",points:[b,e,b,d,f]},
      {key:"volume",label:"三棱台体积",kind:"frustumVolume",points:[a,b,c,d,e,f]},
    ],
  };
  const [A,B,C,D,E,F]=shape.slice(1).map(tex);
  const h=latexRadical(height2);
  const optimumTex=latexRadical(optimum2);
  const sineTex=latexNumber(sine), squareTex=latexNumber(sine*sine);
  const volumeTex=latexRadical(volume*volume);
  const explanation=[
    "## "+canvasCue("frustum-perpendicular")+"（1）证明 $"+D+B+"\\perp "+A+F+"$",
    "把底面放在 $z=0$。侧面与底面垂直，侧面是等腰梯形，因此棱台的高为 $H="+h+"$。令 $t$ 为点 $"+B+"$ 到 $"+A+C+"$ 的距离。根据原题的等长条件和两底面的相似关系，可取",
    math(A+"=(-"+n(half)+",0,0),\\quad "+C+"=("+n(half)+",0,0),\\quad "+B+"=(0,t,0)"),
    math(D+"=(-"+n(topHalf)+",0,H),\\quad "+F+"=("+n(topHalf)+",0,H),\\quad "+E+"=(0,rt,H)"),
    "其中 $r="+n(ratio)+"$ 是上、下底对应边的长度比。",
    math("\\overrightarrow{"+D+B+"}\\cdot\\overrightarrow{"+A+F+"}="+n(topHalf)+"\\cdot"+n(half+topHalf)+"-H^2=0"),
    "所以两直线垂直，画布上这项读数在拖动时保持 $90^\\circ$。",
    "## "+canvasCue("frustum-angle")+"（2）线面角最大时的体积",
    "直线 $"+B+E+"$ 的方向向量可取 $\\boldsymbol d=(0,-(1-r)t,H)$，平面 $"+B+D+F+"$ 的法向量可取 $\\boldsymbol n=(0,H,t)$。设线面角为 $\\theta$，由点积得",
    math("\\sin^2\\theta="+frac("r^2H^2t^2","((1-r)^2t^2+H^2)(t^2+H^2)")),
    "令 $x=t^2$。对上式求导，分子除以正因子后是 $H^4-(1-r)^2x^2$，在 $x=H^2/(1-r)$ 前为正、之后为负。由于线面角在 $[0,90^\\circ]$，此处同时使正弦和角度最大。",
    math("t="+optimumTex+",\\quad \\sin^2\\theta_{\\max}="+squareTex+",\\quad \\sin\\theta_{\\max}="+sineTex),
    canvasCue("frustum-volume")+"因此最大角为 $\\arcsin("+sineTex+")\\approx "+n(angle)+"^\\circ$。下底面积是 $S_1="+n(length)+"t/2$，上底面积是 $S_2=r^2S_1$。代入棱台体积公式得",
    math("V="+frac("H","3")+"(S_1+S_2+"+root("S_1S_2")+")=\\boxed{"+volumeTex+"}\\approx "+n(volume)),
    "画布初始显示这个极值。向任一侧拖动点 $"+B+"$，可以看到线面角减小，点 $"+E+"$ 保持相似关系随动。",
  ].join("\n\n");
  return {inputs,parameters:{height:optimum},angle,volume,explanation};
}

export function verifiedFrustumExplanation(proof, measurements) {
  if (proof && close(measurements?.angle,proof.angle) && close(measurements?.volume,proof.volume) &&
      close(measurements?.perpendicular,90)) return proof.explanation;
}
