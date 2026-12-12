import { solveSpatial } from "../math-mcp/spatial.mjs";
import { canvasCue } from "../shared/canvas-lesson.mjs";

const coordinate = "[+-]?(?:\\d+(?:\\.\\d+)?|\\.\\d+)";
const namedPoint = new RegExp("([A-Z][0-9]?)\\s*=?\\s*\\(\\s*("+coordinate+")\\s*,\\s*("+coordinate+")\\s*,\\s*("+coordinate+")\\s*\\)","g");

export function coordinatePlanePlan(question) {
  const text=question.normalize("NFKC").replaceAll("−","-");
  if (!/垂距|垂足|垂直距离|到平面.{0,10}距离/.test(text) ||
      /折叠|翻折|旋转后|动点|最值|最小|最大|二面角|夹角|参数|证明|分情况/.test(text)) return null;
  // A point may be defined inline, for example E(1,4,1) 到平面 ABC.
  // Strip tuples only while locating the target. Read the actual coordinates below.
  const targets=[...text.replace(namedPoint,"$1").matchAll(/(?<![A-Z\d])([A-Z][0-9]?)\s*(?:点)?\s*(?:到|向)\s*平面\s*([A-Z][0-9]?)\s*([A-Z][0-9]?)\s*([A-Z][0-9]?)(?![A-Z\d])/g)];
  if (targets.length!==1) return null;
  const target=targets[0];
  const measured=target[1], plane=target.slice(2);
  const entries=[...text.matchAll(namedPoint)].map(([,key,...xyz])=>[key,xyz.map(Number)]);
  const points=Object.fromEntries(entries);
  if (entries.length<4||entries.length>7||entries.length!==Object.keys(points).length||
      ![measured,...plane].every(name=>Object.hasOwn(points,name))||new Set([measured,...plane]).size!==4) return null;
  const namedFoot=text.match(/垂足\s*(?:(?:记|标|设|称)(?:为|作|成)|叫(?:作|做)?|取名(?:为)?|为|是)?\s*([A-Z][0-9]?)(?![A-Z0-9])/)?.[1];
  if (namedFoot&&Object.hasOwn(points,namedFoot))return null;
  const foot=namedFoot??["H","E","F","垂足"].find(name=>!Object.hasOwn(points,name));
  const base=text.match(/底面\s*([A-Z]{3,6})(?![A-Z])/);
  const top=text.match(/顶点\s*([A-Z][0-9]?)/)?.[1];
  const baseNames=base&&[...base[1]];
  const pyramid=baseNames&&new Set(baseNames).size===baseNames.length&&baseNames.every(name=>Object.hasOwn(points,name))&&
    Object.hasOwn(points,top)&&!baseNames.includes(top);
  const square=text.match(/边长\s*(?:为|等于)?\s*(\d+(?:\.\d+)?)\s*的正方形/);
  if (square&&baseNames?.every(name=>Object.hasOwn(points,name))) {
    const a=Number(square[1]);
    const length=(i,j)=>Math.hypot(...points[baseNames[i]].map((x,k)=>x-points[baseNames[j]][k]));
    if (baseNames.length!==4||baseNames.some((_,i)=>Math.abs(length(i,(i+1)%4)-a)>1e-7*Math.max(1,a))||
        Math.abs(length(0,2)-a*Math.SQRT2)>1e-7*Math.max(1,a)||Math.abs(length(1,3)-a*Math.SQRT2)>1e-7*Math.max(1,a))
      return null;
  }
  const rim=pyramid?baseNames.map((from,i)=>[from,baseNames[(i+1)%baseNames.length]]):plane.map((from,i)=>[from,plane[(i+1)%3]]);
  const title=measured+" 到平面 "+plane.join("")+" 的垂足与垂距";
  const inputs={title,points:{...points,[foot]:{from:measured,ontoPlane:plane}},
    edges:[...rim,...(pyramid?baseNames.map(name=>[top,name]):[]),[measured,foot]],
    faces:pyramid?[baseNames,...rim.map(edge=>[top,...edge])]:[plane],
    measures:[{key:"footDistance",label:"垂距 "+measured+foot,kind:"pointPlaneDistance",points:[measured,...plane]}]};
  try {
    const solved=solveSpatial(inputs,{});
    const distance=solved.values.find(item=>item.key==="footDistance")?.value;
    if(!Number.isFinite(distance)||distance<1e-9)return null;
    const [a,b,c]=plane.map(name=>points[name]),u=b.map((x,i)=>x-a[i]),v=c.map((x,i)=>x-a[i]);
    const normal=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];
    const f=value=>Number(value.toPrecision(7)).toString(), tuple=values=>"("+values.map(f).join(",")+")";
    const squared=distance**2, radicand=Math.round(squared);
    const simpleRoot=radicand>1&&Math.abs(radicand-squared)<1e-9&&!Number.isInteger(Math.sqrt(radicand));
    const body = [
      "垂足为 $"+foot+tuple(solved.points[foot])+"$，垂距"+(simpleRoot?"为 $\\sqrt{"+radicand+"}\\approx "+f(distance)+"$":(Number.isInteger(distance)?"为":"约为")+" **"+f(distance)+"**")+"。",
      "用平面上三点构造两条不共线的向量。$\\overrightarrow{"+plane[0]+plane[1]+"}="+tuple(u)+"$，$\\overrightarrow{"+plane[0]+plane[2]+"}="+tuple(v)+"$。做叉积得到一个法向量 $\\mathbf n="+tuple(normal)+"$。",
      "点 $"+measured+"$ 沿法向量投影到平面。设平面内的参考点为 $"+plane[0]+"$，则"+
        " $$"+foot+"="+measured+"-\\frac{("+measured+"-"+plane[0]+")\\cdot\\mathbf n}{\\mathbf n\\cdot\\mathbf n}\\,\\mathbf n.$$"+
        " 代入后得到垂足 $"+foot+tuple(solved.points[foot])+"$，长度取 $|"+measured+foot+"|$。",
      "在空白处拖动旋转，先看线段 $"+measured+foot+"$ 和平面的位置，再改变观察角度核对读数。平面是无限延展的，垂足可以落在三点围成的三角形之外。",
    ];
    return {args:{type:"spatial_construction",parameters:{},inputs,output:"canvas"},body};
  } catch { return null; }
}

const change=new RegExp("(?:将|把)?(?:点)?([A-Z][0-9]?)(?:点)?(?:的)?(?:坐标)?(?:改为|改成|换成|换为|移到|改到|变为|调整为|替换成|设为)(?:\\1)?\\(("+coordinate+"),("+coordinate+"),("+coordinate+")\\)");
export function coordinateUpdate(previousQuestion,newQuestion) {
  if (typeof previousQuestion!=="string" || typeof newQuestion!=="string" || newQuestion.length>140 ||
      /等长|正方形|矩形|正方体|长方体|中点|平行|边长|正三|正四|等腰|等边|正棱|正多|正交|等距/.test(previousQuestion)) return null;
  const q=newQuestion.normalize("NFKC").replaceAll("−","-").replace(/\s+/g,"");
  if(!/距离|垂距|垂足/.test(q))return null;
  const match=q.match(change);
  if(!match)return null;
  const plan=coordinatePlanePlan(previousQuestion);
  if(!plan)return null;
  const {inputs}=plan.args;
  const [point,...plane]=inputs.measures[0].points, name=plane.join("");
  const key=match[1],xyz=match.slice(2).map(Number);
  if (![point,...plane].includes(key)||xyz.some(n=>!Number.isFinite(n)||Math.abs(n)>1e6))return null;
  const remainder=q.replace(match[0],"").replace(point+"到平面"+name,"")
    .replace(/如果|假如|假设|若|那么|其他|其它|其余|条件|不动|不变|保持|都|全部|仍然|原来|这回|这次|现在|此时|新的|重新|请|求|算算|再算|算一下|算|距离|垂距|垂足|坐标|变成|是多少|还有|多大|多少|是|呢|吗|和|的|还|只用文字|只要文字|用文字|文字回答|文字|不用图|不画图|不要画图|只|仅|[,。?!；;、]/g,"");
  if(remainder)return null;
  try {
    const solved=solveSpatial({...inputs,points:{...inputs.points,[key]:xyz}},{});
    const foot=Object.keys(inputs.points).find(n=>inputs.points[n]?.from===point);
    const distance=solved.values.find(v=>v.key==="footDistance")?.value;
    if(!foot||!Number.isFinite(distance))return null;
    const [p,a,b,c]=[point,...plane].map(n=>solved.points[n]);
    const u=b.map((x,i)=>x-a[i]),v=c.map((x,i)=>x-a[i]);
    const n=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];
    const dot=n.reduce((sum,x,i)=>sum+x*(p[i]-a[i]),0);
    if(!Number.isFinite(dot) || (Math.abs(dot)>0 && distance<1e-10))return null;
    const fmt=x=>Number(x.toPrecision(8)),tuple=xs=>"("+xs.map(fmt).join(",")+")";
    const context="把 $"+key+"$ 换成 $"+tuple(xyz)+"$ 后，平面 $"+name+"$ 的一个法向量是 $\\mathbf n="+tuple(n)+"$。";
    const product="\\overrightarrow{"+plane[0]+point+"}\\cdot\\mathbf n";
    if(dot===0 && distance<1e-10)return "距离为 **0**。"+context+"因为 $"+product+"=0$，点 $"+point+"$ 在平面上，垂足 $"+foot+"$ 就是它本身。";
    return context+"由点到平面的距离公式，$d=\\frac{|"+product+"|}{\\lVert\\mathbf n\\rVert}\\approx "+fmt(distance)+"$，垂足为 $"+foot+tuple(solved.points[foot])+"$。";
  } catch { return null; }
}

export function coordinatePlaneLesson(plan,result) {
  const measure=result.lessonTargets.find(item=>item.action.kind==="measure"&&item.action.key==="footDistance");
  if (!measure) return;
  const body=plan.body.slice();
  body[2]=canvasCue(result.artifactId+"-"+measure.id)+body[2];
  return body.join("\n\n");
}
