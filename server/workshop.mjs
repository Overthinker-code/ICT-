import {pairRope,verifyRope,pairReading} from "./workshop-rope.mjs";
import {prepareParallel,verifyParallel} from "./workshop-parallel.mjs";
import {positionIssue,alignCarriages,alignRockers} from "./workshop-narration.mjs";
import {frameAt,guideEnvelope} from "../labs/workshop.mjs";
import {stationText,carriageReading,rockerReading,transferReading,transferChapter} from "../labs/workshop-motion.mjs";
import {z} from "zod";
import {alignAnnotations,attach,sweptFrames,repairWorkshopTravel} from "./workshop-joints.mjs";
import {assertedContacts,auditWorkshop,workshopAuditFeedback} from "./scene-audit.mjs";
import {assemble,projectSupport} from "./workshop-assembly.mjs";
import {presentationMode,shortAnswerRequested,independentExplanation} from "./subject-tools.mjs";

// A compact description of a demonstration, never executable model output.
// All coordinates are in the same 100 × 60 drawing space, with y pointing down.
const plain=max=>z.string().trim().min(1).max(max).regex(/^[^<>\x00-\x1f\x7f$\\\x60]+$/);
// Prefer stable labels so inserting a new part cannot silently retarget a
// motion or a connector. Old numeric descriptions remain readable.
const ordinal=z.union([plain(16),z.number().int().min(1).max(9)]);
const X=z.number().min(0).max(100),Y=z.number().min(0).max(60);
const coordinates=[X,Y,X.positive(),Y.positive(),z.number().min(-1440).max(1440),X];
const pose=z.tuple(coordinates);
const icons=["pipe","block","ball","vessel","piston","valve","wheel","fan","rod","spring","lamp","surface","wall","cloud","leaf","cell","drop","heat","wave","boat","car","person","lens","balloon","gauge","screen","arrow","box","membrane","air","bottle","hand","arc","grains","funnel","root","stem","seed"];
const linkTypes=["rod","wire","pipe","flow","ray","spring","dash","force"];
const unit=z.number().min(-1).max(1);
const actor=z.object({label:plain(16),shape:z.enum(icons),at:pose,
  pin:z.tuple([plain(16),unit,unit,unit,unit]).optional(),
  slide:plain(16).optional(),
  rope:z.tuple([plain(16),plain(16)]).optional(),
  bar:z.tuple([plain(16),unit,unit,plain(16),z.union([z.literal(1),z.literal(-1)])]).optional()});
const link=z.object({from:ordinal,to:ordinal,kind:z.enum(linkTypes),via:z.array(z.tuple([X,Y])).max(5).optional()});
const stage=z.object({label:plain(20),focus:ordinal,text:plain(180),move:z.array(z.tuple([ordinal,...coordinates])).max(9)});
const blueprint=z.object({
  layout:z.literal("workshop"),title:plain(42),opening:plain(240),actors:z.array(actor).min(2).max(9),
  links:z.array(link).max(12),steps:z.array(stage).min(2).max(6)
});

export const workshopGuide=[
  "给学生设计一张能用手拖动、可以播放的科学示意图。先判断问题的关键对象和因果变化，用真实物体的位置、大小、液位或角度表达变化。不可用方框流程图充当实物实验。",
  '只输出一个 JSON 对象，字段依次为 {"layout":"workshop","title":"简短标题","opening":"直接解释原因","actors":[{"label":"物件名","shape":"形状","at":[x,y,w,h,角度,量]}],"links":[{"from":"物件甲","to":"物件乙","kind":"rod"}],"steps":[{"label":"动作","focus":"物件甲","move":[],"text":"看哪个物体，怎样变，为什么"}]}。',
  "画布宽100高60，中心坐标 x 向右、y 向下。x±w/2 在 1..99，y±h/2 在 1..59。宽高为正。角度顺时针，量为 0..100。形状可用 "+icons.join("、")+"。"+
  "vessel 是透明容器，量表示水位百分比；box 是透明外壳；rod、piston、surface、wall、spring 是水平长条，转90度变竖直；balloon、cell、cloud 可用宽高体现膨胀和收缩；valve、lamp、heat、wave、arrow、cell 的量表示开度或强度；gauge 表盘的量从0到100。根据实际形状挑选，分开摆放，允许必要的包含。圆盘与轮轴用 wheel。管路优先用折线 pipe 连接。固体形状的水位或强度不参与几何变换。一个有意义的步骤须移动物件本身、改变大小、液面或转角，不能只变颜色。物件先画的在底层。没有直接出现在问题中的手不要画。水泵的进、出阀都要出现，受力箭头必须沿实际接触路径。用 3 到 6 个物件，短名唯一。后面的连接与动作必须使用完全相同的物件名，不用编号。",
  "瓶身用 bottle（瓶口向上，倒扣时角度180），气体用 air，手用 hand，拱用 arc，漏斗用 funnel，成群颗粒用 grains。种子用 seed，向下生长的根用 root，向上生长的茎用 stem。伸长时移动中心，让靠近种子的一端保持接触。membrane 表示边缘固定的弹性膜，中心上下移动。容器与外壳用边界表达，容器底部有可动膜时，把膜放在底边。气管接气球上端。形状的方向只通过宽高和顺时针转角决定，竖直长管用窄宽、大高度、角度0，不要再旋转90度。物体接触时边缘相接，悬空时才留空隙。",
  '涉及绕轴转动、铰接、杆上固定的配件时，必须使用 pin 约束，避免旋转时接头分离。在子物件的 at 后增加 "pin":["支座名",0,0,-1,0]，表示将本物件左端接到支座中心。前两数为支座上的点，后两数为子物件自己的点，均按未旋转的局部半宽半高计，左/上为 -1，中心为 0，右/下为 1。例：横杆左端绕支点，杆的 pin 是 ["支点",0,0,-1,0]，杆右端连接小球，小球的 pin 是 ["横杆",1,0,0,0]。只改变横杆角度即可带动小球，不要重复加杆。角度都是画面绝对角度。固定支座不写 pin，禁止循环或脱离接触的物件使用 pin。竖直立柱和竖摆杆用宽小于高、角度零，向下的杆顺时针为正会向左摆。水平杆左端固定时，抬起右端写负角度。pin 已决定子物件的中心，其 x 和 y 保留首帧值即可。只改有变化的角度，不动的子物件省略。轨迹自动计算，不要画装饰性的 arc。',
  '直线运动用导轨。单独画一个固定的 surface，宽为滑块中心允许的总行程，高为轨道厚度，角度为运动方向（水平 0，竖直 90）。在滑块自己的 at 后加 "slide":"导轨名"，给出的坐标须落在导轨范围内。每个物件最多写 pin、slide、bar 中的一项。',
  '先分清三类连接。只做示意的 links.rod 会画一条中心连线，不会锁住端点。与滑块同步的推头、端部工具用 pin 接到滑块边缘。悬挂件要逐级接上，横杆末端挂一根保持竖直的细杆时，细杆宽小于高，角度始终为 0，用 pin:["横杆",1,0,0,-1] 接上端，再把末端物件上端 pin 到细杆下端。不要省略从动件的 pin，不要添加题外静止附件。仅固定支点的摆杆不能当作沿直线运动的滑块。',
  '旋转带动滑块往复时必须用定长连杆。另画一个 rod，宽为两铰点的固定间距，在它的 at 后写 "bar":["曲柄名",1,0,"滑块名",1]。前两数是驱动件的局部锚点，末数表示滑块位于锚点沿导轨正方向的一侧为 1，反向为 -1。滑块自己必须有 slide。仅转动驱动件，连杆两端和滑块位置自动求解，切勿在 move 手填或用 links 重复连接。保证全程杆长不小于驱动点到轨道的垂距，轨道覆盖全程。例：轮盘 [25,30,20,20,0,0] 右缘连接长度 32 的杆，水平导轨 [57,30,30,2,0,0]，滑块在右侧。角度递增直至 360 表示整圈，示意只说明运动几何关系，不推断受力或真实时长。',
  '检查装配方向。水平导轨角度为 0 时，滑块在驱动销右边就填 1，在左边填 -1。竖直导轨角度为 90 时，下方填 1，上方填 -1。整圈旋转时，杆长须大于曲柄半径加轴心到导轨直线的垂距，导轨两端还要留出足够行程。画面角度从右向下为正，所以初始右缘上的销在 90 度时位于正下方，在 180 度时位于左侧。先核对滑块移动方向再写步骤，不能只按转向猜测伸出或缩回。',
  '转动与摆动相连时使用四杆机构，不添加滑块或导轨。摇杆是一个 rod，一端 pin 到固定支座，另一端接定长连杆。连接杆写 bar:["驱动轮",1,0,"摇杆",1]。最后的 1 表示从摇杆固定支点朝驱动销看，活动铰点在顺时针一侧，-1 表示另一侧。例：支点 [20,20,4,4,0,0]，摇杆长 26 且 pin:["支点",0,0,-1,0]，驱动轮 [56,20,16,16,0,0]，连接杆长 28。固定支点与销的距离全程必须处于两杆长度之差的绝对值与长度之和之间。每步只给不同的轮角，连杆和摇杆的姿态自动求解。即使由摇杆输入也用轮角指定演示进度，学生可反向拖动摇杆。只描述几何关系，不承诺摇杆能自行越过死点。',
  "连杆和弹簧都是实体。没有实体连接就不要添加，不能用弹簧表示弹性、连杆表示作用力。用 links 连接物件的中心，from/to 是两个不同物件的 label 原文。kind 只可用 "+linkTypes.join("、")+"，可附 via:[[x,y],[x,y]] 表示折点。flow 是有方向的流动，pipe 是静态管道。物体静止时不要编造形变或多余的手。用 force 表示受力或传力方向，用 via 让箭头沿实物延伸，按传递顺序切换焦点。没有连接就写 []。",
  "连续贴面运动要说明哪个物件始终贴着哪个支承面，并使用完整物件名。紧贴固定斜面时，方块与斜面同角度，中心到斜面中线的垂距等于二者厚度之和的一半。只有确实贴合时才说明全程接触。发生碰撞时写清两个物件，在接触处单独写一步，再改变方向，不能让两个物件交叉穿过。",
  "写3至5步，每步 focus 是应高亮的物件名。首步 move 为空数组，后续每步 move 填全部发生变化的物件新状态 [[物件名,x,y,w,h,角度,量],...]。例：水槽的液面从20%升到65%，只改变最后一项，move 写 [[\"水槽\",20,35,26,34,0,65]]。未变的物件自动沿用。各步之间会连续插值，必须能看到变化。涉及转轴时，按画布上实际抬起、放下、摆到左侧或右侧来描述，别混用数学坐标的转角正负。仅在演示静态传力、流动、光路并且有方向连线时才允许所有 move 为空。优先选择可让学生亲手拖动的运动。",
  "控件由页面提供，拖动只能沿演示进度回看。每步 text 两句话以内，说明观察到的现象及其因果联系。示意图只支持播放、拖动和逐步选择，不承诺独立参数、改变物理定律、声音或未提供的操作。无代码、HTML、链接和公式，不要猜实测读数。若题意不明、必须定量求解、或形状不足以正确演示，返回 {}。"
].join("\n");

export function workshopIntent(q) {
  if(typeof q!=="string" || q.length>230 || !independentExplanation(q)||shortAnswerRequested(q)||presentationMode(q)==="text")return false;
  q=q.replace(/(?:不用|无需|不必|不用做|不需要|不要)(?:数值|具体)?计算(?:数值)?(?=[。，？！,?!；、\s]|$)/g,"");
  if(/(?:不要|不用|不需|别|无需).{0,6}(?:图|画|可视化|演示)|只用文字|只讲|先告诉我|信息不足|缺什么|缺少|我先答|不许|翻译|写诗|一首|故事|写一|歌词|文案|编程|写代码|教案|步骤图|流程图|概念图|思维导图|表格|表对照|比较表|对比表|架构图|数据流|时序图|统计|样本量|概率|掷骰|账户|存款|余额|经济|价格|年息|投资|文学|哲学|语法|网站|网络协议|高考|求[证解]|题设|这道题|公式推导|几何|坐标系|代数|三角函数|导数|曲线|抛物线|波函数|微积分|积分|运动轨迹|求出|是多少|多大|额定|计算(?!机)|[=＝<>°]|\d/.test(q))return false;
  const explicit=/演示|一步步操作|想看|让我看看|帮我搭|试着搭|模拟|动态|动画|实验|展示|画出|看.{0,4}从|演变|可视化|剖面|拖[一拖动]|推拉|看看.*变化|图解|画.{0,8}(?:图|看)|动起来|怎么动|怎么转|搭建|可以活动|铰接|绕轴|原理图|示意|看一下|可操作|能动|画出来|剖视|show me|simulate|animate/i.test(q);
  const process=/推动|穿过|流过|膨胀|收缩|带动|开关|阀|液面|流动|上下|升降|抬起|打开|关闭|滑行|管道|挤压|怎样工作|怎么运作|是如何工作|装置|工作原理|怎么发电|原理是什么/;
  return (explicit&&/机构|原理|运动|路径|振动|水位|闸门|变化|形状|波面|呼吸|流|阀|碰到|结构|靠近|远去|传动|怎样|如何|为什|装置|模拟|实验|联动|图解|推拉|转动|演示|往复|转轴|绕轴|摆动|荡起|曲柄|导轨|铰接|连杆|滑块|变大|变小|工作|剖面|剖视|运转|机构|装置|热气|空气|压强|流体|颗粒|传递|传下去|转向|滑动|振荡|传到|敲击|回弹|活动|流向|受热|simulation|mechanism|motion|how (?:does|do)|why /i.test(q))||
    process.test(q)&&/怎么|为什么|如何|怎样|工作原理|原理是什么/.test(q);
}

const rounded=n=>Math.round(n*1000)/1000;
function fit(raw){
  const [x,y,w,h,angle,amount]=raw;
  if(w<.35||h<.35||w>100||h>60)return null;
  return [x,y,w,h,angle,amount].map(rounded);
}
// Fit the whole world once. Clamping individual poses separates contacts,
// shortens one leg of a path and makes a stationary camera appear to move.
function fitWorld(frames,links){
  const articulated=!!frames[0].joints;
  let left=articulated?Infinity:0,right=articulated?-Infinity:100;
  let top=articulated?Infinity:0,bottom=articulated?-Infinity:60;
  const rails=frames[0].joints?.filter(j=>j.kind==="slide")??[];
  for(const [i,f] of frames.entries())for(const [id,[x,y,w,thickness,a]] of f.poses.entries()){
    let h=thickness;
    for(const j of rails)if(j.base===id)h=Math.max(h,guideEnvelope(f.poses[id],f.poses[j.part]).height);
    const c=Math.abs(Math.cos(a*Math.PI/180)),s=Math.abs(Math.sin(a*Math.PI/180));
    const turning=!articulated&&[frames[i-1],frames[i+1]].some(k=>k&&k.poses[id][4]!==a);
    const halfX=(turning?Math.hypot(w,h):w*c+h*s)/2;
    const halfY=(turning?Math.hypot(w,h):h*c+w*s)/2;
    left=Math.min(left,x-halfX);right=Math.max(right,x+halfX);
    top=Math.min(top,y-halfY);bottom=Math.max(bottom,y+halfY);
  }
  // A long hinged arm can leave the original design grid. Frame its actual
  // arc, not a full circle around each sampled centre or unused blank space.
  if(articulated){
    for(const l of links)for(const [x,y] of l.via??[]){
      left=Math.min(left,x);right=Math.max(right,x);
      top=Math.min(top,y);bottom=Math.max(bottom,y);
    }
    left-=2;right+=2;top-=2;bottom+=2;
  }
  const k=Math.min(articulated?1.3:1,100/(right-left),60/(bottom-top));
  if(k<(articulated ? .43 : .71))return false;
  if(!articulated&&k>=.999999)return true;
  const toX=x=>50+(x-(left+right)/2)*k,toY=y=>30+(y-(top+bottom)/2)*k;
  for(const frame of frames){
    frame.poses=frame.poses.map(([x,y,w,h,a,f])=>{
      const scaled=[toX(x),toY(y),w*k,h*k,a,f];
      return articulated?scaled:scaled.map(rounded);
    });
  }
  for(const link of links)if(link.via)link.via=link.via.map(([x,y])=>[toX(x),toY(y)].map(rounded));
  return true;
}
export function inspectWorkshop(value,question="") {
  const original=inspectOnce(value,question);
  if(!/连杆够不到导轨|滑块超出导轨行程|摇杆够不到连杆|目标用 slide 沿导轨平移|必须是铰接在一端的定长摇杆/.test(original.error??"") &&
    !original.report?.issues.some(issue=>issue.code==="stretching-link"))return original;
  // Only the illustrative layout can be resized. No numerical exercise,
  // and no corrected layout, bypasses the same assembly and motion checks.
  const adjusted=repairWorkshopTravel(value,question);
  if(!adjusted)return original;
  const checked=inspectOnce(adjusted.plan,question);
  if(checked.lab){
    const audit=checked.lab.input.audit;
    audit.adjustments=[...(audit.adjustments??[]),...adjusted.changes];
  }
  return checked;
}

function inspectOnce(value,question) {
  const data=blueprint.safeParse(value);
  if(!data.success){
    const issue=data.error.issues[0];
    return {error:"检查 "+issue.path.join(".")+" 的字段、枚举值与数组长度。at 恰好6个数，move 每项恰好7个数。"};
  }
  const {title,opening,actors,links:proposed,steps}=data.data;
  // The model sometimes substitutes a generic pictogram for a named part.
  for(const a of actors){
    if(["rod","block","leaf"].includes(a.shape)&&/胚根|主根|根须|幼根|^根$/.test(a.label))a.shape="root";
    if(["rod","block"].includes(a.shape)&&/幼芽|胚芽|幼茎|根茎|^茎$/.test(a.label))a.shape="stem";
    if(["ball","cell"].includes(a.shape)&&/种子|豆粒/.test(a.label))a.shape="seed";
    if(a.shape==="hand"&&/手刹|刹把|把手/.test(a.label))a.shape="rod";
    if(a.shape==="person"&&/^(?:左|右|人)?手(?:掌|指)?$/.test(a.label))a.shape="hand";
    if(a.shape==="cloud"&&/空气|气体/.test(a.label))a.shape="air";
    if(a.shape==="vessel"&&/漏斗/.test(a.label))a.shape="funnel";
    if(["surface","wall","rod","block"].includes(a.shape)&&/鼓面|鼓膜|橡胶膜|薄膜|皮膜|弹性膜|底膜/.test(a.label))a.shape="membrane";
    if(a.shape==="ball"&&/颗粒群|沙层|砂层|一堆|沙堆/.test(a.label))a.shape="grains";
  }
  if(new Set(actors.map(a=>a.label)).size!==actors.length || new Set(steps.map(s=>s.label)).size!==steps.length)
    return {error:"物件或步骤重名，分别取能区分的短名称。"};
  const byLabel=new Map(actors.map((a,i)=>[a.label,i+1]));
  const resolve=id=>typeof id==="number"?id:(byLabel.get(id)??Infinity);
  for(const l of proposed){l.from=resolve(l.from);l.to=resolve(l.to);}
  for(const s of steps){
    s.focus=resolve(s.focus);
    for(const entry of s.move)entry[0]=resolve(entry[0]);
  }
  if(proposed.some(l=>l.from>actors.length||l.to>actors.length||l.from===l.to))
    return {error:"连接必须写明两个不同的物件名称。可用："+[...byLabel.keys()].join("、")+"。"};
  const links=proposed.filter(({from,to,kind})=>{
    const ends=[actors[from-1],actors[to-1]];
    if(kind==="pipe"&&ends.some(a=>a.shape==="membrane"||a.shape==="hand"))return false;
    if(kind==="spring"&&question&&!/弹簧|螺旋|spring/i.test(question)&&!ends.some(a=>a.shape==="spring"))return false;
    return !((kind==="spring"||kind==="rod")&&ends.some(a=>a.shape==="membrane")&&ends.some(a=>["box","bottle","vessel"].includes(a.shape)));
  });
  let poses=actors.map(a=>fit(a.at));
  if(poses.some(p=>!p))return {error:"初始物件超出画布。请检查第 "+(poses.indexOf(null)+1)+" 个物件的中心及宽高。"};
  const frames=[];
  const changed=new Set();
  for (const [i,s] of steps.entries()){
    if(s.focus>actors.length||s.move.some(([n])=>n>actors.length)||new Set(s.move.map(([n])=>n)).size!==s.move.length)
      return {error:"第 "+(i+1)+" 步物件名称不匹配或重复，使用 actors 中的原名。"};
    const last=poses;
    poses=last.slice();
    for (const [n,...raw] of s.move){
      const p=fit(raw);
      if(!p)return {error:"第 "+(i+1)+" 步物件 "+n+" 越界，请检查其中心和宽高。"};
      const a=actors[n-1];
      if(["box","bottle","vessel","piston","hand","person","rod","wheel","car","gauge","wall"].includes(a.shape) &&
        [2,3].some(k=>Math.abs(p[k]-a.at[k])>Math.max(.4,a.at[k]*.25)))
        return {error:"第 "+(i+1)+" 步将 "+a.label+" 的宽高改得过大。刚性物件只用前两项移动或用角度旋转，不要移动错对象。"};
      poses[n-1]=p;
      if(i&&p.some((v,k)=>v!==last[n-1][k]))changed.add(n-1);
    }
    // Keep a floating hull attached to the free surface of the vessel
    // containing its centre. The generator only has to name its horizontal position.
    for(const [idx,actor] of actors.entries())if(actor.shape==="boat"){
      const boat=poses[idx],closest=actors.flatMap((container,k)=>{
        if(container.shape!=="vessel")return [];
        const [x,y,w,h,,amount]=poses[k];
        if(Math.abs(x-boat[0])>w/2 || !amount)return [];
        return [{d:Math.abs(x-boat[0]),level:y+h*(.5-amount/100)}];
      }).sort((a,b)=>a.d-b.d)[0];
      if(closest)poses[idx]=boat.map((v,j)=>j===1?Math.max(boat[3]*.5,closest.level-boat[3]*.24):v);
    }
    frames.push({label:s.label,text:s.text,focus:s.focus-1,poses});
  }
  const parallel=prepareParallel(actors,frames,links,question);
  if(parallel.error)return parallel;
  const rope=pairRope(actors,frames,parallel.links,question);
  if(rope.error)return rope;
  const input=assemble(actors,frames,rope.links);
  if(rope.pair)input.rope=rope.pair;
  const attachment=attach(actors,frames,question);
  if(attachment.error)return attachment;
  alignAnnotations(input,question);
  if(attachment.joints){
    input.links=input.links.filter(l=>{
      if(l.kind!=="rod")return true;
      return !attachment.joints.some(j=>{
        const ends=j.kind==="bar"?[j.base,j.part,j.target]:[j.base,j.part];
        return ends.includes(l.from-1)&&ends.includes(l.to-1);
      });
    });
  }
  if(!fitWorld(sweptFrames(frames),input.links))return {error:"物件越界过多。缩小物件，检查宽高、中心和角度。"};
  const conveyed=input.links.filter(l=>["force","flow","ray"].includes(l.kind));
  const path=conveyed.length>0&&new Set(frames.filter(f=>conveyed.some(l=>[l.to,l.from].includes(f.focus+1))).map(f=>f.focus)).size>1;
  const visible=input.actors.some(a=>a.masonry)||[...new Set([...changed,...(attachment.joints??[]).map(j=>j.part)])].some(n=>{
    const {shape}=actors[n];
    const keys=[0,1,2,3];
    if(!["ball","cloud","drop","cell","balloon"].includes(shape))keys.push(4);
    if(["valve","lamp","vessel","gauge","wave","heat","arrow","cell"].includes(shape))keys.push(5);
    return frames.some(f=>keys.some(k=>f.poses[n][k]!==frames[0].poses[n][k]));
  });
  if(!visible&&!path)return {error:"变化的属性不会改变图形，请移动位置或改变大小。"};
  // A diaphragm is attached at its rim, not a rigid part translating freely.
  // Store just the anchor relationship; interpolation and rendering share it.
  for(const [id,actor] of input.actors.entries()){
    const [x,y,w,h,angle]=frames[0].poses[id];
    if(actor.shape!=="membrane"||angle||w<2*h)continue;
    const k=input.actors.findIndex(({shape},j)=>{
      const [cx,cy,cw,ch,rotation,level]=frames[0].poses[j];
      return ["box","vessel","bottle"].includes(shape)&&!rotation&&!level&&
        Math.abs(x-cx)<.12*w&&Math.abs(w-cw)<.32*w&&Math.abs(y-(cy+ch/2))<Math.max(h,3);
    });
    if(k>=0)actor.rim=k;
  }
  // A gas inlet terminates at a container's mouth, never on its
  // moving diaphragm. Keep the opening and the balloon necks connected.
  for(const a of input.actors)if(a.rim!==undefined){
    for(const [idx,b] of input.actors.entries()){
      const [x,y]=frames[0].poses[idx], [cx,cy,w,h]=frames[0].poses[a.rim];
      if(b.shape!=="balloon" || Math.abs(x-cx)>w/2 || Math.abs(y-cy)>h/2)continue;
      if(!links.some(l=>l.kind==="pipe"&&(l.from===idx+1||l.to===idx+1)))b.inlet=a.rim;
    }
  }
  if(parallel.closure){
    const gap=verifyParallel(frames,parallel.closure);
    if(gap)return gap;
  }
  if(rope.pair){
    const issue=verifyRope(frames,rope.pair);
    if(issue)return issue;
    for(const [i,f] of frames.entries()){
      const motion=pairReading(actors,f.poses,frames[0].poses,rope.pair);
      if(i&&Math.abs(f.poses[rope.pair.left][1]-frames[i-1].poses[rope.pair.left][1])<1e-5)
        return {error:"定滑轮相邻步骤应有实际位移。请只调整左侧悬挂件的 y。"};
      const {left,right}=rope.pair;
      const level=Math.abs(f.poses[left][1]-f.poses[right][1])<1e-5;
      const last=i===frames.length-1;
      const why=level?"两件物体的中心在同一高度，试着继续拖过这个位置。":
        last?"反向拖动，核对两端走过的距离是否相同。":"一段绳缩短，另一段就要等量变长。";
      f.text=i?motion+why:"绳子绕过固定的轮，绳长不变。拖动一端，观察另一端怎样移动。";
    }
  }
  const mismatch=positionIssue(actors,frames,question);
  if(mismatch)return {error:mismatch};
  for(const joint of attachment.joints??[]){
    if(joint.kind!=="rocker")continue;
    if(frames.slice(1).some((f,i)=>Math.abs(f.poses[joint.driver][4]-frames[i].poses[joint.driver][4])<1e-6))
      return {error:"相邻步骤驱动角没有变化。每一步都改变驱动轮的角度，摇杆不需要手动改变，也不需要额外的导轨。"};
  }
  alignCarriages(input);
  alignRockers(input);
  let report=auditWorkshop(input,{question});
  const adjustments=[...(rope.changes??[]),...(parallel.changes??[])];
  if(!report.ok&&report.issues.every(i=>["missing-contact","penetration"].includes(i.code))){
    const contacts=assertedContacts(question,input.actors);
    // A generic question may not name the parts yet. Accept a relationship
    // only if the explanation explicitly states it at every authored step.
    const stated=frames.map(f=>assertedContacts(f.text,input.actors));
    for(const c of stated[0]){
      if(c.continuous&&stated.every(list=>list.some(t=>t.continuous&&t.ids[0]===c.ids[0]&&t.ids[1]===c.ids[1])))
        contacts.push(c);
    }
    const correction=projectSupport(input,contacts,question);
    if(correction){
      const {candidate,mover,base}=correction;
      // Recheck the full path, including any third-party obstacle. A
      // correction must not hide a second failure or create a new overlap.
      const checked=auditWorkshop(candidate,{question,clearance:{mover,base}});
      if(checked.ok&&!checked.issues.length&&!positionIssue(actors,candidate.frames,question)){
        frames.forEach((f,i)=>{ f.poses=candidate.frames[i].poses; });
        report=checked;
        adjustments.push(...correction.changes);
      }
    }
  }
  if(!report.ok)return {error:workshopAuditFeedback(report),report};
  // Record a bounded audit summary, not the raw planner response.
  input.audit={frames:report.sampledFrames,warnings:report.issues.map(i=>i.message),
    ...(adjustments.length&&{adjustments})};
  return {report,lab:{kind:"workshop",title,opening,defaults:{progress:0,selected:0},quantities:{},input,
    steps:frames.map((s,i)=>["scene"+i,s.label,s.text])}};
}

export function workshopSnapshot(lab,values) {
  if(lab?.kind!=="workshop")return;
  const {frames,actors,links}=lab.input;
  const at=Math.min(100,Math.max(0,Number.isFinite(values?.progress)?values.progress:0))*(frames.length-1)/100;
  const step=lab.input.assembly==="transfer"?transferChapter(at*100/(frames.length-1)):Math.round(at);
  const focus=actors[values?.selected-1]??actors[frames[step].focus];
  const between=Math.abs(at-step)>.001;
  const slides=frames[0].joints?.filter(j=>j.kind==="slide")??[];
  const pose=frameAt(frames,at*100/(frames.length-1)).poses;
  const stations=slides.map(j=>stationText(carriageReading(actors,j,pose)));
  for(const j of frames[0].joints??[])if(j.kind==="rocker")stations.push(rockerReading(actors,j,pose).text);
  if(lab.input.assembly==="transfer")stations.push(transferReading(actors,values?.progress??0));
  if(lab.input.rope)stations.unshift(pairReading(actors,pose,frames[0].poses,lab.input.rope));
  return {step:step+1,...(between&&{between:[frames[Math.floor(at)].label,frames[Math.ceil(at)].label]}),focus:focus.label,current:frames[step].label,
    notes:between&&stations.length?stations.join(" "):frames[step].text,
    ...(stations.length&&{positions:stations}),
    objects:actors.map(a=>a.label),connections:links.map(l=>[actors[l.from-1].label,actors[l.to-1].label]),
    ...(frames[0].joints && {
      pinned:frames[0].joints.filter(j=>!j.kind||j.kind==="rocker").map(j=>[actors[j.base].label,actors[j.part].label]),
      rails:frames[0].joints.filter(j=>j.kind==="slide").map(j=>[actors[j.base].label,actors[j.part].label]),
      rods:frames[0].joints.filter(j=>j.kind==="bar").map(j=>[actors[j.base].label,actors[j.part].label,actors[j.target].label])
    }),
    sequence:frames.map(f=>f.label),scale:"定性示意，阶段间插值，不推断实际时长或测量值"};
}

export function workshopGuideFor(question){
  const constraints=[];
  if(/(?:曳引|配重|对重|阿特伍德|定滑轮|Atwood)/i.test(question)&&!/滑轮组|动滑轮|伸缩绳/.test(question)){
    constraints.push('单个固定轮联动两个悬挂件时，用圆形 wheel 加 "rope":["左件名","右件名"] 表示绷紧且不打滑的定长绳。轮心固定在上方，轮的宽高相同。两物体中心 x 分别在轮心减半径、加半径处，宽度总和小于两倍直径。初始 y 一高一低，轮下留足行程。若有导轨，宽表示竖直总行程，厚度写在高，角度90，两端分别用 slide 约束。不要在 links 中再画绳或加别的轮。每一步只修改左件的 y，右件方向与距离、轮角由程序联动。标题用左端的动作。');
  }
  if(/平行|两根绳|双绳/.test(question))constraints.push("两根平行吊杆共同悬挂时，长度、角度始终相同，上端各自 pin 到固定梁的两处。水平承载板的两端分别在吊杆下端，板宽和两锚点间距一致，角度保持 0。每步同步改变两根吊杆角度。");
  if(/连杆|摇杆|飞轮|旋转|转轴/.test(question))constraints.push("只让轮子转动，每一步轮子角度要变化。连接杆和输出件的姿态由约束求解。铰接到固定支点的踏板、摆臂或摇杆用长条 rod 加 pin，不能画成滑块或添加多余轨道。若用户提到上下左右、偏置或偏心，务必分别核对每个方向及中心，右下即 x 和 y 都更大。");
  return constraints.length?workshopGuide+"\n本次装配若涉及以下约束，请遵守。\n"+constraints.join("\n"):workshopGuide;
}
