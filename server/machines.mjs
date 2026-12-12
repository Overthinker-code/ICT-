import { independentExplanation,presentationMode,shortAnswerRequested } from "./subject-tools.mjs";
import { chineseNumber } from "./experiment-input.mjs";
import { machineReading } from "../labs/machines.mjs";

const fmt=x=>String(Number(x.toPrecision(5)));
const number="(\\d*\\.?\\d+)";
const unit="(?:cm|mm|m|厘米|毫米|米)";
const lengths={mm:.1,cm:1,m:100,毫米:.1,厘米:1,米:100};
const areaUnits={"mm2":.01,"cm2":1,"m2":1e4,"平方厘米":1,"平方毫米":.01,"平方米":1e4};
const metric=(label,unit)=>({label,unit});

function parse(question,previous){
  if(typeof question!=="string"||question.length>230||!independentExplanation(question)||
    presentationMode(question)==="text"||shortAnswerRequested(question))return null;
  let q=question.normalize("NFKC").toLowerCase().replace(/[\s$]/g,"")
    .replace(/\\(?:mathrm|text)\{([^{}]+)\}/g,"$1").replace(/([cm]m?|m)\^\{?2\}?/g,"$12")
    .replace(/(?:忽略|不计|不考虑)(?:(?:动滑轮|滑轮|细绳|绳子|绳|杠杆)(?:的)?(?:自重|质量|重力|重)|摩擦(?:力|损失)?|和|及|、|的)+/g,"")
    .replace(/([一二两三四五六七八九十百千]+(?:点[零〇一二三四五六七八九]+)?)(?=(?:厘米|毫米|米|牛顿|千克|平方厘米|次|下踏板))/g,
      n=>String(chineseNumber(n)));
  if(/勿画|别画|不要图|不需要画布|只用|只要|只求|纯文字|出一道|如图|上图|根据图|图中|教材第|编程|代码|题目设计|做一道|翻译|损耗|摩擦|效率|轮重|滑轮重|绳重|自重|杠杆重|功率|动能|势能变化|加速度|匀加速|力矩平衡以外|杠杆率|杠杆交易|投资|证券|金融|风险|支点反力|轮轴|剪刀|开瓶器|独轮车|筷子|钓鱼|镊子|抽水|气压椅|空压|气缸|液面差|高度差|密度|浮力|大气压强|液压传动损失|油缸摩擦|速度比|多根|不同材质|两种装置|不同情况|真假|能不能用|物体运动方向|几个滑轮|非理想|斜面|倾斜|斜拉|反求|最小力|夹角|角度为|弹簧|滑轮组|两个滑轮|两只动滑轮|两只定滑轮|绕法|轴承|没有给|未知|条件不足|不允许|不要假设|不能假设/.test(q))return null;
  const old=previous?.kind==="machines"&&previous?.input?.machine?previous:null;
  const follow=old&&/改成|改为|调成|改到|原来|换成|换为|上次|刚才|保持|继续|再把|其他不变|还是|同样/.test(q);
  const pliers=/钳子|钳口|老虎钳|钢丝钳|钳柄|手钳/.test(q);
  const choices=[pliers||/杠杆|跷跷板|撬棍|动力臂|阻力臂/.test(q),/滑轮/.test(q),/液压|理发椅|千斤顶|帕斯卡(?:原理|定律)|(?:小活塞|大活塞).{0,15}(?:面积|压强)/.test(q)];
  if(choices.filter(Boolean).length>1)return null;
  const machine=["lever","pulley","hydraulic"][choices.indexOf(true)]??(follow?old.input.machine:null);
  if(!machine||follow&&machine!==old.input.machine||typeof machine!=="string")return null;
  const base=follow?old.defaults:{};
  const lever=machine==="lever",pulley=machine==="pulley",hydraulic=machine==="hydraulic";
  if(pliers&&/剪|切断|齿轮|扳手/.test(q)||lever&&/费力杠杆的例子|二类|三类|两端同侧|非垂直|不是垂直|斜着/.test(q))return null;
  if(pulley&&(/定滑轮/.test(q)&&/动滑轮/.test(q)&&!/换成|改成|比较|对比|区别/.test(q)||
      !/定滑轮|动滑轮/.test(q)&&!follow))return null;
  if(hydraulic&&/半径|直径|压力表|液压机的效率/.test(q))return null;
  if(!follow&&!/省|力|功|位移|支点|臂|夹|抬|重|压强|拉|伸|行程|放大|演示|实验|怎么|为何|原理|搭|画|比较|区别|可视化|调节/.test(q))return null;
  if(/(?:^|[^a-z])(?:sin|cos|tan)|力的方向与|[\-−√°×*]|分之|[一二两三四五六七八九十]倍/.test(q))return null;
  const input={machine,pliers:lever&&(pliers||!!follow&&old.input.pliers),turn:.18,
    chair:hydraulic&&(/理发椅|液压椅|升降椅/.test(q)||!!follow&&old.input.chair)};
  const defaults={progress:0};
  let rest=q;
  const measured=/\d/.test(q);
  const wantsNumber=/求出|计算|算出|多大|是多少|多少(?:牛|力|功|米|厘米|焦耳)|需要多|需要的力|应当用/.test(q);
  const ratioOnly=/几倍|比值|力比|倍率|比例/.test(q);
  const examples=[];
  let gravity;
  const g=rest.match(/(?:重力加速度|g)(?:取|为|是|=)?(\d+(?:\.\d+)?)(?:m\/s\^?2|n\/kg|米每秒平方)(?![a-z\d])/i);
  if(g){gravity=+g[1];rest=rest.replace(g[0],"#");}
  if(gravity!==undefined&&!(gravity>0&&gravity<100))return null;
  const mass=rest.match(/(\d*\.?\d+)(?:kg|千克)/);
  if(mass){
    rest=rest.replace(mass[0],"#");defaults.loadForce=Number((+mass[1]*(gravity??9.8)).toPrecision(12));
    if(gravity===undefined)examples.push("重力加速度取 9.8 m/s²");
  }else if(gravity!==undefined)return null;
  const force=rest.match(/(\d*\.?\d+)(?:牛顿|牛|n)(?![a-z/])/);
  if(force){
    if(mass)return null;
    const before=rest.slice(0,force.index).split(/[,。！？;、]/).at(-1);
    const after=rest.slice(force.index+force[0].length);
    const knownLoad=/(?:重量|重力|重物|重|负载|阻力|输出力|夹紧力|夹力|大活塞|钳口力|托起|抬起|举起|g=).{0,8}$/.test(before)||/^(?:的)?(?:重物|物体|阻力|负载|木箱|箱子)/.test(after);
    const knownEffort=/(?:握力|动力(?!臂)|输入力|手力|按压|拉力|作用力|小活塞上(?:施加|用力)?|用力|施加)(?:大小|大小为|为|是|等于|=|约为|的|约|一个|改为|换成)*$/.test(before)||/^(?:的)?(?:力|拉力|握力|动力|按压力)/.test(after);
    if(knownLoad===knownEffort)return null;
    defaults[knownLoad?"loadForce":"appliedForce"]=Number(force[1]);
    rest=rest.replace(force[0],"#");
  }
  if(!mass&&!force){
    if(follow)Object.assign(defaults,base.appliedForce!==undefined?{appliedForce:base.appliedForce}:{loadForce:base.loadForce});
    else{
      if(wantsNumber&&!ratioOnly)return null;
      defaults.loadForce=input.chair?800:hydraulic?600:pulley?100:120;
      examples.push("负载 "+defaults.loadForce+" N");
    }
  }
  if(lever){
    const pair=new RegExp(number+"(?:和|及|与|、|,)"+number+"("+unit+")");
    rest=rest.replace(pair,"$1$3和$2$3");
    const values=[...rest.matchAll(new RegExp(number+"("+unit+")(?![/a-z2])","g"))];
    let armIn=base.armIn,armOut=base.armOut;
    if(values.length===2){
      const indexIn=rest.search(/动力臂|手柄|握柄|握点|输入臂|用力点|施力点/);
      const indexOut=rest.search(/阻力臂|钳口|夹口|输出臂|负载端|夹点/);
      if(indexIn<0||indexOut<0)return null;
      const numbers=values.map(m=>+m[1]*lengths[m[2]]);
      [armIn,armOut]=indexIn<indexOut?numbers:numbers.reverse();
    }else if(values.length===1&&follow){
      const value=+values[0][1]*lengths[values[0][2]];
      if(/改.{0,3}动力臂|动力臂|手柄臂/.test(q))armIn=value;
      else if(/阻力臂|钳口臂/.test(q))armOut=value;
      else return null;
    }else if(values.length)return null;
    else if(!follow){
      if(measured||wantsNumber)return null;
      armIn=input.pliers?15:45;armOut=input.pliers?3:15;
      examples.push("两臂 "+armIn+" cm 和 "+armOut+" cm");
    }
    for(const v of values)rest=rest.replace(v[0],"#");
    if(![armIn,armOut].every(n=>n>=.1&&n<=1000)||Math.max(armIn,armOut)>8*Math.min(armIn,armOut))return null;
    Object.assign(defaults,{armIn,armOut});
  }
  if(pulley){
    const isFixed=/(?:改成|换成|换为|改为)定滑轮/.test(q)||/定滑轮/.test(q)&&!/动滑轮/.test(q);
    defaults.supports=isFixed?1:/动滑轮/.test(q)?2:base.supports;
    const distance=rest.match(new RegExp(number+"("+unit+")(?![/a-z2])"));
    if(distance){
      const preceding=rest.slice(0,distance.index);
      const n=+distance[1]*lengths[distance[2]];
      if(/(?:绳端|绳子|拉绳|自由端).{0,5}$/.test(preceding))defaults.lift=n/defaults.supports;
      else if(/提升|上升|升高|提高|抬起|提起|提到|举高|高度/.test(preceding))defaults.lift=n;
      else return null;
      rest=rest.replace(distance[0],"#");
    }else if(follow)defaults.lift=base.lift;
    else{
      if(wantsNumber&&/(?:求|多少|多大|计算).{0,6}(?:做功|功|距离|路程)|功.{0,5}多少/.test(q))return null;
      defaults.lift=50;examples.push("上升 50 cm");
    }
    if(defaults.lift<.1||defaults.lift>10000)return null;
  }
  if(hydraulic){
    const area="(?:cm2|mm2|m2|平方厘米|平方毫米|平方米)";
    rest=rest.replace(new RegExp("(?<![m\\d.])"+number+"(?:和|及|与|、|,)"+number+"("+area+")"),"$1$3和$2$3");
    const values=[...rest.matchAll(new RegExp(number+"("+area+")","g"))];
    let areaIn=base.areaIn,areaOut=base.areaOut;
    if(values.length===2){
      const si=rest.search(/小活塞|小缸|小、?大活塞|输入端/);
      const so=rest.search(/大活塞|大缸|大、?小活塞|输出端/);
      if(si<0||so<0)return null;
      const valuesCM=values.map(m=>+m[1]*areaUnits[m[2]]);
      [areaIn,areaOut]=si<so?valuesCM:valuesCM.reverse();
      if(areaIn>areaOut&&/小活塞|小缸/.test(q))return null;
    }else if(values.length===1&&follow){
      const n=+values[0][1]*areaUnits[values[0][2]];
      if(/小活塞|小缸|输入端/.test(q))areaIn=n;
      else if(/大活塞|大缸|输出端/.test(q))areaOut=n;
      else return null;
    }else if(values.length)return null;
    else if(!follow){
      if(measured||wantsNumber)return null;
      areaIn=4;areaOut=32;examples.push("活塞面积 4 cm² 和 32 cm²");
    }
    if(![areaIn,areaOut].every(n=>n>=.1&&n<=2000)||areaOut/areaIn>64||areaOut/areaIn<.25)return null;
    for(const v of values)rest=rest.replace(v[0],"#");
    const presses=rest.match(/(\d+)(?:次|下)/);
    if(presses)rest=rest.replace(presses[0],"#");
    const stroke=rest.match(new RegExp(number+"("+unit+")(?![/a-z2])"));
    if(stroke){
      if(!/(?:压入|下压|压下|踩下|按下|行程|下降|压进|下移|推进).{0,7}$/.test(rest.slice(0,stroke.index)))return null;
      rest=rest.replace(stroke[0],"#");
    }else if(!follow){
      if(wantsNumber&&/上升|移动|行程|多少次|功/.test(q))return null;
      examples.push("一次压入 8 cm");
    }
    const d=stroke?+stroke[1]*lengths[stroke[2]]:base.stroke??8;
    const strokes=presses?+presses[1]:base.strokes??(input.chair?4:1);
    if(d<.1||d>500||!Number.isInteger(strokes)||strokes<1||strokes>20)return null;
    Object.assign(defaults,{areaIn,areaOut,stroke:d,strokes});
  }
  if(/\d|°|²|未给|测量误差|换算|夹角|夹持点运动|斜向|自定义|直接给公式/.test(rest))return null;
  const f=defaults.appliedForce??defaults.loadForce;
  if(!Number.isFinite(f)||f<.01||f>100000)return null;
  defaults.progress=measured||follow?100:0;
  return {input,defaults,examples};
}

export function machinesLesson(question,previous){
  const parsed=parse(question,previous);
  if(!parsed)return null;
  const {input,defaults,examples}=parsed;
  const end=machineReading(input,{...defaults,progress:100});
  const {machine,pliers,chair}=input;
  const lever=machine==="lever",wheel=machine==="pulley";
  const {advantage,effort,outputForce,inputTravel,outputTravel,inputWork}=end;
  const fixed=defaults.supports===1;
  const lead=examples.length?"演示取"+examples.join("、")+"。":"";
  const label=pliers?"钳子 · 手柄与钳口":lever?"杠杆 · 支点与力臂":wheel?(fixed?"定滑轮":"动滑轮")+" · 力和路程":chair?"液压椅 · 逐次抬升":"液压装置 · 力与位移";
  const ratio=advantage>1?"动力臂较长，输入力只需负载的 "+fmt(100/advantage)+"%":advantage===1?"两端的力相等":"阻力臂较长，输入力反而更大";
  const known=defaults.appliedForce!==undefined;
  const forces=(pliers?"每侧握力 ":"所需输入力 ")+fmt(effort)+" N，"+(pliers?"单侧夹力 ":"输出力 ")+fmt(outputForce)+" N。";
  const why=lever?(pliers?"钳子的两片各是一根杠杆。":"杠杆在支点两侧传力。")+ratio+"。":
    wheel?(fixed?"定滑轮改变拉力方向，理想情况下不省力。":"一只动滑轮由两段绳子向上托住，匀速提升只需一半的力，绳端却要走两倍的路程。"):
    (chair?"踩踏板时，小活塞把油压进升降缸。":"小活塞推油，另一端的活塞受到液体的压力。")+"按相同的压强增量计算，输出力是输入力的 "+fmt(advantage)+" 倍。";
  const opening=why+lead+forces;
  const setup=lever?"沿圆弧切向施力，力臂就是支点到施力点的距离。力矩平衡时 $F_1l_1=F_2l_2$。两臂长分别为 "+fmt(defaults.armIn)+" cm 和 "+fmt(defaults.armOut)+" cm，力比为 "+fmt(advantage)+"。":
    wheel?"忽略绳重、轮重和摩擦，绳上张力处处相同。"+(fixed?"重物只由一段绳子悬挂，$T=G$。":"两段绳同时承重，$2T=G$，所以绳端拉力为 "+fmt(effort)+" N。"):"忽略液面高度差和损耗，活塞上压强的增量相等，$F_1/S_1=F_2/S_2$。两端面积分别为 "+fmt(defaults.areaIn)+" cm² 和 "+fmt(defaults.areaOut)+" cm²，压强增量约为 "+fmt(end.pressure)+" kPa。"+(chair?"图中只计液压部分，输入力指小活塞上的力，实际踏板还可能有杠杆。":"");
  const motion=lever?"拖动中心支点，保持总长不变，观察"+(known?"同样输入下的输出力。":"同一负载下的输入力。")+"两端转过相同角度，弧长与各自的力臂成正比。":
    wheel?(fixed?"向下拖动绿色绳端。绳长固定，重物向上移动的距离等于绳端向下移动的距离。":"向上拖动绿色绳端。轮心上升 $h$，固定端一侧缩短 $h$，另一侧必须增加 $h$，所以自由端上升 $2h$。"):
    "下压一次，输入端排出 "+fmt(defaults.stroke*defaults.areaIn)+" cm³ 的油。由 $S_1s_1=S_2s_2$，输出端上升 "+fmt(defaults.stroke/advantage)+" cm。"+
    (defaults.strokes>1?"踏板回程时入口阀打开补油，出口阀关闭防止回落。共压 "+defaults.strokes+" 次。":"");
  const work=(pliers?"按一侧计算。":"")+(lever?"示意转过 "+input.turn+" rad。":"")+"动力端"+(lever?"走过弧长 ":wheel?"拉绳 ":"累计压入 ")+fmt(inputTravel)+" cm，负载端"+(lever?"走过弧长 ":"上升 ")+fmt(outputTravel)+" cm。换算成米，理想情况下 $F_1s_1=F_2s_2$，输入和输出的功都约为 "+fmt(inputWork)+" J。";
  return {kind:"machines",title:label,input,defaults,opening,
    quantities:{[known?"outputForce":"effort"]:metric(known?(pliers?"单侧夹力":"输出力"):(pliers?"单侧握力":"输入力"),"N"),
      advantage:metric("输出力 / 输入力","倍"),inputTravel:metric(lever?"输入端弧长":wheel?"拉绳距离":"累计压入","cm"),
      outputTravel:metric(lever?"输出端弧长":"上升距离","cm"),inputWork:metric("输入功","J"),outputWork:metric("输出功","J")},
    steps:[["setup",lever?"读出力臂":wheel?"数承重绳段":"比较面积",setup],
      ["move",lever?"移动支点":wheel?"追踪绳长":"按压一次",motion],["work","核对做功",work]]};
}
