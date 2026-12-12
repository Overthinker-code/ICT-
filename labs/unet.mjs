// Square feature maps in H×W×C notation, omitting the batch axis. The
// unpadded configuration follows Ronneberger et al. (2015), Figure 1.
// https://arxiv.org/pdf/1505.04597
export const unetExamples=[
  {side:256,base:64,channels:1,classes:2,valid:0},
  {side:572,base:64,channels:1,classes:2,valid:1}
];
export const tensor=(n,c)=>n+"×"+n+"×"+c;

export function unetShape({side,base,channels,classes,valid}){
  if(![side,base,channels,classes,valid].every(Number.isInteger)||![0,1].includes(valid)||
    side>2048||side<(valid?188:32)||side%16!==(valid?12:0)||
    base<1||base>256||channels<1||channels>64||classes<1||classes>512)return null;
  const cut=valid?2:0;
  const stages=[{name:"输入",width:side,features:channels}];
  let n=side,c=channels;
  for(let level=0;level<5;level++){
    const features=base*2**level,width=n-2*cut;
    stages.push({name:level===4?"瓶颈":"E"+(level+1),input:n,inChannels:c,first:n-cut,width,features});
    c=features;n=level===4?width:width/2;
  }
  for(let level=4;level>=1;level--){
    const from=stages[level],features=from.features,up=n*2;
    const crop=(from.width-up)/2;
    n=up-2*cut;c=features;
    stages.push({name:"D"+level,level,up,source:from.width,crop,concatChannels:features*2,first:up-cut,width:n,features});
  }
  stages.push({name:"输出",width:n,features:classes,inChannels:c});
  return stages;
}
export function unetReadings(s){
  const stages=unetShape(s),point=Number.isInteger(s.stage)?stages?.[s.stage]:null;
  if(!point)return {};
  const {width,features,concatChannels,crop}=point;
  return {width,features,...(point.level?{concatChannels,crop}:{}),outputSide:stages[10].width};
}

const css=`
[data-kind=unet] .stage{padding:10px;display:flex;flex-direction:column;gap:9px;background:white;border:0;min-width:0}
[data-kind=unet] .metrics,[data-kind=unet] .status{display:none}
[data-kind=unet] .toolbar {justify-content:flex-end}
.unet-top,.unet-nav,.unet-cap,.unet-head{display:flex;align-items:center;justify-content:space-between;gap:6px}
.unet-top{flex-wrap:wrap}
.unet-cap{font-size:11px;color:#516874;font-weight:550}
.unet-cap span:first-child{color:#086658}
.unet-cap span:last-child{color:#325698}
.unet-switch{display:flex;gap:2px;padding:3px;background:#eff4f4;border-radius:9px}
.unet-switch button,.unet-nav button{font:600 12px/1.2 system-ui,sans-serif;min-height:29px;padding:5px 9px}
.unet-switch button{background:none;border-color:transparent}
.unet-switch button[aria-pressed=true]{background:white;color:#135d52;box-shadow:0 1px 4px #182f3121}
.unet-top strong{font-size:12px;color:#516874}
.unet-map{display:grid;grid-template-columns:minmax(0,1fr) minmax(68px,.85fr) minmax(0,1fr);gap:12px 0;position:relative;isolation:isolate}
.unet-unit{position:relative;padding:4px 5px;min-width:0;display:flex;gap:7px;align-items:center;justify-content:center;min-height:43px;line-height:1.2;border:1px solid var(--edge);border-radius:10px;background:var(--tint);color:var(--shade);transition:background .16s,border-color .16s,box-shadow .15s;font:600 12px/1.2 system-ui,sans-serif;--edge:#a8d8cc;--shade:#0f635b;--tint:#effaf7}
.unet-unit.decoder{--edge:#bcd1eb;--shade:#305889;--tint:#f1f6ff}
.unet-unit.bridge{--edge:#bccbcf;--shade:#385764;--tint:#f3f7f7;grid-column:1/4;justify-self:center;width:39%}
.unet-unit[aria-pressed=true]{background:var(--shade);border-color:var(--shade);color:white;box-shadow:0 2px 7px #1634432e}
.unet-unit.partner{border-color:#be742e;box-shadow:0 0 0 1px #d9a05e}
.unet-unit:not([aria-pressed=true]):hover{border-color:var(--shade);background:var(--tint)}
.unet-unit span{min-width:0}
.unet-shape{display:block;font-weight:570;font-size:clamp(10px,2.27vw,13px);font-variant-numeric:tabular-nums;margin-top:3px;letter-spacing:-.02em}
.unet-stack{position:relative;display:block;width:18px;height:24px;margin-right:6px;border:1px solid currentColor;border-radius:2px;transform:skewY(-14deg);opacity:.8}
.unet-stack:before,.unet-stack:after{content:"";position:absolute;inset:2px -4px -2px 3px;border-right:1px solid;border-bottom:1px solid;border-radius:0 2px 3px}
.unet-stack:after{inset:4px -7px -4px 6px}
.unet-rail{align-self:center;position:relative;z-index:1;min-width:0;min-height:33px;padding:0;border:0;border-radius:0;background:none;font-size:11px;font-weight:600;color:#5f7180}
.unet-rail:hover,.unet-rail[aria-pressed=true]{color:#a54b0f;background:none}
.unet-rail:before{content:"";position:absolute;inset:calc(50% - 1px) 4px auto 0;border-top:1px dashed #93a8b0;z-index:-1}
.unet-rail:after{content:"";position:absolute;right:2px;top:calc(50% - 4px);width:6px;height:6px;border-top:1.5px solid;border-right:1.5px solid;transform:rotate(45deg)}
.unet-rail[aria-pressed=true]:before {height:2px;border:none;background:repeating-linear-gradient(90deg,#c5702d 0 6px,#ffdcb8 6px 11px);animation:trace-skip .8s linear infinite}
@keyframes trace-skip{to{background-position:22px 0}}
.unet-rail b{display:inline-block;background:white;border-radius:6px;padding:4px 5px;font-size:inherit;font-variant-numeric:tabular-nums}
.unet-rail[aria-pressed=true] b{background:#fff0d9}
.unet-wire{position:absolute;inset:0;width:100%;height:100%;z-index:-1;pointer-events:none}
.unet-detail{border:1px solid #dce6e6;background:#f8fbfb;border-radius:12px;padding:10px 12px;min-width:0}
.unet-head strong{font-size:13px;color:#183f4b}
.unet-nav button{padding:3px 8px;min-height:26px}
.unet-steps{display:grid;gap:4px;margin-top:7px}
.unet-steps div{display:flex;justify-content:space-between;align-items:baseline;flex-wrap:wrap;gap:2px 6px;color:#435c66;font-size:12px}
.unet-steps strong{font-variant-numeric:tabular-nums;color:#204553}
.unet-steps .join{color:#8f4716;font-weight:600;background:#fff1dd;border-radius:6px;margin-inline:-5px;padding-inline:5px}
.unet-steps .join strong{color:#8f4716}
.unet-tune{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:6px}
.unet-tune label{font-size:11px;color:#516874}
.unet-tune select{display:block;width:100%;font:600 12px system-ui,sans-serif;border:1px solid #cadad8;background:white;border-radius:7px;color:#163c45;min-height:32px;padding:4px}
.unet-note{font-size:11.5px;color:#516874;line-height:1.45;margin:0}
@media(max-width:475px){
[data-kind=unet] .stage{padding:2px;gap:7px}
.unet-stack{display:none}
.unet-rail{font-size:10px}
.unet-rail b{padding:3px 2px}
.unet-unit{padding:3px 0;font-size:11px}
.unet-detail{padding:7px 8px}
.unet-head strong{font-size:12px}
.unet-top strong{font-size:11px}
.unet-tune select{padding-inline:2px}
}
@media(prefers-reduced-motion:reduce){.unet-rail[aria-pressed=true]:before{animation:none}.unet-unit{transition:none}}
`;

const el=(tag,cls,str)=>{
  const n=document.createElement(tag);
  if(cls)n.className=cls;
  if(str!=null)n.textContent=str;
  return n;
};
const pressed=(node,flag)=>node.setAttribute("aria-pressed",String(flag));
function connect(svg,container,items){
  const b=container.getBoundingClientRect();
  if(!b.width)return;
  svg.replaceChildren();
  const centers=items.map(item=>{
    const box=item.getBoundingClientRect();
    return {x:box.left-b.left+box.width/2,y:box.top-b.top,bottom:box.bottom-b.top,w:box.width};
  });
  const stroke=(d,color)=>{
    const path=document.createElementNS(svg.namespaceURI,"path");
    path.setAttribute("d",d);path.setAttribute("stroke",color);
    path.setAttribute("stroke-width","1.5");path.setAttribute("fill","none");
    path.setAttribute("stroke-linecap","round");path.setAttribute("stroke-linejoin","round");svg.append(path);
  };
  for(let i=0;i<10;i++){
    const down=i<5;
    const a=centers[i],z=centers[i+1];
    const pen=down?"#539b90":"#698dc1";
    if(i===4||i===5){
      const bridge=centers[5];
      const dest=bridge.x+(i===4?-1:1)*bridge.w*.5;
      const x=down?a.x:z.x;
      const y=(bridge.y+bridge.bottom)/2;
      stroke("M"+x+" "+(down?a.bottom:z.bottom)+" V"+y+" H"+dest,pen);
      if(down)stroke("M"+(dest-5)+" "+(y-3)+"l4 3-4 3",pen);
      else stroke("M"+(x-3)+" "+(z.bottom+5)+"l3 -4 3 4",pen);
      continue;
    }
    const y1=down?a.bottom:a.y,y2=down?z.y:z.bottom;
    stroke("M"+a.x+" "+y1+"V"+y2,pen);
    const dy=down?-1:1;
    stroke("M"+(z.x-3)+" "+(y2+dy*5)+"l3 "+(-dy*4)+" 3 "+(dy*4),pen);
  }
}

export function unet({scene,state,stage,set,button}){
  const style=el("style",null,css),top=el("div","unet-top"),tabs=el("div","unet-switch"),mode=el("strong");
  const head=el("div","unet-cap"),map=el("div","unet-map");
  head.append(el("span",null,"编码 ↓"),el("span",null,"跳接 · 通道拼接"),el("span",null,"↑ 解码"));
  const detail=el("div","unet-detail"),bar=el("div","unet-head"),name=el("strong"),nav=el("div","unet-nav");
  const steps=el("div","unet-steps"),tune=el("div","unet-tune"),note=el("p","unet-note");
  top.append(tabs,mode);bar.append(name,nav);detail.append(bar,steps);
  stage.append(style,top,head,map,detail,tune,note);
  const initial=scene.defaults;
  const selectStage=stage=>set({stage});
  const same=button("同填充示例",()=>set(unetExamples[0]),false,tabs);
  const paper=button("2015 原图",()=>set(unetExamples[1]),false,tabs);
  const prev=button("上一步",()=>selectStage(state.stage-1),false,nav);
  const next=button("下一步",()=>selectStage(state.stage+1),false,nav);
  const nodes=[],labels=[],values=[],rails=[];
  for(let i=0;i<=10;i++){
    const item=button("",()=>selectStage(i),false,map);
    nodes.push(item);item.dataset.layer=i;
    const text=el("span");
    labels[i]=el("b");values[i]=el("span","unet-shape");
    text.append(labels[i],values[i]);item.append(text);
    item.className="unet-unit "+(i<5?"encoder":i>5?"decoder":"bridge");
    item.style.gridRow=String(i<=5?i+1:11-i);
    if(i!==5)item.style.gridColumn=i<5?"1":"3";
    if(i!==0&&i!==10){
      const stack=el("i","unet-stack");
      stack.style.height=(26-3*Math.min(i,10-i))+"px";
      stack.style.width=(20-2*Math.min(i,10-i))+"px";item.prepend(stack);
    }
  }
  for(let i=1;i<=4;i++){
    const rail=button("",()=>selectStage(10-i),false,map);
    rail.className="unet-rail";rail.dataset.skip=i;
    rail.style.gridArea=(i+1)+" / 2";
    rail.append(el("b"));rails[i]=rail;
  }
  const svg=document.createElementNS("http://www.w3.org/2000/svg","svg");
  svg.setAttribute("class","unet-wire");svg.setAttribute("aria-hidden","true");map.append(svg);
  const redraw=()=>connect(svg,map,nodes);
  new ResizeObserver(redraw).observe(map);
  const inputs={};
  for(const [key,title] of [["side","输入边长"],["channels","输入通道"],["base","首级通道"],["classes","输出通道"]]){
    const label=el("label",null,title),input=el("select");label.append(input);tune.append(label);
    input.setAttribute("aria-label",title);
    input.onchange=()=>set({[key]:Number(input.value)});
    inputs[key]=input;
  }
  function populate(s){
    const options={side:s.valid?[188,252,380,508,572,700,1020]:[128,192,224,256,320,384,512,768,1024],
      channels:[1,3,4],base:[8,16,32,64,128],classes:[1,2,3,4,5,8,21]};
    for(const [k,input] of Object.entries(inputs)){
      const choices=options[k];
      if(k!=="side"||initial.valid===s.valid)choices.push(initial[k]);
      const list=[...new Set([...choices,s[k]])].sort((a,b)=>a-b);
      if(input.dataset.list!==list.join()){
        input.dataset.list=list.join();
        input.replaceChildren(...list.map(n=>{const option=el("option",null,String(n));option.value=n;return option;}));
      }
      input.value=String(s[k]);
    }
  }
  function row(label,value,accent=false){
    const n=el("div",accent?"join":"");
    n.append(el("span",null,label),el("strong",null,value));steps.append(n);
  }
  const shape=p=>tensor(p.width,p.features);
  const target={input:0,encoder:initial.stage>=1&&initial.stage<=4?initial.stage:1,bridge:5,
    skip:initial.stage>=6&&initial.stage<=9?initial.stage:6,decoder:initial.stage===9?6:9,output:10};
  const cues=Object.fromEntries(Object.entries(target).map(([key,i])=>[key,()=>({stage:i})]));
  return {cues,
    chapter(s){
      const key=s.stage===0?"input":s.stage<5?"encoder":s.stage===5?"bridge":s.stage===10?"output":s.stage===target.skip?"skip":"decoder";
      const index=scene.input.order.indexOf(key);return index<0?undefined:index;
    },
    render(s){
      const layers=unetShape(s);
      if(!layers||!layers[s.stage])return {};
      populate(s);
      const i=s.stage,p=layers[i];
      const original=Object.keys(unetExamples[1]).every(k=>s[k]===unetExamples[1][k]);
      pressed(paper,original);pressed(same,!s.valid);
      mode.textContent=(s.valid?"无填充":"同填充")+" · "+s.side+" → "+layers[10].width;
      for(let k=0;k<=10;k++){
        const value=layers[k],peer=k!==i&&i>0&&i!==5&&i<10&&k===10-i;
        labels[k].textContent=value.name;values[k].textContent=shape(value);
        nodes[k].setAttribute("aria-label",value.name+"，"+shape(value));
        nodes[k].classList.toggle("partner",peer);pressed(nodes[k],k===i);
        if(k>0&&k<=4){
          const route=rails[k];
          route.firstChild.textContent=value.features+" + "+value.features;
          route.setAttribute("aria-label","跳接 E"+k+" 到 D"+k+"，拼接 "+value.features*2+" 通道");
          pressed(route,k===i||k===10-i);
        }
      }
      name.textContent=p.name+" · "+(p.level?"解码与拼接":i===0?"输入图像":i===10?"逐像素分数":i===5?"最深特征":"编码与留存");
      prev.disabled=i===0;next.disabled=i===10;steps.replaceChildren();
      if(i===0){
        row("高 × 宽 × 通道",shape(p));
        row("两次 3×3 卷积",s.valid?"每次边长减 2":"每侧填充 1 格");
        row("四次 2×2 池化","每次边长减半");
      }else if(i===10){
        row("来自 D1",shape(layers[9]));
        row("1×1 卷积",p.inChannels+" → "+p.features+" 通道",true);
        row("输出分数图",shape(p));
      }else{
        if(p.level){
          row("2×2 上卷积",tensor(p.up,p.features));
          row("E"+p.level+(p.crop?" · 四边各裁 "+p.crop:" · 直接跳接"),p.source+" → "+p.up);
          row("拼接 "+p.features+" + "+p.features,tensor(p.up,p.concatChannels),true);
        }else row(i===1?"图像输入":"2×2 池化后",tensor(p.input,p.inChannels));
        row("第一次 3×3 卷积",tensor(p.first,p.features));
        row("第二次 3×3 卷积",shape(p));
        if(i<5)row("保留给 D"+i,"池化前的 "+p.features+" 个通道",true);
      }
      note.textContent="尺寸按高 × 宽 × 通道排列。"+(original?"2015 论文图 1，跳接前中心裁剪。":s.valid?"无填充变体，跳接前中心裁剪。":"教学示例使用同填充，跳接无需裁剪。");
      return unetReadings(s);
    }};
}
