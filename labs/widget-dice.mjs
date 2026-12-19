import { diceSupport } from "./models.mjs";
import { element } from "./lab-dom.mjs";

export const drawDice = lab => {
  const {sides,face,event}=lab.scene.input;
  lab.choice("filtered",[["全部结果",0],["只看符合条件",1]]);
  const options=[["至少一个 "+face,0],["第一枚为 "+face,1],["第二枚为 "+face,2]];
  if(Object.hasOwn(lab.state,"known")){
    const controls=element("div",undefined,"row");
    controls.setAttribute("role","group");
    controls.setAttribute("aria-label","更换已知条件");
    lab.choice("known",options,controls);
    lab.stage.append(controls);
  }
  const grid=element("div",undefined,"dice");
  grid.style.setProperty("--sides",sides);
  grid.style.gridAutoRows="1fr";
  lab.stage.append(grid);
  return {cues:{sample:()=>({filtered:0}),condition:()=>({filtered:1})},
    render({filtered,known=0}){
      const {pairs,good}=diceSupport(sides,face,event,["either","first","second"][known]);
      const byPosition=new Map(pairs.map(pair=>[(pair.a-1)*sides+pair.b-1,pair]));
      grid.replaceChildren();
      for(let i=0;i<sides*sides;i++){
        const item=byPosition.get(i);
        const cell=element("span",!item&&filtered?"":Math.floor(i/sides+1)+","+ (i%sides+1));
        if(item)cell.className=item.match?"match":"eligible";
        grid.append(cell);
      }
      lab.status.textContent=options[known][0]+" 时，绿色格共 "+pairs.length+" 个，其中深绿色 "+good+" 个。条件概率为 "+good+"/"+pairs.length+"。";
      return {eligible:pairs.length,good,chance:good/pairs.length*100};
    }
  };
};
