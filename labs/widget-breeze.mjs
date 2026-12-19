import { dragOnCanvas } from "./experiments.mjs";
import { clamp, seaBreeze } from "./models.mjs";
import { coast } from "./dynamics.mjs";
import { element, canvasView } from "./lab-dom.mjs";

export const drawBreeze = lab => {
  const {observations}=lab.scene.input;
  const day=observations?12:14, night=observations?0:2;
  let windPhase=0;
  const draw=canvasView(lab.stage, (ctx,w,h,state)=>coast(ctx,w,h,{...state,observations,windPhase}));
  const modes=element("div",undefined,"scene-controls");
  if(!observations){
    lab.control("hour","时间",0,24,.25," 时",null,"range",modes);
    lab.control("amplitude","陆地温度日振幅",2,12,.5," °C");
  }
  lab.stage.after(modes);
  const stopClock=observations?()=>{}:lab.animate("播放昼夜","hour",24,1.25);
  let lastTime=0,windFrame=0;
  function flow(now){
    if (lastTime && now-lastTime>32){
      const {difference}=seaBreeze(lab.state.hour,lab.state.amplitude,observations);
      windPhase+=Math.min(100, now-lastTime)*Math.min(1,Math.abs(difference)/7)*.00072;
      draw(lab.state);
      lastTime=now;
    }
    lastTime ||= now;
    windFrame=requestAnimationFrame(flow);
  }
  function stopWind(){
    cancelAnimationFrame(windFrame);
    lastTime=windFrame=0;
    wind.textContent="显示气流";
  }
  function stop(){stopClock();stopWind();}
  function startWind(){
    if(!windFrame)windFrame=requestAnimationFrame(flow);
    wind.textContent="暂停气流";
  }
  const wind=lab.button("显示气流",()=>windFrame?stopWind():startWind());
  if(!matchMedia("(prefers-reduced-motion: reduce)").matches)startWind();
  if(!observations)dragOnCanvas(lab.stage,(x)=>{
    stopClock();
    const hour=lab.state.hour;
    return (next,_,width)=>lab.set({hour:clamp(Math.round((hour+(next-x)/width*24)*4)/4,0,24)});
  });
  const dayButton=lab.button(observations?"白天数据":"下午 2 点",()=>{stopClock();lab.set({hour:day});},false,modes);
  const nightButton=lab.button(observations?"夜间数据":"凌晨 2 点",()=>{stopClock();lab.set({hour:night});},false,modes);
  return {stop, pauseForCue:stopClock,cues:{day:()=>({hour:day}),night:()=>({hour:night})},
    render(state){
      draw(state);const {land,sea,difference}=seaBreeze(state.hour,state.amplitude,observations);
      dayButton.setAttribute("aria-pressed",String(state.hour===day));
      nightButton.setAttribute("aria-pressed",String(state.hour===night));
      lab.status.textContent=(observations?"题给读数。":"左右拖动切换时刻。")+
        (Math.abs(difference)<.25?"海陆温差很小，局地热力环流变弱。":difference>0?"海风，近地面从海洋吹向陆地。":"陆风，近地面从陆地吹向海洋。");
      return {land,sea,difference};
    }
  };
};
