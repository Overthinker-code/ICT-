import {z} from "zod";
import {alignAnnotations,attach,sweptFrames} from "./workshop-joints.mjs";
import {assemble} from "./workshop-assembly.mjs";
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
  pin:z.tuple([plain(16),unit,unit,unit,unit]).optional()});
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
  "连杆和弹簧都是实体。没有实体连接就不要添加，不能用弹簧表示弹性、连杆表示作用力。用 links 连接物件的中心，from/to 是两个不同物件的 label 原文。kind 只可用 "+linkTypes.join("、")+"，可附 via:[[x,y],[x,y]] 表示折点。flow 是有方向的流动，pipe 是静态管道。物体静止时不要编造形变或多余的手。用 force 表示受力或传力方向，用 via 让箭头沿实物延伸，按传递顺序切换焦点。没有连接就写 []。",
  "写3至5步，每步 focus 是应高亮的物件名。首步 move 为空数组，后续每步 move 填全部发生变化的物件新状态 [[物件名,x,y,w,h,角度,量],...]。例：水槽的液面从20%升到65%，只改变最后一项，move 写 [[\"水槽\",20,35,26,34,0,65]]。未变的物件自动沿用。各步之间会连续插值，必须能看到变化。涉及转轴时，按画布上实际抬起、放下、摆到左侧或右侧来描述，别混用数学坐标的转角正负。仅在演示静态传力、流动、光路并且有方向连线时才允许所有 move 为空。优先选择可让学生亲手拖动的运动。",
  "控件由页面提供，拖动只能沿演示进度回看。每步 text 两句话以内，说明观察到的现象及其因果联系。示意图只支持播放、拖动和逐步选择，不承诺独立参数、改变物理定律、声音或未提供的操作。无代码、HTML、链接和公式，不要猜实测读数。若题意不明、必须定量求解、或形状不足以正确演示，返回 {}。"
].join("\n");

export function workshopIntent(q) {
  if(typeof q!=="string" || q.length>230 || !independentExplanation(q)||shortAnswerRequested(q)||presentationMode(q)==="text")return false;
  q=q.replace(/(?:不用|无需|不必|不用做|不需要|不要)(?:数值|具体)?计算(?:数值)?(?=[。，？！,?!；、\s]|$)/g,"");
  if(/(?:不要|不用|不需|别|无需).{0,6}(?:图|画|可视化|演示)|只用文字|只讲|先告诉我|信息不足|缺什么|缺少|我先答|不许|翻译|写诗|一首|故事|写一|歌词|文案|编程|写代码|教案|步骤图|流程图|概念图|思维导图|表格|表对照|比较表|对比表|架构图|数据流|时序图|统计|样本量|概率|掷骰|账户|存款|余额|经济|价格|年息|投资|文学|哲学|语法|网站|网络协议|高考|求[证解]|题设|这道题|公式推导|几何|坐标系|代数|三角函数|导数|曲线|抛物线|波函数|微积分|积分|运动轨迹|求出|是多少|多大|额定|计算(?!机)|[=＝<>°]|\d/.test(q))return false;
  const explicit=/演示|一步步操作|想看|模拟|动态|动画|实验|展示|画出|看.{0,4}从|演变|可视化|剖面|拖[一拖动]|推拉|看看.*变化|图解|画.{0,8}(?:图|看)|动起来|怎么动|怎么转|搭建|可以活动|铰接|绕轴|原理图|示意|看一下|可操作|能动|画出来|剖视|show me|simulate|animate/i.test(q);
  const process=/推动|穿过|流过|膨胀|收缩|带动|开关|阀|液面|流动|上下|升降|抬起|打开|关闭|滑行|管道|挤压|怎样工作|怎么运作|是如何工作|装置|工作原理|怎么发电|原理是什么/;
  return (explicit&&/机构|原理|运动|路径|振动|水位|闸门|变化|形状|波面|呼吸|流|阀|碰到|结构|靠近|远去|传动|怎样|如何|为什|装置|模拟|实验|联动|图解|推拉|转动|演示|变大|变小|工作|剖面|剖视|运转|机构|装置|热气|空气|压强|流体|颗粒|传递|传下去|转向|滑动|振荡|传到|敲击|回弹|活动|流向|受热|simulation|mechanism|motion|how (?:does|do)|why /i.test(q))||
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
  for(const [i,f] of frames.entries())for(const [id,[x,y,w,h,a]] of f.poses.entries()){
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
    frame.poses=frame.poses.map(([x,y,w,h,a,f])=>[toX(x),toY(y),w*k,h*k,a,f].map(rounded));
  }
  for(const link of links)if(link.via)link.via=link.via.map(([x,y])=>[toX(x),toY(y)].map(rounded));
  return true;
}
export function inspectWorkshop(value,question="") {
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
  const input=assemble(actors,frames,links);
  const attachment=attach(actors,frames);
  if(attachment.error)return attachment;
  alignAnnotations(input,question);
  if(attachment.joints){
    input.links=input.links.filter(l=>l.kind!=="rod"||!attachment.joints.some(j=>
      j.base+1===l.from&&j.part+1===l.to||j.base+1===l.to&&j.part+1===l.from));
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
  return {lab:{kind:"workshop",title,opening,defaults:{progress:0,selected:0},quantities:{},input,
    steps:frames.map((s,i)=>["scene"+i,s.label,s.text])}};
}

export function workshopSnapshot(lab,values) {
  if(lab?.kind!=="workshop")return;
  const {frames,actors,links}=lab.input;
  const at=Math.min(100,Math.max(0,Number.isFinite(values?.progress)?values.progress:0))*(frames.length-1)/100;
  const step=Math.round(at);
  const focus=actors[values?.selected-1]??actors[frames[step].focus];
  return {step:step+1,...(Math.abs(at-step)>.001&&{between:[frames[Math.floor(at)].label,frames[Math.ceil(at)].label]}),focus:focus.label,current:frames[step].label,notes:frames[step].text,
    objects:actors.map(a=>a.label),connections:links.map(l=>[actors[l.from-1].label,actors[l.to-1].label]),
    ...(frames[0].joints && {pinned:frames[0].joints.map(j=>[actors[j.base].label,actors[j.part].label])}),
    sequence:frames.map(f=>f.label),scale:"定性示意，阶段间插值，不推断实际时长或测量值"};
}
