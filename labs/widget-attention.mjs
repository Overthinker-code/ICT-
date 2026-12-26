import { readingText } from "./reading-text.mjs";
import { attention, clamp } from "./models.mjs";
import { element } from "./lab-dom.mjs";

export const drawAttention = lab => {
  const {tokens,values,query,heads=1}=lab.scene.input;
  const groups=Array.from({length:heads},(_,h)=>tokens.map((_,i)=>(h===0?"score":"head"+(h+1)+"Score")+i));
  const current=state=>clamp(Math.round(state.head??0),0,heads-1);
  const sentence=element("p",undefined,"attention-query");
  for(const part of query.split(/(【[^】]+】)/).filter(Boolean))
    sentence.append(part.startsWith("【")?element("mark",part.slice(1,-1)):document.createTextNode(part));
  const title=element("div",undefined,"attention-title");
  title.append(sentence,element("span",heads>1?"教学示例 · "+heads+" 头":"教学示例"));
  const choices=element("div",undefined,"attention-choices");
  choices.hidden=heads===1;
  choices.setAttribute("role","group");
  choices.setAttribute("aria-label","切换注意力头");
  choices.style.setProperty("--heads",Math.min(4,heads));
  const chooser=heads===1?[]:groups.map((_,index)=>{
    const name="第"+"一二三四五六七八"[index]+"头";
    const button=lab.button(name,()=>lab.set({head:index}),false,choices);
    button.setAttribute("aria-label",name);
    const cells=tokens.map(()=>{
      const cell=element("i");cell.setAttribute("aria-hidden","true");
      return cell;
    });
    const strip=element("span");
    strip.append(...cells);
    button.append(strip);
    return {button,cells};
  });
  const header=element("div",undefined,"attention-head");
  const groupLabel=element("span","归一化权重");
  header.append(element("span","词语 · 匹配分数"),groupLabel);
  const tools=element("div",undefined,"attention-tools");
  lab.control("temperature","温度",.1,3,.1,"",null,"range",tools,heads>1?"共用温度":"温度");
  const stack=element("div",undefined,"attention-bars");
  // Long examples get explicit pages rather than a second, easy-to-miss
  // scroll area. All tokens still participate in the same softmax.
  const pager=element("div",undefined,"attention-pages");
  const pageSize=tokens.length<=5?tokens.length:Math.ceil(tokens.length/Math.ceil(tokens.length/4));
  let page=0;
  pager.hidden=tokens.length<=pageSize;
  const prev=lab.button("上一组",()=>{page--;lab.set({});},false,pager);
  const position=element("span");
  pager.append(position);
  const next=lab.button("下一组",()=>{page++;lab.set({});},false,pager);
  const outputStrip=element("div",undefined,"attention-output");
  const panes=groups.map((keys,head)=>{
    const lane=element("div");
    stack.append(lane);
    const bars=tokens.map((token,i)=>{
      const row=element("div",undefined,"meter attention-row");
      const input=element("div",undefined,"attention-score");
      lab.control(keys[i],"「"+token+"」匹配分数",-6,6,.1,"",null,"range",input,token);
      const track=element("i"),fill=element("b"),value=element("strong");
      track.append(fill);
      row.append(input,track,value);
      lane.append(row);
      return {row,fill,value};
    });
    const reading=element("strong");
    const plot=element("div",undefined,"attention-vector");
    const dimensions=values[0].map((_, i)=>{
      const axis=element("i");
      const fill=element("b");
      axis.style.setProperty("--component",i===0?"#277b65":"#527da8");
      axis.append(fill);
      plot.append(axis);
      return fill;
    });
    const tag=element("div");
    tag.append(element("span",heads===1?"加权输出":"第 "+(head+1)+" 头输出"),reading,plot);
    outputStrip.append(tag);
    return {lane,bars,reading,dimensions,tag};
  });
  lab.stage.dataset.panel="attention";
  lab.stage.append(title,choices,tools,header,stack,pager,outputStrip);
  const changedScores=focus=>{
    if(focus)page=0;
    return Object.fromEntries(groups[current(lab.state)].map((key,i)=>[key,i===0&&focus?4:0]));
  };
  lab.button("均匀分配",()=>lab.set(changedScores(false)));
  lab.button("突出首词",()=>lab.set(changedScores(true)));
  const initialScores=()=>Object.fromEntries(groups[current(lab.state)].map(key=>[key,lab.scene.defaults[key]]));
  if(heads>1)lab.button("还原当前头",()=>lab.set(initialScores()));
  return {
    reset(){page=0;lab.set(lab.scene.defaults);},
    cues:{
      compare:()=>({head:0}),
      temperature:()=>({temperature:lab.scene.defaults.temperature,...initialScores()}),
      equal:()=>changedScores(false),focus:()=>changedScores(true)
    },
    render(state){
      const active=current(state);
      const begin=page*pageSize,end=Math.min(tokens.length,begin+pageSize);
      prev.disabled=page===0;
      next.disabled=end===tokens.length;
      if(!pager.hidden)position.textContent="第 "+(begin+1)+"–"+end+" 词，共 "+tokens.length+" 词";
      if(heads>1)groupLabel.textContent="第 "+(active+1)+" 头权重";
      const results=groups.map(keys=>attention(keys.map(key=>state[key]),values,state.temperature));
      panes.forEach(({lane,bars,reading,dimensions,tag},index)=>{
        lane.hidden=index!==active;
        const {weights,output}=results[index];
        const largest=Math.max(...weights), spread=largest-Math.min(...weights);
        // The miniature strips compare every head at once. Only the active
        // editor needs rows, and a pair still shows both output vectors.
        if(heads>1) {
          const {button,cells}=chooser[index];
          button.setAttribute("aria-pressed",String(index===active));
          button.title=tokens.map((word,i)=>word+" "+(100*weights[i]).toFixed(1)+"%").join(" · ");
          cells.forEach((cell,i)=>cell.style.opacity=String(.1+.9*Math.sqrt(weights[i])));
          tag.hidden=heads>2 && index!==active;
          tag.toggleAttribute("data-active",index===active);
        }
        const text="["+output.map(value=>readingText(value)).join(", ")+"]";
        if(reading.textContent!==text)reading.textContent=text;
        if(index!==active && heads>2)return;
        bars.forEach(({row,fill,value},i)=>{
          row.hidden=i<begin||i>=end;
          row.toggleAttribute("data-most",spread>1e-9&&weights[i]===largest);
          fill.style.setProperty("--fill",weights[i]*100+"%");
          value.textContent=(weights[i]*100).toFixed(1)+"%";
        });
        dimensions.forEach((fill,axis)=>fill.style.setProperty("--fill",clamp(output[axis],0,1)*100+"%"));
      });
      const {weights,output}=results[active];
      const max=Math.max(...weights);
      const ties=tokens.filter((_,i)=>Math.abs(weights[i]-max)<1e-9);
      lab.status.textContent = max-Math.min(...weights)<1e-8
        ? "所有词得分相同，调温度也会均分。提高任意一个词的得分再试。"
        : (ties.length>1?ties.length+" 个词并列最高，各":"「"+tokens[weights.indexOf(max)]+"」权重最高，")+"占 "+(max*100).toFixed(1)+"%。"+(heads>1?"色块按词序排列，颜色越深权重越大。":"降低温度会让高分词更突出。");
      return {component1:output[0],component2:output[1],total:weights.reduce((a,b)=>a+b,0)*100,peak:max*100};
    }
  };
};
