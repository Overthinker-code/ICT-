import test from "node:test";
import assert from "node:assert/strict";
import { runTurn } from "./turn.mjs";
import { searchPapers, linkPaperMarkers } from "./literature.mjs";

const call = (id, page) => ({
  id,
  name: "open_page",
  server: "whatif.library",
  arguments: { page },
});
test("超量批次与重复调用收束，每个调用 ID 仍收到对应结果", async () => {
  const calls = Array.from({ length: 12 }, (_, i) => call("a" + i, i + 1));
  const executed = [],
    events = [],
    steps = [];
  const result = await runTurn({
    signal: new AbortController().signal,
    describe: (c) => "第 " + c.arguments.page + " 页",
    emit: (event) => events.push(event),
    execute: (c) => {
      executed.push(c.id);
      return { summary: "页 " + c.arguments.page };
    },
    next: (observations, options) => {
      steps.push(options);
      if (steps.length === 1) return { calls };
      assert.equal(observations.length, steps.length === 2 ? 12 : 13);
      assert.deepEqual(
        observations.slice(0, 12).map((o) => o.callId),
        calls.map((c) => c.id),
      );
      if (steps.length === 2) return { calls: [call("duplicate", 1)] };
      assert.equal(options.final, true);
      assert.ok(options.note.includes("完成"));
      return { calls: [], text: "含引用的讲解" };
    },
  });
  assert.equal(executed.length, 8);
  assert.equal(result.trace.filter((t) => t.status === "skipped").length, 4);
  assert.equal(result.trace.at(-1).status, "cached");
  assert.equal(events.at(-1).final, true);
  assert.equal(result.text, "含引用的讲解");
});

test("论文阅读最多两批补读，某个工具失败仍能整理其他结果", async () => {
  let steps = 0;
  const out = await runTurn({
    reading: true,
    signal: new AbortController().signal,
    describe: () => "",
    execute: (c) => {
      if (c.id === "failed") throw Error("timeout");
      return { summary: "ok" };
    },
    next: (obs, { final }) => {
      steps++;
      if (steps === 1) return { calls: [call("failed", 1), call("ok", 2)] };
      assert.deepEqual(
        obs.slice(0, 2).map((o) => o.error),
        [true, false],
      );
      if (!final) return { calls: [call("last", 3)] };
      return {
        calls: [],
        text: "回答",
        usage: {
          prompt_tokens: 10,
          completion_tokens: 5,
          prompt_cache_hit_tokens: 4,
        },
      };
    },
  });
  assert.equal(steps, 3);
  assert.deepEqual(
    out.trace.map((t) => t.status),
    ["failed", "done", "done"],
  );
  assert.deepEqual(out.usage, {
    input: 10,
    output: 5,
    requests: 1,
    cachedInput: 4,
  });
});

test("停止信号阻止后续调用，取消也不会编造工具结果", async () => {
  const ctrl = new AbortController();
  let executed = 0;
  await assert.rejects(
    runTurn({
      signal: ctrl.signal,
      describe: () => "",
      next: () => ({ calls: [call("a", 1), call("b", 2)] }),
      execute: () => {
        executed++;
        ctrl.abort();
      },
    }),
    { name: "AbortError" },
  );
  assert.equal(executed, 1);
});

test("公开书目只收录有效 DOI，网络失败可恢复", async () => {
  const signal = new AbortController().signal,
    entries = [];
  const doi = "10.1109/fixture",
    keyword = { keywords: "video moment retrieval" };
  const res = await searchPapers(keyword, entries, signal, async (u) => {
    assert.equal(u.hostname, "api.crossref.org");
    return Response.json({
      message: {
        items: [
          { title: ["<i>Retrieval</i>"], DOI: doi },
          { title: ["bad"], DOI: "javascript:foo" },
          { title: ["appendix"], DOI: "10.1109/appendix", type: "component" },
        ],
      },
    });
  });
  assert.equal(entries.length, 1);
  assert.equal(
    linkPaperMarkers("**R1**、【R1】、R10 和 `R1`", entries),
    "**【R1】**、【R1】、R10 和 `R1`",
  );

  assert.equal(entries[0].title, "Retrieval");
  assert.equal(entries[0].url, "https://doi.org/" + doi);
  assert.equal(JSON.parse(res.summary)[0].key, "R1");
  assert.equal(
    (
      await searchPapers(keyword, entries, signal, () => {
        throw Error("timeout");
      })
    ).error,
    true,
  );
});
