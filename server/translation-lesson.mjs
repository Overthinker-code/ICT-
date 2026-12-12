import { chineseNumber } from "./experiment-input.mjs";

// Use the two vertices, not the signs on the coefficients, to determine motion.
const formula=/(?:y|[fg]\(x\))=([+-]?(?:\d+(?:\.\d+)?|\.\d+)?)\*?(?:\(x([+-](?:\d+(?:\.\d+)?|\.\d+))?\)|x)\^2([+-](?:\d+(?:\.\d+)?|\.\d+))?/g;
const signed=x=>x?x<0?String(x):"+"+x:"";
const show=({a,h,k})=>(a===1?"":a===-1?"-":a)+(h?"(x"+signed(-h)+")":"x")+"^2"+signed(k);
const move=(d,negative,positive)=>"向"+(d<0?negative:positive)+"平移 "+Math.abs(d)+" 个单位";
export function translationLesson(question) {
  if (typeof question!=="string" || question.length>195 || !/平移|左右移|左移|右移|上移|下移|拖动顶点|顶点式/.test(question) ||
     /证明|求导|求根|求解|对称轴方程|交点|零点|开口变化|反射|旋转|翻折|面积|区间|不等式|只用文字|不画|不用图/.test(question))return null;
  const q=question.replace(/²/g,"^2").normalize("NFKC").replace(/[\s$]/g,"")
    .replace(/[–−]/g,"-").replaceAll("^{2}","^2").toLowerCase();
  const matches=[...q.matchAll(formula)];
  if(!matches.length || matches.length>2)return null;
  let rest=q.replace(formula,"#");
  const shift={h:0,k:0},seen=new Set();
  const movements=[...rest.matchAll(/(?:向|往|朝)?([左右上下])(?:平移|移动|挪动|移)?((?:\d+(?:\.\d+)?|\.\d+)(?:\/\d+(?:\.\d+)?)?|[零〇一二两三四五六七八九十百点]+|半)(?:个)?(?:单位(?:长度)?|格)/g)];
  if(movements.length){
    if(matches.length!==1 || /(?:左[右上下]|右[左上下]|上下|下上)(?:方|角|斜)?(?:平移|移动|移)|斜向/.test(q) || /还是|或者|分别|任选|两种|反过来|移回|来回|反向|选一个|[或]/.test(rest))return null;
    for(const [phrase,direction,span] of movements){
      const key="左右".includes(direction)?"h":"k";
      if(seen.has(key))return null;
      const [n,d="1"]=span.split("/");
      const distance=n==="半"?.5:/[\d.]/.test(n)?Number(n)/Number(d):chineseNumber(n);
      if(!(Number.isFinite(distance)&&distance>0&&distance<=40))return null;
      shift[key]=("左下".includes(direction)?-1:1)*distance;
      seen.add(key);rest=rest.replace(phrase,"");
    }
  }
  if(/[a-z=+\-*/^{}<>\\\d]|[一二三四五六七八九十]个?单位|左下|左上|右下|右上|对角线/.test(rest))return null;
  const items=matches.map(([,a,x,y])=>({a:!a||a==="+"?1:a==="-"?-1:Number(a),h:-Number(x??0)||0,k:Number(y??0)}));
  let [target,base={a:items[0].a,h:0,k:0}]=items;
  if(seen.size) {
    base=items[0];
    target={a:base.a,h:Number((base.h+shift.h).toPrecision(14)),k:Number((base.k+shift.k).toPrecision(14))};
  }
  if([base,target].some(({a,h,k})=>Math.abs(a)<.1||Math.abs(a)>10||Math.max(Math.abs(h),Math.abs(k))>20))return null;
  if (base.a!==target.a || (target.h===base.h && target.k===base.k))return null;
  if(matches.length===2) {
    const explicit=/从#.*(?:到|为|得到)#|把#.*(?:为|到|成)#|原(?:来)?(?:的|函数|抛物线)?#.*#/.test(rest);
    const reverse=/#.*(?:由|相对|相比|原来的|原函数)#/.test(rest);
    if (explicit || (!reverse && !target.h && !target.k)) [target,base]=[base,target];
    else if(!reverse && (base.h || base.k))return null;
  }
  const {a,h,k}=target,dx=+(h-base.h).toFixed(7),dy=+(k-base.k).toFixed(7);
  const x0=Math.min(0,h,base.h)-4,x1=Math.max(0,h,base.h)+4;
  const y0=Math.min(0,k,base.k)-(a<0?7:3),y1=Math.max(0,k,base.k)+(a<0?3:7);
  const first=[...seen][0]==="k"?"vertical":"horizontal";
  const inputs={
    title:"抛物线的平移",window:[x0,x1,y0,y1],translation:{x:base.h,y:base.k,...(first==="vertical"&&{first})},
    controls:{h:{label:"顶点横坐标 h",min:x0+1,max:x1-1,step:.05},k:{label:"顶点纵坐标 k",min:y0+1,max:y1-1,step:.05}},
    curves:[
      {label:"移动曲线",y:a+"*(t-h)^2+k",min:x0-10,max:x1+10},
      {label:"原曲线",y:a+"*(t-("+base.h+"))^2+("+base.k+")",min:x0-10,max:x1+10},
    ],
    points:[{label:"P",x:"h",y:"k",dragX:"h",dragY:"k"},{label:"V",x:String(base.h),y:String(base.k)}],
    segments:[{from:"V",to:"P"}],
    readings:[{key:"dx",label:"水平位移",expression:"h-("+base.h+")"},{key:"dy",label:"竖直位移",expression:"k-("+base.k+")"}],
  };
  const moveX=move(dx,"左","右"),moveY=move(dy,"下","上");
  const firstSummary=first==="vertical"?[dy&&moveY,dx&&moveX]:[dx&&moveX,dy&&moveY];
  const paragraphs=[
    "把 $y="+show(base)+"$ 作为参照。绿色曲线 $y="+show(target)+"$ 的顶点从 $V("+base.h+","+base.k+")$ 移到 $P("+h+","+k+")$，"+firstSummary.filter(Boolean).join("，")+"。",
    "**横向看括号。** 要找到顶点，就让平方项等于零。解 $x"+signed(-h)+"=0$ 得 $x="+h+"$。"+(dx?"所以横坐标需要"+moveX+"。":"两条曲线的顶点横坐标相同。"),
    "**竖向看括号外。** 平方项等于零时，剩下的数就是顶点的纵坐标。"+(dy?"从 $"+base.k+"$ 变到 $"+k+"$，整条曲线"+moveY+"。":"纵坐标仍为 $"+k+"$。"),
    "**拖动顶点 P。** 看水平位移和竖直位移如何变化。两条曲线的二次项系数都是 $"+a+"$，平移只改变位置。点「演示平移」重走题设中的移动过程。",
  ];
  if(first==="vertical")[paragraphs[1],paragraphs[2]]=[paragraphs[2],paragraphs[1]];
  return {args:{type:"constructed_plot",parameters:{h,k},inputs,output:"canvas"},body:paragraphs.join("\n\n")};
}
