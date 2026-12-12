import React, {useEffect, useState} from "react";
import {ArrowUpRight, Bookmark, Check, ChevronRight, CircleDot, Clock3, MoveHorizontal,
  NotebookPen, Orbit, RotateCcw, SlidersHorizontal, Sparkles, Sigma} from "lucide-react";
import {StudyPlan, EvidenceList} from "./StudyPlan.jsx";
import {api} from "./api.js";

const format=n=>Number(n.toFixed(2));

// These small diagrams are live controls for the question, not saved answers.
// The same parameters become explicit givens when the student opens the lesson.
function QuickLab({open}){
  const [physics,setPhysics]=useState(false);
  const [angle,setAngle]=useState(35);
  const [radius,setRadius]=useState(5);
  const rad=angle*Math.PI/180, range=40*Math.sin(2*rad), peak=20*Math.sin(rad)**2;
  const distance=Math.sqrt(radius*radius-9);
  const next=()=>physics
    ?open("flight-"+angle,"斜抛一个小球，初速 20 m/s，仰角 "+angle+"°，落点与抛出点等高，忽略空气阻力，g 取 10。画轨迹，标出最高点和落点。")
    :open("focus-"+radius,"已知椭圆 x²/"+radius**2+"+y²/9=1，画出焦点，拖动椭圆上的 P 验证到两焦点的距离之和。");
  const x=26+range*7.8,y=178-peak*7.8,mid=(26+x)/2;
  return <section className="starter-plot" aria-label="实验预览">
    <div className="starter-topic">
      <div className="starter-switch" role="group" aria-label="预览学科">
        {["数学","物理"].map((s,i)=><button key={s} aria-pressed={physics===!!i} onClick={()=>setPhysics(!!i)}>{s}</button>)}
      </div>
      <h2>{physics?"怎样让球飞得更远？":"两个焦点能离多远？"}</h2>
      <p>{physics?"保持初速 20 m/s，改变抛射角，观察最高点和落点。":"短半轴保持 3，拉长椭圆，看看焦点如何移动。"}</p>
      <button className="primary" onClick={next}>带入对话 <ArrowUpRight size={16}/></button>
    </div>
    <div className="starter-graphic">
      <svg viewBox="0 0 364 200" role="img" aria-label={physics?"抛体轨迹，射程 "+format(range)+" 米":"椭圆，焦距 "+format(2*distance)}>
        <defs><pattern id="preview-dots" x="1" y="1" width="16" height="16" patternUnits="userSpaceOnUse">
          <circle cx="2" cy="2" r=".9" fill="#c3dcd5"/></pattern></defs>
        <rect width="364" height="190" fill="url(#preview-dots)"/>
        {physics?<g>
          <path d="M10 178H354" stroke="#6d9692"/>
          <path d={"M26 178Q"+mid+" "+(2*y-178)+" "+x+" 178"} fill="none" stroke="#0d756a" strokeWidth="2.4"/>
          <path d={"M"+mid+" "+y+"V178"} stroke="#74a6a0" strokeDasharray="4 5"/>
          <circle cx={mid} cy={y} r="5" fill="#0e7669"/><circle cx={x} cy={178} r="5" fill="#ac611f"/>
          <text x={mid+11} y={y-5}>高 {format(peak)} m</text>
          <text x={mid} y="196" textAnchor="middle">射程 {format(range)} m</text>
        </g>:<g transform="translate(182 101)">
          <path d="M-172 0H172M0-92V92" stroke="#96bcb4"/>
          <ellipse rx={19*radius} ry="57" fill="#def0ea" fillOpacity=".63" stroke="#0f7167" strokeWidth="2.4"/>
          <path d={"M"+(-19*distance)+" 0L0 -57L"+19*distance+" 0"} stroke="#5083a2" strokeWidth="1.8" fill="none"/>
          <circle cx="0" cy="-57" r="4" fill="#126a62"/>
          <text x="0" y="-68" textAnchor="middle">P</text>
          {[-1,1].map(i=><g key={i} transform={"translate("+(i*19*distance)+" 0)"}>
            <circle r="4.5" fill="#b75d29"/><text y="20" textAnchor="middle">{i<0?"F₁":"F₂"}</text>
          </g>)}
          <text y="85" textAnchor="middle">焦距 {format(2*distance)}</text>
        </g>}
      </svg>
      <label><MoveHorizontal size={15}/>{physics?"抛射角":"长半轴"}
        <input type="range" aria-label={physics?"预览抛射角":"预览长半轴"} min={physics?15:4} max={physics?75:8}
          step={physics?5:1} value={physics?angle:radius} onChange={e=>(physics?setAngle:setRadius)(Number(e.target.value))}/>
        <output>{physics?angle+"°":radius}</output>
      </label>
    </div>
  </section>;
}

function Week({days,goal,mutate}){
  const [change,edit]=useState(false),[busy,setBusy]=useState(false);
  const [picked,setPicked]=useState(6);
  const n=days.filter(day=>day.questions+day.attempts>0).length;
  const day=days[picked];
  return <section className="week-strip">
    <header><h2>近七天</h2><button aria-expanded={change} onClick={()=>edit(!change)}>
      {goal?"目标 "+goal+" 天":"设置目标"} <SlidersHorizontal size={13}/></button></header>
    <p>已学习 <b>{n}</b> 天{goal>0 && (n>=goal?"，已达成目标":"，离目标还差 "+(goal-n)+" 天")}</p>
    {change?<div className="week-choose">
      <label>七天内希望学习几天
        <select aria-label="每周学习天数" value={goal} disabled={busy} onChange={async e=>{
          setBusy(true);
          try{if(await mutate("preferences","PUT",{weeklyDays:Number(e.target.value)}))edit(false);}
          finally{setBusy(false);}
        }}>{Array.from({length:8},(_,v)=><option key={v} value={v}>{v?v+" 天":"不设目标"}</option>)}</select>
      </label><small>完成一次提问或提交一次作答，当天就计入。</small>
    </div>:<>
      <div className="week-days" role="group" aria-label="查看每日学习记录">{days.map(({start,questions,attempts},i)=>{
        const date=new Date(start),stamp=(date.getMonth()+1)+" 月 "+date.getDate()+" 日";
        const active=questions+attempts>0;
        return <button key={start} aria-label={stamp+"，"+questions+" 次提问，"+attempts+" 次作答"} className={active?"studied":""}
          aria-pressed={i===picked} onClick={()=>setPicked(i)}>
          <small>{i===6?"今":"日一二三四五六"[date.getDay()]}</small>
          <span>{active?<Check size={15}/>:date.getDate()}</span>
        </button>;
      })}</div>
      <small role="status">{day && (picked===6?"今天":new Date(day.start).toLocaleDateString("zh-CN",{month:"long",day:"numeric"}))}　
        {day.questions} 次提问 · {day.attempts} 次作答</small>
    </>}
  </section>;
}

function GoalLine({ goal, state, resume, openGoal, manageGoals }) {
  const [draft,setDraft]=useState("");
  const [editing,setEditing]=useState(false);
  const target=draft.trim();
  const source=goal && state.chats.find(chat=>chat.id===goal.origin_chat&&!chat.deleted&&!chat.archived);
  const subject=goal?.project && state.projects.find(p=>p.id===goal.project);
  if (!goal || editing) return openGoal && (
    <form className="desk-goal draft-goal" onSubmit={e=>{
      e.preventDefault();
      if (target.length>=2) openGoal("我的学习目标是"+target+"。请先用一道简短的问题检查我的基础，再根据我的回答安排下一步。",null);
    }}>
      <header><label htmlFor="target-draft">{editing?"换个学习目标":"今天想学什么？"}</label>
        {editing && <button type="button" onClick={()=>setEditing(false)}>取消</button>}
      </header>
      <div><input id="target-draft" maxLength={80} required minLength={2} placeholder="例如，弄懂电势与电势能的区别"
        value={draft} onChange={e=>setDraft(e.target.value)}/>
        <button className="primary" disabled={target.length<2}>开始提问 <ArrowUpRight size={15}/></button>
      </div>
      <small>先生成一条提问草稿。{state.user.auto?"发送后，绘语会在开启记忆的对话中记录目标。":"自动记忆已关闭，目标只用于本次对话。"}</small>
    </form>
  );
  return <section className="desk-goal">
    <header><small><CircleDot size={15}/>当前目标{subject?" · "+subject.name:""}</small>
      <button onClick={manageGoals}>管理目标 <ChevronRight size={13}/></button>
    </header>
    <h2>{goal.value}</h2>
    <div>
      {openGoal && <button className="primary" onClick={()=>openGoal("围绕我的目标「"+goal.value+"」，先用一道小题检查我的理解，等我回答后再帮我查漏补缺。",goal.project)}>
        按目标练习 <ArrowUpRight size={15}/>
      </button>}
      {source && <button onClick={()=>resume(source,null,undefined,goal.origin_message)}>回到目标对话</button>}
      {openGoal && <button onClick={()=>setEditing(true)}>新目标</button>}
    </div>
  </section>;
}

// Keep the calendar independent of the library. A failed library request must
// not hide valid study days, or replace them with zeroes.
function ActivityWeek({goal,mutate}) {
  const [result,setResult]=useState(null);
  const [version,retry]=useState(0);
  useEffect(()=>{
    let current=true;
    api("study/week").then(data=>{if(current)setResult(data)})
      .catch(err=>{if(current)setResult({error:err.message})});
    return ()=>{current=false};
  },[version]);
  if (!result) return <p role="status">正在读取学习记录…</p>;
  if (result.error) return <p role="alert">{result.error} <button onClick={()=>{setResult(null);retry(n=>n+1)}}>重试</button></p>;
  return <Week days={result.days} goal={goal} mutate={mutate}/>;
}

function FigureShelf({openFigure}) {
  const [saved,setSaved]=useState(false);
  const [offset,setOffset]=useState(0);
  const [expanded,expand]=useState(false);
  const [result,setResult]=useState(null);
  const [version,retry]=useState(0);
  useEffect(()=>{
    let current=true;
    api("figures?offset="+offset+(saved?"&saved=1":""))
      .then(data=>{if(current)setResult(prev=>({
        items:offset?[...(prev?.items??[]),...data.items]:data.items,more:data.more
      }))})
      .catch(err=>{if(current)setResult(prev=>({...prev,error:err.message}))});
    return ()=>{current=false};
  },[offset,saved,version]);
  if (!saved && result?.items?.length===0) return null;
  const rows=result?.items||[];
  const next=()=>{setResult(prev=>({...prev,loading:true}));setOffset(rows.length)};
  return <section className="recent-figures">
    <header><h2>我的图解</h2>
      <button aria-pressed={saved} onClick={()=>{setResult(null);setOffset(0);expand(false);setSaved(!saved)}}>
        <Bookmark size={14} fill={saved?"currentColor":"none"}/>{saved?"查看最近":"只看收藏"}
      </button>
    </header>
    {!result ? <p role="status">正在读取图解…</p> : result.error ?
      <p role="alert">{result.error} <button onClick={()=>{setResult(prev=>({...prev,error:null,loading:true}));retry(n=>n+1)}}>重试</button></p> :
      !rows.length && <p>在画布右上角点书签，就能在这里找到收藏的图解。</p>}
    {rows.slice(0,expanded?undefined:3).map(item=>{
      const Icon=item.server==="math"?Sigma:item.server==="physics"?Orbit:Sparkles;
      return <button className="figure-jump" key={item.id} title={item.question||item.title} onClick={()=>openFigure(item)}>
        <i><Icon size={17}/></i><span>{item.title}</span>
        <small>{item.readings>0?item.readings+" 次测量":item.project||item.chatTitle}</small>
        {!!item.saved&&<Bookmark aria-label="已收藏" size={13} fill="currentColor"/>}
        <ChevronRight size={15}/>
      </button>;
    })}
    {rows.length>3 && <footer><button onClick={()=>expand(!expanded)}>{expanded?"收起":"展开更多"}</button>
      {expanded && result.more && !result.error && <button onClick={next} disabled={result.loading}>{result.loading?"正在读取…":"加载更多"}</button>}</footer>}
  </section>;
}

function PracticeTrail({state,resume}) {
  const [all,setAll]=useState(false);
  const chats=new Map(state.chats.filter(c=>!c.deleted).map(c=>[c.id,c]));
  const rows=state.attempts.filter(a=>chats.has(a.chat));
  if (!rows.length) return null;
  return <section className="practice-trail">
    <header><h2>复习轨迹</h2>
      {rows.length>3 && <button aria-expanded={all} onClick={()=>setAll(!all)}>{all?"收起":"展开更多"}</button>}
    </header>
    {rows.slice(0,all?undefined:3).map(a=>{
      const status=a.correct===1?"已答对":a.correct===0?"需订正":"待核对";
      const kind=({variant:"同类变式",transfer:"迁移验证",repeat:"原题重做"})[a.practice_kind];
      return <button key={a.id} title={a.prompt} onClick={()=>resume(chats.get(a.chat),a.id)}>
        <time>{new Date(a.graded_at??a.created).toLocaleDateString("zh-CN",{month:"numeric",day:"numeric"})}</time>
        <span>{a.topic}{kind?" · "+kind:""}</span>
        <small data-mark={a.correct}>{status}</small>
        <ChevronRight size={15}/>
      </button>;
    })}
  </section>;
}

export default function StudyHome({state,mutate,actions,goal,latest,resume,openStudyPrompt,openGoal,openFigure,select,openReview,manageGoals}){
  const count=state.reviewCounts;
  const active=state.memories.filter(m=>!m.paused&&(!m.expires_at||m.expires_at>Date.now())).length;
  const populated=latest || count.total>0;
  return <div className="study-home">
    <div className="home-next">
      <GoalLine {...{goal,state,resume,openGoal,manageGoals}}/>
      {latest && <button className="home-resume" onClick={()=>resume(latest)}>
        <Clock3 size={17}/><span><small>继续上次的对话</small><strong>{latest.title}</strong></span><ArrowUpRight size={17}/>
      </button>}
      {state.today.length>0 && <StudyPlan items={state.today} {...actions}/>}
      {populated && <FigureShelf openFigure={openFigure}/>}
      {populated ? <details className="more-starters"><summary>试一个交互实验</summary>
        <QuickLab open={openStudyPrompt}/></details> : <QuickLab open={openStudyPrompt}/>}
    </div>
    <aside className="study-desk">
      <ActivityWeek goal={state.preferences.weeklyDays} mutate={mutate}/>
      <section className="home-review">
        <header><h2>错题复习</h2><button onClick={()=>select(1)}>打开错题本 <ChevronRight size={13}/></button></header>
        {count.total?<><p>待复习 <b>{count.pending}</b> 题</p>
          <small>共收录 {count.total} 题，{count.total-count.pending} 题已答对变式</small>
        </>:<p>收录自己的错题，或先做一道自测。答错的题会留在这里。</p>}
        {count.pending>0?<button className="home-practice" onClick={openReview}><RotateCcw size={15}/>回想待复习题</button>:
          <button className="home-practice" onClick={actions.startPractice}><NotebookPen size={15}/>选择自测主题</button>}
      </section>
      <PracticeTrail state={state} resume={resume}/>
      <EvidenceList items={state.learningEvidence}/>
      <section className="home-tuning">
        <h2>讲解偏好</h2>
        <button onClick={()=>select(0)}>学习记忆 <small>{!state.user.auto?"已停用":active?active+" 条可用":"设置偏好"}</small><ChevronRight size={14}/></button>
        <button onClick={()=>select(2)}>学习指令 <small>{state.user.instructions?"已设置":"自定义"}</small><ChevronRight size={14}/></button>
      </section>
    </aside>
  </div>;
}
