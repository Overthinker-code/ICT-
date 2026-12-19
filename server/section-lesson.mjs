import { boxSection, vec } from "../math-mcp/geometry.mjs";
import { presentationMode } from "./subject-tools.mjs";

const dimension=String.raw`(?:\d+(?:\.\d+)?|\.\d+)`;
const units="(?:毫米|厘米|分米|米|mm|cm|dm|m)";
const unitLabels={毫米:"mm",厘米:"cm",分米:"dm",米:"m"};
const separator="(?:、|,|和|与|及|以及)";
const names=["A","B","C","D","A1","B1","C1","D1"];
const bits=[[0,0,0],[1,0,0],[1,1,0],[0,1,0],[0,0,1],[1,0,1],[1,1,1],[0,1,1]];
const format=n=>String(Number(n.toPrecision(8))).replace(/e\+?(-?\d+)/,"\\times10^{$1}");
const latex=name=>name.replace(/1/g,"_1");
const tuple=v=>"("+v.map(format).join(",")+")";
const fraction=(a,b)=>b===1?String(a):"\\frac{"+a+"}{"+b+"}";

// Square a length/area first so simple radicals can be recovered. Do not
// pretend a rounded decimal from an arbitrary measurement is exact.
function radical(value) {
  const square=value*value;
  for(let d=1;d<=1024;d++){
    const numerator=Math.round(square*d);
    if (!numerator || numerator*d>1e9 || Math.abs(numerator-square*d)>2e-13*numerator) continue;
    let r=numerator*d, a=1;
    for(let i=2;i*i<=r;i++) while(r%(i*i)===0){a*=i;r/=i*i;}
    for(let i=Math.min(a,d);i>1;i--) if(a%i===0 && d%i===0) {a/=i;d/=i;break;}
    return fraction(r===1?a:(a===1?"":a)+"\\sqrt{"+r+"}",d);
  }
  return null;
}

function shape(polygon) {
  const n=polygon.length;
  const sides=polygon.map((p,i)=>vec.sub(polygon[(i+1)%n],p));
  const lengths=sides.map(a=>vec.norm(a));
  const equal=(a,b)=>Math.abs(a-b)<=1e-8*Math.max(a,b);
  const allEqual=lengths.every(v=>equal(v,lengths[0]));
  const directions=sides.map(a=>vec.unit(a));
  const turns=directions.map((u,i)=>vec.dot(u,directions[(i+1)%n]));
  const right=turns.some(c=>Math.abs(c)<1e-8);
  if(n===3){
    const same=lengths.some((v,i)=>equal(v,lengths[(i+1)%3]));
    return allEqual?"等边三角形":(same?"等腰":"")+(right?"直角":"")+"三角形";
  }
  if(n===4){
    if(turns.every(c=>Math.abs(c)<1e-8)) return allEqual?"正方形":"矩形";
    if (allEqual) return "菱形";
    const parallel=[0,1].filter(i=>vec.norm(vec.cross(directions[i],directions[i+2]))<1e-8);
    return ["四边形","梯形","平行四边形"][parallel.length];
  }
  return n===6 ? (allEqual && turns.every(c=>Math.abs(c-.5)<1e-8)?"正六边形":"六边形") : "五边形";
}

function parseBox(query) {
  const cube=query.includes("正方体");
  if (cube===query.includes("长方体")) return null;
  let q=query.normalize("NFKC").replace(/\\[()[\]]|\$|\s+/g,"").replace(/[−—–﹣]/g,"-")
    .replace(/([A-D])(?:_\{?1\}?|[′’'])/g,(_,name)=>name+"1");
  const alternate=q.includes("ABCD-EFGH");
  const vertices=alternate?[..."ABCDEFGH"]:names;
  const point=alternate?"[A-H]":"[A-D]1?";
  const edge="(?:"+point+"){2}";
  function ends(label) {
    const pair=label.match(new RegExp(point,"g"));
    const a=vertices.indexOf(pair?.[0]), b=vertices.indexOf(pair?.[1]);
    if (a<0 || b<0 || bits[a].filter((v,i)=>v!==bits[b][i]).length!==1) return null;
    return [a,b];
  }
  q=q.replace(alternate?"ABCD-EFGH":/ABCD-?A1B1C1D1/,"");
  const sizes=[],unitSet=new Set();
  let invalid=false;
  function specify(axis,n,unit){
    const v=Number(n);
    if (!(v>=1e-6 && v<=1000) || sizes[axis]!==undefined && sizes[axis]!==v)invalid=true;
    sizes[axis]=v;
    if (unit)unitSet.add(unitLabels[unit]??unit);
  }
  if(cube && q.includes("单位正方体"))specify(0,1);
  const length="("+dimension+")("+units+")?";
  if (!cube) q=q.replace(new RegExp("长[、,]?宽[、,和与]?高(?:分别)?(?:是|为|等于|:|=)?"+length+separator+length+separator+length),
    (_,w,wu,d,du,h,hu)=>{specify(0,w,wu);specify(1,d,du);specify(2,h,hu);return "";});
  const sideLength=(side,n,unit)=>{
    const pair=ends(side);
    if(!pair)invalid=true;
    else specify(bits[pair[0]].findIndex((v,i)=>v!==bits[pair[1]][i]),n,unit);
  };
  q=q.replace(new RegExp("("+edge+separator+edge+separator+edge+")(?:的长|的长度)?分别(?:为|是|等于)"+length+separator+length+separator+length),
    (_,sides,...args)=>{
      sides.match(new RegExp(edge,"g")).forEach((side,i)=>sideLength(side,args[i*2],args[i*2+1]));
      return "";
    });
  q=q.replace(new RegExp("("+edge+")(?:等于|是|为|=|:)"+length,"g"),(_,side,n,unit)=>{
    sideLength(side,n,unit);
    return "";
  });
  q=q.replace(new RegExp("(棱长|边长|长|宽|高)(?:等于|是|为|=|:)?"+length,"g"),(_,label,n,unit)=>{
    const axis="长宽高".indexOf(label);
    if (axis===-1 && !cube)invalid=true;
    else specify(Math.max(0,axis),n,unit);
    return "";
  });
  if(cube) {
    const lengths=new Set(sizes.filter(Boolean));
    if (lengths.size!==1)return null;
    sizes.length=3;
    sizes.fill(lengths.values().next().value);
  }
  if (invalid || ![0,1,2].every(i=>sizes[i]>0) || unitSet.size>1) return null;
  const corners=bits.map(p=>p.map((v,i)=>v*sizes[i]));
  const name=alternate?"[I-Z]":"[E-Z]";
  const midpoints=new Map(), used=new Set();
  function attach(label,side){
    const pair=ends(side);
    if (!pair || !label || midpoints.has(label) || used.has(pair.slice().sort().join(""))) {invalid=true;return;}
    used.add(pair.slice().sort().join(""));
    midpoints.set(label,vec.mul(vec.add(corners[pair[0]],corners[pair[1]]),.5));
  }
  const group=(item,min)=>item+"(?:"+separator+"?"+item+"){"+min+",5}";
  const labels=group(name,2);
  const sides="(?:棱)?"+edge+"(?:"+separator+"(?:棱)?"+edge+"){1,5}(?:这?[两二三四五六]条棱)?";
  let unnamed=false;
  const assign=(list,lines)=>{
    const keys=list?.match(new RegExp(name,"g"));
    const edges=lines.match(new RegExp(edge,"g"));
    unnamed ||= !keys;
    if (keys && keys.length!==edges.length)invalid=true;
    edges.forEach((label,i)=>attach(keys?.[i]??(alternate?"IJKLMN":"EFGHIJ")[i],label));
    return "";
  };
  q=q.replace(new RegExp("("+group(name,1)+")(?:分别|依次|各)?(?:为|是|取|在)("+sides+")(?:的)?中点","g"),(_,list,lines)=>assign(list,lines));
  q=q.replace(new RegExp("("+sides+")(?:的)?中点(?:分别|依次)?(?:为|是|记作|记为)?("+group(name,1)+")?","g"),(_,lines,list)=>assign(list,lines));
  q=q.replace(new RegExp("("+name+")(?:为|是|在)(?:棱)?("+edge+")(?:的)?中点","g"),(_,label,side)=>{attach(label,side);return "";});
  q=q.replace(new RegExp("(?:棱)?("+edge+")(?:的)?中点(?:为|是|记作|记为)?("+name+")","g"),(_,side,label)=>{attach(label,side);return "";});
  if(invalid || midpoints.size<3 || midpoints.size>6)return null;
  q=q.replace(new RegExp("(?:(?:截)?平面|经过|通过|过|连接|连结|截面)("+labels+")","g"),(_,list)=>{
    const keys=list.match(new RegExp(name,"g"));
    if (new Set(keys).size!==keys.length || keys.some(k=>!midpoints.has(k)))invalid=true;
    return "";
  });
  q=q.replace(new RegExp("平方("+units+")","g"),(_,unit)=>{
    if(!unitSet.has(unitLabels[unit]??unit))invalid=true;
    return "";
  });
  if(invalid || /[a-zA-Z\d=<>≤≥≠±π√+*/^{}\\-]|中点|等分|比例|分点|对角线|中心|顶点为|边长|棱长|米|英寸|英尺|平方|角度为|外接|内切|半径|直径|几条棱|多少条棱/.test(q))return null;
  return {vertices,corners,sizes,midpoints,unit:unitSet.values().next().value,unnamed};
}

function planeFrom(points) {
  // Choose a non-collinear triple before checking any extra supplied midpoints.
  const a=points[0],u=vec.sub(points[1],a);
  for (const c of points.slice(2)){
    const raw=vec.cross(u,vec.sub(c,a));
    if (vec.norm(raw)<1e-14) continue;
    const normal=vec.mul(raw,1/Math.max(...raw.map(Math.abs))*Math.sign(raw.find(x=>x!==0)));
    let n=normal;
    for(let k=1;k<=100;k++){
      const scaled=vec.mul(normal,k);
      if (scaled.every(x=>Math.abs(x-Math.round(x))<1e-10)) {n=scaled.map(x=>Math.round(x)||0);break;}
    }
    if (Math.abs(vec.dot(n,a))>1e5)n=normal;
    const offset=vec.dot(n,a);
    if(points.some(p=>Math.abs(vec.dot(n,p)-offset)>1e-8*Math.max(1,Math.abs(offset))))return null;
    return {n,offset,c};
  }
  return null;
}

function equation(n,offset) {
  let lhs="";
  n.forEach((v,i)=>{
    if(!v)return;
    lhs+=(v<0?"-":lhs?"+":"")+(Math.abs(v)===1?"":format(Math.abs(v)))+"xyz"[i];
  });
  return lhs+"="+format(offset);
}

export function sectionLesson(query) {
  if(typeof query!=="string" || query.length>320 || /\d\s+\d/.test(query) || presentationMode(query)==="text" ||
      !/截面|截得|截出|截这个|截正方体|截长方体/.test(query) || !/中点/.test(query) ||
      /仅文字|纯文字|只要结论|只要答案|证明|周长|体积|比例|夹角|二面角|异面|距离|垂足|平行|垂直|正投影|投影面积|最值|最大|最小|折叠|展开|展开图|翻译|写一|出题|改编|练习|比较|动点|移动到|二次|切去/.test(query))return null;
  const box=parseBox(query);
  if (!box)return null;
  const {vertices,corners,sizes,midpoints,unit}=box;
  const mids=[...midpoints.values()], keys=[...midpoints.keys()];
  const plane=planeFrom(mids);
  if (!plane) return null;
  const {n,offset,c}=plane;
  const p={width:sizes[0],depth:sizes[1],height:sizes[2],nx:n[0],ny:n[1],nz:n[2],offset};
  const {section,measurements}=boxSection(p);
  const tolerance=1e-8*Math.max(...sizes);
  const same=(a,b)=>vec.norm(vec.sub(a,b))<=tolerance;
  if (section.length<3 || section.length>6 ||
    section.some(v=>Math.abs(vec.dot(n,v)-offset)>tolerance*vec.norm(n)) ||
    mids.some(m=>!section.some((a,i)=>{
      const b=section[(i+1)%section.length];
      return Math.abs(vec.norm(vec.sub(a,m))+vec.norm(vec.sub(m,b))-vec.norm(vec.sub(a,b)))<tolerance;
    })))return null;
  const index=section.map(point=>{
    const k=corners.findIndex(v=>same(v,point));
    if(k>=0)return latex(vertices[k]);
    return keys.find(name=>same(midpoints.get(name),point));
  });
  const extras=[];
  for(let i=0;i<index.length;i++)if(!index[i]){
    index[i]="T_"+(extras.length+1);
    extras.push(index[i]+tuple(section[i]));
  }
  if(new Set(index).size!==index.length)return null;
  const fan=[0,0,0];
  for(let i=1;i<section.length-1;i++){
    const cross=vec.cross(vec.sub(section[i],section[0]),vec.sub(section[i+1],section[0]));
    for(let k=0;k<3;k++)fan[k]+=cross[k];
  }
  const area=measurements.sectionArea;
  if(!(area>0) || Math.abs(vec.norm(fan)/2-area)>1e-9*area)return null;
  const polygon=shape(section);
  const labels=index.length===3 && keys.every(k=>index.includes(k)) ? keys : index;
  const areaExact=radical(area), areaUnit=unit?"\\,\\mathrm{"+unit+"}^{2}":"";
  const result=(areaExact?"="+areaExact:"")+(areaExact===format(area)?"":"\\approx "+format(area))+areaUnit;
  const vertexText=vertices.map((name,i)=>[latex(name),vec.dot(corners[i],n)-offset]);
  const groups=[1,0,-1].map(sign=>vertexText.filter(([,x])=>Math.abs(x)<=tolerance*vec.norm(n)?sign===0:Math.sign(x)===sign)
    .map(([name])=>name));
  const relation=groups.map((group,i)=>group.length?"$"+group.join(",")+"$ 在"+["正侧","平面上","负侧"][i]:"").filter(Boolean).join("，");
  const hint=vertices[4]==="A1"?"图中 $A',B',C',D'$ 依次记作 $A_1,B_1,C_1,D_1$。":"图中的 $A',B',C',D'$ 依次对应 $E,F,G,H$。";
  const interior=keys.filter(k=>!index.includes(k));
  const side=radical(vec.norm(vec.sub(section[1],section[0])));
  const areaWork=polygon==="正六边形" && side
    ?"按图中顺序，六条边长均为 $a="+side+"$。将相邻两条有向边作点积，六组结果都是 $a^2/2$，故相邻边转角均为 $60^\\circ$。连接中心与六个顶点，得到六个全等的等边三角形，所以 $S=6\\times\\frac{\\sqrt{3}}{4}\\,a^2"+result+"$。"
    :polygon==="等边三角形" && side
    ?"在相应的面内用勾股定理，三条边长均为 $"+side+"$。因此 $S=\\frac{\\sqrt{3}}4\\,a^2"+result+"$，其中 $a$ 为截面边长。"
    :index.length===3
      ?"从同一顶点出发，两条边向量的叉积为 $\\overrightarrow{"+index[0]+index[1]+"}\\times\\overrightarrow{"+index[0]+index[2]+"}="+tuple(fan)+"$。取它的长度的一半，得 $S"+result+"$。"
      :"以 $"+index[0]+"$ 为公共顶点，把截面分成 "+(index.length-2)+" 个三角形。依次对每个三角形从该顶点出发的两条边向量作叉积，求和得到 $"+tuple(fan)+"$。各个叉积同向，总面积是这个向量长度的一半，得 $S"+result+"$。";
  const body=[
    "截面是**"+polygon+"** $"+labels.join("")+"$，面积为 $S"+result+"$。",
    "**定位截平面**　以 $A$ 为原点，沿 $AB,AD,"+latex("A"+vertices[4])+"$ 方向建系。"+hint+
      (box.unnamed?"按题中各棱的顺序记下中点坐标":"中点坐标为")+" $"+keys.map(k=>k+tuple(midpoints.get(k))).join("$、$")+"$。"+
      "将 $\\overrightarrow{"+keys[0]+keys[1]+"}$ 与 $\\overrightarrow{"+keys[0]+keys[mids.indexOf(c)]+"}$ 叉乘，按比例化简后取法向量 $"+tuple(n)+"$。代入 $"+keys[0]+"$ 得到截平面方程\n$$"+equation(n,offset)+"$$",
    "**沿棱找交点**　把八个顶点的坐标代入方程，用左边减右边。"+relation+"。"+
      "保留平面上的顶点，并在两端异号的棱上取交点。"+(extras.length?"另外得到 $"+extras.join("$、$")+"$。":"")+
      (interior.length?"$"+interior.join(",")+"$ 在截面的边上，不额外计作顶点。":"")+
      "在图中选「交点与顺序」，编号依次对应 $"+index.join("\\to ")+"$。",
    "**计算面积**　"+areaWork,
    "拖动空间图可转动观察。调节「平面常数 d」会平移截面，改变后未必仍过题设中点。点击「恢复题设」回到原图。",
  ].join("\n\n");
  return {args:{type:"solid_section",parameters:p,inputs:{},output:"canvas"},body,sectionNames:index};
}
