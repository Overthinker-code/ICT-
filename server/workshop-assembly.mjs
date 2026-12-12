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
