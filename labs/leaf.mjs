import { dragOnCanvas } from "./experiments.mjs";
import { clamp } from "./models.mjs";

// A dimensionless saturating response, with light 20 chosen as the balance point.
export function exchange(light) {
  const gross=6*light/(light+40);
  const respiration=2;
  return {gross,respiration,net:gross-respiration};
}

const pine="#087668", blue="#356696", ink="#21403e", rust="#a34c25";
const round=value=>String(Number(value.toFixed(2)));

function stroke(ctx, points, color, width=1, dash=[]) {
  ctx.beginPath();
  for (const [x,y] of points) ctx.lineTo(x,y);
  ctx.strokeStyle=color;
  ctx.lineWidth=width;
  ctx.setLineDash(dash);
  ctx.stroke();
  ctx.setLineDash([]);
}

function circle(ctx,x,y,r,color) {
  ctx.beginPath();
  ctx.arc(x,y,r,0,Math.PI*2);
  ctx.fillStyle=color;
  ctx.fill();
}

function text(ctx, value, x, y, color=ink, size=12, align="center") {
  ctx.textAlign=align;
  ctx.textBaseline="middle";
  ctx.fillStyle=color;
  ctx.font="600 "+size+'px system-ui,"PingFang SC",sans-serif';
  ctx.fillText(value,x,y);
}

function paintLeaf(ctx,cx,cy,size,light) {
  ctx.save();
  ctx.translate(cx,cy);
  ctx.scale(size/100,size/100);
  const blade=new Path2D("M-34 17 C-33 -31 3 -16 41 -35 C40 7 20 42 -34 17Z");
  const depth=clamp(light/65,0,1);
  const color=ctx.createLinearGradient(-6,-34,16,34);
  color.addColorStop(0,"hsl(106 47% "+(34+depth*25)+"%)");
  color.addColorStop(.5,"hsl(146 45% "+(28+depth*13)+"%)");
  color.addColorStop(1,"hsl(163 50% "+(20+depth*9)+"%)");
  ctx.fillStyle=color;
  ctx.fill(blade);
  ctx.save();
  ctx.clip(blade);
  ctx.beginPath();
  ctx.moveTo(-34,17);
  ctx.bezierCurveTo(-14,3,9,10,41,-35);
  ctx.lineTo(41,-52);
  ctx.lineTo(-46,-52);
  ctx.fillStyle="#c7f4a72d";
  ctx.fill();
  ctx.strokeStyle="#d3f3bcac";
  ctx.lineWidth=1;
  for(const [x,y] of [[-22,11],[-9,6],[4,.6],[16,-7],[27,-18]]){
    ctx.beginPath();
    ctx.moveTo(x,y);
    ctx.quadraticCurveTo(x-5,y-14,x+4,y-31);
    ctx.moveTo(x,y);
    ctx.quadraticCurveTo(x+14,y+5,x+38,y-9);
    ctx.stroke();
  }
  ctx.restore();
  ctx.beginPath();
  ctx.moveTo(-45,33);
  ctx.quadraticCurveTo(-39,22,-34,17);
  ctx.strokeStyle="#397758";
  ctx.lineWidth=3;
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-34,17);
  ctx.bezierCurveTo(-14,3,9,10,40,-34);
  ctx.strokeStyle="#daf4b6";
  ctx.lineWidth=2;
  ctx.stroke();
  ctx.restore();
}

function organelle(ctx,x,y,scale,photo) {
  ctx.save();
  ctx.translate(x,y);
  ctx.scale(scale,scale);
  ctx.rotate(-.2);
  ctx.lineWidth=1.4;
  if(photo) {
    ctx.beginPath();
    ctx.ellipse(0,0,20,11,0,0,Math.PI*2);
    ctx.fillStyle="#d8f0bb";
    ctx.strokeStyle="#418754";
    ctx.fill();
    ctx.stroke();
    stroke(ctx,[[-16,0],[16,0]],"#78a969",1.6);
    for(const pos of [-10,0,10]) {
      for(let n=-1;n<=1;n++) stroke(ctx,[[pos-3,n*3.6],[pos+3,n*3.6]],"#358155",2.65);
    }
  } else {
    const outline=new Path2D("M-20 2C-20-9-7-13 4-10C19-6 25 5 16 10C5 16 4 5-6 9C-15 13-20 8-20 2Z");
    ctx.fillStyle="#fce3bc";
    ctx.strokeStyle="#ac5c32";
    ctx.fill(outline);
    ctx.stroke(outline);
    const folds=new Path2D("M-16 4 Q-16-2-11-4 C-9-5-13 7-9 5 S-7-14-4-5 S-2 9 1-2 Q3-10 5-3 C7 6 7 9 10 1 S13 7 16 5");
    ctx.stroke(folds);
  }
  ctx.restore();
}

function processBar(ctx,x,y,w,size,photo,rate) {
  const color=photo?pine:rust;
  organelle(ctx,x+size*20,y,size,photo);
  const start=x+size*42+7;
  const source=photo?"叶绿体":"线粒体";
  const process=photo?"光合固定 CO₂":"呼吸释放 CO₂";
  text(ctx,w>217 ? source+" · "+process : process,start,y-6,color,12,"left");
  text(ctx,round(rate),x+w,y-6,color,12,"right");
  stroke(ctx,[[start,y+9],[x+w,y+9]],"#e8eeed",5);
  if(rate>0)stroke(ctx,[[start,y+9],[start+(w+x-start)*rate/4.5,y+9]],color,5);
}

function drawLight(ctx,w,light) {
  const x=24+(w-48)*light/100, y=23;
  stroke(ctx,[[24,y],[w-24,y]],"#dae5e6",3);
  stroke(ctx,[[24,y],[x,y]],"#dfa033",3);
  if (light===0) {
    circle(ctx,x,y,13,"#e9eff7");
    circle(ctx,x,y,10,blue);
    circle(ctx,x+4,y-3,8,"#e9eff7");
  } else {
    for(let i=0;i<10;i++){
      const dx=Math.cos(i*Math.PI/5),dy=Math.sin(i*Math.PI/5);
      stroke(ctx,[[x+13*dx,y+13*dy],[x+16*dx,y+16*dy]],"#c6861a",1.5);
    }
    circle(ctx,x,y,12,"white");
    circle(ctx,x,y,9,"#f0aa29");
  }
  const label=light===0?"夜间 · 无光":light===20?"光补偿点":light<20?"弱光":"光照 "+round(light)+"%";
  const left=light>=50;
  ctx.fillStyle="white";
  ctx.fillRect(left?0:w-92,y-11,92,22);
  text(ctx,label,left?12:w-12,y,light===0?blue:"#905214",12,left?"left":"right");
}

function diagram(ctx,w,h,light,{gross,respiration,net}) {
  const stacked=w<406;
  const floor=h-(stacked?69:50);
  const cx=w/2,cy=(floor+40)/2, size=Math.min(w*.39,(floor-39)*1.16);
  drawLight(ctx,w,light);
  paintLeaf(ctx,cx,cy,size,light);
  for (const side of [-1,1]) {
    const carbon=side<0, color=carbon?ink:blue;
    const outer=side<0?12:w-12, inner=cx+side*(size*.45+8);
    const mid=(outer+inner)/2;
    const inward=carbon?net>0:net<0;
    text(ctx,carbon?"CO₂":"O₂",mid,cy-18,color,w<380?15:17);
    text(ctx,net===0?"净交换为零":inward?"净吸收":"净释放",mid,cy+18,color,w<380?11:12);
    if(net===0){
      stroke(ctx,[[outer,cy],[inner,cy]],"#8caaa4",1.5,[3,4]);
      continue;
    }
    const end=inward?inner:outer, start=inward?outer:inner;
    const back=end-Math.sign(end-start)*7;
    stroke(ctx,[[start,cy],[end,cy]],color,1.7+Math.abs(net)*.68);
    stroke(ctx,[[back,cy-5],[end,cy],[back,cy+5]],color,2.5);
  }
  stroke(ctx,[[12,floor],[w-12,floor]],"#e1ebe8");
  if (stacked) {
    processBar(ctx,12,floor+17,w-24,.78,true,gross);
    processBar(ctx,12,floor+49,w-24,.78,false,respiration);
  } else {
    processBar(ctx,14,floor+24,cx-29,1,true,gross);
    processBar(ctx,cx+15,floor+24,cx-29,1,false,respiration);
  }
}

function graph(ctx,w,h,light,net) {
  const x=v=>35+v/100*(w-58);
  const y=v=>30+(3-v)/5.5*(h-62);
  text(ctx,"CO₂ 净吸收 · 相对值",12,15,ink,12,"left");
  text(ctx,round(net),w-18,15,net<0?rust:pine,14,"right");
  for(const v of [-2,-1,0,1,2,3]){
    text(ctx,v,x(0)-9,y(v),ink,11,"right");
    stroke(ctx,[[x(0),y(v)],[x(100),y(v)]],v===0?"#628783":"#e6eeee",v===0?1.25:1);
  }
  for(const v of [0,20,40,60,80,100]) text(ctx,v+"%",x(v),h-15,ink,11);
  stroke(ctx,[[x(20),y(-2.5)],[x(20),y(3)]],"#9cb3ad",1.2,[3,4]);
  for(const [begin,end,color] of [[0,20,rust],[20,100,pine]]) {
    const path=[];
    for(let n=begin;n<=end;n++) path.push([x(n),y(exchange(n).net)]);
    stroke(ctx,path,color,2.7);
  }
  const labelX=x(20);
  ctx.fillStyle="#fff";
  ctx.fillRect(labelX-21,y(2.2)-8,42,16);
  text(ctx,"补偿点",labelX,y(2.2),ink,12);
  circle(ctx,labelX,y(0),4,pine);
  const pointColor=net<0?rust:pine;
  stroke(ctx,[[x(light),y(net)],[x(light),y(-2.5)]],pointColor,1.2,[4,3]);
  circle(ctx,x(light),y(net),10,pointColor+"2e");
  circle(ctx,x(light),y(net),6,"#fff");
  circle(ctx,x(light),y(net),4.5,pointColor);
}

export function leaf(lab) {
  const draw=lab.canvasView(lab.stage,(ctx,w,h,state)=>{
    ctx.save();
    ctx.fillStyle="#fff";
    ctx.fillRect(0,0,w,h);
    ctx.lineCap="round";
    ctx.lineJoin="round";
    const readings=exchange(state.light);
    if (state.graph) graph(ctx,w,h,state.light,readings.net);
    else diagram(ctx,w,h,state.light,readings);
    ctx.restore();
  });
  lab.choice("light",[["无光",0],["弱光",8],["补偿点",20],["强光",80]]);
  lab.control("light","相对光照",0,100,1,"%");
  const change=lab.button("看净吸收曲线",()=>lab.set({graph:lab.state.graph?0:1}));
  dragOnCanvas(lab.stage,(_x,y)=>{
    if(!lab.state.graph && y>47)return;
    return (x,_y,w)=>{
      const ratio=lab.state.graph?(x-35)/(w-58):(x-24)/(w-48);
      lab.set({light:clamp(Math.round(ratio*100),0,100)});
    };
  });
  return {
    cues:{
      bright:()=>({light:80,graph:0}), dark:()=>({light:0,graph:0}),
      dim:()=>({light:8,graph:0}), balance:()=>({light:20,graph:0}), curve:()=>({light:20,graph:1}),
    },
    render(state){
      const result=exchange(state.light);
      draw(state);
      change.textContent=state.graph?"返回叶片":"看净吸收曲线";
      const tip=state.light===0?"无光时光合停止，有氧呼吸继续。"
        : result.net===0?"光合固定量等于呼吸释放量，两者都在进行。"
        : result.net<0?"有光也可能净释放 CO₂，此时光合弱于呼吸。"
        : "光合强于呼吸，叶片净吸收 CO₂。呼吸仍在进行。";
      lab.status.textContent=(state.graph?"拖动曲线读数点。":"拖动上方光源。")+tip+"读数为示意值。";
      return result;
    }
  };
}
