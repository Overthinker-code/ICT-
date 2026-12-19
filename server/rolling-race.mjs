import {rollingControls,rollingObjects,rollingRaceReadings,rollingAnglePatch} from "../labs/rolling-race.mjs";

const names=[
  ["sphere",/实心球|均匀球|小球|钢球|球体|球形刚体|(?:^|[、,与和及])球(?=[、,与和及同沿从在])|solidball|sphere/i],
  ["disk",/硬币|圆盘|圆柱|实心滚筒|圆碟|disc|disk|cylinder/i],
  ["ring",/铁圈|圆环|薄环|铁环|薄壁筒|(?:^|[、,与和及])环(?=[、,与和及同沿从在])|hoop|thinring|(?<![a-z])ring/i],
];
const physicalExclusions=/滑块|木块|物块|方块|摆线|旋轮线|绳|滑轮|轨迹|弹簧|碰撞|相撞|撞上|拼接|圆弧|水平轨道|圆轨道|滑板|斜劈|圆锥|粘性|阻尼|滚动阻力|空气阻力|动摩擦|滑动摩擦|摩擦系数随|斜面运动|水平力|起跳|落地|飞出|抛出|推力|拉力|外力|外加|偏心|非均匀|不均匀|空心|球壳|球面|厚壁|内径|内半径|厚度|细杆|滑下|上坡|上滚|滚上|不同(?:的)?(?:半径|大小|斜面|坡度|斜率|角度|长度|高度|时间)|(?:大小|半径|直径|高度|长度|坡度|角度|起点)(?:不相同|不同|不等|不一样)|半径(?:之比|比为|翻倍|减半|相差)|初速|初始速度|初角速度|初始角速度|无摩擦|光滑|先滑|边滚边滑|打滑(?:后|时|运动)|不同步|先后释放|提前释放|不同时|frictionless|sliding|hollow|cycloid/i;
const offTopic=/不(?:用|要|必|需要).{0,5}(图|画|演示|动画|可视化)|文字即可|只[给用要]文字|不画图|别画|勿画|纯文字|不展示|求证|出题|编程|代码|翻译|如图|原图|题图|图中|求解方程|题设不足|缺少|未知|考试题|第.{1,3}题|代数|圆盘面积|体积|几何题|只要答案|只给答案|[<>≤≥±%]|[−-]\.?\d/;
const fmt=x=>Number(x.toPrecision(4));
const threshold=n=>Math.ceil(n*10000-1e-10)/10000;
const phrase="(?:均|都|各)?(?:分别)?(?:改成|换成|变为|改为|改到|调成|调到|设置为|设为|取为|为|是|取|=|:)?";
const numeric="(\\d+(?:\\.\\d+)?|\\.\\d+)";
const unit="(毫米|厘米|分米|米|mm|cm|dm|m)";
const meters={毫米:.001,厘米:.01,分米:.1,米:1,mm:.001,cm:.01,dm:.1,m:1};

function parse(question,previous){
  let q=question.normalize("NFKC").replace(/\bring\b/gi,"圆环").replace(/\s+/g,"")
    .replace(/(?:无|不)滑滚动/g,"纯滚动")
    .replace(/薄壁(?:空心)?圆[筒柱]/g,"薄壁筒");
  if(/不(?:是|够)?(?:完全)?光滑|不确定|是否光滑|光滑.{0,8}粗糙|粗糙.{0,8}光滑|先转|预先|带有转速|已经在转|自转着|转动着|光滑球|只考虑静摩擦/.test(q))return null;
  q=q.replace(/(?<![静动])(?:摩擦(?:系数|因数|力)|μ)(?:取|为|是|=|:)?(?:零|0(?:\.0+)?(?![\d.]))/g,"无摩擦");
  const free=/光滑|无摩擦|没有摩擦|不计摩擦|不考虑摩擦|忽略摩擦|frictionless/i.test(q);
  let exclusions=q.replace(/(坡|斜面)上滚下/g,"$1滚下").replace(/(?:不计|忽略)(?:空气|滚动)阻力|无初速(?:度)?|(?:不会|不发生|没有|无|不|避免)(?:打滑|滑动)/g,"");
  if(free)exclusions=exclusions.replace(/光滑|无摩擦|frictionless|滑下/gi,"");
  if(offTopic.test(q)||physicalExclusions.test(exclusions)||
      /弧度|rad|负\.?\d|负的|滚到山顶|环形轨道|偏轴|非匀质|轨道不平|受力图|粗糙程度不同|先后出发|不是纯滚动|滑动和滚动|先滚后滑|滑滚|既滚又滑|停止后|滚出|斜面底端之后|角动量|相遇|变速斜面|反弹|degrees?per/i.test(exclusions))return null;
  const prior=previous?.kind==="rollingRace" && Array.isArray(previous.input?.bodies)?previous:null;
  const follow=prior && /改|换|继续|那|如果|保持|接着|沿用|刚才|前面|再|调|呢|加入|增加|不变/.test(q) &&
    /坡长|坡高|高度|落差|斜面|角度|倾角|坡角|半径|直径|重力加速度|圆盘|硬币|铁圈|实心球|圆柱|圆环|薄环|静摩擦|动能|无摩擦|光滑|纯滚动/.test(q);
  const smooth=free||!!(follow&&prior.defaults?.smooth===1&&!/粗糙|纯滚动|静摩擦|μ_?s/i.test(q));
  const ramp=/同坡|同样的坡|同一(?:个|条)?坡|斜面|斜坡|坡道|坡面|下坡|坡底|坡顶|坡角|倾角|坡长|沿坡|滚下|incline|ramp|downhill/i.test(q);
  const rolling=/静止释放|滚|到(?:达)?(?:底|终点|坡底)|下坡|先到|谁快|更快|哪个快|谁先|roll|faster|race/i.test(q)||
    smooth&&/释放|滑下|下滑|打滑|平移|自转|slide/i.test(q);
  if(!follow && (!ramp||!rolling))return null;
  const found=names.map(([id,re])=>({id,index:q.search(re)})).filter(x=>x.index!==-1).sort((a,b)=>a.index-b.index);
  let bodies=found.map(x=>x.id);
  const labels=follow?{...prior.input.labels}:{};
  if(/圆柱|cylinder/i.test(q))labels.disk="实心圆柱";
  else if(/圆盘|disk|disc/i.test(q))labels.disk="圆盘";
  if(/薄壁筒/.test(q))labels.ring="薄壁圆筒";
  else if(/圆环|薄环/.test(q))labels.ring="圆环";
  if(/硬币/.test(q))labels.disk="硬币";
  if(/铁圈/.test(q))labels.ring="铁圈";
  if(/硬币/.test(q)&&/圆盘|圆柱|平放|滑行|平躺|躺着|倒下|侧翻|倒地|平着|翻滚/.test(q))return null;
  if(/圆盘/.test(q)&&/圆柱/.test(q)||/铁圈/.test(q)&&/圆环|薄环|薄壁筒/.test(q))return null;
  if(follow && bodies.length<2){
    if(!bodies.length)bodies=prior.input.bodies.slice();
    else if(/加入|加上|增加|再加/.test(q))bodies=Array.from(new Set([...prior.input.bodies,...bodies]));
    else return null;
  }
  if(bodies.length<2||bodies.length>3||bodies.some(key=>!Object.hasOwn(rollingObjects,key))||new Set(bodies).size!==bodies.length)return null;
  // A position reached by one wheel fixes the common time, not necessarily the ramp length.
  let target;
  const checkpoint=/(实心球|小球|球|实心圆柱|圆柱|圆盘|硬币|盘|铁圈|铁环|圆环|薄环|环)(?:先|已经|刚好|恰好)?(?:滚|走|行驶|行|前进|滑行|运动|移动|到达|到)(?:完|到|过|出|至)?了?(\d+(?:\.\d+)?)(毫米|厘米|分米|米|mm|cm|dm|m)(?=时|的?时候|处|后|[,。?]|$)/i;
  q=q.replace(checkpoint,(_,name,distance,u)=>{
    const id=/环|圈/.test(name)?"ring":/球/.test(name)?"sphere":"disk";
    target={id,distance:Number(distance)*meters[u.toLowerCase()]};
    return "#";
  });
  if(target&&(!bodies.includes(target.id)||!(target.distance>0)||smooth))return null;
  const values={};
  let invalid=false;
  function assign(key,x){
    if(!Number.isFinite(x)||values[key]!=null&&Math.abs(values[key]-x)>1e-12)invalid=true;
    values[key]=x;
    return "#";
  }
  function metric(key,value,u){
    const n=Number(value)*meters[u.toLowerCase()];
    return /长|斜[坡面]|l/i.test(key)?assign("slopeLength",n):assign("wheelRadius",key==="直径"?n/2:n);
  }
  // A vertical drop fixes the energy, not the path length. Consume this
  // dimension before the generic "3 m 的斜面" pattern can treat it as L.
  q=q.replace(new RegExp("(?:竖直(?:落差|高度|高度差)|垂直(?:落差|高度|高度差)|落差|高度差|坡高|高度|斜[坡面]高|(?<![a-z])h)"+phrase+numeric+unit,"gi"),
      (_,n,u)=>assign("drop",+n*meters[u.toLowerCase()]))
    .replace(new RegExp(numeric+unit+"(?:的)?高(?:处|度|的?斜[面坡]|点|台)?","gi"),
      (_,n,u)=>assign("drop",+n*meters[u.toLowerCase()]));
  if(/垂直高度|竖直高度|高度差|坡高|落差|高处/.test(q))return null;
  q=q.replace(/(?:初|高)[1-3](?!\d)|(?:[1-9]|1[012])年级|(?<![\d.])[23](?:个|种|只)(?![毫厘分]?米)/g,"")
    .replace(new RegExp("(半径|直径|坡长|斜面(?:的)?长(?:度)?|斜坡长(?:度)?|[rl])"+phrase+numeric+unit,"gi"),
      (_,key,value,u)=>metric(key,value,u))
    .replace(new RegExp(numeric+unit+"(?:的)?(半径|直径|(?:长)?(?:的)?斜[坡面]|坡长)","gi"),
      (_,value,u,key)=>metric(key,value,u))
    .replace(new RegExp("(?:(?:斜面)?(?:倾角|坡角|角度)|[θα])"+phrase+numeric+"(?:°|度)?","gi"),
      (_,v)=>assign("slopeAngle",+v))
    .replace(new RegExp(numeric+"(?:°|度)","g"),(_,v)=>assign("slopeAngle",+v))
    .replace(new RegExp("(?:重力加速度|g)"+phrase+numeric+"(?:m/s\\^?2|米/秒(?:的平方|2))?","gi"),
      (_,v)=>assign("accelG",+v))
    .replace(new RegExp("(?:静摩擦(?:系数|因数)|μ_?s)"+phrase+numeric,"gi"),
      (_,v)=>assign("staticFriction",+v));
  // A dangling unit or digit means there is a second quantity, malformed
  // unit or unsupported constraint. Do not silently use a sample value.
  if(invalid||/#(?:[厘毫分]?米|秒|度|m|cm|kg|s\b|\/|\.{2})/i.test(q)||
      /\d|[=°]|[零一二两三四五六七八九十百千万负半]+(?:度|秒|倍|圈|[厘毫分]?米)|坡度为|增大到原来|变为原来|负数|减半|两倍|翻倍|倍长|(?:半径|坡长|角度|坡角|倾角|静摩擦系数|重力加速度)(?:为|取|改为)(?!#)[^#]/.test(q))return null;
  const {drop,staticFriction=follow&&!smooth?prior.input.staticFriction:undefined,...parameters}=values;
  if(staticFriction!=null&&!(Number.isFinite(staticFriction)&&staticFriction>=0))return null;
  if(smooth&&staticFriction>0)return null;
  const defaults={slopeAngle:22,slopeLength:4,wheelRadius:.2,accelG:9.8,...(follow?prior.defaults:null),...parameters,raceProgress:0};
  const height=drop??(follow&&parameters.slopeLength==null?prior.input.verticalDrop:undefined);
  let exampleAngle=false;
  if(height!=null){
    if(!(height>0&&Number.isFinite(height)))return null;
    if(parameters.slopeLength!=null){
      if(parameters.slopeAngle==null)defaults.slopeAngle=Math.asin(height/parameters.slopeLength)*180/Math.PI;
      if(Math.abs(parameters.slopeLength*Math.sin(defaults.slopeAngle*Math.PI/180)-height)>1e-7)return null;
    }else{
      if(!follow&&parameters.slopeAngle==null){
        // With only h given there is no unique arrival time. Pick an
        // illustrative angle in the supported length interval and say so.
        defaults.slopeAngle=height<.05?1:height<=50?30:75;
        exampleAngle=true;
      }else if(follow&&parameters.slopeAngle==null)exampleAngle=!!prior.input.exampleAngle;
      defaults.slopeLength=Number((height/Math.sin(defaults.slopeAngle*Math.PI/180)).toPrecision(15));
    }
  }
  if(target){
    const fastest=Math.min(...bodies.map(id=>rollingObjects[id].k));
    const finish=target.distance*(1+rollingObjects[target.id].k)/(1+fastest);
    if(height==null&&parameters.slopeLength===undefined&&!follow)defaults.slopeLength=finish;
    if(finish>defaults.slopeLength+1e-10)return null;
  }
  if(smooth)defaults.smooth=1;
  else delete defaults.smooth;
  if(Object.entries(rollingControls).some(([key,[,lo,hi]])=>!Number.isFinite(defaults[key])||defaults[key]<lo||defaults[key]>hi))return null;
  return {defaults,input:{bodies,labels,...(height!=null?{verticalDrop:height,exampleAngle}:{}),...(target?{target}:{}),...(smooth?{smooth:true}:staticFriction!=null?{staticFriction}:{})},follow};
}

// Recompute from the drop in potential energy per unit mass. This check
// uses average speed and the universal circumference, not the renderer’s
// acceleration, angle, finish progress or reported turn count.
export function verifyRollingTurns(state,input,frame) {
  const {slopeLength:L,slopeAngle,wheelRadius:R,accelG:g,raceProgress}=state;
  const k={sphere:2/5,disk:1/2,ring:1};
  const smooth=input.smooth&&state.smooth!==0;
  const theta=slopeAngle*Math.PI/180;
  const shares=input.bodies.map(id=>k[id]);
  const blocked=!smooth&&input.staticFriction!=null&&
    shares.some(r=>input.staticFriction+1e-12<Math.tan(theta)*r/(1+r));
  function check(ok){
    if(!ok)throw Error("请核对同一时刻的位移、共同半径和各物体的累计圈数。");
  }
  const close=(a,b)=>check(Number.isFinite(a)&&Number.isFinite(b)&&
    Math.abs(a-b)<=1e-10*Math.max(1,Math.abs(a),Math.abs(b)));
  check(R>0&&L>0&&g>0&&raceProgress>=0&&raceProgress<=100&&
    !frame.blocked===!blocked&&frame.bodies.length===shares.length);
  if(blocked){
    check(frame.bodies.every(b=>b.turns==null));
    return;
  }
  const bottom=shares.map(r=>Math.sqrt(2*g*L*Math.sin(theta)/(smooth?1:1+r)));
  const times=bottom.map(v=>2*L/v);
  const t=Math.max(...times)*raceProgress/100;
  close(frame.raceTime,t);
  close(frame.first,Math.min(...times));
  close(frame.last,Math.max(...times));
  frame.bodies.forEach((b,i)=>{
    check(input.bodies[i]===b.id);
    const elapsed=Math.min(t,times[i]);
    const distance=bottom[i]*(elapsed/times[i])*elapsed/2;
    const turns=smooth?0:distance/(2*Math.PI*R);
    close(b.arrival,times[i]);
    close(b.distance,distance);
    close(b.turns,turns);
    close(b.rotation,2*Math.PI*turns);
    close(b.omega*elapsed/2,2*Math.PI*turns);
  });
}

export function rollingComparison(state,input) {
  function capture(s) {
    const frame=rollingRaceReadings(s,input);
    verifyRollingTurns(s,input,frame);
    return frame;
  }
  const now=capture(state);
  if(now.smooth||now.blocked)return null;
  const clock=capture({...state,raceProgress:100*now.first/now.last});
  const finish=capture({...state,raceProgress:100});
  const [,min,max,step]=rollingControls.wheelRadius;
  const R=state.wheelRadius;
  const trial=R<=max/2?2*R:R/2;
  const radius=Number(Math.min(max,Math.max(min,step*Math.round(trial/step))).toPrecision(10));
  const changed=capture({...state,raceProgress:100,wheelRadius:radius});
  const row=b=>({id:b.id,name:b.name,distance:b.distance,turns:b.turns,arrival:b.arrival});
  return {radius:R,length:state.slopeLength,
    now:{time:now.raceTime,lanes:now.bodies.map(row)},
    first:{time:clock.raceTime,lanes:clock.bodies.map(row)},
    finish:finish.bodies.map(row),resized:{radius,lanes:changed.bodies.map(row)}};
}

export function rollingRaceLesson(question,previous){
  if(typeof question!=="string"||question.length>220)return null;
  const plan=parse(question,previous);
  if(!plan)return null;
  const {defaults:s,input,follow}=plan;
  const m=rollingRaceReadings(s,input);
  const order=m.bodies.slice().sort((a,b)=>a.k-b.k);
  const first=order[0],last=order.at(-1);
  const thresholdText=order.map(b=>b.name+" "+threshold(b.needed)).join("，");
  const geometry=input.verticalDrop!=null?"垂直落差 $h="+fmt(input.verticalDrop)+"\\,\\mathrm{m}$，坡长 $L=h/\\sin\\theta$。"+
    (input.exampleAngle?"题目未给坡角，以下用时以 "+s.slopeAngle+"° 为例。":""):"";
  const setup=geometry+(input.labels.disk==="硬币"?"假设硬币立起，沿边缘滚动。":"")+(follow?"沿用上次比较，":"")+"演示取同一条长 "+fmt(s.slopeLength)+" m、坡角 "+fmt(s.slopeAngle)+"° 的固定斜面，半径均为 "+s.wheelRadius+" m，"+
    "$g="+s.accelG+"\\,\\mathrm{m/s^2}$。各物体从静止同时释放，忽略滚动阻力和空气阻力。"+
    order.filter(b=>b.id!=="ring").map(b=>b.name).join("和")+"按均匀实心体处理"+
    (order.some(b=>b.id==="ring")?"，"+last.name+"按薄环处理。":"。");
  const friction="沿坡向上的静摩擦力提供转动力矩。"+(input.smooth?"":"令 $k=I/(mR^2)$，")+"由 $fR=Ia/R$ 和 $mg\\sin\\theta-f=ma$ 得 "+
    "$\\mu_s\\geq \\dfrac{k}{1+k}\\tan\\theta$。各自所需的最小静摩擦因数（向上取四位小数）为 "+thresholdText+"。";
  const base={kind:"rollingRace",title:order.map(b=>b.name).join("与")+" · 同坡滚动",defaults:s,input,
    quantities:{...(input.verticalDrop!=null?{verticalDrop:{label:"垂直落差",unit:"m"}}:{}),distanceGap:{label:"沿坡位移差",unit:"m"},raceTime:{label:"已用时间",unit:"s"},arrivalGap:{label:"首尾用时差",unit:"s"},minFriction:{label:"最低静摩擦因数"}}};
  if(input.smooth){
    const distance=order.map(b=>b.name+" "+fmt(s.slopeLength/(1+b.k))+" m").join("，");
    base.quantities.minFriction.label="纯滚动所需 μₛ";
    return {...base,title:"光滑斜面 · 滑动与纯滚动",
      opening:"**同时到底，运动中都在打滑。** 完全光滑意味着没有摩擦。从静止释放后，各物体都有沿坡速度，却不会开始自转。"+setup,
      steps:[
        ["initial","谁提供转动力矩","重力作用线通过质心，斜面的支持力沿接触半径指向质心。两者对质心的力矩都为零，初始角速度为零，因此 $\\omega=0$。"],
        ["glide","看白点的朝向","拖动时间轴，物体中心向下移动，白点却始终朝向原来的方向。接触点相对坡面的速度为 $v-R\\omega=v$。释放瞬间速度为零，一旦运动起来就不满足无滑动条件。"],
        ["end","比较到达时间","沿坡方向仅有重力分量，$a=g\\sin\\theta$。走完坡长 $L$ 都需要 $t=\\sqrt{2L/(g\\sin\\theta)}$，本例约 "+fmt(m.last)+" s。损失的重力势能全部转化为平动动能。"],
        ["contrast","同一时刻，换成纯滚动","把条件改成静摩擦足够，从静止重新比较。令 $k=I/(mR^2)$，此时 $a=g\\sin\\theta/(1+k)$。在光滑斜面刚好到底的时刻，纯滚动的位移是 $L/(1+k)$，分别为"+distance+"。"+friction],
      ]};
  }
  if(m.blocked){
    const slips=order.filter(b=>b.slips).map(b=>b.name).join("、");
    const limit=Math.atan(input.staticFriction*(1+last.k)/last.k)*180/Math.PI;
    const reduced=Math.floor(limit*10)/10;
    if(reduced>=1&&rollingAnglePatch(s,reduced,input).slopeAngle<=reduced+1e-9)input.testAngle=reduced;
    return {...base,
      opening:"给定静摩擦因数 "+input.staticFriction+" 时，"+slips+" 无法保持纯滚动。实际到达顺序还取决于打滑后的摩擦，不能用纯滚动结果代替。"+setup,
      steps:[["initial","检查每条赛道",friction],
      ["boundary","让所有物体都能纯滚动","坡角上限由 "+last.name+" 决定，约为 "+fmt(limit)+"°。"+
        (input.testAngle?"把坡角减至 "+reduced+"°，"+(input.verticalDrop!=null?"保持落差，由新角度换算坡长":"其余条件不变")+"，再播放比较。":"当前系数过小，画布可调范围内无法让所有物体纯滚动。")]]};
  }
  const atFirst=rollingRaceReadings({...s,raceProgress:first.finishProgress},input);
  const positions=atFirst.bodies.filter(b=>!b.arrived).map(b=>b.name+"还差 "+fmt(s.slopeLength-b.distance)+" m").join("，");
  let snapshot="";
  if(input.target) {
    const ref=order.find(b=>b.id===input.target.id);
    s.raceProgress=ref.finishProgress*Math.sqrt(input.target.distance/s.slopeLength);
    const frame=rollingRaceReadings(s,input);
    snapshot="**"+ref.name+"走完 "+fmt(input.target.distance)+" m 时，"+
      frame.bodies.filter(b=>b.id!==ref.id).map(b=>b.name+"走了 "+fmt(b.distance)+" m").join("，")+
      "。** 从静止同时释放，同一时刻位移之比等于加速度之比，"+
      "即 $s_i/s_j=(1+k_j)/(1+k_i)$，不需要给定坡角。画布从这一刻暂停，可回到起点重放。\n\n";
  }
  const witness=rollingComparison(s,input);
  const turns=lanes=>lanes.map(b=>b.name+" "+fmt(b.turns)+" 圈").join("，");
  const samePath="各自走完 "+fmt(witness.length)+" m 时，半径相同，累计圈数也相同，"+
    "都是 $N=L/(2\\pi R)\\approx "+fmt(witness.finish[0].turns)+"$ 圈。";
  const sameTime="同一时刻比较，在约 "+fmt(witness.first.time)+" s 时，"+
    witness.first.lanes.map(b=>b.name+"走 "+fmt(b.distance)+" m，累计 "+fmt(b.turns)+" 圈").join("；")+"。";
  const resize="“半径”是所有赛道共用的滑杆。在终点把共同半径从 "+witness.radius+" m 调到 "+
    witness.resized.radius+" m，"+turns(witness.resized.lanes)+"，各自用时不变。";
  if(input.target)snapshot+="此时的累计转数为"+turns(witness.now.lanes)+"。\n\n";
  const speeds=order.map(b=>b.name+" "+fmt(Math.sqrt(2*m.energy/(1+b.k)))+" m/s").join("，");
  const energy=order.map(b=>b.name+" "+fmt(100*b.k/(1+b.k))+"%").join("，");
  return {...base,
    opening:snapshot+"**"+first.name+"先到底。** 假设静摩擦足够，始终纯滚动。"+setup+samePath+"各自到底时的速率为 "+speeds+"。"+order.map(b=>b.name+"用时 "+fmt(b.arrival)+" s").join("，")+"。",
    steps:[
      ["initial","质量分布决定加速度","比较 $k=I/(mR^2)$。"+order.map(b=>b.name+"为 "+rollingObjects[b.id].fraction).join("，")+"。"+
        "同一坡角下，$a=g\\sin\\theta/(1+k)$，所以"+first.name+"的加速度最大。拖动任一物体，其他物体按同一时钟移动。选 0.5× 慢放，观察白点转过的角度。"],
      ["first","在"+first.name+"到达时暂停","从静止出发，沿坡位移 $s=at^2/2$，到达时间 $t=\\sqrt{2L/a}$。"+
        sameTime+positions+"。纯滚动满足 $s=R\\varphi$，累计圈数 $N=s/(2\\pi R)$。同半径时，走得越远，圈数越多。"],
      ["end","比较到达时的动能分配","先到者保留触线瞬间的读数。各自降落同一高度，单位质量释放的势能相同。由 $v=R\\omega$ 和 $mgh=mv^2/2+I\\omega^2/2$ 得转动动能占比为 $k/(1+k)$，"+
        energy+"。由此得底速 $v=\\sqrt{2gh/(1+k)}$。落差相同时，改变坡角会改变用时，底速不变。"+resize],
      ["friction","静摩擦足够吗",friction+(input.staticFriction!=null?"题设给定 "+input.staticFriction+"，满足条件。":"增大坡角，所需的静摩擦因数会增加。")],
    ]};
}
