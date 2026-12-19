// These fields describe the scene actually returned by the renderer, not
// the model's requested settings. A drawn marker isn't necessarily a handle.
export function plotInteraction(scene, parameterKeys) {
  if (scene?.type !== "constructed_plot" || !scene.inputs) return;
  const { controls, points, readings } = scene.inputs;
  const allowed = new Set(parameterKeys.filter((k) => Object.hasOwn(controls ?? {}, k)));
  const grips = [];
  for (const p of Array.isArray(points) ? points : []) {
    const axes = {};
    for (const axis of ["x", "y"]) {
      const binding = p?.["drag" + axis.toUpperCase()];
      if (allowed.has(binding) && p[axis] === binding) axes[axis] = binding;
    }
    if (Object.keys(axes).length) grips.push({ label: p.label, ...axes });
  }
  const fixed = [];
  for (const r of Array.isArray(readings) ? readings : []) {
    const expr = r?.expression;
    if (!["number", "string"].includes(typeof expr) || !r.label) continue;
    const tokens = String(expr).match(/[a-zA-Z_][a-zA-Z_0-9]*/g) ?? [];
    if (!tokens.some((k) => allowed.has(k))) fixed.push(r.label);
  }
  return { mode: !allowed.size ? "read" : grips.length ? "drag" : "controls", grips, fixed };
}

export function plotGuidance(view) {
  if (!view) return "";
  const action =
    view.mode === "read"
      ? "这是定值图。只有读图操作。让学习者对照具体标记、位置或读数解释原因，不要要求拖动、切换或调参。"
      : view.mode === "controls"
        ? "请使用下方参数控件。图中对象会随参数变化，不可直接拖动图上的点。"
        : "只有 interaction.grips 列出的点可直接拖动，操作时说明改变的是哪一项。";
  return action + (view.fixed?.length ? " interaction.fixed 中的量与全部控件无关，调参时保持不变。" : "");
}

// Give the learner a usable instruction if the generated paragraph still
// directs them to a control which a fixed plot cannot provide. Retain the
// observation and all mathematics after a comma or sentence delimiter.
export function checkPlotInstructions(text, view) {
  if (view?.mode !== "read") return text;
  return text
    .split(/(\x60\x60\x60[\s\S]*?\x60\x60\x60|\x60[^\n\x60]*\x60)/g)
    .map((chunk, i) =>
      i % 2
        ? chunk
        : chunk
            .split(/(?<=[。！？\n])/u)
            .map((line) => {
              if (
                !/拖[动拽拉]|滑[块杆条]|移动.{0,12}(?:图中的|标记点)/.test(line) ||
                /(?:无法|不可|没有|不能|无需|不需要|不必|不可用|想象|假如|假设|在纸上|另外绘制|手工)/.test(line)
              )
                return line;
              const operator =
                /(?:在(?:这张|这个|右侧|右边)?(?:画布|图中|图上|实验)|(?:你|大家|我们)?(?:可以|可试着|不妨|试着|请|试试)(?:在|将|把|向|用)?|操作[^。\n]{0,10}[:：]|^|\n)[^。；\n$]{0,24}?(?:拖[动拽拉]|(?:使用|用|移动|调节|调整|改变|滑动).{0,9}?滑[块杆条])[^，。！？；\n$]*/u;
              return line
                .replace(operator, (s) => {
                  const prefix = s.match(/^.*?[:：]\**\s*/)?.[0] ?? "";
                  return prefix + "对照图中标注" + (/到\s*$/.test(s) ? "，读出对应值 " : "");
                })
                .replace(/对照图中标注，观察(?:图中)?/g, "从图上观察");
            })
            .join(""),
    )
    .join("");
}
