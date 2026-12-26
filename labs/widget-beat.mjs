import { readingText } from "./reading-text.mjs";
import { beatReading } from "./models.mjs";
import { beatProbe } from "./beat-probe.mjs";

export const drawBeat = lab => {
  const probe=beatProbe(lab);
  lab.control("f1","频率一",1,2000,1," Hz",null,"number");
  lab.control("f2","频率二",1,2000,1," Hz",null,"number");
  lab.choice("detail",[["观察包络",0],["12 ms 波形",1]]);
  const compare=lab.button("设为同频",()=>{
    const {f1,f2}=lab.state;
    lab.set({f2:f1===f2?f1+(f1<=1998?2:-2):f1,detail:0});
  });
  return {reset:probe.reset,cues:{envelope:()=>({detail:0}),carrier:()=>({detail:1})},
    render(state){
      probe.render();
      const frequency=Math.abs(state.f1-state.f2);
      compare.textContent=frequency?"设为同频":"改为相差 2 Hz";
      lab.status.textContent=frequency?state.detail?"橙线是两波的和，绿色边界是振幅包络。":"频差为 "+frequency+" Hz。相邻强音间隔约 "+readingText(1/frequency)+" 秒。":
        state.detail?"两个波同频同相，合波振幅恒定。橙线起伏表示振动，不代表有拍频。":"频率相同，包络保持水平，没有相邻强音间隔。";
      return beatReading(state);
    }
  };
};
