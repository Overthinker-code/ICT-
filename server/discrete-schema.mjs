const ints = (description, maxItems) => ({
  type: "array",
  items: { type: "integer" },
  minItems: 1,
  maxItems,
  description,
});
const text = { type: "string" };
const integer = { type: "integer" };
const names = {
  index: {
    hint: "查询路径由页边界算出。题中只给出根时省略 pages，下层自动构成标明为示例的三阶树。没有实际叶键时，不能把查询值假设为命中。",
    keys: ["separators", "queries"],
    schema: {
      separators: ints("根上分隔键，严格升序", 2),
      queries: ints("所有原始查询键，按问题顺序", 6),
      rule: {
        type: "string",
        enum: ["right", "left"],
        description: "right 右侧最小，left 左侧最大，默认 right",
      },
      pages: {
        type: "array",
        items: { type: "array", items: ints("叶页里的键", 2) },
        description: "仅当已知完整叶页时按根的分支分组给出，未给就省略",
      },
    },
  },
  merge: {
    hint: "按题目顺序保留所有权重，包括相同值。只传原始叶子，码字、深度和代价由工具计算。",
    keys: ["weights"],
    schema: {
      weights: { type: "array", items: { type: "number" }, minItems: 2, maxItems: 9 },
      labels: { type: "array", items: text, description: "可选，按权重顺序给出叶子名称，名称不可重复" },
    },
  },
  portion: {
    hint: "按原顺序传入两组数据。区分样本总数、其中的数量和百分比，不将百分数当作数量。",
    keys: ["groups"],
    schema: {
      groups: {
        type: "array",
        minItems: 2,
        maxItems: 2,
        items: {
          type: "object",
          required: ["label", "count", "total"],
          properties: {
            label: text,
            count: { type: "integer", description: "组中符合条件的数量" },
            total: { type: "integer", description: "本组总数" },
          },
        },
      },
      unit: text,
    },
  },
  dial: {
    hint: "只描述每一整步完成后的方向，不假设中间运动。输入轴转圈时 unit 为圈，每完成一圈为一步。直到题目指定的步数。",
    keys: ["divisions", "advance", "until"],
    schema: {
      divisions: { type: "integer", description: "圆周等分数，2至60" },
      advance: { type: "integer", description: "每步转过的格数，顺时针为正，逆时针为负" },
      start: { ...integer, description: "初始格序号从0算起，默认0" },
      until: { ...integer, description: "观察到第几步，最大1000" },
      unit: { ...text, description: "每步输入的单位" },
    },
  },
};
export function discretePrompt(kind) {
  return "用 compose_scene 的 discrete，kind 选 " + kind + "。" + names[kind].hint;
}
export function discreteSchema(kind) {
  const { keys, schema } = names[kind];
  return {
    type: "object",
    required: ["kind", ...keys],
    additionalProperties: false,
    properties: { kind: { type: "string", enum: [kind] }, ...schema },
  };
}
