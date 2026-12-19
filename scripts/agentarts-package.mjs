// Assemble the two Docker build contexts, probe the actual entry points on
// loopback, then remove the contexts unless --out explicitly requests them.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { lstat, mkdir, mkdtemp, readFile, readdir, rm, symlink, unlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const unwanted = /(?:^|\/)(?:node_modules|\.env.*|\.data|\.DS_Store|.*\.test\.mjs)$/;
const allowed =
  /^(?:(?:server|labs|shared|runtime|math-mcp|physics-mcp)\/)*[^.\/][\w./-]*\.(?:mjs|js|css|html|json|glb|blend|md|py|txt)$/;
async function directoryFiles(dir) {
  const files = [];
  for (const part of await readdir(dir, { withFileTypes: true })) {
    const path = dir + part.name;
    if (unwanted.test(path)) continue;
    if (part.isDirectory()) files.push(...(await directoryFiles(path + "/")));
    else files.push(path);
  }
  return files;
}
async function assemble(target, root, indexed) {
  const spec = "runtime/Dockerfile." + target,
    dockerfile = await readFile(spec, "utf8");
  const ignore = await readFile(spec + ".dockerignore", "utf8");
  const allow = new Set(ignore.trim().split(/\r?\n/));
  for (const mark of ["**", "**/*.test.mjs", "**/node_modules", "**/.env*", "**/.data", "**/.DS_Store"])
    assert(allow.has(mark), "请检查 " + spec + " 的排除规则 " + mark);
  const entries = new Set([spec, spec + ".dockerignore"]);
  for (const line of dockerfile.split(/\r?\n/)) {
    if (!line.startsWith("COPY ")) continue;
    const parts = line.trim().split(/\s+/).slice(1);
    const dest = parts.pop();
    for (const path of parts) {
      assert(!path.startsWith("/") && !path.includes(".."), "非法构建路径");
      const folder = path.endsWith("/");
      assert.equal(dest, folder ? path : dirname(path) + "/", "仅支持原位置 COPY");
      assert(allow.has("!" + path + (folder ? "**" : "")), path + " 不在构建清单中");
      if (folder) assert((await lstat(path.slice(0, -1))).isDirectory(), "必须为源目录");
      for (const file of folder ? await directoryFiles(path) : [path]) {
        assert(allowed.test(file) && !unwanted.test(file), "存在未允许的构建文件 " + file);
        // Never export stray local artifacts from a wildcard COPY, even if
        // their extensions look like legitimate application sources.
        if (indexed) assert(indexed.has(file), "请先核对未纳入版本管理的构建文件 " + file);
        entries.add(file);
      }
    }
  }
  const hash = createHash("sha256");
  let bytes = 0;
  for (const file of [...entries].sort()) {
    const dest = join(root, file);
    assert((await lstat(file)).isFile(), "禁止打包链接 " + file);
    const src = await readFile(file);
    hash.update(file + "\0" + src.length + "\0").update(src);
    bytes += src.length;
    await mkdir(dirname(dest), { recursive: true });
    await writeFile(dest, src, { flag: "wx" });
  }
  return { files: entries.size, bytes, digest: hash.digest("hex") };
}

// Run from the copied files, with an empty credential environment. This
// makes missing transitive imports visible. No request reaches a cloud endpoint.
async function probe(target) {
  const { once } = await import("node:events");
  const { subjectRuntime } = await import("./runtime/subject-mcp.mjs");
  const start = async (app) => {
    const server = app.listen(0, "127.0.0.1");
    await once(server, "listening");
    const base = "http://127.0.0.1:" + server.address().port;
    const response = await fetch(base + "/ping");
    if (!response.ok || (await response.json()).status !== "healthy") throw Error("健康检查失败");
    return { server, base };
  };
  const mcp = await start(subjectRuntime());
  try {
    const url = mcp.base + "/mcp";
    const result = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }),
    });
    const names = (await result.json()).result.tools.map((t) => t.name).sort();
    if (!["math_build", "physics_build"].every((n) => names.includes(n))) throw Error("缺少学科工具");
    if (target === "agent") {
      const { hostedAgent } = await import("./runtime/hosted-agent.mjs");
      const host = await start(hostedAgent({ endpoint: url }));
      try {
        const status = await fetch(host.base + "/invocations", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: "{}",
        });
        if (status.status !== 400) throw Error("主入口未拒绝空题目");
      } finally {
        host.server.close();
      }
    }
    console.log(JSON.stringify(names));
  } finally {
    mcp.server.close();
  }
}

export async function packageRuntime(target, output) {
  assert(["agent", "mcp"].includes(target));
  const root = output ? resolve(output) : await mkdtemp(join(tmpdir(), "huiyu-runtime-"));
  if (output) await mkdir(root, { mode: 0o700 }); // exclusive: do not touch an existing directory
  let ok = false;
  try {
    const indexed = output
      ? new Set(execFileSync("git", ["ls-files", "-z"], { encoding: "utf8" }).split("\0"))
      : null;
    const info = await assemble(target, root, indexed);
    const libs = join(root, "node_modules");
    await symlink(resolve("node_modules"), libs, "dir");
    let tools;
    try {
      const source = "await (" + probe.toString() + ")(" + JSON.stringify(target) + ")";
      const result = execFileSync(process.execPath, ["--input-type=module", "-e", source], {
        cwd: root,
        env: { PATH: process.env.PATH, MODEL_PROVIDER: "offline" },
        timeout: 18000,
        encoding: "utf8",
      });
      tools = JSON.parse(result.trim().split("\n").at(-1));
    } finally {
      await unlink(libs);
    }
    ok = true;
    return { target, ...info, tools, health: "healthy" };
  } finally {
    if (!ok || !output) await rm(root, { recursive: true, force: true });
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  const output = args[0] === "--out" && args[1];
  assert(!args.length || (output && args.length === 2), "npm run agentarts:check [-- --out 新目录]");
  if (output) await mkdir(output, { mode: 0o700 });
  console.log("绘语  ·  AgentArts 构建准备   /   本机隔离运行");
  for (const target of ["mcp", "agent"]) {
    const r = await packageRuntime(target, output ? join(output, target) : null);
    console.log("runtime/Dockerfile." + target + "    " + r.files + " 个文件    " + r.bytes + " B");
    console.log("SHA-256  " + r.digest);
    console.log("GET /ping    " + r.health);
    if (target === "mcp") console.log("POST /mcp    tools/list    " + r.tools.join("  "));
    else console.log("POST /invocations    已核对请求入口和空题校验");
  }
  console.log(output ? "两个构建目录均已就绪。" : "检查通过，临时构建目录已释放。");
}
