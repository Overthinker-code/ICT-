import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { once } from "node:events";
import express from "express";
import sharp from "sharp";

const temp = await mkdtemp(path.join(tmpdir(), "huiyu-question-test-"));
process.env.DB_PATH = path.join(temp, "data.sqlite");
process.env.MODEL_PROVIDER = "offline";
const { db, run } = await import("./store.mjs");
const { addQuestionRoutes, ownedQuestions, questionEvidence, rectifyQuestion } =
  await import("./question-selections.mjs");
const { sourceExercise } = await import("./source-practice.mjs");

test("选择题图保留跨页、版本、像素来源及账号权限", async (t) => {
  const all = [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ],
    middle = [
      [0.2, 0.2],
      [0.8, 0.24],
      [0.75, 0.9],
      [0.15, 0.84],
    ];
  const left = Buffer.alloc(140 * 80 * 3);
  for (let y = 0; y < 80; y++)
    for (let x = 0; x < 140; x++) {
      const i = (y * 140 + x) * 3;
      left[i] = x;
      left[i + 1] = y;
      left[i + 2] = 80;
    }
  const image = await sharp(left, {
    raw: { width: 140, height: 80, channels: 3 },
  })
    .png()
    .toBuffer();
  const getMaterial = (u, id) => {
    if (u !== "owner" || id !== "exam")
      throw Object.assign(Error("找不到资料"), { status: 404 });
    return { id: "exam", mime: "application/pdf", name: "卷面.pdf", pages: 2 };
  };
  run("INSERT INTO users(id) VALUES(?)", "owner");
  run(
    "INSERT INTO materials VALUES(?,?,?,?,?,?,?,?)",
    "exam",
    "owner",
    "examhash",
    "卷面.pdf",
    "application/pdf",
    image.length,
    image,
    1,
  );
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    req.user = { id: req.get("test-owner") || "owner" };
    next();
  });
  addQuestionRoutes(app, {
    getMaterial,
    pageImage: async () => image,
    sourceSize: async () => ({ width: 140, height: 80 }),
    recognizeText: async () => "17. 从原图读取的文字",
  });
  app.use((e, _req, res, _next) =>
    res.status(e.status || 500).json({ error: e.message }),
  );
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  const base =
    "http://127.0.0.1:" +
    server.address().port +
    "/api/materials/exam/questions";
  const req = (suffix, method, body, owner = "owner") =>
    fetch(base + suffix, {
      method,
      headers: { "Content-Type": "application/json", "test-owner": owner },
      body: body && JSON.stringify(body),
    });
  t.after(async () => {
    await new Promise((r) => server.close(r));
    db.close();
    await rm(temp, { recursive: true, force: true });
  });
  const regions = [
    { page: 1, corners: all },
    { page: 2, corners: middle },
  ];
  const draft = {
    regions,
    body: "两页合为一题。",
    question: "17（2）",
    conditions: "PA ⟂ ABCD",
    target: "二面角",
    uncertainty: "",
  };
  const save = async (d) => {
    const r = await req("", "POST", d);
    assert.equal(r.status, 200);
    return r.json();
  };
  const q = await save(draft),
    again = await save(draft),
    updated = await save({ ...draft, conditions: "已确认 PA ⟂ ABCD、AB=√3" });
  assert.equal(q.id, again.id);
  assert.notEqual(q.id, updated.id);
  assert.deepEqual(q.regions[1].crop, [21, 16, 91, 56]);
  assert.equal(
    (await req("/" + q.id + "/regions/1", "GET", null, "other")).status,
    404,
  );
  assert.equal((await req("/" + q.id + "/regions/1", "GET")).status, 200);
  assert.equal((await req("/" + q.id + "/regions/2", "GET")).status, 404);
  assert.equal(
    (await req("", "POST", { ...draft, regions: [{ page: 3, corners: all }] }))
      .status,
    400,
  );
  assert.equal(
    (
      await req("", "POST", {
        ...draft,
        regions: [{ page: 1, corners: [all[0], all[2], all[1], all[3]] }],
      })
    ).status,
    400,
  );
  assert.throws(
    () => ownedQuestions("other", [q.id], [{ id: "exam" }]),
    /不属于/,
  );
  assert.throws(() => ownedQuestions("owner", [q.id], []), /不属于/);
  const linked = ownedQuestions("owner", [q.id], [{ id: "exam" }]);
  assert.equal(linked[0].conditions, draft.conditions);
  const evidence = await questionEvidence(
    getMaterial("owner", "exam"),
    linked[0],
    async () => image,
    5,
  );
  assert.deepEqual(
    evidence.refs.map((r) => r.page),
    [1, 2],
  );
  assert.equal(evidence.images.length, 2);
  assert.equal(evidence.refs[0].source.reference, "exam");
  assert.equal(evidence.refs[1].confirmedQuestion, q.id);
  const rect = await rectifyQuestion(image, middle);
  const { width, height } = await sharp(rect).metadata();
  assert.ok(width < 140 && height < 80);
  const local = await (
    await req("/read", "POST", { regions, method: "vision" })
  ).json();
  assert.equal(local.mode, "ocr");
  assert.match(local.info, /本地/);
  const clarify = await sourceExercise(
    { selected: [{ id: "exam" }], refs: [], images: [] },
    [{ material: "exam", uncertainty: "磁场朝向？" }],
    "出题",
    "case",
    new AbortController().signal,
  );
  assert.deepEqual(clarify, { clarification: "磁场朝向？" });
  const checked = await sourceExercise(
    { selected: [{ id: "exam" }], refs: [], images: [] },
    [
      {
        material: "exam",
        body: "光滑水平桌上的小球由轻弹簧从静止推出，从桌沿水平飞出，与地面碰撞反弹，竖直速度为碰撞前瞬间的4/5，反弹最大高度为h，求离开桌面速率和第一次落地点水平距离。",
        uncertainty: "",
        question: "",
        conditions: "",
        target: "",
      },
    ],
    "出同类题",
    "different-case",
    new AbortController().signal,
  );
  assert.equal(checked.exercise.plan.parts.at(-1).id, "first_range");
});
