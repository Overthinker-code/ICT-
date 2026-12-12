import React, { useState } from "react";
import { ArrowUpRight, ChevronRight, Shuffle } from "lucide-react";

// These are editable questions, not stored answers. Keep the ids stable for
// shared example links and the separate draft attached to each question.
export const diagramPrompts = [
  ["light", "物理", "光的波粒二象性", "用实验讲解光的波粒二象性。能让我一个一个发射光子，看双缝条纹怎样出现，再用光电效应验证吗？", "双缝干涉 单光子 光电效应 遏止电压 光学"],
  ["polarized", "物理", "偏振片与应力色带", "为什么把透明塑料放在两片偏振片之间，转一转就能看到彩色条纹？我想亲手试试。", "双折射 光弹性 塑料板 光程差 色彩"],
  ["transformer", "信息技术", "Transformer 架构", "讲解一下 Transformer 和 Attention？", "注意力 架构图 QKV 交叉注意力 解码器 原论文"],
  ["mitosis", "生物", "有丝分裂", "画出有丝分裂各期，后期染色体数为什么会加倍？", "细胞 染色单体 DNA"],
  ["incline", "物理", "斜面的静摩擦", "斜面上的物块会一直静止吗？让我拖动斜面角度，观察支持力、摩擦力和滑动过程。", "斜面 摩擦角 临界角 动摩擦力 力学 受力分析"],
  ["charges", "物理", "场强和电势", "把两个等量异号点电荷放在一起，中点的场强和电势都为零吗？画出电场线和等势线，让我拖动试试。", "双点电荷 电场强度 电势差 静电学"],
  ["monotonic", "数学", "切线与极值", "函数 f(x)=x³-3x 在哪里递增和递减？让我拖动切点，观察导数的符号和极值。", "三次函数 导数 微积分 单调性 极大值 极小值 x^3"],
  ["integral", "数学", "定积分与面积", "用矩形演示定积分，f(x)=x²−4，在 [-3,3] 上正负面积各是多少？净面积和总面积一样吗？", "黎曼和 积分上下限 微积分 矩形分割 面积累加 有向面积"],
  ["seasons", "地理", "四季和昼长", "为什么有四季？想拖动地球看看南北半球的昼夜长短怎么变。", "太阳 公转 天文 黄赤交角 回归线 春分 夏至 秋分 冬至"],
  ["diffusion", "物理", "墨水扩散", "向一杯清水滴入墨水，为什么不搅拌也能散开？我想看粒子的变化。", "分子热运动 随机运动 水温 扩散系数 布朗运动"],
  ["spring", "物理", "竖直弹簧振子", "物体挂在竖直弹簧下静止，为什么振动时不能从原长算位移？画运动看看。", "简谐运动 力学 平衡位置 振幅 周期"],
  ["prism", "物理", "三棱镜色散", "为什么三棱镜能把白光分成好多颜色？搭个实验给我看。", "光学 光谱 折射率 色光 偏向角"],
  ["eclipses", "地理", "日食与月食", "教我分辨日食和月食，能把三个天体真的摆出来转一下吗？", "轨道夹角 太阳 地球 月球 阴影 天文"],
  ["triangle", "数学", "勾股定理", "勾股定理到底是怎么通过拼图来证明的？让我操作一下。", "几何 面积 拼接 直角三角形 弦图"],
  ["sort", "信息技术", "插入排序", "能演示一下插入排序怎么一步步排 [9,1,6,1,0,-3] 吗？我不想只看代码。", "算法 数组 编程 数据结构"],
  ["frame", "物理", "折射与视深", "一半浸在水里的筷子看起来弯了，能画光路给我看吗？", "筷子 水底 变浅 水面 光学 折射角 视深"],
  ["lever", "物理", "杠杆与支点", "家里的钳子为什么夹东西很省劲？我想移动支点看看。", "力臂 省力 力矩 平衡 杠杆原理"],
  ["pulley", "物理", "动滑轮", "帮我搭一个动滑轮，为什么省一半力，却不能省功？看看绳子和重物怎么动。", "机械 省力 绳长 拉力 功"],
  ["hydraul", "物理", "液压传动", "理发椅踩几下就能把人抬起来，液压是怎么放大力的？想直观看一下。", "帕斯卡 压强 活塞 千斤顶"],
  ["star", "物理", "氢原子能级", "把氢原子从 n=3 跃迁到 n=2 画出来，顺便算发光波长。", "量子 电子 光谱 能量 光子 巴耳末系"],
  ["histogram", "数学", "三门问题", "三门问题，主持人开了一扇门，换不换？能模拟多轮对照胜率吗？", "蒙提霍尔 概率 换门 条件概率 多次试验"],
  ["mountains", "地理", "地形雨", "为什么迎风坡多雨，背风坡干燥？演示空气翻过山时的变化。", "降水 水汽 地形 气流 雨影 天气"],
  ["string", "物理", "弦上的驻波", "吉他弦上不是在传播波吗，怎么会有不动的点？给我看这两个方向的波。", "吉他弦 行波 干涉 波节 波腹 谐波"],
  ["lamps", "物理", "灯泡串联", "讲讲串联两个小灯泡，拧掉其中一个为什么另一个也不亮？画个电路给我看。", "电学 断路 开路 回路 电流 并联"],
  ["bounces", "物理", "小球反复弹跳", "球从 1.8m 高掉下，每次反弹到原来高度的64%，反复反弹的时间怎么计算？想看过程。", "自由落体 落球 反弹高度 力学 恢复系数 等比数列 时间"],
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

const subjects = ["数学","物理","生物","地理","信息技术"];
const illustrations = new Map(diagramPrompts.map(item=>[item.id,item]));
export function DiagramArt({ id }) {
  const drawing=plate(id);
  if (!drawing) return null;
  return <svg className="diagram-art" aria-hidden="true" viewBox="0 0 72 48" strokeWidth="1.65"
    fill="none" strokeLinecap="round" strokeLinejoin="round">{drawing}</svg>;
}

// Previously generated scenes can be reopened even if the current catalog
// doesn't have a matching prompt. Use only the stored scene type for these.
const galleryArt = new Map([
  ["solid","数学",["spatial_construction","solid_dihedral","solid_projection","right_pyramid_sphere","rectangular_pyramid","pyramid_dihedral","pyramid_parallel"]],
  ["ellipse","数学",["ellipse_chord","ellipse_foci"]],
  ["parabola","数学",["quadratic","parabola_line"]],
  ["angle","数学",["unit_circle","vector_complex"]],
  ["trajectory","物理",["projectile","spring_rebound"]],
  ["motion","物理",["mechanics_track","collision_1d","spring_friction_track","spring_capture_track"]],
  ["electric","物理",["circuit_network","circuit"]],
].flatMap(([id,subject,kinds])=>kinds.map(kind=>[kind,{id,subject}])));
const aliases = new Map(Object.entries({
  calculus:"integral", velocity_integral:"integral",
  cellMap:"cell", diceLesson:"dice", interference:"wave",
  double_slit:"light", stress_optics:"polarized", incline_forces:"incline", point_charges:"charges",
  spring_oscillator:"spring", apparent_depth:"frame", polynomial_monotonicity:"monotonic",
  dissection:"triangle", sorting:"sort", monty:"histogram", hydrogen:"star", strings:"string", sample_statistics:"statistics",
}));
export function figureExample({tool,title,sceneType,question}) {
  const kind=sceneType || tool;
  let id=aliases.get(kind) || kind;
  if (kind === "division") id = /有丝.*减数/.test(title) ? "compare" : /减数/.test(title) ? "meiosis" : "mitosis";
  if (kind === "machines") id = /杠杆|支点|钳子/.test(title) ? "lever" : /滑轮/.test(title) ? "pulley" : /液压|帕斯卡/.test(title) ? "hydraul" : null;
  if (["journey","network","sequence"].includes(kind) &&
      /地形雨|迎风坡.{0,16}背风坡|背风坡.{0,16}迎风坡/.test([title,question].join(" "))) id="mountains";
  return illustrations.get(id) || galleryArt.get(kind);
}
function plate(id) {
  const blue = "#3873a9", gold = "#c07532", teal = "#147e6f";
  switch (id) {
    case "integral":
      return <>
        {[8.6,-6.5,-14,-14,-6.5,8.6].map((h,i)=><rect key={i} x={6+i*10} y={24-Math.max(h,0)} width="10" height={Math.abs(h)}
          stroke={h>0?"#70ad9e":"#cc8b41"} fill={h>0?"#b6e6da":"#f8dbb4"}/>)}
        <path d="M2 24H70M36 4V44" stroke="#8098aa" strokeWidth="1.1"/>
        <path d="M6 5Q36 73 66 5" stroke={teal} strokeWidth="2.2"/>
      </>;
    case "bounces":
      return <>
        <path d="M3 42H70" stroke="#93abaa"/>
        <path d="M7 5V42Q19.5 -5.36 32 42Q42 11.68 52 42Q60 22.6 68 42" stroke={blue} strokeWidth="2"/>
        <circle cx="7" cy="5" r="3.5" fill={teal}/>
        <circle cx="19.5" cy="18.32" r="3.5" fill={gold}/>
        <circle cx="42" cy="26.84" r="3.5" fill={gold}/>
        <circle cx="60" cy="32.3" r="3.5" fill={gold}/>
      </>;
    case "solid":
      return <>
        <path d="M7 28L33 6L65 34L41 44Z" fill="#e1f0ea" stroke={teal}/>
        <path d="M33 6L41 44L65 34Z" fill="#accfc7" stroke={teal}/>
        <path d="M7 28L29 21L65 34M29 21L33 6" stroke={blue} strokeDasharray="3 3"/>
        <circle cx="33" cy="6" r="2.6" fill={gold}/>
      </>;
    case "ellipse":
      return <>
        <ellipse cx="36" cy="24" rx="29" ry="16" stroke={teal} fill="#e1f3ee"/>
        <path d="M12 24H60M12 24L43 8.5L60 24" stroke={blue}/>
        {[12,60].map(x=><circle key={x} cx={x} cy="24" r="2.4" fill={blue}/>)}
        <circle cx="43" cy="8.5" r="2.6" fill={gold}/>
      </>;
    case "parabola":
      return <>
        <path d="M4 19H68M36 3V45" stroke="#93abaa"/>
        <path d="M10 6Q36 71 62 6" stroke={teal} strokeWidth="2.3"/>
        {[16,56].map(x=><circle key={x} cx={x} cy="19" r="2.7" fill={gold}/>)}
      </>;
    case "angle":
      return <>
        <circle cx="36" cy="24" r="20" stroke={blue} fill="#e2edf6"/>
        <path d="M9 24H63M36 1V47M48 8V24" stroke="#93abaa"/>
        <path d="M36 24L48 8M43 24A7 7 0 0 0 40.2 18.4" stroke={teal} strokeWidth="2"/>
        <circle cx="48" cy="8" r="2.7" fill={gold}/>
      </>;
    case "trajectory":
      return <>
        <path d="M5 40H67" stroke="#9baebb"/>
        <path d="M9 39Q36 -21 63 39" stroke={blue} strokeWidth="2" strokeDasharray="3 3"/>
        <circle cx="43" cy="11" r="5" fill={gold}/>
        <path d="M9 39L18 19M13 21L18 19L20 25" stroke={teal} strokeWidth="2"/>
      </>;
    case "motion":
      return <>
        <path d="M4 37H68" stroke="#7897a7"/>
        <rect x="8" y="20" width="18" height="16" rx="2" stroke={teal} fill="#c9e7df"/>
        <rect x="46" y="15" width="18" height="21" rx="2" stroke={blue} fill="#ccdeed"/>
        <path d="M10 11H32M27 6L32 11L27 16" stroke={gold} strokeWidth="2.2"/>
      </>;
    case "electric":
      return <>
        <path d="M32 9H8V38H64V9H39M32 4V14M39 2V16" stroke={blue} strokeWidth="2"/>
        <rect x="24" y="32" width="24" height="12" rx="1" stroke={teal} fill="#d8ebe3"/>
        <path d="M15 29V19M11 23L15 19L19 23" stroke={gold}/>
      </>;
    case "spring":
      return <>
        <path d="M5 4H31M18 4V9L10 12L26 16L10 20L26 24L18 28V32" stroke="#426985" strokeWidth="2"/>
        <rect x="10" y="32" width="16" height="11" rx="2" fill="#cce8e3" stroke={teal}/>
        <path d="M30 25H68" stroke="#81a1bb" strokeDasharray="2 3"/>
        <path d="M33 25Q42 -6 50 25T67 25" stroke={gold} strokeWidth="2.1"/>
      </>;
    case "prism":
      return <>
        <path d="M12 40L29 7L47 40Z" fill="#dbeaf5" stroke={blue}/>
        <path d="M2 26L21 22L38 23" stroke="#718b9b" strokeWidth="2"/>
        {["#ce5546","#df8c37","#69a357","#3887a5","#6d63a7"].map((c,i)=>
          <path key={c} d={"M38 23L67 "+(27+4*i)} stroke={c} strokeWidth="1.9"/>)}
      </>;
    case "eclipses":
      return <>
        <circle cx="20" cy="24" r="16" stroke="#dc923b" fill="#ffdb8c"/>
        <path d="M28 10L64 24L28 38" stroke="#93a6b5" strokeDasharray="3 3"/>
        <circle cx="42" cy="24" r="6.5" fill="#718b9d" stroke="#526d80"/>
        <circle cx="60" cy="24" r="9" fill="#81bdd1" stroke={blue}/>
        <path d="M60 15A9 9 0 0 1 60 33Z" fill="#315677"/>
      </>;
    case "triangle":
      return <g transform="translate(9 9) scale(.84)">
        <path d="M9 11H22V24H9ZM22 24H41V43H22Z" fill="#deefe9" stroke={teal}/>
        <path d="M22 11L35 -8L54 5L41 24Z" fill="#f8ddb2" stroke={gold}/>
        <path d="M22 11V24H41ZM22 20H26V24" stroke="#496d90" fill="#fff"/>
      </g>;
    case "sort":
      return <>
        {[9,19,29,15,25,5].map((h,i)=><rect key={i} x={6+i*10.5} y={42-h} width="7" height={h}
          rx="1.5" fill={i===3?gold:i<3?teal:"#a1b6c9"}/>)}
        <path d="M41 21C40 -1 14 -1 14 20M10 15L14 20L18 15" stroke={gold}/>
      </>;
    case "frame":
      return <>
        <path d="M3 20H69V44H3Z" fill="#d8edf7"/>
        <path d="M3 20H69" stroke={blue}/>
        <path d="M9 4L29 20L53 40" stroke={gold} strokeWidth="3.2"/>
        <path d="M29 20L53 30L42 20" stroke={teal} strokeDasharray="3 3"/>
        <path d="M53 40L42 20L22 2" stroke={teal}/>
      </>;
    case "lever":
      return <>
        <path d="M7 23H66" stroke={teal} strokeWidth="4"/>
        <path d="M50 26L40 42H60Z" fill="#d5e7f7" stroke={blue}/>
        <rect x="55" y="7" width="12" height="13" rx="2" fill="#f8deba" stroke={gold}/>
        <path d="M10 3V18M6 13L10 18L14 13" stroke={blue} strokeWidth="2.2"/>
        <circle cx="50" cy="24" r="3" fill="#315777"/>
      </>;
    case "pulley":
      return <>
        <path d="M13 4H34M36 22V35" stroke="#466b81" strokeWidth="2.4"/>
        <circle cx="36" cy="21" r="11" fill="#d4e5ef" stroke={blue}/>
        <path d="M23 4V21A13 13 0 0 0 49 21V4M45 9L49 4L53 9" stroke={teal} strokeWidth="2"/>
        <circle cx="36" cy="21" r="2.7" fill={blue}/>
        <rect x="28" y="35" width="16" height="10" rx="1.5" fill="#f8deba" stroke={gold}/>
      </>;
    case "hydraul":
      return <>
        <path d="M8 22V41H64V14H38V32H20V22Z" stroke={blue} fill="#c7e0f3"/>
        <path d="M7 22H21M37 14H65" stroke={teal} strokeWidth="3.6"/>
        <path d="M14 5V17M10 13L14 17L18 13M51 13V2M47 6L51 2L55 6" stroke={gold} strokeWidth="2"/>
      </>;
    case "star":
      return <>
        <path d="M6 6H45M6 17H45M6 41H45" stroke={blue} strokeWidth="2.2"/>
        <circle cx="21" cy="6" r="3" fill={teal}/>
        <path d="M21 8V17M17 13L21 17L25 13" stroke={teal} strokeWidth="2"/>
        <path d="M30 12Q33 5 36 12T42 12T48 12T54 12T60 12L67 12M63 8L67 12L63 16" stroke="#ca5942"/>
      </>;
    case "histogram":
      return [0,1,2].map(i=><g key={i} transform={"translate("+(5+22*i)+" 8)"}>
        <path d="M0 32V0H18V32Z" stroke={i===1?gold:teal} fill={i===1?"#eac788":"#dfefea"}/>
        {i===1?<path d="M0 0L9 4V37L0 32Z" fill="#fff7e6" stroke={gold}/>:<circle cx="13" cy="17" r="1.7" fill={teal}/>}
      </g>);
    case "mountains":
      return <>
        <path d="M3 42L39 11L69 42Z" fill="#cee4dd" stroke={teal}/>
        <path d="M39 11L69 42H46Z" fill="#e5bf92"/>
        <path d="M6 17C28 18 33 -9 53 16L62 27M55 26L62 27L62 20" stroke={blue} strokeWidth="2"/>
        <path d="M10 22L8 27M17 20L15 25M24 17L22 22" stroke={blue}/>
      </>;
    case "string":
      return <>
        <path d="M4 24H68" stroke="#a7bcbc"/>
        <path d="M4 24Q20 -10 36 24T68 24" stroke={teal} strokeWidth="2.3"/>
        <path d="M4 24Q20 58 36 24T68 24" stroke={blue} strokeDasharray="3 3"/>
        {[4,36,68].map(x=><circle key={x} cx={x} cy="24" r="3.3" fill={gold}/>)}
      </>;
    case "lamps":
      return <>
        <path d="M33 39H6V13H66V39H39M33 32V46M39 35V43" stroke={teal} strokeWidth="2.1"/>
        {[22,50].map(x=><g key={x} transform={"translate("+x+" 13)"}>
          <circle r="9" fill="#ffe6a5" stroke={gold}/>
          <path d="M-6 -6L6 6M-6 6L6 -6" stroke={gold}/>
        </g>)}
      </>;
    case "diffusion":
      return <>
        <path d="M9 6V41H63V6M9 12H63" stroke="#75a3b5"/>
        {Array.from({length:34},(_,i)=><circle key={i} cx={36+Math.sin(i*13)*Math.min(22,4+i*.65)}
          cy={25+Math.cos(i*1.81)*Math.min(12,5+i*.46)} r="1.25" fill={blue} opacity=".7"/>)}
        <path d="M32 15L38 16L36 23L43 20L46 24L50 21" stroke={gold}/>
        <circle cx="50" cy="21" r="2.6" fill={gold}/>
      </>;
    case "incline":
      return <>
        <path d="M4 41L66 10V41Z" fill="#e5f1fb" stroke="#7695a7"/>
        <path d="M14 36Q16 38 16 41" stroke="#537285"/>
        <g transform="translate(32 27) rotate(-26.565)">
          <rect x="-8" y="-12" width="16" height="12" rx="1.4" fill="#cce9e3" stroke={teal}/>
          <path d="M0 -6V-23M-3 -19L0 -23L3 -19" stroke={blue}/>
          <path d="M0 -6H23M19 -9L23 -6L19 -3" stroke={teal}/>
        </g>
        <path d="M29.3 21.6V38M26.3 34L29.3 38L32.3 34" stroke={gold}/>
      </>;
    case "charges":
      return <>
        <path d="M36 2V46M2 24H70" stroke="#9ab2ba" strokeWidth="1" strokeDasharray="2 3"/>
        <path d="M16 24C17 -4 55 -4 56 24C55 52 17 52 16 24ZM16 24Q36 2 56 24Q36 46 16 24Z" stroke={teal} strokeWidth="1.35"/>
        <path d="M22 24H50M34 21L38 24L34 27" stroke={teal}/>
        <circle cx="16" cy="24" r="7" fill="#c45a3c"/>
        <circle cx="56" cy="24" r="7" fill={blue}/>
        <path d="M12 24H20M16 20V28M52 24H60" stroke="white"/>
      </>;
    case "monotonic":
      return <>
        <path d="M3 24H69M36 3V45" stroke="#8eaaa6" strokeWidth="1.2"/>
        <path d="M22 10V24M50 38V24" stroke="#9ca9a5" strokeDasharray="2 3"/>
        <path d="M8 38C26.667 -46 45.333 94 64 10" stroke={teal} strokeWidth="2.2"/>
        <path d="M11 10H33M39 38H61" stroke={gold}/>
        <circle cx="22" cy="10" r="2.6" fill={gold}/>
        <circle cx="50" cy="38" r="2.6" fill={gold}/>
      </>;
    case "seasons":
      return <>
        <ellipse cx="36" cy="24" rx="29" ry="17" stroke="#90a9b0" strokeDasharray="2 3"/>
        <circle cx="36" cy="24" r="8" fill="#f4c676" stroke="#d68a34"/>
        {[11,61].map((x,i)=><g key={x} transform={"translate("+x+" 24)"}>
          <circle r="9" fill="#94cce9" stroke={blue}/>
          <path d={i?"M0 -9A9 9 0 0 1 0 9Z":"M0 -9A9 9 0 0 0 0 9Z"} fill={blue}/>
          <path d="M-5 13L5 -13" stroke="#375a65" strokeWidth="1.2"/>
        </g>)}
      </>;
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

// A prompt always remains editable. Only the questions that rely on a subject
// server need a setup step when the learner has deliberately removed it.
const requiredTools = {
  light:"physics", polarized:"physics", incline:"physics", charges:"physics", monotonic:"math", integral:"math",
  spring:"physics", prism:"physics", frame:"physics",
};
const featured = [
  ["light","monotonic","mitosis","transformer"],
  ["charges","seasons","cell","permutation"],
  ["incline","dice","leaf","polarized"],
  ["wave","lunar","compare","gas"],
  ["lens","statistics","osmosis","meiosis"],
  ["pendulum","ecology","mirror","diffusion"],
  ["triangle","spring","eclipses","sort"],
  ["prism","lever","star","mountains"],
  ["pulley","histogram","hydraul","frame"],
  ["string","lamps","integral","bounces"],
];
const actions = {
  light:"逐个发射光子，观察条纹累积",
  monotonic:"移动切点，找出极值",
  integral:"细分矩形，辨认正负面积",
  bounces:"观察每次反弹的高度和用时",
  mitosis:"逐期数染色体",
  transformer:"追踪注意力与信息流",
  charges:"拖动探针，比较场强和电势",
  seasons:"转动地球，比较两半球昼长",
  cell:"遮住标注，辨认细胞结构",
  permutation:"展开递归树，排除重复结果",
  incline:"改变倾角，寻找滑动临界点",
  dice:"筛选样本，重算概率",
  leaf:"调节光照，观察气体交换",
  polarized:"转动偏振片，观察色带",
  wave:"移动探针，寻找相消位置",
  lunar:"改变月球位置，观察亮面",
  compare:"并排对照两种分裂过程",
  gas:"压缩气体，观察压强曲线",
  lens:"拖动物体，观察实像和虚像",
  statistics:"改变极端值，比较两种统计量",
  osmosis:"切换外液浓度，观察液泡",
  meiosis:"分清两次分裂各自的变化",
  pendulum:"改变摆长，比较周期",
  ecology:"调整能量传递效率",
  mirror:"移动物体，比较物像距离",
  diffusion:"追踪单颗粒子，比较水温影响",
  spring:"比较原长和振动平衡位置",
  prism:"观察白光怎样分成色光",
  eclipses:"转动轨道，观察天体的影子",
  triangle:"移动拼图，比较两侧面积",
  sort:"逐步查看元素插入的位置",
  frame:"追踪光线，找水下物体的虚像",
  lever:"改变支点，比较两侧力臂",
  pulley:"对比拉绳和重物升高的距离",
  hydraul:"改变活塞面积，比较两侧受力",
  star:"比较能级差与发光波长",
  histogram:"多轮对比换门与不换的胜率",
  mountains:"跟随气流，比较山坡两侧降雨",
  string:"叠加两列行波，寻找波节",
  lamps:"断开一只灯泡，观察另一只",
};

export function DiagramCatalog({ search=[], showAll, expand, choose, tools=[], loading }) {
  const [subject,setSubject]=useState(null);
  const [batch,setBatch]=useState(0);
  const matches=diagramPrompts.filter(item=>{
    const text=[item.title,item.subject,item.sample,item.tags,actions[item.id],"绘语原生图解"].join(" ").normalize("NFKC").toLowerCase();
    return search.every(term=>text.includes(term));
  });
  if (!matches.length) return null;
  const short=!showAll && !search.length;
  const filtered=showAll && subject ? matches.filter(item=>item.subject===subject) : matches;
  const visible=short ? featured[batch].map(id=>illustrations.get(id)) : filtered;
  return (
    <section className="diagram-catalog" aria-label="原生图解">
      <div className="catalog-heading">
        <h2>原生图解 <span>{filtered.length}</span></h2>
        <span className="catalog-hint">选题后可编辑，发送后看图</span>
        {short && <div className="catalog-links">
          <button type="button" onClick={()=>setBatch((batch+1)%featured.length)} aria-label="换一组图解"><Shuffle size={14}/>换一组</button>
          <button type="button" onClick={expand}>全部图解<ChevronRight size={15}/></button>
        </div>}
      </div>
      {showAll && <div className="diagram-subjects" role="group" aria-label="筛选图解学科">
        {[null,...subjects].map(value=><button key={value || "all"} aria-pressed={subject===value}
          onClick={()=>setSubject(value)}>{value || "全部学科"}</button>)}
      </div>}
      {!filtered.length && <button className="diagram-clear" onClick={()=>setSubject(null)}>当前学科无匹配，查看全部学科</button>}
      <div className={"diagram-grid"+(short?" diagram-strip":"")}>
        {visible.map(item=>{
          const service=requiredTools[item.id];
          const needsSetup=service && !tools.some(t=>t.id===service && t.installed);
          const action=needsSetup?"配置工具":"填入提问";
          return <button key={item.id} className="diagram-entry" data-subject={item.subject}
            disabled={loading} onClick={()=>choose(item,needsSetup?service:null)}
            aria-label={action+" · "+item.title} aria-description={item.sample} title={item.sample}>
            <span className="diagram-plate"><DiagramArt id={item.id}/></span>
            <span className="diagram-copy">
              <span className="diagram-title"><b>{item.title}</b><ArrowUpRight size={15}/></span>
              <span className="diagram-question">{short ? actions[item.id] : item.sample}</span>
              {needsSetup && <span className="diagram-requires">需添加{service==="math"?"数学":"物理"}实验</span>}
            </span>
          </button>;
        })}
      </div>
    </section>
  );
}
