import { agentArtsFetch } from "../server/agentarts-iam.mjs";
import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

const [endpoint, output] = process.argv.slice(2);
if (!endpoint || !output) {
  throw new Error("用法: node scripts/verify-agentarts-mcp.mjs <MCP HTTPS 地址> <证据目录>");
}

const url = new URL(endpoint);
const local = url.protocol === "http:" && ["127.0.0.1", "localhost", "[::1]"].includes(url.hostname);
const token = process.env.AGENTARTS_MCP_TOKEN;
assert(local || url.protocol === "https:", "远程 MCP 需要 HTTPS");
const iam = !local && process.env.AGENTARTS_MCP_AUTH === "iam";

assert(!url.username && !url.password && (iam || !url.search) && !url.hash, "URL 不应包含凭证或额外参数");
if (!local && !iam) assert(token, "需要设置 AGENTARTS_MCP_TOKEN");
const target = resolve(output);
await mkdir(target, { recursive: true });
const client = new Client({ name: "huiyu-exam-verifier", version: "0.1.0" });
const receipts = [];
const requestIDs = ["x-request-id", "x-hw-request-id", "x-hw-trace-id", "x-trace-id", "x-requestid"];
const transport = new StreamableHTTPClientTransport(url, {
  requestInit: {
    redirect: "error",
    headers: iam ? {} : !local ? { Authorization: "Bearer " + token } : { "mcp-session-id": "huiyu-proxy-contract-test" },
  },
  fetch: iam ? agentArtsFetch(url, { send: record }) : record,
});

async function record(input, init) {
  const sent = new Date().toISOString();
  const started = performance.now();
  const response = await fetch(input, init);
  if (init?.method === "POST") {
    const request = JSON.parse(init.body);
    receipts.push({
      sent,
      elapsedMs: Math.round(performance.now() - started),
      method: request.method,
      ...(request.method === "tools/call" && { tool: request.params.name }),
      status: response.status,
      ...(iam && {
        route: response.headers.get("x-policy-match-result"),
        auth: response.headers.get("x-auth-result"),
      }),
      requestIDs: Object.fromEntries(
        requestIDs.filter((name) => response.headers.has(name))
          .map((name) => [name, response.headers.get(name)]),
      ),
    });
  }
  return response;
}

const cases = [
  {
    id: "math",
    title: "2024 新课标Ⅰ卷数学第 17 题第（2）问",
    type: "pyramid_dihedral",
    check(result) {
      assert.equal(result.exact.AD, "√3");
      return matchMeasurements(result.measurements, {
        AD: Math.sqrt(3),
        ADsquared: 3,
        sine: Math.sqrt(42) / 7,
        dihedral: 67.7923457014,
      });
    },
  },
  {
    id: "physics",
    title: "2023 全国甲卷理综物理第 25 题",
    type: "induction_same_landing",
    check(result) {
      assert.deepEqual(result.events.map((e) => e.label), ["弹性碰撞后", "P 离轨", "Q 离轨"]);
      return matchMeasurements(result.observables, {
        pAfter: 1.5, qAfter: 0.5, pExit: 0.5,
        leaveP: Math.log(3), leaveQ: 2, railDistance: 1, heat: 1,
      });
    },
  },
];

function matchMeasurements(actual, expected) {
  return Object.fromEntries(Object.entries(expected).map(([key, wanted]) => {
    assert(Number.isFinite(actual[key]) && Math.abs(actual[key] - wanted) < 1e-8, "读数异常 " + key);
    return [key, actual[key]];
  }));
}

const report = { endpoint: url.href, mode: local ? "local" : "remote", started: new Date().toISOString(),
  tools: [], receipts, cases: [] };
const timeout = { timeout: 30000 };
try {
  await client.connect(transport, timeout);
  report.server = client.getServerVersion();
  report.tools = (await client.listTools(undefined, timeout)).tools.map((tool) => tool.name).sort();
  assert.deepEqual(report.tools, ["math_build", "math_revise", "physics_build", "physics_revise"]);
  for (const exam of cases) {
    const record = { title: exam.title, tool: exam.id + "_build" };
    report.cases.push(record);
    const fixture = new URL("../" + exam.id + "-mcp/local-registry.json", import.meta.url);
    const [registry] = JSON.parse(await readFile(fixture, "utf8"));
    const sample = registry.samples.find((item) => item.arguments.type === exam.type);
    assert(sample, "缺少真题参数");
    record.arguments = sample.arguments;
    const response = await client.callTool(
      { name: record.tool, arguments: record.arguments }, undefined, timeout,
    );
    assert(!response.isError, "工具执行失败 " + record.tool);
    const result = response.structuredContent;
    assert.equal(result?.status, "ok");
    assert.equal(result.scene.type, exam.type);
    assert.equal(result.scene.source.reference, record.arguments.source.reference);
    const expectedView = exam.id === "math" ? 'id="solid"' : 'id="chart"';
    assert(result.html?.includes(expectedView) && result.html.includes("<script>"), "响应缺少互动画布");
    Object.assign(record, {
      state: "passed",
      solverVersion: result.solverVersion,
      readings: exam.check(result),
      canvas: exam.id + ".html",
    });
    await writeFile(resolve(target, record.canvas), result.html);
  }
} finally {
  await client.close().catch(() => {});
  report.finished = new Date().toISOString();
  await writeFile(resolve(target, "verification.json"), JSON.stringify(report, null, 2) + "\n");
}
console.log("数学与物理真题通过，证据位于 " + target);
