import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gradeAnswer } from "./grading.mjs";
import { explicitGuidance } from "./memory.mjs";

test("识别等价的数值输入，保留单位的大小写，不使用 JS 字面量作答", () => {
  for (const x of ["１．５", "3/2", "1.5e0"]) assert.ok(gradeAnswer(x, 1.5, 0));
  for (const x of ["0x10", "16 m", "1/0", "Infinity"])
    assert.ok(!gradeAnswer(x, 16, 0));
  assert.ok(gradeAnswer("−２", "-2", 0));
  assert.ok(gradeAnswer("3 mW", "3mW", 0));
  assert.ok(!gradeAnswer("3 MW", "3 mW", 0));
  assert.ok(gradeAnswer("1.02", 1, 0.02));
  assert.ok(!gradeAnswer("1.03", 1, 0.02));
  assert.equal(
    explicitGuidance("以后请先举例再讲定义").key,
    "guidance:examples",
  );
});

test("旧数据库迁移后保留超过 40 条的错题、原作答及关闭状态", async () => {
  const dir = mkdtempSync(join(tmpdir(), "whatif-review-")),
    file = join(dir, "old.db");
  const old = new DatabaseSync(file);
  old.exec(
    `CREATE TABLE exercises(id TEXT PRIMARY KEY,user TEXT,chat TEXT,message INTEGER,topic TEXT,prompt TEXT,gold TEXT,tolerance REAL,submitted TEXT,correct INTEGER,created INTEGER);`,
  );
  for (let i = 0; i < 47; i++)
    old
      .prepare("INSERT INTO exercises VALUES(?,?,?,?,?,?,?,?,?,?,?)")
      .run("e" + i, "owner", "chat", 1, "单位", "问题" + i, "3", 0, "2", 0, i);
  old.close();
  process.env.DB_PATH = file;
  process.env.MODEL_PROVIDER = "offline";
  delete process.env.MAAS_ENV_FILE;
  const { db, run, reviewBook, dashboard } = await import("./store.mjs");
  try {
    run("INSERT INTO users(id,auto) VALUES(?,0)", "owner");
    run(
      "INSERT INTO chats(id,user,title,created) VALUES(?,?,?,?)",
      "chat",
      "owner",
      "课题",
      1,
    );
    assert.equal(dashboard("owner").user.auto, false);
    assert.deepEqual(
      { ...dashboard("owner").reviewCounts },
      { total: 47, pending: 47 },
    );
    const last = reviewBook("owner", "pending", "", 999);
    assert.equal(last.page, 4);
    assert.equal(last.items.length, 11);
    assert.equal(last.items.at(-1).submitted, "2");
    assert.equal(
      reviewBook("owner", "pending", "问题46", 1).items[0].reference,
      3,
    );
    assert.equal(reviewBook("other", "all", "", 1).count, 0);
    assert.equal(reviewBook("owner", "done", "", 1).count, 0);
  } finally {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
