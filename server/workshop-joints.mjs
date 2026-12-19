import {anchor,anchorFits,constrain,interpolate} from "../labs/joints.mjs";
import {checkTravel,sizeIllustration,turnRequest} from "./workshop-travel.mjs";
import {checkAuthoredTargets,relationModel} from "./workshop-relations.mjs";
import {recoverAttachments,recoverStraightGuides} from "./workshop-attachments.mjs";

// Only one unknown per part. Resolve the fixed-length bar and guide as a
// single geometric intersection, then place the bar and any attached tools.
const rotation=/连续(?:旋转|转动)|转(?:过|动)?(?:一圈|整圈|整周|满一圈)|完整一周|fullturn|fullrevolution/i;
export function attach(actors,frames,question="",options={}){
  return compile(recoverStraightGuides(actors,frames,question),frames,null,question,options);
}
function compile(actors,frames,changes,question,{relations=[],steps=[],rope}={}){
  if(!relations.length&&!actors.some(a=>a.pin||a.slide||a.bar)){
    const turn=turnRequest(question,actors,frames);
    if(turn) {
      try {checkTravel(frames,[],turn);}
      catch(error){return {error:error.message+"。"};}
    }
    return {turn};
  }
  const ids=new Map(actors.map((a,i)=>[a.label,i]));
  const byPart=new Map();
  const staticFields=(id,keys)=>frames.every(f=>keys.every(k=>f.poses[id][k]===frames[0].poses[id][k]));
  const rigid=id=>staticFields(id,[2,3]);
  const plain=id=>!(actors[id].slide||actors[id].pin||actors[id].bar);
  const bars=[];
  for(const [part,a] of actors.entries()){
    if([a.pin,a.slide,a.bar].filter(Boolean).length>1)return {error:a.label+" 不能叠加 pin、slide 或 bar"};
    if(a.pin){
      const [name,u,v,x,y]=a.pin,base=ids.get(name);
      if(base==null||base===part)return {error:a.label+" 的 pin 必须引用另一个已命名的物件。"};
      byPart.set(part,{base,part,on:[u,v],at:[x,y]});
    }else if(a.slide){
      const base=ids.get(a.slide);
      if(base==null||base===part)return {error:a.label+" 的 slide 需要单独命名的固定导轨。"};
      const rail=frames[0].poses[base];
      if(!plain(base)||!staticFields(base,[0,1,2,3,4])||rail[2]<=rail[3]||
        !["surface","rod","wall","pipe"].includes(actors[base].shape))
        return {error:a.slide+" 必须是固定长条导轨，用宽表示行程，用角度指定轴向。"};
      if(!staticFields(part,[2,3,4]))return {error:a.label+" 沿导轨平移时不能改变尺寸或方向。"};
      byPart.set(part,{kind:"slide",base,part,on:[0,0],at:[0,0]});
    }else if(a.bar){
      if(a.shape!=="rod"||!rigid(part)||frames[0].poses[part][2]<=frames[0].poses[part][3])
        return {error:a.label+" 必须使用定长 rod，宽为两铰点距离，高为较小的厚度。"};
      bars.push(part);
    }
  }
  for(const part of bars){
    const a=actors[part];
    const [name,u,v,follower,sign]=a.bar;
    const base=ids.get(name),target=ids.get(follower),joint=byPart.get(target);
    if(base==null||!joint||new Set([base,target,part,joint.base]).size!==4)
      return {error:a.label+" 的 bar 需要独立驱动件，目标用 slide 沿导轨平移或用 pin 单端连接固定支座。"};
    if(joint.rod!==undefined)return {error:follower+" 同时受多根连杆驱动，约束不唯一。"};
    const on=[u,v];
    const bar={kind:"bar",base,part,on,at:[-1,0],target,sign};
    if(joint.kind==="slide"){
      bar.rail=joint.base;
    }else{
      const poses=frames[0].poses;
      const [px,py]=joint.at,[,,w,h]=poses[target];
      const end=w>h?Math.abs(px)===1&&py===0:Math.abs(py)===1&&px===0;
      if(actors[target].shape!=="rod"||!rigid(target)||!end||w===h)
        return {error:follower+" 必须是铰接在一端的定长摇杆，另一端连接 bar。"};
      const fixed=i=>plain(i)&&staticFields(i,[0,1,2,3,4]);
      const mount=byPart.get(base);
      if(!fixed(joint.base)||!rigid(base)||(mount?mount.kind==="bar"||!fixed(mount.base):!plain(base)||!staticFields(base,[0,1])))
        return {error:"摇杆需要固定支点。上游驱动销须在固定轴、摇杆或直线滑架上。"};
      const [x,y]=anchor(poses[joint.base],...joint.on);
      joint.kind="rocker";
      if(mount?.kind==="slide"){
        // The moving pin stays on one line. Its normal faces a half-plane
        // containing the entire path. For a collinear pivot use the initial
        // ray; passing through the pivot is rejected by the reach proof.
        const [sx,sy]=anchor(poses[base],u,v);
        const rail=poses[mount.base],theta=rail[4]*Math.PI/180;
        const across=(rail[1]+sy-poses[base][1]-y)*Math.cos(theta)-
          (rail[0]+sx-poses[base][0]-x)*Math.sin(theta);
        joint.wind=false;
        joint.reference=Math.abs(across)>1e-8?rail[4]+Math.sign(across)*90:Math.atan2(sy-y,sx-x)*180/Math.PI;
      }else{
        const [cx,cy]=mount?anchor(poses[mount.base],...mount.on):poses[base];
        const [a,b]=mount?.at??[0,0];
        const dx=poses[base][2]*(u-a)/2,dy=poses[base][3]*(v-b)/2;
        const radius=Math.hypot(dx,dy),span=Math.hypot(cx-x,cy-y);
        if(radius<1e-7||span<1e-7)return {error:"曲柄销必须偏离转轴，两个支点不得重合。"};
        // A crank enclosing the rocker pivot winds once per revolution.
        joint.wind=radius>=span;
        joint.reference=(joint.wind?Math.atan2(dy,dx):Math.atan2(cy-y,cx-x))*180/Math.PI;
      }
      bar.targetAt=[-px||0,-py||0];
    }
    Object.assign(joint,{driver:base,driveAt:on,rod:part,sign});
    byPart.set(part,bar);
  }
  const joints=[],resolved=new Set();
  for(let n=0;n<actors.length;n++){
    const before=resolved.size;
    for(let part=0;part<actors.length;part++){
      if(resolved.has(part))continue;
      const j=byPart.get(part);
      if(j&&[j.base,j.driver,j.target].some(id=>id!==undefined&&!resolved.has(id)))continue;
      if(j)joints.push(j);
      resolved.add(part);
    }
    if(before===resolved.size)break;
  }
  if(resolved.size!==actors.length)return {error:"连接依赖成环。固定支座不写 pin，连杆两端只用 bar 声明。"};
  for(const j of joints)for(const [id,xy] of [[j.base,j.on],[j.part,j.at]]){
    if(frames.some(f=>!anchorFits(actors[id],f.poses[id],xy)))
      return {error:actors[id].label+" 的铰点落在实体轮廓之外。圆轮锚点到中心的距离不得大于半径。"};
  }
  // Correct the unambiguous double rotation of a named upright. Never
  // change an authored track, a constrained member, or a rotating body.
  for(const [idx,a] of actors.entries()){
    if(!/^(?:固定)?(?:立柱|竖直支柱|竖杆|竖直杆|立杆)$/.test(a.label)||!plain(idx)||
       joints.some(j=>j.kind==="slide"&&j.base===idx))continue;
    const [,,w,h,angle]=frames[0].poses[idx];
    if(h>2*w&&Math.abs(angle%180)===90&&staticFields(idx,[4])){
      for(const f of frames)f.poses[idx][4]=0;
    }
  }
  let turn;
  try{
    if(changes){
      const widths=sizeIllustration(frames,joints,rotation.test(question));
      if(!widths)return {error:"请重新核对复合运动的行程。"};
      if(!widths.size&&!changes.length)return {};
      for(const [id,to] of widths){
        const from=frames[0].poses[id][2];
        changes.push({label:actors[id].label,field:"width",from,to});
        for(const f of frames)f.poses[id][2]=to;
      }
    }
    // Adjacent steps may share unchanged pose arrays from the model. Solve
    // the reference pose first, before computing relative scalar changes.
    const raw=frames.map(f=>f.poses);
    const initial=frames[0];
    if(joints.length)initial.joints=joints;
    if(relations.length)initial.relations=relations;
    initial.poses=constrain(raw[0].map(p=>p.slice()),joints);
    const model=relationModel(actors,frames,rope);
    for(let i=1;i<frames.length;i++)frames[i].poses=constrain(raw[i].map(p=>p.slice()),joints,initial);
    checkAuthoredTargets(model,steps,frames,raw);
    turn=turnRequest(question,actors,frames);
    if(bars.length||model||turn)checkTravel(frames,joints,turn,model);
  }catch(error){
    if(!(error instanceof RangeError))throw error;
    return {error:error.message+(/[。]$/.test(error.message)?"":"。请核对导轨、杆长和装配方向。")};
  }
  return {joints:joints.length?joints:undefined,turn};
}

// This helper is opt-in. Never infer that a dimensioned task, a request
// about a jam, or a reference to a prior diagram can be freely rescaled.
export function repairWorkshopTravel(raw,question){
  if(typeof question!=="string"||!question.trim()||raw?.layout!=="workshop")return null;
  if(raw.relations?.length)return null;
  const q=question.normalize("NFKC").replace(/\s+/g,"");
  if(!/演示|画|展示|图解|模拟|示意|可视化|拖|运动|动画|如何|原理|怎么|工作|转动|搭建|搭起来|想看|illustrate|animate|show|simulate/i.test(q)||
     !/杆|吊臂|吊绳|滑块|滑轨|导轨|旋转|转盘|飞轮|活塞|柱塞|往复|驱动|传动|往返|机构|crank|slider|rail|piston/i.test(q))return null;
  if(/\d|[°=<>≤≥%]|[零一两二三四五六七八九十百千万半]+(?:米|毫米|厘米|分米|寸|度|倍|分之|格|单位)|等长|同长|相等|一半|比例|比值|比.{0,6}[长短]|相同长度|长度相同|一样长|大于|小于|短于|长于|不能改|保持原|给定|尺寸|按图|如图|原图|上图|照片|图片|之前|前面|上次|刚才|沿用|附件|题设|标注|干涉|卡住|卡死|死点|过短|不足|太短|够不到|够不够|可达|超出|极限|无法|不可行|能否|radius|length|ratio|twice|inch|given|diagramabove|blocked|jammed/i.test(q))return null;
  if(!Array.isArray(raw.actors)||!Array.isArray(raw.steps)||raw.actors.length<2||raw.actors.length>9||raw.steps.length<2||raw.steps.length>6||
     !raw.actors.some(a=>a?.slide||a?.pin||a?.bar)||raw.actors.some(a=>!a?.label||!Array.isArray(a.at)))return null;
  const plan=structuredClone(raw),{actors,steps}=plan;
  if(actors.some(a=>a.pin&&!Array.isArray(a.pin)||a.bar&&!Array.isArray(a.bar)||
      a.slide&&typeof a.slide!=="string"))return null;
  const ids=new Map(actors.map((a,i)=>[a.label,i]));
  if(ids.size!==actors.length)return null;
  const index=name=>typeof name==="string"?ids.get(name):name-1;
  const coords=values=>values.length===6&&values.every(Number.isFinite)?values.map(n=>Math.round(n*1000)/1000):null;
  let poses=actors.map(a=>coords(a.at));
  if(poses.includes(null))return null;
  const frames=[];
  for(const step of steps){
    if(!Array.isArray(step?.move)||step.move.length>9)return null;
    poses=poses.map(p=>[...p]);
    for(const move of step.move){
      if(!Array.isArray(move))return null;
      const id=index(move[0]),p=coords(move.slice(1));
      if(!p||!poses[id])return null;
      poses[id]=p;
    }
    frames.push({poses});
  }
  const changes=[];
  recoverAttachments(plan,q,frames,index,changes);
  const text=[q,raw.opening,...steps.map(s=>s.text)].join("。");
  if(compile(actors,frames,changes,text).error||!changes.length)return null;
  for(const {label,from,to,field} of changes){
    if(field!=="width")continue;
    const id=ids.get(label);
    if(Math.abs(actors[id].at[2]-from)>.00051)return null;
    actors[id].at[2]=to;
    for(const step of steps)for(const move of step.move)if(index(move[0])===id)move[3]=to;
  }
  // Caller must still run inspectWorkshop and its normal geometry audit.
  return {plan,changes};
}

// Bound the swept envelope as well as the two endpoint poses. Subdivide
// turns to <= 5 degrees per interval. Smooth interpolation is never baked
// into these samples; the browser solves every rendered pose directly.
export function sweptFrames(frames){
  const joints=frames[0].joints;
  if(!joints&&!frames[0].relations)return frames;
  const result=[frames[0]];
  for(let i=1;i<frames.length;i++){
    const a=frames[i-1].poses,b=frames[i].poses;
    const steps=Math.max(frames[0].relations?12:1,Math.ceil(Math.max(...a.map((p,j)=>Math.abs(p[4]-b[j][4])))/5));
    for(let j=1;j<steps;j++)result.push({poses:interpolate(a,b,j/steps,joints,frames[0])});
    result.push(frames[i]);
  }
  return result;
}

// An arrow or an object name may already specify a colour. Resolve it to a
// finite, contrast-checked palette; never use free-form CSS from a model.
const paint={红:"#c0373f",橙:"#b75012",黄:"#ac7706",绿:"#028065",蓝:"#2065ba",紫:"#7950ac",黑:"#293846"};
export function alignAnnotations(input,question){
  const {actors,frames}=input;
  const descriptions=[question,...frames.map(f=>f.text)];
  for(const actor of actors){
    for(const text of descriptions){
      const entry=Object.entries(paint).find(([name])=>
        text.includes(name+"色"+actor.label)||text.includes(name+"色的"+actor.label)||
        actor.label.startsWith(name+"色"));
      if(entry){actor.color=entry[1];break;}
    }
  }
  // The coordinate system is y-down. In a single-direction move its
  // screen-space rotation is unambiguous even when the narration reverses it.
  if(!frames[0].joints||frames[0].relations)return;
  for(const [i,f] of frames.entries()){
    if(i===0||!/(?:顺|逆)时针/.test(f.text)||/先|再|然后|相反|若|假如|假设|如果|可能|(?:顺|逆)时针.*(?:顺|逆)时针/.test(f.text))continue;
    const signs=new Set(f.poses.map((p,n)=>Math.sign(p[4]-frames[i-1].poses[n][4])).filter(Boolean));
    if(signs.size===1)f.text=f.text.replace(/(?:顺|逆)时针/,signs.has(1)?"顺时针":"逆时针");
  }
}
