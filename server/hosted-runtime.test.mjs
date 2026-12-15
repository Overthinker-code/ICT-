import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { once } from "node:events";
import { hostedAgent } from "../runtime/hosted-agent.mjs";
import { subjectRuntime } from "../runtime/subject-mcp.mjs";

async function start(t, app) {
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => new Promise(resolve => server.close(resolve)));
  const origin = "http://127.0.0.1:" + server.address().port;
  assert.equal((await (await fetch(origin + "/ping")).json()).status, "healthy");
  return origin;
}

test("hosted HTTP agent returns both exam canvases over real local MCP with a scripted planner", async t => {
  const endpoint = await start(t, subjectRuntime()) + "/mcp";
  const examples = new Map();
  for (const [subject, type] of [["math","pyramid_dihedral"],["physics","induction_same_landing"]]) {
    const file = new URL("../" + subject + "-mcp/local-registry.json", import.meta.url);
    const [catalog] = JSON.parse(readFileSync(file, "utf8"));
    const args = catalog.samples.find(item => item.arguments.type === type).arguments;
    examples.set(type, { id: subject, name: subject + "_build", server: "labs", arguments: args });
  }
  const makeTurn = ({ query, effort }) => async observations => {
    assert.equal(effort, "max");
    return observations.length ? { calls: [], text: "已读取实验结果。" } : { calls: [examples.get(query)] };
  };
  const origin = await start(t, hostedAgent({ endpoint, makeTurn }));
  const invoke = message => fetch(origin + "/invocations", {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ message, effort: "max" }),
  });
  assert.equal((await invoke("")).status, 400);
  for (const type of examples.keys()) {
    const res = await invoke(type);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.requestId, res.headers.get("x-huiyu-request-id"));
    assert.equal(body.labs.length, 1);
    assert.equal(body.labs[0].scene.type, type);
    assert.match(body.labs[0].html, /<script>/);
  }
});

test("hosted box sections match vertex labels without repeated tool calls", async t => {
  const endpoint = await start(t, subjectRuntime()) + "/mcp";
  const origin = await start(t, hostedAgent({ endpoint, makeTurn: () => async () => assert.fail("unexpected model retry") }));
  const res = await fetch(origin + "/invocations", {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ message: "长方体ABCD-A1B1C1D1，长8宽6高4，过AB、BC、C1D1的中点作截面，求面积。", effort: "max" }),
  });
  const body = await res.json();
  assert.equal(res.status, 200);
  assert.deepEqual(body.trace.map(t => t.status), ["done"]);
  assert.equal(body.labs[0].verification.checked,true);
  assert.equal(body.labs[0].verification.ok,true);
  assert.match(body.answer, /46\.861498/);
  assert.match(body.labs[0].html, /"sectionNames":\["G","T_1","T_2","E","F","T_3"\]/);
});
