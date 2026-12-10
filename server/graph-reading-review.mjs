import { createTurn } from "./model.mjs";
import { springGraphLabels } from "../physics-mcp/spring-ramp-source.mjs";

export async function readSpringGraph({ id, images, fields, signal }) {
  const next = createTurn({
    sessionId: id + "-graph", history: [], memory: [], project: null, tools: [], lesson: true,
    images, signal: AbortSignal.any([signal, AbortSignal.timeout(18000)]),
    query: JSON.stringify(Object.fromEntries(fields.map(key => [key, springGraphLabels[key]]))),
    instructions: "只复读原图曲线的指定字段，返回 JSON 对象，键仅限用户给出的英文键，值是题图直接读到的系数。"
      + "符号单位用 v₀ 和 t₀ 归一，数值题沿用 m/s 和 s。取曲线第一次相交处，不能读分离的终点。"
      + "只读刻度，看不清则省略该键。不要计算、猜测或重录其他题设。",
  });
  const check = await next([], { final: true, note: "只返回原图读数 JSON。" });
  return { usage: check.usage, readings: JSON.parse(check.text) };
}
