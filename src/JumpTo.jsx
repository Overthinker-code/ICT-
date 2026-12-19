import React, {useId, useLayoutEffect, useRef, useState} from "react";
import {ArrowRight, BookOpen, BookOpenCheck, Brain, CalendarDays, Folder, GalleryVerticalEnd, MessageSquare, Search, Settings, SquarePen, UserRound, X} from "lucide-react";
import {diagramPrompts} from "./DiagramCatalog.jsx";

const clean=s=>s.normalize("NFKC").toLowerCase().replace(/\s+/g,"");
export default function JumpTo({state,openChat,project,example,navigate,browse,close}){
  const dialog=useRef(null), input=useRef(null), uid=useId();
  const [search,edit]=useState(""),[index,select]=useState(0);
  useLayoutEffect(()=>{
    const node=dialog.current;
    node.showModal();
    input.current.focus();
    return ()=>node.close();
  },[]);
  const q=clean(search);
  const hidden=new Set(state.projects.filter(p=>p.deleted||p.archived).map(p=>p.id));
  const match=({name,tags=""})=>clean(name+" "+tags).includes(q);
  const recent=state.chats.filter(c=>!c.deleted&&!c.archived&&!hidden.has(c.project))
    .map(c=>({name:c.title||"新对话",icon:MessageSquare,group:"对话",open:()=>openChat(c)})).filter(match);
  const projects=state.projects.filter(p=>!hidden.has(p.id))
    .map(p=>({name:p.name,icon:Folder,group:"课题",open:()=>project(p.id)})).filter(match);
  const actions=[
    ["新对话","新建 提问 new chat",SquarePen,()=>project(null)],
    ["我的图解","收藏 记录 图解库",GalleryVerticalEnd,()=>browse("library")],
    ["探索图解","实验 示例 工具中心",BookOpen,()=>browse("diagrams")],
    ["学习计划","规划 今日建议 推荐 进度 plan",CalendarDays,()=>navigate("profile",4)],
    ["错题本","个人错题本 复习 订正 mistakes",BookOpenCheck,()=>navigate("profile",1)],
    ["学习记忆","个性化记忆 学习目标 偏好 memory",Brain,()=>navigate("profile",0)],
    ["学习指令","长期讲解要求 个人指令 instructions",BookOpen,()=>navigate("profile",2)],
    ["个人主页","学习记录 学习概览 足迹 profile",UserRound,()=>navigate("profile")],
    ["设置","头像 偏好 字号 模型",Settings,()=>navigate("settings")],
  ].map(([name,tags,icon,open])=>({name,tags,icon,open,group:"前往"})).filter(match);
  const prompts=diagramPrompts.map(t=>({name:t.title,tags:t.tags+" "+t.sample+" "+t.subject,
    icon:BookOpen,group:t.subject+"示例",open:()=>example(t)})).filter(match);
  const list=q?[...actions.filter(a=>clean(a.name)===q),...recent,...projects,...actions.filter(a=>clean(a.name)!==q),...prompts]
    :[...recent.slice(0,4),...projects.slice(0,2),...actions,...prompts.slice(0,3)];
  const active=Math.max(0,Math.min(index,list.length-1));
  const key=i=>uid+"-"+i;
  const run=item=>{if(item){close();item.open();}};
  useLayoutEffect(()=>{document.getElementById(key(active))?.scrollIntoView({block:"nearest"});},[active,search]);
  function press(e){
    if(e.nativeEvent.isComposing||e.keyCode===229||!list.length)return;
    if(e.key==="ArrowDown"||e.key==="ArrowUp"){
      e.preventDefault();select((active+(e.key==="ArrowDown"?1:-1)+list.length)%list.length);
    } else if(e.key==="Enter"){e.preventDefault();run(list[active]);}
  }
  return <dialog className="find-study" aria-label="快速查找" ref={dialog} onCancel={close} onClick={e=>{if(e.target===e.currentTarget)close();}}>
    <div className="find-query"><Search size={20}/><input type="text" ref={input} value={search}
      onChange={e=>{edit(e.target.value);select(0);}} role="combobox" aria-label="搜索对话、课题和图解示例"
      aria-description="也可输入学习计划、错题本、学习记忆等页面名称。"
      placeholder="搜索对话、课题、图解或页面" onKeyDown={press} aria-expanded="true" aria-controls={uid}
      aria-activedescendant={list.length?key(active):undefined} autoComplete="off"/>
      <button type="button" className="icon" onClick={close} aria-label="关闭快速查找"><X size={18}/></button>
    </div>
    <div className="find-list" role="listbox" id={uid} aria-label="匹配结果">
      {list.map(({name,group,icon:Icon},i)=><div key={key(i)} id={key(i)} role="option" aria-selected={active===i}
        onMouseDown={e=>e.preventDefault()} onClick={()=>run(list[i])}>
        <Icon size={16}/><span>{name}</span><small>{group}</small><ArrowRight size={14}/>
      </div>)}
      {!list.length&&<p>没有匹配结果，试试别的关键词。</p>}
    </div>
    <footer>↑ ↓ 选择　↵ 打开　Esc 关闭<span>示例会填入提问框</span></footer>
  </dialog>;
}
