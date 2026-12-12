import { independentExplanation, presentationMode, shortAnswerRequested } from "./subject-tools.mjs";
import { prismModel, prismRay } from "../physics-mcp/studio/prism.mjs";

const fmt=n=>String(Number(n.toFixed(3)));
export function prismLesson(question){
  if(typeof question!=="string"||question.length>210||!independentExplanation(question)||
      shortAnswerRequested(question)||presentationMode(question)==="text")return null;
  let q=question.normalize("NFKC").replace(/\s+/g,"").replace(/−/g,"-");
  if(!/(?:三棱镜|棱镜|色散)/.test(q)||!/白光|可见光|色散|分光|彩色|单色|分成|分解|色光|红光|紫光|光谱|入射角|偏向角|光路|光线|折射/.test(q))return null;
  if(/仅(?:文字|公式)|纯文|别画|不必画|不需要(?:可视化|演示)|只(?:用|要|给|看|说|列|讲)|实拍|实测|设计实验|搭建步骤|条件不足|信息不足|数据不足|缺什么|不允许|不要示例|求证|证明|详细推导|高考|题图|图中|如图|题目|测量|误差|代码|编程|仿写|写一|作诗|故事|翻译|英文|英语|上面|刚才|上一|另一个|除了|继续|保持不变|改成|改为|换成|再次/.test(q))return null;
  // A single pass through the two sloping faces, in air. Reflection at the base,
  // multiple elements, or a real glass dispersion table require other models.
  if(/多个|第二个|两(?:个|块|只|枚|片|种|面|次).{0,3}棱镜|棱镜组|双棱镜|直角|等腰直角|入射点|出射点|底面|临界波长|最小|最大|最弱|最强|反常|异常|吸收|折射率表|入水|水里|水中|液体|雨|水滴|彩虹|光栅|凸透镜|透镜|平面镜|衍射|干涉|偏振|双折射|牛顿环|光纤|凹面|凸面|玻璃砖|平行玻璃|色差|原子|量子|引力|电场|磁场|光电|光强|亮度|色温|折射率之比|频率|波速|时间|射程|重复|接收屏|光屏|相距|几何尺寸|复色激光|能量|真空以外|单色光.{0,5}波长不明|色散率|杨氏|棱柱|相速度/.test(q))return null;
  const p={angle:48,apex:60,index:1.52,dispersion:.02,wavelength:550,white:1};
  const entered=new Set();
  function take(key,pattern){
    const m=pattern.exec(q);if(!m)return;
    entered.add(key);p[key]=Number(m[1]);q=q.replace(m[0],"#");
  }
  take("angle",/(?:第一面|入射面)?入射角(?:是|设为|为|取|=|:)?(\d+(?:\.\d+)?)(?:度|°)/);
  take("apex",/(?:顶角|棱角)(?:是|设为|为|取|=|:)?(\d+(?:\.\d+)?)(?:度|°)/);
  take("index",/(?:n_?550|550(?:nm|纳米)(?:处|的)?折射率|折射率|n)(?:是|设为|为|取|=|:)?(1\.\d+)/i);
  take("dispersion",/(?:色散参数|色散系数|Δn)(?:是|设为|为|取|=|:)?(0(?:\.\d+)?)/i);
  take("wavelength",/(\d+(?:\.\d+)?)(?:纳米|nm)/i);
  if(/第二面入射角|第二个面|出射面入射角|第二次入射|两束|第二束|距离|另有|光速|放大镜|棱镜和|及其误差|五棱镜|几种玻璃/.test(question))return null;
  const normal=/垂直(?:于第一面)?入射|正入射|沿法线(?:方向)?入射/.test(q);
  if(normal){if(entered.has("angle")&&p.angle!==0)return null;p.angle=0;entered.add("angle");}
  if(/等边|正三角形/.test(q)){if(entered.has("apex")&&p.apex!==60)return null;p.apex=60;entered.add("apex");}
  if(/无色散|不考虑色散|忽略色散/.test(q)){
    if(entered.has("dispersion")&&p.dispersion!==0)return null;
    p.dispersion=0;entered.add("dispersion");
  }
  if(/[\d=<>π°√]|[零一二两三四五六七八九十百千万半]+(?:度|纳米|倍|米)|弧度|第[二2]面入射角|光程差|逆向|不垂直|折射率未知|条件不够|角度不明/.test(q))return null;
  const white=/白光|分解|多个颜色|色带|光谱|不同颜色|各种颜色/.test(q);
  const single=/单色光|激光|单色激光/.test(q);
  if(entered.has("wavelength")&&(/红光/.test(q)&&p.wavelength<610||/紫光/.test(q)&&p.wavelength>460||/绿光/.test(q)&&(p.wavelength<490||p.wavelength>580)))return null;
  if(single&&white&&!/比较|对比|切换|区别|分别/.test(q))return null;
  p.white=white||!single&&!entered.has("wavelength")?1:0;
  if(!entered.has("wavelength")){
    const colors=[[/红光/,660],[/橙光/,610],[/黄光/,580],[/绿光/,550],[/蓝光/,470],[/紫光/,410]].filter(([name])=>name.test(q));
    if(colors.length===1){
      p.wavelength=colors[0][1];if(!white&&!/色散|分光/.test(q))p.white=0;
    }
  }
  // A lone index for a specified monochromatic ray determines only that ray.
  // Do not infer its dispersion or replace a missing numeric condition.
  const numerical=/求|计算|多少|多大|数值|算出|是否全反射|会不会全反射|能否射出|判断/.test(q);
  if(entered.has("index")&&!entered.has("dispersion")){
    if(p.white||!entered.has("wavelength")&&numerical)return null;
    p.dispersion=0;
  }
  if(numerical&&(!entered.has("angle")||!entered.has("apex")||!entered.has("index")||
      p.white&&!entered.has("dispersion")||p.dispersion>0&&!entered.has("wavelength")))return null;
  if(/第一面|入射角|顶角|折射率|波长/.test(q)&&/未给|不知|未知|缺少/.test(q))return null;
  for(const [key,f]of Object.entries(prismModel.fields))
    if(!Number.isFinite(p[key])||p[key]<f.min||p[key]>f.max)return null;
  const r=prismRay(p),m=prismModel.solve(p).at(0);
  const reason=p.white&&p.dispersion>0?"白光里含有不同波长的光。普通玻璃对短波的折射率更大，紫光通常比红光偏折更多。":
    p.white?"假设折射率与波长无关，各色光就不会因棱镜而分离。":"单色光只有一种波长。它会偏折，但不会凭空变成一条彩色光谱。";
  const settings=(numerical?"按题设":"演示设置")+"取入射角 "+fmt(p.angle)+"°、顶角 "+fmt(p.apex)+"°，观察 "+fmt(p.wavelength)+" nm 的光。";
  const spread=m.spread===null?(p.white?"并非所有代表波长都能从第二面透射。":"只显示选定波长的光路。"):
    "400 nm 与 700 nm 两束出射光的方向相差约 "+fmt(m.spread)+"°。";
  const exit=r.exit===null?"第二面发生全反射，没有向空气中透射的光。":r.exit===90?
    "第二面刚好达到临界角，折射光沿表面传播。":
    "出射角约为 "+fmt(r.exit)+"°，偏向角 $D=i+e-A$ 约为 "+fmt(r.deviation)+"°。";
  const body=[
    reason+settings+"第一面由空气进入玻璃。角度从虚线法线量起，$\\sin i=n\\sin r_1$，对应的折射角约为 "+fmt(r.first)+"°。",
    "**比较不同波长**　这里取折射率 $n("+fmt(p.wavelength)+")\\approx "+fmt(r.indexAtWave)+"$。"+
      (p.dispersion?"拖动波长，观察折射率与光路。把色散调为零，再看白光是否分开。":"图中把折射率设为常量。切换到有色散的玻璃就能比较各色光。"),
    "**第二面还能出射吗**　两个内角满足 $r_1+r_2=A$，第二面的入射角约为 "+fmt(r.second)+"°。若有透射，$\\sin e=n\\sin r_2$。"+exit+spread+"下方把偏向角单独展开，主图按实际角度画光路。",
    "**把光源向上拖**　减小第一面入射角会使第二面的入射角增大。玻璃射向空气的临界角 $C=\\arcsin(1/n)$ 约为 "+fmt(r.critical)+"°，只有 $r_2>C$ 才会全反射。"+
      (r.threshold!==null?"点「临界位置」，第一面入射角会定位到约 "+fmt(r.threshold)+"°。":"当前顶角与材料下，可调范围内没有临界位置。")
  ].join("\n\n");
  return {args:{type:"prism",parameters:p,output:"canvas"},linkedPlot:true,body};
}
