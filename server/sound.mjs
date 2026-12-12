import {soundReading} from "../labs/sound.mjs";

const rejected=/鼓槌|鼓面|敲鼓|米粒|鼓皮|打鼓|大鼓|鼓棒|气压|飞机|头晕|耳鸣|听力下降|发炎|耳闷|发闷|吞咽|损伤|治疗|疼|痛|疾病|耳聋|医学|耳压|人工耳蜗|分贝|听阈|超声|次声|噪声|耳机|降噪|骨传导|回声|反射|驻波|衍射|干涉|拍频|多普勒|雷声|水下|真空|横波|弹簧|声速测量|计算题|共振|测量值|化学|程序|代码|录音软件|权限|设置|品牌|选购|推荐|对比|比较|区别|翻译|故事|写一|文章|诗句|选择题|电容|静电|压电|功率|声强|相位差|相位角|声压级|高考|方程|证明|[=<＞]/i;

export function soundLesson(question,previous) {
  const q=question.normalize("NFKC").replace(/\s/g,"");
  if(q.length>175||rejected.test(q))return;
  const hearing=/鼓膜|耳蜗|听小骨|内耳|听神经|听觉信号|听觉的形成|声.{0,7}(?:耳朵|听觉)|耳朵.{0,10}(?:响声|听|声音)|人(?:是)?怎么听|人为什么能听/.test(q);
  const speaker=/扬声器|喇叭|音箱/.test(q);
  const mic=/麦克风|话筒/.test(q);
  const propagation=/空气.{0,16}(?:声波|声音)|声(?:音|波).{0,16}(?:空气|纵波|疏密|分子|质点)/.test(q);
  const prior=previous?.kind==="sound"&&/频率|Hz|赫兹|声速|声源/.test(q)&&/继续|刚才|把频率|换成|调到|升到|声速改|改成|声源频率/.test(q)?previous:null;
  if(!mic&&!speaker&&!hearing&&!propagation&&!prior)return;
  if(/词义|成语|响度和音调|题设|原题|故障|维修|场景设计|上网|用英语|用英文|水中|多远|距离|声速.*多少|反射面|谱线|分辨率|反向|不要画|不用图|只用文字/.test(q))return;
  if(mic&&(speaker||hearing)||speaker&&hearing)return;
  if(!prior&&!/怎么|为什么|怎样|如何|原理|讲|演示|振动|示意|关系|传递|可视化|过程|形成|动画|展示|传播|画/.test(q))return;
  const mode=hearing?"ear":speaker?"speaker":mic?"mic":propagation?"air":prior.input.mode;
  const defaults={phase:0,focus:0,frequency:500,soundSpeed:340,drive:65,...(prior?.input.mode===mode?prior.defaults:{})};
  let invalid=false;
  const seen=new Set();
  const rest=q.replace(/(\d+(?:\.\d+)?)(hz|赫兹|m\/s|米每秒)/gi,(_,n,unit)=>{
    const key=/赫兹|hz/i.test(unit)?"frequency":"soundSpeed";
    if(seen.has(key))invalid=true;
    seen.add(key);defaults[key]=Number(n);return "";
  });
  const {frequency:f,soundSpeed:v}=defaults;
  if(invalid||/[\d±−+/-]|(?:百|千|万)(?:赫|米)|赫兹|求出|求解|未知|多少秒|多长时间|几秒|相距|每秒振动/.test(rest)||
     !(f>=200&&f<=1000&&Number.isInteger(f)&&v>=300&&v<=380&&Number.isInteger(v)))return;
  const value=soundReading(defaults);
  const air=["air","追踪一小团空气","向右传播的是疏密变化。橙点标记同一小团空气，它只在平衡位置附近往复。拖动画面走过一个周期，橙点会回到原处，密集区却向右前进一个波长。"];
  const spacing=["spacing","把频率与波长连起来","同样的空气里，波速保持不变。相邻密集区的间距 $\\lambda=v/f$。以图中的初始设置，$v="+v+"\\,\\mathrm{m/s}$、$f="+f+"\\,\\mathrm{Hz}$，得到 $\\lambda\\approx"+Number(value.wavelength.toPrecision(4))+"\\,\\mathrm{m}$。把频率调高，密集区会靠近。"];
  const motion=["source","振膜推挤空气","膜片向前推时，紧邻的空气被挤密。膜片后退时，附近的空气变稀。疏密交替沿振动方向传开，这就是纵波。"];
  const steps=mode==="ear"?[air,
    ["membrane","耳道末端的鼓膜","声波沿外耳道到达鼓膜。鼓膜两侧的交变压差让薄膜来回振动。这一步把空气中的压强变化变成了鼓膜的机械运动。"],
    ["bones","三块听小骨怎样传力","从鼓膜到内耳，依次经过锤骨、砧骨和镫骨。杠杆作用和鼓膜与卵圆窗的有效面积差，使镫骨能以较大的压强推动内耳液体。这个过程没有凭空增加能量。"],
    ["cochlea","振动如何变成听觉信号","镫骨推动卵圆窗，耳蜗内液体的波动带动基底膜。毛细胞的纤毛弯曲，机械刺激转为电信号，再经听神经传到大脑。图中的脉冲只标明信号方向，不代表真实放电频率。"]]:
    mode==="mic"?[air,["membrane","声压推动振膜","看右侧的薄膜。声压变化让它振动，连在它上面的线圈也跟着在磁隙中往复。"],
      ["coil","线圈输出交变电压","在线圈切割磁感线的过程中产生感应电动势。运动方向反转，感应电压的极性也反转。开路时也能有电压，接通负载后才有输出电流。"],spacing]:
    mode==="speaker"?[["coil","电信号驱动音圈","线圈处在永磁体的磁场中，交变电流通过时受到的安培力不断换向。音圈带动相连的振膜做往复运动。"],motion,air,spacing]:[motion,air,spacing];
  const opening={
    ear:"空气里的疏密变化先推动鼓膜，三块听小骨把振动传到耳蜗。到了耳蜗，感觉细胞才把机械刺激转成听觉信号。",
    speaker:"以动圈扬声器为例，交变电流使磁场中的线圈往复运动，带动振膜，向外发出声波。",
    mic:"以动圈麦克风为例，空气里的声压变化推动振膜，振膜带着线圈在磁场中运动，产生随声音变化的电压。",
    air:"空气中的声波是纵波。空气在原处附近来回振动，疏密变化却能向远处传播。"
  }[mode];
  return {kind:"sound",title:({ear:"从声波到听觉",speaker:"扬声器怎样发声",mic:"声音怎样转成电信号",air:"空气怎样传递声音"})[mode],
    input:{mode,stages:steps.map(([key,title])=>({key,title}))},defaults,opening:opening+" 这里把振动放慢并放大，图中的波长读数只用于空气段。",
    quantities:{wavelength:{label:"空气中的波长",unit:"m"},period:{label:"每个周期",unit:"ms"}},steps};
}
