const quantity=(label,unit="")=>({label,unit});
const legNumber="(?:\\d+(?:\\.\\d+)?|\\.\\d+)";
const lengthUnit="(?:厘米|毫米|米|cm|mm|m)";
const canonicalUnit=s=>({厘米:"cm",毫米:"mm",米:"m"}[s]??s);
const drawing=/拼|几何证明|面积证明|图形|可视化|拖动|操作|演示|画|逐层|一层一层/;
const invalid=/仅用文字|只(?:用|要|看)?文字|不(?:用|要|需(?:要)?)(?:任何)?(?:画|图|演示)|别画|纯代数|求斜边|求直角边|斜边为|逆定理|弦图以外|欧几里得|欧氏|伽菲尔德|余弦定理|非直角|锐角三角形|钝角三角形|阴影部分|梯形|额外|另外|体积|随机|概率|只(?:给|要)答案|反例|归纳法|等比|立方|翻译|不用拼|不想画|用英语|英文|用相似|只能旋转|不许平移|不能平移|只许旋转|折叠|剪碎/;

export function dissectionLesson(query,previous){
  if(typeof query!=="string"||query.length>260||invalid.test(query))return null;
  const q=query.replaceAll("²","^2").normalize("NFKC").replace(/[−–]/g,"-").replace(/\\(?:cdots|ldots)|[⋯…]+|\.{3,}/g,"...").replace(/\s|\$/g,"");
  const old=previous?.kind==="dissection"&&["odd","pythagoras"].includes(previous.input?.mode)&&previous.defaults?previous:undefined;
  const continuation=old&&/^(?:请|帮我|那|再|把|这次|现在|继续|换|改|调|设|试|若|如果)/.test(q);
  const oddIdentity=/1\+3(?:\+5)?\+\.\.\.\+\(2n-1\)(?:=n\^2)?/i;
  const oddTarget=oddIdentity.test(q)||/前.{0,5}(?:个|项)?(?:正)?奇数(?:的)?(?:连续)?(?:和|相加)|连续(?:正)?奇数.{0,6}(?:和|相加)/.test(q);
  const pythTarget=/勾股定理|毕达哥拉斯定理|直角三角形.{0,10}(?:两直角边|斜边).{0,8}平方/.test(q);
  if(oddTarget&&pythTarget)return null;
  if((oddTarget||continuation&&old.input.mode==="odd")&&(drawing.test(q)||continuation)){
    let rest=q.replace(oddIdentity,"").replace(/(?:等于|是|为|=)n\^2(?![\d+\-*/^])/i,"");
    const n=rest.match(/(?:n(?:=|取|设为|换成|改成|为)|前)(\d+)(?:个(?:正)?奇数|项)?/i);
    if(n)rest=rest.replace(n[0],"");
    if(/[\d=+*/^<>-]|从三|从零|从负|负奇数|偶数|跳过|其他|周长|剩余|乘积/.test(rest))return null;
    const count=n?Number(n[1]):continuation?old.defaults.n:5;
    if(!(Number.isInteger(count)&&count>=1&&count<=24))return null;
    return {kind:"dissection",title:"用奇数逐层拼正方形",input:{mode:"odd"},
      defaults:{n:count,placed:0},quantities:{side:quantity("已拼边长","格"),tiles:quantity("已拼方格","格"),layer:quantity("最近一层","格")},
      opening:"把每个正奇数看成一圈 L 形方格。第 $k$ 层沿着已有正方形的两条边拼上，横排有 $k$ 格，竖排再补 $k-1$ 格，正好是 $2k-1$ 格。",
      steps:[["unit","从一个方格开始","把第一片拖入虚线框，得到边长为 1 的正方形。"],
        ["layer","拼上一层 L 形方格","已拼边长 $k-1$ 时，添一行一列，共用 $k+(k-1)=2k-1$ 格。共享的角只计算一次。"],
        ["total","用边长核对总数","完整拼到第 $n$ 层，方格既可按各层相加，也可按边长计算。于是 $1+3+\\cdots+(2n-1)=n^2$。"]]};
  }
  if(!(pythTarget||continuation&&old.input.mode==="pythagoras")||!(drawing.test(q)||continuation))return null;
  let rest=q.replace(/a\^2\+b\^2=c\^2/i,"");
  const vals={},units=[];
  for(const m of [...rest.matchAll(new RegExp("([ab])(?:=|为|设为|换成|改成)("+legNumber+")("+lengthUnit+")?","gi"))]){
    const key=m[1].toLowerCase();if(key in vals)return null;vals[key]=Number(m[2]);if(m[3])units.push(canonicalUnit(m[3]));rest=rest.replace(m[0],"");
  }
  const pair=rest.match(new RegExp("(?:两(?:条)?直角边|直角边)(?:长度)?(?:分别)?(?:长|为|是|换成|改成|取|=)?("+legNumber+")("+lengthUnit+")?(?:和|与|、|,|及)("+legNumber+")("+lengthUnit+")?","i"));
  if(pair){if(Object.keys(vals).length)return null;vals.a=Number(pair[1]);vals.b=Number(pair[3]);for(const unit of [pair[2],pair[4]])if(unit)units.push(canonicalUnit(unit));rest=rest.replace(pair[0],"");}
  if(/[\d=^<>*/+-]|斜边等于|边长未知|指定角|旋转角度|等腰以外/.test(rest)||new Set(units).size>1)return null;
  const unit=units[0]??(continuation?old.input.unit:""),base=continuation?old.defaults:{a:3,b:4};
  if(Object.keys(vals).length===1&&!continuation)return null;
  const a=vals.a??base.a,b=vals.b??base.b;
  if(![a,b].every(x=>Number.isFinite(x)&&x>=.1&&x<=50))return null;
  if(continuation&&units.length&&old.input.unit!==unit&&Object.keys(vals).length<2)return null;
  const area=unit?unit+"²":"";
  return {kind:"dissection",title:"四个直角三角形拼出勾股定理",input:{mode:"pythagoras",unit},
    defaults:{a,b,p0:0,p2:0,p3:0},quantities:{frameArea:quantity("外框面积",area),triangleArea:quantity("四块三角形面积",area),remaining:quantity("完整拼法的留白",area)},
    opening:"取四个全等直角三角形，直角边为 $a,b$，斜边为 $c$。在同一个边长 $a+b$ 的正方形里改变拼法，外框面积和这四块的面积都不变。",
    steps:[["hypotenuse","先看斜边围出的正方形","中间四条边都等于 $c$。同一直线旁的两个锐角互余，所以中间四角都是直角，留白面积是 $c^2$。"],
      ["rearrange","平移三块三角形","拖动有编号的色块，或点「移动下一块」。第四块已在两种拼法共同的位置。每块只平移，边长与面积保持不变。"],
      ["areas","比较两种拼法的留白","把三块移到目标位置后，留白恰好分成边长 $a$ 和 $b$ 的两个正方形。同一外框减去同样四块，得 $c^2=a^2+b^2$。"]]};
}
