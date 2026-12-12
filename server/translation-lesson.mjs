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
  const matches=[...q.matchAll(formula)],rest=q.replace(formula,"#");
  if (!matches.length || matches.length>2 || /[a-z=+\-*/^{}<>\\\d]|[一二三四五六七八九十]个?单位/.test(rest))return null;
  const items=matches.map(([,a,x,y])=>({a:!a||a==="+"?1:a==="-"?-1:Number(a),h:-Number(x??0)||0,k:Number(y??0)}));
  if(items.some(({a,h,k})=>Math.abs(a)<.1||Math.abs(a)>10 || Math.max(Math.abs(h),Math.abs(k))>20))return null;
  let [target,base={a:items[0].a,h:0,k:0}]=items;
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
  const inputs={
    title:"抛物线的平移",window:[x0,x1,y0,y1],translation:{x:base.h,y:base.k},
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
  return {args:{type:"constructed_plot",parameters:{h,k},inputs,output:"canvas"},body:[
    "把 $y="+show(base)+"$ 作为参照。绿色曲线 $y="+show(target)+"$ 的顶点从 $V("+base.h+","+base.k+")$ 移到 $P("+h+","+k+")$，"+[dx&&moveX,dy&&moveY].filter(Boolean).join("，")+"。",
    "**横向看括号。** 要找到顶点，就让平方项等于零。解 $x"+signed(-h)+"=0$ 得 $x="+h+"$。"+(dx?"所以横坐标需要"+moveX+"。":"两条曲线的顶点横坐标相同。"),
    "**竖向看括号外。** 平方项等于零时，剩下的数就是顶点的纵坐标。"+(dy?"从 $"+base.k+"$ 变到 $"+k+"$，整条曲线"+moveY+"。":"纵坐标仍为 $"+k+"$。"),
    "**拖动顶点 P。** 看水平位移和竖直位移如何变化。两条曲线的二次项系数都是 $"+a+"$，平移只改变位置。点「演示平移」重走题设中的移动过程。",
  ].join("\n\n")};
}
