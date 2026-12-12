import { benchPreset,opticalState } from "../labs/optical-bench.mjs";
import { chineseNumber } from "./experiment-input.mjs";
import { independentExplanation,presentationIntent,presentationMode,shortAnswerRequested } from "./subject-tools.mjs";

const fmt=n=>String(Number(n.toPrecision(6)));
const scale={cm:1,厘米:1,毫米:.1,mm:.1,米:100,m:100,dm:10,分米:10};
const cm=(n,u)=>Number((Number(n)*scale[u]).toPrecision(11));
const assignment="(?:都|均)?(?:分别)?(?:是|为|=|:|等于|取|设成|设为|调成|调到|调为|换成|改为|改成|变为|改到|拉到|增至|移到)?";
const distance="(\\d+(?:\\.\\d+)?|\\.\\d+)(厘米|毫米|分米|米|cm|mm|dm|m)(?![a-z/每])";
const lensPair=/(?:两|二|2)(?:片|个|枚|块|只)(?:完全)?(?:等焦距的?|焦距相同的?|相同的?|一样的?|同轴的?|共轴的?)?薄?(?:凸透镜|会聚透镜)|凸透镜.{0,15}另一(?:片|个|枚)(?:凸透镜|透镜)|第[一1]片凸透镜.{0,32}第[二2]片/;
const beam=/一束平行光|平行光(?:束|线)?(?:垂直|沿|正|入|射|照|先|通|经过|穿|在|从|经|依|作)|经过.{0,15}透镜的平行光|平行于(?:主)?光轴|入射(?:光|光线|光束)(?:是|为|为一束|为一组)?平行光|太阳光(?:垂直|正)入射/;
const shield=/遮光板|挡光板|挡板|(?:遮|挡|盖)(?:住|掉|去|上|了|到|一|半|下|光|板|遮|挡|部分|凸)|蒙住|盖住/;
const excluded=/凹透镜|凹面镜|平面镜|棱镜|厚透镜|柱面镜|反射镜|反光镜|曲率|折射率|浸水|水中|介质|色散|光谱|波长|衍射|干涉|激光|偏振|相干|球差|像差|能量损耗|偏心|倾斜|斜入射|斜射|斜着|转动|旋转|光轴夹角|非平行|不平行(?:的)?光(?:源|照|射|入|束)?|非近轴|非同轴|不共轴|实测|拍照|望远镜|显微镜|远视|近视|相机|焦度|等效焦距|组合焦距|主平面|焦深|光圈值|焦比|倍率|口径比|光通量为|光屏(?:位置|距|离|移动)|移动光屏|像高|物高|距离之和|物像距|物屏距|最小距离|最大距离|三片|第三片|多片|多组|多块|第三个|速度|每秒|程序|代码|英文|翻译|证明|高考|实验报告|教案|选项|如图|图中|题图|材料不足|条件不足|未知|缺少|没给|不足以|能否确定|信息够|求证|只用|只讲|纯文|不必画|不要画|不画|别演示|不要演示/;

// Only a fraction explicitly proposed *for the transmitted light* is a
// prediction. A blade height, obscured area or flux input is a condition.
function lightPrediction(q){
  const claim=q.match(/(?:透过的?光(?:量|通量)?|通过的?光(?:量|通量)?|透光(?:量|率|面积)|剩下的光|通光面积|光通量|透射的?光(?:量|通量)?)(?:就|也|会|应该)?(?:是|等于|变为|变成|占|剩下|只剩下?|还有|为)(?:(原来|无遮挡时|没遮挡时|未遮挡时|之前|刚才)的?)?(一半|四分之[一三]|百分之[一二三四五六七八九十百零]+|\d+(?:\.\d+)?%|\d+\/\d+)(?=吗|么|呢|对吗|对不对|\?)/);
  if(!claim)return {text:q};
  const term=claim[2];
  const percent=term==="一半"?50:term==="四分之一"?25:term==="四分之三"?75:
    term.startsWith("百分之")?chineseNumber(term.slice(3)):term.endsWith("%")?Number(term.slice(0,-1)):
    Number(term.split("/")[0])/Number(term.split("/")[1])*100;
  if(!(percent>=0&&percent<=100))return null;
  return {text:q.replace(claim[0],"透过的光"),percent,prior:/原来|之前|刚才/.test(claim[1])};
}

function parse(q,pair,previous){
  let rest=q.replace(/([零〇一二两三四五六七八九十百千]+(?:点[零〇一二三四五六七八九]+)?)(?=厘米|毫米|分米|米|cm|mm|dm|m\b)/g,n=>String(chineseNumber(n)));
  const updates={};
  function take(key,prefix){
    const match=rest.match(new RegExp("(?:"+prefix+")"+assignment+distance));
    if(match){rest=rest.replace(match[0],"#");updates[key]=cm(match[1],match[2]);}
  }
  let blocked;
  if(pair){
    const same=/(?:相同|一样)的?薄?凸透镜|等焦距|焦距(?:相同|相等|一样)/.test(q);
    const dual=rest.match(/(?:焦距|焦长)(?:各自)?(?:分别)?(?:是|为|=|:)?(\d+(?:\.\d+)?)(厘米|毫米|分米|米|cm|mm|dm|m)?(?:和|与|及|、|,)(\d+(?:\.\d+)?)(厘米|毫米|分米|米|cm|mm|dm|m)(?![a-z/每])/);
    if(dual){
      rest=rest.replace(dual[0],"#");
      updates.focal=cm(dual[1],dual[2]??dual[4]);updates.focal2=cm(dual[3],dual[4]);
    }else{
      take("focal","f_?1|(?:第?[一1]片|前片|前一片|透镜一|第一)(?:凸透镜|透镜)?的?焦距");
      take("focal2","f_?2|(?:第?[二2]片|后片|后一片|透镜二|第二)(?:凸透镜|透镜)?的?焦距");
      if(updates.focal===undefined&&updates.focal2===undefined){
        take("focal",same?"焦距(?:都|均|相同)?|共同焦距":"焦距(?:都|均|相同)|共同焦距");
        if(updates.focal!==undefined)updates.focal2=updates.focal;
      }
      if(!previous&&!same&&(updates.focal===undefined)!==(updates.focal2===undefined))return null;
    }
    if(same){
      if(updates.focal!==undefined&&updates.focal2!==undefined&&updates.focal!==updates.focal2)return null;
      updates.focal=updates.focal2=updates.focal??updates.focal2??previous?.focal??10;
    }
    take("gap","间距|镜距|相隔|相距|镜片之间的?距离|透镜之间的?距离|^d|[,。;]d");
    rest=rest.replace(/(?:第?[12]片|2(?:个|块|枚)凸透镜)/g,"");
  }else{
    take("focal","焦距|焦长|f");
    take("objectDistance","物距|镜前|物体距(?:离)?(?:凸)?透镜|蜡烛距(?:离)?(?:凸)?透镜|u");
    rest=rest.replace(/(直径|高度)的?(四分之一|1\/4|四分之三|3\/4)/,(_,key,fraction)=>
      key+(/四分之一|1\/4/.test(fraction)?"25%":"75%"));
    rest=rest.replace(/(?:挡住|挡到|遮住|遮去|遮挡|挡板下降|挡板遮住|挡板上移|挡板下移|挡板推进|遮挡高度)(?:了|到|改成|改为|调到|调为|改到)?(?:凸透镜的?|透镜的?)?(?:直径|高度)(?:的)?(\d+(?:\.\d+)?)%/,(_,p)=>{
      blocked=Number(p);return "#";
    });
    if(blocked===undefined&&previous){
      rest=rest.replace(/(?:直径遮挡比例|遮挡高度|挡板高度)(?:改成|改为|调到|调为|改到|变为|设为|=)(\d+(?:\.\d+)?)%/,(_,p)=>{
        blocked=Number(p);return "#";
      });
    }
    if(/遮严|(?:全|完全|全部|都)(?:遮|盖|挡)(?:住|严|完)?/.test(rest))blocked??=100;
    if(/(?:全|完全)(?:开|移开|打开)|不再遮|拿走挡板|移走挡板/.test(rest))blocked??=0;
    if(/上半|下半|一半|半个|半片|50%/.test(rest)){
      if(blocked!==undefined&&blocked!==50)return null;
      blocked=50;rest=rest.replace(/(?<!\d)50%/,"");
    }
    if(blocked!==undefined)updates.blocked=blocked;
  }
  if(/[\d=+%°/−-]|分之|[一二两三四五六七八九十半](?:米|厘米|毫米|倍|成)|厘米|毫米|几倍|几米|几度|焦距的一半|面积的一半以外|nan/.test(rest))return null;
  if(!previous&&updates.focal===undefined&&(updates.objectDistance!==undefined||updates.gap!==undefined))return null;
  const focal=updates.focal??previous?.focal??10;
  const state=pair?{focal,focal2:8,gap:+(focal*.6).toPrecision(12)}:{focal,objectDistance:+(focal*2.4).toPrecision(12),blocked:50};
  Object.assign(state,previous,updates);
  if(Object.values(state).some(x=>!Number.isFinite(x)) || state.focal<.5||state.focal>1000)return null;
  if(pair){
    const plane=/(?:移到|放在|位于|处在|推到|在)(?:第一片|前镜|前一片)(?:凸透镜|透镜)?的?(?:后)?焦点(?![前后内外])|(?:镜距|间距)(?:等于|为|是)第一片的?焦距/.test(q);
    const afocal=/共焦(?:时|后|位置|处|[?。!，,]|$)|(?:镜距|间距|相距).{0,6}焦距之和/.test(q);
    if(plane&&afocal)return null;
    if(plane||afocal){
      const gap=plane?state.focal:+(state.focal+state.focal2).toPrecision(13);
      if(updates.gap!==undefined&&Math.abs(gap-updates.gap)>1e-10)return null;
      state.gap=gap;
    }
    if(state.focal2/focal<.2||state.focal2/focal>4||state.gap/focal<.16||state.gap/focal>12)return null;
  }else{
    if(/物距(?:等于|为|是)焦距|(?:放在|移到|位于|在)焦点(?![内外以])(?:上|处)?/.test(q)){
      if(updates.objectDistance!==undefined&&updates.objectDistance!==focal)return null;
      state.objectDistance=focal;
    }else if(/焦点内|焦距内|一倍焦距以内|正立虚像/.test(q)){
      if(updates.objectDistance>=focal)return null;
      state.objectDistance=updates.objectDistance??.55*focal;
    }
    if(state.objectDistance/focal<.25||state.objectDistance/focal>6||state.blocked<0||state.blocked>100)return null;
  }
  const relative=!pair&&blocked!==undefined&&/透光率|通光面积占|透过的光占|剩下百分之几|还剩多少比例/.test(q)&&!/像距|放大率|多远|几厘米|流明|瓦特|勒克斯/.test(q);
  if(!previous&&!relative&&/多少|多远|计算|算出|求|几厘米/.test(q)&&
      (pair?updates.gap===undefined:updates.objectDistance===undefined))return null;
  return state;
}

function pairLesson(s){
  const {focal:f,focal2:g,gap:d}=s;
  const initial=opticalState(s),sum=initial.afocalGap;
  const description=initial.kind==="parallel"?"出射光平行，没有有限的会聚点。":
    initial.kind==="plane"?"光束刚好在第二片的光心交叉，穿过后继续发散。":
    initial.kind==="virtual"?"出射光发散，反向延长线在第二片左侧 "+fmt(-initial.imageDistance)+" cm 处相交。":
    "出射光会聚在第二片右侧 "+fmt(initial.imageDistance)+" cm 处。";
  const positions=["converge","plane","virtual","parallel","far"].map(k=>benchPreset(k,s).gap);
  return {kind:"opticalBench",title:"两片凸透镜与平行光",input:{mode:"pair"},defaults:s,
    quantities:{offset:{label:"第一焦点相对镜二",unit:"cm"},afocalGap:{label:"共焦间距",unit:"cm"},imageDistance:{label:"出射交点距镜二",unit:"cm"}},
    opening:"两片凸透镜也能让光发散。要看第二片在第一片焦点的哪一侧，以及它们相差多远。图中两片薄透镜共轴，平行光沿轴入射。取 $f_1="+fmt(f)+"$ cm、$f_2="+fmt(g)+"$ cm，镜距 $d="+fmt(d)+"$ cm 时，"+description,
    steps:[
      ...(Math.abs(d-positions[0])>1e-10?[["initial","按给定镜距看出射光","先从镜距 "+fmt(d)+" cm 追踪上、下两条入射光。"+description]]:[]),
      ["converge","在第一焦点之前接住光束","将镜距调到 "+fmt(positions[0])+" cm。此时 $d<f_1$，光还在向轴线靠拢，第二片再把它折向光轴，交点提前到来。"],
      ["plane","把第二片移到光束交叉处","当 $d=f_1="+fmt(f)+"$ cm，光束在第二片的光心相交。光线穿过光心时方向保持不变，所以越过镜面后仍会发散。此时交点距镜二恰好为零。"],
      ["virtual","刚越过焦点，光先发散","镜距为 "+fmt(positions[2])+" cm 时，第一片形成的光点处在第二片的焦距内。第二片让光束收拢一些，仍不足以让它相交。向左延长出射光，虚交点在第二片左侧 "+fmt(g)+" cm。"],
      ["parallel","找出平行出射的位置","两片镜头相距 $f_1+f_2="+fmt(sum)+"$ cm 时，第一片的焦点正好是第二片的前焦点。出射光平行。此处像距没有有限值，图上的曲线断开。"],
      ["far","再拉开一些，重新会聚","此时 $d="+fmt(positions[4])+"$ cm，第一片形成的光点离第二片已超过一个焦距，光束重新会聚。由薄透镜关系得到 $v_2=\\frac{f_2(f_1-d)}{f_1+f_2-d}$。交点在第二片右侧时取正，虚交点在左侧时取负。"]
    ]};
}

function apertureLesson(s,lower,claim,prior){
  const lens=opticalState(s);
  const compare=claim.prior&&prior;
  const baseline=compare?opticalState(prior).transmission:100;
  if(claim.percent!==undefined&&(!baseline||compare&&
      (prior.focal!==s.focal||prior.objectDistance!==s.objectDistance)))return null;
  const percent=n=>Number(n.toFixed(2))+"%";
  const ratio=lens.transmission*100/baseline;
  const delta=ratio-claim.percent;
  const response=claim.percent===undefined?"":(Math.abs(delta)<.005?"按这个精度，估计相符。":
    "比 "+percent(claim.percent)+(delta>0?" 多":" 少")+"约 "+Number(Math.abs(delta).toFixed(2))+" 个百分点。");
  const area="均匀照明时，透过的光量约为"+(compare?"调整前":"无遮挡时")+"的 **"+percent(ratio)+"**。"+response+
    "直挡板从"+(lower?"下":"上")+"边缘遮过直径的 "+fmt(s.blocked)+"%。圆形镜面越靠边，横截的弦越短，"+
    "所以遮挡高度与遮住的面积不成正比。";
  const partial=s.blocked>0&&s.blocked<100;
  const opening=claim.percent!==undefined||s.blocked!==50?area:
    "把挡板贴在凸透镜上，从"+(lower?"下":"上")+"边缘逐渐推进。只要原来能在光屏上得到清晰实像，遮半片后**像仍然完整，只是整体变暗**，位置和大小都不变。";
  const at=lens.kind==="covered"?"已全遮，没有光通过。":
    lens.kind==="focus"?"物距等于焦距，来自同一物点的出射光平行，光屏接不到清晰像。":
    lens.kind==="virtual"?"物距小于焦距，形成正立放大的虚像，光屏接不到。":
    "倒立实像在透镜右侧 "+fmt(lens.imageDistance)+" cm，像面照度约为同一物距无遮挡时的 "+percent(lens.transmission)+"。";
  return {kind:"opticalBench",title:s.blocked===50?"遮住半片凸透镜":"凸透镜遮挡与通光面积",input:{mode:"aperture",lower},defaults:s,
    quantities:{transmission:{label:"通光面积占比",unit:"%"},imageDistance:{label:"像距",unit:"cm"},magnification:{label:"放大率"},illumination:{label:"相对像面照度",unit:"%"}},
    opening:opening+"图中取焦距 "+fmt(s.focal)+" cm、物距 "+fmt(s.objectDistance)+" cm。"+(partial&&s.blocked!==50&&lens.kind!=="focus"?"挡板贴在镜面上，部分遮挡不改变像的完整性和位置。":"")+(lens.kind==="real"?"":at),
    steps:[
      ...(s.blocked>0?[["initial","先看挡板后还剩哪些光线","挡板遮过直径的 "+fmt(s.blocked)+"%，通光面积占 "+percent(lens.transmission)+"。"+at]]:[]),
      ["open","一束光对应一个物点","移开挡板。看烛焰顶端和烛身底端，每一点都能把光送往整片透镜。各自的光束折射后，分别决定像上对应的一点。"],
      ["half","挡住半片，观察两个物点","上下拖动挡板。挡板贴在镜面上，只去掉一部分光路。另半片仍能接收来自每个物点的光。物距和焦距都没变，$1/v=1/f-1/u$ 给出的成像位置也不变。"],
      ["cover","比较圆形通光口的面积","遮过一半直径恰好挡住一半圆面积。若只遮过四分之一直径，仍有约 80.45% 的面积通光。固定物距和焦距，忽略衍射、像差与边缘渐晕，像面照度约与通光面积成正比。全遮时没有光成像。"],
      ["focus","把蜡烛移到焦点试试","当 $u=f$ 时，同一物点发出的光经透镜后彼此平行，有限远处没有清晰像。再将蜡烛移向透镜，虚线反向延长后相交，形成正立虚像。此时没有可接收清晰像的光屏，也就不显示像面照度。"]
    ]};
}

export function opticalBenchLesson(question,previous){
  if(typeof question!=="string"||question.length>200)return null;
  const q=presentationIntent(question.normalize("NFKC")).replace(/\s+/g,"").toLowerCase()
    .replace(/只用(?=(?:一[块片张个])?(?:挡板|遮光板|黑纸|直边挡板))/,"用")
    .replace(/d=f_?1\+f_?2(?!\d)/g,"间距等于焦距之和").replace(/d=f_?1(?![\d+])/g,"间距等于第一片焦距");
  if(!independentExplanation(q)||shortAnswerRequested(q)||presentationMode(q)==="text"||excluded.test(q))return null;
  if(/双缝|镜头组|双凸透镜|折射角|双面镜|光栅|衍射|投影仪|闪烁|烛光亮度|点灭|熄灭|吹灭|反光板|平行平板|贴在一起|紧贴在一起|接触放置|间距为零|共光心|不同颜色|适用范围|不确定|是否足够|能不能确定/.test(q))return null;
  const pair=lensPair.test(q);
  const mask=shield.test(q);
  const previousMode=previous?.kind==="opticalBench"?previous.input?.mode:null;
  const follow=previousMode && /^(?:如果|那|再|接着|继续|把|刚才|改|调整|换|移动|调|让|上次|还是)|其余不变/.test(q) && !/换一道|新题|不沿用|另一题|单片|一片凸透镜/.test(q);
  const followPair=follow&&previousMode==="pair"&&!mask&&/镜距|间距|第二片|第[一二]片|f_?[12]|共焦/.test(q);
  const followMask=follow&&previousMode==="aperture"&&!pair&&/挡板|遮光|遮住|遮挡|挡住|上半片|下半片|全开|全遮|蜡烛.{0,5}(?:移到|靠近)|物距|调.{0,4}焦距|焦距(?:调|改|换)/.test(q);
  if(!followPair&&!followMask&&/刚才|沿用|上次|其他不变|其余不变/.test(q))return null;
  if(pair||followPair){
    if(mask||!followPair&&!beam.test(q)||/蜡烛|物距|物体|光源位置|点光源|屏幕|镜间有|放大率|放大倍数|光心错/.test(q))return null;
    if(/只有一片|第一片和第三片|从右向左|从右往左|右侧入射/.test(q))return null;
    const s=parse(q,true,followPair?previous.defaults:null);
    return s?pairLesson(s):null;
  }
  if(!followMask&&(!mask||!/凸透镜/.test(q)||!/烛|成像|亮|光屏|清晰|变暗|一半|半片|光路|半部|挡板|像/.test(q)))return null;
  if(/(?:蜡烛|烛焰|光源|光屏|屏幕|物体)(?:的|被|上半|下半|一半|一部分|部分|整个|个|片|上|下|用纸|用挡板|黑纸|挡板|只|让){0,5}(?:盖|挡|遮|蒙)|遮住.{0,5}透镜前(?:面|方|的).{0,4}(?:烛|物体)|挡住.{0,5}透镜前(?:面|方|的).{0,4}(?:烛|物体)|(?:上半|下半).{0,3}(?:蜡烛|烛焰|光屏|屏幕|物体)(?:被|用|让|遮|挡|$)/.test(q))return null;
  if(/挡住.{0,2}(?:蜡烛|烛焰|光屏|屏幕|物体|光源)|遮住.{0,2}(?:蜡烛|烛焰|光屏|屏幕|物体|光源)|烛焰.{0,3}被挡|蜡烛.{0,3}被遮|遮住中间|遮住中心|中间.{0,3}小孔|中央|小孔|左半|右半|紧贴光屏|离开透镜|平行光|挡板距|靠近光屏|两片/.test(q))return null;
  if(/不均匀|非均匀|高斯光|半透明|透光材质|滤光片|绝对光量|光通量为|挡板面积|面积的?\d+%|光源尺寸/.test(q))return null;
  const claim=lightPrediction(q);
  if(!claim||claim.percent!==undefined&&!followMask&&!/直径|高度|上半|下半|一半|半个|半片/.test(claim.text))return null;
  const prior=followMask?previous.defaults:null;
  const s=parse(claim.text,false,prior);
  const direction=q.match(/下半|上半|从下|从上|自下|自上/g);
  if(direction?.some(x=>x.includes("上"))&&direction.some(x=>x.includes("下"))&&!/换成|改为|改成/.test(q))return null;
  const lower=direction?direction.at(-1).includes("下"):!!(followMask&&previous.input.lower);
  return s?apertureLesson(s,lower,claim,prior):null;
}
