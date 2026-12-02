import { readFileSync } from "node:fs";
import { formatNumber } from "./format.mjs";
import { models } from "./models.mjs";

const solvers = readFileSync(new URL("./models.mjs", import.meta.url), "utf8").replace(/^export /gm, "");

function mount({type, parameters, points}) {
  const inputValues = new Map();
  function showParameter(input, value) {
    inputValues.set(input, { text: formatNumber(value), value });
    input.value = formatNumber(value);
  }
  const model = models[type];
  const byId = id => document.getElementById(id);
  const inputs = byId("parameters");
  const time = byId("time");
  const selector = byId("metric");
  const svg = byId("chart");
  const ns = "http://www.w3.org/2000/svg";
  const start = type === "induction" ? -1.2 : 0;
  let solution, sweep, samples, frame = start, tick, previous, sceneParameters;
  const steps = 240;
  const allowedSize = n => Number.isInteger(n) && n >= 12 && n <= 22;
  const format = n => n == null ? "—" : formatNumber(n);

  function element(tag, attributes, label, target = svg) {
    const node = document.createElementNS(ns, tag);
    for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
    if (label) node.textContent = label;
    target.append(node);
  }

  function plot(series, markers, caption, equal = false) {
    const coords = [...series.flatMap(line => line.points), ...markers.map(p => p.point)];
    if (!coords.length) return;
    let left = Math.min(...coords.map(p => p[0])), bottom = Math.min(...coords.map(p => p[1]));
    let width = Math.max(...coords.map(p => p[0]))-left, height = Math.max(...coords.map(p => p[1]))-bottom;
    if (!width) { width = Math.max(1,Math.abs(left)*0.1); left -= width/2; }
    if (!height) { height = Math.max(1,Math.abs(bottom)*0.1); bottom -= height/2; }
    if (equal) {
      const scale = Math.max(width/294,height/139);
      left -= (294*scale-width)/2;
      bottom -= (139*scale-height)/2;
      width = 294*scale;
      height = 139*scale;
    }
    const project = ([x,y]) => [66+294*(x-left)/width, 163-139*(y-bottom)/height];
    const tick = (x,y,value,anchor) =>
      element("text",{x,y,"text-anchor":anchor,fill:"#38535e","font-size":11},format(value));
    for (let i=0;i<=4;i++) {
      const fraction=i/4;
      const x=66+294*fraction, y=163-139*fraction;
      element("path",{d:`M${x} 24V163 M66 ${y}H360`,fill:"none",stroke:"#dee8ec"});
      tick(x,180,left+width*fraction,"middle");
      tick(59,y+4,bottom+height*fraction,"end");
    }
    element("path",{d:"M66 24V163H360",fill:"none",stroke:"#78909c"});
    if (left<0 && left+width>0) {
      const [x]=project([0,0]);
      element("line",{x1:x,x2:x,y1:24,y2:163,stroke:"#8ca4af","stroke-dasharray":"4 4"});
    }
    if (bottom<0 && bottom+height>0) {
      const [,y]=project([0,0]);
      element("line",{x1:66,x2:360,y1:y,y2:y,stroke:"#8ca4af","stroke-dasharray":"4 4"});
    }
    for (const line of series) element("polyline",{
      points:line.points.map(p=>project(p).join(",")).join(" "),fill:"none",stroke:line.color,
      "stroke-width":2,"stroke-dasharray":line.dash || "",
    });
    for (const {point,color} of markers) {
      const [cx,cy]=project(point);
      element("circle",{cx,cy,r:5,fill:color,stroke:"white","stroke-width":2});
    }
    element("text",{x:16,y:203,fill:"#244553","font-size":12},caption);
  }

  function drawPiston(current, displacement) {
    const target=byId("apparatus");
    target.replaceChildren();
    const pistonX=106+45*Math.tanh(current.relativeVolume/50);
    const label=(x,y,text)=>element("text",{x,y,fill:"#244553","font-size":13},text,target);
    element("rect",{x:26,y:30,width:pistonX-26,height:48,fill:"#d3edf7"},null,target);
    element("path",{d:"M161 30H26V78H161",fill:"none",stroke:"#244553","stroke-width":2},null,target);
    element("line",{x1:106,x2:106,y1:32,y2:76,stroke:"#78909c","stroke-dasharray":"4 4"},null,target);
    element("rect",{x:pistonX-3,y:29,width:7,height:50,fill:"#126e99"},null,target);
    element("line",{x1:pistonX+4,x2:pistonX+20,y1:54,y2:54,stroke:"#126e99","stroke-width":3},null,target);
    label(26,19,"气缸（虚线为平衡位置）");
    label(186,33,"位移 "+format(displacement)+" cm");
    label(186,55,"压强 "+format(current.pressure/1000)+" kPa");
    label(186,77,"回复力 "+format(current.force)+" N");
  }

  function drawCircuit(closed, total) {
    byId("switch").textContent=closed?"断开开关":"闭合开关";
    element("path",{d:"M35 140H340 M35 140V105 M35 87V45H70 M100 45H340 M135 45V85 M135 105V140 M225 45V85 M225 105V140 M320 45V80 M320 110V140 M27 87H43 M21 105H49 M70 45L100 "+(closed?"45":"29"),fill:"none",stroke:"#174962","stroke-width":2});
    for (const x of [135,225]) element("rect",{x:x-10,y:85,width:20,height:20,fill:"none",stroke:"#174962"});
    element("circle",{cx:320,cy:95,r:15,fill:"none",stroke:"#174962"});
    for (const [x,y,label] of [[22,170,"电源"],[67,23,"开关"],[113,170,"支路一"],[203,170,"支路二"],[315,99,"V"]])
      element("text",{x,y,fill:"#244553","font-size":13},label);
    element("text",{x:35,y:199,fill:closed?"#126e99":"#244553","font-size":13},
      (closed?"开关闭合":"开关断开")+" · 总电流 "+format(total)+" A");
  }

  function sample(t) {
    if (t >= 0 || type !== "induction") return solution.at(t);
    const {vp,vq,height} = sceneParameters;
    return {...solution.at(0), x:vp*t, qx:vq*t, y:height, qy:height,
      vx:vp, qvx:vq, flux:null, current:null, emf:null, force:null, heat:0};
  }

  function drawSpring(current, blue, orange) {
    const launch = solution.events.find(event => event.label === "离台")?.t;
    const compression = sceneParameters.compression;
    const onTable = launch === undefined || frame < launch;
    const phase = launch === undefined ? "未压缩 · 滑块静止"
      : onTable ? "台上 · 弹簧释放" : frame < solution.end ? "离台 · 平抛" : "落地";
    const label = (x,y,text,fill="#244553") =>
      element("text",{x,y,fill,"font-size":12},text);
    const remaining = onTable ? Math.max(0,-current.x) : 0;
    const block = compression ? 121-48*remaining/compression : 121;
    const spring = Array.from({length:17},(_,i)=>
      [30+(block-40)*i/16, 48+(i===0||i===16?0:i%2?5:-5)]);
    element("path",{d:"M30 37V62H132",fill:"none",stroke:"#8ca4af","stroke-width":2});
    element("polyline",{points:spring.map(point=>point.join(",")).join(" "),fill:"none",stroke:orange,"stroke-width":2});
    if (onTable) element("rect",{x:block-10,y:41,width:20,height:14,rx:2,fill:orange});
    label(30,25,"弹簧与滑块（局部放大）");
    label(148,43,phase,onTable?orange:blue);
    label(148,61,"剩余压缩 "+format(remaining)+" m");

    const last = samples.at(-1);
    const distance = Math.max(compression+last.x,0.01);
    const height = sceneParameters.height;
    const project = point => [
      40+292*(point.x+compression)/distance,
      171-79*(height ? point.y/height : 0),
    ];
    const [edgeX,edgeY] = project({x:0,y:height});
    const [startX] = project({x:-compression,y:height});
    element("path",{d:"M28 175H348 M"+(startX-9)+" "+(edgeY+5)+"H"+edgeX+"V175",
      fill:"none",stroke:"#8ca4af","stroke-width":2});
    if (launch !== undefined) {
      element("line",{x1:startX,y1:edgeY,x2:edgeX,y2:edgeY,stroke:orange,"stroke-width":3});
      const flight = Array.from({length:81},(_,i)=>sample(launch+(solution.end-launch)*i/80));
      element("polyline",{points:flight.map(point=>project(point).join(",")).join(" "),
        fill:"none",stroke:blue,"stroke-width":2});
    }
    const [cx,cy] = project(current);
    element("rect",{x:cx-5,y:cy-5,width:10,height:10,rx:2,fill:onTable?orange:blue});
    label(30,202,"台上释放",orange);
    label(116,202,"离台平抛",blue);
    label(202,202,"轨迹（横纵轴分别缩放）");
  }

  function makeSweep() {
    if (type === "circuit") {
      const initial = sceneParameters.closed;
      const states = [initial, 1-initial].map(closed =>
        ({ closed, ...model.solve({...sceneParameters,closed}).at(0) }));
      return {label:"开关演示进度", initial:0, step:0.5, at(progress) {
        const state = states[progress >= 0.5 ? 1 : 0];
        return {reading:state, text:state.closed?"闭合":"断开"};
      }};
    }
    if (type === "polarization") {
      return {label:"检偏器夹角", initial:sceneParameters.angle/360, at(progress) {
        const angle = 360*progress;
        const transmitted = solution.intensityAt(angle);
        return {reading:{...solution.at(0), transmitted}, point:[angle,transmitted], text:format(angle)+"°"};
      }};
    }
    if (type === "double_slit" || type === "piston") {
      const line = solution.lines[0];
      const low = line[0][0], high = line.at(-1)[0];
      const piston = type === "piston";
      return {label:piston?"活塞位移":"屏上扫描位置",
        initial:((piston?sceneParameters.displacement:0)-low)/(high-low), at(progress) {
          const x = low+(high-low)*progress;
          const reading = piston ? solution.atDisplacement(x) : solution.at(0);
          const value = piston ? reading.force : solution.intensityAt(x);
          return {reading, point:[x,value], text:piston ? format(x)+" cm"
            : format(x)+" mm · 相对光强 "+format(value)};
        }};
    }
  }

  function draw() {
    if (!solution) return;
    svg.replaceChildren();
    time.value = frame;
    const scan = sweep?.at(frame);
    const current = scan?.reading ?? sample(frame);
    byId("clock").textContent = scan?.text ?? (solution.timeLabel ? format(frame) : format(frame)+" s");
    byId("readings").replaceChildren(...Object.entries(model.metrics).map(([key,{label,unit}])=>{
      const item = document.createElement("li");
      item.textContent = label+" "+format(current[key])+(current[key]==null || !unit ? "" : " "+unit);
      return item;
    }));
    const blue="#126e99", orange="#ba6024";
    const curve = points => ({points,color:blue});
    if (type === "circuit") return drawCircuit(current.closed,current.total);
    if (type === "piston") {
      const x=scan.point[0];
      drawPiston(current,x);
      if (byId("piston-curve").value==="pressure") {
        const pressurePoints=solution.lines[0].map(([position])=>
          [position,solution.atDisplacement(position).pressure/1000]);
        return plot([curve(pressurePoints)],[{point:[x,current.pressure/1000],color:orange}],
          "位移 / cm · 压强 / kPa");
      }
      return plot([curve(solution.lines[0]),{points:solution.lines[1],color:orange,dash:"5 4"}],
        [{point:[x,current.force],color:blue},{point:[x,current.linear],color:orange}],
        "位移 / cm · 回复力 / N（蓝实线：绝热；橙虚线：线性）");
    }
    if (type === "spring_launch" && byId("view").value === "position")
      return drawSpring(current,blue,orange);
    if (type === "induction" && byId("view").value === "apparatus") {
      const length=inputs.elements.namedItem("length").valueAsNumber;
      const field=inputs.elements.namedItem("field").valueAsNumber;
      element("path",{d:"M325 65H38V150H325",fill:"none",stroke:"#174962","stroke-width":3});
      element("text",{x:48,y:35,fill:"#244553","font-size":14},"俯视 · "+(field>0?"⊙ 磁场出纸面":field<0?"⊗ 磁场入纸面":"无磁场")+" · 向右为 +x");
      for (const [letter,x,colour] of [["P",current.x,blue],["Q",current.qx,orange]]) {
        if (x>=length) continue;
        const approach = -start*sceneParameters.vq;
        const xPixel=55+270*(x+approach)/(length+approach);
        element("line",{x1:xPixel,y1:65,x2:xPixel,y2:150,stroke:colour,"stroke-width":letter==="P"?5:3,"stroke-dasharray":letter==="Q"?"6 3":""});
        element("text",{x:xPixel+(letter==="Q"?-14:6),y:175,fill:colour},letter);
      }
      if (frame===0) {
        const approach = -start*sceneParameters.vq;
        const x = 55+270*approach/(length+approach);
        element("circle",{cx:x,cy:108,r:15,fill:"none",stroke:"#db8b21","stroke-width":3});
        element("text",{x:48,y:202,fill:"#744208","font-size":14},"碰撞！P 与 Q 的速度瞬间改变");
        return;
      }
      if (frame<0) {
        element("text",{x:48,y:202,fill:"#244553","font-size":14},"碰撞前：绝缘棒 Q 正在追上金属棒 P");
        return;
      }
      const direction=current.current>0?"顺时针":current.current<0?"逆时针":"无电流";
      element("text",{x:48,y:202,fill:"#244553","font-size":13},"电流 "+direction+(current.force?" · P 受力向左":""));
      return;
    }
    if (solution.position && byId("view").value === "position") {
      const pairs = [solution.position.slice(0,2),solution.position.slice(2)].filter(p=>p.length);
      const series=pairs.map(([x,y],i)=>({points:samples.map(s=>[s[x],s[y]]),color:i?orange:blue}));
      return plot(series,pairs.map(([x,y],i)=>({point:[current[x],current[y]],color:i?orange:blue})),type==="induction"?"轨迹 / m（蓝 P，橙 Q）":"轨迹 / m", true);
    }
    if (solution.compare) {
      const [x,y,z]=solution.compare;
      return plot([curve(samples.map(s=>[s[x],s[y]])),{points:samples.map(s=>[s[x],s[z]]),color:orange}],
        [{point:[current[x],current[y]],color:blue},{point:[current[x],current[z]],color:orange}],"P–V（蓝等温，橙绝热）");
    }
    if (solution.lines) {
      const caption = {double_slit:"屏上位置 / mm · 相对光强",polarization:"夹角 / ° · 透射光强 / (W/m²)",refraction:"入射、反射与折射光线",photoelectric:"光频率 / 10¹⁴ Hz · 最大初动能 / eV",experiment:"时间 / s · 位置 / m（橙色实测点）"};
      const lines=solution.lines.map(curve);
      if (type==="refraction") lines.push({points:[[-1,0],[1,0]],color:"#849ca7"},{points:[[0,-1],[0,1]],color:"#849ca7"});
      const markers = scan?.point ? [scan.point] : solution.points || [];
      return plot(lines,markers.map(point=>({point,color:orange})),caption[type],type==="refraction");
    }
    if (solution.profile && byId("view").value === "position")
      return plot([curve(solution.profile(frame))],[],"当前波形 · 位置 / m");
    const key=selector.value, duration=solution.end;
    return plot([curve(samples.flatMap((s,i)=>s[key]==null?[]:[[start+i*(duration-start)/steps,s[key]]]))],current[key]==null?[]:[{point:[frame,current[key]],color:orange}],model.metrics[key].label+" / "+model.metrics[key].unit+" · 时间 / s");
  }

  function stop() {
    cancelAnimationFrame(tick);
    tick = undefined;
    byId("play").textContent = "播放";
  }

  function recalculate() {
    stop();
    try {
      const next = {};
      for (const [key,{min,max}] of Object.entries(model.fields)) {
        const input=inputs.elements.namedItem(key), saved=inputValues.get(input);
        const value=saved?.text===input.value ? saved.value : input.valueAsNumber;
        if (!Number.isFinite(value) || value<min || value>max || (key==="closed" && !Number.isInteger(value)))
          throw Error("请检查参数范围和开关状态。");
        next[key]=value;
      }
      solution=model.solve(next,points);
      sceneParameters=next;
      sweep=makeSweep();
      samples=Array.from({length:steps+1},(_,i)=>sample(start+(solution.end-start)*i/steps));
      time.min=start;
      const end = sweep ? 1 : solution.end;
      frame=sweep ? sweep.initial : Math.min(frame,end);
      time.max=end;
      time.disabled=!end;
      byId("clock-label").textContent=sweep?.label ?? (solution.timeLabel || "实验时间");
      for (const id of ["play","step"]) byId(id).disabled=!end;
      byId("status").textContent=type==="induction"
        ? "0 s 为碰撞时刻。负时间段示意两棒匀速接近，碰前间距由示意时长确定。"
        : solution.timeLabel || "";
      byId("events").replaceChildren(...(solution.events||[]).flatMap(({t,label})=>{
        const makeButton=(text,value)=>{
          const button=document.createElement("button");
          button.textContent=text;
          button.onclick=()=>{stop();frame=value;draw();};
          return button;
        };
        return [makeButton(label+" "+format(t)+" s",t),...(t>start?[makeButton(t===0?"碰撞前一刻":label+"前一刻",Math.max(start,t-0.001))]:[])];
      }));
      draw();
    } catch (error) {
      solution=undefined;
      byId("status").textContent=error.message;
      for (const id of ["readings","events","chart"]) byId(id).replaceChildren();
      if (type==="piston") byId("apparatus").replaceChildren();
      time.disabled=true;
      for (const id of ["play","step"]) byId(id).disabled=true;
    }
  }

  for (const [key,{label,unit,min,max,defaultValue}] of Object.entries(model.fields)) {
    const wrapper=document.createElement("label");
    wrapper.textContent=label+(unit?" / "+unit:"");
    const input=document.createElement("input");
    Object.assign(input,{name:key,type:"number",min,max,step:key==="closed"?1:"any"});
    showParameter(input, parameters[key] ?? defaultValue);
    input.addEventListener("change", () => {
      if (solution) showParameter(input, sceneParameters[key]);
    });
    wrapper.append(input);
    inputs.append(wrapper);
  }
  const switchButton=byId("switch");
  switchButton.hidden=type!=="circuit";
  switchButton.onclick=()=>{
    const input=inputs.elements.namedItem("closed");
    showParameter(input,sweep.at(frame).reading.closed ? 0 : 1);
    recalculate();
  };
  inputs.addEventListener("submit",e=>e.preventDefault());
  inputs.addEventListener("input",recalculate);
  for (const [key,{label}] of Object.entries(model.metrics)) selector.add(new Option(label,key));
  byId("view").hidden=!["projectile","spring_launch","magnetic","induction","wave"].includes(type);
  selector.hidden=byId("view").hidden;
  if(type==="induction") {
    byId("view").add(new Option("导轨俯视图","apparatus"));
    byId("view").value="apparatus";
  }
  if(type==="piston") byId("piston-curve").onchange=draw;
  byId("view").onchange=draw;
  selector.onchange=()=>{byId("view").value="curve";draw();};
  time.oninput=()=>{stop();frame=Number(time.value);draw();};
  byId("step").onclick=()=>{if(solution){stop();frame=Math.min(sweep?1:solution.end,frame+(sweep ? sweep.step ?? 1/40 : (solution.end-start)/steps));draw();}};
  byId("reset").onclick=()=>{
    for(const [key,{defaultValue}] of Object.entries(model.fields))
      showParameter(inputs.elements.namedItem(key), parameters[key] ?? defaultValue);
    frame=start;
    recalculate();
  };
  function play(now) {
    if (now < previous) {
      tick=requestAnimationFrame(play);
      return;
    }
    const end = sweep ? 1 : solution.end;
    const next=Math.min(end,frame+(now-previous)/(sweep?4000:1000));
    const transition = type==="induction" ? 0 : type==="spring_launch"
      ? solution.events.find(event=>event.label==="离台")?.t : undefined;
    const crossing = transition !== undefined && frame<transition && next>=transition;
    frame=crossing?transition:next;
    previous=now+(crossing?450:0);
    draw();
    if (frame===end) stop();
    else tick=requestAnimationFrame(play);
  }
  byId("play").onclick=()=>{
    if (!solution || (!sweep && !solution.end)) return;
    if (tick!==undefined) return stop();
    if (frame>=(sweep?1:solution.end) || (sweep && frame===sweep.initial)) frame=start;
    previous=performance.now();
    byId("play").textContent="暂停";
    tick=requestAnimationFrame(play);
  };
  const size=byId("size");
  size.oninput=()=>{
    document.documentElement.style.fontSize=size.value+"px";
    parent.postMessage({type:"learning:config",values:{fontSize:Number(size.value)}},"*");
  };
  addEventListener("message",({source,data})=>{
    if(source===parent && data?.type==="learning:init" && allowedSize(data.values?.fontSize)){
      size.value=data.values.fontSize;
      document.documentElement.style.fontSize=size.value+"px";
    }
  });
  recalculate();
}

export function render(scene) {
  const data = JSON.stringify({type:scene.type,parameters:scene.parameters,points:scene.points}).replaceAll("<","\\u003c");
  return `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<style>
:root{font:15px system-ui,sans-serif;color:#173747;background:#f5f9fb}body{margin:0;padding:12px}h1{font-size:1.2rem;margin:0}p{margin:8px 0}form{display:grid;grid-template-columns:repeat(auto-fit,minmax(135px,1fr));gap:8px}label{display:grid;gap:3px}input,button,select{font:inherit;min-height:32px;box-sizing:border-box}input,select,button{border:1px solid #9ab2be;border-radius:5px;background:white;color:inherit}input{width:100%;padding:3px}button{padding:4px 9px;cursor:pointer}input[type=range]{accent-color:#126e99}svg{width:100%;max-height:260px;background:white;margin-top:8px}ul{display:grid;grid-template-columns:repeat(auto-fit,minmax(135px,1fr));padding-left:18px;gap:4px}nav,#events{display:flex;flex-wrap:wrap;gap:6px;margin:8px 0}#status{color:#8b3320}
</style><section><h1>${models[scene.type].title}</h1><p>${models[scene.type].assumption}</p><form id="parameters"></form>
<nav><button id="switch" hidden>切换开关</button><button id="play">播放</button><button id="step">单步</button><button id="reset">恢复题设参数</button><select aria-label="视图" id="view"><option value="position">轨迹或波形</option><option value="curve">读数曲线</option></select><select aria-label="曲线读数" id="metric"></select></nav>
<label><span id="clock-label">实验时间</span> <output id="clock"></output><input id="time" type="range" min="0" step="any" value="0"></label>
<p id="status" role="status"></p><div id="events"></div>
${scene.type==="piston" ? '<svg id="apparatus" role="img" aria-label="气缸与活塞位置" viewBox="0 0 376 92"></svg><label>曲线<select id="piston-curve"><option value="force">回复力随位移变化</option><option value="pressure">压强随位移变化</option></select></label>' : ""}
<svg id="chart" role="img" aria-label="实验示意与曲线" viewBox="0 0 376 215"></svg><ul id="readings"></ul>
<label>画布字号<input id="size" type="range" min="12" max="22" value="15"></label></section>
<script>${formatNumber.toString()}\n${solvers}\n(${mount.toString()})(${data});</script></html>`;
}
