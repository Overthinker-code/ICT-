export function perspectiveLesson(query) {
  const q = query.normalize("NFKC").toLowerCase().trim();
  if (q.length > 260 || !/一点透视|1点透视|单点透视|平行透视|消失点|灭点|one[- ]point perspective|vanishing point/.test(q))
    return null;
  const road = /公路|马路|道路|直路|路标|road/.test(q);
  const general = /^(?:请|帮我|图解|解释|演示|介绍|什么是|画出|一下|讲讲|看看|可视化|用图|通俗|的|[ ，。?])*(?:一点透视|单点透视|平行透视|1点透视|消失点|灭点|one[- ]point perspective)(?:是什么|怎么画|原理|为什么近大远小|[ ?。!])*$/.test(q);
  if (!road && !general) return null;
  if (/两点|二点|三点|多点|多个|两个|另一个|鱼眼|反透视|焦距|镜头|相机|视场|曲线|弯|坡|仰视|俯视|旋转|上下|向上|向下|高低|升降|移动视平线|高度|建筑|房间|室内|铁路|铁轨|街道|推导|求证|坐标|代码|编程|翻译|两条|不平行|照片|不要画|只用文字|纯文字|two[- ]point|three[- ]point|vertical/.test(q)) return null;
  const interval = /(?:每隔|间距(?:为|是)?|相隔|每)\s*(\d+)\s*(?:米|m\b)/;
  const spacing = Number(q.match(interval)?.[1] ?? 5);
  const rest = q.replace(interval, "").replace(/1点透视/g,"");
  if (spacing < 2 || spacing > 15 || /[\d%°=]|[零一二两三四五六七八九十百半]+\s*(米|公里|厘米|毫米|度|个点)/.test(rest))
    return null;
  const left = /偏左|向左|在左|移到左/.test(q), right = /偏右|向右|在右|移到右/.test(q);
  const vanish = left === right ? 50 : left ? 25 : 75;
  const second = 5 + spacing;
  const ratio = Number((500/second).toFixed(2));
  return {
    kind: "perspective", title: "一点透视 · 公路的消失点",
    opening: "固定公路近端，消失点移向哪边，公路远端就偏向哪边。两侧路沿在实景中平行，在画面上延长却会交于视平线上的同一点。",
    input: {}, defaults: { vanish, spacing, guides: 1 },
    quantities: {
      center: { label: "第二排中心横坐标", unit: "%" },
      widthRatio: { label: "第二排路宽 / 第一排", unit: "%" },
    },
    steps: [
      ["road","沿视平线移动消失点","拖动圆环。近端固定时，越远的路标跟随消失点移动得越多。横坐标从画面的左边缘算起，正中是 50%。"],
      ["depth","为什么等距路标越看越密","示例中第一排在前方 5 米，路标每隔 "+spacing+" 米设置一排。投影宽度与纵深成反比，第二排的路宽是第一排的 $5/"+second+"$，约 "+ratio+"%。继续向远处看，相邻两排的图上间隔也越来越小。"],
      ["compare","左右移动会改变宽度比吗","保持间距不动，左右拖动消失点。第二排的中心位置变了，路宽比例却不变。再调大间距，看看这个比例怎样变化。"],
    ],
  };
}
