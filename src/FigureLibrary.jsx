import React, { useEffect, useState } from "react";
import { ArrowUpRight, Bookmark, Box, Clock3, FolderOpen, Network, Orbit, Sigma } from "lucide-react";
import { api } from "./api.js";

const date = new Intl.DateTimeFormat("zh-CN",{month:"short",day:"numeric",hour:"2-digit",minute:"2-digit"});

function figureStyle(item){
  if(item.server==="math")return [Sigma,"数学","math"];
  if(item.server==="physics")return [Orbit,"物理","physics"];
  if(["transformer","network"].includes(item.tool))return [Network,"结构图","network"];
  return [Box,"交互图解","lesson"];
}

export default function FigureLibrary({query, resume, notify, discover}) {
  const [savedOnly,setSavedOnly]=useState(false);
  const [page,setPage]=useState(0);
  const [version,refresh]=useState(0);
  const [data,setData]=useState(null);
  const [pending,setPending]=useState(null);
  const [error,setError]=useState("");
  const filter=JSON.stringify([query,savedOnly]);
  useEffect(()=>{
    let active=true;
    setError("");
    const timer=setTimeout(()=>{
      const params=new URLSearchParams({q:query,saved:savedOnly?"1":"0",offset:String(page*24)});
      api("figures?"+params).then(result=>{
        if(active)setData({...result,filter,page});
      }).catch(err=>{if(active)setError(err.message);});
    },query?180:0);
    return ()=>{active=false;clearTimeout(timer);};
  },[query,filter,page,version,savedOnly]);
  useEffect(()=>setPage(0),[filter]);
  async function bookmark(item){
    if(pending)return;
    setPending(item.id);
    try{
      await api("artifacts/"+item.id+"/bookmark","PUT",{saved:!item.saved});
      if(savedOnly && page && data.items.length===1)setPage(p=>p-1);
      refresh(x=>x+1);
    }catch(e){notify(e.message);}finally{setPending(null);}
  }
  const items=data?.filter===filter && data.page===page ? data.items:null;
  return <section className="figure-library" aria-label="我的图解">
    <div className="figure-library-bar">
      <div className="diagram-subjects" role="group" aria-label="筛选我的图解">
        <button aria-pressed={!savedOnly} onClick={()=>setSavedOnly(false)}><Clock3/>最近生成</button>
        <button aria-pressed={savedOnly} onClick={()=>setSavedOnly(true)}><Bookmark/>已收藏</button>
      </div>
      <span>打开图解，回到原来的讲解和实验</span>
    </div>
    {error?<p role="alert">{error} <button onClick={()=>refresh(x=>x+1)}>重试</button></p>
      :!items?<p role="status">正在读取图解…</p>
      :!items.length?<div className="figure-library-empty">
        <FolderOpen size={28}/>
        <h2>{query?"没有符合搜索条件的图解":savedOnly?"还没有收藏图解":"在这里接着上次的实验"}</h2>
        <p>{query?"试试图解标题、课题名或原问题中的词。":savedOnly?"在画布右上方点击书签，就能在这里找到它。":"在对话中生成的画布会自动出现在这里。"}</p>
        {!query && <button onClick={savedOnly?()=>setSavedOnly(false):discover}>{savedOnly?"查看最近生成":"去选一个问题"} <ArrowUpRight size={15}/></button>}
      </div>:<>
        <div className="figure-library-grid">
          {items.map(item=>{
            const [Icon,label,tone]=figureStyle(item);
            return <article key={item.id} data-tone={tone}>
              <button className="figure-resume" onClick={()=>resume(item)} title={item.question||item.title}>
                <span className="figure-category"><Icon size={17}/>{label}</span>
                <strong>{item.title}</strong>
                <span className="figure-query">{item.question||item.chatTitle}</span>
                <span className="figure-meta">{date.format(item.created)}{item.project?" · "+item.project:""}
                  {item.readings>0?" · "+item.readings+" 次测量":""}<ArrowUpRight size={15}/></span>
              </button>
              <button className="icon bookmark-figure" aria-label={(item.saved?"取消收藏 · ":"收藏 · ")+item.title} aria-pressed={!!item.saved}
                disabled={!!pending} onClick={()=>bookmark(item)}><Bookmark size={16} fill={item.saved?"currentColor":"none"}/></button>
            </article>;
          })}
        </div>
        {(page>0||data.more)&&<nav aria-label="图解翻页">
          <button disabled={!page} onClick={()=>setPage(page-1)}>上一页</button>第 {page+1} 页
          <button disabled={!data.more} onClick={()=>setPage(page+1)}>下一页</button>
        </nav>}
      </>}
  </section>;
}
