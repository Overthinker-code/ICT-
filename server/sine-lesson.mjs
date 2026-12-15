import { presentationMode } from "./subject-tools.mjs";

const decimal = "(?:\\d{1,6}(?:\\.\\d{1,6})?|\\.\\d{1,6})";
const scalar = decimal+"(?:/"+decimal+")?";
const equation = new RegExp("(y|f\\(x\\)|g\\(x\\))=([+-]?(?:"+scalar+")?)\\*?sin(?:\\(([^()]*)\\)|(x))([+-]"+scalar+")?", "g");
const affine = new RegExp("^([+-]?(?:"+scalar+")?)\\*?x([+-].+)?$");

function value(raw, unit = 1) {
  if (raw === "" || raw === "+") return unit;
  if (raw === "-") return -unit;
  const [a,b="1"] = raw.split("/");
  return Number(a) / Number(b);
}
function radians(token) {
  if (!token) return 0;
  if (new RegExp("^[+-]?"+scalar+"$").test(token)) return value(token);
  const before = token.match(new RegExp("^([+-]?(?:"+scalar+")?)\\*?π$"));
  if (before) return value(before[1]) * Math.PI;
  const over = token.match(new RegExp("^([+-]?(?:"+decimal+")?)\\*?π/("+decimal+")$"));
  return over ? value(over[1])*Math.PI/Number(over[2]) : NaN;
}
function isMarkedFixed(text, match) {
  const before=text.slice(0,match.index), after=text.slice(match.index+match[0].length);
  return /(?:固定|参照曲线为|以)$/.test(before) && /^(?:[，,、;；和与]|为(?:固定)?参照|作为(?:固定)?参照|$)/.test(after)
    || /^(?:作|作为|用作|为)(?:固定)?(?:参照|基准)/.test(after);
}
function curve(match) {
  const inside = (match[3] ?? match[4]).match(affine);
  if (!inside) return null;
  const wave = {amplitude:value(match[2]),omega:value(inside[1]),phase:radians(inside[2]),offset:match[5]?value(match[5]):0};
  if (!Object.values(wave).every(Number.isFinite) || wave.amplitude===0 || wave.omega===0 ||
      Math.abs(wave.amplitude)>100 || Math.abs(wave.omega)>100 || Math.abs(wave.offset)>100 || Math.abs(wave.phase)>12*Math.PI) return null;
  return wave;
}
const rounded = n => {
  for(let d=2;d<=360;d++){
    const numerator=Math.round(n*d);
    if(!Number.isInteger(n) && Math.abs(n-numerator/d)<=8*Number.EPSILON*Math.abs(n)){
      return (numerator<0?"-":"")+"\\frac{"+Math.abs(numerator)+"}{"+d+"}";
    }
  }
  const compact=Number(n.toPrecision(12)).toString();
  if(!compact.includes("e"))return compact;
  const [mantissa,exponent]=compact.split("e");
  return mantissa+"\\times 10^{"+Number(exponent)+"}";
};
function exactPi(angle) {
  const multiple = angle/Math.PI;
  for (let d=1;d<=360;d++) {
    const n=Math.round(multiple*d);
    if(Math.abs(multiple-n/d)>8*Number.EPSILON*Math.abs(multiple) || (n===0 && angle!==0))continue;
    if(!n)return "0";
    const numerator=(Math.abs(n)===1?"":String(Math.abs(n)))+"\\pi";
    return (n<0?"-":"")+(d===1?numerator:"\\frac{"+numerator+"}{"+d+"}");
  }
  return rounded(angle);
}
function expressed(wave) {
  const factor=x=>x===1?"":x===-1?"-":rounded(x);
  const term=(x,render)=>x===0?"":(x<0?"-":"+")+render(Math.abs(x));
  return factor(wave.amplitude)+"\\sin\\!\\left("+factor(wave.omega)+"x"+term(wave.phase,exactPi)+"\\right)"+term(wave.offset,rounded);
}
const baseline = w => w.amplitude===1 && w.omega===1 && w.phase===0 && w.offset===0;

// Only claim the comparison when both entire functions and the requested operation are understood.
export function sineLesson(question) {
  if (typeof question!=="string" || question.length>250 || !/比较|对比|对照|参照|相位|图像变换/.test(question) ||
      !/画|图|拖|滑|可视化|演示/.test(question) || presentationMode(question)==="text" ||
      /[⁰¹²³⁴⁵⁶⁷⁸⁹₀-₉°]|\d\s+\d/.test(question)) return null;
  const text=question.normalize("NFKC").replace(/\\(?:left|right)/g,"").replace(/\\(?:sin|pi)\b/g,s=>s==="\\pi"?"π":"sin")
    .replace(/\\(?:d|t)?frac\{([0-9.π+-]+)\}\{([0-9.]+)\}/g,"$1/$2")
    .replace(/\\(?:cdot|times)|[×·]/g,"*").replace(/\\[()[\]]|\\[,;!]|\$|\s+/g,"").replace(/[−–]/g,"-");
  const matches=[...text.matchAll(equation)];
  if (matches.length!==2 || /(?:分别|同时)(?:拖|调)|第[一二12]条|两条(?:曲线)?(?:都|的相位)/.test(text)) return null;
  const fixed=matches.map(match=>isMarkedFixed(text,match));
  if(fixed.every(Boolean))return null;
  const rest=text.replace(equation,"").replace(/可视化|(?:波峰|峰值|峰顶)(?:向|往)哪(?:边|里|侧|个方向)(?:平)?移(?:动)?|横向平移|初相位|相位差|初相|相位|函数|正弦|曲线|图像|图象|图形|画布|一下|图上|图中|拖动|拖拽|滑动|滑块|滑杆|调整|调节|调动|变化|改变|比较|对比|对照|参照|观察|展示|显示|演示|看看|同时|放在|画在|同一|同一张|坐标系|分别|保留|帮助|请问|怎么|如何|两条|两幅|两者|二者|我想|想要|用|动态|可交互|交互|一起|以及|并且|看看|哪里|不同|绘制|绘出|画出|然后|差异|关系|作为|用作|基准|固定|叠加|为|让|可|以|将|把|和|与|及|我|帮|请|的|它|们|这|两|张|在|上|中|看|来|图|画|做|个|并|[,.、;:!?，。！？；：]/g,"");
  if (rest) return null;
  let target=curve(matches[0]),ref=curve(matches[1]);
  if(!target||!ref)return null;
  const [first,second]=matches.map(m=>m[1]);
  if(first===second && first!=="y")return null;
  if ((fixed[0]&&first==="f(x)") || (fixed[1]&&second==="f(x)") || (fixed[0]&&second==="g(x)") || (fixed[1]&&first==="g(x)")) return null;
  if (fixed[0] || (!fixed[1] && (first==="g(x)" || second==="f(x)" || (first==="y"&&second==="y"&&baseline(target)&&!baseline(ref))))) [target,ref]=[ref,target];
  const shift=(ref.phase-target.phase)/target.omega;
  const period=w=>exactPi(2*Math.PI/Math.abs(w.omega));
  const shared=target.omega===ref.omega;
  const initially=shared?(shift===0?"起初两个同相位点的横坐标相同。":"起初，绿线上的同相位点比蓝线上的点向"+(shift<0?"左":"右")+"平移 $"+exactPi(Math.abs(shift))+"$。"):
    Math.abs(target.omega)===Math.abs(ref.omega)?"两式的角频率互为相反数，周期相同。先用 $\\sin(-u)=-\\sin(u)$ 把它们写成相同角频率，再比较相位。":
    "两式的周期不同，一次横向平移无法把两组峰一一对齐。可用探针比较相同横坐标处的函数值。";
  const body=[
    "绿线是可调的 $f(x)="+expressed(target)+"$，蓝色虚线是固定参照 $g(x)="+expressed(ref)+"$。起初绿线的振幅是 $"+rounded(Math.abs(target.amplitude))+"$，周期是 $"+period(target)+"$。蓝线的振幅是 $"+rounded(Math.abs(ref.amplitude))+"$，周期是 $"+period(ref)+"$。",
    "**先比较同相位的点。** 绿线初相是 $"+exactPi(target.phase)+"$，蓝线初相是 $"+exactPi(ref.phase)+"$。"+initially+
      (shared?"让两式正弦括号内的角相等，可得到横坐标差 $x_f-x_g=(\\varphi_g-\\varphi_f)/\\omega$。":""),
    "**拖动「初相 φ / π」。** 数值 $0.5$ 代表 $\\pi/2$。只改这一项时，绿线的振幅和周期保持原值。相位增加 $\\Delta\\varphi$ 时，同一个峰沿横轴的位移是 $-\\Delta\\varphi/\\omega$。把初相调到 $0$，再拖动探针 F，对照同一横坐标处 F、G 的读数。"
  ].join("\n\n");
  return {args:{type:"sine_wave",parameters:{amplitude:target.amplitude,omega:target.omega,phasePi:target.phase/Math.PI,offset:target.offset,probe:0},inputs:{reference:ref},output:"canvas"},body};
}

export { curve, equation, exactPi, expressed, rounded, scalar };
