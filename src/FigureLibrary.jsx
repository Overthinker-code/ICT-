import React, { useEffect, useRef, useState } from "react";
import { ArrowUpRight, Bookmark, Box, Clock3, Folder, Grid2X2, List, LoaderCircle, Network, Orbit, SearchX, Sigma } from "lucide-react";
import { api } from "./api.js";
import { DiagramArt, figureExample } from "./DiagramCatalog.jsx";

const date = new Intl.DateTimeFormat("zh-CN",{month:"short",day:"numeric",hour:"2-digit",minute:"2-digit"});
const longDate = new Intl.DateTimeFormat("zh-CN",{year:"numeric",month:"short",day:"numeric"});
const clock = new Intl.DateTimeFormat("zh-CN",{hour:"2-digit",minute:"2-digit"});
function describeTime(value) {
  const when = new Date(value), now = new Date();
  if (when.toDateString() === now.toDateString()) return "今天 " + clock.format(when);
  return when.getFullYear()===now.getFullYear() ? date.format(when) : longDate.format(when);
}

function figureStyle(item) {
  const example=figureExample(item);
  if(example) return { label:example.subject, icon:<DiagramArt id={example.id}/> };
  const [Icon,label]=item.server==="math"? [Sigma,"数学"] : item.server==="physics"? [Orbit,"物理"] :
    item.tool==="network" ? [Network,"结构图"] : [Box,"交互图解"];
  return {label,icon:<Icon size={24} strokeWidth={1.6}/>};
}

function EmptyShelf({query,savedOnly,clear,discover,recent}){
  return <div className="figure-library-empty">
    {query?<SearchX size={34} strokeWidth={1.45} />:
      <svg className="shelf-paper" viewBox="0 0 158 104" aria-hidden="true" fill="none" strokeWidth="1.3">
        <g transform="rotate(-13 78 58)">
          <rect x="21" y="22" width="88" height="63" rx="9" fill="#e9f3f0" stroke="#acd1c8"/>
          <path d="M33 36H80M33 45H72M33 54H62" stroke="#97bdb6"/>
        </g>
        <g transform="rotate(6 97 50)">
          <rect x="42" y="13" width="92" height="72" rx="8" fill="white" stroke="#6da79c"/>
          <path d="M55 55H121M72 28V74" stroke="#acccc6"/>
          <path d="M56 67Q87 6 118 67" stroke="#078273" strokeWidth="2"/>
          <circle cx="87" cy="36.5" r="3.8" fill="#067e70"/>
          <path d="M107 13H121V34L114 29L107 34Z" fill="#e9b777" stroke="#c49051"/>
        </g>
      </svg>}
    <h2>{query?"没有符合搜索条件的图解":savedOnly?"还没有收藏图解":"在这里接着上次的实验"}</h2>
    <p>{query?"试试图解标题、课题名或原问题中的词。":savedOnly?"点击图解旁的书签，复习时就能快速找到它。":"对话里生成的图解会自动保存在这里，随时可以打开原讲解。"}</p>
    <button type="button" onClick={query?clear:savedOnly?recent:discover}>
      {query?"清空搜索":savedOnly?"查看最近生成":"去选一个问题"}<ArrowUpRight size={15}/>
    </button>
  </div>;
}

export default function FigureLibrary({query, resume, notify, discover, clear}) {
  const [savedOnly,setSavedOnly]=useState(false);
  const [grid,setGrid]=useState(false);
  const [page,setPage]=useState(0);
  const [version,refresh]=useState(0);
  const [data,setData]=useState(null);
  const [pending,setPending]=useState(new Set());
  const [error,setError]=useState("");
  const start=useRef(null);
  const filter=JSON.stringify([query,savedOnly]);
  const items=data?.filter===filter && data.page===page ? data.items:null;
  const current=useRef(null);
  current.current={filter,page};
  useEffect(()=>setPage(0),[filter]);
  useEffect(()=>{
    let active=true;
    setError("");
    const timer=setTimeout(()=>{
      const params=new URLSearchParams({q:query,saved:savedOnly?"1":"0",offset:String(page*24)});
      api("figures?"+params).then(result=>{
        if(!active)return;
        if(page && !result.items.length) {setPage(n=>Math.max(0,n-1)); return;}
        setData({...result,filter,page});
      }).catch(err=>{if(active)setError(err.message);});
    },query?160:0);
    return ()=>{active=false;clearTimeout(timer);};
  },[query,filter,page,version,savedOnly]);

  async function bookmark(item){
    if(pending.has(item.id))return;
    setPending(set=>new Set(set).add(item.id));
    try{
      const {saved}=await api("artifacts/"+item.id+"/bookmark","PUT",{saved:!item.saved});
      setData(old=>old && ({...old,items:old.items.map(row=>row.id===item.id?{...row,saved}:row)}));
      if(current.current.filter===filter && current.current.page===page && savedOnly && page && items.length===1) {
        setPage(p=>Math.max(0,p-1));
      }
      // Re-fetch after a removal to include the first record from the next page.
      refresh(x=>x+1);
    }catch(e){notify(e.message);}finally{
      setPending(set=>{const next=new Set(set);next.delete(item.id);return next;});
    }
  }
  function move(next){
    setPage(next);
    start.current?.scrollIntoView({block:"start"});
  }
  return <section className="figure-library" aria-label="我的图解">
    <div className="figure-library-bar" ref={start}>
      <div className="diagram-subjects" role="group" aria-label="筛选我的图解">
        <button aria-pressed={!savedOnly} onClick={()=>setSavedOnly(false)}><Clock3/>最近生成</button>
        <button aria-pressed={savedOnly} onClick={()=>setSavedOnly(true)}><Bookmark/>已收藏</button>
      </div>
      {!!items?.length && <div role="group" aria-label="图解显示方式" className="shelf-switch">
        <button type="button" aria-label="列表视图" title="列表视图" aria-pressed={!grid} onClick={()=>setGrid(false)}><List/></button>
        <button type="button" aria-label="网格视图" title="网格视图" aria-pressed={grid} onClick={()=>setGrid(true)}><Grid2X2/></button>
      </div>}
    </div>
    {error?<p className="shelf-error" role="alert">{error} <button onClick={()=>refresh(x=>x+1)}>重试</button></p>
      :!items?<p className="shelf-wait" role="status"><LoaderCircle className="study-spin" size={16}/>正在读取图解…</p>
      :!items.length?<EmptyShelf {...{query,savedOnly,clear,discover}} recent={()=>setSavedOnly(false)}/>:<>
        <div className="figure-library-grid" data-layout={grid?"grid":"list"}>
          {items.map(item=>{
            const {icon,label}=figureStyle(item);
            const timestamp=savedOnly && item.saved ? item.saved : item.created;
            return <article key={item.id} data-subject={label}>
              <button className="figure-resume" onClick={()=>resume(item)} title={item.question||item.title} aria-label={"打开图解 · "+item.title}>
                <span className="diagram-plate">{icon}</span>
                <span className="figure-info">
                  <strong>{item.title}</strong>
                  <span className="figure-query">{item.question||item.chatTitle}</span>
                  {item.project && <span className="figure-project"><Folder size={13}/>{item.project}</span>}
                </span>
                <span className="figure-meta">
                  <time dateTime={new Date(timestamp).toISOString()} title={new Date(timestamp).toLocaleString("zh-CN")}>
                    {savedOnly?"收藏于 ":""}{describeTime(timestamp)}
                  </time>
                  <span>{label}{item.readings>0?" · "+item.readings+" 次测量":""}</span>
                </span>
              </button>
              <button className="icon bookmark-figure" aria-label={(item.saved?"取消收藏 · ":"收藏 · ")+item.title}
                title={item.saved?"取消收藏":"收藏图解"} aria-pressed={!!item.saved}
                disabled={pending.has(item.id)} onClick={()=>bookmark(item)}>
                {pending.has(item.id)?<LoaderCircle size={16} className="study-spin"/>:<Bookmark size={17} fill={item.saved?"currentColor":"none"}/>}
              </button>
            </article>;
          })}
        </div>
        {(page>0||data.more)&&<nav aria-label="图解翻页">
          <button disabled={!page} onClick={()=>move(page-1)}>上一页</button>第 {page+1} 页
          <button disabled={!data.more} onClick={()=>move(page+1)}>下一页</button>
        </nav>}
      </>}
  </section>;
}
