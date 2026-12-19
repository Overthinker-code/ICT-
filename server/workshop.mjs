import {pairRope,verifyRope,pairReading} from "./workshop-rope.mjs";
import {prepareParallel,verifyParallel} from "./workshop-parallel.mjs";
import {positionIssue,alignCarriages,alignRockers} from "./workshop-narration.mjs";
import {frameAt,guideEnvelope} from "../labs/workshop.mjs";
import {stationText,carriageReading,rockerReading,transferReading,transferChapter,relationReadings} from "../labs/workshop-motion.mjs";
import {z} from "zod";
import {alignAnnotations,attach,sweptFrames,repairWorkshopTravel} from "./workshop-joints.mjs";
import {assertedContacts,auditWorkshop,workshopAuditFeedback,workshopConditions} from "./scene-audit.mjs";
import {prepareRelations,relationHints,relationsSchema} from "./workshop-relations.mjs";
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
const actor=z.strictObject({label:plain(16),shape:z.enum(icons),at:pose,
  pin:z.tuple([plain(16),unit,unit,unit,unit]).optional(),
  slide:plain(16).optional(),
  rope:z.tuple([plain(16),plain(16)]).optional(),
  bar:z.tuple([plain(16),unit,unit,plain(16),z.union([z.literal(1),z.literal(-1)])]).optional()});
const link=z.strictObject({from:ordinal,to:ordinal,kind:z.enum(linkTypes),via:z.array(z.tuple([X,Y])).max(5).optional()});
const stage=z.strictObject({label:plain(20),focus:ordinal,text:plain(180),move:z.array(z.tuple([ordinal,...coordinates])).max(9)});
const blueprint=z.strictObject({
  layout:z.literal("workshop"),title:plain(42),opening:plain(240),actors:z.array(actor).min(2).max(9),
  links:z.array(link).max(12),steps:z.array(stage).min(2).max(6),relations:relationsSchema.optional()
});

const sceneGuide=[
  '设计可拖动的科学示意图，用实物表现现象。只输出一个 JSON 对象 {"layout":"workshop","title":"短标题","opening":"直接回答原因","actors":[{"label":"物件名","shape":"形状","at":[x,y,w,h,角度,量]}],"links":[],"steps":[{"label":"动作","focus":"物件名","move":[],"text":"看哪里、怎样变、为什么"}]}。',
  "画布宽100高60，中心坐标 x 向右、y 向下。宽高为正，顺时针角度为正，量 0..100。全过程留出边距。2 至 9 个物件，短名唯一，以原名引用。先画的在底层。shape 选 "+icons.join(" ")+"。",
  "长条用宽大于高，转90度变竖直。轮用 wheel，透明外壳用 box。vessel 的量是液位百分数，gauge 是表针，valve 是开度，lamp、heat、wave、arrow、cell 是强度。刚体保持宽高。",
  '连接示例 {"from":"甲","to":"乙","kind":"flow","via":[[25,30]]}。via 折点可省，kind 选 '+linkTypes.join(" ")+"。flow 表流向，pipe 表管道，force 沿受力路径。rod 只画中心连线，不约束运动。只画真实存在的连接。",
  '写3至5步。首步 move 为空，后续 move 写发生改变的独立物件 [[物件名,x,y,w,h,角度,量],...]，未改的自动沿用。连续插值需有可见变化，只有静态传力、光路或流动允许仅按有向连接切换 focus。每步说明两句以内。页面支持播放、拖动和逐步选择。无代码、HTML、链接和公式。不能准确表达、缺条件或须定量求解则返回 {}。',
].join("\n");

const assemblyHints={
  organic:"瓶口朝上，倒扣用180度。气管接气球上端。薄膜 membrane 边缘贴合容器。种子 seed 向下长 root、向上长 stem，伸长时移动中心，保持根茎相接。气球和细胞可用宽高表现膨胀。",
  pin:'绕轴、铰接、挂件在子物件加 "pin":["支座名",0,0,-1,0]，即子件左端接支座中心。前两数是支座上的点，后两数是子件自己的点，以各自未旋转时的半宽半高为单位，左上为 -1。固定支座不加 pin。角度是画面绝对角度，中心自动求出。',
  slide:'直线滑动在子件加 "slide":"导轨名"。固定导轨用 surface，宽为滑块中心的总行程，高为厚度，角度指定轴向（水平0，竖直90）。工具用 pin 接在滑块上。每件最多写 pin、slide、bar 中一项。',
  bar:'定长连杆用横长 rod，宽为铰点间距，加 "bar":["驱动件名",1,0,"从动件名",1]。前两数为驱动件局部锚点。驱动件可以是前级滑块或摇杆。只移动输入，连杆与从动件自动求解，不在 links 重复连接。演示整圈须给完整的360度行程。',
  carriage:'从动滑块须有 slide。bar 末数为 1 表示滑块在驱动销沿导轨正向一侧（向右或向下），反侧为 -1。杆长不小于驱动销到轨道的最大垂距，导轨覆盖全程。例：轮盘 [25,30,20,20,0,0] 右缘接长32的杆，水平轨 [57,30,30,2,0,0]，滑块在右。',
  rocker:'从动摇杆用 rod，一端 pin 到固定支座，另一端接连杆，不加导轨。bar 末数 1 表示从摇杆支点朝驱动销看，活动铰点在顺时针一侧，另一侧写 -1。支点与销的距离全程介于两杆长度之差的绝对值和长度之和之间。',
  rope:'单固定轮的定长绳在圆形 wheel 加 "rope":["左件名","右件名"]。轮心固定在上方，两悬挂件中心 x 为轮心减、加半径。宽度之和小于两倍直径，轮下留足行程。每步只改左件的 y，右件和轮角自动求出。links 不重复画绳。',
  parallel:"平行悬挂用等长吊杆，上端分别 pin 到固定梁的两处，下端接同宽的水平承载板。板角保持0，每步同步改变两吊杆的角度。",
};

export const workshopGuide=[sceneGuide,...Object.values(assemblyHints),...Object.values(relationHints)].join("\n");
export function workshopIntent(q) {
  if(typeof q!=="string" || q.length>230 || !independentExplanation(q)||shortAnswerRequested(q)||presentationMode(q)==="text")return false;
  // A component count specifies topology, not a measurement to solve.
  q=q.normalize("NFKC").replace(/(?<![.\d])([1-9])(?=\s*(?:个|只|台|侧|根|组|条|级|片|对|段|套|块|连杆机构))/g,(_,n)=>"零一二三四五六七八九"[Number(n)]);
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
function fitWorld(frames,links,rope){
  const articulated=!!(frames[0].joints||frames[0].relations||rope);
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
  if(frames[0].relations)frames[0].unitScale=k;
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
    if(issue.code==="unrecognized_keys")
      return {error:(issue.path.join(".")||"场景")+" 含有未支持的字段。请把联动写入顶层 relations，装配用 pin、slide、bar 或 rope，不能省略原约束。"};
    if(issue.path[0]==="relations")
      return {error:"检查 "+issue.path.join(".")+"。用两个不同物件的原名作 from 和 to。kind 只支持 mesh、shaft、belt、rack、affine、contact、separate，affine 还需要 input、output 和非零有限 gain。"};
    return {error:"检查 "+issue.path.join(".")+" 的字段、枚举值与数组长度。at 恰好6个数，move 每项恰好7个数。"};
  }
  const {title,opening,actors,links:proposed,steps,relations=[]}=data.data;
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
  if(parallel.closure)input.parallel=parallel.closure;
  let compiled;
  try {compiled=prepareRelations(relations,actors,frames,input.links,question);}
  catch(error){if(error instanceof RangeError)return {error:error.message};throw error;}
  const attachment=attach(actors,frames,question,{relations:compiled.relations,steps,rope:rope.pair});
  if(attachment.error)return attachment;
  input.conditions=workshopConditions(input,question,compiled.constraints,attachment.turn);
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
  try {
    if(!fitWorld(sweptFrames(frames),input.links,input.rope))return {error:"物件越界过多。缩小物件，检查宽高、中心和角度。"};
  }catch(error){
    if(error instanceof RangeError)return {error:"复合运动中间姿态无法生成。"+error.message+"。"};
    throw error;
  }
  const conveyed=input.links.filter(l=>["force","flow","ray"].includes(l.kind));
  const path=conveyed.length>0&&new Set(frames.filter(f=>conveyed.some(l=>[l.to,l.from].includes(f.focus+1))).map(f=>f.focus)).size>1;
  const visible=input.actors.some(a=>a.masonry)||[...new Set([...changed,...(attachment.joints??[]).map(j=>j.part),...compiled.relations.map(r=>r.to)])].some(n=>{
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
    const issue=verifyRope(frames,rope.pair,input.actors);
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
    if(attachment.joints.some(j=>j.part===joint.driver&&j.kind)||compiled.relations.some(r=>r.to===joint.driver))continue;
    if(frames.slice(1).some((f,i)=>Math.abs(f.poses[joint.driver][4]-frames[i].poses[joint.driver][4])<1e-6))
      return {error:"相邻步骤驱动角没有变化。每一步都改变驱动轮的角度，摇杆不需要手动改变，也不需要额外的导轨。"};
  }
  alignCarriages(input);
  alignRockers(input);
  let report=auditWorkshop(input,{question});
  // Accept a local correction only after proving it did not push the
  // adjusted wheel through an independent obstacle elsewhere in the scene.
  for(const change of compiled.changes){
    if(!report.ok||change.field!=="mesh")break;
    const mover=actors.findIndex(a=>a.label===change.label);
    const base=compiled.relations.find(r=>r.kind==="mesh"&&r.to===mover).from;
    report=auditWorkshop(input,{question,clearance:{mover,base}});
  }
  const adjustments=[...(rope.changes??[]),...(parallel.changes??[]),...compiled.changes];
  if(!report.ok&&report.issues.every(i=>["missing-contact","penetration"].includes(i.code))){
    const contacts=assertedContacts(question,input.actors);
    for(const r of compiled.constraints)if(r.kind==="contact")contacts.push({ids:[r.from,r.to].sort((a,b)=>a-b),continuous:true});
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
  input.audit={frames:report.sampledFrames,warnings:report.issues.map(i=>i.message),checks:report.checks,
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
  const pose=frameAt(frames,at*100/(frames.length-1),lab.input.assembly).poses;
  const stations=slides.map(j=>stationText(carriageReading(actors,j,pose)));
  const transmission=relationReadings(actors,frames,pose);
  for(const reading of transmission)stations.push(reading.text);
  for(const j of frames[0].joints??[])if(j.kind==="rocker")stations.push(rockerReading(actors,j,pose).text);
  if(lab.input.assembly==="transfer")stations.push(transferReading(actors,values?.progress??0));
  if(lab.input.rope)stations.unshift(pairReading(actors,pose,frames[0].poses,lab.input.rope));
  return {step:step+1,...(between&&{between:[frames[Math.floor(at)].label,frames[Math.ceil(at)].label]}),focus:focus.label,current:frames[step].label,
    notes:between&&stations.length?stations.join(" "):frames[step].text,
    ...(stations.length&&{positions:stations}),
    ...(transmission.length&&{transmission}),
    objects:actors.map(a=>a.label),connections:links.map(l=>[actors[l.from-1].label,actors[l.to-1].label]),
    ...(frames[0].joints && {
      pinned:frames[0].joints.filter(j=>!j.kind||j.kind==="rocker").map(j=>[actors[j.base].label,actors[j.part].label]),
      rails:frames[0].joints.filter(j=>j.kind==="slide").map(j=>[actors[j.base].label,actors[j.part].label]),
      rods:frames[0].joints.filter(j=>j.kind==="bar").map(j=>[actors[j.base].label,actors[j.part].label,actors[j.target].label])
    }),
    sequence:frames.map(f=>f.label),scale:"定性示意，阶段间插值，不推断实际时长或测量值"};
}

// Include a short grammar for the mechanisms in the task. A liquid-level
// illustration should not spend its prompt budget on crank geometry.
export function workshopGuideFor(question=""){
  const rope=/(?:曳引|配重|对重|阿特伍德|定滑轮|Atwood)/i.test(question)&&!/滑轮组|动滑轮|伸缩绳/.test(question);
  const parallel=/平行|两根绳|双绳/.test(question);
  const rack=/齿条|rack\b/i.test(question);
  const wheels=/齿轮|啮合|齿圈|皮带|传动带|带轮|同轴|轮系|两轮|轮组|主动轮|从动轮|传动|mesh|gear|shaft|belt/i.test(question);
  const carriage=/滑块|直线|活塞|滑架|导轨|推杆|往复|轨道|slider|piston|carriage/i.test(question);
  const rocker=/摇杆|四杆|摆臂|踏板|摆杆|rocker|four.bar/i.test(question);
  const rotary=/曲柄|转盘|飞轮|转轮|转轴|圆盘|偏心|旋转|转动|绕轴|crank|rotate/i.test(question);
  const bar=/连杆|曲柄|四杆|推杆|偏心|铰链机构|联动机构|linkage|crank|connecting rod/i.test(question)||
    rotary&&(carriage||rocker)&&!rack;
  const affine=/联动|定比|同步|按比例|反向|位移|刻度|表盘|读数|指针|倍数|成比例|coupl|ratio\b|gauge/i.test(question);
  const contact=/相切|贴合|贴着|紧贴|碰撞|相撞|接触|避让|穿透|穿过|重叠|干涉|斜面|contact|colli/i.test(question);
  const requested={
    organic:/瓶|气球|细胞|种子|发芽|漏斗|膜|根茎|呼吸/.test(question),
    pin:rotary||bar||rocker||parallel||/铰接|悬挂|悬吊|摆动|支点|杠杆|横杆|挂上|秋千|pivot|hinge/i.test(question),
    slide:carriage||rack||bar&&!rocker||/沿.*滑|滑动/.test(question),
    bar,carriage:bar&&(carriage||!rocker),rocker:bar&&(rocker||!carriage),rope,parallel,
    shared:wheels||rack||affine||contact,wheels,rack,affine,contact,
  };
  const hints={...assemblyHints,...relationHints};
  return [sceneGuide,...Object.entries(requested).filter(([,use])=>use).map(([key])=>hints[key])].join("\n");
}
