import { searchHistory } from "./search-history.mjs";
import { binarySearch, binaryReading, clamp } from "./models.mjs";
import { element } from "./lab-dom.mjs";

export const drawBinary = lab => {
  const input=lab.scene.input;
  const {items,prediction,base=0,english:en=false}=input;
  let playing=false, timer, wrong=-1;
  const trace=()=>binarySearch(items,lab.state.target,input);
  const playLabel=en?"Play":"播放";
  function stop(){playing=false;clearTimeout(timer);play.textContent=playLabel;}
  function move(step){
    wrong=-1;
    lab.set({step:clamp(step,0,trace().length-1)});
  }
  function tick(){
    if (lab.state.step>=trace().length-1){stop();return;}
    move(lab.state.step+1);
    timer=setTimeout(tick,900);
  }
  function predict(index){
    const next=trace()[lab.state.step+1];
    if(next?.mid===undefined)return;
    if(index===next.mid)move(lab.state.step+1);
    else { wrong=index; lab.set({}); }
  }
  const previous=lab.button(en?"Previous":"上一步",()=>{stop();move(lab.state.step-1);});
  const next=lab.button(en?"Next":"下一步",()=>{stop();move(lab.state.step+1);},true);
  const play=lab.button(playLabel,()=>{
    if(playing){stop();return;}
    if(lab.state.step>=trace().length-1)move(0);
    playing=true;
    play.textContent=en?"Pause":"暂停";
    tick();
  });
  const resetTarget=()=>{stop();wrong=-1;return {step:0};};
  lab.control("target",en?"Search target":"查找目标",-10000,10000,1,"",resetTarget,"number");
  lab.button(en?"Find first value":"查找首项",()=>lab.set({target:items[0],...resetTarget()}));
  lab.button(en?"Find last value":"查找末项",()=>lab.set({target:items.at(-1),...resetTarget()}));

  const head=element("div",undefined,"binary-head");
  const comparison=element("strong",undefined,"comparison");
  const targetLabel=element("span",undefined,"binary-target");
  head.append(comparison,targetLabel);
  const row=element("div",undefined,"tiles");
  row.style.setProperty("--tile-count",Math.min(items.length,8));
  const tiles=items.map((value,index)=>{
    const tile=prediction?lab.button("",()=>predict(index),false,row):element("div");
    tile.className="tile";
    tile.append(element("span",value),element("small",index+base,"tile-index"));
    if(!prediction)row.append(tile);
    return tile;
  });
  const caption=element("p",undefined,"binary-caption");
  lab.stage.dataset.panel="binary";
  lab.stage.append(head,row,caption);
  const history=searchHistory(lab.stage,input,step=>{stop();move(step);});

  function onKey(event){
    if(prediction||event.altKey||event.ctrlKey||event.metaKey||!["ArrowLeft","ArrowRight"].includes(event.key))return;
    if(event.target.closest("input,button"))return;
    event.preventDefault();stop();move(lab.state.step+(event.key==="ArrowRight"?1:-1));
  }
  document.addEventListener("keydown",onKey);

  return {
    stop,
    reset(){wrong=-1;lab.set(lab.scene.defaults);},
    chapter:({step})=>step===0?0:step>=trace().length-1?2:1,
    cues:{ start:()=>({step:0}),compare:()=>({step:prediction?lab.state.step:1}),finish:()=>({step:prediction?lab.state.step:trace().length-1}) },
    render({target,step}){
      const steps=trace();
      const i=clamp(step,0,steps.length-1);
      const {low,high,mid,found,text,best}=steps[i];
      history(steps,i,target);
      const nextStep=steps[i+1];
      const candidate=nextStep??steps[i];
      const guessing=prediction&&nextStep?.mid!==undefined;
      const count=found?1:Math.max(0,candidate.high-candidate.low+1);
      const hit=found?(best??mid):undefined;
      targetLabel.textContent=(en?"Target ":"目标 ")+target;
      comparison.textContent=found?(en?"Found at index ":"命中下标 ")+(hit+base)
        :mid===undefined?(i===0?(en?"Ready":"等待第一次比较"):(en?"No candidates":"候选区间为空"))
        :items[mid]+(items[mid]===target?" = ":items[mid]<target?" < ":" > ")+target;
      head.dataset.result=found?"hit":mid===undefined?"idle":"compare";
      tiles.forEach((tile,index)=>{
        const active=index===mid;
        const retained=index>=candidate.low&&index<=candidate.high&&!found;
        const discarded=index>=low&&index<=high&&!retained&&!active;
        tile.className="tile"+(index===hit?" hit":active||index===best?" current":retained?" candidate":discarded?" discarded":" excluded")+
          (guessing&&wrong===index?" wrong":"");
        tile.querySelector("small").textContent=index===best&&!found?(en?"Saved ":"暂存 ")+(index+base):index+base;
        if(prediction){
          tile.disabled=!guessing||!retained;
          tile.setAttribute("aria-label",en?"Guess index "+(index+base)+", value "+items[index]:"预测下标 "+(index+base)+"，数值 "+items[index]);
        } else {
          const marks=[index===hit&&(en?"Match":"命中"),active&&(en?"Midpoint":"中点"),retained&&(en?"Kept":"保留"),discarded&&(en?"Ruled out":"本轮排除")];
          tile.setAttribute("aria-label",[items[index],(en?"Index ":"下标 ")+(index+base),...marks.filter(Boolean)].join(en?", ":"，"));
        }
      });
      caption.textContent=guessing?(en?"Choose the midpoint in the remaining range.":"在保留范围内点击你预测的中点。")
        :found?(en?"Try another value in Search target.":"修改下方查找目标，再试一个不同的值。")
        :count===0?(best===undefined?(en?"Target not found.":"数组中没有这个目标。"):(en?"Use the saved index.":"区间已空，返回暂存下标。"))
        :(en?"Remaining indices ":"保留范围为下标 ")+(candidate.low+base)+" – "+(candidate.high+base);
      lab.status.textContent=guessing&&wrong>=0
        ?en?"Index "+(wrong+base)+" is not the midpoint. Average both boundaries and round down.":"下标 "+(wrong+base)+" 不是中点。用左右边界的下标平均值向下取整，再试一次。"
        :text;
      previous.disabled=i===0;
      play.hidden=prediction;
      next.hidden=guessing;
      next.disabled=i===steps.length-1;
      return binaryReading(steps,i);
    }
  };
};
