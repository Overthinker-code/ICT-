// Offline benchmark. Launch from the root of the revision under test.
// Only synthetic guest data is inserted in a disposable database.
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { createServer } from "node:net";
import { DatabaseSync } from "node:sqlite";
import { createHash } from "node:crypto";
import assert from "node:assert/strict";
const root = mkdtempSync(join(tmpdir(), "huiyu-history-")),
  file = join(root, "chat.sqlite");
const srv = createServer();
srv.listen(0, "127.0.0.1");
await once(srv, "listening");
const port = srv.address().port;
await new Promise((r) => srv.close(r));
const app = spawn(process.execPath, ["server/index.mjs"], {
  env: {
    PATH: process.env.PATH,
    PORT: String(port),
    HOST: "127.0.0.1",
    HOME: root,
    DB_PATH: file,
    MODEL_PROVIDER: "offline",
  },
  stdio: ["ignore", "pipe", "inherit"],
});
const url = "http://127.0.0.1:" + port + "/api/";
let db;
try {
  const bootTimeout = setTimeout(() => app.kill(), 15000);
  try {
    await Promise.race([
      once(app.stdout, "data"),
      once(app, "exit").then(() => {
        throw Error("绘语服务启动失败");
      }),
    ]);
  } finally {
    clearTimeout(bootTimeout);
  }
  const boot = await fetch(url + "boot");
  const headers = { cookie: boot.headers.get("set-cookie").split(";")[0] };
  await boot.text();
  db = new DatabaseSync(file);
  const ins = (stmt, ...p) => db.prepare(stmt).run(...p);
  const uid = db.prepare("select id from users").get().id;
  const chats = [20, 200, 1000];
  db.exec("BEGIN");
  ins(
    "INSERT INTO materials(id,user,hash,name,mime,size,original,created) VALUES('f',?,'h','定义.txt','text/plain',1,?,12)",
    uid,
    Buffer.from("e"),
  );
  ins("INSERT INTO material_pages(material,page,body) VALUES('f',1,'题干')");
  ins(
    "INSERT INTO material_questions(id,material,fingerprint,payload,added) VALUES('m1','f','s',?,0)",
    JSON.stringify({ title: "练习一", regions: [] }),
  );
  for (const n of chats) {
    const id = "hist" + n;
    ins("INSERT INTO chats(id,user,title,created) VALUES(?,?,?,1)", id, uid, "椭圆与准线");
    for (let i = 0; i < n; i++) {
      const m = ins(
        "INSERT INTO messages(chat,role,body) VALUES(?,?,?)",
        id,
        i % 2 ? "assistant" : "user",
        i % 2 ? "验证两焦点的距离和。".repeat(32) : "椭圆的定义是什么？",
      ).lastInsertRowid;
      const a = id + "-" + i;
      if (i % 4 === 1)
        ins(
          "INSERT INTO artifacts(id,message,title,server,tool,html,lesson) VALUES(?,?,'椭圆','math','math_build','<div>F</div>','[]')",
          a,
          m,
        );
      if (i % 8 === 1)
        ins(
          "INSERT INTO exercises(id,user,chat,message,prompt,topic,gold,created) VALUES(?,?,?,?,'计算距离','椭圆','[]',?)",
          a,
          uid,
          id,
          m,
          i,
        );
      if (i % 10 === 0) {
        ins("INSERT INTO message_materials VALUES(?,'f','attachment')", m);
        if (i % 20 === 0) ins("INSERT INTO message_questions VALUES(?,'m1')", m);
      }
    }
  }
  db.exec("COMMIT");
  for (const n of chats) {
    let times = [],
      sha,
      bytes;
    for (let i = 0; i < 23; i++) {
      let t = performance.now();
      const resp = await fetch(url + "chats/hist" + n, { headers });
      let body = await resp.text();
      t = performance.now() - t;
      assert(resp.ok);
      const data = JSON.parse(body);
      assert.equal(data.length, n);
      assert.equal(data[0].files[0].selection.title, "练习一");
      assert.equal(data[10].files[0].selection, undefined);
      const next = createHash("sha256").update(body).digest("hex");
      if (sha) assert.equal(next, sha);
      sha = next;
      bytes = Buffer.byteLength(body);
      if (i >= 3) times.push(t);
    }
    times.sort((a, b) => a - b);
    console.log(JSON.stringify({ n, p50: times[9], p95: times[18], bytes, sha }));
  }
} finally {
  db?.close();
  if (app.exitCode === null) {
    const done = once(app, "exit");
    app.kill();
    await done;
  }
  rmSync(root, { recursive: true, force: true });
}
