import {constrain,interpolate} from "../labs/joints.mjs";

// A part has at most one parent. A closed loop needs a separate mechanism
// solver; accepting it here would make the outcome depend on drawing order.
export function attach(actors,frames){
  if(!actors.some(a=>a.pin))return {};
  const baseId=new Map(actors.map((a,i)=>[a.label,i]));
  const joints=[],resolved=new Set();
  for(let n=0;n<actors.length;n++){
    for(const [part,actor] of actors.entries()){
      if(resolved.has(part))continue;
      if(!actor.pin){resolved.add(part);continue;}
      const [name,u,v,x,y]=actor.pin;
      const base=baseId.get(name);
      if(base==null||base===part)return {error:actor.label+" 的 pin 必须引用另一个已命名的物件。"};
      if(!resolved.has(base))continue;
      resolved.add(part);
      joints.push({base,part,on:[u,v],at:[x,y]});
    }
  }
  if(resolved.size!==actors.length)return {error:"pin 连接不得循环。固定支座不写 pin。"};
  // A static, explicitly vertical support is occasionally described with
  // both a tall box AND another quarter turn. Only fix the unambiguous
  // double rotation, never an authored rotating body.
  for(const [idx,a] of actors.entries()){
    if(!/^(?:固定)?(?:立柱|竖直支柱|竖杆|竖直杆|立杆)$/.test(a.label)||a.pin)continue;
    const [,,w,h,angle]=frames[0].poses[idx];
    if(h>2*w&&Math.abs(angle%180)===90&&frames.every(f=>f.poses[idx][4]===angle)){
      for(const f of frames)f.poses[idx][4]=0;
    }
  }
  for(const f of frames){
    // Adjacent steps may share unchanged pose arrays from the model.
    f.poses=constrain(f.poses.map(p=>[...p]),joints);
  }
  frames[0].joints=joints;
  return {joints};
}

// Bound the swept envelope as well as the two endpoint poses. Subdivide
// turns to <= 5 degrees per interval. Smooth interpolation is never baked
// into these samples; the browser solves every rendered pose directly.
export function sweptFrames(frames){
  const joints=frames[0].joints;
  if(!joints)return frames;
  const result=[frames[0]];
  for(let i=1;i<frames.length;i++){
    const a=frames[i-1].poses,b=frames[i].poses;
    const steps=Math.ceil(Math.max(...a.map((p,j)=>Math.abs(p[4]-b[j][4])))/5);
    for(let j=1;j<steps;j++)result.push({poses:interpolate(a,b,j/steps,joints)});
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
  if(!frames[0].joints)return;
  for(const [i,f] of frames.entries()){
    if(i===0||!/(?:顺|逆)时针/.test(f.text)||/先|再|然后|相反|若|假如|假设|如果|可能|(?:顺|逆)时针.*(?:顺|逆)时针/.test(f.text))continue;
    const signs=new Set(f.poses.map((p,n)=>Math.sign(p[4]-frames[i-1].poses[n][4])).filter(Boolean));
    if(signs.size===1)f.text=f.text.replace(/(?:顺|逆)时针/,signs.has(1)?"顺时针":"逆时针");
  }
}
