// The same projection kernel drives the matrix inspector, narration and flow.
const stages=["embed","encode","masked","cross","mix","block","output"];
const titles=["位置编码","双向编码","因果掩码","交叉注意力","拼接多头","残差与前馈","输出回填"];
const mint="#82efcc", blue="#90c4ff", amber="#ffd092", white="#f1f8ff", muted="#acc2d6";
const vec=a=>"["+a.map(n=>n.toFixed(2)).join(", ")+"]";
const pct=w=>(100*w).toFixed(1)+"%";

// Reduced FFN with fixed illustrative weights, zero bias, unit LayerNorm gain.
const up=[[1,-1,.5,0],[-1,1,0,-.5],[.5,0,-1,1],[0,-.5,1,-1],
  [1,.5,0,-1],[-1,0,.5,1],[0,1,-.5,.5],[.5,-1,1,0]];
const down=[[1,0,-.5,0,.5,0,0,-1],[0,1,0,.5,-1,0,.5,0],
  [.5,-1,0,0,0,1,-.5,0],[0,0,1,-.5,0,-1,0,.5]];
const project=(matrix,x)=>matrix.map(line=>line.reduce((sum,w,i)=>sum+w*x[i],0));
export function feedForward(x){
  const hidden=project(up,x).map(v=>Math.max(0,v));
  const ff=project(down,hidden);
  const sum=x.map((v,i)=>v+ff[i]);
  const mean=sum.reduce((a,b)=>a+b,0)/sum.length;
  const sd=Math.sqrt(sum.reduce((a,b)=>a+(b-mean)**2,0)/sum.length+1e-5);
  return {hidden,ff,out:sum.map(v=>(v-mean)/sd)};
}

export function createTour({input,set,el,action,svgNode,attentionExample,decoderRows}){
  const rows=decoderRows(input),prefix=rows[3].prefix;
  let timer,play,view,playing=false,delay=6500;
  function stop(){
    clearTimeout(timer);
    playing=false;
    if(play)play.textContent="播放";
    view?.classList.add("still");
  }
  function go(index){
    const key=stages[index],mode=index<2?0:index===2?1:2;
    set({panel:3,module:input.modules.indexOf(key),mode});
  }
  function draw(root,s){
    clearTimeout(timer);
    const index=Math.max(0,stages.indexOf(input.modules[s.module]));
    const {row,head,mode,mask,scale}=s;
    const nav=el("div","tour-nav");
    stages.forEach((key,i)=>nav.append(action(titles[i],()=>{stop();go(i)},index===i)));
    view=el("div","tour-view");
    view.style.setProperty("--travel",delay===6500?"1s":"1.7s");
    const svg=svgNode(view,"svg",{viewBox:"0 0 640 332",role:"img","aria-label":titles[index]});
    const text=(x,y,t,c=white,size=16,anchor="middle")=>svgNode(svg,"text",{x,y,fill:c,"text-anchor":anchor,"font-size":size},t);
    function box(x,y,w,h,c,label,size=16){
      svgNode(svg,"rect",{x,y,width:w,height:h,rx:8,fill:c,"fill-opacity":.09,stroke:c,"stroke-opacity":.52});
      if(label){
        const node=text(x+w/2,y+h/2+5,label,c,size);
        const estimate=Array.from(label).reduce((sum,ch)=>sum+(ch.charCodeAt(0)>255?1:.57),0)*size;
        if(estimate>w-10){
          node.setAttribute("textLength",w-10);
          node.setAttribute("lengthAdjust","spacingAndGlyphs");
        }
      }
    }
    function flow(x,y,X,Y,c,w=1){
      const mid=(x+X)/2;
      const path={d:`M${x} ${y} C${mid} ${y} ${mid} ${Y} ${X} ${Y}`,fill:"none",stroke:c};
      svgNode(svg,"path",{...path,"stroke-width":1+10*w,opacity:.18});
      svgNode(svg,"path",{...path,"stroke-width":1+2*w,class:"tour-trace"});
    }
    const controls=el("div","tour-tools");
    const selectRow=i=>set({row:i,token:i});
    const choose=(list,active,fn)=>list.forEach((t,i)=>controls.append(action(t,()=>{stop();fn(i)},active===i)));
    const example=h=>attentionExample(mode,h,mask,scale)[row];
    const q=example(head),word=(mode===0?input.source:prefix)[row];
    const answer=rows[row].next;
    let note;
    text(20,29,"0"+(index+1)+"   /   "+titles[index],mint,17,"start");
    text(620,29,index===5?"前馈层 · 缩维演示":index===0||index===4?"原论文 · Base":index===6?"推理示意":"二维投影示例  ·  头 "+(head+1),muted,14,"end");
    if(index===0){
      ["源词","词嵌入","位置编码","编码器输入"].forEach((t,i)=>text([64,202,372,552][i],66,t,muted));
      input.source.forEach((t,i)=>{
        const y=86+i*51;
        box(20,y,88,36,white,t);
        flow(108,y+18,140,y+18,mint,.2);
        box(140,y,124,36,mint,"√512 · E"+(i+1));
        text(287,y+24,"+");box(310,y,124,36,blue,"PE("+i+")");
        flow(434,y+18,490,y+18,blue,.2);box(490,y,124,36,amber,"x"+(i+1));
      });
      text(320,312,"4 × 512     +     4 × 512     →     4 × 512",mint);
      note="每个词对应一行。正弦和余弦给各位置不同的编码，逐维相加后，词序进入表示，向量仍有 512 维。";
    }else if(index<=3){
      const keys=mode===1?prefix:input.source;
      const leak=mode===1&&!mask;
      text(84,65,mode===1?"右移译文":"原文",muted);
      text(302,65,"Q · K / √2",muted);text(440,65,"Softmax",muted);
      text(565,65,"Σ αⱼ Vⱼ",muted);
      box(508,144,118,66,mint);
      text(567,171,"头输出",mint);text(567,194,vec(q.value),white,14);
      keys.forEach((key,i)=>{
        const y=96+54*i,blocked=!Number.isFinite(q.scores[i]),future=mode===1&&i>row;
        const color=blocked?muted:future?amber:mode===2?blue:mint;
        const w=q.weights[i];
        box(16,y-19,136,38,color,key+"   "+(blocked?"屏蔽":"V"+(i+1)));
        if(!blocked)text(200,y-9,"K"+(i+1),color,13);
        if(!blocked){
          flow(152,y,248,y,color,w);
          flow(356,y,393,y,color,w);
          flow(487,y,508,177,color,w);
        }
        box(248,y-19,108,38,color,blocked?"−∞":q.scores[i].toFixed(3));
        box(393,y-19,94,38,color,pct(w));
      });
      text(18,309,"Q  ·  "+word+"   "+vec(q.query),amber,16,"start");
      text(622,309,mode===0?"双向读取":mode===2?"K、V 来自编码器":mask?"只读前缀":"对照实验 · 未来可见",leak?amber:blue,16,"end");
      choose(mode===0?input.source:prefix,row,selectRow);
      choose(["头 1","头 2"],head,i=>set({head:i}));
      if(mode===1)controls.append(action(mask?"关闭掩码":"恢复掩码",()=>{stop();set({mask:1-mask})}));
      controls.append(action("查看矩阵",()=>set({panel:1})));
      note=mode===0?"选中「"+word+"」作为查询。每个位置都能读取整句，线宽表示对应的权重。换一个头，投影矩阵随之改变。":
        mode===2?"预测 "+answer+" 时，查询来自解码器，键和值来自原句。读取完整原文不会暴露后面的译文。权重描述信息混合，不等同于词语对齐。":
        row===3?"这一行已位于末尾，没有未来列。换到 "+prefix[1]+" 再切换掩码，观察预测 "+rows[1].next+" 时的区别。":
        mask?"预测 "+answer+" 时，它就在右移输入的第 "+(row+2)+" 列。掩码在归一化前把这一列及后面各列设为 −∞，使其权重为零。":
        "预测 "+answer+" 时，答案本身分到了 "+pct(q.weights[row+1])+" 的权重。未来信息已经进入加权和，推理时却拿不到它。";
    }else if(index===4){
      [0,1].forEach(h=>{
        const y=86+h*108;
        box(22,y,174,68,h?blue:mint);
        text(109,y+26,"交叉注意力 · 头 "+(h+1));text(109,y+50,vec(example(h).value),h?blue:mint);
        flow(196,y+34,276,148+h*50,h?blue:mint,.6);
      });
      box(276,110,114,124,white,"Concat");
      flow(390,172,453,172,amber,.5);
      box(453,140,70,64,amber,"Wᴼ");flow(523,172,560,172,mint,.5);box(560,140,64,64,mint,"512");
      text(320,305,"Base   ·   8 × 64   →   512   →   512",blue);
      note="两个演示头分别计算，再按特征维拼接。原论文每层并行使用八个 64 维头，输出投影让不同头的信息重新组合。";
    }else if(index===5){
      const x=[...example(0).value,...example(1).value];
      const {hidden,ff,out}=feedForward(x);
      const columns=[x,hidden,ff,out],xs=[76,248,426,560];
      const cy=(k,i)=>174+(i-(columns[k].length-1)/2)*(k===1?29:49);
      ["输入 x","ReLU","FFN(x)","归一化"].forEach((t,i)=>text(xs[i],57,t,muted,15));
      svgNode(svg,"path",{d:"M76 248 V296 H560 V248",class:"tour-trace",stroke:amber,fill:"none","stroke-width":2});
      text(320,319,"残差相加   ·   x + FFN(x)",amber,15);
      function connect(k,weights){
        weights.forEach((line,j)=>line.forEach((w,i)=>{
          const contribution=columns[k][i]*w;
          const active=contribution!==0&&(k!==0||hidden[j]>0);
          const props={x1:xs[k],x2:xs[k+1],y1:cy(k,i),y2:cy(k+1,j),
            stroke:active?(contribution>0?mint:blue):muted,"stroke-width":active?1+Math.min(3,Math.abs(contribution)*2):.7};
          svgNode(svg,"line",{...props,opacity:active ? .48 : .13});
          if(active)svgNode(svg,"line",{...props,class:"tour-signal",pathLength:100,style:"animation-delay:"+k*1.2+"s"});
        }));
      }
      connect(0,up);connect(1,down);
      for(let i=0;i<4;i++)flow(xs[2],cy(2,i),xs[3],cy(3,i),amber,.22);
      columns.forEach((values,k)=>values.forEach((v,i)=>{
        const c=v===0?muted:v>0?mint:blue;
        svgNode(svg,"rect",{x:xs[k]-29,y:cy(k,i)-12,width:58,height:24,rx:12,fill:"#112739",stroke:c});
        text(xs[k],cy(k,i)+5,v.toFixed(2),c,14);
      }));
      choose(prefix,row,selectRow);
      note="切换词元，观察哪些神经元被 ReLU 置零。用两头拼接值作独立算例，绿色为正，蓝色为负。这里演示 4 → 8 → 4，原版前馈层为 512 → 2048 → 512。";
    }else{
      rows.forEach(({prefix,next},i)=>{
        const y=78+i*60,c=i===row?mint:muted;
        text(25,y+6,String(i+1),c);box(50,y-20,234,40,c,prefix.join("   "));
        flow(284,y,354,y,c,i===row ? .9 : .1);
        box(354,y-20,144,40,c,"投影 · Softmax");
        flow(498,y,535,y,c,.3);box(535,y-20,90,40,c,next);
      });
      choose(input.target,row,selectRow);
      note="第 "+(row+1)+" 步，解码器用 "+rows[row].prefix.join(" ")+" 预测下一词。示例选取 "+answer+"，再把它接到前缀末尾。推理时只有已生成的词可用。";
    }
    const bar=el("div","tour-nav");
    function schedule(){
      if(index===6&&row===3){stop();return}
      timer=setTimeout(()=>index===6?selectRow(row+1):index===5?set({module:input.modules.indexOf("output"),row:0,token:0}):go(index+1),index===6?delay/3:delay);
    }
    play=action(playing?"暂停":"播放",()=>{
      if(playing)return stop();
      playing=true;play.textContent="暂停";view.classList.remove("still");
      if(index===6&&row===3)set({panel:3,module:input.modules.indexOf("embed"),mode:0,row:1,token:1});else schedule();
    });
    bar.append(action("从头播放",()=>{playing=true;if(index)go(0);else drawAgain()}),play,
      action(delay===6500?"慢放":"正常速度",()=>{delay=delay===6500?11000:6500;drawAgain()}));
    function drawAgain(){const host=view.parentElement;host.replaceChildren(host.firstElementChild);draw(host,s)}
    const caption=el("div","tour-caption",note);
    caption.setAttribute("aria-live","polite");
    root.append(nav,view,controls,caption,bar);
    if(playing)schedule();else stop();
  }
  return {go,draw,stop};
}
