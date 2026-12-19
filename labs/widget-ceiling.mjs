import { dragOnCanvas } from "./experiments.mjs";
import { clamp, marketCeiling } from "./models.mjs";
import { canvasView } from "./lab-dom.mjs";

export const drawCeiling = lab => {
  const {supply,intercept,demand}=lab.scene.input;
  const eq=marketCeiling(0,supply,intercept,demand).equilibrium;
  const given=lab.scene.defaults.cap;
  const maximum=Math.max(eq*1.45,given*1.15);
  const label=x=>Number(x.toPrecision(5)).toString();
  const top=34;
  const priceY=(p,h)=>h-33-(h-33-top)*p/maximum;
  const draw=canvasView(lab.stage,(ctx,w,h,{cap,price,supply:qs,demand:qd,shortage})=>{
    const l=54,r=w-20,t=top,b=h-33;
    const green="#0c7866",blue="#345ea4",orange="#b65a12",muted="#5b7174";
    const point=(q,p)=>[l+(r-l)*q/intercept,b-(b-t)*p/maximum];
    function text(s,x,y,color,align="center",maxWidth=76){
      ctx.textAlign=align;
      ctx.fillStyle=color;
      ctx.font="600 12px system-ui";
      ctx.fillText(s,x,y,maxWidth);
    }
    function line(a,b,color,dashes=[]){
      ctx.setLineDash(dashes);ctx.strokeStyle=color;ctx.lineWidth=2;
      ctx.beginPath();ctx.moveTo(...point(...a));ctx.lineTo(...point(...b));ctx.stroke();ctx.setLineDash([]);
    }
    ctx.fillStyle="#fff";ctx.fillRect(0,0,w,h);
    text("价格",12,20,muted,"left");
    text("供给",w*.29,20,green);
    text("需求",w*.48,20,blue);
    text("最高限价 "+label(cap),w-14,20,orange,"right",w*.36);
    text("数量",r,b+24,muted,"right");
    text("0",l-8,b+4,muted,"right");
    for(let i=1;i<5;i++){
      const p=i*maximum/5;
      line([0,p],[intercept,p],"#edf2f2",[2,5]);
    }
    const [ex,ey]=point(supply*eq,eq);
    line([0,eq],[supply*eq,eq],"#bac8c7",[3,4]);
    line([0,0],[0,maximum],"#a2b6b3");line([0,0],[intercept,0],"#a2b6b3");
    const supplyEnd=Math.min(maximum,intercept/supply), demandEnd=Math.min(maximum,intercept/demand);
    line([0,0],[supply*supplyEnd,supplyEnd],green);
    line([intercept,0],[intercept-demand*demandEnd,demandEnd],blue);
    line([0,cap],[intercept,cap],orange,[6,4]);
    const cy=priceY(cap,h);
    text(label(eq),l-7,ey+4,muted,"right",43);
    if(cap>0 && cy<b-16 && Math.abs(cy-ey)>15)text(label(cap),l-7,cy+4,orange,"right",43);
    const [left]=point(qs,price),[right]=point(qd,price);
    const gap=right-left;
    if(shortage>1e-8){
      line([qs,price],[qd,price],"#bd503c");
      if(gap>58) {
        text(label(qs),left,b+15,green,"center",46);
        text(label(qd),right,Math.min(b+15,h-19),blue,"center",36);
      }
    }
    for(const [q,color] of [[qs,green],[qd,blue]]){
      line([q,price],[q,0],color+"4d",[3,4]);
      ctx.fillStyle=color;ctx.beginPath();ctx.arc(...point(q,price),4,0,2*Math.PI);ctx.fill();
    }
    ctx.beginPath();ctx.arc(ex,ey,5,0,2*Math.PI);ctx.fillStyle="#193f44";ctx.fill();
    ctx.strokeStyle="#fff";ctx.lineWidth=1.5;ctx.stroke();
    text("E",ex>r-30?ex-14:ex+13,ey+(cy<ey && ey-cy<26?16:-8),"#193f44");
    const cx=r-8;
    ctx.beginPath();ctx.arc(cx,cy,11,0,2*Math.PI);ctx.fillStyle=orange+"2d";ctx.fill();
    ctx.beginPath();ctx.arc(cx,cy,6,0,2*Math.PI);ctx.fillStyle=orange;ctx.fill();
    ctx.strokeStyle="#fff";ctx.stroke();
  });
  const sliderStep=10**Math.floor(Math.log10(maximum/500));
  lab.control("cap","最高限价",0,maximum,sliderStep);
  dragOnCanvas(lab.stage,(_x,y,_w,h)=>{
    const offset=y-priceY(lab.state.cap,h);
    if(Math.abs(offset)>18)return;
    return (_x,next,_width,height)=>{
      const value=clamp((height-33-next+offset)*maximum/(height-33-top),0,maximum);
      const near=[eq,given].sort((a,b)=>Math.abs(a-value)-Math.abs(b-value))[0];
      const snap=Math.abs(value-near)*(height-33-top)/maximum<4;
      lab.set({cap:snap?near:Number((Math.round(value/sliderStep)*sliderStep).toPrecision(10))});
    };
  });
  lab.button("移到均衡价",()=>lab.set({cap:eq}));
  return {cues:{given:()=>({cap:given}),binding:()=>({cap:eq*.6}),free:()=>({cap:eq*1.18})},
    render({cap}){
      const result=marketCeiling(cap,supply,intercept,demand);
      draw({cap,...result});
      lab.status.textContent="上下拖动橙色限价线。"+(cap<eq?"红线标出需求量比供给量多出的 "+label(result.shortage)+" 个单位。":"限价达到或超过均衡价，成交价留在交点 E。");
      return result;
    }
  };
};
