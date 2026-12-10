const generated = /(?:已(?:经)?|现已|刚刚|为你|给你|(?:将|会)(?:为你|给你))[^。！？\n]{0,14}?(?:绘制|生成|画出|绘出|构建|展示|做好|放在)[^。！？\n]{0,30}?(?:图像|图形|示意图|轨迹图|动画|动图|画布|互动物理实验|互动实验|三维模型|图[了（(，,。]|右侧)|(?:画布|互动实验|示意图)[^。！？\n]{0,10}(?:已(?:经)?(?:就绪|生成|绘制|打开)|见右侧)/i;
const inPanel = /(?:点击|点开|打开|查看|见|观察|请看|请在|可在|可以在|已经在|展示在|显示在|画在|放在).{0,12}(?:右侧(?:的)?(?:实验|画布|面板|图|模型|轨迹)|[「“【]?打开实验[」”】]?|(?:互动)?画布)|(?:右侧(?:的)?(?:实验|画布|图像|示意图|图形|轨迹)|(?:上面|刚才)的曲线)[^。！？\n]{0,13}(?:可|是按|显示|展示|给出|能看到|已经|可见|如图)|如(?:右侧|右图)(?:所示|所见)|(?:可|请)(?:见|看|查看)右侧(?:[，。！？；\n]|$)|画布(?:仅为示意|里可|中可|显示的是|展示的是)/;
const unavailable = /(?:尚未|还没|没有|未能|无法|不能|本轮未|暂未|请勿|未曾).{0,12}(?:生成|绘制|画出|展示|打开|看到|找到|显示|创建|就绪)/;
const notice = "本轮未生成互动画布。";

export function checkCanvasClaims(text) {
  let claimed = false;
  const pieces = String(text || "").split(/(```[\s\S]*?(?:```|$))/g);
  const content = pieces.map((piece, i) => {
    if (i % 2 || (!generated.test(piece) && !inPanel.test(piece))) return piece;
    return piece.split(/(?<=[。！？；，\n])/u).map((clause) => {
      if (unavailable.test(clause) || (!generated.test(clause) && !inPanel.test(clause))) return clause;
      claimed = true;
      // Preserve mathematical statements supplied in the same clause as a phantom link.
      const formulae = clause.match(/\$\$[\s\S]+?\$\$|\$[^$\n]+\$/g);
      return formulae?.length ? formulae.join(" ") + "。" : "";
    }).join("");
  }).join("");
  return { claimed, text: claimed ? content.trim().replace(/[，；]\s*$/u, "。") : text };
}

export function withoutCanvas(text, attempted) {
  const checked = checkCanvasClaims(text);
  if ((!checked.claimed && !attempted) || /(?:本轮|此次|这次|暂时|目前|尚)[^。\n]{0,5}(?:未|无法|没有)生成[^。\n]{0,8}(?:画布|可视化)/.test(checked.text)) return checked.text;
  return [checked.text, notice].filter(Boolean).join("\n\n");
}

export const canvasRecovery = "本轮尚未取得可展示的互动画布。学习者明确要求作图。若题设充分，请现在实际调用匹配的已启用学科工具并设置 output=canvas，所选对象、题设约束和读数应与原问题一致。题设不足或没有适合的求解器时，保留已核实的文字解法，说明缺少的条件或可展示的范围。";
