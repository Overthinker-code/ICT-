import { scalarCompiler } from "./scalar-expression.mjs";

export const spatialKind = "spatial_construction";
export const spatialDescription = "spatial_construction 通用三维约束构造。parameters 是可调数值。inputs={title,controls:{参数:{label,min,max}},points:{点名:[x,y,z] 或 {along:[点名,点名],at:数值/参数名}},drag:{点名:参数名},edges:[[点名,点名]],faces:[[点名,...]],measures:[{key,label,kind,points:[点名,...]}]}。坐标可填有限数字或表达式，例如 sqrt(3)、h/2。h 必须在 parameters 和 controls 声明，使用显式乘号 *，不填 LaTeX。参数初值仍为数值。along 是沿两点线段的有向比例，中点 at=.5。需要动态交点时用 {line:[两点],plane:[三点]} 表示直线与平面交点。向量平移用 {from:起点,vector:[向量起点,向量终点],factor:数值或参数}。类似棱台的对应点用 {from:待变的下底点,similar:[下底对应边两点,上底对应边两点]}。命名垂足用 {from:点名,ontoPlane:[三点]}，保留随参数变化的投影。翻折点用 {rotate:原点名,axis:[轴的两点],degrees:角度或参数名}，按右手方向旋转。用原题约束建系，不要把同一原题自由量写成互不关联的坐标。measure kind：distance(2点), angle(共顶点的三点角，中点名作为角的顶点)，lineLineAngle(第一条直线2点+第二条直线2点，返回锐夹角或直角，证明两条不同起点的直线垂直时使用), lineDistance(点+直线2点), linePlaneAngle(直线2点+平面3点), pointPlaneDistance(点+平面3点), dihedral、dihedralCos、dihedralSin(共棱2点+两半平面各1点，分别返回角度、余弦、正弦), planeAngle 或 planeAngleSin(两个平面各3点，分别返回锐夹角或二面角正弦), volume(顶点+底面3点)，frustumVolume(下底面3点+上底面对应3点，锥台两底相似且平行)。faces 支持辅助半平面，edges 可补充所求线段。drag 将一个点绑定到它随之变化的参数，初始题设数值填 parameters。";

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
  const degree=180/Math.PI, clamp=n=>Math.max(-1,Math.min(1,n));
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
      const direction=sub(b,a), normal=unit(cross(sub(d,c),sub(e,c)));
      const slope=dot(direction,normal);
      if(Math.abs(slope)<1e-9)throw Error("所指定直线当前平行于平面，无法确定唯一交点。");
      p=add(a,mul(direction,dot(sub(c,a),normal)/slope));
    } else if (form && typeof form.from==="string" && Array.isArray(form.ontoPlane) && form.ontoPlane.length===3) {
      const [a,b,c]=form.ontoPlane.map(point), origin=point(form.from);
      const normal=unit(cross(sub(b,a),sub(c,a)));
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
  for (const [name,key] of Object.entries(drag))
    if (!solved.has(name)||!Object.hasOwn(controls,key)) throw Error("拖动点及对应参数须先声明。");
  for (const edge of edges)
    if (!Array.isArray(edge)||edge.length!==2||edge[0]===edge[1]||!edge.every(name=>solved.has(name))) throw Error("线段须有两个有效端点。");
  for (const face of faces) {
    if (!Array.isArray(face)||face.length<3||face.length>10||new Set(face).size!==face.length||!face.every(name=>solved.has(name))) throw Error("请按面边的顺序列出不同点。");
    const [a,b,c,...rest]=face.map(point);
    const n=unit(cross(sub(b,a),sub(c,a)), "面 "+face.join("–"));
    if(rest.some(p=>Math.abs(dot(sub(p,a),n))>1e-7*Math.max(1,size(sub(p,a))))) throw Error("所列面有不共面的点。");
  }

  const dash=[], values=[], keys=new Set();
  const arities={distance:2,angle:3,lineDistance:3,lineLineAngle:4,linePlaneAngle:5,pointPlaneDistance:4,dihedral:4,dihedralCos:4,dihedralSin:4,planeAngle:6,planeAngleSin:6,volume:4,frustumVolume:6};
  for (const value of measures) {
    if (!value||!id(value.key)||keys.has(value.key)||Object.hasOwn(controls,value.key)||!validText(value.label,50)||
        !Object.hasOwn(arities,value.kind)||value.points?.length!==arities[value.kind]||
        !Array.isArray(value.points)||!value.points.every(name=>solved.has(name))) throw Error("请按读数类型填入规定数量的已构造点。");
    const {key,label,kind}=value;keys.add(key);
    const [a,b,c,d,e,f]=value.points.map(point);let n,unitLabel="";
    if (kind==="distance") n=size(sub(a,b));
    if (kind==="angle") { n=Math.acos(clamp(dot(unit(sub(a,b)),unit(sub(c,b)))))*degree;unitLabel="°"; }
    if (kind==="lineDistance") {
      const direction=unit(sub(c,b)),foot=add(b,mul(direction,dot(sub(a,b),direction)));
      n=size(sub(a,foot));dash.push({key,segment:[a,foot]});
    }
    if (kind==="pointPlaneDistance" || kind==="volume") {
      const normal=cross(sub(c,b),sub(d,b)), direction=unit(normal);
      const signed=dot(sub(a,b),direction);
      n=kind==="volume"?Math.abs(signed)*size(normal)/6:Math.abs(signed);
      dash.push({key,segment:[a,sub(a,mul(direction,signed))]});
    }
    if (kind==="frustumVolume") {
      const first=cross(sub(b,a),sub(c,a)), second=cross(sub(e,d),sub(f,d));
      const lengthRatio=size(sub(e,d))/size(sub(b,a));
      const matching=(origin, side)=>size(sub(side,mul(origin,lengthRatio)))<=1e-7*Math.max(1,size(side));
      if (!matching(sub(b,a),sub(e,d)) || !matching(sub(c,a),sub(f,d))) throw Error("棱台上下底必须按对应顶点填写，并保持相似和平行。");
      const area1=size(first)/2, area2=size(second)/2;
      const height=Math.abs(dot(sub(d,a),unit(first)));
      n=height*(area1+Math.sqrt(area1*area2)+area2)/3;
    }
    if (kind==="lineLineAngle") { n=Math.acos(Math.abs(clamp(dot(unit(sub(b,a)),unit(sub(d,c))))))*degree;unitLabel="°"; }
    if (kind==="linePlaneAngle") { n=Math.asin(Math.abs(clamp(dot(unit(sub(b,a), "直线 "+value.points.slice(0,2).join("–")),unit(cross(sub(d,c),sub(e,c)), "平面 "+value.points.slice(2).join("–"))))))*degree;unitLabel="°"; }
    if (["dihedral","dihedralCos","dihedralSin"].includes(kind)) {
      const axis=unit(sub(b,a)), reject=p=>unit(sub(sub(p,a),mul(axis,dot(sub(p,a),axis))));
      n=clamp(dot(reject(c),reject(d)));
      if(kind==="dihedral"){n=Math.acos(n)*degree;unitLabel="°";}
      if(kind==="dihedralSin")n=Math.sqrt(Math.max(0,1-n*n));
    }
    if (kind==="planeAngle" || kind==="planeAngleSin") {
      const cosine=Math.abs(clamp(dot(unit(cross(sub(b,a),sub(c,a))),unit(cross(sub(e,d),sub(f,d))))));
      n=kind==="planeAngle"?Math.acos(cosine)*degree:Math.sqrt(1-cosine*cosine);
      if(kind==="planeAngle")unitLabel="°";
    }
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
  let model, yaw=.60, pitch=.48, zoom=1, drag=null, hit=[], project, focused=null, lessonFocus=[];
  const fmt=n=>Number(n.toFixed(5));
  function reportState() {
    if(parent===window)return;
    parent.postMessage({type:"learning:config",values:{...params},
      camera:{kind:"spatial",yaw,pitch,zoom,aux:by("aux").checked,focused,lessonFocus},
      measurements:Object.fromEntries(model.values.map(({key,value})=>[key,value]))},"*");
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
        name.textContent=label;number.textContent=fmt(value)+unit;number.dataset.measure=key;
        box.dataset.focus=key;box.setAttribute("aria-pressed",String(key===focused));box.onclick=()=>focus(key);
        box.append(name,number);return box;
      }));
      if(report)reportState();
    } catch(error) {by("error").textContent=error.message;}
  }
  const frame=Object.values(solveSpatial(spec,params).points);
  const center=[0,1,2].map(i=>(Math.max(...frame.map(p=>p[i]))+Math.min(...frame.map(p=>p[i])))/2);
  const reach=Math.max(.25,...frame.map(p=>Math.hypot(...p.map((v,i)=>v-center[i]))))*1.22;
  function render() {
    const w=canvas.clientWidth,h=canvas.clientHeight,dpr=Math.min(2,devicePixelRatio||1);
    if (!w||!h) return;
    const cw=Math.round(w*dpr),ch=Math.round(h*dpr);
    if(canvas.width!==cw||canvas.height!==ch){canvas.width=cw;canvas.height=ch;}
    ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,w,h);hit=[];
    const scale=Math.min(w,h)*.49*zoom/reach,cy=Math.cos(yaw),sy=Math.sin(yaw),cp=Math.cos(pitch),sp=Math.sin(pitch);
    project=([a,b,c])=>{
      const x=a-center[0], y=b-center[1], z=c-center[2], near=sy*x+cy*y;
      return [w*.5+scale*(cy*x-sy*y),h*.53+scale*(sp*near-cp*z),cp*near+sp*z];
    };
    const points=Object.fromEntries(Object.entries(model.points).map(([key,v])=>[key,project(v)]));
    function line(path,stroke,fill,dashed=false,weight=1.65) {
      if(!path.length)return;ctx.beginPath();ctx.moveTo(path[0][0],path[0][1]);
      for(const p of path.slice(1))ctx.lineTo(p[0],p[1]);
      if(fill){ctx.closePath();ctx.fillStyle=fill;ctx.fill();}
      ctx.strokeStyle=stroke;ctx.lineWidth=dashed?1.75:weight;ctx.setLineDash(dashed?[5,4]:[]);ctx.stroke();ctx.setLineDash([]);
    }
    const faces=model.faces.map((names,i)=>({p:names.map(n=>points[n]),i}));
    faces.sort((a,b)=>a.p.reduce((s,p)=>s+p[2],0)/a.p.length-b.p.reduce((s,p)=>s+p[2],0)/b.p.length);
    for(const {p,i} of faces)line(p,"#91aca787",i%2===0?"#7cc1ae30":"#7ba6d22a");
    for(const names of model.edges)line(names.map(n=>points[n]),"#537b6e");
    const selectedMeasures=new Set([focused,...lessonFocus.filter(action=>action.kind==="measure").map(action=>action.key)].filter(Boolean));
    for(const action of lessonFocus) {
      if(action.kind==="face") line(model.faces[action.index].map(n=>points[n]),"#297c91","#61b8cd30",false,2.75);
    }
    for(const action of lessonFocus) {
      if(action.kind==="edge") line(model.edges[action.index].map(n=>points[n]),"#aa651f",null,false,3.6);
    }
    for(const selection of model.values.filter(value=>selectedMeasures.has(value.key))){
      const p=selection.points.map(n=>points[n]);
      const layers={lineLineAngle:[p.slice(0,2),p.slice(2)],linePlaneAngle:[p.slice(0,2),p.slice(2)],pointPlaneDistance:[p.slice(1)],volume:[p.slice(1)],frustumVolume:[p.slice(0,3),p.slice(3)],
        dihedral:[[p[0],p[1],p[2]],[p[0],p[1],p[3]]],dihedralCos:[[p[0],p[1],p[2]],[p[0],p[1],p[3]]],dihedralSin:[[p[0],p[1],p[2]],[p[0],p[1],p[3]]],planeAngle:[p.slice(0,3),p.slice(3)],planeAngleSin:[p.slice(0,3),p.slice(3)]}[selection.kind]??[p];
      for(const [i,layer] of layers.entries())line(layer,i?"#297c91":"#a36220",layer.length>2?(i?"#8adaf040":"#ffce6744"):null);
    }
    for(const {key,segment} of model.dash) {
      const selected=selectedMeasures.has(key);
      if(selected || (by("aux").checked && !selectedMeasures.size && !lessonFocus.length)) {
        const [origin,foot]=segment.map(project);
        line([origin,foot],"#a86b2e",null,true);
        if(selected && model.values.some(value=>value.key===key && value.kind==="pointPlaneDistance")) {
          const [x,y]=foot;
          ctx.beginPath();ctx.arc(x,y,5.7,0,2*Math.PI);ctx.fillStyle="#f9db9e";ctx.fill();
          ctx.strokeStyle="#805c2f";ctx.lineWidth=1.8;ctx.stroke();
          ctx.font="600 12px system-ui";ctx.strokeStyle="#ffffff";ctx.lineWidth=4;
          ctx.strokeText("垂足",x+9,y+16);ctx.fillText("垂足",x+9,y+16);
        }
      }
    }
    canvas.dataset.focus=lessonFocus.map(action=>action.kind+":"+(action.key??action.index)).join(" ");
    const description = by("focus-description");
    const focusedObjects=lessonFocus.map(action=>action.kind==="measure"
      ?model.values.find(value=>value.key===action.key)?.label
      :(action.kind==="face"?"平面 ":"线段 ")+(action.kind==="face"?model.faces:model.edges)[action.index].join("–"));
    description.hidden=!focusedObjects.length;
    description.textContent=focusedObjects.join(" · ");
    for(const [name,[x,y]] of Object.entries(points)){
      const k=model.drag[name],color=k?"#b26d2a":"#35665a";
      if (k) {ctx.beginPath();ctx.arc(x,y,9,0,2*Math.PI);ctx.fillStyle="#f9cf6d44";ctx.fill();hit.push({name,key:k,x,y});}
      ctx.beginPath();ctx.arc(x,y,k?4.7:3.2,0,2*Math.PI);ctx.fillStyle=color;ctx.fill();
      ctx.font="italic 700 14px Georgia";ctx.strokeStyle="#ffffff";ctx.lineWidth=3;
      ctx.strokeText(name,x+6,y-7);ctx.fillText(name,x+6,y-7);
    }
  }
  const set=(key,value,report=true)=>{
    const {box,range,low,high}=controls.get(key);
    if(!Number.isFinite(value)){box.value=params[key];return;}
    const n=Math.max(low,Math.min(high,value));
    box.value=n;range.value=n;params[key]=n;update(report);
  };
  by("title").textContent=spec.title||"空间几何构造";
  if(parent!==window)by("title").hidden=true;
  for(const [key,{label,min,max}] of Object.entries(spec.controls??{})) {
    const row=document.createElement("label"),range=document.createElement("input"),box=document.createElement("input");
    row.append(label,range,box);
    range.type="range";box.type="number";
    for(const elem of [range,box]){elem.min=min;elem.max=max;elem.step="any";elem.value=params[key];}
    range.setAttribute("aria-label",label+" 滑杆");box.setAttribute("aria-label",label);
    range.oninput=()=>set(key,range.valueAsNumber);box.onchange=()=>set(key,box.valueAsNumber);
    controls.set(key,{range,box,low:min,high:max});by("params").append(row);
  }
  canvas.onpointerdown=e=>{
    const box=canvas.getBoundingClientRect(),x=e.clientX-box.left,y=e.clientY-box.top;
    const h=hit.find(p=>Math.hypot(p.x-x,p.y-y)<17);
    drag={handle:h,x:e.clientX,y:e.clientY};canvas.setPointerCapture(e.pointerId);
  };
  canvas.onpointermove=e=>{
    if(!drag||!canvas.hasPointerCapture(e.pointerId))return;
    const dx=e.clientX-drag.x,dy=e.clientY-drag.y;drag.x=e.clientX;drag.y=e.clientY;
    if(!drag.handle){yaw+=dx*.009;pitch=Math.max(-1.4,Math.min(1.4,pitch-dy*.009));render();return;}
    const {key,name}=drag.handle, p=params[key], r=controls.get(key);
    const step=Math.max(.00001,(r.high-r.low)*.0001)*(p>=r.high?-1:1);
    try {
      const now=project(model.points[name]),next=project(solveSpatial(spec,{...params,[key]:Math.max(r.low,Math.min(r.high,p+step))}).points[name]);
      const gx=(next[0]-now[0])/step,gy=(next[1]-now[1])/step;
      if(gx*gx+gy*gy>.001)set(key,p+(dx*gx+dy*gy)/(gx*gx+gy*gy));
    } catch {}
  };
  canvas.onlostpointercapture=()=>{drag=null;update(true);};
  by("larger").onclick=()=>{zoom=Math.min(2.3,zoom*1.15);update(true);};
  by("smaller").onclick=()=>{zoom=Math.max(.5,zoom/1.15);update(true);};
  by("aux").onchange=()=>update(true);
  by("reset").onclick=()=>{
    for(const [key,value] of Object.entries(original)){params[key]=value;const control=controls.get(key);control.box.value=value;control.range.value=value;}
    yaw=.60;pitch=.48;zoom=1;focused=null;lessonFocus=[];by("aux").checked=true;update(true);
  };
  addEventListener("message",e=>{
    if(e.source!==parent)return;
    if(e.data?.type==="learning:cue" && Array.isArray(e.data.actions)){
      const allowed=e.data.actions.slice(0,6).filter(action=>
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
    if(camera?.kind==="spatial"&&[camera.yaw,camera.pitch,camera.zoom].every(Number.isFinite)){
      yaw=camera.yaw;pitch=Math.max(-1.4,Math.min(1.4,camera.pitch));zoom=Math.max(.5,Math.min(2.3,camera.zoom));
      by("aux").checked=camera.aux!==false;
      focused=model.values.some(item=>item.key===camera.focused)?camera.focused:null;
      lessonFocus=Array.isArray(camera.lessonFocus)?camera.lessonFocus.slice(0,6).filter(action=>
        action?.kind==="edge" && Number.isInteger(action.index) && model.edges[action.index] ||
        action?.kind==="face" && Number.isInteger(action.index) && model.faces[action.index] ||
        action?.kind==="measure" && model.values.some(value=>value.key===action.key)): [];
    }
    for(const key of controls.keys())if(Number.isFinite(e.data.values?.[key]))set(key,e.data.values[key],false);
    update();
  });
  update();
  new ResizeObserver(render).observe(canvas);
}

export function renderSpatial(parameters,inputs) {
  const config=JSON.stringify([inputs,parameters]).replaceAll("<","\\u003c");
  return `<!doctype html><html lang="zh-CN" data-paper-canvas><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<style>
:root{font:14px/1.45 system-ui;color:#25453c;background:#fff}*{box-sizing:border-box}body{margin:0}main{max-width:960px;margin:auto;padding:10px}h1{font-size:1.06rem;margin:0 0 8px}figure{margin:0;overflow:hidden;border:1px solid #dce5e1;border-radius:10px;background:radial-gradient(#cbd8d289 1px,transparent 1px) 0 0 / 18px 18px #fff;box-shadow:0 3px 12px #1d362207}canvas{display:block;width:100%;height:clamp(290px,52vw,530px);touch-action:none;cursor:grab}figcaption{padding:7px 9px;display:flex;gap:6px;align-items:center;color:#3d5650;background:#f7f9f8;font-size:.8rem}figcaption span{flex:1}#focus-description{padding:7px 10px;color:#805329;background:#fff7ed;border-top:1px solid #e5ded5;font-size:.79rem}button,input{font:inherit}button,input[type=number]{border:1px solid #a6c0b0;border-radius:5px;background:#f8fbf6;color:#245446;padding:4px 7px}button{cursor:pointer}#measurements{display:grid;grid-template-columns:repeat(auto-fit,minmax(110px,1fr));gap:1px;background:#d6e1d7;margin:10px 0}#measurements button{display:grid;gap:4px;padding:7px;border:0;border-radius:0;text-align:left;background:#fff}#measurements button[aria-pressed=true]{background:#dbece1;box-shadow:inset 0 -2px #4c8b70}figcaption label{white-space:nowrap}figcaption input{accent-color:#5a9a83}small{color:#577367;font-size:.74rem}b{font:650 1.15rem system-ui,sans-serif;font-variant-numeric:tabular-nums}#params{display:flex;gap:8px;flex-wrap:wrap}label{display:flex;align-items:center;gap:5px;font-size:.8rem}label input[type=range]{width:104px;accent-color:#3b846d}label input[type=number]{width:74px}#error{color:#8f492f}
</style><main><h1 id="title"></h1><figure><canvas id="spatial" aria-label="可旋转、可拖点的空间几何图"></canvas>
<div id="focus-description" role="status" hidden></div><figcaption><span>拖空白处旋转 · 金色点可拖动</span><label><input id="aux" type="checkbox" checked>辅助线</label><button id="smaller" aria-label="缩小视图">−</button><button id="larger" aria-label="放大视图">＋</button><button id="reset">恢复题设</button></figcaption></figure>
<section id="measurements"></section><div id="params"></div><p id="error" role="status"></p></main>
<script>${scalarCompiler}\n${solveSpatial}\n(${mountSpatial})(...${config});</script></html>`;
}
