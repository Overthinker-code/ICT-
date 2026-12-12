import { independentExplanation,presentationMode,shortAnswerRequested } from "./subject-tools.mjs";
import { chineseNumber } from "./experiment-input.mjs";
import { balanceLimit,balanceReading } from "../labs/balance.mjs";

const lengths={毫米:.1,厘米:1,分米:10,米:100,mm:.1,cm:1,dm:10,m:100};
const fmt=x=>String(Number(x.toPrecision(5)));
const metric=(label,unit)=>({label,unit});

function parse(question,previous){
  if(typeof question!=="string"||question.length>215||!independentExplanation(question)||
    presentationMode(question)==="text"||shortAnswerRequested(question))return null;
  const text=question.normalize("NFKC").toLowerCase().replace(/\s/g,"")
    .replace(/重力加速度(?=(?:取|=|为|是)?\d)/g,"g")
    .replace(/(?:刻度|塑料|铝合金|量|竹|钢直|学生|格)尺/g,"直尺")
    .replace(/探出|露出/g,"伸出")
    .replace(/([一二两三四五六七八九十百千]+(?:点[零〇一二三四五六七八九]+)?)(?=厘米|毫米|分米|米|千克|克)/g,n=>String(chineseNumber(n)));
  if(/别假设|禁止假设|不(?:许|要|用|能)假设|别设|不设数值|勿假设|不能自己补|还缺|先判断能否|条件是否|数据是否|能否算|能不能算|够不够|算不算得出|压着纸|夹着纸|纸张|条件不足/.test(text))return null;
  const illustrative=/演示|示例|举例|做个例子|可调|拖动|调节|动画|举个例子|画出来|展示变化/.test(text);
  if(!illustrative&&/未给|没给|未知|未提供|没说|不清楚|不知道/.test(text))return null;
  const q=illustrative?text.replace(/(?:质量|重量|多重)(?:未给出?|没给出?|未知|未提供|没说|不清楚)|(?:没给|未给|未提供)(?:出)?(?:尺子|尺身|砝码)?的?(?:质量|重量)/g,""):text;
  const old=previous?.kind==="balance"?previous:null;
  const follow=old&&/再放|再加|加一|改到|改为|改成|移到|继续|其他不变|换成|移除|去掉/.test(q)&&/尺子|桌面|砝码|桌边|伸出/.test(q)&&
    !/(?:^|,)(?:一把|一根|一块)|均匀.{0,4}在桌/.test(q);
  if(!follow&&(!/桌|台面|平台边|水平支撑面|支承面/.test(q)||!/尺子|直尺|米尺|木尺|钢尺|一根尺|均匀尺|一把尺|木板|薄板|木条|长板|木棒|均匀杆/.test(q)||
    !/重心|力矩|临界|伸出|倾覆|翻倒|翻转|支点|平衡|倒下|掉|悬空|悬出|外推|推出|砝码|外移|探出/.test(q)))return null;
  if(/非均匀|不均匀|不均质|密度|金属球|磁铁|弹簧|杠杆|跷跷板|绳|滑轮|天平|翘翘板|斜面|倾斜|叠放|叠加|叠书|吊起|固定住|固定在|用手压|手指压|按住|用手托|向下压|外力|手施力|推力|摩擦力|速度|加速度|动量|落地|下落时间|下落轨迹|旋转角|弯曲|振动|敲击|撞击|碰撞|压强|多个支点|两块|两把|两根|悬臂梁|弹性|前端开发|交易|工具栏|游戏|任务栏|测试代码|网页|ui|软件|文案|比喻|故事|翻译|制作图标|流程图|如图|图中|未给|未知|条件不足|不要假设|不能假设|代码|编程|勿画|只要|真正掉下|掉下去的过程/.test(q))return null;
  const side=/往左|向左|从左|左(?:边|端|侧)(?:伸出|悬出|超出|推出)/.test(q)?-1:follow?old.input.side:1;
  const base=follow?old.defaults:{};
  let rest=q,g=base.gravity??9.8;
  const gravity=rest.match(/(?:重力加速度|g)(?:取|=|为|是)?(\d+(?:\.\d+)?)(?:m\/s\^?2|n\/kg)/);
  if(gravity){g=+gravity[1];rest=rest.replace(gravity[0],"#");}
  if(/[-+−×*√]|分之|半米|[一二两三四五六七八九十]倍|(?:两|三|四|多个)(?:个|块)?砝码/.test(rest))return null;
  const tokens=[...rest.matchAll(/(\d*\.?\d+)(千克|公斤|克|kg|g|厘米|毫米|分米|米|cm|mm|dm|m)(?![a-z/])/g)];
  let L,W,beamMass,over,weight,at,fromRight=false,last=0;
  for(const token of tokens){
    const pre=rest.slice(last,token.index).split(/[,。;!?、]/).at(-1);
    const post=rest.slice(token.index+token[0].length).split(/[,。;!?、]/)[0];
    const n=+token[1],unit=token[2];
    if(Object.hasOwn(lengths,unit)){
      const cm=Number((n*lengths[unit]).toPrecision(12));
      if(/(?:距|离|从)(?:尺子?|木板)?[左右]端/.test(pre)){
        if(at!==undefined)return null;
        fromRight=/右端/.test(pre);at=cm;
      }else if(/(?:伸出|悬出|推出|露出|探出|超出)/.test(pre)){
        if(over!==undefined)return null;
        over=cm;
      }else if(/(?:桌面?|平台|支承面)(?:的)?(?:长|宽)/.test(pre)){
        if(W!==undefined)return null;
        W=cm;
      }else if(/尺|长|木板|木条|薄板|木棒|杆/.test(pre)||/^(?:长)?的?(?:直尺|尺子|木板|米尺|木棒|木条|均匀)/.test(post)){
        if(L!==undefined)return null;
        L=cm;
      }else return null;
    }else{
      const grams=n*(unit==="g"||unit==="克"?1:1000);
      if(/砝码|放|加|配重|重物/.test(pre)||/^的?(?:砝码|配重|重物)/.test(post)){
        if(weight!==undefined)return null;
        weight=grams;
      }else if(/尺|木板|木条|木棒|质量|重/.test(pre)||/^的?(?:尺子|直尺|木板|木棒)/.test(post)){
        if(beamMass!==undefined)return null;
        beamMass=grams;
      }else return null;
    }
    last=token.index+token[0].length;
  }
  if(/[\d%°θ=]|一半以外/.test(rest.replace(/(\d*\.?\d+)(千克|公斤|克|kg|g|厘米|毫米|分米|米|cm|mm|dm|m)(?![a-z/])/g,"")))return null;
  const numeric=/求|算出|计算|多少|几厘米|多长|多大|多重|几克/.test(q);
  const add=/砝码|重物|配重/.test(q)&&!/不放|不加|没有砝码|去掉|移除/.test(q);
  const solveLoad=!follow&&add&&weight===undefined&&beamMass!==undefined&&over!==undefined&&
    /最多.{0,9}(?:多少克|几克|多重|质量)|砝码.{0,8}(?:临界质量|最大质量|最多多重)|临界砝码质量/.test(q);
  if(!follow&&((numeric||!illustrative&&(over!==undefined||weight||at!==undefined))&&!L&&!/米尺/.test(q)||numeric&&add&&(!beamMass||!weight&&!solveLoad)||
     numeric&&/力矩|支持力/.test(q)&&(!beamMass||over===undefined)))return null;
  const missingBeam=beamMass===undefined&&(!follow||old.input.missingBeam);
  const missingLoad=add&&weight===undefined&&!solveLoad || !!(follow&&old.input.missingLoad&&base.loadCount>1);
  const missingLength=L===undefined&&!follow&&!/米尺/.test(q);
  if(add&&(missingBeam||missingLoad)&&!illustrative&&/是否|会不会|在哪|跑到哪|能不能|能否|还会|会翻|会掉|会倒|会倾/.test(q))return null;
  L??=base.beamLength??(/米尺/.test(q)?100:Math.max(30,2.5*(over??0),1.1*(at??0)));
  W??=base.deskWidth??L*1.1;
  beamMass??=base.beamMass??100;
  if(!(L>=5&&L<=500&&W>=.15*L&&W<=1.5*L&&beamMass>=1&&beamMass<=20000&&g>0&&g<=30)||
    over!==undefined&&over>L||at!==undefined&&(!add||at>L))return null;
  if(follow&&L!==base.beamLength)return null;
  const s={beamLength:L,deskWidth:W,beamMass,gravity:g,
    offset:over===undefined?base.offset??side*(W/2-L/4):side*(over+W/2-L/2),loadCount:base.loadCount??0};
  for(let i=1;i<=3;i++){
    s["load"+i]=base["load"+i]??Math.max(1,beamMass*.5);
    s["loadAt"+i]=base["loadAt"+i]??Number((L*[0,.87,.16,.52][i]).toPrecision(12));
  }
  if(add){
    const index=follow&&/改为|改到|改成|移到/.test(q)&&s.loadCount?s.loadCount:++s.loadCount;
    if(index>3)return null;
    if(weight!==undefined)s["load"+index]=weight;
    const location=q.split(/[,。;!?、]/).find(t=>/砝码|配重|重物/.test(t))??q;
    const target=/端|正中|中央|中点|最[左右]/.test(location)?location:q;
    if(at!==undefined)s["loadAt"+index]=fromRight?L-at:at;
    else if(/最左|左端/.test(target)&&!/右端/.test(target)||/最左端/.test(target))s["loadAt"+index]=0;
    else if(/最右|右端/.test(target)&&!/左端/.test(target)||/最右端/.test(target))s["loadAt"+index]=L;
    else if(/正中|中央|中点/.test(target))s["loadAt"+index]=L/2;
    else if((numeric||weight)&&!follow)return null;
    if(solveLoad){
      const bound=balanceLimit(s);
      if(!bound)return null;
      s.load1=bound.grams;
    }
    if(s["load"+index]<1||s["load"+index]>20000)return null;
  }else if(weight!==undefined)return null;
  if(follow&&/去掉|移除/.test(q))s.loadCount=Math.max(0,s.loadCount-1);
  return {defaults:s,input:{side,board:/木板|木棒|木条|薄板|长板|均匀杆/.test(q)||!!follow&&old.input.board,
    measured:over!==undefined||!!follow&&old.input.measured,missingBeam:!!missingBeam,missingLoad,missingLength,
    solveLoad,sampleMass:s.loadCount>0&&!!(missingBeam||missingLoad)}};
}

export function balanceLesson(question,previous){
  const parsed=parse(question,previous);
  if(!parsed)return null;
  const {defaults:s,input}=parsed,m=balanceReading(s);
  if(!m)return null;
  const uniform=input.board?"均匀木板":"均匀直尺";
  const right=input.side>0,side=right?"右":"左";
  const critical=right?m.maxRight:m.maxLeft;
  const example="图中取"+uniform+"长 "+fmt(s.beamLength)+" cm、质量 "+fmt(s.beamMass)+" g，桌面宽 "+fmt(s.deskWidth)+" cm。";
  const current=m.state==="stable"?"可以保持静止。":m.state==="critical"?"正好处于临界平衡。":
    m.state==="tip"?"会向"+(m.dir<0?"左":"右")+"倾覆。":"已经离开桌面。";
  const samples=[input.missingLength?"长度 "+fmt(s.beamLength)+" cm":"",
    input.missingBeam?"尺身 "+fmt(s.beamMass)+" g":"",
    input.missingLoad&&s.loadCount===1?"砝码 "+fmt(s.load1)+" g":""].filter(Boolean);
  const limit=input.measured&&balanceLimit(s);
  const direction=s.loadAt1>s.beamLength/2?"向右":s.loadAt1<s.beamLength/2?"向左":"不";
  const shift=input.sampleMass&&s.loadCount===1?
    (direction==="不"?"砝码恰好在中点，重心位置不变。":"重心会"+direction+"移。要确定具体位置，还需要知道尺身和砝码的质量比。")+
    "可调示例取"+samples.join("、")+"，重心距左端从 "+fmt(s.beamLength/2)+" cm 变为 "+fmt(m.center)+" cm。":"";
  const opening=(input.solveLoad?"临界砝码质量约为 "+fmt(s.load1)+" g。":"")+
    (shift||(samples.length?"图中示例取"+samples.join("、")+"。":""))+
    (input.measured?(input.sampleMass?"按这个示例":"按题设")+side+"侧伸出 "+fmt(right?m.rightOver:m.leftOver)+" cm 时，"+current:"")+
    "慢慢推，每次松手后看重心的竖直投影。投影还在接触段内，桌面就能托住它。"+
    (s.loadCount?"":"只放"+uniform+"时，伸出正好一半就到了临界位置。")+
    "按图中初始设置，向"+side+"最多可伸出 "+fmt(critical)+" cm。";
  let support=example+"绿色表示实际接触段。桌面的支持力分布在接触面上，平衡时合力向上，和总重力共线。";
  if(s.loadCount){
    const loads=Array.from({length:s.loadCount},(_,i)=>fmt(s["load"+(i+1)])+" g 放在 "+fmt(s["loadAt"+(i+1)])+" cm 处");
    support+="从左端量，"+loads.join("，")+"。用 $x_G=\\sum m_i x_i/\\sum m_i$，连同尺身一起算得重心在 "+fmt(m.center)+" cm 处。";
  }
  const equal=limit?"保持伸出量不变，尺身与砝码到桌沿的力臂分别是 "+fmt(limit.armBeam)+" cm 和 "+fmt(limit.armLoad)+" cm。"+
    "两侧力矩相抵时，$m_{\\text{砝码}}/m_{\\text{尺}}="+fmt(limit.armBeam)+"/"+fmt(limit.armLoad)+"$，约为 "+fmt(limit.ratio)+"。"+
    "砝码质量超过尺身的 "+fmt(limit.ratio*100)+"%，就会向"+(limit.side<0?"左":"右")+"倾覆。":"";
  const edge="重心线刚好通过"+side+"桌沿时，支持力已移至接触段的端点。此时重力对桌沿的力臂为零。"+equal+
    (right?"右伸极限等于总长减去重心到左端的距离。":"左伸极限等于重心到左端的距离。")+"拖动砝码或点临界按钮，检查这个距离。";
  const tip="以靠近重心的桌沿为参考，重力矩 $M=mg(x_G-x_{\\text{沿}})$，向右下翻为正，向左下翻为负。平衡时，支持力矩恰好抵消重力矩。"+
    "重心线越界后，桌面只能向上推，无法提供维持平衡所需的力矩。图中冻结松手瞬间，不推算掉落轨迹。";
  return {kind:"balance",title:uniform+" · 桌沿与重心",input,defaults:s,opening,steps:[
    ["support","找实际接触段",support],["critical","看临界支点",edge],["tip","判断倾覆方向",tip]],
    quantities:{center:metric("重心距左端","cm"),support:metric("静态支持力","N"),moment:metric("桌沿重力矩","N·m"),
      maxLeft:metric("左伸极限","cm"),maxRight:metric("右伸极限","cm"),margin:metric("临界余量","cm")}};
}
