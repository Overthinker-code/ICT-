import React from "react";
import { Activity, ChevronRight } from "lucide-react";

const routes = {
  workload: "华为云 AgentArts · 模型推理",
  hostedMcp: "华为云 AgentArts · 学科 MCP",
  direct: "MaaS · 直接请求",
  sdk: "AgentArts SDK",
  localMcp: "本地学科 MCP",
  mcp: "扩展工具 MCP",
};
const tasks = {
  graph_vision: "原图识读",
  graph_readings: "读数核对",
  stage_check: "场景计算与核验",
  visual_plan: "图解规划",
  "architecture-plan": "演示路径规划",
};
function duration(ms) {
  return ms < 1000 ? Math.round(ms) + " 毫秒" : (ms / 1000).toFixed(1) + " 秒";
}
export default function RunReceipt({ receipt, usage }) {
  const { invocations, phases, canvas, text, total } = receipt;
  const connected = Object.entries(routes).filter(([k]) => invocations?.[k]?.requested);
  const measured = Object.entries(tasks).filter(([k]) => Number.isFinite(phases?.[k]));
  const reported =
    Number.isSafeInteger(usage?.input) &&
    Number.isSafeInteger(usage?.output) &&
    (usage.input > 0 || usage.output > 0);
  return (
    <details className="run-receipt">
      <summary>
        <Activity aria-hidden="true" size={14} />
        本次生成
        {Number.isFinite(total) && <time> · {duration(total)}</time>}
        <ChevronRight size={13} className="receipt-chevron" aria-hidden="true" />
      </summary>
      <div className="receipt-content">
        {(Number.isFinite(canvas) || Number.isFinite(text)) && (
          <div className="receipt-moments">
            {Number.isFinite(canvas) && (
              <span>
                发出画布 <b>{duration(canvas)}</b>
              </span>
            )}
            {Number.isFinite(text) && (
              <span>
                开始讲解 <b>{duration(text)}</b>
              </span>
            )}
          </div>
        )}
        {connected.length > 0 && (
          <dl>
            {connected.map(([k, name]) => {
              const { requested, responded } = invocations[k];
              return (
                <div key={k}>
                  <dt>{name}</dt>
                  <dd>
                    {responded === requested ? requested + " 次" : responded + " / " + requested + " 次响应"}
                  </dd>
                </div>
              );
            })}
          </dl>
        )}
        {measured.length > 0 && (
          <dl>
            {measured.map(([k, name]) => (
              <div key={k}>
                <dt>{name}</dt>
                <dd>{duration(phases[k])}</dd>
              </div>
            ))}
          </dl>
        )}
        {reported && (
          <div className="receipt-tokens">
            已回传用量　输入 {usage.input.toLocaleString("zh-CN")} · 输出{" "}
            {usage.output.toLocaleString("zh-CN")} tokens
          </div>
        )}
        <p>时间从工作台收到提问起算。各环节可并行，画布发出后由浏览器加载。</p>
      </div>
    </details>
  );
}
