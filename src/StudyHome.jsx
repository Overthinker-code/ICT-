import React, {useEffect, useState} from "react";
import {ArrowUpRight, Bookmark, Check, ChevronRight, CircleDot, Clock3, MoveHorizontal,
  NotebookPen, Orbit, SlidersHorizontal, Sparkles, Sigma} from "lucide-react";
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

export default function StudyHome({state,mutate,actions,goal,latest,resume,openStudyPrompt,openFigure,select}){
  const [info,setInfo]=useState(null),[version,retry]=useState(0);
  useEffect(()=>{
    let current=true;
    Promise.all([api("study/week"),api("figures?saved=1"),api("figures")])
      .then(([week,bookmarks,recent])=>{if(current)setInfo({days:week.days,saved:bookmarks.items,items:recent.items});})
      .catch(error=>{if(current)setInfo({error:error.message});});
    return ()=>{current=false};
  },[state.accountKey,version]);
  const [onlySaved,setOnlySaved]=useState(false);
  const figures=onlySaved?info?.saved:info?.items;
  const count=state.reviewCounts;
  const active=state.memories.filter(m=>!m.paused&&(!m.expires_at||m.expires_at>Date.now())).length;
  return <div className="study-home">
    <div className="home-next">
      {goal && <div className="study-aim"><CircleDot size={15}/> 当前目标　{goal.value}</div>}
      {state.today.length>0 && <StudyPlan items={state.today} {...actions}/>}
      {latest && <button className="home-resume" onClick={()=>resume(latest)}>
        <Clock3 size={19}/><span><small>继续上次的对话</small><strong>{latest.title}</strong></span><ArrowUpRight size={19}/>
      </button>}
      <QuickLab open={openStudyPrompt}/>
      {info?.items?.length>0 && <section className="recent-figures">
        <header><h2>我的图解</h2><button aria-pressed={onlySaved} onClick={()=>setOnlySaved(!onlySaved)}>
          <Bookmark size={15}/>{onlySaved?"查看最近":"只看收藏"}</button></header>
        {!figures.length&&<p>点画布右上角的书签，就能把图解放在这里。</p>}
        {figures.slice(0,3).map(item=>{
          const Icon=item.server==="math"?Sigma:item.server==="physics"?Orbit:Sparkles;
          return <button key={item.id} onClick={()=>openFigure(item)}>
            <Icon size={16}/><span>{item.title}</span><small>{item.project||item.chatTitle}</small><ChevronRight size={15}/>
          </button>;
        })}
      </section>}
    </div>
    <aside className="study-desk">
      {info?.error?<p role="alert">{info.error}<button onClick={()=>retry(v=>v+1)}>重试</button></p>:
        info?<Week days={info.days} goal={state.preferences.weeklyDays} mutate={mutate}/>:<p role="status">正在读取学习记录…</p>}
      <section className="home-review">
        <header><h2>错题复习</h2><button onClick={()=>select(1)}>打开错题本 <ChevronRight size={13}/></button></header>
        {count.total?<><p>待复习 <b>{count.pending}</b> 题</p>
          <progress value={count.total-count.pending} max={count.total} aria-label="变式已答对"/>
          <small>{count.total-count.pending} 道已答对变式，共收录 {count.total} 道</small>
        </>:<p>可以收录自己的错题，或先做一道自测。答错的题会留在这里。</p>}
        <button className="home-practice" onClick={actions.startPractice}><NotebookPen size={15}/>选择自测主题</button>
      </section>
      <EvidenceList items={state.learningEvidence}/>
      <section className="home-tuning">
        <h2>讲解偏好</h2>
        <button onClick={()=>select(0)}>学习记忆 <small>{!state.user.auto?"已停用":active?active+" 条可用":"设置偏好"}</small><ChevronRight size={14}/></button>
        <button onClick={()=>select(2)}>学习指令 <small>{state.user.instructions?"已设置":"自定义"}</small><ChevronRight size={14}/></button>
      </section>
    </aside>
  </div>;
}
