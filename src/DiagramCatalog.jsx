import React, { useState } from "react";
import { ArrowUpRight, ChevronRight } from "lucide-react";

// These are editable questions. Generating the diagram follows the same path
// as typing it in chat, independent of which MCP tools have been installed.
export const diagramPrompts = [
  ["light", "物理", "光的波粒二象性", "用实验讲解光的波粒二象性。能让我一个一个发射光子，看双缝条纹怎样出现，再用光电效应验证吗？", "双缝干涉 单光子 光电效应 遏止电压 光学"],
  ["polarized", "物理", "偏振片与应力色带", "为什么把透明塑料放在两片偏振片之间，转一转就能看到彩色条纹？我想亲手试试。", "双折射 光弹性 塑料板 光程差 色彩"],
  ["transformer", "信息技术", "Transformer 架构", "讲解一下 Transformer 和 Attention？", "注意力 架构图 QKV 交叉注意力 解码器 原论文"],
  ["mitosis", "生物", "有丝分裂", "画出有丝分裂各期，后期染色体数为什么会加倍？", "细胞 染色单体 DNA"],
  ["lens", "物理", "凸透镜成像", "凸透镜焦距 10 厘米，物体多远能成倒立等大的实像？画个光路图。", "透镜 光学 折射 物距 像距 虚像"],
  ["cell", "生物", "动植物细胞", "动物细胞和植物细胞的结构有什么区别？画标注图，让我遮住名称认一认。", "细胞核 叶绿体 线粒体 细胞壁"],
  ["wave", "物理", "水波干涉", "同频同相的两列水波，振幅分别为 2 厘米和 5 厘米，路程差半个波长能完全抵消吗？", "波动 波源 相位差 叠加"],
  ["leaf", "生物", "光合作用与呼吸", "植物白天只有光合作用，到了晚上才呼吸吗？画个昼夜对照。", "叶片 光照 光补偿点 二氧化碳"],
  ["dice", "数学", "条件概率", "掷两枚公平骰子，已知点数和为 8，两个点数相同的概率是多少？画出样本空间。", "随机事件 统计 色子"],
  ["gas", "物理", "理想气体", "一定量理想气体等温压缩，体积从 6 L 压到 2 L，初压 160 kPa，画出压强变化曲线。", "气体定律 等温过程 活塞"],
  ["permutation", "信息技术", "全排列与回溯", "用递归调用栈演示 BBA 的全部排列，重复的结果只算一次。", "算法 排列组合 计算机 编程 数学 去重"],
  ["meiosis", "生物", "减数分裂", "减数第一次分裂和减数第二次分裂各自分开什么？按阶段画图。", "细胞 同源染色体 姐妹染色单体"],
  ["osmosis", "生物", "质壁分离", "植物细胞放在浓盐水里，细胞壁会和液泡一起缩吗？图解质壁分离。", "渗透作用 等渗 高渗 低渗"],
  ["ecology", "生物", "能量金字塔", "草→兔→鹰，生产者同化量为 8000 kJ，每级传递效率为 15%，鹰能获得多少能量？", "生态系统 食物链 营养级"],
  ["compare", "生物", "两种细胞分裂", "按 2n=8，比较有丝分裂和减数分裂各阶段的染色体数和 DNA 含量。", "复制 细胞周期 对比"],
  ["mirror", "物理", "平面镜成像", "一个人站在平面镜前 1.8 米，向前走了 0.45 米。画出光路和人到像的距离。", "光学 虚像 反射"],
  ["pendulum", "物理", "单摆周期", "同一地点，小角度的两个单摆长 36 cm 和 81 cm，摆动周期之比是多少？给我动画。", "摆长 振动 力学"],
  ["statistics", "数学", "平均数与中位数", "成绩是 5、6、6、8、8、9、9、10。画图看看改动最小值对平均数和中位数有什么影响。", "统计 数据分布"],
  ["lunar", "地理", "月相变化", "月亮每晚形状不一样，是因为地球挡住了太阳光吗？画图解释。", "天文 月球 上弦月 下弦月"],
].map(([id,subject,title,sample,tags]) => ({ native: true, id, subject, title, sample, tags }));

const subjects = [...new Set(diagramPrompts.map(item => item.subject))];
function plate(id) {
  const blue = "#3873a9", gold = "#c07532", teal = "#147e6f";
  switch (id) {
    case "polarized":
      return <>
        <circle cx="20" cy="24" r="15" fill="#f0f7f8" stroke={blue}/>
        <circle cx="52" cy="24" r="15" fill="#f0f7f8" stroke={teal}/>
        <path d="M20 12V36M40 24H64" stroke={blue} strokeWidth="2"/>
        {["#cc5875","#e6a541","#189780","#6880bc"].map((c,i)=>
          <path key={c} d={"M"+(24+i*5)+" 34l12 -20"} stroke={c} strokeWidth="4"/>)}
      </>;
    case "light":
      return <>
        <rect x="2" y="20" width="11" height="8" rx="2" fill="#b4cbdd" stroke={blue}/>
        <path d="M14 24L24 16M14 24L24 32" stroke={teal}/>
        <path d="M24 5V13M24 19V29M24 35V43" stroke="#58717b" strokeWidth="3"/>
        {[8,16,24,32].map(r=><path key={r} d={"M28 7Q"+(28+r)+" 24 28 41"} stroke={teal} opacity={1-r/56}/>)}
        {[6,12,18,24,30,36,42].map(y=><path key={y} d={"M56 "+y+"h12"} stroke={teal} strokeWidth="3"/>)}
      </>;
    case "transformer":
      return <>
        <path d="M16 6v30h19V22h18M54 6v36" stroke={teal}/>
        <path d="M31 22h8l-3-3m3 3-3 3" stroke={blue}/>
        {[5,19,33].map((y,i)=><rect key={y} x="42" y={y} width="24" height="9" rx="2.5" stroke={i===1?blue:teal} fill={i===1?"#e8efff":"#e4f4ef"}/>)}
        {[7,21].map(y=><rect key={y} x="4" y={y} width="24" height="9" rx="2.5" stroke={y===7?teal:gold} fill={y===7?"#e4f4ef":"#ffefd9"}/>)}
        <circle cx="16" cy="36" r="2.5" fill={teal}/>
      </>;
    case "mitosis":
    case "meiosis":
    case "compare":
      return <>
        <ellipse cx="36" cy="24" rx="30" ry="20" fill="#f4faf6" stroke="#87b2a6"/>
        <path d="M11 24L28 11M11 24L28 37M11 24H27M61 24L44 11M61 24L44 37M61 24H45" stroke="#a3c4b6" strokeWidth="1.1"/>
        <path d={id==="mitosis"?"M31 11L24 17L31 23M31 25L24 31L31 37":"M24 12L31 23M31 12L24 23M24 26L31 36M31 26L24 36"} stroke={blue} strokeWidth="3.3"/>
        <path d={id==="meiosis"?"M41 12L48 23M48 12L41 23M41 26L48 36M48 26L41 36":"M41 11L48 17L41 23M41 25L48 31L41 37"} stroke={gold} strokeWidth="3.3"/>
      </>;
    case "lens":
      return <>
        <path d="M3 24H69" stroke="#a0b5bf" />
        <path d="M36 2Q26 24 36 46Q46 24 36 2Z" fill="#cde5f7" stroke={blue}/>
        <path d="M10 10H36L62 38L10 10Z" stroke={gold}/>
        <path d="M10 24V10M7 14L10 10L13 14" stroke={teal} strokeWidth="2.6"/>
        <path d="M62 24V38M59 34L62 38L65 34" stroke={blue} strokeWidth="2.6"/>
      </>;
    case "cell":
    case "osmosis":
      return <>
        <rect x="6" y="5" width="60" height="38" rx="11" stroke={teal} fill="#eff7eb" strokeWidth="2.2"/>
        <rect x={id==="cell"?10:16} y={id==="cell"?9:13} width={id==="cell"?52:40} height={id==="cell"?30:22} rx="9" stroke="#b58253" fill="#fff8df"/>
        <ellipse cx="33" cy="24" rx="12" ry="8" fill="#d1e8f7" stroke={blue}/>
        <circle cx="49" cy="27" r="4.2" fill="#afa0bf" stroke="#75638a"/>
      </>;
    case "wave":
      return [24,48].map((x,i)=><g key={x} stroke={i?teal:blue}>
        {[8,14,20].map(r=><circle key={r} cx={x} cy="24" r={r} opacity={1-r/40}/>)}
        <circle cx={x} cy="24" r="2" fill={i?teal:blue}/>
      </g>);
    case "leaf":
      return <>
        <path d="M18 35C8 14 34 9 54 6Q54 43 18 35Z" fill="#d7ecce" stroke="#5a9661"/>
        <path d="M10 43L46 14M24 31L24 21M32 25L32 16M32 25L43 25M23 32L34 32" stroke={teal}/>
        <path d="M7 10H21M17 6L21 10L17 14M49 37H65M61 33L65 37L61 41" stroke={blue}/>
      </>;
    case "dice":
      return [0,1].map(i=><g key={i} transform={i?"translate(45 27) rotate(13)":"translate(23 20) rotate(-14)"}>
        <rect x="-14" y="-14" width="28" height="28" rx="6" fill="white" stroke={i?blue:teal}/>
        {(i?[[-6,-6],[6,6],[-6,6],[6,-6],[0,0]]:[[-6,-6],[0,0],[6,6]]).map(([x,y])=><circle key={x+","+y} cx={x} cy={y} r="2.4" stroke="none" fill={i?blue:teal}/>)}
      </g>);
    case "gas":
      return <>
        <path d="M9 4V42H66M14 8Q16 34 62 35" stroke={blue}/>
        <path d="M23 24V42M46 33V42" stroke="#91a4ad" strokeDasharray="2 3"/>
        <circle cx="23" cy="24" r="3" stroke={gold} fill={gold}/><circle cx="46" cy="33" r="3" fill={teal} stroke={teal}/>
      </>;
    case "permutation":
      return <>
        <path d="M9 24L32 12L58 6M9 24L32 36L58 40M32 12L58 22" stroke="#729594"/>
        {[[9,24],[32,12],[32,36],[58,6],[58,22],[58,40]].map(([x,y],i)=><circle key={y} cx={x} cy={y} r={i?4:5} stroke="none" fill={i<3?teal:gold}/>)}
      </>;
    case "ecology":
      return <path d="M36 4L44 15H28ZM25 20H47L53 28H19ZM16 33H56L63 42H9Z" stroke={teal} fill="#d5ebd1"/>;
    case "mirror":
      return <>
        <path d="M36 4V44" stroke={blue} strokeWidth="3"/>
        <path d="M11 35V12M7 18L11 12L15 18" stroke={teal} strokeWidth="2.5"/>
        <path d="M11 12L36 27L12 42" stroke={gold}/>
        <path d="M36 27L61 12V35" stroke={blue} strokeDasharray="3 3"/>
      </>;
    case "pendulum":
      return <>
        <path d="M12 5H60M36 5L17 34M36 5V39" stroke="#55738d"/>
        <path d="M17 34Q36 45 55 34L36 5" stroke="#79a9c4" strokeDasharray="3 3"/>
        <circle cx="17" cy="34" r="6" fill={blue} stroke="none"/>
        <circle cx="36" cy="39" r="5" fill={teal} stroke="none"/>
      </>;
    case "statistics":
      return <>
        <path d="M6 42H66" stroke="#8ea7aa"/>
        {[8,15,26,26,33].map((h,i)=><path key={i} d={"M"+(13+11*i)+" 38v-"+h} stroke={i===2?gold:teal} strokeWidth="7"/>)}
      </>;
    case "lunar":
      return <>
        <circle cx="36" cy="24" r="20" fill="#365a78" stroke="none"/>
        <path d="M36 4a20 20 0 0 1 0 40Q54 24 36 4" fill="#fff0be" stroke="none"/>
      </>;
  }
}

export function DiagramCatalog({ search, showAll, expand, choose, loading }) {
  const [subject, setSubject] = useState(null);
  const matches = diagramPrompts.filter(item => {
    const text = [item.title,item.subject,item.sample,item.tags,"绘语原生图解"].join(" ").toLowerCase();
    return search.every(term => text.includes(term));
  });
  if (!matches.length) return null;
  const filtered = showAll && subject ? matches.filter(item => item.subject === subject) : matches;
  const visible = showAll || search.length ? filtered : filtered.slice(0,4);
  return (
    <section className="diagram-catalog" aria-label="原生图解">
      <div className="catalog-heading">
        <h2>原生图解 <span>{filtered.length}</span></h2>
        {visible.length < filtered.length && <button onClick={expand}>全部图解<ChevronRight size={15}/></button>}
      </div>
      <p>选一个问题填入新对话，发送后看图。</p>
      {showAll && <div className="diagram-subjects" role="group" aria-label="筛选图解学科">
        {[null,...subjects].map(value=><button key={value || "all"} aria-pressed={subject===value}
          onClick={()=>setSubject(value)}>{value || "全部学科"}</button>)}
      </div>}
      {!filtered.length && <button className="diagram-clear" onClick={()=>setSubject(null)}>当前学科无匹配，查看全部学科</button>}
      <div className="diagram-grid">
        {visible.map(item=><button key={item.id} className="diagram-entry" data-subject={item.subject}
          disabled={loading} onClick={()=>choose(item)} aria-label={"填入提问 · "+item.title} aria-description={item.sample} title={item.sample}>
          <svg aria-hidden="true" viewBox="0 0 72 48" strokeWidth="1.65" fill="none" strokeLinecap="round" strokeLinejoin="round">{plate(item.id)}</svg>
          <span className="diagram-copy">
            <span className="diagram-title"><b>{item.title}</b><span>填入提问<ArrowUpRight size={13}/></span></span>
            <span className="diagram-question">{item.sample}</span>
          </span>
        </button>)}
      </div>
    </section>
  );
}
