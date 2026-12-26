import React, { useState } from "react";
import { ArrowUpRight, ChevronRight, Shuffle } from "lucide-react";

// Topic names also travel with each prompt into quick search.
const physicsGroups = {
  "力与运动": ["incline", "pivot", "spring", "referenceFrames", "bounces", "pendulum", "rolling", "rollingRace"],
  "机械传动": ["drive", "linkage", "lever", "pulley", "hydraul", "gear"],
  "热与流体": ["diffusion", "fluids", "liquid", "manometer", "freeSurface", "expansion", "gas", "siphon", "locks"],
  "光与原子": ["light", "polarized", "windowLab", "projection", "prism", "frame", "star", "pinhole", "lens", "opticalBench", "aperture", "mirror"],
  "波与声音": ["doppler", "string", "wave", "airWave", "speaker", "microphone"],
  "电与磁": ["charges", "flux", "lamps"],
};
const topics=new Map(Object.entries(physicsGroups).flatMap(([name,ids])=>ids.map(id=>[id,name])));

// These are editable questions, not stored answers. Keep the ids stable for
// shared example links and the separate draft attached to each question.
export const diagramPrompts = [
  ["light", "物理", "光的波粒二象性", "用实验讲解光的波粒二象性。能让我一个一个发射光子，看双缝条纹怎样出现，再用光电效应验证吗？", "双缝干涉 单光子 光电效应 遏止电压 光学"],
  ["polarized", "物理", "偏振片与应力色带", "为什么把透明塑料放在两片偏振片之间，转一转就能看到彩色条纹？我想亲手试试。", "双折射 光弹性 塑料板 光程差 色彩"],
  ["transformer", "信息技术", "Transformer 架构", "讲解一下 Transformer 和 Attention？", "注意力 架构图 QKV 交叉注意力 解码器 原论文"],
  ["mitosis", "生物", "有丝分裂", "画出有丝分裂各期，后期染色体数为什么会加倍？", "细胞 染色单体 DNA"],
  ["slice", "数学", "正方体的截面", "用平面切一个正方体，拖动平面，怎样从三角形到六边形？同时看截面的正视图和面积。", "立体几何 截平面 切面 正六边形 长方体 三维 空间几何 面积分割 截面面积"],
  ["angle", "数学", "单位圆与两轴投影", "画一个单位圆，让我拖动圆周上的点，看看正弦余弦怎样投影到两条轴上？", "三角函数 正弦 余弦 sin cos 横坐标 纵坐标 象限"],
  ["drive", "物理", "自行车的链传动", "自行车脚踏是怎样把踩踏变成车轮转动的？我想拖动脚踏，看到链条和后轮同时动。", "自行车 链轮 前盘 踏板 齿数 传动比 转速"],
  ["windowLab", "物理", "水下的圆窗", "从水面下看到的天空为什么像一个圆形窗口？画给我看，最好能拖动光线。", "水下圆窗 斯涅尔窗 全反射 临界角 折射率 光学"],
  ["incline", "物理", "斜面的静摩擦", "斜面上的物块会一直静止吗？让我拖动斜面角度，观察支持力、摩擦力和滑动过程。", "斜面 摩擦角 临界角 动摩擦力 力学 受力分析"],
  ["rollingRace", "物理", "圆盘与圆环滚下斜面", "两个半径一样的圆盘和圆环一起沿斜面滚下，谁先到底？请在同一条斜面上让我比较它们的转动、位移和用时。", "力学 滚动竞速 纯滚动 转动惯量 实心圆盘 薄环 转动动能 静摩擦"],
  ["charges", "物理", "场强和电势", "把两个等量异号点电荷放在一起，中点的场强和电势都为零吗？画出电场线和等势线，让我拖动试试。", "双点电荷 电场强度 电势差 静电学"],
  ["monotonic", "数学", "切线与极值", "函数 f(x)=x³-3x 在哪里递增和递减？让我拖动切点，观察导数的符号和极值。", "三次函数 导数 微积分 单调性 极大值 极小值 x^3"],
  ["integral", "数学", "定积分与面积", "用矩形演示定积分，f(x)=x²−4，在 [-3,3] 上正负面积各是多少？净面积和总面积一样吗？", "黎曼和 积分上下限 微积分 矩形分割 面积累加 有向面积"],
  ["seasons", "地理", "四季和昼长", "为什么有四季？想拖动地球看看南北半球的昼夜长短怎么变。", "太阳 公转 天文 黄赤交角 回归线 春分 夏至 秋分 冬至"],
  ["sampling", "数学", "样本均值的分布", "多次扔骰子的平均值为什么越来越像钟形？能调样本量，观察分布吗？", "中心极限定理 CLT 样本均值分布 抽样 正态分布 统计 概率 标准误 直方图"],
  ["doppler", "物理", "多普勒效应", "站在路边听救护车靠近又远去，声音怎么突然变低？我想调车速看波面间距。", "声音 音调 警笛 声波 频率 波长 波源 声速"],
  ["projection", "物理", "路灯下的人影", "路灯下的人向前走，影子为什么有时候越来越长？我能自己拖动人和灯来验证吗？", "光的直线传播 光学 相似三角形 投影 影长"],
  ["diffusion", "物理", "墨水扩散", "向一杯清水滴入墨水，为什么不搅拌也能散开？我想看粒子的变化。", "分子热运动 随机运动 水温 扩散系数 布朗运动"],
  ["spring", "物理", "竖直弹簧振子", "物体挂在竖直弹簧下静止，为什么振动时不能从原长算位移？画运动看看。", "简谐运动 力学 平衡位置 振幅 周期"],
  ["pivot", "物理", "单摆碰钉", "摆球从静止释放，摆线通过最低点时碰到悬点正下方的一颗钉子。钉子越低就越容易绕一圈吗？能把轨迹、速度、绳子何时松开演示给我看吗？", "力学 摆线碰钉 竖直圆周运动 向心力 绳子松弛 张力 机械能守恒"],
  ["prism", "物理", "三棱镜色散", "为什么三棱镜能把白光分成好多颜色？搭个实验给我看。", "光学 光谱 折射率 色光 偏向角"],
  ["eclipses", "地理", "日食与月食", "教我分辨日食和月食，能把三个天体真的摆出来转一下吗？", "轨道夹角 太阳 地球 月球 阴影 天文"],
  ["triangle", "数学", "勾股定理", "勾股定理到底是怎么通过拼图来证明的？让我操作一下。", "几何 面积 拼接 直角三角形 弦图"],
  ["sort", "信息技术", "插入排序", "能演示一下插入排序怎么一步步排 [9,1,6,1,0,-3] 吗？我不想只看代码。", "算法 数组 编程 数据结构"],
  ["flux", "物理", "磁铁与感应电流", "拿一块磁铁靠近线圈再抽走，电流表指针怎么变？给我搭一个可以拖动的装置。", "磁通量 电磁感应 楞次定律 法拉第 磁极 灵敏电流计"],
  ["linkage", "物理", "雨刷的往复摆动", "汽车的雨刷为什么能把电机的旋转变成来回摆动？让我拖一拖曲柄看看连杆怎么带动它。", "雨刮器 四杆机构 摇杆 曲柄连杆 机械传动"],
  ["fluids", "物理", "连通器的水位", "拿两个粗细不同、底部相通的水柱，向一个倒水后液面为什么终究一样高？给我动态演示。", "液体压强 液面 水深 流体 截面积 等高"],
  ["liquid", "物理", "U 形管中的油和水", "U 形管里先装水，再往左管倒油，为什么两边液面不齐？给我拖动油层高度和密度，看看水面差怎么变。", "U形管 U型管 U管 连通器 油水分层 油水界面 液体压强 液面高度差"],
  ["manometer", "物理", "U 形管压强计", "U型管压强计，右边接大气，左边连着气囊。用手挤气囊时哪一侧升高？我希望看到压差和两边液柱一起变化。", "U形管 U型管 U管 压差计 水柱 气压 表压 负压 液体压强 液面高度差"],
  ["freeSurface", "物理", "加速小车上的水面", "一辆小车上放着半杯水。突然向右加速，水面会向哪边倾？刹车呢？想拖动加速度并看到哪边先洒出来。", "自由液面 液面倾斜 惯性 等效重力 非惯性参考系 力学 溢出 刹车"],
  ["frame", "物理", "折射与视深", "一半浸在水里的筷子看起来弯了，能画光路给我看吗？", "筷子 水底 变浅 水面 光学 折射角 视深"],
  ["lever", "物理", "杠杆与支点", "家里的钳子为什么夹东西很省劲？我想移动支点看看。", "力臂 省力 力矩 平衡 杠杆原理"],
  ["pulley", "物理", "动滑轮", "帮我搭一个动滑轮，为什么省一半力，却不能省功？看看绳子和重物怎么动。", "机械 省力 绳长 拉力 功"],
  ["hydraul", "物理", "液压传动", "理发椅踩几下就能把人抬起来，液压是怎么放大力的？想直观看一下。", "帕斯卡 压强 活塞 千斤顶"],
  ["star", "物理", "氢原子能级", "把氢原子从 n=3 跃迁到 n=2 画出来，顺便算发光波长。", "量子 电子 光谱 能量 光子 巴耳末系"],
  ["histogram", "数学", "三门问题", "三门问题，主持人开了一扇门，换不换？能模拟多轮对照胜率吗？", "蒙提霍尔 概率 换门 条件概率 多次试验"],
  ["mountains", "地理", "地形雨", "为什么迎风坡多雨，背风坡干燥？演示空气翻过山时的变化。", "降水 水汽 地形 气流 雨影 天气"],
  ["string", "物理", "弦上的驻波", "吉他弦上不是在传播波吗，怎么会有不动的点？给我看这两个方向的波。", "吉他弦 行波 干涉 波节 波腹 谐波"],
  ["lamps", "物理", "灯泡串联", "讲讲串联两个小灯泡，拧掉其中一个为什么另一个也不亮？画个电路给我看。", "电学 断路 开路 回路 电流 并联"],
  ["referenceFrames", "物理", "电梯里的体重秤", "电梯启动和刹车时体重秤的示数为什么会变？能不能给我按阶段演示人和秤发生了什么。", "参考系 加速度 超重 失重 牛顿第二定律 支持力"],
  ["expansion", "物理", "液体温度计", "温度升高，液体温度计里的液柱为什么会上升？画个剖面图，调一调细管的内径看看。", "热胀冷缩 染色酒精 毛细管 玻璃泡 灵敏度 热膨胀 刻度"],
  ["pinhole", "物理", "小孔成像", "蜡烛通过小孔成像为什么是倒立的？让我拖动光屏，看看像怎么变。", "倒像 光的直线传播 相似三角形 光学 实像"],
  ["bounces", "物理", "小球反复弹跳", "球从 1.8m 高掉下，每次反弹到原来高度的64%，反复反弹的时间怎么计算？想看过程。", "自由落体 落球 反弹高度 力学 恢复系数 等比数列 时间"],
  ["lens", "物理", "凸透镜成像", "凸透镜焦距 10 厘米，物体多远能成倒立等大的实像？画个光路图。", "透镜 光学 折射 物距 像距 虚像"],
  ["opticalBench", "物理", "两片凸透镜的光路", "一束平行光先后经过两片凸透镜，改变镜片间距，光最后总会会聚吗？拖动第二片透镜看看。", "光学 光具座 双透镜 双凸透镜 组合透镜 焦距 焦点 共焦 会聚 发散"],
  ["aperture", "物理", "遮住半片凸透镜", "用遮光板逐步挡住凸透镜的上半部分，蜡烛的像到底少一半还是变暗？能给我亲手挡住看看吗？", "光学 光具座 遮挡 光路 蜡烛成像 亮度 照度 通光面积 透光率 光屏"],
  ["cell", "生物", "动植物细胞", "动物细胞和植物细胞的结构有什么区别？画标注图，让我遮住名称认一认。", "细胞核 叶绿体 线粒体 细胞壁"],
  ["wave", "物理", "水波干涉", "同频同相的两列水波，振幅分别为 2 厘米和 5 厘米，路程差半个波长能完全抵消吗？", "波动 波源 相位差 叠加"],
  ["leaf", "生物", "光合作用与呼吸", "植物白天只有光合作用，到了晚上才呼吸吗？画个昼夜对照。", "叶片 光照 光补偿点 二氧化碳"],
  ["dice", "数学", "条件概率", "掷两枚公平骰子，已知点数和为 8，两个点数相同的概率是多少？画出样本空间。", "随机事件 统计 色子"],
  ["gas", "物理", "理想气体", "一定量理想气体等温压缩，体积从 6 L 压到 2 L，初压 160 kPa，画出压强变化曲线。", "气体定律 等温过程 活塞"],
  ["permutation", "信息技术", "全排列与回溯", "用递归调用栈演示 BBA 的全部排列，重复的结果只算一次。", "算法 排列组合 计算机 编程 数学 去重"],
  ["gear", "物理", "齿轮的转向与转速", "一大一小两个外啮合齿轮，大的36齿小的12齿，让我摇小齿轮，看大齿轮转向和转速。", "机械传动 传动比 齿数 角速度"],
  ["sound", "生物", "从声波到听觉", "声音钻进耳朵以后，是怎么让我们听见的？请按声波、鼓膜、听小骨、内耳依次演示。", "声学 耳蜗 听神经 耳朵"],
  ["airWave", "物理", "空气里的疏密波", "声音在空气中怎样传播？声速 340 m/s，频率 850 Hz。让我看一小团空气怎样运动。", "声学 声波 波长 纵波 频率 质点"],
  ["speaker", "物理", "动圈扬声器", "扬声器怎么发出声音？让我看看振膜把声音传递给空气的过程。", "声学 振膜 线圈 安培力 电流 音箱 喇叭"],
  ["microphone", "物理", "动圈麦克风", "声音怎么变成电信号？帮我演示动圈麦克风里的线圈和振膜。", "声学 话筒 电磁感应"],
  ["siphon", "物理", "鱼缸里的虹吸管", "不通电怎么把鱼缸的水引出来？演示一下虹吸，移动出水口我想看看什么时候会停。", "液体 流体 压强 连续水柱 落差 引水"],
  ["meiosis", "生物", "减数分裂", "减数第一次分裂和减数第二次分裂各自分开什么？按阶段画图。", "细胞 同源染色体 姐妹染色单体"],
  ["osmosis", "生物", "质壁分离", "植物细胞放在浓盐水里，细胞壁会和液泡一起缩吗？图解质壁分离。", "渗透作用 等渗 高渗 低渗"],
  ["ecology", "生物", "能量金字塔", "草→兔→鹰，生产者同化量为 8000 kJ，每级传递效率为 15%，鹰能获得多少能量？", "生态系统 食物链 营养级"],
  ["compare", "生物", "两种细胞分裂", "按 2n=8，比较有丝分裂和减数分裂各阶段的染色体数和 DNA 含量。", "复制 细胞周期 对比"],
  ["mirror", "物理", "平面镜成像", "一个人站在平面镜前 1.8 米，向前走了 0.45 米。画出光路和人到像的距离。", "光学 虚像 反射"],
  ["pendulum", "物理", "单摆周期", "同一地点，小角度的两个单摆长 36 cm 和 81 cm，摆动周期之比是多少？给我动画。", "摆长 振动 力学"],
  ["statistics", "数学", "平均数与中位数", "成绩是 5、6、6、8、8、9、9、10。画图看看改动最小值对平均数和中位数有什么影响。", "统计 数据分布"],
  ["rolling", "物理", "滚动的硬币与摆线", "一枚硬币沿着桌面滚动，边缘涂一点红色，这个点画出的是什么形状？能演示轨迹吗？", "轮缘 旋轮线 纯滚动 平移 参考系"],
  ["locks", "物理", "船闸怎样抬起船", "两边水位高度不同，船闸怎样把船从低处送到高处？带我一步步操作闸门。", "连通器 水闸 液体压强 水位差"],
  ["lunar", "地理", "月相变化", "月亮每晚形状不一样，是因为地球挡住了太阳光吗？画图解释。", "天文 月球 上弦月 下弦月"],
].map(([id,subject,title,sample,tags]) => ({ native: true, id, subject, title, sample, tags:topics.has(id)?tags+" "+topics.get(id):tags }));

const subjects = ["数学","物理","生物","地理","信息技术"];
const illustrations = new Map(diagramPrompts.map(item=>[item.id,item]));
// The composer only needs the editable prompt. Load the illustrations
// when a learner actually opens a gallery or their recent diagrams.
const LazyArt=React.lazy(()=>import("./DiagramArt.jsx").catch(()=>({default:PlateFallback})));
function PlateFallback(){
  return <svg className="diagram-art" viewBox="0 0 72 48" aria-hidden="true">
    <path d="m12 33 16-16 10 9 11-11 11 12" stroke="#89aaa6" fill="none" strokeWidth="2"/>
  </svg>;
}
export function DiagramArt({id,preview=false}){
  return <React.Suspense fallback={<PlateFallback/>}><LazyArt id={id} preview={preview}/></React.Suspense>;
}

// Previously generated scenes can be reopened even if the current catalog
// doesn't have a matching prompt. Use only the stored scene type for these.
const galleryArt = new Map([
  ["solid","数学",["spatial_construction","solid_dihedral","solid_projection","right_pyramid_sphere","rectangular_pyramid","pyramid_dihedral","pyramid_parallel"]],
  ["ellipse","数学",["ellipse_chord","ellipse_foci"]],
  ["parabola","数学",["quadratic","parabola_line"]],
  ["angle","数学",["vector_complex"]],
  ["workshop","交互图解",["workshop"]],
  ["trajectory","物理",["projectile","spring_rebound"]],
  ["motion","物理",["mechanics_track","collision_1d","spring_friction_track","spring_capture_track"]],
  ["electric","物理",["circuit_network","circuit"]],
].flatMap(([id,subject,kinds])=>kinds.map(kind=>[kind,{id,subject}])));
const aliases = new Map(Object.entries({
  calculus:"integral", velocity_integral:"integral", unit_circle:"angle", largeAngle:"pendulum",
  cellMap:"cell", diceLesson:"dice", interference:"wave",
  double_slit:"light", stress_optics:"polarized", incline_forces:"incline", point_charges:"charges",
  spring_oscillator:"spring", apparent_depth:"frame", polynomial_monotonicity:"monotonic",
  dissection:"triangle", sorting:"sort", mergeSort:"sort", heapSort:"sort", monty:"histogram", hydrogen:"star", strings:"string", sample_statistics:"statistics",
}));
export function figureExample({tool,title,sceneType,question}) {
  const kind=sceneType || tool;
  let id=aliases.get(kind) || kind;
  if (kind === "division") id = /有丝.*减数/.test(title) ? "compare" : /减数/.test(title) ? "meiosis" : "mitosis";
  if (kind === "machines") id = /杠杆|支点|钳子/.test(title) ? "lever" : /滑轮/.test(title) ? "pulley" : /液压|帕斯卡/.test(title) ? "hydraul" : null;
  // Several distinct experiments share a renderer. Read the artifact title
  // rather than the question, which can be a one-word follow-up.
  if (kind === "drive" && /外啮合|齿轮/.test(title)) id="gear";
  if (kind === "projection" && /小孔|倒像/.test(title)) id="pinhole";
  if (kind === "liquid" && /压强计|压差|气囊/.test(title)) id="manometer";
  if (kind === "opticalBench" && /遮|挡板|半片/.test(title)) id="aperture";
  if (kind === "sound") id=/麦克风/.test(title)?"microphone":/扬声器/.test(title)?"speaker":/空气/.test(title)?"airWave":"sound";
  if (kind === "fluids") id=/虹吸/.test(title) ? "siphon" : /船|闸/.test(title) ? "locks" : "fluids";
  if (kind === "referenceFrames" && /摆线/.test(title)) id="rolling";
  if (kind === "referenceFrames" && /两个参考系/.test(title)) return {id:"disk",subject:"物理"};
  if (kind === "flux" && /换向|发电机/.test(title)) return {id:"generator",subject:"物理"};
  if (["journey","network","sequence"].includes(kind) &&
      /地形雨|迎风坡.{0,16}背风坡|背风坡.{0,16}迎风坡/.test([title,question].join(" "))) id="mountains";
  return illustrations.get(id) || galleryArt.get(kind);
}
// A prompt always remains editable. Only the questions that rely on a subject
// server need a setup step when the learner has deliberately removed it.
const requiredTools = {
  light:"physics", polarized:"physics", incline:"physics", charges:"physics", monotonic:"math", integral:"math",
  spring:"physics", prism:"physics", frame:"physics", angle:"math",
};
const featured = [
  ["slice","light","mitosis","transformer"],
  ["pivot","monotonic","rollingRace","freeSurface"],
  ["liquid","manometer","opticalBench","aperture"],
  ["angle","drive","windowLab","flux"],
  ["charges","seasons","cell","permutation"],
  ["sampling","projection","linkage","doppler"],
  ["incline","dice","leaf","polarized"],
  ["referenceFrames","expansion","pinhole","fluids"],
  ["wave","lunar","compare","gas"],
  ["rolling","siphon","gear","locks"],
  ["sound","airWave","speaker","microphone"],
  ["lens","statistics","osmosis","meiosis"],
  ["pendulum","ecology","mirror","diffusion"],
  ["triangle","spring","eclipses","sort"],
  ["prism","lever","star","mountains"],
  ["pulley","histogram","hydraul","frame"],
  ["string","lamps","integral","bounces"],
];
const actions = {
  slice:"拖动切面，对照正视图算面积",
  pivot:"移动钉子，找出绳子松开的时刻",
  liquid:"调节油层厚度，比较两侧液面",
  manometer:"改变气压，观察两侧水柱升降",
  freeSurface:"改变加速度，观察水面倾斜方向",
  opticalBench:"拖动第二片透镜，追踪交点",
  aperture:"移动挡板，对比像的明暗与形状",
  rollingRace:"同时释放，比较触底用时",
  angle:"拖动圆周上的点，对照两轴投影",
  sampling:"调节样本量，比较均值的分布",
  drive:"转动脚踏，跟着链条看后轮",
  gear:"转动小齿轮，对比两轮转速",
  doppler:"调整车速，比较前后波面间距",
  flux:"推拉磁铁，看指针向哪边偏",
  projection:"移动路人，比较影长",
  pinhole:"拖动光屏，观察倒像的大小",
  fluids:"改变初始水位，观察水流方向",
  sound:"追踪鼓膜到耳蜗的振动",
  airWave:"标记空气，辨别波与质点的运动",
  speaker:"从电信号追到振膜和声波",
  microphone:"看振膜怎样带动线圈",
  siphon:"抬高出水口，看水何时停流",
  locks:"操作闸门，跟着船看水位",
  referenceFrames:"对照启动和刹车时的秤读数",
  rolling:"跟踪轮缘上一个点的轨迹",
  linkage:"拖动曲柄，观察雨刷摆动",
  windowLab:"转动视线，找出天空的边界",
  expansion:"调整管径，比较液柱升高量",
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
  const [topic,setTopic]=useState("");
  const [batch,setBatch]=useState(0);
  const matches=diagramPrompts.filter(item=>{
    const text=[item.title,item.subject,item.sample,item.tags,actions[item.id],"绘语原生图解"].join(" ").normalize("NFKC").toLowerCase();
    return search.every(term=>text.includes(term));
  });
  if (!matches.length) return null;
  const short=!showAll && !search.length;
  const inSubject=showAll && subject ? matches.filter(item=>item.subject===subject) : matches;
  const filtered=topic ? inSubject.filter(item=>topics.get(item.id)===topic) : inSubject;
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
          onClick={()=>{setTopic("");setSubject(value);}}>{value || "全部学科"}</button>)}
        {subject==="物理" && <select className="diagram-topic" aria-label="筛选物理主题"
          value={topic} onChange={e=>setTopic(e.target.value)}>
          <option value="">全部物理主题</option>
          {Object.keys(physicsGroups).map(name=><option key={name} value={name}>{name}</option>)}
        </select>}
      </div>}
      {!filtered.length && <button className="diagram-clear" onClick={()=>{setTopic("");if(!inSubject.length)setSubject(null);}}>
        {inSubject.length ? "当前主题无匹配，查看全部物理主题" : "当前学科无匹配，查看全部学科"}
      </button>}
      <div className={"diagram-grid"+(short?" diagram-strip":!search.length?" diagram-index":"")}>
        {visible.map(item=>{
          const service=requiredTools[item.id];
          const needsSetup=service && !tools.some(t=>t.id===service && t.installed);
          const action=needsSetup?"配置工具":"填入提问";
          return <button key={item.id} className="diagram-entry" data-subject={item.subject}
            disabled={loading} onClick={()=>choose(item,needsSetup?service:null)}
            aria-label={action+" · "+item.title} aria-description={item.sample+"。左右方向键预览。"}>
            <span className="diagram-plate"><DiagramArt id={item.id} preview/></span>
            <span className="diagram-copy">
              <span className="diagram-title"><b>{item.title}</b><ArrowUpRight size={15}/></span>
              <span className="diagram-question">{search.length ? item.sample : actions[item.id]}</span>
              {needsSetup && <span className="diagram-requires">需添加{service==="math"?"数学":"物理"}实验</span>}
            </span>
          </button>;
        })}
      </div>
    </section>
  );
}
