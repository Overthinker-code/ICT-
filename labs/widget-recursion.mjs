import { clamp, factorialTrace, fibonacciTrace } from "./models.mjs";
import { element } from "./lab-dom.mjs";

export const drawRecursion = lab => {
  const fibonacci = lab.scene.input.algorithm === "fibonacci";
  const gcd = lab.scene.input.algorithm === "gcd";
  const permutation=lab.scene.input.algorithm==="permutation";
  const named=gcd||permutation;
  const name = n => named ? n : fibonacci ? "F("+n+")" : n+"!";
  function permutationTrace(letters) {
    const stack=[],steps=[],results=[];
    const save=(phase,text)=>steps.push({phase,stack:[...stack],text,results:[...results]});
    function visit(prefix,remaining) {
      stack.unshift(prefix||"∅");
      save("call",prefix?"选 "+prefix.at(-1)+"，当前前缀为 "+prefix+"。":"从空前缀开始，先选第一个字符。");
      if (!remaining.length) {
        results.push(prefix);
        save("base","所有字符都用完了，记录 "+prefix+"。");
      }
      for(const char of remaining)visit(prefix+char,remaining.replace(char,""));
      stack.shift();
      save("return",prefix?"撤销 "+prefix.at(-1)+"，回到 "+stack[0]+"。":"所有分支都已遍历，共找到 "+results.length+" 种排列。");
    }
    save("ready","用下一步展开调用栈，或直接跳到下一种排列。");
    visit("",letters);
    return steps;
  }
  function euclideanTrace(a,b) {
    const stack=[],steps=[{phase:"ready",stack:[]}];
    // Both inputs are positive, bounded integers except that b may already be zero.
    while (true) {
      stack.unshift("gcd("+a+", "+b+")");
      steps.push({phase:"call",stack:[...stack],division:b ? a+" = "+Math.floor(a/b)+" × "+b+" + "+a%b : ""});
      if(!b)break;
      [a,b]=[b,a%b];
    }
    steps.push({phase:"base",stack:[...stack],returned:a});
    while(stack.length) {
      const popped=stack.shift();
      steps.push({phase:"return",stack:[...stack],returned:a,popped});
    }
    return steps;
  }
  let timer=0;
  let snapshots;
  let tracedN;
  function trace(n){
    if (permutation) return snapshots??=permutationTrace(lab.scene.input.letters);
    if (gcd) {
      const {a,b}=lab.state,tag=a+","+b;
      if(tracedN!==tag){tracedN=tag;snapshots=euclideanTrace(a,b);}
      return snapshots;
    }
    if(tracedN!==n){tracedN=n;snapshots=(fibonacci ? fibonacciTrace : factorialTrace)(n);}
    return snapshots;
  }
  function stop(){clearTimeout(timer);timer=0;play.textContent="播放";}
  function move(step){lab.set({step:clamp(step,0,trace(lab.state.n).length-1)});}
  function tick(){
    if(lab.state.step===trace(lab.state.n).length-1){stop();return;}
    move(lab.state.step+1);
    timer=setTimeout(tick,980);
  }
  const previous=lab.button("上一步",()=>{stop();move(lab.state.step-1);});
  const next=lab.button("下一步",()=>{stop();move(lab.state.step+1);},true);
  const play=lab.button("播放",()=>{
    if(timer){stop();return;}
    if(lab.state.step===trace(lab.state.n).length-1)move(0);
    play.textContent="暂停";tick();
  });
  const controls=element("div",undefined,"scene-controls");
  if(permutation) {
    const events=trace();
    lab.control("step","回溯进度",0,events.length-1,1,"",null,"range",controls);
    lab.button("下一种排列",()=>{
      stop();
      const start=lab.state.step===events.length-1?-1:lab.state.step;
      const position=events.findIndex((e,i)=>i>start && e.phase==="base");
      move(position<0?events.length-1:position);
    });
  } else if(gcd) {
    for(const [key,min] of [["a",1],["b",0]]) {
      lab.control(key,"整数 "+key,min,9999,1,"",()=>({step:0}),"number",controls);
      const input=controls.lastElementChild.querySelector("input");
      input.addEventListener("change",e=>{
        if (Number.isInteger(input.valueAsNumber) && input.checkValidity())return;
        e.stopImmediatePropagation();
        input.value=lab.state[key];
        lab.status.textContent="请输入 "+min+" 到 9999 之间的整数。";
      },true);
    }
  } else lab.control("n",fibonacci ? "Fibonacci n" : "阶乘 n",0,7,1,"",()=>({step:0}),"range",controls);
  const board=element("div",undefined,"stack-board");
  const frames=element("ol",undefined,"stack-frames");
  const empty=element("p","栈为空","stack-empty");
  const output=element("div",undefined,"stack-result");
  const outputName=element("span","当前返回值");
  const value=element("strong","—");
  const progress=element("span",undefined,"stack-progress");
  const repeats=element("p",undefined,"stack-progress");
  const tiles=Array.from({length:gcd?22:8},(_,index)=>{
    const tile=element("li");
    const call=element("strong",name(index));
    const description=element("span");
    tile.append(call,description);
    return {tile,description,call};
  });
  for(const {tile} of tiles)frames.append(tile);
  const stackPane=element("div",undefined,"stack-pane");
  stackPane.append(element("strong","调用栈"),frames,empty);
  output.append(outputName,value,progress);
  if (fibonacci) output.append(repeats);
  board.append(stackPane,output);
  lab.stage.dataset.panel="recursion";
  lab.stage.append(controls,board);
  if(permutation)lab.stage.append(repeats);
  let previousStack=[];
  let previousEvent;
  const chapter=state=>["ready","call","base","return"].indexOf(trace(state.n)[state.step]?.phase??"ready");
  const phaseIndex=(phase)=>trace(lab.state.n).findIndex(step=>step.phase===phase);
  return {
    stop,chapter,
    cues:{start:()=>({step:0}),call:()=>({step:phaseIndex("call")}),base:()=>({step:phaseIndex("base")}),return:()=>({step:phaseIndex("return")})},
    render({n,step}){
      const all=trace(n);
      const current=clamp(step,0,all.length-1);
      const event=all[current];
      const {stack,returned,phase,popped,visits}=event;
      const first=stack[0];
      const changed=previousEvent!==event;
      tiles.forEach(({tile,description,call},index)=>{
        const item=named?stack[index]:index;
        const shown=named?item!==undefined:stack.includes(item);
        tile.hidden=!shown;
        if(!shown)return;
        if(named)call.textContent=item;
        tile.toggleAttribute("data-top",item===first);
        if(changed)tile.toggleAttribute("data-pushed",!previousStack.includes(item));
        description.textContent=item!==first?"等待子调用":permutation?(phase==="base"?"已记录":"当前前缀"):phase==="base"?"基线返回 "+returned:phase==="return"?"刚收到返回值 "+returned:"当前栈顶";
      });
      empty.hidden=stack.length>0;
      outputName.textContent=current===all.length-1?"最终结果":"当前返回值";
      value.textContent=returned??"—";
      progress.textContent=current+" / "+(all.length-1)+" 步";
      if (fibonacci) {
        const repeated = Object.entries(visits).filter(([,count]) => count > 1);
        repeats.textContent = repeated.length ? "重复调用 · "+repeated.map(([key,count])=>name(key)+" × "+count).join("、") : "还没有重复调用";
      }
      const target=gcd?"gcd("+lab.state.a+", "+lab.state.b+")":name(n);
      if (permutation) {
        outputName.textContent="已找到的排列";
        value.textContent=event.results.length+" / "+all.at(-1).results.length;
        repeats.textContent=event.results.join(" · ");
        lab.status.textContent=event.text;
      } else lab.status.textContent=phase==="ready"?"按「下一步」开始求 "+target+"。":phase==="call"?"把 "+name(first)+" 压入调用栈。"+(event.division??""):phase==="base"?name(first)+" = "+returned+"，开始回传。":"弹出 "+name(popped)+"，返回 "+returned+"。";
      previous.disabled=current===0;
      next.disabled=current===all.length-1;
      previousStack=stack;
      previousEvent=event;
      return permutation?{generated:event.results.length}:{};
    }
  };
};
