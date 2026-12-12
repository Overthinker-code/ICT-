import { fluidState } from "../labs/fluids.mjs";

const metric=(label,unit)=>({label,unit});
export function fluidsLesson(question,previous){
  const q=question.normalize("NFKC").replace(/\s/g,"");
  if(/自制|施工|先别|不想看图|只看|安全|生理|人体|血液|电路|流量计|压力表|输液|火灾|实验报告|操作规范|真实工程|出题|求证|求出|是多少|多大|要多久|密度不同|不同密度|水银|液体不同|油水|两种液体|毛细|未知|[=<>]/.test(q))return;
  const follow=previous?.kind==="fluids"&&/还是|刚才|改成|换成|调到|上面|接着/.test(q);
  const mode=/船闸|过闸|闸室/.test(q)?"lock":/虹吸|软管.{0,18}(?:水缸|鱼缸|引水|水桶)|鱼缸.{0,12}(?:引出来|抽水|换水|倒出)/.test(q)?"siphon":
    /连通器|相通.{0,8}(?:液面|水柱|水位)|液面.{0,12}一样高|两侧水位.{0,10}平齐/.test(q)?"communicating":
      follow&&/水位|闸门|管口|面积比|上游|下游|同一容器/.test(q)?previous.input.mode:null;
  if(!mode)return;
  if(mode==="lock"&&/下行|从高(?:水位|处)?(?:往|到|向|降)|下游驶去|下游航行/.test(q))return;
  if(/\d|[一二三四五六七八九十半](?:米|厘米|倍|千帕)|[a-zA-Z]{2,}/.test(q))return;
  const common={kind:"fluids",input:{mode}};
  if(mode==="lock")return {...common,title:"船怎样从低水位驶向高水位",defaults:{progress:0,high:7,low:2},
    quantities:{chamber:metric("闸室水位","m"),gain:metric("船体升高","m")},
    opening:"两边的水位不一样，不能直接把两扇闸门都打开。船闸先让船进入与下游等高的闸室，再通过充水阀把船和水面一起抬高。图中采用示意水位，忽略水流扰动和船的排水量变化。",
    steps:[
      ["enter","下游水面齐平，船进闸","先让闸室和下游连通。水位相同，船从左边进入。此时上游闸门关闭，挡住高处的水。"],
      ["close","把下游闸门关好","船完全进入后，把它与下游隔开。若此时直接打开上游闸门，水位差会驱动很强的水流。"],
      ["fill","只开小阀，观察水面","通过下方管路引入上游水，船在浮力作用下随闸室水位上升。主闸门仍然关闭。试着拖动船向上，看它升高了多少。"],
      ["open","水位齐平，再开门","上游和闸室液面等高，同一深度的静水压相同。关闭充水阀后再开上游闸门。"],
      ["leave","船驶向上游","船在水平方向驶出。升高量等于初始水位差。反向运行则先让船从上游进闸，关门后向下游泄水。"]
    ]};
  if(mode==="siphon")return {...common,title:"虹吸能不能持续",defaults:{progress:0,outlet:16,crest:85,primed:1},
    quantities:{head:metric("有效落差","cm"),flowSpeed:metric("理想出口流速","m/s")},
    opening:"判断水能否持续流出，先看出口和源容器水面谁更低，再看管内是否有连续水柱。这里固定上游水面，两端都接触大气，只讨论常压下厘米级的理想装置。",
    steps:[
      ["path","越过管顶，出口仍在低处","图中源水面离参考面 50 cm。水从容器进入管内，要先上升再下降。下降段的高度差为整条水柱提供流动条件。管顶压强低于大气压。"],
      ["height","把出口抬到水面高度","拖动右侧出水口。忽略黏性和局部损失，出口比水面低 $h$ 时，理想流速 $v=\\sqrt{2gh}$。两者等高，持续向外流动的压头就消失。"],
      ["break","再看管内有空气的情况","出口低于水面还不够。若管顶有足以隔断水柱的气隙，图示普通虹吸无法自行建立。切换水柱状态，再把出口放低作对照。"]
    ]};
  const defaults={progress:0,areaRatio:2,leftLevel:36,rightLevel:12};
  const r=fluidState(common.input,defaults);
  return {...common,title:"粗细不同的连通器",defaults,
    quantities:{leftNow:metric("左侧水深","cm"),rightNow:metric("右侧水深","cm"),finalDepth:metric("平衡水深","cm")},
    opening:"同种液体静止时，连通部分同一高度的压强必须相等。两侧都敞口，液面的外压相同，最终水面就要一样高。粗细改变需要转移的水量和最终高度。",
    steps:[
      ["start","先隔开两边","图中先用阀门隔开两柱水。两边底部液体产生的压强分别是 $\\rho g h_1$ 和 $\\rho g h_2$，由深度决定。"],
      ["flow","打开通道，水向哪边流","水由压强较大一侧流向压强较小一侧。同样体积的水转移时，较粗一边水位变化小。拖动两边水面可以改变初始条件。"],
      ["balance","用体积守恒核对水位","设两边等截面直管的截面积分别为 $A_1,A_2$，忽略底部通道的水量变化。平衡时 $h=(A_1h_1+A_2h_2)/(A_1+A_2)$。初始演示值给出 "+r.finalDepth+" cm。动画忽略振荡，只展示趋向平衡。"]
    ]};
}
