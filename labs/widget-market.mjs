import { market } from "./models.mjs";
import { supplyDemand } from "./visuals.mjs";
import { canvasView } from "./lab-dom.mjs";

export const drawMarket = lab => {
  const draw=canvasView(lab.stage,supplyDemand);
  const withTemperature=Object.hasOwn(lab.state,"temperature");
  const baseline=withTemperature?{temperature:20}:{demand:0};
  const decrease=lab.scene.input.decrease;
  const increase=withTemperature?{temperature:30}:{demand:decrease?-3:4};
  const both={...increase,cost:withTemperature?3.5:decrease?3:4};
  if(withTemperature)lab.control("temperature","气温",20,40,1," °C");
  else lab.control("demand",decrease?"需求变化":"需求增量",decrease?-5:0,decrease?0:7,.25);
  lab.control("cost","供给成本增幅",0,decrease?5:7,.25);
  lab.button(withTemperature?"只升高气温":decrease?"只减少需求":"只增加需求",()=>lab.set({...increase,cost:0}));
  lab.button("两种冲击同现",()=>lab.set(both));
  return {cues:{base:()=>({...baseline,cost:0}),both:()=>both},
    render({temperature,demand,cost}){
      const shift=withTemperature?(temperature-20)*.35:demand;
      draw({demand:shift,cost});
      const {quantity,price}=market(shift,cost);
      lab.status.textContent="绿线是需求，蓝线是供给。交点表示均衡价格和数量。";
      return {quantity,price};
    }
  };
};
