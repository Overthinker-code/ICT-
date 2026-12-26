import { createReadingText } from "../labs/reading-text.mjs";
import { scalarCompiler } from "./scalar-expression.mjs";
import { spatialAngleGuide, spatialCamera, spatialTrack, spatialVisibility } from "./spatial-view.mjs";

export const spatialKind = "spatial_construction";
export const spatialDescription = "spatial_construction 通用三维约束构造。parameters 是可调数值。inputs={title,unit,controls:{参数:{label,min,max}},points:{点名:[x,y,z] 或 {along:[点名,点名],at:数值/参数名}},drag:{点名:参数名},edges:[[点名,点名]],faces:[[点名,...]],measures:[{key,label,kind,points:[点名,...]}]}。坐标可填有限数字或表达式，例如 sqrt(3)、h/2。h 必须在 parameters 和 controls 声明，使用显式乘号 *，不填 LaTeX。参数初值仍为数值。along 是沿两点线段的有向比例，中点 at=.5。需要动态交点时用 {line:[两点],plane:[三点]} 表示直线与平面交点。向量平移用 {from:起点,vector:[向量起点,向量终点],factor:数值或参数}。类似棱台的对应点用 {from:待变的下底点,similar:[下底对应边两点,上底对应边两点]}。命名垂足用 {from:点名,ontoPlane:[三点]}，保留随参数变化的投影。翻折点用 {rotate:原点名,axis:[轴的两点],degrees:角度或参数名}，按右手方向旋转。用原题约束建系，不要把同一原题自由量写成互不关联的坐标。measure kind：distance(2点)，area、perimeter(3至10个共面点按边界顺序，给出面积或周长；可选 unit 为统一长度单位 mm、cm、dm、m、km)， angle(共顶点的三点角，中点名作为角的顶点)，lineLineAngle(第一条直线2点+第二条直线2点，返回锐夹角或直角，证明两条不同起点的直线垂直时使用), lineDistance(点+直线2点), linePlaneAngle(直线2点+平面3点), pointPlaneDistance(点+平面3点), dihedral、dihedralCos、dihedralSin(共棱2点+两半平面各1点，分别返回角度、余弦、正弦), planeAngle 或 planeAngleSin(两个平面各3点，分别返回锐夹角或二面角正弦), volume(顶点+底面3点)，frustumVolume(下底面3点+上底面对应3点，锥台两底相似且平行)。faces 支持辅助半平面，edges 可补充所求线段。drag 将一个点绑定到它随之变化的参数，初始题设数值填 parameters。";

export function solveSpatial(spec, parameters) {
  const { title = "空间几何构造", controls = {}, points: definitions, drag = {}, edges = [], faces = [], measures = [] } = spec;
  const fields = Object.entries(controls);
  const id = name => typeof name === "string" && /^[\p{L}\d_'′]{1,14}$/u.test(name);
  const validText = (value, limit) => typeof value === "string" && value.trim() && value.length <= limit;
  const bounded = value => Number.isFinite(value) && Math.abs(value) <= 1e5;
  const add=(a,b)=>a.map((n,i)=>n+b[i]), sub=(a,b)=>a.map((n,i)=>n-b[i]), mul=(a,k)=>a.map(n=>n*k);
  const dot=(a,b)=>a.reduce((sum,n,i)=>sum+n*b[i],0);
  const cross=([a,b,c],[x,y,z])=>[b*z-c*y,c*x-a*z,a*y-b*x];
  const size=a=>Math.hypot(...a);
  const unit=(a, object)=>{const n=size(a);if(n<1e-10)throw Error((object ? object + " 退化。" : "当前直线或平面退化。") + "请检查点重合、共线或参数初值。");return mul(a,1/n);};
  const planeNormal=(a,b,c,what)=>unit(cross(unit(sub(b,a),what),unit(sub(c,a),what)),what);
  const degree=180/Math.PI, clamp=n=>Math.max(-1,Math.min(1,n));
  const angle=(u,v,acute=false)=>Math.atan2(size(cross(u,v)),acute?Math.abs(dot(u,v)):dot(u,v))*degree;
  if (!validText(title,75) || !definitions || Array.isArray(definitions) ||
      ![edges,faces,measures].every(Array.isArray) || fields.length>8 || edges.length>36 || faces.length>24 || measures.length>12)
    throw Error("请检查空间构造中的点、线、面或读数数量。");
  const names=Object.keys(definitions);
  if (names.length<3 || names.length>26 || !names.every(id)) throw Error("需要 3 至 26 个不同的空间点。");
  for (const name of Object.keys(parameters)) if(!Object.hasOwn(controls,name)) throw Error("可调量 "+name+" 尚未声明。");
  for (const [key,field] of fields) {
    if (!id(key)||!field||!validText(field.label,36)||!bounded(field.min)||!bounded(field.max)||!(field.max>field.min)||
        !bounded(parameters[key])||parameters[key]<field.min||parameters[key]>field.max) throw Error("请核对可调参数 "+key+" 的初值及范围。");
  }
  const compile = scalarCompiler(parameters, 1e5);
  const expressions = new Map();
  const coord = value => {
    let number = value;
    if (typeof value === "string") {
      if (Object.hasOwn(parameters, value)) number = parameters[value];
      else {
        if (!expressions.has(value)) expressions.set(value, compile(value));
        number = expressions.get(value)(parameters);
      }
    }
    if (!bounded(number)) throw Error("当前坐标表达式的结果必须是有限数值。");
    return number;
  };
  const solved=new Map(), working=new Set();
  function point(name) {
    if (solved.has(name)) return solved.get(name);
    if (!Object.hasOwn(definitions,name) || working.has(name)) throw Error("点 "+name+" 未定义或循环依赖。");
    working.add(name);
    const form=definitions[name];let p;
    if (Array.isArray(form) && form.length===3) p=form.map(coord);
    else if (form && typeof form.from==="string" && Array.isArray(form.directions) && form.directions.length===2 &&
        Array.isArray(form.angles) && form.angles.length===2 && typeof form.lengthTo==="string") {
      const origin=point(form.from), [a,b]=form.directions.map(name=>unit(sub(point(name),origin), "参考方向 "+name));
      const similarity=dot(a,b), normal=unit(cross(a,b),"两个参考方向");
      const [cosA,cosB]=form.angles.map(angle=>Math.cos(coord(angle)/degree));
      const u=(cosA-similarity*cosB)/(1-similarity**2), v=(cosB-similarity*cosA)/(1-similarity**2);
      const projection=add(mul(a,u),mul(b,v)), remaining=1-dot(projection,projection);
      if (remaining < -1e-10) throw Error("给定的两个夹角无法构成所求空间方向。");
      const direction=add(projection,mul(normal,(form.side === -1 ? -1 : 1)*Math.sqrt(Math.max(0,remaining))));
      p=add(origin,mul(direction,size(sub(point(form.lengthTo),origin))));
    }
    else if (form && typeof form.from==="string" && Array.isArray(form.vector) && form.vector.length===2) {
      const [a,b]=form.vector.map(point);
      p=add(point(form.from),mul(sub(b,a),coord(form.factor ?? 1)));
    } else if (form && typeof form.from==="string" && Array.isArray(form.similar) && form.similar.length===4) {
      const [a,b,c,d]=form.similar.map(point);
      const axis=sub(b,a), twin=sub(d,c), denominator=dot(axis,axis);
      const ratio=dot(twin,axis)/denominator;
      if (!(ratio>0) || size(sub(twin,mul(axis,ratio)))>1e-7*Math.max(1,size(twin))) {
        throw Error("相似底面的对应边应平行、同向且有长度。");
      }
      p=add(c,mul(sub(point(form.from),a),ratio));
    }
    else if (form && Array.isArray(form.along) && form.along.length===2 && form.along[0]!==form.along[1]) {
      const [a,b]=form.along.map(point),at=coord(form.at);
      p=add(a,mul(sub(b,a),at));
    } else if (form && Array.isArray(form.line) && form.line.length===2 && Array.isArray(form.plane) && form.plane.length===3) {
      const [a,b]=form.line.map(point), [c,d,e]=form.plane.map(point);
      const direction=sub(b,a), normal=planeNormal(c,d,e);
      const slope=dot(direction,normal);
      if(Math.abs(slope)<=1e-12*size(direction))throw Error("所指定直线与平面平行或重合，无法确定唯一交点。");
      p=add(a,mul(direction,dot(sub(c,a),normal)/slope));
    } else if (form && typeof form.from==="string" && Array.isArray(form.ontoPlane) && form.ontoPlane.length===3) {
      const [a,b,c]=form.ontoPlane.map(point), origin=point(form.from);
      const normal=planeNormal(a,b,c);
      p=sub(origin,mul(normal,dot(sub(origin,a),normal)));
    } else if (form && typeof form.rotate==="string" && Array.isArray(form.axis) && form.axis.length===2) {
      const [a,b]=form.axis.map(point), axis=unit(sub(b,a)), v=sub(point(form.rotate),a);
      const theta=coord(form.degrees)/degree, u=Math.cos(theta);
      p=add(a,add(add(mul(v,u),mul(cross(axis,v),Math.sin(theta))),mul(axis,dot(axis,v)*(1-u))));
    } else throw Error("点 "+name+" 需要坐标、向量平移、相似构造、线段比例、线面交点或绕轴旋转。");
    if (!p.every(bounded)) throw Error("构造点超出坐标范围。");
    working.delete(name);solved.set(name,p);return p;
  }
  for (const name of names) point(name);
  // Infer only a single directly named control; explicit bindings, including
  // an empty map, always take precedence over these obvious one-dimensional paths.
  if(spec.drag===undefined)for(const [name,form] of Object.entries(definitions)){
    const options=Array.isArray(form)?form:[form.at,form.degrees,form.factor];
    const keys=[...new Set(options.filter(k=>typeof k==="string" && Object.hasOwn(controls,k)))];
    if(keys.length===1)drag[name]=keys[0];
  }
  for (const [name,key] of Object.entries(drag))
    if (!solved.has(name)||!Object.hasOwn(controls,key)) throw Error("拖动点及对应参数须先声明。");
  for (const edge of edges)
    if (!Array.isArray(edge)||edge.length!==2||edge[0]===edge[1]||!edge.every(name=>solved.has(name))) throw Error("线段须有两个有效端点。");
  function polygon(face,measure=false) {
    if (!Array.isArray(face)||face.length<3||face.length>10||new Set(face).size!==face.length||!face.every(name=>solved.has(name))) throw Error("请按面边的顺序列出不同点。");
    const origin=point(face[0]), vectors=face.map(name=>sub(point(name),origin));
    const scale=Math.max(...vectors.map(size));
    const local=vectors.map(v=>mul(v,1/(scale||1)));
    const fan=local.slice(1,-1).map((p,i)=>cross(p,local[i+2]));
    const axis=fan.reduce((best,v)=>size(v)>size(best)?v:best);
    if(measure&&face.length===3&&size(axis)<1e-14)return {area:0,perimeter:vectors.reduce((s,p,i)=>s+size(sub(p,vectors[(i+1)%3])),0)};
    const n=unit(axis,"面 "+face.join("–"));
    if(local.some(p=>Math.abs(dot(p,n))>1e-8))throw Error("所列面有不共面的点。");
    if(!measure)return;
    // Reject a bow tie or overlapping sides before adding signed triangle areas.
    const sides=local.map((p,i)=>[p,local[(i+1)%local.length]]);
    const orientation=(a,b,p)=>dot(n,cross(sub(b,a),sub(p,a)));
    const between=(p,a,b)=>dot(sub(p,a),sub(p,b))<=1e-14;
    for(const [i,[a,b]] of sides.entries()){
      const next=sides[(i+1)%sides.length][1];
      if(size(sub(b,a))<=1e-12 || (Math.abs(orientation(a,b,next))<1e-14 && dot(sub(a,b),sub(next,b))>0))
        throw Error("测量多边形时请合并重合点，避免重叠边。");
      for(let j=i+2;j<sides.length;j++){
        if(!i&&j===sides.length-1)continue;
        const [c,d]=sides[j];
        const u=orientation(a,b,c),v=orientation(a,b,d),r=orientation(c,d,a),s=orientation(c,d,b);
        if((u*v<0&&r*s<0) || (Math.abs(u)<1e-14&&between(c,a,b)) || (Math.abs(v)<1e-14&&between(d,a,b)) ||
           (Math.abs(r)<1e-14&&between(a,c,d)) || (Math.abs(s)<1e-14&&between(b,c,d)))
          throw Error("请沿多边形边界依次列出顶点，避免自交。");
      }
    }
    return {area:.5*size(fan.reduce(add,[0,0,0]))*scale**2,perimeter:scale*sides.reduce((s,[a,b])=>s+size(sub(b,a)),0)};
  }
  for (const face of faces) polygon(face);

  // A triangle defines the plane, but an exterior projection still lies on that plane.
  function outsidePlanePatch(triangle,foot,normal) {
    const [origin,second]=triangle;
    const sides=triangle.map((p,i)=>sub(triangle[(i+1)%3],p));
    const tolerance=1e-9*Math.max(...sides.map(size))**2;
    if(triangle.every((p,i)=>dot(cross(sides[i],sub(foot,p)),normal)>=-tolerance))return null;
    const u=unit(sub(second,origin)),v=cross(normal,u);
    const local=[...triangle,foot].map(p=>[dot(sub(p,origin),u),dot(sub(p,origin),v)]);
    const bounds=[0,1].map(i=>{
      const coordinates=local.map(p=>p[i]),lo=Math.min(...coordinates),hi=Math.max(...coordinates);
      return [lo-(hi-lo)*.14,hi+(hi-lo)*.14];
    });
    const [[l,r],[b,t]]=bounds;
    const outline=[[l,b],[r,b],[r,t],[l,t]].map(([x,y])=>add(origin,add(mul(u,x),mul(v,y))));
    const closest=triangle.map((p,i)=>{
      const edge=sides[i],k=Math.max(0,Math.min(1,dot(sub(foot,p),edge)/dot(edge,edge)));
      return add(p,mul(edge,k));
    }).reduce((best,p)=>size(sub(p,foot))<size(sub(best,foot))?p:best);
    return {outline,connector:[foot,closest]};
  }
  const dash=[], values=[], keys=new Set();
  const lengthUnit=({mm:"mm",cm:"cm",dm:"dm",m:"m",km:"km",毫米:"mm",厘米:"cm",分米:"dm",米:"m",千米:"km"})[spec.unit];
  const arities={distance:2,angle:3,lineDistance:3,lineLineAngle:4,linePlaneAngle:5,pointPlaneDistance:4,dihedral:4,dihedralCos:4,dihedralSin:4,planeAngle:6,planeAngleSin:6,volume:4,frustumVolume:6};
  for (const value of measures) {
    if (!value||!id(value.key)||keys.has(value.key)||Object.hasOwn(controls,value.key)||!validText(value.label,50)||
        (!["area","perimeter"].includes(value.kind)&&(!Object.hasOwn(arities,value.kind)||value.points?.length!==arities[value.kind]))||
        !Array.isArray(value.points)||!value.points.every(name=>solved.has(name))) throw Error("请按读数类型填入规定数量的已构造点。");
    const {key,label,kind}=value;keys.add(key);
    const [a,b,c,d,e,f]=value.points.map(point);let n,unitLabel="";
    if (kind==="distance") n=size(sub(a,b));
    if (kind==="area"||kind==="perimeter") n=polygon(value.points,true)[kind];
    if (kind==="angle") { n=angle(unit(sub(a,b)),unit(sub(c,b)));unitLabel="°"; }
    if (kind==="lineDistance") {
      const direction=unit(sub(c,b)),foot=add(b,mul(direction,dot(sub(a,b),direction)));
      n=size(sub(a,foot));dash.push({key,segment:[a,foot]});
    }
    if (kind==="pointPlaneDistance" || kind==="volume") {
      const normal=cross(sub(c,b),sub(d,b)), direction=planeNormal(b,c,d);
      const signed=dot(sub(a,b),direction);
      n=kind==="volume"?Math.abs(signed)*size(normal)/6:Math.abs(signed);
      const foot=sub(a,mul(direction,signed));
      const patch=kind==="pointPlaneDistance" && outsidePlanePatch([b,c,d],foot,direction);
      dash.push({key,segment:[a,foot],...(patch&&{patch})});
    }
    if (kind==="frustumVolume") {
      const first=cross(sub(b,a),sub(c,a)), second=cross(sub(e,d),sub(f,d));
      const lengthRatio=size(sub(e,d))/size(sub(b,a));
      const matching=(origin, side)=>size(sub(side,mul(origin,lengthRatio)))<=1e-7*size(side);
      if (!(lengthRatio>0) || !size(second) || !matching(sub(b,a),sub(e,d)) || !matching(sub(c,a),sub(f,d)))
        throw Error("棱台上下底必须按对应顶点填写，并保持相似和平行。");
      const area1=size(first)/2, area2=size(second)/2;
      const height=Math.abs(dot(sub(d,a),planeNormal(a,b,c)));
      n=height*(area1+Math.sqrt(area1*area2)+area2)/3;
    }
    if (kind==="lineLineAngle") { n=angle(unit(sub(b,a)),unit(sub(d,c)),true);unitLabel="°"; }
    if (kind==="linePlaneAngle") {
      const u=unit(sub(b,a), "直线 "+value.points.slice(0,2).join("–"));
      const v=planeNormal(c,d,e, "平面 "+value.points.slice(2).join("–"));
      n=Math.atan2(Math.abs(dot(u,v)),size(cross(u,v)))*degree;unitLabel="°";
    }
    if (["dihedral","dihedralCos","dihedralSin"].includes(kind)) {
      const axis=unit(sub(b,a)), reject=p=>unit(sub(sub(p,a),mul(axis,dot(sub(p,a),axis))));
      const u=reject(c),v=reject(d);
      n=clamp(dot(u,v));
      if(kind==="dihedral"){n=angle(u,v);unitLabel="°";}
      if(kind==="dihedralSin")n=clamp(size(cross(u,v)));
    }
    if (kind==="planeAngle" || kind==="planeAngleSin") {
      const u=planeNormal(a,b,c),v=planeNormal(d,e,f);
      n=kind==="planeAngle"?angle(u,v,true):clamp(size(cross(u,v)));
      if(kind==="planeAngle")unitLabel="°";
    }
    if(typeof lengthUnit==="string"&&["distance","pointPlaneDistance","lineDistance","perimeter","area","volume","frustumVolume"].includes(kind))
      unitLabel=lengthUnit+(kind==="area"?"²":kind==="volume"||kind==="frustumVolume"?"³":"");
    values.push({key,label,kind,points:value.points,value:n,unit:unitLabel});
  }
  return {title,points:Object.fromEntries(solved),controls,edges,faces,drag,values,dash};
}

export function evaluateSpatial(parameters, inputs) {
  const result=solveSpatial(inputs,parameters);
  const summary=result.values.map(item=>item.label+" = "+Number(item.value.toPrecision(8))+item.unit).join(" · ");
  return { title:result.title, topic:"数学", defaults:parameters, parameterKeys:Object.keys(parameters), preferenceKeys:[],
    measurements:Object.fromEntries(result.values.map(item=>[item.key,item.value])),
    quantities:{...result.controls,...Object.fromEntries(result.values.map(({key,label,unit})=>[key,{label,unit}]))},
    points:result.points, summary:summary||"已按题设构造空间中的点、线和面。" };
}

function mountSpatial(spec, original) {
  const by=id=>document.getElementById(id), canvas=by("spatial"), ctx=canvas.getContext("2d");
  const params={...original}, controls=new Map();
  const initial=solveSpatial(spec,params), home=spatialCamera(initial);
  const areas=initial.values.filter(m=>m.kind==="area");
  const initialFocus=areas.length===1 && !initial.dash.length ? areas[0].key : null;
  let model, yaw=home.yaw, pitch=home.pitch, zoom=1, drag=null, hit=[], project, focused=initialFocus, lessonFocus=[];
  const fmt=readingText;
  // Preserve the construction names used by the solver and typeset point indices in the diagram.
  const pointNames=text=>String(text).replace(/([A-Za-z])_?\{?(\d+)\}?/g,(_,base,index)=>
    base+[...index].map(i=>"₀₁₂₃₄₅₆₇₈₉"[i]).join(""));
  function reportState() {
    if(parent===window)return;
    parent.postMessage({type:"learning:config",values:{...params},
      camera:{kind:"spatial",yaw,pitch,zoom,aux:by("aux").checked,focused,lessonFocus},
      valid:!!model,measurements:Object.fromEntries((model?.values??[]).map(({key,value})=>[key,value]))},"*");
  }
  function focus(key) {
    lessonFocus=[];
    focused=focused===key?null:key;
    for (const button of by("measurements").querySelectorAll("button"))
      button.setAttribute("aria-pressed",String(button.dataset.focus===focused));
    render();
    reportState();
  }
  function update(report=false) {
    try {
      model=solveSpatial(spec,params);by("error").textContent="";render();
      by("measurements").replaceChildren(...model.values.map(({key,label,value,unit})=>{
        const box=document.createElement("button"), name=document.createElement("small"), number=document.createElement("b");
        name.textContent=pointNames(label);number.textContent=fmt(value)+unit;number.title=String(value)+unit;number.dataset.measure=key;
        number.dataset.value=String(value);
        box.dataset.focus=key;box.setAttribute("aria-pressed",String(key===focused));box.onclick=()=>focus(key);
        box.append(name,number);return box;
      }));
      if(report)reportState();
    } catch(error) {
      model=null;hit=[];drag=null;focused=null;lessonFocus=[];
      by("error").textContent=error.message;by("measurements").replaceChildren();
      by("focus-description").textContent="";canvas.dataset.focus="";render();
      if(report)reportState();
    }
  }
  const frame=Object.values(initial.points);
  const center=[0,1,2].map(i=>(Math.max(...frame.map(p=>p[i]))+Math.min(...frame.map(p=>p[i])))/2);
  const reach=Math.max(1e-12,...frame.map(p=>Math.hypot(...p.map((v,i)=>v-center[i]))))*1.16;
  // Place labels in screen space. A small preference for the last side keeps
  // them steady during rotation until a point, segment or label blocks it.
  const previousSides = new Map();
  function drawLabels(labels, segments, width, height) {
    const placed = [];
    const directions = [[1,0],[1,-1],[0,-1],[-1,-1],[-1,0],[-1,1],[0,1],[1,1]];
    function crosses([a,b], rect) {
      if (Math.max(a[0],b[0]) < rect.left || Math.min(a[0],b[0]) > rect.right ||
          Math.max(a[1],b[1]) < rect.top || Math.min(a[1],b[1]) > rect.bottom) return false;
      // Separating axis perpendicular to the line. Horizontal/vertical axes
      // have already been checked by the bounding boxes above.
      const dx=b[0]-a[0], dy=b[1]-a[1];
      return Math.abs(dx*(rect.y-a[1])-dy*(rect.x-a[0])) <= Math.abs(dx)*rect.h + Math.abs(dy)*rect.w;
    }
    const dots = labels.map(({point:[x,y],radius}) => ({x,y,r:radius+2}));
    for (const label of labels) {
      const { name, point:[x,y], radius, foot } = label;
      const font = foot ? '600 13px system-ui,sans-serif' : 'italic 700 15px Georgia,serif';
      ctx.font = font;
      const w = Math.min(width/2-5, Math.ceil(ctx.measureText(name).width/2)+(foot?9:3));
      const h = foot ? 12 : 10;
      const prior = previousSides.get(name);
      let best, lowest = Infinity;
      for (const gap of [radius+4, radius+15, radius+31, radius+53, radius+85]) {
        for (const [side,[dx,dy]] of directions.entries()) {
          const cx=x+dx*(w+gap), cy=y+dy*(h+gap);
          const rect={ x:cx,y:cy,w,h,left:cx-w,right:cx+w,top:cy-h,bottom:cy+h };
          if (rect.left<3 || rect.right>width-3 || rect.top<3 || rect.bottom>height-3) continue;
          const outward = dx*(x-width/2)/width + dy*(y-height/2)/height;
          let cost = gap + (dx && dy ? 2 : 0) - outward*9 + (side === prior ? -4 : 0);
          for (const box of placed) {
            if (Math.abs(cx-box.x)<w+box.w+3 && Math.abs(cy-box.y)<h+box.h+3) cost += 10000;
          }
          for (const dot of dots) {
            if (Math.abs(cx-dot.x)<w+dot.r && Math.abs(cy-dot.y)<h+dot.r) cost += 2000;
          }
          if (cost>=lowest) continue;
          for (const segment of segments) if (crosses(segment,rect)) cost += 92;
          if (cost>=lowest) continue;
          const link=[label.point,[cx-dx*w,cy-dy*h]];
          if (gap > radius+4 || foot) {
            for (const box of placed) if (crosses(link,box)) cost += 300;
            for (const dot of dots) {
              if (dot.x===x && dot.y===y) continue;
              if (crosses(link,{...dot,w:dot.r,h:dot.r,left:dot.x-dot.r,right:dot.x+dot.r,
                top:dot.y-dot.r,bottom:dot.y+dot.r})) cost += 170;
            }
          }
          if (cost<lowest) {
            lowest=cost;
            best={...rect,label,font,side,link,gap};
          }
        }
        if (lowest<gap+10) break;
      }
      if (!best) continue;
      previousSides.set(name,best.side);
      placed.push(best);
      if (best.gap > radius+4 || foot) segments.push(best.link);
    }
    ctx.save();
    ctx.textAlign="center";
    ctx.textBaseline="middle";
    for (const {label,link,gap} of placed) {
      if (!label.foot && gap<=label.radius+4) continue;
      const [[x,y],[endX,endY]]=link;
      const angle=Math.atan2(endY-y,endX-x);
      ctx.beginPath();
      ctx.moveTo(x+Math.cos(angle)*label.radius,y+Math.sin(angle)*label.radius);
      ctx.lineTo(endX,endY);
      ctx.lineWidth=1.2;
      ctx.strokeStyle=label.foot?"#a24c12":"#607e7e";
      ctx.stroke();
    }
    for (const {label:{foot,name},x,y,w,h,font} of placed) {
      ctx.font=font;
      if (foot) {
        ctx.fillStyle="#fff5e7";
        ctx.strokeStyle="#da9759";
        ctx.lineWidth=1;
        ctx.beginPath();
        ctx.roundRect(x-w,y-h,w*2,h*2,7);
        ctx.fill();
        ctx.stroke();
      } else {
        ctx.strokeStyle="#fff";
        ctx.lineWidth=4;
        ctx.strokeText(name,x,y+1,w*2-3);
      }
      ctx.fillStyle=foot?"#873508":"#163c40";
      ctx.fillText(name,x,y+1,w*2-3);
    }
    ctx.restore();
  }

  function render() {
    const w=canvas.clientWidth,h=canvas.clientHeight,dpr=Math.min(2,devicePixelRatio||1);
    if (!w||!h) return;
    const cw=Math.round(w*dpr),ch=Math.round(h*dpr);
    if(canvas.width!==cw||canvas.height!==ch){canvas.width=cw;canvas.height=ch;}
    ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,w,h);hit=[];
    if(!model){
      ctx.save();ctx.textAlign="center";ctx.fillStyle="#8a431c";ctx.font="600 14px system-ui";
      ctx.fillText("当前参数不能确定图形",w/2,h/2-8,w-32);
      ctx.fillStyle="#52676d";ctx.font="12px system-ui";
      ctx.fillText("调整下方参数或恢复题设",w/2,h/2+16,w-32);ctx.restore();
      return;
    }
    const cy=Math.cos(yaw),sy=Math.sin(yaw),cp=Math.cos(pitch),sp=Math.sin(pitch);
    const rotate=([a,b,c])=>{
      const x=a-center[0], y=b-center[1], z=c-center[2], near=sy*x+cy*y;
      return [cy*x-sy*y,sp*near-cp*z,cp*near+sp*z];
    };
    // Keep the diagram in view even when a foot lies outside the defining triangle.
    const selectedMeasures=new Set([focused,...lessonFocus.filter(action=>action.kind==="measure").map(action=>action.key)].filter(Boolean));
    const visibleDash=model.dash.filter(d=>selectedMeasures.has(d.key) ||
      (by("aux").checked && !selectedMeasures.size && !lessonFocus.length));
    const patches=visibleDash.filter(d=>d.patch).map(d=>d.patch);
    const projected=[...Object.values(model.points),...model.dash.map(d=>d.segment[1]),...patches.flatMap(p=>p.outline)].map(rotate);
    const xs=projected.map(p=>p[0]),ys=projected.map(p=>p[1]);
    const left=Math.min(...xs),right=Math.max(...xs),top=Math.min(...ys),bottom=Math.max(...ys);
    const fit=Math.min(Math.max(1,w-50)/(right-left||1e-9),Math.max(1,h-56)/(bottom-top||1e-9));
    const base=Math.min(w,h)*.53/reach;
    const scale=Math.min(base*zoom,fit);
    by("larger").disabled=scale>=fit-.001 || zoom>=2.3;
    by("smaller").disabled=zoom<=.5;
    const moveX=Math.min(w-25-scale*right,Math.max(25-scale*left,w/2));
    const moveY=Math.min(h-28-scale*bottom,Math.max(28-scale*top,h/2));
    project=drag?.project ?? (point=>{
      const [x,y,depth]=rotate(point);
      return [moveX+scale*x,moveY+scale*y,depth];
    });
    const points=Object.fromEntries(Object.entries(model.points).map(([key,v])=>[key,project(v)]));
    const segments=[];
    ctx.lineCap="round";ctx.lineJoin="round";
    function line(path,stroke,fill,dashed=false,weight=1.65) {
      if(!path.length)return;
      ctx.beginPath();ctx.moveTo(path[0][0],path[0][1]);
      for (let i=1;i<path.length;i++) {
        segments.push([path[i-1],path[i]]);
        ctx.lineTo(path[i][0],path[i][1]);
      }
      if(fill){
        segments.push([path.at(-1),path[0]]);
        ctx.closePath();ctx.fillStyle=fill;ctx.fill();
      }
      ctx.strokeStyle=stroke;ctx.lineWidth=weight;ctx.setLineDash(dashed?[6,5]:[]);ctx.stroke();ctx.setLineDash([]);
    }

    for(const patch of patches)line(patch.outline.map(project),"#75a299","#a2cfc433",true,1.2);
    const faces=model.faces.map(names=>({p:names.map(n=>points[n])}));
    faces.sort((a,b)=>a.p.reduce((s,p)=>s+p[2],0)/a.p.length-b.p.reduce((s,p)=>s+p[2],0)/b.p.length);
    for(const {p} of faces){
      const extent=Math.max(...p.map(q=>q[1]))-Math.min(...p.map(q=>q[1]));
      const wash=ctx.createLinearGradient(w*.25,h*.16,w*.75,h*.84);
      wash.addColorStop(0,extent<h*.4?"#9ed7d63b":"#b8d5ed3d");
      wash.addColorStop(1,extent<h*.4?"#38a99d42":"#558eb53b");
      ctx.fillStyle=wash;ctx.beginPath();
      for(const [x,y] of p)ctx.lineTo(x,y);
      ctx.closePath();ctx.fill();
    }
    const visibility=spatialVisibility(points,model.faces,model.edges);
    for(const hidden of [true,false])for(const piece of visibility.pieces) {
      if(piece.hidden!==hidden)continue;
      const color=hidden?(piece.explicit?"#648893":"#7f9ca8"):(piece.explicit?"#195e59":"#3a5967");
      line(piece.path,color,null,hidden,hidden?1.2:piece.explicit?2:1.55);
    }
    if(drag?.track)line(drag.track.path,"#c77916b0",null,true,1.9);
    for(const patch of patches)line(patch.connector.map(project),"#477f77",null,true,1.5);
    for(const action of lessonFocus) {
      if(action.kind==="face") line(model.faces[action.index].map(n=>points[n]),"#297c91","#61b8cd30",false,2.75);
    }
    for(const action of lessonFocus) {
      if(action.kind==="edge") line(model.edges[action.index].map(n=>points[n]),"#aa651f",null,false,3.6);
    }
    const captions=new Map(), tags=[];
    for(const selection of model.values.filter(value=>selectedMeasures.has(value.key))){
      const p=selection.points.map(n=>points[n]);
      const layers={lineLineAngle:[p.slice(0,2),p.slice(2)],linePlaneAngle:[p.slice(0,2),p.slice(2)],pointPlaneDistance:[p.slice(1)],volume:[p.slice(1)],frustumVolume:[p.slice(0,3),p.slice(3)],
        dihedral:[[p[0],p[1],p[2]],[p[0],p[1],p[3]]],dihedralCos:[[p[0],p[1],p[2]],[p[0],p[1],p[3]]],dihedralSin:[[p[0],p[1],p[2]],[p[0],p[1],p[3]]],planeAngle:[p.slice(0,3),p.slice(3)],planeAngleSin:[p.slice(0,3),p.slice(3)]}[selection.kind]??[p];
      for(const [i,layer] of layers.entries())line(layer,i?"#297c91":"#a36220",
        layer.length>2?(i?"#8adaf040":selection.kind==="area"?"#ffc36780":"#ffce6744"):null,false,selection.kind==="area"?2.35:1.65);
      const angle=spatialAngleGuide(model.points,selection);
      if(angle){
        if(angle.extension)line(angle.extension.map(project),"#a45211",null,true,1.8);
        const rounded=Number(angle.angle.toFixed(2));
        const label=(Math.abs(rounded-angle.angle)>1e-9?"≈ ":"")+rounded+"°";
        if(angle.caption)captions.set(selection.key,angle.caption);
        if(angle.arc.length){
          const arc=angle.arc.map(project),center=project(angle.origin);
          line([center,...arc],"#ad571b","#ffb54461",false,1.6);
          line(arc,"#a1430b",null,false,2.4);
          for(let i=3;i<arc.length-1;i+=3)segments.push([center,arc[i]]);
          tags.push({name:label,point:arc[15],radius:3,foot:true});
        }
      }else if(selection.kind==="distance"){
        const midpoint=p[0].map((x,i)=>(x+p[1][i])/2);
        tags.push({name:fmt(selection.value)+selection.unit,point:midpoint,radius:2,foot:true});
      }else if(selection.kind==="area"||selection.kind==="perimeter"){
        captions.set(selection.key,selection.points.join("–")+"　·　"+(selection.kind==="area"?"面积 ":"周长 ")+fmt(selection.value)+selection.unit);
      }
    }
    const dots=Object.entries(points).map(([name,point])=>{
      const key=model.drag[name];
      const hidden=visibility.occluded(point);
      if (key) hit.push({name,key,x:point[0],y:point[1],hidden});
      return {name,point,radius:key?10:4,draggable:!!key,hidden};
    });
    for(const {key,segment,patch} of visibleDash) {
      const selected=selectedMeasures.has(key);
      const [origin,foot]=segment.map(project);
      const measure=model.values.find(value=>value.key===key);
      const ink=selected?"#b54a0b":"#ab6725";
      if(selected) line([origin,foot],"#fffffff0",null,false,4.8);
      line([origin,foot],ink,null,true,selected?2.5:1.8);
      if (measure.kind==="volume") continue;

      // Compare actual 3D coordinates, not projected proximity: two separate
      // points can line up perfectly while the student rotates the solid.
      const names=Object.keys(model.points).filter(name=>model.points[name].every((n,i)=>
        Math.abs(n-segment[1][i])<=1e-8*Math.max(1,Math.abs(n))));
      const named=names.find(name=>spec.points[name].ontoPlane)??names[0];
      let marker=named && dots.find(dot=>dot.id===named || dot.name===named);
      if(!marker){
        marker={point:foot};
        dots.push(marker);
      }
      marker.id=named;
      marker.name=named && named!=="垂足"?named+" · 垂足":"垂足";
      marker.foot=true;
      marker.radius=6;
      if (!selected) continue;
      const from=measure.points[0], target=measure.points.slice(1).join("");
      const entity=measure.kind==="lineDistance"?"直线":"平面";
      const segmentName=named?from+named:"垂线";
      if (measure.value<1e-10) {
        captions.set(key,from+" 在"+entity+" "+target+" 上，垂距为 0");
        continue;
      }
      captions.set(key,segmentName+" ⟂ "+entity+" "+target+"　·　垂足 "+(named??"")+" ("+segment[1].map(fmt).join(", ")+")"+(patch?"　·　浅绿色区域为平面延展":""));

      // Draw the right-angle tick along a real in-plane direction, projected
      // with the same camera as the solid. Avoid a fictitious screen-space 90°.
      const perpendicular=[origin[0]-foot[0],origin[1]-foot[1]];
      const span=Math.hypot(...perpendicular);
      if (span<24) continue;
      let bestSine=.4, tangent;
      for (const ref of measure.points.slice(1)) {
        const dx=points[ref][0]-foot[0],dy=points[ref][1]-foot[1];
        const length=Math.hypot(dx,dy);
        if(length<18) continue;
        const sine=Math.abs(dx*perpendicular[1]-dy*perpendicular[0])/(length*span);
        if (sine>bestSine){ bestSine=sine; tangent=[dx/length,dy/length]; }
      }
      if(tangent){
        const size=Math.min(13,span*.4);
        const top=[foot[0]+size*perpendicular[0]/span,foot[1]+size*perpendicular[1]/span];
        const corner=[top[0]+size*tangent[0],top[1]+size*tangent[1]];
        const side=[foot[0]+size*tangent[0],foot[1]+size*tangent[1]];
        line([top,corner,side,foot],ink,null,false,1.65);
      }
    }
    canvas.dataset.focus=lessonFocus.map(action=>action.kind+":"+(action.key??action.index)).join(" ");
    const description = by("focus-description");
    const focusedObjects=lessonFocus.map(action=>action.kind==="measure"
      ?captions.get(action.key)??model.values.find(value=>value.key===action.key)?.label
      :(action.kind==="face"?"平面 ":"线段 ")+(action.kind==="face"?model.faces:model.edges)[action.index].join("–"));
    if (!lessonFocus.length && captions.has(focused)) focusedObjects.push(captions.get(focused));
    description.hidden=!focusedObjects.length;
    const text=pointNames(focusedObjects.join(" · "));
    if (description.textContent!==text) description.textContent=text;

    dots.sort((a,b)=>Number(!!b.foot)-Number(!!a.foot));
    for (const {point:[x,y],draggable,foot,hidden} of [...dots].reverse()){
      if (draggable) {
        ctx.beginPath();ctx.arc(x,y,11,0,2*Math.PI);ctx.fillStyle="#f2aa394d";ctx.fill();
      }
      ctx.beginPath();ctx.arc(x,y,draggable?6:foot?5:hidden?3.1:3.6,0,2*Math.PI);
      ctx.fillStyle=draggable?"#bd6600":foot||hidden?"#fff":"#17554f";ctx.fill();
      ctx.strokeStyle=foot?"#aa440d":hidden&&!draggable?"#71919b":"white";ctx.lineWidth=foot?2.1:1.5;ctx.stroke();
    }
    drawLabels(dots.map(dot=>({...dot,name:pointNames(dot.name)})).concat(tags),segments,w,h);
  }

  const assign=(key,value)=>{
    const {box,range,low,high}=controls.get(key);
    if(!Number.isFinite(value)){box.value=params[key];return;}
    const n=Math.max(low,Math.min(high,value));
    box.value=Number(n.toPrecision(8));box.title=String(n);range.value=n;params[key]=n;
  };
  const set=(key,value)=>{assign(key,value);update(true);};
  by("title").textContent=spec.title||"空间几何构造";
  if(parent!==window)by("title").hidden=true;
  for(const [key,{label,min,max}] of Object.entries(spec.controls??{})) {
    const row=document.createElement("label"),range=document.createElement("input"),box=document.createElement("input");
    row.append(label,range,box);
    range.type="range";box.type="number";
    for(const elem of [range,box]){elem.min=min;elem.max=max;elem.step="any";elem.value=params[key];}
    range.setAttribute("aria-label",label+" 滑杆");box.setAttribute("aria-label",label);
    box.onfocus=()=>{box.value=params[key];};
    box.onblur=()=>{box.value=Number(params[key].toPrecision(8));};
    range.oninput=()=>set(key,range.valueAsNumber);box.onchange=()=>set(key,box.valueAsNumber);
    controls.set(key,{range,box,low:min,high:max});by("params").append(row);
  }
  function handleAt(e){
    const box=canvas.getBoundingClientRect(),x=e.clientX-box.left,y=e.clientY-box.top;
    return hit.map(h=>({...h,d:Math.hypot(h.x-x,h.y-y)})).filter(h=>h.d<18)
      .sort((a,b)=>a.d-b.d||Number(a.hidden)-Number(b.hidden))[0];
  }
  canvas.onpointerdown=e=>{
    if(!model || e.button!==0 || drag)return;
    const handle=handleAt(e);
    drag={id:e.pointerId,handle,x:e.clientX,y:e.clientY,yaw,pitch};
    if(handle) {
      const {key,name}=handle, {low,high}=controls.get(key);
      const fixed=project;
      drag.project=fixed;
      drag.track=spatialTrack(low,high,params[key],value=>
        fixed(solveSpatial(spec,{...params,[key]:value}).points[name]));
      if(!drag.track){
        drag=null;by("error").textContent="此视角下没有可辨的移动路径。请旋转视图或调整参数。";
        return;
      }
      by("error").textContent="";
      if(parent!==window)parent.postMessage({type:"learning:user-control"},"*");
    }
    canvas.dataset.gesture=handle?"point":"rotate";
    canvas.setPointerCapture(e.pointerId);render();
  };
  canvas.onpointermove=e=>{
    if(!drag){canvas.dataset.gesture=handleAt(e)?"point":"rotate";return;}
    if(drag.id!==e.pointerId)return;
    const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
    if(!drag.handle){
      yaw=drag.yaw+dx*.009;pitch=Math.max(-1.4,Math.min(1.4,drag.pitch-dy*.009));
      by("error").textContent="";render();return;
    }
    const {key}=drag.handle, next=drag.track.seek(dx,dy);
    if(next!==params[key])set(key,next);
  };
  canvas.onpointerup=canvas.onpointercancel=canvas.onlostpointercapture=e=>{
    if(drag?.id!==e.pointerId)return;
    drag=null;render();reportState();
  };
  canvas.onkeydown=e=>{
    if(!model||drag)return;
    const arrows={ArrowLeft:[-.08,0],ArrowRight:[.08,0],ArrowUp:[0,.08],ArrowDown:[0,-.08]};
    if(e.key==="Home"){yaw=home.yaw;pitch=home.pitch;zoom=1;}
    else if(Object.hasOwn(arrows,e.key)){
      const [dx,dy]=arrows[e.key];yaw+=dx;pitch=Math.max(-1.4,Math.min(1.4,pitch+dy));
    }else return;
    e.preventDefault();by("error").textContent="";render();reportState();
  };
  by("larger").onclick=()=>{zoom=Math.min(2.3,zoom*1.15);update(true);};
  by("smaller").onclick=()=>{zoom=Math.max(.5,zoom/1.15);update(true);};
  by("aux").onchange=()=>update(true);
  by("reset").onclick=()=>{
    drag=null;
    for(const [key,value] of Object.entries(original)){params[key]=value;const control=controls.get(key);control.box.value=value;control.range.value=value;}
    yaw=home.yaw;pitch=home.pitch;zoom=1;focused=initialFocus;lessonFocus=[];by("aux").checked=true;update(true);
  };
  addEventListener("message",e=>{
    if(e.source!==parent)return;
    if(e.data?.type==="learning:cue" && Array.isArray(e.data.actions)){
      const allowed=(model?e.data.actions:[]).slice(0,6).filter(action=>
        action?.kind==="edge" && Number.isInteger(action.index) && model.edges[action.index] ||
        action?.kind==="face" && Number.isInteger(action.index) && model.faces[action.index] ||
        action?.kind==="measure" && model.values.some(value=>value.key===action.key));
      lessonFocus=allowed;
      focused=allowed.find(action=>action.kind==="measure")?.key ?? null;
      for (const button of by("measurements").querySelectorAll("button"))
        button.setAttribute("aria-pressed",String(button.dataset.focus===focused));
      render();
      reportState();
      parent.postMessage({type:"learning:cue-result",ticket:e.data.ticket,applied:!e.data.actions.length || !!allowed.length},"*");
      return;
    }
    if(e.data?.type!=="learning:init")return;
    const camera=e.data.camera;
    if(model&&camera?.kind==="spatial"&&[camera.yaw,camera.pitch,camera.zoom].every(Number.isFinite)){
      yaw=camera.yaw;pitch=Math.max(-1.4,Math.min(1.4,camera.pitch));zoom=Math.max(.5,Math.min(2.3,camera.zoom));
      by("aux").checked=camera.aux!==false;
      focused=model.values.some(item=>item.key===camera.focused)?camera.focused:null;
      lessonFocus=Array.isArray(camera.lessonFocus)?camera.lessonFocus.slice(0,6).filter(action=>
        action?.kind==="edge" && Number.isInteger(action.index) && model.edges[action.index] ||
        action?.kind==="face" && Number.isInteger(action.index) && model.faces[action.index] ||
        action?.kind==="measure" && model.values.some(value=>value.key===action.key)): [];
    }
    drag=null;
    for(const key of controls.keys())if(Number.isFinite(e.data.values?.[key]))assign(key,e.data.values[key]);
    update();
  });
  update();
  new ResizeObserver(render).observe(canvas);
}

export function renderSpatial(parameters,inputs) {
  const draggable=Object.keys(solveSpatial(inputs,parameters).drag).length>0;
  const config=JSON.stringify([inputs,parameters]).replaceAll("<","\\u003c");
  return `<!doctype html><html lang="zh-CN" data-paper-canvas><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<style>
:root{font:14px/1.5 system-ui,sans-serif;color:#203a3b;background:white}
*{box-sizing:border-box}
body,figure{margin:0}
canvas[data-gesture=point]{cursor:move}
canvas:focus-visible{outline:2px solid #00786a;outline-offset:-3px}
main{max-width:960px;margin:auto;padding:10px}
h1{font-size:1.06rem;margin:0 0 8px}
figure{overflow:hidden;border:1px solid #dce6e4;border-radius:14px;background:radial-gradient(#d5e2df99 .8px,transparent .9px) 0 0 / 20px 20px #fff}
canvas{display:block;width:100%;height:clamp(265px,54vw,490px);touch-action:none;cursor:grab}
canvas:active{cursor:grabbing}
figcaption{display:flex;flex-wrap:wrap;align-items:center;gap:6px;padding:8px 10px;color:#48615c;background:#f5f9f8;font-size:12px}
figcaption span{flex:1 1 100px;line-height:1.5}
#focus-description{padding:8px 12px;color:#7e390e;background:#fff6e9;border-top:1px solid #f3dfc3;font-size:12px;font-weight:550;overflow-wrap:anywhere;font-variant-numeric:tabular-nums}
button,input{font:inherit}
button,input[type=number]{border:1px solid #d0ddda;border-radius:8px;background:white;color:#1d504b;padding:4px 8px;min-height:30px}
button{cursor:pointer}
button:not(:disabled):hover{border-color:#8ebcb6;background:#e7f5f0}
button:disabled{opacity:.5;cursor:default}
#smaller,#larger{width:30px;font-size:16px;line-height:1}
#measurements{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(126px,100%),1fr));gap:6px;margin:9px 0}
#measurements button{display:grid;gap:2px;padding:8px 11px;text-align:left;overflow-wrap:anywhere;border:1px solid #dce6e4;border-radius:10px}
#measurements button:only-child{display:flex;align-items:center;justify-content:space-between;gap:8px}
#measurements button[aria-pressed=true]{background:#ecf7f4;border-color:#abd0c8;color:#005a52}
figcaption label{white-space:nowrap}
figcaption input{accent-color:#00786a;margin-inline:0}
small{color:#416260;font-size:12px}
b{font:650 1.14rem system-ui,sans-serif;font-variant-numeric:tabular-nums}
#params{display:flex;gap:8px;flex-wrap:wrap}
label{display:flex;align-items:center;gap:5px;font-size:12px}
#params label{min-width:0;overflow-wrap:anywhere}
label input[type=range]{width:104px;min-width:36px;accent-color:#00786a}
label input[type=number]{width:105px;font-variant-numeric:tabular-nums}
#error{color:#8f492f}
#error:empty{display:none}
@media(max-width:420px){figcaption span{flex-basis:100%}figcaption label{margin-right:auto}}
</style><main><h1 id="title"></h1><figure><canvas id="spatial" tabindex="0" aria-keyshortcuts="ArrowLeft ArrowRight ArrowUp ArrowDown Home" aria-label="${draggable?"可旋转、可拖点的空间几何图":"可旋转的空间几何图"}"></canvas>
<div id="focus-description" role="status" hidden></div><figcaption><span>拖空白旋转${draggable?" · 金色点可拖动":""}</span><label><input id="aux" type="checkbox" checked>辅助线</label><button id="smaller" aria-label="缩小视图">−</button><button id="larger" aria-label="放大视图">＋</button><button id="reset">恢复题设</button></figcaption></figure>
<section id="measurements"></section><div id="params"></div><p id="error" role="status"></p></main>
<script>const readingText = (${createReadingText})();\n${spatialAngleGuide}\n${spatialCamera}\n${spatialVisibility}\n${spatialTrack}\n${scalarCompiler}\n${solveSpatial}\n(${mountSpatial})(...${config});</script></html>`;
}
