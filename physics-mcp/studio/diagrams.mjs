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
  function carts(s,samples,sol,t){
    const xs=samples.flatMap(v=>[v.x1,v.x2]);
    const low=Math.min(...xs),high=Math.max(...xs),map=x=>54+267*(x-low)/(high-low||1);
    setup('carts',()=>{
      txt(14,25,'光滑轨道上的碰撞',colors.ink,15);path('M16 132H359',colors.rail,3);
      for(let x=20;x<355;x+=18)path('M'+x+' 135l-3 6','#57745f',1);
      for(const [key,col] of [['a',colors.gold],['b',colors.cyan]]){
        hold(key,'rect',{y:102,width:28,height:23,rx:4,fill:col});hold(key+'a','circle',{cy:127,r:4,fill:'#c6d5c6'});
        hold(key+'b','circle',{cy:127,r:4,fill:'#c6d5c6'});hold(key+'v','path',{fill:'none',stroke:col,'stroke-width':2});
        hold(key+'label','text',{y:95,fill:col,'font-size':12});
      }
      hold('status','text',{x:14,y:178,fill:colors.ink,'font-size':13});txt(14,201,'水平向右为正，箭头表示速度。',colors.muted,11);
    });
    const contact=sol.events[0]?.t;
    const label=contact===undefined?"观察时间内没有碰撞":t<contact?"碰前":t===contact?"接触瞬间":"碰后";
    for(const [key,x,v,tag] of [['a',map(s.x1)-28,s.v1,'A'],['b',map(s.x2),s.v2,'B']]){
      set(key,{x});set(key+'a',{cx:x+6});set(key+'b',{cx:x+22});set(key+'label',{x:x+8},tag);
      const shaft=Math.sign(v)*Math.max(10,Math.min(38,Math.abs(v)*7));
      set(key+'v',{d:arrow(x+14,key==='a'?70:52,shaft)});
    }
    set('status',{},label+'   ·   A '+read(s.v1)+' m/s   ·   B '+read(s.v2)+' m/s');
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

export function lightPattern(svg,type,params,reading,sweepPoint,solution) {
  if(!['double_slit','polarization'].includes(type))return;
  const NS='http://www.w3.org/2000/svg';
  const key=type+':'+[params.wavelength,params.intensity,params.separation,params.distance].join(':');
  const item=(tag,attrs,txt='')=>{const n=document.createElementNS(NS,tag);for(const [k,v] of Object.entries(attrs))n.setAttribute(k,v);if(txt)n.textContent=txt;svg.append(n);return n};
  const make=(key,tag,attrs)=>{const n=item(tag,attrs);svg.nodes[key]=n;return n};
  if(svg.setupKey!==key){
    svg.replaceChildren();svg.setupKey=key;svg.nodes={};
    item('rect',{x:0,y:0,width:376,height:96,fill:'#11251f',rx:4});
    if(type==='double_slit'){
      const stops=[[380,92,24,167],[440,95,83,252],[488,15,186,245],[530,70,221,137],[575,235,225,72],[620,254,133,66],[720,237,59,59],[780,129,28,40]];
      const index=stops.findIndex((a,i)=>i>0&&params.wavelength<=a[0]),a=stops[Math.max(0,index-1)],b=stops[Math.max(1,index)];
      const u=(params.wavelength-a[0])/(b[0]-a[0]),rgb=a.slice(1).map((v,i)=>Math.round(v+u*(b[i+1]-v)));
      const series=solution.lines[0],low=series[0][0],high=series.at(-1)[0];
      const spacing=reading.spacing;
      for(let i=0;i<240;i++){
        const x=low+(high-low)*i/239,pixel=(high-low)/240;
        const val=.5+.5*Math.cos(2*Math.PI*x/spacing)*(Math.sin(Math.PI*pixel/spacing)/(Math.PI*pixel/spacing));
        item('rect',{x:10+356*i/240,y:16,width:1.6,height:48,fill:'rgb('+rgb.join(',')+')',opacity:val});
      }
      make('scan','line',{y1:10,y2:69,stroke:'#fff','stroke-width':1.6});
      item('text',{x:11,y:85,fill:'#c3d6c6','font-size':10},'屏上条纹 · 光强与下图曲线来自同一个双缝模型');
    }else{
      for(const [x,color] of [[108,'#77aa94'],[260,'#94d4c2']]){
        item('circle',{cx:x,cy:43,r:29,fill:'#203f32',stroke:color,'stroke-width':1.5});
      }
      item('line',{x1:108,x2:108,y1:18,y2:68,stroke:'#abd7b5','stroke-width':2});
      make('axis','line',{stroke:'#f3c083','stroke-width':2});
      make('light','circle',{cx:260,cy:43,r:21,fill:'#a4e4c8',opacity:0});
      item('text',{x:74,y:84,fill:'#bed6c4','font-size':11},'参考偏振方向');
      item('text',{x:222,y:84,fill:'#bed6c4','font-size':11},'检偏器与透射光');
    }
  }
  if(type==='double_slit'){
    const line=solution.lines[0],pos=sweepPoint?.[0]??0;
    const x=10+356*(pos-line[0][0])/(line.at(-1)[0]-line[0][0]||1);svg.nodes.scan.setAttribute('x1',x);svg.nodes.scan.setAttribute('x2',x);
  }else{
    const a=(sweepPoint?.[0]??params.angle)*Math.PI/180,dx=Math.sin(a)*25,dy=Math.cos(a)*25;
    for(const [k,v] of Object.entries({x1:260-dx,y1:43+dy,x2:260+dx,y2:43-dy}))svg.nodes.axis.setAttribute(k,v);
    svg.nodes.light.setAttribute('opacity',params.intensity ? 0.9*reading.transmitted/params.intensity : 0);
  }
}

// A second synchronized plot lets the learner watch the apparatus and its reading together.
export function signalPlot(svg) {
  const ns='http://www.w3.org/2000/svg';
  let previous=null,chosen='',project,bar,bullet;
  const add=(tag,attrs,text='')=>{const n=document.createElementNS(ns,tag);for(const [k,v] of Object.entries(attrs))n.setAttribute(k,v);if(text)n.textContent=text;svg.append(n);return n};
  return (points,key,field,current,t,unit)=>{
    if(!points.length||!field||!Number.isFinite(current[key])){svg.setAttribute('hidden','');return}
    svg.removeAttribute?.('hidden');
    if(previous!==points||chosen!==key){
      previous=points;chosen=key;svg.replaceChildren();
      const numbers=points.map(p=>p[key]).filter(Number.isFinite),lo=Math.min(0,...numbers),hi=Math.max(lo+.00001,...numbers);
      const min=points[0].t,max=points.at(-1).t;
      project=(time,y)=>[12+284*(time-min)/(max-min||1),43-34*(y-lo)/(hi-lo)];
      add('rect',{x:0,y:0,width:376,height:58,fill:'#e9f0e7',rx:3});
      add('path',{d:'M12 8V43H298',fill:'none',stroke:'#98ac9b'});
      add('polyline',{points:points.filter(p=>Number.isFinite(p[key])).map(p=>project(p.t,p[key]).join(',')).join(' '),stroke:'#25714f','stroke-width':1.6,fill:'none'});
      bar=add('line',{y1:6,y2:45,stroke:'#a66526','stroke-width':1});
      bullet=add('circle',{r:2.8,fill:'#a66526'});
      add('text',{x:304,y:20,fill:'#34533e','font-size':9},field.label);
      add('text',{x:304,y:37,fill:'#526758','font-size':9},field.unit||'无量纲');
      add('text',{x:230,y:55,fill:'#526758','font-size':9},'时间 / '+unit);
    }
    const [x,y]=project(t,current[key]);bar.setAttribute('x1',x);bar.setAttribute('x2',x);bullet.setAttribute('cx',x);bullet.setAttribute('cy',y);
  };
}
