// A node stores branch sizes, not every path. Even long repeated inputs can be scrubbed without materializing n! strings.
export function permutationModel(source, lexicographic = false) {
  const isArray = Array.isArray(source);
  const items = isArray ? source : Array.from(source);
  const nextPrefix = isArray
    ? (prefix, symbol) => (prefix ? prefix.slice(0, -1) + ", " : "[") + JSON.stringify(symbol) + "]"
    : (prefix, symbol) => prefix + symbol;
  if (items.length < 2 || items.length > 12) throw new RangeError("排列支持 2 至 12 个元素");
  const types = [...new Set(items)];
  if (lexicographic) types.sort(typeof items[0]==="number" ? (a,b)=>a-b : undefined);
  const full = types.map(type => items.filter(item => item === type).length);
  const memo = new Map();
  function childCounts(counts, i) {
    const child = [...counts];
    child[i]--;
    return child;
  }
  function size(counts) {
    const key = counts.join(",");
    if (memo.has(key)) return memo.get(key);
    let steps = 1, leaves = 0, skipped = 0;
    counts.forEach((count, i) => {
      if (!count) return;
      const child = size(childCounts(counts, i));
      steps += Number(count > 1) + child.steps + 1;
      leaves += child.leaves;
      skipped += count - 1 + child.skipped;
    });
    const result = leaves ? { steps, leaves, skipped } : { steps: 2, leaves: 1, skipped: 0 };
    memo.set(key, result);
    return result;
  }
  const root = size(full);
  const end = root.steps + 1;
  // A node emits enter, (merge, child, back) for each nonempty group, or a result at a leaf.
  function at(i) {
    const step = Math.max(0, Math.min(end, Math.round(i || 0)));
    if (step === end) return { phase:"done", stack:[], prefix:"", counts:full.map(()=>0), branches:[], generated:root.leaves, skipped:root.skipped };
    function locate(counts, stack, start, generated, skipped) {
      const prefix = stack.at(-1);
      let cursor = start + 1;
      const branches = counts.flatMap((count, k) => {
        if (!count) return [];
        const next = childCounts(counts,k), stats = size(next);
        const branch = { symbol:types[k], count, next, stats, merge:count>1?cursor:null, enter:cursor+Number(count>1) };
        cursor = branch.enter + stats.steps + 1;
        return [branch];
      });
      const event = (phase, detail) => ({ phase, stack, prefix, counts, branches, generated, skipped, ...detail });
      if (step <= start) return event(step===0?"ready":"call");
      if (!branches.length) return event("result",{ generated:generated+1 });
      for (const branch of branches) {
        if (branch.count>1) {
          skipped += branch.count-1;
          if (step===branch.merge) return event("skip",{branch});
        }
        if (step<branch.enter+branch.stats.steps) {
          return locate(branch.next, [...stack,nextPrefix(prefix,branch.symbol)], branch.enter, generated, skipped);
        }
        generated += branch.stats.leaves;
        skipped += branch.stats.skipped;
        if (step===branch.enter+branch.stats.steps) return event("back",{branch});
      }
      throw Error("无效的排列步骤");
    }
    return locate(full,[""],1,0,0);
  }
  function resultAt(index) {
    if(!Number.isSafeInteger(index)||index<0||index>=root.leaves)throw new RangeError("排列编号超出范围");
    let counts=full, word="", start=1;
    for(let depth=0;depth<items.length;depth++) {
      let cursor=start+1;
      for(let k=0;k<types.length;k++) {
        if(!counts[k])continue;
        const next=childCounts(counts,k), stats=size(next);
        const enter=cursor+Number(counts[k]>1);
        if(index<stats.leaves){word=nextPrefix(word,types[k]);counts=next;start=enter;break;}
        index-=stats.leaves;
        cursor=enter+stats.steps+1;
      }
    }
    return {word,step:start+1};
  }
  return { types, counts:full, total:root.leaves, end, at, resultAt };
}

export function permutation(lab) {
  const {letters,items,lexicographic=false,english=false}=lab.scene.input;
  const model=permutationModel(items||letters,lexicographic);
  const t=(zh,en)=>english?en:zh;
  const el=(tag,text,cls,owner)=>{
    const n=document.createElement(tag);
    if(text)n.textContent=text;
    if(cls)n.className=cls;
    owner.append(n);return n;
  };
  const stage=lab.stage;
  stage.dataset.panel="permutation";
  const style=el("style",null,null,stage);
  style.textContent=`
.stage[data-panel=permutation]{display:grid;align-content:start;min-height:0;gap:9px;background:#f6f8f2;color:#264838}
.perm-overview,.perm-choice,.perm-output{display:flex;gap:5px 8px;align-items:center;flex-wrap:wrap}
.perm-overview b,.perm-output code,.perm-choice button{font:600 .95rem/1.4 ui-monospace,Menlo,monospace;overflow-wrap:anywhere;letter-spacing:.04em}
.perm-overview small,.perm-symbols small{font-size:.78rem;color:#516858}.perm-work{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:8px}.perm-card{min-width:0;background:#fff;border:1px solid #cfdcd2;border-radius:8px;padding:8px 10px}.perm-card>strong{display:block;font-size:.85rem;margin:0 0 5px}
.perm-choice button{min-height:30px;border:1px solid #91ae9b;padding:3px 8px;border-radius:6px;background:#f1f6ee;color:#254c3b}.perm-choice button[aria-pressed=true]{background:#d9eadd;border-color:#52896c}.perm-choice button:disabled{opacity:.4}.perm-output code{padding:3px 6px;border:1px solid #c7d7cc;border-radius:4px;color:#336148;background:#f1f6f1}.perm-output code:last-child{border-color:#7fa58a}.perm-symbols{margin:5px 0 0}.perm-pages{display:flex;gap:6px;align-items:center;flex-wrap:wrap;margin-top:6px}.perm-pages span,.perm-empty{font-size:.79rem;color:#53695c}.perm-output[aria-live]{min-height:25px}.perm-card .stack-frames li{justify-content:flex-start}.perm-card .stack-frames li span{margin-left:auto}.perm-summary{display:flex;align-items:baseline;justify-content:space-between;gap:5px}.perm-summary b{font-variant-numeric:tabular-nums;color:#47725b;font-size:.88rem}@media(max-width:370px){.perm-work{grid-template-columns:1fr 1fr}.perm-card{padding:6px}.perm-choice{gap:4px}}
`;
  const heading=el("div",null,"perm-overview",stage);
  el("span",t(items?"原序列":"原字符串","Input"),null,heading);
  el("b",items?JSON.stringify(items):letters,null,heading);
  el("small",model.types.map((s,i)=>s+" × "+model.counts[i]).join("  ·  "),null,heading);
  const work=el("div",null,"perm-work",stage);
  const call=el("section",null,"perm-card",work);
  el("strong",t("调用栈 · 栈顶在上","Call stack · top first"),null,call);
  const frames=el("ol",null,"stack-frames",call);
  const empty=el("span",t("栈为空","Stack is empty"),"perm-empty",call);
  const choices=el("section",null,"perm-card",work);
  el("strong",t("本层可选分支","Branches at this depth"),null,choices);
  const branchRow=el("div",null,"perm-choice",choices);
  const pool=el("div",null,"perm-symbols",choices);
  let latest, timer, page=null;
  const groupButton=lab.button;
  const branches=model.types.map(symbol=>{
    const b=groupButton("",()=>{
      const branch=latest?.branches.find(b=>b.symbol===symbol);
      if(!branch)return;
      const jump=branch.merge!==null && lab.state.step!==branch.merge?branch.merge:branch.enter;
      move(jump);
    },false,branchRow);
    b.setAttribute("aria-label",t("查看分支 ","Inspect branch ")+symbol);
    return b;
  });
  const output=el("section",null,"perm-card",stage);
  const summary=el("div",null,"perm-summary",output);
  el("strong",t("已生成的不同排列","Distinct results so far"),null,summary);
  const amount=el("b","",null,summary);
  const list=el("div",null,"perm-output",output);
  const pages=el("div",null,"perm-pages",output);
  const prevPage=groupButton(t("上一页","Earlier"),()=>{page=visiblePage()-1;lab.set({})},false,pages);
  const pageNum=el("span","",null,pages);
  const nextPage=groupButton(t("下一页","Later"),()=>{page=visiblePage()+1;lab.set({})},false,pages);
  const pageSize=8;
  const visiblePage=()=>Math.min(Math.max(0,Math.ceil(latest.generated/pageSize)-1),Math.max(0,page??Infinity));
  const prev=groupButton(t("上一步","Previous"),()=>move(lab.state.step-1));
  const next=groupButton(t("下一步","Next"),()=>move(lab.state.step+1),true);
  const leaf=groupButton(t("下一种排列","Next result"),()=>{
    if(latest.generated<model.total)move(model.resultAt(latest.generated).step);
  });
  const play=groupButton(t("播放","Play"),()=>{
    if(timer!==undefined){stop();return;}
    if(lab.state.step>=model.end)lab.set({step:0});
    page=null;
    play.textContent=t("暂停","Pause");
    function tick(){
      lab.set({step:Math.min(model.end,lab.state.step+1)});
      if(lab.state.step>=model.end)stop();
      else timer=setTimeout(tick,720);
    }
    timer=setTimeout(tick,0);
  });
  groupButton(t("查看全部排列","Show all results"),()=>move(model.end));
  lab.control("step",t("回溯进度","Backtracking progress"),0,model.end,1);
  function stop(){if(timer!==undefined)clearTimeout(timer);timer=undefined;play.textContent=t("播放","Play");}
  function move(step){stop();page=null;lab.set({step:Math.max(0,Math.min(model.end,Math.round(step)))});}
  const stepPhase={ready:0,call:0,skip:1,result:2,back:3,done:3};
  function message(e){
    const prefix=e.prefix||"∅";
    switch(e.phase){
      case "ready":return t("从空前缀出发。任选一种剩余元素查看分支，或点下一步沿树遍历。","Start with an empty prefix. Inspect a remaining character or step through the tree.");
      case "call":return t("进入前缀 "+prefix+"，把它压入栈顶。","Push prefix "+prefix+" onto the stack.");
      case "skip":return t("前缀 "+prefix+" 可选的 "+e.branch.symbol+" 有 "+e.branch.count+" 个。它们产生同一个下一前缀，只展开一次。","Prefix "+prefix+" has "+e.branch.count+" identical "+e.branch.symbol+" choices; expand their child only once.");
      case "result":return t("所有元素都已放入，记录 "+prefix+"。","All characters used. Record "+prefix+".");
      case "back":return t("撤销最后一个 "+e.branch.symbol+"，把它放回剩余元素，回到前缀 "+prefix+"。","Restore "+e.branch.symbol+" and return to prefix "+prefix+".");
      case "done":return t("根调用已返回，共生成 "+model.total+" 种不同排列。","The root returned with "+model.total+" distinct arrangements.");
    }
  }
  return {
    stop,
    chapter:s=>stepPhase[model.at(s.step).phase],
    cues:{choose:()=>({step:1}),skip:()=>({step:model.at(1).branches.find(branch=>branch.merge!==null)?.merge??1}),result:()=>({step:model.resultAt(0).step}),back:()=>({step:Math.min(model.end,model.resultAt(0).step+1)})},
    render(state){
      const step=Math.min(model.end,Math.max(0,Math.round(state.step||0)));
      const e=latest=model.at(step);
      const stack=(e.phase==="ready"?[]:[...e.stack].reverse());frames.replaceChildren();
      stack.forEach((p,i)=>{const row=el("li",null,null,frames);if(!i)row.dataset.top="";el("strong",p||"∅",null,row);el("span",i?t("等待","Waiting"):t("当前","Current"),null,row);});
      empty.hidden=!!stack.length;
      branches.forEach((b,k)=>{
        const s=model.types[k],branch=e.branches.find(x=>x.symbol===s);
        b.textContent=s+" × "+(e.counts[k]||0);b.disabled=!branch;
        b.setAttribute("aria-pressed",String(e.phase==="skip"&&e.branch.symbol===s));
      });
      pool.textContent=e.phase==="done"?t("各分支已遍历。","All branches visited."):!e.branches.length?t("元素已用尽。","No characters remain."):t("每种剩余元素对应一个分支。","One branch per distinct remaining character.");
      amount.textContent=e.generated+" / "+model.total;
      const atPage=visiblePage(),pageCount=Math.ceil(e.generated/pageSize);
      list.replaceChildren();
      if(!e.generated)el("span",t("到达叶节点后在这里记录。","Leaf results will appear here."),"perm-empty",list);
      for(let i=atPage*pageSize;i<Math.min(e.generated,(atPage+1)*pageSize);i++)el("code",model.resultAt(i).word,null,list);
      pages.hidden=pageCount<=1;prevPage.disabled=atPage===0;nextPage.disabled=atPage>=pageCount-1;pageNum.textContent=(atPage+1)+" / "+pageCount;
      prev.disabled=step===0;next.disabled=step===model.end;leaf.disabled=e.generated===model.total;
      lab.status.textContent=message(e);
      return {generated:e.generated,remaining:e.counts.reduce((a,b)=>a+b,0),skipped:e.skipped};
    }
  };
}
