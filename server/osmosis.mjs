// Tonicity and initial water flux, cf. OpenStax Biology 2e, 5.2, Fig. 5.13.
// Quantitative, procedural and multiple-process questions need their own context.
export function osmosisLesson(question) {
  const q = question.normalize("NFKC").replace(/\s/g, "");
  const plant = /植物|细胞壁|液泡|原生质层|细胞液/.test(q);
  // Compare the outside solution to the cell sap, including plain-language descriptions.
  const outer = /(?:细胞外|外液|外界|外部|外边|外面)(?:的)?(?:溶液|液体|盐水|糖水)?(?:比(?:细胞液|细胞内|里面|内部))?(?:更|较|偏|比较)?(浓(?!度)|稀)/.exec(q)?.[1];
  const hyper = outer === "浓" || /高渗|高浓度|浓盐水|浓糖水|外(?:界|液|部)[^，。？,?]{0,9}(?:浓度高|浓度较高|高于|大于)/.test(q);
  const iso = /等渗|内外浓度相同|内外浓度相等/.test(q);
  const hypo = outer === "稀" || /低渗|低浓度|清水|纯水|外(?:界|液|部)[^，。？,?]{0,9}(?:浓度低|浓度较低|低于|小于)/.test(q);
  if (!/质壁分离/.test(q) && !(plant && (hyper || iso || hypo || /渗透作用|渗透吸水|吸水.{0,6}失水|失水.{0,6}吸水/.test(q)))) return null;
  if (q.length > 125 || /实验|操作|步骤|制片|培养|显微镜|观察材料|装片|试剂|配制|配置|切片|滴加|取材|怎么做|怎么配|如何做|用量|浓度梯度|处理时间|分钟|小时|多少|计算|测量|\d|[%=<>]|[零一二三四五六七八九十百]+(?:倍|克|升|毫|秒|分之)|摩尔|数值|图中|根据图|据图|如图|曲线|如表|读图|选项|填空|不要画|别画|无需图|只用文字|纯文字/.test(q)) return null;
  if (/动物|红细胞|细菌|真菌|微生物|病毒|人体|原生质体培养|死细胞|活性丧失|代谢|分生区|幼嫩|尿素|乙醇|甘油|葡萄糖|离子|(?<!不)(?:可透|能透过|能透膜|溶质(?:可以|能)(?:自由)?(?:通过|透过|进去|穿过))|自动复原|自发复原|渗透压|压强|水势|温度|运输|光合|呼吸|蒸腾|扩散|分裂|遗传|另[外一]|再(?:算|解释|画)|分别求/.test(q)) return null;

  const recovery = /复原|恢复|重新吸水/.test(q);
  const first = iso && !hyper && !hypo ? "equal" : hypo && !hyper && !iso && !recovery ? "dilute" : "concentrated";
  const steps = {
    concentrated: ["高渗时，原生质层与细胞壁分开",
      "水净流向外液，液泡缩小。细胞壁伸缩性小，轮廓基本不变。细胞膜随原生质层内缩，壁与膜之间的空隙由外液填充。"],
    equal: ["等渗时，水仍在双向移动",
      "在初始无膨压的示例中，水分子仍能进出，两个方向的水量相等，液泡大小基本不变。"],
    dilute: [recovery ? "复原时，原生质层重新贴壁" : "低渗时，细胞壁限制膨胀",
      (recovery ? "若细胞仍有活性，且外液相对细胞液低渗，细胞可吸水复原。" : "水净流入，液泡增大，原生质层压向细胞壁。") +
      "膨压逐渐升高，抵消吸水趋势后水的净流动停止。完整的细胞壁能限制细胞过度膨胀。"],
  };
  const gap = /空隙|间隙|缝隙|空气|真空|充满|填充/.test(q);
  const intro = gap ? "质壁分离产生的空隙里是外界溶液。细胞壁允许外液通过，细胞膜仍将原生质体与外液隔开。" :
    first === "equal" ? "等渗时，水分子仍会双向通过细胞膜。没有净水流，说明流入与流出的水量相等。" :
    first === "dilute" ? "外液低渗时，初始水流净向内，液泡增大，通常不会引起质壁分离。" :
    hyper || /液泡|浓度|盐水|糖水/.test(q) ? "外液高渗时，液泡会缩小。水从细胞内净流向外液，细胞液浓度随失水升高。原生质层随之收缩，逐渐与细胞壁分开。" :
    "质壁分离是成熟植物细胞失水后，原生质层与细胞壁分开的现象。原生质层包括细胞膜、液泡膜和两层膜之间的细胞质。";
  return {
    kind:"osmosis", title: recovery ? "质壁分离与复原" : "植物细胞的渗透作用",
    defaults:{concentration:{concentrated:155,equal:100,dilute:58}[first],progress:100},
    input:{recovery}, quantities:{volume:{label:"液泡相对大小（示意）",unit:"%"}},
    opening:intro + " 图中假定初始膨压为零，溶质不能自由透过原生质层。箭头表示起初的水流，百分比只用于比较示意图。",
    steps:[first,...Object.keys(steps).filter(key => key !== first)].map(key => [key,...steps[key]]),
  };
}
