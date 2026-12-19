import { clamp } from "./models.mjs";
import { element } from "./lab-dom.mjs";

function diagramText(node, fragments) {
  if (typeof fragments === "string") {
    node.textContent=fragments;
    return node;
  }
  node.replaceChildren(...fragments.map(fragment=>{
    if (!fragment.math) return document.createTextNode(fragment.text);
    const math=element("span",undefined,"diagram-math");
    // MathML is rendered by the server with KaTeX trust disabled.
    math.innerHTML=fragment.math;
    return math;
  }));
  return node;
}


export const drawSequence = lab => {
  const {layout="flow",steps,subjects}=lab.scene.input;
  const last=steps.length-1, flow=layout==="flow", compare=layout==="compare";
  const multi=subjects?.length>2, pair=[0,1];
  const narrow=multi && matchMedia("(max-width:"+(subjects.length===3?480:610)+"px)");
  let paired=multi && narrow.matches, mask, switchView;
  const pickers=[];
  const bar=element("div",undefined,"diagram-bar");
  const caption=element("span"), actions=element("div",undefined,"diagram-actions");
  const graph=element("div",undefined,"diagram");
  const detail=element("p",undefined,"diagram-detail");
  const modes=new Map(), revealed=new Set();
  let mode="", review, previous, next;
  bar.append(caption,actions);
  lab.stage.dataset.diagram=layout;
  lab.stage.append(bar);
  if (subjects) {
    const heading=element("div",undefined,"diagram-heading");
    heading.append(element("span","对照维度"),...subjects.map(subject=>element("strong",subject)));
    graph.append(heading);
    if (multi) {
      const dropdown=(where,label)=>{
        const select=element("select");
        select.setAttribute("aria-label",label);
        where.append(select);
        return select;
      };
      graph.classList.add("multi-compare");
      graph.style.setProperty("--subjects",subjects.length);
      switchView=lab.button("",()=>arrange(!paired),false,actions);
      mask=dropdown(actions,"遮住一列");
      mask.add(new Option("不遮挡",""));
      subjects.forEach((name,i)=>mask.add(new Option("遮住「"+name+"」",String(i))));
      mask.onchange=()=>practice(mask.value);
      for (const side of [0,1]) {
        const picker=dropdown(heading,side?"右列对象":"左列对象");
        subjects.forEach((name,i)=>picker.add(new Option(name,String(i))));
        picker.onchange=()=>{
          const next=Number(picker.value);
          if (pair[1-side]===next) pair[1-side]=pair[side];
          pair[side]=next;
          arrange(true);
          picker.focus({preventScroll:true});
        };
        pickers.push(picker);
      }
      narrow.addEventListener("change",()=>arrange(narrow.matches));
    }
  }
  if (layout==="causes") {
    graph.style.setProperty("--cause-count",String(steps.length));
    lab.stage.append(element("div",lab.scene.title,"diagram-result"));
  }
  lab.stage.append(graph);
  if (!compare) lab.stage.append(detail);
  if (flow) {
    previous=lab.button("上一步",()=>select(lab.state.step-1));
    next=lab.button("下一步",()=>select(lab.state.step+1),true);
  }
  if (subjects && !multi) {
    modes.set("left",lab.button("遮左列",()=>practice("left"),false,actions));
    modes.set("right",lab.button("遮右列",()=>practice("right"),false,actions));
  } else if (!compare) {
    review=lab.button(flow?"顺序练习":"匹配原因",()=>practice("quiz"),false,actions);
  }
  const nodes=steps.map(({label,text,left,right,cells},index)=>{
    const button=lab.button("",()=>{
      if (subjects && mode) {
        if (revealed.has(index)) revealed.delete(index);
        else revealed.add(index);
      }
      select(index);
    },false,graph);
    if (flow) {
      const number=element("span",index+1,"diagram-number");
      number.setAttribute("aria-hidden","true");
      button.append(number);
    }
    button.append(element("strong",label));
    if (subjects) {
      for (const [i,fragments] of (cells??[left,right]).entries()) {
        const cell=element("span");
        if (multi) cell.dataset.subject=subjects[i];
        cell.append(diagramText(element("span"),fragments));
        button.append(cell);
      }
    } else if (compare) button.append(diagramText(element("span"),text));
    return button;
  });
  function arrange(usePair) {
    paired=usePair;
    switchView.textContent=paired?"查看全部":"选两列";
    switchView.setAttribute("aria-pressed",String(paired));
    graph.classList.toggle("paired",paired);
    graph.classList.toggle("stacked",!paired && narrow.matches);
    graph.querySelectorAll(".diagram-heading strong").forEach(head=>head.hidden=paired);
    pickers.forEach((picker,i)=>{
      picker.hidden=!paired;
      picker.value=String(pair[i]);
    });
    subjects.forEach((_,i)=>{
      mask.options[i+1].hidden=paired && !pair.includes(i);
      mask.options[i+1].disabled=mask.options[i+1].hidden;
      for (const row of nodes) {
        const cell=row.children[i+1];
        cell.hidden=paired && !pair.includes(i);
        cell.style.order=paired?pair.indexOf(i)+1:i+1;
      }
    });
    if (mode) practice("");
    else show(lab.state);
  }
  if (multi) arrange(paired);
  function select(index) {
    const step=clamp(index,0,last);
    lab.set({step});
    parent.postMessage({type:"learning:select-step",index:step,locate:!mode},"*");
  }
  function show({step}) {
    if (mode==="quiz") return {};
    const position=clamp(Math.round(step),0,last);
    const covered=multi && mode?Number(mode):mode==="left"?0:mode==="right"?1:-1;
    nodes.forEach((button,index)=>{
      button.setAttribute("aria-pressed",String(position===index));
      if (!subjects) return;
      if (covered!==-1) button.setAttribute("aria-expanded",String(revealed.has(index)));
      else button.removeAttribute("aria-expanded");
      const label=[steps[index].label];
      for (const column of paired?pair:subjects.keys()) {
        const cell=button.children[column+1];
        const hidden=column===covered && !revealed.has(index);
        cell.classList.toggle("covered",hidden);
        label.push(subjects[column]+"，"+(hidden?"点开核对":cell.textContent));
      }
      button.setAttribute("aria-label",label.join("。"));
    });
    if (!compare) diagramText(detail,steps[position].text);
    if (flow) {
      previous.disabled=position===0;
      next.disabled=position===last;
    }
    if (mode) {
      caption.textContent="已核对 "+revealed.size+" / "+steps.length;
      lab.status.textContent=revealed.size===steps.length?"全部核对完毕。"+(multi?"选「不遮挡」恢复对照。":"点同一个遮挡按钮恢复对照。"):"先回忆「"+subjects[covered]+"」，再点对应行核对。";
    } else {
      caption.textContent=flow?"第 "+(position+1)+" 步，共 "+steps.length+" 步":
        multi?(paired?"两两对照":subjects.length+" 项对照"):compare?"并排对照":"共同因素";
      lab.status.textContent="";
    }
    lab.status.hidden=!mode;
    return {};
  }

  // Only flow has an order. For parallel causes, match a clue to its category.
  const quiz=element("section",undefined,"diagram-quiz");
  const clue=element("div",undefined,"quiz-clue"), choices=element("div",undefined,"quiz-choices");
  const feedback=element("div",undefined,"quiz-feedback");
  const recap=element("div",undefined,"quiz-recap");
  const retry=lab.button("再练一次",()=>{startQuiz();choices.firstChild.focus();},false,recap);
  clue.setAttribute("aria-live","polite");
  feedback.setAttribute("role","status");
  quiz.append(clue,choices,feedback,recap);
  quiz.hidden=true;
  lab.stage.append(quiz);
  function shuffled() {
    const ids=steps.map((_,i)=>i);
    for (let i=last;i>0;i--) {
      const pick=Math.floor(Math.random()*(i+1));
      [ids[i],ids[pick]]=[ids[pick],ids[i]];
    }
    return ids;
  }
  function startQuiz() {
    let count=0;
    const missed=new Set();
    const order=flow?steps.map((_,i)=>i):shuffled();
    const options=shuffled();
    if (options.length>2 && options.every((id,i)=>id===order[i])) options.push(options.shift());
    const answers=[];
    const prompt=()=>{
      caption.textContent=(flow?"顺序练习":"匹配原因")+" · "+count+" / "+steps.length;
      if (count===steps.length) {
        clue.textContent=flow?"顺序正确，试着说说相邻步骤的关系。":"全部匹配正确。";
        if (flow) choices.replaceChildren(...answers);
        if (missed.size) {
          clue.textContent=flow?"顺序已排好。可以再看一下刚才卡住的步骤。":"全部匹配完成。可以再看一下刚才不确定的原因。";
          for (const id of missed) {
            const inspect=lab.button("重看「"+steps[id].label+"」",()=>{
              practice("");
              select(id);
              nodes[id].focus();
            },false,recap);
            inspect.className="review-missed";
          }
        }
        recap.hidden=false;
        retry.focus();
      } else if (flow) {
        clue.textContent=count===0?"按这张图的顺序，先做什么？":"「"+steps[order[count-1]].label+"」之后是哪一步？";
      } else diagramText(clue,steps[order[count]].text);
    };
    choices.replaceChildren();
    feedback.replaceChildren();
    recap.hidden=true;
    recap.replaceChildren(retry);
    options.forEach(id=>{
      const option=lab.button("",()=>{
        const expected=order[count];
        choices.querySelector(".miss")?.classList.remove("miss");
        if (id!==expected) {
          missed.add(expected);
          option.classList.add("miss");
          feedback.dataset.correct="false";
          feedback.textContent=flow?"「"+steps[id].label+"」在后面。再想想前面还需要做什么。":"这段话对应另一个原因。再看一次描述。";
          return;
        }
        option.disabled=true;
        option.firstChild.textContent=flow?String(count+1):"✓";
        feedback.dataset.correct="true";
        if (flow) diagramText(feedback,steps[id].text);
        else feedback.textContent="匹配正确 · "+steps[id].label;
        count++;
        select(id);
        prompt();
        choices.querySelector("button:enabled")?.focus({preventScroll:true});
      },false,choices);
      option.append(element("span",undefined,"diagram-number"),element("strong",steps[id].label));
      answers[id]=option;
    });
    prompt();
  }
  function practice(key) {
    mode=key===mode?"":key;
    if (mask) mask.value=mode;
    revealed.clear();
    const testing=mode==="quiz";
    for (const [side,button] of modes) button.setAttribute("aria-pressed",String(side===mode));
    if (review) {
      review.textContent=testing?"返回图解":flow?"顺序练习":"匹配原因";
      graph.hidden=detail.hidden=testing;
      if (flow) previous.hidden=next.hidden=testing;
    }
    quiz.hidden=!testing;
    if (testing) startQuiz();
    else show(lab.state);
    parent.postMessage({type:"learning:practice",active:!!mode},"*");
  }
  lab.stage.addEventListener("keydown",event=>{
    if (event.key!=="Escape" || !mode) return;
    const button=review??mask??modes.get(mode);
    practice("");
    button.focus();
  });
  return {
    cues:Object.fromEntries(steps.map((_,i)=>["s"+i,()=>{
      if (mode) practice("");
      return {step:i};
    }])),
    reset() {
      if (multi) {
        pair[0]=0;
        pair[1]=1;
        arrange(narrow.matches);
      } else if (mode) practice("");
      lab.set(lab.scene.defaults);
    },
    render:show,
  };
};
