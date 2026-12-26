import { readingText } from "./reading-text.mjs";
import { dragOnCanvas } from "./experiments.mjs";
import { clamp, period } from "./models.mjs";
import { pendulumFrame, pendulums } from "./dynamics.mjs";
import { canvasView } from "./lab-dom.mjs";

export const drawPendulum = lab => {
  const draw=canvasView(lab.stage,pendulums);
  lab.control("left","左摆摆长",.2,4,.01," m");
  lab.control("right","右摆摆长",.2,4,.01," m");
  if ("gravity" in lab.state) lab.control("gravity","重力加速度",1,40,.01," m/s²",()=>({time:0}));
  lab.control("time","实验时间",0,30,.01," s");
  const stop=lab.animate("同时释放","time",30,1,{once:true});
  dragOnCanvas(lab.stage,(x,y,w,h)=>{
    stop();
    const {origin,floor,scale,range}=pendulumFrame(w,h);
    if(y>=floor){
      const span=2*Math.max(period(lab.state.left,lab.state.gravity),period(lab.state.right,lab.state.gravity));
      const first=Math.floor(lab.state.time/span)*span;
      return px=>lab.set({time:first+span*clamp((px-20)/(w-40),0,1)});
    }
    const index=Number(x>w/2);
    return (px,py)=>lab.set({
      [index?"right":"left"]:Math.round(Math.hypot(px-range[index],Math.max(0,py-origin))/scale*100)/100,
      time:0
    });
  });
  return {stop,cues:{compare:()=>({time:0}),after:()=>({time:period(lab.state.right,lab.state.gravity)})},
    render(state){
      draw(state);
      const leftPeriod=period(state.left,state.gravity),rightPeriod=period(state.right,state.gravity);
      lab.status.textContent="拖动摆球改变摆长，拖下方角度曲线回看。右摆走一周时，左摆完成 "+readingText(rightPeriod/leftPeriod)+" 个周期。";
      return {leftPeriod,rightPeriod,ratio:rightPeriod/leftPeriod};
    }
  };
};
