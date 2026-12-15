import { frameValues } from "../labs/reference-frames.mjs";

// Only bind an explicitly supplied mass, acceleration magnitude and direction.
// Leave inverse questions, signed components and multiple accelerations alone.
function liftParameters(question){
  const q=question.normalize("NFKC").replace(/\s/g,"").replaceAll("−","-");
  let personMass,liftAccel,gravity=9.8,matched=false,ok=true;
  const rest=q.replace(/(?:重力加速度|[gG])(?:=|取|为|是)?(\d+(?:\.\d+)?)(?:m\/s\^?2|米每二次方秒|米\/秒2|N\/kg)?/g,(_,n)=>{
    if(matched)ok=false;
    gravity=Number(n);matched=true;return "";
  }).replace(/(\d+(?:\.\d+)?)(?:千克|公斤|kg)/ig,(_,n)=>{
    if(personMass!=null)ok=false;
    personMass=Number(n);return "";
  }).replace(/(?:a=)?(\d+(?:\.\d+)?)(?:m\/s\^?2|米每二次方秒|米\/秒2)/ig,(_,n)=>{
    if(liftAccel!=null)ok=false;
    liftAccel=Number(n);return "";
  });
  if(!ok||/[\d=+-]|速度为|速度是|另一个|质量未知|求(?:人|电梯|加速度|质量)|失去接触|只算|仅算/.test(rest.replace(/加速度[为是]/g,"")))return;
  const down=/向下|下降|下行|下楼/.test(q),up=/向上|上升|上行|上楼/.test(q);
  if(down&&up||liftAccel==null||!up&&!down||/方向|加速度向|匀速|先.{0,8}再|公斤力|轿厢质量|电梯质量|电梯的质量/.test(q))return;
  if(!(personMass>=25&&personMass<=120&&Number.isInteger(personMass)&&liftAccel>=.5&&liftAccel<=5&&Number.isInteger(liftAccel*10)&&gravity>=9&&gravity<=10))return;
  return {personMass,liftAccel,upward:+up,gravity};
}

export function referenceFramesLesson(q){
  const lift=/电梯|升降机/.test(q)&&/失重|超重|体重|示数|称重|秤|支持力|压力/.test(q)&&!/绳|自由落体|极限|弹簧|多人|蹦|跳|加速下降.{0,5}加速上升/.test(q);
  const numbers=lift&&/\d/.test(q)?liftParameters(q):null;
  if(!numbers&&lift&&/\d|[一二两三四五六七八九十百半]+(?:千克|公斤|米每)|求.{0,6}(?:质量|加速度)|多少牛|示数是多少/.test(q))return;
  if(/倒车|沿斜面|圆环|沿圆周|卫星|磁场|电场|摩擦力|滑轮|货物|机械能|原题|地球|纬度|碰撞|反弹|证明|代码|实验报告|实测|向下抛|气压|耳朵|液压|绳断|缆断|真空|[一二三四五六七八九十](米|圈|倍|秒)/.test(q)||!numbers&&/计算|求解|[=0-9°]/.test(q))return;
  if (/单摆|摆锤|摆球|摆绳|悬点|悬线|摆长|悬挂|钉摆|摆线.{0,6}(?:偏转|偏向|偏角|碰钉)/.test(q)) return;
  const wheel=/轮胎|轮子|自行车轮|圆盘|车轮|硬币|摆线|旋轮线/.test(q)&&/边缘|圆周上|轮缘|一个点|一点|标记|红点|摆线|旋轮线/.test(q)&&/滚|摆线|旋轮线/.test(q)&&!/打滑(?!动)|滑动摩擦|空转/.test(q.replace(/不打滑/g,""));
  const disk=/转盘|旋转的?圆盘|旋转参考系/.test(q)&&/沿半径|从中心|从圆心|切换参考系/.test(q)&&/小球|直线|运动|弯|偏转|轨迹/.test(q);
  if(!wheel&&!disk&&!lift)return;
  const mode=lift?"lift":wheel?"wheel":"disk";
  const defaults={progress:0,...(lift?{personMass:60,liftAccel:2,upward:+(!/下降|向下|下行/.test(q))}:wheel?{markRadius:1,wheelRadius:1}:{angularRate:1})};
  if(numbers)Object.assign(defaults,numbers);
  const metric=(label,unit)=>({label,unit});
  const input={mode};
  const demo=lift&&frameValues(input,{...defaults,progress:12});
  const g=defaults.gravity??9.8;
  const braking=lift&&frameValues(input,{...defaults,progress:88});
  const quantities=lift?{support:metric("秤的支持力","N"),acceleration:metric("加速度（向上为正）","m/s²"),speedY:metric("竖直速度","m/s")}:
    wheel?{angleTurn:metric("已转角度","°"),pointX:metric("相对起点横坐标","m"),pointY:metric("离地高度","m"),speedRatio:metric("点速率 / 轮心速率","")}:
      {seconds:metric("经过时间","s"),rotation:metric("圆盘转角","°"),rotatingY:metric("盘面系纵坐标","m")};
  const opening=lift?"秤感受到的是支持力。质量不变，示数改变取决于加速度的方向。取向上为正，用 "+defaults.personMass+" kg 和 $g="+g+"\\,\\mathrm{m/s^2}$ 演示电梯"+(defaults.upward?"上行":"下行")+"。"+(numbers?"启动时支持力为 **"+show(demo.support)+" N**，制动时为 **"+show(braking.support)+" N**。图中各段时长为演示值。":""):
    wheel?"如果轮子沿水平面纯滚动，轮缘上的一个点会画出一条**摆线**。它绕轮心转动，同时又随着轮心向前平移。图中从最低点开始标记，轮子向右匀速滚动。":
      "从地面看是一条直线，换到随圆盘转动的坐标系，同一个小球就会走出曲线。这里忽略水平摩擦，从圆心沿初始横轴以 1 m/s 匀速推出小球，圆盘半径取 3 m。";
  const steps=lift?[
    ["start","刚启动，先看加速度","向上取正，由 $N-mg=ma$ 得 $N=m(g+a)$。按初始设置，启动时加速度为 "+demo.acceleration+" m/s²，秤的支持力为 "+show(demo.support)+" N。"],
    ["steady","速度不为零也可以不超重","匀速段加速度为零。电梯仍在运动，支持力却回到了 "+show(defaults.personMass*g)+" N。秤若按质量显示，还需要除以重力加速度。"],
    ["brake","刹车时，方向怎么判","刹车时加速度与此刻的速度反向。比较上行刹车和下行刹车，看蓝色支持力箭头与橙色重力箭头谁更长。这里用分段恒加速度近似，忽略启动瞬间的过渡。"]
  ]:wheel?[
    ["bottom","刚接触地面","轮缘最低点的转动速度相对轮心向左，抵消轮心的平移速度，所以此刻相对地面瞬时静止。下一刻离地，轨迹在这里形成尖点。"],
    ["top","从半圈看速度叠加","转到最高点时两份速度都向右，标记点的速率是轮心的两倍。降低标记半径，让点落在轮内，比较最低点和最高点的速率。"],
    ["full","转过一圈","设轮半径为 $R$、标记到轮心距离为 $r$。转过弧度 $\\theta$，轮心平移 $R\\theta$，标记点满足 $x=R\\theta-r\\sin\\theta$，$y=R-r\\cos\\theta$。一圈后横向前进 $2\\pi R$。"]
  ]:[
    ["start","先固定地面坐标","初始两套坐标重合。小球离开圆心后没有水平合力，地面系中两坐标分别为 $x=vt$，$y=0$。"],
    ["turn","保持盘面标记朝向不动","在右图，观察者与圆盘一起转。把地面坐标反向旋转 $\\omega t$，得到 $x'=vt\\cos(\\omega t)$、$y'=-vt\\sin(\\omega t)$。图中角速度以逆时针为正。"],
    ["end","把转速降到零","停止转盘后，两套坐标系里的轨迹重合。反转圆盘，两条曲线的偏转方向也会互换。图中没有给小球添加真实的横向作用力。"]
  ];
  return {kind:"referenceFrames",title:lift?"电梯里的体重秤":wheel?"一个点怎样画出摆线":"同一次运动，两个参考系",defaults,input,quantities,opening,steps};
}
const show=n=>Number(n.toFixed(6));
