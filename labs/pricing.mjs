export function sales({unitPrice,response}){
  const quantity=Math.max(0,100+(12-unitPrice)*response),revenue=unitPrice*quantity;
  return {quantity,revenue,gain:revenue-1200};
}
export function pricing({scene,stage,control,button,set,status,canvasView}){
  const unit=scene.input.drinks?"杯":"件";
  control("unitPrice","现在的单价",6,16,1,"元");
  control("response","每降 1 元增售",0,25,1,unit);
  button("恢复原价",()=>set({unitPrice:12}));
  button("降价 2 元",()=>set({unitPrice:10}));
  stage.setAttribute("aria-label","虚线对应原有的销售额，横向每一格代表一笔销售，纵向代表价格。拖动顶部改变单价。");
  const draw=canvasView(stage,(c,w,h,s)=>{
    const {quantity,gain}=sales(s);
    const origin=34,base=h-39,item=(w-origin-18)/250,dy=(base-47)/16,now=base-dy*s.unitPrice;
    function text(v,x,y,color="#335555",align="left"){
      c.fillStyle=color;c.textAlign=align;c.font="600 12px system-ui";c.fillText(v,x,y);
    }
    c.fillStyle="#fbfdfc";c.fillRect(0,0,w,h);
    c.fillStyle="#ffead6";c.fillRect(origin,base-dy*12,item*100,dy*12);
    for(let i=0;i<quantity;i++){
      c.fillStyle=i<100?"#84bbb1":"#327ba5";
      c.fillRect(origin+i*item,now,Math.max(.95,item-.5),dy*s.unitPrice);
    }
    c.setLineDash([5,4]);c.lineWidth=1.6;c.strokeStyle="#a75326";
    c.strokeRect(origin,base-dy*12,item*100,dy*12);c.setLineDash([]);
    text("原价 12 元",origin+item*100+8,base-dy*12-7,"#903a1f");
    text(s.unitPrice+" 元",origin-3,now+3,"#03655e","right");
    text("0",origin,base+19);
    text(quantity+" "+unit,Math.max(72,Math.min(w-44,origin+item*quantity)),base+19,"#03655e","center");
    c.beginPath();c.moveTo(origin,now);c.lineTo(origin+item*quantity,now);c.strokeStyle="#006b60";c.lineWidth=2.5;c.stroke();
    c.beginPath();c.arc(origin+item*quantity,now,6,0,Math.PI*2);c.fillStyle="#006b60";c.fill();
    text("销量 × 单价",origin,22);
    text(gain===0?"收入持平":(gain>0?"多收 ":"少收 ")+Math.abs(gain)+" 元",w-20,22,gain<0?"#a75326":"#006b60","right");
  });
  const canvas=stage.querySelector("canvas");
  canvas.style.cssText="touch-action:none;cursor:ns-resize";
  const change=e=>{const rect=canvas.getBoundingClientRect();set({unitPrice:Math.round((rect.bottom-39-e.clientY)*16/(rect.height-86))});};
  canvas.onpointerdown=e=>{canvas.setPointerCapture(e.pointerId);change(e);};
  canvas.onpointermove=e=>{if(canvas.hasPointerCapture(e.pointerId))change(e);};
  return {cues:{price:()=>({unitPrice:10,response:0}),volume:()=>scene.defaults,balance:()=>({unitPrice:10,response:10})},
    render(s){
      draw(s);const v=sales(s);
      status.textContent="新营业额 "+s.unitPrice+" × "+v.quantity+" = "+v.revenue+" 元。"+(v.gain===0?"虚线框和新矩形的面积相同。":v.gain<0?"比原来少收 "+(-v.gain)+" 元。":"比原来多收 "+v.gain+" 元。")+"在图上上下拖动调价。";
      return v;
    }};
}
