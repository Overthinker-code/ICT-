import { createHash, randomUUID } from "node:crypto";
import sharp from "sharp";
import { db, row, rows, run } from "./store.mjs";
import { createTurn, provider } from "./model.mjs";

const bad = (status, message) => Object.assign(new Error(message), { status });
const fullPage = [
  [0, 0],
  [1, 0],
  [1, 1],
  [0, 1],
];
const maximumRegions = 4;
db.exec(`
  CREATE TABLE IF NOT EXISTS material_questions (
    id TEXT PRIMARY KEY, material TEXT NOT NULL REFERENCES materials(id) ON DELETE CASCADE,
    fingerprint TEXT NOT NULL, payload TEXT NOT NULL, added INTEGER NOT NULL,
    UNIQUE(material, fingerprint)
  );
  CREATE TABLE IF NOT EXISTS message_questions (
    message INTEGER NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
    question TEXT NOT NULL REFERENCES material_questions(id) ON DELETE CASCADE,
    PRIMARY KEY(message,question)
  );
`);

function clean(value, max = 1500) {
  if (value == null) return "";
  if (typeof value !== "string" || value.length > max)
    throw bad(400, "选题文字过长或格式有误");
  return value.trim();
}

function normalizeFields(obj) {
  return {
    question: clean(obj.question, 120),
    figure: clean(obj.figure, 160),
    body: clean(obj.body, 6000),
    conditions: clean(obj.conditions, 2300),
    target: clean(obj.target, 1200),
    uncertainty: clean(obj.uncertainty, 1200),
  };
}

export function normalizedCorners(value = fullPage) {
  if (
    !Array.isArray(value) ||
    value.length !== 4 ||
    value.some(
      (p) =>
        !Array.isArray(p) ||
        p.length !== 2 ||
        p.some(
          (v) => typeof v !== "number" || !Number.isFinite(v) || v < 0 || v > 1,
        ),
    )
  ) {
    throw bad(400, "请在页面范围内依次选择题图四角");
  }
  for (let i = 0; i < 4; i++) {
    const [a, b, c] = [value[i], value[(i + 1) % 4], value[(i + 2) % 4]];
    if (
      (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]) <
      0.00004
    ) {
      throw bad(400, "选区过小或边线相交，请重新框选");
    }
  }
  return value;
}

function storedRegions(material, incoming) {
  if (
    !Array.isArray(incoming) ||
    !incoming.length ||
    incoming.length > maximumRegions
  ) {
    throw bad(400, "每道题请选择 1 至 4 处题干或附图");
  }
  return incoming.map((r) => {
    if (
      !r ||
      !Number.isSafeInteger(r.page) ||
      r.page < 1 ||
      r.page > material.pages
    )
      throw bad(400, "选题页码超出范围");
    return { page: r.page, corners: normalizedCorners(r.corners) };
  });
}

function pixelInfo(region, width, height) {
  const points = region.corners.map(([x, y]) => [
    Math.round(x * width),
    Math.round(y * height),
  ]);
  const left = Math.min(...points.map((p) => p[0])),
    right = Math.max(...points.map((p) => p[0]));
  const top = Math.min(...points.map((p) => p[1])),
    bottom = Math.max(...points.map((p) => p[1]));
  if (right - left < 3 || bottom - top < 3)
    throw bad(400, "选区太小，请扩大题图范围");
  return {
    ...region,
    width,
    height,
    points,
    crop: [left, top, right - left, bottom - top],
  };
}

function axisAligned([a, b, c, d]) {
  return a[1] === b[1] && b[0] === c[0] && c[1] === d[1] && d[0] === a[0];
}

// Inverse map from the rectified image to four ordered source corners.
// A rectangle uses libvips' lossless region extraction before encoding.
export async function rectifyQuestion(image, corners) {
  const input = sharp(image);
  const { width, height } = await input.metadata();
  const mapped = pixelInfo(
    { corners: normalizedCorners(corners) },
    width,
    height,
  );
  if (axisAligned(corners)) {
    const [left, top, w, h] = mapped.crop;
    return input
      .extract({ left, top, width: w, height: h })
      .flatten({ background: "white" })
      .jpeg({ quality: 90 })
      .toBuffer();
  }
  const p = corners.map(([x, y]) => [x * (width - 1), y * (height - 1)]);
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const w = Math.max(3, Math.round((dist(p[0], p[1]) + dist(p[3], p[2])) / 2));
  const h = Math.max(3, Math.round((dist(p[0], p[3]) + dist(p[1], p[2])) / 2));
  const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = p;
  const dx1 = x1 - x2,
    dx2 = x3 - x2,
    dx3 = x0 - x1 + x2 - x3;
  const dy1 = y1 - y2,
    dy2 = y3 - y2,
    dy3 = y0 - y1 + y2 - y3;
  const determinant = dx1 * dy2 - dx2 * dy1;
  const g = (dx3 * dy2 - dx2 * dy3) / determinant,
    j = (dx1 * dy3 - dx3 * dy1) / determinant;
  const ax = x1 - x0 + g * x1,
    bx = x3 - x0 + j * x3,
    ay = y1 - y0 + g * y1,
    by = y3 - y0 + j * y3;
  const source = await input
    .flatten({ background: "white" })
    .toColourspace("srgb")
    .removeAlpha()
    .raw()
    .toBuffer();
  const target = Buffer.alloc(w * h * 3);
  for (let y = 0; y < h; y++) {
    const v = y / (h - 1);
    for (let x = 0; x < w; x++) {
      const u = x / (w - 1),
        z = g * u + j * v + 1;
      const sx = Math.max(0, Math.min(width - 1, (ax * u + bx * v + x0) / z));
      const sy = Math.max(0, Math.min(height - 1, (ay * u + by * v + y0) / z));
      const ix = Math.floor(sx),
        iy = Math.floor(sy),
        rx = Math.min(ix + 1, width - 1),
        ry = Math.min(iy + 1, height - 1);
      const fx = sx - ix,
        fy = sy - iy,
        out = (y * w + x) * 3;
      for (let c = 0; c < 3; c++)
        target[out + c] = Math.round(
          (source[(iy * width + ix) * 3 + c] * (1 - fx) +
            source[(iy * width + rx) * 3 + c] * fx) *
            (1 - fy) +
            (source[(ry * width + ix) * 3 + c] * (1 - fx) +
              source[(ry * width + rx) * 3 + c] * fx) *
              fy,
        );
    }
  }
  return sharp(target, { raw: { width: w, height: h, channels: 3 } })
    .jpeg({ quality: 90 })
    .toBuffer();
}

export function parseQuestion(record) {
  return {
    id: record.id,
    material: record.material,
    ...JSON.parse(record.payload),
  };
}
export function ownedQuestions(user, ids, materials) {
  if (
    !Array.isArray(ids) ||
    ids.length > 5 ||
    ids.some((x) => typeof x !== "string")
  )
    throw bad(400, "选题引用无效");
  const available = new Set(materials.map((m) => m.id));
  const result = new Map();
  for (const id of new Set(ids)) {
    const rec = row(
      "SELECT q.id,q.material,q.payload FROM material_questions q JOIN materials m ON m.id=q.material WHERE q.id=? AND m.user=?",
      id,
      user,
    );
    if (!rec || !available.has(rec.material))
      throw bad(404, "所选题目不属于本轮附件");
    if (result.has(rec.material))
      throw bad(400, "每份附件在一轮只能选择一道题");
    result.set(rec.material, parseQuestion(rec));
  }
  return [...result.values()];
}
export function bindQuestions(message, selections) {
  for (const item of selections)
    run(
      "INSERT OR IGNORE INTO message_questions(message,question) VALUES(?,?)",
      message,
      item.id,
    );
}
export function questionsForMessage(message) {
  return rows(
    "SELECT q.id,q.material,q.payload FROM material_questions q JOIN message_questions mq ON q.id=mq.question WHERE mq.message=?",
    message,
  ).map(parseQuestion);
}
export function lastQuestions(user, chat, before) {
  const rec = row(
    "SELECT m.id FROM messages m JOIN chats c ON c.id=m.chat WHERE c.user=? AND c.id=? AND m.role='user' AND m.id<? AND EXISTS(SELECT 1 FROM message_materials mm WHERE mm.message=m.id AND mm.kind='attachment') ORDER BY m.id DESC LIMIT 1",
    user,
    chat,
    before,
  );
  return rec ? questionsForMessage(rec.id) : [];
}

export async function questionEvidence(m, selection, pageImage, remaining) {
  const images = [],
    refs = [];
  const excerpt = [
    selection.body,
    selection.conditions && "已确认条件：" + selection.conditions,
    selection.target && "待求：" + selection.target,
    selection.uncertainty && "尚待核对：" + selection.uncertainty,
  ]
    .filter(Boolean)
    .join("\n");
  for (const r of selection.regions) {
    let visual = false;
    if (images.length < remaining) {
      const bytes = await rectifyQuestion(
        await pageImage(m, r.page),
        r.corners,
      );
      images.push("data:image/jpeg;base64," + bytes.toString("base64"));
      visual = true;
    }
    refs.push({
      id: m.id,
      name: m.name,
      page: r.page,
      excerpt,
      confirmedQuestion: selection.id,
      source: {
        reference: m.id,
        page: r.page,
        ...(selection.question && { question: selection.question }),
        ...(selection.figure && { figure: selection.figure }),
        crop: r.crop,
        ...(selection.body && { originalText: selection.body.slice(0, 4000) }),
        uncertainties: selection.uncertainty ? [selection.uncertainty] : [],
      },
      regions: selection.regions.map(
        ({ page, crop, points, width, height }) => ({
          page,
          crop,
          points,
          width,
          height,
        }),
      ),
      conditions: selection.conditions,
      target: selection.target,
      visual,
    });
  }
  return { images, refs };
}

export async function readQuestionWithModel(images, question, signal) {
  const next = createTurn({
    sessionId: randomUUID(),
    history: [],
    memory: [],
    tools: [],
    effort: "none",
    images,
    query:
      "识读学习者圈选的试卷区域，图片按题干、续页、附图的顺序给出。只转写图中实际可见的信息，可使用 LaTeX 保持上下标、根号和单位。图或题干没有给出的量不得补全。不要解题。若看到多道题且未指定，把题号列在 uncertainty 中请求选择。只有像素模糊、原文矛盾或真正缺少会改变当前所求结果的必要条件时才填写 uncertainty，每次只问一项。符合题意的对称重标、可由明确已知量推导的几何关系，以及曲线和点同名且各自语境清楚，都不要额外追问。若仅有附图而题干或所求不可见，直接指出缺少哪项。只返回 JSON 对象，字段均为字符串：question（题号和小问）、figure（图号）、body（原文）、conditions（可见几何或物理关系）、target（待求量）、uncertainty（待核对点，没有则空字符串）。学习者指定的题号是 " +
      JSON.stringify(question),
    signal,
  });
  const { text } = await next([]);
  return normalizeFields(
    JSON.parse(
      text
        .trim()
        .replace(/^\x60{3}(?:json)?\s*/i, "")
        .replace(/\s*\x60{3}$/, ""),
    ),
  );
}

export function addQuestionRoutes(
  app,
  { getMaterial, pageImage, sourceSize, recognizeText },
) {
  const base = "/api/materials/:id/questions";
  const requireVisual = (req) => {
    const m = getMaterial(req.user.id, req.params.id, true);
    if (m.mime !== "application/pdf" && !m.mime.startsWith("image/"))
      throw bad(400, "请选取 PDF 或图片中的题目");
    return m;
  };
  app.get(base, (req, res) => {
    const m = getMaterial(req.user.id, req.params.id);
    res.json(
      rows(
        "SELECT id,material,payload FROM material_questions WHERE material=? ORDER BY added DESC,rowid DESC LIMIT 60",
        m.id,
      ).map(parseQuestion),
    );
  });
  app.get(base + "/:selection/regions/:index", async (req, res) => {
    const m = requireVisual(req),
      index = Number(req.params.index);
    const record = row(
      "SELECT id,material,payload FROM material_questions WHERE id=? AND material=?",
      req.params.selection,
      m.id,
    );
    const r =
      record &&
      Number.isSafeInteger(index) &&
      parseQuestion(record).regions[index];
    if (!r) throw bad(404, "找不到题图选区");
    const crop = await rectifyQuestion(await pageImage(m, r.page), r.corners);
    res.set("X-Content-Type-Options", "nosniff").type("jpeg").send(crop);
  });
  app.post(base + "/read", async (req, res) => {
    const m = requireVisual(req),
      regions = storedRegions(m, req.body.regions),
      label = clean(req.body.question, 120);
    const images = [];
    for (const r of regions)
      images.push(await rectifyQuestion(await pageImage(m, r.page), r.corners));
    const abort = new AbortController();
    res.on("close", () => {
      if (!res.writableEnded) abort.abort();
    });
    let info = "",
      mode = "ocr",
      fields;
    if (
      req.body.method === "vision" &&
      ["maas", "agentarts-sdk"].includes(provider)
    ) {
      try {
        fields = await readQuestionWithModel(
          images.map((b) => "data:image/jpeg;base64," + b.toString("base64")),
          label,
          abort.signal,
        );
        if (!fields.body && !fields.uncertainty) throw Error("empty draft");
        mode = "vision";
      } catch {
        if (abort.signal.aborted) return;
        fields = undefined;
        info = "看图模型未能返回可用的转录，已切换本地文字识别。";
      }
    } else if (req.body.method === "vision")
      info = "当前模型未启用图像输入，已使用本地文字识别。";
    if (!fields) {
      const parts = [];
      for (const [i, r] of regions.entries()) {
        let body = "";
        if (
          r.corners.every(
            (p, j) => p[0] === fullPage[j][0] && p[1] === fullPage[j][1],
          )
        )
          body =
            row(
              "SELECT body FROM material_pages WHERE material=? AND page=?",
              m.id,
              r.page,
            )?.body || "";
        if (!body) {
          try {
            body = await recognizeText(images[i]);
          } catch (e) {
            info = [info, e.message + "。可以对照选区直接填写。"]
              .filter(Boolean)
              .join(" ");
          }
        }
        if (body.trim()) parts.push(body.trim());
      }
      fields = normalizeFields({
        question: label,
        body: parts.join("\n\n").slice(0, 6000),
      });
      const numbers = [
        ...new Set(
          [...fields.body.matchAll(/(?:^|\n)\s*(\d{1,2})\s*[．.、]/g)].map(
            (x) => x[1],
          ),
        ),
      ];
      if (numbers.length > 1 && !label)
        fields.uncertainty =
          "选区含第 " + numbers.join("、") + " 题，请指定题号或缩小选区。";
      if (!fields.body)
        fields.uncertainty = "选区中有哪些已知条件，题目要求求什么？";
    }
    res.json({ fields, mode, info });
  });
  app.post(base, async (req, res) => {
    const m = requireVisual(req),
      regions = storedRegions(m, req.body.regions);
    const data = normalizeFields(req.body);
    if (!data.body && !data.conditions && !data.uncertainty)
      throw bad(400, "请先填写题干、已知条件或需要澄清的内容");
    const dims = new Map();
    for (const r of regions)
      if (!dims.has(r.page)) dims.set(r.page, await sourceSize(m, r.page));
    data.regions = regions.map((r) => {
      const { width, height } = dims.get(r.page);
      return pixelInfo(r, width, height);
    });
    const payload = JSON.stringify(data);
    const fingerprint = createHash("sha256").update(payload).digest("hex");
    run(
      "INSERT INTO material_questions(id,material,fingerprint,payload,added) VALUES(?,?,?,?,?) ON CONFLICT(material,fingerprint) DO NOTHING",
      randomUUID(),
      m.id,
      fingerprint,
      payload,
      Date.now(),
    );
    res.json(
      parseQuestion(
        row(
          "SELECT id,material,payload FROM material_questions WHERE material=? AND fingerprint=?",
          m.id,
          fingerprint,
        ),
      ),
    );
  });
}
