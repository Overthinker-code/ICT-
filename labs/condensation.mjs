export function condensation({stage,canvasView,button,control,set,status,animate,state}){
  stage.setAttribute("aria-label","剖面图。杯中有水，杯右侧玻璃外表面接触室内空气。可在图上竖直拖动温度计。");
  const stop=animate("观察分子","progress",100,9,{once:true});
  const draw=canvasView(stage,(c,w,h,s)=>{
    const x=w*.38,water=w*.17,h0=54,h1=h-32,t=s.progress/100,gap=s.surfaceTemp-s.dewPoint;
    const text=(str,X,Y,color="#304e58",align="center")=>{
      c.fillStyle=color;c.font="600 12px system-ui";c.textAlign=align;c.fillText(str,X,Y);
    };
    const circle=(u,v,r,color)=>{c.beginPath();c.arc(u,v,r,0,Math.PI*2);c.fillStyle=color;c.fill();};
    c.fillStyle="#fffaf0";c.fillRect(0,0,w,h);
    const depth=c.createLinearGradient(x,0,w,0);
    depth.addColorStop(0,"rgba(62,163,202,"+Math.max(0,(24-s.surfaceTemp)/26)+")");depth.addColorStop(.72,"#fff6e000");
    c.fillStyle=depth;c.fillRect(x,0,w-x,h);
    c.fillStyle="#e9f5f9";c.fillRect(0,0,x,h);
    c.fillStyle="#a5d9ed";c.beginPath();c.moveTo(0,h);c.lineTo(0,h*.36);c.bezierCurveTo(x*.4,h*.30,x*.8,h*.42,x,h*.34);c.lineTo(x,h);c.fill();
    c.fillStyle="#c4e2e6";c.fillRect(x-10,0,10,h);
    c.fillStyle="#effdff";c.fillRect(x-9,0,6,h);
    c.fillStyle="#769fa8";c.fillRect(x-1,0,1,h);
    text("杯内",water,21);text("空气 · 24 ℃",w*.75,21);
    for(let i=0;i<65;i++){
      const width=w-x-16;
      const r=(i*13.31+t*(1+i%4))%2;
      const u=x+8+width*(1-Math.abs(1-r));
      const v=h0+((i*53.23)%(h1-h0))+9*Math.sin(7*t+i);
      circle(u,v,2.6,"#4588a2a1");
      circle(u-2,v-2,1.3,"#fcfeff");circle(u+2,v-2,1.3,"#fcfeff");
    }
    // The two runs start with the same tiny condensate nuclei; size is
    // illustrative, independent of the sampled molecular collision count.
    const growth=gap<0?2.5+Math.min(12,-gap*1.5)*Math.sqrt(t):Math.max(0,2.5-gap*t*2);
    for(let i=0;i<6;i++){
      const y=h0+(h1-h0)*(i+.5)/6,r=Math.min((h1-h0)/15,growth*(1-.1*(i%3)));
      if(r<.4)continue;
      c.fillStyle="#327fac";c.beginPath();c.ellipse(x,y,r*1.35,r,0,-Math.PI/2,Math.PI/2);c.fill();
      circle(x+r*.47,y-r*.3,r*.22,"#ecfbff");
    }
    const ball=h1-(s.surfaceTemp-2)/22*(h1-h0);
    c.fillStyle="#fff";c.fillRect(water-6,h0-5,12,h1-h0+9);
    c.fillStyle="#116c83";c.fillRect(water-3,ball,6,h1-ball);circle(water,h1,8,"#116c83");
    circle(water,ball,7,"#fff");circle(water,ball,4,"#116c83");
    text("玻璃外侧",x+8,21,"#295b6b","left");text(s.surfaceTemp+" ℃",water,h-10);
    text("露点 "+s.dewPoint+" ℃",w*.72,h-11);
  });
  const canvas=stage.querySelector("canvas");canvas.style.cssText="cursor:ns-resize;touch-action:none";
  const drag=e=>{
    const r=canvas.getBoundingClientRect();
    set({surfaceTemp:Math.round(2+22*(r.bottom-32-e.clientY)/(r.height-86))});
  };
  canvas.onpointerdown=e=>{stop();canvas.setPointerCapture(e.pointerId);drag(e);};
  canvas.onpointermove=e=>{if(canvas.hasPointerCapture(e.pointerId))drag(e);};
  button("冷杯壁",()=>{stop();set({surfaceTemp:8,progress:95});});
  button("室温杯壁",()=>{stop();set({surfaceTemp:24,progress:95});});
  button("临界条件",()=>{stop();set({surfaceTemp:state.dewPoint});});
  control("surfaceTemp","杯壁温度",2,24,1,"℃");
  control("dewPoint","空气露点",2,24,1,"℃");
  control("progress","观察进度",0,100,.1,"%");
  return {stop,cues:{trace:()=>({progress:0}),cool:()=>({surfaceTemp:8,dewPoint:16,progress:95}),warm:()=>({surfaceTemp:20,dewPoint:16,progress:95})},
    render(s){
      const margin=s.surfaceTemp-s.dewPoint;
      draw(s);status.textContent=(margin<0?"杯壁低于露点，水滴逐渐长大。":margin>0?"杯壁高于露点，初始小液滴逐渐蒸发。":"杯壁恰好处于露点，达到饱和，净凝结为零。")+"各组从相同的小液滴出发，大小与速率仅示意。";
      return {margin};
    }};
}
