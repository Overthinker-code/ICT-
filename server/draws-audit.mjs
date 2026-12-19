import { same, fail } from "./experiment-rules.mjs";

// Hypergeometric / binomial counts by composition instead of walking the
// tree. Order-specific events take half the mixed mass by symmetry.
export function verifyDraws(s, p, m, model) {
  const f = model.frame(p);
  const { index, put, goal } = f;
  const expected = (bin, replace) => {
    const [a, b] = bin.counts,
      total = a + b;
    const pair = (n) => (replace ? n * n : n * (n - 1));
    const ways = pair(total);
    const aa = pair(a),
      bb = pair(b),
      mixed = ways - aa - bb;
    return [aa, mixed / 2, mixed / 2, bb, mixed, aa + bb, ways - bb, ways - aa][goal] / ways;
  };
  const bin = s.bins[index],
    local = expected(bin, put);
  same(
    "路径总和",
    f.paths.reduce((n, v) => n + v.mass, 0),
    1,
  );
  same(
    "选中分支",
    f.paths.reduce((n, v) => n + (v.on ? v.mass : 0), 0),
    local,
  );
  same("事件的条件概率", m.conditional, local * 100);
  if (s.bins.length === 1) {
    const alt = expected(bin, !put) * 100;
    same("换规则", m.alternative, alt);
    same("概率差", m.difference, local * 100 - alt, 100);
    return;
  }
  const normalization = s.bins.reduce((sum, v) => sum + (v.weight ?? 1), 0);
  const joint = s.bins.map((b) => expected(b, put) * (b.weight ?? 1));
  const sum = joint.reduce((n, v) => n + v, 0);
  same("来源占比", m.prior, (100 * (bin.weight ?? 1)) / normalization);
  same("联合概率", m.joint, (100 * joint[index]) / normalization);
  same("全概率", m.total, (100 * sum) / normalization);
  if (sum) same("条件下来源占比", f.posterior, joint[index] / sum);
  else if (f.posterior !== null) fail("condition", "不能对零概率事件追问来源。");
}

// The leaf labels are supplied by the model. Resolve an unambiguous event
// against that order instead of assuming "A" denotes a particular colour.
// Preserve deliberate comparison/demonstration states and prior edits.
export function focusDraws(source,question){
  if(source?.kind!=="draws" || !question || source.initial!==undefined ||
     !Array.isArray(source.names) || source.names.length!==2 ||
     !source.names.every(s=>typeof s==="string"&&s.length>0))return source;
  const text=question.normalize("NFKC").toLowerCase().replace(/\s+/g,"");
  if(/(?:不是|并非|不要|别选|不用|排除|否定|不满足|反例)|同色|同类|相同颜色|颜色相同|异色|颜色不同|各一|恰好|正好|至多|两次都|都是|全是|只有一|至少两/.test(text))return source;
  const names=source.names.map(s=>s.normalize("NFKC").toLowerCase().replace(/(?:色)?(?:小?[球珠棋签片卡]|珠子|棋子|卡片|小球|色)$/u,""));
  if(!names[0]||!names[1]||names[0]===names[1])return source;
  const targets=new Set();
  for(const event of text.matchAll(/至少(?:能|会|要)?(?:有|含|包含|取到|抽到|摸到|得到|抽出|出现)?(?:一|1)(?:[次颗个枚只张件粒块])?(?:是|为|摸到|抽到|出现|得到|拿到)?(?=([^，,。；;：:、？?]{1,12}))/gu)){
    for(const [i,name] of names.entries()) if(event[1].startsWith(name))targets.add(i?"someB":"someA");
  }
  return targets.size===1?{...source,target:targets.values().next().value}:source;
}
