const ints = (description, maxItems) => ({
  type: "array",
  items: { type: "integer" },
  minItems: 1,
  maxItems,
  description,
});
const text = { type: "string" };
const integer = { type: "integer" };
const quantity = { type: "string", description: "正数或 p/q，不用中文、百分号或带分数" };
const events = (description) => ({
  type: "array",
  items: { type: "array", items: {} },
  minItems: 1,
  maxItems: 24,
  description,
});
const base = { ...integer, enum: [0, 1], description: "下标起点" };
const gate = {
  type: "object",
  properties: { op: { type: "string", enum: ["ge", "gt", "le", "lt"] }, at: { type: "number" } },
  required: ["op", "at"],
  additionalProperties: false,
};
const names = {
  mixture: {
    hint: "均匀混合后每轮先取出 out，再加 add 并混匀。volume 为初始液量，capacity 只在有容量上限时填写。percent 写 0–100 的百分数，20% 写 20，事件内的 percent 指补液，纯溶剂省略。用同一单位，g、kg 用质量分数，mL、L 只用于体积可加的体积分数。相同操作用 repeat 表示次数，累计不超过 1000 次。只传原始步骤，比较一次与多次时传分步方案。追问新增操作传 discrete.append。",
    keys: ["volume", "percent", "unit", "events"],
    schema: {
      volume: { type: "number", exclusiveMinimum: 0, description: "初始液量" },
      capacity: { type: "number", exclusiveMinimum: 0, description: "同一单位的上限" },
      percent: { type: "number", minimum: 0, maximum: 100 },
      unit: { type: "string", enum: ["g", "kg", "克", "千克", "mL", "L", "毫升", "升"] },
      initial: { type: "integer", minimum: 0, maximum: 1000, description: "初始显示的已完成次数，默认 0" },
      events: {
        type: "array", minItems: 1, maxItems: 64,
        items: {
          type: "object", required: ["out", "add"], additionalProperties: false,
          properties: {
            out: { type: "number", minimum: 0 },
            add: { type: "number", minimum: 0 },
            percent: { type: "number", minimum: 0, maximum: 100 },
            repeat: { type: "integer", minimum: 1, maximum: 1000 },
          },
        },
      },
    },
  },
  switches: {
    hint: "只给同一串采样值和每路开关的原始规则。start 是采样前状态，1 接通，0 断开。on 与 off 分别描述触发接通和断开的条件，ge 为 ≥、gt 为 >、le 为 ≤、lt 为 <。只有其余情况一律断开时才省略 off。保持前态时必须给出 off。不要传输出序列。",
    keys: ["samples", "rules"],
    schema: {
      samples: { type: "array", minItems: 2, maxItems: 48, items: { type: "number" } },
      unit: text,
      rules: {
        type: "array",
        minItems: 1,
        maxItems: 3,
        items: {
          type: "object",
          properties: { label: text, start: { type: "integer", enum: [0, 1] }, on: gate, off: gate },
          additionalProperties: false,
          required: ["label", "start", "on"],
        },
      },
    },
  },
  draws: {
    hint: "提取两种对象各自的原始数量，每组按 names 的顺序填写。题设若先选择来源，所有组用 weight 表示相对权重，可直接用所占圆心角。一次选定来源，再从该组抽两次，自动生成两种抽法和条件分支。只传题设，不传计算结果。",
    keys: ["names", "bins", "target", "replace"],
    schema: {
      names: {
        type: "array",
        minItems: 2,
        maxItems: 2,
        items: text,
        description: "两类对象的短名称，依次称 A、B",
      },
      bins: {
        type: "array",
        minItems: 1,
        maxItems: 4,
        items: {
          type: "object",
          required: ["label", "counts"],
          properties: {
            label: text,
            counts: {
              type: "array",
              minItems: 2,
              maxItems: 2,
              items: integer,
              description: "按 A、B 顺序列出数量",
            },
            weight: { type: "number", description: "选择该组的权重，等概率省略" },
          },
        },
      },
      target: {
        type: "string",
        enum: ["AA", "AB", "BA", "BB", "mixed", "same", "someA", "someB"],
        description: "指定先后用两字母，异类 mixed，同类 same，至少一个 A 用 someA。多个小问选第一个。",
      },
      replace: { type: "boolean", description: "先演示放回才为 true" },
    },
  },
  deque: {
    hint: "按顺序拆成单次操作，失败的也要保留。入队 push，出队 shift，栈顶取出 pop。未指明初态则为空，默认从下标 0 开始。只传题目给的输入。追问追加事件可通过 revise_scene 使用 discrete.append。",
    keys: ["capacity", "events"],
    schema: {
      capacity: { ...integer, description: "物理槽位数 2–12" },
      base,
      start: { ...integer, description: "初始头下标" },
      reserve: { ...integer, enum: [0, 1], description: "仅题设预留一个空位时给 1，计数判满给 0" },
      items: { type: "array", items: {}, description: "初始已有的值，按队头到队尾列出，空队省略" },
      events: events(
        '每项是一个数组。队尾入 ["push",值]，队首出 ["shift"]，队尾出 ["pop"]，队首入 ["unshift",值]。',
      ),
    },
  },
  forest: {
    hint: "并查集从单节点开始。按题设填写合并规则、平局规则和查找操作。无压缩时 find，完全压缩时 compress。默认编号从 1 开始。合并过程中也压缩才将布尔 compress 置真。",
    keys: ["count", "events"],
    schema: {
      count: { ...integer, description: "初始节点数 2–12" },
      base,
      rule: {
        type: "string",
        enum: ["size", "rank", "first", "second"],
        description: "按大小、按秩、第一个根为父、第二个根为父",
      },
      tie: { type: "string", enum: ["smaller", "larger", "first", "second"], description: "平局保留的根" },
      compress: { type: "boolean" },
      events: events('依次使用 ["union",编号,编号]、["find",编号]、["compress",编号]。'),
    },
  },
  heap: {
    hint: "按层序传起始堆和插入、取根操作，不传交换步骤或结果。下标默认从 0 开始。",
    keys: ["order", "items", "events"],
    schema: {
      items: { type: "array", items: integer, maxItems: 15 },
      order: { type: "string", enum: ["min", "max"] },
      base,
      tie: { type: "string", enum: ["left", "right"] },
      events: events('删除堆顶用 ["remove"]，插入用 ["insert",整数]。'),
    },
  },
  parts: {
    hint: "只提供一组原始分取条件。每次指出参照的是整体、当时剩下的量还是一个具体数。等长重复只给 total 和 piece。只有权重时只给 weights。总量未给而题意是一个整体时 total 填 1。分数写成 p/q，百分数化为分数。分取不要填写计算结果。",
    keys: [],
    schema: {
      total: quantity,
      unit: text,
      piece: { ...quantity, description: "仅限固定每一份的数量" },
      cuts: {
        type: "array",
        maxItems: 10,
        items: {
          type: "object",
          properties: {
            name: text,
            rest: { ...quantity, description: "占当时余量的比例" },
            whole: { ...quantity, description: "占最初整体的比例" },
            amount: { ...quantity, description: "直接给定的数量" },
          },
        },
      },
      weights: {
        type: "array",
        maxItems: 8,
        items: { type: "object", required: ["name", "weight"], properties: { name: text, weight: quantity } },
      },
    },
  },
  marks: {
    hint: "只给要放在同一条数轴上的数，保留小数位，分数用 p/q，勿加入比较答案、轴界或人为选取的中间点。",
    keys: ["values"],
    schema: { unit: text, values: { type: "array", minItems: 2, maxItems: 8, items: text } },
  },
  index: {
    hint: "点查传 queries，范围扫描改传 range 和 bounds，二选一。要求拖动区间端点时再加 adjustable:true。查询路径由页边界算出。题中只给出根时省略 pages，下层自动构成标明为示例的三阶树。题设明确为子树最小或最大值的键在叶层一定存在，其余值只根据示例页说明命中。",
    keys: ["separators"],
    schema: {
      separators: ints("根上分隔键，严格升序", 2),
      queries: ints("所有原始查询键，按问题顺序", 6),
      range: { ...ints("单段扫描的整数下界、上界", 2), minItems:2 },
      adjustable: {type:"boolean",description:"用可拖动上下界代替固定区间的逐页步进"},
      bounds: { type:"string", enum:["[]","[)","(]","()"], description:"端点开闭，默认闭区间" },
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
