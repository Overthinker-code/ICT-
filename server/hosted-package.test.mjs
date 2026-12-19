import test from "node:test";
import assert from "node:assert/strict";
import { packageRuntime } from "../scripts/agentarts-package.mjs";

// Importing directly from the checkout would hide missing COPY, allowlist
// and transitive dependency entries. Both deployment targets must boot.
for (const target of ["agent", "mcp"]) {
  test("AgentArts 运行入口仅使用镜像列出的源码就能加载 · " + target, async () => {
    const info = await packageRuntime(target);
    assert.equal(info.health, "healthy");
    assert.match(info.digest, /^[a-f0-9]{64}$/);
    assert.deepEqual(info.tools, ["math_build", "math_revise", "physics_build", "physics_revise"]);
    assert.ok(info.bytes > 0);
  });
}
