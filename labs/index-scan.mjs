// Read each page once. Do not descend a second time to find the upper
// endpoint: in this unique-key model equality is already sufficient to stop.
export function indexScan(tree, source, locate, plan) {
  const { range, bounds = "[]" } = source;
  if (source.queries !== undefined || !Array.isArray(range) || range.length !== 2 ||
      !range.every(n => Number.isSafeInteger(n) && Math.abs(n) <= 9999) || range[0] > range[1] ||
      !["[]", "[)", "(]", "()"].includes(bounds))
    throw RangeError("范围扫描请给一对升序整数端点及开闭约定，勿同时传入点查键。");
  const scan = (lo,hi) => visit(tree,locate,bounds,lo,hi);
  const rows = scan(...range), {interval,position} = rows[0];
  const quantities = {
    route:{label:"起始根分支",unit:""}, leaf:{label:"当前叶页（0 为未到达）",unit:""},
    hits:{label:"累计匹配条数",unit:""}, pages:{label:"累计访问页数",unit:""},
  };
  if(source.adjustable){
    if(source.initial!==undefined)throw RangeError("上下界模式以题给范围为初值，不接收扫描步数。");
    const keys=tree.pages.flat(2);
    const min=Math.max(-9999,Math.min(keys[0]-1,range[0]));
    const max=Math.min(9999,Math.max(keys.at(-1)+1,range[1]));
    const controls=["lower","upper"].map((key,i)=>({
      key,label:i?"扫描上界":"扫描下界",min,max,value:range[i],unit:"",step:1,discrete:true,
    }));
    const steps=[];
    const add=(label,lower,upper)=>{
      if(!steps.some(s=>s.set.lower===lower&&s.set.upper===upper))
        steps.push({label,set:{lower,upper}});
    };
    add("原范围",...range);
    add("只看一页",keys[0],tree.pages[0][0].at(-1));
    add("跨根分支",keys[1],keys.at(-2));
    add("扩至两端",min,max);
    const frame=({lower,upper})=>{
      if(lower>upper)throw RangeError("下界不能超过上界。");
      const f=scan(lower,upper).at(-1);
      return {...f,detail:"扫描 "+f.interval+"，从叶页 "+(f.position+1)+" 起。"+f.detail};
    };
    quantities.leaf.label="终止叶页";
    return plan(controls,quantities,steps,frame,
      {...tree,scan:{adjustable:true,interval,position,last:rows.length-1,final:rows.at(-1)}});
  }
  const last = rows.length - 1;
  const stops = [...new Set([0, 1, 2, ...(last > 3 ? [Math.ceil((2+last)/2)] : []), last])];
  const steps = stops.map(cursor => ({
    label:cursor === 0 ? "定位下界" : cursor === 1 ? "选择指针" :
      cursor === last ? "停止扫描" : "叶页 " + (rows[cursor].page + 1),
    set:{cursor},
  }));
  const controls = [{key:"cursor",label:"已前进步数",min:0,max:last,value:source.initial ?? 0,unit:"",step:1,discrete:true}];
  return plan(controls,quantities,steps,({cursor}) => rows[cursor],
    {...tree,scan:{interval,position,last,final:rows[last]}});
}

function visit(tree,locate,bounds,lo,hi) {
  const interval = bounds[0] + lo + ", " + hi + bounds[1];
  const { branch, inner, position } = locate(lo);
  const leaves = tree.pages.flat();
  const rows = [];
  const record = (page, detail, results = [], stop = null) => {
    const cursor = rows.length;
    rows.push({
      cursor, branch, inner, position, interval, query:lo, page, results, stop, detail,
      read:{route:branch + 1, leaf:page + 1, hits:results.length, pages:cursor + 1},
    });
  };
  const rule = tree.right ? "相等时取右支" : "相等时取左支";
  record(-1, "用下界 " + lo + " 定位起始页。" + rule + "，从根页进入第 " + (branch + 1) + " 支。");
  record(-1, "在索引页与分隔键 " + tree.nodes[branch].join("、") + " 比较，沿第 " +
    (inner + 1) + " 个指针去叶页 " + (position + 1) + "，之后只沿叶页链向右读。");
  const results = [];
  for (let i = position; i < leaves.length; i++) {
    const here = [];
    let stop = null;
    for (const v of leaves[i]) {
      if ((v > lo || (v === lo && bounds[0] === "[")) && (v < hi || (v === hi && bounds[1] === "]")))
        here.push(v);
      if (v >= hi) { stop = v; break; }
    }
    results.push(...here);
    const done = stop !== null || i === leaves.length - 1;
    const why = stop === null ? (done ? "已到链尾。" : "沿链读下一页。")
      : stop > hi ? "读到 " + stop + "，超过上界 " + hi + "，停止。"
      : "到达上界 " + hi + (bounds[1] === "]" ? "（含）" : "（不含）") + "，停止。";
    const summary = done ? "共命中 " + results.length + " 条，访问 2 个索引页和 " + (i - position + 1) + " 个叶页。" : "";
    record(i, "叶页 " + (i + 1) + (here.length ? " 取出 " + here.join("、") : " 无匹配") + "。" + why + summary, [...results], stop);
    if (done) break;
  }
  return rows;
}
