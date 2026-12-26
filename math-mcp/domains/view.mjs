export function mountDomain(config,family,h,mountRuler,sampleChart,displayReading) {
  const model={...family[config.type],lessonTargets:config.targets??[]};
  const get=id=>document.getElementById(id);
  const primary=get("plot"), secondary=get("secondary"), controls=new Map();
  const p={...config.initial};
  const sampleModel=config.type==="sample_statistics";
  function selectSample(k){
    if(!sampleChart||k!=="item")return;
    p.value=config.inputs.values[p.item-1];
    updateControl("value");
  }
  const constrained=model.relations?.bounded;
  let scaleProbe, inspected=null; // a transient comparison, never part of a saved experiment
  const camera={scale:1,x:0,y:0};
  const cuboid=config.type==="cuboid_surface_path";
  let foldYaw=0,foldPitch=0,foldHit,foldGesture;
  const unitCircle=config.type==="unit_circle";
  let pinnedWaveStart=null,waveCenter=null;
  if(unitCircle)get("plots").dataset.unitCircle="";
  const pointers=new Map();
  let current,activePlot,secondaryPlot,drag=null,animation=0,shouldSend=false,focus=null;
  let timeline=null,groupReveal=null;
  const animate=get("animate");
  get("title").textContent=model.title;
  if(parent!==window)document.documentElement.dataset.embedded="true";
  function fitRange(spec,val,key) {
    if(sampleChart&&key==="value"){
      const {lo,hi}=sampleChart.range(val);
      return [Math.max(lo,spec.min),Math.min(hi,spec.max)];
    }
    if(cuboid&&["side","length","width","height"].includes(key))return [0,Math.min(spec.max,Math.max(val,config.initial[key])*3)];
    if(config.type==="polynomial_monotonicity"&&key==="probe"){
      const [left,right]=current?.exact.window??config.inputs.domain??[-Math.max(5,Math.abs(val)),Math.max(5,Math.abs(val))];
      return [Math.max(spec.min,left),Math.min(spec.max,right)];
    }
    if(config.type==="stopping_distance"&&key==="time")return [0,Math.min(spec.max,Math.max(.1,val,(p.v===0?0:p.reaction+p.v/p.decel)*1.12))];
    if(config.type==="parabola_line"&&key==="b"){
      const critical=p.a?-p.m*p.m/(4*p.a):0;
      const reachable=critical>=spec.min&&critical<=spec.max?critical:0;
      const low=Math.min(0,config.initial.b,reachable,val),high=Math.max(0,config.initial.b,reachable,val);
      const margin=Math.max(3,(high-low)*.24);
      return [Math.max(spec.min,low-margin),Math.min(spec.max,high+margin)];
    }
    if(constrained)return model.relations.bounds(p,key);
    if(config.type==="constructed_plot")return [spec.min,spec.max];
    if(key==="seed")return [0,Math.max(100,val)];
    if(key==="trials")return [1,10000];
    if(spec.integer || spec.max-spec.min<=80 || key==="angle") return [spec.min,spec.max];
    const reach=Math.max(5,2*Math.abs(val));
    return [Math.max(spec.min,-reach),Math.min(spec.max,Math.max(reach,spec.min+3))];
  }
  function updateControl(k) {
    const {num,range}=controls.get(k);
    num.value=String(model.fields[k].choices?Math.round(p[k]):p[k]);
    if(range){
      const [lo,hi]=fitRange(model.fields[k],p[k],k);
      if(constrained){
        num.min=lo;num.max=hi;
        range.disabled=lo===hi;
        range.title="可调范围 "+lo+" 至 "+hi+"，随其他条件联动";
      }
      if(sampleModel){
        range.min=lo;range.max=hi;
        num.disabled=range.disabled=lo===hi;
      }
      if(constrained||(config.type==="polynomial_monotonicity"&&k==="probe")||(config.type==="stopping_distance"&&k==="time")||(config.type==="parabola_line"&&k==="b")||p[k]<Number(range.min)||p[k]>Number(range.max)||range.min===""){
        range.min=lo;range.max=hi;
      }
      range.value=p[k];
      const fraction=(Number(range.value)-Number(range.min))/(Number(range.max)-Number(range.min)||1);
      range.style.setProperty("--progress",fraction*100+"%");
    }
  }
  for(const [key,s] of Object.entries(model.fields)){
    const label=config.type==="reciprocal" && config.inputs.focus==="asymptotes" && key==="probe"?"探针横坐标":s.label;
    const row=document.createElement("div");row.className="control";
    const lab=document.createElement("label");lab.textContent=label;lab.htmlFor="q-"+key;row.append(lab);
    const num=document.createElement(s.choices?"select":"input");num.id=lab.htmlFor;num.setAttribute("aria-label",label);
    let range=null;
    if(s.choices){
      for(let i=0;i<s.choices.length;i++)num.add(new Option(s.choices[i],String(s.min+i)));
    }else{
      num.type="number";num.min=s.min;num.max=s.max;num.step=s.integer?"1":"any";
      range=document.createElement("input");range.type="range";range.step=s.integer?"1":"any";range.setAttribute("aria-label",label+" 滑杆");
      const [lo,hi]=fitRange(s,p[key],key);range.min=lo;range.max=hi;
      range.oninput=()=>{
        stopPlayback();
        const value=Number(range.value);
        p[key]=sampleChart&&key==="value"?sampleChart.snap(value,sampleChart.range(p.value).step):
          current?.diagram?.detail&&Number.isFinite(s.step)&&value!==s.max
          ? Math.min(s.max,Number((s.min+Math.round((value-s.min)/s.step)*s.step).toPrecision(13)))
          : value;
        selectSample(key);updateControl(key);schedule(true);
      };
      if(!s.integer)range.onkeydown=event=>{
        const keys={ArrowLeft:-1,ArrowDown:-1,ArrowRight:1,ArrowUp:1,PageDown:-10,PageUp:10};
        if(!Object.hasOwn(keys,event.key) && event.key!=="Home" && event.key!=="End")return;
        event.preventDefault();stopPlayback();
        const low=Number(range.min),high=Number(range.max);
        const step=sampleChart&&key==="value"?sampleChart.range(p.value).step:
          cuboid&&["side","length","width","height"].includes(key)?(high-low)/180:Number.isFinite(s.step)?s.step:(high-low)/100;
        const next=event.key==="Home"?low:event.key==="End"?high:p[key]+keys[event.key]*step;
        p[key]=Math.max(low,Math.min(high,event.key==="End"||event.key==="Home"?next:Number(next.toPrecision(13))));updateControl(key);schedule(true);
      };
    }
    num.onchange=()=>{
      stopPlayback();
      const v=s.choices?Number(num.value):num.valueAsNumber;
      if(constrained){
        const reason=model.relations.violation({...p,[key]:v});
        if(reason){num.setCustomValidity(reason);num.reportValidity();return;}
      }
      if(!Number.isFinite(v)||v<s.min||v>s.max||(s.integer&&!Number.isInteger(v))){
        num.setCustomValidity("请输入"+s.min+" 到 "+s.max+" 之间的"+(s.integer?"整数":"数值"));num.reportValidity();return;
      }
      num.setCustomValidity("");p[key]=v;selectSample(key);updateControl(key);schedule(true);
    };
    if(!s.choices)num.oninput=()=>num.setCustomValidity("");
    row.append(num);if(range)row.append(range);controls.set(key,{num,range,row});updateControl(key);get("controls").append(row);
  }
  if(sampleChart){
    primary.style.minHeight="380px";
    controls.get("value").num.style.width="98px";
    get("metrics").before(get("controls"));
    sampleChart.bind(primary,({index,value},send)=>{
      p.item=index+1;p.value=value;
      updateControl("item");updateControl("value");schedule(send);
    });
    const restore=document.createElement("button");
    restore.type="button";restore.textContent="还原该点";
    restore.onclick=()=>{selectSample("item");schedule(true)};
    animate.before(restore);
  }
  const light={ink:"#17232d",mint:"#15736d",amber:"#95580a",blue:"#245fc1",rose:"#b33150",dim:"#495961",grid:"#e7ecee",paper:"#ffffff"};
  const dark={...h.palette,ink:"#edf5f8",paper:"#152129"};
  const color=k=>{const palette=get("theme").value==="ink"?dark:light;return palette[k]||palette.mint;};
  function surface(canvas){
    const w=canvas.clientWidth,hh=canvas.clientHeight,ratio=Math.min(2,devicePixelRatio||1);
    if(!w||!hh)return null;
    if(canvas.width!==Math.round(w*ratio)||canvas.height!==Math.round(hh*ratio)){canvas.width=Math.round(w*ratio);canvas.height=Math.round(hh*ratio);}
    const ctx=canvas.getContext("2d");ctx.setTransform(ratio,0,0,ratio,0,0);ctx.clearRect(0,0,w,hh);return {w,hh,ctx};
  }
  function tickSize(span,pixels) {
    const raw=span/Math.max(2,pixels/60),power=10**Math.floor(Math.log10(raw));return ([1,2,5,10].find(x=>x*power>=raw)||10)*power;
  }
  function text(ctx,x,y,label,c="dim",align="left",font="11px system-ui") {
    ctx.textAlign=align;ctx.fillStyle=color(c);ctx.font=font;ctx.fillText(String(label),x,y);ctx.textAlign="left";
  }
  function stroke(ctx,points,c,width=1,dash=[]) {
    if(!points.length)return;
    ctx.lineJoin="round";ctx.lineCap="round";ctx.setLineDash(dash);
    ctx.beginPath();
    let move=true;
    for(const point of points){
      if(!point){move=true;continue;}
      if(move)ctx.moveTo(...point);else ctx.lineTo(...point);
      move=false;
    }
    ctx.strokeStyle=color(c);ctx.lineWidth=width;ctx.stroke();ctx.setLineDash([]);
  }
  function crossesLabel(path, left, top, width, height) {
    // Sparse segments such as the sides of a triangle can cross a label even
    // when neither endpoint lies inside it. Test the box against the line normal.
    for (let i=1; i<path.length; i++) {
      const a=path[i-1], b=path[i];
      if (!a || !b || Math.max(a[0],b[0])<left || Math.min(a[0],b[0])>left+width ||
          Math.max(a[1],b[1])<top || Math.min(a[1],b[1])>top+height) continue;
      const dx=b[0]-a[0], dy=b[1]-a[1];
      const offset=dx*(top+height/2-a[1])-dy*(left+width/2-a[0]);
      if (2*Math.abs(offset) <= Math.abs(dx)*height+Math.abs(dy)*width) return true;
    }
    return false;
  }
  // Keep mathematical positions exact. Reserve all anchors before placing any labels,
  // so points approaching each other can still be grabbed via their separate labels.
  function markPoints(ctx, markers, frame, paths) {
    const { left, right, top, bottom } = frame;
    // Work in CSS pixels after the final camera transform. Keep coincident
    // points at their exact coordinates, reserve concentric rings, and let
    // their labels choose different sides. The original handle order and
    // the hit boxes remain tied to the original marker objects.
    const constructed=config.type==="constructed_plot";
    const priority=m=>m.handle?2:m.pt.dynamic?1:0;
    const paint=constructed?[...markers].sort((a,b)=>priority(b)-priority(a)):markers;
    if(constructed){
      const grouped=new Set();
      for(const mark of paint){
        if(grouped.has(mark))continue;
        const group=paint.filter(m=>!grouped.has(m)&&Math.hypot(m.x-mark.x,m.y-mark.y)<.6);
        group.forEach((m,i)=>{
          grouped.add(m);
          if(group.length<2)return;
          m.stack=i;
          m.r=3.2+Math.min(3,group.length-1-i)*3.1;
        });
      }
    }
    const occupied = markers.map(({x,y,r,handle}) => {
      const radius=handle?Math.max(9,r):r;
      return {left:x-radius, right:x+radius, top:y-radius, bottom:y+radius};
    });
    for (const {x,y,pt,handle,r} of paint) {
      if (handle) {
        ctx.beginPath(); ctx.arc(x,y,9,0,Math.PI*2);
        ctx.fillStyle=color(pt.color)+"28"; ctx.fill();
      }
      ctx.beginPath(); ctx.arc(x,y,r,0,Math.PI*2);
      ctx.fillStyle=pt.hollow?color("paper"):color(pt.color); ctx.fill();
      ctx.lineWidth=handle?2:1.6; ctx.strokeStyle=color(pt.hollow||handle?pt.color:"paper"); ctx.stroke();
      if(pt.pointTitle && pt.x===inspected) {
        ctx.beginPath();ctx.arc(x,y,r+5,0,Math.PI*2);ctx.lineWidth=2;
        ctx.strokeStyle=color(pt.color);ctx.stroke();
      }
    }
    for (const marker of paint) {
      const {x,y,pt} = marker;
      if (!pt.label) continue;
      ctx.font = /^[A-Za-z][0-9′’]*$/.test(pt.label) ? "italic bold 15px Georgia" : "600 13px system-ui";
      const size = ctx.measureText(pt.label);
      const width = Math.ceil(Math.max(size.width, size.actualBoundingBoxRight)) + 5;
      const height = Math.max(16, size.actualBoundingBoxAscent + size.actualBoundingBoxDescent + 3);
      const lowerEndpoint = pt.dragX === "a" && p.a <= p.b || pt.dragX === "b" && p.b < p.a;
      // Labels may move vertically to avoid a curve. For nearby points in
      // the same row keep their horizontal order and lead back to the owner.
      const nearby=constructed?2*width+12:width+22;
      const neighbours=markers.filter(m=>m!==marker && Math.abs(m.y-y)<height && Math.abs(m.x-x)<nearby && Math.abs(m.x-x)>.6);
      const column=constructed?markers.filter(m=>m!==marker&&Math.abs(m.x-x)<12&&Math.abs(m.y-y)>.6&&Math.abs(m.y-y)<height*3):[];
      const before=neighbours.filter(m=>m.x<x), after=neighbours.filter(m=>m.x>x);
      const stacked=marker.stack!==undefined;
      const preferred=pt.labelSide === "left" || lowerEndpoint || (after.length && !before.length) ? -1 : 1;
      const side = stacked && marker.stack%2 ? -preferred : preferred;
      const vertical=stacked&&marker.stack%2?1:-1;
      let box, best = Infinity;
      const rows=constructed?[vertical,-vertical,0,-2,2,-3,3,-4,4,-5,5,-6,6]:[-1,1,0,-2,2];
      for (const dy of rows) {
        if(constructed && Math.abs(dy)>4 && box)break;
        const positions=constructed&&Math.abs(dy)<2?[side,-side,0,2*side,-2*side]:[side,-side,0];
        for (const dx of positions) {
          const l = Math.max(left, Math.min(right-width, x + dx*(width/2+12) - width/2));
          const t = Math.max(top, Math.min(bottom-height, y + dy*(height/2+12) - height/2));
          if (l+width>right || t+height>bottom || occupied.some(b=>
            l<b.right+2 && l+width>b.left-2 && t<b.bottom+2 && t+height>b.top-2)) continue;
          const crosses = paths.some(path => crossesLabel(path,l,t,width,height));
          const swaps=neighbours.some(m=>m.x<x ? l+width/2<(x+m.x)/2 : l+width/2>(x+m.x)/2);
          const swapsY=column.some(m=>m.y<y?t+height/2<(y+m.y)/2:t+height/2>(y+m.y)/2);
          const crossingCost = constructed ? 16 : 3;
          const score = (swaps || swapsY ? 20 : 0) + (crosses ? crossingCost : 0) +
            Math.max(0,Math.abs(dy)-1)*(constructed?3:5) + (dx===0 ? 1 : Math.abs(dx)>1 ? 7 : 0);
          if (score>=best) continue;
          best=score;
          box={left:l, right:l+width, top:t, bottom:t+height};
        }
        if (best===0) break;
      }
      if (!box) continue;
      marker.label = box;
      occupied.push(box);
      const edgeX = Math.max(box.left,Math.min(box.right,x));
      const edgeY = Math.max(box.top,Math.min(box.bottom,y));
      const gap=Math.hypot(edgeX-x,edgeY-y);
      if(gap>(neighbours.length||stacked?9:20)){
        const inner=constructed?Math.min(1,(marker.r+1)/gap):0;
        stroke(ctx,[[x+(edgeX-x)*inner,y+(edgeY-y)*inner],[edgeX,edgeY]],pt.color,1,[2,3]);
      }
      const baseline = (box.top+box.bottom+size.actualBoundingBoxAscent-size.actualBoundingBoxDescent)/2;
      ctx.lineWidth=3; ctx.strokeStyle=color("paper"); ctx.lineJoin="round";
      ctx.strokeText(pt.label,box.left+2,baseline);
      ctx.fillStyle=color(pt.color); ctx.fillText(pt.label,box.left+2,baseline);
    }
  }
  function drawPlot(canvas,d){
    const s=surface(canvas);if(!s)return;
    if(d.ruler){
      scaleProbe??=mountRuler({canvas,toolbar:get("legend").parentElement,
        readout:get("problem"),formula:get("formula"),stroke,text,color,schedule,format:h.format});
      scaleProbe.paint(s,d.ruler);
      return;
    }
    const {ctx,w,hh}=s,left=w<230?27:37,right=w-12,top=d.ylabel?20:12,bottom=hh-(d.columns?34:22);
    let [x0,x1,y0,y1]=d.bounds;
    if(d.equal) {
      const units=Math.max((x1-x0)/(right-left),(y1-y0)/(bottom-top));
      const mx=(x0+x1)/2,my=(y0+y1)/2;
      [x0,x1]=[mx-units*(right-left)/2,mx+units*(right-left)/2];
      [y0,y1]=[my-units*(bottom-top)/2,my+units*(bottom-top)/2];
    }
    if(canvas===primary){
      const mx=(x0+x1)/2+camera.x,my=(y0+y1)/2+camera.y;
      const dx=(x1-x0)/(2*camera.scale),dy=(y1-y0)/(2*camera.scale);
      [x0,x1,y0,y1]=[mx-dx,mx+dx,my-dy,my+dy];
    }else if(d.syncX&&activePlot){
      [x0,x1]=activePlot.bounds;
    }
    const sx=(right-left)/(x1-x0),sy=(bottom-top)/(y1-y0);
    const X=x=>left+(x-x0)*sx,Y=y=>bottom-(y-y0)*sy;
    const markers=[], paths=[[[left,Y(0)],[right,Y(0)]],[[X(0),top],[X(0),bottom]]];
    ctx.save();ctx.beginPath();ctx.rect(left,top,right-left,bottom-top);ctx.clip();
    if (d.columns) {
      const spacing=Math.min(...d.slots.slice(1).map((v,i)=>(v-d.slots[i])*sx));
      const barWidth=Math.max(3,Math.min(86,spacing*.52));
      for(const mark of d.markers) {
        const x=X(mark.x)-barWidth/2,y=Y(mark.y),baseY=Y(0);
        const ink=color(mark.color);
        const fill=ctx.createLinearGradient(0,y,0,baseY);
        fill.addColorStop(0,ink+"de");fill.addColorStop(1,ink+"38");
        ctx.fillStyle=fill;
        ctx.beginPath();ctx.roundRect(x,Math.min(baseY,y),barWidth,Math.abs(baseY-y),Math.min(6,barWidth/3));
        ctx.fill();
      }
    }
    for(const [lo,hi] of d.shades||[]){if(hi>lo){ctx.fillStyle=color("mint")+"14";ctx.fillRect(X(lo),top,(hi-lo)*sx,bottom-top);}}

    let tx=tickSize(x1-x0,right-left),ty=tickSize(y1-y0,bottom-top);
    if(d.inset||d.detail)ty=tickSize(y1-y0,Math.max(180,bottom-top));
    if(d.detail?.step*sx>=48&&d.detail.step*2<=x1-x0)tx=d.detail.step;
    if(d.ordinate && d.step && (x1-x0)/d.step<=24) {
      if(d.slots.every(x=>Math.abs(x/d.step-Math.round(x/d.step))<1e-7)) tx=d.step;
    }
    if(d.ordinate && inspected !== null && d.slots.includes(inspected)){
      const axis=X(inspected);
      if (axis>=left && axis<=right) {
        ctx.fillStyle=color("mint")+"0E";
        ctx.fillRect(axis-14,top,28,bottom-top);
        stroke(ctx,[[axis,top],[axis,bottom]],"mint",1,[4,4]);
      }
    }
    if(unitCircle && canvas===primary && sx>=26 && sx<=155)tx=ty=1;
    if(unitCircle && canvas===secondary){tx=w>=465?45:90;ty=1;}
    let piDen=0;
    if(d.piTicks){
      // Use π-fractions only in a readable range; very long periods retain ordinary numeric ticks.
      const exponent=Math.ceil(Math.log2(44/(sx*Math.PI)));
      if(exponent>=-10&&exponent<=12){piDen=2**(-exponent);tx=Math.PI/piDen;}
    }
    if(!d.columns)for(let i=Math.ceil(x0/tx);i<=Math.floor(x1/tx);i++)stroke(ctx,[[X(i*tx),top],[X(i*tx),bottom]],i===0?"ink":"grid");
    for(let i=Math.ceil(y0/ty);i<=Math.floor(y1/ty);i++)stroke(ctx,[[left,Y(i*ty)],[right,Y(i*ty)]],i===0?"ink":"grid");
    if(unitCircle && canvas===secondary)stroke(ctx,[[X(p.angle),top],[X(p.angle),bottom]],"dim",1,[3,4]);
    const look=document.documentElement.dataset.look;
    const samples=[];
    for(const rect of d.rectangles??[]){
      if(!Number.isFinite(rect.y))continue;
      const tint=color(rect.y>=0?"blue":"rose");
      const x=X(rect.from),y=Math.min(Y(0),Y(rect.y)),w=X(rect.to)-x,ht=Math.abs(Y(rect.y)-Y(0));
      ctx.fillStyle=tint+"27";ctx.strokeStyle=tint+"a0";ctx.lineWidth=1;
      if(look==="mist" && ht>0){
        const wash=ctx.createLinearGradient(0,Y(0),0,Y(rect.y));
        wash.addColorStop(0,tint+"14");
        wash.addColorStop(1,tint+"62");
        ctx.fillStyle=wash;
      }
      ctx.fillRect(x,y,w,ht);ctx.strokeRect(x,y,w,ht);
      // The thick edge, then the actual left/mid/right sample. Suppress
      // points when the partition is denser than their screen diameter.
      if(look && w>=8 && ht>0){
        const yTop=Y(rect.y);
        ctx.fillStyle=tint;
        ctx.fillRect(x,yTop-1,w,2);
        if([0,1,2].includes(p.sample)){
          samples.push([x+w*p.sample/2,yTop,tint]);
        }
      }
    }
    for(const fill of d.fills??[]){
      const points=fill.points.map(([x,y])=>[X(x),Y(y)]);
      ctx.beginPath();ctx.moveTo(...points[0]);for(const point of points.slice(1))ctx.lineTo(...point);ctx.closePath();
      ctx.fillStyle=color(fill.color)+(fill.alpha??"44");ctx.fill();
    }
    for(const ln of d.series){
      if(ln.band){
        const map=([x,y])=>[X(x),Y(y)];
        const upper=ln.band.upper.map(map),lower=ln.band.lower.map(map);
        paths.push(upper,lower);
        ctx.beginPath();ctx.moveTo(...upper[0]);
        for(const point of upper)ctx.lineTo(...point);
        for(let i=lower.length-1;i>=0;i--)ctx.lineTo(...lower[i]);
        ctx.closePath();ctx.fillStyle=color(ln.color)+"32";ctx.fill();
        stroke(ctx,upper,ln.color,1.4);stroke(ctx,lower,ln.color,1.4);
        continue;
      }
      const pts=ln.points.map(v=>v?.every(Number.isFinite)?[X(v[0]),Y(v[1])]:null);
      paths.push(pts);
      if(ln.fill&&pts.every(Boolean)&&pts.length){ctx.beginPath();for(const [i,pt] of pts.entries()){if(i===0)ctx.moveTo(...pt);else ctx.lineTo(...pt);}ctx.closePath();ctx.fillStyle=color(ln.color)+"15";ctx.fill();}
      stroke(ctx,pts,ln.color,ln.width??(ln.dash?1.6:2.35),ln.dash?[5,4]:[]);
      if(ln.arrow && pts.at(-1)&&pts.at(-2)){
        const [end,prev]=[pts.at(-1),pts.at(-2)];
        const component=ln.role==="cosine-component"||ln.role==="sine-component";
        const length=Math.hypot(end[0]-prev[0],end[1]-prev[1]);
        if(component&&length<7)continue;
        const head=component?Math.min(9,length*.42):11;
        const angle=Math.atan2(end[1]-prev[1],end[0]-prev[0]);
        const sides=[-.5,.5].map(a=>[end[0]-head*Math.cos(angle+a),end[1]-head*Math.sin(angle+a)]);
        stroke(ctx,[sides[0],end,sides[1]],ln.color,2);
      }
    }
    for(const [x,y,tint] of samples){
      ctx.beginPath();ctx.arc(x,y,3.4,0,2*Math.PI);
      ctx.fillStyle=tint;ctx.fill();
      ctx.lineWidth=1.3;ctx.strokeStyle=color("paper");ctx.stroke();
    }
    if(d.detail){
      const a=X(d.detail.start),b=X(d.detail.end),x=(a+b)/2;
      ctx.fillStyle=color("rose")+"26";ctx.fillRect(a,top,b-a,bottom-top);
      for(const pos of [a,b])stroke(ctx,[[pos,top],[pos,bottom]],"rose",1.3);
      ctx.beginPath();ctx.moveTo(x-6,top);ctx.lineTo(x+6,top);ctx.lineTo(x,top+8);
      ctx.closePath();ctx.fillStyle=color("rose");ctx.fill();
    }
    // Full-span asymptotes and equation labels remain anchored while the learner pans or zooms.
    const guideLabels=[];
    for(const g of d.asymptotes??[]){
      const vertical=g.axis==="x",pos=vertical?X(g.value):Y(g.value);
      if(pos<(vertical?left:top)||pos>(vertical?right:bottom))continue;
      const segment=vertical?[[pos,top],[pos,bottom]]:[[left,pos],[right,pos]];
      stroke(ctx,segment,g.color,1.5,[5,4]);paths.push(segment);
      ctx.font="600 11px system-ui";
      const width=ctx.measureText(g.label).width+8,height=16;
      const options=vertical?[[pos+4,top+4],[pos-width-4,top+4],[pos+4,bottom-height-4],[pos-width-4,bottom-height-4]]:
        [[right-width-3,pos-height-3],[right-width-3,pos+3],[left+3,pos-height-3],[left+3,pos+3]];
      const candidates=options.map(([a,b])=>{
        const x=Math.max(left,Math.min(right-width,a)),y=Math.max(top,Math.min(bottom-height,b));
        const hits=paths.filter(path=>crossesLabel(path,x,y,width,height)).length+
          guideLabels.filter(label=>x<label.x+label.width&&x+width>label.x&&y<label.y+height&&y+height>label.y).length;
        return {x,y,hits};
      });
      const {x,y}=candidates.reduce((preferred,candidate)=>candidate.hits<preferred.hits?candidate:preferred);
      guideLabels.push({x,y,width});
      ctx.fillStyle=color("paper");ctx.fillRect(x,y,width,height);
      text(ctx,x+4,y+12,g.label,g.color,"left","600 11px system-ui");
    }
    for(const originalPoint of d.markers||[]){
      let pt=originalPoint;
      if(unitCircle && canvas===primary && pt.role==="point" && (pt.x===0||pt.y===0))
        pt={...pt,label:pt.label+" · "+(pt.x===0?"sin θ":"cos θ")};
      const x=X(pt.x),y=Y(pt.y);if(!Number.isFinite(x+y)||x<left-1||x>right+1||y<top-1||y>bottom+1)continue;
      const handle=!!(pt.dragX||pt.dragY||pt.dragAngle);
      if(unitCircle&&canvas===primary&&pt.role?.endsWith("-foot")){
        const P=d.markers[0];
        // Do not paint over P or pile two foot labels onto the origin at an axial angle.
        // Their signed coordinates remain available in the matching colored readings.
        if(Math.hypot(X(P.x)-x,Y(P.y)-y)<14 || Math.hypot(X(0)-x,Y(0)-y)<11)continue;
      }
      const r=handle?5.5:pt.pointTitle?5.1:4.3;
      markers.push({x,y,pt,handle,r});
    }
    if(unitCircle&&canvas===secondary&&markers.length===2 && Math.hypot(markers[1].x-markers[0].x,markers[1].y-markers[0].y)<8) {
      markers[0].r=6.8;markers[1].r=3.2;
    }
    ctx.restore();
    markPoints(ctx,markers,{left,right,top:2,bottom:bottom+3},paths);
    const handles=markers.filter(m=>m.handle);
    ctx.font="11px system-ui";
    const waveAxis=unitCircle&&canvas===secondary;
    const tickRight=d.xlabel&&!waveAxis ? right-ctx.measureText(d.xlabel).width-7 : w-3;
    if (d.columns) {
      const width=Math.min(...d.slots.slice(1).map((v,i)=>(v-d.slots[i])*sx));
      ctx.fillStyle=color("dim");ctx.textAlign="center";ctx.font="500 12px system-ui";
      for(const {x,label} of d.columns){
        if(X(x)<left||X(x)>right)continue;
        const cap=Math.min(width*.9,X(x)*2-5,2*(w-X(x))-5);
        ctx.fillText(label,X(x),hh-10,Math.max(cap,1));
      }
    }
    let lastTick=waveAxis?left-30:left-12;
    if(!d.columns)for(let i=Math.ceil(x0/tx);i<=Math.floor(x1/tx);i++){
      let label=d.inset?String(Number((i*tx).toPrecision(12))):h.format(i*tx);
      if(piDen&&i){
        const n=BigInt(Math.abs(i)*(piDen<1?1/piDen:1)),d=BigInt(Math.max(1,piDen));
        const [p,q]=h.reduced(n,d).split("/");
        label=(i<0?"−":"")+(p==="1"?"":p)+"π"+(q==="1"?"":"/"+q);
      }
      const half=ctx.measureText(label).width/2;
      const x=Math.min(X(i*tx),w-half-3);
      if(x-half<lastTick+4 || x+half>tickRight)continue;
      text(ctx,x,hh-6,label,"dim","center","11px system-ui");
      lastTick=x+half;
    }
    ctx.textAlign="right";ctx.fillStyle=color("dim");
    for(let i=Math.ceil(y0/ty);i<=Math.floor(y1/ty);i++) {
      const value=i*ty;
      let label=h.format(value);
      if(ctx.measureText(label).width>left-8 && value) {
        const compact=value.toExponential(1).replace(/(?:\.0)?e\+?/,"e");
        if(Number(compact)===value)label=compact;
      }
      ctx.fillText(label,left-5,Y(value)+3,left-7);
    }
    ctx.textAlign="left";
    if(d.xlabel)text(ctx,right,waveAxis?10:hh-6,d.xlabel,"dim","right");
    if(d.ylabel)text(ctx,left,top-6,d.ylabel,"dim","left","10px system-ui");
    if(canvas===secondary)secondaryPlot={x:value=>x0+(value-left)/sx,start:x0};
    if(canvas===primary)activePlot={handles,circle:unitCircle?{x:X(0),y:Y(0),radius:sx}:null,bounds:[x0,x1,y0,y1],sx,sy,
      world:(x,y)=>[x0+(x-left)/sx,y0+(bottom-y)/sy]};
  }
  function drawBars(d){
    const s=surface(primary);if(!s)return;
    const {w,hh,ctx}=s,l=36,r=w-12,b=hh-23,t=19,n=d.categories.length,dx=(r-l)/n;
    const max=Math.max(.01,...d.series.flatMap(v=>v.values)),step=tickSize(max*1.15,b-t);
    const top=Math.ceil(max/step)*step;
    for(let i=0;i<=Math.round(top/step);i++){
      const y=b-(b-t)*i*step/top;stroke(ctx,[[l,y],[r,y]],i===0?"dim":"grid");text(ctx,l-4,y+3,h.format(i*step),"dim","right","10px system-ui");
    }
    if(d.threshold<n){
      ctx.fillStyle="#95ebbf14";const start=l+Math.max(0,d.threshold)*dx;ctx.fillRect(start,t,r-start,b-t);
    }
    for(let i=0;i<n;i++){
      d.series.forEach((series,j)=>{const v=series.values[i],at=dx*.76/d.series.length,x=l+dx*(i+.12)+j*at,width=Math.max(1,at*.88);
        const y=b-v/top*(b-t);ctx.fillStyle=color(series.color);ctx.fillRect(x,y,width,b-y);
      });
      if(n<=14||i%Math.ceil(n/12)===0)text(ctx,l+dx*(i+.5),hh-7,d.categories[i],"dim","center");
    }
    text(ctx,l+2,13,d.axisTitle||"概率","dim");text(ctx,r-2,13,d.note||"着色范围 · 达到阈值","mint","right");
  }
  function drawTiles(d){
    const s=surface(primary);if(!s)return;
    const {ctx,w,hh}=s,pad=12,gap=5,cols=Math.min(d.n,Math.max(4,Math.floor((w-pad*2)/42)));
    const rows=Math.ceil(d.n/cols),size=Math.min(47,(w-2*pad-gap*(cols-1))/cols,(hh-44-gap*(rows-1))/rows);
    const startX=(w-(cols*(size+gap)-gap))/2,startY=(hh-(rows*(size+gap)-gap))/2;
    const colors=["mint","amber","blue","rose","dim","mint"];
    for(let i=1;i<=d.n;i++){
      const j=i-1,x=startX+(j%cols)*(size+gap),y=startY+Math.floor(j/cols)*(size+gap);
      const gi=d.groups.findIndex(g=>g.includes(i)),group=groupReveal===null||gi<groupReveal?gi:-1,removed=d.removed.includes(i);
      const c=removed?"rose":group>=0?colors[group%colors.length]:"dim";
      ctx.fillStyle=color(c)+(removed?"33":"1e");ctx.fillRect(x,y,size,size);ctx.strokeStyle=color(c)+"a0";ctx.strokeRect(x+.5,y+.5,size-1,size-1);
      text(ctx,x+size*.5,y+size*.55,i,c,"center","600 16px Georgia");
      if(removed)stroke(ctx,[[x+5,y+size-5],[x+size-5,y+4]],c,1.7);
      else if(group>=0)text(ctx,x+size*.5,y+size*.86,"组 "+(group+1),c,"center","9px system-ui");
    }
  }
  // This road uses the solver's distance, phase and time. Scrubbing the road uses
  // its inverse distance law, so it controls the same observation point as the graph.
  let road=null;
  if(config.type==="stopping_distance"){
    const panel=document.createElement("section"),status=document.createElement("output"),canvas=document.createElement("canvas");
    panel.setAttribute("aria-label","停车过程");panel.style.cssText="margin:4px 12px 0;padding:8px 10px 5px;background:var(--wash);border:1px solid var(--line);border-radius:10px";
    status.style.cssText="display:block;font-size:12px;color:var(--ink);font-variant-numeric:tabular-nums";
    canvas.id="driving-road";canvas.tabIndex=0;canvas.setAttribute("role","slider");canvas.setAttribute("aria-label","拖动汽车回看停车过程");
    canvas.setAttribute("aria-valuemin","0");canvas.setAttribute("aria-orientation","horizontal");
    canvas.style.cssText="display:block;width:100%;height:96px;touch-action:none;cursor:ew-resize";
    panel.append(status,canvas);get("plots").before(panel);road={panel,status,canvas};
    const scrub=e=>{
      if(!current?.diagram.drive)return;
      const {total}=current.diagram.drive,r=canvas.getBoundingClientRect();
      const ratio=Math.min(1,Math.max(0,(e.clientX-r.left-27)/Math.max(1,r.width-54)));
      stopPlayback();set("time",model.timeAtDistance(p,total*ratio));schedule(true);
    };
    canvas.onpointerdown=e=>{canvas.setPointerCapture(e.pointerId);scrub(e);};
    canvas.onpointermove=e=>{if(canvas.hasPointerCapture(e.pointerId))scrub(e);};
    canvas.onkeydown=e=>{
      const d=current?.diagram.drive;if(!d||!["Home","End","ArrowLeft","ArrowRight"].includes(e.key))return;
      e.preventDefault();stopPlayback();
      const at=e.key==="Home"?0:e.key==="End"?d.end:p.time+(e.key==="ArrowLeft"?-1:1)*d.end/50;
      set("time",Math.max(0,Math.min(d.end,at)));schedule(true);
    };
  }
  function drawRoad(d) {
    if(!road || !d)return;
    const sheet=surface(road.canvas);if(!sheet)return;
    const {ctx,w}=sheet,left=27,right=w-27;
    const position=x=>left+(right-left)*(d.total?x/d.total:0);
    const boundary=position(d.reactionDistance),x=position(d.distance);
    const display=d.phase+"　"+displayReading(d.time)+" s　·　"+displayReading(d.distance)+" m　·　"+displayReading(d.speed)+" m/s";
    road.status.textContent=display;road.canvas.setAttribute("aria-valuemax",String(d.end));
    road.canvas.setAttribute("aria-valuenow",String(Math.min(d.time,d.end)));
    road.canvas.setAttribute("aria-valuetext",display);
    ctx.lineCap="round";
    const path=(a,strokeColor,fillColor,width=1)=>{
      ctx.beginPath();a.forEach(([px,py],i)=>i?ctx.lineTo(px,py):ctx.moveTo(px,py));
      if(fillColor){ctx.closePath();ctx.fillStyle=fillColor;ctx.fill();}
      if(strokeColor){ctx.strokeStyle=strokeColor;ctx.lineWidth=width;ctx.stroke();}
    };
    const label=(s,xx,y,align,ink)=>{ctx.font="11px system-ui";ctx.textAlign=align;ctx.fillStyle=color(ink);ctx.fillText(s,xx,y);};
    ctx.fillStyle=color("grid");ctx.fillRect(0,44,w,18);
    path([[0,44],[w,44]],color("dim"),null,1.3);
    ctx.setLineDash([9,10]);path([[0,55],[w,55]],color("paper"),null,1.5);ctx.setLineDash([]);
    if(d.reactionDistance>0)path([[left,69],[boundary,69]],color("blue"),null,4);
    if(d.brakingDistance>0)path([[boundary,69],[right,69]],color("rose"),null,4);
    for(const pos of [left,boundary,right])path([[pos,63],[pos,75]],color("dim"),null,1);
    label("起点",left,89,"left","dim");label("停车点",right,89,"right","dim");
    if(boundary-left>52 && right-boundary>49)label("开始制动",boundary,89,"center","rose");
    if(boundary>left+5 && boundary<right-5){ctx.setLineDash([2,3]);path([[boundary,40],[boundary,65]],color("rose"),null);ctx.setLineDash([]);}
    path([[right,22],[right,43]],color("dim"),null,1.5);
    path([[right,21],[right+10,23],[right+8,29],[right,27]],null,color("rose"));
    const distanceTag=h.format(Number(d.distance.toFixed(2)))+" m";
    label(distanceTag,Math.min(right-3,Math.max(left+3,x)),13,"center","mint");
    ctx.save();ctx.translate(x,44);ctx.scale(1.16,1.16);ctx.translate(0,-44);
    path([[-21,38],[-19,31],[-12,29],[-6,23],[6,23],[13,29],[20,31],[22,36],[20,39],[-20,39]],color("ink"),color("mint"),1.2);
    path([[-9,29],[-5,25],[0,25],[0,29]],null,color("paper"));
    path([[2,29],[2,25],[6,25],[11,29]],null,color("paper"));
    path([[-16,34],[-2,34],[12,32]],color("paper")+"88",null,1);
    path([[17,33],[21,33]],color("amber"),null,2.5);
    if(d.phase==="制动阶段")path([[-20,33],[-17,33]],color("rose"),null,3);
    for(const wheel of [-13,13]){ctx.beginPath();ctx.arc(wheel,39,4.6,0,2*Math.PI);ctx.fillStyle=color("ink");ctx.fill();
      ctx.beginPath();ctx.arc(wheel,39,1.9,0,2*Math.PI);ctx.fillStyle=color("paper");ctx.fill();}
    ctx.restore();
    if(d.total>0){path([[x,56],[x-3,60],[x+3,60]],null,color("mint"));}
  }
  let signTable,signLayout="";
  if(config.type==="polynomial_monotonicity"){
    signTable=document.createElement("nav");signTable.className="sign-table";signTable.setAttribute("aria-label","导数符号表，选择区间或驻点");
    get("plots").before(signTable);
  }
  const areaTime=config.type==="velocity_integral";
  if(signTable||areaTime){
    const linkedKey=areaTime?"time":"probe";
    secondary.tabIndex=0;secondary.classList.add("derivative-plot");
    secondary.setAttribute("aria-label",areaTime?"位移和路程图，拖动或用方向键移动观察时刻":"导函数图，拖动或用左右键移动切点");
    const scrub=e=>{
      if(!secondaryPlot||!current)return;
      stopPlayback();set(linkedKey,secondaryPlot.x(e.clientX-secondary.getBoundingClientRect().left));schedule(true);
    };
    secondary.onpointerdown=e=>{secondary.setPointerCapture(e.pointerId);scrub(e);};
    secondary.onpointermove=e=>{if(secondary.hasPointerCapture(e.pointerId))scrub(e);};
    secondary.onkeydown=e=>{
      if(!["ArrowLeft","ArrowRight","Home","End"].includes(e.key)||!activePlot)return;
      e.preventDefault();stopPlayback();
      const [lo,hi]=activePlot.bounds;
      const at=e.key==="Home"?lo:e.key==="End"?hi:p[linkedKey]+(e.key==="ArrowLeft"?-1:1)*(hi-lo)/60;
      set(linkedKey,at);schedule(true);
    };
  }
  if(unitCircle){
    primary.setAttribute("aria-label","单位圆。拖动圆周设置角度，左右方向键旋转一度。");
    secondary.tabIndex=0;secondary.classList.add("plot-surface");
    secondary.setAttribute("aria-label","正弦与余弦曲线。水平拖动或按左右方向键改变角度。");
    let wavePointer,readX;
    const scrub=e=>{set("angle",readX(e.clientX-secondary.getBoundingClientRect().left));schedule(true);};
    secondary.onpointerdown=e=>{
      if(e.button!==0 || wavePointer!==undefined || !secondaryPlot)return;
      stopPlayback();wavePointer=e.pointerId;readX=secondaryPlot.x;pinnedWaveStart=secondaryPlot.start;
      secondary.setPointerCapture(e.pointerId);scrub(e);
    };
    secondary.onpointermove=e=>{if(e.pointerId===wavePointer)scrub(e);};
    secondary.onpointerup=secondary.onpointercancel=secondary.onlostpointercapture=()=>{
      wavePointer=undefined;pinnedWaveStart=null;schedule(true);
    };
    secondary.onkeydown=e=>{
      if(e.key!=="ArrowLeft"&&e.key!=="ArrowRight")return;
      e.preventDefault();stopPlayback();set("angle",p.angle+(e.key==="ArrowLeft"?-1:1)*(e.shiftKey?15:1));schedule(true);
    };
  }
  function updateSigns(chips){
    if(!signTable)return;
    const signature=chips.map(c=>c.text+"@"+c.probe).join("|");
    if(signature!==signLayout){
      signLayout=signature;
      signTable.replaceChildren(...chips.map(item=>{
        const btn=document.createElement("button");btn.type="button";btn.textContent=item.text;
        btn.dataset.sign=item.sign===undefined?"root":item.sign>0?"increase":item.sign<0?"decrease":"constant";
        btn.onclick=()=>{stopPlayback();set("probe",item.probe);schedule(true);};
        return btn;
      }));
    }
    [...signTable.children].forEach((b,i)=>b.setAttribute("aria-pressed",String(chips[i].selected)));
  }
  function displayInspection() {
    if(!current?.diagram.ordinate)return;
    const row=[current.diagram,current.secondary].flatMap(d=>
      (d?.markers??[]).filter(pt=>pt.x===inspected).map(pt=>pt.pointTitle+"  "+pt.pointValue));
    get("problem").textContent=row.join("　·　");
  }
  function inspectSample(x) {
    if(x===inspected)return;
    inspected=x;
    displayInspection();
    schedule();
  }
  for(const panel of [primary,secondary]) {
    panel.addEventListener("pointermove",e=>{
      if(!current?.diagram.ordinate || !activePlot || pointers.size)return;
      const at=e.clientX-panel.getBoundingClientRect().left;
      const position=panel===secondary ? secondaryPlot?.x(at) : activePlot.world(at,0)[0];
      if(!Number.isFinite(position)) return;
      const slots=current.diagram.slots;
      inspectSample(slots.reduce((a,b)=>Math.abs(position-a)<=Math.abs(position-b)?a:b));
    });
    panel.addEventListener("pointerleave",()=>inspectSample(null));
  }
  primary.addEventListener("keydown",e=>{
    const slots=current?.diagram.slots;
    if (!slots || e.altKey || e.metaKey || e.ctrlKey) return;
    const i=slots.indexOf(inspected);
    if(e.key==="Escape") inspectSample(null);
    else if (["ArrowLeft","ArrowRight"].includes(e.key)) {
      e.preventDefault(); e.stopImmediatePropagation();
      const delta=e.key==="ArrowRight"?1:-1;
      inspectSample(slots[i<0 ? delta===1 ? 0 : slots.length-1 : (i+delta+slots.length)%slots.length]);
    }
  }, true);
  primary.addEventListener("blur",()=>inspectSample(null));
  let solutionKey;
  function draw(){
    animation=0;const transmit=shouldSend;shouldSend=false;
    const pixels=Math.max(300,primary.clientWidth);
    const key=JSON.stringify([p,focus,pinnedWaveStart,waveCenter,pixels,document.documentElement.dataset.theme,...(signTable||areaTime?[camera.scale,camera.x]:[])]);
    // Panning and wheel zoom only change the camera, not the solution or the controls.
    if(current && key===solutionKey && current.diagram.kind==="plot"){
      drawPlot(primary,current.diagram);
      if(road)drawRoad(current.diagram.drive);
      if(current.secondary)drawPlot(secondary,current.secondary);
      displayInspection();
      get("scale").textContent=Math.round(camera.scale*100)+"%";
      if(transmit)report();
      return;
    }
    try{
      current=model.solve(h.readParams(model.fields,p),config.inputs,{focus,pixels,viewport:camera,waveStart:pinnedWaveStart,waveCenter});
      solutionKey=key;
      if(constrained)for(const k of controls.keys())updateControl(k);
    }catch(e){
      current=null;activePlot=null;secondaryPlot=null;stopPlayback();
      if(signTable){signTable.replaceChildren();signLayout="";}
      if(road)road.panel.hidden=true;
      surface(primary);surface(secondary);
      for(const id of ["metrics","basis","legend","formula"])get(id).replaceChildren();
      get("secondary-panel").hidden=true;get("zoom").hidden=true;animate.hidden=true;
      get("problem").textContent=e.message;get("problem").classList.add("error");
      if(transmit)parent.postMessage({type:"learning:config",valid:false},"*");return;
    }
    const d=current.diagram;activePlot=null;
    if(road){
      road.panel.hidden=false;drawRoad(d.drive);
      updateControl("time");
    }
    if(config.type==="parabola_line")updateControl("b");
    if(signTable){updateControl("probe");updateSigns(d.signChips);}
    for(const [key,{row}] of controls)row.hidden=current.controls?!current.controls.includes(key):false;
    if(sampleModel&&!sampleChart)controls.get("bins").row.hidden=true;
    get("secondary-panel").hidden=!current.secondary;
    get("secondary-label").textContent=current.secondary?.caption??"";
    get("plots").classList.toggle("pair",!!current.secondary);
    if(config.type==="constructed_plot"){
      primary.setAttribute("aria-label",d.detail?"振幅总览，拖动竖条或按左右方向键查看局部波形":"数学交互图，拖动平移，滚动缩放");
      primary.style.cursor=d.detail?"ew-resize":"";
    }
    if(d.kind==="statistics"){
      primary.style.minHeight=sampleChart.minHeight(d.frame,primary.clientWidth)+"px";
      const s=surface(primary);
      if(s)sampleChart.paint(s.ctx,s.w,s.hh,d.frame,get("theme").value==="ink");
    }else if(d.kind==="plot" && !d.ruler)drawPlot(primary,d);else if(d.kind==="bars")drawBars(d);
    else if(d.kind==="cuboid")foldHit=model.paint(primary,d,foldYaw,foldPitch,camera.scale,get("theme").value==="ink");else if(!d.ruler)drawTiles(d);
    if(current.secondary)drawPlot(secondary,current.secondary);
    get("plots").classList.toggle("samples",!!d.ordinate);
    get("formula").textContent=d.ordinate?"移到数据点上对照读数，也可以按左右方向键。":current.formula;
    get("problem").textContent=current.summary;
    // Coordinates and computed values remain in the submitted evidence.
    // Avoid showing the same values above their reading cards a second time.
    if(config.type==="constructed_plot" && current.coordinates?.length &&
       current.summary.startsWith(current.coordinates[0])) {
      current.details=[current.coordinates.join("　"),...current.details];
      get("problem").textContent="";
    }
    get("problem").classList.remove("error");
    if(d.ruler)drawPlot(primary,d);
    displayInspection();
    const mainReading={faces:["routeLength"],unfold:["turn","fromCreaseStart"],compare:["routeLength","shortest"],direction:["velocity","timeNow"],displacement:["displacement","finalDisplacement"],slope:["derivative","tangentIntercept"],signs:["derivative","xNow"],extrema:["extremumCount","functionValue"],signed:["positive","negative"],rectangles:["riemann","error"],secant:["interval","secant"],
      tangent:["leftRate","rightRate","derivative"],foci:["c"],radii:["r1","r2"],sum:["sum","twiceA"],
      delta:["delta"],tangency:["critical","slopeMagnitude"],count:["count","delta"],reaction:["reactionDistance"],braking:["brakingDistance"],
      distance:areaTime?["distance","totalDistance"]:["total","stopTime"],rotation:["radians","completeTurns"],projection:["cosine","sine"],
      wave:["remainderDegrees"],period:["period","referencePeriod"],shift:["phaseRadians","relativeShiftPi"],
      probe:["functionValue","referenceValue","valueDifference"],pole:["verticalAsymptote","sideGap"],limit:["leftValue","rightValue","sideGap","functionValue"],
      asymptote:["level","functionValue"]}[focus]??[];
    const metrics=current.readings.map(r=>{
      const div=document.createElement("div"),small=document.createElement("small"),b=document.createElement("b");
      div.dataset.reading=r.key;
      if(mainReading.includes(r.key))div.dataset.featured="";
      small.textContent=r.label;
      const suffix=r.unit?" "+r.unit:"";
      b.textContent=displayReading(r.value)+suffix;
      if(Number.isFinite(r.value))b.title=String(r.value)+suffix;
      div.append(small,b);
      const parts=current.parts;
      if(parts?.includes(r)){
        const bar=document.createElement("span"),share=100*r.value/(parts[0].value+parts[1].value);
        bar.className="share-bar";
        bar.style.setProperty("--part",share+"%");
        bar.style.setProperty("--tint",color(r===parts[0]?"mint":"blue"));
        div.append(bar);
      }
      return div;
    });
    get("metrics").replaceChildren(...metrics);get("basis").replaceChildren(...current.details.map(s=>{const e=document.createElement("p");e.textContent=s;return e;}));
    get("legend").replaceChildren(...current.legend.map(([c,label])=>{const t=document.createElement("span"),icon=document.createElement("i");icon.style.setProperty("--color",color(c));t.append(icon,document.createTextNode(label));return t;}));
    const plan=motionPlan();
    animate.hidden=!plan; if(plan&&!timeline)animate.textContent="▶ "+plan.label;
    get("zoom").hidden=!activePlot&&!cuboid;get("scale").textContent=Math.round(camera.scale*100)+"%";
    primary.classList.toggle("plot-surface",!!activePlot||cuboid);
    if(transmit)report();
  }
  function report(){
    const reads=current.readings.filter(r=>Number.isFinite(r.value));
    parent.postMessage({type:"learning:config",values:{...p},
      camera:{kind:"plot",...camera,focus,...(cuboid&&{foldYaw,foldPitch})},
      measurements:Object.fromEntries(reads.map(r=>[r.key,r.value]))},"*");
  }
  function schedule(send=false){shouldSend||=send;if(!animation)animation=requestAnimationFrame(draw);}
  function set(k,v){const f=model.fields[k];const [low,high]=constrained?model.relations.bounds(p,k):[f.min,f.max];v=Math.max(low,Math.min(high,f.integer?Math.round(v):v));p[k]=unitCircle||config.type==="polynomial_monotonicity"||config.type==="parabola_line"||(config.type==="stopping_distance"&&k==="time"&&v===p.reaction+p.v/p.decel)?v:Number(v.toPrecision(9));updateControl(k);}
  const local=e=>{const r=primary.getBoundingClientRect();return [e.clientX-r.left,e.clientY-r.top];};
  function adjustZoom(factor,x=primary.clientWidth/2,y=primary.clientHeight/2){
    if(!activePlot)return;
    const [a,b,c,d]=activePlot.bounds;
    const target=activePlot.world(x,y);
    const next=Math.min(40,Math.max(.18,camera.scale*factor));
    const weight=1-camera.scale/next;
    camera.x+=(target[0]-(a+b)/2)*weight;camera.y+=(target[1]-(c+d)/2)*weight;
    camera.scale=next;
    schedule(true);
  }
  function fit(){Object.assign(camera,{scale:1,x:0,y:0});schedule(true);}
  function pan(dx,dy){camera.x-=dx/activePlot.sx;camera.y+=dy/activePlot.sy;schedule(true);}
  const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
  function inspectWave(x) {
    const {step}=current.diagram.detail;
    const snap=step?Math.round(2*x/step)*step/2:x;
    waveCenter=Math.abs(snap-x)*activePlot.sx<=4?snap:x;
    schedule();
  }
  primary.onpointerdown=e=>{
    if(!activePlot||e.button!==0)return;
    stopPlayback();
    const at=local(e);
    pointers.set(e.pointerId,at);primary.setPointerCapture(e.pointerId);
    if(pointers.size===2)drag=null;
    if(pointers.size!==1)return;
    let best=15;
    let point=null;
    for(const candidate of activePlot.handles){
      const target=distance([candidate.x,candidate.y],at);
      const box=candidate.label;
      if(box && at[0]>=box.left && at[0]<=box.right && at[1]>=box.top && at[1]<=box.bottom){
        point={...candidate.pt,offsetX:at[0]-candidate.x,offsetY:at[1]-candidate.y};
        break;
      }
      if(target<best){point=candidate.pt;best=target;}
    }
    if(!point&&activePlot.circle){
      const center=activePlot.circle,nearRim=Math.abs(Math.hypot(at[0]-center.x,at[1]-center.y)-center.radius)<15;
      if(nearRim){
        point={dragAngle:"angle"};const [x,y]=activePlot.world(...at);
        const direction=Math.atan2(y,x)*180/Math.PI;
        set("angle",direction+360*Math.round((p.angle-direction)/360));schedule(true);
      }
    }
    if(!point&&current.diagram.detail&&!e.shiftKey){
      const x=activePlot.world(...at)[0],{start,end}=current.diagram.detail;
      if(camera.scale===1||(x>=start-8/activePlot.sx&&x<=end+8/activePlot.sx)){
        inspectWave(x);point={detail:true};
      }
    }
    drag=point;
  };
  primary.onpointermove=e=>{
    if(!activePlot||!pointers.has(e.pointerId))return;
    const before=pointers.get(e.pointerId),at=local(e);
    pointers.set(e.pointerId,at);
    if(pointers.size===2){
      const other=[...pointers.entries()].find(([id])=>id!==e.pointerId)[1];
      const previous=distance(before,other);
      if(previous>4)adjustZoom(distance(at,other)/previous,(at[0]+other[0])/2,(at[1]+other[1])/2);
      return;
    }
    if(pointers.size!==1)return;
    if(!drag){pan(at[0]-before[0],at[1]-before[1]);return;}
    const [x,y]=activePlot.world(at[0]-(drag.offsetX??0),at[1]-(drag.offsetY??0));
    if(drag.detail){inspectWave(x);return;}
    if(drag.dragAngle){
      if(unitCircle&&Math.hypot(x*activePlot.sx,y*activePlot.sy)<10)return;
      const [rx,ry]=drag.radii??[1,1];
      let next=Math.atan2(y/ry,x/rx)*180/Math.PI;
      if(drag.radii)next=(next+360)%360;
      else next+=Math.round((p[drag.dragAngle]-next)/360)*360;
      set(drag.dragAngle,next);
    }else{
      if(drag.dragX)set(drag.dragX,x-(drag.originX??0));
      if(drag.dragY)set(drag.dragY,(y-(drag.originY??0))/(drag.scaleY??1));
    }
    schedule(true);
  };
  function endPointer(e){pointers.delete(e.pointerId);drag=null;}
  primary.onpointerup=endPointer;primary.onpointercancel=endPointer;primary.onlostpointercapture=endPointer;
  primary.addEventListener("wheel",e=>{
    if(!activePlot)return;
    e.preventDefault();stopPlayback();
    const unit=e.deltaMode===1?16:e.deltaMode===2?primary.clientHeight:1;
    adjustZoom(Math.exp(Math.max(-220,Math.min(220,-e.deltaY*unit))*.004),...local(e));
  },{passive:false});
  primary.onkeydown=e=>{
    const arrows={ArrowLeft:[24,0],ArrowRight:[-24,0],ArrowUp:[0,24],ArrowDown:[0,-24]};
    if(!activePlot)return;
    if(current.diagram.detail&&["ArrowLeft","ArrowRight","Home","End"].includes(e.key)){
      const {lo,hi,start,end,center}=current.diagram.detail;
      waveCenter=e.key==="Home"?lo:e.key==="End"?hi:center+(e.key==="ArrowLeft"?-1:1)*(end-start)*(e.shiftKey?1:.25);
      schedule();
    }else if(unitCircle && ["ArrowLeft","ArrowRight"].includes(e.key)){
      set("angle",p.angle+(e.key==="ArrowRight"?1:-1)*(e.shiftKey?15:1));schedule(true);
    }else if(Object.hasOwn(arrows,e.key))pan(...arrows[e.key]);
    else if(e.key==="+"||e.key==="=")adjustZoom(1.3);
    else if(e.key==="-")adjustZoom(1/1.3);
    else if(e.key==="0")fit();
    else return;
    stopPlayback();e.preventDefault();
  };
  get("in").onclick=()=>adjustZoom(1.4);
  get("out").onclick=()=>adjustZoom(1/1.4);
  get("fit").onclick=fit;
  if(cuboid){
    primary.setAttribute("aria-label","长方体表面路径：横拖金色终点展开或折回，拖动空白处旋转");
    const resetView=()=>{foldYaw=0;foldPitch=0;camera.scale=1;schedule(true);};
    const zoomFold=delta=>{camera.scale=Math.max(.4,Math.min(3,camera.scale*delta));schedule(true);};
    get("in").onclick=()=>zoomFold(1.25);get("out").onclick=()=>zoomFold(.8);get("fit").onclick=resetView;
    primary.onpointerdown=e=>{
      if(e.button!==0||!foldHit)return;stopPlayback();primary.setPointerCapture(e.pointerId);
      const box=primary.getBoundingClientRect(),x=e.clientX-box.left,y=e.clientY-box.top;
      foldGesture={id:e.pointerId,x:e.clientX,y:e.clientY,start:p.unfold,yaw:foldYaw,pitch:foldPitch,
        handle:Math.hypot(x-foldHit.tip[0],y-foldHit.tip[1])<27,width:box.width};
    };
    primary.onpointermove=e=>{
      if(!foldGesture||foldGesture.id!==e.pointerId)return;
      const dx=e.clientX-foldGesture.x,dy=e.clientY-foldGesture.y;
      if(foldGesture.handle)set("unfold",Math.max(0,Math.min(100,foldGesture.start+100*dx/(foldGesture.width*.38))));
      else {foldYaw=foldGesture.yaw+dx*.012;foldPitch=Math.max(-1.2,Math.min(1.2,foldGesture.pitch+dy*.008));}
      schedule(true);
    };
    primary.onpointerup=primary.onpointercancel=primary.onlostpointercapture=()=>{foldGesture=null;};
    primary.onkeydown=e=>{
      if(e.key==="ArrowLeft"||e.key==="ArrowRight"){e.preventDefault();stopPlayback();set("unfold",p.unfold+(e.key==="ArrowLeft"?-5:5));schedule(true);}
      else if(e.key==="0")resetView();
    };
    primary.addEventListener("wheel",e=>{e.preventDefault();zoomFold(Math.exp(-Math.max(-150,Math.min(150,e.deltaY))*.003));},{passive:false});
  }
  addEventListener("huiyu:repaint",()=>schedule());
  function setTheme(value){
    get("theme").value=value==="ink"?"ink":"paper";
    document.documentElement.dataset.theme=get("theme").value;
    schedule();
  }
  get("theme").onchange=e=>{setTheme(e.target.value);parent.postMessage({type:"learning:appearance",theme:e.target.value},"*");};
  get("reset").onclick=()=>{stopPlayback();scaleProbe?.reset();inspected=null;waveCenter=null;focus=null;if(cuboid){foldYaw=0;foldPitch=0;camera.scale=1;}Object.assign(p,config.initial);for(const k of controls.keys())updateControl(k);fit();schedule(true);};
  addEventListener("message",e=>{
    if(e.source!==parent)return;
    const data=e.data;
    if(data?.type==="learning:init"){
      const v=data.values||{};
      const saved=data.camera;
      if(saved?.kind==="plot"&&[saved.x,saved.y,saved.scale].every(Number.isFinite)&&saved.scale>=.18&&saved.scale<=40){
        Object.assign(camera,{x:saved.x,y:saved.y,scale:saved.scale});
        if(cuboid&&Number.isFinite(saved.foldYaw)&&Number.isFinite(saved.foldPitch)){foldYaw=saved.foldYaw;foldPitch=saved.foldPitch;}
        focus=model.lessonTargets?.some(item=>item.action.key===saved.focus)?saved.focus:null;
      }
      for(const [k,f] of Object.entries(model.fields))if(Number.isFinite(v[k])&&v[k]>=f.min&&v[k]<=f.max&&(!f.integer||Number.isInteger(v[k]))){
        if(sampleChart&&k==="value"){p.value=v[k];updateControl(k);}
        else {set(k,v[k]);selectSample(k)}
      }
      setTheme(data.theme);schedule(true);
      return;
    }
    if(data?.type==="learning:pause-demo"){stopPlayback();return;}
    if(data?.type!=="learning:cue")return;
    const target=data.actions?.find(action=>action.kind==="plot");
    const allowed=model.lessonTargets?.some(item=>item.action.key===target?.key);
    stopPlayback();
    if(allowed||!data.actions?.length){
      focus=allowed?target.key:null;
      const animateCue=allowed&&(data.playing||data.automatic)&&!matchMedia("(prefers-reduced-motion: reduce)").matches;
      if(config.type==="polynomial_monotonicity"&&allowed&&current){
        if(focus==="extrema"&&current.exact.stationary.length)set("probe",current.exact.stationary.find(r=>r.kind!=="edge")?.x??current.exact.stationary[0].x);
        else if(focus==="slope")set("probe",config.initial.probe);
        else if(focus==="signs"&&animateCue)startMotion(motionPlan(),4200);
      }
      if(cuboid&&allowed){
        if(focus==="faces")set("unfold",0);
        if(focus==="unfold"){if(animateCue&&data.playing){set("unfold",0);startMotion(motionPlan(),3500);}else set("unfold",100);}
        if(focus==="compare"){set("unfold",100);set("route",0);}
      }
      if(areaTime&&allowed&&current){
        const [l,r]=config.inputs.interval;
        const turn=current.exact.events.find(e=>e.turn);
        set("time",focus==="direction"?(turn?.t??(l+r)/2):r);
        if(animateCue&&data.playing&&focus!=="distance")startMotion(motionPlan(),3600);
      }
      if(config.type==="parabola_line"&&config.inputs.variable==="m"&&focus==="tangency"&&current?.exact.criticalSlopeMagnitude!==null){
        const m=current?.exact.criticalSlopeMagnitude;
        if(Number.isFinite(m)&&m<=model.fields.m.max)set("m",m);
      }
      if(config.type==="stopping_distance" && allowed){
        const end=p.v===0?0:p.reaction+p.v/p.decel;
        const start=focus==="braking"&&end?p.reaction:0,stop=focus==="reaction"?Math.min(p.reaction,end):end;
        set("time",focus==="distance"?end:(start+stop)/2);
        if(animateCue&&focus!=="distance"&&stop>start)startMotion({key:"time",label:"回看阶段",from:start,to:stop},2300);
      }
      if(allowed && config.type==="constructed_plot" && config.inputs.translation) {
        const {x,y,first="horizontal"}=config.inputs.translation;
        const horizontal=focus==="horizontal", vertical=focus==="vertical";
        if(horizontal||vertical){
          const firstStage=focus===first;
          set("h",horizontal?x:firstStage?x:config.initial.h);
          set("k",vertical?y:firstStage?y:config.initial.k);
          const key=horizontal?"h":"k",from=horizontal?x:y;
          if(animateCue)startMotion({key,from,to:config.initial[key]},1800);
          else set(key,config.initial[key]);
        }else{set("h",config.initial.h);set("k",config.initial.k);}
      }
      if(animateCue&&(!areaTime||data.playing)&&["rectangles","tangent","strip","radii","count","distance","wave","probe"].includes(focus)){
        const plan=motionPlan();
        if(plan)startMotion(plan,focus==="radii"?6000:3300);
      }
      schedule(true);
    }
    parent.postMessage({type:"learning:cue-result",ticket:data.ticket,applied:!!allowed||!data.actions?.length},"*");
  });
  function motionPlan(){
    if(config.type==="polynomial_monotonicity"&&current){const [from,to]=current.exact.window;return {label:"扫过单调区间",key:"probe",from,to};}
    if(cuboid)return p.unfold>=100?{label:"折回立体",key:"unfold",from:100,to:0}:{label:"展开两面",key:"unfold",from:p.unfold,to:100};
    if(areaTime)return {label:"观察整个时段",key:"time",from:config.inputs.interval[0],to:config.inputs.interval[1]};
    if(config.type==="ellipse_foci")return {label:"沿椭圆移动",key:"angle",from:0,to:360};
    if(config.type==="stopping_distance")return p.v?{label:"回看全程",key:"time",from:0,to:p.reaction+p.v/p.decel}:null;
    if(config.type==="parabola_line" && p.a){
      const critical=-p.m*p.m/(4*p.a);
      if(config.inputs.variable==="m"){
        const threshold=2*Math.sqrt(Math.max(0,-p.a*p.b));
        if(threshold<model.fields.m.max){
          const edge=Math.min(model.fields.m.max,threshold+2);
          return {label:"转动直线",key:"m",from:-edge,to:edge,stops:[[0,-edge],[.18,-threshold],[.27,-threshold],[.5,0],[.73,threshold],[.82,threshold],[1,edge]]};
        }
      }else if(critical>=model.fields.b.min&&critical<=model.fields.b.max)return {label:"经过相切位置",key:"b",from:Math.max(model.fields.b.min,critical-1.5),mid:critical,to:Math.min(model.fields.b.max,critical+1.5)};
    }
    if(config.type==="calculus"){
      if(focus==="secant"||focus==="tangent"||focus==="strip"||!Object.hasOwn(p,"n")){
        const span=(model.fields.x0.max-model.fields.x0.min);
        const direction=p.x0+span*.1>model.fields.x0.max?-1:1;
        return {label:focus==="strip"?"收窄条带":"观察逼近",key:"h",from:direction*span*.18,to:direction*span*.004};
      }
      return {label:"细分矩形",key:"n",from:Math.min(p.n,6),to:Math.max(p.n,52)};
    }
    if(config.type==="constructed_plot" && config.inputs.translation)
      return {label:"演示平移",origin:config.inputs.translation,from:0,to:1};
    if(config.type==="quadratic"&&p.a!==0){
      const critical=p.level+p.b*p.b/(4*p.a),span=Math.max(.5,Math.min(4,Math.abs(p.a)*1.5));
      if(critical-span>=model.fields.c.min&&critical+span<=model.fields.c.max)return {label:"看零点合并",key:"c",mid:critical,from:critical-span,to:critical+span};
    }
    if(config.type==="log_ratio")return {label:"移动切点",key:"probe",from:.035*p.width,to:.965*p.width};
    if(config.type==="reciprocal"||config.type==="piecewise_linear")return {label:"移动探针",key:"probe",from:current.diagram.bounds[0],to:current.diagram.bounds[1]};
    if(config.type==="sine_wave"&&p.omega)return {label:"扫过一周期",key:"probe",from:0,to:Math.min(100,2*Math.PI/Math.abs(p.omega))};
    if(unitCircle){
      const {min,max}=model.fields.angle;
      const direction=p.angle<0?-1:1;
      const candidate=p.angle+direction*360;
      const to=candidate>=min&&candidate<=max?candidate:p.angle-direction*360;
      return {label:"转动一周",key:"angle",from:p.angle,to};
    }
    if(config.type==="vector_complex")return {label:"转动一周",key:"angle",from:0,to:360};
    if(config.type==="triangle_construction")return {label:"揭示辅助线",key:"stage",from:0,to:2};
    if(config.type==="card_match"||config.type==="urn_sample")return {label:"逐次抽样",key:"trials",from:1,to:Math.max(100,config.initial.trials)};
    if(config.type==="ap_partition"&&current.diagram.groups.length)return {label:"逐组揭示",from:0,to:current.diagram.groups.length};
    return null;
  }
  function stopPlayback(){
    if(timeline)cancelAnimationFrame(timeline.frame);timeline=null;groupReveal=null;
    animate.setAttribute("aria-pressed","false");if(current)animate.textContent="▶ "+(motionPlan()?.label||"演示");
  }
  function startMotion(plan,duration=5000){
    if(!plan)return;
    animate.textContent="Ⅱ 暂停";animate.setAttribute("aria-pressed","true");
    timeline={start:performance.now(),last:-Infinity,lastReport:-Infinity,frame:0};
    const tick=now=>{
      if(!timeline)return;
      const part=Math.min(1,(now-timeline.start)/duration);
      if(now-timeline.last>=(plan.origin||config.type==="stopping_distance"?22:64)||part===1){
        timeline.last=now;
        let v=plan.from+(plan.to-plan.from)*part;
        if(plan.mid!==undefined) v=part<.42?plan.from+(plan.mid-plan.from)*part/.42:part>.58?plan.mid+(plan.to-plan.mid)*(part-.58)/.42:plan.mid;
        if(plan.stops){
          const i=Math.max(1,plan.stops.findIndex(s=>s[0]>=part)),[t0,lo]=plan.stops[i-1],[t1,hi]=plan.stops[i];
          v=lo+(hi-lo)*(part-t0)/(t1-t0);
        }
        if(plan.origin){
          const {x,y}=plan.origin;
          const ease=t=>t*t*(3-2*t);
          const both=x!==config.initial.h&&y!==config.initial.k;
          const first=ease(both?Math.min(1,v/.47):v),second=ease(both?Math.max(0,(v-.53)/.47):v);
          const [dx,dy]=plan.origin.first==="vertical"?[second,first]:[first,second];
          set("h",x+(config.initial.h-x)*dx);set("k",y+(config.initial.k-y)*dy);
        } else if(plan.key)set(plan.key,v);else groupReveal=Math.round(v);
        const reportRoad=config.type==="stopping_distance"&&now-timeline.lastReport>160;
        if(reportRoad)timeline.lastReport=now;
        schedule(config.type==="calculus"||reportRoad||part===1);
      }
      if(part>=1){stopPlayback();schedule(true);}else timeline.frame=requestAnimationFrame(tick);
    };
    timeline.frame=requestAnimationFrame(tick);
  }
  animate.onclick=()=>{
    if(timeline){stopPlayback();schedule(true);return;}
    startMotion(motionPlan());
  };
  document.addEventListener("visibilitychange",()=>{if(document.hidden&&timeline){stopPlayback();schedule(true);}});
  new ResizeObserver(()=>schedule()).observe(get("plots"));draw();
}
