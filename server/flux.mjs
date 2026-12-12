// Conceptual induction only. Calculations with specified geometry, wiring,
// resistance or field data need a dedicated circuit/geometry model.
export function fluxLesson(question,previous){
  if(typeof question!=="string" || question.length>170)return null;
  const q=question.normalize("NFKC").replace(/\s+/g,"");
  if(!q || /只(?:要|用|需)|仅用|纯文|一句话|翻译|英语|英文|不.{0,4}(?:图|画|演示|可视化)|别画|别演示|不要实验|编程|代码|证明|推导|解题|算出|求解|几安|多少(?:安|伏|牛|瓦)|题图|图中|如图|并网|购[买置]|维修|保养|柴油|汽油|多少钱|型号|选型|额定|接地|配线|绕制|转子绕组|电容器|电磁铁|励磁|磁悬浮|马达|磁场强度|频率为/.test(q))return null;
  if(/电动机|直流|整流|换向器|涡流|电磁炮|导轨|切割|导体棒|线框平移|悬挂|另一线圈|两个线圈|变压器|电容|自感|互感|电感|开路|断开|不闭合|断路|电阻|匝数|磁感应强度为|电功率|能量守恒|效率|有效值|相位差|铁芯|三相|穿过线圈|穿出线圈|穿越线圈|自由落|落下|下落|完全插入|两个磁铁|多块|超导|真实结构|机械结构|齿轮比|传动比/.test(q))return null;
  const generator=/发电机|手摇发电|交流发电|线圈.{0,12}(?:转动|旋转|匀速转)|(?:转动|旋转).{0,4}线圈/.test(q)
    && /发电原理|发电机(?:是)?(?:怎么|如何|原理|的原理)|手摇发电|转动|旋转|感应|交流|磁通|电流|电压|电动势/.test(q);
  const magnet=/(?:磁铁|磁石|条形磁体|永磁体|条形磁棒|磁棒|磁极|磁体|[NS]极)/i.test(q)&&/线圈|螺线管/.test(q)
    && /靠近|推近|接近|靠拢|移近|拉开|远离|移开|拉远|抽出|拔出|抽走|移走|静止|不动|停住|来回|前后|快慢|运动/.test(q);
  const follow=previous?.kind==="flux" && /^(?:接着|继续|沿用|那|再|如果|把|刚才|改为|换成|现在|假如|若)|其余不变/.test(q)
    && /转速|转快|转慢|速度|加快|减慢|加倍|减半|翻倍|磁极|调头|南极|北极|[NS]极|反过来/.test(q)
    && !/另一|新题|重来|重新开始|别的|不沿用|惯性|汽车|光速|声速|摆速|波速/.test(q);
  if(generator && magnet || !generator && !magnet && !follow)return null;
  const mode=generator?"generator":magnet?"magnet":previous.input?.mode;
  if(!["generator","magnet"].includes(mode))return null;
  const rotating=mode==="generator";
  const prior=follow && previous.input?.mode===mode ? previous.defaults:null;
  if(!prior && /刚才|上题|刚刚|沿用|保持原|其余不变|上一个/.test(q))return null;
  if(rotating && /反转|反向转|逆时针|反过来转|反过来呢|发电机.{0,4}原理图|转动磁铁|磁铁转|磁铁旋转|固定线圈|转子结构/.test(q))return null;
  if(!rotating && /转速|旋转|转快|转慢|反过来转|串联|并联|往下掉|摩擦|电功|断续|交变磁场/.test(q))return null;
  const faster=/翻倍|加倍|(?:变成|变为|调到|改为|调成|改成|原来(?:的)?)?(?:2|两)倍/.test(q);
  const slower=/减半|一半|0\.5倍/.test(q);
  const residual=q.replace(/0\.5倍|2倍/g,"");
  if(faster&&slower || /\d|[=°]|[三四五六七八九十百]倍|[一二两三四五六七八九十百](?:伏|安|匝|米|秒|度)|快一倍|慢一倍/.test(residual) ||
    ((faster||slower) && !/速|快|慢|转动|旋转/.test(q)) || /(?:磁场|距离|电压|角度|半径|磁通量)(?:加倍|翻倍|减半)/.test(q))return null;
  const south=/S极|南极/i.test(q),north=/N极|北极/i.test(q);
  const swap=/磁(?:极|铁).{0,4}(?:调头|反过来|翻转|反向)|(?:交换|对调|反转|翻转|掉换|互换|换一下)磁极/.test(q);
  if(rotating && (north||south) || south && north && !/对比|比较|分别/.test(q) ||
    /(?:速度|转速)不变/.test(q) && (faster||slower))return null;
  const rate=(prior?.rate??1)*(faster ? 2 : slower ? .5 : 1);
  if(!(rate>=.5&&rate<=2))return null;
  const polarity=south&&!north?-1:north?1:(prior?.polarity===-1?-1:1)*(swap?-1:1);
  const speed=rate===1?"":"演示速度设为参考速度的 "+rate+" 倍。";
  const setup=rotating?{angle:prior?.angle??0}:{position:prior?.position??3.65};
  if(!Object.values(setup).every(Number.isFinite) || (rotating ? !(setup.angle>=0&&setup.angle<=360) : !(setup.position>=.55&&setup.position<=4)))return null;
  const base={kind:"flux",input:{mode},defaults:{...setup,rate,polarity},
    quantities:{flux:{label:"相对磁通"},current:{label:"相对电流"},velocity:{label:rotating?"相对角速度":"相对速度"}},
  };
  if(rotating)return {...base,title:"线圈转一圈，电流如何换向",
    opening:(/自行车/.test(q)?"车轮带动发电机转动，使穿过线圈的磁通量周期性变化。自行车上也常用旋转磁体、固定线圈的结构。":"转动使穿过线圈的磁通量周期性变化。")+
      "图里用匀强磁场中的旋转线圈演示，滑环把两端接入闭合电路。磁通先减后增，感应电流随之换向。"+speed,
    steps:[
      ["field","先找线圈的正面","铜色线段是线圈的侧视图，虚线箭头是线圈的正法线。令 $\\theta$ 为正法线与向右参考轴的夹角。磁场向右时，每匝磁通量为 $\\Phi=BS\\cos\\theta$。转到正面朝向磁场时，磁通最大，变化率却为零。"],
      ["quarter","转到四分之一圈","匀速转动时，线圈平面转到与磁场平行的一瞬间，磁通恰好过零，变化最快。按法拉第定律 $\\mathcal E=-N\\,d\\Phi/dt$，此刻感应电动势的绝对值最大。把线圈停在这个位置，指针就会回零，曲线保留停下之前的峰值。"],
      ["cycle","看完一个完整周期","从正法线向右开始，前半圈和后半圈的磁通变化方向相反，所以电流方向也相反。这里只看接纯电阻的闭合回路，忽略自感，指针表示瞬时电流的相对值。"],
      ["speed","对照慢转与快转","磁场和线圈不变，角速度加倍，同样一圈只要一半时间，电流峰值也加倍。图中比较半速与全速，真实车灯亮度还取决于负载和电路。"]
    ]};
  const pole=polarity>0?"N":"S",approach=polarity>0?"左":"右",away=polarity>0?"右":"左";
  return {...base,title:"磁铁运动与电流表偏转",
    opening:"让 "+pole+" 极朝着闭合线圈，按图中的接线，**靠近时指针向"+approach+"偏，停住回零，抽走时向"+away+"偏**。换接表头的两根线，左右就会互换。"+speed,
    steps:[
      ["approach","慢慢把磁铁推近","线圈的正法线取向右。磁铁靠近时，穿过线圈的磁通量绝对值增大，感应电流产生的磁场阻碍这个变化。按楞次定律，线圈近端相当于一个同名磁极。"],
      ["hold","靠得很近，指针为什么归零","线圈和磁铁都静止，磁通量仍然存在，却不再变化。由 $\\mathcal E=-N\\,d\\Phi/dt$，感应电动势为零。这里忽略自感和表针惯性，指针立刻回零。"],
      ["withdraw","沿原路抽走","磁通量的绝对值减小，感应电流反向，线圈近端变成异名磁极。拖动磁铁经过同一位置，速度越快，单位时间内的磁通变化越大，偏转也越大。"],
      ["reverse","换一极再靠近","先停下，把朝向线圈的一端换成 "+(polarity===1?"S":"N")+" 极，再做同样的动作。磁通变化方向翻转，指针也反向。图中按轴线上小磁体和圆线圈估算，只比较相对量，距离以线圈半径 R 为单位。"]
    ]};
}
