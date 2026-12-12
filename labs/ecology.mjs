import { dragOnCanvas } from "./experiments.mjs";
import { clamp } from "./models.mjs";

export const energyText = n=>String(Number(n.toPrecision(8)));
export function energyProfile(state,count) {
  const readings=[state.energy];
  for(let i=1;i<count;i++)readings.push(readings[i-1]*(state["eff"+i]/100));
  return readings;
}

const species=[
  [/草|菜|植物|树|稻|麦|藻|竹|玉米|生产者/, "M11 22Q12 11 4 5 M11 16Q1 16 1 4Q14 2 11 16 M12 13Q11 2 23 2Q24 14 12 13 M11 18Q14 11 20 6"],
  [/鱼|虾|鲨/,"M1 12Q7 1 18 10L23 6L22 18L18 14Q8 23 1 12 M7 11H8 M10 7Q14 12 10 17"],
  [/兔/,"M5 11Q-1 0 5 1Q9 2 9 9L12 8Q16 -2 19 1Q22 3 17 10C26 23 0 28 3 13Z M8 14H9 M15 14H16 M11 17L12 18L13 17"],
  [/狐|犬|狼|猫|狗/,"M2 3L9 7Q12 5 15 7L22 3L20 12L21 14L12 22L3 14L4 12Z M7 12L9 13M17 12L15 13 M10 18H14L12 21Z"],
  [/鹰|鸟|雀|鹭/,"M2 4Q9 5 12 11Q18 4 23 6Q17 11 15 15L17 21L11 18L6 20L9 15Q5 12 2 4Z M11 11Q12 6 16 9"],
  [/虫|蚕|螟|蚱|螳|蚁|浮游动物/,"M8 7Q12 2 16 7L18 15Q17 22 12 22Q6 21 6 15Z M9 6L6 1M15 6L18 1M7 11L3 8M7 14H2M7 17L3 21M17 11L21 8M17 14H22M17 17L21 21 M7 10H17M12 11V21"],
  [/蛇/,"M21 2C4 0 1 11 15 12C22 13 19 18 11 18L2 18M19 6C11 6 11 8 16 8C28 9 25 22 11 22Q6 22 2 18 M20 2L23 4L19 6 M19 4H19.5"],
  [/蛙/,"M2 15L3 9Q2 2 8 4L11 7H13L16 4Q22 2 21 9L22 15Q20 21 12 21Q4 21 2 15Z M6 9H7M17 9H18 M6 14Q12 18 18 14"],
];

export function ecology(lab) {
  const {names,unit}=lab.scene.input, count=names.length;
  const icons=names.map(name=>{
    const found=species.find(([re])=>re.test(name));
    return found&&new Path2D(found[1]);
  });
  const selected=s=>clamp(Math.round(s.level)-1,0,count-1);
  const ink="#223c3c",sub="#526c6e",teal="#086d61";
  let quiz=false, linear=false;
  const draw=lab.canvasView(lab.stage,(ctx,w,h,s)=>{
    const values=energyProfile(s,count), focus=selected(s);
    const text=(content,x,y,color=ink,align="left",size=12,strong=false,limit=w)=>{
      ctx.font=(strong?650:500)+" "+size+"px system-ui";
      ctx.fillStyle=color;ctx.textAlign=align;ctx.textBaseline="middle";
      ctx.fillText(content,x,y,limit);
    };
    const line=(x,y,x2,y2,color,width=1)=>{
      ctx.strokeStyle=color;ctx.lineWidth=width;
      ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x2,y2);ctx.stroke();
    };
    ctx.fillStyle="#fff";ctx.fillRect(0,0,w,h);
    const tiny=w<345, arrow=tiny?12:18,top=37, bottom=h-10,dy=(bottom-top)/count;
    const left=tiny?Math.min(90,w*.33):Math.min(143,w*.28);
    const right=w-(tiny?64:Math.min(120,w*.23)),center=(left+right)/2;
    const maxWidth=right-left-8;
    const ratio=i=>values[i]/s.energy;
    const span=i=>maxWidth*(linear?ratio(i):1/(1+.55*Math.log10(1/ratio(i))));
    text("食物链",10,16,sub,"left",11);
    text(quiz?"遮数自测":linear?"宽度按比例":"宽度已压缩",center,16,sub,"center",11,false,right-left);
    text("同化量 / "+unit,w-10,16,sub,"right",11,false,w-right+2);
    line(9,31,w-9,31,"#e2e9e7");
    for(let i=0;i<count;i++){
      const y=bottom-dy*(i+.5), picked=i===focus, hidden=quiz&&i>=focus;
      const base=values[i], color=i===0?"#268465":i===1?"#287b75":i===2?"#386f91":i===3?"#596899":"#805e87";
      if(picked){
        ctx.beginPath();ctx.roundRect(5,y-dy/2+1,w-10,dy-2,8);
        ctx.fillStyle="#eef7f4";ctx.fill();
        ctx.fillStyle=teal;ctx.fillRect(5,y-10,2,20);
      }
      if(i>0) {
        const p=y+11, b=y+dy-11;
        line(arrow,b,arrow,p,"#88a4a0");
        line(arrow,p,arrow-3,p+4,"#88a4a0");line(arrow,p,arrow+3,p+4,"#88a4a0");
      }
      if(!tiny && icons[i]){
        ctx.save();ctx.translate(arrow-9,y-9);ctx.scale(.75,.75);
        ctx.lineCap="round";ctx.lineJoin="round";ctx.fillStyle=color+"13";ctx.fill(icons[i]);
        ctx.strokeStyle=color;ctx.lineWidth=1.9;ctx.stroke(icons[i]);ctx.restore();
      } else text(String(i+1),arrow,y,color,"center",12,true);
      const start=tiny?22:34;
      text(names[i],start,y-7,picked?teal:ink,"left",tiny?11:13,true,left-start-1);
      text(i===0?"起点":"↑ "+energyText(s["eff"+i])+"%",start,y+10,sub,"left",11,false,left-start);
      const width=hidden?maxWidth*.38:span(i);
      const from=center-width/2;
      ctx.beginPath();
      if(linear || hidden)ctx.roundRect(from,y-dy*.37,width,dy*.74,Math.min(4,width/2));
      else {
        const inset=Math.min(width*.28,i===count-1?width*.2:(width-span(i+1))/2);
        const a=y-dy*.40,b=y+dy*.40;
        ctx.moveTo(from+inset,a);ctx.lineTo(from+width-inset,a);
        ctx.lineTo(from+width,b);ctx.lineTo(from,b);ctx.closePath();
      }
      const fill=ctx.createLinearGradient(from,y,from+width,y);
      fill.addColorStop(0,color+"c0");fill.addColorStop(1,color);
      ctx.fillStyle=hidden?"#d6e4e0":fill;ctx.fill();
      if (picked && !hidden && width>15) {
        ctx.strokeStyle=color;ctx.lineWidth=1.3;ctx.stroke();
      }
      if (hidden)text("?",center,y,sub,"center",13,true);
      else if (!tiny && width>52)text("第 "+(i+1)+" 级",center,y,"#fff","center",11,true);
      text(hidden?"?":energyText(base),w-11,y,picked?teal:ink,"right",tiny?12:15,true,w-right-8);
    }
  });
  const stage=lab.stage.querySelector("canvas");
  stage.style.minHeight=(count*45+47)+"px";
  stage.tabIndex=0;stage.setAttribute("role","slider");
  stage.setAttribute("aria-orientation","vertical");
  stage.setAttribute("aria-label","选择营养级");
  stage.setAttribute("aria-valuemin","1");
  stage.setAttribute("aria-valuemax",String(count));
  const select=level=>lab.set({level:clamp(level,1,count)});
  stage.onkeydown=e=>{
    if(["ArrowUp","ArrowRight","ArrowLeft","ArrowDown","Home","End"].includes(e.key)){
      e.preventDefault();
      select(e.key==="Home"?1:e.key==="End"?count:lab.state.level+(/Up|Right/.test(e.key)?1:-1));
    }
  };
  dragOnCanvas(lab.stage,()=> (_,y,w,h)=>{
    if(y<33)return;
    const index=clamp(Math.floor((h-10-y)*count/(h-47)),0,count-1);
    if(lab.state.level!==index+1)select(index+1);
  });

  const box=document.createElement("div");
  box.className="source-controls";
  lab.stage.after(box);
  const maxRate=Math.max(30,...names.slice(1).map((_,i)=>lab.scene.defaults["eff"+(i+1)]));
  const panels=names.map((name,i)=>{
    const pane=document.createElement("div");box.append(pane);
    if(i===0) {
      const initial=lab.scene.defaults.energy;
      lab.control("energy","生产者同化量",initial/10,initial*2,initial/100," "+unit,null,"range",pane);
    } else {
      const key="eff"+i;
      lab.control(key,names[i-1]+" → "+name+" 的传递效率",.1,maxRate,.01,"%",null,"range",pane);
    }
    return pane;
  });
  const toggle=lab.button("按比例显示",()=>{
    linear=!linear;
    toggle.textContent=linear?"压缩层宽":"按比例显示";
    toggle.setAttribute("aria-pressed",String(linear));lab.set({});
  });
  const reveal=lab.button("遮数自测",()=>{
    quiz=!quiz;
    if(quiz && selected(lab.state)===0)select(2);
    else lab.set({});
  },true);
  const all=lab.button("各段用相同效率",()=>{
    const value=lab.state["eff"+selected(lab.state)];
    lab.set(Object.fromEntries(names.slice(1).map((_,i)=>["eff"+(i+1),value])));
  });
  function focus(index){
    quiz=false;
    return {level:index+1};
  }
  return {
    reset(){quiz=false;linear=false;toggle.textContent="按比例显示";toggle.setAttribute("aria-pressed","false");lab.set(lab.scene.defaults);},
    cues:{chain:()=>focus(lab.scene.defaults.level-1),link:()=>focus(1),end:()=>focus(count-1)},
    render(s) {
      const profile=energyProfile(s,count), index=selected(s), previous=profile[index-1], selectedEnergy=profile[index];
      if(index===0)quiz=false;
      panels.forEach((pane,i)=>pane.hidden=i!==index);
      stage.setAttribute("aria-valuenow",String(index+1));
      stage.setAttribute("aria-valuetext",names[index]+"，第 "+(index+1)+" 营养级");
      reveal.textContent=quiz?"揭晓读数":"遮数自测";
      reveal.setAttribute("aria-pressed",String(quiz));
      all.hidden=index===0||count<3;
      draw(s);
      if (quiz) {
        lab.status.textContent="先算一算。"+names[index-1]+" 同化 "+energyText(previous)+" "+unit+"，其中 "+energyText(s["eff"+index])+"% 传到 "+names[index]+"。这一层有多少能量？";
        return {};
      }
      lab.status.textContent=index===0?"从底层往上读。点选别的层级，可调节传入该级的效率。":
        names[index-1]+" → "+names[index]+"　"+energyText(previous)+" × "+energyText(s["eff"+index])+"% = "+energyText(selectedEnergy)+" "+unit+"。";
      return {selectedEnergy,share:selectedEnergy/s.energy*100,topEnergy:profile.at(-1)};
    }
  };
}
