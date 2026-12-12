// Ground observer, clear horizon and spherical drops. The angular radii
// are rounded for teaching. https://hyperphysics.phy-astr.gsu.edu/hbase/atmos/rbowpri.html
export function rainbowLesson(query) {
  const q=query.normalize("NFKC").trim().toLowerCase();
  if (q.length>270 || !/彩虹|主虹|虹顶|虹弧|\brainbows?\b/.test(q)) return null;
  if (/双虹|双彩虹|两道|两条|副虹|二次虹|霓|月虹|白虹|雾虹|全圆|飞机|山顶|高空|水下|光栅|偏振|折射率|推导|证明|实验报告|光路图|只用文字|纯文字|不要画|不画|翻译|诗|写作|故事|歌词|象征|寓意|成语|代码|程序|动画片|品牌|彩虹糖|彩虹桥|彩虹色|彩虹旗|double|secondary|moonbow|translate|poem|song|flag/.test(q)) return null;
  if (!/蓝天|天[空色].*蓝|弧形|弯曲|半圆|彩虹是怎么回事|散射|太阳|水滴|雨|光|颜色|分色|角度|高度|虹顶|虹弧|原理|形成|产生|出现|看见|看到|怎么来|哪来的|什么是|解释|演示|图解|可视化|sun|sky|light|water|form|why|how/.test(q)) return null;
  const angle=/(?:太阳(?:的)?(?:高度角|高度|仰角|离地平线|角度|升到|降到)|solar elevation|sun(?:'s)? (?:altitude|elevation|at))\s*(?:为|是|到|约为|约|等于|=|:|is|of)?\s*(\d+(?:\.\d+)?)\s*(?:度|°|degrees?)/;
  const rest=q.replace(angle,"");
  if (/[\d%=°]|[零一二两三四五六七八九十百半]+度/.test(rest)) return null;
  const altitude=Number(q.match(angle)?.[1] ?? 16);
  if (altitude>90) return null;
  const red=Number((42-altitude).toFixed(5));
  const example=red>0
    ? "太阳高度为 "+altitude+"° 时，主虹红色外缘的最高点约在地平线上方 "+red+"°。"
    : "太阳高度为 "+altitude+"° 时，主虹红色外缘的最高点"+(red===0?"约在地平线上。":"约在地平线下方 "+(-red)+"°。");
  const compare=/蓝天|天空|天蓝|瑞利|散射|sky|blue/.test(q);
  const sky="蓝天主要来自空气分子的瑞利散射，短波长的蓝光更容易向各个方向散开。即使前方没有雨滴，也能看到蓝天。";
  const formation="背对太阳看向雨幕。阳光进入水滴时发生折射，在滴内反射一次，离开时再次折射。不同颜色偏折的角度略有差别，主虹外红内紫。";
  return {
    kind:"rainbow", title:compare?"蓝天与彩虹":"太阳高度与主虹",
    defaults:{altitude,droplets:1}, input:{},
    quantities:{
      anti:{label:"反太阳点高度",unit:"°"},
      red:{label:"红色外缘顶点",unit:"°"},
      violet:{label:"紫色内缘顶点",unit:"°"},
    },
    opening:(compare?"两者都源于阳光，成因不同。"+sky:"")+formation,
    steps:[
      ["observe","背对太阳，面向雨滴","主虹以反太阳点为圆心，红光、紫光的角半径分别约为 42° 和 40°。同色光从相同偏角的各个方向射来，连成弧线。"+example],
      ["raise","向上拖动身后的太阳","反太阳点与太阳方向正好相反。太阳高度角为 $h$ 时，反太阳点高度为 $-h$，红色虹顶高度约为 $42^\\circ-h$。在平地上，太阳高过约 42° 时，主虹就落到了地平线以下。"],
      ["clear","拿走雨滴会怎样","把太阳调低，再移除水滴。主虹消失，蓝色天空仍在。"+(compare?"雨后的阳光和前方尚未落尽的水滴可以让两个现象同时出现。":sky)],
    ],
  };
}
