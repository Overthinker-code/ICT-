// Project a helix onto the axis of a spring. Each turn advances by the same
// pitch. The two short straight sections end exactly at the attachment points.
export function springWire(x,y,length,radius=7,turns=9) {
  if(length<10)return "M"+x+" "+y+"h"+length;
  const lead=Math.min(5,length/9),pitch=(length-2*lead)/turns;
  const a=Math.max(1.8,pitch*.30),q=pitch/4,k=.552285;
  const trace=[[0,0,0,-radius],[a,-radius,a,0],[2*a,0,0,radius],[a,radius,-a,0],[0,0,0,-radius]];
  const coords=(...xy)=>xy.map(v=>Number(v.toFixed(4))).join(" ");
  let turn="";
  for(let i=0;i<4;i++){
    const [u,v,du,dv]=trace[i],[nx,ny,dx,dy]=trace[i+1];
    turn+="c"+coords(q/3+k*du,k*dv,nx-u+2*q/3-k*dx,ny-v-k*dy,nx-u+q,ny-v);
  }
  return "M"+x+" "+y+"h"+lead+turn.repeat(turns)+"H"+(x+length);
}

// Embedded in the offline document. Reuse the SVG nodes when only simulation time changes.
export function instrument(svg) {
  const colors={ink:'#24332e',muted:'#546961',rail:'#82988f',green:'#12745f',gold:'#a7561b',cyan:'#216a96',dark:'#ffffff'};
  const NS='http://www.w3.org/2000/svg';
  let last='',group=null;
  const all=new Map();
  function make(tag,attrs={},text=''){
    const el=document.createElementNS(NS,tag);
    for(const [k,v] of Object.entries(attrs))el.setAttribute(k,v);
    if(text)el.textContent=text;group.append(el);return el;
  }
  function hold(key,tag,attrs={}){const el=make(tag,attrs);all.set(key,el);return el}
  function set(key,attrs,text){
    const node=all.get(key);
    for(const [k,v] of Object.entries(attrs||{}))node.setAttribute(k,v);
    if(text!==undefined)node.textContent=text;
  }
  function txt(x,y,s,col=colors.muted,size=12){return make('text',{x,y,fill:col,'font-size':size},s)}
  function path(d,stroke,width=1,dash){return make('path',{d,fill:'none',stroke,'stroke-width':width,...(dash?{'stroke-dasharray':dash}:{})})}
  function setup(kind,construction){
    if(last===kind&&svg.children[0]===group)return;
    last=kind;all.clear();svg.replaceChildren();group=document.createElementNS(NS,'g');svg.append(group);
    const defs=make('defs');
    defs.innerHTML='<linearGradient id="stage-light" x2="0" y2="1"><stop stop-color="#ffffff"/><stop offset="1" stop-color="#f7faf9"/></linearGradient><pattern id="stage-grid" width="16" height="16" patternUnits="userSpaceOnUse"><path d="M16 0H0V16" fill="none" stroke="#71978b" stroke-opacity=".11" stroke-width=".65"/></pattern>';
    make('rect',{x:0,y:0,width:376,height:215,fill:'url(#stage-light)',rx:6});
    make('rect',{x:0,y:0,width:376,height:215,fill:'url(#stage-grid)',rx:6});
    construction();
  }
  const read=n=>Number.isFinite(n)?String(Number(n.toFixed(2))):'—';
  const clamp=(x,l,r)=>Math.min(r,Math.max(l,x));
  const arrow=(x,y,length)=>length===0?'':('M'+x+' '+y+'h'+length+'m'+(-Math.sign(length)*6)+' -3l'+(Math.sign(length)*6)+' 3l'+(-Math.sign(length)*6)+' 3');
  const tabletopTransform=[.87,-.095,.287,.68,4,58];
  function rail(type,s,params,solution,t,tabletop=false){
    const normalized=type==='induction_same_landing',L=normalized?solution.observables.railDistance:params.length;
    const sign=normalized?params.fieldSign:Math.sign(params.field), approach=normalized ? 0.22*L:1.2*Math.max(params.vq,.01);
    const map=x=>30+310*clamp((x+approach)/(L+approach),0,1);
    setup('rail'+sign+':'+normalized+':'+map(0)+':'+tabletop,()=>{
      const materials=make('defs');
      materials.innerHTML=`
        <radialGradient id="bench-light" cx=".28" cy=".22" r=".76">
          <stop stop-color="#f0f5f3"/><stop offset=".48" stop-color="#dce7e3"/><stop offset="1" stop-color="#c2d2cb"/>
        </radialGradient>
        <linearGradient id="bench-edge" x2=".25" y2="1">
          <stop stop-color="#deebe6"/><stop offset=".63" stop-color="#baccc5"/><stop offset="1" stop-color="#8ca49d"/>
        </linearGradient>
        <linearGradient id="aluminum" x2="0" y2="1">
          <stop stop-color="#69888c"/><stop offset=".22" stop-color="#e0e7dd"/><stop offset=".41" stop-color="#93acb2"/>
          <stop offset=".73" stop-color="#3f5966"/><stop offset="1" stop-color="#73959e"/>
        </linearGradient>
        <linearGradient id="rod-steel">
          <stop stop-color="#628d9c"/><stop offset=".35" stop-color="#bfdeeb"/><stop offset=".5" stop-color="#ecfafb"/><stop offset="1" stop-color="#527986"/>
        </linearGradient>
        <linearGradient id="rod-insulator">
          <stop stop-color="#774120"/><stop offset=".34" stop-color="#c98c54"/><stop offset=".65" stop-color="#edbb74"/><stop offset="1" stop-color="#9e5c33"/>
        </linearGradient>
        <pattern id="bench-grain" width="5" height="3" patternUnits="userSpaceOnUse">
          <path d="M0 1.5h5" fill="none" stroke="#d0e9df" stroke-opacity=".18" stroke-width=".35"/>
        </pattern>`;
      txt(15,22,tabletop?'桌面斜视 · U 形导轨':'U 形导轨',colors.ink,14);
      const fieldName=sign>0?'⊙  B 朝纸面外':sign<0?'⊗  B 朝纸面内':'B = 0';
      if(normalized) {
        make('rect',{x:253,y:8,width:108,height:21,rx:6,fill:'#48807832',stroke:'#7cb59f55','data-field-toggle':''});
        txt(261,22,fieldName,colors.green,11).setAttribute('data-field-toggle','');
      } else txt(222,22,fieldName,colors.green,12);
      const viewport=group;
      if(tabletop) {
        group=make('g',{transform:'matrix('+tabletopTransform.join(' ')+')'});
        make('rect',{x:8,y:43,width:349,height:117,rx:9,fill:'#253c291c',transform:'translate(0 12)'});
        make('rect',{x:10,y:43,width:345,height:116,rx:8,fill:'#c8d6d1',transform:'translate(0 8)'});
        make('path',{d:'M12 145H353V157Q353 163 346 163H19Q12 163 12 157Z',fill:'url(#bench-edge)',stroke:'#a4b7af'});
        make('rect',{x:12,y:36,width:341,height:119,rx:7,fill:'url(#bench-light)',stroke:'#8dadad','stroke-width':1.05});
        make('rect',{x:13,y:37,width:339,height:117,rx:6,fill:'url(#bench-grain)'});
        path('M18 38H345M18 153H345','#ccddd582',.8);
      }
      const fieldStart=normalized?30:map(0);
      make('rect',{x:19,y:46,width:330,height:107,rx:8,fill:'#e4edea80'});
      make('rect',{x:fieldStart,y:56,width:340-fieldStart,height:81,fill:tabletop?'#d8eae5':'#d5e9e0'});
      if(sign)for(let x=fieldStart+10;x<338;x+=21)for(let y=68;y<135;y+=20)txt(x,y,sign>0?'⊙':'×','#426d63',9);
      make('rect',{x:21,y:51,width:325,height:11,rx:3,fill:'#778d85'});
      make('rect',{x:21,y:139,width:325,height:11,rx:3,fill:'#778d85'});
      make('rect',{x:23,y:47,width:320,height:10,rx:2,fill:'url(#aluminum)'});
      make('rect',{x:23,y:136,width:320,height:10,rx:2,fill:'url(#aluminum)'});
      make('rect',{x:23,y:52,width:8,height:88,rx:2,fill:'url(#aluminum)'});
      path('M342 48.5H28V138H342','#64877c80',.85);
      for (const x of [39,333]) for (const y of [52,141]) {
        make('circle',{cx:x,cy:y,r:2.6,fill:'#ffffff',stroke:'#6c938180','stroke-width':.6});
        path('M'+(x-1.2)+' '+y+'h2.4','#688e7e92',.55);
      }
      if(normalized) {
        path('M'+map(0)+' 53V148','#aed4ba8c',.9,'3 4');
        txt(map(0)-13,162,'碰撞点',colors.muted,9.5);
      }
      path('M340 42V156','#6f8976',1,'3 3');txt(314,163,'轨端',colors.muted,10);
      hold('loop-glow','path',{fill:'none',stroke:'#0e735a','stroke-width':5,opacity:.20});
      hold('loop','path',{fill:'none',stroke:'#178467','stroke-width':1.3,'stroke-dasharray':'5 6'});
      for(const [k,col,dy] of [['p',colors.cyan,51],['q',colors.gold,143]]){
        const target=normalized?{'data-rod':k}:{};
        hold(k+'shadow','rect',{y:54,width:10,height:93,rx:4,fill:'#071012',opacity:.7,'pointer-events':'none'});
        hold(k,'rect',{y:48,width:7,height:96,rx:3,fill:k==='p'?'url(#rod-steel)':'url(#rod-insulator)',stroke:col,'stroke-width':.85,...target});
        hold(k+'shine','line',{y1:54,y2:138,stroke:'#ffffff','stroke-width':.7,opacity:.45,'pointer-events':'none'});
        for (const [side,cy] of [['top',53],['base',141]])
          hold(k+side,'circle',{cy,r:2.65,fill:'#192c31',stroke:col,'stroke-width':1,...target});
        hold(k+'name','text',{y:dy+(k==='p'?-9:13),fill:col,'font-size':11,'data-rod':k});
        if(normalized) {
          const handleY=k==='p'?41:153;
          hold(k+'hit','circle',{cy:handleY,r:13,fill:'transparent','data-rod':k});
          hold(k+'grip','circle',{cy:handleY,r:3.5,fill:colors.dark,stroke:col,'stroke-width':1.25,'data-rod':k});
        }
      }
      hold('force','path',{fill:'none',stroke:colors.gold,'stroke-width':2.5});
      group=viewport;
      hold('phase','text',{x:13,y:183,fill:colors.ink,'font-size':13});
      hold('fact','text',{x:13,y:204,fill:colors.muted,'font-size':11});
    });
    const px=normalized?s.px:s.x,qx=s.qx;
    const pOut=normalized?t>=solution.observables.leaveP:px>=L;
    const qOut=normalized?t>=solution.observables.leaveQ:qx>=L;
    for(const [key,x,out,tag] of [['p',px,pOut,'P 金属'],['q',qx,qOut,'Q 绝缘']]){
      const u=map(x), opacity=out ? .38 : 1;
      set(key,{x:u-3.5,opacity});
      set(key+'shadow',{x:u-1.5,opacity:opacity*.56});
      set(key+'shine',{x1:u-1.6,x2:u-1.6,opacity:opacity*.55});
      set(key+'top',{cx:u,opacity});set(key+'base',{cx:u,opacity});
      if(normalized) {
        set(key+'hit',{cx:u});set(key+'grip',{cx:u,opacity});
      }
      set(key+'name',{x:clamp(u+(key==='p'?8:7),6,319),opacity:out ? .72 : 1},tag);
    }
    const f=s.force||0;
    set('force',{d:!pOut&&t>=0&&f?arrow(map(px),99,Math.sign(f)*Math.min(38,12+Math.abs(f)*7)):''});
    const I=s.current;const phase=t<0?'Q 追近 P':Math.abs(t)<1e-10?'弹性碰撞':pOut?(qOut?'两棒均已离轨':'P 已离轨，Q 仍在轨上'):'P 在磁场中减速';
    const loop=I?'M26 52H'+map(px)+'V141H26Z':'';
    const strength=normalized?Math.min(1,Math.abs(I||0)/solution.observables.pAfter):Number(Boolean(I));
    set('loop-glow',{d:loop,opacity:.08+.12*strength});
    set('loop',{d:loop,opacity:.52+.37*strength,'stroke-dashoffset':-map(px)*Math.sign(I||0)*.42});
    set('phase',{},phase);
    set('fact',{},'电流 '+(Number.isFinite(I)?(I>1e-10?'顺时针':I< -1e-10?'逆时针':'零'):'待闭合')+'   ·   安培力 '+(f< -1e-10?'向左':f>1e-10?'向右':'零')+'   ·   焦耳热 '+read(s.heat)+' '+(normalized?'mv₀²':'J'));
    return {p:map(px), q:map(qx), distance:x=>(x-30)*(L+approach)/310-approach,
      ...(tabletop && { fromStage:new DOMMatrix(tabletopTransform).inverse() }) };
  }
  let cartSamples,cartScale;
  function carts(s,samples,sol,t){
    if(cartSamples!==samples){
      cartSamples=samples;
      const xs=samples.flatMap(v=>[v.x1,v.x2]);
      const low=Math.min(...xs),high=Math.max(...xs);
      // Model positions refer to the two facing bumpers, not the axles.
      cartScale={low,scale:267/Math.max(1e-12,high-low||1),peak:Math.max(...samples.flatMap(v=>[Math.abs(v.v1),Math.abs(v.v2)]))};
    }
    const {low,scale,peak}=cartScale,map=x=>54+(x-low)*scale;
    setup('carts',()=>{
      const defs=make('defs');
      defs.innerHTML='<linearGradient id="cart-a" x2="0" y2="1"><stop stop-color="#d18b46"/><stop offset="1" stop-color="#98441f"/></linearGradient>'+
        '<linearGradient id="cart-b" x2="0" y2="1"><stop stop-color="#4198b6"/><stop offset="1" stop-color="#165276"/></linearGradient>'+
        '<linearGradient id="track-metal" x2="0" y2="1"><stop stop-color="#e9f1f0"/><stop offset=".45" stop-color="#9cacae"/><stop offset=".5" stop-color="#667f80"/><stop offset="1" stop-color="#b1c0bd"/></linearGradient>';
      txt(14,23,'光滑水平轨道',colors.ink,13);
      txt(125,23,'速度正向',colors.muted,10);path(arrow(174,19,25),colors.muted,1.3);
      make('rect',{x:257,y:8,width:105,height:22,rx:7,fill:'#e5f3ee'});
      hold('status','text',{x:309,y:23,'text-anchor':'middle',fill:colors.green,'font-size':11,'font-weight':600});
      hold('impact-line','path',{stroke:'#a1773b','stroke-opacity':.6,'stroke-dasharray':'3 4'});
      hold('contact','rect',{y:89,width:12,height:39,rx:5,fill:'#f7d498'});
      make('rect',{x:12,y:128,width:352,height:8,rx:1,fill:'url(#track-metal)'});
      path('M12 128H364','#465f65',1);
      for(let x=19;x<=355;x+=14)path('M'+x+' 136v'+(x%70===19?6:3),'#8ba29d',.9);
      hold('gap-mark','path',{fill:'none',stroke:'#598278','stroke-width':1.25});
      for(const [key,col,tag] of [['a',colors.gold,'A'],['b',colors.cyan,'B']]){
        const cart=hold(key,'g',{'data-cart':tag,cursor:'ew-resize'});
        cart.innerHTML='<ellipse cx="18" cy="127.5" rx="17" ry="1.4" fill="#233d4c42"/>'+
          '<rect x="1" y="107" width="34" height="12" rx="2" fill="#536e75"/>'+
          '<rect x="3" y="94" width="30" height="23" rx="3" fill="url(#cart-'+key+')" stroke="'+col+'" stroke-width=".8"/>'+
          '<path d="M6 96H30" stroke="#ffffff77" stroke-width="1.2"/>'+
          '<rect x="0" y="107" width="3" height="11" rx=".7" fill="#3d535d"/><rect x="33" y="107" width="3" height="11" rx=".7" fill="#3d535d"/>'+
          '<text x="18" y="110" text-anchor="middle" fill="#fff" font-size="12" font-weight="650">'+tag+'</text>'+
          [10,26].map(x=>'<circle cx="'+x+'" cy="123" r="5" fill="#32444a"/><circle cx="'+x+'" cy="123" r="3.1" fill="#bdcece"/><circle cx="'+x+'" cy="123" r="1.3" fill="#486068"/>').join('');
        hold(key+'lead','path',{fill:'none',stroke:col,'stroke-opacity':.54,'stroke-dasharray':'2 2'});
        hold(key+'v','path',{fill:'none',stroke:col,'stroke-width':2,'stroke-linejoin':'round','stroke-linecap':'round'});
        hold(key+'origin','circle',{r:2.4,fill:col});
      }
      for(const [key,x,title,color] of [['a',69,'A 速度',colors.gold],['gap',188,'接触面间距',colors.green],['b',307,'B 速度',colors.cyan]]){
        make('rect',{x:x-54,y:153,width:108,height:49,rx:7,fill:color,'fill-opacity':.055});
        make('text',{x,y:170,fill:color,'text-anchor':'middle','font-size':10},title);
        hold(key+'value','text',{x,y:190,fill:colors.ink,'font-size':12,'font-weight':600,'text-anchor':'middle'});
      }
    });
    const contact=sol.events[0]?.t;
    const label=contact===undefined?"观测内无碰撞":t<contact?"碰前":t===contact?"接触后瞬时":"碰后";
    const a=map(s.x1),b=map(s.x2),gap=t===contact?0:Math.max(0,s.x2-s.x1);
    const quantity=v=>v!==0&&Math.abs(v)<.01?Number(v.toPrecision(2)).toString():read(v);
    set('status',{},label);
    set('impact-line',{d:contact===undefined?'':'M'+map(sol.at(contact).x1)+' 41V128'});
    set('contact',{x:a-6,visibility:contact!==undefined&&t===contact?'visible':'hidden'});
    set('gap-mark',{d:b-a>3?'M'+a+' 82v8m0 -4H'+b+'m0 -4v8':''});
    set('gapvalue',{},quantity(gap)+' m');
    for(const [key,x,v,y] of [['a',a-18,s.v1,69],['b',b+18,s.v2,48]]){
      set(key,{transform:'translate('+(x-18)+' 0)'});
      const shaft=v?Math.sign(v)*Math.max(9,28*Math.abs(v)/(peak||1)):0;
      set(key+'lead',{d:v?'M'+x+' '+y+'V93':''});
      set(key+'v',{d:arrow(x,y,shaft)});
      set(key+'origin',{cx:x,cy:y,visibility:v?'visible':'hidden'});
      set(key+'value',{},quantity(v)+' m/s');
    }
    return {a:a-18,b:b+18,scale};
  }
  function landing(solution, progress) {
    const pSpeed=solution.observables.pExit, qSpeed=solution.observables.qAfter;
    const point=(speed,f)=>[45+270*(speed/qSpeed)*f,59+104*f*f];
    const line=(speed,end)=>Array.from({length:33},(_,i)=>(i?'L':'M')+point(speed,end*i/32).join(' ')).join(' ');
    setup('landing:'+pSpeed+':'+qSpeed,()=>{
      txt(14,23,'离轨后的同落点',colors.ink,14);
      txt(280,23,'侧视 · 同飞行时长',colors.cyan,10);
      make('path',{d:'M14 59H45V164H354V182H14Z',fill:'#1e3d39',opacity:.85});
      path('M15 59H45V163H354',colors.rail,2.3);
      path('M45 59H327M315 163V63','#bad8d06a',1,'3 4');
      const [endX,endY]=point(qSpeed,1);
      make('circle',{cx:endX,cy:endY,r:6,fill:colors.dark,stroke:'#d3e7dd','stroke-width':1.2});
      txt(301,181,'同落点',colors.muted,10);
      txt(52,53,'离轨',colors.muted,10);
      txt(17,115,'H',colors.muted,10);txt(184,181,'水平距离 / (v出 T)',colors.muted,9);
      path(line(qSpeed,1),'#91a6a9',1,'3 4');
      hold('flightP','path',{stroke:colors.cyan,'stroke-width':4.5,opacity:.55,fill:'none'});
      hold('flightQ','path',{stroke:colors.gold,'stroke-width':1.9,'stroke-dasharray':'5 3',fill:'none'});
      hold('trail-halo','circle',{r:13,fill:'#b8e6da1d'});
      hold('bodyP','circle',{r:7.8,fill:'#15353c',stroke:colors.cyan,'stroke-width':1.75,'data-flight-handle':''});
      hold('bodyQ','circle',{r:3.5,fill:colors.gold,'data-flight-handle':''});
      hold('fact','text',{x:14,y:201,fill:colors.ink,'font-size':11});
    });
    for(const [id,speed] of [['P',pSpeed],['Q',qSpeed]]){
      const [cx,cy]=point(speed,progress);
      set('flight'+id,{d:line(speed,progress)});
      set('body'+id,{cx,cy});
      if(id==='P') set('trail-halo',{cx,cy});
    }
    set('fact',{},'P、Q 离轨速度均为 '+read(qSpeed)+' v₀ · 高度 / H = '+read(1-progress*progress));
    return {progress:x=>clamp((x-45)/270,0,1),tipX:point(qSpeed,progress)[0]};
  }
  function cylinder(s,samples,sol,params,t){
    const rad=sol.boundary.radius,scale=74/rad,cx=185,cy=106;
    const project=p=>[cx+p.x*scale,cy-p.y*scale];
    const arc=list=>list.map((v,i)=>(i?'L':'M')+project(v).join(' ')).join(' ');
    setup('cylinder:'+Object.values(params).join(':'),()=>{
      make('circle',{cx,cy,r:79,stroke:'#7c969d','stroke-width':1,fill:'#2c4251'});
      make('circle',{cx,cy,r:74,stroke:'#b2d1dbaa','stroke-width':1.4,fill:'#223a4b'});
      path('M'+(cx-73)+' '+cy+'h146M'+cx+' '+(cy-73)+'v146','#abccd62c',.8,'2 4');
      if(params.field!==0)for(let x=-2;x<=2;x++)for(let y=-2;y<=2;y++)if(x*x+y*y<8)txt(cx+x*22-3,cy+y*22+3,params.field<0?'⊗':'⊙','#88b1c5',9);
      path(arc(samples),'#8ba3a6',1,'2 4');
      hold('glow','path',{stroke:colors.gold,'stroke-width':7,opacity:.2,fill:'none'});
      hold('trace','path',{stroke:colors.gold,'stroke-width':2.2,fill:'none','stroke-linecap':'round'});
      for(const e of sol.events.slice(1)) {
        const [x,y]=project(sol.at(e.t));
        make('circle',{cx:x,cy:y,r:2.6,fill:colors.dark,stroke:'#b6d8dd','stroke-width':1});
      }
      make('circle',{cx:cx+74,cy,r:4,fill:colors.dark,stroke:colors.cyan});
      hold('halo','circle',{r:8,fill:colors.gold,opacity:.22});
      hold('particle','circle',{r:3.5,fill:'#ffedc1'});
      hold('v','path',{stroke:colors.cyan,'stroke-width':1.6,fill:'none'});
      txt(14,23,'磁场中的圆筒与反射',colors.ink,14);txt(cx+83,cy+3,'P',colors.cyan);
      txt(285,23,params.field>0?'⊙ 出纸面':params.field<0?'⊗ 入纸面':'B = 0',colors.cyan,10);
      hold('status','text',{x:14,y:201,fill:colors.muted,'font-size':11});
    });
    const coord=project(s),v=Math.hypot(s.vx,s.vy)||1;
    const trace=arc(samples.filter(p=>p.t<t).concat([s]));
    set('trace',{d:trace});set('glow',{d:trace});
    const [x,y]=coord, dx=s.vx/v,dy=-s.vy/v,ax=x+21*dx,ay=y+21*dy;
    set('halo',{cx:x,cy:y});set('particle',{cx:x,cy:y});
    set('v',{d:'M'+x+' '+y+'L'+ax+' '+ay+'m'+(-dx*5-dy*3)+' '+(-dy*5+dx*3)+'L'+ax+' '+ay+'l'+(-dx*5+dy*3)+' '+(-dy*5-dx*3)});
    const ended=t>=sol.end&&sol.observables.exited;
    set('status',{},(ended?'经 P 射出':'已反射 '+s.collisions+' 次')+'   ·   速率 '+read(s.speed)+' m/s   ·   青箭头：速度');
  }
  function regions(s,samples,sol,params,t){
    const intervals=sol.fieldRegions, vertical=sol.vertical;
    const boundaries=intervals.flatMap(r=>[r.from,r.to]);
    const xs=[...samples.map(a=>a.x),...(vertical?[0,sol.channel?.length ?? 0]:boundaries)];
    const ys=[...samples.map(a=>a.y),...(vertical?boundaries.map(v=>-v):[])];
    const lo=Math.min(...xs),hi=Math.max(...xs),bottom=Math.min(0,...ys),top=Math.max(0,...ys);
    const scale=Math.min(321/(hi-lo||1),125/(top-bottom||1));
    const x=v=>187+(v-(hi+lo)/2)*scale,y=v=>100-(v-(top+bottom)/2)*scale;
    const coordinates=({x:px,y:py})=>[x(px),y(py)];
    const points=arr=>arr.map((v,i)=>(i?'L':'M')+coordinates(v).join(' ')).join(' ');
    const vector=(px,py,vx,vy,length)=>{
      const norm=Math.hypot(vx,vy);
      if(!norm) return '';
      const dx=vx/norm,dy=-vy/norm,ax=px+dx*length,ay=py+dy*length;
      return 'M'+px+' '+py+'L'+ax+' '+ay+
        'm'+(-dx*5-dy*3)+' '+(-dy*5+dx*3)+'L'+ax+' '+ay+
        'l'+(-dx*5+dy*3)+' '+(-dy*5-dx*3);
    };
    const trail=['#566c63',colors.gold,colors.cyan];
    setup('regions:'+Object.values(params).join(':'),()=>{
      txt(14,23,sol.channel?'长圆管 · 轴向剖面':sol.magneticGap?'双磁区 · 无场通道':'分区电磁场',colors.ink,15);
      txt(271,23,'速度 v',colors.cyan,10);
      txt(323,23,'场力 F',colors.gold,10);
      for(const [i,r] of intervals.entries()){
        const left=sol.channel?x(0):vertical?26:x(r.from), right=sol.channel?x(sol.channel.length):vertical?348:x(r.to);
        const top=vertical?y(-r.from):39, bottom=vertical?y(-r.to):159;
        const width=right-left,height=bottom-top,electric=r.kind==='electric';
        const sign=electric?Math.hypot(params.ex,params.ey):(r.sign??params.field);
        hold('zone'+i,'rect',{x:left,y:top,width,height,fill:electric?'#e08b57':'#448abb'});
        path(vertical?`M${left} ${top}H${right} M${left} ${bottom}H${right}`:
          `M${left} ${top}V${bottom} M${right} ${top}V${bottom}`,'#9cac98',.85,'3 4');
        const ex=vertical?params.ey:params.ex,ey=vertical?-params.ex:params.ey;
        if(width>16&&sign)for(let u=left+12;u<right-6;u+=24)for(let v=top+14;v<bottom-4;v+=25){
          if(electric) path(vector(u,v,ex,ey,9),'#a37249',.75);
          else txt(u-3,v+3,sign>0?'⊙':'⊗','#5c849e',9);
        }
        if(width>26)txt(left+3,vertical?top+11:173,r.label??(electric?'电场':(sign>0?'磁场 ⊙':sign<0?'磁场 ⊗':'磁场区 B=0')),electric?colors.gold:colors.cyan,9);
      }
      path(points(samples),'#8ba3a6',1,'2 4');
      for (const [i,c] of trail.entries()) {
        hold('glow'+i,'path',{fill:'none',stroke:c,'stroke-width':6,opacity:.19});
        hold('trace'+i,'path',{fill:'none',stroke:c,'stroke-width':2.25,'stroke-linecap':'round'});
      }
      for(const event of sol.events.slice(1)){
        const [cx,cy]=coordinates(sol.at(event.t));
        make('circle',{cx,cy,r:2.7,fill:colors.dark,stroke:'#abc8cc','stroke-width':1});
      }
      hold('v','path',{stroke:colors.cyan,'stroke-width':1.55,fill:'none'});
      hold('f','path',{stroke:colors.gold,'stroke-width':1.55,fill:'none'});
      hold('halo','circle',{r:8,fill:'#c8944b',opacity:.22});
      hold('dot','circle',{r:3.4,fill:'#a96921',stroke:'#7f501f','stroke-width':.8});
      hold('note','text',{x:14,y:198,fill:colors.ink,'font-size':11});
    });
    const [cx,cy]=coordinates(s);
    const paths=['','',''];
    const reached=samples.filter(a=>a.t<t).concat([{...s,t}]);
    // The caller includes exact crossing times in the sample list.
    for(let i=1;i<reached.length;i++){
      const a=reached[i-1], b=reached[i];
      paths[a.zone]+=points([a,b])+' ';
    }
    for(let i=0;i<trail.length;i++){
      set('trace'+i,{d:paths[i]});set('glow'+i,{d:paths[i]});
    }
    for(const [i,region] of intervals.entries())set('zone'+i,{opacity:s.zone===(region.zone??i+1) ? .32 : .16});
    set('dot',{cx,cy});set('halo',{cx,cy});
    set('v',{d:vector(cx,cy,s.vx,s.vy,24)});
    set('f',{d:vector(cx,cy,s.fx,s.fy,21)});
    set('note',{},sol.channel?('已反弹 '+s.collisions+' 次　·　速率 '+read(s.speed)+' m/s'):
      sol.magneticGap?(['无场通道','右磁区','左磁区'][s.zone]+'　·　拖动轨迹回看　·　速率 '+read(s.speed)+' v₀'):
      ['无场区','电场区','磁场区'][s.zone]+'　·　q '+(params.charge<0?'＜':params.charge>0?'＞':'＝')+' 0　·　速率 '+read(s.speed)+' m/s');
    return { nearest(px,py,current) {
      let target=current,best=Infinity;
      for (const state of samples) {
        const [ax,ay]=coordinates(state);
        const distance=Math.hypot(ax-px,ay-py)+Math.abs(state.t-current)/sol.end;
        if(distance<best){best=distance;target=state.t;}
      }
      return target;
    }};
  }
  return {rail,carts,cylinder,regions,landing};
}

// A second synchronized plot lets the learner watch the apparatus and its reading together.
export function signalPlot(svg,track=false) {
  const ns='http://www.w3.org/2000/svg';
  let previous=null,chosen='',project,bar,bullet;
  const add=(tag,attrs,text='')=>{const n=document.createElementNS(ns,tag);for(const [k,v] of Object.entries(attrs))n.setAttribute(k,v);if(text)n.textContent=text;svg.append(n);return n};
  return (points,key,field,current,t,unit)=>{
    if(!points.length||!field||!Number.isFinite(current[key])){svg.setAttribute('hidden','');return}
    svg.removeAttribute?.('hidden');
    if(previous!==points||chosen!==key){
      previous=points;chosen=key;svg.replaceChildren();
      const numbers=points.map(p=>p[key]).filter(Number.isFinite),lo=Math.min(0,...numbers),hi=Math.max(track?0:-Infinity,lo+.00001,...numbers);
      const min=points[0].t,max=points.at(-1).t;
      project=(time,y)=>[12+284*(time-min)/(max-min||1),43-34*(y-lo)/(hi-lo)];
      add('rect',{x:0,y:0,width:376,height:58,fill:track?'#f4f8f6':'#e9f0e7',rx:3});
      if(track){
        for(const x of [83,154,225,296])add('path',{d:'M'+x+' 8V43',stroke:'#d3e1da','stroke-dasharray':'2 3'});
        if(lo<0)add('path',{d:'M12 '+project(min,0)[1]+'H296',stroke:'#839f96','stroke-dasharray':'3 3'});
        for(const [x,t,anchor] of [[12,min,'start'],[296,max,'end']]){
          if(!max&&x===296)continue;
          add('text',{x,y:55,'text-anchor':anchor,fill:'#476459','font-size':9},String(+t.toPrecision(4)));
        }
      }
      add('path',{d:'M12 8V43H298',fill:'none',stroke:'#98ac9b'});
      add('polyline',{points:points.filter(p=>Number.isFinite(p[key])).map(p=>project(p.t,p[key]).join(',')).join(' '),stroke:'#25714f','stroke-width':1.6,fill:'none'});
      bar=add('line',{y1:6,y2:45,stroke:'#a66526','stroke-width':1});
      bullet=add('circle',{r:2.8,fill:'#a66526'});
      add('text',{x:304,y:20,fill:'#34533e','font-size':9},field.label);
      add('text',{x:304,y:37,fill:'#526758','font-size':9},field.unit||'无量纲');
      add('text',{x:track?134:230,y:55,fill:'#526758','font-size':9},'时间 / '+unit);
    }
    const [x,y]=project(t,current[key]);bar.setAttribute('x1',x);bar.setAttribute('x2',x);bullet.setAttribute('cx',x);bullet.setAttribute('cy',y);
  };
}
