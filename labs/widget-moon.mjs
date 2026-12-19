import { moonPosition } from "./models.mjs";
import { lunar } from "./visuals.mjs";
import { canvasView } from "./lab-dom.mjs";

export const drawMoon = lab => {
  const draw=canvasView(lab.stage,lunar);
  lab.control("phase","公转角度",0,360,1,"°");
  const orbit=lab.stage.querySelector("canvas");
  orbit.style.touchAction="none";
  orbit.style.cursor="grab";
  let dragging=null;
  function seek(event){
    const {left,top,width,height}=orbit.getBoundingClientRect();
    const angle=Math.atan2(height/2-(event.clientY-top),event.clientX-left-width/2)*180/Math.PI;
    lab.set({phase:Math.round((angle+360)%360)});
  }
  orbit.addEventListener("pointerdown",event=>{
    if(lab.state.earthView || event.button>0)return;
    stop();
    dragging=event.pointerId;
    orbit.setPointerCapture(dragging);
    seek(event);
  });
  orbit.addEventListener("pointermove",event=>{if(event.pointerId===dragging)seek(event);});
  orbit.addEventListener("lostpointercapture",()=>{dragging=null;});
  lab.choice("spin",[["不自转",0],["同步自转",1]]);
  lab.choice("earthView",[["太空俯视",0],["地球视角",1]]);
  const stop=lab.animate("播放公转","phase",360,25);
  return {stop,cues:{half:()=>({phase:180,spin:0}),sync:()=>({phase:180,spin:1})},
    render(state){
      draw(state);
      const {facing}=moonPosition(state.phase,state.spin);
      lab.status.textContent=facing>1e-6?"这一刻标记朝向地球。拖动轨道上的位置，可以改变公转角度。":facing< -1e-6?"这一刻标记转到地球看不到的一面。":"这一刻标记到了月面边缘。";
      return {facing};
    }
  };
};
