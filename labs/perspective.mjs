import { dragOnCanvas } from "./experiments.mjs";

const near = 5;
const horizon = .36;

// The front edge stays fixed. All receding parallels meet at (vanish, horizon).
function project(vanish, depth, frontX) {
  return vanish + (frontX - vanish) * near / depth;
}

function drawRoad(ctx, w, h, { vanish, spacing, guides }) {
  const vx = vanish * w / 100, vy = horizon * h, front = h - 12;
  const x = (depth, fraction) => project(vx, depth, fraction*w);
  const y = depth => project(vy, depth, front);
  function line(x1, y1, x2, y2, color, size=1, dash=[]) {
    ctx.beginPath();
    ctx.moveTo(x1,y1);
    ctx.lineTo(x2,y2);
    ctx.strokeStyle=color;
    ctx.lineWidth=size;
    ctx.setLineDash(dash);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  function gradient(y1,y2,colors) {
    const fill=ctx.createLinearGradient(0,y1,0,y2);
    colors.forEach((color,i)=>fill.addColorStop(i/(colors.length-1),color));
    return fill;
  }
  ctx.save();
  ctx.fillStyle=gradient(0,vy,["#a9d6e4","#e0f1ed","#fff2d0"]);
  ctx.fillRect(0,0,w,vy+1);
  // Keep the landscape independent of the construction lines.
  for (let layer=0; layer<3; layer++) {
    ctx.beginPath();
    ctx.moveTo(0,vy);
    for(let i=0;i<=80;i++){
      const distance=i/80;
      const ridge=.042*Math.sin(11*distance+2*layer)+.022*Math.cos(18*distance+layer);
      ctx.lineTo(distance*w,vy-h*Math.max(.008,.102-.032*layer+ridge));
    }
    ctx.lineTo(w,vy);
    ctx.fillStyle=["#afcdd0","#8ab4b3","#669b90"][layer];
    ctx.fill();
  }
  ctx.fillStyle=gradient(vy,h,["#bac998","#8bb991","#689e82"]);
  ctx.fillRect(0,vy,w,h-vy);
  function strip(left,right,fill,start=4,end=Infinity) {
    ctx.beginPath();
    ctx.moveTo(x(start,left),y(start));
    ctx.lineTo(x(end,left),y(end));
    ctx.lineTo(x(end,right),y(end));
    ctx.lineTo(x(start,right),y(start));
    ctx.closePath();
    ctx.fillStyle=fill;
    ctx.fill();
  }
  strip(.154,.846,"#d3c7ac");
  strip(.18,.82,gradient(vy,h,["#a4b1b0","#778788","#53696c"]));
  strip(.196,.206,"#f8f4e5");
  strip(.794,.804,"#f8f4e5");
  for (let depth=4;depth<180;depth+=4) strip(.493,.507,"#fff1b8",depth,depth+2);
  for(let i=15;i>=0;i--){
    const depth=near+i*spacing, ground=y(depth), factor=near/depth;
    for(const side of [-1,1]){
      // The post, its coloured band and the tree all scale by the same factor.
      const tree=x(depth,.5+side*.444);
      const tall=h*.46*factor, wide=Math.min(.047*w,.069*h)*factor;
      line(tree,ground,tree,ground-tall*.34,"#705540",Math.max(.5,wide*.24));
      ctx.fillStyle=side<0?"#276e61":"#24685e";
      ctx.beginPath();
      ctx.ellipse(tree,ground-tall*.60,wide,tall*.43,0,0,Math.PI*2);
      ctx.fill();
      ctx.fillStyle="#498e72";
      ctx.beginPath();
      ctx.ellipse(tree-wide*.27,ground-tall*.65,wide*.65,tall*.37,0,0,Math.PI*2);
      ctx.fill();
      const post=x(depth,.5+side*.365), height=h*.205*factor, width=Math.min(.021*w,.038*h)*factor;
      line(post,ground,post+height*.35,ground+height*.07,"#294c4338",width*.58);
      ctx.fillStyle="#fffdf4";
      ctx.fillRect(post-width/2,ground-height,width,height);
      ctx.fillStyle="#ad5228";
      ctx.fillRect(post-width/2,ground-height*.90,width,height*.23);
    }
  }
  if(guides){
    line(0,vy,w,vy,"#19575d",1.2,[5,4]);
    for(const edge of [.18,.82]) line(vx,vy,x(4,edge),y(4,edge),"#fff4ba",1.65,[6,4]);
    for(const depth of [near,near+spacing]){
      const cy=y(depth), left=x(depth,.18), right=x(depth,.82), center=(left+right)/2;
      line(left,cy,right,cy,"#d2fafa",1.6);
      for (const side of [left,right]) line(side,cy-4,side,cy+4,"#f6ffff",1.6);
      ctx.fillStyle="#173f44";
      ctx.beginPath();
      ctx.roundRect(center-22,cy-10,44,20,6);
      ctx.fill();
      ctx.fillStyle="#fff";
      ctx.font="600 12px system-ui";
      ctx.textAlign="center";
      ctx.fillText(depth+" m",center,cy+4);
    }
  }
  ctx.textAlign="center";
  ctx.font='600 12px system-ui,"PingFang SC",sans-serif';
  const tagX=Math.max(40,Math.min(w-40,vx));
  ctx.beginPath();
  ctx.roundRect(tagX-37,vy-45,74,22,9);
  ctx.fillStyle="#ffffffee";
  ctx.fill();
  ctx.fillStyle="#074e4b";
  ctx.fillText("← 消失点 →",tagX,vy-30);
  for(const [radius,color] of [[14,"#00625d38"],[10,"#ffffff"],[8,"#006a61"],[3,"#f7fffc"]]){
    ctx.beginPath();
    ctx.arc(vx,vy,radius,0,Math.PI*2);
    ctx.fillStyle=color;
    ctx.fill();
  }
  ctx.restore();
}

export function perspective(lab) {
  const paint=lab.canvasView(lab.stage,drawRoad);
  lab.control("vanish","消失点横坐标",14,86,1,"%");
  lab.control("spacing","路标间距",2,15,1," m");
  lab.choice("guides",[["显示辅助线",1],["隐藏辅助线",0]]);
  lab.button("消失点居中",()=>lab.set({vanish:50}));
  dragOnCanvas(lab.stage,(x,y,w,h)=>{
    const distance=y-h*horizon;
    if (distance < -48 || distance > 25) return;
    return (nextX,_,width)=>lab.set({vanish:Math.round(nextX/width*100)});
  });
  const initial=lab.scene.defaults;
  return {
    cues:{
      road:()=>({vanish:initial.vanish,guides:1}),
      depth:()=>({spacing:initial.spacing,guides:1}),
      compare:()=>({vanish:initial.vanish>=50?25:75,guides:1}),
    },
    render(state) {
      paint(state);
      const depth=near+state.spacing;
      const center=project(state.vanish,depth,50);
      lab.status.textContent="近端固定在正中。沿水平方向拖动圆环，比较前方 5 m 和 "+depth+" m 两处的路宽。";
      return {center,widthRatio:100*near/depth};
    }
  };
}
