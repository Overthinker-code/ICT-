import { isProgramKind } from "./scene-kinds.mjs";
import { buildSync } from "esbuild";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import { verifyConcept } from "./experiment-probes.mjs";
import { canvasCue } from "../shared/canvas-lesson.mjs";

const metric = (label, unit = "") => ({ label, unit });

let assets;
// New native scenes need only their data. Old self-contained documents use
// the same script tag, so both versions reopen through the same renderer.
export function conceptSource(html) {
  const data=html?.match(/<script type="application\/json" id="lab-data">[^<]+<\/script>/)?.[0];
  return data ?? html;
}
export function readConceptScene(html) {
  const payload = html?.match(/<script type="application\/json" id="lab-data">([^<]+)<\/script>/)?.[1];
  if (!payload) return null;
  try { return JSON.parse(payload); } catch { return null; }
}
export function refreshConceptView(html) {
  const lab=readConceptScene(html);
  if (!lab) return html;
  try {
    return buildConceptArtifact(lab).html;
  } catch (error) {
    if (error.code==="SCENE_VERIFICATION_FAILED")
      return '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><main role="alert">该图解未通过复核，已停用旧读数。请核对题设后重新生成。</main></html>';
    return html;
  }
}

// Store display names separately from the measurements shown on the canvas.
function observedParameters({kind,input,defaults}) {
  if (isProgramKind(kind))return Object.fromEntries(input.controls.map(c=>[c.key,metric(c.label,c.unit)]));
  const labels={
    elapsed:["经过时间",input?.stepUnit],increment:["每次增加",input?.suffix],continuous:["对照均匀增加"],
    length:[kind==="pivot"?"摆长":"长",kind==="slice"?input.unit:"m"],side:kind==="unet"?["输入边长","px"]:["棱长",input?.unit],
    width:["宽",input?.unit],height:["高",input?.unit],azimuth:["方位角","°"],
    releaseAngle:["释放角","°"],pegRatio:["钉距占摆长","%"],mass:["质量","kg"],
    gap:["镜间距","cm"],blocked:["遮光高度比","%"],focal2:["第二片焦距","cm"],
    solarTide:["计入太阳引潮力"],sunPhase:["日月夹角","°"],
    depth:["水下深度","m"],bearing:["观察方位角","°"],bore:["毛细管内径","mm"],
    radius:["曲柄半径","cm"],rod:["连杆长","cm"],rpm:["转速","r/min"],selected:["手动选中的物件"],addedVolume:["已加入体积","mL"],surfaceTemp:["杯壁温度","℃"],dewPoint:["空气露点","℃"],
    heading:["向上游偏角","°"],boatSpeed:["静水船速","m/s"],currentSpeed:["水速","m/s"],riverWidth:["河宽","m"],
    response:["每降 1 元增售",input?.drinks?"杯":"件"],unitPrice:["单价","元"],
    cloudBase:["凝结高度","km"],drop:["释放高度","m"],bounceRatio:["反弹高度比","%"],accelG:["重力加速度","m/s²"],
    span:["弦长","cm"],lineMass:["线密度","g/m"],tension:["张力","N"],harmonic:["阶数"],probe:[kind==="liquid"?"探针相对高度":"探针位置","%"],clock:["周期进度"],parts:["拆开行波"],
    parallel:["并联模式"],supply:["电源电压","V"],ohmsA:["A 电阻","Ω"],ohmsB:["B 电阻","Ω"],removedA:["已取下 A"],removedB:["已取下 B"],
    appliedForce:["输入力","N"],supports:["承重绳段数"],
    loadForce:["负载","N"],armIn:["动力臂","cm"],armOut:["阻力臂","cm"],lift:["目标高度","cm"],
    areaIn:["小活塞面积","cm²"],areaOut:["大活塞面积","cm²"],stroke:["压入行程","cm"],strokes:["按压次数","次"],
    waveSpeed:["给定波速","m/s"],nFrom:["初态主量子数"],nTo:["末态主量子数"],diffusivity:["扩散倍率","×"],trace:["追踪粒子编号"],
    scale:["查询向量倍率"],column:["键位置"],panel:["图解视图"],module:["当前模块"],mode:["注意力类型"],mask:["因果掩码"],row:["查询位置"],token:["生成进度"],
    focal:["焦距","cm"],objectDistance:["物距","cm"],
    personMass:["质量","kg"],liftAccel:["加速度大小","m/s²"],wheelRadius:["轮半径","m"],markRadius:["标记半径比"],angularRate:["转盘角速度","rad/s"],
    high:["上游水位","m"],low:["下游水位","m"],outlet:["出水口高度","cm"],crest:["管顶高度","cm"],
    beamLength:["尺长","cm"],deskWidth:["支承宽度","cm"],offset:[kind==="balance"?"尺中心偏移":"偏移","cm"],beamMass:["尺质量","g"],loadCount:["砝码个数"],
    ...Object.fromEntries([1,2,3].flatMap(i=>[["load"+i,["砝码 "+i,"g"]],["loadAt"+i,["砝码 "+i+" 位置","cm"]]])),
    bore:["实验管内径","mm"],reference:["对照管内径","mm"],contact:["接触角","°"],
    tankWidth:["水槽内宽","cm"],tankHeight:["水槽高度","cm"],liquidFill:["初始水量","%"],tankAccel:["水平加速度","m/s²"],slosh:["小幅晃动"],
    probeLevel:["探针离底高度","cm"],oilDepth:["油层厚度","cm"],oilDensity:["油的密度","kg/m³"],applied:["左端表压","Pa"],
    periodIndex:[input?.mode==="interest"?"计息年数":"项数"],travelPercent:["行程进度","%"],sweep:["涂色进度","%"],probePercent:["截线位置","%"],
    smooth:["无摩擦斜面"],slopeAngle:["坡角","°"],slopeLength:["坡长","m"],raceProgress:["时间进度","%"],accelG:["重力加速度","m/s²"],
    leftLevel:["左侧初始水深","cm"],rightLevel:["右侧初始水深","cm"],areaRatio:["右侧与左侧截面积比"],
    sampleSize:["每组样本量"],population:["总体类型"],sourceSpeed:["波源速率","m/s"],soundSpeed:["声速","m/s"],
    lampHeight:["灯高","m"],personHeight:["身高","m"],screenDistance:["屏距","cm"],objectHeight:["物高","cm"],
    teethIn:["主动轮齿数"],teethOut:["从动轮齿数"],rpmIn:["主动轮转速","r/min"],turnIn:["主动轮转角","°"],
    polarity:["方向"],rate:["速度倍率","×"],angle:[kind==="windowLab"?"水下视线偏角":"转角","°"],
    distance:kind==="projection"?["人与灯的距离","m"]:kind==="doppler"?["观察者到轨道的距离","m"]:["物距",input?.unit],rays:["光路"],gasReference:["初始"+(input?.y?.label??"读数"),input?.y?.unit],
    elongation:[kind==="eclipses"?"月球相对太阳的角度":"月相周期进度","°"],
    inclination:["白道倾角","°"],node:["交点方向","°"],
    day:["年内日序","天"],latitude:["纬度（北正南负）","°"],tilt:[kind==="slice"?"截面与水平面夹角":"地轴倾角","°"],
    leftAngle:["左摆角","°"],rightAngle:["右摆角","°"],
    left:["左摆摆长","m"], right:["右摆摆长","m"], gravity:["重力加速度","m/s²"],
    time:["时间",kind==="interference"?"周期":"s"], deceleration:["减速度","m/s²"], initialSpeed:["初速度","m/s"],
    busView:["车内视角"], f1:["频率一","Hz"], f2:["频率二","Hz"], detail:["放大波形"],
    phase:kind==="sound"?["周期进度","%"]:[kind==="moon"?"公转角度":"初相差","°"],
    drive:["相对振幅","%"],focus:["观察位置"], spacing:kind==="perspective"?["标记间距","m"]:["两源间距","λ"], probeX:["探针横坐标","λ"], probeY:["探针纵坐标","λ"],
    vanish:["消失点","%"], guides:["显示辅助线"],
    ampLeft:["左源振幅",input?.amplitudeUnit??"A"],ampRight:["右源振幅",input?.amplitudeUnit??"A"],frequency:["频率","Hz"],
    droplets:["前方有水滴"],ph:["pH"],
    light:["光照强度"],graph:["曲线视图"],part:["结构编号"],energy:["生产者同化量",input?.unit],
    level:["营养级"],...Object.fromEntries(Array.from({length:5},(_,i)=>["eff"+(i+1),["第 "+(i+1)+" 级到第 "+(i+2)+" 级传递效率","%"]])),
    field:["视图"], altitude:["太阳高度角","°"], density:["大气相对密度"], spin:["同步自转"], earthView:["地球视角"],
    hour:["时间","时"],amplitude:["陆地温度日振幅","°C"],cap:["最高限价"],cost:["成本变化"],demand:["需求变化"],
    concentration:["外液相对浓度","%"], progress:["观察进度","%"],temperature:kind==="expansion"?["液温","°C"]:kind==="market"?["气温","°C"]:kind==="diffusion"?["水温","°C"]:["温度"],
    position:kind==="slice"?["切面位置","%"]:kind==="flux"?["轴向距离","R"]:[input?.x?.label??"位置",input?.x?.unit],half:["半衰期",input?.x?.unit],amount:["初始质量",input?.y?.unit],
    k:[input?.parameter?.label??"参数",input?.parameter?.unit],target:["目标"],step:["步骤"],n:["输入"], head:["注意力头"],
    a:["输入 a"],b:["输入 b"],known:["已知条件"],filtered:["仅匹配项"],swapped:["换门"],chosen:["所选门（-1 未选）"],trials:["试验次数"],
    base:["首级通道数"],channels:["输入通道数"],classes:["输出类别数"],valid:["无填充卷积"],
    triBase:["底","cm"],triHeight:["高","cm"],apexRatio:["顶点位置","%"],joining:["拼合进度","%"],termCount:["奇次项数"],squareAmplitude:["目标振幅"],phasePi:["观察位置","π"],
    stage:["阶段"], outcome:["本次结果"],index:[kind==="windowLab"?"水的折射率":"样本下标"],value:["样本值",input?.unit],
  };
  const options={
    population:["总体类型",["公平六面骰","公平硬币","偏斜的 0/1"]],upward:["电梯方向",["下行","上行"]],primed:["水柱",["中断","连续"]],parallel:["接线",["串联","并联"]],removedA:["元件 A",["接入","取下"]],removedB:["元件 B",["接入","取下"]],
    parts:["行波",["隐藏","展开"]],solarTide:["太阳引潮",["不计","计入"]],spin:["自转",["不转","同步"]],
    swapped:["选择",["保留原门","换门"]]
  };
  const fields={};
  for(const key of Object.keys(defaults)) {
    const match=key.match(/^(score|head[2-8]Score)(\d+)$/);
    if(match)fields[key]=metric((input.heads>1?"头 "+(match[1]==="score"?1:match[1][4])+" · ":"")+(input.tokens?.[Number(match[2])]??match[2])+"分数");
    else if(Object.hasOwn(options,key)){
      const [label,states]=options[key];fields[key]={label,states};
    }else if(Object.hasOwn(labels,key))fields[key]=metric(...labels[key]);
  }
  return fields;
}
export function buildConceptArtifact(lab) {
  const verification=verifyConcept(lab);
  if (verification && !verification.ok) {
    throw Object.assign(Error("图解未通过独立复核。"+verification.issues[0].message),
      {code:"SCENE_VERIFICATION_FAILED",verification});
  }
  assets??={
    css:["canvas","architecture","workshop","stage","trace","affine"].map(name=>readFileSync(new URL("../labs/"+name+".css",import.meta.url),"utf8")).join("\n"),
    js:buildSync({entryPoints:[fileURLToPath(new URL("../labs/browser.mjs",import.meta.url))],
      format:"iife",bundle:true,write:false,target:"es2022",minify:true}).outputFiles[0].text,
  };
  const {kind,title,defaults,quantities,input}=lab;
  const data=JSON.stringify({kind,title,defaults,quantities,input}).replaceAll("<","\\u003c");
  const main= ["binary","recursion","signal","sorting","journey","workshop"].includes(kind)||isProgramKind(kind) ? "<main data-interactive-timeline>" : "<main>";
  return {
    server:"visual",tool:kind,title,topic:title,defaults,quantities:{...observedParameters(lab),...quantities},preferenceKeys:[],
    parameterKeys:Object.keys(defaults),measurementKeys:Object.keys(quantities),summary:lab.opening,
    ...(verification && {verification}),
    scene:{type:kind,parameters:defaults,...(verification && {verification}),version:createHash("sha256").update(data).digest("hex").slice(0,20)},
    html:'<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>'+assets.css+'</style><body>'+main+'</main><script type="application/json" id="lab-data">'+data+'</script><script>'+assets.js+'</script></body></html>',
  };
}

export function conceptLesson(lab, id) {
  const steps=lab.steps.map(([key,title,text],index)=>({
    title,text,bindings:[id+"-v"+(index+1)],actions:[{kind:"plot",key}],labels:[title],
    checkpoint:index===0 && !["sequence","transformer","network","journey","workshop"].includes(lab.kind),
  }));
  const answer=[lab.opening,...steps.map(({title,text,bindings})=>canvasCue(bindings[0])+"**"+title+"**\n"+text)].join("\n\n");
  return {steps,answer};
}
