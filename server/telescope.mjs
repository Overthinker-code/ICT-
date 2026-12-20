import {independentExplanation,presentationMode,shortAnswerRequested} from "./subject-tools.mjs";
import {telescopeModel,telescopeLimits} from "../labs/telescope.mjs";
const fmt=x=>Number(x.toPrecision(5));
const units={mm:1,毫米:1,cm:10,厘米:10,m:1000,米:1000};
function parse(text,prior){
  let q=text.normalize('NFKC').toLowerCase().replace(/\s/g,'');
  const own=/开普勒式?(?:天文)?望远镜|keplerian(?:refracting)?telescope/.test(q)||
    /望远镜/.test(q)&&/正透镜|会聚透镜|凸透镜|双透镜|物镜|目镜|开普勒/.test(q);
  if(!own&&!(prior&&/镜距|物镜|目镜|共焦/.test(q)))return null;
  if(/伽利略|目镜的?(?:口径|直径)|凹透镜|反射式|双筒|显微镜|厚透镜|像差|棱镜|有限远|近物|非共轴|斜入射|视场角|相机|摄影|偏心|负透镜|凹面镜|太阳|投影|程序|写诗|购买|推荐|望远镜史|发明|只用文字|不画|不要画|如图|第三片|倍率为|放大率为/.test(q))return null;
  const params={},unit="(mm|毫米|cm|厘米|m|米)";
  q=q.replace(new RegExp("(?:物镜和目镜的?)?焦距分别(?:是|为)?([0-9.]+)"+unit+"?(?:和|、|,|与)([0-9.]+)"+unit),(_,a,u,b,v)=>{
    params.objective=+a*units[u??v];params.eyepiece=+b*units[v];return "";
  });
  for(const [name,pattern] of Object.entries({objective:"物镜(?:的)?焦距",eyepiece:"目镜(?:的)?焦距",aperture:"(?:物镜)?(?:口径|直径)",spacing:"间距|镜距|相距"})){
    const re=new RegExp("(?:"+pattern+")(?:为|是|设为|改成|改为|变为|调到|换成|=|:)?([0-9.]+)"+unit);
    q=q.replace(re,(_,a,u)=>{params[name]=+a*units[u];return ""});
  }
  q=q.replace(/([0-9.]+)(nm|纳米)/,(_,a)=>{params.wavelength=+a;return ""});
  if(/[0-9]|[一二两三四五六七八九十百千半](厘米|毫米|米|度|倍)|加倍|减半|翻倍|缩短一半/.test(q.replace(/2[片个枚块]/g,"")))return null;
  if(!prior&&(params.objective===undefined)!==(params.eyepiece===undefined))return null;
  if(!prior&&!params.objective&&params.spacing!==undefined)return null;
  const objective=params.objective??prior?.objective??600;
  const eyepiece=params.eyepiece??prior?.eyepiece??50;
  const aperture=params.aperture??prior?.aperture??objective/10;
  const refocus=params.objective!==undefined||params.eyepiece!==undefined||/重新共焦|恢复共焦/.test(q);
  const spacing=params.spacing??(prior&&!refocus?prior.spacing:objective+eyepiece);
  const defaults={objective,eyepiece,spacing,aperture,wavelength:params.wavelength??prior?.wavelength??550};
  const [lo,hi]=telescopeLimits(defaults).spacing;
  if(!(objective>=50&&objective<=5000&&eyepiece>=objective/50&&eyepiece<=objective*.65&&aperture>=2&&aperture<=objective/4&&spacing>=lo&&spacing<=hi&&defaults.wavelength>=380&&defaults.wavelength<=780))return null;
  return defaults;
}
export function telescopeLesson(question,previous){
  if(!question||!independentExplanation(question)||presentationMode(question)==="text"||shortAnswerRequested(question))return null;
  const defaults=parse(question,previous?.kind==="telescope"?previous.defaults:null);
  if(!defaults)return null;
  const {objective:F,eyepiece:f,aperture:D,wavelength,spacing}=defaults;
  const {readings:m,mode}=telescopeModel(defaults);
  const metric=(label,unit)=>({label,unit});
  return {kind:"telescope",title:"开普勒望远镜 · 从共焦到分辨率",input:{},defaults,
    opening:"开普勒望远镜用两片凸透镜。先用长焦物镜把远处的景物成倒立实像，再透过短焦目镜观察。图中跟踪轴上平行光，采用近轴薄透镜模型。未指定的参数使用演示值。",
    quantities:{spacing:metric("两镜间距","mm"),error:metric("相对共焦偏移","mm"),power:metric("共焦角放大率","倍"),ratio:metric("物镜焦比",""),limit:metric("极限分辨角","″"),lunar:metric("月面分辨尺度","km")},
    steps:[
      ["focus","两片透镜怎样摆放","物镜焦距 "+F+" mm，目镜焦距 "+f+" mm。两镜相距 "+fmt(F+f)+" mm 时，物镜后焦点与目镜前焦点重合，出射光平行。初始镜距 "+fmt(spacing)+" mm，出射光"+mode+"。"],
      ["short","缩短镜距","中间像落在目镜的一倍焦距以内，出射光发散。拖动右侧目镜，比较两侧边缘光线的间距。"],
      ["long","拉长镜距","中间像距目镜超过一倍焦距，出射光会聚。恢复共焦后，角放大率 $M=-f_o/f_e="+fmt(m.power)+"$，负号表示倒像。换短焦目镜并重新共焦，像的视角增大。"],
      ["resolution","放得更大，能分清更小的月坑吗","物镜口径 "+fmt(D)+" mm，波长 "+wavelength+" nm，瑞利判据给出 $\\theta=1.22\\lambda/D$，约 "+fmt(m.limit)+" 角秒。按月距 38.44 万千米，理想条件下对应两点间隔约 "+fmt(m.lunar)+" km。口径减半，间隔加倍。换目镜只能改变共焦倍率。实际辨认月坑还受大气与对比度影响。"]
    ]};
}
