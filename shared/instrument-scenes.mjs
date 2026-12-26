// A scene has a physical object, an intervention and a measurable outcome.
// The server, MCP renderer and learner's step list use the same inventory.
const wave=[
  ["slits","双缝怎样产生明暗条纹","拖动双缝旁的圆点，再把屏上探针从中央亮纹移向暗纹。"],
  ["hits","一次探测一个光子","清屏后逐个发射，再累积一千次，比较屏上的落点密度。"],
  ["marker","知道路径会怎样","给两条路径加上可区分的标记，重新累积后与未标记的图样对照。"],
];
const tube=[
  ["eject","光子能否打出电子","调整光频率，观察金属阴极表面。比较光子能量和逸出功。"],
  ["flux","多照一些光","固定光频率，改变光子通量。留意出现的电子数和最大初动能。"],
  ["stop","怎样让电子停下来","调节反向电压，观察最快的电子能走多远。"],
];
export const instruments={
  double_slit:{view:"light",steps:wave},
  photoelectric:{view:"light",steps:tube},
  refraction:{view:"rays",steps:[
    ["incidence","从法线量角","拖动光源，比较入射角和反射角。"],
    ["snell","界面两侧的光线","对照入射侧和透射侧的折射率与角度。"],
    ["critical","越过临界角","从光密介质射向光疏介质，比较临界角两侧的光路。"],
  ]},
  polarization:{view:"rays",steps:[
    ["axis","转动检偏器","拖动检偏器边缘的把手，改变透振轴夹角。"],
    ["projection","电场在轴上的投影","比较入射和透射电场振幅，找出投影为零的位置。"],
    ["intensity","检验透射光强","拖动曲线上的读数点，比较 0°、45° 与 90°。"],
  ]},
  stress_optics:{view:"stress",steps:[
    ["polarizers","先看两片偏振片","点「零光程差」，转动检偏器，找到消光位置。"],
    ["plate","在中间加入透明薄片","恢复题设，保持两片偏振片正交，转动薄片主轴。"],
    ["colors","不同波长怎样显色","固定薄片方向，比较三个代表波长的透射强度。"],
  ]},
  gas:{view:"process",steps:[
    ["initial","共同初态","比较两只气缸的初始压强与体积。"],
    ["process","同体积对比","同步改变体积，观察等温和绝热两缸的分子运动。"],
    ["final","末态压强","核对两只活塞的位置以及两条曲线上的压强。"],
  ]},
  piston:{view:"process",steps:[
    ["equilibrium","平衡位置","比较内外压力，确认活塞所受合力。"],
    ["offset","移动活塞","拖动活塞，比较膨胀和压缩时的净力方向。"],
    ["compare","线性近似的限度","对比实际回复力与平衡点附近的线性近似。"],
  ]},
  wave:{view:"process",steps:[
    ["source","跟踪一个质点","选定观察点，记下质点的位置和速度。"],
    ["quarter","四分之一周期","观察波形右移时，标记质点如何上下运动。"],
    ["period","一个完整周期","比较质点和波峰各自走过的距离。"],
  ]},
};
// Keep each controlled change identical in the lesson and in the optical
// bench. Named colours without a specified wavelength use reference values.
export function slitSweep(scene){
  const p=scene?.parameters;
  if(scene?.type!=="double_slit"||!p||p.panel!==0||p.duality||p.marked||p.blocked||p.slitWidth)return;
  const raw=scene.source?.originalText;
  if(typeof raw!=="string"||![p.wavelength,p.distance,p.separation].every(v=>Number.isFinite(v)&&v>0))return;
  const text=raw.normalize("NFKC").replace(/\s/g,"");
  if(!text||/遮|挡|路径|单光子|一颗|衍射|单缝|白光|混合|同时照|叠加|紫外|红外/.test(text))return;
  const colors={红:650,橙:610,黄:580,绿:530,蓝:470,紫:410};
  const named=[...new Set(Array.from(text.matchAll(/([红橙黄绿蓝紫])(?=光|色光|[、和与及,红橙黄绿蓝紫])/g),m=>m[1]))];
  const explicit=Array.from(text.matchAll(/(\d+(?:\.\d+)?)(?:nm|纳米)/gi),m=>Number(m[1]));
  const values=explicit.length?explicit:named.map(c=>colors[c]);
  if(named.length>2||values.length>2||values.some(v=>v<380||v>780)||named.length&&explicit.length)return;
  const d=p.separation;
  const gap=/缝(?:间)?距(?:离)?|两缝间隔/.test(text);
  const less=gap&&/缝(?:间)?距.{0,8}(?:减小|缩小|变小|减半|变窄)|缩小.{0,5}缝距/.test(text);
  const more=gap&&/缝(?:间)?距.{0,8}(?:增大|加大|变大|加倍|变宽)|(?:增大|拉大).{0,5}缝距/.test(text);
  if(less&&more||values.length<2&&!less&&!more)return;
  const label=i=>named[i]?named[i]+"光":"单色光";
  const first=values[0]??p.wavelength;
  const stages=[{key:"slits",wavelength:first,separation:d,label:label(0)}];
  if(values.length===2&&values[0]!==values[1]){
    stages.push({key:"colour",wavelength:values[1],separation:d,label:label(1)});
  }
  const changed=less?d/2:d*2;
  if((more||less)&&changed>=.01&&changed<=10){
    stages.push({...stages.at(-1),key:"gap",separation:changed});
  }
  // The instrument labels angles outside |y/L| <= 0.05 as extrapolated.
  // Do not teach a precise first-order spacing outside that window.
  if(stages.some(s=>s.wavelength*.001/s.separation>50))return;
  return stages.length>1?stages:undefined;
}

export function instrumentSteps(scene){
  if(!Object.hasOwn(instruments,scene?.type))return;
  if(scene.type==="double_slit" || scene.type==="photoelectric"){
    const p=scene.parameters??{};
    const sweep=slitSweep(scene);
    if(sweep)return sweep.map(({key,wavelength,label,separation})=>[
      key,key==="slits"?"从中央量到相邻亮纹":key==="colour"?"换用 "+wavelength+" nm "+label:
        separation>p.separation?"增大缝距":"减小缝距",
      "波长 "+wavelength+" nm，缝距 "+separation+" mm。读出第一条亮纹到中央的距离。",
    ]);
    if(scene.type==="double_slit"&&(p.slitWidth>0||p.blocked)&&p.panel!==2){
      const single=["single","遮住一条缝","比较单缝的宽亮带与双缝细条纹，再找单缝衍射第一暗纹。"];
      const stages=p.blocked?[single,wave[1],wave[2]]:p.marked?[wave[2],wave[1],single]:
        p.panel===1?[wave[1],single,wave[2]]:[wave[0],single,wave[2]];
      return p.duality?[...stages,tube[0],tube[2]]:stages;
    }
    const order=p.panel===1?[wave[1],wave[0],wave[2]]:wave;
    if(p.duality)return p.panel===2?[...tube,order[0],order[1]]:[...order,tube[0],tube[2]];
    if(p.panel!==undefined)return p.panel===2?tube:order;
  }
  return instruments[scene.type].steps;
}

// Keep the full bench in local view state. A cited observation describes only
// the instrument that was actually in view when the learner clicked Record.
export function lightObservation(values) {
  const keys=values.panel===2?["panel","frequency","work","brightness","reverse"]:
    ["panel","wavelength","separation","distance","probe","blocked",...(values.slitWidth?["slitWidth"]:[]),...(values.panel===1?["marked","hits"]:[])];
  return Object.fromEntries(keys.filter(key=>Number.isFinite(values[key])).map(key=>[key,values[key]]));
}
