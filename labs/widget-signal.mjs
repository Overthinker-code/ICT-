import { crosswalk } from "./crosswalk.mjs";
import { signalAt, signalDuration, signalPhases } from "./models.mjs";
import { element } from "./lab-dom.mjs";

export const drawSignal = lab => {
  const scene=element("div",undefined,"signal-scene");
  const housing=element("div",undefined,"signal-housing");
  const bulbs=Object.fromEntries([...signalPhases].reverse().map(phase=>{
    const bulb=element("span",undefined,"signal-light");
    bulb.dataset.color=phase.key;
    bulb.setAttribute("aria-hidden","true");
    housing.append(bulb);
    return [phase.key,bulb];
  }));
  const readout=element("div",undefined,"signal-readout");
  const label=element("strong"), action=element("span"), countdown=element("span");
  const progress=element("progress");
  progress.max=1;
  progress.setAttribute("aria-label","本阶段计时进度");
  readout.append(label,action,countdown,progress);
  scene.append(housing,readout);
  lab.stage.dataset.panel="signal";
  lab.stage.append(scene);
  const road=lab.scene.input?.crosswalk?crosswalk(lab):null;
  const stop=lab.animate("播放循环","time",signalDuration,1);
  lab.button("上一步",()=>{
    stop();
    const {index,start}=signalAt(lab.state.time);
    lab.set({time:index===0?signalDuration-signalPhases.at(-1).duration:start-signalPhases[index-1].duration});
  });
  lab.button("下一步",()=>{stop();lab.set({time:signalAt(lab.state.time).end%signalDuration});});
  return {
    stop,
    chapter:state=>signalAt(state.time).index,
    cues:{green:()=>({time:0}),amber:()=>({time:signalPhases[0].duration}),red:()=>({time:signalDuration-signalPhases.at(-1).duration})},
    render({time}){
      const phase=signalAt(time);
      road?.({time});
      for(const [key,bulb] of Object.entries(bulbs))bulb.toggleAttribute("data-lit",key===phase.key);
      scene.dataset.phase=phase.key;
      label.textContent=phase.label;
      action.textContent=phase.action;
      countdown.textContent="剩余 "+Math.ceil(phase.remaining)+" 秒";
      progress.value=1-phase.remaining/phase.duration;
      lab.status.hidden=true;
      return {};
    }
  };
};
