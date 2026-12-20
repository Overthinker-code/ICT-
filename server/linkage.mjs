import { independentExplanation, presentationMode, shortAnswerRequested } from "./subject-tools.mjs";
import { linkageLimits,linkageSolver } from "../labs/linkage.mjs";

const fmt=n=>String(Number(n.toPrecision(4)));
const metric=(label,unit)=>({label,unit});

function request(question,previous){
  if(typeof question!=="string"||question.length>170||!independentExplanation(question)||
    presentationMode(question)==="text"||shortAnswerRequested(question))return null;
  const q=question.normalize("NFKC").replace(/\s/g,"").replace(/(?:不是|不一定是|不等于|是不是|是否为)(?:相隔)?半圈/g,"");
  // Quantitative mechanism synthesis and unsupported variants stay with
  // the normal answer path. Never replace their dimensions by sample values.
  if(/[\d=±°√πθ×*/]|[一二两三四五六七八九十百千半](?:点(?=[零一二三四五六七八九])|厘米|毫米|分米|米|秒|分钟|度|转|牛|瓦|周)|[二两三四五六七八九十百半]圈|求解|求出|给定|已知|计算|多长|多大|多少|几度|几倍|求.{0,6}(?:角|长|传动|速度|行程|力)|条件不足|图中|如图|原图|不要假设|别画|配件|质量|动量|摩擦|碰撞|能量|阻力|扭矩|转矩|功率|自由度|受力|剪力|压力角|传动角|加速度|机械效率|偏置|偏心|双摇杆|双曲柄|多连杆|五杆|六杆|复合|空间机构|齿轮|链条|电路|传感器|电压|电流|控制器|变速器|故障|维修|损坏|不动了|刮不|异响|更换|没反应|坏了|尺寸|设计|保养|安装|雨量|品牌|买|推荐|市场|故事|文案|描写|比喻|翻译|写诗|拟人|隐喻|广告|程序|代码|算法|ui|编程|架构|软件|网页|动画库|游戏|图标|按钮|命名|成语|单词|英文|英语|策略/i.test(q))return null;
  const wiper=/雨(?:刷|刮)|刮水器/.test(q);
  const rocker=wiper||/曲柄(?:和|与|-|连杆)?摇杆|四连杆.{0,16}(?:摇杆|往复摆动|来回摆动)|曲柄.{0,9}(?:摇杆|摆动)/.test(q);
  const slider=/曲柄(?:和|与|-|连杆)?滑块|曲柄.{0,10}活塞|活塞.{0,10}曲柄|曲轴.{0,10}活塞/.test(q);
  if(!rocker&&/急回/.test(q))return null;
  if((rocker&&slider)||slider&&/燃烧|气体|做功|发动机原理|冲程|压缩|点火|活塞带动|带动曲轴|变成旋转/.test(q))return null;
  if(/流程图|时序图|系统图|电磁|反向驱动|曲柄压力机|摇杆带动曲柄|双臂|双雨刷|两把雨刷|雨刮水|电控|响声|噪音|多快|选型|只想知道|写一|画一幅画/.test(q))return null;
  const old=previous?.kind==="linkage"?previous:null;
  const follow=old&&/(?:曲柄|连杆|半径|电机|转速|马达).{0,8}(?:快|慢|调大|调小|增大|减小|加长|缩短|变长|变短|长一点|短一点|加速|减速)/.test(q);
  if(!rocker&&!slider&&!follow)return null;
  if(!follow&&!/曲柄|旋转|转动|运动|怎样动|怎么动|如何动|来回|往复|摆动|工作原理|原理|传动|连杆|转一圈|动力|一直转|不停转|曲轴/.test(q))return null;
  const mechanism=slider?"slider":rocker?"rocker":old.input.mechanism;
  if(follow&&mechanism!==old.input.mechanism)return null;
  const input=follow?old.input:{mechanism,wiper,...(slider?{}:{ground:12,arm:6.8})};
  const defaults=follow?{...old.defaults}:{radius:3.5,rod:12,angle:85,rpm:12};
  if(follow){
    const adjust=/更慢|慢一点|慢些|慢点|调小|减小|缩短|变短|短一点|减速/.test(q)?-1:1;
    const key=/快|慢|加速|减速|转速/.test(q)?"rpm":/连杆/.test(q)?"rod":"radius";
    const [min,max]=key==="rpm"?[3,30]:linkageLimits(input)[key];
    const next=defaults[key]+adjust*(key==="rpm"?3:.5);
    if(next<min||next>max)return null;
    defaults[key]=next;
  }
  return {input,defaults};
}

export function linkageLesson(question,previous){
  const match=request(question,previous);
  if(!match)return null;
  const {input,defaults}=match;
  const slider=input.mechanism==="slider",wiper=input.wiper;
  const solver=linkageSolver(input,defaults);
  const {span,period}=solver.at(defaults.angle).readings;
  const {radius,rod,rpm}=defaults;
  const title=wiper?"雨刷 · 曲柄与摇杆":slider?"曲柄滑块 · 从旋转到往复直线":"曲柄摇杆 · 从旋转到摆动";
  const opening=slider?"曲柄每转一圈，滑块沿导轨往返一次。导轨限制了运动方向，连杆把偏心销的转动变成推和拉。":
    (wiper?"以常见的单臂雨刷连杆机构为例。":"")+"曲柄转一圈，连杆就推拉摇杆一个来回。摇杆只在两个极限位置之间转动，"+(wiper?"同轴的雨刷随它往复扫动。":"电机始终沿同一方向转动。");
  const drive="拖动绿色曲柄，看末端的销沿圆周运动。角度从水平向右算起，顺时针为正。示例初始曲柄半径 "+radius+" cm、连杆长 "+rod+" cm。"+
    (slider?"滑块销只能沿穿过曲柄轴的水平导轨移动。":"两个固定轴相距 "+input.ground+" cm，蓝色摇杆长 "+input.arm+" cm。"+
      (wiper?"雨刷臂和摇杆固定在同一轴上，图中分列两侧。":""))+"橙色连杆两端都能转动，长度保持不变。";
  const turn=slider?"曲柄与连杆朝同一方向伸直时，滑块到达最右端，距曲柄轴 "+fmt(rod+radius)+" cm。此时滑块速度为零，曲柄继续转，滑块便开始向左运动。":
    "橙色连杆和曲柄同向共线时，两端伸得最远，摇杆角度达到最小值，约 "+fmt(solver.turn.value)+"°。曲柄仍在转，摇杆的角速度却在这一瞬间降为零，随后反向。";
  const sweep=(solver.reverse.angle-solver.turn.angle+360)%360;
  const reverse=(slider?
    "连杆与曲柄反向共线时，滑块距曲柄轴 "+fmt(rod-radius)+" cm。两端位置相减，行程为 $2r="+fmt(2*radius)+"$ cm。":
    "连杆与曲柄反向共线时，摇杆角度约为 "+fmt(solver.reverse.value)+"°。两端相差约 "+fmt(span)+"°，这就是"+(wiper?"雨刷":"摇杆")+"的摆幅。")+
    "曲线的两个橙点对应换向。按图中的 "+rpm+" r/min 匀速转动，每 "+fmt(period)+" 秒完成一个往返。"+
    (slider?"":"从最小摆角到最大摆角，曲柄转过 "+fmt(sweep)+"°，耗时 "+fmt(sweep/(6*rpm))+" 秒。回程只需转过 "+fmt(360-sweep)+"°，耗时 "+fmt((360-sweep)/(6*rpm))+" 秒。两次扫过相同的角度，用时较短的一程平均角速度更大。");
  return {kind:"linkage",title,input,defaults,opening,quantities:{
    ...(slider?{position:metric("滑块位置","cm"),stroke:metric("行程","cm"),speed:metric("滑块速度","cm/s")}:
      {rockAngle:metric("摇杆角度","°"),span:metric("总摆角","°"),swingSpeed:metric("摇杆角速度","°/s")}),
    rodAngle:metric("连杆倾角","°"),period:metric("往返周期","s"),travel:metric(slider?"滑块往返路程":"摇杆端往返弧长","cm")},
    steps:[["drive","跟着曲柄转",drive],["turn",slider?"到最右端":"第一次换向",turn],
      ["reverse",slider?"核对行程":"看完整摆幅",reverse]]};
}
