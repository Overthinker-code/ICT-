import test from "node:test";
import assert from "node:assert/strict";
import { cp, mkdir, mkdtemp, readFile, rm, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { execFileSync } from "node:child_process";

// A normal import from the checkout would hide a missing COPY or allowlist
// entry. Exercise the actual entry points in an isolated source directory.
test("AgentArts 运行入口仅使用镜像列出的源码就能加载", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "huiyu-runtime-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const dockerfile = "runtime/Dockerfile.agent";
  const allow = new Set((await readFile(dockerfile + ".dockerignore", "utf8")).split(/\r?\n/));
  for (const line of (await readFile(dockerfile, "utf8")).split(/\r?\n/)) {
    if (!line.startsWith("COPY ")) continue;
    const sources = line.split(/\s+/).slice(1, -1);
    for (const file of sources) {
      const folder = file.endsWith("/");
      assert.ok(allow.has("!" + file + (folder ? "**" : "")), file);
      const target = join(root, file);
      await mkdir(resolve(target, ".."), { recursive: true });
      await cp(file, target, {
        recursive: true,
        filter: (name) => !/(?:^|\/)(?:node_modules|\.env.*|\.data|.*\.test\.mjs)$/.test(name),
      });
    }
  }
  await symlink(resolve("node_modules"), join(root, "node_modules"), "dir");
  execFileSync(
    process.execPath,
    ["--input-type=module", "-e", 'import "./runtime/hosted-agent.mjs";import "./runtime/subject-mcp.mjs"'],
    { cwd: root, env: { PATH: process.env.PATH, MODEL_PROVIDER: "offline" }, timeout: 12000 },
  );
});
