import { chatTool, isSubjectTool } from "./subject-tools.mjs";

// Rank documentation, never answers or tool availability. Two adjacent Han
// characters retain short technical terms without a dictionary or a model call.
function tokens(text) {
  const words = new Set();
  for (const [token] of String(text)
    .toLowerCase()
    .matchAll(/[a-z][a-z_0-9]{1,}|[\p{Script=Han}]+/gu)) {
    if (/^[a-z]/.test(token)) words.add(token);
    else for (let i = 1; i < token.length; i++) words.add(token.slice(i - 1, i + 1));
  }
  return words;
}

function catalogue(tool) {
  const kinds = new Set(tool.inputSchema?.properties?.type?.enum ?? []);
  if (kinds.size < 8) return;
  const docs = new Map();
  const add = (kind, line) => docs.set(kind, (docs.get(kind) ?? "") + "\n" + line);
  for (const line of tool.description.split("\n")) {
    const name = /^([\w]+)\s/.exec(line.trim())?.[1];
    if (kinds.has(name)) add(name, line);
    else if (!line.startsWith("文字题无需传 source") && line.length < 450) {
      const mentions = (line.match(/[a-z_]+/g) ?? []).filter((t) => kinds.has(t));
      if (mentions.length) add(mentions[0], line);
    }
  }
  // A new MCP server may publish a different manifest. Keep it intact.
  if (docs.size < kinds.size * 0.7) return;
  const counts = new Map();
  const sections = Array.from(docs, ([kind, text]) => {
    const keys = tokens(text);
    for (const k of keys) counts.set(k, (counts.get(k) ?? 0) + 1);
    return { kind, text: text.trim(), keys };
  });
  return { counts, sections };
}

function expand(tool, query, priorTypes) {
  const index = catalogue(tool);
  if (!index) return tool;
  const { sections, counts } = index;
  const terms = tokens(query);
  const score = ({ keys }) => {
    let sum = 0;
    for (const t of terms) if (keys.has(t)) sum += 1 / counts.get(t);
    return sum;
  };
  const ranked = sections.map((section) => ({ ...section, score: score(section) })).sort((a, b) => b.score - a.score);
  // These compositional formats require more than a parameter list.
  const detailed = new Set(["constructed_plot", ...priorTypes]);
  for (const s of ranked.filter((s) => s.score >= 0.42).slice(0, 5)) detailed.add(s.kind);
  const names = [];
  const guides = [];
  for (const { kind, text } of sections) {
    if (detailed.has(kind)) guides.push(text);
    else {
      const title = (text.startsWith(kind) ? text.slice(kind.length) : text)
        .trim()
        .split(/[：:。，；、\n（]/)[0]
        .slice(0, 17);
      names.push(kind + " " + title);
    }
  }
  const intro =
    tool.server === "math"
      ? "用题目给出的数值或可推出的约束建模。常数直接写值，变量要有定义域。文字题省略 source。"
      : "从题干与附图整理物体、连接和参数，SI 单位。符号题明确标明等比示例。连接不明确先澄清。";
  const constraints =
    tool.server === "math"
      ? "constructed_plot 的 parameters 对应 inputs.controls 的初值。控件名避开 x、t、pi、e。时间、角度、位置变化要带动实际物体。曲线范围、window 只填数值，坐标、读数用相同的公式。必须覆盖题设要求的变化范围，检查两端与临界时刻。"
      : "";
  return {
    ...tool,
    description: [intro, constraints, ...guides, "其余可选类型：" + names.join("、")].filter(Boolean).join("\n"),
  };
}

export function subjectMenu(menu, { query = "", scenes = [], focusPhysics = false, source = false, workflow = false } = {}) {
  const result = [];
  for (const raw of menu) {
    const { server, name } = raw;
    if (!isSubjectTool(server, name)) {
      result.push(raw);
      continue;
    }
    if (focusPhysics && server === "math") continue;
    const matching = scenes.filter((s) => s.server === server);
    // A workflow receives the complete tool registry, including tools it may
    // invoke after it has built a first scene in the same request.
    if (name.endsWith("_revise") && !matching.length && !workflow) continue;
    const tool = chatTool(raw);
    // Images and source-backed questions can name a domain only in the image.
    // Leave all specialised source/rig hints available in this case.
    result.push(
      workflow || source || name.endsWith("_revise")
        ? tool
        : expand(
            tool,
            query,
            matching.map((s) => s.type),
          ),
    );
  }
  return result;
}
