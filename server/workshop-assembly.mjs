// Contacts are constraints, not independent coordinates. The planner owns
// the parts, stages and explanations. Resolve their local geometry together
// before choosing the viewport, to keep the parts in contact during a scrub.
export function assemble(actors,frames,links) {
  const find=pattern=>actors.findIndex(a=>pattern.test(a.label));
  const shape=type=>actors.findIndex(a=>a.shape===type);
  const first=frames[0].poses;
  const members=actors.map(({shape,label})=>({shape,label}));
  const exclude=new Set();
  function omitInternal(ids){
    for(const link of links)if(ids.includes(link.from-1)&&ids.includes(link.to-1))exclude.add(link);
  }
  const seed=shape("seed"),root=shape("root"),stem=shape("stem");
  if(seed>=0 && (root>=0||stem>=0)){
    const leaves=actors.flatMap((a,i)=>a.shape==="leaf"?[i]:[]);
    const soil=find(/土壤|地面|土层|泥土/);
    const opening=frames.findIndex(f=>/展[开叶]|叶片展开|长(?:出)?(?:真|新|嫩)?叶/.test(f.label));
    omitInternal([seed,root,stem,...leaves]);
    if(stem>=0&&!leaves.length)members[stem].shoot=true;
    if(soil>=0&&["surface","wall","block"].includes(actors[soil].shape))members[soil].shape="soil";
    const begins=id=>frames.findIndex(s=>s.focus===id);
    const start=begins(root),sprout=begins(stem);
    const leafAt=opening>=0?opening:Math.max(sprout,...leaves.map(begins));
    for(const [time,{poses}] of frames.entries()){
      const [x,y,,h]=poses[seed];
      if(soil>=0&&members[soil].shape==="soil")poses[soil]=[poses[soil][0],y+h*.16,poses[soil][2],2,0,0];
      let tip=y;
      for(const [id,dir,onset] of [[root,1,start],[stem,-1,sprout]]){
        if(id<0)continue;
        const p=poses[id],length=Math.max(p[2],p[3]),width=Math.min(p[2],p[3]);
        const active=onset<0||time>=onset;
        const near=y+dir*h*.24;
        const extent=active?length:.1;
        poses[id]=[x,near+dir*extent/2,width,extent,0,active?100:0];
        if(dir<0)tip=near-extent;
      }
      if(stem<0)continue;
      for(const id of leaves){
        const p=poses[id],dir=first[id][0]<first[seed][0]?-1:1;
        const on=time>=leafAt&&time>=sprout;
        const w=on?p[2]:.1,h=on?p[3]:.1;
        poses[id]=[x+dir*h*.4,tip-h*.3,w,h,-dir*125,on?100:0];
        members[id].attached=true;
      }
    }
  }

  // In a section through an arch, the thrust follows the arch, not the
  // straight line between the geometric centres of the abutments.
  const arch=actors.findIndex(a=>a.shape==="arc"&&/拱|石桥/.test(a.label));
  const supports=actors.flatMap((a,i)=>/桥台|墩|拱脚|支座|支墩/.test(a.label)&&i!==arch?[i]:[]);
  if(arch>=0&&supports.length===2){
    const [left,right]=supports.sort((a,b)=>first[a][0]-first[b][0]);
    const key=find(/拱顶石|楔石|锁石|拱心石/),deck=find(/桥面/);
    if(first[right][0]-first[left][0]>20&&first[left][1]>first[arch][1]&&first[right][1]>first[arch][1]){
      members[arch].masonry=true;
      omitInternal([left,right,arch,key,deck]);
      for(const {poses} of frames){
        const a=poses[left],b=poses[right],arc=poses[arch],center=(a[0]+b[0])/2;
        const base=Math.min(a[1]-a[3]/2,b[1]-b[3]/2);
        const top=Math.min(base-6,deck>=0?poses[deck][1]+poses[deck][3]/2+1.8:arc[1]-arc[3]/2);
        poses[arch]=[center,(base+top)/2,b[0]-a[0],base-top,0,100];
        if(key>=0&&key!==arch)poses[key]=[center,top,5,4,0,100];
      }
    }
  }
  const rotor=actors.findIndex(a=>a.shape==="wheel"&&/轮|盘/.test(a.label));
  const pads=actors.flatMap((a,i)=>/刹车块|制动块|闸皮|刹车片|制动片|刹车皮|摩擦片/.test(a.label)&&i!==rotor?[i]:[]);
  if(rotor>=0&&pads.length){
    const wheel=first[rotor];
    const arms=actors.flatMap((a,i)=>/夹器.*臂|钳臂|夹臂|刹车臂/.test(a.label)?[i]:[]);
    const on=frames.findIndex((s,i)=>i>0&&/夹住|夹紧|接触|压紧|制动|贴紧|减速|停下/.test(s.label+s.text));
    const when=on>0?on:frames.length-1;
    for(const [j,id] of pads.entries()){
      const side=j===1?1:pads.length===2?-1:Math.sign(first[id][0]-wheel[0])||-1;
      members[id].contact=rotor;
      for(const [i,f] of frames.entries()){
        const active=i>=when&&!/松开|分离|释放/.test(f.label);
        const [x,y,w]=f.poses[rotor],thickness=Math.min(first[id][2],w*.14);
        const gap=active?0:Math.min(4,w*.12);
        const reach=w/2+thickness/2+gap;
        f.poses[id]=[x+side*reach,y,thickness,Math.min(w*.32,first[id][3]),0,active?100:0];
        if(arms[j]!==undefined){
          // The two jaws share a pivot and end at the pad centres. Don't
          // render another bar from an arm's centre through the wheel.
          const pivot=y-w*.69;
          f.poses[arms[j]]=[x+side*reach/2,(y+pivot)/2,Math.hypot(y-pivot,reach),
            1.6,Math.atan2(y-pivot,side*reach)*180/Math.PI,100];
          omitInternal([arms[j],id]);
        }
      }
    }
  }
  return {actors:members,links:links.filter(link=>!exclude.has(link)),frames};
}

// Assemblies retain a compact law, not just the generated coordinates.
// The liquid volumes and the contact between fluid and piston are affine
// between keyframes once the chamber dimensions have been proved fixed.
export function assemblyIssue({assembly,actors,frames,links}){
  if(!assembly)return;
  const first=frames[0].poses, joints=frames[0].joints??[];
  const wrong=(i,ids=[])=>({ids,step:i+1,progress:i*100/(frames.length-1)});
  const fixed=(poses,id,keys)=>keys.every(k=>poses[id][k]===first[id][k]);
  const pin=(base,part,on,at)=>joints.some(j=>j.base===base&&j.part===part&&(!j.kind||j.kind==="pin")&&
    on.every((v,k)=>v===j.on[k])&&at.every((v,k)=>v===j.at[k]));
  if(assembly==="hanging"){
    if(actors.length!==4||["block","rod","rod","block"].some((s,i)=>actors[i].shape!==s)||
        !pin(0,1,[0,0],[-1,0])||!pin(1,2,[1,0],[0,-1])||!pin(2,3,[0,1],[0,-1])||
        joints.length!==3||frames[0].relations?.length)return wrong(0);
    for(const [i,{poses:p}] of frames.entries())if(!fixed(p,0,[0,1,2,3,4])||!fixed(p,1,[2,3])||
        [2,3].some(n=>!fixed(p,n,[2,3])||p[n][4]!==0))return wrong(i,[1,2,3]);
    return;
  }
  const shapes=["vessel","valve","vessel","block","valve","vessel","rod"];
  if(assembly!=="transfer"||frames.length!==5||actors.length!==shapes.length||
      shapes.some((s,i)=>actors[i].shape!==s)||!pin(3,6,[0,-1],[0,1])||joints.length!==1||
      frames[0].relations?.length||links.length!==4||
      [[1,2],[2,3],[3,5],[5,6]].some(([a,b])=>!links.some(l=>l.kind==="pipe"&&l.from===a&&l.to===b)))
    return wrong(0);
  const volume=p=>[0,2,5].reduce((sum,i)=>sum+p[i][2]*p[i][3]*p[i][5]/100,0);
  const total=volume(first);
  for(const [i,{poses:p}] of frames.entries()){
    const [left,inlet,chamber,piston,outlet,right]=p;
    if([0,1,2,4,5].some(n=>!fixed(p,n,[0,1,2,3,4]))||!fixed(p,3,[0,2,3])||!fixed(p,6,[2,3])||
        p.some(q=>q[4]!==0)||Math.abs(chamber[2]-piston[2])>.002||
        Math.abs(chamber[0]-piston[0])>1e-7||
        !(left[0]<inlet[0]&&inlet[0]<chamber[0]&&chamber[0]<outlet[0]&&outlet[0]<right[0]))
      return wrong(i,[2,3]);
    if(Math.abs(volume(p)-total)>Math.max(.02,total*2e-5)||
        Math.abs(chamber[1]+chamber[3]*(.5-chamber[5]/100)-piston[1]-piston[3]/2)>.002)
      return wrong(i,[0,2,5]);
    if(inlet[5]!==(i===1?100:0)||outlet[5]!==(i===3?100:0))return wrong(i,[1,4]);
    if(!i)continue;
    const prior=frames[i-1].poses;
    const flow=i<=2?left[5]<prior[0][5]&&right[5]===prior[5][5]&&piston[1]<prior[3][1]:
      left[5]===prior[0][5]&&right[5]>prior[5][5]&&piston[1]>prior[3][1];
    if(!flow)return wrong(i,[0,3,5]);
  }
}

// Solve one unambiguous contact with a stationary face. Orthogonally
// project the free object's centre, preserving its authored travel along
// the face. Constant radii or face-parallel blocks make this exact over
// every interpolated segment. Coupled mechanisms must use their own solver.
export function projectSupport(input, contacts, question) {
  const { actors, frames, links } = input;
  if (!question.trim() || input.rope || frames[0].joints?.length || frames[0].relations?.length || links.length ||
      actors.some(a => a.contact !== undefined || a.masonry || a.attached)) return;
  const text = [question,...frames.map(f=>f.text)].join(" ").normalize("NFKC");
  if (/\d|[°=<>≤≥%]|[零一两二三四五六七八九十百千万半]+(?:米|毫米|厘米|分米|寸|度|倍|分之|格|单位)|比例|给定|尺寸|按图|如图|原图|上图|照片|图片|之前|上次|刚才|沿用|附件|题设|标注|反弹|弹起|分离|脱离|离开|原样|卡住|间隙|悬空|保持原|能否|是否|碰撞|撞击|间距|无滑动|纯滚动/.test(text)) return;
  const pairs = new Map(contacts.filter(t=>t.continuous).map(t=>[t.ids.join(","),t.ids]));
  if (pairs.size !== 1) return;
  const ids = [...pairs.values()][0];
  const base = ids.find(i=>["surface","wall"].includes(actors[i].shape));
  const mover = ids.find(i=>["wheel","ball","block","piston"].includes(actors[i].shape));
  if (base === undefined || mover === undefined) return;
  const plane = frames[0].poses[base], init = frames[0].poses[mover];
  const [x,y,w,h,a] = plane;
  if (Math.max(w,h)<3*Math.min(w,h)) return;
  const theta = (a + (h>w ? 90 : 0))*Math.PI/180;
  const u = Math.cos(theta), v = Math.sin(theta);
  const circle = ["wheel","ball"].includes(actors[mover].shape);
  if (circle && Math.abs(init[2]-init[3])>1e-7) return;
  // Aligned faces only. A corner balanced on an edge is ambiguous.
  const angle = init[4]*Math.PI/180-theta;
  if (!circle && Math.abs(Math.sin(2*angle))>1e-8) return;
  const across = (circle || Math.abs(Math.cos(angle))>.5 ? init[3] : init[2])/2;
  const along = (circle || Math.abs(Math.cos(angle))>.5 ? init[2] : init[3])/2;
  const distance = (p)=> (p[1]-y)*u - (p[0]-x)*v;
  const sign = Math.sign(distance(init));
  if (!sign) return;
  const contact = sign*(Math.min(w,h)/2+across);
  const corrected = [], changes = [];
  for (const [i, f] of frames.entries()) {
    const p = f.poses[mover];
    if (f.poses[base].some((n,k)=>n!==plane[k]) || p[2]!==init[2] || p[3]!==init[3] ||
        (!circle && p[4]!==init[4]) || Math.sign(distance(p))!==sign) return;
    if (Math.abs((p[0]-x)*u + (p[1]-y)*v) + along > Math.max(w,h)/2 + 1e-8) return;
    const delta = contact-distance(p);
    if (Math.abs(delta)>Math.min(2,across*.5)) return;
    const result = [p[0]-delta*v,p[1]+delta*u,...p.slice(2)];
    corrected.push(result);
    if (Math.abs(delta)>1e-7) changes.push({field:"contact",label:actors[mover].label,
      support:actors[base].label,step:i+1,from:p.slice(0,2),to:result.slice(0,2)});
  }
  if (!changes.length) return;
  const candidate = structuredClone(input);
  candidate.frames.forEach((f,i)=>{ f.poses[mover]=corrected[i]; });
  return {candidate,changes,mover,base};
}
