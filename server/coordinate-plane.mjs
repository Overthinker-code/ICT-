import { solveSpatial } from "../math-mcp/spatial.mjs";
import { canvasCue } from "../shared/canvas-lesson.mjs";

const coordinate = "[+-]?(?:\\d+(?:\\.\\d+)?|\\.\\d+)";
const namedPoint = new RegExp("([A-Z][0-9]?)\\s*=?\\s*\\(\\s*("+coordinate+")\\s*,\\s*("+coordinate+")\\s*,\\s*("+coordinate+")\\s*\\)","g");

export function coordinatePlanePlan(question) {
  const text=question.normalize("NFKC").replaceAll("−","-");
  if (!/垂距|垂足|垂直距离|到平面.{0,10}距离/.test(text) ||
      /折叠|翻折|旋转后|动点|最值|最小|最大|二面角|夹角|参数|证明|分情况/.test(text)) return null;
  const target=text.match(/([A-Z][0-9]?)\s*(?:点)?\s*(?:到|向)\s*平面\s*([A-Z][0-9]?)\s*([A-Z][0-9]?)\s*([A-Z][0-9]?)(?![A-Z\d])/);
  if (!target) return null;
  const measured=target[1], plane=target.slice(2);
  const entries=[...text.matchAll(namedPoint)].map(([,key,...xyz])=>[key,xyz.map(Number)]);
  const points=Object.fromEntries(entries);
  if (entries.length<4||entries.length>7||entries.length!==Object.keys(points).length||
      ![measured,...plane].every(name=>Object.hasOwn(points,name))||new Set([measured,...plane]).size!==4) return null;
  const namedFoot=text.match(/垂足\s*(?:记为|设为|为)?\s*([A-Z][0-9]?)(?![A-Z0-9])/)?.[1];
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
    measures:[{key:"footDistance",label:"垂距与垂足",kind:"pointPlaneDistance",points:[measured,...plane]}]};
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
      "垂足为 $"+foot+tuple(solved.points[foot])+"$，垂距"+(simpleRoot?"为 $\\sqrt{"+radicand+"}\\approx "+f(distance)+"$":"约为 **"+f(distance)+"**")+"。",
      "用平面上三点构造两条不共线的向量。$\\overrightarrow{"+plane[0]+plane[1]+"}="+tuple(u)+"$，$\\overrightarrow{"+plane[0]+plane[2]+"}="+tuple(v)+"$。做叉积得到一个法向量 $\\mathbf n="+tuple(normal)+"$。",
      "点 $"+measured+"$ 沿法向量投影到平面。设平面内的参考点为 $"+plane[0]+"$，则"+
        " $$"+foot+"="+measured+"-\\frac{("+measured+"-"+plane[0]+")\\cdot\\mathbf n}{\\mathbf n\\cdot\\mathbf n}\\,\\mathbf n.$$"+
        " 代入后得到垂足 $"+foot+tuple(solved.points[foot])+"$，长度取 $|"+measured+foot+"|$。",
      "在空白处拖动旋转，先看线段 $"+measured+foot+"$ 和平面的位置，再改变观察角度核对读数。平面是无限延展的，垂足可以落在三点围成的三角形之外。",
    ];
    return {args:{type:"spatial_construction",parameters:{},inputs,output:"canvas"},body};
  } catch { return null; }
}

export function coordinatePlaneLesson(plan,result) {
  const measure=result.lessonTargets.find(item=>item.action.kind==="measure"&&item.action.key==="footDistance");
  if (!measure) return;
  const body=plan.body.slice();
  body[2]=canvasCue(result.artifactId+"-"+measure.id)+body[2];
  return body.join("\n\n");
}
