import { readingScript } from "./format.mjs";
const optional=(label,unit,min,max)=>({label,unit,min,max,optional:true});
export function circleOfLandings(input) {
  if(!input.length)return null;
  if(input.length>48)throw Error('每组最多核对 48 个落点，请分组。');
  const points=[...input].sort((a,b)=>a[0]-b[0]||a[1]-b[1]);
  const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
  const covers=(c,p)=>c&&distance(c.center,p)<=c.radius+1e-10*Math.max(1,c.radius);
  const diameter=(a,b)=>({center:[(a[0]+b[0])/2,(a[1]+b[1])/2],radius:distance(a,b)/2});
  function triple(a,b,c){
    const x=b[0]-a[0],y=b[1]-a[1],u=c[0]-a[0],v=c[1]-a[1],det=2*(x*v-y*u);
    if(Math.abs(det)<=1e-14*Math.max(Number.MIN_VALUE,Math.hypot(x,y)*Math.hypot(u,v))){
      return [diameter(a,b),diameter(a,c),diameter(b,c)].sort((l,r)=>r.radius-l.radius)[0];
    }
    const m=x*x+y*y,n=u*u+v*v;
    const center=[a[0]+(m*v-y*n)/det,a[1]+(x*n-m*u)/det];return {center,radius:distance(center,a)};
  }
  let disk=null;
  for(let i=0;i<points.length;i++)if(!covers(disk,points[i])){
    disk=diameter(points[i],points[i]);
    for(let j=0;j<i;j++)if(!covers(disk,points[j])){
      disk=diameter(points[i],points[j]);
      for(let k=0;k<j;k++)if(!covers(disk,points[k]))disk=triple(points[i],points[j],points[k]);
    }
  }
  return disk;
}
export const landingExperiment={
  title:'碰撞实验 · 用同高度的平抛落点检验动量',
  assumption:'O 是台沿铅垂投影，P 是入射球单独滚下的落点，M、N 是碰撞后的两球落点。同高且水平离台时，共同下落时间可约去。所有距离取共同水平轴上的有向坐标。只有输入实测距离、质量后才计算差值。',
  fields:{
    m1:optional('入射球质量','kg',1e-6,1000),m2:optional('被碰球质量','kg',1e-6,1000),
    OP:optional('入射球碰前有向距离 OP','m',-1e3,1e3),OM:optional('入射球碰后有向距离 OM','m',-1e3,1e3),
    ON:optional('被碰球碰后有向距离 ON','m',-1e3,1e3),
    landingGroup:{label:'点簇所属落点，1=P、2=M、3=N',unit:'',min:1,max:3,values:[1,2,3],defaultValue:1},
  },
  metrics:{before:{label:'碰前质量乘水平位移',unit:'kg·m'},after:{label:'碰后质量乘水平位移之和',unit:'kg·m'},
    residual:{label:'碰前量减去碰后量',unit:'kg·m'},offset:{label:'点簇代表位置的水平坐标',unit:'m'},radius:{label:'最小包围圆半径',unit:'m'}},
  solve(parameters,points=[]){
    const disk=circleOfLandings(points),p={...parameters};
    if(disk)p[['OP','OM','ON'][(p.landingGroup??1)-1]]=disk.center[0];
    const {m1,m2,OP,OM,ON}=p;
    const before=[m1,OP].every(Number.isFinite)?m1*OP:null;
    const after=[m1,m2,OM,ON].every(Number.isFinite)?m1*OM+m2*ON:null;
    const values={before,after,residual:before!=null&&after!=null?before-after:null,offset:disk?.center[0]??null,radius:disk?.radius??null};
    return {end:0,events:[],effective:p,disk,observables:Object.fromEntries(Object.entries(values).filter(([,v])=>v!==null)),at(){return values}};
  }
};
function mountLanding(initial,original,points){
  const by=id=>document.getElementById(id),svg=by('plot'),ns='http://www.w3.org/2000/svg';
  const values={...initial}, controls={},free={P:.61,M:.31,N:.89};let selected='P',drag=null;
  const defs={m1:'入射球质量 m₁ / kg',m2:'被碰球质量 m₂ / kg',OP:'碰前 OP / m',OM:'碰后 OM / m',ON:'碰后 ON / m'};
  const colors={P:'#addcc2',M:'#efb46f',N:'#82cfe0'};
  const names={P:'未碰 · 入射球',M:'碰后 · 入射球',N:'碰后 · 被碰球'};
  const fmt=v=>Number.isFinite(v)?readingText(v):'待测';
  const node=(tag,attrs,text)=>{const n=document.createElementNS(ns,tag);for(const [k,v] of Object.entries(attrs))n.setAttribute(k,v);if(text)n.textContent=text;svg.append(n);return n};
  let current;
  function draw(){
    current=landingExperiment.solve(values,points);
    const e=current.effective,metric=['OP','OM','ON'].filter(k=>Number.isFinite(e[k]));
    const lo=Math.min(0,...metric.map(k=>e[k])),hi=Math.max(0,...metric.map(k=>e[k]));
    const calibrated=metric.length===3,project=x=>44+323*(x-lo)/(hi-lo||1);
    svg.replaceChildren();const origin=calibrated?project(0):44;
    node('path',{d:'M18 124H386m-7 -4l7 4l-7 4',fill:'none',stroke:'#8faba0','stroke-width':1.5});
    node('path',{d:'M'+origin+' 42V129',stroke:'#65867a','stroke-dasharray':'4 4'});
    node('text',{x:origin,y:145,fill:'white','text-anchor':'middle'},'O');
    for(const [i,key] of ['P','M','N'].entries()){
      const x=calibrated?project(e['O'+key]):44+323*free[key],y=43+i*24;
      node('line',{x1:origin,y1:y,x2:x,y2:y,stroke:colors[key],opacity:.7,'stroke-width':key===selected?2.8:1.2});
      node('line',{x1:x,x2:x,y1:y,y2:120,stroke:colors[key],opacity:.45,'stroke-dasharray':'2 3'});
      node('circle',{cx:x,cy:124,r:key===selected?6:4.5,fill:colors[key]});
      node('text',{x:Math.max(10,Math.min(375,x+5)),y:y-4,fill:colors[key],'font-size':12},key+'  '+(Number.isFinite(e['O'+key])?fmt(e['O'+key])+' m':''));
      node('circle',{'data-handle':key,cx:x,cy:124,r:13,fill:'transparent'});
    }
    by('state').textContent=calibrated?'按输入的实测距离定标':'示意图 · 拖动标签只改变示意位置';
    by('status').textContent=names[selected]+' '+selected+'　·　'+(current.disk?'点簇采用最小包围圆中心。':'O 为同一参考点。');
    const s=current.at();by('before').textContent=fmt(s.before);by('after').textContent=fmt(s.after);by('diff').textContent=fmt(s.residual);
    for(const [key,input] of Object.entries(controls)){if(document.activeElement!==input)input.value=Number.isFinite(values[key])?values[key]:''}
  }
  function report(){if(parent!==window)parent.postMessage({type:'learning:config',values:{...values},measurements:current.observables},'*')}
  for(const [key,label] of Object.entries(defs)){
    const l=document.createElement('label');l.textContent=label;const input=document.createElement('input');input.type='number';input.step='any';input.placeholder='未提供';input.name=key;
    l.append(input);by('fields').append(l);controls[key]=input;
    input.onchange=()=>{
      const v=input.valueAsNumber,def=landingExperiment.fields[key];
      if(!input.value)delete values[key];
      else if(Number.isFinite(v)&&v>=def.min&&v<=def.max)values[key]=v;
      else {input.value=values[key]??'';by('status').textContent='请核对数值范围和单位。';return}
      draw();report();
    };
  }
  for(const k of ['P','M','N']){
    const button=document.createElement('button');button.textContent=k+' · '+names[k];button.onclick=()=>{selected=k;draw()};by('keys').append(button);
  }
  svg.onpointerdown=e=>{const k=e.target.getAttribute('data-handle');if(!k)return;selected=k;drag=k;svg.setPointerCapture(e.pointerId);draw()};
  svg.onpointermove=e=>{if(!drag||['OP','OM','ON'].every(k=>Number.isFinite(current.effective[k])))return;
    const pt=new DOMPoint(e.clientX,e.clientY).matrixTransform(svg.getScreenCTM().inverse());free[drag]=Math.max(0,Math.min(1,(pt.x-44)/323));draw()};
  svg.onlostpointercapture=()=>{drag=null};
  by('reset').onclick=()=>{Object.keys(values).forEach(k=>delete values[k]);Object.assign(values,original);Object.assign(free,{P:.61,M:.31,N:.89});draw();report()};
  addEventListener('message',e=>{if(e.source!==parent||e.data?.type!=='learning:init')return;
    for(const [k,f] of Object.entries(landingExperiment.fields)){const n=e.data.values?.[k];if(Number.isFinite(n)&&n>=f.min&&n<=f.max)values[k]=n}draw()});
  draw();
}
export function renderLanding(scene){
  const spec={...landingExperiment,solve:null};
  const model='const landingExperiment=Object.assign('+JSON.stringify(spec)+',{'+landingExperiment.solve.toString()+'});';
  const data=[scene.parameters,scene.original?.parameters||scene.parameters,scene.points||[]].map(x=>JSON.stringify(x).replaceAll('<','\\u003c'));
  return `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>
*{box-sizing:border-box}body{font:14px/1.5 system-ui,sans-serif;background:#f6f8f2;color:#294536;margin:0}header,#status,details,footer{padding:7px 12px}header{background:#193329;color:#d8e9d6}svg{width:100%;height:clamp(175px,36vh,320px);background:#183027;touch-action:none;display:block}h2{font-size:17px;margin:0}small{font-size:11px}#keys,footer,#fields{display:flex;gap:7px;flex-wrap:wrap}button,input{border:1px solid #b8caba;background:white;color:inherit;border-radius:5px;font:inherit;padding:3px 7px}button,summary{cursor:pointer}#keys{padding:7px 12px}#fields label{display:grid;gap:4px;flex:1 1 112px}input{min-width:0;width:100%}details{border-top:1px solid #d7e2d4}footer{font-variant-numeric:tabular-nums;justify-content:space-between;background:#e8f0e5}p{margin:3px 0 8px}</style>
<header><h2>碰撞前后的三个落点</h2><small id="state"></small></header><svg id="plot" viewBox="0 0 400 160" aria-label="O 点和碰撞前后 P、M、N 的有向落点"></svg><div id="keys"></div><div id="status"></div><footer>m₁·OP = m₁·OM + m₂·ON <button id="reset">恢复题设</button></footer><details open><summary>输入实测值</summary><div id="fields"></div><p>碰前 <b id="before"></b>　碰后 <b id="after"></b>　差值 <b id="diff"></b> kg·m</p><small>同高度水平离台时，三次飞行时间相同。用统一时间除各项即可比较碰撞前后的动量。</small></details>
<script>${readingScript}${circleOfLandings.toString()}\n${model}\n(${mountLanding})(${data.join(',')});</script></html>`;
}
