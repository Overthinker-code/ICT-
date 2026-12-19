import { braking } from "./models.mjs";
import { busBraking } from "./visuals.mjs";
import { canvasView } from "./lab-dom.mjs";

export const drawBraking = lab => {
  const draw=canvasView(lab.stage,busBraking);
  lab.control("time","刹车后时间",0,1,.01," s");
  if ("initialSpeed" in lab.state) lab.control("initialSpeed","初速度",1,45,.1," m/s");
  lab.control("deceleration","公交车减速度",.1,12,.1," m/s²");
  lab.choice("busView",[["看地面",0],["坐在车内看",1]]);
  const stop=lab.animate("播放刹车","time",1,.55);
  return {stop,cues:{brake:()=>({time:1,busView:0}),relative:()=>({time:1,busView:1})},
    render(state) {
      draw(state);
      lab.status.textContent=state.busView?"车内看：人体相对公交车向前移动。":"地面看：车速度变小，人体仍近似保持原先的速度。";
      return braking(state);
    }
  };
};
