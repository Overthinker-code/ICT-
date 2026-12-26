import {el, text, stroke, pill, svg, action, width, ink, sea, muted, line} from "./figure.mjs";
import {element} from "./lab-dom.mjs";
import {motionSetting} from "./algorithm-motion.mjs";

const rules=`
:root[data-look=mist] .stage:has(.ix-tree){background:linear-gradient(120deg,#ffffff,#f2f7fb);box-shadow:var(--lab-lift);border-radius:16px}
:root[data-look=mist] .ix-tree{background:radial-gradient(ellipse at 50% 0%,#daf3ef,#f4f9fb 75%);border-radius:12px}
.ix-tree [role=button]:hover rect,.ix-tree [role=button]:focus-visible rect{stroke:#b55912;stroke-width:2}
.ix-tree [role=button]:focus-visible{outline:none}
.ix-tree .ix-lane{fill:none;stroke:#167b70;stroke-width:3;stroke-linecap:round}
.ix-tree .ix-links{stroke:#afc4cf;stroke-width:1.65;fill:none}
.ix-route{width:100%;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));border:1px solid #d1e4e9;border-radius:11px;background:white;margin-top:9px;color:#2b5072}
.ix-route div{display:grid;gap:3px;align-content:start;padding:9px 11px;min-width:0;overflow-wrap:anywhere;font-weight:650;font-size:clamp(12px,2.5vw,15px)}
.ix-route div+div{border-left:1px solid #dae5ec}
.ix-route small{font-weight:520;color:#476673;font-size:12px}
.ix-route div:last-child{color:#0d7162}
.ix-route .ix-miss:last-child{color:#9a531e}
.ix-replay{justify-self:start;margin-top:7px;min-height:32px;font-size:12px;display:flex;align-items:center;gap:6px}
.ix-route.ix-scan{grid-template-columns:minmax(95px,1fr) minmax(95px,1fr) minmax(130px,1.65fr)}
.ix-route.ix-scan strong{font-variant-numeric:tabular-nums}
[data-still] .ix-replay{display:none}
@media(prefers-reduced-motion:reduce){.ix-replay{display:none}}
@media(max-width:385px){.ix-route.ix-scan{grid-template-columns:1fr 1fr}.ix-route.ix-scan div:last-child{grid-column:1/-1;border:0;padding-top:0}}
@media(max-width:465px){.ix-route div{padding:7px 5px}.ix-route small{font-size:11px}}
`;

// The two index levels may use either boundary rule. Show the interval
// selected by the *same* slot that drives the page addresses.
export function indexRange(keys, slot, right){
  const lower=keys[slot-1],upper=keys[slot];
  if(lower==null)return "k "+(right?"< ":"≤ ")+upper;
  if(upper==null)return "k "+(right?"≥ ":"> ")+lower;
  return lower+(right?" ≤ k < ":" < k ≤ ")+upper;
}

function mistIndex(host,{pages,separators,nodes,right,scan},f,go,animate){
  host.append(element("style",rules));
  const box=svg(host,scan?330:311,scan?.adjustable?"范围查询，选择叶键移动较近的区间端点。":scan?"范围扫描，选择可到达的叶页回看该步。":"B+ 树三级查询。点分隔键测试等值路由，或点叶键查找记录。");
  box.classList.add("ix-tree");
  const defs=el(box,"defs");
  const jade=el(defs,"linearGradient",{id:"ix-jade",x2:0,y2:1});
  el(jade,"stop",{offset:0,"stop-color":"#147d75"});
  el(jade,"stop",{offset:1,"stop-color":"#005a55"});
  const leaves=pages.flat(), pitch=width/leaves.length, leafWidth=Math.min(121,pitch-14);
  const center=i=>pitch*(i+.5);
  const node=(x,y,w,keys,slot)=>({x,y,w,keys,slot,port:i=>x+(w-24)*(i/keys.length-.5)});
  const root=node(350,39,170,separators,f.branch);
  const indexed=!scan || f.cursor>=1, arrived=!scan || f.cursor>=2;
  const children=nodes.map((keys,i)=>{
    const offset=pages.slice(0,i).flat().length;
    return node(center(offset+(pages[i].length-1)*.5),146,Math.min(pitch*2-16,159),keys,indexed && i===f.branch?f.inner:-1);
  });
  const active=[];
  function link(from,slot,to,y){
    const x=from.port(slot),top=from.y+15,mid=(top+y)/2;
    const d="M"+x+" "+top+"C"+x+" "+mid+" "+to+" "+mid+" "+to+" "+y;
    el(box,"path",{d,class:"ix-links"});
    if(from.slot===slot && (from===root?indexed:arrived))active.push(el(box,"path",{d,pathLength:1,class:"ix-lane"}));
  }
  children.forEach((child,i)=>{
    link(root,i,child.x,child.y-23);
    const offset=pages.slice(0,i).flat().length;
    pages[i].forEach((_,j)=>link(child,j,center(offset+j),229));
  });
  text(box,15,36,scan?"扫描 "+scan.interval:"查找  "+f.query,sea,20,660,"start",218);
  text(box,685,36,right?"相等时向右":"相等时向左",muted,15,530,"end");
  for(const {x,y,w,keys,slot,port} of [root,...children]){
    const selected=slot>=0;
    pill(box,x-w/2,y-19,w,47,"#21476018","none",10);
    pill(box,x-w/2,y-23,w,46,selected?"url(#ix-jade)":"white",selected?"#075d59":"#b2c7d3",10);
    keys.forEach((k,i)=>{
      const cx=(port(i)+port(i+1))/2,gap=port(i+1)-port(i)-6;
      const key=el(box,"g");
      pill(key,cx-gap/2,y-20,gap,33,k===f.query?"#ffe0a0":"transparent");
      text(key,cx,y-3,k,k===f.query?"#693904":selected?"white":ink,17,675,"middle",gap-6);
      if(!scan) action(key,"split-"+k,()=>go(k),"试查分隔键 "+k);
    });
    for(let i=0;i<=keys.length;i++){
      el(box,"circle",{cx:port(i),cy:y+15,r:i===slot?5:3.2,fill:i===slot?"#ffcd78":selected?"#99d3cc":"#a0b5c1"});
    }
  }
  leaves.forEach((keys,i)=>{
    const x=center(i)-leafWidth/2, selected=scan?f.page===i:f.position===i;
    const visited=scan && i>=f.position && i<=f.page;
    const tone=scan||f.found?sea:"#a55815";
    const step=2+i-f.position;
    if(i){
      const end=center(i-1)+leafWidth/2;
      const passed=visited && i>f.position;
      const color=passed?"#126daf":"#7898a8";
      stroke(box,end,251,x-2,251,color,passed?2.8:1.5);
      el(box,"path",{d:"M"+(x-7)+" 247l5 4 -5 4",stroke:color,"stroke-width":passed?2.5:1.6,fill:"none"});
    }
    const group=el(box,"g");
    pill(group,x,229,leafWidth,44,selected?scan||f.found?"#dcf4ef":"#fff3df":visited?"#e3effb":"white",selected?tone:"#b5c9d2")
      .setAttribute("stroke-width",selected?2.6:1);
    const w=leafWidth/keys.length;
    keys.forEach((key,j)=>{
      const g=el(group,"g"),left=x+j*w,hit=scan?f.results.includes(key):key===f.query;
      const stop=scan && key===f.stop && !hit;
      pill(g,left+2,231,w-4,40,hit?"url(#ix-jade)":stop?"#ffdc96":"transparent","none",5);
      if(j)stroke(group,left,240,left,262,line);
      text(g,left+w/2,251,key,hit?"white":stop?"#743908":ink,16,640,"middle",w-6);
      if(scan?.adjustable) action(g,key,go,"移近端点到 "+key);
      else if(!scan) action(g,key,go,"查找 "+key);
    });
    const caption=scan ? (selected && f.cursor===scan.last?"停止":selected?"当前":"页 "+(i+1))
      :selected?f.found?"命中":"未命中":"页 "+(i+1);
    text(group,center(i),292,caption,selected?tone:muted,14,selected?670:510);
    if(scan && step>=2 && step<=scan.last){
      if(!scan.adjustable) action(group,step,go,"跳到叶页 "+(i+1)+"，键 "+keys.join("、"));
      if(visited){
        el(box,"circle",{cx:center(i),cy:313,r:4,fill:"#126daf"});
        if(i>f.position){
          const d="M"+center(i-1)+" 313H"+center(i);
          active.push(el(box,"path",{d,pathLength:1,class:"ix-lane",style:"stroke:#126daf"}));
        }
        if(selected && !scan.adjustable && animate()) group.animate([{opacity:.45},{opacity:1}],{duration:300});
      }
    }
  });
  const route=element("div",undefined,"ix-route");
  const add=(label,detail,miss)=>{
    const cell=element("div",undefined,miss?"ix-miss":"");
    cell.append(element("small",label),element("strong",detail));
    route.append(cell);
  };
  if(scan){
    route.classList.add("ix-scan");
    add("① 下界 "+f.query,indexRange(separators,f.branch,right));
    add("② 索引页 "+f.read.route,indexed?indexRange(nodes[f.branch],f.inner,right):"等待访问");
    add("③ 已取出 "+f.read.hits+" 条",f.results.join(" · ") || (arrived?"尚无匹配":"等待定位"));
    host.append(route);
  }else{
    add("① 根页",indexRange(separators,f.branch,right));
    add("② 索引页 "+f.read.route,indexRange(nodes[f.branch],f.inner,right));
    add("③ 叶页 "+f.read.leaf,f.query+(f.found?" 命中":" 未命中"),!f.found);
  }
  function run(){
    const paths=scan && !scan.adjustable?active.slice(-1):active;
    paths.forEach((path,i)=>{
      path.getAnimations().forEach(a=>a.cancel());
      if(animate())path.animate([{strokeDasharray:"1 1",strokeDashoffset:"1"},{strokeDasharray:"1 1",strokeDashoffset:"0"}],
        {duration:scan?.adjustable?270:380,delay:(scan?.adjustable?220:370)*i,easing:"ease-out",fill:"backwards"});
    });
  }
  if(!scan?.adjustable)run();
  if(scan&&!scan.adjustable)return;
  const replay=element("button","重走查找路径","ix-replay");
  replay.type="button";
  host.append(route,replay);
  replay.onclick=run;
}

export function indexView(classic){
  let animate,render;
  return (host,model,f,go)=>{
    if(!animate){
      animate=motionSetting(host);
      window.addEventListener("huiyu:repaint",()=>{host.replaceChildren();render();});
    }
    render=()=>model.scan || document.documentElement.dataset.look==="mist"
      ?mistIndex(host,model,f,go,animate):classic(host,model,f,go);
    render();
  };
}
