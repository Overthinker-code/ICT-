import { independentExplanation, presentationMode, shortAnswerRequested } from "./subject-tools.mjs";
import { chineseNumber } from "./experiment-input.mjs";
import { driveReading } from "../labs/drive.mjs";

const fmt=n=>String(Number(n.toPrecision(5)));
const metric=(label,unit)=>({label,unit});
const inputName=/主动轮|主动齿轮|输入轮|前链轮|牙盘|齿盘|前盘|链盘|脚踏|曲柄/;
const outputName=/从动轮|从动齿轮|输出轮|飞轮|后链轮|后轮|后盘/;

function parse(question,previous){
  if(typeof question!=="string"||question.length>190||presentationMode(question)==="text"||
    !independentExplanation(question)||shortAnswerRequested(question))return null;
  const q=question.normalize("NFKC").toLowerCase().replace(/[\s$]/g,"")
    .replace(/([一二两三四五六七八九十百]+)(?=个?齿(?!轮)|圈|转\/|度)/g,n=>String(chineseNumber(n)))
    .replace(/半圈/g,"0.5圈").replace(/(?:^|[，,])(?:两个|一对)外啮合齿轮/,"外啮合齿轮");
  if(/行星|蜗轮|蜗杆|内啮合|内齿|惰轮|齿条|锥齿|斜齿|差速|谐波|凸轮|连杆|曲柄滑块|雨刷|变速箱|变速器|换挡|换档|调档|挡位|档位|多级|多组|复合|同轴|串联|三级|第三|三(?:个|只|枚|轮)|[3-9]个齿轮|皮带|交叉|打滑|滑行|倒踩|刹车|脱链|跳齿|自行车.{0,12}(?:发电|电磁|转弯)|电压|电流|效率|齿形|压力角|齿顶|中心距|模数|半径|直径|轮径|轴距|滑动速度|行驶|车速|路程|地面|阻力|转矩|扭矩|功率|力矩|省力|费力|自行车.{0,10}变速|力的大小|加速度|多少米|几米|如图|图中|未知|条件不足|不能假设|(?:只|仅)要|别画|勿画|代码|编程|比赛|零件图|加工|构造图|[√×*−-]/.test(q))return null;
  if(/摩擦力|物理受力|如何加工|历史|故障|维修|小齿轮包围|多只|多个|第三|3个|双级|设计一|变速|齿形|磨损|材料|传动轴|发电机|力的传递|分别反向|制动|缺什么|没给|看不清/.test(q))return null;
  const old=previous?.kind==="drive"?previous:null;
  const follow=old&&/换成|换为|改成|改为|改到|调到|变为|重新|其他不变|继续|再把|上次|刚才|反过来|互换|交换|对调|不变/.test(q);
  const chain=/链传动|链条|链轮|牙盘|自行车.{0,13}(?:脚踏|踏板|踩|曲柄|齿盘|脚蹬|转动后轮)|(?:脚踏|曲柄).{0,9}自行车/.test(q);
  if(chain&&/外啮合|相互啮合|互相啮合|对比齿轮传动/.test(q))return null;
  const driveType=chain?"chain":/齿轮|外啮合/.test(q)?"gear":follow?old.input.driveType:null;
  if(!driveType||follow&&driveType!==old.input.driveType)return null;
  if(follow&&!/(?:齿|转|链轮|脚踏|飞轮|主动轮|从动轮|轮子|转速|rpm|反过来|互换|对调)/.test(q))return null;
  if(!follow&&!/齿数|转动|转速|转向|顺时针|逆时针|传动|拖|啮合|联动|角速度|圈|带动|原理|怎么|怎么动|齿轮动|演示|转得|带着|看.{0,8}转/.test(q))return null;
  const bicycle=driveType==="chain"&&(/自行车|脚踏|车轮|车后轮|踏板|踩|脚蹬|飞轮|牙盘|骑车/.test(q)||!!(follow&&old.input.bicycle));
  const base=follow?old.defaults:{};
  const examples=[];
  let rest=q;
  let rpmIn=base.rpmIn,turnIn=base.turnIn;
  const rate=rest.match(/(?:(\d*\.?\d+)(rpm|r\/min|r\/s|转\/分(?:钟)?|圈\/分(?:钟)?|转\/秒|圈\/秒|rad\/s|弧度\/秒)|每(秒|分钟?)(?:钟)?(?:能|转动|转|踩|走)?(\d*\.?\d+)(?:圈|转))/);
  if(rate){
    const before=rest.slice(0,rate.index).split(/[。！？,;、]/).at(-1);
    const source=before.split(/\d+(?:个)?齿/).at(-1);
    if(outputName.test(source)&&!inputName.test(source))return null;
    const unit=rate[2]??rate[3];
    rpmIn=+(rate[1]??rate[4])*(/rad|弧度/.test(unit)?30/Math.PI:/秒|\/s/.test(unit)?60:1);
    rest=rest.replace(rate[0],"#");
  }
  const turns=rest.match(/(\d*\.?\d+)(圈|度|°)/);
  if(turns){
    if(+turns[1]===0)return null;
    const before=rest.slice(0,turns.index).split(/[。！？,;、]/).at(-1);
    if(outputName.test(before)&&!inputName.test(before))return null;
    turnIn=+turns[1]*(turns[2]==="圈"?360:1);
    rest=rest.replace(turns[0],"#");
  }
  rest=rest.replace(/(?:齿数)?(?:分别为|分别是|为|是)?(\d+)(?:和|、|与|比|,)(\d+)个?齿/,"$1齿和$2齿")
    .replace(/齿数(?:分别)?(?:是|为|=|:)?(\d+)(?:和|、|与|,)(\d+)(?![\d./])/,"$1齿和$2齿")
    .replace(/(?:齿数|z[12])(?:是|为|=|:)?(\d+)(?![\d.])(?!个?齿)/g,"$1齿")
    .replace(/(?:主动轮|从动轮|小齿轮|大齿轮|前盘|后盘|飞轮|齿盘)(?:的)?(?:改为|改成|换成|换为|调到|变为)(\d+)$/,"$&齿");
  const teeth=[...rest.matchAll(/(\d+)(?:个)?(?:齿|t(?![a-z]))/g)];
  if(teeth.length>2||/\d/.test(rest.replace(/(\d+)(?:个)?(?:齿|t(?![a-z]))/g,"#")))return null;
  const animate=/摇|演示|拖|动起来|可视化|直观|原理|动画|展示|示意|画|动一动/.test(q);
  const specific=/求|计算|算出|算一下|多快|多少|几圈|几个齿|几倍|多大|几度|每分钟几/.test(q);
  if(!teeth.length&&!follow&&((specific&&!/方向|转向/.test(q))||((rate||turns)&&!animate)))return null;
  if(!rate&&!base.rpmIn&&/(?:转速|角速度)(?:是|为)?(?:多少|多大)|(?:求|算出).{0,6}(?:转速|角速度)/.test(q)&&!/比|倍/.test(q))return null;
  const driver=name=>new RegExp("(?:摇|旋转|转动|拖动|拨动|手摇|转|以|用)(?:动|着|一下)?"+name+"(?:的|齿轮|轮)|"+
    name+"(?:的|齿轮|轮)(?:来|为|作|作为|是|做|当|去)?(?:主动|输入|带动|驱动|转动|顺时针|逆时针|每秒|每分|以[0-9]|转[0-9])").test(q);
  const driveBig=driver("大"),driveSmall=driver("小");
  const driveB=/(?:摇|旋转|转动|拖动|用)(?:齿轮)?(?:乙|b)(?:齿轮|轮)?|(?:乙|b)(?:齿轮|轮)?(?:来|为|作|作为|是|做|当)?(?:主动|输入|带动|驱动|顺时针|逆时针)/.test(q);
  const firstRole=teeth.length?rest.slice(0,teeth[0].index):"";
  const secondRole=teeth.length===2?rest.slice(teeth[0].index+teeth[0][0].length,teeth[1].index):"";
  let teethIn=base.teethIn,teethOut=base.teethOut;
  if(teeth.length===2){
    let [a,b]=teeth.map(t=>+t[1]);
    const orderedOut=outputName.test(firstRole)&&(!inputName.test(firstRole)||firstRole.search(outputName)<firstRole.search(inputName));
    if(orderedOut||(!inputName.test(firstRole)&&inputName.test(secondRole))||driveB)[a,b]=[b,a];
    if(driveBig!==driveSmall){
      const big=driveBig?Math.max(a,b):Math.min(a,b);
      if((outputName.test(secondRole)||inputName.test(firstRole))&&big!==a)return null;
      if(big!==a)[a,b]=[b,a];
    }else if(!follow&&!inputName.test(q)&&!outputName.test(q)&&!driveB)examples.push("图中取先给出的轮为主动轮");
    teethIn=a;teethOut=b;
  }else if(teeth.length===1){
    if(!follow||!inputName.test(firstRole)&&!outputName.test(firstRole)&&!/[大小](?:轮|齿轮)/.test(firstRole))return null;
    const input=inputName.test(firstRole)||/大(?:轮|齿轮)/.test(firstRole)&&teethIn>teethOut||/小(?:轮|齿轮)/.test(firstRole)&&teethIn<teethOut;
    if(input)teethIn=+teeth[0][1];else teethOut=+teeth[0][1];
  }else if(!follow){
    [teethIn,teethOut]=driveType==="chain"?[42,18]:driveBig?[36,18]:[18,36];
    examples.push("两轮齿数为示例值");
  }else if(/反过来|互换|交换|对调/.test(q)&&driveType==="gear") [teethIn,teethOut]=[teethOut,teethIn];
  if(![teethIn,teethOut].every(n=>Number.isInteger(n)&&n>=8&&n<=120))return null;
  if(rpmIn===undefined){
    rpmIn=driveType==="chain"?30:24;
    examples.push("输入转速为示例值");
  }
  if(!(rpmIn>0&&rpmIn<=10000))return null;
  if(/逆时针/.test(q)&&/顺时针/.test(q)&&!/还是|或/.test(q))return null;
  const direction=/逆时针/.test(q)&&!/顺时针/.test(q)?-1:/顺时针/.test(q)?1:follow?old.input.direction:1;
  if(bicycle&&direction<0)return null;
  turnIn=direction*Math.abs(turnIn??0);
  if(!Number.isFinite(turnIn)||Math.abs(turnIn)>36000)return null;
  return {input:{driveType,bicycle,direction},defaults:{teethIn,teethOut,rpmIn,turnIn},examples};
}

export function driveLesson(question,previous){
  const parsed=parse(question,previous);
  if(!parsed)return null;
  const {input,defaults,examples}=parsed;
  const chain=input.driveType==="chain",front=input.bicycle?"前盘":"主动轮",rear=input.bicycle?"后链轮":"从动轮";
  const {teethIn:a,teethOut:b,rpmIn,turnIn}=defaults;
  const {ratio,rpmOut,omegaIn,omegaOut}=driveReading(input,defaults);
  const turns=Math.abs(turnIn/360)||1;
  const side=omega=>omega>0?"顺时针":"逆时针";
  const note=examples.length?examples.join("，")+"。":"";
  const setup=chain?(input.bicycle?"脚踏和前盘固定在同一根轴上。正踩时，链条拉动后链轮，飞轮咬合，后轮随它一起转。":"两只链轮用同一条不交叉的链条相连。")+
    "沿同一侧观察，两轮同向。图中采用连续节圆近似，链节只示意移动方向。":
    "两轮的节圆在橙色点相切。主动轮右侧的节圆向下走，从动轮左侧也要向下走，这要求两轮反向转动。".replaceAll("向下",input.direction>0?"向下":"向上");
  const pace="每经过一个齿距，"+front+"转过 $360°/"+a+"$，"+rear+"转过 $360°/"+b+"$。"+(chain?"一段链条经过两个链轮时带过的齿数相同。":"两轮在同样时间里通过的齿数相同。")+"所以转速大小满足 $n_1z_1=n_2z_2$。";
  const compare="以转速大小算传动比，$i=n_1/n_2=z_2/z_1="+b+"/"+a+"$，约为 "+fmt(ratio)+"。规定顺时针为正，$\\omega=2\\pi n/60$ 换算出角速度大小，再按转向加符号。"+front+"为 "+fmt(omegaIn)+" rad/s，"+rear+"为 "+fmt(omegaOut)+" rad/s。";
  const opening=front+" "+a+" 齿，"+rear+" "+b+" 齿。"+note+front+side(omegaIn)+"转 "+fmt(turns)+" 圈，"+rear+side(omegaOut)+"转 "+fmt(turns*a/b)+" 圈。按 "+fmt(rpmIn)+" r/min 输入，输出为 "+fmt(rpmOut)+" r/min。";
  return {kind:"drive",title:chain?(input.bicycle?"自行车 · 脚踏如何带动后轮":"链传动 · 同向转动"):"外啮合 · 大小齿轮的转向与转速",
    input,defaults,opening,
    quantities:{ratio:metric("传动比 i",""),rpmOut:metric(rear+"转速","r/min"),passed:metric("距零位的齿距数",""),
      omegaIn:metric(front+"角速度","rad/s"),omegaOut:metric(rear+"角速度","rad/s"),turnOut:metric(rear+"转角","°")},
    steps:[["mesh",chain?"沿链条追踪":"看节圆切点",setup],["roll","转过一个齿距",pace],["compare","核对传动比",compare]]};
}
