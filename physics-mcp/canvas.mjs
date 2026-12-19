import { eventCueTime } from "../shared/canvas-lesson.mjs";
import { readFileSync } from "node:fs";
import { createScenePlayback } from "../shared/scene-playback.mjs";
import { renderCoupledSpring } from "./coupled-canvas.mjs";
import { solveMagneticGap } from "./magnetic-gap.mjs";
import { solveMagneticChannel } from "./magnetic-channel.mjs";
import { formatNumber } from "./format.mjs";
import { models } from "./models.mjs";
import { renderTrack } from "./track-view.mjs";
import { renderLanding } from "./measured_track.mjs";
import { renderCircuit } from "./circuit-view.mjs";
import { renderSpring } from "./studio/spring.mjs";
import { renderProjectile } from "./studio/projectile.mjs";
import { renderLight } from "./studio/light.mjs";
import { instruments } from "../shared/instrument-scenes.mjs";
import { renderProcess } from "./studio/processes.mjs";
import { renderRays } from "./studio/rays.mjs";
import { renderPrism } from "./studio/prism.mjs";
import { renderOscillator } from "./studio/oscillator.mjs";
import { renderApparent } from "./studio/apparent.mjs";
import { renderStress } from "./studio/stress.mjs";
import { renderIncline } from "./studio/incline.mjs";
import { renderElectrostatic } from "./studio/electrostatic.mjs";
import { magneticInstrument } from "./studio/orbit.mjs";
import { instrument, signalPlot, springWire } from "./studio/diagrams.mjs";

const solvers = readFileSync(new URL("./models.mjs", import.meta.url), "utf8")
  .replace(/^import .*\n/gm, "").replace(/^export /gm, "");

function mount({type, parameters, points, network, original}) {
  const inputValues = new Map();
  let circuitFocus=null;
  function showParameter(input, value) {
    if(input.name==="staticFriction"&&value==null){
      inputValues.delete(input);input.value="";return;
    }
    inputValues.set(input, { text: formatNumber(value), value });
    input.value = formatNumber(value);
  }
  const model = type==="circuit" && parameters.voltmeter===undefined ? {
    ...models.circuit,
    fields:Object.fromEntries(Object.entries(models.circuit.fields).filter(([key])=>key!=="voltmeter")),
    metrics:Object.fromEntries(Object.entries(models.circuit.metrics).filter(([key])=>key!=="meter")),
  } : models[type];
  const byId = id => document.getElementById(id);
  const inputs = byId("parameters");
  const time = byId("time");
  const selector = byId("metric");
  const svg = byId("chart");
  const ns = "http://www.w3.org/2000/svg";
  const stage = instrument(svg);
  const magnetic=type==="magnetic"?magneticInstrument(svg):null;

  const timeUnit = model.timeUnit || "s";
  let notifyFrame = 0;
  const doubleRod = type === "induction_same_landing";
  const gapOrbit = type === "magnetic_gap";
  const fieldTrajectory = gapOrbit || type === "field_stages" || type === "magnetic_channel";
  const apparatus = type==="faraday_half_loop" || type==="spring_friction_track";
  const horizontalSpring = type==="spring_friction_track";
  if(horizontalSpring)svg.closest("section").classList.add("spring-slide");
  let selectedEvent=null, dragOffset=0;
  const carts = type==="collision_1d";
  const syncPlot = signalPlot(byId("sync-chart"), carts || horizontalSpring);
  if(carts||horizontalSpring)svg.closest("section").classList.add("track-lab");
  let cartDrag,reportAt=0;
  const seekSimple = apparatus || type==="magnetic" || carts;
  if(seekSimple&&parent!==window)document.querySelector("section>header").hidden=true;
  const start = doubleRod ? -.22 : type === "induction" ? -1.2 : 0;
  let solution, sweep, samples, frame = doubleRod ? 0 : start, tick, previous, sceneParameters;
  let sceneHit, sceneDrag, seekRequest, restartRail = doubleRod;
  const flight = byId("flight"), playButton = byId("play");
  const isLanding = () => doubleRod && byId("view").value === "landing";
  const railPlayback = createScenePlayback(value => {
    if (isLanding()) flight.value = value;
    else frame = value;
    draw();
    if ((carts||horizontalSpring||magnetic)&&performance.now()-reportAt>=240){reportAt=performance.now();reportState();}
  }, () => {
    playButton.textContent = "重播";
    reportState();
  });
  const railMeasures = byId("rail-measures");
  const primaryReadings = doubleRod ? ["pv", "qv", "current", "heat"].map(
    key => [key, byId("rail-reading-" + key)],
  ) : [];
  const steps = 240;
  const allowedSize = n => Number.isInteger(n) && n >= 12 && n <= 22;
  const quickControls = new Map();
  const format = n => n == null ? "—" : seekSimple ? String(Number(n.toPrecision(5))) : formatNumber(n);
  const formatTime = t => doubleRod ? String(Number(t.toFixed(3))) : format(t);
  let firstSetup=true, drawPoint;

  function element(tag, attributes, label, target = svg) {
    const node = document.createElementNS(ns, tag);
    for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
    if (label) node.textContent = label;
    target.append(node);
    return node;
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
    drawPoint=project;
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

  function drawCircuit({closed,total,terminal,i1,i2,meter}) {
    byId("switch").textContent=closed?"断开开关":"闭合开关";
    showParameter(inputs.elements.namedItem("closed"),closed);
    const {voltage,sourceResistance,r1,r2,ammeter,voltmeter}=sceneParameters;
    const wire="#365460",primary=closed?"#00796d":"#788787",secondary=closed?"#336db5":"#788787";
    const label=(x,y,s,color=wire,size=12)=>element("text",{x,y,fill:color,"font-size":size,"text-anchor":"middle","font-weight":550},s);
    const path=(d,stroke=wire)=>element("path",{d,fill:"none",stroke,"stroke-width":1.9,"stroke-linecap":"round","stroke-linejoin":"round"});
    const short=n=>String(Number(n.toPrecision(5)));
    const amps=n=>n&&n<.000001?short(n*1e9)+" nA":n&&n<.001?short(n*1e6)+" μA":n&&n<.1?short(n*1000)+" mA":short(n)+" A";
    const first=voltmeter?142:163,second=voltmeter?233:310,last=voltmeter?329:second;
    if(circuitFocus==="branch")for(const x of [first,second])
      element("rect",{x:x-33,y:6,width:66,height:177,rx:9,fill:"#e2f3ef"});
    if(circuitFocus==="voltage")for(const y of [40,154])
      element("rect",{x:first-6,y:y-5,width:last-first+12,height:10,rx:5,fill:"#bee8e1"});
    if(circuitFocus==="total")element("circle",{cx:first,cy:154,r:10,fill:"#fbe3bf",stroke:"#b67826","stroke-width":1.5});
    // Long plate on the positive side. The upper and lower rails end at the last branch.
    path("M32 80V40H56 M91 40H"+last+"V154H32V91 M19 80H45 M25 91H39");
    label(12,78,"+");label(13,98,"−");
    if(sourceResistance){
      element("rect",{x:25,y:108,width:14,height:26,stroke:wire,fill:"white","stroke-width":1.8});
      label(72,125,short(sourceResistance)+" Ω",wire,11);
    }
    label(36,175,short(voltage)+" V");
    for(const x of [56,91])element("circle",{cx:x,cy:40,r:3,fill:wire});
    path("M56 40L91 "+(closed?40:26),primary);
    label(65,19,closed?"开关闭合":"开关断开",primary);
    element("rect",{x:31,y:4,width:68,height:48,fill:"transparent","data-toggle":"switch",cursor:"pointer"});
    const instrument=(x,y,name)=>{
      element("circle",{cx:x,cy:y,r:12,stroke:wire,fill:"white","stroke-width":1.7});
      label(x,y+4,name,wire,12);
    };
    for(const [x,name,r,i,color] of [[first,"R₁",r1,i1,primary],[second,"R₂",r2,i2,secondary]]){
      path("M"+x+" 40V154",color);
      for(const y of [40,154])element("circle",{cx:x,cy:y,r:3,fill:color});
      element("rect",{x:x-8,y:84,width:16,height:32,stroke:color,fill:"white","stroke-width":2});
      if(x===first && (ammeter || parameters.ammeter!==undefined))instrument(x,62,"A");
      if(i>0)path("M"+(x-4)+" 132l4 6 4 -6",color);
      label(x,20,name+" · "+short(r)+" Ω",color);
      label(x,175,amps(i),color,13);
    }
    if(voltmeter){instrument(last,98,"V");label(last,20,"电压表");label(last,175,amps(meter),wire,11);}
    element("rect",{x:9,y:186,width:358,height:27,rx:6,fill:"#eff6f5"});
    label(104,204,"支路电压 "+short(terminal)+" V");
    label(272,204,"总电流 "+String(Number(total.toPrecision(8)))+" A",primary);
  }

  function sample(t) {
    if (t < 0 && doubleRod) {
      return { ...solution.at(0), px:0,qx:t,pv:0,qv:1,emf:0,current:0,force:0,heat:0 };
    }
    if (t >= 0 || type !== "induction") return solution.at(t);
    const {vp,vq,height} = sceneParameters;
    return {...solution.at(0), x:vp*t, qx:vq*t, y:height, qy:height,
      vx:vp, qvx:vq, flux:null, current:null, emf:null, force:null, heat:0};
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
  }

  function reportState() {
    if (typeof parent === "undefined" || parent === window || !solution || notifyFrame) return;
    notifyFrame=requestAnimationFrame(()=>{
      notifyFrame=0;
      if (!solution) return;
      const reading=sweep?.at(frame)?.reading ?? sample(frame);
      const focus=horizontalSpring && solution.events.find(e=>e.t===frame && (!selectedEvent||e.label===selectedEvent));
      parent.postMessage({type:"learning:config",values:{...sceneParameters,...(type==="circuit"&&{closed:reading.closed}),fontSize:Number(byId("size").value)},
        measurements:{...reading, t:type==="circuit"?0:frame},
        ...(horizontalSpring&&{trajectory:{events:solution.events.map(e=>e.label),reason:solution.held?"弹力不足以启动。":!solution.reaches?"弹力做功不足以克服到原长前的摩擦，物块提前停下。":!solution.separates?"到达原长时速度恰为零。":reading.stopPosition===null?"摩擦为零，不存在有限停点。":""}}),
        ...(seekSimple&&{trackState:{time:frame,graph:byId("view").value,metric:selector.value,
          ...((carts||horizontalSpring||magnetic)&&{speed:byId("rail-speed").value}),
          ...(focus&&{focus:{kind:"event",label:focus.label,occurrence:0}})}})},"*");
    });
  }
  function readout(text,x,y){element("text",{x,y,fill:"#3d5652","font-size":10},text);}
  let springDeck;
  function drawApparatus(current) {
    if (type==="faraday_half_loop") {
      svg.replaceChildren();
      const field = current.field;
      element("rect",{x:32,y:103,width:312,height:86,rx:7,fill:"#eaf4f7"});
      element("path",{d:"M32 103H344",stroke:"#8aabb3","stroke-dasharray":"4 4"});
      if (Math.abs(field)>1e-12) for (const x of [52,78,104,130,156,182,208,234,260,286,312,338])
        for (const y of [117,137,157,177]) {
          if(field>0)element("circle",{cx:x,cy:y,r:1.5,fill:"#729ca9"});
          else element("path",{d:`M${x-2} ${y-2}l4 4m0 -4l-4 4`,stroke:"#729ca9","stroke-width":1});
        }
      element("path",{d:"M159 19H215 M187 19V50",stroke:"#6c8582","stroke-width":1.4,fill:"none"});
      element("path",{d:"M187 50L240 103 187 156 134 103Z",stroke:"#294c49","stroke-width":3.3,fill:"none","stroke-linejoin":"round"});
      if(current.current){
        const currentPath=current.current>0?"M152 121l16 16m0 0l-11 -3m11 3l-3 -11":"M168 137l-16 -16m0 0l11 3m-11 -3l3 11";
        element("path",{d:currentPath,stroke:"#9c5733","stroke-width":2.7,fill:"none","stroke-linecap":"round"});
      }
      if(current.force){
        const forceScale=Math.max(Math.abs(solution.at(0).force),Math.abs(solution.at(solution.end).force),Number.MIN_VALUE);
        const tip=124-Math.sign(current.force)*(8+40*Math.abs(current.force)/forceScale);
        const extra=tip<124?6:-6;
        element("path",{d:`M${254} 124V${tip}m0 0l-4 ${extra}m4 ${-extra}l4 ${extra}`,stroke:"#a44646","stroke-width":2,fill:"none"});
        readout("安培力",263,tip);
      }
      readout(field===0?"B = 0":field>0?"· 出纸面":"× 入纸面",40,95);
      readout(current.current===0?"无感应电流":current.current>0?"I 逆时针":"I 顺时针",40,203);
      readout("磁场边界",285,94);
      return;
    }
    const begin=solution.at(0).x, end=Math.max(0,solution.at(solution.end).x);
    const {roughFromStart,friction,compression,stiffness}=sceneParameters;
    const range=end-begin;
    // A long glide can reduce the entire release stroke to a fraction of
    // one pixel. Split only at x=0 and use the same scales for inverse drag.
    const raw=range?64-256*begin/range:178;
    const edge=end>0&&begin<0?Math.max(132,Math.min(265,raw)):raw;
    const x=d=>d<=0&&begin<0 ? edge+d*(edge-64)/(-begin) : end>0?edge+d*(320-edge)/end:edge;
    const box=x(current.x);
    // Map a horizontal pointer displacement to physical position, not time.
    sceneHit={box,atX:px=>{
      const target=px<edge?begin*(edge-px)/(edge-64||1):end*(px-edge)/(320-edge||1);
      if (target<=begin)return 0;
      if (solution.reaches&&Math.abs(px-edge)<1)return solution.contactEnd;
      if (target>=solution.at(solution.end).x)return solution.end;
      let left=0,right=solution.end;
      for(let i=0;i<32;i++){
        const mid=(left+right)/2;
        if(solution.at(mid).x<target)left=mid;else right=mid;
      }
      return right;
    }};
    const region=friction||solution.maxStatic?roughFromStart?"全程粗糙":"原长后粗糙":"无摩擦";
    const phase=solution.held?"静止":frame===solution.end&&current.stopPosition!==null?"已停止":
      frame<solution.contactEnd?"弹簧推动":frame===solution.contactEnd?"恰好分离":"分离后滑行";
    // Retain the track, its hatching and the energy scale while scrubbing.
    if (springDeck?.source!==solution || springDeck.layer.parentNode!==svg) {
      svg.replaceChildren();
      const defs=element("defs",{});
      defs.innerHTML='<linearGradient id="slide-metal" x2="1" y2="0"><stop stop-color="#4f6665"/><stop offset=".55" stop-color="#9eaead"/><stop offset="1" stop-color="#455955"/></linearGradient>'+
        '<linearGradient id="slide-block" x2="0" y2="1"><stop stop-color="#46a69a"/><stop offset=".4" stop-color="#208880"/><stop offset="1" stop-color="#105e5b"/></linearGradient>';
      element("rect",{x:11,y:7,width:134,height:22,rx:6,fill:"#e5f3ee"});
      element("rect",{x:13,y:118,width:350,height:14,rx:2,fill:"#e4ebe9"});
      if (friction||solution.maxStatic) {
        const rough=roughFromStart?13:edge;
        element("rect",{x:rough,y:118,width:363-rough,height:14,rx:2,fill:"#f3e7d8"});
        let hatch="";
        for(let tick=rough+7;tick<361;tick+=8)hatch+="M"+tick+" 120l-5 10";
        element("path",{d:hatch,stroke:"#b59164","stroke-opacity":.72});
      }
      element("path",{d:"M13 118H363",stroke:"#506965","stroke-width":1.5});
      element("path",{d:"M"+edge+" 53V134",stroke:"#65857d","stroke-dasharray":"3 3"});
      element("text",{x:edge,y:46,fill:"#415e56","text-anchor":"middle","font-size":10},"原长 · x = 0");
      if(edge!==raw)readout("分段缩放",edge>198?16:304,46);
      element("rect",{x:13,y:82,width:9,height:36,rx:1.5,fill:"url(#slide-metal)"});
      for(const cy of [88,112])element("circle",{cx:17.5,cy,r:1.6,fill:"#304e51",stroke:"#cfdcdb","stroke-width":.6});
      readout("释放点 "+format(begin)+" m",13,148);
      readout(current.stopPosition===null?"无有限停点":"停点 "+format(current.stopPosition)+" m",238,148);
      element("rect",{x:13,y:166,width:350,height:8,fill:"#edf2f2"});
      springDeck={source:solution,layer:element("g",{}),peak:Math.max(...samples.map(row=>row.speed))};
    }
    springDeck.layer.replaceChildren();
    const add=(name,attrs,text)=>element(name,attrs,text,springDeck.layer);
    add("text",{x:78,y:22,fill:"#136452","font-size":10,"text-anchor":"middle","font-weight":600},region+" · "+phase);
    add("text",{x:154,y:22,fill:"#3d5652","font-size":10},"x = "+format(current.x)+" m");
    add("text",{x:265,y:22,fill:"#3d5652","font-size":10},"v = "+format(current.speed)+" m/s");
    const stop=Math.min(edge,box),coil=springWire(21,104,stop-21,7.6);
    add("path",{d:coil,fill:"none",stroke:"#425f70","stroke-width":2.2,"stroke-linecap":"round"});
    add("path",{d:coil,fill:"none",stroke:"#b6cfdf","stroke-width":.65,transform:"translate(0 -.5)"});
    add("rect",{x:stop-3,y:97,width:3,height:14,rx:1,fill:"#466074"});
    add("rect",{x:box,y:91,width:30,height:26.5,rx:3,fill:"url(#slide-block)",stroke:"#105957","stroke-width":1,"data-block":""});
    add("path",{d:"M"+(box+3)+" 93h24",stroke:"#9cd7c8","stroke-width":1.2});
    add("text",{x:box+15,y:108,fill:"#fff","text-anchor":"middle","font-size":12,"font-style":"italic"},"m");
    if(current.speed>0) {
      const start=box+15,z=Math.min(361,start+Math.max(9,42*current.speed/(springDeck.peak||1)));
      add("path",{d:"M"+start+" 73V89",stroke:"#60998c","stroke-dasharray":"2 2"});
      add("path",{d:"M"+start+" 73H"+z+"m-5 -3l5 3 -5 3",stroke:"#19756a","stroke-width":1.8,fill:"none","stroke-linecap":"round"});
      add("text",{x:start-6,y:76,fill:"#135951","font-size":10,"text-anchor":"end","font-style":"italic"},"v");
    }
    const total=.5*stiffness*compression**2;
    let left=13;
    const energies=[["弹性势能",current.springEnergy,"#4671a9"],["动能",current.kinetic,"#0e796d"],["摩擦耗散",current.heat,"#ba7028"]];
    energies.forEach(([name,value,color],i)=>{
      const width=total?350*value/total:0;
      add("rect",{x:left,y:166,width:Math.max(0,width),height:8,fill:color});
      left+=width;
      const u=13+118*i;
      add("circle",{cx:u+3,cy:192,r:3,fill:color});
      add("text",{x:u+10,y:195,fill:"#3d5652","font-size":10},name+" "+format(value)+" J");
    });
  }
  function draw() {
    if (!solution) return;
    time.value = frame;
    const scan = sweep?.at(frame);
    const current = scan?.reading ?? sample(frame);
    for (const [key,{input,output}] of quickControls) {
      input.value=sceneParameters[key];
      output.textContent=format(sceneParameters[key]);
    }
    byId("clock").textContent = scan?.text ?? (solution.timeLabel ? formatTime(frame) : format(frame)+" "+timeUnit);
    byId("readings").replaceChildren(...Object.entries(model.metrics).map(([key,{label,unit}])=>{
      const item = document.createElement("li");
      if(type==="circuit" && ({voltage:["terminal"],branch:["i1","i2"],total:["total"]}[circuitFocus]??[]).includes(key)){
        item.style.background="#d6eee8";item.style.fontWeight="650";item.dataset.focus=circuitFocus;
      }
      item.textContent = label+" "+(type==="circuit"?String(Number(current[key].toPrecision(8))):format(current[key]))+(current[key]==null || !unit ? "" : " "+unit);
      return item;
    }));
    if(seekSimple){
      const keys=carts?["v1","v2","momentum"]:type==="magnetic"?["radius","y","speed"]:type==="faraday_half_loop"?["field","current","force","heat"]:["exitSpeed","stopPosition","totalDistance"];
      byId("key-readings").replaceChildren(...keys.map(key=>{
        const item=document.createElement("div"), label=document.createElement("dt"), value=document.createElement("dd");
        const field=model.metrics[key];
        label.textContent=field.label;
        value.textContent=format(current[key])+(current[key]==null?"":" "+field.unit);
        item.append(label,value);return item;
      }));
    }

    const diagramView=byId("view").value;
    const landing=isLanding();
    const tabletop=doubleRod && diagramView==="tabletop";
    if(doubleRod) {
      const direct=landing || tabletop || diagramView==="apparatus";
      const activated=landing ? byId("flight") : time;
      svg.dataset.direct=String(direct);
      svg.setAttribute("role",direct?"slider":"img");
      svg.setAttribute("tabindex",direct?"0":"-1");
      svg.setAttribute("aria-label",landing?"沿双棒平抛轨迹拖动":direct?"拖动双棒在导轨上的位置":"实验示意与曲线");
      for(const [key,value] of [["min",activated.min],["max",activated.max],["now",activated.value]]) {
        if(direct) svg.setAttribute("aria-value"+key,value);
        else svg.removeAttribute("aria-value"+key);
      }
      byId("scene-help").hidden=!direct;
      byId("scene-help").textContent=landing?"沿轨迹拖动，比较两根棒的落点。":"拖动 P 或 Q 回看运动，点击磁场标记可反转磁场。";
      sceneHit=undefined;
      railMeasures.hidden=landing;
      for (const [key, output] of primaryReadings) {
        const value = format(current[key]);
        if (output.textContent !== value) output.textContent = value;
      }
      for (const button of byId("events").querySelectorAll("[data-cue]")) {
        button.toggleAttribute("data-current", Number(button.dataset.cue) === frame);
      }
    }
    byId("flight-controls").hidden=!landing;
    byId("timeline").hidden=landing;
    byId("events").hidden=landing;
    byId("metric").hidden=landing || byId("view").hidden;
    byId("step").hidden=landing;
    if(landing){
      byId("sync-chart").setAttribute("hidden","");
      const progress=flight.valueAsNumber;
      byId("flight-clock").textContent=format(progress)+" T";
      sceneHit=stage.landing(solution,progress);
      return;
    }
    const rail=tabletop || ((type==="induction" || doubleRod) && diagramView==="apparatus");
    const cart=type==="collision_1d" && diagramView==="position";
    const tube=type==="magnetic_cylinder" && diagramView==="position";
    const fieldZones=fieldTrajectory && diagramView==="position";
    if(seekSimple) {
      const direct=diagramView==="position";
      svg.dataset.direct=String(direct);
      svg.setAttribute("role",direct?"slider":"img");
      svg.setAttribute("tabindex",direct?"0":"-1");
      svg.setAttribute("aria-label",direct?"在装置或轨迹上拖动回看":"实验读数曲线");
      for(const [key,value] of [["min",time.min],["max",time.max],["now",frame]]) {
        if(direct) svg.setAttribute("aria-value"+key,value);
        else svg.removeAttribute("aria-value"+key);
      }
      byId("scene-help").hidden=!direct;
      byId("scene-help").textContent="在主画面横向拖动时间，或用下方时间轴。";
      if(carts)byId("scene-help").textContent="拖动车身回看当前运动段，拖下方曲线可跨过碰撞时刻。";
      if(horizontalSpring) {
        byId("scene-help").textContent=solution.held?"没有启动，调整压缩量后再试。":!solution.reaches?"物块停在原长左侧，未发生分离。":
          !solution.separates?"到达原长时恰好停下。":"沿轨道横向拖动，比较各位置的能量分配。";
      }
      if(carts||horizontalSpring) {
        if(direct) svg.setAttribute("aria-valuetext",format(frame)+" 秒，"+(carts?
          "A 速度 "+format(current.v1)+"，B 速度 "+format(current.v2)+" 米每秒":
          "位置 "+format(current.x)+" 米，速率 "+format(current.speed)+" 米每秒"));
        else svg.removeAttribute("aria-valuetext");
        for(const button of byId("events").querySelectorAll("[data-cue]"))
          button.toggleAttribute("data-current",Number(button.dataset.cue)===frame);
      }
      if(magnetic){
        selector.hidden=direct;
        byId("orbit-actions").hidden=!direct;
        if(direct){
          byId("sync-chart").setAttribute("hidden","");
          drawPoint=magnetic(sceneParameters,samples,current,frame);
          byId("scene-help").textContent="沿轨迹拖动带电粒子。绿箭头表示速度方向，橙箭头表示磁力方向。";
          for(const item of byId("orbit-actions").querySelectorAll("button"))
            item.disabled=!sceneParameters[item.dataset.key];
          return;
        }
      }
      if(apparatus&&direct) {
        const key=selector.value;
        syncPlot(samples,key,model.metrics[key],current,frame,timeUnit);
        drawApparatus(current);
        return;
      }
    }
    if(fieldTrajectory) {
      svg.dataset.direct=String(fieldZones);
      svg.setAttribute("role",fieldZones?"slider":"img");
      svg.setAttribute("tabindex",fieldZones?"0":"-1");
      svg.setAttribute("aria-label",fieldZones?"沿电磁场轨迹回看":"实验读数曲线");
      for (const [key,value] of [["min",time.min],["max",time.max],["now",frame]]) {
        if(fieldZones) svg.setAttribute("aria-value"+key,value);
        else svg.removeAttribute("aria-value"+key);
      }
      byId("scene-help").hidden=!fieldZones;
      byId("scene-help").textContent="拖动轨迹上的粒子，回看过界或相切的位置。";
    }
    if(!(rail||cart||tube||fieldZones)) byId("sync-chart").setAttribute("hidden","");
    if(rail||cart||tube||fieldZones) {
      const key=selector.value || (rail?"current":cart?"v1":"speed");
      syncPlot(samples,key,model.metrics[key],current,frame,timeUnit);
      if(rail) {
        sceneHit=stage.rail(type,current,sceneParameters,solution,frame,tabletop);
        return;
      }
      if(fieldZones) { sceneHit=stage.regions(current,samples,solution,sceneParameters,frame); return; }
      if(cart) {sceneHit=stage.carts(current,samples,solution,frame);return;}
      return stage.cylinder(current,samples,solution,sceneParameters,frame);
    }
    svg.replaceChildren();
    const blue="#26745f", orange="#b97136";
    const curve = points => ({points,color:blue});
    if (type === "circuit") return drawCircuit(current);
    if (solution.position && byId("view").value === "position") {
      const pairs = [solution.position.slice(0,2),solution.position.slice(2)].filter(p=>p.length);
      const series=pairs.map(([x,y],i)=>({points:samples.map(s=>[s[x],s[y]]),color:i?orange:blue}));
      return plot(series,pairs.map(([x,y],i)=>({point:[current[x],current[y]],color:i?orange:blue})),type==="induction"?"轨迹 / m（绿 P，橙 Q）":type==="spring_rebound_scaled"?"横轴 x/(v₀T) · 纵轴 y/h":"轨迹 / m", true);
    }
    if (solution.lines) {
      const label=type==="experiment"?"时间 / s · 位置 / m（橙色实测点）":model.title;
      return plot(solution.lines.map(curve),(solution.points||[]).map(point=>({point,color:orange})),solution.curveCaption||label);
    }
    const key=selector.value;
    return plot([curve(samples.flatMap(s=>s[key]==null?[]:[[s.t,s[key]]]))],current[key]==null?[]:[{point:[frame,current[key]],color:orange}],model.metrics[key].label+" / "+model.metrics[key].unit+" · 时间 / "+timeUnit);
  }

  function stop() {
    cancelAnimationFrame(tick);
    tick = undefined;
    railPlayback.stop();
    playButton.textContent = "播放";
  }

  function recalculate() {
    stop();
    try {
      const next = {};
      for (const [key,{min,max}] of Object.entries(model.fields)) {
        const input=inputs.elements.namedItem(key), saved=inputValues.get(input);
        if(horizontalSpring && key==="staticFriction" && !input.value && !input.validity.badInput)continue;
        const value=saved?.text===input.value ? saved.value : input.valueAsNumber;
        if (!Number.isFinite(value) || value<min || value>max || (model.fields[key].values && !model.fields[key].values.includes(value)) || (key==="closed" && !Number.isInteger(value)))
          throw Error("请检查参数范围和开关状态。");
        next[key]=value;
      }
      solution=model.solve(next,points,network);
      sceneParameters=next;
      sweep=makeSweep();
      const sampleTimes=Array.from({length:steps+1},(_,i)=>start+(solution.end-start)*i/steps);
      if(carts) for(const {t} of solution.events) {
        sampleTimes.push(t);
        if(t>0)sampleTimes.push(t-Math.min(1e-6,t/2));
      }
      if(horizontalSpring && solution.contactEnd>0)
        for(let i=1;i<80;i++)sampleTimes.push(solution.contactEnd*i/80);
      if (fieldTrajectory || type==="magnetic_cylinder" || horizontalSpring) {
        for (const {t} of solution.events) sampleTimes.push(t);
      }
      if (doubleRod) {
        for (const {t} of solution.events) sampleTimes.push(t - 1e-6, t);
      }
      samples=[...new Set(sampleTimes)].sort((a,b)=>a-b).map(t=>({t,...sample(t)}));
      time.min=start;
      const end = sweep ? 1 : solution.end;
      frame=sweep ? sweep.initial : firstSetup ? solution.initial ?? start : Math.min(frame,end);
      firstSetup=false;
      time.max=end;
      time.disabled=!end;
      flight.disabled=false;
      byId("clock-label").textContent=sweep?.label ?? (solution.timeLabel || "实验时间");
      for (const id of ["play","step"]) byId(id).disabled=!end;
      byId("status").textContent=horizontalSpring?solution.assumption:doubleRod
        ? "碰撞前的短段为示意。碰撞位置取 x = 0。"
        : type==="induction"
        ? "0 s 为碰撞时刻。负时间段示意两棒匀速接近，碰前间距由示意时长确定。"
        : solution.timeLabel || "";
      byId("events").replaceChildren(...(solution.events||[]).flatMap(({t,label})=>{
        const makeButton=(text,value)=>{
          const button=document.createElement("button");
          button.textContent=text;
          if (carts || ((doubleRod||horizontalSpring) && value===t)) button.setAttribute("data-cue",value);
          button.onclick=()=>{stop();restartRail=false;if(horizontalSpring)selectedEvent=value===t?label:null;frame=value;draw();reportState();};
          return button;
        };
        return [makeButton(label+" "+formatTime(t)+" "+timeUnit,t),...(t>start?[makeButton(t===0?"碰撞前一刻":label+"前一刻",Math.max(start,t-0.001))]:[])];
      }));
      draw();
    } catch (error) {
      solution=undefined;
      if(magnetic){byId("key-readings").replaceChildren();byId("orbit-actions").hidden=true;}
      sceneHit=undefined;
      railMeasures.hidden=true;
      byId("status").textContent=error.message;
      for (const id of ["readings","events","chart"]) byId(id).replaceChildren();
      byId("sync-chart").setAttribute("hidden","");
      flight.disabled=true;

      time.disabled=true;
      for (const id of ["play","step"]) byId(id).disabled=true;
    }
  }

  for (const [key,{label,unit,min,max,defaultValue}] of Object.entries(model.fields)) {
    const wrapper=document.createElement("label");
    wrapper.textContent=label+(unit?" / "+unit:"");
    if(type==="circuit"){
      if(key==="closed" || (key==="ammeter"||key==="sourceResistance")&&!parameters[key])wrapper.hidden=true;
      if(key==="voltage"&&!parameters.sourceResistance)wrapper.textContent="电源电压 / V";
      if(key==="voltmeter")wrapper.textContent="电压表内阻 / Ω";
    }
    const input=document.createElement("input");
    Object.assign(input,{name:key,type:"number",min,max,step:key==="closed"||key==="roughFromStart"?1:"any"});
    showParameter(input, parameters[key] ?? defaultValue);
    input.addEventListener("change", () => {
      if (solution) showParameter(input, sceneParameters[key]);
    });
    wrapper.append(input);
    inputs.append(wrapper);
  }
  if(type==="spring_friction_track"||type==="faraday_half_loop"){
    const keys=type==="spring_friction_track"?["compression","friction"]:["fieldRate"];
    const group=byId("quick-controls");
    group.hidden=false;
    for(const key of keys){
      const {label,unit,max,min}=model.fields[key], value=parameters[key];
      const row=document.createElement("label"), title=document.createElement("span"), input=document.createElement("input"), output=document.createElement("output");
      title.textContent=label+(unit?" / "+unit:"");
      const bound=Math.max(.5,2*Math.abs(value));
      Object.assign(input,{type:"range",min:Math.max(min,-bound),max:Math.min(max,bound),step:"any"});
      input.setAttribute("aria-label",label+"滑杆");
      input.oninput=()=>{
        showParameter(inputs.elements.namedItem(key),input.valueAsNumber);
        recalculate();reportState();
      };
      row.append(title,input,output);group.append(row);
      quickControls.set(key,{input,output});
    }
  }
  if(magnetic){
    byId("view").options[0].textContent="磁场与轨迹";
    document.addEventListener("visibilitychange",()=>{if(document.hidden&&railPlayback.active){stop();reportState();}});
    for(const [key,label] of [["charge","反转电荷"],["field","反转磁场"]]){
      const btn=document.createElement("button");
      btn.type="button";btn.textContent=label;btn.dataset.key=key;
      btn.onclick=()=>{
        if(!solution)return;
        showParameter(inputs.elements.namedItem(key),-sceneParameters[key]);
        recalculate();reportState();
      };
      byId("orbit-actions").append(btn);
    }
    byId("rail-speed").onchange=reportState;
  }
  const switchButton=byId("switch");
  switchButton.hidden=type!=="circuit";
  if(type==="circuit"){
    svg.setAttribute("style","height:auto;aspect-ratio:376/215;max-width:680px;margin:0 auto 8px");
    svg.setAttribute("aria-label","两条并联支路，点击开关控制通断");
    if(typeof parent!=="undefined" && parent!==window)document.querySelector("section>header").hidden=true;
    svg.addEventListener("click",event=>{if(event.target.dataset.toggle==="switch")switchButton.click();});
  }
  switchButton.onclick=()=>{
    if (!solution) return;
    const input=inputs.elements.namedItem("closed");
    showParameter(input,sweep.at(frame).reading.closed ? 0 : 1);
    recalculate();reportState();
  };
  inputs.addEventListener("submit",e=>e.preventDefault());
  inputs.addEventListener("input",()=>{recalculate();reportState()});
  for (const [key,{label}] of Object.entries(model.metrics)) selector.add(new Option(label,key));
  byId("view").hidden=!fieldTrajectory && !seekSimple && !["projectile","spring_rebound_scaled","magnetic_cylinder","collision_1d","induction","induction_same_landing"].includes(type);
  selector.hidden=byId("view").hidden;
  if(type==="induction" || type==="induction_same_landing") {
    selector.value="current";
    byId("view").add(new Option("导轨俯视图","apparatus"));
    byId("view").value="apparatus";
  }
  if(doubleRod) {
    byId("view").add(new Option("桌面斜视图","tabletop"));
    byId("view").add(new Option("同落点比较","landing"));
    byId("view").value="tabletop";
  }
  if(type==="collision_1d") selector.value="v1";
  if(apparatus) {
    selector.value=type==="faraday_half_loop"?"force":"speed";
    byId("view").options[0].textContent="装置与读数";
  }
  if(fieldTrajectory || type==="magnetic_cylinder") selector.value="speed";

  byId("view").onchange=()=>{stop();draw();reportState();};
  flight.oninput=()=>{stop();draw();};
  if (fieldTrajectory) {
    function seekPath(event) {
      const transform=svg.getScreenCTM();
      if(!sceneHit?.nearest || !transform)return;
      const point=new DOMPoint(event.clientX,event.clientY).matrixTransform(transform.inverse());
      frame=sceneHit.nearest(point.x,point.y,frame);draw();
    }
    svg.onpointerdown=event=>{
      if(!sceneHit?.nearest || byId("view").value!=="position")return;
      stop();svg.setPointerCapture(event.pointerId);seekPath(event);
    };
    svg.onpointermove=event=>{if(svg.hasPointerCapture(event.pointerId))seekPath(event);};
    svg.onlostpointercapture=reportState;
    svg.onkeydown=event=>{
      if (!solution || byId("view").value!=="position" || !["ArrowLeft","ArrowRight","Home","End"].includes(event.key)) return;
      event.preventDefault();
      stop();
      const delta=solution.end/40;
      frame=event.key==="Home"?0:event.key==="End"?solution.end:
        Math.min(solution.end,Math.max(0,frame+(event.key==="ArrowLeft"?-delta:delta)));
      draw();reportState();
    };
  }
  if(seekSimple) {
    function seek(event) {
      const transform=svg.getScreenCTM();
      if(!transform)return;
      const point=new DOMPoint(event.clientX,event.clientY).matrixTransform(transform.inverse());
      if(type==="magnetic" && drawPoint) {
        frame=samples.reduce((best,sample)=>{
          const [x,y]=drawPoint([sample.x,sample.y]);
          const distance=Math.hypot(x-point.x,y-point.y);
          return distance<best.distance?{distance,t:sample.t}:best;
        },{distance:Infinity,t:frame}).t;
      } else if(carts&&sceneHit){
        if(event.type==="pointerdown"){
          const a=Math.abs(point.x-sceneHit.a)<=Math.abs(point.x-sceneHit.b);
          const grab=point.y>=84 && point.y<=135&&Math.abs(point.x-(a?sceneHit.a:sceneHit.b))<=18;
          const hit=solution.events[0]?.t;
          const after=Number.isFinite(hit)&&frame>=hit;
          cartDrag=grab?{x:point.x,t:frame,pixels:sceneHit.scale*solution.at(frame)[a?"v1":"v2"],
            from:after?hit:0,to:after||hit===undefined?solution.end:hit}:null;
        }
        if(cartDrag){
          const {x,t,pixels,from,to}=cartDrag;
          if(Math.abs(pixels)>1e-8)frame=Math.max(from,Math.min(to,t+(point.x-x)/pixels));
        } else frame=Math.max(0,Math.min(1,(point.x-36)/304))*solution.end;
      } else if(horizontalSpring && sceneHit?.atX){
        if(event.type==="pointerdown"){
          dragOffset=point.y>=87 && point.y<=120 && point.x>=sceneHit.box && point.x<=sceneHit.box+30?point.x-sceneHit.box:0;
          selectedEvent=null;
        }
        frame=sceneHit.atX(point.x-dragOffset);
      }
      else frame=Math.max(0,Math.min(1,(point.x-36)/304))*solution.end;
      draw();
      reportState();
    }
    svg.onpointerdown=event=>{
      if(event.button!==0||!solution||byId("view").value!=="position")return;
      stop();svg.setPointerCapture(event.pointerId);seek(event);
    };
    svg.onpointermove=event=>{if(svg.hasPointerCapture(event.pointerId))seek(event);};
    if(carts||horizontalSpring){
      const trace=byId("sync-chart");
      const scrub=event=>{
        const matrix=trace.getScreenCTM();
        if(!matrix||!solution)return;
        const p=new DOMPoint(event.clientX,event.clientY).matrixTransform(matrix.inverse());
        selectedEvent=null;
        frame=solution.end*Math.max(0,Math.min(1,(p.x-12)/284));
        draw();reportState();
      };
      trace.style.touchAction="none";
      trace.style.cursor="ew-resize";
      trace.onpointerdown=event=>{
        if(event.button!==0)return;
        stop();trace.setPointerCapture(event.pointerId);scrub(event);
      };
      trace.onpointermove=event=>{if(trace.hasPointerCapture(event.pointerId))scrub(event);};
      byId("rail-speed").onchange=reportState;
      document.addEventListener?.("visibilitychange",()=>{if(document.hidden&&railPlayback.active){stop();reportState();}});
    }
    svg.onkeydown=event=>{
      if(!solution||!["ArrowLeft","ArrowRight","Home","End"].includes(event.key)||byId("view").value!=="position")return;
      event.preventDefault();stop();
      frame=event.key==="Home"?0:event.key==="End"?solution.end:
        Math.min(solution.end,Math.max(0,frame+(event.key==="ArrowLeft"?-1:1)*solution.end/50));
      draw();reportState();
    };
  }
  if (doubleRod) {
    const coordinate = (event) => {
      const transform=svg.getScreenCTM();
      if (!transform) return null;
      const point=new DOMPoint(event.clientX,event.clientY).matrixTransform(transform.inverse());
      return sceneHit?.fromStage ? point.matrixTransform(sceneHit.fromStage) : point;
    };
    const seek = (x) => {
      if (!sceneHit || !solution) return;
      const position=x-sceneDrag.offset;
      if (sceneHit.progress) flight.value=sceneHit.progress(position);
      else {
        restartRail=false;
        const distance=sceneHit.distance(position);
        frame=sceneDrag.rod==="q" && distance<0 ? Math.max(start,distance) :
          solution.timeAtRailPosition(sceneDrag.rod,distance);
      }
      draw();
    };
    svg.addEventListener("pointerdown", (event) => {
      if (event.button!==0 || !sceneHit || sceneDrag) return;
      if (event.target.closest("[data-field-toggle]")) {
        showParameter(inputs.elements.namedItem("fieldSign"),-sceneParameters.fieldSign);
        recalculate();
        reportState();
        return;
      }
      const cursor=coordinate(event);
      if (!cursor || cursor.x<16 || cursor.x>359 || cursor.y<32 || cursor.y>170) return;
      const picked=event.target.closest("[data-rod]")?.dataset.rod;
      const rod=picked ??
        (cursor.x<sceneHit.p && cursor.y>125 ? "q" :
          Math.abs(cursor.x-sceneHit.q)<Math.abs(cursor.x-sceneHit.p) ? "q" : "p");
      const flightHandle=event.target.closest("[data-flight-handle]");
      const offset=picked ? cursor.x-sceneHit[picked] : flightHandle ? cursor.x-sceneHit.tipX : 0;
      stop();
      sceneDrag={id:event.pointerId,rod,offset,x:cursor.x};
      svg.setPointerCapture(event.pointerId);
      if (!picked && !flightHandle) seek(cursor.x);
    });
    svg.addEventListener("pointermove", (event) => {
      if (sceneDrag?.id!==event.pointerId) return;
      const cursor=coordinate(event);
      if (!cursor) return;
      sceneDrag.x=cursor.x;
      if (seekRequest!==undefined) return;
      seekRequest=requestAnimationFrame(()=>{
        seekRequest=undefined;
        if (sceneDrag) seek(sceneDrag.x);
      });
    });
    svg.addEventListener("lostpointercapture", (event) => {
      if (sceneDrag?.id!==event.pointerId) return;
      if (seekRequest!==undefined) {
        cancelAnimationFrame(seekRequest);
        seekRequest=undefined;
        seek(sceneDrag.x);
      }
      sceneDrag=undefined;
      reportState();
    });
    svg.addEventListener("keydown", (event) => {
      const keys=["ArrowLeft","ArrowRight","Home","End"];
      if (!sceneHit || !keys.includes(event.key)) return;
      event.preventDefault();
      stop();
      const control=sceneHit.progress?byId("flight"):time;
      const min=Number(control.min),max=Number(control.max);
      const sign=event.key==="ArrowRight"?1:-1;
      const value=event.key==="Home"?min:event.key==="End"?max:
        control.valueAsNumber+sign*(max-min)/40;
      control.value=Math.max(min,Math.min(max,value));
      control.oninput();
    });
  }
  selector.onchange=()=>{if(!["induction","induction_same_landing","collision_1d","magnetic_cylinder"].includes(type))byId("view").value="curve";draw();};
  time.oninput=()=>{stop();restartRail=false;frame=Number(time.value);draw();reportState();};
  byId("step").onclick=()=>{if(solution){stop();restartRail=false;frame=Math.min(sweep?1:solution.end,frame+(sweep ? sweep.step ?? 1/40 : (solution.end-start)/steps));draw();reportState();}};
  byId("reset").onclick=()=>{
    for(const [key,{defaultValue}] of Object.entries(model.fields))
      showParameter(inputs.elements.namedItem(key), original?.parameters?.[key] ?? parameters[key] ?? defaultValue);
    frame=doubleRod ? 0 : start;
    if(magnetic){firstSetup=true;byId("view").value="position";}
    restartRail=doubleRod;
    flight.value="0";
    recalculate();reportState();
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
    if (frame===end) {stop();reportState()}
    else tick=requestAnimationFrame(play);
  }
  playButton.onclick=()=>{
    if (!solution || (!sweep && !solution.end)) return;
    if (fieldTrajectory || horizontalSpring || carts || magnetic) {
      if(railPlayback.active){stop();reportState();return;}
      if(frame>=solution.end)frame=0;
      const stops=[...new Set([0,...solution.events.map(event=>event.t),solution.end])].sort((a,b)=>a-b);
      const cues=stops.slice(1).map((to,i)=>({from:stops[i],to,duration:magnetic?Math.max(600,6500*(to-stops[i])/solution.end):950+Math.min(1800,(to-stops[i])*350),hold:to===solution.end?0:560}));
      playButton.textContent="暂停";
      railPlayback.start(frame,cues,()=>Number(byId("rail-speed").value));
      return;
    }
    if (doubleRod) {
      if (railPlayback.active) {stop();reportState();return}
      const speed = () => Number(byId("rail-speed").value);
      const { leaveP, leaveQ } = solution.observables;
      playButton.textContent = "暂停";
      if (isLanding()) {
        if (flight.valueAsNumber===1) flight.value=0;
        draw();
        railPlayback.start(flight.valueAsNumber, [{ from:0, to:1, duration:3600 }], speed);
      } else {
        if (frame>=leaveQ || (frame===0 && restartRail)) frame=start;
        restartRail=false;
        draw();
        railPlayback.start(frame, [
          { from:start, to:0, duration:1100, hold:900 },
          { from:0, to:leaveP, duration:2800, hold:1050 },
          { from:leaveP, to:leaveQ, duration:2300 },
        ], speed);
      }
      return;
    }
    if (tick!==undefined) {stop();reportState();return}
    if (frame>=(sweep?1:solution.end) || (sweep && frame===sweep.initial)) frame=start;
    previous=performance.now();
    playButton.textContent="暂停";
    tick=requestAnimationFrame(play);
  };
  const size=byId("size");
  size.oninput=()=>{
    document.documentElement.style.fontSize=size.value+"px";
    parent.postMessage({type:"learning:config",values:{...sceneParameters,fontSize:Number(size.value)}},"*");
  };
  addEventListener("message",({source,data})=>{
    if(source!==parent) return;
    if((horizontalSpring || carts || magnetic)&&data?.type==="learning:pause-demo"){stop();reportState();return;}
    if(data?.type==="learning:cue" && Array.isArray(data.actions)) {
      const actions=data.actions;
      if(type==="circuit"){
        const cue=actions.find(a=>a.kind==="plot"&&["voltage","branch","total"].includes(a.key));
        if(cue){circuitFocus=cue.key;draw();}
        parent.postMessage({type:"learning:cue-result",ticket:data.ticket,applied:!!cue},"*");
        return;
      }
      const events=carts && solution?.events?.length
        ? [{t:0,label:"碰前"},...solution.events,{t:solution.end,label:"碰后"}] : solution?.events;
      const time=eventCueTime(events,actions[0]);
      if(time!==null) { stop();if(horizontalSpring)selectedEvent=actions[0].label;frame=time;draw();reportState(); }
      parent.postMessage({type:"learning:cue-result",ticket:data.ticket,applied:!actions.length || time!==null},"*");
      return;
    }
    if(source!==parent || data?.type!=="learning:init") return;
    let changed=false;
    for(const [key,field] of Object.entries(model.fields)){
      const v=data.values?.[key];
      if(Number.isFinite(v) && v>=field.min && v<=field.max && v!==sceneParameters?.[key]){
        showParameter(inputs.elements.namedItem(key),v);changed=true;
      }
    }
    if(changed) recalculate();
    if(seekSimple&&Number.isFinite(data.view?.time)){
      if(carts||horizontalSpring||magnetic){
        stop();
        if([".5","1","1.5","2"].includes(data.view.speed)&&[...byId("rail-speed").options].some(o=>o.value===data.view.speed))
          byId("rail-speed").value=data.view.speed;
      }
      frame=Math.max(start,Math.min(solution.end,data.view.time));
      if(["position","curve"].includes(data.view.graph))byId("view").value=data.view.graph;
      if(Object.hasOwn(model.metrics,data.view.metric))selector.value=data.view.metric;
      draw();
    }
    if(allowedSize(data.values?.fontSize)){
      size.value=data.values.fontSize;
      document.documentElement.style.fontSize=size.value+"px";
    }
  });
  recalculate();
}

export function render(scene, presentation) {
  if(scene.type==="apparent_depth")return renderApparent(scene);
  if(scene.type==="spring_oscillator")return renderOscillator(scene);
  if(scene.type==="prism")return renderPrism(scene);
  if (scene.type==="incline_forces")return renderIncline(scene);
  if (scene.type==="point_charges")return renderElectrostatic(scene);
  const studio={light:renderLight,rays:renderRays,process:renderProcess,stress:renderStress}[instruments[scene.type]?.view];
  if (studio) return studio(scene);
  if (scene.type==="projectile") return renderProjectile(scene);
  if (scene.type==="coupled_spring_collision") return renderCoupledSpring(scene);
  if (["spring_vertical_track","water_jet","water_jet_scaled"].includes(scene.type)) return renderTrack(scene);
  if (scene.type === "landing_momentum") return renderLanding(scene);
  if (scene.type === "circuit_network") return renderCircuit(scene);
  if (["spring_launch","spring_rebound","spring_rebound_scaled"].includes(scene.type)) return renderSpring(scene,presentation);
  const fieldTrajectory=["magnetic_gap","field_stages","magnetic_channel"].includes(scene.type);
  const sectionClass=fieldTrajectory || ["faraday_half_loop","spring_friction_track","magnetic","collision_1d"].includes(scene.type)
    ?"induction-lab field-lab":scene.type==="induction_same_landing"?"induction-lab":"";
  const data = JSON.stringify({type:scene.type,parameters:scene.parameters,points:scene.points,network:scene.network,original:scene.original}).replaceAll("<","\\u003c");
  return `<!doctype html><html lang="zh-CN" data-paper-canvas data-instrument-version="2"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<style>
:root{font:15px system-ui,"PingFang SC",sans-serif;color:#243d30;background:#fff}*{box-sizing:border-box}body{margin:0}section{max-width:980px;margin:auto}h1,p{margin:0}h1{font-size:1.04rem}p{font-size:.79rem;color:#4a5f50;line-height:1.5}header{padding:9px 12px}input,button,select{font:inherit}button,select,input[type=number]{border:1px solid #bfcebf;border-radius:5px;background:#fff;color:#284936}button{cursor:pointer;padding:4px 9px}button:disabled{opacity:.45}button:focus-visible,summary:focus-visible,input:focus-visible,select:focus-visible{outline:3px solid #b67a43;outline-offset:2px}label{display:grid;gap:3px}input[type=range]{accent-color:#387c57;min-width:24px;width:100%}input[type=number]{width:100%;min-width:0;padding:5px}form{display:grid;grid-template-columns:repeat(auto-fit,minmax(115px,1fr));gap:8px;font-size:.8rem}svg{display:block;width:100%}#chart{height:clamp(174px,32vh,320px);background:#fff}#sync-chart{height:clamp(52px,9vh,78px)}nav,#events,.ribbon{display:flex;gap:5px;align-items:center;flex-wrap:wrap}nav,#events,.ribbon,details{padding:6px 12px;font-size:.8rem}nav{border-top:1px solid #d4e0d1}#play{background:#215b43;color:#fff;border-color:#215b43}#events button{font-size:.74rem;background:#eef3e9}.ribbon input{flex:1}.ribbon output{font-variant-numeric:tabular-nums}details{border-top:1px solid #d3dece}summary{cursor:pointer;color:#3a634a}form,ul{margin:7px 0}ul{list-style:none;display:grid;grid-template-columns:repeat(auto-fit,minmax(118px,1fr));gap:4px;padding:0}li{font-size:.77rem}footer{padding:4px 12px 9px}#status{color:#855822}[hidden]{display:none!important}
.induction-lab{max-width:860px;padding:10px 12px 4px;margin:auto}
.induction-lab header{padding:10px 2px 12px}
.induction-lab h1{font-size:clamp(15px,2.6vw,20px);letter-spacing:.01em}
.induction-lab #chart{height:auto;aspect-ratio:376/215;background:#fff;border:1px solid #dce5e1;border-radius:10px;box-shadow:0 3px 12px #1d362207}
.induction-lab #chart[data-direct=true]{cursor:ew-resize;touch-action:none;user-select:none}
.field-lab #chart[data-direct=true]{cursor:grab;touch-action:none;user-select:none}
.field-lab #chart[data-direct=true]:active{cursor:grabbing}
.induction-lab #chart [data-field-toggle]{cursor:pointer}
.induction-lab #chart:focus{outline:none}
.induction-lab #chart:focus-visible{outline:2px solid #c19550;outline-offset:-3px}
.induction-lab #sync-chart{height:clamp(55px,12vw,110px);background:#f7f9f8;margin-top:6px;border-radius:8px}
.track-lab #chart{max-height:clamp(220px,49vh,420px)}
.track-lab svg{user-select:none;-webkit-user-select:none}
.track-lab #sync-chart{height:clamp(54px,min(15vw,11vh),90px);background:#f4f8f6}
.track-lab #sync-chart:not([hidden]){cursor:ew-resize}
.track-lab #chart[data-direct=true] [data-cart],.track-lab #chart[data-direct=true] [data-block]{cursor:grab}
.induction-lab nav{border-top:0}
.induction-lab nav,.induction-lab #events,.induction-lab .ribbon,.induction-lab details,.induction-lab footer{padding-inline:2px}
.induction-lab button,.induction-lab select{min-height:28px}
.induction-lab .ribbon output{inline-size:6ch;flex:none;text-align:right}
#orbit-actions:not([hidden]){display:flex;gap:6px;float:right;flex-wrap:wrap;margin-block:4px}
#orbit-actions button{color:#185477;background:#eff7fc;border-color:#dbe9f4}
.quick-controls{display:flex;gap:8px;flex-wrap:wrap;padding:3px 0 7px}
.quick-controls label{flex:1 0 115px;display:grid;grid-template-columns:1fr auto;gap:2px 7px;padding:5px 8px;background:#f4f8f5;border-radius:6px;font-size:.73rem}
.quick-controls input{grid-column:1/-1;grid-row:2}
.quick-controls output{font-variant-numeric:tabular-nums;color:#28614e}
#key-readings{display:grid;grid-template-columns:repeat(auto-fit,minmax(70px,1fr));border-block:1px solid #e0eae5;margin:6px 0;padding:3px 0}
#key-readings div{padding:4px 7px}
#key-readings dt{color:#526a60;font-size:.71rem}
#key-readings dd{margin:0;color:#2b544a;font-size:.89rem;font-variant-numeric:tabular-nums}
.induction-lab #events [data-current]{background:#dbede0;border-color:#699178;color:#174936}
.induction-lab #rail-measures{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));margin:7px 0 4px;padding:5px 2px;border-block:1px solid #d4e1d5}
#rail-measures div{padding:3px 8px;min-width:0}
#rail-measures div+div{border-inline-start:1px solid #d4e1d5}
#rail-measures dt{font-size:.71rem;color:#526a60}
#rail-measures dd{display:flex;flex-wrap:wrap;column-gap:.3em;align-items:baseline;margin:0;color:#234d43;font-variant-numeric:tabular-nums}
#rail-measures output{font:600 1.17rem/1.22 ui-monospace,monospace}
#rail-measures small{font-size:.68rem}
#scene-help{padding:9px 2px 4px;color:#486653}
@media(max-width:440px){.induction-lab{padding:6px}.induction-lab header{padding:8px 2px}.induction-lab #chart{border-radius:9px}.induction-lab button,.induction-lab select{min-height:32px}#rail-measures div{padding-inline:5px}}
.spring-slide #clock{inline-size:auto;min-width:10ch;white-space:nowrap}
.spring-slide #key-readings dd{overflow-wrap:anywhere}
.spring-slide #status{color:#4a5f50}
.spring-slide #parameters input,.spring-slide .quick-controls input{margin-inline:0}
.spring-slide #events button{font-size:.75rem}
</style><section class="${sectionClass}"><header><h1>${models[scene.type].title}</h1></header>


<svg id="chart" role="img" aria-label="实验示意与曲线" viewBox="0 0 376 215"></svg><svg id="sync-chart" hidden role="img" aria-label="同一时刻的读数曲线" viewBox="0 0 376 58"></svg>
<dl id="rail-measures" hidden>
<div><dt>P 水平速度</dt><dd><output id="rail-reading-pv" aria-live="off"></output><small>v₀</small></dd></div>
<div><dt>Q 水平速度</dt><dd><output id="rail-reading-qv" aria-live="off"></output><small>v₀</small></dd></div>
<div><dt>顺时针电流</dt><dd><output id="rail-reading-current" aria-live="off"></output><small>|B|ℓv₀/R</small></dd></div>
<div><dt>焦耳热</dt><dd><output id="rail-reading-heat" aria-live="off"></output><small>mv₀²</small></dd></div>
</dl>
<p id="scene-help" hidden></p>
${["faraday_half_loop","spring_friction_track","magnetic","collision_1d"].includes(scene.type)?'<dl id="key-readings" aria-label="即时实验读数"></dl>':''}
<nav><button id="switch" hidden>切换开关</button><button id="play">播放</button><button id="step">单步</button><button id="reset">恢复题设参数</button><select aria-label="视图" id="view"><option value="position">轨迹或波形</option><option value="curve">读数曲线</option></select><select aria-label="曲线读数" id="metric"></select><select id="rail-speed" aria-label="演示速度"${sectionClass?"":" hidden"}><option value=".5">0.5×</option><option value="1" selected>1×</option><option value="1.5">1.5×</option></select></nav>
<label class="ribbon" id="timeline"><span id="clock-label">实验时间</span><input id="time" type="range" min="0" step="any" value="0"><output id="clock"></output></label>
<div id="flight-controls" hidden><label class="ribbon"><span>各自离轨后的时间</span><input id="flight" type="range" min="0" max="1" step=".005" value="0"><output id="flight-clock"></output></label><footer><p>P、Q 离轨时刻不同。滑杆比较两棒各自离轨后的同一段飞行时间，T 为从同一高度落地所需的时间。</p></footer></div>
<div id="orbit-actions" hidden></div><div id="events"></div><div id="quick-controls" class="quick-controls" hidden></div><details ${["spring_friction_track","faraday_half_loop","collision_1d","magnetic"].includes(scene.type)?"":"open"}><summary>更改题设参数</summary><form id="parameters"></form></details><details><summary>全部实验读数与显示设置</summary><ul id="readings"></ul><label>画布字号<input id="size" type="range" min="12" max="22" value="15"></label></details>
<footer><p id="status" role="status"></p><p>${models[scene.type].assumption}</p></footer></section>
<script>${eventCueTime}\n${formatNumber.toString()}\n${solveMagneticGap}\n${solveMagneticChannel}\n${solvers}\n${scene.type==="magnetic"?magneticInstrument.toString():""}\n${scene.type==="spring_friction_track"?springWire.toString():""}\n${instrument.toString()}\n${signalPlot.toString()}\n${createScenePlayback}\n(${mount.toString()})(${data});</script></html>`;
}
